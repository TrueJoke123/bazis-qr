// Вычитание тел. В Базисе вырез часто задают отдельным телом («вырез под навес», материал «Вырез»): это не деталь,
// а место, которое убрали из панели. Здесь такие тела вычитаются из панелей, а сами в модель не попадают.
// Готовый результат операции «Вычитание тел» приходит из Базиса формой самой панели (скрипт 4.33+) — тут делать нечего.
import { toGlobal, toLocal } from './model.js';

const CUT = /^\s*(вырез|вычит|вычет|cutout|subtract)/i, EPS = 0.02;
export const isCutter = p => CUT.test(p.mat || '') || (CUT.test(p.name || '') && !p.edges && !(p.n > 0 && /дсп|мдф|двп|хдф|фанер|стекл|зеркал/i.test(p.mat || '')));

/* ---------- Булева разность на BSP: грани — выпуклые многоугольники [{x,y,z}…] с плоскостью ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function poly(v) {
  let n = [0, 0, 0];
  for (let i = 0; i < v.length; i++) { const c = cross(v[i], v[(i + 1) % v.length]); n = [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; }
  const l = Math.hypot(...n); if (l < 1e-6) return null;
  n = n.map(x => x / l);
  return { v, n, w: dot(n, v[0]) };
}
const flip = p => ({ v: [...p.v].reverse(), n: p.n.map(x => -x), w: -p.w });
function split(P, p, cf, cb, f, b) {
  let t = 0; const ts = p.v.map(v => { const d = dot(P.n, v) - P.w, k = d < -EPS ? 2 : d > EPS ? 1 : 0; t |= k; return k; });
  if (t === 0) return (dot(P.n, p.n) > 0 ? cf : cb).push(p);
  if (t === 1) return f.push(p);
  if (t === 2) return b.push(p);
  const F = [], B = [];
  for (let i = 0; i < p.v.length; i++) {
    const j = (i + 1) % p.v.length, a = p.v[i], c = p.v[j], ta = ts[i], tc = ts[j];
    if (ta !== 2) F.push(a);
    if (ta !== 1) B.push(a);
    if ((ta | tc) === 3) {
      const d = sub(c, a), s = (P.w - dot(P.n, a)) / dot(P.n, d), q = [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s];
      F.push(q); B.push(q);
    }
  }
  if (F.length > 2) f.push({ v: F, n: p.n, w: p.w });
  if (B.length > 2) b.push({ v: B, n: p.n, w: p.w });
}
class Node {
  constructor(ps) { this.P = null; this.f = this.b = null; this.ps = []; if (ps && ps.length) this.build(ps); }
  build(ps) {
    if (!this.P) this.P = { n: ps[0].n, w: ps[0].w };
    const f = [], b = [];
    for (const p of ps) split(this.P, p, this.ps, this.ps, f, b);
    if (f.length) (this.f ||= new Node()).build(f);
    if (b.length) (this.b ||= new Node()).build(b);
  }
  invert() {
    this.ps = this.ps.map(flip); this.P = { n: this.P.n.map(x => -x), w: -this.P.w };
    if (this.f) this.f.invert(); if (this.b) this.b.invert();
    [this.f, this.b] = [this.b, this.f];
  }
  clip(ps) {
    let f = [], b = [];
    for (const p of ps) split(this.P, p, f, b, f, b);
    if (this.f) f = this.f.clip(f);
    return f.concat(this.b ? this.b.clip(b) : []);
  }
  clipTo(o) { this.ps = o.clip(this.ps); if (this.f) this.f.clipTo(o); if (this.b) this.b.clipTo(o); }
  all() { return this.ps.concat(this.f ? this.f.all() : [], this.b ? this.b.all() : []); }
}
export function minus(A, B) {
  const a = new Node(A), b = new Node(B);
  a.invert(); a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert(); a.build(b.all()); a.invert();
  return a.all();
}

/* ---------- Форма детали многоугольниками в её местной системе ---------- */
const area2 = pts => { let s = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; s += p[0] * q[1] - q[0] * p[1]; }); return s / 2; };
export function solidOf(p, T) {
  const out = [], put = (...v) => { const q = poly(v); q && out.push(q); };
  if (p.mesh && p.mesh.f && p.mesh.f.length) {
    const { v, f } = p.mesh, at = i => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
    let vol = 0;
    for (let i = 0; i < f.length; i += 3) vol += dot(at(f[i]), cross(at(f[i + 1]), at(f[i + 2])));
    for (let i = 0; i < f.length; i += 3) vol < 0 ? put(at(f[i]), at(f[i + 2]), at(f[i + 1])) : put(at(f[i]), at(f[i + 1]), at(f[i + 2]));
    return out;
  }
  if (!p.outer || p.outer.length < 3) return out;
  const z0 = p.z0 || 0, z1 = z0 + (p.ed || p.t), [a, b] = z0 < z1 ? [z0, z1] : [z1, z0];
  const clean = r => r.filter((q, i) => { const n = r[(i + 1) % r.length]; return Math.hypot(q[0] - n[0], q[1] - n[1]) > 1e-3; });
  const O = clean(p.outer), H = p.loops.filter(l => l.pts !== p.outer).map(l => clean(l.pts));
  if (area2(O) < 0) O.reverse();
  for (const h of H) if (area2(h) > 0) h.reverse();
  const V2 = r => r.map(q => new T.Vector2(q[0], q[1])), all = [O, ...H].flat();
  for (const [i, j, k] of T.ShapeUtils.triangulateShape(V2(O), H.map(V2))) {
    let t = [all[i], all[j], all[k]]; if (area2(t) < 0) t.reverse();
    put(...t.map(q => [q[0], q[1], b])); put(...t.reverse().map(q => [q[0], q[1], a]));
  }
  for (const r of [O, ...H]) r.forEach((q, i) => { const n = r[(i + 1) % r.length]; put([q[0], q[1], a], [n[0], n[1], a], [n[0], n[1], b], [q[0], q[1], b]); });
  return out;
}
const areaVec = v => v.reduce((n, a, i) => { const c = cross(a, v[(i + 1) % v.length]); return [n[0] + c[0], n[1] + c[1], n[2] + c[2]]; }, [0, 0, 0]);
const boxOf = ps => {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of ps) for (const v of p.v) for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], v[i]); b[i + 3] = Math.max(b[i + 3], v[i]); }
  return b;
};
export function toMesh(ps) {
  const v = [], f = [], map = new Map();
  const id = q => { const k = q.map(x => Math.round(x * 100)).join(); if (!map.has(k)) { map.set(k, v.length / 3); v.push(q[0], q[1], q[2]); } return map.get(k); };
  for (const p of ps) { const r = p.v.map(id); for (let i = 2; i < r.length; i++) if (r[0] !== r[i - 1] && r[i - 1] !== r[i] && r[0] !== r[i]) f.push(r[0], r[i - 1], r[i]); }
  return { v, f };
}

