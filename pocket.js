/* Muse Pocket: unlock an encrypted Muse file on this phone, then run Muse from it, offline.
   The file is kept (still encrypted) in this browser's storage; keys live only in memory.
   Small update files from the Mac are stored next to it, so the big file never has to be moved again.
   Fingerprint unlock: a passkey on this phone (WebAuthn PRF) unwraps the file key; the password still works. */
(() => {
'use strict';
const MAGIC = 'MUSEPK1\n';
const $ = s => document.querySelector(s);
const msg = (t, bad) => { const m = $('#gate-msg'); m.textContent = t || ''; m.classList.toggle('bad', !!bad); };
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let keys = null;      // { encKey, macKey, index, main } — only in memory
let rawBits = null;   // the file key, kept in memory only until fingerprint unlock is offered
let current = null;   // { header, main } of the file being unlocked

/* ---------- storage: the main file, plus any update files on top of it */
const store = () => caches.open('muse-pocket');
async function getBundle() {
  const r = await (await store()).match('/__bundle');
  return r ? { blob: await r.blob(), name: decodeURIComponent(r.headers.get('X-Name') || 'Muse Pocket.muse') } : null;
}
async function getLatest() { // the file whose index is current: the newest update, or the main file
  const c = await store(), l = await c.match('/__latest');
  if (l) { const id = await l.text(), r = await c.match('/__update/' + id); if (r) return { blob: await r.blob(), name: decodeURIComponent(r.headers.get('X-Name') || 'update') }; }
  return null;
}
async function saveFile(file) {
  const header = await readHeader(file), c = await store();
  const put = (path, f) => c.put(path, new Response(f, { headers: { 'Content-Type': 'application/octet-stream', 'X-Name': encodeURIComponent(f.name) } }));
  if (!header.base) { // a full copy: replaces everything
    await put('/__bundle', file);
    await c.delete('/__latest');
    for (const k of await c.keys()) if (new URL(k.url).pathname.startsWith('/__update/')) await c.delete(k);
    return { full: true };
  }
  const main = await getBundle();
  const mh = main && await readHeader(main.blob).catch(() => null);
  if (!mh || mh.id !== header.base) throw new Error('This update belongs to a different Muse Pocket file. Choose the full file from your Mac first.');
  for (const p of header.parts || []) {
    if (p === header.base || p === header.id) continue;
    if (!(await c.match('/__update/' + p))) throw new Error('An earlier update is missing on this phone. Make a full copy on your Mac (--pocket) and choose that.');
  }
  await put('/__update/' + header.id, file);
  await c.put('/__latest', new Response(header.id));
  const keep = new Set(header.parts || []);
  for (const k of await c.keys()) { const p = new URL(k.url).pathname; if (p.startsWith('/__update/') && !keep.has(p.slice(10))) await c.delete(k); }
  return { full: false, built: header.built };
}
async function readHeader(blob) {
  if (blob.size < 20) throw new Error('This isn’t a Muse Pocket file.');
  const tail = new Uint8Array(await blob.slice(blob.size - 12).arrayBuffer());
  if (new TextDecoder().decode(tail.slice(4)) !== MAGIC) throw new Error('This isn’t a Muse Pocket file.');
  const len = new DataView(tail.buffer).getUint32(0);
  return JSON.parse(new TextDecoder().decode(await blob.slice(blob.size - 12 - len, blob.size - 12).arrayBuffer()));
}

/* ---------- keys */
async function bitsFromPassword(pw, header) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(header.salt), iterations: header.iter }, base, 512);
}
async function keysFromBits(bits) {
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

/* ---------- fingerprint (passkey with the PRF extension) */
const fpGet = () => { try { return JSON.parse(localStorage.getItem('muse.fp') || 'null'); } catch { return null; } };
const fpSet = v => { try { v ? localStorage.setItem('muse.fp', JSON.stringify(v)) : localStorage.removeItem('muse.fp'); } catch { /* storage unavailable */ } };
const fpFor = header => { const f = fpGet(); return f && f.salt === header.salt ? f : null; };
async function wrapKey(prfOut) {
  const base = await crypto.subtle.importKey('raw', prfOut, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode('muse-pocket-fp') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function prfEval(credId, prfSalt) {
  const a = await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), timeout: 60000, userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: unb64(credId) }],
    extensions: { prf: { eval: { first: unb64(prfSalt) } } } } });
  const out = a.getClientExtensionResults().prf?.results?.first;
  if (!out) throw new Error('no-prf');
  return out;
}
async function enrollFingerprint(header) {
  if (!window.PublicKeyCredential || !rawBits) throw new Error('unsupported');
  const prfSalt = b64(crypto.getRandomValues(new Uint8Array(32)));
  const cred = await navigator.credentials.create({ publicKey: {
    rp: { name: 'Muse' }, challenge: crypto.getRandomValues(new Uint8Array(32)), timeout: 60000,
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Muse Pocket', displayName: 'Muse Pocket' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
    extensions: { prf: { eval: { first: unb64(prfSalt) } } } } });
  const ext = cred.getClientExtensionResults();
  if (!ext.prf || ext.prf.enabled === false) throw new Error('unsupported');
  const credId = b64(cred.rawId);
  const out = ext.prf.results?.first || await prfEval(credId, prfSalt); // some phones only give the secret when signing in
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await wrapKey(out), rawBits);
  fpSet({ cred: credId, prf: prfSalt, iv: b64(iv), ct: b64(ct), salt: header.salt });
}
async function bitsFromFingerprint(header) {
  const f = fpFor(header);
  const out = await prfEval(f.cred, f.prf);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, await wrapKey(out), unb64(f.ct));
}

