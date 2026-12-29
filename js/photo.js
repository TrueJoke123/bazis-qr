// «Рендер»: фотореалистичный снимок текущего вида (трассировка лучей, three-gpu-pathtracer).
// Отдельная сцена и отдельный холст: живой 3D-вид не трогаем. Результат — картинка (dataURL).
import * as THREE from 'three';

const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

// Источники света. d — к камере, s — влево от камеры, h — высота (в долях), i — сила, env — общий
// рассеянный свет, r — размер источника (больше — мягче тень).
export const LIGHTS = {
  studio: { name: 'Студия', d: 0.32, s: 0.3, h: 0.85, i: 1.4, env: 1, r: 1.1 },
  left: { name: 'Окно слева', d: 0.28, s: 0.75, h: 0.42, i: 2.3, env: 0.5, r: 0.9 },
  right: { name: 'Окно справа', d: 0.28, s: -0.75, h: 0.42, i: 2.3, env: 0.5, r: 0.9 },
  front: { name: 'Спереди', d: 0.85, s: 0.08, h: 0.45, i: 1.9, env: 0.6, r: 0.8 },
  top: { name: 'Сверху', d: 0.12, s: 0.02, h: 0.95, i: 2.2, env: 0.5, r: 0.5 },
  evening: { name: 'Вечер с подсветкой', d: 0.4, s: 0.5, h: 0.6, i: 0.22, env: 0.16, r: 1.2, dark: true },
  custom: { name: 'Свой (перетащите солнце)', d: 0.35, s: 0.3, h: 0.8, i: 1.9, env: 0.55, r: 0.9, custom: true },
};
// Свой свет: lp = { x, y } — где пользователь поставил «солнце» на кадре (доли 0..1, y — вниз), i — сила (0.3..2.5).
// Слева на кадре — свет слева от камеры, выше — выше; d чуть растёт к центру кадра (свет со стороны зрителя).
export function lightOf(key, lp) {
  const L = LIGHTS[key] || LIGHTS.studio;
  if (!L.custom) return L;
  const x = Math.min(1, Math.max(0, lp && lp.x != null ? +lp.x : 0.3)), y = Math.min(1, Math.max(0, lp && lp.y != null ? +lp.y : 0.15));
  const k = Math.min(2.5, Math.max(0.3, lp && lp.i ? +lp.i : 1));
  return { ...L, s: (0.5 - x) * 1.8, h: 0.08 + (1 - y) * 0.95, d: 0.2 + 0.5 * (1 - Math.min(1, Math.abs(x - 0.5) * 2)), i: L.i * k, env: L.env * Math.min(1.4, 0.6 + 0.4 * k) };
}
// Вращение/приближение вида в окне рендера: от позы (или готового ракурса) — новая поза вокруг центра изделия.
// pan — сдвиг вида [вправо, вверх] в долях высоты кадра: камера и точка, вокруг которой вращаем, смещаются вместе.
export function orbitPose(v, view, pose, ar, dYaw, dPitch, zoom, pan) {
  const cam = photoCam(v, view, ar, pose);
  const own = !(VIEWS[view] || {}).d && pose && Array.isArray(pose.t);
  const c = own ? new THREE.Vector3().fromArray(pose.t) : (v.items.some(it => it.cat === 'room') && v.furnitureBox() || v.visibleBox()).getCenter(new THREE.Vector3());   // вокруг изделия, а не всей комнаты
  if (pan && (pan[0] || pan[1])) {
    const e = cam.matrixWorld.elements, X = new THREE.Vector3(e[0], e[1], e[2]), Y = new THREE.Vector3(e[4], e[5], e[6]);
    const k = cam.position.distanceTo(c) * 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const sh = X.multiplyScalar(-pan[0] * k).add(Y.multiplyScalar(pan[1] * k));
    c.add(sh); cam.position.add(sh);
  }
  const off = cam.position.clone().sub(c);
  const sp = new THREE.Spherical().setFromVector3(off);
  sp.theta -= dYaw; sp.phi = Math.min(Math.PI - 0.06, Math.max(0.06, sp.phi - dPitch));
  sp.radius = Math.max(50, sp.radius * (zoom || 1));
  cam.position.copy(c).add(new THREE.Vector3().setFromSpherical(sp));
  cam.up.set(0, 1, 0); cam.lookAt(c);
  cam.near = Math.max(1, sp.radius / 100); cam.far = Math.max(cam.far, sp.radius * 20);
  return { p: cam.position.toArray(), q: cam.quaternion.toArray(), f: cam.fov, n: cam.near, x: cam.far, t: c.toArray() };
}
export const VIEWS = {
  cur: { name: 'Свой вид' },
  iso: { name: 'Три четверти справа', d: [0.55, 0.3, 1] },
  iso2: { name: 'Три четверти слева', d: [-0.55, 0.3, 1] },
  front: { name: 'Прямо', d: [0, 0.04, 1] },
  right: { name: 'Вид справа', d: [1, 0.04, 0] },
  left: { name: 'Вид слева', d: [-1, 0.04, 0] },
  back: { name: 'Вид сзади', d: [0, 0.04, -1] },
  top: { name: 'Вид сверху', d: [0, 1, 0.02] },
};
// Цвет света по температуре, К. 5000 — нейтральный белый (как раньше); сила смягчена, чтобы 2700 не был оранжевым.
export function kelvin(k) {
  const raw = t => {
    t /= 100;
    const R = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
    const G = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
    const B = t >= 66 ? 255 : 138.52 * Math.log(t - 10) - 305.04;
    return new THREE.Color().setRGB(...[R, G, B].map(x => Math.min(255, Math.max(0, x)) / 255), THREE.SRGBColorSpace);
  };
  const a = raw(k || 5000), b = raw(5000), p = 0.7;
  const c = new THREE.Color(Math.pow(a.r / b.r, p), Math.pow(a.g / b.g, p), Math.pow(a.b / b.b, p));
  return c.multiplyScalar(1 / (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b));
}
// Камера для рендера: pose — запомненный вид, view — готовый ракурс (изделие целиком в кадре), иначе вид с экрана.
export const poseOf = v => ({ p: v.camera.position.toArray(), q: v.camera.quaternion.toArray(), f: v.camera.fov, n: v.camera.near, x: v.camera.far });
export function photoCam(v, view, ar, pose) {
  const cam = v.camera.clone(); cam.aspect = ar;
  const d0 = (VIEWS[view] || {}).d;
  if (d0) {
    cam.fov = 32; cam.up.set(0, 1, 0);
    const box = v.visibleBox(), c = box.getCenter(new THREE.Vector3());
    cam.position.copy(c).add(new THREE.Vector3(...d0).normalize()); cam.lookAt(c); cam.updateMatrixWorld(true);
    const e = cam.matrixWorld.elements, X = new THREE.Vector3(e[0], e[1], e[2]), Y = new THREE.Vector3(e[4], e[5], e[6]), Z = new THREE.Vector3(e[8], e[9], e[10]);
    const tv = Math.tan(THREE.MathUtils.degToRad(16)), th = tv * ar;
    let dist = 50;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
      dist = Math.max(dist, p.dot(Z) + 1.12 * Math.max(Math.abs(p.dot(X)) / th, Math.abs(p.dot(Y)) / tv));
    }
    cam.position.copy(c).addScaledVector(Z, dist); cam.near = dist / 100; cam.far = dist * 20;
  } else if (pose) { cam.position.fromArray(pose.p); cam.quaternion.fromArray(pose.q); cam.fov = pose.f; cam.near = pose.n; cam.far = pose.x; }
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  return cam;
}
// «Держать — увидеть исходник»: правая кнопка мыши — сразу, палец — после 0,35 с без движения.
// fn(true) — показать (вернёт false — не показывать), fn(false) — вернуть. pan() — если правой кнопкой ещё и двигают вид: сдвиг отменяет показ.
export function holdPeek(node, fn, pan) {
  const st = { on: false, mouse: false }, ids = new Set(); let t = 0, p = null;
  const off = () => { clearTimeout(t); t = 0; p = null; if (st.on) { st.on = false; fn(false); } };
  const on = e => { if (fn(true) !== false) { st.on = true; try { node.setPointerCapture(e.pointerId); } catch { /* палец уже убрали */ } } };
  node.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    ids.add(e.pointerId); off(); if (ids.size > 1) return;
    st.mouse = e.pointerType === 'mouse'; if (st.mouse && e.button !== 2) return;
    p = { x: e.clientX, y: e.clientY, id: e.pointerId };
    if (st.mouse) on(e); else t = setTimeout(() => on(e), 350);
  });
  node.addEventListener('pointermove', e => { if (p && e.pointerId === p.id && Math.hypot(e.clientX - p.x, e.clientY - p.y) > (st.mouse ? 4 : 9) && (!st.on || (st.mouse && pan && pan()))) off(); });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) node.addEventListener(k, e => { if (k !== 'lostpointercapture') ids.delete(e.pointerId); if (!p || e.pointerId === p.id) off(); });
  return st;
}
// Быстрый набросок кадра обычной графикой — видно ракурс до начала расчёта.
// within — кадр со своими дверями и стенами (viewer.withShot)
const asIs = f => f();
// Стены, пол и потолок без картинки — непрозрачная светлая краска: в Базисе они обычно серые и полупрозрачные,
// чтобы не мешать работе. Свой цвет стены остаётся; картинка и прозрачность, заданная на сайте, — тоже (тогда null).
const PLASTER = new THREE.Color(0xe6e3dd);
export function roomPaint(it) {
  const s = it.mesh.material; if (it.cat !== 'room' || s.map || it.see > 0) return null;
  const h = {}; s.color.getHSL(h, THREE.SRGBColorSpace);
  return h.s < 0.08 && h.l < 0.75 ? PLASTER : s.color;
}
const painted = (v, fn) => {                               // то же в наброске — он не отличается от готового кадра
  const was = [];
  for (const it of v.items) { const c = it.cat === 'room' && it.obj.visible && roomPaint(it); if (!c) continue; const s = it.mesh.material; was.push([s, s.color.clone(), s.opacity, s.depthWrite]); s.color.copy(c); s.opacity = 1; s.depthWrite = true; }
  try { return fn(); } finally { for (const [s, c, o, d] of was) { s.color.copy(c); s.opacity = o; s.depthWrite = d; } }
};
export function photoPreview(v, view, pose, w = 640, within = asIs) {
  const src = v.renderer.domElement, ar = src.width / src.height || 1.6;
  const c = document.createElement('canvas'); c.width = Math.round(ar >= 1 ? w : w * ar); c.height = Math.round(c.width / ar);
  const ng = v.nameGroup, nv = ng && ng.visible; if (ng) ng.visible = false;   // надписи блоков — не в кадр
  inColor(v, () => within(() => { if (ng) ng.visible = false; const cam = photoCam(v, view, ar, pose); painted(v, () => v.renderer.render(v.scene, cam)); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); }));
  if (ng) ng.visible = nv;
  v.render();
  return c;
}

