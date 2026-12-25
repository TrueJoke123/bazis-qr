// Пресеты «Рендера» («Предметный», «Интерьерный») и комната-декорация для моделей без своих стен.
import * as THREE from 'three';

export const PRESETS = {
  item: { name: 'Предметный', hint: 'Изделие на чистом белом фоне, студийный свет' },
  room: { name: 'Интерьерный', hint: 'Изделие в комнате со стенами, мягкий дневной свет' },
};
export const BGS = { '': { name: 'Как в 3D' }, '#ffffff': { name: 'Белый' }, '#eceef1': { name: 'Светло-серый' }, '#8d9299': { name: 'Серый' }, '#111214': { name: 'Чёрный' } };
export const okBg = b => (b && BGS[b] ? b : '');
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Куда смотрит изделие: сумма лицевых сторон фасадов; у углового — по диагонали. Фасадов нет — вперёд (+Z).
function frontOf(v) {
  if (v._psFront) return v._psFront;
  const n = V(0, 0, 0); try { for (const m of v.facadeMarks()) if (Math.abs(m.f.n.y) < 0.5) n.addScaledVector(m.f.n, (m.f.u1 - m.f.u0) * (m.f.v1 - m.f.v0)); } catch { /* без фасадов */ }
  n.y = 0; if (n.length() < 1e4) n.set(0, 0, 1); n.normalize();
  const x = Math.abs(n.x) > Math.abs(n.z), main = x ? V(Math.sign(n.x), 0, 0) : V(0, 0, Math.sign(n.z)), corner = Math.min(Math.abs(n.x), Math.abs(n.z)) > 0.35;
  return (v._psFront = { n: corner ? n : main.clone(), main, corner });
}
const boxOf = v => v.furnitureBox() || v.visibleBox();
function roomBox(v) { const b = new THREE.Box3(); for (const it of v.items) if (it.cat === 'room' && it.box) b.union(it.box); return b.isEmpty() ? null : b; }
// С какой стороны стоит камера: у углового — прямо в угол, иначе справа, а в своей комнате — оттуда, где больше места
export function sideOf(v) {
  const { main, corner } = frontOf(v); if (corner) return 0;
  const R = roomBox(v), right = V(main.z, 0, -main.x); if (!R) return 1;
  return right.dot(R.getCenter(V(0, 0, 0)).sub(boxOf(v).getCenter(V(0, 0, 0)))) < -1 ? -1 : 1;
}

// Поза камеры для пресета: предмет — длинный объектив, чуть сверху; интерьер — широкий, на высоте глаз, вертикали прямые
export function presetPose(v, kind, ar) {
  const B = boxOf(v), c = B.getCenter(V(0, 0, 0)), { n } = frontOf(v), side = sideOf(v), inRoom = kind === 'room', y0 = B.min.y;
  const dir = n.clone().applyAxisAngle(V(0, 1, 0), side * (inRoom ? 0.36 : 0.52)); if (!inRoom) dir.y = 0.24; dir.normalize();
  let fov = inRoom ? 46 : 24; const t = c.clone(), eye = inRoom ? Math.max(c.y, y0 + Math.min(1050, 380 + (B.max.y - y0) * 0.6)) : null;
  if (inRoom) t.y = eye;
  const X = V(0, 1, 0).cross(dir).normalize(), Y = dir.clone().cross(X), tv = Math.tan(THREE.MathUtils.degToRad(fov / 2)), th = tv * ar, pad = inRoom ? 1.22 : 1.14;
  let dist = inRoom ? 850 / tv : 200;
  for (let i = 0; i < 8; i++) { const p = V(i & 1 ? B.max.x : B.min.x, i & 2 ? B.max.y : B.min.y, i & 4 ? B.max.z : B.min.z).sub(t); dist = Math.max(dist, p.dot(dir) + pad * Math.max(Math.abs(p.dot(X)) / th, Math.abs(p.dot(Y)) / tv)); }
  const R = inRoom && roomBox(v);
  if (R) {                                                // в своей комнате остаёмся внутри стен, объектив — шире
    let k = Infinity; for (const a of ['x', 'z']) if (Math.abs(dir[a]) > 1e-4) k = Math.min(k, ((dir[a] > 0 ? R.max[a] - 250 : R.min[a] + 250) - t[a]) / dir[a]);
    if (k < dist && k > dist * 0.55) { fov = Math.min(68, THREE.MathUtils.radToDeg(2 * Math.atan(tv * dist / k))); dist = k; }
  }
  const cam = new THREE.PerspectiveCamera(fov, ar, Math.max(1, dist / 100), dist * 20);
  cam.position.copy(t).addScaledVector(dir, dist); cam.lookAt(t);
  return { p: cam.position.toArray(), q: cam.quaternion.toArray(), f: fov, n: cam.near, x: Math.max(cam.far, 60000), t: t.toArray() };
}
// Настройки сцены для пресета; всё это потом меняется вручную
export function presetSet(v, kind, hasRoom) {
  if (kind === 'item') return { view: 'cur', light: 'studio', k: 5200, wl: 'none', rm: false, bg: '#eceef1', hd: { on: true, m: 'studio', i: 0.6, r: 0 }, adj: { ev: 0, c: 10, w: 0 } };
  return { view: 'cur', light: 'studio', k: 5200, wl: 'auto', rm: !hasRoom, bg: '#ffffff', hd: { on: true, m: 'room', i: hasRoom ? 0.6 : 0.8, r: sideOf(v) >= 0 ? -110 : -35 }, adj: { ev: 0, c: 5, w: 5 } };
}
export const presetOn = (s, kind, hasRoom) => s.hd.on && (kind === 'item' ? s.hd.m === 'studio' && !s.rm && (!hasRoom || s.wl === 'none') : s.hd.m === 'room' && (hasRoom ? s.wl !== 'none' : !!s.rm));

