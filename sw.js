/* يعمل البرنامج دون إنترنت. يتغير اسم النسخة مع كل تحديث للملفات. */
const V = 'hadi-31875d3bdc';
const CORE = ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
const TEXTS = [];
const EXTRA = ['api.alquran.cloud','fonts.googleapis.com','fonts.gstatic.com'];   /* تُحفظ بعد أول قراءة */
/* تُحفظ تلقائيًا دون انتظار فتحها: يس، الرحمن، الواقعة، الملك، وسور ليلة القدر، وخط المصحف */
const QURAN = [36,55,56,67,29,30,44].map(n => 'https://api.alquran.cloud/v1/surah/' + n + '/quran-uthmani');
const FONT = 'https://fonts.googleapis.com/css2?family=Amiri+Quran&display=swap';

self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('hadi-') && k !== V && k !== 'hadi-extra').map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
async function keepQuran(){
  const c = await caches.open('hadi-extra');
  const keep = async u => {
    let hit = await c.match(u, {ignoreVary:true});
    if(hit) return hit;
    const res = await fetch(u).catch(() => null);
    if(res && res.ok){ await c.put(u, res.clone()); return res; }
  };
  for(const u of QURAN) await keep(u);
  const css = await keep(FONT);
  if(css) for(const m of (await css.clone().text()).matchAll(/url\((https:[^)]+)\)/g)) await keep(m[1]);
}
self.addEventListener('message', e => {
  if(e.data === 'cache-quran') return e.waitUntil(keepQuran().then(() => e.source && e.source.postMessage('quran-cached')));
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
  if(url.origin === location.origin) e.respondWith(url.pathname.endsWith('.webp') ? cacheFirst(req, V) : networkFirst(req));
  else if(EXTRA.includes(url.hostname)) e.respondWith(cacheFirst(req, 'hadi-extra'));
});
