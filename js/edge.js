// Кромка в 3D: полоса на торце и её толщина, видная с пластей. Данные — из модели Базиса (part.butts: элемент контура, материал, толщина t, ширина w).
// Полосу вырезаем из готовой поверхности детали, поэтому отверстия, пазы и фрезеровка в торце остаются на месте.
import * as THREE from 'three';
import { elemPoints, inPoly, matColor } from './model.js';
const OUT = 0.06;                                            // приподнята над деталью, чтобы поверхности не спорили

// Многоугольник [[x, y, z]…] по одну сторону плоскости a·p >= b
function cut(poly, ax, ay, az, b) {
  const r = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], d = ax * p[0] + ay * p[1] + az * p[2] - b, e = ax * q[0] + ay * q[1] + az * q[2] - b;
    if (d >= 0) r.push(p);
    if ((d > 0 && e < 0) || (d < 0 && e > 0)) { const k = d / (d - e); r.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k]); }
  }
  return r;
}

// Полосы детали: Map материал кромки → { geo, t, w }. Рисунок идёт вдоль кромки (u — длина, v — поперёк, мм).
export function edgeGeos(p, geo) {
  const res = new Map(), P = geo.attributes.position, N = geo.attributes.normal; if (!(p.butts || []).length || !P || !N || geo.index) return res;
  const inside = (x, y) => inPoly(x, y, p.outer) && !p.loops.some(l => l.pts !== p.outer && inPoly(x, y, l.pts));
  const segs = [];
  for (const b of p.butts) {
    const e = (p.c || [])[b.e]; if (!e || !b.mat || !(b.t > 0)) continue;
    const pts = elemPoints(e), arc = e[0] !== 'L'; let s = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x, y] = pts[i], dx = pts[i + 1][0] - x, dy = pts[i + 1][1] - y, len = Math.hypot(dx, dy); if (len < 0.01) continue;
      let ux = dx / len, uy = dy / len, nx = -uy, ny = ux; const mx = x + dx / 2, my = y + dy / 2;      // n — внутрь детали
      if (!inside(mx + nx * 0.7, my + ny * 0.7)) { nx = -nx; ny = -ny; if (!inside(mx + nx * 0.7, my + ny * 0.7)) { s += len; continue; } }
      segs.push({ b, x, y, ux, uy, nx, ny, len, s, tol: arc ? 1 : 0.2, x0: Math.min(x, x + dx) - b.t - 1, x1: Math.max(x, x + dx) + b.t + 1, y0: Math.min(y, y + dy) - b.t - 1, y1: Math.max(y, y + dy) + b.t + 1 }); s += len;
    }
  }
  if (!segs.length || segs.length > 600) return res;
  let z0 = Infinity, z1 = -Infinity; for (let i = 0; i < P.count; i++) { const z = P.getZ(i); if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const T = Math.abs(p.t || 0); if (T > 0 && z1 - z0 > T * 1.6 + 2 && !(p.plast || []).length && !p.butts.some(b => b.w > T + 4)) return res;   // гнутая панель: контур не совпадает с формой
  const out = new Map(), put = (g, poly, nor, uv) => { for (let i = 1; i + 1 < poly.length; i++) for (const q of [poly[0], poly[i], poly[i + 1]]) { g.pos.push(q[0] + nor[0] * OUT, q[1] + nor[1] * OUT, q[2] + nor[2] * OUT); g.nor.push(...nor); g.uv.push(...uv(q)); } };
  for (let i = 0; i + 2 < P.count; i += 3) {
    const tri = [0, 1, 2].map(k => [P.getX(i + k), P.getY(i + k), P.getZ(i + k)]), nz = N.getZ(i), cap = Math.abs(nz) > 0.95;
    if (!cap && Math.abs(nz) > 0.3) continue;
    if (cap && !tri.every(q => Math.abs(q[2] - (nz > 0 ? z1 : z0)) < 0.3)) continue;                  // дно выборки — не пласть
    const X0 = Math.min(tri[0][0], tri[1][0], tri[2][0]), X1 = Math.max(tri[0][0], tri[1][0], tri[2][0]), Y0 = Math.min(tri[0][1], tri[1][1], tri[2][1]), Y1 = Math.max(tri[0][1], tri[1][1], tri[2][1]);
    for (const g of segs) {
      if (X0 > g.x1 || X1 < g.x0 || Y0 > g.y1 || Y1 < g.y0) continue;
      const D = g.nx * g.x + g.ny * g.y, S = g.ux * g.x + g.uy * g.y, along = q => g.ux * q[0] + g.uy * q[1] - S, deep = q => g.nx * q[0] + g.ny * q[1] - D;
      let poly = tri;
      if (cap) { poly = cut(cut(poly, g.nx, g.ny, 0, D - 0.5), -g.nx, -g.ny, 0, -(D + g.b.t)); }
      else { if (!tri.every(q => Math.abs(deep(q)) < g.tol) || N.getX(i) * g.nx + N.getY(i) * g.ny > -0.8) continue; if (g.b.w > 0 && g.b.w < z1 - z0 - 0.5) { const m = (z0 + z1) / 2; poly = cut(cut(poly, 0, 0, 1, m - g.b.w / 2), 0, 0, -1, -(m + g.b.w / 2)); } }
      poly = cut(cut(poly, g.ux, g.uy, 0, S), -g.ux, -g.uy, 0, -(S + g.len)); if (poly.length < 3) continue;
      let o = out.get(g.b.mat); if (!o) out.set(g.b.mat, o = { pos: [], nor: [], uv: [], t: g.b.t, w: g.b.w });
      put(o, poly, cap ? [0, 0, Math.sign(nz)] : [-g.nx, -g.ny, 0], q => [g.s + along(q), cap ? -deep(q) : q[2] - z0]);
    }
  }
  for (const [m, o] of out) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    res.set(m, { geo: g, t: o.t, w: o.w });
  }
  return res;
}

// Длинная сторона картинки — вдоль кромки; turn — повернуть на 90°. Повторный вызов с тем же видом ничего не делает.
export function edgeTurn(o, tall) {
  if (!!o.userData.tall === !!tall) return; o.userData.tall = !!tall;
  const uv = o.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); uv.setXY(i, uv.getY(i), u); } uv.needsUpdate = true;
}

// Старые модели выгружены без вида кромки: цвет берём из названия, а если он там не назван — кромка в цвет детали (null)
export const edgeHint = n => /бел|ч[её]рн|антрацит|сер(ая|ый|ое)|бургунд|бордо|вишн/i.test(n) ? matColor(n) : /кашемир/i.test(n) ? '#cfc4b4' : /графит/i.test(n) ? '#55575a' : null;
