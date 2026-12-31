// «Размер фасадов»: ширина и высота каждого фасада на его лицевой стороне. Размеры едут вместе с дверью или ящиком.
import * as THREE from 'three';

// Как фасад называют в Базисе: «Фасад», «Дверь», «Ф ШК-8», «Ф-П ШК-3», «Фас. ящика», «фронтальная ПММ» или деталь из папки «Фасад ЛДСП 16мм»
const NAME = /фасад|двер|створк|фронт|^ф(ас)?[\s.\-]/i, NOT = /планк|царг|цокол|полк|стойк|профил|фальш|карниз/i;
const named = p => !NOT.test(p.name || '') && (NAME.test(p.name || '') || /фасад/i.test(String(p.path || '').split(' / ').pop()));
// Фасады с рамкой лица: по одному на дверь или ящик, плюс другие фасадные детали того же движения (не поверх первой)
export function facadeFaces(v) {
  const out = v.facadeMarks().map(m => ({ it: m.it, f: m.f })), done = new Set(out.map(x => x.it));
  for (const it of v.items) {
    if (done.has(it) || it.part.buy || !it.part.m || !it.box || it.cat === 'room' || !named(it.part)) continue;
    const f = v._frontFrame(it), c = it.box.getCenter(new THREE.Vector3()), t = f.n1 - f.n0;
    if (t > 80 || f.u1 - f.u0 < 60 || f.v1 - f.v0 < 60) continue;
    if (!out.some(o => o.it.box.clone().expandByScalar(40).containsPoint(c))) out.push({ it, f });
  }
  return out;
}

export function drawFacadeDims(v, fmt) {
  const g = new THREE.Group(), sz = v.bbox.getSize(new THREE.Vector3()), span = Math.max(sz.x, sz.y, sz.z), keep = [v._g, v.dimColor, v._dimSeen];
  v.dimColor = v.dimOpts.facColor ?? 0x6d28d9; v._dimSeen = null; v._labelLight = true;   // цифры лежат на самом фасаде: светлая обводка и в тёмной теме
  for (const { it, f } of facadeFaces(v)) {
    const W = f.u1 - f.u0, H = f.v1 - f.v0, d = new THREE.Group(); d.userData.item = it; g.add(d); v._g = d;
    const h = Math.min(Math.max(span * 0.032, 45), 130, W * (H < span * 0.17 ? 0.16 : 0.26), H * 0.3), at = (a, b) => new THREE.Vector3().addScaledVector(f.u, a).addScaledVector(f.v, b).addScaledVector(f.n, f.n1 + 1.5);
    const iu = Math.min(h * 1.1, W * 0.2), iv = Math.min(h * 1.1, H * 0.25), key = 'fc:' + it.part.n + ':' + [f.u0, f.v0, f.n1].map(Math.round).join(',');
    v._flatDim(at(f.u0, f.v0 + iv), at(f.u1, f.v0 + iv), f.n, fmt(W), h, f.v.clone(), key + ':w');          // ширина — над нижней кромкой
    v._flatDim(at(f.u1 - iu, f.v0), at(f.u1 - iu, f.v1), f.n, fmt(H), h, f.u.clone().negate(), key + ':h');   // высота — у правой кромки
  }
  [v._g, v.dimColor, v._dimSeen] = keep; v._labelLight = false; return g;
}
// Перед каждым кадром: на место фасада, спрятанный фасад — без размера
export function followFacades(v, g) {
  for (const d of g.children) { const it = d.userData.item, o = it.obj; d.visible = o.visible && it.mesh.visible && !it.dim; d.position.copy(o.position); d.quaternion.copy(o.quaternion); }
}
