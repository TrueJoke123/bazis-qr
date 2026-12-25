// ЧПУ для карт раскроя: Nesting-программы (G-код) по листам, программа наклейки этикеток, этикетки на печать.
// Координаты считаются по той же раскладке, что на карте кроя. Верх листа — Z0 или Z стола (настройка).
import { esc, fmtL, inPoly, polyArea } from './model.js';
import { grooves } from './sections.js';
import { cncSim } from './cncsim.js';

const KEY = 'bqr-cnc', CLIP = 'https://cdn.jsdelivr.net/npm/clipper-lib@6.4.2/+esm';
const ISO_T = 'G0 Z{safe}\nM5\nT{t} M6\nG43 H{t}\nM3 S{s}\nG4 P2000';
export const POSTS = {
  iso: { name: 'Универсальный ISO (Fanuc)', ext: 'nc', head: '%\nO{num}\n({name})\nG21 G90 G17 G40 G49 G80\nG54', tool: ISO_T, foot: 'G0 Z{safe}\nM5\nG0 X0 Y0\nM30\n%', split: false },
  syntec: { name: 'Syntec / LNC — Nesting со сменой инструмента', ext: 'nc', head: '({name})\nG21 G90 G17 G40 G49 G80\nG54', tool: 'G0 Z{safe}\nM5\nT{t} M6\nG43 H{t}\nM3 S{s}\nG4 X2', foot: 'G0 Z{safe}\nM5\nG0 X0 Y0\nM30', split: false },
  mach3: { name: 'Mach3 / Mach4', ext: 'tap', head: '({name})\nG21 G90 G17 G40 G49 G80\nG54', tool: 'G0 Z{safe}\nM5\nT{t} M6\nG43 H{t}\nM3 S{s}\nG4 P2', foot: 'G0 Z{safe}\nM5\nG0 X0 Y0\nM30', split: false },
  nc: { name: 'NcStudio / Weihong — файл на каждый инструмент', ext: 'nc', head: 'G21 G90 G17\nG54\nM3 S{s}\nG4 P3000\nG0 Z{safe}', tool: '', foot: 'G0 Z{safe}\nM5\nG0 X0 Y0\nM30', split: true },
  grbl: { name: 'GRBL / без смены инструмента — файл на инструмент', ext: 'gcode', head: 'G21 G90 G17\nG54\nM3 S{s}\nG4 P3\nG0 Z{safe}', tool: '', foot: 'G0 Z{safe}\nM5\nG0 X0 Y0\nM2', split: true },
};
const DEF = { post: 'iso', ...POSTS.iso, dec: 3, nn: false, zero: 'top', org: 'bl', swap: false, safe: 30, clr: 5,
  cT: 1, cD: 6, cS: 18000, cF: 6000, cP: 2000, pass: 2, over: 0.2, dir: 'climb', ramp: 40, skin: 0, tabs: 0, tabW: 6, tabH: 1.5,
  gT: 2, gD: 4, gS: 18000, gF: 4000, dS: 4500, dF: 1500, drills: '3:5 4:7 5:8 6:15 7:35', minD: 3, holes: true, grv: true,
  lab: '58x40', lName: true, lSize: true, lMat: true, lOrd: true, lEdge: true, lQr: true,
  lHead: '({name} - labels)\nG21 G90 G17\nG54', lOne: 'G0 X{x} Y{y}\nM98 P9001 (label {i}, angle {a})', lFoot: 'G0 X0 Y0\nM30' };
