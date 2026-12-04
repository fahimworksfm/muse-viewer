/* Muse in 3D: the book on the folded phone's cover screen, and the Memory Galaxy.
   three.js lives in vendor/ (works offline). It draws with WebGPU when the phone has it, WebGL 2 otherwise. */
import * as THREE from './vendor/three.webgpu.min.js';

const { Fn, attribute, uniform, vec4, float, uv, positionGeometry, modelViewMatrix, cameraProjectionMatrix, screenSize, sin, mix, step, abs, max } = THREE;

async function makeRenderer(canvas) {
  const r = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.setClearColor(0x000000, 0);
  await r.init();
  r.kind = r.backend && r.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL';
  return r;
}

/* keep the drawing size in step with the element; draw only while the page is visible */
function runner(r, cam, canvas, frame) {
  let w = 0, h = 0, alive = true;
  const fit = () => {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H || (W === w && H === h)) return;
    w = W; h = H; r.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(fit); ro.observe(canvas); fit();
  const clock = new THREE.Clock();
  const tick = () => { if (!alive) return; fit(); frame(clock.getElapsedTime(), Math.min(clock.getDelta(), 0.05)); };
  const vis = () => r.setAnimationLoop(document.hidden ? null : tick);
  document.addEventListener('visibilitychange', vis); vis();
  return () => { alive = false; ro.disconnect(); document.removeEventListener('visibilitychange', vis); r.setAnimationLoop(null); r.dispose(); };
}

const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
function tween(ms, fn) {
  return new Promise(res => {
    const t0 = performance.now();
    const step_ = now => { const x = Math.min(1, (now - t0) / ms); fn(ease(x)); x < 1 ? requestAnimationFrame(step_) : res(); };
    requestAnimationFrame(step_);
  });
}
function canvasTex(cv) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function stripes(vertical) {
  const cv = document.createElement('canvas'); cv.width = vertical ? 256 : 8; cv.height = vertical ? 8 : 256;
  const g = cv.getContext('2d'); g.fillStyle = '#efe6d2'; g.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 256; i++) {
    g.fillStyle = `rgba(120,96,60,${0.05 + Math.random() * 0.16})`;
    vertical ? g.fillRect(i, 0, 1, 8) : g.fillRect(0, i, 8, 1);
  }
  return canvasTex(cv);
}