// Рендер всегда в обычных материалах, даже если на экране «Рёбра», «Каркас» и т.п.
const inColor = (v, f) => { const m = v.colorMode; if (!v.setMode || m === 'color') return f(); v.setMode('color'); try { return f(); } finally { v.setMode(m); } };
// Карта поверхностей того же кадра (куда смотрит каждая грань, прозрачно — фон): нужна обработке, чтобы переставлять свет.
export const photoNormals = (v, view, pose, w = 1600, within = asIs) => { const px = within(() => normalsOf(v, view, pose, w)); v.render(); return px; };
function normalsOf(v, view, pose, w) {
  if (v.endIntro) v.endIntro();
  const src = v.renderer.domElement, ar = (v.el.clientWidth || 1600) / (v.el.clientHeight || 1000), W = Math.round(ar >= 1 ? w : w * ar), H = Math.round(W / ar);
  const s = new THREE.Scene(), mat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  v.scene.updateMatrixWorld(true);
  for (const it of v.items) if (shown(it.mesh) && it.mesh.material.opacity >= 0.05) { const m = new THREE.Mesh(it.mesh.geometry, mat); m.matrixAutoUpdate = false; m.matrix.copy(it.mesh.matrixWorld); s.add(m); }
  if (v.photoRoom) for (const o of v.photoRoom.children) s.add(new THREE.Mesh(o.geometry, mat));
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), r = v.renderer, px = new Uint8Array(W * H * 4);
  const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
  r.setRenderTarget(rt); r.setClearColor(0, 0); r.clear(); r.render(s, photoCam(v, view, W / H, pose));
  r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(null); r.setClearColor(cc, ca); rt.dispose(); mat.dispose();
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), d = x.createImageData(W, H);
  for (let y = 0; y < H; y++) d.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  x.putImageData(d, 0, 0); return c;
}

