"use strict";
const RELOOP = __RELOOP_DATA__;

/* ---------------- Ortam + kalıcı tercihler ----------------
   Parite testi bu betiği DOM'suz bir VM'de çalıştırır → tarayıcı API'leri hep korumalı. */
const HAS_DOM = typeof document !== 'undefined' && !!document.documentElement;
function pref(k, v){
  try{ if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); }
  catch(e){}
  return null;
}

// URL parametreleri (?theme=light&lang=en&tab=pazar&persona=kamu&present=1) — stant ve ekran görüntüsü için
const QS = (function(){ const o={}; try{ if (typeof location!=='undefined' && typeof URLSearchParams==='function'){
  const q=new URLSearchParams(location.search); for (const k of ['theme','lang','tab','persona','present','tour']) { const v=q.get(k); if (v) o[k]=v; } } }catch(e){}
  return o; })();

/* ---------------- Dil (TR/EN) — metinler i18n/*.json'dan gelir ----------------
   t("anahtar", {degisken}) → aktif dildeki metin; yoksa TR'ye, o da yoksa anahtara düşer.
   Sayılar/tarihler Intl ile dile göre biçimlenir; yüzde: TR "%44", EN "44%". */
const I18N = __RELOOP_I18N__;
let LANG = 'tr';
function t(key, v){
  const s = (I18N[LANG] && I18N[LANG][key]) ?? (I18N.tr && I18N.tr[key]) ?? key;
  return v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s;
}
function cur(){ return LANG === 'tr' ? 'TL' : 'TRY'; }   // para birimi etiketi
// Sayıya duyarlı metin: n===1 ise "anahtar.one" (varsa) kullanılır → "1 link" / "2 links"
function tn(key, n, v){ const k1 = key + '.one'; const use = (n === 1 && I18N[LANG] && I18N[LANG][k1]) ? k1 : key;
  return t(use, Object.assign({n}, v || {})); }
function pc(n){ return LANG === 'tr' ? '%' + n : n + '%'; }          // yüzde biçimi
function tData(s){ const m = I18N[LANG] && I18N[LANG]._data; return (m && s && m[s]) || s; }  // veri metinleri (firma türü, kaynak…)
function kumasAd(k){ return t('fabric.' + k) === 'fabric.' + k ? k : t('fabric.' + k); }
function initialLang(){
  const q = QS.lang, s = pref('reloop_lang');
  if (q === 'tr' || q === 'en') return q;
  if (s === 'tr' || s === 'en') return s;
  return 'en';   // stant/uluslararası varsayılan
}

/* ---------------- Tema (koyu varsayılan; seçim hatırlanır) ---------------- */
let curTheme = 'dark';
function applyTheme(t){
  curTheme = (t === 'light') ? 'light' : 'dark';
  if (!HAS_DOM) return;
  document.documentElement.setAttribute('data-theme', curTheme);
  const m = document.querySelector('meta[name=theme-color]');
  if (m && m.setAttribute) m.setAttribute('content', curTheme === 'dark' ? '#0A0B0D' : '#F7F6F2');
  const b = document.getElementById('theme-btn');
  if (b) b.innerHTML = icon(curTheme === 'dark' ? 'sun' : 'moon', 17);
}
function toggleTheme(){ applyTheme(curTheme === 'dark' ? 'light' : 'dark'); pref('reloop_theme', curTheme); }

/* ---------------- Canlı backend API katmanı (opsiyonel) ----------------
   Gerçek FastAPI backend AÇIKSA "canlı" sekmeler (Optimizasyon/Fiyat/Etki/Menşe/Görüntü)
   ondan beslenir. Kapalıysa bu sekmeler "backend'e bağlanın" der; mevcut 7 sekme
   gömülü veriyle çevrimdışı çalışmaya devam eder. ?api=... ile adres override.
   parite VM'ini bozmamak için tüm tarayıcı-global erişimleri guard'lı. */
