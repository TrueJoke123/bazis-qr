// Чтение DXF с замером помещения (Leica DISTO Plan / S910 / любой CAD) и поиск контура комнаты.
// Без DOM: проверяется в node. Всё возвращается в миллиметрах, ось Y — вверх, как в DXF.
const RAD = Math.PI / 180;
const UNITS = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 14: 100 };

function readPairs(s) {
  const L = s.split(/\r\n|\n|\r/), out = [];
  for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (!isNaN(c)) out.push([c, L[i + 1]]); }
  return out;
}
const unesc = s => String(s || '').replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\]*;/g, '').replace(/[{}]/g, '').replace(/%%c/gi, 'Ø').replace(/%%d/gi, '°').trim();

export function parseDxf(text) {
  if (/^AutoCAD Binary DXF/.test(text)) throw new Error('двоичный DXF — сохраните файл как текстовый (ASCII) DXF');
  const P = readPairs(text); let units = 0, sec = '', blk = null; const blocks = {}, ents = [];
  for (let i = 0; i < P.length; i++) {
    const [c, v0] = P[i], v = v0.trim();
    if (c === 0 && v === 'SECTION') { sec = P[i + 1] && P[i + 1][0] === 2 ? P[i + 1][1].trim() : ''; i++; continue; }
    if (c === 0 && v === 'ENDSEC') { sec = ''; continue; }
    if (sec === 'HEADER') { if (c === 9 && v === '$INSUNITS') units = +P[i + 1][1] || 0; continue; }
    if (sec !== 'BLOCKS' && sec !== 'ENTITIES') continue;
    if (c !== 0) continue;
    const e = { type: v, g: [] }; let j = i + 1; while (j < P.length && P[j][0] !== 0) { e.g.push([P[j][0], P[j][1].trim()]); j++; } i = j - 1;
    if (v === 'BLOCK') { blk = { name: get(e, 2), x: num(e, 10), y: num(e, 20), ents: [] }; blocks[blk.name] = blk; continue; }
    if (v === 'ENDBLK') { blk = null; continue; }
    const to = sec === 'BLOCKS' ? (blk ? blk.ents : null) : ents; if (!to) continue;
    if (v === 'VERTEX') { const p = to[to.length - 1]; if (p && p.type === 'POLYLINE') p.vs.push(e); continue; }
    if (v === 'SEQEND') continue;
    if (v === 'POLYLINE') e.vs = [];
    to.push(e);
  }
  const segs = [], texts = [], points = [], polys = [];
  const walk = (list, T, d) => {
    for (const e of list) {
      const layer = get(e, 8) || '';
      const line = (a, b, arc) => { const A = T(a), B = T(b); segs.push({ a: A, b: B, layer, arc }); };
      const path = (pts, closed, arcs) => {
        const q = pts.map(T); for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) segs.push({ a: q[i], b: q[(i + 1) % q.length], layer, arc: !!(arcs && arcs[i]) });
        if (closed && q.length > 2) polys.push({ pts: q, layer });
      };
      if (e.type === 'LINE') line([num(e, 10), num(e, 20), num(e, 30)], [num(e, 11), num(e, 21), num(e, 31)]);
      else if (e.type === 'LWPOLYLINE') {
        const v = []; let z = num(e, 38);
        for (const [c, x] of e.g) { if (c === 10) v.push({ p: [+x, 0, z], b: 0 }); else if (v.length && c === 20) v[v.length - 1].p[1] = +x; else if (v.length && c === 42) v[v.length - 1].b = +x; }
        const r = bulges(v, !!(num(e, 70) & 1)); path(r.pts, r.closed, r.arcs);
      } else if (e.type === 'POLYLINE') {
        const v = e.vs.filter(x => !(num(x, 70) & 16)).map(x => ({ p: [num(x, 10), num(x, 20), num(x, 30)], b: num(x, 42) }));
        const r = bulges(v, !!(num(e, 70) & 1)); path(r.pts, r.closed, r.arcs);
      } else if (e.type === 'ARC' || e.type === 'CIRCLE') {
        const x = num(e, 10), y = num(e, 20), z = num(e, 30), r = num(e, 40), full = e.type === 'CIRCLE';
        let a0 = full ? 0 : num(e, 50), a1 = full ? 360 : num(e, 51); if (a1 <= a0) a1 += 360;
        const n = Math.max(6, Math.ceil((a1 - a0) / 10)), pts = [];
        for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * RAD; pts.push([x + r * Math.cos(a), y + r * Math.sin(a), z]); }
        path(pts, false, pts.map(() => true));
      } else if (e.type === 'POINT') points.push(T([num(e, 10), num(e, 20), num(e, 30)]));
      else if (e.type === 'TEXT' || e.type === 'MTEXT') { const s = unesc(e.g.filter(x => x[0] === 3 || x[0] === 1).map(x => x[1]).join('')); if (s) texts.push({ p: T([num(e, 10), num(e, 20), num(e, 30)]), s: s.slice(0, 80) }); }
      else if (e.type === '3DFACE') { const q = [10, 11, 12, 13].map(c => [num(e, c), num(e, c + 10), num(e, c + 20)]); for (let i = 0; i < 4; i++) line(q[i], q[(i + 1) % 4]); }
      else if (e.type === 'INSERT' && d < 6 && blocks[get(e, 2)]) {
        const B = blocks[get(e, 2)], ox = num(e, 10), oy = num(e, 20), oz = num(e, 30), sx = num(e, 41, 1) || 1, sy = num(e, 42, 1) || 1, a = num(e, 50) * RAD, cs = Math.cos(a), sn = Math.sin(a);
        walk(B.ents, p => { const x = (p[0] - B.x) * sx, y = (p[1] - B.y) * sy; return T([ox + x * cs - y * sn, oy + x * sn + y * cs, oz + (p[2] || 0)]); }, d + 1);
      }
    }
  };
  walk(ents, p => p, 0);
  // единицы: из файла, иначе по размаху (комната больше 100 м не бывает)
  const all = segs.flatMap(s => [s.a, s.b]).concat(points), ext = i => { let a = Infinity, b = -Infinity; for (const p of all) { if (p[i] < a) a = p[i]; if (p[i] > b) b = p[i]; } return all.length ? b - a : 0; };
  const E = [0, 1, 2].map(ext), big = Math.max(...E); let k = UNITS[units] || 0;
  if (!k || big * k > 3e5 || (big > 0 && big * k < 300)) k = big < 100 ? 1000 : big < 1500 ? 10 : 1;
  const mm = p => p.map(v => v * k);
  segs.forEach(s => { s.a = mm(s.a); s.b = mm(s.b); }); polys.forEach(p => { p.pts = p.pts.map(mm); }); texts.forEach(t => { t.p = mm(t.p); });
  return { segs, polys, texts, points: points.map(mm), k, ext: E.map(v => v * k) };
}
const get = (e, c) => { const x = e.g.find(q => q[0] === c); return x ? x[1] : ''; };
const num = (e, c, d = 0) => { const v = parseFloat(get(e, c)); return isFinite(v) ? v : d; };
// Дуги в полилинии (bulge) — ломаной
function bulges(v, closed) {
  const pts = [], arcs = [], n = v.length;
  if (n > 2 && Math.hypot(v[0].p[0] - v[n - 1].p[0], v[0].p[1] - v[n - 1].p[1]) < 1e-9) { v = v.slice(0, -1); closed = true; }
  for (let i = 0; i < v.length; i++) {
    pts.push(v[i].p); const b = v[i].b, q = v[(i + 1) % v.length];
    if (!b || (i === v.length - 1 && !closed)) { arcs.push(false); continue; }
    const [x1, y1, z] = v[i].p, [x2, y2] = q.p, th = 4 * Math.atan(b), c = Math.hypot(x2 - x1, y2 - y1), r = c / 2 / Math.sin(th / 2);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, h = r * Math.cos(th / 2), cx = mx - (y2 - y1) / c * h, cy = my + (x2 - x1) / c * h;
    const a0 = Math.atan2(y1 - cy, x1 - cx), m = Math.max(2, Math.ceil(Math.abs(th) / (10 * RAD))); arcs.push(true);
    for (let j = 1; j < m; j++) { const a = a0 + th * j / m, R = Math.abs(r); pts.push([cx + R * Math.cos(a), cy + R * Math.sin(a), z]); arcs.push(true); }
  }
  return { pts, closed, arcs };
}
// Плоскость: план (xy) или вид на стену (xz / yz)
export function flat(D, plane = '') {
  if (!plane) { const [x, y, z] = D.ext; plane = z > 300 && y < 0.03 * Math.max(x, z) ? 'xz' : z > 300 && x < 0.03 * Math.max(y, z) ? 'yz' : 'xy'; }
  const f = plane === 'xz' ? p => [p[0], p[2] || 0] : plane === 'yz' ? p => [p[1], p[2] || 0] : p => [p[0], p[1]];
  const segs = D.segs.map(s => ({ a: f(s.a), b: f(s.b), arc: s.arc, layer: s.layer })).filter(s => Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > 1);
  return { plane, segs, polys: D.polys.map(p => ({ pts: p.pts.map(f) })), texts: D.texts.map(t => ({ p: f(t.p), s: t.s })), points: D.points.map(f) };
}
export const area = p => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
const inside = (q, p) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > q[1]) !== (p[j][1] > q[1]) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
// Лишние точки на прямой и повторы
export function simplify(p, tol = 4) {
  let q = p.filter((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > tol; }), ch = true;
  while (ch && q.length > 3) {
    ch = false;
    for (let i = 0; i < q.length; i++) {
      const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (l < 1 || Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l < tol) { q.splice(i, 1); ch = true; break; }
    }
  }
  return q;
}
// Замкнутые контуры чертежа, лучший (внутренний контур комнаты) — первым. gaps — проёмы, через которые контур замкнут.
export function findLoops(F, tol = 8) {
  const loops = [];
  const push = (pts, gaps = []) => {
    const q = simplify(pts), a = Math.abs(area(q)); if (q.length < 3 || a < 5e5) return;
    if (loops.some(l => Math.abs(l.a - a) < a * 0.002 && Math.hypot(...[0, 1].map(k => mean(l.pts, k) - mean(q, k))) < 20)) return;
    loops.push({ pts: q, a, gaps });
  };
  for (const p of F.polys) push(p.pts);
  for (const g of [false, true]) {
    if (loops.length) break;
    const nodes = [], id = p => { let i = nodes.findIndex(n => Math.hypot(n[0] - p[0], n[1] - p[1]) <= tol); if (i < 0) { i = nodes.length; nodes.push(p.slice(0, 2)); } return i; };
    const adj = new Map(), gaps = [], link = (a, b) => { if (a === b) return; for (const [x, y] of [[a, b], [b, a]]) { if (!adj.has(x)) adj.set(x, new Set()); adj.get(x).add(y); } };
    const S = F.segs.slice(0, 6000).filter(s => !s.arc);
    for (const s of S) id(s.a), id(s.b);
    for (const s of S) {   // стык «в середину» стены тоже считаем узлом
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), on = [];
      if (nodes.length < 1500) nodes.forEach((n, i) => { const t = ((n[0] - s.a[0]) * (s.b[0] - s.a[0]) + (n[1] - s.a[1]) * (s.b[1] - s.a[1])) / L; if (t > tol && t < L - tol && Math.abs((n[0] - s.a[0]) * (s.b[1] - s.a[1]) - (n[1] - s.a[1]) * (s.b[0] - s.a[0])) / L <= tol) on.push([t, i]); });
      const ch = [id(s.a), ...on.sort((a, b) => a[0] - b[0]).map(x => x[1]), id(s.b)]; for (let i = 0; i + 1 < ch.length; i++) link(ch[i], ch[i + 1]);
    }
    if (g) {               // стены разорваны проёмами: соединяем свободные концы на одной прямой, потом ближайшие
      const free = () => [...adj].filter(([, s]) => s.size === 1).map(([i, s]) => ({ i, p: nodes[i], q: nodes[[...s][0]] }));
      const pass = (max, col) => {
        const c = []; const E = free();
        for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
          const a = E[i], b = E[j], d = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]); if (d > max || d < 1) continue;
          if (col) { const u = [a.p[0] - a.q[0], a.p[1] - a.q[1]], l = Math.hypot(...u), t = (u[0] * (b.p[0] - a.p[0]) + u[1] * (b.p[1] - a.p[1])) / l, h = Math.abs(u[0] * (b.p[1] - a.p[1]) - u[1] * (b.p[0] - a.p[0])) / l; if (t <= 0 || h > 40) continue; }
          c.push([d, a.i, b.i]);
        }
        const used = new Set(); for (const [d, a, b] of c.sort((x, y) => x[0] - y[0])) { if (used.has(a) || used.has(b)) continue; used.add(a); used.add(b); link(a, b); if (d > 300) gaps.push([nodes[a], nodes[b]]); }
      };
      pass(3500, true); pass(400, false);
    }
    // висячие ветки не нужны
    for (let ch = true; ch;) { ch = false; for (const [i, s] of adj) if (s.size < 2) { for (const j of s) adj.get(j).delete(i); adj.delete(i); ch = true; } }
    // обход граней: на каждом узле — самый крутой поворот
    const seen = new Set(), ang = (a, b) => Math.atan2(nodes[b][1] - nodes[a][1], nodes[b][0] - nodes[a][0]);
    for (const [a, s] of adj) for (const b of s) {
      if (seen.has(a + '>' + b)) continue; const f = []; let x = a, y = b, n = 0;
      while (!seen.has(x + '>' + y) && n++ < 5000) {
        seen.add(x + '>' + y); f.push(nodes[x]); const back = ang(y, x); let best = null;
        for (const z of adj.get(y)) { let d = back - ang(y, z); while (d <= 1e-9) d += 2 * Math.PI; if (!best || d < best[0]) best = [d, z]; }
        [x, y] = [y, best[1]];
      }
      if (f.length > 2 && area(f) > 0) push(f, gaps);
    }
    // наружные обводы отдельных кусков обходятся в другую сторону — у простого кольца грань и так одна
  }
  loops.sort((a, b) => b.a - a.a);
  // толщина стен: внутри самого большого контура лежит второй, чуть меньше — это и есть комната
  if (loops.length > 1) { const o = loops[0], i = loops.findIndex((l, k) => k && l.a > o.a * 0.6 && l.pts.every(p => inside(p, o.pts))); if (i > 0) loops.unshift(loops.splice(i, 1)[0]); }
  return loops;
}
const mean = (p, k) => p.reduce((s, q) => s + q[k], 0) / p.length;