const TXT = new Set(['post', 'name', 'ext', 'head', 'tool', 'foot', 'zero', 'org', 'dir', 'drills', 'lab', 'lHead', 'lOne', 'lFoot']);
const load = () => { try { return { ...DEF, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { ...DEF }; } };
const save = c => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* память заполнена */ } };
export const drillsOf = c => String(c.drills).split(/[\s;]+/).map(x => x.replace(',', '.').match(/^(\d+)[:=](\d+(?:\.\d+)?)$/)).filter(Boolean).map(m => ({ t: +m[1], d: +m[2] }));
const LAT = 'a b v g d e zh z i y k l m n o p r s t u f h c ch sh sch _ y _ e yu ya'.split(' ');
export const latin = s => String(s || '').toLowerCase().replace(/ё/g, 'e').replace(/[а-я]/g, c => LAT[c.charCodeAt(0) - 1072].replace('_', '')).replace(/[^a-z0-9.]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'list';

// ------------------------------------------------------------ геометрия
let clip = null; const clipper = async () => clip || (clip = (async () => { const m = await import(CLIP); return m.ClipperOffset ? m : m.default; })().catch(e => { clip = null; throw e; }));
const clean = P => P.filter((q, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length]; return Math.hypot(q[0] - a[0], q[1] - a[1]) > 1e-3 && Math.abs((q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0])) > 1e-4; });
const box = P => P.reduce((b, q) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]);
function offset(C, P, d) {                             // d > 0 наружу, < 0 внутрь
  const Q = clean(P), b = box(Q);
  if (Q.length === 4 && Math.abs(Math.abs(polyArea(Q)) - (b[2] - b[0]) * (b[3] - b[1])) < 0.5) {
    const [x0, y0, x1, y1] = [b[0] - d, b[1] - d, b[2] + d, b[3] + d]; return x1 - x0 > 0.01 && y1 - y0 > 0.01 ? [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]] : [];
  }
  if (!C) throw new Error('не загрузился расчёт фигурных контуров — проверьте интернет');
  const S = 1000, co = new C.ClipperOffset(2, 20), R = []; let path = Q.map(q => ({ X: Math.round(q[0] * S), Y: Math.round(q[1] * S) })); if (!C.Clipper.Orientation(path)) path = path.reverse();
  co.AddPath(path, C.JoinType.jtRound, C.EndType.etClosedPolygon); co.Execute(R, d * S);
  return R.map(r => clean(r.map(q => [q.X / S, q.Y / S]))).filter(r => r.length > 2);
}
// Деталь → координаты листа (X вправо вдоль длины листа, Y вверх). flip — деталь лежит нижней пластью вверх.
export function placer(u, SW, trim) {
  const p = u.p, bb = p.bb && p.outer && p.outer.length > 2 ? p.bb : { x0: 0, y0: 0, x1: u.L, y1: u.W }, lx = bb.x1 - bb.x0, ly = bb.y1 - bb.y0, longX = p._lx ?? (!(p.outer && p.outer.length > 2) || lx >= ly), L = longX ? lx : ly, W = longX ? ly : lx;
  const X = trim + u.x, Y = SW - (trim + u.y + u.h);
  return flip => (x, y) => {
    let a = longX ? x - bb.x0 : y - bb.y0, b = longX ? y - bb.y0 : lx - (x - bb.x0);
    if (flip) a = L - a;
    return u.r ? [X + (W - b), Y + a] : [X + a, Y + b];
  };
}
// Что делать с деталью: контур, вырезы, отверстия и пазы на верхней стороне; что не сделать — в warn.
export function partOps(u, SW, trim, c) {
  const p = u.p, at = placer(u, SW, trim), T = p.t, has = p.outer && p.outer.length > 2, name = `№${p.n ?? ''} ${String(p.name || p.label || '').split(/\r?\n/)[0]}`.trim(), warn = [];
  const H = c.holes ? (p.holes || []).filter(h => h.side !== 'E' && h.dia >= c.minD) : [];
  const G0 = c.grv ? grooves(p) : [], isHole = g => (p.holes || []).some(h => h.lx > g.x0 - 1 && h.lx < g.x1 + 1 && h.ly > g.y0 - 1 && h.ly < g.y1 + 1 && g.x1 - g.x0 < h.dia + 2 && g.y1 - g.y0 < h.dia + 2);
  const G = G0.filter(g => !isHole(g));
  const top = H.filter(h => h.side === 'A' && !h.through).length + G.filter(g => g.up).length, bot = H.filter(h => h.side === 'B' && !h.through).length + G.filter(g => !g.up).length;
  const flip = bot > top, f = at(flip), side = flip ? 'B' : 'A', use = H.filter(h => h.side === side || h.through), rest = H.length - use.length, gUse = G.filter(g => g.up !== flip), gRest = G.length - gUse.length;
  const tr = P => { const R = P.map(q => f(q[0], q[1])); return polyArea(R) < 0 ? R.reverse() : R; };          // всегда против часовой
  const outer = has ? tr(p.outer) : tr([[0, 0], [u.L, 0], [u.L, u.W], [0, u.W]]);
  const main = has && (p.loops || []).find(l => !l.circle) || (p.loops || [])[0], cuts = has ? (p.loops || []).filter(l => l !== main).map(l => tr(l.pts)) : [];
  const seen = new Set(), holes = [];
  for (const h of use) { const [x, y] = f(h.lx, h.ly), k = `${Math.round(x * 5)}|${Math.round(y * 5)}|${h.dia}`; if (seen.has(k)) continue; seen.add(k); holes.push({ x, y, d: h.dia, z: h.through ? T + c.over : Math.min(h.dep, T), through: !!h.through }); }
  if (rest) warn.push(`${name}: ${rest} отв. с обратной стороны — на присадочном станке или вторым установом`);
  if (gRest) warn.push(`${name}: ${gRest} паз(а) с обратной стороны — вторым установом`);
  const edge = c.holes ? (p.holes || []).filter(h => h.side === 'E').length : 0;
  const rects = []; for (const g of gUse) {
    if (!g.rect) { warn.push(`${name}: фрезеровка сложной формы не вошла в программу`); continue; }
    const A = f(g.x0, g.y0), B = f(g.x1, g.y1), P0 = f(p.bb.x0, p.bb.y0), P1 = f(p.bb.x1, p.bb.y1);
    rects.push({ x0: Math.min(A[0], B[0]), y0: Math.min(A[1], B[1]), x1: Math.max(A[0], B[0]), y1: Math.max(A[1], B[1]), d: g.d, b: [Math.min(P0[0], P1[0]), Math.min(P0[1], P1[1]), Math.max(P0[0], P1[0]), Math.max(P0[1], P1[1])] });
  }
  if (!has && !p._list) warn.push(`${name}: контура нет, вырезан прямоугольник`);
  return { u, p, T, name, flip, outer, cuts, holes, grooves: rects, edge, warn };
}
// Замкнутый проход: врезание по наклонной, перемычки. Возвращает точки [x, y, z] (z — глубина, 0 = верх листа).
export function loopPath(P, zs, o = {}) {
  let bi = 0, bl = -1; P.forEach((q, i) => { const r = P[(i + 1) % P.length], l = Math.hypot(r[0] - q[0], r[1] - q[1]); if (l > bl) { bl = l; bi = i; } });
  const n = P.length, s = [(P[bi][0] + P[(bi + 1) % n][0]) / 2, (P[bi][1] + P[(bi + 1) % n][1]) / 2], R = [s]; for (let i = 1; i <= n; i++) R.push(P[(bi + i) % n]); R.push(s);
  const S = [0]; for (let i = 1; i < R.length; i++) S.push(S[i - 1] + Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]));
  const len = S[S.length - 1], ramp = Math.min(o.ramp || 0, len * 0.4), out = [];
  const pt = d => { let i = 1; while (i < S.length - 1 && S[i] < d) i++; const k = S[i] > S[i - 1] ? (d - S[i - 1]) / (S[i] - S[i - 1]) : 0; return [R[i - 1][0] + (R[i][0] - R[i - 1][0]) * k, R[i - 1][1] + (R[i][1] - R[i - 1][1]) * k]; };
  const walk = (a, b, z) => { for (let i = 0; i < S.length; i++) if (S[i] > a + 1e-6 && S[i] < b - 1e-6) out.push([...R[i], z(S[i])]); out.push([...pt(b), z(b)]); };
  let zp = o.z0 || 0;
  zs.forEach((z, k) => {
    const last = k === zs.length - 1; if (!k) out.push([...pt(0), zp]);
    if (ramp) walk(0, ramp, d => zp + (z - zp) * d / ramp); else out.push([...pt(0), z]);
    const tb = []; if (last && o.tabs && o.tabTop < z) for (let i = 0; i < o.tabs; i++) { const c = ramp + (len - ramp) * (i + 0.5) / o.tabs; tb.push([c - o.tabW / 2, c + o.tabW / 2]); }
    let d = ramp; for (const [a, b] of tb) { if (a <= d || b >= len) continue; walk(d, a, () => z); out.push([...pt(a), o.tabTop]); walk(a, b, () => o.tabTop); out.push([...pt(b), z]); d = b; }
    walk(d, len, () => z); zp = z;
  });
  if (ramp) walk(0, ramp, () => zp);                   // дорезаем клин, оставшийся после врезания
  return out;
}
const steps = (from, to, n) => Array.from({ length: n }, (_, i) => from + (to - from) * (i + 1) / n);
const chain = (a, xy) => { const L = a.slice(), o = []; let c = [0, 0]; while (L.length) { let b = 0, bd = Infinity; L.forEach((q, i) => { const [x, y] = xy(q), d = (x - c[0]) ** 2 + (y - c[1]) ** 2; if (d < bd) { bd = d; b = i; } }); const q = L.splice(b, 1)[0]; c = xy(q); o.push(q); } return o; };

