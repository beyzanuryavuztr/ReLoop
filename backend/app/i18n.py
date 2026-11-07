"""
API yanıt çevirisi (TR → EN) — kullanıcıya görünen metinler için.

Tasarım: iş mantığı ve testler Türkçe kalır (tek doğruluk kaynağı). İstemci
`Accept-Language: en` ya da `?lang=en` gönderirse bir ara katman JSON yanıtındaki
METİN alanlarını (label, note, message, detail…) bu katalogla çevirir. Veri
alanlarına (şehir, kod, sayı) dokunulmaz; katalogda olmayan metin olduğu gibi kalır.

    lang_of(request)   → 'tr' | 'en'
    translate(obj)     → çevrilmiş kopya (dict/list/str)
    tr_en(text)        → tek metin
"""
from __future__ import annotations

import re
from typing import Any

SUPPORTED = ("tr", "en")


def lang_of(request) -> str:
    q = request.query_params.get("lang")
    if q in SUPPORTED:
        return q
    al = (request.headers.get("accept-language") or "").strip().lower()
    return "en" if al.startswith("en") else "tr"


# --------------------------------------------------------------------------- #
# Tam eşleşen metinler
# --------------------------------------------------------------------------- #
EXACT: dict[str, str] = {
    # menşe olayları (trust.EVENT_TR)
    "Dijital Malzeme Pasaportu oluşturuldu": "Digital Material Passport issued",
    "Pasaport güncellendi": "Passport updated",
    "Pazara listelendi": "Listed on the marketplace",
    "Talep ile eşleşti": "Matched to a buyer request",
    "Teklif verildi": "Bid placed",
    "Emanet açıldı": "Escrow opened",
    "Sevkiyat yapıldı": "Shipped",
    "Teslim edildi": "Delivered",
    "Teslim doğrulandı": "Delivery verified",
    "Emanet askıya alındı / uyuşmazlık": "Escrow suspended / dispute",
    "İşlem tamamlandı": "Transaction completed",
    "İşlem iptal / iade": "Transaction cancelled / refunded",
    "Kompozisyon NIR/lab ile doğrulandı": "Composition verified (NIR / lab)",
    "DMP tutarsızlığı işaretlendi": "Passport inconsistency flagged",
    # parti durumu
    "listed": "listed", "matched": "matched", "sold": "sold",
    # lif sınıfları (fiyat endeksi / açık veri)
    "pamuk": "cotton", "pamuk_karisim": "cotton blend", "polyester_karisim": "polyester blend",
    "karisik": "mixed",
    # etki / varsayımlar
    "Sentetik/yarı-gerçek ekosistem; sayılar varsayım+yöntem+kaynak ile sunulur.":
        "Synthetic / semi-real ecosystem; every number comes with its assumption, method and source.",
    "Lif düzeyi (virgin pamuk vs mekanik geri kazanılan pamuk), kg bazında":
        "Fibre level (virgin cotton vs mechanically recycled cotton), per kg",
    ("routed_tonnes = potansiyel üst-sınır (parti tümüyle yönlendirilir varsayımı); absorbed_tonnes = "
     "konservatif (en iyi talebin karşıladığı kadar, harmanlama yok). CO₂/su ÜST-SINIR routed'a göre hesaplanır."):
        ("routed_tonnes = potential upper bound (assumes whole batches are routed); absorbed_tonnes = "
         "conservative (only what the best request absorbs, no blending). CO₂/water UPPER BOUND is based on routed."),
    "kg başına (lif düzeyi)": "per kg (fibre level)",
    "CO₂e (kg)": "CO₂e (kg)", "Su (L)": "Water (L)", "Enerji (MJ)": "Energy (MJ)",
    "düşük": "low", "1,6–2,9": "1.6–2.9", "~2.100+": "~2,100+",
    "PE-International / Miljögiraff (mekanik geri dönüşüm, lif düzeyi)":
        "PE-International / Miljögiraff (mechanical recycling, fibre level)",
    "ecoinvent v3 (üst-sınır senaryosu)": "ecoinvent v3 (upper-bound scenario)",
    "Konservatif; Chapagain (virgin pamuk ~10.000 L/kg) referansına göre alt-sınır":
        "Conservative; lower bound relative to Chapagain (virgin cotton ~10,000 L/kg)",
    "Textile Exchange 2025 mertebesi": "Order of magnitude per Textile Exchange 2025",
    "Mekanik geri kazanım, virgin pamuğun tarımsal/işleme yükünü ortadan kaldırır.":
        "Mechanical recycling removes the agricultural and processing burden of virgin cotton.",
    ("Kaskad sayesinde işlenen firenin tamamı bir geri kazanım/enerji rotasına yönlendirilir; depolamaya (çöp) "
     "giden ~0. Atık önleme, geri dönüşümden ayrı raporlanır."):
        ("Thanks to the cascade, every processed offcut is routed to a recovery or energy pathway; ~0 goes to "
         "landfill. Waste prevention is reported separately from recycling."),
    ("Fabrika bazlı özet. CO₂/su yalnız EŞLEŞEN partiden (potansiyel tasarruf); gelir yalnız tamamlanan "
     "işlemlerden (gerçekleşen)."):
        ("Per-factory summary. CO₂/water from MATCHED batches only (potential savings); revenue from completed "
         "transactions only (realised)."),
    ("Ulusal çıpa ~458.000 t (Altun 2012). Katsayı rota-ağırlıklı: tüm fire tekstil-tekstile gitmez (~%48); "
     "downcycling/enerji rotaları daha düşük CO₂ sağlar → gerçekçi. Doğrusal ölçekleme. AB ESPR + Dijital Ürün "
     "Pasaportu tekstili öncelikli kategori sayar → izlenebilirlik zorunlu hâle gelir."):
        ("National anchor ~458,000 t (Altun 2012). Route-weighted coefficient: not all offcuts go textile-to-textile "
         "(~48%); downcycling and energy routes save less CO₂ → realistic. Linear scaling. The EU ESPR and Digital "
         "Product Passport make textiles a priority category → traceability becomes mandatory."),
    "Kaydırıcı senaryosu; doğrusal varsayımlar, karbon fiyatı ulusal ETS mertebesinde illüstratif.":
        "Slider scenario; linear assumptions, carbon price illustrative at the level of the national ETS.",
    "Başarıya dayalı komisyon": "Success-based commission",
    "Tamamlanan her işlemden %2–4 komisyon (yalnız eşleşme gerçekleşince).":
        "2–4% commission on every completed transaction (only when a match closes).",
    "işlem geliri": "transaction revenue",
    "ReLoop Verified aboneliği": "ReLoop Verified subscription",
    "Doğrulanmış rozet + öncelikli görünürlük + gelişmiş analitik (aylık SaaS).":
        "Verified badge + priority visibility + advanced analytics (monthly SaaS).",
    "yinelenen gelir": "recurring revenue",
    "Anonim veri lisansı": "Anonymised data licence",
    "Agrega/anonim fire endeksi ve bölgesel istatistiklerin kamu/araştırma lisansı.":
        "Public-sector / research licence for the aggregated offcut index and regional statistics.",
    "veri geliri": "data revenue",
    ("Örnek parti birim ekonomisi: komisyon geliri − doğrulama maliyeti = katkı marjı. Ticarileşme, Bakanlık "
     "protokolü çerçevesinde planlanır."):
        ("Unit economics of a sample batch: commission revenue − verification cost = contribution margin. "
         "Commercialisation is planned within a Ministry protocol."),
    "Komisyon → Verified abonelik → veri lisansı.": "Commission → Verified subscription → data licence.",
    "Her sayı varsayım+yöntem+kaynak ile sunulur; sentetik/yarı-gerçek veri.":
        "Every number comes with its assumption, method and source; synthetic / semi-real data.",
    # fiyat
    "ReLoop piyasa referans endeksi (lif×kalite×bölge). Zaman serisi pilot verisiyle dolacak.":
        "ReLoop market reference index (fibre × grade × region). The time series will fill with pilot data.",
    "İllüstratif trend (deterministik); gerçek zaman serisi pilotla gelecek.":
        "Illustrative trend (deterministic); the real time series will come from the pilot.",
    "Yetersiz veri": "Not enough data",
    "OLS (numpy) piyasa referans fiyatına uyduruldu; katsayılar gerçek regresyondan.":
        "OLS (numpy) fitted to the market reference price; coefficients come from a real regression.",
    "Hedonik regresyon önerisi; pazarlıkta başlangıç bandı.":
        "Hedonic regression suggestion; a starting band for negotiation.",
    # eşleştirme / ontoloji
    "Henüz tamamlanmış işlem yok; öğrenme için veri bekleniyor.":
        "No completed transactions yet; waiting for data to learn from.",
    "Tekstil-önce; sınırlı ve tanımlı rotalar. Genel çok-sektör platformu değil.":
        "Textile-first; a bounded set of defined routes. Not a generic multi-sector platform.",
    "Tekstilden tekstile (elyaf geri kazanımı)": "Textile to textile (fibre recovery)",
    "En yüksek değerli rota: açık döngü mekanik elyaf geri kazanımı.":
        "Highest-value route: open-loop mechanical fibre recovery.",
    "Endüstriyel silme bezi": "Industrial wiping cloth",
    "Pamuk ağırlıklı, düşük kontaminasyon; hadde/makine silme bezi.":
        "Cotton-rich, low contamination; industrial / machine wiping cloth.",
    "Otomotiv keçe / ses yalıtımı": "Automotive felt / acoustic insulation",
    "Karışık/PES ağırlıklı elyaf; iğnelenmiş keçe, panel dolgusu.":
        "Blended / polyester-rich fibre; needle-punched felt, panel filling.",
    "Yalıtım keçesi (inşaat)": "Insulation felt (construction)",
    "Isı/ses yalıtım keçesi; karışık ve kontamine lifi kabul eder.":
        "Thermal / acoustic insulation felt; accepts blended and contaminated fibre.",
    "Mobilya / şilte dolgusu": "Furniture / mattress filling",
    "Dolgu elyafı; geniş kabul.": "Filling fibre; broad acceptance.",
    "RDF / enerji geri kazanımı": "RDF / energy recovery",
    "Malzeme geri kazanımı uygun değilse; katı atık yerine fosil yakıt ikamesi.":
        "When material recovery isn't viable; replaces fossil fuel instead of going to landfill.",
    "Tekstil": "Textile",
    ("Yerleşim %100 = her fire bir geri kazanım/enerji rotasına ATANDI (çöpe ~0); hepsi tekstil-tekstile DEĞİL. "
     "RDF/enerji son çaredir (malzeme değil enerji geri kazanımı). CO₂ katkısı rota-ağırlıklı hesaplanır."):
        ("100% placement = every offcut was ASSIGNED to a recovery or energy route (~0 to landfill); NOT all of it "
         "is textile-to-textile. RDF/energy is the last resort (energy, not material, recovery). The CO₂ "
         "contribution is route-weighted."),
    "Çok sayıda küçük pre-consumer fire partisi tek tedarik lotunda birleştirildi.":
        "Many small pre-consumer offcut batches were merged into a single supply lot.",
    # kamu / açık veri
    "CC-BY 4.0 (örnek)": "CC-BY 4.0 (sample)",
    "yok (anonim/agrega)": "none (anonymous / aggregated)",
    ("Kişisel/firma verisi içermez; bölge düzeyinde toplulaştırılmıştır. Fiyat = platform piyasa referansı "
     "(satıcı rezervi değil)."):
        ("Contains no personal or company data; aggregated at regional level. Price = platform market reference "
         "(not the seller's reserve)."),
    "Araştırmacı erişimi: firma kimliği ve kesin fiyat anonimleştirilmiştir.":
        "Researcher access: company identity and exact price are anonymised.",
    # uyum
    "İstemci taraflı ön uyum kontrolü (UÇBS/TABS gönderiminden önce).":
        "Client-side pre-compliance check (before UÇBS/TABS submission).",
    ("Her işlem DMP + değişmez menşe zinciri + TABS beyanıyla kayıt içine alınır; aracıya dayalı gri ticaret "
     "şeffaf, izlenebilir kayda dönüşür."):
        ("Every transaction is brought on the record with a passport, an immutable provenance chain and a TABS "
         "declaration; broker-driven grey trade becomes a transparent, traceable record."),
    # DPP / ESPR
    "Menşe hash zincirinin en güncel hash'i; kurcalama tespiti sağlar.":
        "Latest hash of the provenance chain; enables tamper detection.",
    "Benzersiz ürün kimliği; QR/NFC ile çözülür.": "Unique product identifier; resolved via QR/NFC.",
    "Lif yüzdeleri; DMP tutarsızlık dedektörüyle doğrulanır.":
        "Fibre percentages; checked by the passport inconsistency detector.",
    "Mekanik geri dönüşümü bozan kontaminant izlenir.":
        "Tracks the contaminant that breaks mechanical recycling.",
    "Pre-consumer fire; geri kazanım rotası kaskadla belirlenir.":
        "Pre-consumer offcut; the recovery route is set by the cascade.",
    "Menşe bölgesi + değişmez olay zinciri (chain-of-custody).":
        "Region of origin + immutable event chain (chain of custody).",
    "Kalite sınıfı ve gramaj.": "Grade and fabric weight.",
    "Fiziksel taşıyıcı; herkese açık DMP sayfasına çözülür.":
        "Physical data carrier; resolves to the public passport page.",
    "ESPR veri kategorileriyle hizalı gösterim eşlemesi (akredite DPP kaydı değil).":
        "Mapping aligned with ESPR data categories (not an accredited DPP registry entry).",
    # ticaret
    "Tutarsızlık: emanet otomatik askıya alındı.": "Mismatch: escrow automatically suspended.",
    "Teslim doğrulandı; emanet çözülmeye hazır.": "Delivery verified; escrow ready to be released.",
    # kimlik doğrulama / genel hatalar
    "Yönetici anahtarı yapılandırılmamış (RELOOP_ADMIN_KEY)": "Admin key not configured (RELOOP_ADMIN_KEY)",
    "Yönetici anahtarı gerekli (X-Admin-Key başlığı)": "Admin key required (X-Admin-Key header)",
    "Geçersiz API anahtarı (X-API-Key)": "Invalid API key (X-API-Key)",
    "Geçerli X-API-Key gerekli (durum-değiştiren uç)": "A valid X-API-Key is required (state-changing endpoint)",
    "Eşzamanlı çakışma; lütfen tekrar deneyin": "Concurrent update conflict; please try again",
    "Sertifika yalnız TAMAMLANMIŞ işlem için üretilir": "Certificates are issued for COMPLETED transactions only",
    "Parti bulunamadı": "Batch not found",
    "Bildirim yok": "Notification not found",
    "Parti veya talep bulunamadı": "Batch or request not found",
    "Kabul edilecek bir teklif yok; önce teklif/karşı teklif verilmeli":
        "There is no offer to accept; place a bid or counter-offer first",
    "Kendi teklifini kabul edemezsin; karşı taraf onaylamalı":
        "You can't accept your own offer; the counterparty must confirm",
    "fabrika yok": "factory not found",
    "Demo modu kapalı (RELOOP_DEMO_MODE)": "Demo mode is disabled (RELOOP_DEMO_MODE)",
    "Demo yalnız bu bilgisayardan sıfırlanabilir": "The demo can only be reset from the host computer",
    "Referans ekosistem (80 fabrika / 250 parti / 60 talep, seed=42)":
        "Reference ecosystem (80 factories / 250 batches / 60 requests, seed=42)",
    "Yarı-gerçek ikinci koşu (gerçek coğrafya: 120/400/90, seed=2026)":
        "Semi-real second run (real geography: 120/400/90, seed=2026)",
}