// ---- Коррекция готовой картинки: ev — экспозиция (ступени), c — контраст (−100…100), w — баланс белого (−100 холоднее … 100 теплее).
export const okAdj = a => { a = a && typeof a === 'object' ? a : {}; const n = (v, m) => Math.min(m, Math.max(-m, +v || 0)); return { ev: n(a.ev, 2), c: n(a.c, 100), w: n(a.w, 100) }; };
export const adjOn = a => !!(a && (a.ev || a.c || a.w));
// Таблицы каналов R, G, B (n точек, 0..1) — одни и те же для показа (SVG-фильтр) и для сохранения.
export function adjTables(a, n = 256) {
  const w = a.w / 100, g = [1 + 0.32 * w, 1, 1 - 0.32 * w], lum = 0.2126 * g[0] + 0.7152 + 0.0722 * g[2], k = a.c >= 0 ? 1 + a.c / 70 : 1 + a.c / 140;
  return g.map(q => Array.from({ length: n }, (_, i) => {
    const s = i / (n - 1), l = (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * q / lum * 2 ** a.ev, v = l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
    return Math.min(1, Math.max(0, (v - 0.5) * k + 0.5));
  }));
}
export async function adjImage(url, a) {
  if (!adjOn(a)) return url;
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, T = adjTables(a).map(t => Uint8ClampedArray.from(t, v => v * 255));
  for (let i = 0; i < p.length; i += 4) { p[i] = T[0][p[i]]; p[i + 1] = T[1][p[i + 1]]; p[i + 2] = T[2][p[i + 2]]; }
  x.putImageData(d, 0, 0); return c.toDataURL('image/png');
}

// ---- Освещение HDRI: круговая карта яркостей вокруг изделия вместо лампы. Готовые карты считаются здесь же, свою (.hdr) выбирают файлом.
export const HDRIS = { studio: { name: 'Фотостудия' }, room: { name: 'Комната с окном' }, sky: { name: 'Улица, солнце' }, file: { name: 'Свой файл .hdr…' } };
export const okHd = h => { h = h && typeof h === 'object' ? h : {}; return { on: !!h.on, m: HDRIS[h.m] ? h.m : 'studio', i: Math.min(3, Math.max(0.2, +h.i || 1)), r: Math.min(180, Math.max(-180, +h.r || 0)) }; };
let hdrFile = null;                                   // { w, h, d } — своя карта, до закрытия страницы
export const hdrReady = () => !!hdrFile;
export async function loadHdr(file) {
  const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js');
  const l = new RGBELoader(); l.setDataType(THREE.FloatType);
  const t = l.parse(await file.arrayBuffer());
  if (!t || !t.data || !(t.width > 1) || !(t.height > 1)) throw new Error('это не файл .hdr');
  // уменьшаем до 1024×512 усреднением: свету этого достаточно, а видеокарте легче
  const W = Math.min(1024, t.width), H = Math.min(512, t.height), d = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * t.width / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * t.width / W)), y0 = Math.floor(y * t.height / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * t.height / H));
    let r = 0, g = 0, b = 0, n = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * t.width + i) * 4; r += t.data[k]; g += t.data[k + 1]; b += t.data[k + 2]; n++; }
    const o = (y * W + x) * 3; d[o] = r / n; d[o + 1] = g / n; d[o + 2] = b / n;
  }
  let s = 0, q = 0;                                   // средняя яркость — как у готовых карт
  for (let y = 0; y < H; y++) { const c = Math.sin((y + 0.5) / H * Math.PI); for (let x = 0; x < W; x++) { const o = (y * W + x) * 3; s += c * (0.2126 * d[o] + 0.7152 * d[o + 1] + 0.0722 * d[o + 2]); q += c; } }
  const m = 0.95 / Math.max(1e-6, s / q); for (let i = 0; i < d.length; i++) d[i] *= m;
  hdrFile = { w: W, h: H, d };
}
// az — азимут «откуда смотрит камера»; угол 0 — свет карты слева от камеры. Строка 0 — верх карты.
export function hdrTexture(hd, az, tone) {
  const own = hd.m === 'file' && hdrFile, W = own ? own.w : 512, H = own ? own.h : 256, out = new Float32Array(W * H * 4);
  const rot = az + hd.r * Math.PI / 180, smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  // прямоугольник света: центр (азимут, высота) и половины размеров в радианах, мягкий край
  const win = (a, e, a0, e0, ha, he) => { const da = Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0))); return (1 - smooth(ha * 0.85, ha, da)) * (1 - smooth(he * 0.85, he, Math.abs(e - e0))); };
  const px = (a, e) => {
    if (hd.m === 'sky') {
      const up = e > 0 ? [0.55 + 0.35 * (1 - e), 0.72 + 0.2 * (1 - e), 1.05] : [0.42, 0.4, 0.37], d = Math.acos(Math.min(1, Math.sin(e) * Math.sin(0.75) + Math.cos(e) * Math.cos(0.75) * Math.cos(a + 0.9))), s = 170 * (1 - smooth(0.05, 0.085, d)) + 0.9 * Math.exp(-d * 3);
      return [up[0] * 0.75 + s, up[1] * 0.75 + s * 0.95, up[2] * 0.75 + s * 0.86];
    }
    if (hd.m === 'room') {
      const w = 15 * win(a, e, -1.25, 0.35, 0.42, 0.42) * (Math.abs(Math.sin((a + 1.25) * 7.5)) < 0.06 ? 0.1 : 1), v = e > 0.9 ? 0.85 : e < -0.5 ? 0.35 : 0.55;
      return [v * 1.02 + w * 0.95, v + w, v * 0.94 + w * 1.05];
    }
    const w = 7 * win(a, e, -0.95, 0.5, 0.45, 0.4) + 3 * win(a, e, 1.2, 0.35, 0.35, 0.5) + 5 * win(a, e, Math.PI, 0.7, 0.8, 0.14), v = 0.42 + 0.3 * smooth(-0.6, 1.2, e);
    return [v + w, v + w, v + w];
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // three: u = atan2(z, x) / 2π + 0.5; строка 0 в памяти — низ
    const a = ((x + 0.5) / W - 0.5) * 2 * Math.PI, e = ((y + 0.5) / H - 0.5) * Math.PI, o = (y * W + x) * 4; let c;
    if (own) { const u = (((a - rot) / (2 * Math.PI) + 0.5) % 1 + 1) % 1, k = ((H - 1 - y) * W + Math.min(W - 1, Math.floor(u * W))) * 3; c = [own.d[k], own.d[k + 1], own.d[k + 2]]; } else c = px(rot - a, e);
    out[o] = c[0] * tone.r; out[o + 1] = c[1] * tone.g; out[o + 2] = c[2] * tone.b; out[o + 3] = 1;
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// Сцена для трассировки: видимые детали (без контурных линий, размеров, подсказок), пол, стены-угол, свет.
export function buildScene(v, GradientEquirectTexture, cam, L, tone, spot, hd) {
  const scene = new THREE.Scene();
  v.scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const add = (src, mat, geo) => {
    const m = new THREE.Mesh(geo || src.geometry, mat);
    m.matrixAutoUpdate = false; m.matrix.copy(src.matrixWorld); m.matrixWorld.copy(src.matrixWorld);
    m.userData.src = src; scene.add(m);
    box.expandByObject(src);
  };
  for (const it of v.items) {
    if (!shown(it.mesh)) continue;
    const s = it.mesh.material;
    if (s.opacity < 0.05) continue;
    const mat = new THREE.MeshPhysicalMaterial({ color: s.color.clone(), map: s.map || null });
    const glass = s.opacity < 0.98;
    const hex = s.color.getHex();
    const paint = roomPaint(it), fin = it.fin;
    if (fin && !paint) {                                    // свои настройки поверхности (js/finish.js)
      mat.metalness = fin.m; mat.roughness = fin.r; mat.specularIntensity = fin.spec; mat.ior = fin.ior;
      if (fin.op < 0.98) { mat.transmission = 1 - fin.op; mat.ior = 1.5; mat.thickness = 4; mat.userData.op = fin.op; }
    } else if (paint) { mat.color.copy(paint); mat.roughness = 0.9; }
    else if (!s.map && (hex === 0x00ff00 || (s.color.g > 0.9 && s.color.r < 0.2 && s.color.b < 0.2))) {   // «зелёная заглушка» Базиса → хром
      mat.color.set(0xd9dde2); mat.metalness = 1; mat.roughness = 0.14;
    } else if (it.part.buy && it.cat !== 'room') { mat.metalness = Math.max(s.metalness, 0.75); mat.roughness = Math.min(s.roughness, 0.3); }
    else if (s.metalness > 0.6) { mat.metalness = s.metalness; mat.roughness = Math.min(s.roughness, 0.05); }   // зеркало
    else if (glass) { mat.transmission = 1 - s.opacity * 0.5; mat.roughness = 0.03; mat.ior = 1.5; mat.thickness = 4; }
    else if (it.cat === 'mdf') { mat.roughness = 0.5; mat.clearcoat = 0.08; mat.clearcoatRoughness = 0.4; }  // крашеный МДФ
    else if (it.cat === 'room') { mat.roughness = 0.9; }
    else { mat.roughness = 0.62; }
    add(it.mesh, mat);
    if (!paint) for (const o of it.clads || []) {           // кромка и облицовка — отдельной тонкой поверхностью
      if (!shown(o)) continue; const L = o.userData.look, f = o.userData.fin, m = mat.clone(); m.map = f && f.noMap ? null : L.map; m.color.set(m.map ? '#ffffff' : L.col);
      if (f) { m.metalness = f.m; m.roughness = f.r; m.specularIntensity = f.spec; m.ior = f.ior; } else if (L.m > 0.6) { m.metalness = L.m; m.roughness = Math.min(L.r, 0.05); }
      const g = o.geometry.clone(), P = g.attributes.position, N = g.attributes.normal; for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * 0.15, P.getY(i) + N.getY(i) * 0.15, P.getZ(i) + N.getZ(i) * 0.15);
      add(o, m, g);
    }
    // Подсветка (LED): если включена — светящаяся полоса.
    if (it.glowBar && shown(it.glowBar)) {
      add(it.glowBar, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xfff0dc).multiply(tone), emissiveIntensity: L.dark ? 16 : 12 }));
    }
  }
  // Ножки/опоры без своей формы (непрозрачные габариты фурнитуры).
  if (v.furnBoxes) v.furnBoxes.children.forEach(m => {
    if (!shown(m) || m.material.transparent) return;
    add(m, new THREE.MeshStandardMaterial({ color: m.material.color.clone(), metalness: 0.8, roughness: 0.25 }));
  });
  if (box.isEmpty()) box.copy(v.bbox);

  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z, 600), y0 = box.min.y;

  // Только изделие на белом: белый пол (даёт мягкую тень под изделием), белый фон.
  // После расчёта пол «дотягивается» до цвета фона (см. finish) — шва с фоном не видно.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span * 60, span * 60),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: tone.clone(), emissiveIntensity: 0.35 * L.env }));   // свечение выравнивает пол до белого, тень остаётся
  floor.rotation.x = -Math.PI / 2; floor.position.set(c.x, y0 - 0.6, c.z); scene.add(floor); scene.userData = { floor, c, span };

  // Студия: светлый верх, серый низ — мягкий рассеянный свет со всех сторон; фон — белый.
  const env = new GradientEquirectTexture(256);
  env.topColor.copy(tone); env.bottomColor.set(0x77746f).multiply(tone); env.exponent = 1.6; env.update();
  scene.environment = env; scene.environmentIntensity = L.env;
  scene.background = null;              // прозрачный — в картинке станет фоном (finish)
  if (v.photoRoom) {                    // комната-декорация (js/photoset.js); белый пол уходит под неё
    floor.position.y -= 40;
    for (const o of v.photoRoom.children) { const m = new THREE.Mesh(o.geometry, o.material.clone()); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); m.matrixWorld.copy(o.matrixWorld); scene.add(m); }
  }

  // Большой мягкий «софтбокс»; место — относительно камеры. Без затухания (decay 0): пол освещён ровно.
  const dir = new THREE.Vector3().subVectors(cam.position, c).setY(0);
  if (dir.length() < span * 0.05) dir.set(0, 0, 1);
  dir.normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x), D = span * 6;
  const key = new THREE.PointLight(0xfffbf6, L.i, 0, 0);
  key.color.multiply(tone);
  key.radius = span * L.r;
  key.position.copy(c).addScaledVector(dir, D * L.d).addScaledVector(side, D * L.s).setY(y0 + D * L.h);
  if (hd && hd.on) { scene.environment = hdrTexture(hd, Math.atan2(dir.z, dir.x), tone); scene.environmentIntensity = 0.62 * hd.i; floor.material.emissiveIntensity = 0.2 * hd.i; }   // вместо лампы — карта HDRI
  else scene.add(key);
  // п.10 «Спот»: пятно света туда, куда пользователь поставил значок на кадре; конус с углом a, своя температура.
  // Прожектор висит над камерой и чуть сбоку, светит в выбранную точку изделия.
  if (spot && spot.on) {
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(spot.x * 2 - 1, 1 - spot.y * 2);
    cam.updateMatrixWorld(); ray.setFromCamera(ndc, cam);
    const hits = ray.intersectObjects(scene.children.filter(o => o.isMesh && o !== floor), false);
    const tgt = hits.length ? hits[0].point.clone() : ray.ray.at(cam.position.distanceTo(c), new THREE.Vector3());
    // близко к изделию: конус даёт заметное пятно, а не заливает всё (угол 30° ≈ круг 0,5 высоты изделия)
    const back = new THREE.Vector3().subVectors(cam.position, tgt), dist = Math.min(back.length() * 0.8, span * 0.55);
    back.normalize();
    const pos = tgt.clone().addScaledVector(back, dist).add(new THREE.Vector3(0, dist * 0.4, 0));
    const ang = THREE.MathUtils.degToRad(Math.min(80, Math.max(8, +spot.a || 30)));
    const sl = new THREE.SpotLight(0xffffff, 14 * Math.min(3, Math.max(0.2, +spot.i || 1)), 0, ang, 0.35, 0);
    sl.color.copy(kelvin(spot.k || 3500));
    sl.radius = span * 0.04;
    sl.position.copy(pos); sl.target.position.copy(tgt);
    scene.add(sl); scene.add(sl.target);
  }
  return scene;
}

