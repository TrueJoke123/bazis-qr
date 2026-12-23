// Подготовка сетки детали к показу: плавные нормали, развёртка текстуры по поверхности
// и чистые контуры. Сетки из Базиса после фрезеровок состоят из щепок и Т-стыков —
// обычные EdgesGeometry/computeVertexNormals рисуют на них лишние линии и пятна.

const COS_SMOOTH = Math.cos(32 * Math.PI / 180);   // до этого угла грани — одна гладкая поверхность
const COS_EDGE = Math.cos(28 * Math.PI / 180);     // круче — рисуем ребро
const TOL = 0.35;                                  // мм: допуск стыка (выгрузка округляет координаты)

// Вершина i дальше 1 мм от всех граней, кроме грани skip
function farFromFaces(P, T, i, skip) {
  const x = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], E = 1;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const onEdge = (a, b) => {
    const d = sub(b, a), w = sub(x, a), k = Math.min(1, Math.max(0, dt(w, d) / (dt(d, d) || 1)));
    return Math.hypot(w[0] - d[0] * k, w[1] - d[1] * k, w[2] - d[2] * k) < E;
  };
  for (let t = 0; t * 3 < T.length; t++) {
    if (t === skip) continue;
    const q = [0, 1, 2].map(j => { const o = T[t * 3 + j] * 3; return [P[o], P[o + 1], P[o + 2]]; });
    if ([0, 1, 2].some(k => Math.min(q[0][k], q[1][k], q[2][k]) > x[k] + E || Math.max(q[0][k], q[1][k], q[2][k]) < x[k] - E)) continue;
    if (onEdge(q[0], q[1]) || onEdge(q[1], q[2]) || onEdge(q[2], q[0])) return false;
    // внутри грани: барицентрические координаты и расстояние до плоскости
    const u = sub(q[1], q[0]), v = sub(q[2], q[0]), w = sub(x, q[0]);
    const uu = dt(u, u), uv = dt(u, v), vv = dt(v, v), wu = dt(w, u), wv = dt(w, v), D = uu * vv - uv * uv;
    if (!D) continue;
    const s = (vv * wu - uv * wv) / D, r = (uu * wv - uv * wu) / D;
    if (s >= 0 && r >= 0 && s + r <= 1 && Math.hypot(...w.map((c, k) => c - u[k] * s - v[k] * r)) < E) return false;
  }
  return true;
}

