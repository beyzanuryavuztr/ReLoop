<p align="center">
  <img src="docs/demo.gif" alt="ReLoop demo — genel bakış, pasaport, pazar, menşe, kamu panosu" width="100%">
</p>

<h1 align="center">ReLoop</h1>

<p align="center"><b>Her fireye bir pasaport. Her pasaporta bir alıcı.</b><br>
Üretim öncesi tekstil firesi için Dijital Malzeme Pasaportu, açıklanabilir eşleştirme ve kamu raporlaması.</p>

<p align="center"><a href="https://github.com/beyzanuryavuztr/ReLoop/actions/workflows/ci.yml"><img src="https://github.com/beyzanuryavuztr/ReLoop/actions/workflows/ci.yml/badge.svg" alt="CI"></a></p>

<p align="center">
  🏆 <b>TEKNOFEST 2026 Sıfır Atık ve Döngüsel Ekonomi Yarışması — Birincilik</b> (Endüstriyel Atık Yönetimi ve Yeniden Kullanım)<br>
  <a href="README.md">English</a> · <a href="#nasıl-çalıştırılır">Nasıl çalıştırılır?</a> · <a href="#dürüstlük-notu">Dürüstlük notu</a>
</p>

---

**Takım:** Arge-T ZeroCode · **Takım ID:** 1003758 · **Başvuru ID:** 538788

## Problem

Türkiye'nin tekstil fabrikaları her yıl yüz binlerce ton **üretim öncesi fire** üretiyor (ulusal çıpa ~458.000 t, Altun 2012). Bu firenin çoğu temiz ve geri kazanılabilir, ama alıcıya ulaşmıyor:

- **Alıcı neyi aldığına güvenemiyor.** Lif kompozisyonu elle beyan ediliyor; %1 elastan bile mekanik geri dönüşüm partisini bozabiliyor.
- **Ticaret aracıyla dönüyor.** Aracı komisyon alıyor, fiyatı opak tutuyor ve ödeme ile teslim riskini taraflara bırakıyor.
- **Devlet neyin üretildiğini görüyor, neyin geri kazanıldığını görmüyor.** UÇBS/TABS atık beyanını kaydediyor; malzemenin nereye gittiğini kaydetmiyor.

## ReLoop ne yapar?

1. **Fire → pasaport.** Fabrika partiyi fotoğraflar ve kompozisyonunu beyan eder. ReLoop bir **Dijital Malzeme Pasaportu (DMP)** üretir ve tutarsızlıkları anında yakalar.
2. **Açıklanabilir eşleştirme.** Önce sert filtreler uygulanır, ardından altı bileşenli kademeli bir skor hesaplanır. Her eşleşme tam kırılımıyla gösterilir.
3. **Kör teklif → escrow.** Kimlikler anlaşmaya kadar gizlidir. Ödeme, teslim doğrulanana dek emanette tutulur; bu yüzden platformu atlamak taraflara avantaj sağlamaz.
4. **Kurcalanamayan menşe.** Her olay bir **SHA-256 hash zincirine** eklenir. QR/NFC herkese açık pasaport sayfasını açar; GRS ruhunda belge ve AB DPP JSON-LD üretilir.
5. **Kamu verisi.** Bakanlık için anonim ve agrega raporlama: şeması doğrulanmış UÇBS/TABS yükü. Firma kimliği ve fiyat hiçbir zaman paylaşılmaz.

| | |
|---|---|
| ![Pazar](docs/screenshots/marketplace.png) | ![Pasaport](docs/screenshots/passport.png) |
| ![Menşe](docs/screenshots/provenance.png) | ![Kamu panosu](docs/screenshots/dashboard-light.png) |

## Arayüz — 12 sekme (Firma 9 · Kamu 4)

7 sekme gömülü veriyle çevrimdışı çalışır. 5 sekme (Menşe, Fiyat, Görüntü Zekâsı, Optimizasyon, Etki) canlı backend ister.

- **TR/EN**: arayüz, API mesajları, herkese açık pasaport sayfası, PDF'ler ve Swagger iki dilde.
- **Koyu/açık tema.** Stantta koyu tema varsayılan.
- **Sunum modu** (*Sunum* düğmesi ya da `?present=1`): büyük tipografi, tam ekran, `←` `→` ile sekme geçişi.
- **Demoyu sıfırla** düğmesi örnek duruma döndürür.
- **Dürüst etiketler:** sentetik veri **Demo verisi**, henüz canlı olmayan entegrasyonlar **Planlanan** olarak işaretli.

## Nasıl çalıştırılır?