# --------------------------------------------------------------------------- #
# OpenAPI / Swagger (İngilizce tarayıcıyla açan değerlendirici için)
# --------------------------------------------------------------------------- #
OPENAPI_EN: dict[str, str] = {
    "'Ne olurdu?' simülatörü (ulusal iklim/NDC, rota-ağırlıklı)": "“What if?” simulator (national climate / NDC, route-weighted)",
    "AB-DPP JSON-LD export (hash-zincirli)": "EU DPP JSON-LD export (hash-chained)",
    "AB-DPP Uyumu": "EU DPP alignment",
    "Aday DMP tutarsızlık kontrolü (kaydetmeden)": "Check a draft passport for inconsistencies (not saved)",
    "Aktörler (harita için) — satıcı/geri dönüşümcü": "Actors for the map — sellers / recyclers",
    "Atık önleme (kaskad; çöpe giden ~0)": "Waste prevention (cascade; ~0 to landfill)",
    "Açık veri: anonim/agrega bölgesel istatistik (#35)": "Open data: anonymous, aggregated regional statistics",
    "Açık veri: filtrelenebilir anonim kayıtlar (araştırmacı, #36)": "Open data: filterable anonymous records (researchers)",
    "Ağırlık öğrenme önerisi (tamamlanan işlemlerden; canlıyı değiştirmez)": "Suggested weights learned from completed deals (does not change live weights)",
    "Bildirim listesi (proaktif eşleşmeler)": "Notifications (proactive pre-matches)",
    "Bildirimi okundu işaretle": "Mark notification as read",
    "Bildirimler": "Notifications",
    "Bir parti için en iyi talep + skor kırılımı": "Best request for a batch + score breakdown",
    "Bir parti için teklif önerisi bandı": "Suggested bid band for a batch",
    "Bir talep için sıralı, açıklanabilir eşleşmeler": "Ranked, explainable matches for a request",
    "Birim ekonomisi (komisyon − doğrulama = katkı marjı)": "Unit economics (commission − verification = contribution margin)",
    "CO₂/su/enerji: virgin vs geri kazanılan": "CO₂ / water / energy: virgin vs recycled",
    "Devlet mevzuatı (UÇBS/TABS beyan tutarlılığı, atık kodu) + firma mevzuatı\n(GRS/OEKO-TEX/ZDHC'ten türetilmiş kabul kriteri) birlikte değerlendirilir.\nYasal katman sağlanmazsa ENGELLİ; firma katmanı sağlanmazsa UYARI.":
        "Government rules (UÇBS/TABS declaration consistency, waste code) and buyer rules\n(acceptance criteria derived from GRS / OEKO-TEX / ZDHC) are evaluated together.\nIf the legal layer fails → BLOCKED; if the buyer layer fails → WARNING.",
    "Formda anlık tutarsızlık denetimi için — parti kaydedilmez.": "For live inconsistency checks in the form — the batch is not saved.",
    "DMP (Dijital Malzeme Pasaportu)": "Passports (Digital Material Passport)",
    "DMP listesi": "List passports",
    "DMP tutarsızlık raporu": "Passport inconsistency report",
    "Denetim modu: aktörün tüm geçmişi": "Audit mode: an actor's full history",
    "ESPR veri kategorileri eşlemesi": "ESPR data-category mapping",
    "ESPR ↔ pasaport alan eşleme şeması": "ESPR ↔ passport field mapping schema",
    "Ekosistemi yükle/yenile (canonical | semireal)": "Load / reload the ecosystem (canonical | semireal)",
    "Emanet aç (bedel kilitlenir)": "Open escrow (funds locked)",
    "Emaneti çöz, işlemi kapat (itibar +)": "Release escrow and close the deal (reputation +)",
    "Endeks trendi (illüstratif haftalık)": "Index trend (illustrative, weekly)",
    "Eşleştirme": "Matching",
    "Eşleştirme Zekâsı": "Matching intelligence",
    "Fabrika etki panosu": "Factory impact dashboard",
    "Fire endeksi (lif×kalite×bölge, TL/kg)": "Offcut price index (fibre × grade × region, TRY/kg)",
    "Fiyat Mekanizması": "Pricing",
    "GRS ruhunda menşe zinciri PDF (chain-of-custody)": "GRS-style chain-of-custody PDF",
    "Güven & Menşe": "Trust & provenance",
    "Hash zinciri bütünlük doğrulaması": "Verify hash-chain integrity",
    "Hedonik fiyat modeli (OLS katsayıları + R²)": "Hedonic price model (OLS coefficients + R²)",
    "Herkese açık DMP sayfası (QR/NFC bunu açar)": "Public passport page (opened by QR / NFC)",
    "Kamu & Politika Etki": "Public sector & policy impact",
    "Kamu & Yönetim": "Public data & admin",
    "Kamu/OSB dashboard metrikleri (anonim-agrega)": "Public / industrial-zone dashboard metrics (anonymous, aggregated)",
    "Karbon tasarruf sertifikası (işlem bazlı)": "Carbon savings certificate (per transaction)",
    "Kaskad yerleşim (tekstil→downcycling→RDF)": "Cascade placement (textile → downcycling → RDF)",
    "Kaskad özeti (yerleşim %100; kanal kırılımı)": "Cascade summary (100% placement; channel breakdown)",
    "Kayıt & Denetim": "Compliance & audit",
    "Kayıt dışı formalizasyon sayacı": "Informal-trade formalisation counter",
    "Kör teklif / karşı teklif / kabul": "Blind bid / counter-offer / accept",
    "Küçük lotları birleştirerek talebi karşıla": "Merge small lots to fill a request",
    "Menşe: pasaport + zaman tüneli + doğrulama": "Provenance: passport + timeline + verification",
    "NDC ulusal projeksiyon (rota-ağırlıklı CO₂; benimseme slider)": "National NDC projection (route-weighted CO₂; adoption slider)",
    "Neden eşleşmedi (sert filtre gerekçeleri)": "Why not matched (hard-filter reasons)",
    "Pareto: karbon/maliyet/mesafe/değer + cephe": "Pareto: carbon / cost / distance / value + front",
    "Parti QR (PNG)": "Batch QR (PNG)",
    "Parti QR (SVG, herkese açık DMP'ye)": "Batch QR (SVG, links to the public passport)",
    "Pasaport hash zinciri (menşe geçmişi)": "Passport hash chain (provenance history)",
    "Proaktif: üretim planından fire tahmini + alıcı bildirimi": "Proactive: forecast offcuts from the production plan + notify buyers",
    "Satıcı sevkiyatı yaptı": "Seller marks the batch as shipped",
    "Sağlık + kimlik": "Health + identity",
    "Sağlık kontrolü": "Health check",
    "Sistem": "System",
    "Talep": "Requests",
    "Talep listesi": "List requests",
    "Tek DMP": "Get a passport",
    "Tek talep": "Get a request",
    "Teslim + doğrulama (tutarsızsa emanet askıya alınır)": "Delivery + verification (escrow suspended on mismatch)",
    "Ticari Zincir": "Trade rail",
    "Uyuşmazlık aç": "Open a dispute",
    "Uyuşmazlığı çöz (release=teslim geçerli / refund=iade)": "Resolve a dispute (release = delivery accepted / refund)",
    "UÇBS/TABS uyum kontrolü": "UÇBS/TABS compliance check",
    "Yeni DMP oluştur": "Create a passport",
    "Çapraz sektör downcycling rotaları (şeffaflık)": "Cross-sector downcycling routes (transparency)",
    "Çift mevzuat uygunluğu: parti × alıcı firma (UYGUN/UYARI/ENGELLİ)": "Two-layer eligibility: batch × buyer (ELIGIBLE / WARNING / BLOCKED)",
    "Önerilen fiyat + %90 güven aralığı": "Suggested price + 90% confidence band",
    "Üç katmanlı gelir modeli": "Three-layer revenue model",
    "İşlem aç (eşleşen parti-talep)": "Open a transaction (matched batch ↔ request)",
    "İşlem detayı + teklif geçmişi": "Transaction detail + bid history",
    "İşlem listesi": "List transactions",
    "Şeffaflık: varsayım + yöntem + kaynak": "Transparency: assumptions + method + sources",
    "Demo: örnek ekosistemi sıfırla (yalnız demo modunda)": "Demo: reset the sample ecosystem (demo mode only)",
}
EXACT.update(OPENAPI_EN)


