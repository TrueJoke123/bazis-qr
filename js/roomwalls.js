// Стена углом (Г-, П-образная) одной деталью: разбираем её на крылья, чтобы прятать только то крыло,
// которое загораживает мебель. Работает по готовой сетке: крыло — две параллельные вертикальные грани
// с телом между ними. Повёрнутые не по осям стены не разбираются (null) — их показ прежний.
import * as THREE from 'three';

const T_MIN = 10, T_MAX = 600, LEN = 500, EPS = 1;

// [{ ax: 0|2, box: [[x0,y0,z0],[x1,y1,z1]] }] в мировых координатах или null.
function findLegs(mesh) {
  const pos = mesh.geometry.attributes.position; if (!pos) return null;
  const ix = mesh.geometry.index, N = ix ? ix.count : pos.count, M = mesh.matrixWorld;
  const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const faces = [new Map(), null, new Map()]; let vol = 0;
  for (let i = 0; i + 2 < N; i += 3) {
    for (let k = 0; k < 3; k++) P[k].fromBufferAttribute(pos, ix ? ix.getX(i + k) : i + k).applyMatrix4(M);
    const n = e1.subVectors(P[1], P[0]).cross(e2.subVectors(P[2], P[0])), l = n.length(); if (l < 1e-6) continue;
    vol += P[0].dot(n);
    const a = Math.abs(n.x) > l * 0.99 ? 0 : Math.abs(n.z) > l * 0.99 ? 2 : -1; if (a < 0) continue;
    const s = n.getComponent(a) > 0 ? 1 : -1, c = P[0].getComponent(a), key = s + ':' + Math.round(c);
    let f = faces[a].get(key); if (!f) faces[a].set(key, f = { s, c, mn: [Infinity, Infinity], mx: [-Infinity, -Infinity] });
    for (const p of P) [p.y, p.getComponent(2 - a)].forEach((v, k) => { f.mn[k] = Math.min(f.mn[k], v); f.mx[k] = Math.max(f.mx[k], v); });
  }
  const out = vol < 0 ? -1 : 1, legs = [];                     // вывернутая сетка: нормали внутрь
  for (const a of [0, 2]) {
    const F = [...faces[a].values()], lo = F.filter(f => f.s * out < 0), hi = F.filter(f => f.s * out > 0);
    for (const h of hi) {
      let best = null;                                         // ближайшая встречная грань — это и есть толщина
      for (const l of lo) {
        const t = h.c - l.c; if (t < T_MIN || t > T_MAX) continue;
        if (Math.min(h.mx[1], l.mx[1]) - Math.max(h.mn[1], l.mn[1]) < LEN || Math.min(h.mx[0], l.mx[0]) - Math.max(h.mn[0], l.mn[0]) < LEN) continue;
        if (!best || l.c > best.c) best = l;
      }
      if (!best) continue;
      const mn = [0, Math.min(h.mn[0], best.mn[0]), 0], mx = [0, Math.max(h.mx[0], best.mx[0]), 0], b = 2 - a;
      mn[a] = best.c; mx[a] = h.c; mn[b] = Math.min(h.mn[1], best.mn[1]); mx[b] = Math.max(h.mx[1], best.mx[1]);
      legs.push({ ax: a, box: [mn, mx], out });
    }
  }
  return legs.length > 1 && legs.length <= 12 && legs.some(l => l.ax !== legs[0].ax) ? legs : null;
}

const inside = (b, p) => p.x > b[0][0] - EPS && p.x < b[1][0] + EPS && p.z > b[0][2] - EPS && p.z < b[1][2] + EPS;
const lerp = (A, B, t) => ({ w: A.w.clone().lerp(B.w, t), a: A.a.map((v, i) => v + (B.a[i] - v) * t) });

// Режет грани (n = 3) или линии (n = 2) по границам крыльев; у каждого куска — маска крыльев, в которых он лежит.
function split(geo, M, legs, n) {
  const names = Object.keys(geo.attributes), at = names.map(k => geo.attributes[k]), ix = geo.index;
  const N = ix ? ix.count : geo.attributes.position.count, frags = [];
  const vert = i => { const j = ix ? ix.getX(i) : i, a = []; for (const t of at) for (let k = 0; k < t.itemSize; k++) a.push(t.array[j * t.itemSize + k]); return { w: new THREE.Vector3().fromBufferAttribute(geo.attributes.position, j).applyMatrix4(M), a }; };
  const planes = new Map(); for (const l of legs) for (const c of [0, 2]) for (const e of [0, 1]) planes.set(c + ':' + Math.round(l.box[e][c]), [c, l.box[e][c]]);
  for (let i = 0; i + n <= N; i += n) {
    let polys = [Array.from({ length: n }, (_, k) => vert(i + k))];
    for (const [c, v] of planes.values()) {
      const next = [];
      for (const poly of polys) {
        const d = poly.map(p => p.w.getComponent(c) - v);
        if (!d.some(x => x > EPS) || !d.some(x => x < -EPS)) { next.push(poly); continue; }
        const A = [], B = [], m = poly.length;
        for (let k = 0; k < m; k++) {
          const p = poly[k], q = poly[(k + 1) % m], dp = d[k], dq = d[(k + 1) % m];
          if (dp >= 0) A.push(p); if (dp <= 0) B.push(p);
          if (dp * dq < 0 && (n > 2 || k === 0)) { const x = lerp(p, q, dp / (dp - dq)); A.push(x); B.push(x); }
        }
        if (A.length >= n) next.push(A); if (B.length >= n) next.push(B);
      }
      polys = next;
    }
    for (const poly of polys) {
      const c = new THREE.Vector3(); for (const p of poly) c.add(p.w); c.divideScalar(poly.length);
      let mask = 0; legs.forEach((l, k) => { if (inside(l.box, c)) mask |= 1 << k; });
      for (let k = 1; k + n - 2 < poly.length; k++) frags.push({ mask, v: n === 2 ? [poly[0], poly[1]] : [poly[0], poly[k], poly[k + 1]] });
    }
  }
  return { names, at, frags };
}

