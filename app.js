/* Muse: a visual home for your conversations. Data comes from data.js (built by muse.py). */
(() => {
'use strict';
const D = window.MUSE;
if (!D) { document.querySelector('main').innerHTML = '<p class="empty">data.js is missing. Run muse.py first.</p>'; return; }

// message fields: [time, who, text, kind, media, edited, source, label] (+ [thread, localIndex] in Everyone)
const T = 0, WHO = 1, TXT = 2, KIND = 3, ATT = 4, SRC = 6, LABEL = 7, THR = 8, LOC = 9;
const VISUAL = new Set(['photo', 'video', 'gif', 'sticker']);
const ME = D.me;
const POCKET = !!window.MUSE_POCKET; // the phone copy: read-only, some media stay on the Mac
let TH = D.threads; // filtered at boot to drop conversations removed in Clean up
const ME_COLOR = '#3d7fd6';
const PALETTE = ['#e0607e', '#16a085', '#e08a2c', '#8e5bd8', '#5a9e2f', '#d64545', '#c2549b', '#0f8fa8', '#b8860b', '#7a6ff0'];
function applyExclusions() {
  const ex = new Set(store.get('excluded', []));
  TH = D.threads.filter(t => !(t.convos || []).length || !t.convos.every(c => ex.has(c.key)));
  TH.forEach((t, k) => { t.color = PALETTE[k % PALETTE.length]; });
}

/* ------------------------------------------------------------------ helpers */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = x => (x ?? 0).toLocaleString();
const dateOf = t => new Date(t * 1000);
const fmt = (t, o) => dateOf(t).toLocaleDateString(undefined, { timeZone: 'UTC', ...o });
const fDate = t => fmt(t, { day: 'numeric', month: 'short', year: 'numeric' });
const fLong = t => fmt(t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fTime = t => dateOf(t).toLocaleTimeString(undefined, { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' });
const fMonth = (key, o = { month: 'long', year: 'numeric' }) => new Date(key + '-01T00:00:00Z').toLocaleDateString(undefined, { timeZone: 'UTC', ...o });
const dayKey = t => dateOf(t).toISOString().slice(0, 10);
const monthKey = t => dateOf(t).toISOString().slice(0, 7);
const isoT = s => Date.parse(s + 'Z') / 1000;
const dayT = key => Date.parse(key + 'T00:00:00Z') / 1000;
const dur = s => { if (s == null) return ''; s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const encPath = p => p.split('/').map(encodeURIComponent).join('/');
const src = m => 'media/' + encodeURIComponent(m.f);
const fullSrc = m => m.full ? encPath(m.full) : src(m);
const thumb = m => m.th ? encPath(m.th) : fullSrc(m);
const humanGap = s => s == null ? '–' : s < 60 ? 'under a minute' : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u.length > 48 ? u.slice(0, 46) + '…' : u}</a>`);
const initials = n => /^[\d\s()+.,-]+$/.test(n) ? '☎' : (n.match(/\p{L}|\d/gu) || ['?']).slice(0, 2).join('').toUpperCase();
const hourLabel = h => new Date(Date.UTC(2000, 0, 1, h)).toLocaleTimeString(undefined, { timeZone: 'UTC', hour: 'numeric' });
const SEASONS = ['Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer', 'Summer', 'Summer', 'Autumn', 'Autumn', 'Autumn', 'Winter'];
function lowerBound(M, t) { let lo = 0, hi = M.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (M[mid][T] < t) lo = mid + 1; else hi = mid; } return lo; }
window.MUSE_TOAST = m => toast(m);
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2400); }
function seeded(i) { const x = Math.sin(i * 9301 + 49297) * 233280; return x - Math.floor(x); }
const mondayOf = t => { const d = dateOf(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)) / 1000; };
const WEEK = 7 * 86400;
// Math.max(...big) throws once an array has ~100k items (11 years × 400+ people does): loop instead
const maxOf = (arr, start = -Infinity) => { let m = start; for (const v of arr) if (v > m) m = v; return m; };

/* Settings are saved by the local server inside the vault (survives private windows). */
const store = (() => {
  let data = {}, remote = false, timer = 0;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (remote) fetch('api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).catch(() => {});
      else try { localStorage.setItem('muse.settings', JSON.stringify(data)); } catch { /* storage unavailable */ }
    }, 300);
  };
  return {
    async load() {
      try { const r = await fetch('api/settings', { cache: 'no-store' }); if (r.ok) { data = (await r.json()) || {}; remote = true; return; } } catch { /* not served by muse.py */ }
      try { data = JSON.parse(localStorage.getItem('muse.settings')) || {}; } catch { data = {}; }
    },
    get(k, d) { return data[k] != null ? data[k] : d; },
    set(k, v) { if (v == null) delete data[k]; else data[k] = v; save(); },
    async flush() {
      clearTimeout(timer);
      if (remote) await fetch('api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      else try { localStorage.setItem('muse.settings', JSON.stringify(data)); } catch { /* storage unavailable */ }
      return remote;
    },
  };
})();

/* ------------------------------------------------------------------ scopes: one person, or everyone */
const scopes = {};
function derive(sc) {
  sc.photos = sc.MED.map((m, i) => i).filter(i => sc.MED[i].ty === 'photo');
  sc.audios = sc.MED.map((m, i) => i).filter(i => sc.MED[i].ty === 'audio');
  sc.songs = sc.LINKS.filter(l => l.k === 'song');
  sc.mediaByDay = {};
  sc.MED.forEach((m, i) => { (sc.mediaByDay[dayKey(m.t)] ||= []).push(i); });
  return sc;
}
function threadScope(k) {
  if (scopes['p' + k]) return scopes['p' + k];
  const t = TH[k];
  return scopes['p' + k] = derive({
    kind: 'thread', k, th: t, id: 'p' + k, cid: t.id || k, name: t.name, P: [t.name, ME], COLORS: [t.color, ME_COLOR],
    M: t.messages, MED: t.media, LINKS: t.links, PLACES: t.places, CALLS: t.calls, S: t.stats,
    CHAPS: t.chapters.filter(c => c.kind === 'chapter'), ALLCH: t.chapters, sources: t.sources,
  });
}
function allScope() {
  if (scopes.all) return scopes.all;
  const rows = [];
  TH.forEach((t, k) => t.messages.forEach((m, i) => rows.push([m[T], m[WHO] === 1 ? 0 : k + 1, m[TXT], m[KIND], m[ATT], m[5], m[SRC], m[LABEL], k, i])));
  rows.sort((a, b) => a[T] - b[T] || a[THR] - b[THR] || a[LOC] - b[LOC]);
  const idx = TH.map(t => new Int32Array(t.messages.length));
  rows.forEach((r, n) => { idx[r[THR]][r[LOC]] = n; });
  let MED = [];
  TH.forEach((t, k) => t.media.forEach((x, j) => MED.push({ ...x, s: x.s === 1 ? 0 : k + 1, m: idx[k][x.m], thr: k, lj: j })));
  const order = MED.map((_, i) => i).sort((a, b) => MED[a].t - MED[b].t);
  MED = order.map(o => MED[o]);
  const medMap = TH.map(() => []);
  MED.forEach((x, i) => { medMap[x.thr][x.lj] = i; });
  rows.forEach(r => { if (r[ATT] >= 0) r[ATT] = medMap[r[THR]][r[ATT]]; });
  const remap = (arr, k) => arr.map(x => ({ ...x, s: x.s === 1 ? 0 : k + 1, m: idx[k][x.m], thr: k, ...(x.a != null ? { a: medMap[k][x.a] } : {}) }));
  const byM = (a, b) => a.m - b.m;
  return scopes.all = derive({
    kind: 'all', k: -1, id: 'all', name: 'Everyone', P: [ME, ...TH.map(t => t.name)], COLORS: [ME_COLOR, ...TH.map(t => t.color)],
    M: rows, MED, medMap,
    LINKS: TH.flatMap((t, k) => remap(t.links, k)).sort(byM),
    PLACES: TH.flatMap((t, k) => remap(t.places, k)).sort(byM),
    CALLS: TH.flatMap((t, k) => t.calls.map(c => ({ ...c, m: idx[k][c.m], thr: k }))).sort(byM),
    S: D.everyone.stats, CHAPS: [], ALLCH: [], sources: [...new Set(TH.flatMap(t => t.sources))],
  });
}
const getScope = id => id === 'all' || !id ? allScope() : threadScope(+String(id).slice(1));
const msgCtx = (sc, i) => sc.kind === 'all' ? [threadScope(sc.M[i][THR]), sc.M[i][LOC]] : [sc, i];
const mediaCtx = (sc, i) => sc.kind === 'all' ? [threadScope(sc.MED[i].thr), sc.MED[i].lj] : [sc, i];
const colOf = (sc, s) => sc.COLORS[s] || 'var(--accent)';
const nameOf = (sc, s) => sc.P[s] ?? 'Someone';
const withWhom = (sc, x) => sc.kind === 'all' && x.thr != null ? TH[x.thr].name : sc.name;
const SOURCES = D.sources || ['whatsapp', 'sms'];
const SRC_LABEL = { whatsapp: 'WhatsApp', sms: 'SMS', imessage: 'iMessage', instagram: 'Instagram', messenger: 'Messenger' };
const SRC_SHORT = { whatsapp: 'WA', sms: 'SMS', imessage: 'iMsg', instagram: 'IG', messenger: 'FB' };
const srcBadges = sources => sources.map(s => `<span class="src-badge ${s}">${SRC_LABEL[s] || s}</span>`).join('');
const srcDots = sources => sources.map(s => `<span class="src-dot ${s}">${SRC_SHORT[s] || s}</span>`).join('');
const TOP_N = 12; // people shown up front; the rest are one click away

function chapterTitle(sc, c) {
  const saved = store.get(`chap.${sc.cid}.${c.num}`);
  if (saved) return saved;
  const a = new Date(c.start + 'Z'), b = new Date(c.end + 'Z');
  const sa = SEASONS[a.getUTCMonth()], sb = SEASONS[b.getUTCMonth()];
  const ya = a.getUTCFullYear(), yb = b.getUTCFullYear();
  if (sa === sb && (b - a) < 200 * 864e5) return `${sa} ${yb}`;
  return ya === yb ? `${sa} to ${sb} ${yb}` : `${sa} ${ya} to ${sb} ${yb}`;
}
const rangeLabel = c => `${fDate(isoT(c.start))} – ${fDate(isoT(c.end))}`;

let SC = null; // the scope on screen

/* ------------------------------------------------------------------ transcript */
function mediaInline(sc, i) {
  const m = sc.MED[i];
  const at = `data-sc="${sc.id}"`;
  if (m.ty === 'audio') return `<button class="chip" data-voice="${i}" ${at}>🎤 Voice note ${dur(m.dur)}</button>`;
  if (VISUAL.has(m.ty) && (m.th || m.ty === 'photo' || m.ty === 'sticker'))
    return `<img class="inline-th" src="${thumb(m)}" loading="lazy" alt="" data-media="${i}" ${at}>`;
  if (m.ty === 'video' || m.ty === 'gif') return `<button class="chip" data-media="${i}" ${at}>🎬 ${m.ty === 'gif' ? 'GIF' : 'Video'} ${dur(m.dur)}</button>`;
  return `<a class="chip" href="${src(m)}" download>📎 ${esc(m.f.replace(/^\d+-/, ''))}</a>`;
}
function transcript(sc, a, b, hl = -1) {
  let out = '', lastDay = '';
  const mixed = sc.sources && sc.sources.length > 1;
  const lo = Math.max(0, a), hi = Math.min(sc.M.length - 1, b);
  for (let i = lo; i <= hi; i++) {
    const m = sc.M[i], d = dayKey(m[T]);
    if (d !== lastDay) { out += `<div class="day">${fLong(m[T])}</div>`; lastDay = d; }
    if (mixed && i > 0 && sc.M[i - 1][SRC] !== m[SRC]) {
      // the conversation moved to another app: mark it when it sticks (a few messages, or after a pause)
      const next = sc.M.slice(i + 1, i + 3);
      if (m[T] - sc.M[i - 1][T] > 6 * 3600 || (next.length && next.every(x => x[SRC] === m[SRC]))) {
        const sn = SOURCES[m[SRC]] || 'whatsapp';
        out += `<div class="switch ${sn}"><span>continued on ${SRC_LABEL[sn]}</span></div>`;
      }
    }
    let body;
    if (m[KIND] === 'media') body = (m[TXT] ? linkify(m[TXT]) + '<br>' : '') + mediaInline(sc, m[ATT]);
    else if (m[KIND] === 'deleted' || m[KIND] === 'omitted' || m[KIND] === 'call') body = `<span class="sys">${esc(m[TXT])}</span>`;
    else body = linkify(m[TXT]);
    const who = m[LABEL] || nameOf(sc, m[WHO]);
    const sname = SOURCES[m[SRC]] || 'whatsapp';
    const also = Array.isArray(m[8]) ? m[8].map(x => SOURCES[x]).filter(Boolean) : [];
    const badge = mixed ? `<span class="src-dot ${sname}" title="${SRC_LABEL[sname]}${also.length ? ' + ' + also.map(x => SRC_LABEL[x]).join(' + ') + ' (same message, delivered twice)' : ''}">${SRC_SHORT[sname]}${also.map(x => '+' + SRC_SHORT[x]).join('')}</span>` : '';
    out += `<div class="row${i === hl ? ' hl' : ''}${mixed ? ' src-' + sname : ''}"${i === hl ? ' id="hl-row"' : ''}><span class="time">${fTime(m[T])}</span><span class="x"><span class="who" style="color:${colOf(sc, m[WHO])}">${esc(who)}</span>${badge}${body}</span></div>`;
  }
  return `<div class="transcript">${out}</div>`;
}
document.addEventListener('click', e => {
  const md = e.target.closest('[data-media]');
  if (md) {
    e.preventDefault();
    const sc = getScope(md.dataset.sc || SC.id);
    const list = md.dataset.list ? JSON.parse(md.dataset.list) : [+md.dataset.media];
    openLightbox(sc, list, list.indexOf(+md.dataset.media));
    return;
  }
  const vc = e.target.closest('[data-voice]');
  if (vc) { e.preventDefault(); Player.toggle(getScope(vc.dataset.sc || SC.id), +vc.dataset.voice); return; }
  const cx = e.target.closest('[data-context]');
  if (cx) { e.preventDefault(); openContext(getScope(cx.dataset.sc || SC.id), +cx.dataset.context); }
});

/* ------------------------------------------------------------------ audio player (shared) */
const Player = (() => {
  const audio = new Audio();
  const canOpus = audio.canPlayType('audio/ogg; codecs=opus') !== '';
  let cur = '';
  const listeners = new Set();
  const emit = () => listeners.forEach(f => f(cur, audio));
  ['timeupdate', 'pause', 'play'].forEach(ev => audio.addEventListener(ev, emit));
  audio.addEventListener('ended', () => { const c = cur; cur = ''; emit(); listeners.forEach(f => f.ended && f.ended(c)); });
  audio.addEventListener('error', () => { if (cur) toast('This voice note can’t play in this browser. Try Chrome, or install ffmpeg and rebuild.'); });
  const url = (sc, i) => { const m = sc.MED[i]; return (m.alt && (!canOpus || !/\.(opus|ogg|m4a|mp3|aac|wav)$/i.test(m.f))) ? encPath(m.alt) : src(m); };
  return {
    audio, url, on(f) { listeners.add(f); }, current: () => cur,
    play(sc, i) { const key = sc.id + ':' + i; if (cur !== key) { audio.src = url(sc, i); cur = key; } audio.play().catch(() => {}); emit(); },
    toggle(sc, i) { if (cur === sc.id + ':' + i && !audio.paused) audio.pause(); else this.play(sc, i); },
    stop() { audio.pause(); cur = ''; emit(); },
  };
})();

/* ------------------------------------------------------------------ lightbox */
const LB = { sc: null, list: [], pos: 0 };
const lb = $('#lightbox');
function openLightbox(sc, list, pos = 0) {
  Object.assign(LB, { sc, list, pos: Math.max(0, pos) });
  lb.classList.remove('no-media'); lb.classList.add('on'); lb.setAttribute('aria-hidden', 'false');
  renderLightbox();
}
function renderLightbox() {
  const { sc } = LB, i = LB.list[LB.pos], m = sc.MED[i];
  const stage = $('#lb-stage');
  if (m.np) stage.innerHTML = `<div class="np-note">${m.th ? `<img src="${thumb(m)}" alt="">` : ''}<p>${m.ty === 'video' ? '🎬 This video' : m.ty === 'audio' ? '🎤 This voice note' : '📎 This file'} stays on your Mac.</p></div>`;
  else if (m.ty === 'photo' || m.ty === 'sticker') stage.innerHTML = `<img src="${fullSrc(m)}" alt="">`;
  else if (m.ty === 'gif') stage.innerHTML = `<video src="${src(m)}" autoplay muted loop playsinline></video>`;
  else if (m.ty === 'video') stage.innerHTML = `<video src="${src(m)}" ${m.th ? `poster="${thumb(m)}"` : ''} controls autoplay playsinline></video>`;
  else if (m.ty === 'audio') stage.innerHTML = `<audio src="${Player.url(sc, i)}" controls autoplay></audio>`;
  else stage.innerHTML = `<a class="btn" href="${src(m)}" download>Download ${esc(m.f)}</a>`;
  $('.lb-prev', lb).style.visibility = LB.pos > 0 ? 'visible' : 'hidden';
  $('.lb-next', lb).style.visibility = LB.pos < LB.list.length - 1 ? 'visible' : 'hidden';
  const [tsc, li] = mediaCtx(sc, i), tm = tsc.MED[li];
  $('#lb-side').innerHTML = `
    <div class="kicker">${LB.list.length > 1 ? `${LB.pos + 1} of ${num(LB.list.length)}` : esc(m.ty)} · with ${esc(tsc.name)}</div>
    <h3 style="margin:4px 0 2px">${fLong(m.t)}</h3>
    <p class="faint" style="margin:0 0 14px">${fTime(m.t)} · sent by <b style="color:${colOf(sc, m.s)}">${esc(nameOf(sc, m.s))}</b></p>
    ${transcript(tsc, tm.m - 8, tm.m + 8, tm.m)}
    <p><button class="btn ghost" data-context="${tm.m}" data-sc="${tsc.id}">Read more around this</button></p>`;
  $('#hl-row', lb)?.scrollIntoView({ block: 'center' });
}
function openContext(sc, i) { Reader.open(sc, i); }
function openContextOld(sc, i) {
  const [tsc, li] = msgCtx(sc, i);
  lb.classList.add('on', 'no-media'); lb.setAttribute('aria-hidden', 'false');
  $('#lb-stage').innerHTML = '';
  $('#lb-side').innerHTML = `<div class="kicker">Conversation with ${esc(tsc.name)}</div><h3 style="margin:4px 0 14px">${fLong(tsc.M[li][T])}</h3>${transcript(tsc, li - 25, li + 25, li)}`;
  $('#hl-row', lb)?.scrollIntoView({ block: 'center' });
}
function closeLightbox() { lb.classList.remove('on'); lb.setAttribute('aria-hidden', 'true'); $('#lb-stage').innerHTML = ''; }
$('[data-close]', lb).onclick = closeLightbox;
lb.addEventListener('click', e => { if (e.target === lb || e.target.id === 'lb-stage') closeLightbox(); });
$('.lb-prev', lb).onclick = () => { if (LB.pos > 0) { LB.pos--; renderLightbox(); } };
$('.lb-next', lb).onclick = () => { if (LB.pos < LB.list.length - 1) { LB.pos++; renderLightbox(); } };
let touchX = null;
$('#lb-stage').addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
$('#lb-stage').addEventListener('touchend', e => { if (touchX == null) return; const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 50) $(dx < 0 ? '.lb-next' : '.lb-prev', lb).click(); touchX = null; });

/* ------------------------------------------------------------------ drawer (a span of time with one person) */
const drawer = $('#drawer');
let drawerBack = null; // set when the panel was opened from another panel (e.g. Read from Clean up)
function openDrawer(html, back = null) {
  drawerBack = back;
  $('#drawer-body').innerHTML = (back ? '<button class="btn back-btn" data-back>← Back to Clean up</button>' : '') + html;
  drawer.classList.add('on'); drawer.setAttribute('aria-hidden', 'false'); $('.drawer-panel').scrollTop = 0;
}
// closing goes back one step when there is one (✕, Esc, clicking outside, ← Back); force=true really closes
function closeDrawer(force = false) {
  if (!force && drawerBack) { const go = drawerBack; drawerBack = null; go(); return; }
  drawerBack = null;
  drawer.classList.remove('on'); drawer.setAttribute('aria-hidden', 'true');
}
$$('[data-close]', drawer).forEach(b => { b.onclick = () => closeDrawer(); });
drawer.addEventListener('click', e => { if (e.target.closest('[data-back]')) closeDrawer(); });

function openRange(sc, a, b, title, kicker = '', readOpen = false, back = null) {
  if (a > b) { toast('No messages in this period'); return; }
  const per = sc.P.map(() => 0), vis = [], voices = [], calls = [];
  for (let i = a; i <= b; i++) {
    const m = sc.M[i]; per[m[WHO]]++;
    if (m[ATT] >= 0) { const x = sc.MED[m[ATT]]; if (x.ty === 'audio') voices.push(m[ATT]); else if (VISUAL.has(x.ty)) vis.push(m[ATT]); }
    if (m[KIND] === 'call') calls.push(i);
  }
  const lk = sc.LINKS.filter(l => l.m >= a && l.m <= b);
  const total = b - a + 1, list = JSON.stringify(vis), at = `data-sc="${sc.id}"`;
  const grid = vis.slice(0, 120).map(i => {
    const x = sc.MED[i];
    return `<div class="t" data-media="${i}" ${at} data-list='${list}'>${x.th || x.ty === 'photo' || x.ty === 'sticker' ? `<img src="${thumb(x)}" loading="lazy" alt="">` : `<video src="${src(x)}#t=0.3" preload="metadata" muted playsinline></video>`}${x.ty === 'video' ? `<span class="play-badge">▶ ${dur(x.dur)}</span>` : x.ty === 'gif' ? '<span class="play-badge">GIF</span>' : ''}</div>`;
  }).join('');
  const linkRows = lk.slice(0, 40).map(l => `<div class="song-row card" style="margin-bottom:6px">
      <div class="art" ${l.img ? `style="background-image:url('${esc(l.img)}')"` : ''}>${l.img ? '' : linkIcon(l.k)}</div>
      <div><b>${esc(l.title || l.name || prettyUrl(l.u))}</b><small class="faint">${esc(l.by || kindLabel(l.k))} · ${esc(nameOf(sc, l.s))}</small></div>
      <a class="chip" href="${esc(l.u)}" target="_blank" rel="noopener">Open ↗</a></div>`).join('');
  const shown = per.map((c, s) => [c, s]).filter(([c]) => c > 0);
  openDrawer(`
    <div class="kicker">${esc(kicker)}</div>
    <h2>${esc(title)}</h2>
    <p class="muted" style="margin:0 0 12px">${num(total)} messages${vis.length ? ` · ${num(vis.length)} photos & videos` : ''}${voices.length ? ` · ${voices.length} voice notes` : ''}${lk.length ? ` · ${lk.length} links` : ''}</p>
    <div class="split">${shown.map(([c, s]) => `<i style="width:${c / total * 100}%;background:${colOf(sc, s)}"></i>`).join('')}</div>
    <div class="legend" style="margin-top:8px">${shown.map(([c, s]) => `<span><i style="background:${colOf(sc, s)}"></i>${esc(nameOf(sc, s))} ${num(c)}</span>`).join('')}</div>
    ${vis.length ? `<h4>Photos & videos${vis.length > 120 ? ` (first 120 of ${vis.length})` : ''}</h4><div class="thumbgrid">${grid}</div>` : ''}
    ${voices.length ? `<h4>Voice notes</h4><div class="chips">${voices.map(i => `<button class="chip" data-voice="${i}" ${at} style="border-color:${colOf(sc, sc.MED[i].s)}">🎤 ${esc(nameOf(sc, sc.MED[i].s))} · ${fDate(sc.MED[i].t)} ${dur(sc.MED[i].dur)}</button>`).join('')}</div>` : ''}
    ${lk.length ? `<h4>Shared links</h4>${linkRows}${lk.length > 40 ? `<p class="faint">+ ${lk.length - 40} more</p>` : ''}` : ''}
    ${calls.length ? `<h4>Calls</h4><div class="chips">${calls.map(i => `<button class="chip" data-context="${i}" ${at}>📞 ${esc(sc.M[i][TXT])} · ${fDate(sc.M[i][T])}</button>`).join('')}</div>` : ''}
    <h4>The conversation</h4>
    ${readOpen ? reviewBar(sc) : ''}
    <details class="read" ${total <= 60 || readOpen ? 'open' : ''}><summary>Read all ${num(total)} messages</summary><div class="tx-slot"></div></details>`, back);
  const det = $('details.read', drawer), slot = $('.tx-slot', drawer);
  const fill = () => { if (!slot.dataset.done) { slot.innerHTML = transcript(sc, a, Math.min(b, a + 2999)) + (total > 3000 ? '<p class="faint">Showing the first 3,000 messages.</p>' : ''); slot.dataset.done = 1; } };
  if (det.open) fill();
  det.addEventListener('toggle', fill);
}
const openDay = (sc, key) => openRange(sc, lowerBound(sc.M, dayT(key)), lowerBound(sc.M, dayT(key) + 86400) - 1, fLong(dayT(key)), `A day with ${sc.name}`);

/* ------------------------------------------------------------------ links helpers */
function prettyUrl(u) { try { const x = new URL(u); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname.slice(0, 24) : ''); } catch { return u; } }
const KIND_LABEL = { song: 'Song', spotify: 'Spotify', youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', place: 'Place', stay: 'Stay', ride: 'Ride', watch: 'Watch', web: 'Link' };
const KIND_ICON = { song: '♫', spotify: '♫', youtube: '▶', tiktok: '♪', instagram: '◎', place: '📍', stay: '🏡', ride: '🚗', watch: '🎬', web: '🔗' };
const kindLabel = k => KIND_LABEL[k] || 'Link';
const linkIcon = k => KIND_ICON[k] || '🔗';

/* ------------------------------------------------------------------ people bar + router */
function peopleBar() {
  const total = TH.reduce((a, t) => a + t.messages.length, 0);
  const item = (t, k) => `<a class="side-item" data-scope="p${k}" href="#p${k}/timeline" data-q="${esc(t.name.toLowerCase())}">
      <span class="avatar sm" style="background:${t.color}">${esc(initials(t.name))}</span>
      <span class="si-name">${esc(t.name)}</span><span class="si-n">${num(t.messages.length)}</span></a>`;
  $('#people').innerHTML = `<a class="side-item everyone" data-scope="all" href="#all/timeline" data-q="everyone">
      <span class="avatar sm all">${TH.slice(0, 3).map(t => `<i style="background:${t.color}"></i>`).join('')}</span>
      <span class="si-name">Everyone</span><span class="si-n">${num(total)}</span></a>
    <div class="side-label">${TH.length} ${TH.length === 1 ? 'person' : 'people'}</div>` + TH.map(item).join('');
  $('#people').onclick = e => {
    const a = e.target.closest('[data-scope]');
    if (!a) return;
    e.preventDefault();
    document.body.classList.remove('side-open');
    location.hash = `${a.dataset.scope}/${current.view || 'timeline'}`;
  };
  $('#side-q').oninput = e => {
    const v = e.target.value.trim().toLowerCase().replace(/[()\s-]/g, '');
    $$('#people .side-item').forEach(r => { r.hidden = v && !r.dataset.q.replace(/[()\s-]/g, '').includes(v); });
  };
  const nm = typeof openSuggestions === 'function' ? openSuggestions().length : 0;
  $('#tool-matches').hidden = !nm;
  $('#tool-matches-n').textContent = nm || '';
}
function openPeoplePicker() {
  const row = (t, k) => `<button class="person-row" data-k="${k}" data-q="${esc(t.name.toLowerCase())}"><span class="avatar" style="background:${t.color}">${esc(initials(t.name))}</span><span class="pr-name"><b>${esc(t.name)}</b><small>${fDate(t.messages[0][T])} – ${fDate(t.messages.at(-1)[T])}</small></span><span class="pr-src">${srcDots(t.sources)}</span><span class="pr-n">${num(t.messages.length)}</span></button>`;
  openDrawer(`<div class="kicker">People</div><h2>Everyone in Muse</h2><p class="muted" style="margin:0 0 12px">${TH.length} conversations, most messages first. <a href="#" data-cleanup>Clean up…</a></p>
    <input class="search" id="pick-q" placeholder="Search by name or number…" autocomplete="off">
    <div class="person-list" id="pick-list">${TH.map(row).join('')}</div>`);
  const q = $('#pick-q'), list = $('#pick-list');
  q.focus();
  q.oninput = () => { const v = q.value.trim().toLowerCase().replace(/[()\s-]/g, ''); $$('.person-row', list).forEach(r => { r.hidden = v && !r.dataset.q.replace(/[()\s-]/g, '').includes(v); }); };
  list.onclick = e => { const r = e.target.closest('[data-k]'); if (r) { closeDrawer(true); goScope('p' + r.dataset.k, current.view || 'timeline'); } };
}
const views = {};
const current = { scope: null, view: null };
function bind(sc) {
  SC = sc;
  current.scope = sc.id;
  const root = document.documentElement.style;
  root.setProperty('--a', sc.kind === 'all' ? 'var(--accent-a)' : sc.COLORS[0]);
  root.setProperty('--b', ME_COLOR);
  Object.values(views).forEach(v => { v.done = false; v.teardown && v.teardown(); });
  $$('.view').forEach(v => { v.innerHTML = ''; });
  $$('#people .side-item').forEach(a => a.classList.toggle('on', a.dataset.scope === sc.id));
  $('#people .side-item.on')?.scrollIntoView({ block: 'nearest' });
  $('#scope-title').innerHTML = sc.kind === 'all'
    ? `<span class="avatar sm all">${TH.slice(0, 3).map(t => `<i style="background:${t.color}"></i>`).join('')}</span><span>Everyone</span>`
    : `<span class="avatar sm" style="background:${sc.COLORS[0]}">${esc(initials(sc.name))}</span><span>${esc(sc.name)}</span>`;
  document.title = sc.kind === 'all' ? 'Muse' : `${sc.name} · Muse`;
  Player.stop(); closeDrawer(true); closeLightbox();
}
function route() {
  const [sid, v] = (location.hash.slice(1) || 'all/timeline').split('/');
  const view = views[v] ? v : 'timeline';
  const sc = getScope(/^p\d+$/.test(sid) && TH[+sid.slice(1)] ? sid : 'all');
  if (sc.id !== current.scope) bind(sc);
  if (current.view && current.view !== view && views[current.view].leave) views[current.view].leave();
  $$('.view').forEach(x => x.classList.toggle('on', x.id === 'view-' + view));
  $$('#tabs a').forEach(a => { a.classList.toggle('on', a.dataset.view === view); a.href = `#${sc.id}/${a.dataset.view}`; });
  if (!views[view].done) { views[view].init($('#view-' + view)); views[view].done = true; }
  views[view].shown && views[view].shown();
  current.view = view;
  local.set('last', `#${sc.id}/${view}`);
}
window.addEventListener('hashchange', () => { if (current.view) route(); });
const goScope = (id, view = 'timeline') => { location.hash = `${id}/${view}`; scrollTo(0, 0); };
document.addEventListener('keydown', e => {
  if (Story.on) return Story.key(e);
  if (Sheet.on) { if (e.key === 'Escape') Sheet.close(); return; }
  if (!lb.classList.contains('on') && Reader.on) { if (e.key === 'Escape') Reader.close(); return; }
  if (Search.on) { if (e.key === 'Escape') Search.close(); return; }
  if ((e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) || (e.key === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); Search.open({ k: SC && SC.kind === 'thread' ? SC.k : -1 }); return; }
  if (lb.classList.contains('on')) {
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') $('.lb-prev', lb).click();
    if (e.key === 'ArrowRight') $('.lb-next', lb).click();
    return;
  }
  if (e.key === 'Escape') closeDrawer();
});

/* ------------------------------------------------------------------ clean up: remove whole conversations */
/* Changes show up instantly on this page; Muse saves them and rebuilds quietly in the background. */
async function applyAndRebuild(msg, goHash, after) {
  let saved = false;
  try { saved = await store.flush(); } catch { /* offline */ }
  applyRenames(); applyExclusions(); peopleBar();
  Object.keys(scopes).forEach(k => delete scopes[k]); current.scope = null;
  closeDrawer(true);
  if (goHash && location.hash !== '#' + goHash) location.hash = goHash; else route();
  toast(msg);
  if (after) after();
  if (!saved) return;
  try {
    const r = await fetch('api/rebuild?bg=1', { method: 'POST' });
    if (r.status === 202 || r.ok) watchRebuild();
  } catch { /* the next open applies it */ }
}
let watching = 0;
let reloadWhenSaved = null; // { goto: conversation key } after a merge or split
function watchRebuild() {
  const pill = $('#bg-pill');
  pill.className = 'bg-pill on';
  pill.innerHTML = '<span class="spin-dot"></span> Saving in the background…';
  clearTimeout(watching);
  const poll = async () => {
    try {
      const st = await (await fetch('api/status', { cache: 'no-store' })).json();
      if (st.running) { watching = setTimeout(poll, 1500); return; }
      if (!st.error && reloadWhenSaved) {
        try { sessionStorage.setItem('muse.goto', JSON.stringify(reloadWhenSaved)); } catch { /* no storage */ }
        location.hash = 'all/timeline'; location.reload(); return;
      }
      pill.innerHTML = st.error ? `⚠ Couldn’t save: ${esc(st.error)}` : '✓ All changes saved <button class="chip" id="bg-refresh">Refresh totals</button>';
      $('#bg-refresh')?.addEventListener('click', () => location.reload());
      watching = setTimeout(() => { pill.className = 'bg-pill'; }, 12000);
    } catch { pill.className = 'bg-pill'; }
  };
  watching = setTimeout(poll, 800);
}
function applyRenames() {
  const rn = store.get('rename', {});
  D.threads.forEach(t => {
    if (t._orig == null) t._orig = t.name;
    const r = (t.convos || []).map(c => rn[c.key]).find(Boolean);
    t.name = r || t._orig;
  });
}
// the whole conversation in the side panel, with Keep / Rename / Remove right above it
let reviewing = null; // { sc, back } for the conversation open in the reading panel
function readAll(sc, back = null) {
  reviewing = { sc, back };
  openRange(sc, 0, sc.M.length - 1, sc.name, `Reviewing · ${num(sc.M.length)} messages`, true, back);
}
function reviewBar(sc) {
  const prot = (sc.th?.convos || []).some(c => c.protected);
  return `<div class="review-bar"><span class="muted">Decide after reading:</span>
    <button class="chip" data-review="keep">👍 Keep</button>
    <button class="chip" data-review="rename">✏️ Rename</button>
    ${prot ? '<span class="chip">🔒 Protected</span>' : '<button class="chip danger-chip" data-review="remove">🗑 Remove</button>'}</div>`;
}
document.addEventListener('click', e => {
  const r = e.target.closest('[data-review]');
  if (!r || !reviewing) return;
  const { sc, back } = reviewing;
  if (r.dataset.review === 'keep') { toast(`Keeping ${sc.name}`); closeDrawer(); }
  if (r.dataset.review === 'rename') renamePerson(sc, back);
  if (r.dataset.review === 'remove') removePerson(sc, back);
});
const threadOfConvo = key => TH.findIndex(t => (t.convos || []).some(c => c.key === key));
function renamePerson(sc, back = null) {
  const t = sc.th || TH[sc.k];
  const v = prompt(`New name for “${t.name}”:`, t.name);
  if (v == null || !v.trim() || v.trim() === t.name) return;
  const rn = { ...store.get('rename', {}) };
  (t.convos || []).forEach(c => { rn[c.key] = v.trim(); });
  store.set('rename', rn);
  if (back) applyAndRebuild(`Renamed to ${v.trim()}`, null, back);
  else applyAndRebuild(`Renamed to ${v.trim()}`, null, () => { const k = TH.indexOf(t); if (k >= 0) goScope('p' + k); });
}
function removePerson(sc, back = null) {
  const t = sc.th || TH[sc.k];
  const keys = (t.convos || []).filter(c => !c.protected).map(c => c.key);
  if (!keys.length) { toast(`${t.name} is protected and can’t be removed.`); return; }
  if (!confirm(`Remove ${t.name} from Muse?\n\nTheir messages and photos disappear from Muse. Your original exports stay in the vault, and you can restore them from Clean up.`)) return;
  store.set('excluded', [...new Set([...store.get('excluded', []), ...keys])]);
  if (back) applyAndRebuild(`Removed ${t.name}`, null, back);
  else applyAndRebuild(`Removed ${t.name}`, 'all/timeline');
}
/* ------------------------------------------------------------------ menus, appearance, sidebar */
function openMenu(anchorEl, items) {
  const pop = $('#menu-pop');
  const list = items.filter(Boolean);
  pop.innerHTML = list.map(([label, , cls], i) => `<button class="menu-item ${cls || ''}" data-i="${i}">${esc(label)}</button>`).join('');
  pop.hidden = false;
  const r = anchorEl.getBoundingClientRect(), w = Math.max(220, pop.offsetWidth);
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
  pop.style.top = Math.min(innerHeight - pop.offsetHeight - 8, r.bottom + 6) + 'px';
  pop.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; pop.hidden = true; list[+b.dataset.i][1](); };
  setTimeout(() => document.addEventListener('click', function off(e) { if (!pop.contains(e.target)) { pop.hidden = true; document.removeEventListener('click', off); } }), 0);
}
const STYLES = [['night', 'Night', 'Dark, rounded tiles (default)'], ['journal', 'Journal', 'Warm paper, elegant serif'], ['soft', 'Soft', 'Rounded and pastel']];
function setStyle(name, save = true) {
  document.documentElement.dataset.style = name;
  try { localStorage.setItem('muse.look', name); } catch { /* storage unavailable */ }
  if (save) { store.set('style', name); }
  Aurora.update();
  if (current.view) { Object.values(views).forEach(v => { v.done = false; v.teardown && v.teardown(); }); $$('.view').forEach(v => { v.innerHTML = ''; }); route(); }
}
$('#tool-style').onclick = e => openMenu(e.currentTarget, [
  ...STYLES.map(([k, label, hint]) => [`${document.documentElement.dataset.style === k ? '● ' : '○ '}${label} · ${hint}`, () => setStyle(k)]),
  ...Aurora.menu(), ...Cover.menu(),
  ...TEXT_SIZES.map(([k, label]) => [`${local.get('textSize', 'm') === k ? '● ' : '○ '}Text size: ${label}`, () => { local.set('textSize', k); applyTextSize(); }]),
]);
$('#menu-btn').onclick = () => document.body.classList.toggle('side-open');
$('#side-close').onclick = () => document.body.classList.remove('side-open');
$('#side-scrim').onclick = () => document.body.classList.remove('side-open');

/* ------------------------------------------------------------------ same person, different apps */
function threadByKey(key) { return D.threads.find(t => (t.convos || []).some(c => c.key === key)); }
function openSuggestions(only) {
  const no = new Set(store.get('not_same', []));
  const linked = store.get('link', {});
  return (D.suggestions || []).filter(s => {
    const ta = threadByKey(s.a), tb = threadByKey(s.b);
    if (!ta || !tb || ta === tb || !TH.includes(ta) || !TH.includes(tb)) return false;
    if (no.has([s.a, s.b].sort().join('|')) || linked[s.a] || linked[s.b]) return false;
    return !only || ta === only || tb === only;
  });
}
function mergeThreads(from, into, msg) {
  // link every conversation of `from` to `into`; undo any earlier split of them
  const link = { ...store.get('link', {}) };
  const unlink = new Set(store.get('unlink', []));
  (from.convos || []).forEach(c => { link[c.key] = into.id; unlink.delete(c.key); });
  store.set('link', link); store.set('unlink', [...unlink]);
  reloadWhenSaved = { key: into.id, msg };
  applyAndRebuild(`Merging ${from.name} into ${into.name}…`);
}
function personCard(t, extra = '') {
  const first = t.messages[0], last = t.messages.at(-1);
  const sample = t.messages.filter(m => m[KIND] === 'text' && m[TXT]).slice(-3);
  return `<div class="match-side">
    <div style="display:flex;gap:10px;align-items:center"><span class="avatar" style="background:${t.color}">${esc(initials(t.name))}</span>
      <div style="min-width:0"><b>${esc(t.name)}</b><div class="faint" style="font-size:12px">${num(t.messages.length)} messages · ${fDate(first[T])} – ${fDate(last[T])}</div></div></div>
    <div style="margin:8px 0">${srcBadges(t.sources)}${(t.convos || []).filter(c => c.handle && c.source === 'instagram' && !c.solo).map(c => `<span class="faint" style="font-size:12px">@${esc(c.handle)} </span>`).join('')}</div>
    <div class="match-sample">${sample.map(m => `<div><b style="color:${m[WHO] ? ME_COLOR : t.color}">${esc(m[WHO] ? ME : (m[LABEL] || t.name))}:</b> ${esc(m[TXT].slice(0, 90))}</div>`).join('') || '<span class="faint">No text messages</span>'}</div>${extra}</div>`;
}
function openMatches(onlyId) {
  const only = onlyId ? threadByKey(onlyId) : null;
  const list = openSuggestions(only);
  openDrawer(`<div class="kicker">Same person, different apps?</div><h2>Possible matches</h2>
    <p class="muted" style="margin:0 0 14px">Muse found conversations that might be the same person on different apps. <b>Merge</b> puts them into one timeline, with every message labelled by app. <b>Not the same</b> stops the suggestion. You can split a merge again later.</p>
    <div id="match-list">${list.map((s, i) => {
      const ta = threadByKey(s.a), tb = threadByKey(s.b);
      const into = ta.messages.length >= tb.messages.length ? ta : tb, from = into === ta ? tb : ta;
      return `<div class="card match" data-i="${i}">
        <div class="match-head"><span class="match-score" title="How sure Muse is">${Math.round(s.score * 100)}%</span>${s.reasons.map(r => `<span class="chip">${esc(r)}</span>`).join('')}</div>
        <div class="match-pair">${personCard(ta)}<div class="match-eq">＝?</div>${personCard(tb)}</div>
        <div class="match-actions"><button class="btn" data-no="${i}">Not the same</button><button class="btn primary" data-yes="${i}">Merge into ${esc(into.name)}</button></div>
      </div>`;
    }).join('') || '<p class="empty">No suggestions right now. Use “🔗 Merge with…” on a person’s page to merge anyone by hand.</p>'}</div>`);
  $('#match-list').onclick = e => {
    const y = e.target.closest('[data-yes]'), n = e.target.closest('[data-no]');
    if (!y && !n) return;
    const s = list[+(y || n).dataset[y ? 'yes' : 'no']];
    const ta = threadByKey(s.a), tb = threadByKey(s.b);
    if (n) {
      store.set('not_same', [...new Set([...store.get('not_same', []), [s.a, s.b].sort().join('|')])]);
      store.flush().catch(() => {});
      n.closest('.match').remove();
      toast('Got it, they stay separate.');
      return;
    }
    const into = ta.messages.length >= tb.messages.length ? ta : tb, from = into === ta ? tb : ta;
    mergeThreads(from, into, `Merged ${from.name} into ${into.name}`);
  };
}
function openMergePicker(sc) {
  const me = sc.th;
  const others = TH.filter(t => t !== me && !t.group);
  const row = t => `<button class="person-row" data-k="${esc(t.id)}" data-q="${esc(t.name.toLowerCase())}"><span class="avatar" style="background:${t.color}">${esc(initials(t.name))}</span><span class="pr-name"><b>${esc(t.name)}</b><small>${fDate(t.messages[0][T])} – ${fDate(t.messages.at(-1)[T])}</small></span><span class="pr-src">${srcDots(t.sources)}</span><span class="pr-n">${num(t.messages.length)}</span></button>`;
  const sugg = openSuggestions(me).map(s => threadByKey(s.a) === me ? threadByKey(s.b) : threadByKey(s.a));
  openDrawer(`<div class="kicker">Merge</div><h2>Merge ${esc(me.name)} with…</h2>
    <p class="muted" style="margin:0 0 12px">Pick the same person from another app. Their messages join into one timeline, sorted by time and labelled by app.</p>
    ${sugg.length ? `<h4>Suggested</h4><div class="person-list">${sugg.map(row).join('')}</div><h4>Everyone</h4>` : ''}
    <input class="search" id="mp-q" placeholder="Search people…" autocomplete="off">
    <div class="person-list" id="mp-list">${others.map(row).join('')}</div>`);
  $('#mp-q').oninput = e => { const v = e.target.value.trim().toLowerCase(); $$('#mp-list .person-row').forEach(r => { r.hidden = v && !r.dataset.q.includes(v); }); };
  $('#drawer-body').onclick = e => {
    const r = e.target.closest('[data-k]');
    if (!r) return;
    const other = threadByKey(r.dataset.k);
    if (!other || !confirm(`Merge “${me.name}” and “${other.name}” into one person?\n\nYou can split them again later.`)) return;
    const into = other.messages.length >= me.messages.length ? other : me, from = into === other ? me : other;
    mergeThreads(from, into, `Merged ${from.name} into ${into.name}`);
  };
}
function openSplit(sc) {
  const t = sc.th;
  openDrawer(`<div class="kicker">Split</div><h2>Split ${esc(t.name)}</h2>
    <p class="muted" style="margin:0 0 12px">These conversations were joined into one person. Separate any that belong to someone else; it becomes its own lane and won’t be merged automatically again.</p>
    <div class="person-list">${(t.convos || []).map(c => `<div class="person-row"><span>${srcDots([c.source])}</span><span class="pr-name"><b>${esc(c.name)}</b><small>${c.handle && c.source === 'instagram' ? '@' + esc(c.handle) + ' · ' : ''}${c.a ? `${fDate(c.a)} – ${fDate(c.b)}` : ''}</small></span><span class="pr-n">${num(c.n)}</span><button class="chip" data-split="${esc(c.key)}">Separate</button></div>`).join('')}</div>`);
  $('#drawer-body').onclick = e => {
    const b = e.target.closest('[data-split]');
    if (!b) return;
    const key = b.dataset.split;
    const link = { ...store.get('link', {}) };
    delete link[key];
    Object.keys(link).forEach(k => { if (link[k] === key) delete link[k]; });
    store.set('link', link);
    store.set('unlink', [...new Set([...store.get('unlink', []), key])]);
    const keep = (t.convos || []).find(c => c.key !== key);
    reloadWhenSaved = { key: keep ? keep.key : key, msg: 'Split done' };
    applyAndRebuild('Splitting…');
  };
}
document.addEventListener('click', e => { const m = e.target.closest('[data-matches]'); if (m) { e.preventDefault(); openMatches(m.dataset.matches || null); } });

function allConvos() {
  const out = [];
  D.threads.forEach(t => (t.convos || []).forEach(c => out.push({ ...c, person: t.name, merged: t.convos.length > 1 })));
  return out;
}
function openCleanup(preset = {}) {
  const ex = new Set(store.get('excluded', []));
  const built = new Set(D.excluded || []);
  const live = allConvos();
  const removedMeta = new Map((D.removed || []).map(c => [c.key, c]));
  live.forEach(c => removedMeta.set(c.key, removedMeta.get(c.key) || c));
  const state = { src: preset.src || 'all', sort: preset.sort || 'small', q: preset.q || '', max: preset.max || '',
    picked: new Set((preset.picked || []).filter(k => !ex.has(k))), shown: [] };
  const snapshot = () => ({ src: state.src, q: state.q, max: state.max, sort: state.sort, picked: [...state.picked], scroll: $('.drawer-panel').scrollTop });
  const counts = {};
  live.forEach(c => { if (!ex.has(c.key)) counts[c.source] = (counts[c.source] || 0) + 1; });
  openDrawer(`<div class="kicker">Clean up</div><h2>Remove conversations</h2>
    <p class="muted" style="margin:0 0 14px">Tick conversations to leave out of Muse: spam, one-off numbers, old group chats. Their photos go too. Your original exports stay untouched in the vault, so you can restore anything later.</p>
    <div class="chips" id="cu-src"><button class="chip" data-src="all">All</button>${SOURCES.filter(s => counts[s]).map(s => `<button class="chip" data-src="${s}">${SRC_LABEL[s]} · ${counts[s]}</button>`).join('')}</div>
    <div style="display:flex;gap:8px;margin:10px 0 12px;flex-wrap:wrap"><input class="search" id="cu-q" placeholder="Search…" autocomplete="off" style="flex:1;min-width:180px;margin:0">
      <label class="chip cu-max" title="Only show conversations with fewer than this many messages">fewer than <input type="number" id="cu-max" min="1" placeholder="any" value="${esc(state.max)}"> msgs</label>
      <select class="chip" id="cu-sort"><option value="small">Fewest messages first</option><option value="old">Oldest last message first</option><option value="big">Most messages first</option><option value="name">By name</option></select></div>
    <details class="keep-only" id="keep-ig-box"><summary>Keep only these Instagram accounts… <span class="faint">(Instagram DMs)</span></summary>
      <p class="muted" style="margin:8px 0">Paste usernames or profile links. Every other Instagram DM is removed, including group chats. Chats with deleted accounts (“Instagram User”) are kept, each on its own. Protected people (🔒) aren’t touched.</p>
      <textarea class="search" id="keep-ig" rows="3" placeholder="username1; @username2; https://www.instagram.com/…"></textarea>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="muted" id="keep-ig-preview"></span><button class="btn danger" id="keep-ig-go" disabled>Apply</button></div>
    </details>
    <details class="keep-only"><summary>Keep only these phone numbers… <span class="faint">(SMS + iMessage)</span></summary>
      <p class="muted" style="margin:8px 0">Paste the numbers to keep. Every other SMS and iMessage conversation is removed, including group chats. WhatsApp, Instagram and protected people (🔒) aren't touched.</p>
      <textarea class="search" id="keep-nums" rows="3" placeholder="(646) 555-0100; +1 (732) 555-0199; …"></textarea>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="muted" id="keep-preview"></span><button class="btn danger" id="keep-go" disabled>Apply</button></div>
    </details>
    <div style="display:flex;justify-content:flex-end;margin:-4px 0 8px"><button class="btn" id="cu-selall">Select all shown</button></div>
    <div class="person-list" id="cu-list"></div>
    <div class="cu-bar" id="cu-bar"></div>
    <div id="cu-removed"></div>`);
  const render = () => {
    $$('#cu-src .chip').forEach(b => b.classList.toggle('on', b.dataset.src === state.src));
    const q = state.q.toLowerCase().replace(/[()\s-]/g, '');
    const max = parseInt(state.max, 10);
    let rows = live.filter(c => !ex.has(c.key) && (state.src === 'all' || c.source === state.src) &&
      (!max || c.n < max) &&
      (!q || `${c.name} ${c.person}`.toLowerCase().replace(/[()\s-]/g, '').includes(q)));
    state.shown = rows.filter(c => !c.protected).map(c => c.key);
    const by = { small: (a, b) => a.n - b.n, big: (a, b) => b.n - a.n, old: (a, b) => a.b - b.b, name: (a, b) => a.name.localeCompare(b.name) }[state.sort];
    rows.sort(by);
    $('#cu-selall').textContent = state.shown.length ? `Select all ${state.shown.length} shown` : 'Select all shown';
    $('#cu-selall').disabled = !state.shown.length;
    $('#cu-list').innerHTML = rows.slice(0, 400).map(c => `<label class="person-row cu-row${state.picked.has(c.key) ? ' picked' : ''}${c.protected ? ' locked' : ''}" ${c.protected ? 'title="Protected: never removed"' : ''}>
        ${c.protected ? '<span class="lock">🔒</span>' : `<input type="checkbox" data-key="${esc(c.key)}" ${state.picked.has(c.key) ? 'checked' : ''}>`}
        <span class="pr-name"><b>${esc(c.name)}</b><small>${c.handle && c.source === 'instagram' && !c.solo ? `@${esc(c.handle)} · ` : ''}${c.protected ? 'protected · ' : ''}${c.merged ? `part of <strong>${esc(c.person)}</strong> · ` : ''}${c.a ? `${fDate(c.a)} – ${fDate(c.b)}` : ''}${c.group ? ' · group' : ''}</small></span>
        <span class="pr-src">${srcDots([c.source])}</span><span class="pr-n">${num(c.n)} <button class="chip cu-read" data-read="${esc(c.key)}" title="Read this conversation">Read</button></span></label>`).join('') +
      (rows.length > 400 ? `<p class="faint">Showing 400 of ${rows.length}. Search or filter to find the rest.</p>` : '') +
      (!rows.length ? '<p class="empty">Nothing here.</p>' : '');
    const n = state.picked.size;
    $('#cu-bar').innerHTML = n ? `<span><b>${n}</b> selected</span><button class="btn" data-cu="clear">Clear</button><button class="btn danger" data-cu="remove">Remove ${n} conversation${n > 1 ? 's' : ''}</button>` : '';
    const gone = [...ex].map(k => removedMeta.get(k)).filter(Boolean).sort((a, b) => b.n - a.n);
    $('#cu-removed').innerHTML = gone.length ? `<div class="removed-head"><h4>Removed · ${gone.length}</h4>
        <button class="btn danger" data-purge-all>🗑 Delete all ${gone.length} permanently</button></div>
      <p class="faint" style="margin:0 0 8px;font-size:13px">These are hidden from Muse but still in the vault so you can restore them. <b>Delete permanently</b> erases them from the vault’s copies of your exports. That can’t be undone.</p>
      <div class="person-list">${gone.map(c => `<div class="person-row cu-row">
        <span></span><span class="pr-name"><b>${esc(c.name)}</b><small>${num(c.n)} messages${built.has(c.key) ? '' : ' · applying…'}</small></span><span class="pr-src">${srcDots([c.source])}</span>
        <span class="pr-n"><button class="chip" data-restore="${esc(c.key)}">Restore</button> <button class="chip danger-chip" data-purge="${esc(c.key)}">Delete forever</button></span></div>`).join('')}</div>` : '';
  };
  render();
  if (preset.scroll) requestAnimationFrame(() => { $('.drawer-panel').scrollTop = preset.scroll; });
  const apply = msg => { const snap = snapshot(); snap.picked = []; store.set('excluded', [...ex]); applyAndRebuild(msg, null, () => openCleanup(snap)); };
  const body = $('#drawer-body');
  $('#cu-src').onclick = e => { const b = e.target.closest('[data-src]'); if (b) { state.src = b.dataset.src; render(); } };
  const norm = x => { const d = x.replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : d; };
  let keepPlan = null;
  $('#keep-nums').oninput = e => {
    const allow = new Set(e.target.value.split(/[;,\n]/).map(norm).filter(d => d.length >= 7));
    const drop = [], keepK = [], found = new Set();
    live.forEach(c => {
      if (c.source !== 'sms' && c.source !== 'imessage') return;
      const hits = (c.numbers || []).filter(n => allow.has(n));
      hits.forEach(h => found.add(h));
      if (c.protected || (hits.length && !c.group)) keepK.push(c.key); else drop.push(c.key);
    });
    const missing = [...allow].filter(n => !found.has(n));
    keepPlan = allow.size ? { drop, keep: keepK } : null;
    $('#keep-preview').innerHTML = allow.size ? `${allow.size} numbers · keeps <b>${keepK.length}</b>, removes <b>${drop.filter(k => !ex.has(k)).length}</b> SMS/iMessage conversations${missing.length ? ` · <span style="color:#d64545">not found: ${missing.map(n => n.length === 10 ? `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}` : esc(n)).join(', ')}</span>` : ''}` : '';
    $('#keep-go').disabled = !keepPlan;
  };
  const canonJs = x => x.toLowerCase().replace(/[\W_]+/gu, '');
  let igPlan = null;
  $('#keep-ig').oninput = e => {
    const wanted = new Map(e.target.value.split(/[;,\n]/).map(u => u.trim().replace(/^.*instagram\.com\//, '').replace(/[\/#@()\[\]\s]+/g, '')).filter(Boolean).map(u => [canonJs(u), u]));
    const drop = [], keepK = [], found = new Set();
    live.forEach(c => {
      if (c.source !== 'instagram') return;
      const hit = [canonJs(c.handle || ''), canonJs(c.name || '')].filter(x => wanted.has(x));
      hit.forEach(h => found.add(h));
      if (c.protected || (hit.length && !c.group) || (c.solo && !c.group)) keepK.push(c.key); else drop.push(c.key);
    });
    const missing = [...wanted.keys()].filter(k => !found.has(k)).map(k => '@' + wanted.get(k));
    igPlan = wanted.size ? { drop, keep: keepK } : null;
    $('#keep-ig-preview').innerHTML = wanted.size ? `${wanted.size} accounts · keeps <b>${keepK.length}</b>, removes <b>${drop.filter(k => !ex.has(k)).length}</b> Instagram DMs${missing.length ? ` · <span style="color:#d64545">not found: ${missing.map(esc).join(', ')}</span>` : ''}` : '';
    $('#keep-ig-go').disabled = !igPlan;
  };
  $('#keep-ig-go').onclick = () => {
    if (!igPlan) return;
    const n = igPlan.drop.filter(k => !ex.has(k)).length;
    if (!confirm(`Remove ${n} Instagram DMs and keep only the accounts you pasted (plus “Instagram User” chats)?\n\nOther apps and protected people stay. You can restore anything from the Removed list.`)) return;
    igPlan.drop.forEach(k => ex.add(k));
    igPlan.keep.forEach(k => ex.delete(k));
    apply(`Kept ${igPlan.keep.length} Instagram DMs, removed ${n}`);
  };
  $('#keep-go').onclick = () => {
    if (!keepPlan) return;
    const n = keepPlan.drop.filter(k => !ex.has(k)).length;
    if (!confirm(`Remove ${n} SMS/iMessage conversations and keep only the numbers you pasted?\n\nWhatsApp, Instagram and protected people stay. You can restore anything from the Removed list.`)) return;
    keepPlan.drop.forEach(k => ex.add(k));
    keepPlan.keep.forEach(k => ex.delete(k));
    apply(`Kept ${keepPlan.keep.length} SMS/iMessage conversations, removed ${n}`);
  };
  $('#cu-q').oninput = e => { state.q = e.target.value; render(); };
  $('#cu-q').value = state.q;
  $('#cu-sort').value = state.sort;
  $('#cu-max').oninput = e => { state.max = e.target.value; render(); };
  $('#cu-selall').onclick = () => { state.shown.forEach(k => state.picked.add(k)); render(); };
  $('#cu-sort').onchange = e => { state.sort = e.target.value; render(); };
  body.onchange = e => {
    const cb = e.target.closest('input[data-key]');
    if (!cb) return;
    if (cb.checked) state.picked.add(cb.dataset.key); else state.picked.delete(cb.dataset.key);
    cb.closest('.cu-row').classList.toggle('picked', cb.checked);
    const n = state.picked.size;
    $('#cu-bar').innerHTML = n ? `<span><b>${n}</b> selected</span><button class="btn" data-cu="clear">Clear</button><button class="btn danger" data-cu="remove">Remove ${n} conversation${n > 1 ? 's' : ''}</button>` : '';
  };
  body.onclick = e => {
    const rd = e.target.closest('[data-read]');
    if (rd) { e.preventDefault(); const k = threadOfConvo(rd.dataset.read); if (k >= 0) { const snap = snapshot(); readAll(threadScope(k), () => openCleanup(snap)); } return; }
    const pg = e.target.closest('[data-purge],[data-purge-all]');
    if (pg) {
      const keys = pg.dataset.purge ? [pg.dataset.purge] : [...ex].filter(k => built.has(k));
      if (!keys.length) { toast('Nothing to delete yet.'); return; }
      const what = keys.length === 1 ? `“${removedMeta.get(keys[0])?.name || 'this conversation'}”` : `${keys.length} conversations`;
      if (!confirm(`Permanently delete ${what}?\n\nThis erases them from the vault’s copies of your exports. They can’t be restored, and won’t show anywhere in Muse.`)) return;
      if (keys.length > 5 && prompt(`Type DELETE to permanently delete ${keys.length} conversations.`) !== 'DELETE') { toast('Cancelled.'); return; }
      store.set('purge', [...new Set([...store.get('purge', []), ...keys])]);
      applyAndRebuild(`Permanently deleted ${what}`);
      return;
    }
    const b = e.target.closest('[data-cu],[data-restore]');
    if (!b) return;
    if (b.dataset.cu === 'clear') { state.picked.clear(); render(); }
    if (b.dataset.cu === 'remove') {
      const n = state.picked.size;
      if (!confirm(`Remove ${n} conversation${n > 1 ? 's' : ''} from Muse?\n\nTheir messages and photos disappear from Muse. Your original exports stay in the vault, and you can restore them from this screen.`)) return;
      state.picked.forEach(k => ex.add(k));
      apply(`Removed ${n} conversation${n > 1 ? 's' : ''}`);
    }
    if (b.dataset.restore) { ex.delete(b.dataset.restore); apply('Restored'); }
  };
}
document.addEventListener('click', e => { if (e.target.closest('[data-cleanup]')) { e.preventDefault(); openCleanup(); } });

/* ================================================================== TIMELINE */
views.timeline = {
  init(root) { return SC.kind === 'all' ? this.lanesInit(root) : this.personInit(root); },

  /* ---------- Everyone: one lane per person on a shared clock */
  lanesInit(root) {
    const sc = SC;
    this.scrolled = false;
    const first = -maxOf(TH.map(t => t.messages[0][T]).map(v => -v)), last = Math.max(...TH.map(t => t.messages.at(-1)[T]));
    const vis = sc.MED.filter(m => VISUAL.has(m.ty) && m.ty !== 'sticker').length;
    const years = (last - first) / (365.25 * 86400);
    root.innerHTML = `
      <div class="hero">
        <div class="card hero-main">
          <div><div class="kicker">${fDate(first)} — ${fDate(last)}</div>
            <h1 style="margin-top:10px">Your people</h1>
            <p class="muted" style="margin:8px 0 0">Every conversation, side by side on one timeline.</p></div>
          <div class="hero-stats">
            <div class="stat"><b>${num(sc.M.length)}</b><span>messages</span></div>
            <div class="stat"><b>${TH.length}</b><span>${TH.length === 1 ? 'person' : 'people'}</span></div>
            <div class="stat"><b>${num(vis)}</b><span>photos & videos</span></div>
            <div class="stat"><b>${years >= 1.5 ? years.toFixed(1) : Math.max(1, Math.round(years * 12))}</b><span>${years >= 1.5 ? 'years' : 'months'}</span></div>
          </div>
        </div>
        <div class="card otd" id="otd"></div>
      </div>
      <div class="foryou" id="foryou"></div>

      <div class="card river-card">
        <div class="river-head">
          <div><div class="kicker">Lanes</div><h2 style="font-size:24px">Who you were talking to, and when</h2></div>
          <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
            <div class="legend"><span><i style="background:var(--ink-3)"></i>above: them</span><span><i style="background:${ME_COLOR}"></i>below: you</span></div>
            <div class="chips" id="scale"><button class="chip" data-scale="each" title="Each lane fills its own height, so quiet conversations stay readable">Each lane</button><button class="chip" data-scale="shared" title="One scale for everyone, so you can compare volume">Compare volume</button></div>
            <div class="chips" id="zoom">${[['S', 5], ['M', 9], ['L', 16]].map(([l, z]) => `<button class="chip" data-z="${z}">${l}</button>`).join('')}</div>
          </div>
        </div>
        <div class="lanes"><div class="lane-labels" id="lane-labels"></div><div class="river-scroll" id="lanes-scroll"></div></div>
        <div class="river-hint">Dates line up across every lane · hover to compare · click a lane to open that week · click a name to open their space</div>
        <div class="lanes-more" id="lanes-more"></div>
      </div>
      <div class="river-tip" id="river-tip"></div>

      <div class="section-head"><div><div class="kicker">People</div><h2>The people you talk to most</h2></div>${openSuggestions().length ? `<button class="btn match-chip" data-matches>🔗 ${openSuggestions().length} possible match${openSuggestions().length > 1 ? 'es' : ''}</button>` : ''}</div>
      <div class="people-grid" id="people-grid"></div>

      <details class="insights"${store.get('insightsOpen', false) ? ' open' : ''}><summary><span>More insights</span><small>month by month · who had your attention</small></summary>
      <div class="card heat-wrap" style="margin:16px 0 34px"><div class="kicker" style="margin-bottom:10px">Month by month</div><div class="stack" id="stack"></div><div class="legend" style="margin-top:12px;flex-wrap:wrap">${TH.slice(0, 9).map(t => `<span><i style="background:${t.color}"></i>${esc(t.name)}</span>`).join('')}${TH.length > 9 ? '<span><i style="background:var(--ink-3);opacity:.5"></i>Others</span>' : ''}</div></div></details>`;
    try { forYou($('#foryou', root)); } catch (e) { console.warn('for you', e); }
    $('details.insights').addEventListener('toggle', e => store.set('insightsOpen', e.target.open));
    this.allOnThisDay();
    this.zoom = store.get('laneZoom', 9);
    $$('#zoom button').forEach(b => { b.classList.toggle('on', +b.dataset.z === this.zoom); b.onclick = () => { this.zoom = +b.dataset.z; store.set('laneZoom', this.zoom); $$('#zoom button').forEach(x => x.classList.toggle('on', x === b)); this.lanes(); }; });
    this.scale = store.get('laneScale', 'each');
    $$('#scale button').forEach(b => { b.classList.toggle('on', b.dataset.scale === this.scale); b.onclick = () => { this.scale = b.dataset.scale; store.set('laneScale', this.scale); $$('#scale button').forEach(x => x.classList.toggle('on', x === b)); this.lanes(); }; });
    this.lanes();
    this.peopleCards();
    this.monthStack();
  },

  allOnThisDay() {
    const el = $('#otd');
    const now = new Date(), md = `-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let best = null;
    TH.forEach((t, k) => Object.entries(t.stats.days).forEach(([d, n]) => { if (d.endsWith(md) && (!best || n > best.n)) best = { k, d, n }; }));
    let label = 'On this day';
    if (!best) {
      const k = TH.findIndex(t => t.media.some(m => m.ty === 'photo'));
      const sc = threadScope(Math.max(0, k));
      const days = Object.keys(sc.mediaByDay);
      const d = days[Math.floor(Math.random() * days.length)] || Object.keys(sc.S.days)[0];
      best = { k: sc.k, d, n: sc.S.days[d] || 0 };
      label = 'A random memory';
    }
    const sc = threadScope(best.k);
    const ph = (sc.mediaByDay[best.d] || []).filter(i => sc.MED[i].ty === 'photo');
    const a = lowerBound(sc.M, dayT(best.d)), b = lowerBound(sc.M, dayT(best.d) + 86400);
    const snip = sc.M.slice(a, b).find(m => m[KIND] === 'text' && m[TXT].length > 12 && m[TXT].length < 140);
    el.innerHTML = `${ph.length ? `<img src="${thumb(sc.MED[ph[0]])}" alt="">` : ''}
      <div><div class="kicker" style="color:rgba(255,255,255,.8)">${label} · with ${esc(sc.name)}</div><h3>${fLong(dayT(best.d))}</h3>${snip ? `<p>“${esc(snip[TXT])}” — ${esc(nameOf(sc, snip[WHO]))}</p>` : ''}</div>`;
    el.onclick = () => openDay(sc, best.d);
  },

  lanes() {
    const wrap = $('#lanes-scroll');
    const first = -maxOf(TH.map(t => t.messages[0][T]).map(v => -v)), last = Math.max(...TH.map(t => t.messages.at(-1)[T]));
    const start = mondayOf(first), weeks = Math.floor((last - start) / WEEK) + 1;
    const cnt = TH.map(t => { const c = Array.from({ length: weeks }, () => [0, 0]); t.messages.forEach(m => { c[Math.floor((m[T] - start) / WEEK)][m[WHO] ? 1 : 0]++; }); return c; });
    const rows = this.showAll ? TH.map((_, k) => k) : TH.map((_, k) => k).slice(0, TOP_N);
    const step = this.zoom, padL = 16, padR = 24, LH = this.showAll && TH.length > TOP_N ? 46 : 74, GAP = this.showAll && TH.length > TOP_N ? 8 : 12, TOP = 40;
    const W = Math.max(wrap.clientWidth || 800, padL + padR + weeks * step), H = TOP + rows.length * (LH + GAP) + 6;
    const xEnd = padL + weeks * step;
    const shared = Math.sqrt(maxOf(cnt.flat(2), 1));
    const laneMax = cnt.map(c => this.scale === 'shared' ? shared : Math.sqrt(maxOf(c.flat(), 1)));
    const amp = LH / 2 - 4;
    const hgt = (k, v) => Math.sqrt(v) / laneMax[k] * amp;
    const X = w => padL + w * step + step / 2;
    const smooth = (pts, clamp) => {
      let d = `M${pts[0][0]},${pts[0][1]}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${clamp(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${clamp(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      }
      return d;
    };
    let grid = '', lanes = '';
    // years + months on a shared axis
    const d0 = dateOf(start), dEnd = dateOf(last);
    for (let y = d0.getUTCFullYear(), m = d0.getUTCMonth(); y < dEnd.getUTCFullYear() || (y === dEnd.getUTCFullYear() && m <= dEnd.getUTCMonth()); m === 11 ? (m = 0, y++) : m++) {
      const t = Date.UTC(y, m, 1) / 1000, x = padL + Math.max(0, (t - start) / WEEK) * step;
      if (t < start) continue; // partial first month: no label, it would collide with the next
      if (m === 0) grid += `<line x1="${x}" x2="${x}" y1="${TOP - 26}" y2="${H}" stroke="var(--ink-3)" stroke-opacity=".45" stroke-dasharray="3 4"/><text x="${x + 4}" y="${TOP - 18}" font-size="12" font-weight="700" fill="var(--ink-2)">${y}</text>`;
      const showMonth = step >= 9 || m % 3 === 0;
      if (showMonth) grid += `<text x="${x + 3}" y="${TOP - 4}" font-size="10" fill="var(--ink-3)">${new Date(t * 1000).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' })}</text><line x1="${x}" x2="${x}" y1="${TOP}" y2="${H}" stroke="var(--line)" stroke-opacity=".7"/>`;
    }
    rows.forEach((k, r) => {
      const t = TH[k];
      const y0 = TOP + r * (LH + GAP), cy = y0 + LH / 2;
      const top = [[padL, cy], ...cnt[k].map((c, w) => [X(w), cy - hgt(k, c[0])]), [xEnd, cy]];
      const bot = [[padL, cy], ...cnt[k].map((c, w) => [X(w), cy + hgt(k, c[1])]), [xEnd, cy]];
      lanes += `<rect x="${padL}" y="${y0}" width="${xEnd - padL}" height="${LH}" rx="12" fill="var(--bg-2)" opacity=".55"/>
        <path d="${smooth(top, v => Math.min(v, cy))} L${padL},${cy}Z" fill="${t.color}" opacity=".92"/>
        <path d="${smooth(bot, v => Math.max(v, cy))} L${padL},${cy}Z" fill="${ME_COLOR}" opacity=".55"/>
        <line x1="${padL}" x2="${xEnd}" y1="${cy}" y2="${cy}" stroke="var(--card)" stroke-width="1"/>`;
    });
    wrap.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Messages per week for each person">${grid}${lanes}
      <line id="guide" x1="0" x2="0" y1="${TOP - 26}" y2="${H}" stroke="var(--ink)" opacity="0"/><rect id="hit" x="${padL}" y="${TOP}" width="${xEnd - padL}" height="${H - TOP}" fill="transparent" style="cursor:pointer"/></svg>`;
    $('#lanes-more').innerHTML = TH.length > TOP_N ? `<button class="btn" id="lanes-toggle">${this.showAll ? `Show top ${TOP_N} only` : `Show all ${TH.length} lanes`}</button>` : '';
    if ($('#lanes-toggle')) $('#lanes-toggle').onclick = () => { this.showAll = !this.showAll; this.lanes(); };
    $('#lane-labels').innerHTML = `<div style="height:${TOP}px"></div>` + rows.map(k => [TH[k], k]).map(([t, k]) => `
      <button class="lane-label" data-k="${k}" style="height:${LH}px;margin-bottom:${GAP}px" title="Open ${esc(t.name)}">
        <span class="avatar" style="background:${t.color}">${esc(initials(t.name))}</span>
        <span><b>${esc(t.name)}</b><small>${num(t.messages.length)} messages</small><small>${srcDots(t.sources)}</small></span></button>`).join('');
    $('#lane-labels').onclick = e => { const b = e.target.closest('[data-k]'); if (b) goScope('p' + b.dataset.k); };
    if (!this.scrolled) { wrap.scrollLeft = wrap.scrollWidth; this.scrolled = true; } // open on the most recent years
    const svg = $('svg', wrap), tip = $('#river-tip'), guide = $('#guide');
    const locate = e => {
      const r = svg.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const w = Math.floor((x - padL) / step), row = Math.floor((y - TOP) / (LH + GAP));
      return { w, k: y >= TOP && (y - TOP) % (LH + GAP) <= LH && row < rows.length ? rows[row] : -1, x };
    };
    svg.onmousemove = e => {
      const { w, k } = locate(e);
      if (w < 0 || w >= weeks) { tip.style.opacity = 0; guide.setAttribute('opacity', 0); return; }
      guide.setAttribute('x1', X(w)); guide.setAttribute('x2', X(w)); guide.setAttribute('opacity', .4);
      const active = TH.map((t, j) => [t, cnt[j][w], j]).filter(([, c]) => c[0] + c[1] > 0).sort((a, b) => (b[1][0] + b[1][1]) - (a[1][0] + a[1][1]));
      tip.innerHTML = `<b>Week of ${fDate(start + w * WEEK)}</b>${active.length ? active.slice(0, 8).map(([t, c, j]) => `<br><span style="color:${t.color}">●</span> ${j === k ? '<u>' : ''}${esc(t.name)}${j === k ? '</u>' : ''}: ${num(c[0] + c[1])}`).join('') + (active.length > 8 ? `<br>+ ${active.length - 8} more` : '') : '<br>quiet week'}`;
      tip.style.opacity = 1;
      tip.style.left = Math.min(innerWidth - 250, e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
    };
    svg.onmouseleave = () => { tip.style.opacity = 0; guide.setAttribute('opacity', 0); };
    svg.onclick = e => {
      const { w, k } = locate(e);
      if (k < 0 || w < 0 || w >= weeks) return;
      const sc = threadScope(k);
      const a = lowerBound(sc.M, start + w * WEEK), b = lowerBound(sc.M, start + (w + 1) * WEEK) - 1;
      openRange(sc, a, b, `Week of ${fDate(start + w * WEEK)}`, `With ${sc.name}`);
    };
  },

  peopleCards() {
    $('#people-grid').innerHTML = TH.slice(0, TOP_N).map((t, k) => {
      const sc = threadScope(k);
      const cover = sc.photos.length ? sc.MED[sc.photos[Math.floor(sc.photos.length * .6)]] : null;
      return `<a class="tile" href="#p${k}/timeline" data-open="${k}">
        <div class="tile-cover" style="${cover ? '' : `background:linear-gradient(135deg, ${t.color}, ${t.color}66)`}">${cover ? `<img src="${thumb(cover)}" alt="" loading="lazy">` : `<span class="big-initials">${esc(initials(t.name))}</span>`}</div>
        <div class="tile-body">
          <span class="avatar" style="background:${t.color}">${esc(initials(t.name))}</span>
          <div style="min-width:0"><b>${esc(t.name)}</b><small>${num(t.messages.length)} messages · since ${dateOf(t.messages[0][T]).getUTCFullYear()}</small></div>
          <span class="tile-src">${srcDots(t.sources)}</span>
        </div></a>`;
    }).join('');
    $('#people-grid').onclick = e => { const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); goScope('p' + o.dataset.open); } };
  },

  monthStack() {
    const months = new Set();
    TH.forEach(t => Object.keys(t.stats.months).forEach(m => months.add(m)));
    const keys = [...months].sort();
    if (!keys.length) return;
    const all = [];
    for (let [y, m] = keys[0].split('-').map(Number), [ly, lm] = keys.at(-1).split('-').map(Number); y < ly || (y === ly && m <= lm); m === 12 ? (m = 1, y++) : m++) all.push(`${y}-${String(m).padStart(2, '0')}`);
    const totals = all.map(k => TH.reduce((a, t) => a + (t.stats.months[k]?.[0] || 0), 0));
    const max = Math.max(1, ...totals);
    const NAMED = 9;
    $('#stack').innerHTML = all.map((k, i) => {
      const others = TH.slice(NAMED).reduce((a, t) => a + (t.stats.months[k]?.[0] || 0), 0);
      return `<div class="col" title="${fMonth(k)}: ${num(totals[i])} messages">
        <div class="bar">${TH.slice(0, NAMED).map((t, j) => { const v = t.stats.months[k]?.[0] || 0; return v ? `<i data-k="${j}" data-m="${k}" style="height:${v / max * 100}%;background:${t.color}" title="${esc(t.name)} · ${fMonth(k)}: ${num(v)}"></i>` : ''; }).join('')}${others ? `<i style="height:${others / max * 100}%;background:var(--ink-3);opacity:.5;cursor:default" title="Others · ${fMonth(k)}: ${num(others)}"></i>` : ''}</div>
        <span class="lbl">${k.endsWith('-01') || i === 0 ? fMonth(k, { month: 'short', year: '2-digit' }) : ''}</span></div>`;
    }).join('');
    $('#stack').onclick = e => {
      const s = e.target.closest('[data-k]'); if (!s) return;
      const sc = threadScope(+s.dataset.k), m = s.dataset.m;
      const t0 = dayT(m + '-01'), [y, mo] = m.split('-').map(Number), t1 = Date.UTC(y, mo, 1) / 1000;
      openRange(sc, lowerBound(sc.M, t0), lowerBound(sc.M, t1) - 1, fMonth(m), `With ${sc.name}`);
    };
  },

  /* ---------- one person */
  personInit(root) {
    const sc = SC;
    const first = sc.M[0][T], last = sc.M.at(-1)[T];
    const visualCount = sc.MED.filter(m => VISUAL.has(m.ty) && m.ty !== 'sticker').length;
    root.innerHTML = `
      <div class="hero">
        <div class="card hero-main">
          <div>
            <div class="kicker">${fDate(first)} — ${fDate(last)} &nbsp;${srcBadges(sc.sources)}</div>
            <h1 style="margin-top:10px">${esc(sc.P[0])} <span class="amp">&amp;</span> ${esc(sc.P[1])}</h1>
            <div class="person-tools">
              <button class="btn primary" id="pt-read">📖 Read conversation</button>
              ${openSuggestions(sc.th).length ? `<button class="btn match-chip" data-matches="${esc(sc.th.id)}">🔗 ${openSuggestions(sc.th).length} possible match${openSuggestions(sc.th).length > 1 ? 'es' : ''}</button>` : ''}
              ${(sc.th?.convos || []).some(c => c.protected) ? '<span class="chip" title="Protected: never removed">🔒 Protected</span>' : ''}
              <button class="btn more-btn" id="pt-more" aria-label="More actions">⋯</button>
            </div>
          </div>
          <div class="hero-stats">
            <div class="stat"><b>${num(sc.S.messages)}</b><span>messages</span></div>
            <div class="stat"><b>${num(sc.S.activeDays)}</b><span>days talking</span></div>
            <div class="stat"><b>${num(visualCount)}</b><span>photos & videos</span></div>
            <div class="stat"><b>${num(sc.songs.length || sc.CALLS.length)}</b><span>${sc.songs.length ? 'songs shared' : 'calls'}</span></div>
          </div>
        </div>
        <div class="card otd" id="otd"></div>
      </div>
      <div class="card river-card">
        <div class="river-head">
          <div><div class="kicker">The river</div><h2 style="font-size:24px">How much you talked, week by week</h2></div>
          <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
            <div class="legend">${sc.P.map((p, s) => `<span><i style="background:${colOf(sc, s)}"></i>${esc(p)}</span>`).join('')}</div>
            <div class="chips" id="zoom">${[['S', 10], ['M', 18], ['L', 30]].map(([l, z]) => `<button class="chip" data-z="${z}">${l}</button>`).join('')}</div>
          </div>
        </div>
        <div class="river-scroll" id="river-scroll"></div>
        <div class="river-hint">Hover to explore · click a week to open it · click a photo bubble to view it</div>
      </div>
      <div class="river-tip" id="river-tip"></div>
      ${sc.CHAPS.length ? `<div class="section-head"><div><div class="kicker">Chapters</div><h2>Your story, in chapters</h2></div><p class="faint" style="margin:0">Chapters split at long silences. Click a title to rename it.</p></div>
      <div class="chapters" id="chapters"></div>` : '<div id="chapters" hidden></div>'}
      <div class="moments" id="moments"></div>
      <div class="interludes" id="interludes"></div>
      <details class="insights"${store.get('insightsOpen', false) ? ' open' : ''}><summary><span>More insights</span><small>calendar · when you talk · your week</small></summary>
        <div class="card heat-wrap" style="margin:16px 0 18px"><div class="kicker" style="margin-bottom:10px">Every day</div><div class="heat" id="heat"></div></div>
        <div class="clock-row">
          <div class="card"><div class="kicker">Rhythm</div><h3 style="font-size:22px;margin:4px 0 10px">When you talk</h3><div id="clock"></div></div>
          <div class="card"><div class="kicker">Rhythm</div><h3 style="font-size:22px;margin:4px 0 10px">Your week</h3><div id="weekbars"></div></div>
        </div>
      </details>`;
    try { moments(sc, $('#moments', root)); } catch (e) { console.warn('moments', e); }
    $('details.insights').addEventListener('toggle', e => store.set('insightsOpen', e.target.open));
    $('#pt-read').onclick = () => Reader.open(sc);
    $('#pt-more').onclick = e => {
      const t = sc.th, prot = (t.convos || []).some(c => c.protected);
      openMenu(e.currentTarget, [
        POCKET ? null : ['✏️ Rename', () => renamePerson(sc)],
        POCKET ? null : ['🔗 Merge with…', () => openMergePicker(sc)],
        !POCKET && (t.convos || []).length > 1 ? ['✂️ Split…', () => openSplit(sc)] : null,
        ['▶ Play their story', () => Story.open(sc)],
        ['🗓 Year in review', () => Review.pick(sc, $('#pt-more'))],
        ['📋 Review all messages (keep / rename / remove)', () => readAll(sc)],
        ...(t.convos || []).filter(c => c.handle && c.source === 'instagram' && !c.solo)
          .map(c => [`@${c.handle} on Instagram ↗`, () => window.open(`https://www.instagram.com/${encodeURIComponent(c.handle)}/`, '_blank', 'noopener')]),
        prot || POCKET ? null : ['🗑 Remove from Muse', () => removePerson(sc), 'danger'],
      ]);
    };
    this.onThisDay(sc);
    this.zoom = store.get('zoom', 18);
    $$('#zoom button').forEach(b => { b.classList.toggle('on', +b.dataset.z === this.zoom); b.onclick = () => { this.zoom = +b.dataset.z; store.set('zoom', this.zoom); $$('#zoom button').forEach(x => x.classList.toggle('on', x === b)); this.river(sc); }; });
    this.river(sc);
    this.chapters(sc);
    this.heat(sc);
    this.clock(sc);
    this.week(sc);
  },

  onThisDay(sc) {
    const el = $('#otd');
    const now = new Date(), md = `-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    let key = Object.keys(sc.S.days).filter(k => k.endsWith(md)).sort().pop();
    let label = 'On this day';
    if (!key) {
      const withPhotos = Object.keys(sc.mediaByDay).filter(k => sc.mediaByDay[k].some(i => sc.MED[i].ty === 'photo'));
      const pool = withPhotos.length ? withPhotos : Object.keys(sc.S.days);
      key = pool[Math.floor(Math.random() * pool.length)];
      label = 'A random memory';
    }
    const ph = (sc.mediaByDay[key] || []).filter(i => sc.MED[i].ty === 'photo');
    const a = lowerBound(sc.M, dayT(key)), b = lowerBound(sc.M, dayT(key) + 86400);
    const snippet = sc.M.slice(a, b).find(m => m[KIND] === 'text' && m[TXT].length > 12 && m[TXT].length < 140);
    el.innerHTML = `${ph.length ? `<img src="${thumb(sc.MED[ph[0]])}" alt="">` : ''}
      <div><div class="kicker" style="color:rgba(255,255,255,.8)">${label} · ${num(b - a)} message${b - a === 1 ? '' : 's'}</div><h3>${fLong(dayT(key))}</h3>${snippet ? `<p>“${esc(snippet[TXT])}” — ${esc(nameOf(sc, snippet[WHO]))}</p>` : ''}</div>`;
    el.onclick = () => openDay(sc, key);
  },

  river(sc) {
    const wrap = $('#river-scroll');
    const start = mondayOf(sc.M[0][T]);
    const endIdx = sc.CHAPS.length ? sc.CHAPS.at(-1).to : sc.M.length - 1;
    const weeks = Math.floor((sc.M[endIdx][T] - start) / WEEK) + 1;
    const cnt = Array.from({ length: weeks }, () => [0, 0]);
    const wmedia = Array.from({ length: weeks }, () => []);
    for (let i = 0; i <= endIdx; i++) { const w = Math.floor((sc.M[i][T] - start) / WEEK); cnt[w][sc.M[i][WHO] ? 1 : 0]++; const a = sc.M[i][ATT]; if (a >= 0 && sc.MED[a].ty === 'photo') wmedia[w].push(a); }
    const step = this.zoom, padL = 24, padR = 24;
    const W = Math.max(wrap.clientWidth || 900, padL + padR + weeks * step), H = 400, cy = 262, amp = 104;
    const maxV = Math.sqrt(maxOf(cnt.flat(), 1));
    const X = w => padL + w * step + step / 2;
    const hgt = v => Math.sqrt(v) / maxV * amp;
    const smooth = (pts, clampFn) => {
      let d = `M${pts[0][0]},${pts[0][1]}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${clampFn(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${clampFn(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      }
      return d;
    };
    const xEnd = padL + weeks * step;
    const topPts = [[padL, cy], ...cnt.map((c, w) => [X(w), cy - hgt(c[0])]), [xEnd, cy]];
    const botPts = [[padL, cy], ...cnt.map((c, w) => [X(w), cy + hgt(c[1])]), [xEnd, cy]];
    const wOf = t => (t - start) / WEEK;
    let bands = '';
    sc.CHAPS.forEach((c, k) => {
      const x1 = padL + wOf(isoT(c.start)) * step, x2 = padL + wOf(isoT(c.end)) * step + step;
      bands += `<g class="band" data-ch="${k}" style="cursor:pointer"><rect x="${x1}" y="96" width="${Math.max(4, x2 - x1)}" height="${H - 96 - 36}" rx="12" fill="var(--bg-2)" opacity=".75"/>
        <text x="${x1 + 10}" y="114" font-size="10" font-weight="700" letter-spacing="1.4" fill="var(--ink-3)">CHAPTER ${c.num}</text>
        <text x="${x1 + 10}" y="130" font-size="13" font-weight="600" fill="var(--ink-2)" style="font-family:var(--serif)">${esc(chapterTitle(sc, c))}</text></g>`;
    });
    let ticks = '';
    const d0 = dateOf(start), dEnd = dateOf(sc.M[endIdx][T]);
    for (let y = d0.getUTCFullYear(), m = d0.getUTCMonth(); y < dEnd.getUTCFullYear() || (y === dEnd.getUTCFullYear() && m <= dEnd.getUTCMonth()); m === 11 ? (m = 0, y++) : m++) {
      const t = Date.UTC(y, m, 1) / 1000, x = padL + Math.max(0, wOf(t)) * step;
      if (t < start || (step < 14 && m % 2)) continue;
      const lbl = new Date(t * 1000).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short' }) + (m === 0 || (y === d0.getUTCFullYear() && m === d0.getUTCMonth()) ? ' ’' + String(y).slice(2) : '');
      ticks += `<line x1="${x}" x2="${x}" y1="${H - 30}" y2="${H - 24}" stroke="var(--line)"/><text x="${x + 3}" y="${H - 10}" font-size="11" fill="var(--ink-3)">${lbl}</text>`;
    }
    let bubbles = '', row = 0, lastX = -99;
    wmedia.forEach((list, w) => {
      if (!list.length) return;
      const x = X(w);
      if (x - lastX < 22) return;
      row = (x - lastX < 44) ? 1 - row : 0; lastX = x;
      const r = 15, y = row ? 64 : 30;
      const pick = list[Math.floor(list.length / 2)];
      bubbles += `<line x1="${x}" x2="${x}" y1="${y + r}" y2="${cy - hgt(cnt[w][0])}" stroke="var(--line)" stroke-dasharray="2 3"/>
        <g class="bubble" data-week="${w}"><circle cx="${x}" cy="${y}" r="${r + 2}" fill="var(--card)" stroke="${list.length > 15 ? 'var(--accent)' : 'var(--line)'}" stroke-width="2"/>
        <image href="${thumb(sc.MED[pick])}" x="${x - r}" y="${y - r}" width="${r * 2}" height="${r * 2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#circ)"/></g>`;
    });
    let hits = '';
    for (let w = 0; w < weeks; w++) hits += `<rect class="hit" data-week="${w}" x="${padL + w * step}" y="90" width="${step}" height="${H - 120}" fill="transparent"/>`;
    wrap.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Messages per week">
      <defs><clipPath id="circ" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath>
        <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sc.COLORS[0]}" stop-opacity=".95"/><stop offset="1" stop-color="${sc.COLORS[0]}" stop-opacity=".55"/></linearGradient>
        <linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ME_COLOR}" stop-opacity=".55"/><stop offset="1" stop-color="${ME_COLOR}" stop-opacity=".95"/></linearGradient></defs>
      ${bands}${ticks}
      <path d="${smooth(topPts, y => Math.min(y, cy))} L${padL},${cy}Z" fill="url(#ga)"/><path d="${smooth(botPts, y => Math.max(y, cy))} L${padL},${cy}Z" fill="url(#gb)"/>
      <line x1="${padL}" x2="${xEnd}" y1="${cy}" y2="${cy}" stroke="var(--card)" stroke-width="1.5"/>
      <line id="hover-line" x1="0" x2="0" y1="92" y2="${H - 30}" stroke="var(--ink)" stroke-width="1" opacity="0"/>
      ${hits}${bubbles}</svg>`;
    this.riverMeta = { start, step, padL };
    const tip = $('#river-tip'), line = $('#hover-line'), svg = $('svg', wrap);
    const weekRange = w => [lowerBound(sc.M, start + w * WEEK), lowerBound(sc.M, start + (w + 1) * WEEK) - 1];
    svg.onmousemove = e => {
      const w = e.target.closest('[data-week]')?.dataset.week;
      if (w == null) { tip.style.opacity = 0; line.setAttribute('opacity', 0); return; }
      const c = cnt[w], x = X(+w);
      line.setAttribute('x1', x); line.setAttribute('x2', x); line.setAttribute('opacity', .35);
      tip.innerHTML = `<b>Week of ${fDate(start + w * WEEK)}</b><br>${sc.P.map((p, s) => `${esc(p)}: ${num(c[s])}`).join(' · ')}${wmedia[w].length ? `<br>${wmedia[w].length} photos` : ''}`;
      tip.style.opacity = 1;
      tip.style.left = Math.min(innerWidth - 250, e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
    };
    svg.onmouseleave = () => { tip.style.opacity = 0; line.setAttribute('opacity', 0); };
    svg.onclick = e => {
      const bub = e.target.closest('.bubble');
      if (bub) { const w = +bub.dataset.week; openLightbox(sc, wmedia[w], Math.floor(wmedia[w].length / 2)); return; }
      const hit = e.target.closest('[data-week]');
      if (hit) { const w = +hit.dataset.week; const [a, b] = weekRange(w); openRange(sc, a, b, `Week of ${fDate(start + w * WEEK)}`, chapterOf(sc, a)); return; }
      const band = e.target.closest('.band');
      if (band) { const c = sc.CHAPS[+band.dataset.ch]; openRange(sc, c.from, c.to, chapterTitle(sc, c), `Chapter ${c.num}`); }
    };
  },

  scrollTo(c) {
    const r = this.riverMeta, wrap = $('#river-scroll');
    wrap.parentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
    wrap.scrollTo({ left: Math.max(0, r.padL + (isoT(c.start) - r.start) / WEEK * r.step - 40), behavior: 'smooth' });
  },

  chapters(sc) {
    const el = $('#chapters');
    el.innerHTML = sc.CHAPS.map((c, k) => {
      const cover = c.cover != null ? sc.MED[c.cover] : null;
      const tot = c.per.reduce((a, b) => a + b, 0) || 1;
      const max = c.words[0]?.[1] || 1;
      const media = c.media || {};
      return `<article class="card chapter">
        <div class="chapter-cover" data-open="${k}" style="${cover ? '' : `background:linear-gradient(135deg, ${sc.COLORS[0]}, ${sc.COLORS[0]}66)`}">${cover ? `<img src="${thumb(cover)}" alt="" loading="lazy">` : ''}<span class="num">Chapter ${c.num}</span></div>
        <div class="chapter-body">
          <div class="chapter-title" contenteditable="true" spellcheck="false" data-num="${c.num}" title="Click to rename">${esc(chapterTitle(sc, c))}</div>
          <div class="faint" style="font-size:13px;margin-top:-6px">${rangeLabel(c)}</div>
          <div class="split">${c.per.map((v, s) => `<i style="width:${v / tot * 100}%;background:${colOf(sc, s)}"></i>`).join('')}</div>
          <div class="mini-stats"><span><b>${num(c.n)}</b> messages</span><span><b>${c.days}</b> days</span>${media.photo ? `<span><b>${media.photo}</b> photos</span>` : ''}${media.video ? `<span><b>${media.video}</b> videos</span>` : ''}${media.audio ? `<span><b>${media.audio}</b> voice notes</span>` : ''}${c.songs.length ? `<span><b>${c.songs.length}</b> songs</span>` : ''}</div>
          ${c.words.length ? `<div class="wordcloud">${c.words.map(([w, n]) => `<span style="font-size:${13 + 13 * n / max}px;opacity:${.55 + .45 * n / max}">${esc(w)}</span>`).join('')}</div>` : ''}
          ${c.emoji.length ? `<div style="font-size:22px;letter-spacing:4px">${c.emoji.map(e => e[0]).join('')}</div>` : ''}
          <div class="chapter-actions">
            <button class="btn primary" data-open="${k}">Open chapter</button>
            <button class="btn" data-river="${k}">On the river</button>
            <button class="btn" data-photos="${k}">Photos</button>
            ${c.songs.length ? `<button class="btn" data-songs="${k}">Soundtrack</button>` : ''}
          </div>
        </div></article>`;
    }).join('');
    el.onclick = e => {
      const t = e.target.closest('[data-open],[data-river],[data-photos],[data-songs]');
      if (!t) return;
      if (t.dataset.open != null) { const c = sc.CHAPS[+t.dataset.open]; openRange(sc, c.from, c.to, chapterTitle(sc, c), `Chapter ${c.num} · ${rangeLabel(c)}`); }
      if (t.dataset.river != null) this.scrollTo(sc.CHAPS[+t.dataset.river]);
      if (t.dataset.photos != null) { pendingPhotoChapter = +t.dataset.photos; location.hash = `${sc.id}/photos`; }
      if (t.dataset.songs != null) openSongs(sc, sc.CHAPS[+t.dataset.songs]);
    };
    $$('.chapter-title', el).forEach(h => {
      h.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); h.blur(); } });
      h.addEventListener('blur', () => {
        const v = h.textContent.trim(), c = sc.CHAPS.find(x => x.num == h.dataset.num);
        store.set(`chap.${sc.cid}.${h.dataset.num}`, v || null);
        if (!v) h.textContent = chapterTitle(sc, c);
        this.river(sc);
      });
    });
    const inter = sc.ALLCH.filter(c => c.kind === 'interlude');
    const lastCh = sc.CHAPS.at(-1);
    $('#interludes').innerHTML = inter.map(c => `<button class="chip" data-a="${c.from}" data-b="${c.to}">${lastCh && isoT(c.start) > isoT(lastCh.end) ? 'Afterwards' : 'Interlude'} · ${fmt(isoT(c.start), { month: 'short', year: 'numeric' })} · ${num(c.n)} message${c.n === 1 ? '' : 's'}</button>`).join('');
    $('#interludes').onclick = e => { const b = e.target.closest('[data-a]'); if (b) openRange(sc, +b.dataset.a, +b.dataset.b, fLong(sc.M[+b.dataset.a][T]), 'A quiet moment'); };
  },

  heat(sc) {
    const keys = Object.keys(sc.S.days).sort();
    const max = maxOf(Object.values(sc.S.days), 1);
    const first = new Date(keys[0] + 'T00:00:00Z'), last = new Date(keys.at(-1) + 'T00:00:00Z');
    const months = [];
    for (let y = first.getUTCFullYear(), m = first.getUTCMonth(); y < last.getUTCFullYear() || (y === last.getUTCFullYear() && m <= last.getUTCMonth()); m === 11 ? (m = 0, y++) : m++) months.push([y, m]);
    const active = new Set(keys.map(k => k.slice(0, 7)));
    let empties = 0;
    $('#heat').innerHTML = months.map(([y, m]) => {
      const mk = `${y}-${String(m + 1).padStart(2, '0')}`;
      if (!active.has(mk)) { empties++; return empties > 1 ? '' : '<div class="heat-month" style="opacity:.6"><span class="lbl">···</span></div>'; }
      empties = 0;
      const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      const lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7;
      let cells = '<i class="e"></i>'.repeat(lead);
      for (let d = 1; d <= days; d++) {
        const k = `${mk}-${String(d).padStart(2, '0')}`, v = sc.S.days[k] || 0;
        const p = v ? Math.round(18 + 82 * Math.sqrt(v / max)) : 0;
        cells += `<i data-day="${k}" title="${fDate(dayT(k))}: ${v} messages" style="${v ? `background:color-mix(in srgb, ${sc.COLORS[0]} ${p}%, var(--bg-2))` : ''}"></i>`;
      }
      return `<div class="heat-month"><span class="lbl">${fMonth(mk, { month: 'short', year: '2-digit' })}</span>${cells}</div>`;
    }).join('');
    $('#heat').onclick = e => { const d = e.target.dataset.day; if (d && sc.S.days[d]) openDay(sc, d); };
  },

  clock(sc) {
    const R0 = 46, R1 = 128, cx = 150, cy = 150;
    const max = Math.max(1, ...sc.S.hours.flat());
    let bars = '';
    sc.S.hours.slice(0, 2).forEach((hrs, s) => hrs.forEach((v, h) => {
      const a = ((h + .5) / 24) * 2 * Math.PI - Math.PI / 2 + (s ? .06 : -.06);
      const r = R0 + (R1 - R0) * Math.sqrt(v / max);
      bars += `<line x1="${cx + R0 * Math.cos(a)}" y1="${cy + R0 * Math.sin(a)}" x2="${cx + r * Math.cos(a)}" y2="${cy + r * Math.sin(a)}" stroke="${colOf(sc, s)}" stroke-width="6" stroke-linecap="round" opacity=".9"><title>${esc(nameOf(sc, s))} · ${h}:00 · ${v}</title></line>`;
    }));
    const lbl = [[0, 'midnight'], [6, '6 am'], [12, 'noon'], [18, '6 pm']].map(([h, t]) => {
      const a = h / 24 * 2 * Math.PI - Math.PI / 2;
      return `<text x="${cx + (R1 + 14) * Math.cos(a)}" y="${cy + (R1 + 14) * Math.sin(a) + 4}" font-size="11" fill="var(--ink-3)" text-anchor="middle">${t}</text>`;
    }).join('');
    const tot = sc.S.hours[0].map((v, h) => sc.S.hours.reduce((a, x) => a + x[h], 0));
    const peak = tot.indexOf(Math.max(...tot));
    $('#clock').innerHTML = `<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><svg viewBox="-24 -6 348 312" width="270" height="242">
      <circle cx="${cx}" cy="${cy}" r="${R0 - 6}" fill="var(--bg-2)"/>${bars}${lbl}
      <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="20" font-weight="700" fill="var(--ink)" style="font-family:var(--serif)">${hourLabel(peak)}</text>
      <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="10" fill="var(--ink-3)">favourite hour</text></svg>
      <div class="muted" style="flex:1;min-width:180px">Most messages land around <b>${hourLabel(peak)}</b>.<br><br><b>${num(sc.S.night)}</b> messages were sent between midnight and 4 am.<br><br>Typical reply time:<br>${sc.P.map((p, s) => `<span style="color:${colOf(sc, s)}"><b>${esc(p)}</b></span> ${humanGap(sc.S.replyMedian[s])}`).join('<br>')}</div></div>`;
  },

  week(sc) {
    const names = [...Array(7)].map((_, i) => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short' }));
    const max = Math.max(1, ...sc.S.weekdays);
    $('#weekbars').innerHTML = `<div style="display:flex;flex-direction:column;gap:8px">${sc.S.weekdays.map((v, i) => `
      <div style="display:grid;grid-template-columns:40px 1fr 60px;gap:10px;align-items:center;font-size:13px"><span class="faint">${names[i]}</span>
      <div style="height:16px;border-radius:6px;background:linear-gradient(90deg,${sc.COLORS[0]},var(--accent));width:${v / max * 100}%"></div><span class="muted">${num(v)}</span></div>`).join('')}</div>
      <p class="muted" style="margin:16px 0 0">Longest streak: <b>${sc.S.streak[0]} day${sc.S.streak[0] === 1 ? '' : 's'} in a row</b>${sc.S.streak[1] ? `, ending ${fDate(dayT(sc.S.streak[1]))}` : ''}.</p>`;
  },
};
let pendingPhotoChapter = null;
function chapterOf(sc, i) { const c = sc.CHAPS.find(c => i >= c.from && i <= c.to); return c ? `Chapter ${c.num} · ${chapterTitle(sc, c)}` : sc.name; }

/* ================================================================== PHOTOS */
views.photos = {
  init(root) {
    const sc = SC;
    this.f = { ty: 'all', who: -1, ch: -1 };
    const groupSel = sc.kind === 'all'
      ? `<select class="chip" id="ph-ch"><option value="-1">Everyone</option>${TH.map((t, k) => [t, k]).filter(([t, k]) => threadScope(k).MED.some(m => VISUAL.has(m.ty))).map(([t, k]) => `<option value="${k}">With ${esc(t.name)}</option>`).join('')}</select>`
      : sc.CHAPS.length ? `<select class="chip" id="ph-ch"><option value="-1">All chapters</option>${sc.CHAPS.map((c, k) => `<option value="${k}">Chapter ${c.num}: ${esc(chapterTitle(sc, c))}</option>`).join('')}</select>` : '';
    root.innerHTML = `
      <div class="section-head"><div><div class="kicker">Gallery${sc.kind === 'all' ? '' : ' · ' + esc(sc.name)}</div><h2>Every photo & video</h2></div><p class="faint" id="ph-count" style="margin:0"></p></div>
      <div class="toolbar">
        <div class="chips" id="ph-ty">${[['all', 'All'], ['photo', 'Photos'], ['video', 'Videos'], ['gif', 'GIFs'], ['sticker', 'Stickers']].map(([k, l]) => `<button class="chip" data-ty="${k}">${l}</button>`).join('')}</div>
        <div class="chips" id="ph-who">${sc.kind === 'all'
          ? `<button class="chip" data-who="-1">Anyone</button><button class="chip" data-who="0"><span style="width:8px;height:8px;border-radius:50%;background:${ME_COLOR}"></span>You</button><button class="chip" data-who="-2">Them</button>`
          : `<button class="chip" data-who="-1">Both</button>${sc.P.map((p, s) => `<button class="chip" data-who="${s}"><span style="width:8px;height:8px;border-radius:50%;background:${colOf(sc, s)}"></span>${esc(s === 1 ? 'You' : p)}</button>`).join('')}`}</div>
        ${groupSel}
      </div>
      <div id="ph-groups"></div><div id="ph-sentinel" style="height:40px"></div>`;
    $('#ph-ty').onclick = e => { const b = e.target.closest('[data-ty]'); if (b) { this.f.ty = b.dataset.ty; this.render(); } };
    $('#ph-who').onclick = e => { const b = e.target.closest('[data-who]'); if (b) { this.f.who = +b.dataset.who; this.render(); } };
    if ($('#ph-ch')) $('#ph-ch').onchange = e => { this.f.ch = +e.target.value; this.render(); };
    this.io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) this.more(); }), { rootMargin: '1200px' });
    this.io.observe($('#ph-sentinel'));
    this.vio = new IntersectionObserver(es => es.forEach(en => { const v = en.target; if (en.isIntersecting) v.play().catch(() => {}); else v.pause(); }), { threshold: .3 });
    this.render();
  },
  teardown() { this.io?.disconnect(); this.vio?.disconnect(); },
  shown() {
    if (pendingPhotoChapter != null && this.f && $('#ph-ch')) { this.f.ch = pendingPhotoChapter; $('#ph-ch').value = pendingPhotoChapter; pendingPhotoChapter = null; this.render(); scrollTo(0, 0); }
  },
  render() {
    const sc = SC, f = this.f;
    $$('#ph-ty .chip').forEach(b => b.classList.toggle('on', b.dataset.ty === f.ty));
    $$('#ph-who .chip').forEach(b => b.classList.toggle('on', +b.dataset.who === f.who));
    const ch = sc.kind === 'thread' && f.ch >= 0 ? sc.CHAPS[f.ch] : null;
    this.list = sc.MED.map((m, i) => i).filter(i => {
      const m = sc.MED[i];
      if (!VISUAL.has(m.ty)) return false;
      if (f.ty === 'all' ? m.ty === 'sticker' : m.ty !== f.ty) return false;
      if (f.who >= 0 && m.s !== f.who) return false;
      if (f.who === -2 && m.s === 0) return false;
      if (ch && (m.m < ch.from || m.m > ch.to)) return false;
      if (sc.kind === 'all' && f.ch >= 0 && m.thr !== f.ch) return false;
      return true;
    });
    this.groups = [];
    let g = null;
    for (const i of this.list) { const k = monthKey(sc.MED[i].t); if (!g || g.k !== k) { g = { k, items: [] }; this.groups.push(g); } g.items.push(i); }
    this.shownGroups = 0;
    $('#ph-groups').innerHTML = '';
    $('#ph-count').textContent = `${num(this.list.length)} items`;
    this.more();
    if (!this.list.length) $('#ph-groups').innerHTML = '<p class="empty">Nothing matches these filters.</p>';
  },
  more() {
    if (!this.groups || this.shownGroups >= this.groups.length) return;
    const host = $('#ph-groups');
    const end = Math.min(this.groups.length, this.shownGroups + 3);
    for (; this.shownGroups < end; this.shownGroups++) {
      const g = this.groups[this.shownGroups];
      const sec = document.createElement('section');
      sec.className = 'month-group';
      sec.innerHTML = `<h3>${fMonth(g.k)} <small>${g.items.length} item${g.items.length > 1 ? 's' : ''}</small></h3><div class="masonry">${g.items.map(i => this.tile(i)).join('')}</div>`;
      host.appendChild(sec);
      $$('video.gif', sec).forEach(v => this.vio.observe(v));
    }
  },
  tile(i) {
    const sc = SC, m = sc.MED[i];
    const ratio = m.w && m.h ? `aspect-ratio:${m.w}/${m.h};` : '';
    let inner;
    if (m.np && m.th) inner = `<img src="${thumb(m)}" loading="lazy" alt="" style="${ratio}">`;
    else if (m.ty === 'gif') inner = `<video class="gif" src="${src(m)}" ${m.th ? `poster="${thumb(m)}"` : ''} muted loop playsinline preload="none" style="${ratio}"></video>`;
    else if (m.ty === 'video' && !m.th) inner = `<video src="${src(m)}#t=0.3" preload="metadata" muted playsinline style="${ratio || 'aspect-ratio:9/16;'}object-fit:cover"></video>`;
    else inner = `<img src="${thumb(m)}" loading="lazy" alt="" style="${ratio}">`;
    const badge = m.ty === 'video' ? `<span class="play-badge">▶ ${dur(m.dur)}</span>` : m.ty === 'gif' ? '<span class="play-badge">GIF</span>' : '';
    return `<div class="m ${m.ty}" data-idx="${i}" title="${fDate(m.t)} · ${esc(nameOf(sc, m.s))}${sc.kind === 'all' ? ' · with ' + esc(withWhom(sc, m)) : ''}">${inner}${m.ty !== 'sticker' ? `<span class="who" style="background:${colOf(sc, m.s)}"></span>` : ''}${badge}</div>`;
  },
};
$('#view-photos').addEventListener('click', e => {
  const t = e.target.closest('.m[data-idx]');
  if (t) { const v = views.photos; openLightbox(SC, v.list, v.list.indexOf(+t.dataset.idx)); }
});

/* ================================================================== PLACES */
views.places = {
  init(root) {
    const sc = SC;
    const pending = sc.LINKS.filter(l => l.k === 'place' && !l.ll);
    const at = `data-sc="${sc.id}"`;
    root.innerHTML = `
      <div class="section-head"><div><div class="kicker">Places${sc.kind === 'all' ? '' : ' · ' + esc(sc.name)}</div><h2>Where you were</h2></div>
        <div style="display:flex;gap:8px"><button class="btn primary" id="play-journey">▶ Play the journey</button></div></div>
      <div class="places-layout"><div id="map"></div><div class="place-list" id="place-list"></div></div>
      ${pending.length ? `<div class="shared-sec" style="margin-top:28px"><h3>${pending.length} more places</h3><p>These were shared as short Google Maps links. Build Muse with internet access to pin them on the map.</p>
        <div class="chips">${pending.slice(0, 80).map(l => `<span class="chip"><a href="${esc(l.u)}" target="_blank" rel="noopener" style="text-decoration:none">📍 ${esc(l.name || fDate(sc.M[l.m][T]))}</a> · <a href="#" data-context="${l.m}" ${at}>context</a></span>`).join('')}</div></div>` : ''}`;
    const places = sc.PLACES, list = $('#place-list');
    if (!places.length) { $('#map').innerHTML = '<p class="empty">No places with coordinates yet.</p>'; $('#play-journey').disabled = true; return; }
    const groups = new Map();
    places.forEach((p, k) => { const key = p.ll.map(v => v.toFixed(4)).join(','); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(k); });
    list.innerHTML = places.map((p, k) => `<div class="card place" data-k="${k}"><span class="dot" style="background:${colOf(sc, p.s)}"></span><div><b>${esc(p.name || (p.src === 'photo' ? 'Photo location' : 'Shared location'))}</b><small>${fLong(sc.M[p.m][T])} · ${esc(nameOf(sc, p.s))}${sc.kind === 'all' ? ' · with ' + esc(withWhom(sc, p)) : ''}</small></div></div>`).join('');
    list.onclick = e => { const c = e.target.closest('[data-k]'); if (c) this.focus(+c.dataset.k); };
    if (!window.L) { $('#map').innerHTML = '<p class="empty">The map needs an internet connection (map tiles). The list still works.</p>'; return; }
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const map = this.map = L.map('map', { zoomControl: true, scrollWheelZoom: true });
    L.tileLayer(`https://{s}.basemaps.cartocdn.com/${dark ? 'dark_all' : 'rastertiles/voyager'}/{z}/{x}/{y}{r}.png`, {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO', subdomains: 'abcd', maxZoom: 19 }).addTo(map);
    this.markers = [];
    groups.forEach(ks => {
      const p = places[ks[0]];
      const mk = L.circleMarker(p.ll, { radius: 7 + Math.min(8, ks.length * 1.5), color: '#fff', weight: 2, fillColor: colOf(sc, p.s), fillOpacity: .9 }).addTo(map);
      mk.bindPopup(() => this.popup(sc, ks), { maxWidth: 280 });
      ks.forEach(k => { this.markers[k] = mk; });
    });
    map.fitBounds(L.latLngBounds(places.map(p => p.ll)).pad(0.15));
    $('#play-journey').onclick = () => this.play();
  },
  teardown() { clearInterval(this.timer); this.timer = null; this.map?.remove(); this.map = null; },
  shown() { if (this.map) setTimeout(() => this.map.invalidateSize(), 60); },
  popup(sc, ks) {
    const p = sc.PLACES[ks[0]];
    const near = [];
    ks.forEach(k => { const t = sc.M[sc.PLACES[k].m][T]; sc.MED.forEach((m, i) => { if (m.ty === 'photo' && Math.abs(m.t - t) < 6 * 3600 && near.length < 4 && !near.includes(i) && (sc.kind !== 'all' || m.thr === p.thr)) near.push(i); }); });
    if (p.a != null && !near.includes(p.a)) near.unshift(p.a);
    return `<b>${esc(p.name || 'Shared location')}</b>${sc.kind === 'all' ? `<br><small>with ${esc(withWhom(sc, p))}</small>` : ''}<br>${ks.map(k => `${fDate(sc.M[sc.PLACES[k].m][T])} · ${esc(nameOf(sc, sc.PLACES[k].s))}`).join('<br>')}
      ${near.length ? `<div class="pop-thumbs">${near.slice(0, 4).map(i => `<img src="${thumb(sc.MED[i])}" data-media="${i}" data-sc="${sc.id}" data-list='${JSON.stringify(near)}' alt="">`).join('')}</div>` : ''}
      <div style="margin-top:6px"><a href="#" data-context="${p.m}" data-sc="${sc.id}">Read the conversation</a> · <a href="https://maps.google.com/?q=${p.ll.join(',')}" target="_blank" rel="noopener">Google Maps ↗</a></div>`;
  },
  focus(k) {
    $$('.place').forEach(e => e.classList.toggle('on', +e.dataset.k === k));
    $(`.place[data-k="${k}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (!this.map) return;
    this.map.flyTo(SC.PLACES[k].ll, Math.max(this.map.getZoom(), 13), { duration: 1.2 });
    setTimeout(() => this.markers[k]?.openPopup(), 1250);
  },
  play() {
    const btn = $('#play-journey');
    if (this.timer) { clearInterval(this.timer); this.timer = null; btn.textContent = '▶ Play the journey'; return; }
    btn.textContent = '■ Stop';
    if (this.line) this.line.remove();
    this.line = L.polyline([], { color: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), weight: 3, opacity: .8, dashArray: '6 6' }).addTo(this.map);
    let k = 0;
    const stepFn = () => {
      if (k >= SC.PLACES.length) { clearInterval(this.timer); this.timer = null; btn.textContent = '▶ Play the journey'; return; }
      this.line.addLatLng(SC.PLACES[k].ll); this.focus(k); k++;
    };
    stepFn(); this.timer = setInterval(stepFn, 2800);
  },
};

/* ================================================================== VOICE */
views.voice = {
  init(root) {
    const sc = SC;
    const total = sc.audios.reduce((a, i) => a + (sc.MED[i].dur || 0), 0);
    root.innerHTML = `
      <div class="section-head"><div><div class="kicker">Voice notes${sc.kind === 'all' ? '' : ' · ' + esc(sc.name)}</div><h2>Hear it again</h2>
        <p class="muted" style="margin:6px 0 0">${sc.audios.length} voice notes${total ? ` · ${Math.round(total / 60)} minutes in total` : ''}</p></div>
        <div style="display:flex;gap:8px">${sc.audios.length ? '<button class="btn primary" id="vn-all">▶ Play all</button>' : ''}</div></div>
      <div class="voice-grid" id="vn-grid">${sc.audios.map(i => this.card(sc, i)).join('') || '<p class="empty">No voice notes here.</p>'}</div>`;
    this.cache = {};
    this.io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { this.io.unobserve(en.target); this.wave(sc, +en.target.dataset.i); } }), { rootMargin: '200px' });
    $$('#vn-grid canvas').forEach(c => this.io.observe(c));
    $('#vn-grid').addEventListener('click', e => {
      const b = e.target.closest('.vn-play'); if (b) { this.queue = null; Player.toggle(sc, +b.dataset.i); return; }
      const c = e.target.closest('canvas');
      if (c) {
        const i = +c.dataset.i, r = c.getBoundingClientRect(); Player.play(sc, i);
        const seek = () => { if (Player.audio.duration) Player.audio.currentTime = (e.clientX - r.left) / r.width * Player.audio.duration; };
        if (Player.audio.readyState) seek(); else Player.audio.addEventListener('loadedmetadata', seek, { once: true });
      }
    });
    $('#vn-all')?.addEventListener('click', () => { this.queue = sc.audios.slice(); Player.play(sc, this.queue.shift()); });
    if (!this.listening) {
      this.listening = true;
      const upd = (cur, audio) => {
        if (!this.sc) return;
        $$('#vn-grid .vn').forEach(card => {
          const i = +card.dataset.i, mine = cur === this.sc.id + ':' + i, on = mine && !audio.paused;
          card.classList.toggle('playing', mine);
          $('.vn-play', card).textContent = on ? '❚❚' : '▶';
          if (mine || card.dataset.p) { this.draw(this.sc, i, mine && audio.duration ? audio.currentTime / audio.duration : 0); card.dataset.p = mine ? 1 : ''; }
        });
      };
      upd.ended = () => { if (this.queue && this.queue.length) Player.play(this.sc, this.queue.shift()); };
      Player.on(upd);
    }
    this.sc = sc;
  },
  teardown() { this.io?.disconnect(); this.queue = null; this.sc = null; },
  card(sc, i) {
    const m = sc.MED[i];
    const [tsc, li] = mediaCtx(sc, i), lm = tsc.MED[li].m;
    let before = null, after = null;
    for (let k = lm - 1; k >= Math.max(0, lm - 12); k--) if (tsc.M[k][KIND] === 'text') { before = tsc.M[k]; break; }
    for (let k = lm + 1; k < Math.min(tsc.M.length, lm + 12); k++) if (tsc.M[k][KIND] === 'text') { after = tsc.M[k]; break; }
    const line = x => `<b style="color:${colOf(tsc, x[WHO])}">${esc(nameOf(tsc, x[WHO]))}:</b> ${esc(x[TXT].slice(0, 140))}`;
    return `<div class="card vn" data-i="${i}">
      <div class="vn-top"><button class="vn-play" data-i="${i}" style="background:${colOf(sc, m.s)}" aria-label="Play">▶</button>
        <div style="flex:1;min-width:0"><b>${esc(nameOf(sc, m.s))}</b>${sc.kind === 'all' ? ` <span class="faint" style="font-size:13px">with ${esc(tsc.name)}</span>` : ''}<div class="faint" style="font-size:13px">${fDate(m.t)} · ${fTime(m.t)}${m.dur ? ` · ${dur(m.dur)}` : ''}</div></div>
        <button class="chip" data-context="${lm}" data-sc="${tsc.id}" title="Read around it">💬</button></div>
      <canvas data-i="${i}" width="600" height="88"></canvas>
      ${before || after ? `<div class="ctx">${before ? line(before) + '<br>' : ''}${after ? line(after) : ''}</div>` : ''}
    </div>`;
  },
  async wave(sc, i) {
    const N = 64;
    let peaks;
    try {
      const buf = await (await fetch(Player.url(sc, i))).arrayBuffer();
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const audio = await ctx.decodeAudioData(buf);
      ctx.close();
      const ch = audio.getChannelData(0), size = Math.floor(ch.length / N);
      peaks = [];
      for (let b = 0; b < N; b++) { let mx = 0; for (let j = b * size; j < (b + 1) * size; j += 16) mx = Math.max(mx, Math.abs(ch[j])); peaks.push(mx); }
      const top = Math.max(...peaks) || 1; peaks = peaks.map(v => .12 + .88 * v / top);
    } catch { peaks = Array.from({ length: N }, (_, b) => .2 + .7 * seeded(i * 100 + b)); }
    this.cache[i] = peaks;
    if (this.sc === sc) this.draw(sc, i, 0);
  },
  draw(sc, i, prog) {
    const c = $(`#vn-grid canvas[data-i="${i}"]`), peaks = this.cache[i];
    if (!c || !peaks) return;
    const g = c.getContext('2d'), W = c.width, H = c.height, bw = W / peaks.length;
    g.clearRect(0, 0, W, H);
    const on = colOf(sc, sc.MED[i].s), off = getComputedStyle(document.documentElement).getPropertyValue('--line').trim();
    peaks.forEach((v, b) => { g.fillStyle = b / peaks.length < prog ? on : off; const h = v * H; g.beginPath(); if (g.roundRect) g.roundRect(b * bw + 2, (H - h) / 2, bw - 4, h, 3); else g.rect(b * bw + 2, (H - h) / 2, bw - 4, h); g.fill(); });
  },
};

/* ================================================================== SHARED */
function spotifyId(u) { const m = u.match(/open\.spotify\.com\/(?:intl-\w+\/)?(track|episode|playlist|album)\/([A-Za-z0-9]+)/); return m ? m.slice(1) : null; }
function songRow(sc, l) {
  const sp = spotifyId(l.u);
  const title = l.title || (l.u.includes('spotify') ? 'Spotify track' : l.u.includes('soundcloud') ? 'SoundCloud track' : 'Song');
  return `<div class="song-row">
    <div class="art" ${l.img ? `style="background-image:url('${esc(l.img)}')"` : ''}>${l.img ? '' : '♫'}</div>
    <div style="min-width:0"><b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</b><small class="faint">${l.by ? esc(l.by) + ' · ' : ''}<span style="color:${colOf(sc, l.s)}">${esc(nameOf(sc, l.s))}</span>${sc.kind === 'all' ? ' · with ' + esc(withWhom(sc, l)) : ''} · ${fDate(sc.M[l.m][T])}</small></div>
    <div style="display:flex;gap:4px">${sp ? `<button class="chip" data-embed="${sp.join('/')}" title="Play here">▶</button>` : ''}<a class="chip" href="${esc(l.u)}" target="_blank" rel="noopener" title="Open">↗</a><button class="chip" data-context="${l.m}" data-sc="${sc.id}" title="Read around it">💬</button></div>
  </div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-embed]');
  if (!b) return;
  const row = b.closest('.song-row'), ex = $('.embed', row);
  if (ex) { ex.remove(); return; }
  row.insertAdjacentHTML('beforeend', `<div class="embed"><iframe src="https://open.spotify.com/embed/${b.dataset.embed}?utm_source=generator" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe></div>`);
});
function openSongs(sc, c) {
  const list = c.songs.map(j => sc.LINKS[j]);
  openDrawer(`<div class="kicker">Chapter ${c.num} · Soundtrack</div><h2>${esc(chapterTitle(sc, c))}</h2><p class="muted">${list.length} songs shared in this chapter</p>${list.map(l => songRow(sc, l)).join('')}`);
}

views.shared = {
  init(root) {
    const sc = SC, at = `data-sc="${sc.id}"`;
    const by = k => sc.LINKS.filter(l => l.k === k);
    const tiktok = by('tiktok'), yt = by('youtube'), insta = by('instagram'), stays = [...by('stay'), ...by('ride')], watch = by('watch'), web = by('web'), spot = by('spotify');
    const allSongs = [...sc.songs, ...spot];
    const files = sc.MED.map((m, i) => i).filter(i => sc.MED[i].ty === 'contact' || sc.MED[i].ty === 'file');
    const deleted = sc.M.filter(m => m[KIND] === 'deleted').length;
    const sec = (title, sub, body) => `<section class="shared-sec"><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}${body}</section>`;
    const meta = l => `${l.by ? esc(l.by) + ' · ' : ''}${esc(nameOf(sc, l.s))}${sc.kind === 'all' ? ' · with ' + esc(withWhom(sc, l)) : ''} · ${fDate(sc.M[l.m][T])}`;
    const cardLink = (l, tall) => `<a class="card lcard${tall ? ' tall' : ''}" href="${esc(l.u)}" target="_blank" rel="noopener">
      <div class="lthumb" ${l.img ? `style="background-image:url('${esc(l.img)}')"` : ''}>${l.img ? '' : linkIcon(l.k)}</div>
      <div class="lbody"><b>${esc(l.title || prettyUrl(l.u))}</b><small>${meta(l)}</small></div></a>`;
    const limited = (arr, n, fn, id) => arr.slice(0, n).map(fn).join('') + (arr.length > n ? `</div><button class="btn more" data-more="${id}">Show all ${arr.length}</button><div>` : '');
    const domains = {};
    web.forEach(l => { const d = prettyUrl(l.u).split('/')[0]; domains[d] = (domains[d] || 0) + 1; });
    const callRows = sc.CALLS.map(c => { const [tsc, li] = msgCtx(sc, c.m); return `<div class="card call"><span class="ic">${/video/i.test(c.x) ? '🎥' : /missed|declined/i.test(c.x) ? '📵' : '📞'}</span><div style="flex:1"><b>${esc(c.x)}</b><div class="faint" style="font-size:13px">${fLong(sc.M[c.m][T])} · ${fTime(sc.M[c.m][T])} · ${esc(nameOf(sc, sc.M[c.m][WHO]))}${sc.kind === 'all' ? ' · with ' + esc(tsc.name) : ''}</div></div><button class="chip" data-context="${li}" data-sc="${tsc.id}">💬</button></div>`; });
    root.innerHTML = `
      <div class="section-head"><div><div class="kicker">Everything else${sc.kind === 'all' ? '' : ' · ' + esc(sc.name)}</div><h2>What you shared</h2></div></div>
      ${allSongs.length ? sec(`Soundtrack · ${allSongs.length}`, 'Every song you sent each other. Press ▶ to play it here.', `<div class="songs" id="songs-list">${limited(allSongs, 30, l => songRow(sc, l), 'songs')}</div>`) : ''}
      ${tiktok.length ? sec(`TikToks · ${tiktok.length}`, 'The videos you kept sending each other.', `<div class="cards-row" id="tt-list">${limited(tiktok, 18, l => cardLink(l, true), 'tt')}</div>`) : ''}
      ${yt.length || insta.length ? sec(`Videos & posts · ${yt.length + insta.length}`, 'YouTube and Instagram.', `<div class="cards-row">${[...yt, ...insta].map(l => cardLink(l)).join('')}</div>`) : ''}
      ${stays.length ? sec(`Trips, stays & rides · ${stays.length}`, 'Airbnbs, bookings and rides that came up.', `<div class="cards-row">${stays.map(l => cardLink(l)).join('')}</div>`) : ''}
      ${watch.length ? sec(`Things to watch · ${watch.length}`, '', `<div class="cards-row">${watch.map(l => cardLink(l)).join('')}</div>`) : ''}
      ${sc.CALLS.length ? sec(`Calls · ${sc.CALLS.length}`, 'From the chats and your call log.', `<div class="calls" id="calls-list">${callRows.slice(0, 40).join('')}</div>${callRows.length > 40 ? `<button class="btn more" data-more="calls">Show all ${callRows.length}</button>` : ''}`) : ''}
      ${web.length ? sec(`Other links · ${web.length}`, 'Grouped by website.', `<div class="chips">${Object.entries(domains).sort((a, b) => b[1] - a[1]).map(([d, n]) => `<button class="chip" data-domain="${esc(d)}">${esc(d)} · ${n}</button>`).join('')}</div><div id="domain-list" style="margin-top:12px"></div>`) : ''}
      ${files.length ? sec('Files & contacts', '', `<div class="chips">${files.map(i => `<a class="chip" href="${src(sc.MED[i])}" download>📎 ${esc(sc.MED[i].f.replace(/^\d+-/, ''))}</a>`).join('')}</div>`) : ''}
      ${deleted ? `<p class="faint">…and ${deleted} messages that were deleted.</p>` : ''}
      ${!allSongs.length && !tiktok.length && !sc.CALLS.length && !web.length ? '<p class="empty">Nothing shared here yet.</p>' : ''}`;
    root.onclick = e => {
      const m = e.target.closest('[data-more]');
      if (m) {
        const id = m.dataset.more;
        if (id === 'songs') $('#songs-list').innerHTML = allSongs.map(l => songRow(sc, l)).join('');
        if (id === 'tt') $('#tt-list').innerHTML = tiktok.map(l => cardLink(l, true)).join('');
        if (id === 'calls') $('#calls-list').innerHTML = callRows.join('');
        m.remove();
      }
      const d = e.target.closest('[data-domain]');
      if (d) $('#domain-list').innerHTML = web.filter(l => prettyUrl(l.u).startsWith(d.dataset.domain)).map(l => `<div class="song-row"><div class="art">🔗</div><div style="min-width:0"><b style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(l.title || l.u)}</b><small class="faint">${meta(l)}</small></div><div style="display:flex;gap:4px"><a class="chip" href="${esc(l.u)}" target="_blank" rel="noopener">↗</a><button class="chip" data-context="${l.m}" ${at}>💬</button></div></div>`).join('');
    };
  },
};

/* ================================================================== STORY */
const Story = (() => {
  const el = $('#story'), stage = $('#story-stage'), bars = $('#story-bars');
  let cards = [], i = 0, t0 = 0, elapsed = 0, paused = false, raf = 0;
  const api = { on: false };
  const yearsOf = (a, b) => { const y = (b - a) / (365.25 * 86400); return y >= 1.5 ? `${y.toFixed(1)} years` : `${Math.max(1, Math.round(y * 12))} months`; };

  function everyoneCards() {
    const sc = allScope(), S = sc.S, c = [];
    const full = x => x ? fullSrc(x) : '';
    const pick = f => sc.photos.length ? sc.MED[sc.photos[Math.min(sc.photos.length - 1, Math.floor(sc.photos.length * f))]] : null;
    const first = sc.M[0][T], last = sc.M.at(-1)[T];
    c.push({ bg: full(pick(.55)), hold: true, html: `<div class="eyebrow">Muse</div><h1>Your people</h1><p>${fDate(first)} – ${fDate(last)} · ${TH.length} conversation${TH.length > 1 ? 's' : ''}</p><button class="start-btn" data-begin>Begin ▶</button>` });
    c.push({ html: `<div class="eyebrow">Over ${yearsOf(first, last)}</div><div class="big">${num(sc.M.length)}</div><h2>messages</h2><p>with ${TH.map(t => esc(t.name)).join(', ')}</p>` });
    const ranked = TH.map((t, k) => [t, t.messages.length, k]).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const top = ranked[0][1];
    c.push({ html: `<div class="eyebrow">Who you talk to most</div><div class="rank">${ranked.map(([t, n], r) => `<div><span class="rk">${r + 1}</span><span class="nm">${esc(t.name)}</span><span class="bar"><i style="width:${n / top * 100}%;background:${t.color}"></i></span><span class="ct">${num(n)}</span></div>`).join('')}</div>`, ms: 8000 });
    const [bd, bdn] = S.busiestDay;
    if (bd) {
      const who = TH.map(t => [t, t.stats.days[bd] || 0]).sort((a, b) => b[1] - a[1])[0];
      c.push({ html: `<div class="eyebrow">Your busiest day</div><h2>${fLong(dayT(bd))}</h2><div class="big" style="font-size:clamp(56px,12vw,120px)">${num(bdn)}</div><p>messages, mostly with <b style="color:${who[0].color}">${esc(who[0].name)}</b></p>` });
    }
    const mk = Object.keys(S.months).sort();
    if (mk.length > 2) {
      const mx = maxOf(mk.map(k => S.months[k][0]));
      c.push({ html: `<div class="eyebrow">Your loudest month</div><h2>${fMonth(S.peakMonth[0])}</h2><p>${num(S.peakMonth[1])} messages</p><div class="bars">${mk.map(k => `<i class="${k === S.peakMonth[0] ? 'pk' : ''}" style="height:${Math.max(2, S.months[k][0] / mx * 100)}%"></i>`).join('')}</div>` });
    }
    const tot = S.hours[0].map((v, h) => S.hours.reduce((a, x) => a + x[h], 0));
    c.push({ html: `<div class="eyebrow">Your favourite time to talk</div><div class="big">${hourLabel(tot.indexOf(Math.max(...tot)))}</div>${S.night ? `<p>${num(S.night)} messages after midnight 🌙</p>` : ''}` });
    if (S.topEmojiAll.length) c.push({ html: `<div class="eyebrow">Said with emoji</div><div class="emo">${S.topEmojiAll.slice(0, 6).map(e => e[0]).join('')}</div>` });
    ranked.slice(0, 6).forEach(([t, n, k]) => {
      const ts = threadScope(k);
      const cover = ts.photos.length ? ts.MED[ts.photos[Math.floor(ts.photos.length * .4)]] : null;
      c.push({ bg: full(cover), html: `<div class="eyebrow">${srcBadges(t.sources)}</div><h1 style="color:#fff">${esc(t.name)}</h1><p>${fDate(t.messages[0][T])} – ${fDate(t.messages.at(-1)[T])}</p><p>${num(n)} messages · ${num(ts.S.activeDays)} days${ts.photos.length ? ` · ${num(ts.photos.length)} photos` : ''}</p><div class="story-cta"><button class="start-btn" data-person="${k}">Open ${esc(t.name)}’s story</button></div>` });
    });
    c.push({ bg: full(pick(.9)), hold: true, html: `<h2>Everyone, side by side.</h2><p>Open the lanes to see who you were talking to, and when.</p><div class="story-cta"><button class="start-btn" data-go="all/timeline">Open the lanes</button><button class="start-btn ghost" data-go="all/photos">See all photos</button></div>` });
    return c;
  }

  function personCards(sc) {
    const S = sc.S, P = sc.P, c = [];
    const full = x => x ? fullSrc(x) : '';
    const pick = (arr, f = .5) => arr.length ? sc.MED[arr[Math.min(arr.length - 1, Math.floor(arr.length * f))]] : null;
    const first = sc.M[0][T], last = sc.M.at(-1)[T];
    c.push({ bg: full(pick(sc.photos, .62)), hold: true, html: `<div class="eyebrow">A story in ${num(S.messages)} messages · ${sc.sources.map(s => SRC_LABEL[s]).join(' + ')}</div><h1>${esc(P[0])}<br><span style="font-weight:400;font-style:italic;opacity:.75">&amp;</span> ${esc(P[1])}</h1><p>${fDate(first)} – ${fDate(last)}</p><button class="start-btn" data-begin>Begin ▶</button>` });
    const firsts = sc.M.filter(m => m[KIND] === 'text' && m[TXT]).slice(0, 3);
    if (firsts.length) c.push({ html: `<div class="eyebrow">${fLong(firsts[0][T])} · ${fTime(firsts[0][T])}</div><h2>It started like this</h2>${firsts.map(m => `<p class="quote">“${esc(m[TXT].slice(0, 120))}”<br><span style="font:500 14px var(--sans);opacity:.7">${esc(nameOf(sc, m[WHO]))}</span></p>`).join('')}`, ms: 8000 });
    const fp = sc.photos.length ? sc.MED[sc.photos[0]] : null;
    if (fp) c.push({ bg: full(fp), html: `<div class="eyebrow">The first photo</div><h2>${fDate(fp.t)}</h2><p>sent by ${esc(nameOf(sc, fp.s))}</p>` });
    c.push({ html: `<div class="eyebrow">Over ${yearsOf(first, last)}</div><div class="big">${num(S.messages)}</div><h2>messages</h2><p>on ${num(S.activeDays)} different days · ${num(S.words.reduce((a, b) => a + b, 0))} words</p>` });
    c.push({ html: `<div class="eyebrow">Who talked more?</div><div class="versus">${P.map((p, s) => `<div style="box-shadow:inset 0 -4px 0 ${colOf(sc, s)}"><span>${esc(p)}</span><b>${num(S.bySender[s])}</b><span style="opacity:.75">messages · ${num(S.words[s])} words<br>replies in ${humanGap(S.replyMedian[s])}</span></div>`).join('')}</div>
      <p>${S.bySender[0] === S.bySender[1] ? 'A perfect tie.' : `${esc(P[S.bySender[0] > S.bySender[1] ? 0 : 1])} sent ${num(Math.abs(S.bySender[0] - S.bySender[1]))} more.`}</p>`, ms: 8000 });
    const [bd, bdn] = S.busiestDay;
    if (bd) {
      const bp = (sc.mediaByDay[bd] || []).filter(i => sc.MED[i].ty === 'photo');
      c.push({ bg: bp.length ? full(sc.MED[bp[0]]) : '', html: `<div class="eyebrow">The busiest day</div><h2>${fLong(dayT(bd))}</h2><div class="big" style="font-size:clamp(56px,12vw,120px)">${num(bdn)}</div><p>messages in a single day</p>` });
    }
    const mk = Object.keys(S.months).sort();
    if (mk.length > 2) {
      const mx = maxOf(mk.map(k => S.months[k][0]));
      c.push({ html: `<div class="eyebrow">The peak</div><h2>${fMonth(S.peakMonth[0])}</h2><p>${num(S.peakMonth[1])} messages that month</p><div class="bars">${mk.map(k => `<i class="${k === S.peakMonth[0] ? 'pk' : ''}" style="height:${Math.max(2, S.months[k][0] / mx * 100)}%"></i>`).join('')}</div>` });
    }
    const pm = S.photoMonth[0];
    if (pm && S.photoMonth[1] > 3) {
      const inM = sc.photos.filter(i => monthKey(sc.MED[i].t) === pm);
      const six = [0, 1, 2, 3, 4, 5].map(k => inM[Math.floor(k * inM.length / 6)]).filter(x => x != null);
      if (six.length) c.push({ html: `<div class="eyebrow">The most photographed month</div><h2>${fMonth(pm)}</h2><div class="collage">${six.map(i => `<img src="${thumb(sc.MED[i])}" alt="">`).join('')}</div><p>${num(S.photoMonth[1])} photos, videos and stickers</p>` });
    }
    const tot = S.hours[0].map((v, h) => S.hours.reduce((a, x) => a + x[h], 0));
    c.push({ html: `<div class="eyebrow">Your favourite time</div><div class="big">${hourLabel(tot.indexOf(Math.max(...tot)))}</div><p>is when most messages were sent.</p>${S.night ? `<p>${num(S.night)} were sent after midnight 🌙</p>` : ''}` });
    if (S.topWords.some(w => w.length)) c.push({ html: `<div class="eyebrow">In your own words</div><div class="versus">${P.map((p, s) => `<div><span style="color:${colOf(sc, s)};font-weight:700">${esc(p)}</span><div style="font:600 clamp(18px,3vw,26px)/1.35 var(--serif);margin-top:8px">${S.topWords[s].slice(0, 6).map(w => esc(w[0])).join('<br>')}</div></div>`).join('')}</div>`, ms: 8000 });
    if (S.topEmoji.some(e => e.length)) c.push({ html: `<div class="eyebrow">Said with emoji</div>${P.map((p, s) => S.topEmoji[s].length ? `<div><p style="color:${colOf(sc, s)};font-weight:700">${esc(p)}</p><div class="emo">${S.topEmoji[s].slice(0, 5).map(e => e[0]).join('')}</div></div>` : '').join('')}` });
    if (sc.audios.length) {
      const longest = sc.audios.slice().sort((a, b) => (sc.MED[b].dur || 0) - (sc.MED[a].dur || 0))[0];
      c.push({ html: `<div class="eyebrow">Voice notes</div><div class="big">${sc.audios.length}</div><p>times you said it out loud</p><button class="start-btn" data-story-voice="${longest}">▶ Play ${sc.MED[longest].dur ? `the longest (${dur(sc.MED[longest].dur)})` : 'one'}</button><p style="font-size:14px;opacity:.7">${esc(nameOf(sc, sc.MED[longest].s))} · ${fDate(sc.MED[longest].t)}</p>` });
    }
    if (sc.CALLS.length) c.push({ html: `<div class="eyebrow">Calls</div><div class="big">${sc.CALLS.length}</div><p>calls between you${sc.CALLS.filter(x => /missed/i.test(x.x)).length ? `, ${sc.CALLS.filter(x => /missed/i.test(x.x)).length} of them missed` : ''}</p>` });
    if (sc.songs.length) {
      const titled = sc.songs.filter(l => l.title).slice(0, 5);
      c.push({ html: `<div class="eyebrow">Your soundtrack</div><div class="big">${sc.songs.length}</div><p>songs shared</p>${titled.length ? `<div style="display:flex;flex-direction:column;gap:8px;width:min(460px,90vw);text-align:left">${titled.map(l => `<div style="display:flex;gap:12px;align-items:center;background:rgba(255,255,255,.08);border-radius:12px;padding:8px">${l.img ? `<img src="${esc(l.img)}" style="width:44px;height:44px;border-radius:6px;object-fit:cover" alt="">` : '♫'}<div><b>${esc(l.title)}</b><div style="opacity:.7;font-size:13px">${esc(l.by || '')}</div></div></div>`).join('')}</div>` : ''}` });
    }
    const placeLinks = sc.LINKS.filter(l => l.k === 'place').length;
    if (placeLinks || sc.PLACES.length) c.push({ bg: full(pick(sc.photos, .35)), html: `<div class="eyebrow">Places</div><div class="big">${Math.max(placeLinks, sc.PLACES.length)}</div><p>locations shared with each other</p>` });
    if (S.streak[0] > 2) c.push({ html: `<div class="eyebrow">The longest streak</div><div class="big">${S.streak[0]}</div><p>days in a row without missing one${S.streak[1] ? `, until ${fDate(dayT(S.streak[1]))}` : ''}</p>` });
    if (sc.CHAPS.length) c.push({ html: `<div class="eyebrow">In ${sc.CHAPS.length} chapter${sc.CHAPS.length > 1 ? 's' : ''}</div><div class="chap-list">${sc.CHAPS.map(ch => `<div>${ch.cover != null ? `<img src="${thumb(sc.MED[ch.cover])}" alt="">` : '<span></span>'}<span><b style="font-family:var(--serif);font-size:19px">${esc(chapterTitle(sc, ch))}</b><br><span style="opacity:.7;font-size:13px">${rangeLabel(ch)} · ${num(ch.n)} messages</span></span></div>`).join('')}</div>`, ms: 8000 });
    c.push({ bg: full(pick(sc.photos, .9)), hold: true, html: `<h2>Every moment is still here.</h2><p>Explore the timeline, the photos, the places and the voices.</p><div class="story-cta"><button class="start-btn" data-go="${sc.id}/timeline">Open the timeline</button><button class="start-btn ghost" data-go="${sc.id}/photos">See the photos</button></div>` });
    return c;
  }

  function render() {
    const c = cards[i];
    stage.innerHTML = `<div class="scard">${c.bg ? `<div class="bg" style="background-image:url('${c.bg}')"></div>` : ''}${c.html}</div>`;
    $$('i b', bars).forEach((b, k) => { b.style.width = k < i ? '100%' : '0'; });
    elapsed = 0; t0 = performance.now();
    if (cards[i + 1]?.bg) { const im = new Image(); im.src = cards[i + 1].bg; }
  }
  function tick(now) {
    if (!api.on) return;
    if (!paused && !cards[i].hold) {
      elapsed += now - t0;
      const ms = cards[i].ms || 6500;
      const bar = $$('i b', bars)[i]; if (bar) bar.style.width = Math.min(100, elapsed / ms * 100) + '%';
      if (elapsed >= ms) next();
    }
    t0 = now;
    raf = requestAnimationFrame(tick);
  }
  function next() { if (i < cards.length - 1) { i++; render(); } }
  function prev() { if (i > 0) { i--; render(); } }
  function open(sc = SC, custom = null) {
    api.sc = sc;
    cards = custom || (sc.kind === 'all' ? everyoneCards() : personCards(sc)); i = 0; paused = false;
    bars.innerHTML = cards.map(() => '<i><b></b></i>').join('');
    el.classList.add('on'); el.setAttribute('aria-hidden', 'false'); api.on = true;
    document.body.style.overflow = 'hidden';
    render(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    if (!custom) store.set('seenStory', true);
  }
  function close(go) {
    el.classList.remove('on'); el.setAttribute('aria-hidden', 'true'); api.on = false;
    document.body.style.overflow = ''; cancelAnimationFrame(raf); Player.stop();
    if (go) location.hash = go;
  }
  stage.addEventListener('click', e => {
    if (e.target.closest('[data-begin]')) { cards[0].hold = false; next(); return; }
    const v = e.target.closest('[data-story-voice]');
    if (v) { paused = true; Player.toggle(api.sc, +v.dataset.storyVoice); return; }
    const p = e.target.closest('[data-person]');
    if (p) { close(`p${p.dataset.person}/timeline`); setTimeout(() => open(threadScope(+p.dataset.person)), 80); return; }
    const g = e.target.closest('[data-go]');
    if (g) close(g.dataset.go);
  });
  Player.on(Object.assign(() => {}, { ended: () => { if (api.on) paused = false; } }));
  $('#story-next').onclick = () => { if (i === 0) cards[0].hold = false; next(); };
  $('#story-prev').onclick = prev;
  $('#story-close').onclick = () => close();
  let holdT = 0;
  el.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; holdT = setTimeout(() => { paused = true; }, 220); });
  el.addEventListener('pointerup', () => { clearTimeout(holdT); if (paused && Player.audio.paused) paused = false; });
  api.open = open;
  api.key = e => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') { if (i === 0) cards[0].hold = false; next(); }
    else if (e.key === 'ArrowLeft') prev();
    else if (e.key === ' ') { e.preventDefault(); paused = !paused; }
  };
  return api;
})();
$('#open-story').onclick = () => Story.open();
$('#open-search').onclick = () => Search.open({ k: SC && SC.kind === 'thread' ? SC.k : -1 });
$('#tool-saved').onclick = () => { document.body.classList.remove('side-open'); Saved.open(); };
$('#tool-review').onclick = e => Review.pick(SC, e.currentTarget);

/* ------------------------------------------------------------------ this device's own choices (not synced to the Mac) */
const local = {
  get(k, d) { try { const v = localStorage.getItem('muse.' + k); return v == null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('muse.' + k, v); } catch { /* storage unavailable */ } },
};
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, ms));
const loadScenes = () => (loadScenes.p ||= import('./scenes.js'));

/* ------------------------------------------------------------------ small helpers for search, saving and reading */
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const hashText = s => { let h = 2166136261; s = String(s || ''); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function markTerms(html, terms) {
  if (!terms || !terms.length) return html;
  const re = new RegExp(`(<[^>]+>)|(${terms.map(reEsc).join('|')})`, 'gi');
  return html.replace(re, (m, tag) => tag ? tag : `<mark>${m}</mark>`);
}
function snippet(text, terms, len = 150) {
  const t = String(text || ''); if (t.length <= len || !terms?.length) return t.length > len ? t.slice(0, len) + '…' : t;
  const f = fold(t); let at = -1;
  for (const w of terms) { const k = f.indexOf(fold(w)); if (k >= 0 && (at < 0 || k < at)) at = k; }
  if (at < 0) return t.slice(0, len) + '…';
  const a = Math.max(0, at - Math.floor(len / 3));
  return (a ? '…' : '') + t.slice(a, a + len) + (a + len < t.length ? '…' : '');
}
/* a bottom sheet for small forms (save a message, notes) */
const Sheet = (() => {
  const el = document.createElement('div'); el.className = 'sheet'; el.hidden = true;
  el.innerHTML = '<div class="sheet-scrim" data-sclose></div><div class="sheet-panel" role="dialog" aria-modal="true"></div>';
  document.body.appendChild(el);
  el.addEventListener('click', e => { if (e.target.closest('[data-sclose]')) close(); });
  function open(html) { $('.sheet-panel', el).innerHTML = html; el.hidden = false; requestAnimationFrame(() => el.classList.add('on')); return $('.sheet-panel', el); }
  function close() { el.classList.remove('on'); setTimeout(() => { el.hidden = true; }, 200); }
  return { open, close, get on() { return !el.hidden; } };
})();

/* ------------------------------------------------------------------ bookmarks: starred messages, notes, collections
   A saved message is found again by its time, sender side and text, so it survives rebuilds, renames and merges. */
const Saved = (() => {
  const list = () => store.get('bookmarks', []);
  const put = arr => { store.set('bookmarks', arr); refreshCount(); };
  const keyOf = (k, i) => { const m = TH[k].messages[i]; return `${m[T]}|${m[WHO] === 1 ? 1 : 0}|${hashText(m[TXT])}`; };
  const cache = new Map();
  function resolve(key) {
    if (cache.has(key)) return cache.get(key);
    const [t, me, h] = key.split('|'); let hit = null;
    for (let k = 0; k < TH.length && !hit; k++) {
      const M = TH[k].messages;
      for (let i = lowerBound(M, +t); i < M.length && M[i][T] === +t; i++)
        if ((M[i][WHO] === 1 ? '1' : '0') === me && hashText(M[i][TXT]) === h) { hit = [k, i]; break; }
    }
    cache.set(key, hit); return hit;
  }
  const find = (k, i) => list().find(b => b.k === keyOf(k, i));
  const collections = () => [...new Set(list().flatMap(b => b.c || []))].sort((a, b) => a.localeCompare(b));
  function refreshCount() { const n = list().length, b = $('#tool-saved b'); if (b) b.textContent = n ? num(n) : ''; }

  function edit(k, i, after) {
    const m = TH[k].messages[i], cur = find(k, i), cols = collections();
    const chosen = new Set(cur?.c || []);
    const p = Sheet.open(`
      <div class="kicker">${cur ? 'Saved' : 'Save this message'} · ${esc(m[WHO] === 1 ? ME : TH[k].name)} · ${fDate(m[T])}</div>
      <p class="sheet-quote">${esc(snippet(m[TXT] || (m[ATT] >= 0 ? TH[k].media[m[ATT]].ty : m[KIND]), null, 220))}</p>
      <label class="sheet-label">Collections</label>
      <div class="chips sheet-cols">${cols.map(c => `<button class="chip${chosen.has(c) ? ' on' : ''}" data-col="${esc(c)}">${esc(c)}</button>`).join('')}
        <span class="sheet-new"><input placeholder="New collection…" maxlength="40"><button class="chip" data-addcol>+ Add</button></span></div>
      <label class="sheet-label">Private note</label>
      <textarea class="sheet-note" rows="3" placeholder="Why this one matters (optional)">${esc(cur?.n || '')}</textarea>
      <div class="sheet-actions">${cur ? '<button class="btn danger" data-unsave>Remove</button>' : ''}<span style="flex:1"></span><button class="btn" data-sclose>Cancel</button><button class="btn primary" data-save>${cur ? 'Done' : '★ Save'}</button></div>`);
    p.onclick = e => {
      const c = e.target.closest('[data-col]');
      if (c) { c.classList.toggle('on'); c.classList.contains('on') ? chosen.add(c.dataset.col) : chosen.delete(c.dataset.col); }
      if (e.target.closest('[data-addcol]')) {
        const inp = $('.sheet-new input', p), v = inp.value.trim(); if (!v) return;
        chosen.add(v); inp.value = '';
        if (!$$('[data-col]', p).some(b => b.dataset.col === v)) $('.sheet-new', p).insertAdjacentHTML('beforebegin', `<button class="chip on" data-col="${esc(v)}">${esc(v)}</button>`);
      }
      if (e.target.closest('[data-save]')) {
        const arr = list().filter(b => b.k !== keyOf(k, i));
        arr.unshift({ k: keyOf(k, i), c: [...chosen], n: $('.sheet-note', p).value.trim(), at: Date.now(), x: (m[TXT] || '').slice(0, 300), nm: TH[k].name, me: m[WHO] === 1 ? 1 : 0 });
        put(arr); Sheet.close(); toast('Saved ★'); after && after();
      }
      if (e.target.closest('[data-unsave]')) { put(list().filter(b => b.k !== keyOf(k, i))); Sheet.close(); toast('Removed from Saved'); after && after(); }
    };
    $('.sheet-new input', p).onkeydown = e => { if (e.key === 'Enter') $('[data-addcol]', p).click(); };
  }

  function open(filter = '') {
    const all = list(), cols = collections();
    const shown = filter ? all.filter(b => (b.c || []).includes(filter)) : all;
    const rows = shown.map(b => {
      const hit = resolve(b.k), t = +b.k.split('|')[0];
      const name = hit ? TH[hit[0]].name : b.nm, col = hit ? TH[hit[0]].color : 'var(--ink-3)';
      const who = b.me ? ME : name;
      return `<div class="saved-item${hit ? '' : ' gone'}" data-bk="${esc(b.k)}">
        <div class="saved-meta"><i style="background:${col}"></i><b>${esc(who)}</b>${b.me ? ` <span class="faint">→ ${esc(name)}</span>` : ''}<span class="faint"> · ${fDate(t)}</span></div>
        <p>${esc(snippet(hit ? TH[hit[0]].messages[hit[1]][TXT] || b.x : b.x, null, 260)) || '<em class="faint">a photo or attachment</em>'}</p>
        ${b.n ? `<p class="saved-note">📝 ${esc(b.n)}</p>` : ''}
        <div class="saved-foot">${(b.c || []).map(c => `<span class="chip sm">${esc(c)}</span>`).join('')}<span style="flex:1"></span>
          ${hit ? '<button class="chip" data-bopen>Open</button><button class="chip" data-bedit>Edit</button>' : '<span class="faint">no longer in Muse</span><button class="chip" data-bdel>Remove</button>'}</div></div>`;
    }).join('');
    openDrawer(`<div class="kicker">Saved</div><h2>${num(all.length)} saved message${all.length === 1 ? '' : 's'}</h2>
      <p class="muted" style="margin:0 0 12px">Tap a message while reading to save it, add a note, or put it in a collection.${POCKET ? ' Saved on this phone.' : ''}</p>
      ${cols.length ? `<div class="chips" style="margin-bottom:14px"><button class="chip${filter ? '' : ' on'}" data-bcol="">All</button>${cols.map(c => `<button class="chip${filter === c ? ' on' : ''}" data-bcol="${esc(c)}">${esc(c)} <span class="faint">${all.filter(b => (b.c || []).includes(c)).length}</span></button>`).join('')}</div>` : ''}
      ${rows || '<div class="empty">Nothing saved yet. Open a conversation and tap any message.</div>'}
      ${hiddenList()}
      <div class="saved-sync"><b>Phone ⇄ Mac</b><span class="faint">Move your saved and hidden messages to your other device.</span>
        <div><button class="chip" data-bexport>⇩ Export</button><label class="chip">⇧ Import<input type="file" accept=".json,application/json" data-bimport hidden></label></div></div>`);
    const body = $('#drawer-body');
    const imp = $('[data-bimport]', body); if (imp) imp.onchange = () => imp.files[0] && importSaved(imp.files[0]);
    body.onclick = e => {
      const c = e.target.closest('[data-bcol]'); if (c) return open(c.dataset.bcol);
      if (e.target.closest('[data-bexport]')) return exportSaved();
      const it = e.target.closest('[data-bk]'); if (!it) return;
      const hit = resolve(it.dataset.bk);
      if (e.target.closest('[data-bopen]') && hit) { closeDrawer(true); Reader.open(threadScope(hit[0]), hit[1]); }
      if (e.target.closest('[data-bedit]') && hit) edit(hit[0], hit[1], () => open(filter));
      if (e.target.closest('[data-bdel]')) { put(list().filter(b => b.k !== it.dataset.bk)); open(filter); }
    };
  }
  return { find, edit, open, refreshCount, keyOf, resolve, list };
})();

/* ------------------------------------------------------------------ the reader: a conversation as chat bubbles, with a year scrubber */
const Reader = (() => {
  const el = document.createElement('div'); el.className = 'reader'; el.id = 'reader'; el.hidden = true;
  el.innerHTML = `
    <header class="rd-top">
      <button class="icon-btn" data-rclose aria-label="Back">←</button>
      <span class="avatar sm rd-av"></span>
      <div class="rd-title"><b></b><small></small></div>
      <button class="icon-btn" data-rsearch aria-label="Search this conversation"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg></button>
      <button class="icon-btn" data-rmore aria-label="More">⋯</button>
    </header>
    <div class="rd-body"><div class="rd-list"></div></div>
    <div class="rd-dock" aria-label="Years"></div>
    <div class="rd-scrub" aria-label="Jump through time"><div class="rd-years"></div><div class="rd-thumb"></div><div class="rd-pop"></div></div>`;
  document.body.appendChild(el);
  const body = $('.rd-body', el), list = $('.rd-list', el), scrub = $('.rd-scrub', el), thumbEl = $('.rd-thumb', el), pop = $('.rd-pop', el);
  let sc = null, lo = 0, hi = -1, hl = -1, terms = [], ticking = false, saved = new Set();
  const CHUNK = 160, MAXROWS = 1000;
  const mine = m => m[WHO] === 1;

  function row(i) { return seps(i) + bubble(i); }
  function seps(i) {
    const M = sc.M, m = M[i], p = i > 0 ? M[i - 1] : null;
    let out = '';
    if (!p || dayKey(p[T]) !== dayKey(m[T])) out += `<div class="rd-day" data-i="${i}"><span>${fLong(m[T])}</span></div>`;
    if (sc.sources.length > 1 && p && p[SRC] !== m[SRC] && dayKey(p[T]) === dayKey(m[T])) {
      const sn = SOURCES[m[SRC]] || 'whatsapp'; out += `<div class="rd-switch" data-i="${i}">continued on ${SRC_LABEL[sn]}</div>`;
    }
    return out;
  }
  function bubble(i) {
    const M = sc.M, m = M[i], p = i > 0 ? M[i - 1] : null, out = '';
    if (m[KIND] === 'deleted' || m[KIND] === 'omitted' || m[KIND] === 'call') return out + `<div class="rd-sys" data-i="${i}">${m[KIND] === 'call' ? '📞 ' : ''}${esc(m[TXT])} · ${fTime(m[T])}</div>`;
    const cont = p && p[WHO] === m[WHO] && m[T] - p[T] < 300 && dayKey(p[T]) === dayKey(m[T]) && p[KIND] !== 'call';
    let inner = '';
    if (m[ATT] >= 0) {
      const x = sc.MED[m[ATT]], at = `data-sc="${sc.id}"`;
      if (VISUAL.has(x.ty) && (x.th || x.ty === 'photo' || x.ty === 'sticker')) inner += `<img class="bb-img${x.ty === 'sticker' ? ' sticker' : ''}" src="${thumb(x)}" loading="lazy" alt="" data-media="${m[ATT]}" ${at}>`;
      else inner += mediaInline(sc, m[ATT]);
    }
    if (m[TXT] && !(m[ATT] >= 0 && /^<.*>$/.test(m[TXT]))) inner += `<span class="bb-t">${markTerms(linkify(m[TXT]), terms)}</span>`;
    const sn = SOURCES[m[SRC]] || 'whatsapp';
    const meta = `<span class="bb-meta">${saved.has(i) ? '<span class="bb-star">★</span>' : ''}${sc.sources.length > 1 ? `<span class="src-dot ${sn}">${SRC_SHORT[sn]}</span>` : ''}${fTime(m[T])}</span>`;
    const label = m[LABEL] && !mine(m) && !cont ? `<span class="bb-who" style="color:${colOf(sc, m[WHO])}">${esc(m[LABEL])}</span>` : '';
    return out + `<div class="bb ${mine(m) ? 'me' : 'them'}${cont ? ' cont' : ''}${i === hl ? ' hl' : ''}" data-i="${i}"><div class="bb-in">${label}${inner}${meta}</div></div>`;
  }
  const rows = (a, b) => { let s = ''; for (let i = a; i <= b; i++) s += row(i); return s; };

  function jump(i, center = true) {
    const n = sc.M.length; i = Math.max(0, Math.min(n - 1, i));
    lo = Math.max(0, i - CHUNK); hi = Math.min(n - 1, i + CHUNK);
    list.innerHTML = rows(lo, hi);
    const r = list.querySelector(`.bb[data-i="${i}"], .rd-sys[data-i="${i}"]`) || list.querySelector(`[data-i="${i}"]`);
    if (r) body.scrollTop = r.offsetTop - (center ? body.clientHeight / 2 - r.offsetHeight / 2 : 8);
    sync();
  }
  function grow() {
    ticking = false;
    const n = sc.M.length;
    if (body.scrollTop < 900 && lo > 0) {
      const a = Math.max(0, lo - CHUNK), h0 = body.scrollHeight;
      list.insertAdjacentHTML('afterbegin', rows(a, lo - 1)); lo = a;
      body.scrollTop += body.scrollHeight - h0;
    }
    if (body.scrollHeight - body.scrollTop - body.clientHeight < 900 && hi < n - 1) {
      const b = Math.min(n - 1, hi + CHUNK); list.insertAdjacentHTML('beforeend', rows(hi + 1, b)); hi = b;
    }
    if (hi - lo > MAXROWS) { // keep the page light: drop the far side
      const first = firstVisible(), cutTop = first - lo > hi - first;
      if (cutTop) { const to = first - CHUNK * 2, h0 = body.scrollHeight; $$('[data-i]', list).forEach(x => { if (+x.dataset.i < to) x.remove(); }); lo = to; body.scrollTop -= h0 - body.scrollHeight; }
      else { const to = first + CHUNK * 2; $$('[data-i]', list).forEach(x => { if (+x.dataset.i > to) x.remove(); }); hi = to; }
    }
    sync();
  }
  function firstVisible() {
    const r = body.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + 40);
    const d = x && x.closest('[data-i]'); return d ? +d.dataset.i : lo;
  }
  function sync() {
    const n = sc.M.length, i = firstVisible();
    thumbEl.style.top = `${(n > 1 ? i / (n - 1) : 0) * 100}%`;
    try { local.set('read.' + sc.cid, String(i)); local.set('lastRead', JSON.stringify({ k: sc.k, i })); } catch { /* ignore */ }
  }
  body.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(grow); } }, { passive: true });

  // the scrubber: drag down the right edge to travel through the years
  let dragging = false, lastJump = 0;
  const fracAt = y => { const r = scrub.getBoundingClientRect(); return Math.max(0, Math.min(1, (y - r.top) / r.height)); };
  function scrubTo(y, final) {
    const n = sc.M.length, i = Math.round(fracAt(y) * (n - 1));
    pop.textContent = fmt(sc.M[i][T], { month: 'short', year: 'numeric' }); pop.style.top = `${fracAt(y) * 100}%`; thumbEl.style.top = pop.style.top;
    if (final || performance.now() - lastJump > 140) { lastJump = performance.now(); jump(i, false); }
  }
  el.addEventListener('click', e => { const y = e.target.closest('[data-jy]'); if (y) jump(+y.dataset.jy, false); });
  scrub.addEventListener('pointerdown', e => { dragging = true; scrub.setPointerCapture(e.pointerId); scrub.classList.add('on'); scrubTo(e.clientY); });
  scrub.addEventListener('pointermove', e => { if (dragging) scrubTo(e.clientY); });
  scrub.addEventListener('pointerup', e => { if (!dragging) return; dragging = false; scrub.classList.remove('on'); scrubTo(e.clientY, true); });

  function years() {
    const M = sc.M, n = M.length, y0 = dateOf(M[0][T]).getUTCFullYear(), y1 = dateOf(M[n - 1][T]).getUTCFullYear();
    let html = '', last = -1;
    for (let y = y0; y <= y1; y++) {
      const f = lowerBound(M, Date.UTC(y, 0, 1) / 1000) / Math.max(1, n - 1);
      if (f > 1) continue;
      html += `<span style="top:${f * 100}%" class="${f - last < 0.045 ? 'tick-only' : ''}">${String(y).slice(2)}</span>`;
      if (f - last >= 0.045) last = f;
    }
    $('.rd-years', el).innerHTML = html;
    $('.rd-dock', el).innerHTML = Array.from({ length: y1 - y0 + 1 }, (_, j) => y0 + j)
      .map(y => [y, lowerBound(M, Date.UTC(y, 0, 1) / 1000)]).filter(([, i]) => i < n)
      .map(([y, i]) => `<button class="chip" data-jy="${i}">${y}</button>`).join('');
  }

  function open(scope, i = null, opts = {}) {
    let s = scope, idx = i;
    if (scope.kind === 'all' && i != null) [s, idx] = msgCtx(scope, i);
    if (s.kind === 'all') return;
    sc = s; terms = opts.terms || []; hl = idx ?? -1;
    saved = new Set(); Saved.list().forEach(b => { const h = Saved.resolve(b.k); if (h && h[0] === sc.k) saved.add(h[1]); });
    closeLightbox();
    $('.rd-av', el).style.background = sc.COLORS[0]; $('.rd-av', el).textContent = initials(sc.name);
    $('.rd-title b', el).textContent = sc.name;
    $('.rd-title small', el).textContent = `${fDate(sc.M[0][T])} – ${fDate(sc.M.at(-1)[T])} · ${num(sc.M.length)} messages`;
    el.hidden = false; document.body.classList.add('reading');
    years();
    if (idx == null) idx = +local.get('read.' + sc.cid, '0') || 0;
    requestAnimationFrame(() => jump(idx, hl >= 0));
    if (hl >= 0) setTimeout(() => { const r = list.querySelector('.bb.hl'); r && r.classList.add('flash'); }, 60);
  }
  function close() { el.hidden = true; document.body.classList.remove('reading'); Player.stop(); }

  el.addEventListener('click', e => {
    if (e.target.closest('[data-rclose]')) return close();
    if (e.target.closest('[data-rsearch]')) return Search.open({ k: sc.k });
    if (e.target.closest('[data-rmore]')) return openMenu(e.target.closest('[data-rmore]'), [
      ['⏮ First message', () => jump(0, false)],
      ['⏭ Latest message', () => jump(sc.M.length - 1)],
      ['★ Saved messages', () => { close(); Saved.open(); }],
      ['🗓 Year in review', () => Review.pick(sc, e.target.closest('[data-rmore]'))],
      ['▶ Play their story', () => { close(); Story.open(sc); }],
    ]);
    if (e.target.closest('[data-media],[data-voice],a,button')) return;
    const b = e.target.closest('.bb, .rd-sys'); if (!b) return;
    const i = +b.dataset.i, m = sc.M[i];
    const isSaved = saved.has(i);
    const p = Sheet.open(`<div class="kicker">${esc(mine(m) ? ME : sc.name)} · ${fLong(m[T])} · ${fTime(m[T])}</div>
      ${m[TXT] ? `<p class="sheet-quote">${esc(snippet(m[TXT], null, 260))}</p>` : ''}
      <div class="sheet-list">
        <button data-a="save">${isSaved ? '★ Edit saved message' : '☆ Save, add a note or collection'}</button>
        ${m[TXT] ? '<button data-a="copy">⧉ Copy text</button>' : ''}
        <button data-a="day">🗓 Everything from that day</button>
        ${m[KIND] === 'deleted' ? '' : '<button data-a="hide">🙈 Hide this message</button>'}
        <button data-sclose>Cancel</button></div>`);
    p.onclick = ev => {
      const a = ev.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'save') Saved.edit(sc.k, i, () => { const h = new Set(); Saved.list().forEach(x => { const r = Saved.resolve(x.k); if (r && r[0] === sc.k) h.add(r[1]); }); saved = h; const r = list.querySelector(`.bb[data-i="${i}"]`); if (r) r.outerHTML = bubble(i); });
      if (a === 'copy') { navigator.clipboard?.writeText(m[TXT]).then(() => toast('Copied'), () => toast('Couldn’t copy')); Sheet.close(); }
      if (a === 'day') { Sheet.close(); close(); openDay(sc, dayKey(m[T])); }
      if (a === 'hide') { Sheet.close(); hideMessage(sc.k, i); const r = list.querySelector(`.bb[data-i="${i}"]`); if (r) r.outerHTML = bubble(i); }
    };
  });
  return { open, close, get on() { return !el.hidden; } };
})();

/* ------------------------------------------------------------------ search: every message, every app, offline */
const Search = (() => {
  const el = document.createElement('div'); el.className = 'search'; el.id = 'search'; el.hidden = true;
  el.innerHTML = `
    <div class="sr-panel">
      <div class="sr-top"><span class="sr-ico"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg></span><input id="sr-q" type="search" placeholder="Search every message…" autocomplete="off" enterkeyhint="search"><button class="icon-btn" data-srclose aria-label="Close">✕</button></div>
      <div class="sr-filters">
        <div class="chips sr-scope"></div>
        <div class="chips sr-type">${[['all', 'All'], ['text', 'Messages'], ['photo', 'Photos'], ['link', 'Links'], ['voice', 'Voice'], ['call', 'Calls']].map(([k, l]) => `<button class="chip${k === 'all' ? ' on' : ''}" data-ty="${k}">${l}</button>`).join('')}</div>
        <div class="sr-row"><select class="sr-year" aria-label="Year"></select><button class="chip sr-sort" data-sort>Newest first</button><label class="sr-date">Go to a day <input type="date"></label></div>
      </div>
      <div class="sr-res"></div>
    </div>`;
  document.body.appendChild(el);
  const q = $('#sr-q', el), res = $('.sr-res', el);
  let NORM = null, k = -1, ty = 'all', year = '', newest = true, timer = 0, expanded = new Set();

  function index() { if (!NORM) NORM = allScope().M.map(m => fold(m[TXT])); return NORM; }
  function parse(s) {
    const terms = []; s.replace(/"([^"]+)"|(\S+)/g, (_, ph, w) => { const t = fold(ph || w).trim(); if (t) terms.push(t); });
    return terms;
  }
  function typeOk(A, m) {
    if (ty === 'all') return true;
    if (ty === 'text') return m[KIND] === 'text';
    if (ty === 'call') return m[KIND] === 'call';
    if (ty === 'link') return /https?:\/\//.test(m[TXT] || '');
    if (m[ATT] < 0) return false;
    const x = A.MED[m[ATT]]; return ty === 'photo' ? VISUAL.has(x.ty) : x.ty === 'audio';
  }
  function run() {
    const A = allScope(), terms = parse(q.value), N = index();
    if (!terms.length && ty === 'all') { res.innerHTML = tips(); return; }
    let a = 0, b = A.M.length - 1;
    if (year) { a = lowerBound(A.M, Date.UTC(+year, 0, 1) / 1000); b = lowerBound(A.M, Date.UTC(+year + 1, 0, 1) / 1000) - 1; }
    const hits = [];
    outer: for (let i = a; i <= b; i++) {
      const m = A.M[i];
      if (k >= 0 && m[THR] !== k) continue;
      for (const t of terms) if (!N[i].includes(t)) continue outer;
      if (!typeOk(A, m)) continue;
      hits.push(i);
    }
    if (newest) hits.reverse();
    if (!hits.length) { res.innerHTML = `<div class="empty">Nothing found${terms.length ? ` for “${esc(q.value.trim())}”` : ''}.${year || k >= 0 || ty !== 'all' ? ' Try fewer filters.' : ''}</div>`; return; }
    const groups = new Map(); hits.forEach(i => { const t = A.M[i][THR]; (groups.get(t) || groups.set(t, []).get(t)).push(i); });
    const order = [...groups.entries()].sort((x, y) => y[1].length - x[1].length);
    const per = k >= 0 ? 300 : 4;
    res.innerHTML = `<p class="sr-sum">${num(hits.length)} result${hits.length === 1 ? '' : 's'}${k < 0 ? ` with ${num(groups.size)} ${groups.size === 1 ? 'person' : 'people'}` : ''}</p>` +
      order.slice(0, 60).map(([t, arr]) => {
        const th = TH[t], lim = expanded.has(t) ? 300 : per;
        return `<section class="sr-group"><header><span class="avatar sm" style="background:${th.color}">${esc(initials(th.name))}</span><b>${esc(th.name)}</b><span class="faint">${num(arr.length)}</span></header>
          ${arr.slice(0, lim).map(i => hit(A, i, terms)).join('')}
          ${arr.length > lim ? `<button class="chip sr-more" data-more="${t}">Show ${arr.length - lim > 296 ? 'more' : `all ${num(arr.length)}`}</button>` : ''}</section>`;
      }).join('') + (order.length > 60 ? `<p class="faint">+ ${order.length - 60} more people. Narrow your search to see them.</p>` : '');
  }
  function hit(A, i, terms) {
    const m = A.M[i], th = TH[m[THR]], me = m[WHO] === 0;
    const x = m[ATT] >= 0 ? A.MED[m[ATT]] : null;
    const pic = x && VISUAL.has(x.ty) && (x.th || x.ty === 'photo') ? `<img src="${thumb(x)}" loading="lazy" alt="">` : '';
    const txt = m[TXT] ? markTerms(esc(snippet(m[TXT], terms)), terms) : `<em class="faint">${x ? esc(x.ty) : esc(m[KIND])}</em>`;
    return `<button class="sr-hit" data-i="${i}">${pic}<span><span class="sr-meta"><b style="color:${me ? ME_COLOR : th.color}">${esc(me ? ME : th.name)}</b> · ${fDate(m[T])} · ${fTime(m[T])}</span><span class="sr-txt">${txt}</span></span></button>`;
  }
  function tips() {
    const recent = JSON.parse(local.get('recentSearches', '[]'));
    return `<div class="sr-tips">${recent.length ? `<div class="kicker">Recent</div><div class="chips">${recent.map(r => `<button class="chip" data-recent="${esc(r)}">${esc(r)}</button>`).join('')}</div>` : ''}
      <div class="kicker" style="margin-top:14px">Tips</div>
      <p class="faint">Type any words: every one must appear. Put a phrase in quotes for an exact match, like <b>"see you soon"</b>. Use the chips for photos, links, voice notes or calls, or pick a year. Works offline.</p></div>`;
  }
  function remember() {
    const v = q.value.trim(); if (v.length < 2) return;
    const r = JSON.parse(local.get('recentSearches', '[]')).filter(x => x !== v); r.unshift(v); local.set('recentSearches', JSON.stringify(r.slice(0, 8)));
  }
  function scopeChips() {
    $('.sr-scope', el).innerHTML = `<button class="chip${k < 0 ? ' on' : ''}" data-k="-1">Everyone</button>` +
      (k >= 0 || (SC && SC.kind === 'thread') ? (() => { const kk = k >= 0 ? k : SC.k; return `<button class="chip${k === kk ? ' on' : ''}" data-k="${kk}">${esc(TH[kk].name)}</button>`; })() : '');
  }
  function open(opts = {}) {
    k = opts.k != null ? opts.k : -1; expanded = new Set();
    const A = allScope();
    if (!A.M.length) return;
    const y0 = dateOf(A.M[0][T]).getUTCFullYear(), y1 = dateOf(A.M.at(-1)[T]).getUTCFullYear();
    $('.sr-year', el).innerHTML = '<option value="">All years</option>' + Array.from({ length: y1 - y0 + 1 }, (_, j) => y1 - j).map(y => `<option${String(y) === year ? ' selected' : ''}>${y}</option>`).join('');
    scopeChips();
    el.hidden = false; document.body.classList.add('searching');
    setTimeout(() => { q.focus(); q.select(); }, 30);
    run();
  }
  function close() { el.hidden = true; document.body.classList.remove('searching'); }
  q.addEventListener('input', () => { clearTimeout(timer); expanded = new Set(); timer = setTimeout(run, 160); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { remember(); q.blur(); } });
  $('.sr-year', el).onchange = e => { year = e.target.value; run(); };
  $('input[type=date]', el).onchange = e => {
    const key = e.target.value; if (!key) return;
    const sc = k >= 0 ? threadScope(k) : allScope(), M = sc.M;
    let i = lowerBound(M, dayT(key)); if (i >= M.length) i = M.length - 1;
    const j = i > 0 && Math.abs(M[i - 1][T] - dayT(key)) < Math.abs(M[i][T] - dayT(key)) ? i - 1 : i;
    const day = dayKey(M[j][T]);
    if (day !== key) toast(`Nothing on that day, showing ${fDate(M[j][T])}`);
    close(); openDay(sc, day);
  };
  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('[data-srclose]')) return close();
    const s = e.target.closest('[data-k]'); if (s) { k = +s.dataset.k; expanded = new Set(); scopeChips(); run(); return; }
    const t = e.target.closest('[data-ty]'); if (t) { ty = t.dataset.ty; $$('[data-ty]', el).forEach(x => x.classList.toggle('on', x === t)); run(); return; }
    if (e.target.closest('[data-sort]')) { newest = !newest; e.target.closest('[data-sort]').textContent = newest ? 'Newest first' : 'Oldest first'; run(); return; }
    const r = e.target.closest('[data-recent]'); if (r) { q.value = r.dataset.recent; run(); return; }
    const m = e.target.closest('[data-more]'); if (m) { expanded.add(+m.dataset.more); run(); return; }
    const h = e.target.closest('.sr-hit'); if (h) { remember(); Reader.open(allScope(), +h.dataset.i, { terms: parse(q.value) }); }
  });
  return { open, close, get on() { return !el.hidden; } };
})();

/* ------------------------------------------------------------------ year in review: a recap per year, as a story */
const Review = (() => {
  const STOP = new Set(('the and you that for are with this have was but not just what your can all get its like out one about know when got they then there will would how too what yeah yes okay lol haha his her him she our them from were been had did has dont didnt cant wont im ill ive youre thats its thats also some more very much really want need going gonna wanna here where why who which than then into over only even still back well good time now today tomorrow yesterday ok omg see say said make made come came tell told think thought sure right let lets may might could should shall http https www com message omitted image media deleted ').split(' '));
  const EMO = /\p{Extended_Pictographic}/gu;
  function years(sc) { const M = sc.M; if (!M.length) return []; const a = dateOf(M[0][T]).getUTCFullYear(), b = dateOf(M.at(-1)[T]).getUTCFullYear(); return Array.from({ length: b - a + 1 }, (_, j) => b - j).filter(y => count(sc, y) > 0); }
  const span = (sc, y) => [lowerBound(sc.M, Date.UTC(y, 0, 1) / 1000), lowerBound(sc.M, Date.UTC(y + 1, 0, 1) / 1000) - 1];
  const count = (sc, y) => { const [a, b] = span(sc, y); return b - a + 1; };
  function pick(sc, anchor) {
    const ys = years(sc);
    if (!ys.length) return toast('No messages yet');
    setTimeout(() => openMenu(anchor || $('#tool-review'), ys.map(y => [`${y} · ${num(count(sc, y))} messages`, () => play(sc, y)])), 0); // may be opened from another menu
  }
  function play(sc, y) {
    const [a, b] = span(sc, y), M = sc.M, everyone = sc.kind === 'all', n = b - a + 1;
    const full = x => x ? fullSrc(x) : '';
    const photos = sc.photos.filter(i => { const t = sc.MED[i].t; return t >= Date.UTC(y, 0, 1) / 1000 && t < Date.UTC(y + 1, 0, 1) / 1000; });
    const ph = f => photos.length ? sc.MED[photos[Math.min(photos.length - 1, Math.floor(photos.length * f))]] : null;
    const months = Array(12).fill(0), hours = Array(24).fill(0), days = new Map(), words = new Map(), emo = new Map(), per = new Map(), firstSeen = new Map();
    let night = 0, wc = 0;
    if (everyone) TH.forEach((t, k) => { if (t.messages.length) firstSeen.set(k, t.messages[0][T]); });
    for (let i = a; i <= b; i++) {
      const m = M[i], d = dateOf(m[T]);
      months[d.getUTCMonth()]++; hours[d.getUTCHours()]++; if (d.getUTCHours() < 5) night++;
      const dk = dayKey(m[T]); days.set(dk, (days.get(dk) || 0) + 1);
      const who = everyone ? m[THR] : m[WHO]; per.set(who, (per.get(who) || 0) + 1);
      const x = m[TXT]; if (!x || m[KIND] !== 'text') continue;
      for (const e of x.match(EMO) || []) emo.set(e, (emo.get(e) || 0) + 1);
      for (const w of fold(x).replace(/https?:\/\/\S+/g, '').match(/\p{L}[\p{L}']{2,}/gu) || []) { wc++; if (!STOP.has(w) && w.length < 20) words.set(w, (words.get(w) || 0) + 1); }
    }
    const prev = count(sc, y - 1), top = (mp, k = 6) => [...mp.entries()].sort((p, q) => q[1] - p[1]).slice(0, k);
    const c = [];
    c.push({ bg: full(ph(0.5)), hold: true, html: `<div class="eyebrow">Year in review${everyone ? '' : ' · ' + esc(sc.name)}</div><h1>${y}</h1><p>${num(n)} messages${photos.length ? ` · ${num(photos.length)} photos` : ''}</p><button class="start-btn" data-begin>Begin ▶</button>` });
    c.push({ html: `<div class="eyebrow">In ${y}</div><div class="big">${num(n)}</div><h2>messages</h2><p>${num(wc)} words${prev ? ` · ${n >= prev ? '▲' : '▼'} ${Math.abs(Math.round((n - prev) / prev * 100))}% vs ${y - 1}` : ''}</p>` });
    if (everyone) {
      const ranked = top(per, 6).filter(([k]) => k !== undefined);
      const mx = ranked[0]?.[1] || 1;
      c.push({ html: `<div class="eyebrow">Who you talked to most in ${y}</div><div class="rank">${ranked.map(([k, v], r) => `<div><span class="rk">${r + 1}</span><span class="nm">${esc(TH[k].name)}</span><span class="bar"><i style="width:${v / mx * 100}%;background:${TH[k].color}"></i></span><span class="ct">${num(v)}</span></div>`).join('')}</div>`, ms: 8000 });
      const fresh = [...firstSeen.entries()].filter(([, t]) => dateOf(t).getUTCFullYear() === y).map(([k]) => TH[k]);
      if (fresh.length) c.push({ html: `<div class="eyebrow">New in ${y}</div><div class="big">${fresh.length}</div><p>${fresh.length === 1 ? 'person' : 'people'} you started talking to</p><p>${fresh.slice(0, 5).map(t => `<b style="color:${t.color}">${esc(t.name)}</b>`).join(' · ')}${fresh.length > 5 ? ' …' : ''}</p>` });
    } else {
      const P = sc.P, v = [per.get(0) || 0, per.get(1) || 0];
      c.push({ html: `<div class="eyebrow">Who talked more in ${y}?</div><div class="versus">${P.map((p, s) => `<div style="box-shadow:inset 0 -4px 0 ${colOf(sc, s)}"><span>${esc(p)}</span><b>${num(v[s])}</b><span style="opacity:.75">messages</span></div>`).join('')}</div>`, ms: 7000 });
    }
    const mxm = Math.max(...months), bm = months.indexOf(mxm);
    c.push({ html: `<div class="eyebrow">The loudest month</div><h2>${fMonth(`${y}-${String(bm + 1).padStart(2, '0')}`, { month: 'long' })}</h2><p>${num(mxm)} messages</p><div class="bars">${months.map((v, j) => `<i class="${j === bm ? 'pk' : ''}" style="height:${Math.max(2, v / (mxm || 1) * 100)}%"></i>`).join('')}</div>` });
    const [bd, bdn] = top(days, 1)[0];
    c.push({ html: `<div class="eyebrow">The busiest day</div><h2>${fLong(dayT(bd))}</h2><div class="big" style="font-size:clamp(56px,12vw,120px)">${num(bdn)}</div><p>messages in one day</p>` });
    let streak = 0, best = 0, prevDay = null;
    [...days.keys()].sort().forEach(d => { const t = dayT(d); streak = prevDay != null && t - prevDay === 86400 ? streak + 1 : 1; best = Math.max(best, streak); prevDay = t; });
    c.push({ html: `<div class="eyebrow">Your rhythm</div><div class="big">${hourLabel(hours.indexOf(Math.max(...hours)))}</div><p>was the favourite hour to talk</p>${night ? `<p>${num(night)} messages after midnight 🌙</p>` : ''}${best > 2 ? `<p>Longest streak: <b>${best} days</b> in a row</p>` : ''}<p>Talked on ${num(days.size)} of ${y % 4 ? 365 : 366} days</p>` });
    const tw = top(words, 8), te = top(emo, 6);
    if (tw.length) c.push({ html: `<div class="eyebrow">The words of ${y}</div><div class="wordcloud">${tw.map(([w, v], j) => `<span style="font-size:${Math.round(40 - j * 3)}px">${esc(w)}</span>`).join(' ')}</div>${te.length ? `<div class="emo">${te.map(e => e[0]).join('')}</div>` : ''}`, ms: 7500 });
    if (photos.length >= 3) {
      const six = [0, 1, 2, 3, 4, 5].map(j => photos[Math.floor(j * photos.length / 6)]).filter((v, j, arr) => v != null && arr.indexOf(v) === j);
      c.push({ html: `<div class="eyebrow">${y} in pictures</div><div class="collage">${six.map(i => `<img src="${thumb(sc.MED[i])}" alt="">`).join('')}</div><p>${num(photos.length)} photos and videos</p>` });
    }
    const firstMsg = M.slice(a, b + 1).find(m => m[KIND] === 'text' && m[TXT] && m[TXT].length > 3);
    let lastMsg = null; for (let i = b; i >= a; i--) if (M[i][KIND] === 'text' && M[i][TXT] && M[i][TXT].length > 3) { lastMsg = M[i]; break; }
    const nm = m => esc(everyone ? (m[WHO] === 0 ? ME : TH[m[THR]].name) : nameOf(sc, m[WHO]));
    if (firstMsg) c.push({ html: `<div class="eyebrow">How ${y} began and ended</div><p class="quote">“${esc(firstMsg[TXT].slice(0, 140))}”<br><span style="font:500 14px var(--sans);opacity:.7">${nm(firstMsg)} · ${fDate(firstMsg[T])}</span></p>${lastMsg && lastMsg !== firstMsg ? `<p class="quote">“${esc(lastMsg[TXT].slice(0, 140))}”<br><span style="font:500 14px var(--sans);opacity:.7">${nm(lastMsg)} · ${fDate(lastMsg[T])}</span></p>` : ''}`, ms: 8500 });
    const savedY = Saved.list().filter(x => dateOf(+x.k.split('|')[0]).getUTCFullYear() === y).length;
    c.push({ bg: full(ph(0.9)), hold: true, html: `<h2>That was ${y}.</h2><p>${savedY ? `You saved ${savedY} message${savedY === 1 ? '' : 's'} from this year. ` : ''}Every moment of it is still here.</p><div class="story-cta">${count(sc, y - 1) ? `<button class="start-btn ghost" data-review-year="${y - 1}">◀ ${y - 1}</button>` : ''}<button class="start-btn" data-go="${sc.id}/timeline">Back to Muse</button>${count(sc, y + 1) ? `<button class="start-btn ghost" data-review-year="${y + 1}">${y + 1} ▶</button>` : ''}</div>` });
    Story.open(sc, c);
  }
  $('#story-stage').addEventListener('click', e => { const b = e.target.closest('[data-review-year]'); if (b) { e.stopPropagation(); play(Story.sc || SC, +b.dataset.reviewYear); } }, true);
  return { pick, play, years, STOP };
})();

/* ------------------------------------------------------------------ Memory Galaxy: every message is a star */
function galaxyData(sc) {
  const M = sc.M, n = M.length, everyone = sc.kind === 'all';
  const t0 = M[0][T], t1 = M[n - 1][T], span = Math.max(1, t1 - t0);
  const R = 12, R0 = 1.3, radiusAt = x => R0 + (R - R0) * Math.sqrt(x);
  const pos = new Float32Array(n * 3), ci = new Uint16Array(n), me = new Uint8Array(n), size = new Float32Array(n), grp = new Float32Array(n), tn = new Float32Array(n);
  let s = 20240611;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const gauss = () => { const u = rnd() || 1e-9, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
  for (let i = 0; i < n; i++) {
    const m = M[i], x = (m[T] - t0) / span, q = n > 1 ? i / (n - 1) : 0, mine = everyone ? m[WHO] === 0 : m[WHO] === 1;
    const g = everyone ? m[THR] : (mine ? 1 : 0);
    const arm = everyone ? g * 2.39996 : (mine ? Math.PI : 0);
    const th = arm + q * 6.2 + gauss() * (0.09 + 0.1 * q);
    const rad = radiusAt(q) + gauss() * 0.24;
    pos[i * 3] = Math.cos(th) * rad; pos[i * 3 + 1] = gauss() * 0.2 * (1.3 - 0.6 * q); pos[i * 3 + 2] = Math.sin(th) * rad;
    ci[i] = everyone ? g : (mine ? 1 : 0); me[i] = everyone && mine ? 1 : 0; grp[i] = g; tn[i] = Math.min(0.9999, Math.max(0.0001, x));
    const L = (m[TXT] || '').length;
    size[i] = m[ATT] >= 0 ? 4.6 : m[KIND] === 'call' ? 3.8 : 1.4 + Math.min(2.6, Math.log2(1 + L) * 0.36);
  }
  const rings = [];
  const y0 = dateOf(t0).getUTCFullYear(), y1 = dateOf(t1).getUTCFullYear();
  for (let y = y0 + 1; y <= y1; y++) { const i = lowerBound(M, Date.UTC(y, 0, 1) / 1000); rings.push({ r: radiusAt(i / Math.max(1, n - 1)), label: String(y) }); }
  const yearsX = [y0, ...rings.map(r => +r.label)].map(y => [y, Math.max(0, (Date.UTC(y, 0, 1) / 1000 - t0) / span), Math.min(1, (Date.UTC(y + 1, 0, 1) / 1000 - t0) / span)]);
  return { pos, ci, me, size, grp, tn, rings, yearsX, radius: R, reduced: reducedMotion(), palette: everyone ? TH.map(t => t.color) : [sc.COLORS[0], ME_COLOR] };
}

views.galaxy = {
  async init(root) {
    const sc = SC, everyone = sc.kind === 'all';
    if (!sc.M.length) { root.innerHTML = '<div class="empty">No messages to show yet.</div>'; return; }
    const G = galaxyData(sc);
    const who = everyone
      ? TH.map((t, k) => [k, t]).sort((a, b) => b[1].messages.length - a[1].messages.length).slice(0, 8).map(([k, t]) => `<button class="chip gx-who" data-g="${k}"><i style="background:${t.color}"></i>${esc(t.name)}</button>`).join('')
      : `<button class="chip gx-who" data-g="0"><i style="background:${sc.COLORS[0]}"></i>${esc(sc.name)}</button><button class="chip gx-who" data-g="1"><i style="background:${ME_COLOR}"></i>${esc(ME)}</button>`;
    root.innerHTML = `
      <div class="gx">
        <canvas class="gx-canvas" aria-label="Memory Galaxy: every message as a star"></canvas>
        <div class="gx-labels"></div>
        <div class="gx-head"><div class="kicker">Memory Galaxy</div><h2>${num(sc.M.length)} stars</h2><p>Every star is a message. Oldest in the middle, newest at the edge; rings mark new years. Drag to turn, pinch to zoom, tap a star to read it.</p></div>
        <div class="gx-filters">
          <div class="gx-row">${who}</div>
          <div class="gx-row"><button class="chip gx-year on" data-y="">All years</button>${G.yearsX.map(([y]) => `<button class="chip gx-year" data-y="${y}">${y}</button>`).join('')}</div>
        </div>
        <div class="gx-zoom"><button class="icon-btn" data-z="0.75" aria-label="Zoom in">+</button><button class="icon-btn" data-z="1.33" aria-label="Zoom out">−</button><button class="icon-btn" data-z="reset" aria-label="Reset view">⟲</button><button class="icon-btn" data-play aria-label="Replay the years">▶</button></div>
        <div class="gx-replay" hidden></div>
        <div class="gx-card" hidden></div>
        <div class="gx-badge"></div>
      </div>`;
    const wrap = $('.gx', root), card = $('.gx-card', root), labels = $('.gx-labels', root);
    labels.innerHTML = G.rings.map(r => `<span>${r.label}</span>`).join('');
    const tags = [...labels.children];
    let gx;
    try {
      const S = await loadScenes();
      if (SC !== sc || current.view !== 'galaxy') return;
      gx = await S.galaxy($('.gx-canvas', root), G, {
        pick: (i, x, y) => showStar(i),
        frame: project => {
          let prev = null; // newest year first; skip labels that would sit on top of each other
          for (let j = G.rings.length - 1; j >= 0; j--) {
            const r = G.rings[j], p = project({ x: r.r * Math.cos(-0.55), y: 0, z: r.r * Math.sin(-0.55) });
            const ok = p && (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 40);
            tags[j].style.transform = ok ? `translate(${p[0]}px, ${p[1]}px)` : 'translate(-999px,0)';
            if (ok) prev = p;
          }
        },
      });
    } catch (e) {
      console.warn('galaxy', e);
      wrap.classList.add('gx-off');
      $('.gx-head p', root).textContent = 'The galaxy needs 3D graphics, which this browser has switched off. Everything else in Muse works as normal.';
      return;
    }
    this.gx = gx;
    $('.gx-badge', root).textContent = gx.kind;
    function showStar(i) {
      if (i < 0) { card.hidden = true; return; }
      const m = sc.M[i], [tsc, li] = msgCtx(sc, i), from = everyone ? (m[WHO] === 0 ? ME : TH[m[THR]].name) : nameOf(sc, m[WHO]);
      const col = everyone ? (m[WHO] === 0 ? ME_COLOR : TH[m[THR]].color) : colOf(sc, m[WHO]);
      const med = m[ATT] >= 0 ? sc.MED[m[ATT]] : null;
      const body = m[TXT] ? esc(m[TXT].slice(0, 220)) + (m[TXT].length > 220 ? '…' : '') : med ? `<em>${esc(med.ty)}</em>` : `<em>${esc(m[KIND])}</em>`;
      card.innerHTML = `
        ${med && VISUAL.has(med.ty) ? `<img src="${thumb(med)}" alt="" onerror="this.remove()">` : ''}
        <div class="gx-c-k"><i style="background:${col}"></i>${esc(from)}${everyone && m[WHO] === 0 ? ` → ${esc(TH[m[THR]].name)}` : ''}</div>
        <div class="gx-c-t">${fLong(m[T])} · ${fTime(m[T])}</div>
        <p>${body}</p>
        <div class="gx-c-a"><button class="btn primary" data-open>Open</button><button class="btn" data-day>Whole day</button><button class="icon-btn" data-x aria-label="Close">✕</button></div>`;
      card.hidden = false;
      card.onclick = e => {
        if (e.target.closest('[data-x]')) card.hidden = true;
        if (e.target.closest('[data-open]')) openContext(sc, i);
        if (e.target.closest('[data-day]')) openDay(tsc, dayKey(tsc.M[li][T]));
      };
    }
    root.onclick = e => {
      const w = e.target.closest('.gx-who'), y = e.target.closest('.gx-year'), z = e.target.closest('[data-z]');
      if (w) { const on = !w.classList.contains('on'); $$('.gx-who', root).forEach(b => b.classList.remove('on')); w.classList.toggle('on', on); gx.focus(on ? +w.dataset.g : null); card.hidden = true; }
      if (y) {
        $$('.gx-year', root).forEach(b => b.classList.toggle('on', b === y));
        const hit = G.yearsX.find(([yy]) => String(yy) === y.dataset.y);
        hit ? gx.years(hit[1], hit[2]) : gx.years(null, null); card.hidden = true;
      }
      if (z) z.dataset.z === 'reset' ? gx.reset() : gx.zoom(+z.dataset.z);
      if (e.target.closest('[data-play]')) replay();
    };
    const t0 = sc.M[0][T], span = Math.max(1, sc.M.at(-1)[T] - t0), lab = $('.gx-replay', root), playBtn = $('[data-play]', root);
    let rp = 0;
    const replay = () => {
      if (rp) { cancelAnimationFrame(rp); rp = 0; gx.years(null, null); lab.hidden = true; playBtn.textContent = '▶'; return; }
      $$('.gx-year', root).forEach(b => b.classList.toggle('on', !b.dataset.y)); card.hidden = true;
      const start = performance.now(), dur = reducedMotion() ? 4000 : 14000;
      lab.hidden = false; playBtn.textContent = '■';
      const step = now => {
        if (!this.gx) return;
        const x = Math.min(1, (now - start) / dur);
        gx.years(-1, Math.max(0.0005, x));
        lab.textContent = fmt(t0 + x * span, { month: 'long', year: 'numeric' });
        if (x < 1) rp = requestAnimationFrame(step); else { rp = 0; playBtn.textContent = '▶'; setTimeout(() => { lab.hidden = true; }, 1600); }
      };
      rp = requestAnimationFrame(step);
    };
  },
  leave() { this.gx && this.gx.dispose(); this.gx = null; this.done = false; $('#view-galaxy').innerHTML = ''; },
  teardown() { this.gx && this.gx.dispose(); this.gx = null; },
};

/* ------------------------------------------------------------------ the folded phone: a book on the cover screen */
const Cover = (() => {
  const el = $('#cover'), coarse = matchMedia('(pointer: coarse)');
  let shown = false, opening = false, book = null, hiddenAt = 0, wasWide = innerWidth >= 700, toldFold = false;
  const wide = () => innerWidth >= 700, narrow = () => innerWidth < 600;
  const mode = () => local.get('cover', 'auto');            // auto (foldables) · always (any small screen) · off
  const priv = () => local.get('coverPrivate', '0') === '1';
  const learn = () => { if (coarse.matches && wide()) local.set('foldable', '1'); };
  const wanted = () => narrow() && (mode() === 'always' || (mode() === 'auto' && local.get('foldable') === '1'));

  function memoryPhoto() {
    const A = allScope(); if (!A.photos.length) return null;
    const now = new Date(), md = [now.getMonth(), now.getDate()];
    const same = A.photos.filter(i => { const d = dateOf(A.MED[i].t); return d.getUTCMonth() === md[0] && Math.abs(d.getUTCDate() - md[1]) <= 3; });
    const pool = same.length ? same : A.photos;
    return A.MED[pool[Math.floor(seeded(now.getFullYear() * 400 + now.getMonth() * 31 + now.getDate()) * pool.length)]];
  }
  const loadImg = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; setTimeout(() => res(null), 4000); });

  async function art() {
    const cv = document.createElement('canvas'); cv.width = 900; cv.height = 1270;
    const g = cv.getContext('2d'), gold = '#e4c582';
    await Promise.race([Promise.all([document.fonts.load('800 92px Fraunces'), document.fonts.load('600 28px Inter')]).catch(() => {}), wait(1500)]);
    const bg = g.createLinearGradient(0, 0, 900, 1270); bg.addColorStop(0, '#33245f'); bg.addColorStop(0.6, '#1c1538'); bg.addColorStop(1, '#120d26');
    g.fillStyle = bg; g.fillRect(0, 0, 900, 1270);
    for (let i = 0; i < 14000; i++) { g.fillStyle = `rgba(255,255,255,${seeded(i) * 0.04})`; g.fillRect(seeded(i + 7) * 900, seeded(i + 13) * 1270, 1.6, 1.6); }
    g.strokeStyle = gold; g.globalAlpha = 0.8; g.lineWidth = 3; g.strokeRect(44, 44, 812, 1182); g.lineWidth = 1.4; g.strokeRect(60, 60, 780, 1150); g.globalAlpha = 1;
    g.textAlign = 'center'; g.fillStyle = gold; g.font = '600 28px Inter';
    if ('letterSpacing' in g) g.letterSpacing = '14px';
    g.fillText('MUSE', 457, 136); if ('letterSpacing' in g) g.letterSpacing = '0px';
    const wx = 175, wy = 180, ww = 550, wh = 620, arch = () => { g.beginPath(); g.moveTo(wx, wy + ww / 2); g.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0); g.lineTo(wx + ww, wy + wh); g.lineTo(wx, wy + wh); g.closePath(); };
    const m = priv() ? null : memoryPhoto(), im = m ? await loadImg(thumb(m)) : null;
    g.save(); arch(); g.clip();
    if (im) {
      const k = Math.max(ww / im.width, wh / im.height); g.drawImage(im, wx + (ww - im.width * k) / 2, wy + (wh - im.height * k) / 2, im.width * k, im.height * k);
      const v = g.createLinearGradient(0, wy + wh * 0.6, 0, wy + wh); v.addColorStop(0, 'rgba(18,13,38,0)'); v.addColorStop(1, 'rgba(18,13,38,.55)'); g.fillStyle = v; g.fillRect(wx, wy, ww, wh);
    } else { // a little constellation: one star per person
      const sky = g.createRadialGradient(450, 430, 20, 450, 470, 420); sky.addColorStop(0, '#2c2257'); sky.addColorStop(1, '#0d0a1e'); g.fillStyle = sky; g.fillRect(wx, wy, ww, wh);
      const pts = TH.slice(0, 14).map((t, k) => [wx + 70 + seeded(k * 3 + 1) * (ww - 140), wy + 90 + seeded(k * 5 + 2) * (wh - 170), Math.min(9, 2.5 + Math.log2(1 + t.messages.length) * 0.5), t.color]);
      g.strokeStyle = 'rgba(228,197,130,.35)'; g.lineWidth = 1.2; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
      pts.forEach(([x, y, r, c]) => { const h = g.createRadialGradient(x, y, 0, x, y, r * 4); h.addColorStop(0, c); h.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = h; g.fillRect(x - r * 4, y - r * 4, r * 8, r * 8); g.fillStyle = '#fff6e0'; g.beginPath(); g.arc(x, y, r * 0.45, 0, 7); g.fill(); });
    }
    g.restore(); arch(); g.strokeStyle = gold; g.lineWidth = 3; g.stroke();
    const A = allScope(), first = A.M[0]?.[T], last = A.M.at(-1)?.[T];
    g.fillStyle = '#f7efdf'; g.font = '800 104px Fraunces'; g.fillText('Our words', 450, 945);
    g.fillStyle = 'rgba(247,239,223,.72)'; g.font = '500 30px Inter'; g.fillText(first ? `${dateOf(first).getUTCFullYear()} – ${dateOf(last).getUTCFullYear()}` : '', 450, 1012);
    g.fillStyle = gold; g.font = '600 24px Inter'; g.fillText(`${num(A.M.length)} messages · ${TH.length} ${TH.length === 1 ? 'person' : 'people'}`, 450, 1140);
    g.beginPath(); g.moveTo(380, 1065); g.lineTo(520, 1065); g.strokeStyle = 'rgba(228,197,130,.55)'; g.lineWidth = 1.4; g.stroke();
    return cv;
  }
  function insidePage() {
    const cv = document.createElement('canvas'); cv.width = 600; cv.height = 860;
    const g = cv.getContext('2d'); g.fillStyle = '#f5edda'; g.fillRect(0, 0, 600, 860);
    g.fillStyle = '#7a6a52'; g.textAlign = 'center'; g.font = 'italic 600 40px Fraunces'; g.fillText('Muse', 300, 380);
    g.font = '400 20px Inter'; g.fillStyle = '#9a8a70'; g.fillText('every message, kept', 300, 420);
    return cv;
  }

  function onThisDay() {
    const A = allScope(), now = new Date(), mo = now.getMonth(), da = now.getDate(), yr = now.getFullYear(), by = new Map();
    for (const m of A.M) {
      const d = dateOf(m[T]); if (d.getUTCMonth() !== mo || d.getUTCDate() !== da || d.getUTCFullYear() >= yr) continue;
      const key = d.getUTCFullYear() + '|' + m[THR]; const e = by.get(key) || { y: d.getUTCFullYear(), k: m[THR], n: 0, line: '', t: m[T] };
      e.n++; const x = m[TXT] || ''; if (m[WHO] !== 0 && x.length > e.line.length && x.length < 160 && !/^https?:/.test(x)) e.line = x;
      by.set(key, e);
    }
    return [...by.values()].sort((a, b) => b.n - a.n)[0] || null;
  }
  const VIEW_NAME = { timeline: 'Timeline', photos: 'Photos', places: 'Places', voice: 'Voice', shared: 'Shared', galaxy: 'Galaxy' };
  function cards() {
    const p = priv(), out = [], A = allScope();
    const otd = onThisDay();
    if (otd) {
      const t = TH[otd.k], ago = new Date().getFullYear() - otd.y;
      out.push(`<button class="gc" data-day="${otd.k}|${dayKey(otd.t)}"><span class="gc-k">On this day · ${ago} year${ago > 1 ? 's' : ''} ago</span>
        <b>${p || !otd.line ? `${num(otd.n)} message${otd.n === 1 ? '' : 's'} that day` : `“${esc(otd.line)}”`}</b>
        <span class="gc-w">${p ? '<i class="gc-dot"></i>Someone' : `<i class="gc-dot" style="background:${t.color}"></i>${esc(t.name)}`} · ${otd.y}</span></button>`);
    }
    const last = local.get('last', '');
    const lm = /^#(all|p(\d+))\/(\w+)/.exec(last);
    if (lm && (!lm[2] || TH[+lm[2]])) {
      const name = lm[2] ? TH[+lm[2]].name : 'Everyone';
      out.push(`<button class="gc" data-go="${esc(last)}"><span class="gc-k">Pick up where you left off</span><b>${p && lm[2] ? 'Your last conversation' : esc(name)}</b><span class="gc-w">${VIEW_NAME[lm[3]] || 'Timeline'}</span></button>`);
    }
    const first = A.M[0]?.[T];
    out.push(`<button class="gc" data-go="#all/galaxy"><span class="gc-k">Your galaxy</span><b>${num(A.M.length)} messages</b><span class="gc-w">${TH.length} ${TH.length === 1 ? 'person' : 'people'}${first ? ` · since ${dateOf(first).getUTCFullYear()}` : ''}</span></button>`);
    out.push(`<button class="gc" data-story><span class="gc-k">Story</span><b>Play your story</b><span class="gc-w">a few minutes, tap to skip</span></button>`);
    $('#cover-cards').innerHTML = out.join(''); $('#cover-cards').scrollLeft = 0;
    $('#cover-dots').innerHTML = out.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('');
  }
  $('#cover-cards').addEventListener('scroll', e => {
    const c = e.currentTarget, i = Math.round(c.scrollLeft / Math.max(1, c.firstElementChild?.offsetWidth + 12 || 1));
    $$('#cover-dots i').forEach((d, j) => d.classList.toggle('on', j === i));
  }, { passive: true });
  $('#cover-cards').addEventListener('click', e => {
    const b = e.target.closest('.gc'); if (!b) return;
    if (b.dataset.day) { const [k, key] = b.dataset.day.split('|'); open(() => { goScope('p' + k); setTimeout(() => openDay(threadScope(+k), key), 60); }); }
    else if (b.dataset.go) open(() => { location.hash = b.dataset.go; });
    else if (b.hasAttribute('data-story')) open(() => Story.open(allScope()));
  });

  async function show() {
    if (shown) return;
    shown = true; opening = false;
    el.hidden = false; el.classList.remove('opening', 'gone'); document.body.classList.add('covered');
    $('#cover-priv').checked = priv();
    $('#cover-time').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    cards();
    await paint();
  }
  async function paint() {
    const cv = await art(), canvas = $('#cover-3d'), flat = $('#cover-flat');
    if (!shown) return;
    book && book.dispose(); book = null;
    try {
      const S = await loadScenes();
      book = await S.book(canvas, { art: cv, inside: insidePage(), reduced: reducedMotion() });
      canvas.hidden = false; flat.hidden = true; el.dataset.gpu = book.kind;
    } catch (e) {
      console.warn('cover 3d', e);
      canvas.hidden = true; flat.hidden = false; flat.replaceChildren(cv); el.dataset.gpu = 'flat';
    }
  }
  async function open(then) {
    if (!shown || opening) return;
    opening = true;
    el.classList.add('opening');
    if (book) await book.open(); else { $('#cover-flat').classList.add('open'); await wait(reducedMotion() ? 200 : 700); }
    try { sessionStorage.setItem('muse.coverDone', '1'); } catch { /* no storage */ }
    if (then) then();
    el.classList.add('gone');
    await wait(reducedMotion() ? 50 : 380);
    el.hidden = true; shown = false; opening = false; document.body.classList.remove('covered');
    $('#cover-flat').classList.remove('open');
    book && book.dispose(); book = null;
  }
  // a tap on the book (not a drag) opens it here
  let down = null;
  $('#cover-stage').addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, performance.now()]; });
  $('#cover-stage').addEventListener('pointerup', e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 8 && performance.now() - down[2] < 400) open(); down = null; });
  $('#cover-use').onclick = () => open();
  $('#cover-priv').onchange = e => { local.set('coverPrivate', e.target.checked ? '1' : '0'); cards(); paint(); };

  addEventListener('resize', () => {
    learn();
    if (shown && wide()) open();                                     // unfolded: the book opens into the big screen
    else if (!shown && wasWide && narrow() && current.view && !toldFold && mode() !== 'off') { toldFold = true; toast('Folded — carry on here, nothing was lost'); }
    wasWide = wide();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    if (POCKET && away > 5 * 60e3) { navigator.serviceWorker?.controller?.postMessage({ type: 'lock' }); location.reload(); return; }
    if (away > 3 * 60e3 && wanted() && !Story.on) show();             // back after a while on the folded phone
  });
  return {
    get on() { return shown; },
    boot() { learn(); let done = false; try { done = sessionStorage.getItem('muse.coverDone') === '1'; } catch { /* no storage */ } if (wanted() && !done) { show(); return true; } return false; },
    show, open,
    menu() {
      const m = mode(), p = priv();
      return [
        [`Fold cover: ${m === 'auto' ? 'Auto (foldable phones)' : m === 'always' ? 'Every small screen' : 'Off'} · change`, () => { local.set('cover', m === 'auto' ? 'always' : m === 'always' ? 'off' : 'auto'); toast(`Fold cover: ${({ auto: 'every small screen', always: 'off', off: 'auto' })[m]}`); }],
        [`${p ? '● ' : '○ '}Hide names and photos on the cover`, () => local.set('coverPrivate', p ? '0' : '1')],
        ['Show the cover now', () => show()],
      ];
    },
  };
})();

/* ------------------------------------------------------------------ aurora: a slow light behind the Night look */
const Aurora = (() => {
  let cv = null, gl = null, prog = null, uT, uR, raf = 0, last = 0;
  const t0 = performance.now();
  const want = () => document.documentElement.dataset.style === 'night' && local.get('aurora', '1') !== '0';
  const FS = `precision mediump float; uniform vec2 r; uniform float t;
    void main() {
      vec2 uv = gl_FragCoord.xy / r; float x = uv.x * r.x / r.y; vec3 col = vec3(0.0);
      for (int i = 0; i < 3; i++) {
        float f = float(i);
        float y0 = 0.80 - f * 0.12 + 0.07 * sin(x * 1.1 + t * 0.05 * (f + 1.0) + f * 2.0) + 0.035 * sin(x * 2.7 - t * 0.08 + f * 1.7);
        float d = uv.y - y0;
        float line = exp(-d * d * (380.0 + f * 160.0));
        float rays = 0.78 + 0.22 * sin(x * 21.0 + f * 4.0 + t * 0.12) * sin(x * 8.0 - t * 0.07 + f);
        float curtain = d < 0.0 ? exp(d * (7.0 + f * 2.0)) * rays : 0.0;
        vec3 c = i == 0 ? vec3(0.55, 0.36, 0.96) : (i == 1 ? vec3(0.93, 0.30, 0.62) : vec3(0.20, 0.78, 0.72));
        col += c * (line * 0.45 + curtain * 0.30) * (1.0 - f * 0.22);
      }
      col *= smoothstep(0.25, 0.75, uv.y);
      float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 1.0);
      gl_FragColor = vec4(col, a);
    }`;
  function init() {
    cv = document.createElement('canvas'); cv.id = 'aurora'; cv.setAttribute('aria-hidden', 'true');
    document.body.prepend(cv);
    gl = cv.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    uT = gl.getUniformLocation(prog, 't'); uR = gl.getUniformLocation(prog, 'r');
    return true;
  }
  function draw(now) {
    const w = Math.max(1, Math.round(innerWidth / 4)), h = Math.max(1, Math.round(innerHeight / 4)); // soft light: a small picture, stretched
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(uR, w, h); gl.uniform1f(uT, reducedMotion() ? 40 : (now - t0) / 1000 + 40);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function loop(now) {
    raf = 0;
    if (!want() || document.hidden) return;
    if (now - last > 1000 / 24) { last = now; draw(now); }
    if (!reducedMotion()) raf = requestAnimationFrame(loop);
  }
  function update() {
    if (!want()) { if (cv) cv.hidden = true; return; }
    if (!cv && !init()) { cv && cv.remove(); cv = null; local.set('aurora', '0'); return; }
    cv.hidden = false;
    if (!raf) raf = requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', update);
  addEventListener('resize', () => { if (cv && !cv.hidden && !raf) raf = requestAnimationFrame(loop); });
  return { update, menu: () => document.documentElement.dataset.style === 'night' ? [[`${local.get('aurora', '1') !== '0' ? '● ' : '○ '}Aurora light in the background`, () => { local.set('aurora', local.get('aurora', '1') !== '0' ? '0' : '1'); update(); }]] : [] };
})();


/* ------------------------------------------------------------------ hidden messages: kept out of sight everywhere, on this device's settings */
function applyHidden() {
  const keys = store.get('hiddenMsgs', []);
  if (!keys.length) return;
  for (const key of keys) {
    const hit = Saved.resolve(key); if (!hit) continue;
    const m = TH[hit[0]].messages[hit[1]];
    if (m[ATT] >= 0) { const x = TH[hit[0]].media[m[ATT]]; if (x) x.ty = 'hidden'; m[ATT] = -1; }
    m[KIND] = 'deleted'; m[TXT] = 'Hidden message';
  }
}
function hideMessage(k, i) {
  const key = Saved.keyOf(k, i), list = store.get('hiddenMsgs', []);
  if (!list.includes(key)) list.push(key);
  store.set('hiddenMsgs', list);
  const m = TH[k].messages[i];
  if (m[ATT] >= 0) { const x = TH[k].media[m[ATT]]; if (x) x.ty = 'hidden'; m[ATT] = -1; }
  m[KIND] = 'deleted'; m[TXT] = 'Hidden message';
  Object.keys(scopes).forEach(id => { delete scopes[id]; });
  toast('Hidden. Undo any time in Saved → Hidden messages');
}
function hiddenList() {
  const keys = store.get('hiddenMsgs', []);
  if (!keys.length) return '';
  return `<details class="hidden-list"><summary>🙈 ${keys.length} hidden message${keys.length === 1 ? '' : 's'}</summary>
    ${keys.map(k => { const [t] = k.split('|'); return `<div class="hidden-row"><span>${fDate(+t)} · ${fTime(+t)}</span><button class="chip" data-unhide="${esc(k)}">Show again</button></div>`; }).join('')}</details>`;
}
document.addEventListener('click', e => {
  const u = e.target.closest('[data-unhide]'); if (!u) return;
  store.set('hiddenMsgs', store.get('hiddenMsgs', []).filter(k => k !== u.dataset.unhide));
  store.flush().catch(() => {}).finally(() => { try { sessionStorage.setItem('muse.toast', 'Message shown again'); } catch { /* no storage */ } location.reload(); });
});

/* ------------------------------------------------------------------ saved: move them between the phone and the Mac */
function exportSaved() {
  const data = { muse: 'saved', v: 1, at: new Date().toISOString(), bookmarks: store.get('bookmarks', []), hidden: store.get('hiddenMsgs', []) };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `Muse saved ${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  toast('Saved file downloaded. Open it in Muse on your other device: Saved → Import');
}
function importSaved(file) {
  file.text().then(txt => {
    const d = JSON.parse(txt);
    if (d.muse !== 'saved') throw new Error('not a saved file');
    const mine = store.get('bookmarks', []), by = new Map(mine.map(b => [b.k, b]));
    let added = 0;
    for (const b of d.bookmarks || []) {
      const cur = by.get(b.k);
      if (!cur) { by.set(b.k, b); added++; continue; }
      cur.c = [...new Set([...(cur.c || []), ...(b.c || [])])];
      if ((b.n || '').length > (cur.n || '').length) cur.n = b.n;
    }
    store.set('bookmarks', [...by.values()].sort((a, b) => (b.at || 0) - (a.at || 0)));
    const hid = new Set([...store.get('hiddenMsgs', []), ...(d.hidden || [])]);
    const newHidden = hid.size !== store.get('hiddenMsgs', []).length;
    store.set('hiddenMsgs', [...hid]);
    Saved.refreshCount();
    if (newHidden) { store.flush().catch(() => {}).finally(() => { try { sessionStorage.setItem('muse.toast', `Imported ${added} saved message${added === 1 ? '' : 's'}`); } catch { /* */ } location.reload(); }); return; }
    toast(`Imported ${added} new saved message${added === 1 ? '' : 's'}`); Saved.open();
  }).catch(() => toast('That isn’t a Muse saved file'));
}

/* ------------------------------------------------------------------ "for you": the top of the home page */
function forYou(el) {
  const out = [];
  let last = null; try { last = JSON.parse(local.get('lastRead', 'null')); } catch { /* */ }
  if (last && TH[last.k] && TH[last.k].messages[last.i]) {
    const t = TH[last.k], m = t.messages[last.i];
    out.push(`<button class="fy" data-fy="read" style="--c:${t.color}"><span class="fy-k">Continue reading</span><b>${esc(t.name)}</b><span class="fy-s">${fDate(m[T])}${m[TXT] ? ' · “' + esc(m[TXT].slice(0, 60)) + (m[TXT].length > 60 ? '…' : '') + '”' : ''}</span></button>`);
  }
  const saved = Saved.list().map(b => [b, Saved.resolve(b.k)]).filter(x => x[1]);
  if (saved.length) {
    const d = new Date(), [b, hit] = saved[Math.floor(seeded(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) * saved.length)];
    const t = TH[hit[0]], m = t.messages[hit[1]];
    out.push(`<button class="fy" data-fy="saved" data-k="${hit[0]}" data-i="${hit[1]}" style="--c:${t.color}"><span class="fy-k">★ From your saved</span><b>“${esc((m[TXT] || b.x || 'a photo').slice(0, 80))}”</b><span class="fy-s">${esc(m[WHO] === 1 ? ME : t.name)} · ${fDate(m[T])}</span></button>`);
  }
  const A = allScope(), y = new Date().getFullYear() - 1;
  const ys = Review.years(A);
  const ry = ys.includes(y) ? y : ys[0];
  if (ry) out.push(`<button class="fy" data-fy="review" data-y="${ry}" style="--c:#f472b6"><span class="fy-k">Year in review</span><b>Your ${ry}</b><span class="fy-s">the people, the words, the photos</span></button>`);
  out.push(`<button class="fy" data-fy="search" style="--c:#38bdf8"><span class="fy-k">Find anything</span><b>Search every message</b><span class="fy-s">a word, a phrase, a day</span></button>`);
  el.innerHTML = `<div class="kicker" style="margin:0 0 10px">For you</div><div class="fy-row">${out.join('')}</div>`;
  el.onclick = e => {
    const b = e.target.closest('[data-fy]'); if (!b) return;
    if (b.dataset.fy === 'read') Reader.open(threadScope(last.k), last.i);
    if (b.dataset.fy === 'saved') Reader.open(threadScope(+b.dataset.k), +b.dataset.i);
    if (b.dataset.fy === 'review') Review.play(allScope(), +b.dataset.y);
    if (b.dataset.fy === 'search') Search.open();
  };
}

/* ------------------------------------------------------------------ firsts and milestones, and inside jokes */
const LOVE = /\b(i love (you|u)|love (you|u|ya)|luv (you|u)|ily)\b/i, MISS = /\b(i miss (you|u)|miss (you|u|ya))\b/i;
function milestones(sc) {
  const M = sc.M, out = [], n = M.length;
  const add = (i, icon, label) => { if (i != null && i >= 0 && i < n) out.push({ i, icon, label }); };
  add(0, '👋', 'The first message');
  if (sc.photos.length) add(sc.MED[sc.photos[0]].m, '📷', 'The first photo');
  if (sc.audios.length) add(sc.MED[sc.audios[0]].m, '🎤', 'The first voice note');
  if (sc.CALLS.length) add(sc.CALLS[0].m, '📞', 'The first call');
  const firstOf = re => { for (let i = 0; i < n; i++) if (M[i][KIND] === 'text' && re.test(M[i][TXT] || '')) return i; return -1; };
  const lv = firstOf(LOVE); if (lv >= 0) add(lv, '❤️', `The first “love you”, from ${nameOf(sc, M[lv][WHO])}`);
  const ms = firstOf(MISS); if (ms >= 0) add(ms, '🥺', `The first “miss you”, from ${nameOf(sc, M[ms][WHO])}`);
  for (const k of [1000, 5000, 10000, 25000, 50000, 100000]) if (n >= k) add(k - 1, '✨', `Message number ${num(k)}`);
  let gap = 0, gi = -1;
  for (let i = 1; i < n; i++) { const g = M[i][T] - M[i - 1][T]; if (g > gap) { gap = g; gi = i; } }
  if (gap > 14 * 86400) add(gi, '🌙', `Back after ${Math.round(gap / 86400)} days of silence`);
  const bd = sc.S.busiestDay?.[0];
  if (bd) add(lowerBound(M, dayT(bd)), '🔥', `The busiest day: ${num(sc.S.busiestDay[1])} messages`);
  return out.sort((a, b) => a.i - b.i);
}
let GRAMS = null; // every word pair, counted per conversation: built once, in the background
function buildGrams() {
  if (GRAMS) return GRAMS;
  const STOP = Review.STOP, all = new Map(), per = TH.map(() => new Map());
  TH.forEach((t, k) => {
    const mp = per[k];
    for (const m of t.messages) {
      if (m[KIND] !== 'text' || !m[TXT]) continue;
      const w = fold(m[TXT]).replace(/https?:\/\/\S+/g, ' ').match(/\p{L}[\p{L}']*/gu); if (!w) continue;
      const seen = new Set(), side = m[WHO] === 1 ? 1 : 0;
      for (let j = 0; j < w.length; j++) {
        const grams = [];
        if (w[j].length >= 4 && !STOP.has(w[j])) grams.push(w[j]);
        if (j + 1 < w.length && !(STOP.has(w[j]) && STOP.has(w[j + 1]))) grams.push(w[j] + ' ' + w[j + 1]);
        for (const g of grams) {
          if (seen.has(g)) continue; seen.add(g);
          let e = mp.get(g); if (!e) mp.set(g, e = [0, 0, m[T]]); e[side]++;
          all.set(g, (all.get(g) || 0) + 1);
        }
      }
    }
  });
  return GRAMS = { all, per };
}
function insideJokes(sc) {
  const { all, per } = buildGrams(), mp = per[sc.k], total = sc.M.length;
  const res = [];
  for (const [g, [a, b, first]] of mp) {
    const here = a + b; if (here < 5 || !a || !b) continue;
    const elsewhere = all.get(g) - here;
    const score = here / (1 + elsewhere * 3) * (g.includes(' ') ? 1.6 : 1);
    if (elsewhere <= here * 0.15 && score > 2.5) res.push({ g, here, first, score });
  }
  res.sort((x, y) => y.score - x.score);
  const pick = []; for (const r of res) { if (pick.some(p => p.g.includes(r.g) || r.g.includes(p.g))) continue; pick.push(r); if (pick.length >= 10) break; }
  return pick.map(r => ({ ...r, per: total ? r.here / total : 0 }));
}
function moments(sc, el) {
  const ms = milestones(sc);
  el.innerHTML = `<div class="section-head"><div><div class="kicker">Moments</div><h2>Firsts and milestones</h2></div></div>
    <div class="ms-row">${ms.map(x => { const m = sc.M[x.i]; return `<button class="ms" data-i="${x.i}"><span class="ms-ico">${x.icon}</span><span class="ms-l">${esc(x.label)}</span><span class="ms-d">${fDate(m[T])}</span>${m[TXT] && m[KIND] === 'text' ? `<span class="ms-q">“${esc(m[TXT].slice(0, 90))}${m[TXT].length > 90 ? '…' : ''}”</span>` : ''}</button>`; }).join('')}</div>
    <div class="jokes" id="jokes"><div class="faint" style="padding:8px 2px">Finding your inside jokes…</div></div>`;
  el.onclick = e => {
    const b = e.target.closest('.ms'); if (b) return Reader.open(sc, +b.dataset.i);
    const j = e.target.closest('[data-joke]'); if (j) { Search.open({ k: sc.k }); const q = $('#sr-q'); q.value = `"${j.dataset.joke}"`; q.dispatchEvent(new Event('input')); }
  };
  const fill = () => {
    if (!document.body.contains(el)) return;
    const jk = insideJokes(sc), box = $('#jokes', el); if (!box) return;
    box.innerHTML = jk.length ? `<div class="section-head" style="margin-top:22px"><div><div class="kicker">Only you two</div><h2>Inside jokes</h2></div><p class="faint" style="margin:0">Words you use together, and hardly anywhere else. Tap one to find every time.</p></div>
      <div class="joke-cloud">${jk.map((x, r) => `<button class="joke" data-joke="${esc(x.g)}" style="font-size:${Math.round(22 - r * 1.1)}px"><b>${esc(x.g)}</b><small>${num(x.here)}× · since ${fmt(x.first, { month: 'short', year: 'numeric' })}</small></button>`).join('')}</div>`
      : '';
  };
  (window.requestIdleCallback || (f => setTimeout(f, 200)))(fill);
}

/* ------------------------------------------------------------------ text size, quick lock, what's new */
const TEXT_SIZES = [['s', 'Small', 0.92], ['m', 'Normal', 1], ['l', 'Large', 1.12], ['xl', 'Extra large', 1.25]];
function applyTextSize() { const z = (TEXT_SIZES.find(x => x[0] === local.get('textSize', 'm')) || TEXT_SIZES[1])[2]; document.documentElement.style.setProperty('--tz', z); document.documentElement.classList.toggle('tz', z !== 1); }
function quickLock() {
  if (POCKET && window.MUSE_LOCK) return window.MUSE_LOCK();
  const c = document.createElement('div'); c.className = 'curtain';
  c.innerHTML = '<div><span class="brand-mark"></span><p>Muse is covered</p><small>Tap twice to come back</small></div>';
  document.body.appendChild(c);
  c.addEventListener('dblclick', () => c.remove());
  let t = 0; c.addEventListener('pointerup', () => { const now = Date.now(); if (now - t < 350) c.remove(); t = now; });
}
{ let t = 0; $('#scope-title').addEventListener('pointerup', () => { const now = Date.now(); if (now - t < 350) quickLock(); t = now; }); }
const WHATS_NEW = ['n2', [
  '⌕ Search every message, offline', '📖 A new reader with bubbles and a year slider', '★ Save messages with notes and collections',
  '🗓 Year in review', '✨ Firsts, milestones and inside jokes on each person', '🙈 Hide single messages', '☝ Fingerprint unlock and small updates on the phone',
]];
function whatsNew() {
  if (local.get('seenNew', '') === WHATS_NEW[0]) return;
  local.set('seenNew', WHATS_NEW[0]);
  const c = document.createElement('div'); c.className = 'whatsnew';
  c.innerHTML = `<b>What’s new in Muse</b><ul>${WHATS_NEW[1].map(x => `<li>${esc(x)}</li>`).join('')}</ul><button class="btn primary">Got it</button>`;
  document.body.appendChild(c);
  c.querySelector('button').onclick = () => c.remove();
}

/* ------------------------------------------------------------------ boot */
store.load().then(() => {
  // Night is the default look; earlier picks from the style preview are reset once
  if (POCKET) document.body.classList.add('pocket');
  if (store.get('lookVersion') !== 2) { store.set('lookVersion', 2); store.set('style', 'night'); }
  setStyle(store.get('style', 'night'), false);
  applyTextSize();
  applyRenames();
  applyExclusions();
  applyHidden();
  peopleBar();
  Saved.refreshCount();
  try { const t = sessionStorage.getItem('muse.toast'); if (t) { sessionStorage.removeItem('muse.toast'); setTimeout(() => toast(t), 400); } } catch { /* no storage */ }
  try {
    const g = JSON.parse(sessionStorage.getItem('muse.goto') || 'null');
    if (g) { sessionStorage.removeItem('muse.goto'); const k = threadOfConvo(g.key); if (k >= 0) setTimeout(() => { goScope('p' + k); if (g.msg) toast(g.msg); }, 50); }
  } catch { /* no storage */ }
  route();
  const covered = Cover.boot();
  if (!covered && !store.get('seenStory', false)) { local.set('seenNew', WHATS_NEW[0]); Story.open(allScope()); } else setTimeout(whatsNew, 900);
});
})();