let API_BASE = "http://127.0.0.1:8000";
let API_LIVE = false;
try {
  if (typeof location !== "undefined") {
    // Sayfa backend'in kendisinden (http/https) açıldıysa API'yi aynı origin kabul et:
    // böylece `?api=` vermeye gerek kalmaz, CORS yok, 12 sekme de canlı gelir.
    if (location.protocol === "http:" || location.protocol === "https:") {
      API_BASE = location.origin;
    }
    if (typeof URLSearchParams !== "undefined") {
      const a = new URLSearchParams(location.search).get("api");  // elle override her zaman kazanır
      if (a) API_BASE = a.replace(/\/+$/, "");
    }
  }
} catch (e) {}
async function apiGet(path) {
  const r = await fetch(API_BASE + path, { mode: "cors", headers: { "Accept-Language": LANG } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
// Arayüzün canlı POST'ları üretici/satıcı işidir (DMP oluştur, fire tahmini) →
// demo satıcı anahtarıyla kimliklenir (backend require_auth AÇIK). Anahtar demo'dur
// (README'de); üretimde gerçek anahtar dağıtılır.
const DEMO_API_KEY = "demo-seller-key";
async function apiPost(path, body) {
  const r = await fetch(API_BASE + path, { method: "POST", mode: "cors",
    headers: { "Content-Type": "application/json", "X-API-Key": DEMO_API_KEY, "Accept-Language": LANG },
    body: JSON.stringify(body) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
// Canlı gerektiren sekmeler için ortak "backend kapalı" mesajı
function needBackend(host, ne) {
  host.innerHTML = '<div class="card pad" style="text-align:center;padding:48px 24px">'
    + '<div style="width:52px;height:52px;margin:0 auto 14px;border-radius:14px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent)">' + icon('database', 24) + '</div>'
    + '<div style="font-size:1.25rem;font-weight:700;letter-spacing:-.02em">' + t('need.title', {tab: ne}) + '</div>'
    + '<p class="muted" style="margin:10px auto 0;max-width:62ch;line-height:1.7">' + t('need.body') + '</p>'
    + '<p class="muted small dev-only" style="margin:8px 0 0">' + t('need.manual') + '</p></div>';
}
const LIVE_TABS = new Set(["optim", "fiyat", "etki", "mense", "goruntu"]);
let curTab = "genel";

/* ---------------- Kullanıcı kayıtları (kalıcı — localStorage) ---------------- */
let userPartiler = [];
try { userPartiler = JSON.parse(localStorage.getItem('reloop_kayitlar') || '[]') || []; }
catch(e){ userPartiler = []; }
function kayitlariKaydet(){ try{ localStorage.setItem('reloop_kayitlar', JSON.stringify(userPartiler)); }catch(e){} }
// Pazar/eşleştirme hem platform ekosistemini hem kullanıcı kayıtlarını görür.
// (Kamu Dashboard, taban ekosistem anlık görüntüsünü sabit tutar.)
// Tekstil pazarı yalnız tekstil partilerini görür; diğer akış kayıtları (pilot)
// tekstil eşleştirmesine karışmaz.
function tumPartiler(){ return RELOOP.partiler.concat(userPartiler.filter(p=>!p.cat||p.cat==='tekstil')); }

/* ---------------- MOTOR (reloop.py birebir yansıması) ---------------- */
const C = RELOOP.sabit, W = RELOOP.agirlik;
const clamp01 = x => x < 0 ? 0 : (x > 1 ? 1 : x);
const r4 = x => Math.round(x * 1e4) / 1e4;

function haversine(aLat, aLon, bLat, bLon){
  const R = 6371, rad = d => d * Math.PI / 180;
  const dLat = rad(bLat - aLat), dLon = rad(bLon - aLon);
  const h = Math.sin(dLat/2)**2 + Math.cos(rad(aLat))*Math.cos(rad(bLat))*Math.sin(dLon/2)**2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function tutarsizlik(p){
  const u = [], ar = C.gramaj_aralik[p.kumas];
  if (ar && !(ar[0] <= p.gramaj && p.gramaj <= ar[1]))
    u.push(t('inc.gsm', {g: p.gramaj, k: kumasAd(p.kumas), lo: ar[0], hi: ar[1]}));
  const bek = C.beklenen_lif[p.kumas];
  if (bek === "polyester" && p.pamuk > 50) u.push(t('inc.expPoly', {k: kumasAd(p.kumas), v: pc(Math.round(p.pamuk))}));
  if (bek === "pamuk" && p.polyester > 50) u.push(t('inc.expCotton', {k: kumasAd(p.kumas), v: pc(Math.round(p.polyester))}));
  if (Math.abs((p.pamuk + p.polyester + p.elastan) - 100) > 0.5) u.push(t('inc.sum'));
  return u;
}
function sertFiltre(p, tl){
  if (p.elastan > Math.min(tl.max_elastan, C.elastan_esik)) return [false, t('hf.elastane', {v: pc(p.elastan.toFixed(1))})];
  if (p.miktar_kg < C.min_miktar) return [false, t('hf.qty', {v: fmt(p.miktar_kg), min: fmt(C.min_miktar)})];
  if (C.kalite_sira[p.kalite] < C.kalite_sira[tl.min_kalite]) return [false, t('hf.grade', {v: p.kalite, min: tl.min_kalite})];
  if (p.pamuk < tl.min_pamuk) return [false, t('hf.cotton', {v: pc(Math.round(p.pamuk)), min: pc(Math.round(tl.min_pamuk))})];
  if (p.min_fiyat > tl.max_fiyat) return [false, t('hf.price', {v: p.min_fiyat, max: tl.max_fiyat})];
  const d = haversine(p.lat, p.lon, tl.lat, tl.lon);
  if (d > C.mesafe_yaricap) return [false, t('hf.dist', {v: Math.round(d), max: C.mesafe_yaricap})];
  if (tl.dogrulanmis_ister && !p.dogrulanmis) return [false, t('hf.verified')];
  return [true, t('hf.pass')];
}
function guvenSkoru(itibar, dogrulanmis, tutarli){
  return r4(clamp01(0.55*itibar + 0.30*(dogrulanmis?1:0) + 0.15*(tutarli?1:0)));
}
function skorla(p, t){
  const d = haversine(p.lat, p.lon, t.lat, t.lon);
  const tutarli = tutarsizlik(p).length === 0;
  const bilesen = {
    lif:      r4(clamp01(p.pamuk/100 - 0.30*p.polyester/100 - 1.5*p.elastan/100)),
    lojistik: r4(clamp01(1 - d / C.mesafe_yaricap)),
    miktar:   r4(Math.min(1, p.miktar_kg / t.ihtiyac_kg)),
    fiyat:    p.min_fiyat > t.max_fiyat ? 0 : r4(clamp01(0.5 + 0.5*Math.min(1, ((t.max_fiyat-p.min_fiyat)/t.max_fiyat)/0.30))),
    kalite:   C.kalite_skor[p.kalite],
    guven:    guvenSkoru(p.itibar, p.dogrulanmis, tutarli),
  };
  return {parti:p, talep:t, mesafe_km:d, bilesen, tutarli};
}
const matchScore = b => Object.keys(W).reduce((s,k)=> s + W[k]*b[k], 0);
const katki = b => { const o={}; for(const k in W) o[k]=W[k]*b[k]; return o; };

/* Çift mevzuat uygunluğu (reloop.py uygunluk() aynası): YASAL katman uymazsa
   ENGELLİ; FIRMA katmanı uymazsa UYARI; ikisi de ✓ ise UYGUN. */
function uygunluk(p, tl){
  const tutarli = tutarsizlik(p).length === 0;
  const AK = C.atik_kodu || "04 02 22";
  const yasal = [
    {kural: t('cmp.declOk'), ok: tutarli,
     detay: tutarli ? t('cmp.declOkD', {ak: AK}) : t('cmp.declBadD')},
    {kural: t('cmp.code', {ak: AK}), ok: true, detay: t('cmp.codeD')},
  ];
  const firma = [
    {kural: t('cmp.elas', {v: pc((tl.max_elastan||0).toFixed(0))}), ok: p.elastan <= tl.max_elastan, detay: t('cmp.elasD', {v: pc(p.elastan.toFixed(1))})},
    {kural: t('cmp.cot', {v: pc(Math.round(tl.min_pamuk))}), ok: p.pamuk >= tl.min_pamuk, detay: t('cmp.cotD', {v: pc(Math.round(p.pamuk))})},
    {kural: t('cmp.grade', {v: tl.min_kalite}), ok: C.kalite_sira[p.kalite] >= C.kalite_sira[tl.min_kalite], detay: t('cmp.gradeD', {v: p.kalite})},
  ];
  if ((tl.min_lot_kg||0) > 0) firma.push({kural: t('cmp.lot', {v: fmt(Math.round(tl.min_lot_kg))}), ok: p.miktar_kg >= tl.min_lot_kg, detay: t('cmp.lotD', {v: fmt(Math.round(p.miktar_kg))})});
  const cert = tl.sertifika_ister || [];
  if (tl.izlenebilirlik_ister || cert.includes("GRS")){
    const std = cert.includes("GRS") ? t('cmp.grsChain') : t('cmp.trace');
    firma.push({kural: t('cmp.origin', {std}), ok: !!p.dogrulanmis, detay: p.dogrulanmis ? t('cmp.originY') : t('cmp.originN')});
  }
  const yasal_ok = yasal.every(k=>k.ok), firma_ok = firma.every(k=>k.ok);
  const verdict = !yasal_ok ? "ENGELLİ" : (firma_ok ? "UYGUN" : "UYARI");   // iç kod (parite) — gösterimde çevrilir
  return {verdict, yasal, firma, yasal_ok, firma_ok,
          firma_adi:tl.firma_adi||tl.alici, firma_tur:tl.firma_tur||"", sertifika:cert, kaynak:tl.kaynak||""};
}
function firmalar(){   // benzersiz alıcı firmalar (kriter FIRMALAR'dan; talepte tekrar eder)
  const seen={}, out=[];
  for(const t of RELOOP.talepler){ const k=t.firma_adi||t.alici; if(!seen[k]){seen[k]=1; out.push(t);} }
  return out;
}
const _MV_SINIF={"UYGUN":"ok","UYARI":"warn","ENGELLİ":"block"};
function initMevzuat(){
  const sel=document.getElementById('mv-parti'); if(!sel) return;
  const prev = sel.value;
  sel.innerHTML=tumPartiler().map(p=>`<option value="${escH(p.id)}">${escH(p.id)} · ${escH(kumasAd(p.kumas))} · ${t('w.cottonPct', {v: pc(Math.round(p.pamuk))})} · ${escH(p.kalite)}${p.dogrulanmis?' · '+t('w.verified'):''}</option>`).join('');
  if (prev && tumPartiler().some(p=>p.id===prev)) sel.value = prev;
  sel.onchange=()=>renderMevzuat(sel.value);
  renderMevzuat(sel.value);
}
function renderMevzuat(pid){
  const p=tumPartiler().find(x=>x.id===pid); const root=document.getElementById('mv-root'); if(!p||!root) return;
  const firms=firmalar().map(tl=>({tl,u:uygunluk(p,tl)}));
  const nOk=firms.filter(f=>f.u.verdict==='UYGUN').length;
  const nWarn=firms.filter(f=>f.u.verdict==='UYARI').length;
  const nBlk=firms.filter(f=>f.u.verdict==='ENGELLİ').length;
  const yasalHatali=firms.length>0 && firms[0].u.yasal_ok===false;   // yasal parti-düzeyinde
  let h=`<div class="mv-sum">`
    +`<span class="mv-pill ok">${icon('check',13)} ${nOk} ${t('verdict.UYGUN')}</span>`
    +`<span class="mv-pill warn">${nWarn} ${t('verdict.UYARI')}</span>`
    +`<span class="mv-pill block">${nBlk} ${t('verdict.ENGELLİ')}</span></div>`;
  if(yasalHatali){
    const y=firms[0].u.yasal.find(k=>!k.ok);
    h+=`<div class="mv-legal"><b>⛔ ${t('mv.legalBlock')}</b> ${escH(y?y.detay:t('mv.declInvalid'))}. ${t('mv.legalBlockD')}</div>`;
  }
  const sira={UYGUN:0,UYARI:1,"ENGELLİ":2};
  firms.sort((a,b)=>sira[a.u.verdict]-sira[b.u.verdict]);
  for(const {u} of firms){
    const cls=_MV_SINIF[u.verdict];
    const certChips=(u.sertifika||[]).map(c=>`<span class="tag">${escH(c)}</span>`).join('');
    const kurallar=[...u.yasal,...u.firma].map(k=>
      `<div class="mv-krule"><span class="${k.ok?'mv-ok':'mv-no'}">${k.ok?'✓':'✗'}</span>`
      +`<span>${escH(k.kural)} — <span class="muted">${escH(k.detay)}</span></span></div>`).join('');
    h+=`<div class="mv-firm"><h4><span class="mv-pill ${cls}">${escH(t('verdict.'+u.verdict))}</span> `
      +`${escH(tData(u.firma_adi))} <span class="small muted" style="font-weight:400">${escH(tData(u.firma_tur))}</span> ${certChips}</h4>`
      +kurallar
      +(u.kaynak?`<div class="small muted" style="margin-top:8px;font-style:italic">${t('mv.source')}: ${escH(tData(u.kaynak))}</div>`:'')
      +`</div>`;
  }
  root.innerHTML=h;
}

function adaylar(t){
  const out = [];
  for (const p of tumPartiler()){
    if (!sertFiltre(p, t)[0]) continue;
    const s = skorla(p, t);
    out.push({skor: matchScore(s.bilesen), p, s});
  }
  out.sort((a,b)=> b.skor - a.skor);
  return out;
}
function enIyiEslesme(p){
  let best = null;
  for (const t of RELOOP.talepler){
    if (!sertFiltre(p, t)[0]) continue;
    const sc = matchScore(skorla(p, t).bilesen);
    if (!best || sc > best.skor) best = {skor: sc, t};
  }
  return best;
}

/* ---------------- Yardımcı görseller ---------------- */
const pct = x => Math.round(x*100);
function numLocale(){ return LANG === 'en' ? 'en-US' : 'tr-TR'; }
function fmtDate(v){ try{ const d=new Date(v); if(isNaN(d)) return ''+v;
  return d.toLocaleString(numLocale(),{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}); }catch(e){ return ''+v; } }
const fmt = (x,d=0) => x.toLocaleString(numLocale(),{minimumFractionDigits:d, maximumFractionDigits:d});
const el = (tag, cls, html) => { const e=document.createElement(tag); if(cls)e.className=cls; if(html!=null)e.innerHTML=html; return e; };
function toast(msg, tip){
  if (!HAS_DOM) return;
  let root=document.getElementById('toast-root');
  if(!root){ root=el('div'); root.id='toast-root'; root.setAttribute('role','status'); root.setAttribute('aria-live','polite'); document.body.appendChild(root); }
  const ikon = tip==='ok'?icon('check'):(tip==='err'?icon('x'):(tip==='warn'?icon('alert'):icon('info')));
  const box=el('div','toast'+(tip?' '+tip:''),`<span class="ico">${ikon}</span><span>${msg}</span>`);
  root.appendChild(box);
  requestAnimationFrame(()=> box.classList.add('show'));
  setTimeout(()=>{ box.classList.remove('show'); setTimeout(()=>box.remove(),320); }, 2800);
}

/* ---------------- İkon seti (inline SVG, emoji yerine — tutarlı & profesyonel) ---------------- */
const ICON = {
  camera:  '<path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.2"/>',
  target:  '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/>',
  lock:    '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  shield:  '<path d="M12 3l7 3v5c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  truck:   '<path d="M3 6h11v9H3z"/><path d="M14 9h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.7"/><circle cx="17" cy="18" r="1.7"/>',
  database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  factory: '<path d="M3 21V10l6 4V10l6 4V6l6 3v12z"/><path d="M3 21h18"/><path d="M8 17h2M13 17h2"/>',
  building:'<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16"/><path d="M15 9h3a2 2 0 0 1 2 2v10"/><path d="M4 21h18"/><path d="M8 7h3M8 11h3M8 15h3"/>',
  search:  '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  check:   '<path d="M20 6 9 17l-5-5"/>',
  x:       '<path d="M6 6l12 12M18 6 6 18"/>',
  alert:   '<path d="M12 3 2 20h20z"/><path d="M12 10v5M12 18h.01"/>',
  info:    '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  leaf:    '<path d="M4 20c0-9 7-15 16-15 0 9-6 16-15 16a6 6 0 0 1-1-1z"/><path d="M4 20c3-5 7-8 11-9"/>',
  drop:    '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  bag:     '<path d="M6 8h12l-1 12H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  coins:   '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.7 2.7 3 6 3"/><ellipse cx="15" cy="14" rx="6" ry="3"/><path d="M9 14v3c0 1.7 2.7 3 6 3s6-1.3 6-3v-3"/>',
  star:    '<path d="m12 4 2.3 4.7 5.2.8-3.7 3.6.9 5.1L12 15.8 7.3 18.3l.9-5.1L4.5 9.5l5.2-.8z"/>',
  sun:     '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:    '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  layers:  '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  link:    '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  file:    '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  reset:   '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  route:   '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/>',
};
function icon(name, size=18){
  const p = ICON[name] || '';
  return `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" `+
    `stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

/* ---------------- Sayı count-up animasyonu (premium his) ---------------- */
function countUp(elm, target, dec=0, dur=1300){
  const f = v => v.toLocaleString(numLocale(),{minimumFractionDigits:dec,maximumFractionDigits:dec});
  elm.textContent = f(target);   // önce nihai değer (animasyon yoksa da doğru)
  if (typeof requestAnimationFrame!=='function' || typeof performance==='undefined') return;
  if (HAS_DOM && typeof matchMedia==='function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const run = () => {
    const t0 = performance.now();
    const tick = now => { const p=Math.min(1,(now-t0)/dur), e=1-Math.pow(1-p,4);
      elm.textContent = f(p<1 ? target*e : target); if(p<1) requestAnimationFrame(tick); };
    elm.textContent = f(0); requestAnimationFrame(tick);
  };
  // Ekranda görünür olunca say (aşağıdaki kartlar boşuna erken saymasın)
  if (typeof IntersectionObserver==='function'){
    const io = new IntersectionObserver(es=>{ if(es.some(e=>e.isIntersecting)){ io.disconnect(); run(); } }, {threshold:.25});
    io.observe(elm);
  } else run();
}
function animateCounts(container){
  if(!container || !container.querySelectorAll) return;
  container.querySelectorAll('[data-count]').forEach(elm=>
    countUp(elm, parseFloat(elm.dataset.count), +(elm.dataset.dec||0)));
}

function ring(score, size=46){
  const r = size/2 - 4, c = 2*Math.PI*r, off = c*(1-score), sw = size>=56 ? 5 : 4;
  const col = score>=0.9 ? 'var(--verified)' : score>=0.75 ? 'var(--accent)' : 'var(--warn)';
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${pct(score)}%">
    <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" style="stroke:var(--surface-3)" stroke-width="${sw}"/>
    <circle class="ringp" style="--c:${c.toFixed(1)};--off:${off.toFixed(1)};stroke:${col}"
      cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke-width="${sw}"
      stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"
      transform="rotate(-90 ${size/2} ${size/2})"/>
    <text class="ring-t" x="50%" y="53%" text-anchor="middle" dominant-baseline="middle"
      font-size="${(size*0.3).toFixed(1)}" style="fill:var(--ink)">${pct(score)}</text></svg>`;
}
function breakdownHTML(bilesen){
  const k = katki(bilesen);
  let h = '<div class="brk">';
  Object.keys(W).forEach((key, i) => {
    h += `<div class="b"><div class="name">${t('comp.'+key)}<span>${t('w.weight')} ${W[key].toFixed(2)}</span></div>
      <div class="bar"><i style="width:${(bilesen[key]*100).toFixed(0)}%;animation-delay:${(i*.06).toFixed(2)}s"></i></div>
      <div class="val">${bilesen[key].toFixed(2)} · <b>+${k[key].toFixed(3)}</b></div></div>`;
  });
  return h + '</div>';
}

/* ---------------- Dijital Malzeme Pasaportu — belge kartı ----------------
   DMP Oluştur (canlı taslak) ve Menşe (kayıtlı pasaport) aynı bileşeni kullanır. */
async function sha256Hex(str){
  try{
    if (typeof crypto==='undefined' || !crypto.subtle || typeof TextEncoder==='undefined') return null;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
  }catch(e){ return null; }
}
const ASCII_TR = {'ç':'c','ğ':'g','ı':'i','ö':'o','ş':'s','ü':'u','Ç':'C','Ğ':'G','İ':'I','Ö':'O','Ş':'S','Ü':'U'};
function mrzLine(p, code){
  const a = s => (''+s).replace(/[çğıöşüÇĞİÖŞÜ]/g, c=>ASCII_TR[c]).toUpperCase().replace(/[^A-Z0-9]/g,'');
  const comp = `CO${Math.round(p.pamuk)}PE${Math.round(p.polyester)}EL${Math.round(p.elastan)}`;
  const line = `DMP<TR<${a(p.sehir).slice(0,3)}${a(code)}<<${comp}<<${(C.atik_kodu||'04 02 22').replace(/\s/g,'')}<<${a(p.kalite)}`;
  return (line + '<'.repeat(44)).slice(0, 44);
}
function fiberBar(p){
  const parts = [['pamuk', p.pamuk, 'var(--ink-2)'], ['polyester', p.polyester, 'var(--c1)'], ['elastan', p.elastan, 'var(--accent)']];
  const tot = Math.max(1, p.pamuk + p.polyester + p.elastan);
  const lab = {pamuk:t('fiber.cotton'), polyester:t('fiber.poly'), elastan:t('fiber.elastane')};
  return `<div class="fbar">${parts.filter(x=>x[1]>0).map(([k,v,c],i)=>`<i style="width:${(v/tot*100).toFixed(1)}%;background:${c};animation-delay:${i*.08}s"></i>`).join('')}</div>`
    + `<div class="fleg">${parts.map(([k,v,c])=>`<span><i style="background:${c}"></i>${lab[k]} ${pc(fmt(v, v%1?1:0))}</span>`).join('')}</div>`;
}
function passportHTML(p, o){
  o = o || {};
  const code = o.code || p.id;
  const seal = p.dogrulanmis ? `<span class="seal">${icon('check',13)} ${t('pp.verified')}</span>`
                             : `<span class="seal decl">${t('pp.declared')}</span>`;
  const f = (l, d) => `<div class="pp-f"><div class="l">${l}</div><div class="d">${d}</div></div>`;
  return `<article class="pp" aria-label="${t('pp.type')} ${escH(code)}">
    <div class="pp-head"><div><div class="pp-type">${t('pp.type')}</div><div class="pp-id">${escH(code)}</div></div>${seal}</div>
    <div class="pp-body">
      <div class="pp-fields">
        ${f(t('pp.fabric'), escH(kumasAd(p.kumas)))}
        ${f(t('pp.origin'), escH(p.sehir) + ', TR')}
        ${f(t('pp.gsm'), fmt(p.gramaj) + ' g/m²')}
        ${f(t('pp.qtyGrade'), fmt(p.miktar_kg) + ' kg · ' + escH(p.kalite))}
        <div class="pp-f pp-comp"><div class="l">${t('pp.comp')}</div>${fiberBar(p)}</div>
        ${f(t('pp.ewc'), `<span class="mono">${escH(C.atik_kodu || '04 02 22')}</span>`)}
        ${o.extra || f(t('pp.floor'), p.min_fiyat != null ? fmt(p.min_fiyat) + ' ' + cur() + '/kg' : '—')}
      </div>
      <div class="pp-side">
        ${o.qr ? `<div class="pp-qr"><img src="${o.qr}" alt="QR — ${escH(code)}" width="106" height="106"></div>` : ''}
        <div class="pp-fp">SHA-256<br><b id="${o.fpId || ''}">${o.fp ? escH(o.fp.slice(0,8)+'…'+o.fp.slice(-4)) : '…'}</b></div>
      </div>
    </div>
    <div class="pp-mrz" aria-hidden="true">${escH(mrzLine(p, code))}</div>
  </article>`;
}

/* ---------------- Haritalar (offline, saf SVG) ---------------- */
// Şehir renkleri tema token'larından gelir (--c1..--c10) → iki temada da okunur.
const SEHIR_RENK = {"İstanbul":"var(--c1)","Tekirdağ":"var(--c9)","Bursa":"var(--c2)","İzmir":"var(--c4)",
  "Denizli":"var(--c3)","Uşak":"var(--c5)","Kayseri":"var(--c7)","Kahramanmaraş":"var(--c8)",
  "Gaziantep":"var(--c10)","Adana":"var(--c6)"};
const halo = 'paint-order="stroke" style="stroke:var(--map-sea)" stroke-width="3.5" stroke-linejoin="round"';
const haloL = 'paint-order="stroke" style="stroke:var(--map-land)" stroke-width="3.5" stroke-linejoin="round"';

// -- Gerçek coğrafi projeksiyon (Türkiye sınırı + noktalar aynı düzlemde) --
function geoSinir(){ return RELOOP.harita_sinir || []; }
function geoProj(W, H, pad){
  const rings = geoSinir();
  let loMin=180,loMax=-180,laMin=90,laMax=-90;
  for (const r of rings) for (const [lo,la] of r){
    if(lo<loMin)loMin=lo; if(lo>loMax)loMax=lo; if(la<laMin)laMin=la; if(la>laMax)laMax=la; }
  const midLat=(laMin+laMax)/2, kx=Math.cos(midLat*Math.PI/180);
  const gW=(loMax-loMin)*kx, gH=(laMax-laMin);
  const s=Math.min((W-2*pad)/gW,(H-2*pad)/gH);
  const offX=(W-gW*s)/2, offY=(H-gH*s)/2;
  return { x: lo=>offX+(lo-loMin)*kx*s, y: la=>offY+(laMax-la)*s };
}
function ringPath(r, P){
  return 'M'+r.map(([lo,la])=>`${P.x(lo).toFixed(1)},${P.y(la).toFixed(1)}`).join('L')+'Z';
}

// -- ULUSAL HARİTA (Kamu Dashboard): ülke ayak izi --
function ulusalHaritaSVG(W=880, H=400){
  const rings=geoSinir();
  if(!rings.length) return `<div class="muted small" style="padding:20px">${t('map.none')}</div>`;
  const P=geoProj(W,H,14);
  let g=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('map.natAria')}">`;
  g+=`<rect x="0" y="0" width="${W}" height="${H}" style="fill:var(--map-sea)"/>`;
  for(const r of rings) g+=`<path d="${ringPath(r,P)}" style="fill:var(--map-land);stroke:var(--map-border)" stroke-width="1"/>`;
  // tüm partiler — şehir renginde soluk noktalar (ekosistem yoğunluğu)
  for(const p of RELOOP.partiler){
    const c=SEHIR_RENK[p.sehir]||"var(--muted)";
    g+=`<circle cx="${P.x(p.lon).toFixed(1)}" cy="${P.y(p.lat).toFixed(1)}" r="2.3" style="fill:${c}" opacity=".6"/>`;
  }
  // şehir merkezleri: sayaç + etiket (yakın şehirlerde etiket üst/alt kaydırılır → çakışma yok)
  const say={}; for(const p of RELOOP.partiler) say[p.sehir]=(say[p.sehir]||0)+1;
  const placed=[];
  const collides=(x,y,w)=> placed.some(pl=> Math.abs(pl.x-x) < (w+pl.w)/2 + 3 && Math.abs(pl.y-y) < 12);
  const cities=Object.entries(RELOOP.sehirler).sort((a,b)=> P.y(a[1][0]) - P.y(b[1][0]));
  for(const [ad,ll] of cities){
    const x=P.x(ll[1]), y=P.y(ll[0]), c=SEHIR_RENK[ad]||"var(--accent)";
    g+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" style="fill:${c};stroke:var(--map-land)" stroke-width="2"/>`;
    const label=`${ad} · ${say[ad]||0}`, w=label.length*5.6;
    const cand=[y-9, y+17, y-21, y+29];
    let ly=cand.find(cy=>!collides(x,cy,w)); if(ly===undefined) ly=y-9;
    placed.push({x, y:ly, w});
    g+=`<text x="${x.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" ${haloL.replace('style="','style="fill:var(--ink);')}>${escH(label)}</text>`;
  }
  return g+'</svg>';
}

// -- MENZİL HARİTASI (Pazar detay): alıcı merkezde, gerçek yön+mesafe, adaptif zoom --
// Seçili eşleşme VURGULANIR (tek net çizgi+etiket); diğer adaylar soluk → etiket çakışması yok.
function menzilHaritaSVG(tl, sel, adFull, W=560, H=330){
  const cx=W/2, cy=H/2, pad=46;
  const maxD = Math.max(1, ...adFull.map(x=>x.s.mesafe_km));
  const CEIL = [25,50,100,150,200].filter(v=>v<=C.mesafe_yaricap);
  const outer = CEIL.find(v=>v >= maxD*1.03) || C.mesafe_yaricap;   // adaptif dış halka
  const rings = CEIL.filter(v=>v <= outer);
  const pxPerKm = (Math.min(W,H)/2 - pad)/outer;
  const kmXY=(lat,lon)=>{
    const dx=(lon-tl.lon)*Math.cos(tl.lat*Math.PI/180)*111.32, dy=(lat-tl.lat)*110.57;
    return [cx+dx*pxPerKm, cy-dy*pxPerKm];
  };
  let g=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('map.rangeAria', {a: rings[0], b: outer})}">`;
  g+=`<rect width="${W}" height="${H}" style="fill:var(--map-sea)"/>`;
  for(const km of rings){
    const rr=km*pxPerKm, dis=km===outer;
    g+=`<circle cx="${cx}" cy="${cy}" r="${rr.toFixed(1)}" fill="none" style="stroke:${dis?'var(--map-ring-out)':'var(--map-ring)'}" stroke-width="${dis?1.4:1}" stroke-dasharray="${dis?'':'4 4'}"/>`;
    if (rr >= 34) g+=`<text x="${cx.toFixed(1)}" y="${(cy-rr-5).toFixed(1)}" text-anchor="middle" font-size="9.5" ${halo.replace('style="','style="fill:var(--muted);')}>${km} km</text>`;
  }
  g+=`<text x="${cx.toFixed(1)}" y="15" text-anchor="middle" font-size="9" font-weight="700" ${halo.replace('style="','style="fill:var(--faint);')}>N</text>`;
  // tüm uygun adaylar (soluk) — seçili hariç
  for(const x of adFull){
    if(x.p.id===sel.p.id) continue;
    const [px,py]=kmXY(x.p.lat,x.p.lon);
    g+=`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3" style="fill:var(--faint)" opacity=".9"/>`;
  }
  // SEÇİLİ eşleşme — vurgulanır; etiket noktanın YANINA konur (merkez etiketiyle çakışmaz)
  const [sx,sy]=kmXY(sel.p.lat, sel.p.lon);
  const right = sx >= cx;
  g+=`<line x1="${cx}" y1="${cy}" x2="${sx.toFixed(1)}" y2="${sy.toFixed(1)}" style="stroke:var(--accent)" stroke-width="2.4" stroke-linecap="round"/>`;
  g+=`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="6.5" style="fill:var(--ink);stroke:var(--map-sea)" stroke-width="2"/>`;
  const near = Math.hypot(sx-cx, sy-cy) < 28;
  const ly = near ? cy - 16 : sy + 4;
  g+=`<text x="${(sx + (right?12:-12)).toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${right?'start':'end'}" font-size="10.5" font-weight="700" ${halo.replace('style="','style="fill:var(--ink);')}>${sel.p.id} · ${Math.round(sel.s.mesafe_km)} km</text>`;
  // merkez: alıcı — etiketi her zaman merkezin altında
  g+=`<circle cx="${cx}" cy="${cy}" r="7.5" style="fill:var(--accent);stroke:var(--map-sea)" stroke-width="2.5"/>`;
  g+=`<text x="${cx.toFixed(1)}" y="${(cy+24).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" ${halo.replace('style="','style="fill:var(--accent);')}>${escH(tl.sehir)} · ${t('map.buyer')}</text>`;
  return g+'</svg>';
}

/* ---------------- Sekme: Genel Bakış ---------------- */
function renderGenel(){
  const d = hesaplaDashboard();
  const kp = document.getElementById('genel-kpis');
  const stat = (ic, k, v, sub) => `<div class="stat"><div class="k">${icon(ic,15)} ${k}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`;
  kp.innerHTML =
      stat('layers', t('kpi.diverted'), `<span data-count="${d.ton}" data-dec="1">0</span><small>${t('u.tonnes')}</small>`, t('kpi.divertedS'))
    + stat('leaf', t('kpi.co2'), `<span data-count="${Math.round(d.co2)}">0</span><small>${t('u.tonnes')}</small>`, t('kpi.co2S'))
    + stat('drop', t('kpi.water'), `<span data-count="${d.su}" data-dec="1">0</span><small>${t('u.mLitres')}</small>`, t('kpi.waterS'))
    + stat('target', t('kpi.matched'), `<span data-count="${d.eslesen}">0</span><small>/ ${d.toplam}</small>`, t('kpi.matchedS', {v: `<b>${pc(d.basari)}</b>`}));
  document.getElementById('genel-sub').innerHTML =
      `<span>${t('kpi.avgScore')} <b>${pc(d.ort_skor)}</b> (${pc(d.min)}–${pc(d.max)})</span>`
    + `<span>${t('kpi.avgDist')} <b>${d.ort_mesafe} km</b></span>`
    + `<span>${t('kpi.incCaught')} <b>${d.tutarsiz}</b></span>`;
  animateCounts(kp);

  // formül kırılımı (rapordaki örnek parti üzerinden)
  document.getElementById('formul-brk').innerHTML = breakdownHTML(RELOOP.ornek9.bilesen)
    + `<div class="total-line"><span class="muted small mono">MatchScore = Σ ${t('w.weight')} × ${t('w.component')}</span><span class="big">${pc(pct(RELOOP.ornek9.skor))}</span></div>`;
  document.getElementById('genel-dist').innerHTML = distHTML(d.skorlar) +
    `<div class="distats">
       <span><b>${pc(d.min)}</b><small>${t('dist.min')}</small></span>
       <span><b>${pc(d.ort_skor)}</b><small>${t('dist.avg')}</small></span>
       <span><b>${pc(d.max)}</b><small>${t('dist.max')}</small></span>
       <span><b>${d.eslesen}</b><small>${t('dist.matched')}</small></span>
     </div>`;
}

/* ---------------- Dashboard hesap (canlı) ---------------- */
let _dashCache = null;
function pariteBeklenen(){ return RELOOP.parite_beklenen; }   // Python motor değerleri (parite çıpası)
function ornek9Beklenen(){ return RELOOP.ornek9; }            // Python Bölüm-9 örnek skoru
function uygunlukBeklenen(){ return RELOOP.uygunluk_ozet; }   // Python uygunluk verdict sayıları
function hesaplaDashboard(){
  if (_dashCache) return _dashCache;
  let kg=0, skorlar=[], mesafeler=[], eslesen=0;
  const sehirKg = {};
  for (const p of RELOOP.partiler){
    const b = enIyiEslesme(p);
    if (b && b.skor >= RELOOP.esik){
      eslesen++; kg += p.miktar_kg; skorlar.push(b.skor);
      mesafeler.push(haversine(p.lat,p.lon,b.t.lat,b.t.lon));
      sehirKg[p.sehir] = (sehirKg[p.sehir]||0) + p.miktar_kg;
    }
  }
  const V = RELOOP.varsayim;
  const nS = skorlar.length, nM = mesafeler.length;   // boş eşleşme guard'ı (NaN/Infinity önle)
  const ortSkor = nS ? skorlar.reduce((a,b)=>a+b,0)/nS : 0;
  _dashCache = {
    eslesen, toplam: RELOOP.partiler.length, basari: Math.round(eslesen/RELOOP.partiler.length*100),
    ton: kg/1000, co2: kg*V.co2/1000, su: kg*V.su/1e6,
    ort_skor: pct(ortSkor), min: pct(nS?Math.min(...skorlar):0), max: pct(nS?Math.max(...skorlar):0),
    ort_mesafe: nM ? Math.round(mesafeler.reduce((a,b)=>a+b,0)/nM) : 0,
    skorlar, sehirKg,
    tutarsiz: RELOOP.partiler.filter(p=>tutarsizlik(p).length).length,
  };
  return _dashCache;
}
function distHTML(skorlar){
  const bins = new Array(7).fill(0), lo=60, hi=100, w=(hi-lo)/7;
  for (const sc of skorlar){ let i=Math.floor((sc*100-lo)/w); i=Math.max(0,Math.min(6,i)); bins[i]++; }
  const mx = Math.max(...bins,1);
  let h = '<div class="dist">';
  bins.forEach((b,i) => { h += `<div class="col" style="height:${(b/mx*100).toFixed(0)}%;animation-delay:${(i*.05).toFixed(2)}s" title="${tn('dist.batches', b)}"></div>`; });
  h += `</div><div class="dist-x"><span>${pc(60)}</span><span>${pc(80)}</span><span>${pc(100)}</span></div>`;
  return h;
}

/* ---------------- Sekme: Pazar ---------------- */
let seciliTalep = null;
function renderPazarSelect(){
  const sel = document.getElementById('talep-sec');
  const onceki = sel.value || (seciliTalep && seciliTalep.id);   // seçimi koru (parti ekle/sil sıfırlamasın)
  sel.innerHTML = RELOOP.talepler.map(tl =>
    `<option value="${tl.id}">${tl.id} · ${escH(tData(tl.alici))} — ${escH(tl.sehir)} · ≥${t('w.cottonPct', {v: pc(tl.min_pamuk)})} · ${fmt(tl.ihtiyac_kg)} kg</option>`).join('');
  const geri = RELOOP.talepler.some(tl=>tl.id===onceki) ? onceki : RELOOP.talepler[0].id;
  sel.value = geri;
  sel.onchange = () => selectTalep(sel.value);
  selectTalep(geri);
}
function selectTalep(id){
  seciliTalep = RELOOP.talepler.find(x=>x.id===id);
  const tl = seciliTalep;
  document.getElementById('talep-ozet').innerHTML =
    `<span class="tag">≥${t('w.cottonPct', {v: pc(tl.min_pamuk)})}</span><span class="tag">${t('w.grade')} ≥ ${tl.min_kalite}</span>
     <span class="tag">≤ ${tl.max_fiyat} ${cur()}/kg</span><span class="tag">${fmt(tl.ihtiyac_kg)} kg</span>
     <span class="tag">${t('w.elastaneZero')}</span>${tl.dogrulanmis_ister?`<span class="tag warn">${t('w.verifiedReq')}</span>`:''}`;
  const ad = adaylar(tl);
  document.getElementById('aday-sayi').textContent = tn('pazar.count', ad.length);
  const ml = document.getElementById('mlist');
  ml.innerHTML = '';
  if (!ad.length){ ml.innerHTML = `<div class="empty"><span class="ic">${icon('search',30)}</span>${t('pazar.none')}</div>`;
    document.getElementById('detay').innerHTML=`<div class="empty"><span class="ic">${icon('search',30)}</span>${t('pazar.noneDetail')}</div>`; return; }
  ad.slice(0,25).forEach((a,i)=>{
    const row = el('div','mrow');
    row.setAttribute('role','button'); row.tabIndex = 0; row.dataset.pid = a.p.id;
    row.setAttribute('aria-label', t('pazar.rowAria', {id: a.p.id, k: kumasAd(a.p.kumas), c: pc(Math.round(a.p.pamuk)), s: pc(pct(a.skor))}));
    row.innerHTML = `<div class="score-ring">${ring(a.skor)}</div>
      <div class="mid"><div class="l1"><span class="mono">${a.p.id}</span> · ${escH(kumasAd(a.p.kumas))} · ${t('w.cottonPct', {v: pc(Math.round(a.p.pamuk))})}
        ${a.p.dogrulanmis?`<span class="tag ok">${t('w.verified')}</span>`:''}</div>
        <div class="l2">${escH(a.p.fabrika)} · ${escH(a.p.sehir)} · ${fmt(a.p.miktar_kg)} kg · ${Math.round(a.s.mesafe_km)} km · ${a.p.min_fiyat} ${cur()}/kg</div></div>
      <div class="chevrons">#${i+1}</div>`;
    row.onclick = () => { [...ml.children].forEach(c=>c.setAttribute('aria-selected','false'));
      row.setAttribute('aria-selected','true'); showDetay(a, ad); };
    row.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); row.click(); } });
    ml.appendChild(row);
    if (i===0){ row.setAttribute('aria-selected','true'); showDetay(a, ad); }
  });
}
function showDetay(a, adFull){
  const p=a.p, tl=seciliTalep, sc=a.s;
  document.getElementById('detay').innerHTML = `
    <div class="card-t" style="margin-bottom:14px"><span class="mono" style="font-weight:600">${escH(p.id)} → ${escH(tl.id)}</span><span class="tag">${Math.round(sc.mesafe_km)} km</span></div>
    <div class="mhero">
      <div class="party"><div class="r">${t('match.seller')}</div><div class="n">${escH(p.sehir)} · ${escH(kumasAd(p.kumas))}</div>
        <div class="m">${fmt(p.miktar_kg)} kg · ${t('w.cottonPct', {v: pc(Math.round(p.pamuk))})} · ${escH(p.kalite)}</div></div>
      <div class="wire"><svg class="line" viewBox="0 0 150 96" preserveAspectRatio="none" aria-hidden="true">
          <path class="base" d="M0 48H150"/><path class="live" d="M0 48H150"/></svg>
        <div class="score">${ring(a.skor,64)}</div></div>
      <div class="party right"><div class="r">${t('match.buyer')}</div><div class="n">${escH(tl.sehir)} · ${t('match.recycler')}</div>
        <div class="m">${t('match.needs', {kg: fmt(tl.ihtiyac_kg), c: pc(tl.min_pamuk)})}</div></div>
    </div>
    <hr class="sep">
    <div class="mapbox">${menzilHaritaSVG(tl, a, adFull)}</div>
    <div class="legend"><span><i style="background:var(--accent)"></i>${t('map.lBuyer')}</span>
      <span><i style="background:var(--ink)"></i>${t('map.lSel')}</span>
      <span><i style="background:var(--faint)"></i>${t('map.lOther')}</span>
      <span>${t('map.lRings', {km: C.mesafe_yaricap})}</span></div>
    <hr class="sep">
    <div class="card-t"><span>${t('match.how')}</span><span class="tag accent">${t('formula.tag')}</span></div>
    ${breakdownHTML(sc.bilesen)}
    <div class="total-line"><span class="muted small mono">MatchScore = Σ ${t('w.weight')} × ${t('w.component')}</span>
      <span class="big">${pc(pct(a.skor))}</span></div>
    <hr class="sep">
    <div id="islem-panel"></div>`;
  islemBaslat(a);
}

/* ---------------- İşlem: kör teklif → pazarlık → escrow ---------------- */
// Escrow durum makinesi adımları (metinler dile göre)
function escrowAdim(){ return [1,2,3,4].map(i=>({k:t('esc.s'+i), d:t('esc.s'+i+'d')})); }
let islem = null;
function islemBaslat(a){
  const p=a.p, tl=seciliTalep;
  const kg=Math.min(p.miktar_kg, tl.ihtiyac_kg);
  const taban=p.min_fiyat, tavan=tl.max_fiyat;
  const hedef=Math.min(tavan, Math.round(taban*1.10));               // üretici hedef fiyatı
  const acilis=Math.max(taban, Math.min(tavan, Math.round((taban+hedef)/2)));
  islem={a, p, t:tl, kg, taban, tavan, hedef, faz:'teklif',
         teklif:acilis, karsi:null, fiyat:null, escrow:-1, tur:0, log:[]};
  islemRender();
}
function islemLog(k, v){ islem.log.push({k, v}); }   // anahtar+değişken: dil değişince de doğru gösterilir
function tlHTML(){
  if(!islem.log.length) return '';
  return '<div class="tl">'+islem.log.map(e=>`<div class="e"><span class="b">›</span><span>${t(e.k, e.v)}</span></div>`).join('')+'</div>';
}
function teklifDegerlendir(){
  if(islem.teklif >= islem.hedef){
    islem.fiyat=islem.teklif; islem.faz='anlasma';
    islemLog('esc.logAccept', {v: islem.teklif});
    toast(t('esc.tAccept'),'ok');
  } else {
    islem.tur++;
    islem.karsi=Math.min(islem.tavan, Math.max(islem.teklif+1, Math.round((islem.teklif+islem.hedef)/2)));
    islem.faz='pazarlik';
    islemLog('esc.logCounter', {v: islem.teklif, c: islem.karsi});
  }
  islemRender();
}
function islemRender(){
  const box=document.getElementById('islem-panel'); if(!box) return;
  const {p,kg,taban,tavan}=islem, tl=islem.t;
  const ADIM=escrowAdim();
  const gizli = islem.faz==='teklif' || islem.faz==='pazarlik';
  const alici = gizli ? t('esc.buyerHidden') : escH(tData(tl.alici));
  const uretici = gizli ? t('esc.sellerHidden') : escH(p.fabrika);
  let h = `<div class="row" style="justify-content:space-between;align-items:center">
      <div class="card-t" style="margin:0">${t('esc.title')}</div>
      <span class="tag ${gizli?'info':'ok'}">${gizli?t('esc.blindTag'):t('esc.openTag')}</span></div>
    <div class="row small muted" style="gap:16px;margin:8px 0 14px">
      <span class="ico-row">${icon('building',15)} ${alici}</span>
      <span class="ico-row">${icon('factory',15)} ${uretici}</span>
      <span class="ico-row">${icon('bag',15)} ${fmt(kg)} kg</span>
      <span class="ico-row">${icon('coins',15)} ${taban}–${tavan} ${cur()}/kg</span></div>`;

  if(islem.faz==='teklif'){
    h += `<div class="notebar" style="margin-bottom:12px">${t('esc.intro')}</div>
      <label class="fld" for="tk-fiyat">${t('esc.bidLbl', {a: taban, b: tavan})}</label>
      <div class="row" style="gap:12px">
        <input type="range" id="tk-fiyat" min="${taban}" max="${tavan}" step="1" value="${islem.teklif}" style="flex:1" aria-label="${t('esc.bidAria')}">
        <b id="tk-val" class="mono" style="min-width:96px;text-align:right;font-size:1.1rem;color:var(--ink)">${islem.teklif} ${cur()}/kg</b>
      </div>
      <button class="btn" id="tk-gonder" style="margin-top:14px">${t('esc.send')}</button>${tlHTML()}`;
  } else if(islem.faz==='pazarlik'){
    h += `<div class="warn-item info" style="margin-bottom:12px">
        <span class="ic">↩</span><span>${t('esc.counter', {c: islem.karsi, v: islem.teklif})}</span></div>
      <div class="row" style="gap:10px">
        <button class="btn" id="tk-kabul">${t('esc.acceptCounter', {c: islem.karsi})}</button>
        <button class="btn ghost" id="tk-artir">${t('esc.raise')}</button></div>
      <div id="tk-artir-box" style="display:none;margin-top:14px">
        <div class="row" style="gap:12px">
          <input type="range" id="tk-fiyat" min="${islem.teklif}" max="${tavan}" step="1" value="${Math.min(tavan,islem.karsi)}" style="flex:1" aria-label="${t('esc.newBidAria')}">
          <b id="tk-val" class="mono" style="min-width:96px;text-align:right;font-size:1.1rem;color:var(--ink)">${Math.min(tavan,islem.karsi)} ${cur()}/kg</b>
        </div>
        <button class="btn" id="tk-gonder" style="margin-top:12px">${t('esc.sendNew')}</button>
      </div>${tlHTML()}`;
  } else if(islem.faz==='anlasma'){
    const toplam=islem.fiyat*kg;
    h += `<div class="warn-item ok" style="margin-bottom:12px"><span class="ic">✓</span>
        <span>${t('esc.deal', {p: islem.fiyat, kg: fmt(kg), tot: fmt(toplam)})}</span></div>
      <button class="btn" id="tk-escrow"><span class="ico-row" style="gap:8px">${icon('lock',16)} ${t('esc.start')}</span></button>${tlHTML()}`;
  } else if(islem.faz==='escrow'){
    const toplam=islem.fiyat*kg, bitti=islem.escrow>=ADIM.length-1, cur=ADIM[islem.escrow];
    let steps='<div class="estep">';
    ADIM.forEach((st,i)=>{
      const cls=i<islem.escrow?'done':(i===islem.escrow?'cur':'');
      steps+=`<div class="p ${cls}"><span class="n">${i<islem.escrow?'✓':i+1}</span>${st.k}</div>`;
      if(i<ADIM.length-1) steps+='<span class="arw">→</span>';
    });
    steps+='</div>';
    h += `<div class="notebar" style="margin-bottom:6px">${t('esc.held', {tot: fmt(toplam)})}</div>
      ${steps}
      <div class="warn-item ${bitti?'ok':'info'}" style="margin:6px 0"><span class="ic">${bitti?'✓':islem.escrow+1}</span><span><b>${cur.k}.</b> ${cur.d}</span></div>
      ${bitti ? `<button class="btn ghost" id="tk-reset">${icon('reset',15)} ${t('esc.new')}</button>`
              : `<button class="btn" id="tk-ilerle">${t('esc.next')}</button>`}${tlHTML()}`;
  }
  box.innerHTML=h;
  islemBagla();
}
function islemBagla(){
  const $=(id)=>document.getElementById(id);
  const slider=$('tk-fiyat'), val=$('tk-val');
  if(slider&&val) slider.addEventListener('input',()=>{ val.textContent=slider.value+' '+cur()+'/kg'; islem.teklif=+slider.value; });
  if($('tk-gonder')) $('tk-gonder').onclick=()=>{ if(slider) islem.teklif=+slider.value; teklifDegerlendir(); };
  if($('tk-artir')) $('tk-artir').onclick=()=>{ const b=$('tk-artir-box'); b.style.display=b.style.display==='none'?'block':'none'; };
  if($('tk-kabul')) $('tk-kabul').onclick=()=>{ islem.fiyat=islem.karsi; islem.faz='anlasma';
    islemLog('esc.logCounterOk', {c: islem.karsi}); toast(t('esc.tDeal'),'ok'); islemRender(); };
  if($('tk-escrow')) $('tk-escrow').onclick=()=>{ islem.faz='escrow'; islem.escrow=0;
    islemLog('esc.logEscrow'); toast(t('esc.tLocked')); islemRender(); };
  if($('tk-ilerle')) $('tk-ilerle').onclick=()=>{ const ADIM=escrowAdim(); islem.escrow++;
    islemLog('esc.s'+(islem.escrow+1)); if(islem.escrow>=ADIM.length-1){ islemLog('esc.logDone'); toast(t('esc.tReleased'),'ok'); } islemRender(); };
  if($('tk-reset')) $('tk-reset').onclick=()=>{ islemBaslat(islem.a); };
}

/* ---------------- Sekme: DMP Oluştur ---------------- */
function initDMP(){
  const g = (id)=>document.getElementById(id);
  const keep = id => g(id).value;
  const vS = keep('d-sehir'), vK = keep('d-kumas'), vQ = keep('d-kalite');
  g('d-sehir').innerHTML = Object.keys(RELOOP.sehirler).map(c=>`<option value="${escH(c)}">${escH(c)}</option>`).join('');
  g('d-kumas').innerHTML = C.kumaslar.map(k=>`<option value="${escH(k)}">${escH(kumasAd(k))}</option>`).join('');
  g('d-kalite').innerHTML = ['A','B','C'].map(k=>`<option>${k}</option>`).join('');
  // Açılış değeri: Bursa pilotu (listede ilk sıradaki İstanbul pazarda eşleşme vermiyor)
  if (vS && RELOOP.sehirler[vS]) g('d-sehir').value = vS;
  else if (RELOOP.sehirler['Bursa']) g('d-sehir').value = 'Bursa';
  if (vK && C.kumaslar.includes(vK)) g('d-kumas').value = vK;
  if (vQ) g('d-kalite').value = vQ;
  if (!initDMP._bound){   // dil değişince yeniden çizilir ama dinleyiciler bir kez bağlanır
    initDMP._bound = true;
    ['d-sehir','d-kumas','d-kalite','d-pamuk','d-poly','d-elas','d-gramaj','d-miktar','d-fiyat','d-dogr','d-itibar']
      .forEach(id=> g(id).addEventListener('input', renderDMP));
    g('d-itibar').addEventListener('input', ()=> g('d-itibar-v').textContent = (+g('d-itibar').value).toFixed(2));
    g('d-ekle').addEventListener('click', kayitEkle);
    g('dmp-temizle').addEventListener('click', ()=>{
      if(!userPartiler.length) return;
      userPartiler = []; kayitlariKaydet(); kayitlariRender(); pazarYenile(); toast(t('dmp.tCleared'),'warn');
    });
  }
  kayitlariRender();
  renderDMP();
}
function kayitEkle(){
  const p = dmpParti();
  if (Math.abs((p.pamuk+p.polyester+p.elastan) - 100) > 0.5){ toast(t('dmp.tSum'),'err'); return; }
  if (p.miktar_kg < RELOOP.sabit.min_miktar){ toast(t('dmp.tMin', {v: RELOOP.sabit.min_miktar}),'err'); return; }
  const firma = (document.getElementById('d-firma').value || '').trim();
  const n = (parseInt(pref('reloop_sayac')||'0',10) || 0) + 1;
  pref('reloop_sayac', String(n));
  p.id = 'U' + String(n).padStart(4,'0');
  p.fabrika = firma || (t('dmp.myRecord') + ' · ' + p.sehir);
  userPartiler.push(p);
  kayitlariKaydet(); kayitlariRender(); pazarYenile();
  // Canlı backend açıksa GERÇEK veritabanına da yaz (localStorage yalnız çevrimdışı süreklilik için)
  if (API_LIVE) apiPost('/passports', {factory_id:1, city:p.sehir, lat:p.lat, lon:p.lon,
    pamuk:p.pamuk, polyester:p.polyester, elastan:p.elastan, kumas:p.kumas, gramaj:p.gramaj,
    en_m:1.8, miktar_kg:p.miktar_kg, kalite:p.kalite, min_fiyat:p.min_fiyat, depo_gun:10,
    dogrulanmis:p.dogrulanmis, waste_code:'04 02 22'})
    .then(r=>{ toast(t('dmp.tDb', {code: escH(r.code)}),'ok'); })
    .catch(()=>{ /* auth gerekliyse sessizce localStorage'da kalır */ });
  const uy = tutarsizlik(p);
  toast(uy.length ? tn('dmp.tAddedW', uy.length, {id: p.id}) : t('dmp.tAdded', {id: p.id}), uy.length?'warn':'ok');
  document.getElementById('d-firma').value = '';
}
function kayitSil(id){
  userPartiler = userPartiler.filter(p=>p.id!==id);
  kayitlariKaydet(); kayitlariRender(); pazarYenile(); toast(t('dmp.tDeleted', {id}),'warn');
}
function kayitlariRender(){
  const card = document.getElementById('dmp-kayitlar-card');
  const box = document.getElementById('dmp-kayitlar');
  if(!userPartiler.length){ card.style.display='none'; return; }
  card.style.display='block';
  box.innerHTML = userPartiler.map(p=>{
    const uy = tutarsizlik(p);
    const rozet = uy.length ? `<span class="tag warn">${tn('dmp.nWarn', uy.length)}</span>` : `<span class="tag ok">${t('dmp.consistent')}</span>`;
    return `<div class="row" style="justify-content:space-between;align-items:center;border:1px solid var(--line);border-radius:10px;padding:10px 14px;background:var(--surface-2)">
      <div style="min-width:0"><b class="mono">${escH(p.id)}</b> · ${escH(p.fabrika)}
        <div class="small muted">${escH(kumasAd(p.kumas))} · ${t('w.cottonPct', {v: pc(Math.round(p.pamuk))})} · ${fmt(p.miktar_kg)} kg · ${escH(p.sehir)} ${rozet}</div></div>
      <button class="btn ghost small" data-sil="${escH(p.id)}" aria-label="${t('dmp.delAria', {id: escH(p.id)})}">${t('dmp.del')}</button></div>`;
  }).join('');
  box.querySelectorAll('[data-sil]').forEach(b=> b.addEventListener('click', ()=>kayitSil(b.dataset.sil)));
}
function pazarYenile(){
  rendered.pazar = false;
  const panel = document.getElementById('tab-pazar');
  if(panel && panel.classList.contains('active')){ rendered.pazar = true; renderPazarSelect(); }
}
function dmpParti(){
  const g=(id)=>document.getElementById(id), v=(id)=>+g(id).value;
  const [lat,lon] = RELOOP.sehirler[g('d-sehir').value];
  return {id:'Taslak', fabrika:'Yeni kayıt', sehir:g('d-sehir').value, lat, lon,
    pamuk:v('d-pamuk'), polyester:v('d-poly'), elastan:v('d-elas'), kumas:g('d-kumas').value,
    gramaj:v('d-gramaj'), en_m:1.8, miktar_kg:v('d-miktar'), kalite:g('d-kalite').value,
    min_fiyat:v('d-fiyat'), depo_gun:10, dogrulanmis:g('d-dogr').checked, itibar:v('d-itibar')};
}
function renderDMP(){
  const p = dmpParti();
  const toplam = p.pamuk+p.polyester+p.elastan;
  document.getElementById('dmp-passport').innerHTML = passportHTML(p, {code: t('dmp.draftCode'), fpId:'dmp-fp',
    extra:`<div class="pp-f"><div class="l">${t('pp.rep')}</div><div class="d">${p.itibar.toFixed(2)}</div></div>`});
  const _fpSeq = (renderDMP._seq = (renderDMP._seq||0) + 1);
  sha256Hex(JSON.stringify(p)).then(h=>{ if(!h || _fpSeq!==renderDMP._seq) return;
    const e=document.getElementById('dmp-fp'); if(e) e.textContent = h.slice(0,8)+'…'+h.slice(-4); });
  // tutarsızlık
  const uy = tutarsizlik(p);
  const wbox = document.getElementById('dmp-warns');
  if (Math.abs(toplam-100)>0.5 || uy.length){
    wbox.innerHTML = uy.map(u=>`<div class="warn-item"><span class="ic">⚠</span><span>${u}</span></div>`).join('');
  } else {
    wbox.innerHTML = `<div class="warn-item ok"><span class="ic">✓</span><span>${t('dmp.ok')}</span></div>`;
  }
  // en iyi eşleşme
  const best = enIyiEslesme(p);
  const bb = document.getElementById('dmp-best');
  if (best && best.skor >= RELOOP.esik){
    const tl = best.t, sc = skorla(p, tl);
    bb.innerHTML = `<div class="row" style="justify-content:space-between;margin-bottom:6px">
      <div><b class="mono">${tl.id}</b> · ${escH(tData(tl.alici))} <div class="small muted">${escH(tl.sehir)} · ${fmt(tl.ihtiyac_kg)} kg · ≥${t('w.cottonPct', {v: pc(tl.min_pamuk)})}</div></div>
      <div>${ring(best.skor,52)}</div></div>${breakdownHTML(sc.bilesen)}`;
  } else {
    const sebep = (()=>{ for(const tl of RELOOP.talepler){const f=sertFiltre(p,tl); if(!f[0]) return f[1];} return t('dmp.belowThr');})();
    bb.innerHTML = `<div class="warn-item err"><span class="ic">✕</span><span>${t('dmp.noMatch', {r: sebep})}</span></div>`;
  }
}

/* ---------------- Sekme: Dashboard ---------------- */
function renderDashboard(){
  const d = hesaplaDashboard();
  const dc = document.getElementById('dash-cards');
  dc.innerHTML = [
    [`<b data-count="${d.eslesen}">0</b><small>/ ${d.toplam}</small>`, t('dash.c1', {v: pc(d.basari)})],
    [`<span data-count="${d.ton}" data-dec="1">0</span><small>${t('u.tonnes')}</small>`, t('dash.c2')],
    [`<span data-count="${Math.round(d.co2)}">0</span><small>${t('u.tonnes')}</small>`, t('dash.c3')],
    [`<span data-count="${d.su}" data-dec="1">0</span><small>${t('u.mLitresLong')}</small>`, t('dash.c4')],
    [LANG==='tr' ? `%<span data-count="${d.ort_skor}">0</span>` : `<span data-count="${d.ort_skor}">0</span>%`, t('dash.c5', {a: pc(d.min), b: pc(d.max)})],
    [`<span data-count="${d.tutarsiz}">0</span>`, t('dash.c6')],
  ].map(([v,u])=>`<div class="card dcard"><div class="v">${v}</div><div class="u">${u}</div></div>`).join('');
  animateCounts(dc);

  // Etki eşdeğerliği (dürüst / illüstratif kaba dönüşüm)
  const agac = Math.round(d.co2 * 1000 / 21);          // ~21 kg CO2/ağaç·yıl
  const kisiYil = Math.round(d.su * 1e6 / (150 * 365)); // ~150 L/kişi·gün
  const eq = document.getElementById('dash-eq');
  eq.innerHTML = `<div class="card pad">
    <div class="card-t"><span>${t('eq.title')}</span><span class="tag">${t('eq.tag')}</span></div>
    <div class="eqgrid">
      <div class="eqtile"><span class="eq-ic">${icon('leaf',20)}</span>
        <div><div class="eq-v"><span data-count="${agac}">0</span> ${t('eq.trees')}</div>
        <div class="eq-u">${t('eq.treesD')}</div></div></div>
      <div class="eqtile"><span class="eq-ic">${icon('drop',20)}</span>
        <div><div class="eq-v"><span data-count="${kisiYil}">0</span> ${t('eq.py')}</div>
        <div class="eq-u">${t('eq.pyD')}</div></div></div>
      <div class="eqtile"><span class="eq-ic">${icon('bag',20)}</span>
        <div><div class="eq-v"><span data-count="${d.ton}" data-dec="1">0</span> ${t('u.tonnes')}</div>
        <div class="eq-u">${t('eq.tonD')}</div></div></div>
    </div>
    <p class="small muted" style="margin:14px 0 0;line-height:1.6">${t('eq.note')}</p>
  </div>`;
  animateCounts(eq);

  document.getElementById('dash-dist').innerHTML = distHTML(d.skorlar);

  // ulusal harita
  document.getElementById('dash-map').innerHTML = ulusalHaritaSVG();
  document.getElementById('dash-map-legend').innerHTML =
    Object.entries(SEHIR_RENK).map(([c,col])=>`<span><i style="background:${col}"></i>${escH(c)}</span>`).join('');

  const mx = Math.max(...Object.values(d.sehirKg),1);
  document.getElementById('dash-city').innerHTML = Object.entries(d.sehirKg)
    .sort((a,b)=>b[1]-a[1]).map(([c,kg],i)=>
    `<div class="cb"><span>${escH(c)}</span><div class="track"><i style="width:${(kg/mx*100).toFixed(0)}%;animation-delay:${(i*.05).toFixed(2)}s"></i></div>
      <span>${fmt(kg/1000,1)} ${t('u.tonnes')}</span></div>`).join('');
}

/* ---------------- Sekme: Entegrasyon ---------------- */
let entIdx = 0, entPayload = null;

// TABS bildirim yükü şeması (gerçek, istemci-taraflı doğrulama)
const TABS_SEMA = {
  bildirim_tipi:   {tip:'string',  zorunlu:true, enum:['eslesme_tamamlandi']},
  atik_kodu:       {tip:'string',  zorunlu:true, desen:/^\d{2}\s\d{2}\s\d{2}$/},
  atik_tanimi:     {tip:'string',  zorunlu:true},
  tarih:           {tip:'string',  zorunlu:true, desen:/^\d{4}-\d{2}-\d{2}$/},
  kaynak_bolge:    {tip:'string',  zorunlu:true},
  hedef_bolge:     {tip:'string',  zorunlu:true},
  mesafe_km:       {tip:'number',  zorunlu:true, min:0},
  miktar_kg:       {tip:'number',  zorunlu:true, min:0},
  malzeme:         {tip:'string',  zorunlu:true},
  eslesme_skoru:   {tip:'number',  zorunlu:true, min:0, max:1},
  tahmini_co2e_kg: {tip:'number',  zorunlu:true, min:0},
  tahmini_su_L:    {tip:'number',  zorunlu:true, min:0},
  anonim:          {tip:'boolean', zorunlu:true, esit:true},
  kvkk_uyumlu:     {tip:'boolean', zorunlu:true, esit:true},
};
const KVKK_YASAK = ['firma','fabrika','alici','min_fiyat','fiyat','birim_fiyat','ad','isim'];
function semaDogrula(p){
  const hata = [];
  for(const [k,kural] of Object.entries(TABS_SEMA)){
    if(!(k in p)){ if(kural.zorunlu) hata.push(t('sch.missing', {k})); continue; }
    const v = p[k];
    if(kural.tip==='number'  && typeof v!=='number')  hata.push(t('sch.num', {k}));
    if(kural.tip==='string'  && typeof v!=='string')  hata.push(t('sch.str', {k}));
    if(kural.tip==='boolean' && typeof v!=='boolean') hata.push(t('sch.bool', {k}));
    if(kural.desen && typeof v==='string' && !kural.desen.test(v)) hata.push(t('sch.fmt', {k}));
    if(kural.enum && !kural.enum.includes(v)) hata.push(t('sch.enum', {k}));
    if(kural.min!=null && typeof v==='number' && v<kural.min) hata.push(t('sch.min', {k, v: kural.min}));
    if(kural.max!=null && typeof v==='number' && v>kural.max) hata.push(t('sch.max', {k, v: kural.max}));
    if(kural.esit!=null && v!==kural.esit) hata.push(t('sch.eq', {k, v: kural.esit}));
  }
  for(const y of KVKK_YASAK) if(y in p) hata.push(t('sch.kvkk', {k: y}));
  return {ok: hata.length===0, hata};
}
function eslesmeOrnekleri(){
  const out = [];
  for (const t of RELOOP.talepler){
    const ad = adaylar(t);
    if (ad.length) out.push({t, a: ad[0]});
    if (out.length >= 12) break;
  }
  return out;
}
function renderEntegrasyon(){
  const list = eslesmeOrnekleri();
  const {t: tl, a} = list[entIdx % list.length];
  const kg = Math.min(a.p.miktar_kg, tl.ihtiyac_kg);
  // Yük, Bakanlığın Türkçe alan adlarıyla üretilir (resmî şema) — arayüz dili değişse de aynı kalır.
  entPayload = {
    bildirim_tipi: "eslesme_tamamlandi",
    atik_kodu: "04 02 22",
    atik_tanimi: "tekstil üretim fireleri (pre-consumer)",
    tarih: new Date().toISOString().slice(0,10),
    kaynak_bolge: a.p.sehir, hedef_bolge: tl.sehir,
    mesafe_km: Math.round(a.s.mesafe_km),
    miktar_kg: kg, malzeme: `${a.p.kumas} · %${Math.round(a.p.pamuk)} pamuk`,
    eslesme_skoru: +a.skor.toFixed(2),
    tahmini_co2e_kg: Math.round(kg*RELOOP.varsayim.co2),
    tahmini_su_L: Math.round(kg*RELOOP.varsayim.su),
    anonim: true, kvkk_uyumlu: true,
    not: "firma kimliği ve birim fiyat paylaşılmaz (agrega)"
  };
  document.getElementById('ent-alt').textContent = `${a.p.id} → ${tl.id} · ${a.p.sehir} → ${tl.sehir} · ${t('ent.score')} ${pc(pct(a.skor))} · ${t('ent.schemaNote')}`;
  document.getElementById('ent-json').innerHTML = jsonRenk(entPayload);
  document.getElementById('ent-log').innerHTML = '';
}
function jsonRenk(obj){
  const j = JSON.stringify(obj, null, 2);
  return j.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"([^"]+)":/g,'<span class="k">"$1"</span>:')
    .replace(/: "([^"]*)"/g,': <span class="s">"$1"</span>')
    .replace(/: (true|false|-?\d+\.?\d*)/g,': <span class="n">$1</span>');
}
function entGonder(){
  const log = document.getElementById('ent-log');
  if(!entPayload){ return; }
  const sonuc = semaDogrula(entPayload);
  const satir = (ok,msg)=>`<div class="pill-status"><span class="dot${ok?'':' bad'}"></span> ${msg}</div>`;
  if(sonuc.ok){
    const alan = Object.keys(TABS_SEMA).length;
    log.innerHTML =
      satir(true, t('ent.ok1', {n: alan})) +
      satir(true, t('ent.ok2')) +
      satir(true, t('ent.ok3')) +
      `<div class="notebar" style="margin-top:8px">${t('ent.okNote')} <span class="badge-planned" style="margin-left:4px">${t('badge.planned')}</span></div>`;
    toast(t('ent.tOk'),'ok');
  } else {
    log.innerHTML = sonuc.hata.map(h=>satir(false,h)).join('');
    toast(tn('ent.tErr', sonuc.hata.length),'err');
  }
}