// Стены в кадре не прячутся, поэтому свет надо впустить: детали помещения, которых камера всё равно не видит, убираем,
// а лампу, оказавшуюся за стеной или потолком, переносим по тому же лучу внутрь комнаты.
export function openRoom(scene, cam, v) {
  const room = scene.children.filter(m => m.isMesh && m.userData.src && (m.userData.src.userData.item || {}).cat === 'room'); if (!room.length) return;
  cam.updateMatrixWorld(true);
  const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), left = [];
  for (const m of room) if (fr.intersectsBox(new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position).applyMatrix4(m.matrixWorld))) left.push(m); else scene.remove(m);
  const key = scene.children.find(x => x.isPointLight), fb = v.furnitureBox(); if (!key || !left.length || !fb) return;
  // луч к лампе — от верха передней стороны изделия: оттуда свет должен доставать
  const from = fb.getCenter(new THREE.Vector3()); from.y = fb.max.y; const back = new THREE.Vector3().subVectors(cam.position, from).setY(0); if (back.length() > 1) from.addScaledVector(back.normalize(), Math.min(300, back.length() * 0.3));
  const ray = new THREE.Raycaster(from, new THREE.Vector3().subVectors(key.position, from).normalize(), 1, key.position.distanceTo(from));
  const sides = left.map(m => m.material.side); left.forEach(m => { m.material.side = THREE.DoubleSide; });
  const hit = ray.intersectObjects(left, false)[0]; left.forEach((m, i) => { m.material.side = sides[i]; });
  if (hit) { key.position.copy(from).addScaledVector(ray.ray.direction, hit.distance * 0.85); key.radius = Math.min(key.radius, hit.distance * 0.12); }
}

