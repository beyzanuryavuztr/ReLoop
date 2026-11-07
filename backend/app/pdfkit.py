"""
PDF yardımcıları — ReLoop belge stili (menşe belgesi, karbon sertifikası).

- Türkçe karakterleri (ş, ğ, ı, İ…) doğru basan gömülü font: Inter Tight + JetBrains
  Mono (OFL, vendor/fonts). reportlab'in varsayılan Helvetica'sı bu harfleri içermez.
- Tek tasarım dili: grafit mürekkep, amber sinyal, yeşil yalnız "doğrulandı".
- TR/EN metin: L(lang, tr, en).
"""
from __future__ import annotations

from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

_FONT_DIR = Path(__file__).resolve().parent.parent / "vendor" / "fonts"
_registered = False

INK = colors.HexColor("#0E0F11")
INK2 = colors.HexColor("#34373C")
MUTED = colors.HexColor("#6B6F76")
LINE = colors.HexColor("#E3E0D8")
PAPER = colors.HexColor("#F7F6F2")
ACCENT = colors.HexColor("#B45309")
VERIFIED = colors.HexColor("#0B7A50")
DANGER = colors.HexColor("#C0262D")


def fonts() -> tuple[str, str, str]:
    """(regular, bold, mono) font adları; TTF yoksa Helvetica'ya düşer."""
    global _registered
    if not _registered:
        try:
            pdfmetrics.registerFont(TTFont("RL-Sans", str(_FONT_DIR / "InterTight-Regular.ttf")))
            pdfmetrics.registerFont(TTFont("RL-Sans-Bold", str(_FONT_DIR / "InterTight-SemiBold.ttf")))
            pdfmetrics.registerFont(TTFont("RL-Mono", str(_FONT_DIR / "JetBrainsMono-Regular.ttf")))
            pdfmetrics.registerFontFamily("RL-Sans", normal="RL-Sans", bold="RL-Sans-Bold",
                                          italic="RL-Sans", boldItalic="RL-Sans-Bold")
            _registered = True
        except Exception:  # font dosyası yoksa belge yine üretilsin
            return "Helvetica", "Helvetica-Bold", "Courier"
    return "RL-Sans", "RL-Sans-Bold", "RL-Mono"


def L(lang: str, tr: str, en: str) -> str:
    return en if lang == "en" else tr


def num(x: float, lang: str, dec: int = 0) -> str:
    s = f"{x:,.{dec}f}"
    if lang == "en":
        return s
    return s.replace(",", "\x00").replace(".", ",").replace("\x00", ".")


def styles() -> dict[str, ParagraphStyle]:
    reg, bold, mono = fonts()
    return {
        "eyebrow": ParagraphStyle("eyebrow", fontName=bold, fontSize=7.5, leading=10, textColor=ACCENT,
                                  spaceAfter=4),
        "title": ParagraphStyle("title", fontName=bold, fontSize=22, leading=26, textColor=INK, spaceAfter=4),
        "sub": ParagraphStyle("sub", fontName=reg, fontSize=9.5, leading=13, textColor=MUTED),
        "body": ParagraphStyle("body", fontName=reg, fontSize=9.5, leading=13.5, textColor=INK2),
        "h3": ParagraphStyle("h3", fontName=bold, fontSize=11, leading=14, textColor=INK, spaceBefore=4,
                             spaceAfter=6),
        "fine": ParagraphStyle("fine", fontName=reg, fontSize=7.5, leading=10.5, textColor=MUTED),
        "mono": ParagraphStyle("mono", fontName=mono, fontSize=8, leading=11, textColor=INK2),
        "verdict_ok": ParagraphStyle("vok", fontName=bold, fontSize=10.5, leading=14, textColor=VERIFIED),
        "verdict_bad": ParagraphStyle("vbad", fontName=bold, fontSize=10.5, leading=14, textColor=DANGER),
    }


def table_style(header: bool = True):
    from reportlab.platypus import TableStyle
    reg, bold, mono = fonts()
    cmds = [
        ("FONTNAME", (0, 0), (-1, -1), reg),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("TEXTCOLOR", (0, 0), (-1, -1), INK2),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    if header:
        cmds += [("FONTNAME", (0, 0), (-1, 0), bold), ("TEXTCOLOR", (0, 0), (-1, 0), MUTED),
                 ("FONTSIZE", (0, 0), (-1, 0), 7.5), ("LINEBELOW", (0, 0), (-1, 0), 0.8, INK)]
    return TableStyle(cmds)


def kv_style():
    from reportlab.platypus import TableStyle
    reg, bold, _ = fonts()
    return TableStyle([
        ("FONTNAME", (0, 0), (0, -1), bold), ("FONTNAME", (1, 0), (1, -1), reg),
        ("FONTSIZE", (0, 0), (-1, -1), 9), ("TEXTCOLOR", (0, 0), (0, -1), MUTED),
        ("TEXTCOLOR", (1, 0), (1, -1), INK), ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
        ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ])


def page_decor(title_right: str):
    """Her sayfaya ince üst şerit (marka + belge türü) ve alt bilgi çizgisi."""
    def _draw(canvas, doc):
        reg, bold, mono = fonts()
        w, h = doc.pagesize
        canvas.saveState()
        canvas.setFillColor(INK)
        canvas.rect(0, h - 9 * mm, w, 9 * mm, stroke=0, fill=1)
        canvas.setFillColor(ACCENT)
        canvas.circle(18 * mm, h - 4.5 * mm, 1.3 * mm, stroke=0, fill=1)
        canvas.setFillColor(colors.white)
        canvas.setFont(bold, 9)
        canvas.drawString(21.5 * mm, h - 5.6 * mm, "ReLoop")
        canvas.setFont(reg, 7.5)
        canvas.drawRightString(w - 16 * mm, h - 5.6 * mm, title_right)
        canvas.setStrokeColor(LINE)
        canvas.line(16 * mm, 12 * mm, w - 16 * mm, 12 * mm)
        canvas.setFillColor(MUTED)
        canvas.setFont(mono, 6.5)
        canvas.drawString(16 * mm, 8 * mm, "reloop · digital material passport")
        canvas.drawRightString(w - 16 * mm, 8 * mm, str(doc.page))
        canvas.restoreState()
    return _draw