// Лист → проходы по инструментам: [{ t, d, s, title, moves: [{ kind: 'drill'|'path', pts, fp, f }] }]
export function sheetJob(bin, SL, SW, cfg, c, C) {
  const parts = bin.used.map(u => partOps(u, SW, cfg.trim, c)), warn = [...(bin.bad && bin.bad.length ? [`Детали накладываются или стоят ближе пропила: ${bin.bad.map(u => '№' + (u.p.n ?? '')).join(', ')}`] : []), ...parts.flatMap(p => p.warn)], T = Math.max(0, ...parts.map(p => p.T)), drills = drillsOf(c), tools = [];
  const contour = { t: c.cT, d: c.cD, s: c.cS, title: `фреза ${c.cD} мм, контуры`, moves: [] }, gr = { t: c.gT, d: c.gD, s: c.gS, title: `фреза ${c.gD} мм, пазы`, moves: [] }, inner = [];
  const byD = new Map(), miss = new Map();
  for (const p of parts) for (const h of p.holes) {
    const dr = drills.find(x => Math.abs(x.d - h.d) <= 0.25);
    if (dr) { if (!byD.has(dr.t)) byD.set(dr.t, { t: dr.t, d: dr.d, s: c.dS, title: `сверло ${dr.d} мм`, moves: [] }); byD.get(dr.t).moves.push({ kind: 'drill', pts: [[h.x, h.y, h.z]], f: c.dF, fp: c.dF, r: h.d / 2 }); }
    else if (h.d > c.cD + 0.2) {                        // нет сверла — выбираем фрезой по окружностям
      for (let r = Math.min(h.d / 2 - c.cD / 2, c.cD * 0.45); ; r = Math.min(r + c.cD * 0.6, h.d / 2 - c.cD / 2)) {
        const n = Math.max(24, Math.round(r * 4)), P = Array.from({ length: n }, (_, i) => [h.x + r * Math.cos(i / n * 2 * Math.PI), h.y + r * Math.sin(i / n * 2 * Math.PI)]);
        inner.push({ kind: 'path', pts: loopPath(P, steps(0, h.z, Math.max(1, Math.ceil(h.z / c.cD))), { ramp: 1e9 }), f: c.cF / 2, fp: c.cP, r: 0 }); if (r >= h.d / 2 - c.cD / 2 - 1e-6) break;
      }
    } else miss.set(h.d, (miss.get(h.d) || 0) + 1);
  }
  for (const [d, n] of miss) warn.push(`Нет сверла ${fmtL(d)} мм — пропущено отверстий: ${n}`);
  for (const p of parts) for (const g of p.grooves) {
    const w = Math.min(g.x1 - g.x0, g.y1 - g.y0), tl = c.cD <= w + 0.05 && w >= c.cD * 2 ? contour : c.gD <= w + 0.05 ? gr : c.cD <= w + 0.05 ? contour : null;
    if (!tl) { warn.push(`${p.name}: паз ${fmtL(w)} мм уже фрезы — не вошёл`); continue; }
    const D = tl.d, ex = (v, e) => Math.abs(v - e) < 0.6 ? D / 2 : 0, x0 = g.x0 - ex(g.x0, g.b[0]), x1 = g.x1 + ex(g.x1, g.b[2]), y0 = g.y0 - ex(g.y0, g.b[1]), y1 = g.y1 + ex(g.y1, g.b[3]);
    const zs = steps(0, g.d, Math.max(1, Math.ceil(g.d / D))), F = tl === contour ? c.cF : c.gF, mv = pts => (tl === contour ? inner : gr.moves).push({ kind: 'path', pts, f: F, fp: c.cP, r: 0 });
    if (w < D + 0.05) {                                 // в ширину фрезы — туда-обратно по оси
      const X = x1 - x0 >= y1 - y0, m = X ? (y0 + y1) / 2 : (x0 + x1) / 2, a = (X ? x0 : y0) + D / 2, b = (X ? x1 : y1) - D / 2, q = (v, z) => X ? [v, m, z] : [m, v, z], pts = [q(a, 0)]; let z0 = 0;
      zs.forEach((z, i) => { const [s, e] = i % 2 ? [b, a] : [a, b], k = Math.min(1, 40 / Math.max(1, b - a)); pts.push(q(s + (e - s) * k, z), q(s, z), q(e, z)); z0 = z; }); mv(pts);
    } else {
      const rings = []; for (let i = D / 2; ; i += D * 0.6) { const W2 = Math.min(x1 - x0, y1 - y0) / 2, k = Math.min(i, W2 - 0.01); rings.push([[x0 + k, y0 + k], [x1 - k, y0 + k], [x1 - k, y1 - k], [x0 + k, y1 - k]]); if (k + D / 2 >= W2 - 0.02) break; }
      for (const R of rings.reverse()) mv(loopPath(R, zs, { ramp: c.ramp }));
    }
  }
  const small = parts.slice().sort((a, b) => a.u.w * a.u.h - b.u.w * b.u.h), cw = c.dir === 'climb', lastZ = p => p.T + c.over, fin = [];
  const cutLoop = (P, p, tabs) => {
    const zEnd = lastZ(p), skin = c.skin > 0 && c.skin < p.T ? p.T - c.skin : 0, o = { ramp: c.ramp, tabs: tabs ? c.tabs : 0, tabW: c.tabW + c.cD, tabTop: p.T - c.tabH };
    const m = (pts, z) => ({ kind: 'path', pts, f: c.cF, fp: c.cP, r: 0, cut: true, z });
    if (skin) { fin.push(m(loopPath(P, [zEnd], { ...o, z0: skin }), skin)); return m(loopPath(P, steps(0, skin, c.pass), { ramp: c.ramp }), 0); }
    return m(loopPath(P, steps(0, zEnd, c.pass), o), 0);
  };
  for (const p of parts) for (const q of p.cuts) { const R = offset(C, q, -c.cD / 2); if (!R.length) { warn.push(`${p.name}: вырез уже фрезы — не вошёл`); continue; } for (const r of R) inner.push(cutLoop(cw ? r : r.slice().reverse(), p, false)); }
  const outs = small.map(p => { const R = offset(C, p.outer, c.cD / 2).sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)))[0]; const Q = polyArea(R) < 0 ? R.reverse() : R; return cutLoop(cw ? Q.slice().reverse() : Q, p, true); });
  contour.moves = [...inner, ...outs, ...fin];
  for (const d of [...byD.values()].sort((a, b) => a.d - b.d)) { d.moves = chain(d.moves, q => q.pts[0]); tools.push(d); }
  if (gr.moves.length) tools.push(gr); tools.push(contour);
  if (cfg.kerf < c.cD - 1e-6) warn.unshift(`Пропил ${fmtL(cfg.kerf)} мм меньше фрезы ${fmtL(c.cD)} мм — фреза заденет соседние детали`);
  if (cfg.trim < c.cD / 2) warn.unshift(`Обрезка края ${fmtL(cfg.trim)} мм меньше половины фрезы — крайний рез пойдёт по кромке листа`);
  let len = 0, sec = 0; for (const t of tools) { sec += 8; for (const m of t.moves) { sec += 1.2; for (let i = 1; i < m.pts.length; i++) { const d = Math.hypot(m.pts[i][0] - m.pts[i - 1][0], m.pts[i][1] - m.pts[i - 1][1]); len += d; sec += d / m.f * 60; } if (m.kind === 'drill') sec += m.pts[0][2] / m.f * 60; } }
  return { parts, tools, warn, T, len, min: sec / 60, SL, SW, edge: parts.reduce((a, p) => a + p.edge, 0) };
}
// Лист → координаты станка (без зеркала: только поворот и сдвиг нуля)
export const mach = (c, SL, SW) => { const w = c.swap ? SW : SL, h = c.swap ? SL : SW, dx = /r/.test(c.org) ? w : 0, dy = /t/.test(c.org) ? h : 0; return (x, y) => { const [a, b] = c.swap ? [SW - y, x] : [x, y]; return [a - dx, b - dy]; }; };
const fill = (t, v) => String(t || '').replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m).split(/\r?\n/).filter(x => x.trim());
export function gcode(job, c, info) {
  const M = mach(c, job.SL, job.SW), n = v => { const s = (Math.round(v * 10 ** c.dec) / 10 ** c.dec).toFixed(c.dec).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s; }, dot = v => { const s = n(v); return s.includes('.') ? s : s + '.'; };
  const Z = z => 'Z' + dot(c.zero === 'top' ? -z : job.T - z), zs = Z(-c.safe).slice(1), clr = Z(-c.clr);
  const make = tools => {
    const v = { name: info.latin, num: String(info.num).padStart(4, '0'), safe: zs, L: n(job.SL), W: n(job.SW), H: n(job.T), t: tools[0].t, d: tools[0].d, s: tools[0].s, date: info.date }, out = [...fill(c.head, v), `(SHEET ${n(job.SL)} x ${n(job.SW)} x ${n(job.T)}, Z0 = ${c.zero === 'top' ? 'TOP OF SHEET' : 'TABLE'})`];
    for (const t of tools) {
      out.push(`(TOOL T${t.t} D${n(t.d)})`, ...fill(c.tool, { ...v, t: t.t, d: t.d, s: t.s })); let F = 0;
      for (const m of t.moves) {
        const P = m.pts.map(q => { const [x, y] = M(q[0], q[1]); return ['X' + dot(x), 'Y' + dot(y), q[2]]; });
        out.push(`G0 ${P[0][0]} ${P[0][1]}`, `G0 ${clr}`);
        if (m.kind === 'drill') { out.push(`G1 ${Z(P[0][2])} F${n(m.f)}`, `G0 ${clr}`); F = m.f; continue; }
        out.push(`G1 ${Z(m.z || P[0][2])} F${n(m.fp)}`); F = m.fp; let z = Z(m.z || P[0][2]), px = P[0][0], py = P[0][1];
        for (let i = 1; i < P.length; i++) { const zz = Z(P[i][2]), f = zz !== z ? m.fp : m.f, w = [P[i][0] !== px ? P[i][0] : '', P[i][1] !== py ? P[i][1] : '', zz !== z ? zz : ''].filter(Boolean); if (!w.length) continue; out.push('G1 ' + w.join(' ') + (f !== F ? ' F' + n(f) : '')); F = f; z = zz; px = P[i][0]; py = P[i][1]; }
        out.push(`G0 ${clr}`);
      }
      out.push(`G0 Z${zs}`);
    }
    out.push(...fill(c.foot, v));
    let k = 0; return out.map(s => c.nn && !/^[%(O]/.test(s) ? `N${(k += 10)} ${s}` : s).join('\r\n') + '\r\n';
  };
  if (!c.split) return [{ name: `${info.file}.${c.ext}`, text: make(job.tools) }];
  return job.tools.map((t, i) => ({ name: `${info.file}_${i + 1}_T${t.t}_D${n(t.d)}.${c.ext}`, text: make([t]) }));
}

// ------------------------------------------------------------ этикетки
const LABS = { '58x40': [58, 40], '70x50': [70, 50], '80x50': [80, 50], '100x60': [100, 60], '100x70': [100, 70] };
export function labelSpots(job, c) {                   // центр детали; узкая деталь — этикетка вдоль неё
  const M = mach(c, job.SL, job.SW), [lw, lh] = LABS[c.lab] || LABS['58x40'];
  return job.parts.map((p, i) => {
    const b = box(p.outer), w = b[2] - b[0], h = b[3] - b[1], long = p.u.r ? 90 : 0; let x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, a = long;
    const fits = q => q ? lw <= h && lh <= w : lw <= w && lh <= h; if (!fits(a)) a = 90 - a; const ok = fits(a);
    if (!inPoly(x, y, p.outer)) { const s = p.outer.reduce((q, r) => [q[0] + r[0] / p.outer.length, q[1] + r[1] / p.outer.length], [0, 0]); if (inPoly(s[0], s[1], p.outer)) [x, y] = s; }
    const [mx, my] = M(x, y); return { i: i + 1, p, x, y, mx, my, a: (a + (c.swap ? 90 : 0)) % 180, a0: a, ok };
  });
}
function labelCanvas(p, c, info, i) {
  const [w, h] = LABS[c.lab] || LABS['58x40'], K = 12, cv = document.createElement('canvas'); cv.width = w * K; cv.height = h * K;
  const g = cv.getContext('2d'), P = p.p; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000'; g.scale(K, K); g.textBaseline = 'alphabetic';
  const u = h / 40, m = 2 * u; let x1 = w - m;
  if (c.lQr && info.url) {                             // QR — справа сверху
    const q = qrcode(0, 'L'); q.addData(info.url(P)); q.make(); const n = q.getModuleCount(), s = Math.min(18 * u, w * 0.34), k = s / n; x1 = w - m - s - 1.5 * u;
    for (let r = 0; r < n; r++) for (let d = 0; d < n; d++) if (q.isDark(r, d)) g.fillRect(w - m - s + d * k, m + r * k, k + 0.02, k + 0.02);
  }
  const put = (t, y, s, max, b) => { g.font = `${b ? '700 ' : ''}${s}px "GOST A", "Arial Narrow", Arial, sans-serif`; let v = String(t); while (v.length > 1 && g.measureText(v).width > max) v = v.slice(0, -1); if (v !== String(t)) v = v.slice(0, -1) + '…'; g.fillText(v, m, y); };
  let y = m + 8 * u; put('№' + (P.n ?? i), y, 9 * u, x1 - m, true);
  if (c.lSize) { y += 6.6 * u; put(`${fmtL(P.L)} × ${fmtL(P.W)} × ${fmtL(P.t)}`, y, 5.4 * u, x1 - m, true); }
  if (c.lName) { y += 4.8 * u; put(String(P.name || P.label || '').split(/\r?\n/)[0], y, 4 * u, x1 - m); }
  y = Math.max(y, c.lQr && info.url ? m + 18 * u : 0);
  if (c.lMat) { y += 4.4 * u; put(P.mat || '', y, 3.6 * u, w - 2 * m); }
  if (c.lOrd) { y += 4.2 * u; put([info.order, info.name, P.block].filter(Boolean).join(' · '), y, 3.4 * u, w - 2 * m); }
  const by = h - m - 0.6; put(`${info.sheet} · ${i}${p.flip ? ' · лицом вниз' : ''}`, by, 3.2 * u, w * 0.6);
  if (c.lEdge) {                                       // кромка: толстые стороны рамки
    const sd = P._sides || null, W = 17 * u, H = 8 * u, X = w - m - W, Y = h - m - H; g.lineWidth = 0.18; g.strokeRect(X, Y, W, H); g.lineWidth = 1.1 * u;
    const L = (a, b, d, e) => { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); }, on = sd || info.sides(P);
    if (on.includes('b')) L(X, Y + H, X + W, Y + H); if (on.includes('t')) L(X, Y, X + W, Y); if (on.includes('l')) L(X, Y, X, Y + H); if (on.includes('r')) L(X + W, Y, X + W, Y + H);
  }
  return cv;
}

