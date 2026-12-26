// «Сечение»: модель разрезается плоскостями поперёк X, Y и Z. Срезанная часть не рисуется, на срезе — заливка
// цветом материала, контур и штриховка. Состояние разреза: { x: {on, t, f}, y, z }, t — место от 0 до 1 вдоль
// габарита, f: 1 — убрана часть с большей координатой, −1 — с меньшей. Режим 'all' — плоскости общие для модели,
// 'block' — у каждого блока свои, на той же доле его габарита.
import * as THREE from 'three';
import { matColor } from './model.js';

export const AXES = ['x', 'y', 'z'];
export const freshSec = () => ({ x: { on: true, t: 0.5, f: 1 }, y: { on: false, t: 0.5, f: 1 }, z: { on: false, t: 0.5, f: 1 } });
export function cleanSec(s) {
  const r = freshSec(); r.x.on = false;
  for (const a of AXES) { const o = (s && s[a]) || {}; r[a] = { on: !!o.on, t: Number.isFinite(+o.t) ? Math.min(1, Math.max(0, +o.t)) : 0.5, f: o.f === -1 ? -1 : 1 }; }
  return r;
}
export const anyOn = s => !!s && AXES.some(a => s[a] && s[a].on);

const EPS = 0.0137;                                    // плоскость чуть в стороне от граней: ровно по грани срез не определён

// Контуры среза сетки плоскостью «координата k = p»: замкнутые ломаные [[u, v], …], u — ось k+1, v — ось k+2.
export function slice(geo, M, k, p) {
  const P = geo.attributes.position, I = geo.index, n = I ? I.count : P.count, e = M.elements, ku = (k + 1) % 3, kv = (k + 2) % 3;
  const at = (i, r) => e[r] * P.getX(i) + e[r + 4] * P.getY(i) + e[r + 8] * P.getZ(i) + e[r + 12];
  const pts = new Map(), segs = new Set(), adj = new Map(), key = (u, v) => Math.round(u * 50) + '|' + Math.round(v * 50);
  const T = [0, 0, 0], D = [0, 0, 0];
  for (let i = 0; i < n; i += 3) {
    for (let j = 0; j < 3; j++) { T[j] = I ? I.getX(i + j) : i + j; D[j] = at(T[j], k) - p; }
    if ((D[0] > 0) === (D[1] > 0) && (D[1] > 0) === (D[2] > 0)) continue;
    const c = [];
    for (let j = 0; j < 3; j++) {
      const a = j, b = (j + 1) % 3; if ((D[a] > 0) === (D[b] > 0)) continue;
      const q = D[a] / (D[a] - D[b]), u0 = at(T[a], ku), v0 = at(T[a], kv), u = u0 + (at(T[b], ku) - u0) * q, v = v0 + (at(T[b], kv) - v0) * q, s = key(u, v);
      if (!pts.has(s)) pts.set(s, [u, v]); c.push(s);
    }
    if (c.length < 2 || c[0] === c[1]) continue;
    const id = c[0] < c[1] ? c[0] + '/' + c[1] : c[1] + '/' + c[0]; if (segs.has(id)) continue; segs.add(id);   // двойные грани (SketchUp) — один раз
    for (const [a, b] of [[c[0], c[1]], [c[1], c[0]]]) { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); }
  }
  const loops = [], used = new Set(), eid = (a, b) => a < b ? a + '/' + b : b + '/' + a;
  for (const s of adj.keys()) for (;;) {
    let cur = s, l = [s], nx;
    while ((nx = adj.get(cur).find(q => !used.has(eid(cur, q))))) { used.add(eid(cur, nx)); cur = nx; if (cur === s) break; l.push(cur); }
    if (l.length < 2) break;
    if (l.length > 2 && (cur === s || Math.hypot(pts.get(cur)[0] - pts.get(s)[0], pts.get(cur)[1] - pts.get(s)[1]) < 1)) loops.push(tidy(l.map(q => pts.get(q))));
  }
  return loops.filter(l => l.length > 2 && Math.abs(area(l)) > 0.5);
}
// лишние точки на прямой
function tidy(l) {
  const r = []; const n = l.length;
  for (let i = 0; i < n; i++) { const a = r.length ? r[r.length - 1] : l[n - 1], b = l[i], c = l[(i + 1) % n], w = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(w) > 1e-4 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]) + 1e-9) r.push(b); }
  return r;
}
const area = l => { let s = 0; for (let i = 0, j = l.length - 1; i < l.length; j = i++) s += l[j][0] * l[i][1] - l[i][0] * l[j][1]; return s / 2; };
const inside = (p, l) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > p[1]) !== (l[j][1] > p[1]) && p[0] < (l[j][0] - l[i][0]) * (p[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) c = !c; return c; };

