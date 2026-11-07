"""TR/EN yanıt çevirisi, herkese açık pasaport sayfası, PDF'ler, stant (LAN) QR adresi
ve demo sıfırlama uç noktası."""
from app.config import settings
from app.i18n import tr_en

EN = {"Accept-Language": "en-GB,en;q=0.9"}


def test_default_is_turkish(client):
    r = client.get("/passports/NOPE")
    assert r.status_code == 404
    assert r.json()["detail"] == "DMP NOPE bulunamadı"


def test_error_detail_translated(client):
    r = client.get("/passports/NOPE", headers=EN)
    assert r.status_code == 404
    assert r.json()["detail"] == "Passport NOPE not found"
    assert r.headers.get("content-language") == "en"
    # ?lang=en, başlıktan önce gelir
    assert client.get("/demands/X?lang=en").json()["detail"] == "Request X not found"


def test_provenance_labels_translated(client):
    code = client.get("/passports?limit=1").json()[0]["code"]
    tr = client.get(f"/trust/{code}/provenance").json()
    en = client.get(f"/trust/{code}/provenance", headers=EN).json()
    assert tr["timeline"][0]["label"] == "Dijital Malzeme Pasaportu oluşturuldu"
    assert en["timeline"][0]["label"] == "Digital Material Passport issued"
    # veri alanları çevrilmez — yalnız metin
    assert en["batch_code"] == tr["batch_code"]
    assert en["timeline"][0]["hash"] == tr["timeline"][0]["hash"]


def test_formatted_messages_translated(client):
    r = client.post("/impact/simulate", json={"participation_pct": 20, "carbon_price_tl_per_ton": 1000,
                                              "new_facilities": 2}, headers=EN).json()
    assert r["climate_framing"].startswith("This scenario equals")
    assert "2053 net-zero" in r["climate_framing"]
    assert r["co2e_saving_t"]["conservative"] > 0          # sayılar aynen
    assert tr_en("İşlem TX9 bulunamadı") == "Transaction TX9 not found"
    assert tr_en("katalogda olmayan metin") == "katalogda olmayan metin"


def test_openapi_in_english(client):
    tr = client.get("/openapi.json").json()
    en = client.get("/openapi.json", headers=EN).json()
    assert tr["paths"]["/passports"]["post"]["summary"] == "Yeni DMP oluştur"
    assert en["paths"]["/passports"]["post"]["summary"] == "Create a passport"
    assert "Accept-Language: en" in en["info"]["description"]


def test_public_page_bilingual(client):
    code = client.get("/passports?limit=1").json()[0]["code"]
    tr = client.get(f"/public/dmp/{code}")
    en = client.get(f"/public/dmp/{code}", headers=EN)
    assert tr.status_code == en.status_code == 200
    assert "Dijital Malzeme Pasaportu" in tr.text and 'lang="tr"' in tr.text
    assert "Digital Material Passport" in en.text and 'lang="en"' in en.text
    assert "{{" not in en.text and "{{" not in tr.text         # tüm yer tutucular dolu
    assert "Chain intact" in en.text


def test_pdfs_embed_turkish_capable_font(client):
    code = client.get("/passports?limit=1").json()[0]["code"]
    for q in ("", "?lang=en"):
        r = client.get(f"/trust/{code}/grs.pdf{q}")
        assert r.status_code == 200 and r.content[:4] == b"%PDF"
        assert b"RL-Sans" in r.content or b"InterTight" in r.content   # gömülü font (ş, ğ, ı, İ)


def test_qr_uses_public_base_url(client, monkeypatch):
    import qrcode
    code = client.get("/passports?limit=1").json()[0]["code"]
    seen = {}
    real = qrcode.make
    monkeypatch.setattr(qrcode, "make", lambda data, **kw: (seen.setdefault("url", data), real(data, **kw))[1])
    monkeypatch.setattr(settings, "public_base_url", "http://192.168.1.20:8000")
    assert client.get(f"/passports/{code}/qr.svg").status_code == 200
    assert seen["url"] == f"http://192.168.1.20:8000/public/dmp/{code}"


def test_demo_reset_guarded(client, monkeypatch):
    monkeypatch.setattr(settings, "demo_mode", False)
    assert client.post("/demo/reset").status_code == 403
    monkeypatch.setattr(settings, "demo_mode", True)
    r = client.post("/demo/reset")
    assert r.status_code == 200
    assert r.json()["batches"] == 250
    assert client.get("/health").json()["demo_mode"] is True


def test_root_redirects_browsers_to_app(client):
    r = client.get("/", headers={"Accept": "text/html,application/xhtml+xml"}, follow_redirects=False)
    assert r.status_code in (302, 307) and r.headers["location"] == "/app"
    assert client.get("/").json()["app"] == "/app"          # API istemcisi JSON alır