// ------------------------------------------------------------ архив без сжатия
let TB = null; const crc = b => { if (!TB) TB = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; }); let c = ~0; for (const x of b) c = TB[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
export function zip(files) {
  const E = new TextEncoder(), out = [], cd = []; let off = 0;
  for (const f of files) {
    const nm = E.encode(f.name), d = f.data || E.encode(f.text), h = new DataView(new ArrayBuffer(30)), k = crc(d), put = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint32(o + 6, 0x5A210000, true); v.setUint32(o + 10, k, true); v.setUint32(o + 14, d.length, true); v.setUint32(o + 18, d.length, true); v.setUint16(o + 22, nm.length, true); };
    h.setUint32(0, 0x04034b50, true); put(h, 4); const z = new DataView(new ArrayBuffer(46)); z.setUint32(0, 0x02014b50, true); z.setUint16(4, 20, true); put(z, 6); z.setUint32(42, off, true);
    out.push(h.buffer, nm, d); cd.push(z.buffer, nm); off += 30 + nm.length + d.length;
  }
  const n = cd.reduce((a, x) => a + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, n, true); e.setUint32(16, off, true);
  return new Blob([...out, ...cd, e.buffer], { type: 'application/zip' });
}
const down = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };

// ------------------------------------------------------------ панель
export function cncPanel(box0, { model, res, cfg, sides, partUrl, setKerf, no = 0 }) {
  let c = load(), cur = 0, C = null, jobs = [], tab = 'path';
  const sheets = res.flatMap(r => r.bins.map((b, i) => ({ r, b, i }))).filter(s => s.b.used.length), date = new Date().toLocaleDateString('ru-RU');
  const base = latin(model.order || model.name || 'raskroy');
  const info = k => { const s = sheets[k]; return { file: `${base}_${String(k + 1).padStart(2, '0')}_${latin(s.r.k).slice(0, 18)}_${s.i + 1}`, latin: `${base} ${latin(s.r.k)} ${s.i + 1}`.toUpperCase(), num: k + 1, date, sheet: `Лист ${k + 1}`, order: model.order || '', name: model.name || '', url: partUrl, sides }; };
  // «Учитывать в БАЗИС-ЧПУ» снято в Базисе: деталь на карте раскроя есть, а в программе станка её нет. Номера листов — как на картах.
  const offs = sheets.map(s => s.b.used.filter(u => u.p.no & no)), binOf = k => offs[k].length ? { ...sheets[k].b, used: sheets[k].b.used.filter(u => !(u.p.no & no)) } : sheets[k].b;
  const offMsg = k => offs[k].length ? `По свойствам Базиса не входят в ЧПУ (на листе останутся невырезанными): ${offs[k].map(u => '№' + (u.p.n ?? '')).join(', ')}` : '';
  const job = k => jobs[k] || (jobs[k] = sheetJob(binOf(k), sheets[k].b.L, sheets[k].b.W, cfg, c, C));
  const n = (k, t, u = '', st = 'any') => `<label>${t} <input type="number" step="${st}" data-c="${k}" value="${c[k]}">${u ? ' ' + u : ''}</label>`, ck = (k, t) => `<label class="chk"><input type="checkbox" data-c="${k}"${c[k] ? ' checked' : ''}> ${t}</label>`;
  const sl = (k, a) => `<select data-c="${k}">${a.map(([v, t]) => `<option value="${v}"${String(c[k]) === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`, ta = (k, t, r) => `<label class="cta">${t}<textarea data-c="${k}" rows="${r}" spellcheck="false">${esc(c[k])}</textarea></label>`;
  function draw() {
    const open = [...box0.querySelectorAll('details[data-d]')].filter(d => d.open).map(d => d.dataset.d), D = (k, t, h) => `<details data-d="${k}"${open.includes(k) ? ' open' : ''}><summary>${t}</summary>${h}</details>`;
    box0.innerHTML = `<div class="row"><label>Станок (постпроцессор) <select data-c="post">${Object.entries(POSTS).map(([k, p]) => `<option value="${k}"${c.post === k ? ' selected' : ''}>${p.name}</option>`).join('')}<option value="own"${c.post === 'own' ? ' selected' : ''}>Свой</option></select></label>
        <label>Ноль Z ${sl('zero', [['top', 'верх листа'], ['table', 'стол станка']])}</label>
        <label>Ноль X, Y ${sl('org', [['bl', 'слева снизу'], ['tl', 'слева сверху'], ['br', 'справа снизу'], ['tr', 'справа сверху']])}</label>${ck('swap', 'Длина листа вдоль оси Y')}</div>
      <div class="row">${n('cT', 'Фреза контура: Т', '', 1)}${n('cD', 'Ø', 'мм')}${n('pass', 'Проходов', '', 1)}${n('cF', 'Подача', 'мм/мин')}${n('cS', 'Обороты')}</div>
      ${D('tools', 'Инструмент и режимы', `<div class="row"><label class="cwide">Свёрла (номер:диаметр) <input type="text" data-c="drills" value="${esc(c.drills)}"></label>${n('dS', 'Обороты сверла')}${n('dF', 'Подача сверла', 'мм/мин')}${n('minD', 'Не сверлить меньше Ø', 'мм')}</div>
        <div class="row">${n('gT', 'Фреза пазов: Т', '', 1)}${n('gD', 'Ø', 'мм')}${n('gF', 'Подача', 'мм/мин')}${n('gS', 'Обороты')}</div>
        <div class="row">${n('cP', 'Врезание', 'мм/мин')}${n('ramp', 'Наклонное врезание', 'мм')}${n('over', 'Ниже листа', 'мм')}${n('safe', 'Безопасная высота', 'мм')}${n('clr', 'Переезды', 'мм')}</div>
        <div class="row"><label>Фрезерование ${sl('dir', [['climb', 'попутное'], ['conv', 'встречное']])}</label>${n('tabs', 'Перемычек на деталь', '', 1)}${n('tabW', 'длина', 'мм')}${n('tabH', 'высота', 'мм')}${n('skin', 'Подложка (чистовой проход в конце)', 'мм')}</div>
        <div class="row">${ck('holes', 'Присадка (отверстия в пласти)')}${ck('grv', 'Пазы и четверти')}</div>`)}
      ${D('post', 'Шаблон программы', `<div class="row"><label>Расширение <input type="text" data-c="ext" value="${esc(c.ext)}" style="width:70px"></label>${n('dec', 'Знаков после точки', '', 1)}${ck('nn', 'Номера строк N')}${ck('split', 'Отдельный файл на каждый инструмент')}</div>
        <div class="ctas">${ta('head', 'Начало', 7)}${ta('tool', 'Смена инструмента', 7)}${ta('foot', 'Конец', 7)}</div><p class="muted">Подстановки: {name} {num} {t} {d} {s} {safe} {L} {W} {H} {date}</p>`)}
      ${D('lab', 'Этикетки', `<div class="row"><label>Размер ${sl('lab', Object.keys(LABS).map(k => [k, k.replace('x', ' × ') + ' мм']))}</label>${ck('lName', 'Название')}${ck('lSize', 'Размер')}${ck('lMat', 'Материал')}${ck('lOrd', 'Заказ и блок')}${ck('lEdge', 'Кромка')}${partUrl ? ck('lQr', 'QR детали') : ''}</div>
        <div class="ctas">${ta('lHead', 'Программа наклейки: начало', 4)}${ta('lOne', 'На каждую этикетку', 4)}${ta('lFoot', 'Конец', 4)}</div><p class="muted">Подстановки: {i} номер, {x} {y} центр этикетки, {a} угол, {n} номер детали, {file} файл картинки. Команду аппликатора (сейчас M98 P9001) возьмите из руководства станка.</p>`)}
      <div class="row cgo"><button class="primary" data-x="all">⬇ Всё для станка (ZIP)</button><button data-x="one">⬇ G-код листа</button><button data-x="labs">🖨 Этикетки на печать</button><button data-x="reset">Сбросить</button></div>
      <div class="cprev"></div>`;
    show();
  }
  function show() {
    const el = box0.querySelector('.cprev'); if (!el) return; if (!sheets.length) { el.innerHTML = '<p class="muted">Нет листов.</p>'; return; }
    cur = Math.min(cur, sheets.length - 1); let J; try { J = job(cur); } catch (e) { el.innerHTML = `<p class="warn">${esc(e.message || e)}</p>`; return; }
    const s = sheets[cur], sp = labelSpots(J, c), [lw, lh] = LABS[c.lab] || LABS['58x40'], lost = sp.filter(x => !x.ok).length, warn = [...(offMsg(cur) ? [offMsg(cur)] : []), ...J.warn], none = !J.parts.length; if (J.edge) warn.push(`Отверстия в торцах (${J.edge} шт.) — на присадочном станке`); if (lost) warn.push(`Этикетка больше детали: ${lost} шт.`);
    const COL = ['#2563eb', '#16a34a', '#9333ea', '#0891b2', '#ca8a04', '#db2777'];
    const pic = () => `<svg viewBox="-20 -20 ${J.SL + 40} ${J.SW + 40}" class="cnsv"><g transform="matrix(1 0 0 -1 0 ${J.SW})"><rect width="${J.SL}" height="${J.SW}" class="cs"/>${J.parts.map(p => `<path class="cp" d="M${p.outer.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L')}Z"/>`).join('')}
      ${J.tools.map((t, i) => t.moves.map(m => m.kind === 'drill' ? `<circle cx="${m.pts[0][0].toFixed(1)}" cy="${m.pts[0][1].toFixed(1)}" r="${Math.max(5, m.r)}" fill="${COL[i % 6]}"/>` : `<path fill="none" stroke="${m.cut ? '#ea580c' : '#dc2626'}" stroke-width="${t.d}" stroke-opacity=".55" d="M${m.pts.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L')}"/>`).join('')).join('')}
      ${sp.map(l => `<rect class="cl${l.ok ? '' : ' no'}" x="${l.x - lw / 2}" y="${l.y - lh / 2}" width="${lw}" height="${lh}" transform="rotate(${l.a0} ${l.x} ${l.y})"/>`).join('')}</g>
      ${J.parts.map(p => { const b = box(p.outer); return `<text x="${b[0] + 14}" y="${J.SW - b[3] + 44}" font-size="36">№${esc(p.p.n ?? '')}${p.flip ? ' ⟲' : ''}</text>`; }).join('')}</svg>`;
    el.innerHTML = `<div class="row"><label>Лист <select data-x="sheet">${sheets.map((x, i) => `<option value="${i}"${i === cur ? ' selected' : ''}>${i + 1}. ${esc(x.r.k)} — ${x.i + 1}</option>`).join('')}</select></label>
      <span class="cseg"><button data-t="path"${tab === 'path' ? ' class="on"' : ''}>Путь фрезы</button><button data-t="sim"${tab === 'sim' ? ' class="on"' : ''}>▶ Симуляция</button><button data-t="code"${tab === 'code' ? ' class="on"' : ''}>G-код</button><button data-t="lab"${tab === 'lab' ? ' class="on"' : ''}>Программа этикеток</button></span>
      <span class="muted">${J.tools.length} инстр. · путь ${fmtL(Math.round(J.len / 100) / 10)} м · примерно ${Math.max(1, Math.round(J.min))} мин</span></div>
      ${none ? '<p class="warn">На этом листе нет деталей для ЧПУ — программы не будет.</p>' : tab === 'sim' ? '<div class="simbox"></div>' : tab === 'path' ? pic() + `<p class="muted">Оранжевое — контуры, красное — пазы, точки — отверстия, рамки — этикетки. ⟲ — деталь лежит обратной стороной вверх: её обработка с той стороны. У материала с одним лицом проверьте такие детали.</p>`
        : `<textarea class="ccode" readonly rows="16" spellcheck="false">${esc(tab === 'code' ? gcode(J, c, info(cur)).map(f => (c.split ? `; ===== ${f.name}\r\n` : '') + f.text).join('\r\n') : labProg(cur))}</textarea>`}
      ${warn.length ? `<div class="cwarn"><b>Обратите внимание</b><ul>${warn.slice(0, 30).map(w => `<li>${esc(w)}</li>`).join('')}${warn.length > 30 ? `<li>и ещё ${warn.length - 30}</li>` : ''}</ul>${cfg.kerf < c.cD ? `<button data-x="kerf">Поставить пропил ${fmtL(c.cD)} мм</button>` : ''}</div>` : ''}
      <p class="muted">Перед первым запуском проверьте программу в симуляторе станка и «по воздуху».</p>`;
    if (tab === 'sim' && !none) cncSim(el.querySelector('.simbox'), { files: gcode(J, c, info(cur)), J, c });
  }
  const lfile = (k, i) => `L${String(k + 1).padStart(2, '0')}_${String(i).padStart(3, '0')}.png`, f2 = v => (Math.round(v * 100) / 100).toFixed(2);
  function labProg(k) { const J = job(k), I = info(k), v = { name: I.latin, num: k + 1 }; return [...fill(c.lHead, v), ...labelSpots(J, c).filter(x => x.ok).flatMap(l => fill(c.lOne, { ...v, i: l.i, x: f2(l.mx), y: f2(l.my), a: l.a, n: latin(l.p.p.n ?? ''), file: lfile(k, l.i) })), ...fill(c.lFoot, v)].join('\r\n') + '\r\n'; }
  async function all(btn) {
    const files = [], q = v => `"${String(v ?? '').replace(/"/g, '""')}"`, csv = [['Лист', 'Материал', 'Этикетка', 'X', 'Y', 'Угол', '№ детали', 'Название', 'Длина', 'Ширина', 'Толщина', 'Файл', 'Помещается'].map(q).join(';')], rep = [`${model.name || ''} ${model.order || ''}`.trim(), date, `Постпроцессор: ${c.post === 'own' ? 'свой' : POSTS[c.post].name}`, ''];
    for (let k = 0; k < sheets.length; k++) {
      btn.textContent = `Готовлю ${k + 1} из ${sheets.length}…`; await new Promise(r => setTimeout(r));
      const J = job(k), I = info(k); if (offMsg(k)) rep.push(`Лист ${k + 1}: ${offMsg(k)}`); if (!J.parts.length) { rep.push(`Лист ${k + 1}: программы нет`, ''); continue; }
      for (const f of gcode(J, c, I)) files.push({ name: 'Программы/' + f.name, text: f.text }); files.push({ name: `Этикетки/${I.file}_labels.${c.ext}`, text: labProg(k) });
      rep.push(`Лист ${k + 1}: ${sheets[k].r.k}, ${J.SL}×${J.SW}×${J.T}, деталей ${J.parts.length}`, ...J.tools.map(t => `  T${t.t} — ${t.title}, проходов ${t.moves.length}`), ...J.warn.map(w => '  ! ' + w), J.edge ? `  ! Отверстия в торцах: ${J.edge} шт. — на присадочном станке` : '', '');
      for (const l of labelSpots(J, c)) { const P = l.p.p; csv.push([k + 1, sheets[k].r.k, l.i, f2(l.mx).replace('.', ','), f2(l.my).replace('.', ','), l.a, P.n, String(P.name || P.label || '').split(/\r?\n/)[0], fmtL(P.L), fmtL(P.W), fmtL(P.t), lfile(k, l.i), l.ok ? 'да' : 'нет'].map(q).join(';'));
        files.push({ name: 'Этикетки/' + lfile(k, l.i), data: Uint8Array.from(atob(labelCanvas(l.p, c, I, l.i).toDataURL('image/png').split(',')[1]), x => x.charCodeAt(0)) }); }
    }
    files.push({ name: 'Этикетки/Этикетки.csv', text: '\ufeff' + csv.join('\r\n') }, { name: 'Отчёт.txt', text: '\ufeff' + rep.filter((x, i, a) => x || a[i - 1]).join('\r\n') });
    down(zip(files), `${model.name || 'Раскрой'} — ЧПУ.zip`);
  }
  async function labs() {                              // печать: одна этикетка — одна страница, порядок как в программе
    const [w, h] = LABS[c.lab] || LABS['58x40'], fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:10px;height:10px;border:0;opacity:0'; document.body.append(fr);
    const im = sheets.flatMap((s, k) => labelSpots(job(k), c).map(l => labelCanvas(l.p, c, info(k), l.i).toDataURL('image/png'))), d = fr.contentDocument;
    d.open(); d.write(`<!DOCTYPE html><title>Этикетки</title><style>@page{size:${w}mm ${h}mm;margin:0}body{margin:0}img{display:block;width:${w}mm;height:${h}mm;break-after:page}img:last-child{break-after:auto}</style>${im.map(u => `<img src="${u}">`).join('')}`); d.close();
    await Promise.all([...d.images].map(i => i.decode().catch(() => {}))); fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 60000);
  }
  box0.onchange = e => {
    e.stopPropagation(); const t = e.target, k = t.dataset.c; if (t.dataset.x === 'sheet') { cur = +t.value; return show(); } if (!k) return;
    if (k === 'post') { if (t.value !== 'own') c = { ...c, ...POSTS[t.value] }; c.post = t.value; }
    else if (t.type === 'checkbox') c[k] = t.checked; else if (TXT.has(k)) c[k] = t.value; else { const v = parseFloat(String(t.value).replace(',', '.')); c[k] = isFinite(v) && v >= 0 ? v : DEF[k]; }
    if (['head', 'tool', 'foot', 'ext', 'split'].includes(k)) c.post = 'own';
    c.pass = Math.max(1, Math.min(20, Math.round(c.pass))); c.tabs = Math.min(20, Math.round(c.tabs)); c.dec = Math.min(5, Math.round(c.dec)); c.cD = Math.max(0.5, c.cD); c.gD = Math.max(0.5, c.gD); c.cF = c.cF || DEF.cF; c.cP = c.cP || DEF.cP; c.gF = c.gF || DEF.gF; c.dF = c.dF || DEF.dF;
    save(c); jobs = []; draw();
  };
  box0.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset.x;
    if (b.dataset.t) { tab = b.dataset.t; return show(); }
    if (x === 'kerf') return setKerf(c.cD);
    if (x === 'reset') { c = { ...DEF }; save(c); jobs = []; return draw(); }
    if ((x === 'one' || x === 'all') && cfg.kerf < c.cD && !confirm(`Пропил ${fmtL(cfg.kerf)} мм меньше фрезы ${fmtL(c.cD)} мм: фреза срежет края соседних деталей. Всё равно скачать?`)) return;
    if (x === 'one' && !job(cur).parts.length) return;
    if (x === 'one') { const F = gcode(job(cur), c, info(cur)); return F.length === 1 ? down(new Blob([F[0].text], { type: 'text/plain' }), F[0].name) : down(zip(F), info(cur).file + '.zip'); }
    if (x === 'all' || x === 'labs') { const t0 = b.textContent; b.disabled = true; try { await (x === 'all' ? all(b) : labs()); } catch (er) { console.warn('cnc', er); box0.querySelector('.cprev').insertAdjacentHTML('afterbegin', `<p class="warn">Не получилось: ${esc(er.message || er)}</p>`); } b.disabled = false; b.textContent = t0; }
  };
  box0.innerHTML = '<p class="muted">Считаю…</p>';
  clipper().then(m => { C = m; }).catch(() => {}).then(() => { if (box0.isConnected) draw(); });
}