/* --- Neden ReLoop? — "doğrudan/aracı gidersen ne kaybedersin" karşılaştırması (offline) ---
   Çekirdek moat argümanı: aracıyı atlayıp doğrudan anlaşmak, komisyon farkından DAHA
   fazlasını kaybettirir — karbon değeri belgelenemez, ödeme güvencesi/itibar/UÇBS uyumu
   gider. Slider'lar canlı hesaplar (varsayımlar panelde yazılı). */
function renderNeden(){
  const g=id=>document.getElementById(id);
  const kg=g('nd-kg'), fiyat=g('nd-fiyat');
  if(!kg||!fiyat) return;
  const KOM_ARACI=0.10, KOM_RELOOP=0.03, KARBON_TL_TON=1000, CO2_KG_PER_KG=1.6;
  function hesapla(){
    const q=+kg.value, p=+fiyat.value, brut=q*p;
    g('nd-kg-v').textContent=fmt(q);
    g('nd-fiyat-v').textContent=fmt(p);
    const kom10=brut*KOM_ARACI, kom3=brut*KOM_RELOOP;
    const co2ton=q*CO2_KG_PER_KG/1000;
    const karbon=co2ton*KARBON_TL_TON;                 // belgelenebilen karbon değeri (TL)
    const net=(kom10-kom3)+karbon;                     // komisyon farkı + karbon
    const li=(a,v,cls,extra)=>`<li class="${extra||''}"><span>${a}</span><b class="${cls||''}">${v}</b></li>`;
    g('nd-direct').innerHTML =
        li(t('why.d1', {v: pc(10)}), '−'+fmt(kom10)+' '+cur(),'neg')
      + li(t('why.d2'), t('why.d2v', {v: fmt(co2ton,1)}),'neg')
      + li(t('why.d3'), t('why.d3v'),'neg')
      + li(t('why.d4'), t('why.d4v'),'neg')
      + li(t('why.d5'), t('why.d5v'),'neg');
    g('nd-reloop').innerHTML =
        li(t('why.r1', {v: pc(3)}), '−'+fmt(kom3)+' '+cur(),'pos')
      + li(t('why.r2'), t('why.r2v', {v: fmt(karbon)}),'pos')
      + li(t('why.r3'), t('why.r3v'),'pos')
      + li(t('why.r4'), t('why.r4v'),'pos')
      + li(t('why.r5'), t('why.r5v'),'pos')
      + li(t('why.net'), '+'+fmt(net)+' '+cur(),'pos','net');
  }
  kg.oninput=hesapla; fiyat.oninput=hesapla;
  hesapla();
}