# --------------------------------------------------------------------------- #
# Değişken içeren metinler (regex → şablon)
# --------------------------------------------------------------------------- #
def _num(s: str) -> str:
    """'130.805' (TR binlik) → '130,805' (EN binlik)."""
    return s.replace(".", ",")


PATTERNS: list[tuple[re.Pattern, Any]] = [
    (re.compile(r"^([\d.,–\- ]+) TL/kg$"), r"\1 TRY/kg"),
    (re.compile(r"^DMP (\S+) bulunamadı$"), r"Passport \1 not found"),
    (re.compile(r"^DMP (\S+) yok$"), r"Passport \1 not found"),
    (re.compile(r"^Talep (\S+) bulunamadı$"), r"Request \1 not found"),
    (re.compile(r"^İşlem (\S+) bulunamadı$"), r"Transaction \1 not found"),
    (re.compile(r"^İşlem (\S+) yok$"), r"Transaction \1 not found"),
    (re.compile(r"^Fabrika (\S+) yok$"), r"Factory \1 not found"),
    (re.compile(r"^Fabrika '(.+)' bulunamadı$"), r"Factory '\1' not found"),
    (re.compile(r"^'(.+)' rolü devlet/denetim görünümüne erişemez$"), r"Role '\1' cannot access the government / audit view"),
    (re.compile(r"^'(.+)' rolü bu işlemi yapamaz \(çıkar çatışması koruması\)$"), r"Role '\1' cannot perform this action (conflict-of-interest guard)"),
    (re.compile(r"^'(.+)' rolü bu işlemi yapamaz$"), r"Role '\1' cannot perform this action"),
    (re.compile(r"^'(.+)' rolü bu durumda uyuşmazlık açamaz$"), r"Role '\1' cannot open a dispute in this state"),
    (re.compile(r"^İşlem durumu '(.+)'; beklenen: (.+)$"), r"Transaction state is '\1'; expected: \2"),
    (re.compile(r"^Parti (\S+) ↔ talep (\S+) eşleşmiyor: (.+)$"), r"Batch \1 ↔ request \2 do not match: \3"),
    (re.compile(r"^Parti (\S+) satılmış; yeni işleme kapalı$"), r"Batch \1 is sold; closed to new transactions"),
    (re.compile(r"^Parti (\S+) için zaten aktif işlem var \((\S+)\)$"), r"Batch \1 already has an active transaction (\2)"),
    (re.compile(r"^Kimliğin '(.+)'; '(.+)' rolüyle teklif veremezsin$"), r"You are authenticated as '\1'; you can't bid as '\2'"),
    (re.compile(r"^(.+): ~(\d+) kg (\S+) firesi öngörülüyor \(uyum %(\d+)\)\.$"),
     r"\1: ~\2 kg of \3 offcuts forecast (fit \4%)."),
    (re.compile(r"^(.+) için önümüzdeki dönemde ~(\d+) kg (\S+) firesi öngörülüyor; (\d+) alıcı önceden bilgilendirilebilir\.$"),
     r"\1 is forecast to produce ~\2 kg of \3 offcuts next period; \4 buyers can be notified in advance."),
    (re.compile(r"^Bu senaryo yıllık ~([\d.]+) ton CO₂e azaltımına ve ~([\d.]+) TL karbon kredi değerine karşılık gelir "
                r"\(kurulmakta olan ulusal ETS fiyatıyla değerlenir\); Türkiye'nin 2030 NDC ve 2053 net-sıfır yoluna ölçülebilir katkı\.$"),
     lambda m: (f"This scenario equals ~{_num(m.group(1))} t of CO₂e reduction per year and ~{_num(m.group(2))} TRY "
                f"of carbon-credit value (priced at the emerging national ETS level) — a measurable contribution to "
                f"Türkiye's 2030 NDC and 2053 net-zero pathway.")),
    (re.compile(r"^Ekosistem yüklendi: (.+)$"), r"Ecosystem loaded: \1"),
]


def tr_en(text: str) -> str:
    if text in EXACT:
        return EXACT[text]
    for rx, rep in PATTERNS:
        m = rx.match(text)
        if m:
            return rep(m) if callable(rep) else m.expand(rep)
    return text


def translate(obj: Any) -> Any:
    if isinstance(obj, str):
        return tr_en(obj)
    if isinstance(obj, list):
        return [translate(x) for x in obj]
    if isinstance(obj, dict):
        return {k: translate(v) for k, v in obj.items()}
    return obj
