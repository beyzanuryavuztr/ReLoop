"""
Güven & menşe rayı — provenance, hash zinciri doğrulama, QR, herkese açık DMP
sayfası (NFC'li) ve GRS chain-of-custody PDF.

Dürüst konumlandırma: "GRS ruhunda" denetlenebilir menşe zinciri belgesi üretilir;
akredite bir GRS sertifikası DEĞİLDİR (öyle iddia edilmez).
"""
from __future__ import annotations
import html
import io

import qrcode
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse, Response
from qrcode.image.svg import SvgPathImage
from sqlalchemy.orm import Session

from .. import pdfkit as PK
from .. import trust_service as TS
from ..chain import verify_chain
from ..config import settings
from ..db import get_db
from ..i18n import lang_of, tr_en
from ..models import Batch, Factory, Transaction

router = APIRouter(tags=["Güven & Menşe"])

EVENT_TR = {
    "DMP_CREATED": "Dijital Malzeme Pasaportu oluşturuldu",
    "DMP_UPDATED": "Pasaport güncellendi", "LISTED": "Pazara listelendi",
    "MATCHED": "Talep ile eşleşti", "BID": "Teklif verildi",
    "ESCROW_OPENED": "Emanet açıldı", "SHIPPED": "Sevkiyat yapıldı",
    "DELIVERED": "Teslim edildi", "VERIFIED": "Teslim doğrulandı",
    "SUSPENDED": "Emanet askıya alındı / uyuşmazlık", "COMPLETED": "İşlem tamamlandı",
    "CANCELLED": "İşlem iptal / iade",
    "COMPOSITION_VERIFIED": "Kompozisyon NIR/lab ile doğrulandı",
    "INCONSISTENCY_FLAGGED": "DMP tutarsızlığı işaretlendi",
}


def _batch(db, code) -> Batch:
    b = db.query(Batch).filter(Batch.code == code).first()
    if not b:
        raise HTTPException(404, f"DMP {code} bulunamadı")
    return b


def _public_url(request: Request, code: str) -> str:
    """QR/NFC'nin açtığı adres. Stant (LAN) modunda RELOOP_PUBLIC_BASE_URL yerel ağ
    IP'sini taşır → ziyaretçinin telefonu aynı Wi-Fi'dan pasaportu açabilir."""
    base = (settings.public_base_url or str(request.base_url)).rstrip('/')
    return f"{base}/public/dmp/{code}"


def _ev(event_type: str, lang: str) -> str:
    label = EVENT_TR.get(event_type, event_type)
    return tr_en(label) if lang == "en" else label


@router.get("/trust/{code}/provenance", summary="Menşe: pasaport + zaman tüneli + doğrulama")
def provenance(code: str, db: Session = Depends(get_db)):
    b = _batch(db, code)
    events = TS.chain_events(db, b.id)
    txs = db.query(Transaction).filter(Transaction.batch_id == b.id).all()
    return {
        "batch_code": b.code,
        "passport": {
            "kumas": b.kumas, "pamuk": b.pamuk, "polyester": b.polyester,
            "elastan": b.elastan, "gramaj": b.gramaj, "kalite": b.kalite,
            "miktar_kg": b.miktar_kg, "sehir": b.city, "waste_code": b.waste_code,
            "dogrulanmis": b.dogrulanmis, "status": b.status,
        },
        "timeline": [{"seq": e.seq, "event": e.event_type,
                      "label": EVENT_TR.get(e.event_type, e.event_type),
                      "payload": e.payload, "hash": e.hash,
                      "created_at": e.created_at} for e in events],
        "verification": verify_chain(events),
        "transactions": [t.code for t in txs],
    }


@router.get("/trust/{code}/verify", summary="Hash zinciri bütünlük doğrulaması")
def verify(code: str, db: Session = Depends(get_db)):
    b = _batch(db, code)
    return verify_chain(TS.chain_events(db, b.id))