// pos — координаты вершин; idx — индексы треугольников (или null, если вершины уже идут тройками).
// bent — гнутая панель: текстуру ведём по изгибу, а не проекцией.
// → { position, normal, uv } по три вершины на треугольник и lines — отрезки контура.
// «Как в Базисе» (п.7, кнопка в «Что показывать»): сетку не исправляем — «шипы» не убираем.
const RAW = (() => { try { return localStorage.getItem('bqr-raw') === '1'; } catch { return false; } })();
export function prepareSurface(pos, idx, bent) {
  const nc = idx ? idx.length : pos.length / 3;
  // 1. Сварка вершин с одинаковыми координатами (0,1 мм)
  const ids = new Map(), P = [], vid = new Int32Array(pos.length / 3);
  for (let i = 0; i < vid.length; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const k = Math.round(x * 10) + '_' + Math.round(y * 10) + '_' + Math.round(z * 10);
    let n = ids.get(k);
    if (n === undefined) { n = P.length / 3; ids.set(k, n); P.push(x, y, z); }
    vid[i] = n;
  }
  // 2. Треугольники: вырожденные выбрасываем, тонкие «щепки» помечаем — их нормали верить нельзя
  const T = [], N = [], A = [], thin = [], use = new Uint32Array(P.length / 3);
  for (let c = 0; c + 2 < nc; c += 3) {
    const a = vid[idx ? idx[c] : c], b = vid[idx ? idx[c + 1] : c + 1], d = vid[idx ? idx[c + 2] : c + 2];
    if (a === b || b === d || a === d) continue;
    use[a]++; use[b]++; use[d]++;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const vx = P[d * 3] - ax, vy = P[d * 3 + 1] - ay, vz = P[d * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const S = Math.hypot(nx, ny, nz);
    const L = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
    if (S < 1e-6 || S / L < 0.02) continue;
    T.push(a, b, d); N.push(nx / S, ny / S, nz / S); A.push(S); thin.push(S / L < 0.3 && L > 2);
  }
  // 2а. «Шип»: узкая длинная игла, остриё которой висит в стороне от всех других граней, — мусор Базиса
  for (let t = RAW ? -1 : A.length - 1; t >= 0; t--) {
    const v = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]];
    if (!v.some(i => use[i] === 1)) continue;
    let L = 0;
    for (let j = 0; j < 3; j++) { const p = v[j] * 3, q = v[(j + 1) % 3] * 3; L = Math.max(L, Math.hypot(P[p] - P[q], P[p + 1] - P[q + 1], P[p + 2] - P[q + 2])); }
    if (L < 50 || A[t] / L > L * 0.01 || !v.some(i => use[i] === 1 && farFromFaces(P, T, i, t))) continue;
    T.splice(t * 3, 3); N.splice(t * 3, 3); A.splice(t, 1); thin.splice(t, 1);
  }
  const nt = A.length;
  const dot = (s, t) => N[s * 3] * N[t * 3] + N[s * 3 + 1] * N[t * 3 + 1] + N[s * 3 + 2] * N[t * 3 + 2];

  // 3. Нормали: среднее по площади среди граней той же гладкой поверхности
  const nv = P.length / 3, head = new Int32Array(nv).fill(-1), next = new Int32Array(nt * 3);
  for (let c = 0; c < nt * 3; c++) { next[c] = head[T[c]]; head[T[c]] = c; }
  const position = new Float32Array(nt * 9), normal = new Float32Array(nt * 9);
  for (let t = 0; t < nt; t++) for (let j = 0; j < 3; j++) {
    const v = T[t * 3 + j], o = (t * 3 + j) * 3;
    let ref = t;
    if (thin[t]) {
      let best = 0;
      for (let c = head[v]; c >= 0; c = next[c]) { const s = (c / 3) | 0; if (!thin[s] && A[s] > best && dot(s, t) > 0.2) { best = A[s]; ref = s; } }
    }
    let x = 0, y = 0, z = 0;
    for (let c = head[v]; c >= 0; c = next[c]) {
      const s = (c / 3) | 0;
      if (s !== ref && (thin[s] || dot(s, ref) < COS_SMOOTH)) continue;
      x += N[s * 3] * A[s]; y += N[s * 3 + 1] * A[s]; z += N[s * 3 + 2] * A[s];
    }
    const l = Math.hypot(x, y, z) || 1;
    normal[o] = x / l; normal[o + 1] = y / l; normal[o + 2] = z / l;
    position[o] = P[v * 3]; position[o + 1] = P[v * 3 + 1]; position[o + 2] = P[v * 3 + 2];
  }

  // 4. Рёбра: общие у двух граней и непарные (Т-стыки)
  // SketchUp выгружает грань дважды — лицо и изнанку на тех же вершинах. Изнанку в рёбрах не считаем,
  // иначе «лицо против изнанки» выглядит острым углом и контур рисуется вокруг каждого треугольника.
  const em = new Map(), adj = Array.from({ length: nt }, () => []), lines = [], open = [], twin = new Set();
  for (let t = 0; t < nt; t++) {
    if (thin[t]) continue;
    const tk = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]].sort((p, q) => p - q).join('_');
    if (twin.has(tk)) continue;
    twin.add(tk);
    for (let j = 0; j < 3; j++) {
      const a = T[t * 3 + j], b = T[t * 3 + (j + 1) % 3], k = a < b ? a * nv + b : b * nv + a;
      const e = em.get(k); if (e) { e.t.push(t); if (e.a === a) e.flip = true; } else em.set(k, { a, b, t: [t] });
    }
  }
  const seg = (e, k0, k1) => {
    for (const k of [k0, k1]) for (let i = 0; i < 3; i++) lines.push(P[e.a * 3 + i] + (P[e.b * 3 + i] - P[e.a * 3 + i]) * k);
  };
  // Цепочка «щепок» (веер у скругления на плоской грани): если все грани вокруг неё лежат в одной плоскости,
  // это одна поверхность — рёбра вдоль щепок не контур.
  const up = new Int32Array(nt).map((_, i) => i), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const te = new Map(), chain = new Map();
  for (let t = 0; t < nt; t++) if (thin[t]) for (let j = 0; j < 3; j++) {
    const a = T[t * 3 + j], b = T[t * 3 + (j + 1) % 3], k = a < b ? a * nv + b : b * nv + a;
    if (te.has(k)) up[top(t)] = top(te.get(k)); else te.set(k, t);
  }
  for (const [k, t] of te) {
    const e = em.get(k); if (!e || e.t.length !== 1) continue;
    const c = top(t); if (chain.has(c)) chain.get(c).push(e); else chain.set(c, [e]);
  }
  const onPlane = (e, q) => {                      // грань ребра e лежит в плоскости грани ребра q
    const o = q.t[0] * 3, off = v => Math.abs(N[o] * (P[v * 3] - P[q.a * 3]) + N[o + 1] * (P[v * 3 + 1] - P[q.a * 3 + 1]) + N[o + 2] * (P[v * 3 + 2] - P[q.a * 3 + 2]));
    return Math.abs(dot(e.t[0], q.t[0])) > 0.9995 && off(e.a) < 0.15 && off(e.b) < 0.15;
  };
  for (const c of chain.values()) if (c.length > 1 && c.every(e => onPlane(e, c[0]))) for (const e of c) e.flat = true;
  for (const e of em.values()) {
    if (e.t.length === 1) { open.push(e); continue; }
    let sharp = false;
    for (let i = 1; i < e.t.length; i++) {
      const c = dot(e.t[0], e.t[i]);
      // Обе грани проходят ребро в одну сторону — одна вывернута наизнанку, угол считаем по перевёрнутой нормали
      if (c < COS_EDGE && !(e.flip && e.t.length === 2 && -c >= COS_EDGE)) sharp = true;
      if (c > COS_SMOOTH) { adj[e.t[0]].push(e.t[i], e.a, e.b); adj[e.t[i]].push(e.t[0], e.a, e.b); }
    }
    if (sharp) seg(e, 0, 1);
  }
  // Непарное ребро не рисуем там, где вдоль него лежит ребро соседней грани с близкой нормалью
  for (const e of open) { e.x0 = Math.min(P[e.a * 3], P[e.b * 3]); e.x1 = Math.max(P[e.a * 3], P[e.b * 3]); }
  open.sort((p, q) => p.x0 - q.x0);
  const cover = open.map(() => []);
  const along = (e, v) => {                        // место точки v на ребре e (0…1) или null, если она в стороне
    const ax = P[e.a * 3], ay = P[e.a * 3 + 1], az = P[e.a * 3 + 2];
    const dx = P[e.b * 3] - ax, dy = P[e.b * 3 + 1] - ay, dz = P[e.b * 3 + 2] - az, L2 = dx * dx + dy * dy + dz * dz;
    const px = P[v * 3] - ax, py = P[v * 3 + 1] - ay, pz = P[v * 3 + 2] - az, k = (px * dx + py * dy + pz * dz) / L2;
    return Math.hypot(px - dx * k, py - dy * k, pz - dz * k) < TOL ? k : null;
  };
  const len = e => Math.hypot(P[e.b * 3] - P[e.a * 3], P[e.b * 3 + 1] - P[e.a * 3 + 1], P[e.b * 3 + 2] - P[e.a * 3 + 2]);
  for (let i = 0; i < open.length; i++) {
    const e = open[i], le = len(e);
    for (let j = i + 1; j < open.length && open[j].x0 <= e.x1 + TOL; j++) {
      const q = open[j], lq = len(q);
      const big = le >= lq ? e : q, small = big === e ? q : e, bi = big === e ? i : j, si = big === e ? j : i;
      const k0 = along(big, small.a), k1 = k0 === null ? null : along(big, small.b);
      if (k1 === null) continue;
      const lo = Math.max(0, Math.min(k0, k1)), hi = Math.min(1, Math.max(k0, k1));
      if (hi - lo < 1e-4) continue;
      const c = dot(e.t[0], q.t[0]);
      if (c > COS_SMOOTH) { adj[e.t[0]].push(q.t[0], small.a, small.b); adj[q.t[0]].push(e.t[0], small.a, small.b); }
      if (c < COS_EDGE && !(k1 > k0 && -c >= COS_EDGE)) continue;     // k1 > k0 — рёбра идут в одну сторону: грань вывернута
      cover[bi].push([lo, hi]);
      const s = Math.abs(k1 - k0), f = k => Math.min(1, Math.max(0, (k - k0) / (k1 - k0)));
      if (s > 1e-6) { const m = [f(lo), f(hi)]; cover[si].push([Math.min(...m), Math.max(...m)]); }
    }
  }
  open.forEach((e, i) => {
    if (e.flat) return;
    let at = 0; const l = len(e);
    for (const [a, b] of cover[i].sort((p, q) => p[0] - q[0])) { if ((a - at) * l > 1) seg(e, at, a); at = Math.max(at, b); }
    if ((1 - at) * l > 1 || (!cover[i].length && l > 0.5)) seg(e, at, 1);
  });

  // 5. Развёртка: плоские грани — проекция в мм, скругления и гнутые панели — продолжение соседней грани
  const uv = new Float32Array(nt * 6), B = new Array(nt).fill(null);   // B: U(3) V(3) du dv
  const seed = t => {
    const n = [N[t * 3], N[t * 3 + 1], N[t * 3 + 2]], a = n.map(Math.abs);
    const up = a[1] > 0.9 ? 2 : 1, main = a[2] >= a[0] && a[2] >= a[1] ? 0 : a[1] > 0.9 ? 0 : 2;
    const V = [0, 1, 2].map(i => (i === up ? 1 : 0) - n[i] * n[up]), l = Math.hypot(...V) || 1;
    for (let i = 0; i < 3; i++) V[i] /= l;
    const U = [V[1] * n[2] - V[2] * n[1], V[2] * n[0] - V[0] * n[2], V[0] * n[1] - V[1] * n[0]];
    if (U[main] < 0) for (let i = 0; i < 3; i++) U[i] = -U[i];
    return [...U, ...V, 0, 0];
  };
  const turn = (w, s, t) => {                      // поворот вектора вместе с нормалью грани s → t
    const ax = N[s * 3], ay = N[s * 3 + 1], az = N[s * 3 + 2], bx = N[t * 3], by = N[t * 3 + 1], bz = N[t * 3 + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, c = ax * bx + ay * by + az * bz;
    const d = (cx * w[0] + cy * w[1] + cz * w[2]) / (1 + c);
    return [w[0] * c + cy * w[2] - cz * w[1] + cx * d, w[1] * c + cz * w[0] - cx * w[2] + cy * d, w[2] * c + cx * w[1] - cy * w[0] + cz * d];
  };
  const order = Array.from({ length: nt }, (_, t) => t).sort((a, b) => A[b] - A[a]), queue = [];
  const flood = () => {
    for (let h = 0; h < queue.length; h++) {
      const s = queue[h], b = B[s], ad = adj[s];
      for (let i = 0; i < ad.length; i += 3) {
        const t = ad[i]; if (B[t]) continue;
        const U = turn(b.slice(0, 3), s, t), V = turn(b.slice(3, 6), s, t);
        const m = [0, 1, 2].map(q => (P[ad[i + 1] * 3 + q] + P[ad[i + 2] * 3 + q]) / 2);
        const on = (w, o) => w[o] * m[0] + w[o + 1] * m[1] + w[o + 2] * m[2];
        B[t] = [...U, ...V, on(b, 0) + b[6] - on(U, 0), on(b, 3) + b[7] - on(V, 0)];
        queue.push(t);
      }
    }
    queue.length = 0;
  };
  if (!bent) {
    for (let t = 0; t < nt; t++) if (!thin[t] && Math.max(Math.abs(N[t * 3]), Math.abs(N[t * 3 + 1]), Math.abs(N[t * 3 + 2])) > 0.9999) { B[t] = seed(t); queue.push(t); }
    flood();
  }
  for (const t of order) if (!B[t]) { B[t] = seed(t); queue.push(t); flood(); }
  for (let t = 0; t < nt; t++) for (let j = 0; j < 3; j++) {
    const b = B[t], o = (t * 3 + j) * 3, x = position[o], y = position[o + 1], z = position[o + 2], w = (t * 3 + j) * 2;
    uv[w] = b[0] * x + b[1] * y + b[2] * z + b[6];
    uv[w + 1] = b[3] * x + b[4] * y + b[5] * z + b[7];
  }
  return { position, normal, uv, lines: new Float32Array(lines) };
}
