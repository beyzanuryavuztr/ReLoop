"use strict";
const RELOOP = __RELOOP_DATA__;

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
  const r = await fetch(API_BASE + path, { mode: "cors" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
// Arayüzün canlı POST'ları üretici/satıcı işidir (DMP oluştur, fire tahmini) →
// demo satıcı anahtarıyla kimliklenir (backend require_auth AÇIK). Anahtar demo'dur
// (README'de); üretimde gerçek anahtar dağıtılır.
const DEMO_API_KEY = "demo-seller-key";
async function apiPost(path, body) {
  const r = await fetch(API_BASE + path, { method: "POST", mode: "cors",
    headers: { "Content-Type": "application/json", "X-API-Key": DEMO_API_KEY },
    body: JSON.stringify(body) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}
// Canlı gerektiren sekmeler için ortak "backend kapalı" mesajı
function needBackend(host, ne) {
  host.innerHTML = '<div class="card" style="padding:22px;text-align:center">'
    + '<div style="font-size:15px;font-weight:700;color:var(--orta)">' + ne
    + ' — canlı backend gerektirir</div>'
    + '<p style="color:var(--gri);margin:8px 0 0">Kök klasördeki <code>baslat_windows.bat</code> (Windows) ya da '
    + '<code>baslat_mac.command</code> (macOS) dosyasına çift tıklayın; arayüz <code>http://127.0.0.1:8000/app</code> '
    + 'adresinde açılır ve 12 sekme de canlı gelir.<br>'
    + 'Elle: <code>cd backend &amp;&amp; uvicorn app.main:app</code> · '
    + 'başka makine: <code>?api=http://SUNUCU:8000</code></p></div>';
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
    u.push(`Gramaj ${p.gramaj} g/m², '${p.kumas}' için beklenen ${ar[0]}–${ar[1]} g/m² dışında`);
  const bek = C.beklenen_lif[p.kumas];
  if (bek === "polyester" && p.pamuk > 50) u.push(`'${p.kumas}' tipik olarak polyesterdir ama beyan %${Math.round(p.pamuk)} pamuk`);
  if (bek === "pamuk" && p.polyester > 50) u.push(`'${p.kumas}' tipik olarak pamuktur ama beyan %${Math.round(p.polyester)} polyester`);
  if (Math.abs((p.pamuk + p.polyester + p.elastan) - 100) > 0.5) u.push("Lif oranları toplamı %100 değil");
  return u;
}
function sertFiltre(p, t){
  if (p.elastan > Math.min(t.max_elastan, C.elastan_esik)) return [false, `elastan %${p.elastan.toFixed(1)} eşiği aşıyor`];
  if (p.miktar_kg < C.min_miktar) return [false, `miktar ${p.miktar_kg} kg < ${C.min_miktar} kg`];
  if (C.kalite_sira[p.kalite] < C.kalite_sira[t.min_kalite]) return [false, `kalite ${p.kalite} < istenen ${t.min_kalite}`];
  if (p.pamuk < t.min_pamuk) return [false, `pamuk %${Math.round(p.pamuk)} < istenen %${Math.round(t.min_pamuk)}`];
  if (p.min_fiyat > t.max_fiyat) return [false, `taban fiyat ${p.min_fiyat} > tavan ${t.max_fiyat} TL/kg`];
  const d = haversine(p.lat, p.lon, t.lat, t.lon);
  if (d > C.mesafe_yaricap) return [false, `mesafe ${Math.round(d)} km > ${C.mesafe_yaricap} km`];
  if (t.dogrulanmis_ister && !p.dogrulanmis) return [false, "doğrulanmış parti isteniyor"];
  return [true, "geçti"];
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
function uygunluk(p, t){
  const tutarli = tutarsizlik(p).length === 0;
  const AK = C.atik_kodu || "04 02 22";
  const yasal = [
    {kural:"UÇBS/TABS beyanı tutarlı", ok:tutarli,
     detay: tutarli ? `Atık kodu ${AK} beyanı geçerli` : "DMP tutarsız → UÇBS/TABS beyanı reddedilir"},
    {kural:`Atık kodu ${AK} — tehlikesiz, pre-consumer`, ok:true,
     detay:"İşlenmiş tekstil elyafı atığı; mekanik geri kazanıma uygun"},
  ];
  const firma = [
    {kural:`Elastan ≤ %${(t.max_elastan||0).toFixed(0)} (firma tavanı)`, ok:p.elastan <= t.max_elastan, detay:`parti elastan %${p.elastan.toFixed(1)}`},
    {kural:`Pamuk ≥ %${Math.round(t.min_pamuk)}`, ok:p.pamuk >= t.min_pamuk, detay:`parti pamuk %${Math.round(p.pamuk)}`},
    {kural:`Kalite ≥ ${t.min_kalite}`, ok:C.kalite_sira[p.kalite] >= C.kalite_sira[t.min_kalite], detay:`parti kalite ${p.kalite}`},
  ];
  if ((t.min_lot_kg||0) > 0) firma.push({kural:`Min lot ≥ ${Math.round(t.min_lot_kg)} kg`, ok:p.miktar_kg >= t.min_lot_kg, detay:`parti ${Math.round(p.miktar_kg)} kg`});
  const cert = t.sertifika_ister || [];
  if (t.izlenebilirlik_ister || cert.includes("GRS")){
    const std = cert.includes("GRS") ? "GRS zinciri" : "izlenebilirlik";
    firma.push({kural:`Doğrulanmış menşe (${std})`, ok:!!p.dogrulanmis, detay:p.dogrulanmis?"NIR/lab doğrulanmış":"yalnız beyan — doğrulama yok"});
  }
  const yasal_ok = yasal.every(k=>k.ok), firma_ok = firma.every(k=>k.ok);
  const verdict = !yasal_ok ? "ENGELLİ" : (firma_ok ? "UYGUN" : "UYARI");
  return {verdict, yasal, firma, yasal_ok, firma_ok,
          firma_adi:t.firma_adi||t.alici, firma_tur:t.firma_tur||"", sertifika:cert, kaynak:t.kaynak||""};
}
function firmalar(){   // benzersiz alıcı firmalar (kriter FIRMALAR'dan; talepte tekrar eder)
  const seen={}, out=[];
  for(const t of RELOOP.talepler){ const k=t.firma_adi||t.alici; if(!seen[k]){seen[k]=1; out.push(t);} }
  return out;
}
const _MV_SINIF={"UYGUN":"ok","UYARI":"warn","ENGELLİ":"block"};
function initMevzuat(){
  const sel=document.getElementById('mv-parti'); if(!sel) return;
  sel.innerHTML=tumPartiler().map(p=>`<option value="${escH(p.id)}">${escH(p.id)} · ${escH(p.kumas)} · %${Math.round(p.pamuk)} pamuk · ${escH(p.kalite)}${p.dogrulanmis?' · doğrulanmış':''}</option>`).join('');
  sel.onchange=()=>renderMevzuat(sel.value);
  renderMevzuat(sel.value);
}
function renderMevzuat(pid){
  const p=tumPartiler().find(x=>x.id===pid); const root=document.getElementById('mv-root'); if(!p||!root) return;
  const firms=firmalar().map(t=>({t,u:uygunluk(p,t)}));
  const nOk=firms.filter(f=>f.u.verdict==='UYGUN').length;
  const nWarn=firms.filter(f=>f.u.verdict==='UYARI').length;
  const nBlk=firms.filter(f=>f.u.verdict==='ENGELLİ').length;
  const yasalHatali=firms.length>0 && firms[0].u.yasal_ok===false;   // yasal parti-düzeyinde
  let h=`<div class="mv-sum">`
    +`<span class="mv-pill ok">${icon('check',13)} ${nOk} UYGUN</span>`
    +`<span class="mv-pill warn">${nWarn} UYARI</span>`
    +`<span class="mv-pill block">${nBlk} ENGELLİ</span></div>`;
  if(yasalHatali){
    const y=firms[0].u.yasal.find(k=>!k.ok);
    h+=`<div class="mv-legal"><b>⛔ Yasal engel:</b> ${escH(y?y.detay:'beyan geçersiz')}. `
      +`UÇBS/TABS beyanı düzeltilmeden hiçbir firmaya işlem açılamaz — fiziksel eşleşme iyi olsa bile.</div>`;
  }
  const sira={UYGUN:0,UYARI:1,"ENGELLİ":2};
  firms.sort((a,b)=>sira[a.u.verdict]-sira[b.u.verdict]);
  for(const {u} of firms){
    const cls=_MV_SINIF[u.verdict];
    const certChips=(u.sertifika||[]).map(s=>`<span class="tag">${escH(s)}</span>`).join('');
    const kurallar=[...u.yasal,...u.firma].map(k=>
      `<div class="mv-krule"><span class="${k.ok?'mv-ok':'mv-no'}">${k.ok?'✓':'✗'}</span>`
      +`<span>${escH(k.kural)} — <span class="muted">${escH(k.detay)}</span></span></div>`).join('');
    h+=`<div class="mv-firm"><h4><span class="mv-pill ${cls}">${escH(u.verdict)}</span> `
      +`${escH(u.firma_adi)} <span class="small muted" style="font-weight:400">${escH(u.firma_tur)}</span> ${certChips}</h4>`
      +kurallar
      +(u.kaynak?`<div class="small muted" style="margin-top:6px;font-style:italic">Kaynak: ${escH(u.kaynak)}</div>`:'')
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
const fmt = (x,d=0) => x.toLocaleString('tr-TR',{minimumFractionDigits:d, maximumFractionDigits:d});
const el = (tag, cls, html) => { const e=document.createElement(tag); if(cls)e.className=cls; if(html!=null)e.innerHTML=html; return e; };
function toast(msg, tip){
  let root=document.getElementById('toast-root');
  if(!root){ root=el('div'); root.id='toast-root'; document.body.appendChild(root); }
  const ikon = tip==='ok'?icon('check'):(tip==='err'?icon('x'):(tip==='warn'?icon('alert'):icon('info')));
  const t=el('div','toast'+(tip?' '+tip:''),`<span class="ico">${ikon}</span><span>${msg}</span>`);
  root.appendChild(t);
  requestAnimationFrame(()=> t.classList.add('show'));
  setTimeout(()=>{ t.classList.remove('show'); setTimeout(()=>t.remove(),320); }, 2600);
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
};
function icon(name, size=18){
  const p = ICON[name] || '';
  return `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" `+
    `stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

/* ---------------- Sayı count-up animasyonu (premium his) ---------------- */
function countUp(elm, target, dec=0, dur=780){
  const f = v => v.toLocaleString('tr-TR',{minimumFractionDigits:dec,maximumFractionDigits:dec});
  elm.textContent = f(target);   // önce nihai değer (animasyon yoksa da doğru)
  if (typeof requestAnimationFrame!=='function' || typeof performance==='undefined') return;
  const t0 = performance.now();
  const tick = now => { const p=Math.min(1,(now-t0)/dur), e=1-Math.pow(1-p,3);
    elm.textContent = f(target*e); if(p<1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
function animateCounts(container){
  if(!container || !container.querySelectorAll) return;
  container.querySelectorAll('[data-count]').forEach(elm=>
    countUp(elm, parseFloat(elm.dataset.count), +(elm.dataset.dec||0)));
}

function ring(score, size=46){
  const r = size/2 - 4, c = 2*Math.PI*r, off = c*(1-score);
  const col = score>=0.9 ? '#1f8a54' : score>=0.75 ? '#2f7d5b' : '#c9761d';
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
    <circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="#e7efec" stroke-width="5"/>
    <circle class="ringp" style="--c:${c.toFixed(1)};--off:${off.toFixed(1)}"
      cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${col}" stroke-width="5"
      stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"
      transform="rotate(-90 ${size/2} ${size/2})"/>
    <text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle"
      font-size="${size*0.30}" font-weight="800" fill="${col}">${pct(score)}</text></svg>`;
}
function breakdownHTML(bilesen){
  const k = katki(bilesen);
  let h = '<div class="brk">';
  for (const key of Object.keys(W)){
    h += `<div class="b"><div class="name">${C.etiket[key]}<span>ağırlık ${W[key].toFixed(2)}</span></div>
      <div class="bar"><i style="width:${(bilesen[key]*100).toFixed(0)}%"></i></div>
      <div class="val">${bilesen[key].toFixed(2)} · <b>+${k[key].toFixed(3)}</b></div></div>`;
  }
  return h + '</div>';
}

/* ---------------- Haritalar (offline, saf SVG) ---------------- */
const SEHIR_RENK = {"İstanbul":"#3563b0","Tekirdağ":"#5b8def","Bursa":"#7b5cc0","İzmir":"#2b8fb5",
  "Denizli":"#1f9e8f","Uşak":"#2f7d5b","Kayseri":"#b8873a","Kahramanmaraş":"#c9761d",
  "Gaziantep":"#c14b3a","Adana":"#a8506f"};
const halo = 'paint-order="stroke" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"';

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
function ulusalHaritaSVG(W=660, H=300){
  const rings=geoSinir();
  if(!rings.length) return '<div class="muted small" style="padding:20px">Harita verisi yok.</div>';
  const P=geoProj(W,H,14);
  let g=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Türkiye tekstil pilot bölge haritası">`;
  g+=`<rect x="0" y="0" width="${W}" height="${H}" fill="#eaf3f4"/>`;
  for(const r of rings) g+=`<path d="${ringPath(r,P)}" fill="#e5efe8" stroke="#a9c6b8" stroke-width="1.2"/>`;
  // tüm partiler — şehir renginde soluk noktalar (ekosistem yoğunluğu)
  for(const p of RELOOP.partiler){
    const c=SEHIR_RENK[p.sehir]||"#6b8078";
    g+=`<circle cx="${P.x(p.lon).toFixed(1)}" cy="${P.y(p.lat).toFixed(1)}" r="2.3" fill="${c}" opacity=".55"/>`;
  }
  // şehir merkezleri: sayaç + etiket (yakın şehirlerde etiket üst/alt kaydırılır → çakışma yok)
  const say={}; for(const p of RELOOP.partiler) say[p.sehir]=(say[p.sehir]||0)+1;
  const placed=[];
  const collides=(x,y,w)=> placed.some(pl=> Math.abs(pl.x-x) < (w+pl.w)/2 + 3 && Math.abs(pl.y-y) < 12);
  const cities=Object.entries(RELOOP.sehirler).sort((a,b)=> P.y(a[1][0]) - P.y(b[1][0]));
  for(const [ad,ll] of cities){
    const x=P.x(ll[1]), y=P.y(ll[0]), c=SEHIR_RENK[ad]||"#2f7d5b";
    g+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="${c}" stroke="#fff" stroke-width="1.6"/>`;
    const label=`${ad} · ${say[ad]||0}`, w=label.length*5.6;
    const cand=[y-9, y+17, y-21, y+29];
    let ly=cand.find(cy=>!collides(x,cy,w)); if(ly===undefined) ly=y-9;
    placed.push({x, y:ly, w});
    g+=`<text x="${x.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#12352a" ${halo}>${escH(label)}</text>`;
  }
  return g+'</svg>';
}

// -- MENZİL HARİTASI (Pazar detay): alıcı merkezde, gerçek yön+mesafe, adaptif zoom --
// Seçili eşleşme VURGULANIR (tek net çizgi+etiket); diğer adaylar soluk → etiket çakışması yok.
function menzilHaritaSVG(t, sel, adFull, W=560, H=330){
  const cx=W/2, cy=H/2, pad=46;
  const maxD = Math.max(1, ...adFull.map(x=>x.s.mesafe_km));
  const CEIL = [25,50,100,150,200].filter(v=>v<=C.mesafe_yaricap);
  const outer = CEIL.find(v=>v >= maxD*1.03) || C.mesafe_yaricap;   // adaptif dış halka
  const rings = CEIL.filter(v=>v <= outer);
  const pxPerKm = (Math.min(W,H)/2 - pad)/outer;
  const kmXY=(lat,lon)=>{
    const dx=(lon-t.lon)*Math.cos(t.lat*Math.PI/180)*111.32, dy=(lat-t.lat)*110.57;
    return [cx+dx*pxPerKm, cy-dy*pxPerKm];
  };
  let g=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Seçili alıcı merkezde menzil haritası; en yakın halka ${rings[0]} km, dış halka ${outer} km">`;
  g+=`<rect width="${W}" height="${H}" fill="#f1f7f5"/>`;
  for(const km of rings){
    const rr=km*pxPerKm, dis=km===outer;
    g+=`<circle cx="${cx}" cy="${cy}" r="${rr.toFixed(1)}" fill="none" stroke="${dis?'#b9d2c6':'#dbe8e1'}" stroke-width="${dis?1.4:1}" stroke-dasharray="${dis?'':'4 4'}"/>`;
    g+=`<text x="${cx.toFixed(1)}" y="${(cy-rr-4).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#8aa199" ${halo}>${km} km</text>`;
  }
  g+=`<text x="${cx.toFixed(1)}" y="15" text-anchor="middle" font-size="9" font-weight="700" fill="#9ab0a8" ${halo}>K</text>`;
  // tüm uygun adaylar (soluk) — seçili hariç
  for(const x of adFull){
    if(x.p.id===sel.p.id) continue;
    const [px,py]=kmXY(x.p.lat,x.p.lon);
    g+=`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.8" fill="#9cc3b3" opacity=".7"/>`;
  }
  // SEÇİLİ eşleşme — vurgulanır
  const [sx,sy]=kmXY(sel.p.lat, sel.p.lon);
  g+=`<line x1="${cx}" y1="${cy}" x2="${sx.toFixed(1)}" y2="${sy.toFixed(1)}" stroke="#2f7d5b" stroke-width="2.4"/>`;
  g+=`<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="6.5" fill="#12352a" stroke="#fff" stroke-width="1.6"/>`;
  const up = sy > cy;   // dot merkezin altındaysa etiketi üste, değilse alta koy (merkez etiketiyle çakışmasın)
  g+=`<text x="${sx.toFixed(1)}" y="${(sy + (up?-11:16)).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#12352a" ${halo}>${sel.p.id} · ${Math.round(sel.s.mesafe_km)} km</text>`;
  // merkez: alıcı
  g+=`<circle cx="${cx}" cy="${cy}" r="7.5" fill="#c9761d" stroke="#fff" stroke-width="2.2"/>`;
  g+=`<text x="${cx.toFixed(1)}" y="${(cy+ (sy>cy?-14:20)).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#c9761d" ${halo}>${t.sehir} · alıcı</text>`;
  return g+'</svg>';
}

/* ---------------- Sekme: Genel Bakış ---------------- */
function renderGenel(){
  const d = hesaplaDashboard();
  const kp = document.getElementById('genel-kpis');
  kp.innerHTML = [
    ['card kpi', `<div class="v"><b data-count="${d.eslesen}">0</b>/${d.toplam}</div><div class="u">Eşleşen fire partisi (%${d.basari} başarı)</div>`],
    ['card kpi', `<div class="v"><span data-count="${d.ton}" data-dec="1">0</span> <span style="font-size:16px">ton</span></div><div class="u">Yönlendirilen malzeme</div>`],
    ['card kpi', `<div class="v">%<span data-count="${d.ort_skor}">0</span></div><div class="u">Ortalama eşleşme skoru (%${d.min}–%${d.max})</div>`],
    ['card kpi', `<div class="v"><span data-count="${d.ort_mesafe}">0</span> <span style="font-size:16px">km</span></div><div class="u">Ortalama mesafe (bölge-içi)</div>`],
  ].map(([c,h])=>`<div class="${c}">${h}</div>`).join('');
  animateCounts(kp);

  // formül kırılımı (§9 örnek parti üzerinden)
  document.getElementById('formul-brk').innerHTML = breakdownHTML(RELOOP.ornek9.bilesen);
  document.getElementById('genel-dist').innerHTML = distHTML(d.skorlar) +
    `<div class="distats">
       <span><b>%${d.min}</b><small>en düşük</small></span>
       <span><b>%${d.ort_skor}</b><small>ortalama</small></span>
       <span><b>%${d.max}</b><small>en yüksek</small></span>
       <span><b>${d.eslesen}</b><small>eşleşti</small></span>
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
  for (const s of skorlar){ let i=Math.floor((s*100-lo)/w); i=Math.max(0,Math.min(6,i)); bins[i]++; }
  const mx = Math.max(...bins,1);
  let h = '<div class="dist">';
  for (const b of bins) h += `<div class="col" style="height:${(b/mx*100).toFixed(0)}%" title="${b} parti"></div>`;
  h += '</div><div class="dist-x"><span>%60</span><span>%80</span><span>%100</span></div>';
  return h;
}

/* ---------------- Sekme: Pazar ---------------- */
let seciliTalep = null;
function renderPazarSelect(){
  const sel = document.getElementById('talep-sec');
  const onceki = sel.value || (seciliTalep && seciliTalep.id);   // seçimi koru (parti ekle/sil sıfırlamasın)
  sel.innerHTML = RELOOP.talepler.map(t =>
    `<option value="${t.id}">${t.id} · ${escH(t.alici)} — ${t.sehir} · ≥%${t.min_pamuk} pamuk · ${fmt(t.ihtiyac_kg)} kg</option>`).join('');
  const geri = RELOOP.talepler.some(t=>t.id===onceki) ? onceki : RELOOP.talepler[0].id;
  sel.value = geri;
  sel.onchange = () => selectTalep(sel.value);
  selectTalep(geri);
}
function selectTalep(id){
  seciliTalep = RELOOP.talepler.find(t=>t.id===id);
  const t = seciliTalep;
  document.getElementById('talep-ozet').innerHTML =
    `<span class="tag">≥%${t.min_pamuk} pamuk</span><span class="tag">kalite ≥ ${t.min_kalite}</span>
     <span class="tag">≤ ${t.max_fiyat} TL/kg</span><span class="tag">${fmt(t.ihtiyac_kg)} kg</span>
     <span class="tag">elastan 0</span>${t.dogrulanmis_ister?'<span class="tag warn">doğrulanmış şart</span>':''}`;
  const ad = adaylar(t);
  document.getElementById('aday-sayi').textContent = `${ad.length} uygun aday`;
  const ml = document.getElementById('mlist');
  ml.innerHTML = '';
  if (!ad.length){ ml.innerHTML = `<div class="empty"><span class="ic">${icon('search',30)}</span>Bu talebin sert filtresini geçen aday yok. Farklı bir alıcı talebi seç.</div>`;
    document.getElementById('detay').innerHTML=`<div class="empty"><span class="ic">${icon('search',30)}</span>Uygun aday olmadığı için gösterilecek detay yok.</div>`; return; }
  ad.slice(0,25).forEach((a,i)=>{
    const row = el('div','mrow');
    row.setAttribute('role','button'); row.tabIndex = 0; row.dataset.pid = a.p.id;
    row.setAttribute('aria-label', `${a.p.id}, ${a.p.kumas}, %${Math.round(a.p.pamuk)} pamuk, eşleşme skoru yüzde ${pct(a.skor)}`);
    row.innerHTML = `<div class="score-ring">${ring(a.skor)}</div>
      <div class="mid"><div class="l1">${a.p.id} · ${a.p.kumas} · %${Math.round(a.p.pamuk)} pamuk
        ${a.p.dogrulanmis?'<span class="tag ok" style="margin-left:4px">doğrulanmış</span>':''}</div>
        <div class="l2">${escH(a.p.fabrika)} · ${a.p.sehir} · ${fmt(a.p.miktar_kg)} kg · ${Math.round(a.s.mesafe_km)} km · ${a.p.min_fiyat} TL/kg</div></div>
      <div class="chevrons">#${i+1}</div>`;
    row.onclick = () => { [...ml.children].forEach(c=>c.setAttribute('aria-selected','false'));
      row.setAttribute('aria-selected','true'); showDetay(a, ad); };
    row.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); row.click(); } });
    ml.appendChild(row);
    if (i===0){ row.setAttribute('aria-selected','true'); showDetay(a, ad); }
  });
}
function showDetay(a, adFull){
  const p=a.p, t=seciliTalep, s=a.s;
  document.getElementById('detay').innerHTML = `
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div><h3>${p.id} → ${t.id}</h3>
        <div class="small muted">${escH(p.fabrika)} (${p.sehir}) → ${escH(t.alici)} (${t.sehir})</div></div>
      <div style="text-align:center">${ring(a.skor,60)}</div>
    </div>
    <hr class="sep">
    <div class="mapbox">${menzilHaritaSVG(t, a, adFull)}</div>
    <div class="legend"><span><i style="background:#c9761d"></i>Alıcı (merkez)</span>
      <span><i style="background:#12352a"></i>Seçili eşleşme</span>
      <span><i style="background:#9cc3b3"></i>Diğer uygun adaylar</span>
      <span>eş-merkezli halkalar = menzil (km) · sert filtre ${C.mesafe_yaricap} km</span></div>
    <hr class="sep">
    <h3 style="font-size:15px">Skor nasıl oluştu? <span class="small muted">(açıklanabilir)</span></h3>
    ${breakdownHTML(s.bilesen)}
    <div class="total-line"><span class="muted small">MatchScore = Σ ağırlık × bileşen</span>
      <span class="big">%${pct(a.skor)}</span></div>
    <hr class="sep">
    <div id="islem-panel"></div>`;
  islemBaslat(a);
}

/* ---------------- İşlem: kör teklif → pazarlık → escrow ---------------- */
const ESCROW_ADIM = [
  {k:'Kilitlendi',        d:'Alıcı ödemesi emanet (escrow) hesabında kilitlendi.'},
  {k:'Sevkiyatta',        d:'Üretici partiyi sevk etti; taşıma sürüyor.'},
  {k:'Teslim doğrulandı', d:'Alıcı teslimatı ve numune uygunluğunu onayladı.'},
  {k:'Serbest bırakıldı', d:'Ödeme üreticiye aktarıldı; üretici itibarı güncellendi.'},
];
let islem = null;
function islemBaslat(a){
  const p=a.p, t=seciliTalep;
  const kg=Math.min(p.miktar_kg, t.ihtiyac_kg);
  const taban=p.min_fiyat, tavan=t.max_fiyat;
  const hedef=Math.min(tavan, Math.round(taban*1.10));               // üretici hedef fiyatı
  const acilis=Math.max(taban, Math.min(tavan, Math.round((taban+hedef)/2)));
  islem={a, p, t, kg, taban, tavan, hedef, faz:'teklif',
         teklif:acilis, karsi:null, fiyat:null, escrow:-1, tur:0, log:[]};
  islemRender();
}
function islemLog(m){ islem.log.push(m); }
function tlHTML(){
  if(!islem.log.length) return '';
  return '<div class="tl">'+islem.log.map(e=>`<div class="e"><span class="b">›</span><span>${e}</span></div>`).join('')+'</div>';
}
function teklifDegerlendir(){
  if(islem.teklif >= islem.hedef){
    islem.fiyat=islem.teklif; islem.faz='anlasma';
    islemLog(`Kör teklif ${islem.teklif} TL/kg → üretici kabul etti`);
    toast('Üretici teklifi kabul etti','ok');
  } else {
    islem.tur++;
    islem.karsi=Math.min(islem.tavan, Math.max(islem.teklif+1, Math.round((islem.teklif+islem.hedef)/2)));
    islem.faz='pazarlik';
    islemLog(`Kör teklif ${islem.teklif} TL/kg → üretici karşı teklif ${islem.karsi} TL/kg`);
  }
  islemRender();
}
function islemRender(){
  const box=document.getElementById('islem-panel'); if(!box) return;
  const {p,t,kg,taban,tavan}=islem;
  const gizli = islem.faz==='teklif' || islem.faz==='pazarlik';
  const alici = gizli ? 'Alıcı · kimlik gizli' : escH(t.alici);
  const uretici = gizli ? 'Üretici · kimlik gizli' : escH(p.fabrika);
  let h = `<div class="row" style="justify-content:space-between;align-items:center">
      <h3 style="font-size:15px">İşlem — kör teklif &amp; escrow</h3>
      <span class="tag ${gizli?'info':'ok'}">${gizli?'kör aşama · kimlikler gizli':'kimlikler açıldı'}</span></div>
    <div class="row small muted" style="gap:14px;margin:6px 0 12px">
      <span class="ico-row">${icon('building',15)} ${alici}</span>
      <span class="ico-row">${icon('factory',15)} ${uretici}</span>
      <span class="ico-row">${icon('bag',15)} ${fmt(kg)} kg</span>
      <span class="ico-row">${icon('coins',15)} ${taban}–${tavan} TL/kg</span></div>`;

  if(islem.faz==='teklif'){
    h += `<div class="notebar" style="margin-bottom:10px">Alıcı, tavanı aşmayan bir <b>kör teklif</b> verir; üretici kabul eder veya karşı teklif döner. Kimlikler ancak anlaşma sağlanınca açılır.</div>
      <label class="fld">Kör teklif (TL/kg) — taban ${taban}, tavan ${tavan}</label>
      <div class="row" style="gap:12px">
        <input type="range" id="tk-fiyat" min="${taban}" max="${tavan}" step="1" value="${islem.teklif}" style="flex:1" aria-label="Teklif fiyatı">
        <b id="tk-val" style="min-width:78px;text-align:right;font-size:18px;color:var(--orta)">${islem.teklif} TL/kg</b>
      </div>
      <button class="btn" id="tk-gonder" style="margin-top:12px">Kör teklif gönder →</button>${tlHTML()}`;
  } else if(islem.faz==='pazarlik'){
    h += `<div class="warn-item" style="background:#e6eefb;border-color:#c7d8f4;color:#274d99;margin-bottom:10px">
        <span class="ic">↩</span><span>Üretici <b>${islem.karsi} TL/kg</b> karşı teklif verdi (senin teklifin ${islem.teklif}).</span></div>
      <div class="row" style="gap:10px">
        <button class="btn" id="tk-kabul">Karşı teklifi kabul et (${islem.karsi})</button>
        <button class="btn ghost" id="tk-artir">Teklifi yükselt</button></div>
      <div id="tk-artir-box" style="display:none;margin-top:12px">
        <div class="row" style="gap:12px">
          <input type="range" id="tk-fiyat" min="${islem.teklif}" max="${tavan}" step="1" value="${Math.min(tavan,islem.karsi)}" style="flex:1" aria-label="Yeni teklif fiyatı">
          <b id="tk-val" style="min-width:78px;text-align:right;font-size:18px;color:var(--orta)">${Math.min(tavan,islem.karsi)} TL/kg</b>
        </div>
        <button class="btn" id="tk-gonder" style="margin-top:10px">Yeni teklif gönder →</button>
      </div>${tlHTML()}`;
  } else if(islem.faz==='anlasma'){
    const toplam=islem.fiyat*kg;
    h += `<div class="warn-item ok" style="margin-bottom:10px"><span class="ic">✓</span>
        <span>Anlaşma: <b>${islem.fiyat} TL/kg</b> × ${fmt(kg)} kg = <b>${fmt(toplam)} TL</b>. Kimlikler karşılıklı açıldı.</span></div>
      <button class="btn" id="tk-escrow"><span class="ico-row" style="gap:8px">${icon('lock',16)} Escrow başlat — ödemeyi kilitle</span></button>${tlHTML()}`;
  } else if(islem.faz==='escrow'){
    const toplam=islem.fiyat*kg, bitti=islem.escrow>=ESCROW_ADIM.length-1, cur=ESCROW_ADIM[islem.escrow];
    let steps='<div class="estep">';
    ESCROW_ADIM.forEach((s,i)=>{
      const cls=i<islem.escrow?'done':(i===islem.escrow?'cur':'');
      steps+=`<div class="p ${cls}"><span class="n">${i<islem.escrow?'✓':i+1}</span>${s.k}</div>`;
      if(i<ESCROW_ADIM.length-1) steps+='<span class="arw">→</span>';
    });
    steps+='</div>';
    h += `<div class="notebar" style="margin-bottom:6px">Emanet tutarı <b>${fmt(toplam)} TL</b> — teslim onaylanınca üreticiye serbest bırakılır.</div>
      ${steps}
      <div class="warn-item ${bitti?'ok':''}" style="margin:6px 0"><span class="ic">${bitti?'✓':islem.escrow+1}</span><span><b>${cur.k}.</b> ${cur.d}</span></div>
      ${bitti ? `<button class="btn ghost" id="tk-reset">↻ Yeni işlem</button>`
              : `<button class="btn" id="tk-ilerle">Sonraki adım →</button>`}${tlHTML()}`;
  }
  box.innerHTML=h;
  islemBagla();
}
function islemBagla(){
  const $=(id)=>document.getElementById(id);
  const slider=$('tk-fiyat'), val=$('tk-val');
  if(slider&&val) slider.addEventListener('input',()=>{ val.textContent=slider.value+' TL/kg'; islem.teklif=+slider.value; });
  if($('tk-gonder')) $('tk-gonder').onclick=()=>{ if(slider) islem.teklif=+slider.value; teklifDegerlendir(); };
  if($('tk-artir')) $('tk-artir').onclick=()=>{ const b=$('tk-artir-box'); b.style.display=b.style.display==='none'?'block':'none'; };
  if($('tk-kabul')) $('tk-kabul').onclick=()=>{ islem.fiyat=islem.karsi; islem.faz='anlasma';
    islemLog(`Karşı teklif kabul edildi: ${islem.karsi} TL/kg`); toast('Anlaşma sağlandı','ok'); islemRender(); };
  if($('tk-escrow')) $('tk-escrow').onclick=()=>{ islem.faz='escrow'; islem.escrow=0;
    islemLog('Escrow açıldı — ödeme kilitlendi'); toast('Ödeme escrow’da kilitlendi'); islemRender(); };
  if($('tk-ilerle')) $('tk-ilerle').onclick=()=>{ islem.escrow++; const s=ESCROW_ADIM[islem.escrow];
    islemLog(s.k); if(islem.escrow>=ESCROW_ADIM.length-1){ islemLog('İşlem tamamlandı; üretici itibarı +0.01'); toast('Ödeme serbest bırakıldı','ok'); } islemRender(); };
  if($('tk-reset')) $('tk-reset').onclick=()=>{ islemBaslat(islem.a); };
}

/* ---------------- Sekme: DMP Oluştur ---------------- */
function initDMP(){
  const g = (id)=>document.getElementById(id);
  g('d-sehir').innerHTML = Object.keys(RELOOP.sehirler).map(s=>`<option>${s}</option>`).join('');
  g('d-kumas').innerHTML = C.kumaslar.map(k=>`<option>${k}</option>`).join('');
  g('d-kalite').innerHTML = ['A','B','C'].map(k=>`<option>${k}</option>`).join('');
  ['d-sehir','d-kumas','d-kalite','d-pamuk','d-poly','d-elas','d-gramaj','d-miktar','d-fiyat','d-dogr','d-itibar']
    .forEach(id=> g(id).addEventListener('input', renderDMP));
  g('d-itibar').addEventListener('input', ()=> g('d-itibar-v').textContent = (+g('d-itibar').value).toFixed(2));
  g('d-ekle').addEventListener('click', kayitEkle);
  g('dmp-temizle').addEventListener('click', ()=>{
    if(!userPartiler.length) return;
    userPartiler = []; kayitlariKaydet(); kayitlariRender(); pazarYenile(); toast('Tüm kayıtlar silindi','warn');
  });
  kayitlariRender();
  renderDMP();
}
function kayitEkle(){
  const p = dmpParti();
  if (Math.abs((p.pamuk+p.polyester+p.elastan) - 100) > 0.5){ toast('Lif oranları toplamı %100 olmalı','err'); return; }
  if (p.miktar_kg < RELOOP.sabit.min_miktar){ toast('Miktar en az '+RELOOP.sabit.min_miktar+' kg olmalı','err'); return; }
  const firma = (document.getElementById('d-firma').value || '').trim();
  const n = (parseInt(localStorage.getItem('reloop_sayac')||'0',10) || 0) + 1;
  try{ localStorage.setItem('reloop_sayac', String(n)); }catch(e){}
  p.id = 'U' + String(n).padStart(4,'0');
  p.fabrika = firma || ('Kendi kaydım · ' + p.sehir);
  userPartiler.push(p);
  kayitlariKaydet(); kayitlariRender(); pazarYenile();
  // Canlı backend açıksa GERÇEK veritabanına da yaz (localStorage yalnız çevrimdışı süreklilik için)
  if (API_LIVE) apiPost('/passports', {factory_id:1, city:p.sehir, lat:p.lat, lon:p.lon,
    pamuk:p.pamuk, polyester:p.polyester, elastan:p.elastan, kumas:p.kumas, gramaj:p.gramaj,
    en_m:1.8, miktar_kg:p.miktar_kg, kalite:p.kalite, min_fiyat:p.min_fiyat, depo_gun:10,
    dogrulanmis:p.dogrulanmis, waste_code:'04 02 22'})
    .then(r=>{ if(typeof toast==='function') toast('Gerçek veritabanına da yazıldı: '+r.code,'ok'); })
    .catch(()=>{ /* auth gerekliyse sessizce localStorage'da kalır */ });
  const uy = tutarsizlik(p);
  toast('“'+p.id+'” pazara eklendi'+(uy.length? ' ('+uy.length+' uyarı ile)':''), uy.length?'warn':'ok');
  document.getElementById('d-firma').value = '';
}
function kayitSil(id){
  userPartiler = userPartiler.filter(p=>p.id!==id);
  kayitlariKaydet(); kayitlariRender(); pazarYenile(); toast(id+' silindi','warn');
}
function kayitlariRender(){
  const card = document.getElementById('dmp-kayitlar-card');
  const box = document.getElementById('dmp-kayitlar');
  if(!userPartiler.length){ card.style.display='none'; return; }
  card.style.display='block';
  box.innerHTML = userPartiler.map(p=>{
    const uy = tutarsizlik(p);
    const rozet = uy.length ? `<span class="tag warn">${uy.length} uyarı</span>` : `<span class="tag ok">tutarlı</span>`;
    return `<div class="row" style="justify-content:space-between;align-items:center;border:1px solid #e2ece7;border-radius:10px;padding:9px 12px">
      <div style="min-width:0"><b>${escH(p.id)}</b> · ${escH(p.fabrika)}
        <div class="small muted">${escH(p.kumas)} · %${Math.round(p.pamuk)} pamuk · ${fmt(p.miktar_kg)} kg · ${p.sehir} ${rozet}</div></div>
      <button class="btn ghost small" data-sil="${p.id}" aria-label="${p.id} kaydını sil">Sil</button></div>`;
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
  document.getElementById('dmp-passport').innerHTML = `
    <div class="passport"><div class="ph"><span class="id">DMP · ${p.id}</span>
      <span class="small">${p.dogrulanmis?'● NIR/lab doğrulanmış':'○ beyan'}</span></div>
      <div class="pb">
        <div class="kv"><span class="k">Kumaş</span><span class="v">${p.kumas}</span></div>
        <div class="kv"><span class="k">Kompozisyon</span><span class="v">%${p.pamuk} P · %${p.polyester} PE · %${p.elastan} EL</span></div>
        <div class="kv"><span class="k">Gramaj</span><span class="v">${p.gramaj} g/m²</span></div>
        <div class="kv"><span class="k">Kalite</span><span class="v">${p.kalite}</span></div>
        <div class="kv"><span class="k">Miktar</span><span class="v">${fmt(p.miktar_kg)} kg</span></div>
        <div class="kv"><span class="k">Taban fiyat</span><span class="v">${p.min_fiyat} TL/kg</span></div>
        <div class="kv"><span class="k">Şehir</span><span class="v">${p.sehir}</span></div>
        <div class="kv"><span class="k">İtibar</span><span class="v">${p.itibar.toFixed(2)}</span></div>
      </div></div>`;
  // tutarsızlık
  const uy = tutarsizlik(p);
  const wbox = document.getElementById('dmp-warns');
  if (Math.abs(toplam-100)>0.5 || uy.length){
    wbox.innerHTML = uy.map(u=>`<div class="warn-item"><span class="ic">⚠</span><span>${u}</span></div>`).join('');
  } else {
    wbox.innerHTML = `<div class="warn-item ok"><span class="ic">✓</span><span>Tutarsızlık yok — pasaport tutarlı.</span></div>`;
  }
  // en iyi eşleşme
  const best = enIyiEslesme(p);
  const bb = document.getElementById('dmp-best');
  if (best && best.skor >= RELOOP.esik){
    const t = best.t, s = skorla(p, t);
    bb.innerHTML = `<div class="row" style="justify-content:space-between">
      <div><b>${t.id}</b> · ${escH(t.alici)} <div class="small muted">${escH(t.sehir)} · ${fmt(t.ihtiyac_kg)} kg · ≥%${t.min_pamuk} pamuk</div></div>
      <div>${ring(best.skor,48)}</div></div>${breakdownHTML(s.bilesen)}`;
  } else {
    const sebep = (()=>{ for(const t of RELOOP.talepler){const f=sertFiltre(p,t); if(!f[0]) return f[1];} return 'eşik altı skor';})();
    bb.innerHTML = `<div class="warn-item"><span class="ic">✕</span><span>Şu an pazarda eşik üstü eşleşme yok — örn. ${sebep}. Kompozisyon/fiyat/miktarı değiştirip dene.</span></div>`;
  }
}

/* ---------------- Sekme: Dashboard ---------------- */
function renderDashboard(){
  const d = hesaplaDashboard();
  const dc = document.getElementById('dash-cards');
  dc.innerHTML = [
    [`<b data-count="${d.eslesen}">0</b>/${d.toplam}`, `Eşleşen fire partisi · %${d.basari} başarı`],
    [`<span data-count="${d.ton}" data-dec="1">0</span> <span style="font-size:15px">ton</span>`, 'Yönlendirilen malzeme'],
    [`<span data-count="${Math.round(d.co2)}">0</span> <span style="font-size:15px">ton</span>`, 'Tahmini CO₂e azaltımı*'],
    [`<span data-count="${d.su}" data-dec="1">0</span> <span style="font-size:15px">milyon litre</span>`, 'Tahmini su tasarrufu*'],
    [`%<span data-count="${d.ort_skor}">0</span>`, `Ortalama eşleşme skoru (%${d.min}–%${d.max})`],
    [`<span data-count="${d.tutarsiz}">0</span>`, 'DMP tutarsızlık uyarısı (yakalandı)'],
  ].map(([v,u])=>`<div class="card dcard"><div class="v">${v}</div><div class="u">${u}</div></div>`).join('');
  animateCounts(dc);

  // Etki eşdeğerliği (dürüst / illüstratif kaba dönüşüm)
  const agac = Math.round(d.co2 * 1000 / 21);          // ~21 kg CO2/ağaç·yıl
  const kisiYil = Math.round(d.su * 1e6 / (150 * 365)); // ~150 L/kişi·gün
  const eq = document.getElementById('dash-eq');
  eq.innerHTML = `<div class="card pad">
    <div class="row" style="justify-content:space-between;align-items:center">
      <h3>Etki eşdeğerliği</h3><span class="tag">illüstratif · kaba dönüşüm</span></div>
    <div class="eqgrid">
      <div class="eqtile"><span class="eq-ic">${icon('leaf',20)}</span>
        <div><div class="eq-v"><span data-count="${agac}">0</span> ağaç</div>
        <div class="eq-u">bu kadar ağacın ~1 yılda tuttuğu karbon (21 kg CO₂/ağaç·yıl)</div></div></div>
      <div class="eqtile"><span class="eq-ic">${icon('drop',20)}</span>
        <div><div class="eq-v"><span data-count="${kisiYil}">0</span> kişi-yıl</div>
        <div class="eq-u">~bu kadar kişinin 1 yıllık su kullanımı (150 L/gün)</div></div></div>
      <div class="eqtile"><span class="eq-ic">${icon('bag',20)}</span>
        <div><div class="eq-v"><span data-count="${d.ton}" data-dec="1">0</span> ton</div>
        <div class="eq-u">depolama/yakmadan kurtarılan tekstil firesi</div></div></div>
    </div>
    <p class="small muted" style="margin:10px 0 0"><b>*</b> CO₂e/su, temeldeki LCA katsayılarına (varsayım + kaynak) dayalı <b>tahminlerdir</b>; akredite ölçüm değildir. Eşdeğerlikler kaba, açıklayıcı dönüşümlerdir. <b>Yönlendirilen malzeme</b>, partinin tümüyle yönlendirildiği <b>potansiyel üst-sınırdır</b>; talep kapasitesiyle sınırlı konservatif değer daha düşüktür.</p>
  </div>`;
  animateCounts(eq);

  document.getElementById('dash-dist').innerHTML = distHTML(d.skorlar);

  // ulusal harita
  document.getElementById('dash-map').innerHTML = ulusalHaritaSVG();
  document.getElementById('dash-map-legend').innerHTML =
    Object.entries(SEHIR_RENK).map(([s,c])=>`<span><i style="background:${c}"></i>${s}</span>`).join('');

  const mx = Math.max(...Object.values(d.sehirKg),1);
  document.getElementById('dash-city').innerHTML = Object.entries(d.sehirKg)
    .sort((a,b)=>b[1]-a[1]).map(([s,kg])=>
    `<div class="cb"><span>${s}</span><div class="track"><i style="width:${(kg/mx*100).toFixed(0)}%"></i></div>
      <span style="text-align:right">${fmt(kg/1000,1)} ton</span></div>`).join('');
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
    if(!(k in p)){ if(kural.zorunlu) hata.push(`'${k}' alanı eksik`); continue; }
    const v = p[k];
    if(kural.tip==='number'  && typeof v!=='number')  hata.push(`'${k}' sayı olmalı`);
    if(kural.tip==='string'  && typeof v!=='string')  hata.push(`'${k}' metin olmalı`);
    if(kural.tip==='boolean' && typeof v!=='boolean') hata.push(`'${k}' boolean olmalı`);
    if(kural.desen && typeof v==='string' && !kural.desen.test(v)) hata.push(`'${k}' biçimi geçersiz`);
    if(kural.enum && !kural.enum.includes(v)) hata.push(`'${k}' izinli değerlerden değil`);
    if(kural.min!=null && typeof v==='number' && v<kural.min) hata.push(`'${k}' ${kural.min} altında`);
    if(kural.max!=null && typeof v==='number' && v>kural.max) hata.push(`'${k}' ${kural.max} üstünde`);
    if(kural.esit!=null && v!==kural.esit) hata.push(`'${k}' değeri ${kural.esit} olmalı`);
  }
  for(const y of KVKK_YASAK) if(y in p) hata.push(`KVKK: '${y}' agrega yükte bulunmamalı`);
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
  const {t, a} = list[entIdx % list.length];
  const kg = Math.min(a.p.miktar_kg, t.ihtiyac_kg);
  entPayload = {
    bildirim_tipi: "eslesme_tamamlandi",
    atik_kodu: "04 02 22",
    atik_tanimi: "tekstil üretim fireleri (pre-consumer)",
    tarih: new Date().toISOString().slice(0,10),
    kaynak_bolge: a.p.sehir, hedef_bolge: t.sehir,
    mesafe_km: Math.round(a.s.mesafe_km),
    miktar_kg: kg, malzeme: `${a.p.kumas} · %${Math.round(a.p.pamuk)} pamuk`,
    eslesme_skoru: +a.skor.toFixed(2),
    tahmini_co2e_kg: Math.round(kg*RELOOP.varsayim.co2),
    tahmini_su_L: Math.round(kg*RELOOP.varsayim.su),
    anonim: true, kvkk_uyumlu: true,
    not: "firma kimliği ve birim fiyat paylaşılmaz (agrega)"
  };
  document.getElementById('ent-alt').textContent = `${a.p.id} → ${t.id} · ${a.p.sehir}→${t.sehir} · skor %${pct(a.skor)}`;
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
  const satir = (ok,msg)=>`<div class="pill-status"><span class="dot" style="background:${ok?'#1f8a54':'#c0392b'}"></span> ${msg}</div>`;
  if(sonuc.ok){
    const alan = Object.keys(TABS_SEMA).length;
    log.innerHTML =
      satir(true, `Zorunlu ${alan} alan tam · tipler doğru`) +
      satir(true, 'Atık kodu 04 02 22 biçimi geçerli · skor 0–1 aralığında') +
      satir(true, 'KVKK: kimlik/fiyat alanı yok · anonim=true · kvkk_uyumlu=true') +
      `<div class="notebar" style="margin-top:6px">Yerel şema doğrulaması <b>geçti</b>. Gerçek ortamda bu yük, kimlik doğrulamalı bir <b>REST/OGC API</b> çağrısıyla TABS'a iletilir. Bu ortamda ağ çağrısı yapılmaz — <b>şema doğrulaması gerçektir</b>, iletim örnektir.</div>`;
    toast('Şema doğrulaması geçti ✓','ok');
  } else {
    log.innerHTML = sonuc.hata.map(h=>satir(false,h)).join('');
    toast(sonuc.hata.length+' şema hatası','err');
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
    const li=(t,v,cls,extra)=>`<li class="${extra||''}"><span>${t}</span><b class="${cls||''}">${v}</b></li>`;
    g('nd-direct').innerHTML =
        li('Aracı komisyonu (%10)', '−'+fmt(kom10)+' TL','neg')
      + li('Karbon değeri', fmt(co2ton,1)+' ton kanıtsız','neg')
      + li('Ödeme güvencesi', 'yok (emanet yok)','neg')
      + li('Menşe & itibar', 'taşınmaz','neg')
      + li('UÇBS / TABS beyanı', 'yükü sende','neg');
    g('nd-reloop').innerHTML =
        li('ReLoop komisyonu (%3)', '−'+fmt(kom3)+' TL','pos')
      + li('Karbon sertifikası', '+'+fmt(karbon)+' TL belgeli','pos')
      + li('Emanet + teslim doğrulama', 'ödeme güvencesi','pos')
      + li('Taşınabilir itibar', 'ağ etkisi','pos')
      + li('UÇBS / TABS', 'otomatik uyum','pos')
      + li('Net avantaj', '+'+fmt(net)+' TL','pos','net');
  }
  kg.oninput=hesapla; fiyat.oninput=hesapla;
  hesapla();
}

/* ================= CANLI SEKMELER (backend API) ================= */
function escH(s){ return (''+s).replace(/[&<>]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])); }
function debounce(fn,ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a),ms); }; }
function hbar(label,val,max,unit,color){
  const w = max>0 ? Math.round(Math.min(1,val/max)*100) : 0;
  return `<div class="hb"><span class="hb-l" title="${escH(label)}">${escH(label)}</span>`
    + `<span class="hb-t"><span class="hb-f" style="width:${w}%;background:${color||'var(--accent)'}"></span></span>`
    + `<span class="hb-v">${val}${unit||''}</span></div>`;
}
function svgScatter(pts, front){
  const W=360,H=210,pad=28;
  const xs=pts.map(p=>p.carbon_kg), ys=pts.map(p=>p.value);
  const xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);
  const sx=v=> pad + (xmax>xmin?(v-xmin)/(xmax-xmin):.5)*(W-2*pad);
  const sy=v=> H-pad - (ymax>ymin?(v-ymin)/(ymax-ymin):.5)*(H-2*pad);
  const dots = pts.map(p=>{ const on=(front||[]).includes(p.batch_code);
    return `<circle cx="${sx(p.carbon_kg).toFixed(1)}" cy="${sy(p.value).toFixed(1)}" r="${on?6:4}" `
      + `fill="${on?'#2f7d5b':'#b9cfc6'}" ${on?'stroke="#3ee6a0" stroke-width="2"':''}>`
      + `<title>${escH(p.batch_code)} · cephe:${on?'evet':'hayır'}</title></circle>`; }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:230px" role="img" aria-label="Pareto cephesi">`
    + `<line x1="${pad}" y1="${H-pad}" x2="${W-pad}" y2="${H-pad}" stroke="#d9e8e1"/>`
    + `<line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H-pad}" stroke="#d9e8e1"/>`
    + `<text x="${W-pad}" y="${H-8}" font-size="10" fill="#7a8f87" text-anchor="end">karbon →</text>`
    + `<text x="4" y="${pad-6}" font-size="10" fill="#7a8f87">değer ↑</text>${dots}</svg>`;
}