/* ================= CANLI SEKMELER (backend API) ================= */
function escH(s){ return (''+s).replace(/[&<>]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
function debounce(fn,ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; }
function hbar(label,val,max,unit,color,disp){
  const w = max>0 ? Math.round(Math.min(1,val/max)*100) : 0;
  return `<div class="hb"><span class="hb-l" title="${escH(label)}">${escH(label)}</span>`
    + `<span class="hb-t"><span class="hb-f" style="width:${w}%;background:${color||'var(--accent)'}"></span></span>`
    + `<span class="hb-v">${disp!=null?disp:val}${unit||''}</span></div>`;
}
function svgScatter(pts, front){
  const W=380,H=220,pad=30;
  const xs=pts.map(p=>p.carbon_kg), ys=pts.map(p=>p.value);
  const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
  const sx=v=> pad + (xmax>xmin?(v-xmin)/(xmax-xmin):.5)*(W-2*pad);
  const sy=v=> H-pad - (ymax>ymin?(v-ymin)/(ymax-ymin):.5)*(H-2*pad);
  const dots = pts.map(p=>{ const on=(front||[]).includes(p.batch_code);
    return `<circle cx="${sx(p.carbon_kg).toFixed(1)}" cy="${sy(p.value).toFixed(1)}" r="${on?6:4}" `
      + `style="fill:${on?'var(--accent)':'var(--faint)'}${on?';stroke:var(--surface)':''}" ${on?'stroke-width="2"':'opacity=".7"'}>`
      + `<title>${escH(p.batch_code)}${on?' · '+t('opt.front'):''}</title></circle>`; }).join('');
  return `<svg class="svgchart" viewBox="0 0 ${W} ${H}" width="100%" style="max-height:240px" role="img" aria-label="${t('opt.paretoAria')}">`
    + `<line x1="${pad}" y1="${H-pad}" x2="${W-pad}" y2="${H-pad}" style="stroke:var(--line-2)"/>`
    + `<line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H-pad}" style="stroke:var(--line-2)"/>`
    + `<text x="${W-pad}" y="${H-9}" font-size="10.5" style="fill:var(--muted)" text-anchor="end">${t('opt.axCarbon')} →</text>`
    + `<text x="6" y="${pad-9}" font-size="10.5" style="fill:var(--muted)">${t('opt.axValue')} ↑</text>${dots}</svg>`;
}

function svgLine(series, key){
  const W=360,H=96,pad=10, vals=series.map(p=>p[key]);
  const mn=Math.min(...vals),mx=Math.max(...vals);
  const sx=i=> pad + (series.length>1?i/(series.length-1):0)*(W-2*pad);
  const sy=v=> H-pad - (mx>mn?(v-mn)/(mx-mn):.5)*(H-2*pad);
  const pts=series.map((p,i)=>`${sx(i).toFixed(1)},${sy(p[key]).toFixed(1)}`).join(' ');
  const area=`${sx(0).toFixed(1)},${H-pad} ${pts} ${sx(series.length-1).toFixed(1)},${H-pad}`;
  const dots=series.map((p,i)=>`<circle cx="${sx(i).toFixed(1)}" cy="${sy(p[key]).toFixed(1)}" r="2.5" style="fill:var(--accent)"/>`).join('');
  return `<svg class="svgchart" viewBox="0 0 ${W} ${H}" width="100%" style="max-height:104px" role="img" aria-label="trend">`
    + `<polygon points="${area}" style="fill:var(--accent-soft)"/>`
    + `<polyline points="${pts}" fill="none" style="stroke:var(--accent)" stroke-width="2.2" stroke-linejoin="round"/>${dots}</svg>`;
}
function svgSankey(ch){
  const W=400,H=200, items=[[t('casc.t2t'),ch.textile,'var(--verified)'],[t('casc.down'),ch.downcycle,'var(--c1)'],[t('casc.rdf'),ch.rdf,'var(--warn)']];
  const sum=items.reduce((s,i)=>s+i[1],0)||1, sx0=20, tx=W-160, top=20, sh=H-38;
  let y=top, bands='', nodes='', labels='';
  items.forEach(([name,val,col],i)=>{
    const h=sh*(val/sum), mid=(sx0+14+tx)/2;
    bands += `<path d="M${sx0+14},${y} C${mid},${y} ${mid},${y} ${tx},${y} L${tx},${y+h} C${mid},${y+h} ${mid},${y+h} ${sx0+14},${y+h} Z" style="fill:${col}" opacity="0.32"/>`;
    nodes += `<rect x="${tx}" y="${y}" width="12" height="${Math.max(2,h)}" rx="2" style="fill:${col}"/>`;
    labels += `<text x="${tx+20}" y="${y+h/2+4}" font-size="12" style="fill:var(--ink)">${name} · ${tn('dist.batches', val)}</text>`;
    y+=h;
  });
  return `<svg class="svgchart" viewBox="0 0 ${W} ${H}" width="100%" style="max-height:220px" role="img" aria-label="${t('casc.aria')}">`
    + `<rect x="${sx0}" y="${top}" width="14" height="${sh}" rx="2" style="fill:var(--ink-2)"/>`
    + `<text x="${sx0}" y="${top-6}" font-size="11" style="fill:var(--muted)">${t('casc.src', {n: sum})}</text>${bands}${nodes}${labels}</svg>`;
}
// Yoğunluk rengi: düşük → bilgi mavisi, yüksek → amber (iki temada da okunur)
function heatColor(v, max){ const r=max>0?v/max:0; return `color-mix(in srgb, var(--accent) ${Math.round(25+75*r)}%, var(--c1))`; }

/* --- Optimizasyon: Pareto slider + kaskad --- */
async function initOptim(){
  const host=document.getElementById('optim-root');
  if(!API_LIVE) return needBackend(host, t('tab.optim'));
  host.innerHTML =
    '<div class="hero" style="padding-top:8px"><div><div class="eyebrow">'+t('opt.eyebrow')+'</div>'
    + '<h2 style="font-size:clamp(2rem,3.4vw,3rem);max-width:none">'+t('opt.title')+'</h2>'
    + '<p class="lead">'+t('opt.lead')+'</p></div>'
    + '<div class="hero-side"><span class="badge-live">'+t('badge.live')+'</span><span class="badge-demo">'+t('badge.demo')+'</span></div></div>'
    + '<div class="lgrid" style="margin-top:24px"><div class="card pad">'
    + '<label class="fld" for="op-dem">'+t('opt.demand')+'</label>'
    + '<select id="op-dem" style="width:100%;margin-bottom:8px"></select><div id="op-sliders"></div></div>'
    + '<div class="card pad"><div class="card-t">'+t('opt.pareto')+'</div><div id="op-scatter" class="spin">…</div></div></div>'
    + '<div class="card pad" style="margin-top:20px"><div class="card-t">'+t('opt.ranked')+'</div><div id="op-list" class="spin">'+t('w.loading')+'</div></div>'
    + '<div class="card pad" style="margin-top:20px"><div class="card-t">'+t('opt.cascade')+'</div><div id="op-casc" class="spin">'+t('w.loading')+'</div></div>'
    + '<div class="card pad" style="margin-top:20px"><div class="card-t"><span>'+t('opt.proactive')+'</span><button class="btn small" id="op-forecast">'+t('opt.forecastBtn')+'</button></div><div id="op-notif"><span class="sec-s">'+t('opt.proactiveSub')+'</span></div></div>';
  const Wt={carbon:25,cost:25,distance:25,value:25};
  const lab={carbon:t('opt.wCarbon'),cost:t('opt.wCost'),distance:t('opt.wDist'),value:t('opt.wValue')};
  document.getElementById('op-sliders').innerHTML = Object.keys(Wt).map(k=>
    `<div class="sld"><label for="w-${k}">${lab[k]}</label><input id="w-${k}" type="range" min="0" max="100" value="${Wt[k]}" data-w="${k}"><span class="sv" id="sv-${k}">${Wt[k]}</span></div>`).join('');
  const dems = await apiGet('/demands?limit=60').catch(()=>[]);
  const sel=document.getElementById('op-dem');
  sel.innerHTML = dems.map(d=>`<option value="${escH(d.code)}">${escH(d.code)} · ${escH(tData(d.buyer))} · ${fmt(d.ihtiyac_kg)} kg · ${escH(d.city)}</option>`).join('');
  const refresh = debounce(async ()=>{
    const qs = Object.keys(Wt).map(k=>`w_${k}=${Wt[k]/100}`).join('&');
    try{ const r=await apiGet(`/matching/demand/${encodeURIComponent(sel.value)}/pareto?${qs}`);
      const list=document.getElementById('op-list');
      if(!r.ranked||!r.ranked.length){ list.innerHTML=`<span class="spin">${t('opt.none')}</span>`; document.getElementById('op-scatter').innerHTML=''; return; }
      list.classList.remove('spin');
      list.innerHTML = r.ranked.slice(0,8).map(x=>
        `<div class="lrow ${x.on_front?'front':''}"><span><b class="mono">${escH(x.batch_code)}</b>${x.on_front?` <span class="tag accent">${t('opt.front')}</span>`:''}</span>`
        +`<span>${t('opt.row', {s: pc((x.pareto_score*100).toFixed(0)), c: fmt(Math.round(x.carbon_kg)), p: x.cost, d: x.distance_km, v: x.value})}</span></div>`).join('');
      const sc=document.getElementById('op-scatter'); sc.classList.remove('spin'); sc.innerHTML = svgScatter(r.ranked, r.front);
    }catch(e){ document.getElementById('op-list').innerHTML=`<span class="spin">${t('w.fetchFail')}</span>`; }
  },160);
  host.querySelectorAll('input[data-w]').forEach(inp=> inp.oninput=()=>{
    Wt[inp.dataset.w]=+inp.value; document.getElementById('sv-'+inp.dataset.w).textContent=inp.value; refresh(); });
  sel.onchange=refresh; refresh();
  apiGet('/matching/cascade-summary').then(cs=>{
    const box=document.getElementById('op-casc'); box.classList.remove('spin');
    box.innerHTML = svgSankey(cs.channels)
      + `<p class="sec-s" style="margin:10px 0 0">${t('opt.cascNote', {a: pc(cs.placement_rate_pct), b: pc(cs.textile_rate_pct)})}</p>`;
  }).catch(()=>{});
  // Proaktif eşleştirme + bildirim paneli
  const forecast = async ()=>{
    try{ const facs = await apiGet('/public/factories?role=seller');
      const f = facs[0]; if(!f) return;
      await apiPost('/matching/forecast', {factory_id:f.id, monthly_kg:40000, fire_rate_pct:5,
        kumas:'suprem', pamuk:100, polyester:0, elastan:0, gramaj:180, kalite:'A'});
      const nt = await apiGet('/notifications?limit=6');
      document.getElementById('op-notif').innerHTML = nt.length
        ? nt.map(n=>`<div class="lrow"><span>${escH(n.message)}</span><span class="tag info">${pc(Math.round((n.score||0)*100))}</span></div>`).join('')
        : `<span class="spin">${t('opt.noNotif')}</span>`;
    }catch(e){ document.getElementById('op-notif').innerHTML=`<span class="spin">${t('w.fetchFail')}</span>`; }
  };
  document.getElementById('op-forecast').onclick = forecast;
}

/* --- Fiyat & Endeks --- */
async function initFiyat(){
  const host=document.getElementById('fiyat-root');
  if(!API_LIVE) return needBackend(host, t('tab.fiyat'));
  host.innerHTML =
    '<div class="hero" style="padding-top:8px"><div><div class="eyebrow">'+t('pr.eyebrow')+'</div>'
    + '<h2 style="font-size:clamp(2rem,3.4vw,3rem);max-width:none">'+t('pr.title')+'</h2>'
    + '<p class="lead">'+t('pr.lead')+'</p></div>'
    + '<div class="hero-side"><span class="badge-live">'+t('badge.live')+'</span><span class="badge-demo">'+t('badge.demo')+'</span></div></div>'
    + '<div class="lgrid" style="margin-top:24px"><div class="card pad"><div class="card-t">'+t('pr.index')+'</div><div id="fi-idx" class="spin">'+t('w.loading')+'</div></div>'
    + '<div class="card pad"><div class="card-t">'+t('pr.calc')+'</div><div id="fi-calc"></div></div></div>';
  const idx = await apiGet('/pricing/index').catch(()=>null);
  if(idx){ const o=idx.overall;
    const top = idx.by_group.slice().sort((a,b)=>b.n-a.n).slice(0,6);
    const mx=Math.max(...top.map(g=>g.mean),1);
    const box=document.getElementById('fi-idx'); box.classList.remove('spin');
    box.innerHTML =
      `<div style="margin-bottom:12px"><div class="bigstat">${fmt(o.mean,1)}<small class="muted" style="font-size:.4em;margin-left:6px">${cur()}/kg</small></div><div class="sec-s" style="margin:0">${t('pr.avgRange', {a: fmt(o.min,1), b: fmt(o.max,1)})}</div></div>`
      + top.map(g=>hbar(`${tData(g.fiber_class)} / ${g.kalite} / ${g.region}`,g.mean,mx,'','var(--accent)',fmt(g.mean,1))).join('');
  }
  apiGet('/pricing/trend').then(tr=>{ const e=document.getElementById('fi-idx');
    if(e && tr.series) e.insertAdjacentHTML('beforeend',
      `<div class="sec-s" style="margin:16px 0 4px">${t('pr.trend')}</div>`+svgLine(tr.series,'index')); }).catch(()=>{});
  const model = await apiGet('/pricing/model').catch(()=>null);
  const c = document.getElementById('fi-calc');
  c.innerHTML =
    `<div class="sld"><label for="fc-pamuk">${t('dmp.cotton')}</label><input id="fc-pamuk" type="range" min="0" max="100" value="100"><span class="sv" id="fcv-pamuk">100</span></div>`
    + `<div class="sld"><label for="fc-elas">${t('dmp.elastane')}</label><input id="fc-elas" type="range" min="0" max="10" value="0"><span class="sv" id="fcv-elas">0</span></div>`
    + `<div class="sld"><label for="fc-mik">${t('why.qty')}</label><input id="fc-mik" type="range" min="100" max="2000" step="50" value="800"><span class="sv" id="fcv-mik">800</span></div>`
    + `<div class="row" style="gap:16px;margin:10px 0"><label class="row small" style="gap:8px">${t('dmp.grade')} <select id="fc-kal" style="width:auto"><option>A</option><option selected>B</option><option>C</option></select></label>`
    + `<label class="row small" style="gap:8px;cursor:pointer"><input id="fc-dog" type="checkbox"> ${t('w.verified')}</label></div>`
    + '<div id="fc-out" class="callout" style="margin-top:8px">…</div>'
    + (model&&model.ok?`<p class="sec-s" style="margin:10px 0 0">${t('pr.model', {r2: model.r2, n: model.n})} ${escH(model.note)}</p>`:'');
  const calc = debounce(async ()=>{
    const g=id=>document.getElementById(id);
    const body={pamuk:+g('fc-pamuk').value,polyester:0,elastan:+g('fc-elas').value,kalite:g('fc-kal').value,
      dogrulanmis:g('fc-dog').checked,miktar_kg:+g('fc-mik').value,gramaj:180};
    try{ const r=await apiPost('/pricing/suggest',body);
      document.getElementById('fc-out').innerHTML = r.predicted_tl_per_kg
        ? `${t('pr.suggested')} <b class="bigstat" style="font-size:1.6rem">${fmt(r.predicted_tl_per_kg,1)}</b> ${cur()}/kg · ${t('pr.band')} <b>${escH(r.recommended_band)}</b>`
        : t('pr.noData'); }
    catch(e){ document.getElementById('fc-out').textContent=t('w.calcFail'); }
  },160);
  ['fc-pamuk','fc-elas','fc-mik'].forEach(id=>{ const e=document.getElementById(id);
    e.oninput=()=>{ document.getElementById('fcv-'+id.split('-')[1]).textContent=e.value; calc(); }; });
  document.getElementById('fc-kal').onchange=calc; document.getElementById('fc-dog').onchange=calc; calc();
}

/* --- Etki & Politika: NDC/simülatör --- */
async function initEtki(){
  const host=document.getElementById('etki-root');
  if(!API_LIVE) return needBackend(host, t('tab.etki'));
  host.innerHTML =
    '<div class="hero" style="padding-top:8px"><div><div class="eyebrow">'+t('im.eyebrow')+'</div>'
    + '<h2 style="font-size:clamp(2rem,3.4vw,3rem);max-width:none">'+t('im.title')+'</h2>'
    + '<p class="lead">'+t('im.lead')+'</p></div>'
    + '<div class="hero-side"><span class="badge-live">'+t('badge.live')+'</span><span class="badge-demo">'+t('badge.demo')+'</span></div></div>'
    + '<div class="lgrid" style="margin-top:24px"><div class="card pad"><div class="card-t">'+t('im.scenario')+'</div><div id="et-sliders"></div></div>'
    + '<div class="card pad"><div id="et-out"></div></div></div>'
    + '<div class="lgrid" style="margin-top:20px"><div class="card pad"><div class="card-t">'+t('im.wp')+'</div><div id="et-wp" class="spin">…</div></div>'
    + '<div class="card pad"><div class="card-t">'+t('im.cmp')+'</div><div id="et-cmp" class="spin">…</div></div></div>'
    + '<div class="lgrid" style="margin-top:20px"><div class="card pad"><div class="card-t">'+t('im.econ')+'</div><div id="et-econ" class="spin">…</div></div>'
    + '<div class="card pad"><div class="card-t">'+t('im.heat')+'</div><div id="et-heat" class="spin">…</div></div></div>';
  const S={participation_pct:20,carbon_price_tl_per_ton:1000,new_facilities:2};
  const meta={participation_pct:[t('im.sPart'),0,100,1],carbon_price_tl_per_ton:[t('im.sCarbon'),0,3000,100],new_facilities:[t('im.sFac'),0,20,1]};
  document.getElementById('et-sliders').innerHTML = Object.keys(S).map(k=>
    `<div class="sld" style="grid-template-columns:170px 1fr 64px"><label for="s-${k}">${meta[k][0]}</label><input id="s-${k}" type="range" min="${meta[k][1]}" max="${meta[k][2]}" step="${meta[k][3]}" value="${S[k]}" data-s="${k}"><span class="sv" id="es-${k}">${fmt(S[k])}</span></div>`).join('');
  const run = debounce(async ()=>{
    try{ const r=await apiPost('/impact/simulate',S);
      document.getElementById('et-out').innerHTML =
        `<div class="eyebrow" style="margin-bottom:6px">${t('im.annual')}</div>`
        + `<div class="bigstat" style="font-size:3rem">${fmt(r.co2e_saving_t.conservative)}<small class="muted" style="font-size:.38em;margin-left:6px">${t('u.tonnes')} CO₂e</small></div>`
        + `<div class="sec-s" style="margin:4px 0 12px">${t('im.ecoUpper', {v: fmt(r.co2e_saving_t.ecoinvent)})}</div>`
        + `<table class="mini"><tr><th>${t('im.reach')}</th><td>${pc(r.effective_reach_pct)}</td></tr>`
        + `<tr><th>${t('im.recovered')}</th><td>${fmt(r.recovered_t)} ${t('u.tonnes')}</td></tr>`
        + `<tr><th>${t('im.matValue')}</th><td>${fmt(r.material_value_tl)} ${cur()}</td></tr>`
        + `<tr><th>${t('im.credit')}</th><td>${fmt(r.carbon_credit_value_tl)} ${cur()}</td></tr></table>`
        + `<div class="callout">${escH(r.climate_framing)}</div>`;
    }catch(e){ document.getElementById('et-out').textContent=t('w.calcFail'); }
  },160);
  host.querySelectorAll('input[data-s]').forEach(inp=> inp.oninput=()=>{
    S[inp.dataset.s]=+inp.value; document.getElementById('es-'+inp.dataset.s).textContent=fmt(+inp.value); run(); });
  run();
  apiGet('/impact/waste-prevention').then(w=>{
    const mx=w.total_fire_t||1, box=document.getElementById('et-wp'); box.classList.remove('spin');
    box.innerHTML =
      `<div class="sec-s" style="margin:0 0 4px">${t('im.wpDiv')}</div>`
      + hbar(t('im.wpRate'),w.landfill_diversion_rate_pct,100,'%','var(--verified)')
      + `<div class="sec-s" style="margin:12px 0 4px">${t('im.wpRoutes')}</div>`
      + hbar(t('casc.t2t'),w.recycled_textile_t,mx,' '+t('u.tonnes'),'var(--verified)')
      + hbar(t('casc.down'),w.downcycled_t,mx,' '+t('u.tonnes'),'var(--c1)')
      + hbar(t('casc.rdf'),w.energy_recovery_t,mx,' '+t('u.tonnes'),'var(--warn)')
      + `<p class="sec-s" style="margin:10px 0 0">${t('im.wpNote')}</p>`;
  }).catch(()=>{});
  apiGet('/impact/comparison').then(cmp=>{
    const box=document.getElementById('et-cmp'); box.classList.remove('spin');
    box.innerHTML =
      `<table class="mini"><tr><th>${t('im.cInd')}</th><th>${t('im.cVirgin')}</th><th>${t('im.cRec')}</th><th>${t('im.cSave')}</th></tr>`
      + cmp.rows.map(r=>`<tr><td>${escH(r.metric)}</td><td>${escH(r.virgin)}</td><td>${escH(r.recycled)}</td><td><b>${escH(r.saving)}</b></td></tr>`).join('')
      + '</table>';
  }).catch(()=>{});
  apiGet('/impact/unit-economics').then(u=>{
    const box=document.getElementById('et-econ'); box.classList.remove('spin');
    box.innerHTML =
      `<div class="bigstat" style="font-size:2rem">${fmt(u.contribution_margin_tl)} ${cur()}</div>`
      + `<div class="sec-s" style="margin:2px 0 10px">${t('im.margin', {kg: fmt(u.inputs.qty_kg), p: u.inputs.price_tl_per_kg})}</div>`
      + `<table class="mini"><tr><th>${t('im.gross')}</th><td>${fmt(u.gross_transaction_tl)} ${cur()}</td></tr>`
      + `<tr><th>${t('im.comm', {v: pc(u.inputs.commission_pct)})}</th><td>${fmt(u.commission_revenue_tl)} ${cur()}</td></tr>`
      + `<tr><th>${t('im.verif')}</th><td>−${fmt(u.verification_cost_tl)} ${cur()}</td></tr></table>`
      + `<div class="sec-s" style="margin:14px 0 4px">${t('im.rev3')}</div>`
      + u.revenue_model.map(l=>`<div class="lrow"><span><b>${l.layer}.</b> ${escH(l.name)}</span><span class="tag info">${escH(l.type)}</span></div>`).join('');
  }).catch(()=>{});
  apiGet('/public/opendata/aggregate').then(a=>{
    const mx=Math.max(...a.regions.map(r=>r.total_tonnes),1), box=document.getElementById('et-heat'); box.classList.remove('spin');
    box.innerHTML =
      a.regions.map(r=>`<div class="hb"><span class="hb-l">${escH(r.region)}</span><span class="hb-t"><span class="hb-f" style="width:${Math.round(r.total_tonnes/mx*100)}%;background:${heatColor(r.total_tonnes,mx)}"></span></span><span class="hb-v">${fmt(r.total_tonnes,1)} ${t('u.tonnes')}</span></div>`).join('')
      + `<p class="sec-s" style="margin:10px 0 0">${t('im.open', {l: escH(a.license)})}</p>`;
  }).catch(()=>{});
}

/* --- Menşe & Güven --- */
async function initMense(){
  const host=document.getElementById('mense-root');
  if(!API_LIVE) return needBackend(host, t('tab.mense'));
  host.innerHTML =
    '<div class="hero" style="padding-top:8px"><div><div class="eyebrow">'+t('me.eyebrow')+'</div>'
    + '<h2 style="font-size:clamp(2rem,3.4vw,3rem);max-width:none">'+t('me.title')+'</h2>'
    + '<p class="lead">'+t('me.lead')+'</p></div>'
    + '<div class="hero-side"><span class="badge-live">'+t('badge.live')+'</span><span class="badge-demo">'+t('badge.demo')+'</span></div></div>'
    + '<div class="card pad" style="margin:24px 0 20px"><div class="row" style="gap:16px;align-items:flex-end"><div style="flex:1;min-width:260px">'
    + '<label class="fld" for="me-sel">'+t('me.pick')+'</label><select id="me-sel"></select></div><div id="me-links" class="row" style="gap:10px"></div></div></div>'
    + '<div class="lgrid"><div id="me-pp"></div>'
    + '<div class="card pad"><div class="card-t" id="me-h">'+t('me.timeline')+'</div><div id="me-tl" class="spin">…</div></div></div>';
  const ps = await apiGet('/passports?limit=40').catch(()=>[]);
  const sel=document.getElementById('me-sel');
  sel.innerHTML = ps.map(p=>`<option value="${escH(p.code)}">${escH(p.code)} · ${escH(kumasAd(p.kumas))} · ${fmt(p.miktar_kg)} kg</option>`).join('');
  const load = async ()=>{
    const code=sel.value; if(!code) return;
    const qr = `${API_BASE}/passports/${encodeURIComponent(code)}/qr.svg`;
    document.getElementById('me-links').innerHTML =
      `<a class="btn" href="${API_BASE}/public/dmp/${encodeURIComponent(code)}?lang=${LANG}" target="_blank" rel="noopener">${icon('link',16)} ${t('me.public')}</a>`
      + `<a class="btn ghost" href="${API_BASE}/trust/${encodeURIComponent(code)}/grs.pdf?lang=${LANG}" target="_blank" rel="noopener">${icon('file',16)} ${t('me.grs')}</a>`
      + `<a class="btn ghost" href="${API_BASE}/passports/${encodeURIComponent(code)}/dpp.jsonld" target="_blank" rel="noopener">DPP JSON-LD</a>`;
    try{ const pv=await apiGet(`/trust/${encodeURIComponent(code)}/provenance`);
      const ok=pv.verification.valid, tl=pv.timeline||[];
      const pp=pv.passport, last=tl.length?tl[tl.length-1].hash:'';
      document.getElementById('me-pp').innerHTML = passportHTML(
        {id:code, sehir:pp.sehir, kumas:pp.kumas, pamuk:pp.pamuk, polyester:pp.polyester, elastan:pp.elastan,
         gramaj:pp.gramaj, kalite:pp.kalite, miktar_kg:pp.miktar_kg, dogrulanmis:pp.dogrulanmis},
        {code, qr, fp:last, extra:`<div class="pp-f"><div class="l">${t('me.status')}</div><div class="d">${escH(tData(pp.status||'—'))}</div></div>`});
      document.getElementById('me-h').innerHTML = `<span>${t('me.timeline')}</span><span class="tag">${tn('me.links', tl.length)}</span>`;
      const step = 0.32;
      document.getElementById('me-tl').innerHTML =
        '<ol class="chain">'+tl.map((e,i)=>`<li style="animation-delay:${(i*step).toFixed(2)}s"><span class="node"></span>`
          +`<div><div class="ev">${escH(e.label)}</div>${e.created_at?`<div class="ts">${escH(fmtDate(e.created_at))}</div>`:''}</div>`
          +`<div class="hh">#${e.seq} · ${escH(e.hash.slice(0,6))}…${escH(e.hash.slice(-4))}</div></li>`).join('')+'</ol>'
        + `<div class="chain-ok${ok?'':' bad'}" style="animation-delay:${(tl.length*step+.15).toFixed(2)}s">`
        + `<b>${ok?'✓ '+tn('me.ok', tl.length):'✗ '+t('me.bad')}</b>`
        + `<span class="mono small muted">SHA-256</span></div>`;
      document.getElementById('me-tl').classList.remove('spin');
    }catch(e){ document.getElementById('me-tl').innerHTML=`<span class="spin">${t('w.fetchFail')}</span>`; }
  };
  // Açılışta zinciri en zengin olan pasaport: NIR/lab doğrulanmış ilk parti
  const rich = ps.find(p=>p.dogrulanmis); if (rich) sel.value = rich.code;
  sel.onchange=load; load();
}

/* --- Görüntü Zekâsı: gerçek istemci-taraflı CNN (MobileNet) + görüntü analizi --- */
let _tfLoaded=false, _mnModel=null, _embModel=null, _refEmb=null;
function loadScript(src){ return new Promise((res,rej)=>{ const s=document.createElement('script');
  s.src=src; s.onload=res; s.onerror=()=>rej(new Error('load failed: '+src)); document.head.appendChild(s); }); }
function drawSwatch(ctx, kind, ph){
  ph = ph||0;   // faz: aynı kumaşın farklı örneği (few-shot çeşitliliği)
  const W=ctx.canvas.width, H=ctx.canvas.height, img=ctx.createImageData(W,H), d=img.data;
  const rnd=(x,y)=>{ const v=Math.sin((x+ph*7)*12.9898+(y+ph*13)*78.233)*43758.5453; return (v-Math.floor(v)); };
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    let r,g,b; const n=rnd(x,y);
    if(kind==='denim'){ const w=((x+y)%6<3)?18:-18; r=45+w*0.3+n*22; g=75+w*0.4+n*22; b=120+w*0.5+n*22; }
    else if(kind==='pamuk'){ r=232+n*14; g=228+n*14; b=216+n*14; }
    else { const f=rnd(x*2,y*3); r=150+f*80; g=70+f*40; b=70+f*40; }
    const i=(y*W+x)*4; d[i]=Math.min(255,r|0); d[i+1]=Math.min(255,g|0); d[i+2]=Math.min(255,b|0); d[i+3]=255;
  }
  ctx.putImageData(img,0,0);
}
function pixelStats(ctx,W,H){
  const d=ctx.getImageData(0,0,W,H).data, n=W*H; let r=0,g=0,b=0;
  for(let i=0;i<d.length;i+=4){ r+=d[i]; g+=d[i+1]; b+=d[i+2]; }
  r/=n; g/=n; b/=n; let out=0, grad=0;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){ const i=(y*W+x)*4;
    if(Math.abs(d[i]-r)+Math.abs(d[i+1]-g)+Math.abs(d[i+2]-b)>150) out++;
    if(x>0){ const j=i-4; grad+=Math.abs(d[i]-d[j])+Math.abs(d[i+1]-d[j+1])+Math.abs(d[i+2]-d[j+2]); } }
  return {r:r|0,g:g|0,b:b|0, contamination:out/n, texture:grad/(n*3)};
}
function colorName(r,g,b){ const mx=Math.max(r,g,b), mn=Math.min(r,g,b);
  if(mx-mn<28) return mx>205?t('col.offwhite'):(mx<80?t('col.dark'):t('col.grey'));
  if(b>r&&b>=g) return t('col.blue'); if(r>g&&r>b) return t('col.red');
  if(g>r&&g>b) return t('col.green'); if(r>205&&g>185) return t('col.beige'); return t('col.mixed'); }