**Gereken:** Python 3.9+. İnternet yalnız ilk kurulumda gerekir.

| | Windows | macOS |
|---|---|---|
| **Normal** | `baslat_windows.bat` dosyasına çift tıkla | `baslat_mac.command` dosyasına çift tıkla |
| **Stant modu** (telefonlar QR okutabilir) | `baslat_stant_windows.bat` | `baslat_stant_mac.command` |

Başlatıcı sanal ortamı kurar, boş bir port bulur ve tarayıcıda **http://127.0.0.1:8000/app** adresini açar. Kapatmak için pencereyi kapatın.

- **Stant modu:** sunucuyu yerel ağa açar ve QR kodlarına bilgisayarın ağ adresini yazar. **Aynı Wi-Fi'daki** (telefon hotspot'u da olur) ziyaretçi, QR'ı okutup pasaport sayfasını telefonunda açar. İnternete hiçbir şey yayınlanmaz.
- **Kalıcı internet linki (tek tık):** [![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/beyzanuryavuztr/ReLoop). Render'ın ücretsiz planında herkese açık bir HTTPS adresi üretir; 12 sekmenin tamamı canlı olur, QR kodları her telefondan açılır.
- **Sorun giderme:** [`BASLAT_OKU.txt`](BASLAT_OKU.txt).

## Testler

```bash
cd backend && pip install -r requirements-dev.txt && pytest -q   # 73 test
python build_app.py && node parite_testi.js                        # 20 Python ↔ JS parite kontrolü
python i18n/check_i18n.py                                          # TR/EN sözlük tutarlılığı
```

## Eşleştirme formülü

**Aşama 1 — sert filtre:** elastan eşik altında · miktar ≥ 100 kg · kalite taban üzeri · pamuk ≥ istenen · fiyat ≤ tavan · mesafe ≤ 200 km · gerekiyorsa doğrulama.

**Aşama 2 — kademeli skor (0–1):**
`MatchScore = 0.30×lif + 0.20×lojistik + 0.15×miktar + 0.15×fiyat + 0.10×kalite + 0.10×güven`

## Dürüstlük notu

- **Veriler sentetiktir** (80 fabrika, 250 parti, 60 talep; seed = 42). Gerçek coğrafyalı ikinci bir yarı-gerçek veri seti de vardır.
- **Etki metrikleri varsayım etiketlidir** (CO₂ 1,6 kg/kg konservatif, su ~2.100 L/kg; lif düzeyi) ve kaynaklıdır. Akredite ölçüm, karbon kredisi ya da GRS sertifikası değildir.
- **Kamu panosu** ulusal sentetik tabanı gösterir: **110/250 eşleşme · %44 başarı · 80,6 ton yönlendirilen · %80 ortalama skor**.
- **Kavram kanıtı olan kısımlar:**
  - Görüntü zekâsındaki lif ailesi tahmini.
  - UÇBS/TABS canlı iletimi (**planlanan**; şema doğrulaması gerçektir).

## Motor dosyaları

| Dosya | İçerik |
|---|---|
| `reloop.py` | Ontoloji, DMP tutarsızlık kontrolü, iki aşamalı eşleştirme, çift mevzuat |
| `seed.py` | Sentetik seed: 80 fabrika, 250 fire partisi, 60 alıcı talebi (deterministik) |
| `ui/`, `i18n/` | Arayüz kaynağı ve TR/EN çeviri dosyaları |
| `build_app.py` | `ui/` + çeviriler + fontlar + veri → `reloop_app.html` (tek dosya) |
| `parite_testi.js` | JS motoru == Python motoru doğrulaması (20 kontrol) |
| `backend/` | FastAPI, Alembic, testler, Docker |

## Takım

| Rol | İsim | Sorumluluk |
|---|---|---|
| Danışman | Dr. Öğr. Üyesi Tuğçem Partal | Mimari ve algoritma gözetimi, mevzuat uyumu |
| Takım Kaptanı | Beyzanur Yavuz | Koordinasyon, iş modeli, arka uç/API |
| Üye | Şevval Asi | Yazılım mimarisi, eşleştirme motoru, arayüz |
| Üye | Zehra Ürkmez | Matematiksel modelleme, veri analizi |

## Lisans

© 2026 Arge-T ZeroCode. **Tüm hakları saklıdır.** ReLoop değerlendirme amacıyla görüntülenebilir ve çalıştırılabilir; diğer her kullanım yazılı izin gerektirir. Bkz. [`LICENSE`](LICENSE). Gömülü font ve kütüphanelerin lisansları: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
