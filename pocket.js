/* Muse Pocket: unlock an encrypted Muse file on this phone, then run Muse from it, offline.
   The file is kept (still encrypted) in this browser's storage; keys live only in memory. */
(() => {
'use strict';
const MAGIC = 'MUSEPK1\n';
const $ = s => document.querySelector(s);
const msg = (t, bad) => { const m = $('#gate-msg'); m.textContent = t || ''; m.classList.toggle('bad', !!bad); };
let keys = null; // { encKey, macKey, index }

async function getBundle() {
  const c = await caches.open('muse-pocket');
  const r = await c.match('/__bundle');
  return r ? { blob: await r.blob(), name: decodeURIComponent(r.headers.get('X-Name') || 'Muse Pocket.muse') } : null;
}
async function saveBundle(file) {
  const c = await caches.open('muse-pocket');
  await c.put('/__bundle', new Response(file, { headers: { 'Content-Type': 'application/octet-stream', 'X-Name': encodeURIComponent(file.name) } }));
}
async function readHeader(blob) {
  if (blob.size < 20) throw new Error('This isn’t a Muse Pocket file.');
  const tail = new Uint8Array(await blob.slice(blob.size - 12).arrayBuffer());
  if (new TextDecoder().decode(tail.slice(4)) !== MAGIC) throw new Error('This isn’t a Muse Pocket file.');
  const len = new DataView(tail.buffer).getUint32(0);
  return JSON.parse(new TextDecoder().decode(await blob.slice(blob.size - 12 - len, blob.size - 12).arrayBuffer()));
}
async function deriveKeys(pw, header) {
  const salt = Uint8Array.from(atob(header.salt), c => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: header.iter }, base, 512);
  return {
    encKey: await crypto.subtle.importKey('raw', bits.slice(0, 32), { name: 'AES-CTR' }, false, ['decrypt']),
    macKey: await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']),
  };
}
async function openSealed(blob, off, len, k) {
  const buf = await blob.slice(off, off + len).arrayBuffer();
  const ok = await crypto.subtle.verify('HMAC', k.macKey, buf.slice(len - 32), buf.slice(0, len - 32));
  if (!ok) throw new Error('bad-mac');
  return crypto.subtle.decrypt({ name: 'AES-CTR', counter: new Uint8Array(buf.slice(0, 16)), length: 128 }, k.encKey, buf.slice(16, len - 32));
}
function sendKeys(target) {
  return new Promise(res => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => res();
    target.postMessage({ type: 'keys', keys }, [ch.port2]);
  });
}

async function unlock(pw) {
  const b = await getBundle();
  if (!b) return showPick();
  msg('Unlocking…');
  $('#gate-go').disabled = true;
  try {
    const header = await readHeader(b.blob);
    const k = await deriveKeys(pw, header);
    let index;
    try { index = JSON.parse(new TextDecoder().decode(await openSealed(b.blob, header.index[0], header.index[1], k))); }
    catch { throw new Error('Wrong password.'); }
    keys = { ...k, index };
    await sendKeys(navigator.serviceWorker.controller);
    msg('Opening…');
    window.MUSE_POCKET = { built: header.built };
    await loadScript('data.js');
    await loadScript('app.js');
    $('#gate').remove();
    addLock();
  } catch (e) {
    msg(e.message === 'bad-mac' ? 'This file looks damaged. Export it again on your Mac.' : e.message, true);
    $('#gate-go').disabled = false;
  }
}
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Couldn’t open ' + src)); document.body.appendChild(s); });
}
function addLock() {
  const tools = document.querySelector('.side-tools');
  if (!tools) return;
  const b = document.createElement('button');
  b.className = 'tool'; b.innerHTML = '🔒 <span>Lock</span>';
  b.onclick = () => { navigator.serviceWorker.controller?.postMessage({ type: 'lock' }); location.reload(); };
  tools.appendChild(b);
  const info = document.createElement('div');
  info.className = 'pocket-note';
  info.textContent = `Pocket copy · ${window.MUSE_POCKET.built ? 'made ' + new Date(window.MUSE_POCKET.built).toLocaleDateString() : ''}`;
  tools.appendChild(info);
}
function showPick() { $('#gate-unlock').hidden = true; $('#gate-pick').hidden = false; msg(''); }
async function showUnlock(name) {
  $('#gate-pick').hidden = true; $('#gate-unlock').hidden = false;
  $('#gate-file-name').textContent = name;
  $('#gate-pw').value = '';
  setTimeout(() => $('#gate-pw').focus(), 50);
}

async function boot() {
  if (!('serviceWorker' in navigator) || !window.crypto?.subtle) {
    msg('This browser can’t open Muse Pocket. Use Chrome on Android, or Safari on iPhone (iOS 16+).', true); return;
  }
  await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) { location.reload(); return; } // first visit: let the helper take over
  navigator.storage?.persist?.().catch(() => {});
  // the helper may be restarted by iOS at any time: it asks for the keys again
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'need-keys' && keys) sendKeys(e.source); });
  const b = await getBundle();
  if (b) showUnlock(b.name); else showPick();
  $('#gate-file').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    msg('Saving to this phone…');
    try { await readHeader(f); await saveBundle(f); showUnlock(f.name); msg(''); }
    catch (err) { msg(err.message || 'Couldn’t save the file on this phone.', true); }
  };
  $('#gate-unlock').onsubmit = e => { e.preventDefault(); unlock($('#gate-pw').value); };
  $('#gate-other').onclick = showPick;
}
boot();
})();