function embed(src){ return tf.tidy(()=>{
  const t=tf.browser.fromPixels(src).resizeBilinear([224,224]).toFloat().div(127.5).sub(1).expandDims(0);
  // Gömme = ara katman (global average pooling) çıktısı — 1000-sınıf softmax OLASILIĞI
  // DEĞİL. Softmax dağılımı üzerinde kosinüs benzerliği yanıltıcıydı; asıl öznitelik
  // vektörü GAP katmanından alınır (gerçek bir gömme).
  return _embModel.predict(t).squeeze(); }); }
function cosine(a,b){ return tf.tidy(()=>{ const dot=tf.sum(tf.mul(a,b));
  const na=tf.sqrt(tf.sum(tf.square(a))), nb=tf.sqrt(tf.sum(tf.square(b)));
  return dot.div(na.mul(nb)).dataSync()[0]; }); }

async function initGoruntu(){
  const host=document.getElementById('goruntu-root');
  if(!API_LIVE) return needBackend(host, t('tab.goruntu'));
  host.innerHTML =
    '<div class="hero" style="padding-top:8px"><div><div class="eyebrow">'+t('gz.eyebrow')+'</div>'
    + '<h2 style="font-size:clamp(2rem,3.4vw,3rem);max-width:none">'+t('gz.title')+'</h2>'
    + '<p class="lead">'+t('gz.lead')+'</p></div>'
    + '<div class="hero-side"><span class="badge-live">'+t('badge.live')+'</span><span class="badge-planned">'+t('gz.poc')+'</span></div></div>'
    + '<div id="gz-status" class="callout" style="margin:24px 0 20px">'+t('gz.loading')+'</div>'
    + '<div class="lgrid"><div class="card pad">'
    + '<div class="sec-s" style="margin:0 0 10px">'+t('gz.pick')+'</div>'
    + '<div id="gz-samples" style="display:flex;gap:10px;flex-wrap:wrap"></div>'
    + '<div class="row" style="margin-top:14px;gap:10px"><label class="btn ghost small" style="cursor:pointer">'+icon('camera',15)+' '+t('gz.upload')
    + '<input type="file" id="gz-file" accept="image/*" class="sr-only"></label><span id="gz-fname" class="small muted"></span></div>'
    + '<canvas id="gz-canvas" width="180" height="180" style="margin-top:12px;border-radius:12px;border:1px solid var(--line);max-width:100%"></canvas></div>'
    + '<div class="card pad"><div class="card-t">'+t('gz.result')+'</div>'
    + '<div id="gz-out"><span class="sec-s">'+t('gz.empty')+'</span></div></div></div>';
  const st=document.getElementById('gz-status');
  try{
    await ensureVision(); st.textContent=t('gz.loadingModel');
    if(!_mnModel) _mnModel=await tf.loadLayersModel(API_BASE+'/vendor/mobilenet_v1_0.25_224/model.json');
    // Gömme modeli = MobileNet'in GAP ara katmanı (softmax değil) → anlamlı öznitelik
    if(!_embModel) _embModel=tf.model({inputs:_mnModel.inputs,
                     outputs:_mnModel.getLayer('global_average_pooling2d_1').output});
    if(!_refEmb){ _refEmb={};
      for(const k of ['denim','pamuk','polar']){ const c=document.createElement('canvas');
        c.width=c.height=180; const cc=c.getContext('2d');
        // Çok-örnekli few-shot: aynı kumaşın iki farklı fazından gömme ortalaması
        drawSwatch(cc, k, 0); const e0=embed(c);
        drawSwatch(cc, k, 5); const e1=embed(c);
        _refEmb[k]=tf.keep(tf.tidy(()=>e0.add(e1).div(2))); e0.dispose(); e1.dispose(); } }
    st.innerHTML='<b style="color:var(--verified)">● '+t('gz.ready')+'</b> — '+t('gz.readyD');
  }catch(e){ st.innerHTML='<b style="color:var(--danger)">'+t('gz.fail')+'</b> — '+t('gz.failD')+' '+escH(''+e); return; }

  const cv=document.getElementById('gz-canvas'), cx=cv.getContext('2d');
  async function analyze(){
    const out=document.getElementById('gz-out'); out.innerHTML=`<span class="spin">${t('gz.analyzing')}</span>`;
    const s=pixelStats(cx,cv.width,cv.height);
    // CNN: sorgu gömme → referanslara kosinüs benzerliği
    const q=embed(cv); const sims={}; for(const k in _refEmb) sims[k]=cosine(q,_refEmb[k]); q.dispose();
    const best=Object.keys(sims).reduce((a,b)=>sims[a]>=sims[b]?a:b);
    // Göreli benzerlik güveni = ortalama-çıkarılmış softmax (T=0.2). Çok küçük T (0.03)
    // her küçük farkı ~%100'e itiyor ve aşağıdaki kosinüs satırıyla çelişiyordu → dürüst değil.
    const _vals=Object.values(sims), _mean=_vals.reduce((a,b)=>a+b,0)/(_vals.length||1);
    const T=0.2; let _sum=0; const _ex={}; for(const k in sims){ _ex[k]=Math.exp((sims[k]-_mean)/T); _sum+=_ex[k]; }
    const conf=Math.round(100*_ex[best]/_sum);
    // Gerçek ayrım kanıtı: her referansa kosinüs benzerliği (hardcoded değil, ölçülen)
    const simList=Object.keys(sims).sort((a,b)=>sims[b]-sims[a])
      .map(k=>`${t('gz.fam.'+k)} ${pc(Math.max(0,Math.round(sims[k]*100)))}`).join(' · ');
    // Lif ailesi → tutarlı DMP değerleri (toplam %100 + kumaşa uygun gramaj aralığı)
    const AKTAR={denim:{kumas:'denim',pamuk:100,poly:0,gramaj:380},
                 pamuk:{kumas:'suprem',pamuk:100,poly:0,gramaj:180},
                 polar:{kumas:'polar',pamuk:0,poly:100,gramaj:280}};
    const av=AKTAR[best]; const kumas=av.kumas, pamuk=av.pamuk, poly=av.poly, gramaj=av.gramaj;
    const kont = s.contamination>0.06;
    const renk=colorName(s.r,s.g,s.b);
    out.innerHTML =
      `<div style="display:flex;gap:10px;align-items:center;margin-bottom:8px"><span style="width:26px;height:26px;border-radius:6px;border:1px solid var(--line-2);background:rgb(${s.r},${s.g},${s.b})"></span>`
      +`<b class="bigstat" style="font-size:1.6rem">${escH(kumasAd(kumas))}</b><span class="tag ${conf>50?'ok':'warn'}">${t('gz.sim', {v: pc(conf)})}</span></div>`
      +`<table class="mini"><tr><th>${t('gz.color')}</th><td>${renk} (rgb ${s.r},${s.g},${s.b})</td></tr>`
      +`<tr><th>${t('gz.family')}</th><td>${escH(t('gz.fam.'+best))} <span class="sec-s">· ${t('gz.template')}</span></td></tr>`
      +`<tr><th>${t('gz.cos')}</th><td>${simList}</td></tr>`
      +`<tr><th>${t('gz.texture')}</th><td>${s.texture>26?t('gz.rough'):t('gz.flat')} (${s.texture.toFixed(0)})</td></tr>`
      +`<tr><th>${t('gz.contam')}</th><td>${kont?'<b style="color:var(--danger)">'+t('gz.suspect')+' ('+pc((s.contamination*100).toFixed(1))+')</b>':t('gz.low')+' ('+pc((s.contamination*100).toFixed(1))+')'}</td></tr></table>`
      +`<button class="btn" id="gz-aktar" style="margin-top:14px">${t('gz.transfer')}</button>`
      +`<p class="sec-s" style="margin:10px 0 0">${t('gz.note')}</p>`;
    document.getElementById('gz-aktar').onclick=()=>{
      const set=(id,v)=>{ const el=document.getElementById(id); if(el){ el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); } };
      activate('dmp');
      set('d-kumas',kumas); set('d-pamuk',pamuk); set('d-poly',poly); set('d-elas',0); set('d-gramaj',gramaj);
      toast(t('gz.tTransfer'),'ok');
    };
  }
  // örnek doku düğmeleri
  const box=document.getElementById('gz-samples');
  ['denim','pamuk','polar'].forEach(k=>{ const c=document.createElement('canvas'); c.width=c.height=64;
    c.style.cssText='border-radius:8px;cursor:pointer;border:2px solid transparent';
    c.title=t('gz.fam.'+k); c.tabIndex=0; c.setAttribute('role','button'); c.setAttribute('aria-label', t('gz.sampleAria', {k: t('gz.fam.'+k)}));
    drawSwatch(c.getContext('2d'),k);
    const sec=()=>{ box.querySelectorAll('canvas').forEach(x=>x.style.borderColor='transparent'); c.style.borderColor='var(--accent)';
      cx.clearRect(0,0,cv.width,cv.height); drawSwatch(cx, k); analyze(); };  // referansla aynı çözünürlükte üret
    c.onclick=sec; c.onkeydown=(e)=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); sec(); } };
    box.appendChild(c); });
  document.getElementById('gz-file').onchange=(ev)=>{ const f=ev.target.files[0]; if(!f) return;
    const fn=document.getElementById('gz-fname'); if(fn) fn.textContent=f.name;
    const im=new Image(); im.onload=()=>{ cx.drawImage(im,0,0,cv.width,cv.height); analyze(); URL.revokeObjectURL(im.src); };
    im.src=URL.createObjectURL(f); };
}
async function ensureVision(){ if(_tfLoaded) return;
  await loadScript(API_BASE+'/vendor/tf.min.js'); _tfLoaded=true; }