// Заливка: контуры внутри контуров — отверстия
function fill(loops) {
  const L = loops.map(l => ({ l, a: Math.abs(area(l)) })).sort((x, y) => y.a - x.a), out = [];
  for (let i = 0; i < L.length; i++) {
    const m = [(L[i].l[0][0] + L[i].l[1][0]) / 2, (L[i].l[0][1] + L[i].l[1][1]) / 2], up = []; for (let j = 0; j < i; j++) if (inside(m, L[j].l)) up.push(j);
    L[i].d = up.length; if (up.length % 2) { const p = up.filter(j => L[j].d === up.length - 1).pop(); if (p != null && L[p].h) L[p].h.push(L[i].l); } else { L[i].h = []; out.push(L[i]); }
  }
  const tri = [];
  for (const o of out) {
    const c = o.l.map(q => new THREE.Vector2(q[0], q[1])), h = o.h.map(l => l.map(q => new THREE.Vector2(q[0], q[1])));
    if (THREE.ShapeUtils.isClockWise(c)) c.reverse(); for (const l of h) if (!THREE.ShapeUtils.isClockWise(l)) l.reverse();
    const all = c.concat(...h); for (const f of THREE.ShapeUtils.triangulateShape(c, h)) for (const i of f) tri.push([all[i].x, all[i].y]);
  }
  return tri;
}
// Штриховка под 45°: отрезки внутри контуров, шаг step; dir −1 — в другую сторону (соседние детали отличаются)
export function hatch(loops, step, dir = 1) {
  const c = Math.SQRT1_2, out = [], R = loops.map(l => l.map(([x, y]) => [c * (x + dir * y), c * (y - dir * x)]));
  let y0 = Infinity, y1 = -Infinity; for (const l of R) for (const q of l) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const s = Math.max(step, (y1 - y0) / 400);
  for (let y = Math.ceil(y0 / s) * s + 1e-3; y < y1; y += s) {
    const xs = []; for (const l of R) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if ((l[i][1] > y) !== (l[j][1] > y)) xs.push(l[i][0] + (l[j][0] - l[i][0]) * (y - l[i][1]) / (l[j][1] - l[i][1]));
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 0.05) { const b = (x, yy) => [c * (x - dir * yy), c * (yy + dir * x)]; out.push([...b(xs[i], y), ...b(xs[i + 1], y)]); }
  }
  return out;
}

