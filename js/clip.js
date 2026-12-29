// «3D клип» в «Рендере»: камера облетает изделие, двери и ящики открываются — получается видео MP4.
// Каждый кадр — среднее нескольких проходов со сдвигом света и камеры: мягкие тени, затенение в углах, гладкие края.
import * as THREE from 'three';
import { buildScene, lightOf, kelvin, photoCam } from './photo.js';
import { mp4Writer } from './mp4.js';

const RAD = Math.PI / 180, smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
export const MOVES = { orbit: 'Оборот вокруг', swing: 'Влево — вправо', zoom: 'Приближение', rise: 'Облёт сверху', points: 'По моим ракурсам' };
export const DOORS = { no: 'Не двигать', cycle: 'Открыть и закрыть', open: 'Открыть и оставить', one: 'По очереди' };
const SIZES = { fhd: ['1920×1080 — экран', 1920, 1080], hd: ['1280×720 — быстрее', 1280, 720], vert: ['1080×1920 — Reels, Stories', 1080, 1920], sq: ['1080×1080 — квадрат', 1080, 1080] };
const QUAL = { fast: ['Быстро', 10], good: ['Хорошо', 24], best: ['Максимум', 48] };
const FPS = 30;

// Положение камеры в момент t (0…1). s — { move, dist, pts }, b — { c, sp, fov } исходный вид
export function camAt(s, b, t) {
  const o = { c: b.c.clone(), th: b.sp.theta, ph: b.sp.phi, r: b.sp.radius, fov: b.fov };
  if (s.move === 'points' && s.pts && s.pts.length > 1) {
    const P = s.pts, n = P.length - 1, x = Math.min(n - 1e-6, t * n), i = Math.floor(x), k = smooth(x - i), A = P[i], B = P[i + 1];
    const d = Math.atan2(Math.sin(B.th - A.th), Math.cos(B.th - A.th)), L = (p, q) => p + (q - p) * k;
    return { c: new THREE.Vector3().fromArray(A.c).lerp(new THREE.Vector3().fromArray(B.c), k), th: A.th + d * k, ph: L(A.ph, B.ph), r: L(A.r, B.r), fov: L(A.fov, B.fov) };
  }
  o.ph = Math.min(o.ph, 88 * RAD);
  if (s.move === 'orbit') o.th += t * 2 * Math.PI;
  else if (s.move === 'swing') o.th += 50 * RAD * Math.sin(t * 2 * Math.PI);
  else if (s.move === 'zoom') { o.r *= 1.35 - 0.7 * smooth(t); o.th += (-14 + 28 * t) * RAD; }
  else if (s.move === 'rise') { o.ph = (86 - 50 * Math.sin(t * Math.PI)) * RAD; o.th += (t - 0.5) * 150 * RAD; }
  return o;
}
// Насколько открыт i-й из n фасадов и ящиков в момент t
export function openAt(mode, t, i, n) {
  if (mode === 'cycle') { const d = n > 1 ? i / (n - 1) * 0.08 : 0; return smooth((t - 0.15 - d) / 0.17) * (1 - smooth((t - 0.68 - d) / 0.17)); }
  if (mode === 'open') { const d = n > 1 ? i / (n - 1) * 0.15 : 0; return smooth((t - 0.25 - d) / 0.25); }
  if (mode === 'one') { const w = 0.92 / n, a = 0.04 + i * w, k = Math.min(w * 1.6, 0.4); return smooth((t - a) / (k * 0.4)) * (1 - smooth((t - a - k * 0.6) / (k * 0.4))); }
  return 0;
}
const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