/* ---------------- Sekme yönetimi + init ---------------- */
const rendered = {};
function activate(name){
  document.querySelectorAll('.tab').forEach(b=>{ const sel=b.dataset.tab===name;
    b.setAttribute('aria-selected', sel); b.tabIndex = sel ? 0 : -1; });
  document.querySelectorAll('.panel').forEach(p=> p.classList.toggle('active', p.id==='tab-'+name));
  curTab = name;
  if (rendered[name]) return; rendered[name]=true;
  const _render = ({genel:renderGenel, pazar:renderPazarSelect, dmp:initDMP, dashboard:renderDashboard,
    entegrasyon:renderEntegrasyon, neden:renderNeden, optim:initOptim, fiyat:initFiyat, etki:initEtki,
    mense:initMense, goruntu:initGoruntu, mevzuat:initMevzuat})[name];
  if (_render) _render();   // eşlemede olmayan ad = render gerektirmeyen statik panel (guard)
}
document.querySelectorAll('.tab').forEach(b=> b.onclick=()=>activate(b.dataset.tab));
// WAI-ARIA tablist bağları: aria-controls (sekme→panel) + role=tabpanel + aria-labelledby
document.querySelectorAll('.tab').forEach(b=>{ if(!b.id) b.id='tabbtn-'+b.dataset.tab; b.setAttribute('aria-controls','tab-'+b.dataset.tab); });
document.querySelectorAll('.panel').forEach(p=>{ p.setAttribute('role','tabpanel'); p.setAttribute('aria-labelledby','tabbtn-'+p.id.replace('tab-','')); p.setAttribute('tabindex','0'); });
// Sekmelerde klavye navigasyonu (WAI-ARIA tablist deseni)
(function(){
  const tablist=document.querySelector('[role=tablist]');
  if(!tablist) return;
  tablist.addEventListener('keydown', e=>{
    const tabs=[...document.querySelectorAll('.tab')].filter(t=> t.style.display!=='none');
    const cur=tabs.findIndex(t=>t.getAttribute('aria-selected')==='true');
    let ni=-1;
    if(e.key==='ArrowRight'||e.key==='ArrowDown') ni=(cur+1)%tabs.length;
    else if(e.key==='ArrowLeft'||e.key==='ArrowUp') ni=(cur-1+tabs.length)%tabs.length;
    else if(e.key==='Home') ni=0;
    else if(e.key==='End') ni=tabs.length-1;
    if(ni>=0){ e.preventDefault(); activate(tabs[ni].dataset.tab); tabs[ni].focus(); }
  });
})();
document.getElementById('ent-yenile').onclick = ()=>{ entIdx++; renderEntegrasyon(); };
document.getElementById('ent-gonder').onclick = entGonder;
document.querySelectorAll('[data-si]').forEach(e=> e.innerHTML = icon(e.dataset.si, 18));
document.querySelectorAll('[data-si-big]').forEach(e=> e.innerHTML = icon(e.dataset.siBig, 30));
applyTheme(QS.theme || pref('reloop_theme') || 'dark');
{ const tb = document.getElementById('theme-btn'); if (tb) tb.onclick = toggleTheme; }