export class Section {
  constructor(v) { this.v = v; this.sec = null; this.mode = 'all'; this.box = null; this.g = new THREE.Group(); this.g.name = 'section'; v.scene.add(this.g); this.caps = new Map(); this.own = new Map(); this.look = null; this.onTick = null; }
  get state() { return this.sec ? { sec: this.sec, mode: this.mode, box: this.box, look: this.look } : null; }
  put(s) { if (s) this.set(s.sec, s.mode, s.box, s.look); else this.set(null); }
  // Габарит, внутри которого ходит плоскость: мебель без фурнитуры и помещения (or — только этого блока, если он один на экране)
  furn(block = '') {
    const b = new THREE.Box3(); for (const it of this.v.items) if (!it.part.buy && it.cat !== 'room' && it.box && !it.box.isEmpty() && (!block || (it.part.block || '') === block)) b.union(it.box);
    return b.isEmpty() ? this.v.bbox.clone() : b;
  }
  // look: { white } — для чертежа: срез белый, линии чёрные
  set(sec, mode = 'all', box = null, look = null) {
    if ((look && look.white) !== (this.look && this.look.white)) this.clear();
    this.sec = sec && anyOn(sec) ? sec : null; this.mode = mode; this.look = look; this.box = box; this.own.clear();
    const v = this.v; v.renderer.localClippingEnabled = !!this.sec;
    if (this.sec) {
      this.all = this.planes(box || (this.box = this.furn(v.block)));
      if (mode === 'block') { const bs = new Map(); for (const it of v.items) if (!it.part.buy && it.cat !== 'room' && it.box && !it.box.isEmpty()) { const k = it.part.block || ''; if (!bs.has(k)) bs.set(k, new THREE.Box3()); bs.get(k).union(it.box); }
        for (const [k, b] of bs) this.own.set(k, this.planes(b)); }
    } else { this.clear(); this.dress(null); }
    if (v.fast) v.fast.dirty = true;
  }
  planes(b) {
    const r = []; AXES.forEach((a, k) => { const o = this.sec[a]; if (!o.on) return; const p = b.min[a] + (b.max[a] - b.min[a]) * o.t + EPS, n = new THREE.Vector3(); n[a] = -o.f; r.push({ k, p, f: o.f, plane: new THREE.Plane(n, o.f * p) }); });
    r.clip = r.map(x => x.plane); return r;
  }
  of(it) { return this.mode === 'block' ? this.own.get(it.part.block || '') || (it.part.buy || it.cat === 'room' ? [] : this.all) : this.all; }
  // точка срезана? (крепёж в режиме «каждый блок», нажатия мышью)
  cut(p, it) { if (!this.sec) return false; for (const q of it ? this.of(it) : this.all) if (q.plane.distanceToPoint(p) < 0) return true; return false; }
  first(hits) { return this.sec ? hits.find(h => !this.cut(h.point, h.object.userData.item)) : hits[0]; }
  clear() { for (const c of this.caps.values()) this.drop(c); this.caps.clear(); }
  drop(c) { this.g.remove(c.g); c.g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  dress(f) {
    const v = this.v, put = (m, c) => { if (m && m.clippingPlanes !== c) m.clippingPlanes = c; };
    for (const it of v.items) { const c = f ? f(it) : null; put(it.mesh.material, c); if (it.lines) put(it.lines.material, c); }
    const all = f && this.mode !== 'block' ? this.all.clip : null;
    for (const m of v.furnBoxes.children) put(m.material, all);
    if (v.fast) { v.fast.group.traverse(o => o.isMesh && put(o.material, all)); put(v.fast.red.material, all); }
  }
  // Перед каждым кадром: плоскости — материалам, срезы — деталям, которые сдвинулись, открылись или попали под плоскость
  sync() {
    if (!this.sec) return;
    const v = this.v; v.root.updateMatrixWorld();
    const none = []; this.dress(it => { const q = this.of(it); return q.length ? q.clip : none; });
    const S = this.box.getSize(new THREE.Vector3()).length(), step = Math.max(7, S / 170), B = new THREE.Box3();
    v.items.forEach((it, i) => {
      let c = this.caps.get(it); const on = it.obj.visible && it.mesh.visible, P = this.of(it);
      if (!on || !P.length) { if (c) c.g.visible = false; return; }
      const e = it.mesh.matrixWorld.elements, geo = it.mesh.geometry;
      if (c && c.P === P && c.geo === geo && c.e.every((x, j) => Math.abs(x - e[j]) < 1e-4)) { c.g.visible = true; this.tint(c, it); return; }
      if (c) this.drop(c);
      c = { P, geo, e: Array.from(e), g: new THREE.Group(), m: [], l: [], loops: [] }; this.caps.set(it, c); this.g.add(c.g);
      if (!geo.boundingBox) geo.computeBoundingBox(); B.copy(geo.boundingBox).applyMatrix4(it.mesh.matrixWorld);
      for (const q of P) {
        const a = AXES[q.k]; if (q.p <= B.min[a] || q.p >= B.max[a]) continue;
        const loops = slice(geo, it.mesh.matrixWorld, q.k, q.p); if (!loops.length) continue;
        c.loops.push({ k: q.k, loops });
        const at = q.p + q.f * 0.06, ku = (q.k + 1) % 3, kv = (q.k + 2) % 3, V = (arr, u, w) => { const t = [0, 0, 0]; t[q.k] = at; t[ku] = u; t[kv] = w; arr.push(t[0], t[1], t[2]); };
        const clip = P.filter(x => x !== q).map(x => x.plane), tri = [], ln = [], ht = [];
        try { for (const [u, w] of fill(loops)) V(tri, u, w); } catch { /* сложный контур — останется штриховка */ }
        for (const l of loops) for (let n = 0, j = l.length - 1; n < l.length; j = n++) { V(ln, l[j][0], l[j][1]); V(ln, l[n][0], l[n][1]); }
        for (const h of hatch(loops, step, i % 2 ? 1 : -1)) { V(ht, h[0], h[1]); V(ht, h[2], h[3]); }
        const G = arr => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return g; };
        if (tri.length) { const m = new THREE.Mesh(G(tri), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false, clippingPlanes: clip, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); m.raycast = () => {}; c.g.add(m); c.m.push(m); }
        for (const [arr, op] of [[ht, 0.5], [ln, 1]]) { const o = new THREE.LineSegments(G(arr), new THREE.LineBasicMaterial({ color: 0x15181d, transparent: true, opacity: op, toneMapped: false, clippingPlanes: clip })); o.raycast = () => {}; o.renderOrder = 3; c.g.add(o); c.l.push(o); }
      }
      this.tint(c, it);
    });
  }
  tint(c, it) {
    if (!c.m.length) return; const mats = this.v.model.mats || {}, w = this.look && this.look.white, info = mats[it.part.mat];
    const col = w ? 'w' : it.part.buy ? 'b' : (info && info.c) || it.part.col || matColor(it.part.mat); if (c.col === col) return; c.col = col;
    for (const m of c.m) m.material.color.set(w ? '#ffffff' : it.part.buy ? '#c9ced6' : col).lerp(new THREE.Color('#ffffff'), w ? 0 : 0.35);
  }
  // Плоский разрез для чертежа: контуры и штриховка деталей на плоскости одной оси, вид — со стороны убранной части. Мм, Y вниз.
  flat(a) {
    const k = AXES.indexOf(a), q = this.sec && this.all.find(x => x.k === k); if (!q) return null;
    const f = q.f, ku = (k + 1) % 3, kv = (k + 2) % 3, to = (u, v) => { const t = [0, 0, 0]; t[ku] = u; t[kv] = v; return k === 0 ? [-f * t[2], -t[1]] : k === 1 ? [t[0], f * t[2]] : [f * t[0], -t[1]]; };
    const parts = []; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    this.v.items.forEach((it, i) => {
      const c = this.caps.get(it); if (!c || !c.g.visible || it.cat === 'room') return; const l = c.loops.filter(o => o.k === k).flatMap(o => o.loops).map(s => s.map(p => to(p[0], p[1]))); if (!l.length) return;
      for (const s of l) for (const p of s) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      parts.push({ i, buy: !!it.part.buy, l });
    });
    const b = AXES[k], len = this.box.max[b] - this.box.min[b];
    return parts.length ? { a, parts, box: [x0, y0, x1, y1], at: len * this.sec[a].t, len } : { a, parts, box: null, at: len * this.sec[a].t, len };
  }
}