// Готовый кадр: изделие — как посчитано (в светлых сценах чуть ярче), пол — цвет фона с тенью от изделия.
// Маска — тот же кадр обычной графикой: красный — изделие, зелёный — пол (вдали от изделия сходит на нет,
// поэтому ни шва на горизонте, ни разводов от бокового света нет).
function finish(src, r, scene, cam, bg, tone, L) {
  const W = src.width, H = src.height, { floor, c: ctr, span } = scene.userData;
  const draw = (cv, blur) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (blur) x.filter = blur; else { x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); }
    x.drawImage(cv, 0, 0, W, H); return [c, x];
  };
  const [c, x] = draw(src);
  const red = new THREE.MeshBasicMaterial({ color: 0xff0000 });
  const fl = new THREE.ShaderMaterial({ uniforms: { c: { value: ctr }, a: { value: span * 0.75 }, b: { value: span * 2.2 } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'uniform vec3 c; uniform float a, b; varying vec3 w; void main(){ gl_FragColor = vec4(0.0, 1.0 - smoothstep(a, b, distance(w.xz, c.xz)), 0.0, 1.0); }' });
  const keep = new Map();
  scene.traverse(o => { if (o.isMesh) { keep.set(o, o.material); o.material = o === floor ? fl : red; } });
  scene.environment = null; scene.background = new THREE.Color(0x000000);
  r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
  r.setClearColor(0x000000, 1); r.setRenderTarget(null); r.autoClear = true; r.render(scene, cam);
  keep.forEach((m, o) => { o.material = m; }); red.dispose(); fl.dispose();
  const m = draw(r.domElement, 'blur(0.7px)')[1].getImageData(0, 0, W, H).data;
  const img = x.getImageData(0, 0, W, H), a = img.data;
  // Незатенённый пол рядом с изделием — эталон «белого».
  const hist = new Uint32Array(256); let n = 0;
  for (let i = 0; i < a.length; i += 28) if (m[i] < 3 && m[i + 1] > 60) { hist[Math.round(0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2])]++; n++; }
  let ref = 255;
  if (n > 200) { let k = n * 0.12; ref = 255; while (ref > 1 && (k -= hist[ref]) > 0) ref--; }
  const big = Math.max(tone.r, tone.g, tone.b) / (0.2126 * tone.r + 0.7152 * tone.g + 0.0722 * tone.b);   // чтобы цветной свет не «выгорал»
  const f = L.dark || L.hdri || n <= 200 || ref < 120 ? 1 : Math.max(1, Math.min(255 / ref / Math.sqrt(big), 1.6));
  const hex = new THREE.Color(bg).getHex(THREE.SRGBColorSpace);
  // Фон чуть подкрашен светом; вечером белый фон гасим.
  const t = [tone.r, tone.g, tone.b].map(v => v / Math.max(tone.r, tone.g, tone.b)), dim = L.dark ? 0.2 : 1;
  const T = [hex >> 16 & 255, hex >> 8 & 255, hex & 255].map((v, j) => v * dim * (1 - 0.22 * (1 - t[j])));
  for (let i = 0; i < a.length; i += 4) {
    const o = m[i] / 255, g = Math.min(1, m[i + 1] / 255 / Math.max(0.004, 1 - o));
    const sh = o < 0.999 ? 1 - g * (1 - Math.min(1, (0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2]) / ref)) : 1;
    for (let j = 0; j < 3; j++) a[i + j] = Math.min(255, o * a[i + j] * f + (1 - o) * T[j] * sh);
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}