/* ---------------- Persona (Firma / Kamu) — iki taraf ayrı görünüm ---------------- */
let curPersona = 'firma';
const PERSONA_LANDING = {firma:'genel', kamu:'dashboard'};
function setPersona(p){
  const changed = (p !== curPersona);
  curPersona = p;
  document.querySelectorAll('[data-persona-btn]').forEach(b=>
    b.setAttribute('aria-pressed', String(b.dataset.personaBtn===p)));
  document.querySelectorAll('.tab').forEach(tb=>{
    const per = tb.dataset.persona;
    tb.style.display = (per==='both' || per===p) ? '' : 'none';
  });
  // Persona GERÇEKTEN değiştiyse o tarafın açılış sekmesine geç (init'te değil).
  if(changed) activate(PERSONA_LANDING[p]);
}
document.querySelectorAll('[data-persona-btn]').forEach(b=>
  b.onclick = ()=> setPersona(b.dataset.personaBtn));

/* -------- Atık akışı şeridi: tekstil aktif pilot, diğerleri planlanan -------- */
const WASTE_STREAMS = [
  {k:'ws.textile', durum:'aktif'},
  {k:'ws.leather', durum:'yol'},
  {k:'ws.carpet',  durum:'yol'},
  {k:'ws.tech',    durum:'yol'},
  {k:'ws.pack',    durum:'yol'},
];
function renderWastebar(){
  const box = document.getElementById('wastebar'); if(!box) return;
  box.innerHTML = `<span class="lead">${t('ws.lead')}</span>` +
    WASTE_STREAMS.map(w=> w.durum==='aktif'
      ? `<span class="wtag on">${icon('check',13)} ${t(w.k)} · ${t('ws.active')}</span>`
      : `<span class="wtag" aria-disabled="true">${t(w.k)}</span>`).join('') +
    `<span class="wnote"><span class="badge-planned">${t('badge.planned')}</span> ${t('ws.note')}</span>`;
}