// ---- комната: пол-доска, стена сзади, стена сбоку, потолок. Видны только изнутри, поэтому камеру не закрывают.
let plank = null;
function planks() {
  if (plank) return plank;
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 6; i++) {
    const x = i * 1024 / 6, w = 1024 / 6, cut = rnd() * 1024;
    for (const y of [cut - 1024, cut]) {
      const l = 58 + rnd() * 9; g.fillStyle = `hsl(${30 + rnd() * 5} ${24 + rnd() * 8}% ${l}%)`; g.fillRect(x, y, w, 1024);
      for (let k = 0; k < 46; k++) { const px = x + rnd() * w; g.strokeStyle = `rgba(92,62,34,${0.04 + rnd() * 0.1})`; g.lineWidth = 0.6 + rnd() * 2; g.beginPath(); g.moveTo(px, y); g.bezierCurveTo(px + rnd() * 14 - 7, y + 340, px + rnd() * 14 - 7, y + 680, px + rnd() * 8 - 4, y + 1024); g.stroke(); }
      g.fillStyle = 'rgba(60,40,24,.5)'; g.fillRect(x, y, w, 2);
    }
    g.fillStyle = 'rgba(60,40,24,.5)'; g.fillRect(x, 0, 2, 1024);
  }
  plank = new THREE.CanvasTexture(c); plank.wrapS = plank.wrapT = THREE.RepeatWrapping; plank.colorSpace = THREE.SRGBColorSpace; plank.anisotropy = 8; return plank;
}
function decor(v) {
  if (v._psRoom) return v._psRoom;
  const B = boxOf(v), { main, n, corner } = frontOf(v), right = V(main.z, 0, -main.x), side = corner ? Math.sign(n.dot(right)) || 1 : sideOf(v), S = right.clone().multiplyScalar(side);
  const at = (d, far) => Math.max(B.min.dot(d), B.max.dot(d), V(B.min.x, 0, B.max.z).dot(d), V(B.max.x, 0, B.min.z).dot(d)) + far;
  // плоскости: сзади — вплотную к изделию; сбоку, напротив камеры — у углового вплотную, иначе через 1,1 м
  const back = -at(main.clone().negate(), 4), wall = -at(S.clone().negate(), corner ? 4 : 1100), y0 = B.min.y - 0.4, H = Math.max(2700, B.max.y - B.min.y + 60), depth = Math.max(9000, (at(main, 0) - back) + 8000), wide = Math.max(9000, (at(S, 0) - wall) + 6000);
  const o = main.clone().multiplyScalar(back).addScaledVector(S, wall).setY(y0), g = new THREE.Group(), UP = V(0, 1, 0);
  const quad = (p, a, b, nrm, mat, uv) => {                // четырёхугольник p, p+a, p+a+b, p+b лицом к nrm
    const q = [p, p.clone().add(a), p.clone().add(a).add(b), p.clone().add(b)], ok = a.clone().cross(b).dot(nrm) > 0, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(q.flatMap(x => x.toArray()), 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => nrm.toArray()), 3));
    const [w, h] = uv || [1, 1]; geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, w, 0, w, h, 0, h], 2)); geo.setIndex(ok ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]); g.add(new THREE.Mesh(geo, mat));
  };
  const paint = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, metalness: 0 }), A = S.clone().multiplyScalar(wide), D = main.clone().multiplyScalar(depth), U = UP.clone().multiplyScalar(H);
  quad(o, A, D, UP, new THREE.MeshStandardMaterial({ map: planks(), roughness: 0.55, metalness: 0 }), [wide / 1200, depth / 1200]);
  quad(o, A, U, main, paint(0xe4e0d8)); quad(o, D, U, S, paint(0xdcd8cf)); quad(o.clone().add(U), A, D, UP.clone().negate(), paint(0xf6f5f2));
  // плинтус
  const k = 12, hh = UP.clone().multiplyScalar(70), white = paint(0xf4f3f0), ob = o.clone().addScaledVector(main, k), os = o.clone().addScaledVector(S, k);
  if (!corner) quad(os, D, hh, S, white);
  const l = at(S, 0) - wall, tail = ob.clone().addScaledVector(S, l + 5); quad(tail, S.clone().multiplyScalar(wide - l - 5), hh, main, white); if (!corner) quad(ob, S.clone().multiplyScalar(1090), hh, main, white);
  g.updateMatrixWorld(true); return (v._psRoom = g);
}
// На время кадра: комната и фон; потом 3D — как было
export function withSet(v, s, fn) {
  const bg = okBg(s.bg), g = s.rm ? decor(v) : null; if (!g && !bg) return fn();
  const b0 = v.scene.background, pod = v.podium && v.podium.g, was = [pod, v.grid].map(o => o && o.visible);
  try { if (bg) v.scene.background = new THREE.Color(bg); if (g) { v.scene.add(g); v.photoRoom = g; [pod, v.grid].forEach(o => { if (o) o.visible = false; }); } return fn(); }
  finally { v.scene.background = b0; if (g) { v.scene.remove(g); v.photoRoom = null; [pod, v.grid].forEach((o, i) => { if (o) o.visible = was[i]; }); } }
}