function svgLine(series, key){
  const W=340,H=92,pad=10, vals=series.map(p=>p[key]);
  const mn=Math.min(...vals),mx=Math.max(...vals);
  const sx=i=> pad + (series.length>1?i/(series.length-1):0)*(W-2*pad);
  const sy=v=> H-pad - (mx>mn?(v-mn)/(mx-mn):.5)*(H-2*pad);
  const pts=series.map((p,i)=>`${sx(i).toFixed(1)},${sy(p[key]).toFixed(1)}`).join(' ');
  const dots=series.map((p,i)=>`<circle cx="${sx(i).toFixed(1)}" cy="${sy(p[key]).toFixed(1)}" r="2.5" fill="#2f7d5b"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:100px" role="img" aria-label="trend">`
    + `<polyline points="${pts}" fill="none" stroke="#3ee6a0" stroke-width="2.5"/>${dots}</svg>`;
}
function svgSankey(ch){
  const W=380,H=190, items=[['Tekstil → tekstil',ch.textile,'#3ee6a0'],['Downcycling',ch.downcycle,'#5bbf9a'],['RDF / enerji',ch.rdf,'#f0a35a']];
  const sum=items.reduce((s,i)=>s+i[1],0)||1, sx0=20, tx=W-150, top=18, sh=H-36;
  let y=top, bands='', nodes='', labels='';
  items.forEach(([name,val,col],i)=>{
    const h=sh*(val/sum), mid=(sx0+14+tx)/2;
    bands += `<path d="M${sx0+14},${y} C${mid},${y} ${mid},${y} ${tx},${y} L${tx},${y+h} C${mid},${y+h} ${mid},${y+h} ${sx0+14},${y+h} Z" fill="${col}" opacity="0.5"/>`;
    nodes += `<rect x="${tx}" y="${y}" width="12" height="${Math.max(2,h)}" rx="2" fill="${col}"/>`;
    labels += `<text x="${tx+18}" y="${y+h/2+4}" font-size="12" fill="#12352a">${name} · ${val} parti</text>`;
    y+=h;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:210px" role="img" aria-label="Malzeme akışı (MFA)">`
    + `<rect x="${sx0}" y="${top}" width="14" height="${sh}" rx="2" fill="#2f7d5b"/>`
    + `<text x="${sx0}" y="${top-5}" font-size="11" fill="#7a8f87">Fire · ${sum} parti</text>${bands}${nodes}${labels}</svg>`;
}
function heatColor(t, max){ const r=max>0?t/max:0; // yeşil→turuncu yoğunluk
  const g=Math.round(200-120*r), rr=Math.round(90+150*r); return `rgb(${rr},${g},110)`; }

/* --- Optimizasyon: Pareto slider + kaskad --- */
async function initOptim(){
  const host=document.getElementById('optim-root');
  if(!API_LIVE) return needBackend(host,'Optimizasyon');
  host.innerHTML =
    '<div class="sec-h">Çok amaçlı optimizasyon</div>'
    + '<p class="sec-s">Bir talep için eşleşmeleri karbon, maliyet, mesafe ve değer ağırlıklarıyla anlık sırala. '
    + 'Pareto cephesi (domine edilmeyen alternatifler) vurgulanır. Kaskad, hiçbir firenin eşleşmesiz kalmadığını gösterir.</p>'
    + '<div class="lgrid"><div class="card" style="padding:16px">'
    + '<label class="sec-s" style="margin:0 0 6px;display:block">Talep</label>'
    + '<select id="op-dem" aria-label="Talep seçimi" style="width:100%;margin-bottom:6px"></select><div id="op-sliders"></div></div>'
    + '<div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:6px">Pareto cephesi (karbon ↔ değer)</div><div id="op-scatter" class="spin">…</div></div></div>'
    + '<div class="card" style="padding:16px;margin-top:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:8px">Sıralı eşleşmeler</div><div id="op-list" class="spin">Yükleniyor…</div></div>'
    + '<div class="card" style="padding:16px;margin-top:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:8px">Kaskad yerleşimi — hiçbir fire eşleşmesiz kalmıyor</div><div id="op-casc" class="spin">Yükleniyor…</div></div>'
    + '<div class="card" style="padding:16px;margin-top:16px"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px"><div style="font-weight:700;color:var(--orta)">Proaktif eşleştirme · bekleyen ön eşleşmeler</div><button class="btn" id="op-forecast" style="padding:7px 12px">Fire tahmini üret</button></div><div id="op-notif"><span class="sec-s">Üretim planından fire tahmini yapıp olası alıcılara önceden bildirim gönderir.</span></div></div>';
  const Wt={carbon:25,cost:25,distance:25,value:25}, lab={carbon:'Karbon',cost:'Maliyet',distance:'Mesafe',value:'Değer'};
  document.getElementById('op-sliders').innerHTML = Object.keys(Wt).map(k=>
    `<div class="sld"><label>${lab[k]}</label><input type="range" min="0" max="100" value="${Wt[k]}" data-w="${k}" aria-label="${lab[k]} ağırlığı"><span class="sv" id="sv-${k}">${Wt[k]}</span></div>`).join('');
  const dems = await apiGet('/demands?limit=60').catch(()=>[]);
  const sel=document.getElementById('op-dem');
  sel.innerHTML = dems.map(d=>`<option value="${d.code}">${d.code} · ${escH(d.buyer)} · ${d.ihtiyac_kg} kg · ${escH(d.city)}</option>`).join('');
  const refresh = debounce(async ()=>{
    const qs = Object.keys(Wt).map(k=>`w_${k}=${Wt[k]/100}`).join('&');
    try{ const r=await apiGet(`/matching/demand/${sel.value}/pareto?${qs}`);
      const list=document.getElementById('op-list');
      if(!r.ranked||!r.ranked.length){ list.innerHTML='<span class="spin">Uygun eşleşme yok</span>'; document.getElementById('op-scatter').innerHTML=''; return; }
      list.innerHTML = r.ranked.slice(0,8).map(x=>
        `<div class="lrow ${x.on_front?'front':''}"><span><b>${x.batch_code}</b>${x.on_front?' <span class="tag ok" style="padding:1px 6px">cephe</span>':''}</span>`
        +`<span>skor <b>${(x.pareto_score*100).toFixed(0)}%</b> · karbon ${Math.round(x.carbon_kg)} kg · ${x.cost} TL/kg · ${x.distance_km} km · değer ${x.value}</span></div>`).join('');
      document.getElementById('op-scatter').innerHTML = svgScatter(r.ranked, r.front);
    }catch(e){ document.getElementById('op-list').innerHTML='<span class="spin">Veri alınamadı</span>'; }
  },160);
  host.querySelectorAll('input[data-w]').forEach(inp=> inp.oninput=()=>{
    Wt[inp.dataset.w]=+inp.value; document.getElementById('sv-'+inp.dataset.w).textContent=inp.value; refresh(); });
  sel.onchange=refresh; refresh();
  apiGet('/matching/cascade-summary').then(s=>{
    document.getElementById('op-casc').innerHTML = svgSankey(s.channels)
      + `<p class="sec-s" style="margin:6px 0 0">Malzeme akış analizi (MFA) · yerleşim <b>%${s.placement_rate_pct}</b> · tekstil oranı %${s.textile_rate_pct}. Düşük değerli/kontamine fire bile bir geri kazanım rotasına yönlendirilir.</p>`;
  }).catch(()=>{});
  // Proaktif eşleştirme + bildirim paneli
  const forecast = async ()=>{
    try{ const facs = await apiGet('/public/factories?role=seller');
      const f = facs[0]; if(!f) return;
      await apiPost('/matching/forecast', {factory_id:f.id, monthly_kg:40000, fire_rate_pct:5,
        kumas:'suprem', pamuk:100, polyester:0, elastan:0, gramaj:180, kalite:'A'});
      const nt = await apiGet('/notifications?limit=6');
      document.getElementById('op-notif').innerHTML = nt.length
        ? nt.map(n=>`<div class="lrow"><span>${escH(n.message)}</span><span class="tag info" style="padding:1px 6px">%${Math.round((n.score||0)*100)}</span></div>`).join('')
        : '<span class="spin">Bildirim yok</span>';
    }catch(e){ document.getElementById('op-notif').innerHTML='<span class="spin">Alınamadı</span>'; }
  };
  document.getElementById('op-forecast').onclick = forecast;
}

/* --- Fiyat & Endeks --- */
async function initFiyat(){
  const host=document.getElementById('fiyat-root');
  if(!API_LIVE) return needBackend(host,'Fiyat & Endeks');
  host.innerHTML =
    '<div class="sec-h">Fire endeksi & hedonik fiyat</div>'
    + '<p class="sec-s">Lif sınıfı, kalite ve bölgeye göre canlı fiyat göstergesi; ve özelliklerden fiyat tahmin eden hedonik regresyon (önerilen fiyat + güven aralığı).</p>'
    + '<div class="lgrid"><div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:6px">Endeks (TL/kg)</div><div id="fi-idx" class="spin">Yükleniyor…</div></div>'
    + '<div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:8px">Önerilen fiyat hesaplayıcı</div><div id="fi-calc"></div></div></div>';
  const idx = await apiGet('/pricing/index').catch(()=>null);
  if(idx){ const o=idx.overall;
    const top = idx.by_group.slice().sort((a,b)=>b.n-a.n).slice(0,6);
    const mx=Math.max(...top.map(g=>g.mean),1);
    document.getElementById('fi-idx').innerHTML =
      `<div style="display:flex;gap:18px;margin-bottom:10px"><div><div class="bigstat">${o.mean}</div><div class="sec-s" style="margin:0">ortalama · aralık ${o.min}–${o.max}</div></div></div>`
      + top.map(g=>hbar(`${g.fiber_class}/${g.kalite}/${g.region}`,g.mean,mx,'','var(--accent)')).join('');
  }
  apiGet('/pricing/trend').then(tr=>{ const el=document.getElementById('fi-idx');
    if(el && tr.series) el.insertAdjacentHTML('beforeend',
      '<div class="sec-s" style="margin:12px 0 2px">Haftalık endeks trendi (illüstratif)</div>'+svgLine(tr.series,'index')); }).catch(()=>{});
  const model = await apiGet('/pricing/model').catch(()=>null);
  const c = document.getElementById('fi-calc');
  c.innerHTML =
    '<div class="sld" style="grid-template-columns:150px 1fr 52px"><label>Pamuk %</label><input id="fc-pamuk" type="range" min="0" max="100" value="100" aria-label="Pamuk yüzdesi"><span class="sv" id="fcv-pamuk">100</span></div>'
    + '<div class="sld"><label>Elastan %</label><input id="fc-elas" type="range" min="0" max="10" value="0" aria-label="Elastan yüzdesi"><span class="sv" id="fcv-elas">0</span></div>'
    + '<div class="sld"><label>Miktar (kg)</label><input id="fc-mik" type="range" min="100" max="2000" step="50" value="800" aria-label="Miktar kg"><span class="sv" id="fcv-mik">800</span></div>'
    + '<div style="display:flex;gap:10px;align-items:center;margin:8px 0"><label style="font-size:13px">Kalite '
    + '<select id="fc-kal"><option>A</option><option selected>B</option><option>C</option></select></label>'
    + '<label style="font-size:13px"><input id="fc-dog" type="checkbox"> doğrulanmış</label></div>'
    + '<div id="fc-out" class="cop" style="margin-top:6px">…</div>'
    + (model&&model.ok?`<p class="sec-s" style="margin:8px 0 0">Model R²=<b>${model.r2}</b>, n=${model.n}. ${escH(model.note)}</p>`:'');
  const calc = debounce(async ()=>{
    const g=id=>document.getElementById(id);
    const body={pamuk:+g('fc-pamuk').value,polyester:0,elastan:+g('fc-elas').value,kalite:g('fc-kal').value,
      dogrulanmis:g('fc-dog').checked,miktar_kg:+g('fc-mik').value,gramaj:180};
    try{ const s=await apiPost('/pricing/suggest',body);
      document.getElementById('fc-out').innerHTML = s.predicted_tl_per_kg
        ? `Önerilen: <b class="bigstat" style="font-size:22px">${s.predicted_tl_per_kg}</b> TL/kg · %90 aralık <b>${s.recommended_band}</b>`
        : 'Model için yeterli veri yok'; }
    catch(e){ document.getElementById('fc-out').textContent='Hesaplanamadı'; }
  },160);
  ['fc-pamuk','fc-elas','fc-mik'].forEach(id=>{ const el=document.getElementById(id);
    el.oninput=()=>{ document.getElementById('fcv-'+id.split('-')[1]).textContent=el.value; calc(); }; });
  document.getElementById('fc-kal').onchange=calc; document.getElementById('fc-dog').onchange=calc; calc();
}

/* --- Etki & Politika: NDC/simülatör --- */
async function initEtki(){
  const host=document.getElementById('etki-root');
  if(!API_LIVE) return needBackend(host,'Etki & Politika');
  host.innerHTML =
    '<div class="sec-h">Kamu & politika etki motoru</div>'
    + '<p class="sec-s">Ulusal ölçeğe projeksiyon ve "ne olurdu?" senaryoları — Türkiye\'nin 2053 net-sıfır ve 2030 NDC hedefleri, kurulmakta olan ulusal ETS ve AB ESPR / Dijital Ürün Pasaportu bağlamında. Her sayı varsayım+yöntem+kaynak ile.</p>'
    + '<div class="lgrid"><div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:6px">Senaryo</div><div id="et-sliders"></div></div>'
    + '<div class="card" style="padding:16px"><div id="et-out"></div></div></div>'
    + '<div class="lgrid" style="margin-top:16px"><div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:6px">Atık önleme (kaskad)</div><div id="et-wp" class="spin">…</div></div>'
    + '<div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:6px">CO₂/su/enerji (kg başına tasarruf)</div><div id="et-cmp" class="spin">…</div></div></div>'
    + '<div class="lgrid" style="margin-top:16px"><div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:6px">Birim ekonomisi & gelir modeli</div><div id="et-econ" class="spin">…</div></div>'
    + '<div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:6px">Bölgesel fire yoğunluğu (ısı)</div><div id="et-heat" class="spin">…</div></div></div>';
  const S={participation_pct:20,carbon_price_tl_per_ton:1000,new_facilities:2};
  const meta={participation_pct:['Katılım oranı %',0,100,1],carbon_price_tl_per_ton:['Karbon fiyatı (TL/ton)',0,3000,100],new_facilities:['Yeni tesis',0,20,1]};
  document.getElementById('et-sliders').innerHTML = Object.keys(S).map(k=>
    `<div class="sld"><label>${meta[k][0]}</label><input type="range" min="${meta[k][1]}" max="${meta[k][2]}" step="${meta[k][3]}" value="${S[k]}" data-s="${k}" aria-label="${meta[k][0]}"><span class="sv" id="es-${k}">${S[k]}</span></div>`).join('');
  const run = debounce(async ()=>{
    try{ const r=await apiPost('/impact/simulate',S);
      document.getElementById('et-out').innerHTML =
        `<div class="bigstat">${(r.co2e_saving_t.conservative).toLocaleString('tr')} ton</div>`
        + `<div class="sec-s" style="margin:0 0 8px">yıllık CO₂e azaltımı (ecoinvent üst: ${(r.co2e_saving_t.ecoinvent).toLocaleString('tr')} ton)</div>`
        + `<table class="mini"><tr><th>Erişim</th><td>%${r.effective_reach_pct}</td></tr>`
        + `<tr><th>Geri kazanılan</th><td>${(r.recovered_t).toLocaleString('tr')} ton</td></tr>`
        + `<tr><th>Malzeme değeri</th><td>${(r.material_value_tl).toLocaleString('tr')} TL</td></tr>`
        + `<tr><th>Karbon kredi</th><td>${(r.carbon_credit_value_tl).toLocaleString('tr')} TL</td></tr></table>`
        + `<div class="cop">${escH(r.climate_framing)}</div>`;
    }catch(e){ document.getElementById('et-out').textContent='Hesaplanamadı'; }
  },160);
  host.querySelectorAll('input[data-s]').forEach(inp=> inp.oninput=()=>{
    S[inp.dataset.s]=+inp.value; document.getElementById('es-'+inp.dataset.s).textContent=inp.value; run(); });
  run();
  apiGet('/impact/waste-prevention').then(w=>{
    const mx=w.total_fire_t||1;
    document.getElementById('et-wp').innerHTML =
      '<div class="sec-s" style="margin:0 0 3px">Sıfır atık ilerlemesi (depolamadan sapma)</div>'
      + hbar('Sapma',w.landfill_diversion_rate_pct,100,'%','var(--accent2)')
      + '<div class="sec-s" style="margin:10px 0 3px">Rota kırılımı</div>'
      + hbar('Tekstil geri kazanım',w.recycled_textile_t,mx,' ton','var(--accent2)')
      + hbar('Downcycling',w.downcycled_t,mx,' ton','#5bbf9a')
      + hbar('Enerji geri kazanım',w.energy_recovery_t,mx,' ton','#f0a35a')
      + `<p class="sec-s" style="margin:8px 0 0">Çöpe giden ~0 — kaskad her fireyi bir rotaya yönlendirir.</p>`;
  }).catch(()=>{});
  apiGet('/impact/comparison').then(cmp=>{
    document.getElementById('et-cmp').innerHTML =
      '<table class="mini"><tr><th>Gösterge</th><th>Virgin</th><th>Geri kazanılan</th><th>Tasarruf</th></tr>'
      + cmp.rows.map(r=>`<tr><td>${escH(r.metric)}</td><td>${escH(r.virgin)}</td><td>${escH(r.recycled)}</td><td><b>${escH(r.saving)}</b></td></tr>`).join('')
      + '</table>';
  }).catch(()=>{});
  apiGet('/impact/unit-economics').then(u=>{
    document.getElementById('et-econ').innerHTML =
      `<div class="bigstat" style="font-size:22px">${u.contribution_margin_tl.toLocaleString('tr')} TL</div>`
      + `<div class="sec-s" style="margin:0 0 8px">katkı marjı (${u.inputs.qty_kg} kg örnek parti @ ${u.inputs.price_tl_per_kg} TL/kg)</div>`
      + `<table class="mini"><tr><th>Brüt işlem</th><td>${u.gross_transaction_tl.toLocaleString('tr')} TL</td></tr>`
      + `<tr><th>Komisyon (%${u.inputs.commission_pct})</th><td>${u.commission_revenue_tl.toLocaleString('tr')} TL</td></tr>`
      + `<tr><th>Doğrulama maliyeti</th><td>−${u.verification_cost_tl.toLocaleString('tr')} TL</td></tr></table>`
      + '<div class="sec-s" style="margin:10px 0 4px">Üç katmanlı gelir</div>'
      + u.revenue_model.map(l=>`<div class="lrow"><span><b>${l.layer}.</b> ${escH(l.name)}</span><span class="tag info" style="padding:1px 6px">${escH(l.type)}</span></div>`).join('');
  }).catch(()=>{});
  apiGet('/public/opendata/aggregate').then(a=>{
    const mx=Math.max(...a.regions.map(r=>r.total_tonnes),1);
    document.getElementById('et-heat').innerHTML =
      a.regions.map(r=>`<div class="hb"><span class="hb-l">${escH(r.region)}</span><span class="hb-t"><span class="hb-f" style="width:${Math.round(r.total_tonnes/mx*100)}%;background:${heatColor(r.total_tonnes,mx)}"></span></span><span class="hb-v">${r.total_tonnes} ton</span></div>`).join('')
      + `<p class="sec-s" style="margin:8px 0 0">Anonim/agrega açık veri — kişisel/firma verisi yok (${escH(a.license)}).</p>`;
  }).catch(()=>{});
}

/* --- Menşe & Güven --- */
async function initMense(){
  const host=document.getElementById('mense-root');
  if(!API_LIVE) return needBackend(host,'Menşe & Güven');
  host.innerHTML =
    '<div class="sec-h">Menşe zinciri & güven</div>'
    + '<p class="sec-s">Her pasaportun değişmez SHA-256 olay zinciri, QR/NFC ile açılan herkese açık sayfası ve GRS ruhunda menşe belgesi.</p>'
    + '<div class="card" style="padding:16px;margin-bottom:14px"><label class="sec-s" style="margin:0 0 6px;display:block">Pasaport</label>'
    + '<select id="me-sel" aria-label="Pasaport seçimi" style="width:260px;max-width:100%"></select></div>'
    + '<div class="lgrid"><div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:8px" id="me-h">Menşe zaman tüneli</div><div id="me-tl" class="spin">…</div></div>'
    + '<div class="card" style="padding:16px;text-align:center"><div id="me-qr"></div><div id="me-links" style="margin-top:10px"></div></div></div>';
  const ps = await apiGet('/passports?limit=40').catch(()=>[]);
  const sel=document.getElementById('me-sel');
  sel.innerHTML = ps.map(p=>`<option value="${p.code}">${p.code} · ${escH(p.kumas)} · ${p.miktar_kg} kg</option>`).join('');
  const load = async ()=>{
    const code=sel.value;
    try{ const pv=await apiGet(`/trust/${code}/provenance`);
      const ok=pv.verification.valid;
      document.getElementById('me-h').innerHTML = `Menşe zaman tüneli — ${code} `
        + (ok?'<span class="tag ok">✓ zincir doğrulandı</span>':'<span class="tag warn">✗ bozuk</span>');
      document.getElementById('me-tl').innerHTML =
        '<ul class="ptl">'+pv.timeline.map(e=>`<li><div class="ev">${escH(e.label)}</div><div class="hh">#${e.seq} · ${escH(e.hash.slice(0,20))}…</div></li>`).join('')+'</ul>';
    }catch(e){ document.getElementById('me-tl').innerHTML='<span class="spin">Alınamadı</span>'; }
    document.getElementById('me-qr').innerHTML =
      `<img src="${API_BASE}/passports/${code}/qr.svg" alt="QR" width="150" height="150" style="background:#fff;border-radius:12px;padding:8px">`;
    document.getElementById('me-links').innerHTML =
      `<a class="btn" href="${API_BASE}/public/dmp/${code}" target="_blank" rel="noopener" style="text-decoration:none">Açık DMP sayfası ↗</a> `
      + `<a href="${API_BASE}/trust/${code}/grs.pdf" target="_blank" rel="noopener">GRS PDF</a> · `
      + `<a href="${API_BASE}/passports/${code}/dpp.jsonld" target="_blank" rel="noopener">DPP JSON-LD</a>`;
  };
  sel.onchange=load; load();
}

/* --- Görüntü Zekâsı: gerçek istemci-taraflı CNN (MobileNet) + görüntü analizi --- */
let _tfLoaded=false, _mnModel=null, _embModel=null, _refEmb=null;
function loadScript(src){ return new Promise((res,rej)=>{ const s=document.createElement('script');
  s.src=src; s.onload=res; s.onerror=()=>rej(new Error('yüklenemedi')); document.head.appendChild(s); }); }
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
  if(mx-mn<28) return mx>205?'kırık beyaz':(mx<80?'koyu':'gri');
  if(b>r&&b>=g) return 'mavi (denim)'; if(r>g&&r>b) return 'kırmızı/bordo';
  if(g>r&&g>b) return 'yeşil'; if(r>205&&g>185) return 'bej/krem'; return 'karışık'; }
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
  if(!API_LIVE) return needBackend(host,'Görüntü Zekâsı');
  host.innerHTML =
    '<div class="sec-h">Görüntü zekâsı — fotoğraftan pasaport</div>'
    + '<p class="sec-s">Kumaş fotoğrafından <b>renk</b>, <b>doku</b> ve <b>kontaminasyon</b> istemci tarafında '
    + 'analiz edilir; <b>gerçek bir evrişimli sinir ağı (MobileNet)</b> tarayıcıda çalışır (sunucu inference yok) ve '
    + 'lif ailesini few-shot referansla tahmin eder. Özel donanım gerekmez.</p>'
    + '<div id="gz-status" class="cop" style="margin-bottom:12px">TF.js + MobileNet yükleniyor…</div>'
    + '<div class="lgrid"><div class="card" style="padding:16px">'
    + '<div class="sec-s" style="margin:0 0 8px">Örnek doku seç <b>(sentetik dokular · kavram kanıtı)</b> ya da kendi fotoğrafını yükle</div>'
    + '<div id="gz-samples" style="display:flex;gap:10px;flex-wrap:wrap"></div>'
    + '<div style="margin-top:12px"><input type="file" id="gz-file" accept="image/*" aria-label="Kumaş fotoğrafı yükle"></div>'
    + '<canvas id="gz-canvas" width="180" height="180" style="margin-top:12px;border-radius:10px;border:1px solid #e2ece7;max-width:100%"></canvas></div>'
    + '<div class="card" style="padding:16px"><div style="font-weight:700;color:var(--orta);margin-bottom:8px">Analiz sonucu</div>'
    + '<div id="gz-out"><span class="sec-s">Bir örnek seç ya da fotoğraf yükle.</span></div></div></div>';
  const st=document.getElementById('gz-status');
  try{
    await ensureVision(); st.textContent='MobileNet modeli yükleniyor…';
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
    st.innerHTML='<b style="color:#245a44">● Hazır</b> — gerçek CNN (MobileNet, ~2 MB) tarayıcıda çalışıyor; '
      +'sunucu yalnız modeli servis etti, çıkarım tarayıcıda. Few-shot: 3 referans doku (kavram kanıtı).';
  }catch(e){ st.innerHTML='<b style="color:#b4432f">Model yüklenemedi</b> — backend /vendor erişilebilir mi? '+escH(''+e); return; }

  const cv=document.getElementById('gz-canvas'), cx=cv.getContext('2d');
  async function analyze(){
    const out=document.getElementById('gz-out'); out.innerHTML='<span class="spin">Analiz ediliyor…</span>';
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
      .map(k=>`${k} %${Math.max(0,Math.round(sims[k]*100))}`).join(' · ');
    // Lif ailesi → tutarlı DMP değerleri (toplam %100 + kumaşa uygun gramaj aralığı)
    const AKTAR={denim:{kumas:'denim',pamuk:100,poly:0,gramaj:380},
                 pamuk:{kumas:'suprem',pamuk:100,poly:0,gramaj:180},
                 polar:{kumas:'polar',pamuk:0,poly:100,gramaj:280}};
    const av=AKTAR[best]; const kumas=av.kumas, pamuk=av.pamuk, poly=av.poly, gramaj=av.gramaj;
    const kont = s.contamination>0.06;
    const renk=colorName(s.r,s.g,s.b);
    out.innerHTML =
      `<div style="display:flex;gap:10px;align-items:center;margin-bottom:8px"><span style="width:26px;height:26px;border-radius:6px;border:1px solid #ccc;background:rgb(${s.r},${s.g},${s.b})"></span>`
      +`<b class="bigstat" style="font-size:20px">${escH(kumas)}</b><span class="tag ${conf>50?'ok':'warn'}" style="padding:1px 7px">CNN benzerlik %${conf}</span></div>`
      +`<table class="mini"><tr><th>Renk</th><td>${renk} (rgb ${s.r},${s.g},${s.b})</td></tr>`
      +`<tr><th>Lif ailesi (CNN)</th><td>${escH(best)} <span class="sec-s">· tür şablonu (ölçüm değil; DMP'de düzenlenir)</span></td></tr>`
      +`<tr><th>CNN benzerlik (kosinüs)</th><td>${simList}</td></tr>`
      +`<tr><th>Doku</th><td>${s.texture>26?'kaba/dokulu':'düz'} (${s.texture.toFixed(0)})</td></tr>`
      +`<tr><th>Kontaminasyon</th><td>${kont?'<b style="color:#b4432f">şüpheli (%'+(s.contamination*100).toFixed(1)+')</b>':'düşük (%'+(s.contamination*100).toFixed(1)+')'}</td></tr></table>`
      +`<button class="btn" id="gz-aktar" style="margin-top:12px">Bu tahmini DMP formuna aktar →</button>`
      +`<p class="sec-s" style="margin:8px 0 0">Renk/doku/kontaminasyon istemci-taraflı görüntü analizidir; lif ailesi MobileNet gömme benzerliğiyle (few-shot) tahmin edilir. Üretimde gerçek pilot foto setiyle eğitilir.</p>`;
    document.getElementById('gz-aktar').onclick=()=>{
      const set=(id,v)=>{ const el=document.getElementById(id); if(el){ el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); } };
      activate('dmp');
      set('d-kumas',kumas); set('d-pamuk',pamuk); set('d-poly',poly); set('d-elas',0); set('d-gramaj',gramaj);
      if(typeof toast==='function') toast('Görüntü tahmini DMP formuna aktarıldı');
    };
  }
  // örnek doku düğmeleri
  const box=document.getElementById('gz-samples');
  ['denim','pamuk','polar'].forEach(k=>{ const c=document.createElement('canvas'); c.width=c.height=64;
    c.style.cssText='border-radius:8px;cursor:pointer;border:2px solid transparent';
    c.title=k; c.tabIndex=0; c.setAttribute('role','button'); c.setAttribute('aria-label', k+' örnek dokusunu analiz et');
    drawSwatch(c.getContext('2d'),k);
    const sec=()=>{ box.querySelectorAll('canvas').forEach(x=>x.style.borderColor='transparent'); c.style.borderColor='#3ee6a0';
      cx.clearRect(0,0,cv.width,cv.height); drawSwatch(cx, k); analyze(); };  // referansla aynı çözünürlükte üret
    c.onclick=sec; c.onkeydown=(e)=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); sec(); } };
    box.appendChild(c); });
  document.getElementById('gz-file').onchange=(ev)=>{ const f=ev.target.files[0]; if(!f) return;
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

/* ---------------- Persona (Firma / Kamu) — iki taraf ayrı görünüm ---------------- */
let curPersona = 'firma';
const PERSONA_LANDING = {firma:'genel', kamu:'dashboard'};
const PERSONA_LABEL = {
  firma: 'Firma görünümü<small>Bursa tekstil pilotu</small>',
  kamu : 'Kamu görünümü<small>Bakanlık &amp; OSB</small>'
};
function setPersona(p){
  const changed = (p !== curPersona);
  curPersona = p;
  document.querySelectorAll('[data-persona-btn]').forEach(b=>
    b.setAttribute('aria-pressed', String(b.dataset.personaBtn===p)));
  document.querySelectorAll('.tab').forEach(t=>{
    const per = t.dataset.persona;
    t.style.display = (per==='both' || per===p) ? '' : 'none';
  });
  const lab = document.getElementById('acct-label');
  if(lab) lab.innerHTML = PERSONA_LABEL[p];
  // Persona GERÇEKTEN değiştiyse o tarafın açılış sekmesine geç (init'te değil).
  if(changed) activate(PERSONA_LANDING[p]);
}
document.querySelectorAll('[data-persona-btn]').forEach(b=>
  b.onclick = ()=> setPersona(b.dataset.personaBtn));

/* -------- Atık akışı şeridi: tekstil aktif pilot, diğerleri sonraki faz -------- */
const WASTE_STREAMS = [
  {ad:'Tekstil firesi',            durum:'aktif'},
  {ad:'Deri & suni deri',          durum:'yol'},
  {ad:'Halı & ev tekstili',        durum:'yol'},
  {ad:'Teknik tekstil / kompozit', durum:'yol'},
  {ad:'Ambalaj',                   durum:'yol'},
];
(function renderWastebar(){
  const el = document.getElementById('wastebar'); if(!el) return;
  el.innerHTML = '<span class="lead">Atık akışı</span>' +
    WASTE_STREAMS.map(w=> w.durum==='aktif'
      ? `<span class="wtag on">${icon('check',13)} ${escH(w.ad)} · aktif pilot</span>`
      : `<span class="wtag" aria-disabled="true">${escH(w.ad)}</span>`).join('') +
    '<span class="wnote">sonraki faz — mimari atık türünden bağımsız</span>';
})();

setPersona('firma');   // firma görünümü + tab filtresi
activate('genel');     // açılışta Genel Bakış'ı çiz

/* ---------------- Canlı API köprüsü (opsiyonel, sahne-güvenli) ----------------
   Gerçek FastAPI+DB backend'i AÇIKSA arayüz onu algılar ve "🟢 Canlı API" gösterir;
   backend kapalıysa hiçbir şey bozulmaz — arayüz gömülü veriyle çevrimdışı çalışır.
   Backend adresi ?api=... ile override edilebilir (varsayılan 127.0.0.1:8000).
   NOT: yalnız gerçek tarayıcıda çalışır; DOM'suz ortamda (parite testi VM'i) no-op. */
if (typeof document!=='undefined' && typeof fetch==='function'
    && typeof URLSearchParams==='function' && typeof location!=='undefined') (function(){
  const base = API_BASE;
  const pill = document.getElementById('api-pill');
  const txt  = pill ? pill.querySelector('.apitxt') : null;
  const setPill = (s, live)=>{ if(pill){ pill.classList.toggle('live', !!live);
    pill.style.borderColor = live ? '#3ee6a0' : '';
    const dot = pill.querySelector('.dot'); if(dot) dot.style.background = live ? '' : '#9aa8a2'; }
    if(txt) txt.textContent = s; };
  async function jget(path, ms){
    const ac = new AbortController(); const to = setTimeout(()=>ac.abort(), ms||1800);
    try{ const r = await fetch(base+path, {signal: ac.signal, mode:'cors'});
         if(!r.ok) throw new Error('http '+r.status); return await r.json(); }
    finally{ clearTimeout(to); }
  }
  function systemCard(root, dash){
    const host = document.getElementById('tab-genel'); if(!host) return;
    if(document.getElementById('reloop-syscard')) return;
    const counts = dash ? (dash.batches+' DMP · '+dash.demands+' talep · '+dash.matched
                  +' eşleşme · '+dash.routed_tonnes+' ton yönlendirildi') : '—';
    const el = document.createElement('div');
    el.id = 'reloop-syscard';
    el.style.cssText = 'margin:0 0 16px;padding:14px 16px;border:1px solid #3ee6a0;'
      +'border-radius:12px;background:#0e2a20;color:#eafff5;font-size:13px;line-height:1.55';
    el.innerHTML = '<b style="color:#3ee6a0">● Canlı backend</b> — FastAPI + kalıcı veritabanı '
      + '(motor <code>reloop.py</code>). <b>'+counts+'</b> · '
      + '<code>'+((dash&&dash.dataset)||'?')+'</code> demo verisi (sentetik/yarı-gerçek). '
      + '<a href="'+base+'/docs" target="_blank" rel="noopener" style="color:#3ee6a0;font-weight:600">'
      + 'Swagger ↗</a>'
      + ' &nbsp;·&nbsp; <a href="'+base+'/public/dmp/P0117" target="_blank" rel="noopener" '
      + 'style="color:#3ee6a0;font-weight:600">Örnek menşe pasaportu ↗</a>';
    host.insertBefore(el, host.firstChild);
  }
  (async function probe(){
    try{
      const h = await jget('/health', 1500);
      const root = await jget('/', 1500).catch(()=>({}));
      const dash = await jget('/public/dashboard', 3000).catch(()=>null);
      API_LIVE = true;
      setPill('Canlı API · '+(h.db||'db'), true);
      systemCard(root, dash);
      LIVE_TABS.forEach(function(t){ rendered[t] = false; });  // bayat "backend gerekir" render'larını temizle
      if (LIVE_TABS.has(curTab)) activate(curTab);
    }catch(e){ setPill('Yerel mod (çevrimdışı)', false); }
  })();
})();