// Чертёж плоского разреза: w × h мм на листе. Возвращает SVG с размерами по габариту среза и штриховкой.
export function flatSvg(fl, w, h, crop) {
  if (!fl) return ''; const n = v => +v.toFixed(2);
  if (!fl.box) return `<p class="muted secno">Плоскость ${fl.a.toUpperCase()} не проходит через детали</p>`;
  const [x0, y0, x1, y1] = fl.box, W = Math.max(1, x1 - x0), H = Math.max(1, y1 - y0), k = Math.min((w - 12) / W, (h - 9) / H); if (crop) h = Math.min(h, H * k + 9);
  const dx = (w - 9 - W * k) / 2 + 1, dy = (h - 7 - H * k) / 2 + 1, X = x => n(dx + (x - x0) * k), Y = y => n(dy + (y - y0) * k);
  let s = '';
  for (const p of fl.parts) {
    const L = p.l.map(l => l.map(q => [dx + (q[0] - x0) * k, dy + (q[1] - y0) * k])), d = L.map(l => 'M' + l.map(q => n(q[0]) + ' ' + n(q[1])).join('L') + 'Z').join('');
    s += `<path class="cf${p.buy ? ' b' : ''}" fill-rule="evenodd" d="${d}"/>`; const ht = hatch(L, 1.3, p.i % 2 ? 1 : -1); if (ht.length) s += `<path class="ch" d="${ht.map(q => `M${n(q[0])} ${n(q[1])}L${n(q[2])} ${n(q[3])}`).join('')}"/>`;
  }
  const mm = v => String(Math.round(v * 10) / 10).replace('.', ','), bx = Y(y1) + 4.6, rx = X(x1) + 4.6, ar = (x, y, a) => `<path class="ca" transform="translate(${n(x)} ${n(y)}) rotate(${a})" d="M0 0L1.7 -.32L1.7 .32Z"/>`;
  s += `<path class="cd" d="M${X(x0)} ${n(Y(y1) + 0.6)}V${n(bx + 0.8)}M${X(x1)} ${n(Y(y1) + 0.6)}V${n(bx + 0.8)}M${X(x0)} ${n(bx)}H${X(x1)}M${n(X(x1) + 0.6)} ${Y(y0)}H${n(rx + 0.8)}M${n(X(x1) + 0.6)} ${Y(y1)}H${n(rx + 0.8)}M${n(rx)} ${Y(y0)}V${Y(y1)}"/>`
    + ar(X(x0), bx, 0) + ar(X(x1), bx, 180) + ar(rx, Y(y0), 90) + ar(rx, Y(y1), -90)
    + `<text x="${n((X(x0) + X(x1)) / 2)}" y="${n(bx - 0.6)}">${mm(W)}</text><text transform="translate(${n(rx - 0.6)} ${n((Y(y0) + Y(y1)) / 2)}) rotate(-90)">${mm(H)}</text>`;
  return `<svg class="secflat" data-mm="${(1 / k).toFixed(5)}" viewBox="0 0 ${n(w)} ${n(h)}" style="aspect-ratio:${n(w)}/${n(h)}">${s}</svg>`;
}