@router.get("/passports/{code}/qr.svg", summary="Parti QR (SVG, herkese açık DMP'ye)")
def qr_svg(code: str, request: Request, db: Session = Depends(get_db)):
    _batch(db, code)
    img = qrcode.make(_public_url(request, code), image_factory=SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    return Response(buf.getvalue(), media_type="image/svg+xml")


@router.get("/passports/{code}/qr.png", summary="Parti QR (PNG)")
def qr_png(code: str, request: Request, db: Session = Depends(get_db)):
    _batch(db, code)
    img = qrcode.make(_public_url(request, code))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(buf.getvalue(), media_type="image/png")


@router.get("/public/dmp/{code}", response_class=HTMLResponse,
            summary="Herkese açık DMP sayfası (QR/NFC bunu açar)")
def public_dmp(code: str, request: Request, db: Session = Depends(get_db)):
    lang = lang_of(request)
    T = (lambda tr, en: en if lang == "en" else tr)
    b = _batch(db, code)
    events = TS.chain_events(db, b.id)
    v = verify_chain(events)
    f = db.get(Factory, b.factory_id)
    pct = (lambda x: f"{x:.0f}%") if lang == "en" else (lambda x: f"%{x:.0f}")
    steps = "".join(
        f"<li style='animation-delay:{i * 0.22:.2f}s'><span class=node></span>"
        f"<div><div class=ev>{html.escape(_ev(e.event_type, lang))}</div>"
        f"<div class=ts>{html.escape(e.created_at.strftime('%d %b %Y, %H:%M' if lang == 'en' else '%d.%m.%Y %H:%M') if e.created_at else '')}</div></div>"
        f"<code>#{e.seq} · {e.hash[:6]}…{e.hash[-4:]}</code></li>" for i, e in enumerate(events))
    ok = v["valid"]
    seal = (f"<div class='seal ok' style='animation-delay:{len(events) * 0.22 + .1:.2f}s'>✓ "
            + T(f"Zincir sağlam — {len(events)} / {len(events)} halka doğrulandı",
                f"Chain intact — {len(events)} of {len(events)} link{'' if len(events) == 1 else 's'} verified") + "</div>") if ok else            ("<div class='seal bad'>✗ " + T("Zincir bozuk — kurcalama tespit edildi",
                                             "Chain broken — tampering detected") + "</div>")
    fabric = {"suprem": T("süprem", "single jersey"), "gabardin": T("gabardin", "gabardine"),
              "polar": T("polar", "fleece")}.get(b.kumas, b.kumas)
    comp = [(T("Pamuk", "Cotton"), b.pamuk, "var(--ink2)"), ("Polyester", b.polyester, "var(--c1)"),
            (T("Elastan", "Elastane"), b.elastan, "var(--accent)")]
    tot = max(1.0, b.pamuk + b.polyester + b.elastan)
    bar = "".join(f"<i style='width:{x / tot * 100:.1f}%;background:{c}'></i>" for _, x, c in comp if x > 0)
    leg = "".join(f"<span><i style='background:{c}'></i>{n} {pct(x)}</span>" for n, x, c in comp)
    last = events[-1].hash if events else ""
    other = "en" if lang == "tr" else "tr"
    page = _PUBLIC_HTML
    repl = {
        "LANG": lang, "CODE": html.escape(b.code), "OTHER": other, "OTHER_LABEL": other.upper(),
        "T_TITLE": T("Dijital Malzeme Pasaportu", "Digital Material Passport"),
        "T_VER": T("NIR/lab doğrulanmış", "Verified · NIR / lab") if b.dogrulanmis else T("Beyan", "Declared"),
        "VER_CLS": "seal-v" if b.dogrulanmis else "seal-d",
        "T_FABRIC": T("Kumaş", "Fabric"), "FABRIC": html.escape(fabric),
        "T_ORIGIN": T("Menşe", "Origin"), "ORIGIN": html.escape((f.city if f else b.city) + ", TR"),
        "T_GSM": T("Gramaj", "Weight"), "GSM": f"{b.gramaj} g/m²",
        "T_QTY": T("Miktar · kalite", "Quantity · grade"), "QTY": f"{b.miktar_kg:,.0f} kg · {html.escape(b.kalite)}".replace(",", "." if lang == "tr" else ","),
        "T_COMP": T("Lif kompozisyonu", "Fibre composition"), "BAR": bar, "LEG": leg,
        "T_EWC": T("Atık kodu", "EWC waste code"), "EWC": html.escape(b.waste_code),
        "T_CHAIN": T("Menşe zinciri", "Chain of custody"),
        "T_LINKS": T(f"{len(events)} halka · SHA-256", f"{len(events)} link{'' if len(events) == 1 else 's'} · SHA-256"),
        "STEPS": steps, "SEAL": seal,
        "QR": f"/passports/{html.escape(b.code)}/qr.svg",
        "T_SHARE": T("Bu pasaportu paylaş ya da bir NFC etiketine yaz.", "Share this passport or write it to an NFC tag."),
        "T_NFC": T("NFC etiketine yaz", "Write to NFC tag"),
        "T_NFC_NO": T("Bu cihaz Web NFC desteklemiyor (Android Chrome gerekir). QR kodu kullanın.",
                      "This device doesn't support Web NFC (Android Chrome required). Use the QR code."),
        "T_NFC_OK": T("✓ Pasaport bağlantısı NFC etiketine yazıldı.", "✓ Passport link written to the NFC tag."),
        "T_NFC_ERR": T("NFC yazma iptal edildi / etiket bulunamadı: ", "NFC write cancelled / no tag found: "),
        "T_FP": T("Son halka parmak izi", "Latest link fingerprint"), "FP": f"{last[:10]}…{last[-6:]}" if last else "—",
        "T_FOOT": T("ReLoop · denetlenebilir menşe kaydı · sentetik demo verisi · akredite GRS sertifikası değildir",
                    "ReLoop · auditable provenance record · synthetic demo data · not an accredited GRS certificate"),
        "T_PDF": T("Menşe belgesi (PDF)", "Provenance certificate (PDF)"),
    }
    for k, val in repl.items():
        page = page.replace("{{" + k + "}}", str(val))
    return HTMLResponse(page, headers={"Content-Language": lang, "Vary": "Accept-Language"})


@router.get("/trust/{code}/grs.pdf", summary="GRS ruhunda menşe zinciri PDF (chain-of-custody)")
def grs_pdf(code: str, request: Request, db: Session = Depends(get_db)):
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table

    lang = lang_of(request)
    T = (lambda tr, en: PK.L(lang, tr, en))
    b = _batch(db, code)
    events = TS.chain_events(db, b.id)
    v = verify_chain(events)
    f = db.get(Factory, b.factory_id)
    S = PK.styles()
    pc = (lambda x: f"{x:.0f}%") if lang == "en" else (lambda x: f"%{x:.0f}")

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, topMargin=20 * mm, bottomMargin=18 * mm,
                            leftMargin=16 * mm, rightMargin=16 * mm,
                            title=f"ReLoop — {b.code}", author="ReLoop")
    elems = [
        Paragraph(T("MENŞE ZİNCİRİ BELGESİ · CHAIN OF CUSTODY", "CHAIN-OF-CUSTODY CERTIFICATE"), S["eyebrow"]),
        Paragraph(T("Dijital Malzeme Pasaportu", "Digital Material Passport") + f" · {b.code}", S["title"]),
        Paragraph(T("GRS ruhunda, denetlenebilir menşe kaydı", "An auditable provenance record in the spirit of GRS"), S["sub"]),
        Spacer(1, 7 * mm),
    ]
    fabric = {"suprem": T("süprem", "single jersey"), "gabardin": T("gabardin", "gabardine"),
              "polar": T("polar", "fleece")}.get(b.kumas, b.kumas)
    info = [[T("Kumaş", "Fabric"), fabric],
            [T("Lif", "Fibre"), f"{pc(b.pamuk)} {T('pamuk', 'cotton')} · {pc(b.polyester)} polyester · {pc(b.elastan)} {T('elastan', 'elastane')}"],
            [T("Gramaj", "Weight"), f"{b.gramaj} g/m²"], [T("Kalite", "Grade"), b.kalite],
            [T("Miktar", "Quantity"), f"{PK.num(b.miktar_kg, lang)} kg"],
            [T("Menşe", "Origin"), f"{f.city if f else '-'}, TR"],
            [T("Atık kodu (EWC)", "EWC waste code"), b.waste_code],
            [T("Doğrulama", "Verification"), T("NIR/lab doğrulanmış", "Verified by NIR / lab") if b.dogrulanmis else T("Beyan", "Declared")]]
    t1 = Table(info, colWidths=[45 * mm, 133 * mm])
    t1.setStyle(PK.kv_style())
    elems += [t1, Spacer(1, 8 * mm),
              Paragraph(T("Menşe zinciri (SHA-256, kurcalama belirgin)", "Provenance chain (SHA-256, tamper-evident)"), S["h3"])]
    chain = [["#", T("Olay", "Event"), T("Önceki hash", "Previous hash"), "Hash"]]
    for e in events:
        chain.append([str(e.seq), _ev(e.event_type, lang), e.prev_hash[:14] + "…", e.hash[:14] + "…"])
    t2 = Table(chain, colWidths=[10 * mm, 72 * mm, 48 * mm, 48 * mm])
    ts = PK.table_style()
    _, _, mono = PK.fonts()
    ts.add("FONTNAME", (2, 1), (3, -1), mono)
    t2.setStyle(ts)
    verdict = (T("Zincir bütünlüğü DOĞRULANDI", "Chain integrity VERIFIED") if v["valid"]
               else T("Zincir bütünlüğü BOZUK", "Chain integrity BROKEN"))
    elems += [t2, Spacer(1, 6 * mm),
              Paragraph(f"{verdict} — " + T(f"{len(events)} olay, kök hash sabit.", f"{len(events)} events, root hash fixed."),
                        S["verdict_ok"] if v["valid"] else S["verdict_bad"]),
              Spacer(1, 4 * mm),
              Paragraph(T("Bu belge ReLoop platformunun ürettiği denetlenebilir bir menşe kaydıdır; akredite bir GRS "
                          "sertifikası değildir. Sentetik/yarı-gerçek demo verisi.",
                          "This document is an auditable provenance record generated by the ReLoop platform; it is "
                          "not an accredited GRS certificate. Synthetic / semi-real demo data."), S["fine"])]
    deco = PK.page_decor(T("Menşe zinciri belgesi", "Chain-of-custody certificate"))
    doc.build(elems, onFirstPage=deco, onLaterPages=deco)
    pdf = buf.getvalue()
    fname = f"provenance_{code}.pdf" if lang == "en" else f"mense_{code}.pdf"
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f"inline; filename={fname}"})