/* ---------- unlock */
async function prepare() {
  const main = await getBundle();
  if (!main) return null;
  const latest = await getLatest();
  const mh = await readHeader(main.blob);
  const header = latest ? await readHeader(latest.blob) : mh;
  return { main, latest, mh, header, blob: (latest || main).blob };
}
async function unlock(how) {
  const f = current || await prepare();
  if (!f) return showPick();
  $('#gate-go').disabled = true; $('#gate-fp').disabled = true;
  msg(how === 'fp' ? 'Touch the fingerprint sensor…' : 'Unlocking…');
  try {
    let bits;
    if (how === 'fp') {
      try { bits = await bitsFromFingerprint(f.header); }
      catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'Fingerprint cancelled. Try again, or use your password.' : 'Fingerprint didn’t work. Use your password.'); }
    } else bits = await bitsFromPassword($('#gate-pw').value, f.header);
    const k = await keysFromBits(bits);
    let index;
    try { index = JSON.parse(new TextDecoder().decode(await openSealed(f.blob, f.header.index[0], f.header.index[1], k))); }
    catch { if (how === 'fp') fpSet(null); throw new Error(how === 'fp' ? 'Fingerprint unlock is out of date. Use your password.' : 'Wrong password.'); }
    keys = { ...k, index, main: f.mh.id || null };
    rawBits = how === 'fp' ? null : bits;
    await sendKeys(navigator.serviceWorker.controller);
    msg('Opening…');
    window.MUSE_POCKET = { built: f.header.built };
    await loadScript('data.js');
    await loadScript('app.js');
    $('#gate').remove();
    addLock(f.header);
    if (how !== 'fp') offerFingerprint(f.header);
  } catch (e) {
    msg(e.message === 'bad-mac' ? 'This file looks damaged. Export it again on your Mac.' : e.message, true);
    $('#gate-go').disabled = false; $('#gate-fp').disabled = false;
  }
}
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Couldn’t open ' + src)); document.body.appendChild(s); });
}
function lockNow() { navigator.serviceWorker.controller?.postMessage({ type: 'lock' }); location.reload(); }
function addLock(header) {
  const tools = document.querySelector('.side-tools');
  if (!tools) return;
  const b = document.createElement('button');
  b.className = 'tool'; b.innerHTML = '🔒 <span>Lock</span>';
  b.onclick = lockNow;
  tools.appendChild(b);
  if (fpFor(header)) {
    const f = document.createElement('button');
    f.className = 'tool'; f.innerHTML = '☝ <span>Turn off fingerprint unlock</span>';
    f.onclick = () => { fpSet(null); f.remove(); window.MUSE_TOAST?.('Fingerprint unlock is off'); };
    tools.appendChild(f);
  }
  const info = document.createElement('div');
  info.className = 'pocket-note';
  info.textContent = `Pocket copy · ${window.MUSE_POCKET.built ? 'updated ' + new Date(window.MUSE_POCKET.built).toLocaleDateString() : ''}`;
  tools.appendChild(info);
}
function offerFingerprint(header) {
  if (!window.PublicKeyCredential || fpFor(header) || localStorage.getItem('muse.fpAsk') === 'no' || !rawBits) return;
  const card = document.createElement('div');
  card.className = 'fp-offer';
  card.innerHTML = `<div><b>Unlock with your fingerprint?</b><span>Next time, skip the password. It stays on this phone.</span></div>
    <button class="btn primary" data-fp-yes>Turn on</button><button class="btn" data-fp-no>Not now</button>`;
  document.body.appendChild(card);
  const done = () => { card.remove(); rawBits = null; };
  card.querySelector('[data-fp-no]').onclick = () => { localStorage.setItem('muse.fpAsk', 'no'); done(); };
  card.querySelector('[data-fp-yes]').onclick = async () => {
    try { await enrollFingerprint(header); done(); window.MUSE_TOAST?.('Fingerprint unlock is on'); }
    catch (e) {
      done();
      if (e.name !== 'NotAllowedError') { localStorage.setItem('muse.fpAsk', 'no'); window.MUSE_TOAST?.('This browser can’t do fingerprint unlock for Muse. Keep using your password.'); }
    }
  };
  setTimeout(() => { if (document.body.contains(card)) done(); }, 60000);
}

