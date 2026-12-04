/* Muse Pocket helper: serves Muse's data and photos by decrypting them from the stored file, on this phone. */
const SHELL_CACHE = 'muse-shell-v4';
const SHELL = ['./', 'index.html', 'pocket.js', 'app.js', 'style.css', 'scenes.js', 'vendor/three.webgpu.min.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png'];
let state = null;            // { encKey, macKey, index } — only in memory
let waiting = [];            // fetches waiting for keys after a restart
const recent = new Map();    // small cache of decrypted files (video/audio ask for pieces repeatedly)

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('muse-shell-') && k !== SHELL_CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'keys') {
    state = d.keys;
    waiting.forEach(r => r()); waiting = [];
    if (e.ports[0]) e.ports[0].postMessage('ok');
  }
  if (d.type === 'lock') { state = null; recent.clear(); }
});

async function needKeys() {
  if (state) return true;
  const clients = await self.clients.matchAll({ type: 'window' });
  clients.forEach(c => c.postMessage({ type: 'need-keys' }));
  await Promise.race([new Promise(r => waiting.push(r)), new Promise(r => setTimeout(r, 4000))]);
  return !!state;
}

async function bundle(part) { // the main file, or an update file stored next to it
  const path = !part || part === state.main ? '/__bundle' : '/__update/' + part;
  const r = await (await caches.open('muse-pocket')).match(path);
  return r ? r.blob() : null;
}

async function plain(path) {
  if (recent.has(path)) return recent.get(path);
  const entry = state.index[path];
  if (!entry) return null;
  const [off, len, mime, part] = entry;
  const blob = await bundle(part);
  if (!blob) throw new Error('missing');
  const buf = await blob.slice(off, off + len).arrayBuffer();
  const ok = await crypto.subtle.verify('HMAC', state.macKey, buf.slice(len - 32), buf.slice(0, len - 32));
  if (!ok) throw new Error('damaged');
  const data = await crypto.subtle.decrypt({ name: 'AES-CTR', counter: new Uint8Array(buf.slice(0, 16)), length: 128 }, state.encKey, buf.slice(16, len - 32));
  const out = { data, mime };
  if (data.byteLength > 256 * 1024) { recent.set(path, out); while (recent.size > 3) recent.delete(recent.keys().next().value); }
  return out;
}

async function serve(path, request) {
  if (!(await needKeys())) return new Response('Locked', { status: 403 });
  let f;
  try { f = await plain(path); } catch { return new Response('Damaged', { status: 500 }); }
  if (!f) return new Response('Not in Muse Pocket', { status: 404 });
  const size = f.data.byteLength;
  const range = request.headers.get('Range');
  const base = { 'Content-Type': f.mime, 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
  if (range) { // Safari plays audio/video through byte ranges
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? +m[1] : 0, end = m && m[2] ? +m[2] : size - 1;
    if (m && !m[1] && m[2]) { start = Math.max(0, size - +m[2]); end = size - 1; }
    end = Math.min(end, size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(f.data.slice(start, end + 1), { status: 206, headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(f.data, { headers: { ...base, 'Content-Length': String(size) } });
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // map tiles, fonts: normal network
  const scope = new URL(self.registration.scope).pathname;
  const path = decodeURIComponent(url.pathname.slice(scope.length));
  if (path === 'data.js' || path.startsWith('media/') || path.startsWith('thumbs/')) { e.respondWith(serve(path, e.request)); return; }
  if (path.startsWith('api/')) { e.respondWith(new Response('{}', { status: 404 })); return; }
  if (path === '__bundle') return;
  // the viewer itself: network first (updates), cached copy when offline
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && e.request.method === 'GET') { const copy = r.clone(); caches.open(SHELL_CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