/* ------------------------------------------------------------------ the book */
export async function book(canvas, { art, inside, cloth = '#2a1f4d', accent = '#8b5cf6', reduced = false }) {
  const r = await makeRenderer(canvas);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  cam.position.set(0, 0.05, 6.9);

  scene.add(new THREE.HemisphereLight(0xe8e4ff, 0x140c26, 1.6));
  const key = new THREE.DirectionalLight(0xfff4e6, 2.6); key.position.set(3, 4, 6); scene.add(key);
  const rim = new THREE.PointLight(new THREE.Color(accent), 40, 14); rim.position.set(-3.2, -1.5, 2.4); scene.add(rim);

  const W = 1.56, H = 2.2, D = 0.34, B = 0.05;
  const root = new THREE.Group(); scene.add(root);
  const clothMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(cloth), roughness: 0.82, metalness: 0.05 });
  const endMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(accent).multiplyScalar(0.55), roughness: 0.9 });

  const back = new THREE.Mesh(new THREE.BoxGeometry(W + 0.05, H + 0.07, B), clothMat);
  back.position.set(0.025, 0, -(D / 2 + B / 2)); root.add(back);

  const edgeV = stripes(true), edgeH = stripes(false);
  const paper = new THREE.MeshStandardMaterial({ color: 0xf4ecda, roughness: 0.95 });
  const pageTop = inside ? new THREE.MeshStandardMaterial({ map: canvasTex(inside), roughness: 0.95 }) : paper;
  const pages = new THREE.Mesh(new THREE.BoxGeometry(W - 0.04, H - 0.03, D), [
    new THREE.MeshStandardMaterial({ map: edgeV, roughness: 0.95 }), paper,
    new THREE.MeshStandardMaterial({ map: edgeH, roughness: 0.95 }), new THREE.MeshStandardMaterial({ map: edgeH, roughness: 0.95 }),
    pageTop, paper,
  ]);
  pages.position.x = 0.0; root.add(pages);

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(D / 2 + B, D / 2 + B, H + 0.07, 28, 1, true, Math.PI, Math.PI), clothMat.clone());
  spine.material.side = THREE.DoubleSide; spine.scale.x = 0.42; spine.position.x = -W / 2 + 0.01; root.add(spine);

  const pivot = new THREE.Group(); pivot.position.set(-W / 2 + 0.01, 0, D / 2 + B / 2); root.add(pivot);
  const front = new THREE.Mesh(new THREE.BoxGeometry(W + 0.05, H + 0.07, B), [
    clothMat, clothMat, clothMat, clothMat,
    new THREE.MeshStandardMaterial({ map: canvasTex(art), roughness: 0.55, metalness: 0.08 }), endMat,
  ]);
  front.position.x = (W + 0.05) / 2; pivot.add(front);

  // a soft shadow on the "table"
  const shCv = document.createElement('canvas'); shCv.width = shCv.height = 128;
  const sg = shCv.getContext('2d'), grd = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(0,0,0,.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = grd; sg.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shCv), transparent: true, depthWrite: false }));
  shadow.position.set(0.1, -H / 2 - 0.32, -0.2); shadow.rotation.x = -Math.PI / 2.4; scene.add(shadow);

  // tilt with a finger (or the mouse); drifts back on its own
  let tx = 0, ty = 0, dragging = null;
  const pd = e => { dragging = { x: e.clientX, y: e.clientY, tx, ty }; };
  const pm = e => { if (!dragging) return; tx = dragging.tx + (e.clientX - dragging.x) / 160; ty = dragging.ty + (e.clientY - dragging.y) / 260; tx = Math.max(-1.1, Math.min(1.1, tx)); ty = Math.max(-0.5, Math.min(0.5, ty)); };
  const pu = () => { dragging = null; };
  canvas.addEventListener('pointerdown', pd); addEventListener('pointermove', pm); addEventListener('pointerup', pu); addEventListener('pointercancel', pu);

  const state = { opening: false, open: 0, look: 1 };
  const stop = runner(r, cam, canvas, t => {
    if (!dragging) { tx *= 0.96; ty *= 0.96; }
    const sway = reduced ? 0 : Math.sin(t * 0.6) * 0.09;
    const idle = state.look; // 1 = 3/4 view, 0 = straight on
    root.rotation.y = idle * (-0.42 + sway) + tx;
    root.rotation.x = idle * (0.1 + (reduced ? 0 : Math.sin(t * 0.43) * 0.03)) + ty;
    root.position.y = reduced ? 0 : idle * Math.sin(t * 0.8) * 0.05;
    pivot.rotation.y = -state.open * Math.PI * 0.94;
    r.render(scene, cam);
  });

  return {
    kind: r.kind,
    async open(ms = 1300) {
      if (state.opening) return; state.opening = true;
      const z0 = cam.position.z, tx0 = tx, ty0 = ty;
      if (reduced) ms = 450;
      await tween(ms, x => {
        state.look = 1 - x; tx = tx0 * (1 - x); ty = ty0 * (1 - x);
        state.open = Math.min(1, x * 1.25);
        cam.position.z = z0 - (z0 - 3.0) * Math.max(0, (x - 0.35) / 0.65);
      });
    },
    dispose() {
      canvas.removeEventListener('pointerdown', pd); removeEventListener('pointermove', pm); removeEventListener('pointerup', pu); removeEventListener('pointercancel', pu);
      stop();
    },
  };
}

/* ------------------------------------------------------------------ the memory galaxy
   G = { pos: Float32Array(n*3), ci: Uint16Array(n) colour index, palette: [hex], me: Uint8Array(n),
         size: Float32Array(n) in px, grp: Float32Array(n) group (person), tn: Float32Array(n) 0..1 time,
         rings: [{ r, label }], radius } */