// Вызывается после prepare(). Тела-вырезы убираются из модели только если они действительно вошли в какую-то панель.
export async function subtractBodies(model) {
  const cutters = model.parts.filter(isCutter);
  if (!cutters.length) return 0;
  const T = await import('three'), host = model.parts.filter(p => p.k === 'p' && !p.buy && !isCutter(p) && p.m);
  const done = new Set(), work = new Map();
  for (const c of cutters) {
    if (!c.m) continue;
    const S = solidOf(c, T); if (!S.length || S.length > 600) continue;
    const G = S.map(p => p.v.map(q => toGlobal(c.m, q[0], q[1], q[2]))), g = boxOf(S);
    const mid = toGlobal(c.m, (g[0] + g[3]) / 2, (g[1] + g[4]) / 2, (g[2] + g[5]) / 2);
    for (const h of host) {
      const z = [h.z0 || 0, (h.z0 || 0) + (h.ed || h.t)].sort((a, b) => a - b), B = [h.bb.x0, h.bb.y0, z[0], h.bb.x1, h.bb.y1, z[1]];
      let L = G.map(v => poly(v.map(q => toLocal(h.m, q)))).filter(Boolean); const b = boxOf(L);
      if (L.reduce((s, p) => s + p.w * dot(p.n, areaVec(p.v)), 0) < 0) L = L.map(flip);                   // зеркальная система детали
      let vol = 1, own = 1; for (let i = 0; i < 3; i++) { vol *= Math.max(0, Math.min(B[i + 3], b[i + 3]) - Math.max(B[i], b[i])); own *= b[i + 3] - b[i]; }
      const m = toLocal(h.m, mid), inside = [0, 1, 2].every(i => m[i] > B[i] - 0.01 && m[i] < B[i + 3] + 0.01);
      if (!(vol > 1) || !(inside || vol > own * 0.2)) continue;            // лишь задевает соседнюю панель — её не режем
      (work.get(h) || work.set(h, []).get(h)).push({ c, L });
    }
  }
  let n = 0;
  for (const [h, list] of work) {
    try {
      let A = solidOf(h, T); if (!A.length || A.length > 4000) continue;
      for (const { L } of list) A = minus(A, L);
      const mesh = toMesh(A); if (!mesh.f.length) continue;                // вырез больше самой детали — оставляем как есть
      h.mesh = mesh; h._cut = list.length; n++;
      for (const { c } of list) done.add(c);
    } catch (e) { console.warn('вычитание тел', h.name, e); }
  }
  if (!done.size) return 0;
  const keep = p => !done.has(p);
  model.allParts = model.parts;                                            // выноски помнят номер детали в полном списке
  model.parts = model.parts.filter(keep); model.own = model.own.filter(keep);
  model.byN = new Map(model.own.map(p => [p.n, p]));
  model.blocks = [...new Set(model.own.map(p => p.block))].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
  model.cutBodies = done.size;
  return n;
}
