/* smartPOA service worker: keeps the app files, fonts and FAA standards data on the device so the app
   opens when signal is weak. Records are never cached here; they always come from the server. */
const CACHE = 'smartpoa-' + (new URL(location.href).searchParams.get('v') || '0');   // one cache per release; older ones are removed
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['index.html', 'supabase.js', 'qrcode.js', '../assets/fonts.css']).catch(() => {}))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('smartpoa-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;                       // API, storage and AI calls are never cached
  if (/\/(v|version)\.json$/.test(u.pathname)) return;           // update checks always go to the network
  if (r.mode === 'navigate') {                                     // the page itself: network first, cached copy offline
    e.respondWith(fetch(r).then((res) => { const cp = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', cp)); return res; }).catch(() => caches.match('index.html')));
    return;
  }
  if (!/\.(js|css|json|woff2|png|svg|webmanifest)$/.test(u.pathname)) return;
  // Versioned files (?v=) never change, so the cached copy is used first. Others refresh in the background.
  const versioned = u.searchParams.has('v');
  e.respondWith(caches.open(CACHE).then((c) => c.match(r).then((hit) => {
    const net = fetch(r).then((res) => { if (res.ok) c.put(r, res.clone()); return res; });
    if (hit) { if (!versioned) net.catch(() => {}); return hit; }
    return net;
  })));
});