/* ---------------- Dil değiştirme: statik metin + tüm sekmeler yeniden çizilir ---------------- */
let apiDb = null;   // canlı backend etiketi (dil değişince yeniden yazılır)
function applyStatic(){
  if (!HAS_DOM) return;
  document.documentElement.setAttribute('lang', LANG);
  document.documentElement.classList.remove('i18n-pending');
  document.querySelectorAll('[data-i18n]').forEach(e=>{ e.textContent = t(e.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(e=>{ e.innerHTML = t(e.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-ph]').forEach(e=>{ e.setAttribute('placeholder', t(e.dataset.i18nPh)); });
  document.querySelectorAll('[data-i18n-aria]').forEach(e=>{ e.setAttribute('aria-label', t(e.dataset.i18nAria)); });
  document.querySelectorAll('[data-lang-btn]').forEach(b=> b.setAttribute('aria-pressed', String(b.dataset.langBtn===LANG)));
  document.title = t('meta.title');
  const tb = document.getElementById('theme-btn'); if (tb) tb.title = t('theme.toggle');
  setApiPill();
  if (touring) tourBar();
}
function setLang(l, rerender){
  LANG = (l === 'tr') ? 'tr' : 'en';
  applyStatic();
  renderWastebar();
  if (!rerender) return;
  const sc = document.getElementById('reloop-syscard'); if (sc) sc.remove();
  for (const k in rendered) rendered[k] = false;
  if (API_LIVE && window.__reloopSys) window.__reloopSys();
  activate(curTab);
}
document.querySelectorAll('[data-lang-btn]').forEach(b=> b.onclick = ()=>{
  if (b.dataset.langBtn === LANG) return;
  pref('reloop_lang', b.dataset.langBtn); setLang(b.dataset.langBtn, true);
});
function setApiPill(){
  if (!HAS_DOM) return;
  const pill = document.getElementById('api-pill'); if (!pill) return;
  const txt = pill.querySelector('.apitxt');
  pill.classList.toggle('live', !!API_LIVE);
  if (document.body) document.body.classList.toggle('api-live', !!API_LIVE);
  if (txt) txt.textContent = API_LIVE ? t('api.live', {db: apiDb || 'db'}) : t('api.local');
}

/* ---------------- Sunum (stant) modu + demoyu sıfırla ----------------
   Sunum: büyük tip ölçeği, tam ekran, ← → ile sekmeler, Esc ile çıkış. Giriş istemez.
   Sıfırla: yerel kayıtlar + açık işlem temizlenir; canlı backend demo modundaysa örnek
   ekosistem sunucuda da yeniden yüklenir. */
let presenting = false;
function setPresent(on){
  presenting = !!on;
  if (!HAS_DOM) return;
  document.documentElement.classList.toggle('present', presenting);
  if (!presenting && typeof stopTour === 'function') stopTour();
  if (typeof armIdle === 'function') armIdle();
  const lbl = document.getElementById('present-lbl');
  if (lbl){ lbl.dataset.i18n = presenting ? 'present.exit' : 'present.btn'; lbl.textContent = t(lbl.dataset.i18n); }
  try{
    if (presenting && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(()=>{});
    if (!presenting && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(()=>{});
  }catch(e){}
}
function visibleTabs(){ return [...document.querySelectorAll('.tab')].filter(tb=> tb.style.display!=='none'); }
if (HAS_DOM){
  const pb = document.getElementById('present-btn'); if (pb) pb.onclick = ()=> setPresent(!presenting);
  document.addEventListener('fullscreenchange', ()=>{ if (!document.fullscreenElement && presenting) setPresent(false); });
  document.addEventListener('keydown', e=>{
    if (!presenting) return;
    const tag = (e.target && e.target.tagName) || '';
    if (/INPUT|SELECT|TEXTAREA/.test(tag)) return;
    if (e.key === 'Escape'){ setPresent(false); return; }
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if (e.target && e.target.closest && e.target.closest('[role=tablist]')) return;   // tablist kendi gezer
    const tabs = visibleTabs(), cur = tabs.findIndex(tb=> tb.dataset.tab===curTab);
    const ni = (cur + (e.key==='ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    e.preventDefault(); activate(tabs[ni].dataset.tab); window.scrollTo({top:0, behavior:'smooth'});
  });
  const rb = document.getElementById('reset-btn');
  if (rb){ rb.innerHTML = icon('reset', 17); rb.onclick = resetDemo; }
}
async function resetDemo(){
  if (HAS_DOM && typeof confirm === 'function' && !confirm(t('present.resetConfirm'))) return;
  userPartiler = []; kayitlariKaydet();
  try{ localStorage.removeItem('reloop_sayac'); }catch(e){}
  islem = null; seciliTalep = null; entIdx = 0;
  let server = false;
  if (API_LIVE){
    try{ const r = await fetch(API_BASE + '/demo/reset', {method:'POST', headers:{'Accept-Language': LANG}}); server = r.ok; }catch(e){}
  }
  for (const k in rendered) rendered[k] = false;
  const sc = document.getElementById('reloop-syscard'); if (sc) sc.remove();
  if (API_LIVE && window.__reloopSys) window.__reloopSys();
  setPersona('firma'); activate('genel');
  if (HAS_DOM) window.scrollTo({top:0, behavior:'smooth'});
  toast(server ? t('present.resetDone') : t('present.resetLocal'), 'ok');
}

/* ---------------- Otomatik tur (stant: kimse dokunmazken hikâyeyi anlatır) ----------------
   Sunum modunda TOUR_IDLE ms hareketsizlikten sonra başlar (ya da T tuşu / ?tour=1).
   Her durakta sayfa yavaşça kaydırılır; herhangi bir dokunuş/tuş kontrolü geri verir. */
const TOUR_STEPS = [
  {p:'firma', tab:'genel'}, {p:'firma', tab:'dmp'}, {p:'firma', tab:'pazar'},
  {p:'firma', tab:'mense', live:true}, {p:'firma', tab:'mevzuat'}, {p:'firma', tab:'neden'},
  {p:'kamu', tab:'dashboard'}, {p:'kamu', tab:'entegrasyon'}, {p:'kamu', tab:'etki', live:true},
];
const TOUR_DWELL = 14000, TOUR_IDLE = 45000;
let touring = false, tourIdx = -1, tourTimer = null, idleTimer = null, scrollAnim = null;
function tourBar(){
  let b = document.getElementById('tour-bar');
  if (!b){ b = el('div','tour-bar'); b.id='tour-bar'; b.setAttribute('role','status');
    b.innerHTML = `<span class="tb-dot"></span><span class="tb-t"></span><span class="tb-h"></span><i class="tb-p"></i>`;
    document.body.appendChild(b); }
  b.querySelector('.tb-t').textContent = t('tour.on');
  b.querySelector('.tb-h').textContent = t('tour.hint');
  return b;
}
function slowScroll(){
  cancelAnimationFrame(scrollAnim);
  const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const target = Math.min(max, innerHeight * 1.1), t0 = performance.now() + 3500, dur = TOUR_DWELL - 5500;
  const step = now => { if (!touring) return; const k = Math.min(1, Math.max(0, (now - t0) / dur));
    const e = k < .5 ? 2*k*k : 1 - Math.pow(-2*k + 2, 2) / 2; scrollTo(0, target * e);
    if (k < 1) scrollAnim = requestAnimationFrame(step); };
  scrollAnim = requestAnimationFrame(step);
}
function tourNext(){
  if (!touring) return;
  const steps = TOUR_STEPS.filter(x => !x.live || API_LIVE);
  tourIdx = (tourIdx + 1) % steps.length;
  const st = steps[tourIdx];
  if (curPersona !== st.p) setPersona(st.p);
  rendered[st.tab] = false;            // her turda animasyonlar yeniden oynasın
  activate(st.tab); scrollTo(0, 0); slowScroll();
  const bar = tourBar(), pr = bar.querySelector('.tb-p');
  pr.style.transition = 'none'; pr.style.transform = 'scaleX(0)'; void pr.offsetWidth;
  pr.style.transition = `transform ${TOUR_DWELL}ms linear`; pr.style.transform = 'scaleX(1)';
  clearTimeout(tourTimer); tourTimer = setTimeout(tourNext, TOUR_DWELL);
}
function startTour(){
  if (!HAS_DOM || touring) return;
  if (!presenting) setPresent(true);
  touring = true; tourIdx = -1; document.documentElement.classList.add('touring');
  tourBar(); tourNext();
}
function stopTour(){
  if (!touring) return;
  touring = false; clearTimeout(tourTimer); cancelAnimationFrame(scrollAnim);
  document.documentElement.classList.remove('touring');
  const b = document.getElementById('tour-bar'); if (b) b.remove();
}
function armIdle(){
  clearTimeout(idleTimer);
  if (presenting && !touring) idleTimer = setTimeout(startTour, TOUR_IDLE);
}
if (HAS_DOM){
  const wake = e => {
    if (touring){ stopTour(); if (e && e.type === 'keydown') e.stopImmediatePropagation(); }
    armIdle();
  };
  ['pointerdown','wheel','touchstart'].forEach(ev => addEventListener(ev, wake, {passive:true, capture:true}));
  addEventListener('keydown', e => {
    if (presenting && !touring && (e.key === 't' || e.key === 'T') && !/INPUT|SELECT|TEXTAREA/.test((e.target||{}).tagName||'')){
      e.preventDefault(); startTour(); return; }
    wake(e);
  }, true);
}

setLang(initialLang(), false);
setPersona(QS.persona === 'kamu' ? 'kamu' : 'firma');   // firma görünümü + tab filtresi
activate(QS.tab && HAS_DOM && document.getElementById('tab-'+QS.tab) ? QS.tab : (curPersona==='kamu' ? 'dashboard' : 'genel'));
if (QS.present === '1' && HAS_DOM) { document.documentElement.classList.add('present'); presenting = true;
  const lbl = document.getElementById('present-lbl'); if (lbl){ lbl.dataset.i18n='present.exit'; lbl.textContent=t('present.exit'); } }
if (QS.present === '1' && HAS_DOM) armIdle();
if (QS.tour === '1' && HAS_DOM) setTimeout(startTour, 1200);

/* ---------------- Canlı API köprüsü (opsiyonel, sahne-güvenli) ----------------
   Gerçek FastAPI+DB backend'i AÇIKSA arayüz onu algılar ve "Canlı API" gösterir;
   backend kapalıysa hiçbir şey bozulmaz — arayüz gömülü veriyle çevrimdışı çalışır.
   Backend adresi ?api=... ile override edilebilir (varsayılan 127.0.0.1:8000).
   NOT: yalnız gerçek tarayıcıda çalışır; DOM'suz ortamda (parite testi VM'i) no-op. */
if (HAS_DOM && typeof fetch==='function'
    && typeof URLSearchParams==='function' && typeof location!=='undefined') (function(){
  const base = API_BASE;
  let dash = null;
  async function jget(path, ms){
    const ac = new AbortController(); const to = setTimeout(()=>ac.abort(), ms||1800);
    try{ const r = await fetch(base+path, {signal: ac.signal, mode:'cors', headers:{'Accept-Language': LANG}});
         if(!r.ok) throw new Error('http '+r.status); return await r.json(); }
    finally{ clearTimeout(to); }
  }
  function systemCard(){
    const host = document.getElementById('tab-genel'); if(!host) return;
    if(document.getElementById('reloop-syscard')) return;
    const counts = dash ? t('sys.counts', {b: fmt(dash.batches), d: fmt(dash.demands), m: fmt(dash.matched), t: fmt(dash.routed_tonnes,1)}) : '—';
    const box = document.createElement('div');
    box.id = 'reloop-syscard'; box.className = 'syscard dev-only';
    box.innerHTML = `<b class="live">● ${t('sys.live')}</b><span>${t('sys.stack')}</span>`
      + `<span class="mono small">${counts}</span>`
      + `<span style="margin-left:auto;display:flex;gap:14px"><a href="${base}/docs" target="_blank" rel="noopener">Swagger ↗</a>`
      + `<a href="${base}/public/dmp/P0117?lang=${LANG}" target="_blank" rel="noopener">${t('sys.sample')} ↗</a></span>`;
    host.insertBefore(box, host.firstChild);
  }
  window.__reloopSys = systemCard;
  (async function probe(){
    try{
      const h = await jget('/health', 1500);
      dash = await jget('/public/dashboard', 3000).catch(()=>null);
      API_LIVE = true; apiDb = h.db || 'db';
      setApiPill();
      systemCard();
      LIVE_TABS.forEach(function(k){ rendered[k] = false; });  // bayat "backend gerekir" render'larını temizle
      if (LIVE_TABS.has(curTab)) activate(curTab);
    }catch(e){ API_LIVE = false; setApiPill(); }
  })();
})();
