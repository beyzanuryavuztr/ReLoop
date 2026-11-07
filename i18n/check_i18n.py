"""
i18n tutarlılık denetimi — `python i18n/check_i18n.py`

1) tr.json ve en.json aynı anahtar kümesine sahip mi?
2) ui/app.js ve ui/index.html'in kullandığı her anahtar sözlükte var mı?
3) Yer tutucular ({v}, {n}…) iki dilde aynı mı?
Hata varsa çıkış kodu 1 döner (CI/ön-commit için).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
tr = json.loads((ROOT / "i18n/tr.json").read_text(encoding="utf-8"))
en = json.loads((ROOT / "i18n/en.json").read_text(encoding="utf-8"))
js = (ROOT / "ui/app.js").read_text(encoding="utf-8")
html = (ROOT / "ui/index.html").read_text(encoding="utf-8")

errors = []
kt = {k for k in tr if not k.startswith("_")}
ke = {k for k in en if not k.startswith("_")}
for k in sorted(kt - ke):
    errors.append(f"EN'de eksik: {k}")
for k in sorted(ke - kt):
    errors.append(f"TR'de eksik: {k}")

used = set(re.findall(r"\bt\('([A-Za-z0-9_.İ]+)'", js))
used |= set(re.findall(r"islemLog\('([A-Za-z0-9_.]+)'", js))
for k in re.findall(r"\btn\('([A-Za-z0-9_.]+)'", js):   # sayıya duyarlı: k ve k.one
    used |= {k, k + ".one"}
used |= set(re.findall(r"\{k:'(ws\.[a-z]+)'", js))
used |= set(re.findall(r'data-i18n(?:-html|-ph|-aria)?="([^"]+)"', html))
# dinamik anahtarlar (önek + bilinen sonekler)
dyn = {
    "fabric.": ["suprem", "denim", "poplin", "gabardin", "polar"],
    "comp.": ["lif", "lojistik", "miktar", "fiyat", "kalite", "guven"],
    "verdict.": ["UYGUN", "UYARI", "ENGELLİ"],
    "gz.fam.": ["denim", "pamuk", "polar"],
    "esc.s": ["1", "2", "3", "4", "1d", "2d", "3d", "4d"],
}
for pre, suf in dyn.items():
    used.discard(pre)
    used |= {pre + s for s in suf}
for k in sorted(used):
    if k not in tr:
        errors.append(f"Kodda kullanılıyor ama sözlükte yok: {k}")

ph = re.compile(r"\{(\w+)\}")
for k in sorted(kt & ke):
    if set(ph.findall(tr[k])) != set(ph.findall(en[k])):
        errors.append(f"Yer tutucu uyuşmuyor: {k}  TR={sorted(set(ph.findall(tr[k])))} EN={sorted(set(ph.findall(en[k])))}")

unused = sorted(kt - used)
print(f"i18n: {len(kt)} anahtar · kodda {len(used)} kullanım · kullanılmayan {len(unused)}")
if unused:
    print("  kullanılmayan (bilgi):", ", ".join(unused))
if errors:
    print("\n".join("  ✗ " + e for e in errors))
    sys.exit(1)
print("  ✓ TR/EN eşit, tüm anahtarlar tanımlı, yer tutucular tutarlı")