// Карты кадра для очистки шума: nd — нормаль (xyz) и глубина (w, 0 — фон); al — цвет материала без света.
function gbuffers(r, scene, cam, W, H) {
  const mk = () => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: true });
  const nd = mk(), al = mk();
  const ndMat = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vn; varying float vz; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vn = normalize(normalMatrix * normal); vz = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec3 vn; varying float vz; void main(){ vec3 n = normalize(vn); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n, vz); }' });
  const keep = new Map(), tmp = [];
  scene.traverse(o => { if (o.isMesh) keep.set(o, o.material); });
  const bg = scene.background, env = scene.environment; scene.background = null; scene.environment = null;
  const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(), tm = r.toneMapping;
  r.toneMapping = THREE.NoToneMapping; r.setClearColor(0x000000, 0); r.autoClear = true;
  keep.forEach((m, o) => { o.material = ndMat; });
  r.setRenderTarget(nd); r.clear(); r.render(scene, cam);
  keep.forEach((m, o) => {
    const a = new THREE.MeshBasicMaterial({ color: m.color ? m.color.clone() : new THREE.Color(1, 1, 1), map: m.map || null, side: m.side, toneMapped: false });
    if (m.emissiveIntensity > 1 || (m.transmission || 0) > 0.3 || (m.metalness || 0) > 0.6) a.color.set(1, 1, 1), a.map = null;   // свет, стекло, металл — без демодуляции
    tmp.push(a); o.material = a;
  });
  r.setRenderTarget(al); r.clear(); r.render(scene, cam);
  keep.forEach((m, o) => { o.material = m; }); tmp.forEach(a => a.dispose()); ndMat.dispose();
  scene.background = bg; scene.environment = env; r.setRenderTarget(null); r.setClearColor(cc, ca); r.toneMapping = tm;
  return { nd, al };
}
// Очистка шума «à-trous» (вейвлет с учётом краёв): свет отделяем от цвета материала, сглаживаем 5 раз
// с шагом 1, 2, 4, 8, 16 пикселей и не переходим через края (другая нормаль, глубина или яркость).
function atrous(r, scene, cam, tex, W, H, FullScreenQuad, spp) {
  const { nd, al } = gbuffers(r, scene, cam, W, H);
  const mk = () => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false });
  let a = mk(), b = mk();
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  // 1) демодуляция: освещённость = цвет / цвет материала
  const demod = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tC: { value: tex }, tA: { value: al.texture } }, vertexShader: vs,
    fragmentShader: 'uniform sampler2D tC, tA; varying vec2 vUv; void main(){ vec4 c = texture2D(tC, vUv); vec3 al = texture2D(tA, vUv).rgb; gl_FragColor = vec4(c.rgb / max(al, vec3(0.03)), c.a); }' }));
  r.setRenderTarget(a); demod.render(r); demod.material.dispose(); demod.dispose();
  const pass = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tC: { value: null }, tN: { value: nd.texture }, px: { value: new THREE.Vector2(1 / W, 1 / H) }, stp: { value: 1 }, sc: { value: 1 } },
    vertexShader: vs,
    fragmentShader: `uniform sampler2D tC, tN; uniform vec2 px; uniform float stp, sc; varying vec2 vUv;
      float lum(vec3 c){ c = c / (1.0 + c); return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
      void main(){
        vec4 c0 = texture2D(tC, vUv); vec4 n0 = texture2D(tN, vUv);
        if (n0.w <= 0.0) { gl_FragColor = c0; return; }
        float l0 = lum(c0.rgb); vec4 sum = vec4(0.0); float ws = 0.0;
        for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
          vec2 uv = vUv + vec2(float(i), float(j)) * px * stp;
          vec4 n = texture2D(tN, uv); if (n.w <= 0.0) continue;
          vec4 c = texture2D(tC, uv);
          float h = (i == 0 ? 0.375 : (abs(i) == 1 ? 0.25 : 0.0625)) * (j == 0 ? 0.375 : (abs(j) == 1 ? 0.25 : 0.0625));
          float wn = pow(max(0.0, dot(n0.xyz, n.xyz)), 64.0);
          float wz = exp(-abs(n.w - n0.w) / (0.012 * n0.w * stp + 1e-3));
          float dl = lum(c.rgb) - l0; float wl = exp(-dl * dl / (sc * sc + 1e-6));
          float w = h * wn * wz * wl; sum += c * w; ws += w;
        }
        gl_FragColor = ws > 0.0 ? sum / ws : c0;
      }` }));
  const it = 5, s0 = spp < 60 ? 0.35 : spp < 200 ? 0.22 : 0.14;
  for (let k = 0; k < it; k++) {
    pass.material.uniforms.tC.value = a.texture; pass.material.uniforms.stp.value = 1 << k; pass.material.uniforms.sc.value = s0 / Math.pow(1.6, k);
    r.setRenderTarget(b); pass.render(r); [a, b] = [b, a];
  }
  pass.material.dispose(); pass.dispose();
  // 2) обратно: освещённость × цвет материала
  const remod = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tC: { value: a.texture }, tA: { value: al.texture } }, vertexShader: vs,
    fragmentShader: 'uniform sampler2D tC, tA; varying vec2 vUv; void main(){ vec4 c = texture2D(tC, vUv); vec3 al = texture2D(tA, vUv).rgb; gl_FragColor = vec4(c.rgb * max(al, vec3(0.03)), c.a); }' }));
  r.setRenderTarget(b); remod.render(r); remod.material.dispose(); remod.dispose();
  r.setRenderTarget(null); a.dispose(); nd.dispose(); al.dispose();
  return b;
}