_PUBLIC_HTML = """<!doctype html><html lang="{{LANG}}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#0A0B0D">
<title>{{T_TITLE}} · {{CODE}}</title>
<style>
:root{--bg:#0A0B0D;--surface:#111316;--surface2:#161A1E;--ink:#EDEEF0;--ink2:#C6C9CE;--muted:#9097A0;--line:#23272D;--line2:#30353C;
  --accent:#F5A524;--accent-soft:rgba(245,165,36,.12);--verified:#3DD68C;--verified-soft:rgba(61,214,140,.12);--danger:#FF6B6B;--c1:#7CB7FF;
  --font:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace}
@media (prefers-color-scheme:light){:root{--bg:#F7F6F2;--surface:#fff;--surface2:#F3F1EC;--ink:#0E0F11;--ink2:#34373C;--muted:#5E636A;
  --line:#E3E0D8;--line2:#D2CEC4;--accent:#B45309;--accent-soft:rgba(180,83,9,.09);--verified:#0B7A50;--verified-soft:rgba(11,122,80,.09);--danger:#C0262D;--c1:#1D63C9}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font);-webkit-font-smoothing:antialiased;line-height:1.5}
.wrap{max-width:560px;margin:0 auto;padding:18px 16px 40px}
.top{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
.logo{display:flex;align-items:center;gap:9px;font-weight:800;letter-spacing:-.03em;font-size:18px}
.logo svg{width:26px;height:26px}
.lang{font-size:12px;font-weight:700;color:var(--muted);text-decoration:none;border:1px solid var(--line2);border-radius:8px;padding:5px 10px}
.pp{position:relative;background:var(--surface);border:1px solid var(--line2);border-radius:16px;overflow:hidden}
.pp:before{content:"";position:absolute;inset:6px;border:1px solid var(--line);border-radius:11px;pointer-events:none}
.head{padding:20px 20px 14px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
.type{font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
.id{font-family:var(--mono);font-size:24px;font-weight:600;margin-top:4px}
.seal-v,.seal-d{font-size:11px;font-weight:700;border-radius:999px;padding:4px 10px;white-space:nowrap}
.seal-v{color:var(--verified);background:var(--verified-soft);border:1px solid var(--verified)}
.seal-d{color:var(--muted);border:1px solid var(--line2)}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px 16px;padding:16px 20px}
.l{font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.d{font-size:15px;font-weight:600;margin-top:2px}
.full{grid-column:1/-1}
.bar{display:flex;height:8px;border-radius:4px;overflow:hidden;background:var(--surface2);gap:2px;margin-top:8px}
.bar i{display:block;height:100%}
.leg{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-top:6px}
.leg i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}
.mono{font-family:var(--mono)}
.card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:18px 20px;margin-top:14px}
h2{font-size:16px;margin:0 0 10px;display:flex;justify-content:space-between;align-items:center;gap:8px}
h2 small{font-size:11px;color:var(--muted);font-weight:500;font-family:var(--mono)}
ol{list-style:none;margin:0;padding:0}
li{display:grid;grid-template-columns:24px 1fr;gap:8px 10px;padding:9px 0;position:relative;opacity:0;transform:translateY(6px);animation:in .45s ease forwards}
li:not(:last-child):after{content:"";position:absolute;left:11px;top:27px;bottom:-11px;width:2px;background:var(--line2)}
.node{width:12px;height:12px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 4px var(--accent-soft);margin:5px 0 0 6px;position:relative;z-index:1}
.ev{font-weight:650;font-size:14px}.ts{font-size:12px;color:var(--muted)}
li code{grid-column:2;font-family:var(--mono);font-size:11px;color:var(--muted)}
.seal{margin-top:12px;padding:12px 14px;border-radius:12px;font-weight:700;font-size:14px;opacity:0;animation:in .45s ease forwards}
.seal.ok{color:var(--verified);background:var(--verified-soft);border:1px solid var(--verified)}
.seal.bad{color:var(--danger);border:1px solid var(--danger)}
@keyframes in{to{opacity:1;transform:none}}
.share{display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.qr{background:#fff;border-radius:12px;padding:8px;width:120px;height:120px}
button,.btn{appearance:none;border:0;border-radius:10px;padding:10px 14px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;background:var(--accent);color:#141006;text-decoration:none;display:inline-block}
.btn.ghost{background:transparent;color:var(--ink);border:1px solid var(--line2)}
.muted{color:var(--muted);font-size:12px}
.fp{font-family:var(--mono);font-size:11px;color:var(--muted);word-break:break-all}
.foot{margin-top:18px;font-size:11px;color:var(--muted);text-align:center}
@media (prefers-reduced-motion:reduce){li,.seal{animation:none;opacity:1;transform:none}}
</style></head><body><div class="wrap">
<div class="top"><div class="logo"><svg viewBox="0 0 32 32" fill="none"><rect x="1.5" y="1.5" width="29" height="29" rx="8" stroke="currentColor" stroke-width="2"/><path d="M8 11h16M8 16h16M8 21h9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="22.5" cy="21" r="2.8" fill="#F5A524"/></svg>ReLoop</div>
<a class="lang" href="?lang={{OTHER}}">{{OTHER_LABEL}}</a></div>
<article class="pp">
  <div class="head"><div><div class="type">{{T_TITLE}}</div><div class="id">{{CODE}}</div></div><span class="{{VER_CLS}}">{{T_VER}}</span></div>
  <div class="grid">
    <div><div class="l">{{T_FABRIC}}</div><div class="d">{{FABRIC}}</div></div>
    <div><div class="l">{{T_ORIGIN}}</div><div class="d">{{ORIGIN}}</div></div>
    <div><div class="l">{{T_GSM}}</div><div class="d">{{GSM}}</div></div>
    <div><div class="l">{{T_QTY}}</div><div class="d">{{QTY}}</div></div>
    <div class="full"><div class="l">{{T_COMP}}</div><div class="bar">{{BAR}}</div><div class="leg">{{LEG}}</div></div>
    <div><div class="l">{{T_EWC}}</div><div class="d mono">{{EWC}}</div></div>
    <div><div class="l">{{T_FP}}</div><div class="fp">{{FP}}</div></div>
  </div>
</article>
<section class="card"><h2>{{T_CHAIN}} <small>{{T_LINKS}}</small></h2><ol>{{STEPS}}</ol>{{SEAL}}</section>
<section class="card share">
  <img class="qr" src="{{QR}}" alt="QR {{CODE}}" width="120" height="120">
  <div style="flex:1;min-width:180px"><div style="margin-bottom:10px">{{T_SHARE}}</div>
    <button id="nfc">{{T_NFC}}</button> <a class="btn ghost" href="/trust/{{CODE}}/grs.pdf?lang={{LANG}}">{{T_PDF}}</a>
    <div id="nfcout" class="muted" style="margin-top:8px"></div></div>
</section>
<p class="foot">{{T_FOOT}}</p>
</div>
<script>
// Gerçek Web NFC (Android Chrome + NTAG213). Desteklenmiyorsa dürüstçe bildirir.
document.getElementById('nfc').onclick = async () => {
  const out = document.getElementById('nfcout');
  if (!('NDEFReader' in window)) { out.textContent = "{{T_NFC_NO}}"; return; }
  try {
    const w = new NDEFReader();
    await w.write({ records: [{ recordType: 'url', data: location.href.split('?')[0] }] });
    out.textContent = "{{T_NFC_OK}}";
  } catch (e) { out.textContent = "{{T_NFC_ERR}}" + e; }
};
</script></body></html>"""