export class ClipScene {
  constructor(v, G, o) {                                  // G — GradientEquirectTexture; o — свет, температура, фон
    this.v = v; if (v.endIntro) v.endIntro();
    const cam = this.cam = photoCam(v, o.view, 16 / 9, o.pose), L = this.L = o.hdri && o.hdri.on ? { ...lightOf('studio'), hdri: true } : lightOf(o.light, o.lp), tone = kelvin(o.kelvin);
    const auto = v.autoRoom, glow = L.dark && !v.glow && v.setGlow, mode = v.colorMode;
    if (glow) v.setGlow(true); if (auto) v.setAutoRoom(false); if (v.setMode && mode !== 'color') v.setMode('color');       // стены берём все: какие мешают — решается в каждом кадре
    try { this.scene = buildScene(v, G, cam, L, tone, null, o.hdri && o.hdri.on ? o.hdri : null); } finally { if (v.setMode && mode !== 'color') v.setMode(mode); if (auto) v.setAutoRoom(true); if (glow) v.setGlow(false); }
    const { floor, c, span } = this.scene.userData; this.c = c; this.span = span; this.parts = [];
    let key = null; this.scene.traverse(x => { if (x.isPointLight) key = x; });
    this.dir = key ? key.position.clone().sub(c).normalize() : new THREE.Vector3(0.4, 0.8, 0.5).normalize(); this.soft = L.r * 0.17;
    if (key) this.scene.remove(key);
    for (const m of this.scene.children) if (m.isMesh && m !== floor) {
      const M = m.material; m.castShadow = m.receiveShadow = true; if (m.userData.src) this.parts.push(m);
      if (M.transmission > 0) { M.opacity = M.userData.op || Math.min(0.4, 1 - M.transmission + 0.08); M.transmission = 0; M.transparent = true; M.depthWrite = false; m.castShadow = false; }
      if (M.emissiveIntensity > 4) M.emissiveIntensity = 3;
      M.side = THREE.DoubleSide; M.shadowSide = THREE.DoubleSide;
    }
    floor.material.dispose(); floor.material = new THREE.ShadowMaterial({ opacity: L.dark ? 0.55 : 0.3 }); floor.receiveShadow = true;
    const env = L.dark ? L.env * 1.6 : L.env; this.scene.environmentIntensity *= 0.55;
    const light = (i, col, size, blur) => { const l = new THREE.DirectionalLight(col, i), s = l.shadow, R = span * 1.05; l.castShadow = true; s.mapSize.set(size, size); s.radius = blur; Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: span * 6 }); s.camera.updateProjectionMatrix(); s.normalBias = span / 900; s.bias = -0.0006; l.target.position.copy(c); this.scene.add(l, l.target); return l; };
    this.key = light(key ? L.i * 1.1 : 0.9, new THREE.Color(0xfffbf6).multiply(tone), 2048, 2); this.sky = light(1.9 * env, tone.clone(), 1024, 7);
    this.bg = new THREE.Color(o.bg || '#ffffff'); if (L.dark) this.bg.multiplyScalar(0.06); this.ev = Math.pow(2, (o.adj && o.adj.ev) || 0);
    this.canvas = document.createElement('canvas');
    const r = this.r = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    r.setPixelRatio(1); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setClearColor(0, 0); r.autoClear = false;
    const quad = (fs, u, x = {}) => { const s = new THREE.Scene(), m = new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: fs, ...x }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q); return { s, u }; };
    this.qc = new THREE.OrthographicCamera();
    this.addQ = quad('uniform sampler2D t; uniform float k; varying vec2 vUv; void main(){ gl_FragColor = min(texture2D(t, vUv), vec4(12.0)) * k; }', { t: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true });
    this.outQ = quad(`uniform sampler2D t; uniform vec3 bg; uniform float e; varying vec2 vUv;
      vec3 neutral(vec3 c){ const float S = 0.8 - 0.04, D = 0.15; c *= e; float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < S) return c; float d = 1.0 - S, n = 1.0 - d * d / (p + d - S); c *= n / p; float g = 1.0 - 1.0 / (D * (p - n) + 1.0); return mix(c, vec3(n), g); }
      vec3 srgb(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
      void main(){ vec4 p = texture2D(t, vUv); float a = clamp(p.a, 0.0, 1.0); vec3 c = a > 0.001 ? srgb(neutral(p.rgb / a)) : vec3(0.0); gl_FragColor = vec4(mix(srgb(bg), c, a), 1.0); }`, { t: { value: null }, bg: { value: this.bg }, e: { value: 1.18 * this.ev } });
    // фасады и ящики: открываем только те, что умеют; прежнее положение вернём
    this.movers = [...(v.movers || []), ...(v.manual || [])]; this.k0 = this.movers.map(m => m.k); this.hide = o.hide || new Set();
    if (o.ks) { for (const m of this.movers) m.k = o.ks.get(m) || 0; this.place(); } this.kIn = this.movers.map(m => m.k);   // двери — как в выбранном окне рендера
    const fw = cam.getWorldDirection(new THREE.Vector3()), far = Math.max(span * 0.2, c.clone().sub(cam.position).dot(fw));   // куда смотрит камера: точка на луче напротив изделия
    this.pose = this.toPose(cam, cam.position.clone().addScaledVector(fw, far));
  }
  toPose(cam, c) { const s = new THREE.Spherical().setFromVector3(cam.position.clone().sub(c)); return { c: c.clone(), sp: s, fov: cam.fov }; }
  size(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.r.setSize(w, h, false); for (const t of [this.rt, this.acc]) if (t) t.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); this.acc = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false }); this.fit = null;
  }
  // Исходный вид для движений вокруг изделия: центр изделия и расстояние, с которого оно видно целиком при любом повороте
  base(s) {
    if (s.move === 'zoom' && !s.fit) { const p = this.pose, k = Math.max(1, (this.v.camera.aspect || 1.6) / (this.w / this.h)); return { c: p.c, fov: p.fov, sp: new THREE.Spherical(p.sp.radius * k * (s.dist || 1), p.sp.phi, p.sp.theta) }; }
    const phis = s.move === 'rise' ? [36 * RAD, 60 * RAD, 86 * RAD] : [Math.min(this.pose.sp.phi, 86 * RAD)], key = [this.w, this.h, this.pose.fov, ...phis.map(x => x.toFixed(3))].join();
    if (!this.fit || this.fit.key !== key) {
      const box = new THREE.Box3(); for (const m of this.parts) { const it = m.userData.src.userData.item; if (it && it.cat !== 'room' && it.box) box.union(it.box); } if (box.isEmpty()) box.setFromCenterAndSize(this.c, new THREE.Vector3(1, 1, 1).multiplyScalar(this.span));
      const c = box.getCenter(new THREE.Vector3()), q = box.getSize(new THREE.Vector3()).multiplyScalar(0.5), tv = Math.tan(this.pose.fov * RAD / 2), th = tv * this.w / this.h; let r = 50;
      for (const ph of phis) for (let i = 0; i < 24; i++) {
        const Z = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1, ph, i / 24 * 2 * Math.PI)), X = new THREE.Vector3(Z.z, 0, -Z.x).normalize(), Y = new THREE.Vector3().crossVectors(Z, X);
        for (let j = 0; j < 8; j++) { const p = new THREE.Vector3(j & 1 ? q.x : -q.x, j & 2 ? q.y : -q.y, j & 4 ? q.z : -q.z); r = Math.max(r, p.dot(Z) + 1.13 * Math.max(Math.abs(p.dot(X)) / th, Math.abs(p.dot(Y)) / tv)); }
      }
      this.fit = { key, c, r };
    }
    return { c: this.fit.c, fov: this.pose.fov, sp: new THREE.Spherical(this.fit.r * (s.dist || 1), Math.min(this.pose.sp.phi, 86 * RAD), this.pose.sp.theta) };
  }
  doors(mode, t) {
    if (mode === 'no' || !mode) return; const n = this.movers.length;
    this.movers.forEach((m, i) => { m.k = openAt(mode, t, i, n); }); this.place();
  }
  place() { const s = new Set(); for (const m of this.movers) for (const it of this.v.moverItems(m)) s.add(it); for (const it of s) this.v.placeItem(it); }
  frame(s, t, passes) {
    const v = this.v, p = camAt(s, this.base(s), t), cam = this.cam, V = v.camera, keep = [V.position.clone(), V.quaternion.clone(), v.controls.target.clone()];
    cam.position.copy(p.c).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(p.r, Math.min(Math.PI - 0.05, Math.max(0.05, p.ph)), p.th))); cam.up.set(0, 1, 0); cam.lookAt(p.c);
    cam.fov = p.fov; cam.aspect = this.w / this.h; cam.near = Math.max(2, p.r / 200); cam.far = p.r + this.span * 40; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    this.doors(s.doors, t);
    if (v.autoRoom) { V.position.copy(cam.position); V.quaternion.copy(cam.quaternion); v.controls.target.copy(p.c); V.updateMatrixWorld(true); v.updateRoomOcclusion(); }
    v.scene.updateMatrixWorld(true);
    for (const m of this.parts) { const q = m.userData.src; let on = true; for (let o = q; o; o = o.parent) if (!o.visible) { on = false; break; } if (on && (q.userData.item || q.userData.host) && this.hide.has((q.userData.item || q.userData.host).part)) on = false; m.visible = on; if (on) { if (!q.userData.host) m.geometry = q.geometry; m.matrix.copy(q.matrixWorld); m.matrixWorld.copy(q.matrixWorld); } }
    if (v.autoRoom) { V.position.copy(keep[0]); V.quaternion.copy(keep[1]); v.controls.target.copy(keep[2]); V.updateMatrixWorld(true); v.updateRoomOcclusion(); }
    const r = this.r, D = this.span * 3, X = new THREE.Vector3(-this.dir.z, 0, this.dir.x).normalize(), Y = new THREE.Vector3().crossVectors(this.dir, X), n = passes;
    r.setRenderTarget(this.acc); r.clear(); this.addQ.u.t.value = this.rt.texture; this.addQ.u.k.value = 1 / n;
    for (let i = 0; i < n; i++) {
      const a = halton(i + 1, 2), b = halton(i + 1, 3), g = Math.sqrt(a) * this.soft, w = b * 2 * Math.PI, e = Math.sqrt((i + 0.5) / n) * 0.86, az = i * 2.39996;
      this.key.position.copy(this.c).addScaledVector(this.dir.clone().addScaledVector(X, g * Math.cos(w)).addScaledVector(Y, g * Math.sin(w)).normalize(), D);
      this.sky.position.copy(this.c).add(new THREE.Vector3(e * Math.cos(az), Math.sqrt(1 - e * e), e * Math.sin(az)).multiplyScalar(D));
      cam.setViewOffset(this.w, this.h, a - 0.5, b - 0.5, this.w, this.h);
      r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, cam); r.setRenderTarget(this.acc); r.render(this.addQ.s, this.qc);
    }
    cam.clearViewOffset(); this.outQ.u.t.value = this.acc.texture; r.setRenderTarget(null); r.clear(); r.render(this.outQ.s, this.qc);
    return this.canvas;
  }
  // Ракурс с кадра — для «По моим ракурсам»
  take(s, t) { const p = camAt(s, this.base(s), t); return { c: p.c.toArray(), th: p.th, ph: p.ph, r: p.r, fov: p.fov }; }
  dispose() {
    this.movers.forEach((m, i) => { m.k = this.k0[i]; }); this.place(); this.v.render();
    for (const m of this.parts) m.material.dispose(); for (const t of [this.rt, this.acc]) if (t) t.dispose(); this.r.dispose(); this.r.forceContextLoss();
  }
}

