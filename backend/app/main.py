"""
ReLoop API — döngüsel tekstil için güvenilir ticari ray.

Çalıştırma (yerel, SQLite):
    uvicorn app.main:app --reload
Swagger:  http://127.0.0.1:8000/docs
Prod (Postgres):  RELOOP_DATABASE_URL=postgresql+psycopg://... uvicorn app.main:app
"""
from __future__ import annotations
from contextlib import asynccontextmanager
from pathlib import Path

import json

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from . import __version__
from .config import settings
from .db import Base, SessionLocal, engine
from .i18n import EXACT, lang_of, translate
from .models import Batch
from .routers import (commerce, impact, intelligence, matching, passports,
                      public, trade, trust)
from .seed_loader import load as seed_load

DESCRIPTION = """
**ReLoop** — pre-consumer tekstil firesini ekonomiye kazandıran, kamu-entegre
B2B döngüsellik platformunun gerçek işlem omurgası.

Bu API tüm işlem/güven zincirini kalıcı bir veritabanına yazar:
Dijital Malzeme Pasaportu (DMP) → açıklanabilir eşleştirme → kör teklif/emanet →
teslim doğrulama → **SHA-256 menşe hash zinciri**.

Motor `reloop.py` çekirdeğini birebir kullanır (tek doğruluk kaynağı); sentetik ve
yarı-gerçek (gerçek coğrafya/katsayı) iki veri seti ile doğrulanır.
"""


DESCRIPTION_EN = """
**ReLoop** — the transaction backbone of a public-sector-integrated B2B circularity
platform that turns pre-consumer textile offcuts into traded material.

Everything is written to a persistent database: Digital Material Passport (DMP) →
explainable matching → blind bid / escrow → delivery verification →
**SHA-256 provenance hash chain**.

The engine reuses the `reloop.py` core verbatim (single source of truth) and is
validated on two datasets: synthetic and semi-real (real geography and coefficients).

Responses are in Turkish by default; send `Accept-Language: en` or `?lang=en` for English.
"""
EXACT[DESCRIPTION] = DESCRIPTION_EN


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Şema doğruluk kaynağı: prod'da (Postgres) Alembic migration'larıdır.
    # create_all yalnız SQLite (dev/sandbox) kolaylığı için; Postgres'te ATLANIR
    # → şema tek kaynaktan (alembic upgrade head) yönetilir.
    if settings.database_url.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)
    # DB boşsa referans (kanonik) ekosistemi otomatik yükle.
    db = SessionLocal()
    try:
        if db.query(Batch).count() == 0:
            seed_load(db, dataset="canonical")
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version=__version__,
    description=DESCRIPTION,
    lifespan=lifespan,
    contact={"name": "ReLoop", "url": "https://reloop.example"},
    license_info={"name": "Pilot / ticari değerlendirme"},
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    # file:// arayüz (Origin: null) + wildcard için credentials KAPALI olmalı
    # (CORS spec wildcard+credentials'ı yasaklar). Çerez kullanmıyoruz.
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def i18n_middleware(request: Request, call_next):
    """Accept-Language: en (ya da ?lang=en) → JSON yanıtındaki kullanıcıya görünen
    metinleri İngilizceye çevirir. TR varsayılan; iş mantığı ve testler değişmez."""
    response = await call_next(request)
    if lang_of(request) != "en" or not response.headers.get("content-type", "").startswith("application/json"):
        return response
    body = b"".join([chunk async for chunk in response.body_iterator])
    try:
        data = translate(json.loads(body))
    except ValueError:
        return Response(body, status_code=response.status_code, headers=dict(response.headers))
    out = json.dumps(data, ensure_ascii=False).encode("utf-8")
    headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}
    headers["content-language"] = "en"
    return Response(out, status_code=response.status_code, headers=headers, media_type="application/json")


app.include_router(passports.router)
app.include_router(matching.router)
app.include_router(matching.demand_router)
app.include_router(trade.router)
app.include_router(trust.router)
app.include_router(intelligence.router)
app.include_router(intelligence.notif_router)
app.include_router(commerce.pricing_router)
app.include_router(commerce.dpp_router)
app.include_router(impact.router)
app.include_router(impact.comp_router)
app.include_router(public.router)


# Görüntü Zekâsı için yerel TF.js + MobileNet (CDN yok; CNN tarayıcıda çalışır).
_VENDOR = Path(__file__).resolve().parent.parent / "vendor"
if _VENDOR.exists():
    app.mount("/vendor", StaticFiles(directory=str(_VENDOR)), name="vendor")


# Arayüzü backend'in KENDİSİNDEN servis et → tek adres (http://127.0.0.1:8000/app),
# file:// sürtünmesi yok, aynı origin olduğu için 12 sekme de otomatik CANLI gelir
# (arayüz API_BASE'i location.origin yapar; ?api= gerekmez, CORS gerekmez).
def _find_app_html() -> Path:
    """reloop_app.html motor çekirdeğinin (reloop.py) yanındadır: geliştirmede proje
    kökü, Docker imajında /srv. İkisini de bulmak için motor yolu çözücüsü kullanılır."""
    from ._enginepath import ensure_engine_on_path
    try:
        return Path(ensure_engine_on_path()) / "reloop_app.html"
    except RuntimeError:
        return Path(__file__).resolve().parent.parent.parent / "reloop_app.html"


_APP_HTML = _find_app_html()


@app.get("/app", tags=["Sistem"], summary="ReLoop arayüzü (tek sayfa)", include_in_schema=False)
def app_ui():
    if _APP_HTML.exists():
        return FileResponse(str(_APP_HTML), media_type="text/html; charset=utf-8")
    return RedirectResponse("/docs")


@app.get("/", tags=["Sistem"], summary="Sağlık + kimlik")
def root(request: Request):
    # Tarayıcıyla gelen ziyaretçi doğrudan arayüze; API istemcileri JSON kimlik alır.
    if "text/html" in request.headers.get("accept", ""):
        return RedirectResponse("/app")
    return {
        "name": settings.app_name,
        "version": __version__,
        "engine": "reloop.py (tek doğruluk kaynağı)",
        "app": "/app",
        "docs": "/docs",
        "tagline": "Döngüsel tekstil için güvenilir ticari ray",
    }


@app.get("/health", tags=["Sistem"], summary="Sağlık kontrolü")
def health():
    return {"status": "ok", "db": settings.database_url.split(":")[0], "demo_mode": settings.demo_mode}