/* ---------- the gate */
function showPick() { $('#gate-unlock').hidden = true; $('#gate-pick').hidden = false; msg(''); }
async function showUnlock() {
  current = await prepare();
  if (!current) return showPick();
  $('#gate-pick').hidden = true; $('#gate-unlock').hidden = false;
  $('#gate-file-name').textContent = current.main.name + (current.latest ? ` · updated ${new Date(current.header.built).toLocaleDateString()}` : '');
  $('#gate-pw').value = '';
  const fp = !!(fpFor(current.header) && window.PublicKeyCredential);
  $('#gate-fp').hidden = !fp;
  $('#gate-pw-row').classList.toggle('secondary', fp);
  if (!fp) setTimeout(() => $('#gate-pw').focus(), 50);
}

async function boot() {
  if (!('serviceWorker' in navigator) || !window.crypto?.subtle) {
    msg('This browser can’t open Muse Pocket. Use Chrome on Android, or Safari on iPhone (iOS 16+).', true); return;
  }
  await navigator.serviceWorker.register('sw.js');
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) { location.reload(); return; } // first visit: let the helper take over
  navigator.storage?.persist?.().catch(() => {});
  // the helper may be restarted by the phone at any time: it asks for the keys again
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'need-keys' && keys) sendKeys(e.source); });
  try { await showUnlock(); } catch { showPick(); }
  $('#gate-file').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    msg('Saving to this phone…');
    try {
      const r = await saveFile(f);
      current = null; await showUnlock();
      msg(r.full ? '' : 'Update added. Unlock to see what’s new.');
    } catch (err) { msg(err.message || 'Couldn’t save the file on this phone.', true); }
    e.target.value = '';
  };
  $('#gate-unlock').onsubmit = e => { e.preventDefault(); unlock('pw'); };
  $('#gate-fp').onclick = () => unlock('fp');
  $('#gate-other').onclick = showPick;
}
window.MUSE_LOCK = lockNow;
boot();
})();
