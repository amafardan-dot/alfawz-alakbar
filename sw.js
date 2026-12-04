/* يعمل البرنامج دون إنترنت. يتغير اسم النسخة مع كل تحديث للملفات. */
const V = 'hadi-7624916973';
const CORE = ["./", "index.html", "classic.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "sound/salawat.m4a"];
const TEXTS = [];
const EXTRA = ['api.alquran.cloud','fonts.googleapis.com','fonts.gstatic.com'];   /* تُحفظ بعد أول قراءة */
/* القرآن كاملًا يُنزَّل تلقائيًا دون انتظار فتح السور، مع نص البحث وخط المصحف */
const API = 'https://api.alquran.cloud/v1/';
const SURA = n => API + 'surah/' + n + '/quran-uthmani';
const ALL = API + 'quran/quran-uthmani';
const FIND = API + 'quran/quran-simple-clean';
const FONT = 'https://fonts.googleapis.com/css2?family=Amiri+Quran&display=swap';

self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('hadi-') && k !== V && k !== 'hadi-extra').map(k => caches.delete(k))))
    .then(() => caches.open('hadi-extra').then(c => c.keys().then(rs => Promise.all(rs.filter(r => r.url.includes('/adhan/')).map(r => c.delete(r))))))   /* صوت الأذان أُزيل: يُمسح ما نزّله من قبل */
    .then(() => self.clients.claim())));
async function saveQuran(){
  const c = await caches.open('hadi-extra');
  const keep = async u => {
    let hit = await c.match(u, {ignoreVary:true});
    if(hit) return hit;
    const res = await fetch(u).catch(() => null);
    if(res && res.ok){ await c.put(u, res.clone()); return res; }
  };
  const have = new Set((await c.keys()).map(r => r.url));
  if(Array.from({length:114}, (_,i) => SURA(i+1)).some(u => !have.has(u))){
    /* طلب واحد للمصحف كله، ثم يُقسم إلى السور بالشكل الذي تقرؤه الصفحة */
    const res = await fetch(ALL).catch(() => null);
    const data = res && res.ok ? await res.json().catch(() => null) : null;
    const list = data && data.data && data.data.surahs;
    if(list && list.length === 114 && list.reduce((t,s) => t + s.ayahs.length, 0) === 6236)
      for(const s of list) await c.put(SURA(s.number), new Response(JSON.stringify({data:{ayahs:s.ayahs.map(a => ({text:a.text}))}}), {headers:{'Content-Type':'application/json'}}));
  }
  await keep(FIND);
  const css = await keep(FONT);
  if(css) for(const m of (await css.clone().text()).matchAll(/url\((https:[^)]+)\)/g)) await keep(m[1]);
}
let saving = null;
const keepQuran = () => saving || (saving = saveQuran().finally(() => { saving = null; }));
self.addEventListener('message', e => {
  if(e.data === 'cache-quran') return e.waitUntil(keepQuran().catch(() => {}).then(() => e.source && e.source.postMessage('quran-cached')));
  if(e.data !== 'cache-all') return;
  e.waitUntil(caches.open(V).then(async c => { for(const u of TEXTS) if(!await c.match(u)) await c.add(u).catch(() => {}); }));
});

async function cacheFirst(req, name){
  const c = await caches.open(name), hit = await c.match(req, {ignoreVary:true});
  if(hit) return hit;
  const res = await fetch(req);
  if(res.ok || res.type === 'opaque') c.put(req, res.clone());
  return res;
}
async function networkFirst(req){
  const c = await caches.open(V);
  try{
    const res = await fetch(req);
    if(res.ok) c.put(req, res.clone());
    return res;
  }catch(err){
    const hit = await c.match(req, {ignoreSearch:true}) || (req.mode === 'navigate' && await c.match('./'));
    if(hit) return hit;
    throw err;
  }
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin === location.origin && url.pathname.includes('/api/')) return;   /* الختمة المشتركة لا تُحفظ */
  if(url.origin === location.origin && url.pathname.endsWith('/version.json')) return;   /* رقم الإصدار يُقرأ من الشبكة دائمًا */
  if(url.origin === location.origin && (url.pathname.includes('/tafsir/'))) return e.respondWith(cacheFirst(req, 'hadi-extra'));   /* التفسير لا يتغير: يبقى بعد التحديثات */
  if(url.origin === location.origin) e.respondWith(url.pathname.endsWith('.webp') ? cacheFirst(req, V) : networkFirst(req));
  else if(EXTRA.includes(url.hostname)) e.respondWith(cacheFirst(req, 'hadi-extra'));
});