function build(src, hide, extra) {
  const { names, at, frags } = src, keep = frags.filter(f => !f.mask || (f.mask & ~hide)).concat(extra), g = new THREE.BufferGeometry();
  let off = 0;
  names.forEach((nm, i) => {
    const s = at[i].itemSize, arr = []; for (const f of keep) for (const v of f.v) for (let k = 0; k < s; k++) arr.push(v.a[off + k] || 0);
    g.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(arr), s)); off += s;
  });
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// Торец на месте спрятанного крыла: без него в угол стены была бы видна пустота.
function caps(legs, hide, inv, names, at) {
  const tri = [], seg = [];
  const pn = names.map((nm, i) => [nm, at[i].itemSize]);
  legs.forEach((A, i) => legs.forEach((B, j) => {
    if (i === j || A.ax === B.ax || (hide >> i & 1) || !(hide >> j & 1)) return;
    const a = A.ax, b = 2 - a, lo = [0, 0, 0], hi = [0, 0, 0];
    for (const k of [0, 1, 2]) { lo[k] = Math.max(A.box[0][k], B.box[0][k]); hi[k] = Math.min(A.box[1][k], B.box[1][k]); if (hi[k] - lo[k] < EPS) return; }
    for (const s of [-1, 1]) {
      if (s > 0 ? B.box[1][a] < A.box[1][a] + EPS : B.box[0][a] > A.box[0][a] - EPS) continue;
      const pt = (u, y) => { const v = [0, y, 0]; v[a] = s > 0 ? A.box[1][a] : A.box[0][a]; v[b] = u; return new THREE.Vector3(...v).applyMatrix4(inv); };
      const q = [pt(lo[b], lo[1]), pt(hi[b], lo[1]), pt(hi[b], hi[1]), pt(lo[b], hi[1])];
      const nrm = new THREE.Vector3().setComponent(a, s * A.out).transformDirection(inv);   // вывернутая сетка — торец такой же
      if (new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[2], q[0])).dot(nrm) < 0) q.reverse();
      const vx = p => ({ a: pn.flatMap(([nm, sz]) => nm === 'position' ? p.toArray() : nm === 'normal' ? nrm.toArray() : new Array(sz).fill(0)) });
      tri.push({ v: [q[0], q[1], q[2]].map(vx) }, { v: [q[0], q[2], q[3]].map(vx) });
      q.forEach((p, k) => seg.push({ v: [{ a: p.toArray() }, { a: q[(k + 1) % 4].toArray() }] }));
    }
  }));
  return { tri, seg };
}

// Крылья стены it или null; считается один раз.
export function wallLegs(it) {
  if (it._legs !== undefined) return it._legs;
  it._legs = null; if (!it.mesh || !it.mesh.geometry || !it.lines) return null;
  it.mesh.updateWorldMatrix(true, false);
  const legs = findLegs(it.mesh); if (!legs) return null;
  it._legSrc = { M: it.mesh.matrixWorld.clone(), full: [it.mesh.geometry, it.lines.geometry], cache: new Map() };
  return it._legs = legs;
}

// Показать стену без крыльев из маски hide (0 — целиком).
export function hideLegs(it, hide) {
  const S = it._legSrc; if (!S) return;
  if (!it._legHide && it.mesh.geometry !== S.full[0]) { S.full[0] = it.mesh.geometry; S.cache.clear(); S.tri = null; }   // «Материалы» дали другую сетку
  if ((it._legHide || 0) === hide) return;
  it._legHide = hide;
  let g = hide ? S.cache.get(hide) : S.full;
  if (!g) {
    if (!S.tri) { S.tri = split(S.full[0], S.M, it._legs, 3); S.seg = split(S.full[1], S.M, it._legs, 2); }
    const c = caps(it._legs, hide, S.M.clone().invert(), S.tri.names, S.tri.at);
    S.cache.set(hide, g = [build(S.tri, hide, c.tri), build(S.seg, hide, c.seg)]);
  }
  it.mesh.geometry = g[0]; it.lines.geometry = g[1];
}