export async function galaxy(canvas, G, on = {}) {
  const r = await makeRenderer(canvas);
  const n = G.size.length;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(55, 1, 0.05, 600);

  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
  const col = new Float32Array(n * 3), white = new THREE.Color(0xdfe8ff), c = new THREE.Color();
  const pal = G.palette.map(h => new THREE.Color(h));
  for (let i = 0; i < n; i++) {
    c.copy(pal[G.ci[i]] || white); if (G.me[i]) c.lerp(white, 0.45);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(G.pos, 3));
  geo.setAttribute('iCol', new THREE.InstancedBufferAttribute(col, 3));
  geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(G.size, 1));
  geo.setAttribute('iGrp', new THREE.InstancedBufferAttribute(G.grp, 1));
  geo.setAttribute('iT', new THREE.InstancedBufferAttribute(G.tn, 1));
  geo.instanceCount = n;

  const uTime = uniform(0), uDpr = uniform(r.getPixelRatio()), uFocus = uniform(-1), uFrom = uniform(-1), uTo = uniform(2);
  const uGain = uniform(Math.max(0.28, Math.min(0.95, 26000 / Math.max(1, n))));
  const mat = new THREE.NodeMaterial();
  mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending;
  mat.vertexNode = Fn(() => {
    const p = attribute('iPos', 'vec3'), sz = attribute('iSize', 'float');
    const clip = cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(p, 1)));
    const off = positionGeometry.xy.mul(sz.mul(uDpr).mul(2)).div(screenSize).mul(clip.w);
    return clip.add(vec4(off, 0, 0));
  })();
  mat.fragmentNode = Fn(() => {
    const d = uv().sub(0.5).length().mul(2);
    const glow = float(1).sub(d).max(0).pow(2.2);
    const g = attribute('iGrp', 'float'), tn = attribute('iT', 'float'), p = attribute('iPos', 'vec3');
    const tw = sin(uTime.mul(1.7).add(p.x.mul(13.1)).add(p.z.mul(7.3))).mul(0.22).add(0.78);
    const offPerson = step(-0.5, uFocus).mul(step(0.5, abs(g.sub(uFocus))));
    const offYear = max(step(tn, uFrom), step(uTo, tn));
    const keep = mix(float(1), float(0.07), max(offPerson, offYear));
    const a = glow.mul(tw).mul(uGain).mul(keep);
    return vec4(attribute('iCol', 'vec3').mul(a), a);
  })();
  const stars = new THREE.Mesh(geo, mat); stars.frustumCulled = false; scene.add(stars);

  // the glowing heart of the galaxy
  const coreCv = document.createElement('canvas'); coreCv.width = coreCv.height = 128;
  const cg = coreCv.getContext('2d'), cgr = cg.createRadialGradient(64, 64, 0, 64, 64, 64);
  cgr.addColorStop(0, 'rgba(255,240,255,.9)'); cgr.addColorStop(0.25, 'rgba(190,150,255,.35)'); cgr.addColorStop(1, 'rgba(120,80,255,0)');
  cg.fillStyle = cgr; cg.fillRect(0, 0, 128, 128);
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(coreCv), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  core.material.opacity = 0.55; core.scale.set(G.radius * 0.2, G.radius * 0.2, 1); scene.add(core);

  // a faint ring at the start of each year
  const ringMat = new THREE.LineBasicMaterial({ color: 0x9d8cff, transparent: true, opacity: 0.11 });
  for (const ring of G.rings) {
    const pts = []; for (let i = 0; i <= 128; i++) { const a = i / 128 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * ring.r, 0, Math.sin(a) * ring.r)); }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
  }

  /* camera: drag to turn, pinch / wheel to zoom, slow drift when left alone */
  const view = { yaw: 0.6, pitch: 0.75, dist: 0, vy: 0, vp: 0, target: new THREE.Vector3(), idle: 0 };
  const fitDist = () => { const hf = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect); return Math.max(G.radius * 1.9, G.radius * 0.92 / Math.tan(hf)); };
  const minD = G.radius * 0.12, maxD = G.radius * 4;
  const ptrs = new Map(); let pinch = 0, moved = 0, downAt = 0;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; downAt = performance.now(); view.idle = 0; });
  canvas.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (ptrs.size === 1) { view.vy = -dx * 0.0055; view.vp = dy * 0.0045; view.yaw += view.vy; view.pitch += view.vp; }
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) view.dist = Math.max(minD, Math.min(maxD, view.dist * pinch / d));
      pinch = d;
    }
    view.pitch = Math.max(0.05, Math.min(1.5, view.pitch));
  });
  const up = e => {
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = 0;
    if (moved < 8 && performance.now() - downAt < 450 && on.pick) { const i = pick(e.clientX, e.clientY); on.pick(i, e.clientX, e.clientY); }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); pinch = 0; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); view.idle = 0; view.dist = Math.max(minD, Math.min(maxD, view.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });

  const m = new THREE.Matrix4(), tmp = new THREE.Vector3();
  function pick(x, y) { // the star nearest the finger, within reach
    const rect = canvas.getBoundingClientRect(), px = x - rect.left, py = y - rect.top;
    m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const e = m.elements, P = G.pos, w2 = rect.width / 2, h2 = rect.height / 2;
    let best = -1, bd = 26 * 26;
    for (let i = 0; i < n; i++) {
      if (G.tn[i] <= uFrom.value || G.tn[i] >= uTo.value) continue;
      if (uFocus.value >= 0 && G.grp[i] !== uFocus.value) continue;
      const X = P[i * 3], Y = P[i * 3 + 1], Z = P[i * 3 + 2];
      const w = e[3] * X + e[7] * Y + e[11] * Z + e[15]; if (w <= 0.01) continue;
      const sx = (e[0] * X + e[4] * Y + e[8] * Z + e[12]) / w, sy = (e[1] * X + e[5] * Y + e[9] * Z + e[13]) / w;
      const dx = (sx + 1) * w2 - px, dy = (1 - sy) * h2 - py, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function project(v) { tmp.copy(v).project(cam); const rect = canvas.getBoundingClientRect(); return tmp.z < 1 ? [(tmp.x + 1) / 2 * rect.width, (1 - tmp.y) / 2 * rect.height] : null; }

  const stop = runner(r, cam, canvas, (t, dt) => {
    uTime.value = G.reduced ? 0 : t;
    if (!view.dist) view.dist = Math.min(maxD, fitDist());
    if (!ptrs.size) { view.yaw += view.vy; view.pitch += view.vp; view.vy *= 0.92; view.vp *= 0.9; view.idle += dt; if (!G.reduced && view.idle > 2) view.yaw += dt * 0.035; }
    view.pitch = Math.max(0.05, Math.min(1.5, view.pitch));
    const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    cam.position.set(view.target.x + view.dist * cp * Math.sin(view.yaw), view.target.y + view.dist * sp, view.target.z + view.dist * cp * Math.cos(view.yaw));
    cam.lookAt(view.target);
    r.render(scene, cam);
    on.frame && on.frame(project);
  });

  return {
    kind: r.kind,
    focus(g) { uFocus.value = g == null ? -1 : g; },
    years(a, b) { uFrom.value = a == null ? -1 : a; uTo.value = b == null ? 2 : b; },
    zoom(f) { view.idle = 0; view.dist = Math.max(minD, Math.min(maxD, view.dist * f)); },
    reset() { view.yaw = 0.6; view.pitch = 0.75; view.dist = Math.min(maxD, fitDist()); view.target.set(0, 0, 0); },
    star(i) { return new THREE.Vector3(G.pos[i * 3], G.pos[i * 3 + 1], G.pos[i * 3 + 2]); },
    dispose: stop,
  };
}