export async function openClip(v, o, { toast = () => {}, name = 'KONTUR', esc = s => s } = {}) {
  const { GradientEquirectTexture } = await import('three-gpu-pathtracer');
  const KEY = 'bqr-clip'; let sv = {}; try { sv = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* нет */ }
  const C0 = [...(v.movers || []), ...(v.manual || [])].length > 0;
  const s = { move: 'swing', doors: C0 ? 'cycle' : 'no', sec: 10, size: 'fhd', q: 'good', dist: 1, bg: '#ffffff', text: '', ...sv, pts: [] };
  if (!MOVES[s.move] || s.move === 'points') s.move = 'orbit'; if (!DOORS[s.doors]) s.doors = 'no'; if (!SIZES[s.size]) s.size = 'fhd'; if (!QUAL[s.q]) s.q = 'good'; s.sec = Math.min(60, Math.max(3, +s.sec || 10)); s.dist = Math.min(2, Math.max(0.5, +s.dist || 1));
  const C = new ClipScene(v, GradientEquirectTexture, { ...o, bg: s.bg }), has = C.movers.length > 0; if (!has) s.doors = 'no';
  const keep = () => { const { pts, ...x } = s; try { localStorage.setItem(KEY, JSON.stringify(x)); } catch { /* полно */ } };
  const op = (a, x, f = y => y) => Object.entries(a).map(([k, t]) => `<option value="${k}"${k === x ? ' selected' : ''}>${f(t)}</option>`).join('');
  const m = document.createElement('div'); m.className = 'modal clip-dlg';
  m.innerHTML = `<div class="mbox"><div class="mhead"><b>3D клип</b><span class="sp"></span><button class="cl-x" title="Закрыть" aria-label="Закрыть">✕</button></div>
    <div class="cl-set"><label>Движение <select data-c="move">${op(MOVES, s.move)}</select></label>${has ? `<label>Двери и ящики <select data-c="doors">${op(DOORS, s.doors)}</select></label>` : ''}
      <label>Длительность, с <input type="number" data-c="sec" min="3" max="60" value="${s.sec}"></label><label>Размер <select data-c="size">${op(SIZES, s.size, t => t[0])}</select></label><label>Качество <select data-c="q">${op(QUAL, s.q, t => t[0])}</select></label>
      <label>Расстояние <input type="range" data-c="dist" min="0.5" max="2" step="0.05" value="${s.dist}"></label><label>Фон <input type="color" data-c="bg" value="${s.bg}"></label><label>Подпись <input type="text" data-c="text" maxlength="60" value="${esc(s.text)}" placeholder="Название или телефон"></label></div>
    <div class="cl-pts" hidden><span></span><button data-a="pt">＋ Запомнить ракурс</button><button data-a="ptx">Очистить</button><small>Поверните изделие мышью или пальцем, приблизьте колесом или ползунком «Расстояние» и запомните. Нужно от двух ракурсов.</small></div>
    <div class="cl-view"><canvas></canvas></div>
    <div class="cl-foot"><button data-a="play" title="Просмотр или пауза">❚❚</button><input type="range" class="cl-t" min="0" max="1" step="0.001" value="0" aria-label="Момент клипа"><span class="cl-st"></span><button class="primary" data-a="go">Создать клип</button><button data-a="stop" hidden>Отменить</button><a class="cl-save" data-a="save" hidden>⬇ Скачать MP4</a><button data-a="back" hidden>Изменить</button></div></div>`;
  document.body.append(m);
  const $ = q => m.querySelector(q), cv = $('.cl-view canvas'), x2 = cv.getContext('2d'), st = $('.cl-st'), T = $('.cl-t'); let play = !matchMedia('(prefers-reduced-motion: reduce)').matches, t = 0, last = 0, raf = 0, busy = false, stop = false, url = '', free = { th: 0, ph: 0 };
  const ready = () => s.move !== 'points' || s.pts.length > 1;
  // «По моим ракурсам», пока ракурсов мало или пауза: показываем вид, который сейчас крутит пользователь
  const view = () => s.move === 'points' && (!play || !ready()) && !busy ? { ...s, move: 'free' } : s;
  const paint = (g, w, h, src) => { g.drawImage(src, 0, 0, w, h); if (s.text) { const f = Math.round(Math.min(w, h) * 0.042); g.font = `600 ${f}px "GOST type A", "Segoe UI", sans-serif`; g.textBaseline = 'alphabetic'; g.fillStyle = C.L.dark || C.bg.r + C.bg.g + C.bg.b < 0.9 ? '#fff' : '#222'; g.fillText(s.text, f, h - f); } };
  const show = pass => { const [, W, H] = SIZES[s.size], k = Math.min(1, 860 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k); C.size(w, h); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const q = view(); if (q.move === 'free') { const p = C.pose.sp.clone(); C.pose.sp.theta += free.th; C.pose.sp.phi = Math.min(86 * RAD, Math.max(4 * RAD, p.phi + free.ph)); try { C.frame(q, t, pass); } finally { C.pose.sp.copy(p); } } else C.frame(q, t, pass); paint(x2, w, h, C.canvas); };
  let dirty = 1;                                          // 1 — быстрый кадр, дальше стоячий кадр дорисовывается начисто
  const loop = now => { if (!m.isConnected) return; raf = requestAnimationFrame(loop); if (busy || url) return; const dt = Math.min(100, now - (last || now)); last = now; if (play && ready()) { t = (t + dt / 1000 / s.sec) % 1; T.value = t; show(3); dirty = 2; } else if (dirty) { show(dirty === 1 ? 3 : 16); dirty = dirty === 1 ? 2 : 0; } };
  const ui = () => { $('.cl-pts').hidden = s.move !== 'points'; $('.cl-pts span').textContent = `Ракурсов: ${s.pts.length}`; $('[data-a=play]').textContent = play ? '❚❚' : '▶'; $('[data-a=go]').disabled = !ready(); m.classList.toggle('busy', busy); $('[data-a=go]').hidden = busy || !!url; $('[data-a=stop]').hidden = !busy; $('[data-a=save]').hidden = $('[data-a=back]').hidden = !url; $('[data-a=play]').hidden = T.hidden = !!url || busy; dirty = 1; };
  const back = () => { if (url) URL.revokeObjectURL(url); url = ''; const e = $('video'); if (e) e.remove(); cv.hidden = false; st.textContent = ''; ui(); };
  const close = () => { if (busy) { stop = true; return setTimeout(close, 60); } cancelAnimationFrame(raf); back(); document.removeEventListener('keydown', key, true); m.remove(); C.dispose(); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (!busy) close(); } };
  document.addEventListener('keydown', key, true); $('.cl-x').onclick = close;
  m.querySelector('.cl-set').oninput = e => { const k = e.target.dataset.c; if (!k) return; s[k] = k === 'sec' ? Math.min(60, Math.max(3, +e.target.value || 10)) : k === 'dist' ? +e.target.value : e.target.value; if (k === 'bg') { C.bg.set(s.bg); if (C.L.dark) C.bg.multiplyScalar(0.06); } if (k === 'doors' && s.doors === 'no') { C.movers.forEach((q, i) => { q.k = C.kIn[i]; }); C.place(); } if (k === 'move') { free = { th: 0, ph: 0 }; if (s.move === 'points') play = false; else play = true; } keep(); ui(); };
  T.oninput = () => { t = +T.value; play = false; ui(); };
  let dr = null; const box = $('.cl-view');
  box.onpointerdown = e => { if (busy || url) return; dr = [e.clientX, e.clientY]; try { box.setPointerCapture(e.pointerId); } catch { /* палец убрали */ } };
  box.onpointermove = e => { if (!dr) return; const dx = (e.clientX - dr[0]) * 0.008, dy = (e.clientY - dr[1]) * 0.006; dr = [e.clientX, e.clientY]; if (s.move === 'points') { play = false; free.th -= dx; free.ph -= dy; } else { C.pose.sp.theta -= dx; C.pose.sp.phi = Math.min(86 * RAD, Math.max(6 * RAD, C.pose.sp.phi - dy)); } ui(); };
  box.onpointerup = box.onpointercancel = () => { dr = null; };
  box.onwheel = e => { if (busy || url) return; e.preventDefault(); s.dist = Math.min(2, Math.max(0.5, s.dist * (e.deltaY > 0 ? 1.06 : 0.94))); $('[data-c=dist]').value = s.dist; keep(); ui(); };
  async function go() {
    busy = true; stop = false; ui(); const [, W, H] = SIZES[s.size], n = Math.round(s.sec * FPS), P = QUAL[s.q][1], out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d'); let w = null;
    try {
      st.textContent = 'Подготовка…'; w = await mp4Writer(W, H, FPS, Math.round(W * H * FPS * 0.16));
      if (!w) throw new Error('этот браузер не умеет записывать MP4 — откройте сайт в свежем Chrome или Edge');
      C.size(W, H); const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        if (stop) { w.cancel(); st.textContent = 'Отменено'; return; }
        if (C.r.getContext().isContextLost()) throw new Error('видеокарта сбросила расчёт — попробуйте меньший размер');
        t = i / (s.move === 'orbit' || s.move === 'swing' ? n : Math.max(1, n - 1)); C.frame(s, t, P); paint(g, W, H, C.canvas); await w.add(out);
        if (i % 3 === 0) { x2.drawImage(out, 0, 0, cv.width, cv.height); const left = (performance.now() - t0) / (i + 1) * (n - i - 1) / 1000; st.textContent = `Кадр ${i + 1} из ${n}${i > 5 ? ' · осталось ' + (left > 90 ? Math.ceil(left / 60) + ' мин' : Math.ceil(left) + ' с') : ''}`; }
        await new Promise(r => setTimeout(r, 0));
      }
      const b = await w.finish(); url = URL.createObjectURL(b); const e = document.createElement('video'); Object.assign(e, { src: url, controls: true, loop: true, muted: true, autoplay: true, playsInline: true }); cv.hidden = true; box.append(e);
      const a = $('[data-a=save]'); a.href = url; a.download = `${String(name).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'KONTUR'} — 3D клип.mp4`; st.textContent = `Готово: ${s.sec} с, ${(b.size / 1048576).toFixed(1).replace('.', ',')} МБ`;
    } catch (e) { console.warn('clip', e); if (w) w.cancel(); st.textContent = ''; toast('Клип не получился: ' + (e.message || e), 6000); } finally { busy = false; t = 0; T.value = 0; ui(); }
  }
  m.onclick = e => {
    const a = e.target.dataset && e.target.dataset.a; if (!a) return;
    if (a === 'play') { play = !play; if (s.move === 'points' && !ready()) { play = false; toast('Запомните хотя бы два ракурса'); } ui(); } else if (a === 'go') go(); else if (a === 'stop') stop = true; else if (a === 'back') back();
    else if (a === 'pt') { const p = C.pose.sp.clone(); C.pose.sp.theta += free.th; C.pose.sp.phi = Math.min(86 * RAD, Math.max(4 * RAD, p.phi + free.ph)); s.pts.push(C.take({ ...s, move: 'free' }, 0)); C.pose.sp.copy(p); ui(); } else if (a === 'ptx') { s.pts = []; ui(); }
  };
  ui(); raf = requestAnimationFrame(loop); return { C, close, go, s };
}