// opts: { maxW, samples, light, kelvin, view, pose, bg, onCanvas(canvas), onProgress(k, samples), signal: { stop, cancel } }
// signal.stop — досчитать сейчас (с шумоподавлением), signal.cancel — бросить. → Promise<dataURL | null>
export async function photoRender(v, opts = {}) {
  const [{ WebGLPathTracer, GradientEquirectTexture, DenoiseMaterial }, { FullScreenQuad }] = await Promise.all([
    import('three-gpu-pathtracer'), import('three/addons/postprocessing/Pass.js')]);
  const vw = v.el.clientWidth || 1600, vh = v.el.clientHeight || 1000, ar = vw / vh;
  const maxW = opts.maxW || 2400;
  const W = Math.round(ar >= 1 ? maxW : maxW * ar), H = Math.round(ar >= 1 ? maxW / ar : maxW);
  const canvas = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true });
  r.setClearColor(0xffffff, 0);
  r.setPixelRatio(1); r.setSize(W, H, false);
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.05;   // белое остаётся белым
  r.outputColorSpace = THREE.SRGBColorSpace;
  const hd = opts.hdri && opts.hdri.on && (opts.hdri.m !== 'file' || hdrFile) ? opts.hdri : null;
  const L = hd ? { ...LIGHTS.studio, hdri: true } : lightOf(opts.light, opts.lp), tone = kelvin(opts.kelvin);
  const within = opts.within || asIs;
  const cam = within(() => photoCam(v, opts.view, W / H, opts.pose)); cam.near = Math.max(cam.near, 2); cam.updateProjectionMatrix();
  const glow = L.dark && !v.glow && v.setGlow;                // вечером светильники изделия горят всегда
  if (glow) v.setGlow(true);
  let scene;
  try { scene = inColor(v, () => within(() => buildScene(v, GradientEquirectTexture, cam, L, tone, opts.spot, hd))); openRoom(scene, cam, v); } finally { if (glow) v.setGlow(false); }
  if (opts.onCanvas) opts.onCanvas(canvas);
  const pt = new WebGLPathTracer(r);
  pt.tiles.set(...(maxW > 3000 ? [5, 5] : [3, 3]));                    // считаем по частям — страница не «замерзает»
  pt.bounces = 6; pt.transmissiveBounces = 6; pt.filterGlossyFactor = 0.5;
  pt.renderDelay = 0; pt.fadeDuration = 0; pt.minSamples = 1; pt.dynamicLowRes = false; pt.rasterizeScene = false;
  pt.textureSize.set(2048, 2048);
  try {
    if (opts.onProgress) opts.onProgress(0, 0);
    await new Promise(res => setTimeout(res, 30));          // дать странице показать «Подготовка…»
    pt.setScene(scene, cam);
    const total = opts.samples || 400, sig = opts.signal || {};
    const frame = () => new Promise(res => setTimeout(res, 0));   // не rAF: считаем и во вкладке на фоне
    const gl = r.getContext(), px = new Uint8Array(4);
    let n = 1;                                               // сколько кусков считать за один шаг
    while (pt.samples < total && !sig.stop && !sig.cancel) {
      if (gl.isContextLost()) throw new Error('видеокарта сбросила расчёт — попробуйте меньший размер');
      const t0 = performance.now();
      for (let i = 0; i < n && pt.samples < total; i++) pt.renderSample();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // ждём видеокарту: иначе очередь копится и всё «зависает»
      const dt = performance.now() - t0;
      if (dt < 35) n++; else if (dt > 90 && n > 1) n--;
      if (opts.onProgress) opts.onProgress(Math.min(1, pt.samples / total), Math.floor(pt.samples), pt);
      await frame();
    }
    if (sig.cancel) return null;
    // Очистка шума (п.29): сначала фильтр по «картам» кадра — нормали, глубина, цвет материалов
    // (шум убирается на ровных поверхностях, а края деталей и рисунок текстур остаются чёткими),
    // затем мягкое шумоподавление по краям — финальный кадр.
    const sp = Math.max(1, pt.samples);
    if (opts.onProgress) opts.onProgress(1, Math.floor(pt.samples), pt, 'denoise');
    await frame();
    let src = pt.target.texture, tmp = null;
    if (opts.denoise !== false) { try { tmp = atrous(r, scene, cam, src, W, H, FullScreenQuad, sp); if (tmp) src = tmp.texture; } catch (x) { console.warn('denoise', x); } }
    const q = new FullScreenQuad(new DenoiseMaterial({
      map: src, sigma: sp < 60 ? 3 : sp < 200 ? 2.5 : 2, threshold: sp < 60 ? 0.08 : sp < 200 ? 0.05 : 0.03, kSigma: 1 }));
    r.setRenderTarget(null); r.autoClear = true; q.render(r);
    q.material.dispose(); q.dispose(); if (tmp) tmp.dispose();
    return finish(canvas, r, scene, cam, opts.bg || '#ffffff', tone, L);
  } finally {
    try { pt.dispose(); } catch { /* ok */ }
    r.dispose(); r.forceContextLoss();
  }
}
