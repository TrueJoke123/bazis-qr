// Вкладка «Раскрой» (п.4): раскладка деталей модели по листам материала.
// Детали — прямоугольниками по размеру из Базиса (длина × ширина; фигурные — по габариту),
// группы — по материалу и толщине. Алгоритм MaxRects (лучшее совпадение по короткой стороне),
// между деталями — ширина пропила, по краю листа — обрезка. Печать — A4 альбомная (можно сохранить в PDF).
import { esc, fmtL, edgesOf, buildLoops, inPoly } from './model.js';
import { initAnnotations } from './annotate.js';
import { initSheetZoom } from './sheetzoom.js';
import { initSheetNav } from './sheetnav.js';
import { isCurved, hasGrain } from './drawing.js';
import { cutSections } from './sections.js';
import { isRoom, logoHtml, qrSvg } from './sheets.js';
import { placer } from './cnc.js';
import { CT, CTN } from './assembly.js';
import { loadPlan, storePlan, isPlain, coreOf, resized, clash, spot, pack, unpack } from './cutplan.js';
import { initCutEdit } from './cutedit.js';

const DEF = { L: 2800, W: 2070, kerf: 4, trim: 10, rot: true, off: [], size: {}, mrot: {}, prot: {}, dir: 'both', sdir: {}, vis: {} };
// Вид карт кроя
const VIS = { fill: 'mat', color: '#dbeafe', mc: {}, line: '#333333', lw: 2.5, ld: '', text: '#111111', scr: 'diag', scrC: '#c7c7c7', scrB: '#ffffff', off: 'back', offC: '#86b892', offB: '#f1faf3', edge: 'stripe', edgeC: '#c4101f', edgeW: 1, en: 'name', qr: 'yes', tex: 'set' };
const HATCH = [['diag', 'Косая ╱'], ['back', 'Косая ╲'], ['cross', 'Сетка'], ['hor', 'Горизонтальная'], ['ver', 'Вертикальная'], ['dots', 'Точки'], ['none', 'Без штриховки']];
const hatch = (id, type, col, bg) => { const l = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="6"/>`;
  return `<pattern id="${id}" width="40" height="40" patternUnits="userSpaceOnUse"${/diag|cross/.test(type) ? ' patternTransform="rotate(45)"' : type === 'back' ? ' patternTransform="rotate(-45)"' : ''}><rect width="40" height="40" fill="${bg}"/>${type === 'none' ? '' : type === 'dots' ? `<circle cx="20" cy="20" r="5" fill="${col}"/>` : type === 'hor' ? l(0, 20, 40, 20) : l(20, 0, 20, 40) + (type === 'cross' ? l(0, 20, 40, 20) : '')}</pattern>`; };
const load = () => { let c; try { c = { ...DEF, ...(JSON.parse(localStorage.getItem('bqr-cut')) || {}) }; } catch { c = { ...DEF }; } c.mrot = { ...(c.mrot || {}) }; c.prot = { ...(c.prot || {}) }; c.sdir = { ...(c.sdir || {}) }; c.vis = { ...VIS, ...(c.vis || {}) }; c.vis.mc = { ...(c.vis.mc || {}) }; c.size = { ...(c.size || {}) }; c.off = [...(c.off || [])]; return c; };
const save = c => { try { localStorage.setItem('bqr-cut', JSON.stringify(c)); } catch { /* приватный режим */ } };
const num = (v, a, b, d) => { v = +v; return isFinite(v) && v >= a && v <= b ? v : d; };
const f1 = v => (Math.round(v * 10) / 10).toLocaleString('ru-RU');
const f2 = v => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COLORS = ['#dbeafe', '#fde68a', '#bbf7d0', '#fecdd3', '#e9d5ff', '#fed7aa', '#a5f3fc', '#d9f99d'];

// Один лист: свободные прямоугольники MaxRects.
function newBin(w, h) { return { w, h, free: [{ x: 0, y: 0, w, h }], used: [] }; }
// mode 'bl' — ряды сверху вниз, слева направо; 'ss' — плотнее по короткой стороне.
// os — разрешённые положения детали: [[w, h, повёрнута?], ...]
function findPos(bin, os, mode = 'bl') {
  let best = null;
  for (const f of bin.free) {
    for (const [ww, hh, r] of os) {
      if (ww > f.w + 1e-6 || hh > f.h + 1e-6) continue;
      let a, b;
      if (mode === 'bl') { a = f.y + hh + (r ? 0.5 : 0); b = f.x; }
      else { a = Math.min(f.w - ww, f.h - hh) + (r ? 0.5 : 0); b = Math.max(f.w - ww, f.h - hh); }
      if (!best || a < best.a - 1e-6 || (Math.abs(a - best.a) <= 1e-6 && b < best.b)) best = { x: f.x, y: f.y, w: ww, h: hh, r, a, b };
    }
  }
  return best;
}
function place(bin, n) {
  const out = [];
  for (const f of bin.free) {
    if (n.x >= f.x + f.w || n.x + n.w <= f.x || n.y >= f.y + f.h || n.y + n.h <= f.y) { out.push(f); continue; }
    if (n.x > f.x) out.push({ x: f.x, y: f.y, w: n.x - f.x, h: f.h });
    if (n.x + n.w < f.x + f.w) out.push({ x: n.x + n.w, y: f.y, w: f.x + f.w - n.x - n.w, h: f.h });
    if (n.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: n.y - f.y });
    if (n.y + n.h < f.y + f.h) out.push({ x: f.x, y: n.y + n.h, w: f.w, h: f.y + f.h - n.y - n.h });
  }
  bin.free = out.filter((a, i) => a.w > 1 && a.h > 1 && !out.some((b, j) => j !== i && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h && (j < i || a.w !== b.w || a.h !== b.h || a.x !== b.x || a.y !== b.y)));
}
// Ключ детали для ручного поворота
export { edgeSides };
export const pidOf = p => `${p.n ?? ''}|${p.L}|${p.W}|${p.t}`;
// Положения детали: ручной поворот (cfg.prot) важнее общих настроек
// Направление текстуры: у листа она идёт вдоль длинной стороны, у детали 'L' — вдоль длины, 'W' — вдоль ширины.
// it.gr — задано пользователем (деталь ложится только так), it.g — вместе с направлением из Базиса.
const natGrain = p => hasGrain(p) ? ((p.grain === 1) === longXOf(p) ? 'L' : 'W') : '';
const needR = (it, L, W) => it.gr ? (it.gr === 'W') !== (L < W) : null;
const orients = (it, cfg, k, SL, SW) => {
  const g = needR(it, SL, SW); if (g !== null) return [g ? [it.W + k, it.L + k, true] : [it.L + k, it.W + k, false]];
  const w = it.L + k, h = it.W + k, f = cfg.prot && cfg.prot[it.pid || pidOf(it.p)];
  if (f === true) return [[h, w, true]];
  if (f === false) return [[w, h, false]];
  return cfg.rot ? [[w, h, false], [h, w, true]] : [[w, h, false]];
};
// Раскладка группы деталей: [{ p, L, W }] → листы. Не влезающие в лист — отдельным списком.
// cfg.dir: 'both' — вдоль + поперёк (свободная раскладка), 'along' — полосами вдоль длины листа,
// 'across' — полосами поперёк (как пилят на форматке: сначала длинные резы, потом короткие).
export function nest(items, cfg, SL, SW) {
  if (cfg.dir === 'along') return strips(items, cfg, SL, SW, false);
  if (cfg.dir === 'across') return strips(items, cfg, SL, SW, true);
  const A = nest1(items, cfg, SL, SW, 'bl');
  if (!cfg.rot && !Object.keys(cfg.prot || {}).length) return A;
  const B = nest1(items, cfg, SL, SW, 'ss');
  return B.bins.length < A.bins.length ? B : A;
}
function nest1(items, cfg, SL, SW, mode) {
  const k = cfg.kerf, uw = SL - 2 * cfg.trim, uh = SW - 2 * cfg.trim;
  const bins = [], big = [];
  const list = items.slice().sort((a, b) => b.L * b.W - a.L * a.W || b.L - a.L);
  for (const it of list) {
    const fit = c => orients(it, c, k, SL, SW).filter(([w, h]) => w <= uw + k && h <= uh + k);
    let os = fit(cfg); if (!os.length) os = fit({ ...cfg, prot: {} });   // ручной поворот не влезает — как было
    if (!os.length) { big.push(it); continue; }
    let pos = null, bin = null;
    for (const b of bins) { pos = findPos(b, os, mode); if (pos) { bin = b; break; } }
    if (!pos) { bin = newBin(uw + k, uh + k); bins.push(bin); pos = findPos(bin, os, mode); }
    if (!pos) { big.push(it); continue; }
    bin.used.push({ ...it, x: pos.x, y: pos.y, w: pos.w - k, h: pos.h - k, r: pos.r });
    place(bin, pos);
  }
  return { bins, big };
}
// Полосовая (гильотинная) раскладка: полосы во всю длину листа (along) или во всю ширину (across).
function strips(items, cfg, SL, SW, across) {
  const k = cfg.kerf, uw0 = SL - 2 * cfg.trim + k, uh0 = SW - 2 * cfg.trim + k;
  const UW = across ? uh0 : uw0, UH = across ? uw0 : uh0;          // в «полосовых» координатах: полоса идёт по X
  const bins = [], big = [];
  const prep = items.map(it => {
    // положения в координатах листа → в координатах полос; в полосе деталь лучше класть длинной стороной вдоль полосы
    const fit = c => orients(it, c, k, SL, SW).map(([w, h, r]) => across ? [h, w, r] : [w, h, r]).filter(([w, h]) => w <= UW + 1e-6 && h <= UH + 1e-6);
    let os = fit(cfg); if (!os.length) os = fit({ ...cfg, prot: {} });
    os.sort((a, b) => a[1] - b[1]);
    return { it, os };
  });
  prep.sort((a, b) => ((b.os[0] || [0, 0])[1] - (a.os[0] || [0, 0])[1]) || ((b.os[0] || [0])[0] - (a.os[0] || [0])[0]));
  for (const { it, os } of prep) {
    if (!os.length) { big.push(it); continue; }
    let done = false;
    // 1) в уже открытую полосу (наименьший остаток по высоте)
    let best = null;
    for (const b of bins) for (const st of b.st) for (const o of os) {
      if (o[1] <= st.h + 1e-6 && o[0] <= UW - st.x + 1e-6) { const sc = st.h - o[1]; if (!best || sc < best.sc) best = { b, st, o, sc }; }
    }
    if (best) { add(best.b, best.st, best.o); done = true; }
    // 2) новая полоса на листе, где осталось место
    if (!done) for (const b of bins) {
      const o = os.find(o => o[1] <= UH - b.y + 1e-6); if (!o) continue;
      const st = { y: b.y, h: o[1], x: 0 }; b.st.push(st); b.y += o[1]; add(b, st, o); done = true; break;
    }
    // 3) новый лист
    if (!done) { const b = { st: [], y: 0, used: [] }; bins.push(b); const o = os[0]; const st = { y: 0, h: o[1], x: 0 }; b.st.push(st); b.y = o[1]; add(b, st, o); }
    function add(b, st, o) {
      const [w, h, r] = o, x = st.x, y = st.y; st.x += w;
      const X = across ? y : x, Y = across ? x : y, Wd = across ? h : w, Hd = across ? w : h;
      b.used.push({ ...it, x: X, y: Y, w: Wd - k, h: Hd - k, r });
    }
  }
  return { bins, big };
}

// Направление кроя по листам (п.22): лист i материала k раскладывается своим способом.
// Листы заполняются по очереди: берём первый лист раскладки оставшихся деталей.
// flip: { 'материал|лист': 1 } — у листа длина и ширина поменяны местами.
function nestSeq(items, cfg, SL, SW, k, flip = {}) {
  const mark = (b, L, W, dir) => Object.assign(b, { L, W, dir });
  const own = [...Object.keys(cfg.sdir || {}), ...Object.keys(flip)].some(x => x.startsWith(k + '|'));
  const all = nest(items, cfg, SL, SW), big = all.big; if (!own) { all.bins.forEach(b => mark(b, SL, SW, cfg.dir)); return all; }
  const bigSet = new Set(big.map(i => i.id)); let rest = items.filter(i => !bigSet.has(i.id)); const bins = [];
  for (let i = 0; rest.length && i < 500; i++) {
    const sk = k + '|' + i, dir = cfg.sdir[sk] || cfg.dir; let [L, W] = flip[sk] ? [SW, SL] : [SL, SW];
    let r = nest(rest, { ...cfg, dir }, L, W); if (!r.bins.length && flip[sk]) { [L, W] = [SL, SW]; r = nest(rest, { ...cfg, dir }, L, W); }   // после поворота листа ничего не влезло
    if (!r.bins.length) break;
    const b = mark(r.bins[0], L, W, dir); bins.push(b);
    const got = new Set(b.used.map(u => u.id)); rest = rest.filter(x => !got.has(x.id));
  }
  return { bins, big: [...big, ...rest] };
}
// Фигурная деталь / с фрезеровкой (п.21)
function figOf(p) {
  if (p._cutFig !== undefined) return p._cutFig;
  let f = '';
  try { if (isCurved(p)) f = 'фиг.'; } catch { /* нет контура */ }
  if (!f) try { if (cutSections(p, 1).length) f = 'фрез.'; } catch { /* нет сетки */ }
  return (p._cutFig = f);
}
// Длина кромки детали, мм: длинные стороны — L, короткие — W
const edgeLen = u => edgeSides(u.p).reduce((a, sd) => a + (sd === 'b' || sd === 't' ? u.L : u.W), 0);
// Длина реза листа, м (п.25): периметры деталей, общие стороны соседних деталей — один рез
function cutLen(b, k) {
  let sum = 0;
  const R = b.used.map(u => ({ x0: u.x, y0: u.y, x1: u.x + u.w, y1: u.y + u.h }));
  for (const r of R) sum += 2 * (r.x1 - r.x0 + r.y1 - r.y0);
  const ov = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {
    const a = R[i], c = R[j], g = k + 0.6;
    if (Math.abs(c.x0 - a.x1) <= g || Math.abs(a.x0 - c.x1) <= g) sum -= ov(a.y0, a.y1, c.y0, c.y1);
    if (Math.abs(c.y0 - a.y1) <= g || Math.abs(a.y0 - c.y1) <= g) sum -= ov(a.x0, a.x1, c.x0, c.x1);
  }
  return sum / 1000;
}
// Деловые остатки листа (п.20): крупные свободные прямоугольники, не перекрывающиеся
function offcuts(b, SL, SW, cfg, min = 150) {
  const k = cfg.kerf, uw = SL - 2 * cfg.trim + k, uh = SW - 2 * cfg.trim + k;
  const bin = newBin(uw, uh);
  for (const u of b.used) place(bin, { x: u.x, y: u.y, w: u.w + k, h: u.h + k });
  const c = bin.free.map(f => ({ ...f, w: f.w - k, h: f.h - k })).filter(f => f.w >= min && f.h >= min).sort((a, d) => d.w * d.h - a.w * a.h);
  const out = [];
  for (const f of c) if (!out.some(o => f.x < o.x + o.w && o.x < f.x + f.w && f.y < o.y + o.h && o.y < f.y + f.h)) out.push(f);
  return out.slice(0, 6);
}

const longXOf = p => p._lx ?? (p.bb ? (p.bb.x1 - p.bb.x0) >= (p.bb.y1 - p.bb.y0) : true);
// Стороны с кромкой в осях детали: b/t — длинные (вдоль длины L), l/r — короткие
function edgeSides(p) {
  if (p._sides) return p._sides;   // свой список деталей (cutlist.js)
  let e = []; try { e = edgesOf(p); } catch { e = []; }
  const longX = longXOf(p);
  const out = new Set();
  for (const x of e) {
    const sd = x.side; if (!sd || !'btlr'.includes(sd)) continue;
    out.add(longX ? sd : { l: 't', r: 'b', b: 'l', t: 'r' }[sd]);
  }
  return [...out];
}
/* ---------- кромка: названия и коды К1, К2… ---------- */
// Название кромки по сторонам детали: { b, t, l, r } (длинные — b/t, короткие — l/r)
function edgeNames(p) {
  if (p._edges) return p._edges;
  if (p._en) return p._en;
  let e = []; try { e = edgesOf(p); } catch { e = []; }
  const longX = longXOf(p), out = {};
  for (const x of e) { const sd = x.side; if (!sd || !'btlr'.includes(sd)) continue; const q = longX ? sd : { l: 't', r: 'b', b: 'l', t: 'r' }[sd]; if (!out[q]) out[q] = edgeName(x); }
  return (p._en = out);
}
const edgeName = x => String(x.mat || '').replace(/\s+/g, ' ').trim() || (x.t > 0 ? `Кромка ${fmtL(x.t)} мм` : 'Кромка');
// Метры каждой кромки: сторона детали — её длина или ширина
const addEdges = (map, u) => { for (const [sd, n] of Object.entries(edgeNames(u.p))) map.set(n, (map.get(n) || 0) + (sd === 'b' || sd === 't' ? u.L : u.W)); return map; };
const edgeCell = (p, codes) => {
  const by = new Map(); for (const [sd, n] of Object.entries(edgeNames(p))) by.set(n, [...(by.get(n) || []), sd === 'b' || sd === 't' ? 'Д' : 'Ш']);
  return [...by].map(([n, l]) => `${l.sort().join(',')}${codes.size > 1 ? ` <b>${codes.get(n) || ''}</b>` : ''}`).join('; ');
};
const cutText = (s, n) => s.length <= n ? s : n < 6 ? '' : s.slice(0, n - 1).trimEnd() + '…';
// Точка внутри фигурной детали, подальше от краёв, — для номера
function heart(P) {
  const xs = P.map(q => q[0]), ys = P.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const gap = (x, y) => { let m = Infinity; P.forEach((a, i) => { const b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0; m = Math.min(m, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)); }); return m; };
  const c = [(x0 + x1) / 2, (y0 + y1) / 2], full = Math.min(x1 - x0, y1 - y0) / 2;
  if (inPoly(c[0], c[1], P) && gap(c[0], c[1]) > full * 0.45) return [...c, full];
  let best = [...c, 0];
  for (let i = 1; i < 14; i++) for (let j = 1; j < 14; j++) { const x = x0 + (x1 - x0) * i / 14, y = y0 + (y1 - y0) * j / 14; if (!inPoly(x, y, P)) continue; const g = gap(x, y); if (g > best[2]) best = [x, y, g]; }
  return best;
}
// Криволинейка: настоящий контур детали с вырезами на своём месте листа
function shapeOf(u, SW, trim) {
  const p = u.p; if (!p.outer || p.outer.length < 3 || figOf(p) !== 'фиг.') return null;
  const f = placer(u, SW, trim)(false), at = q => { const [x, y] = f(q[0], q[1]); return [x, SW - y]; };
  return { at, outer: p.outer.map(at), d: (p.loops || []).map(l => 'M' + l.pts.map(q => at(q).map(v => v.toFixed(1)).join(' ')).join('L') + 'Z').join('') };
}
const elemPts = e => { if (e[0] === 'L') return [[e[1], e[2]], [e[3], e[4]]]; const l = buildLoops([e]); return l.length ? l[0].pts : []; };
export function sheetSvg(bin, cfg, color, codes = new Map(), key = '', idx = 0) {
  const SL = bin.L, SW = bin.W, t = cfg.trim, fs = Math.max(34, Math.min(SL, SW) * 0.032), V = cfg.vis || VIS, dash = { dash: `${V.lw * 6} ${V.lw * 4}`, dot: `${V.lw * 1.2} ${V.lw * 2.4}` }[V.ld] || 'none';
  let s = `<svg class="cut-svg" data-k="${esc(key)}" data-i="${idx}" style="--cvl:${V.line};--cvw:${V.lw};--cvd:${dash};--cvt:${V.text};--cve:${V.edgeC}" viewBox="${-(fs * 1.4 + 10)} ${-(fs * 1.4 + 10)} ${SL + fs * 1.4 + 30} ${SW + fs * 1.4 + 30}" preserveAspectRatio="xMidYMid meet">
    <defs>${hatch('cutHatch', V.scr, V.scrC, V.scrB)}${hatch('cutOff', V.off, V.offC, V.offB)}</defs>
    <rect class="cut-sheet" x="0" y="0" width="${SL}" height="${SW}" fill="url(#cutHatch)"/>`;
  for (const o of bin.off || []) s += `<rect class="cut-offr" x="${t + o.x}" y="${t + o.y}" width="${o.w}" height="${o.h}" fill="url(#cutOff)"/>`;
  const bad = new Set(bin.bad || []);
  for (const u of bin.used) {
    const x = t + u.x, y = t + u.y, sz = `${fmtL(u.r ? u.W : u.L)}×${fmtL(u.r ? u.L : u.W)}`, sh = shapeOf(u, SW, t), side = edgeSides(u.p), names = edgeNames(u.p);
    const ew = Math.max(9, fs * 0.26) * (V.edgeW || 1);
    let cx = x + u.w / 2, cy = y + u.h / 2, f = Math.min(fs, u.h * 0.32, u.w / Math.max(4, sz.length) * 1.6);
    if (sh) { const h = heart(sh.outer); [cx, cy] = h; f = Math.min(f, Math.max(h[2] * 0.75, 12)); }
    else {                                             // номер и размер — в свободной середине, между названиями кромки
      const fe = V.en === 'none' ? 0 : Math.min(fs * 0.5, u.h * 0.2, u.w * 0.2), on = new Set([...side].map(d => (u.r ? { b: 'R', t: 'L', l: 'B', r: 'T' } : { b: 'B', t: 'T', l: 'L', r: 'R' })[d])), pad = d => on.has(d) && fe >= fs * 0.2 ? ew + fe * 1.1 : on.has(d) ? ew : 4;
      const l = pad('L'), r = pad('R'), tp = pad('T'), bt = pad('B'); cx = x + (l + u.w - r) / 2; cy = y + (tp + u.h - bt) / 2;
      f = Math.min(f, (u.h - tp - bt) * 0.5, (u.w - l - r) / Math.max(4, sz.length) * 2.1);
    }
    s += `<g data-pid="${esc(u.id)}" data-r="${u.r ? 1 : 0}"${bad.has(u) ? ' class="bad"' : ''}><rect${sh ? ' class="cut-gab"' : ''} x="${x}" y="${y}" width="${u.w}" height="${u.h}" fill="${sh ? 'url(#cutHatch)' : color}"/>`;
    if (sh) s += `<path class="cut-shape" d="${sh.d}" fill="${color}" fill-rule="evenodd"/>`;
    // кромка: красная полоса вдоль кромлённой стороны (Д — длинные, Ш — короткие); у криволинейных — по самому контуру
    const strip = d => V.edge === 'none' || V.edge === 'text' ? '' : V.edge === 'line' || V.edge === 'dash' ? `<path class="cut-edge" d="${d}" stroke-width="${ew * 0.7}"${V.edge === 'dash' ? ` stroke-dasharray="${ew * 2.4} ${ew * 1.4}"` : ''}/>` : `<path class="cut-edge" d="${d}" stroke-width="${ew}"/><path class="cut-edge2" d="${d}" stroke-width="${ew * 0.42}" stroke-dasharray="${ew * 1.6} ${ew * 1.6}"/>`;
    const o = ew / 2, X0 = x + o, X1 = x + u.w - o, Y0 = y + o, Y1 = y + u.h - o, turn = u.r ? { b: 'R', t: 'L', l: 'B', r: 'T' } : { b: 'B', t: 'T', l: 'L', r: 'R' };
    const fe = Math.min(fs * 0.5, u.h * 0.2, u.w * 0.2), text = (n, tx, ty, room, rot) => {        // название кромки у стороны; не помещается — код К1
      if (V.en === 'none' || fe < fs * 0.2 || !n) return '';
      const c = codes.get(n) || '', full = V.en === 'code' ? c : cutText(n, Math.floor(room / (fe * 0.5))) || c, word = full.length < Math.min(n.length, 7) ? c : full;
      return `<text class="cut-en" font-size="${fe.toFixed(0)}" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}"${rot ? ` transform="rotate(${rot} ${tx.toFixed(1)} ${ty.toFixed(1)})"` : ''}>${esc(word)}</text>`;
    };
    if (sh) {
      let el = []; try { el = edgesOf(u.p); } catch { el = []; }
      for (const e of el) {
        const P = elemPts(e.elem).map(sh.at); if (P.length < 2) continue;
        s += strip('M' + P.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L'));
        const m = P.length > 2 ? P[Math.floor(P.length / 2)] : [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2], d = Math.hypot(cx - m[0], cy - m[1]) || 1, len = P.reduce((a, q, i) => i ? a + Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) : 0, 0);
        if (len > fe * 4 && d > fe * 2) { const flat = P.length === 2 && Math.abs(P[0][1] - P[1][1]) < 1, k = fe * (flat ? 0.9 : 1.3) + ew; s += text(edgeName(e), m[0] + (cx - m[0]) / d * k, flat ? m[1] + (cy > m[1] ? ew + fe * 0.85 : -ew - fe * 0.25) : m[1] + (cy - m[1]) / d * k + fe * 0.35, flat ? len - 2 * ew : fe * 2.5, 0); }
      }
    } else for (const sd of side) {
      const q = turn[sd], n = names[sd];
      s += strip(q === 'B' ? `M${X0} ${Y1}H${X1}` : q === 'T' ? `M${X0} ${Y0}H${X1}` : q === 'L' ? `M${X0} ${Y0}V${Y1}` : `M${X1} ${Y0}V${Y1}`);
      if (V.edge === 'text') { const z = Math.min(fs * 0.7, u.h * 0.2, u.w * 0.2);   // буквой «К» у кромлёной стороны
        if (V.en === 'none') s += `<text class="cut-edget" font-size="${z.toFixed(0)}" x="${q === 'L' ? x + z * 0.6 : q === 'R' ? x + u.w - z * 0.6 : x + u.w / 2}" y="${q === 'T' ? y + z * 0.95 : q === 'B' ? y + u.h - z * 0.2 : y + u.h / 2 + z * 0.35}">К</text>`; }
      const hor = q === 'B' || q === 'T', g = V.edge === 'none' || V.edge === 'text' ? fe * 0.2 : ew;
      s += hor ? text(n, x + u.w / 2, q === 'T' ? y + g + fe * 0.82 : y + u.h - g - fe * 0.2, u.w - 2 * (ew + fe), 0)
        : text(n, q === 'L' ? x + g + fe * 0.82 : x + u.w - g - fe * 0.82, y + u.h / 2, u.h - 2 * (ew + fe), q === 'L' ? -90 : 90);
    }
    const num = `№${esc(u.p.n ?? '')}${u.p._was ? '*' : ''}`;
    if (f >= 10) s += `<text x="${cx}" y="${cy - f * 0.15}" font-size="${f.toFixed(0)}">${num}</text><text x="${cx}" y="${cy + f * 0.95}" font-size="${(f * 0.8).toFixed(0)}">${sz}</text>`;
    const gd = V.tex === 'no' ? '' : u.gr || (V.tex === 'all' ? u.g : '');     // стрелка вдоль текстуры — в нижнем левом углу
    if (gd) {
      const hor = (gd === 'L') !== !!u.r, A = Math.min(fs * 2, (hor ? u.w : u.h) * 0.3), a = Math.min(A * 0.3, fs * 0.42, (hor ? u.h : u.w) * 0.24), m = ew + Math.min(fe * 1.1, u.h * 0.12, u.w * 0.12) + 3;
      const ax = sh ? cx - (hor ? A / 2 : 0) : x + m + (hor ? 0 : a / 2), ay = sh ? cy + f * 1.2 + a / 2 : hor ? y + u.h - m - a / 2 : y + u.h - m - A;
      if (A >= 10) s += `<path class="cut-tex" transform="translate(${ax.toFixed(1)} ${ay.toFixed(1)})${hor ? '' : ' rotate(90)'}" stroke-width="${(a * 0.2).toFixed(1)}" d="M0 0L${a.toFixed(1)} ${(-a / 2).toFixed(1)}V${(a / 2).toFixed(1)}ZM${A.toFixed(1)} 0l${(-a).toFixed(1)} ${(-a / 2).toFixed(1)}v${a.toFixed(1)}ZM${(a * 0.8).toFixed(1)} 0H${(A - a * 0.8).toFixed(1)}"/>`;
    }
    const fg = sh ? '' : figOf(u.p);
    if (fg) s += `<rect class="cut-fig" x="${x + ew}" y="${y + ew}" width="${Math.max(0, u.w - 2 * ew)}" height="${Math.max(0, u.h - 2 * ew)}" stroke-width="${ew * 0.8}" stroke-dasharray="${ew * 4} ${ew * 2.5}"/>` +
      (f >= 10 ? `<text class="cut-figt" x="${x + u.w - ew * 2.2}" y="${y + ew * 2 + f * 0.75}" font-size="${(f * 0.75).toFixed(0)}" text-anchor="end">${fg}</text>` : '');
    s += '</g>';
  }
  for (const o of bin.off || []) {
    const fz = Math.min(fs * 0.8, o.h * 0.3, o.w / 9);
    if (fz >= 10) s += `<text class="cut-offt" x="${t + o.x + o.w / 2}" y="${t + o.y + o.h / 2 + fz * 0.35}" font-size="${fz.toFixed(0)}">остаток ${fmtL(o.w)}×${fmtL(o.h)}</text>`;
  }
  return s + `<text class="cut-dim" x="${SL / 2}" y="${-fs * 0.35}" font-size="${fs}">${SL}</text><text class="cut-dim" x="${-fs * 0.35}" y="${SW / 2}" font-size="${fs}" transform="rotate(-90 ${-fs * 0.35} ${SW / 2})">${SW}</text></svg>`;
}

function visHtml(v) {
  const sel = (k, a) => `<select data-v="${k}">${a.map(([x, n]) => `<option value="${x}"${String(v[k]) === x ? ' selected' : ''}>${n}</option>`).join('')}</select>`, col = k => `<input type="color" data-v="${k}" value="${v[k]}">`;
  return `<div class="row"><label>Заливка деталей ${sel('fill', [['mat', 'по материалам'], ['one', 'одним цветом'], ['none', 'без заливки']])}</label>${v.fill === 'one' ? `<label>Цвет ${col('color')}</label>` : ''}
      <label>Линии ${col('line')}</label><label>Толщина ${sel('lw', [['1.5', 'тонкая'], ['2.5', 'обычная'], ['5', 'толстая'], ['9', 'очень толстая']])}</label><label>Тип ${sel('ld', [['', 'сплошная'], ['dash', 'штриховая'], ['dot', 'точечная']])}</label><label>Текст ${col('text')}</label></div>
    <div class="row"><label>Остатки ${sel('off', HATCH)}</label><label>штрих ${col('offC')}</label><label>фон ${col('offB')}</label></div>
    <div class="row"><label>Обрезки ${sel('scr', HATCH)}</label><label>штрих ${col('scrC')}</label><label>фон ${col('scrB')}</label></div>
    <div class="row"><label>Кромка на деталях ${sel('edge', [['stripe', 'полоса с пунктиром'], ['line', 'сплошная линия'], ['dash', 'штриховая линия'], ['text', 'буква «К»'], ['none', 'не показывать']])}</label><label>цвет ${col('edgeC')}</label><label>ширина ${sel('edgeW', [['0.6', 'узкая'], ['1', 'обычная'], ['1.6', 'широкая']])}</label>
      <label>название кромки ${sel('en', [['name', 'на детали'], ['code', 'коротко: К1, К2'], ['none', 'только в списке']])}</label><label>Стрелки текстуры ${sel('tex', [['set', 'где изменена'], ['all', 'на всех деталях'], ['no', 'не показывать']])}</label><label>QR-коды ${sel('qr', [['yes', 'показывать'], ['no', 'не показывать']])}</label>
      <button data-vr>Вернуть обычный вид</button></div>`;
}
const opened = new Set();                              // раскрытые панели — чтобы перерисовка их не закрывала
const HIST = new Map(), DIRTY = new Set();             // «Отменить» и несохранённое — по моделям, пока страница открыта
const r2 = v => Math.round(v * 100) / 100;
const CONT = () => { try { return { au: '', ctk: 'tel', ctv: '', ctk2: 'wa', ctv2: '', ctk3: 'tg', ctv3: '', ...(JSON.parse(localStorage.getItem('bqr-asm')) || {}) }; } catch { return { au: '', ctk: 'tel', ctk2: 'wa', ctk3: 'tg' }; } };
const DIRS = [['both', 'Вдоль + поперёк'], ['along', 'Вдоль'], ['across', 'Поперёк']], dName = d => (DIRS.find(x => x[0] === d) || DIRS[0])[1].toLowerCase();
const chunk = (l, k) => { const o = []; for (let i = 0; i < l.length; i += k) o.push(l.slice(i, i + k)); return o; };
const numCmp = (a, b) => String(a.p.n ?? '').localeCompare(String(b.p.n ?? ''), 'ru', { numeric: true });

export function renderCutting(root, model, meta = {}) {
  const pkey = 'bqr-cut-plan:' + (model.id === 'cutlist' ? 'cutlist' : model.supaId || model.supaShare || model.id || model.name || '');
  const only = meta.only, say = meta.toast || (m => console.info(m));
  const plan = loadPlan(pkey, meta.state), cfg = { ...load() };
  if (plan.c) for (const [k, v] of Object.entries(plan.c)) if (v !== undefined) cfg[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : Array.isArray(v) ? [...v] : v;
  const parts = (model.own || []).filter(p => p.k === 'p' && (p._list || !isRoom(p)) && p.L > 0 && p.W > 0 && p.t > 0);
  const groups = new Map(), byId = new Map(), ix = new Map(), seen = new Map();
  parts.forEach((p0, i) => {
    const key = `${p0.mat || 'Без материала'} · ${fmtL(p0.t)} мм`, pid = pidOf(p0), c = seen.get(pid) || 0; seen.set(pid, c + 1);
    const id = c ? pid + '#' + c : pid, z = plan.size[id], p = z ? resized(p0, z[0], z[1]) : p0, it = { p, p0, id, pid, k: key, L: p.L, W: p.W, gr: /^[LW]$/.test(plan.grain[id]) ? plan.grain[id] : '' }; it.g = it.gr || natGrain(p);   // длина — вдоль текстуры, как в Базисе
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(it); byId.set(id, it); ix.set(id, i);
  });
  const keys = [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length);
  const rotOf = k => (cfg.mrot && k in cfg.mrot) ? !!cfg.mrot[k] : !!cfg.rot;
  const sizeOf = k => { const s = cfg.size[k]; return s && s.L > 0 && s.W > 0 ? s : { L: cfg.L, W: cfg.W }; };
  const area = b => [b.L - 2 * cfg.trim, b.W - 2 * cfg.trim];
  const date = new Date().toLocaleDateString('ru-RU');
  // Ручная раскладка материала: листы и буфер из плана; детали, которых в плане нет (модель изменилась), — на новые листы
  const manual = (k, s) => {
    const m = plan.m[k], left = new Map(groups.get(k).map(it => [it.id, it])), take = id => { const it = left.get(id); left.delete(id); return it; };
    const bins = m.b.map(b => ({ L: b.L, W: b.W, dir: b.d || cfg.dir, used: b.u.map(([id, x, y, r]) => { const it = take(id); return it && { ...it, x, y, r: !!r, w: r ? it.W : it.L, h: r ? it.L : it.W }; }).filter(Boolean) }));
    const buf = m.f.map(take).filter(Boolean), more = left.size ? nest([...left.values()], { ...cfg, rot: rotOf(k) }, s.L, s.W) : { bins: [], big: [] };
    for (const b of more.bins) bins.push({ L: s.L, W: s.W, dir: cfg.dir, used: b.used });
    for (const b of bins) b.bad = clash(b, ...area(b), cfg.kerf);
    return { bins, big: more.big, buf, man: true };
  };
  const build = (k, gi) => {
    const s = sizeOf(k), r = plan.m[k] ? manual(k, s) : { buf: [], man: false, ...nestSeq(groups.get(k), { ...cfg, rot: rotOf(k) }, s.L, s.W, k, plan.flip) };
    for (const b of r.bins) { b.off = offcuts(b, b.L, b.W, cfg); b.edge = b.used.reduce((a, u) => a + edgeLen(u), 0) / 1000; b.cut = cutLen(b, cfg.kerf); }
    return { k, s, rot: rotOf(k), color: cfg.vis.fill === 'none' ? '#ffffff' : cfg.vis.fill === 'one' ? cfg.vis.color : cfg.vis.mc[k] || COLORS[gi % COLORS.length], ...r };
  };
  const res = keys.filter(k => !cfg.off.includes(k)).map(build), resOf = k => res.find(r => r.k === k);
  // Коды кромок: К1 — самая длинная
  const edges = new Map(); for (const r of res) { for (const b of r.bins) for (const u of b.used) addEdges(edges, u); for (const it of [...r.buf, ...r.big]) addEdges(edges, it); }
  const eList = [...edges].sort((a, b) => b[1] - a[1]), codes = new Map(eList.map(([n], i) => [n, 'К' + (i + 1)]));

  // ---------- шапка, низ листа, QR ----------
  const C = CONT(), cts = CTN.map(n => [CT[C['ctk' + n]] || CT.tel, String(C['ctv' + n] || '').trim()]).filter(c => c[1]), auth = String(C.au || '').trim();
  const flen = auth.length + cts.reduce((a, c) => a + c[1].length + 5, 0), flc = flen > 125 ? ' s2' : flen > 90 ? ' s1' : '';
  const foot = n => { const x = `<div class="sc-foot">${n} / ${total}</div>`; return auth || cts.length ? `<div class="sc-fl${flc}">${x}${auth ? `<span class="sc-by">Конструктор: ${esc(auth)}</span>` : ''}${cts.map(([ck, ct]) => `<span class="sc-ct" title="${ck[0]}: ${esc(ct)}"><svg viewBox="0 0 24 24" fill="currentColor" aria-label="${ck[0]}">${ck[1]}</svg>${esc(ct)}</span>`).join('')}</div>` : x; };
  const qr = (q, cap, u) => `<div class="sc-qr"${q ? ` data-q="${q}"` : ''}${u ? ` title="${esc(u)}"` : ''}>${u ? qrSvg(u) : ''}<small>${cap}</small></div>`;
  const useQr = cfg.vis.qr !== 'no' && !!meta.url;
  const head = (n, title, sub, q = '') => `<div class="sc-head sc-asm"><div class="sc-l">${logoHtml(meta.logo || 'base')}</div><h1>${esc(title)}</h1><div class="sc-r"><div class="sc-meta">лист ${n} из ${total} · ${date}<br>Карта раскроя</div>${useQr ? q : ''}</div></div><div class="sc-sub">${sub}</div>`;
  const subM = `Название: ${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · пропил ${cfg.kerf} мм · обрезка края ${cfg.trim} мм${keys.every(k => !rotOf(k)) ? ' · без поворота деталей' : ''} · крой: ${dName(cfg.dir)}`;

  // ---------- сводка: материалы, кромка, остатки ----------
  const rows = res.map(r => {
    const a = r.bins.reduce((x, b) => x + b.used.reduce((y, u) => y + u.L * u.W, 0), 0) / 1e6, sa = r.bins.reduce((x, b) => x + b.L * b.W, 0) / 1e6;
    const eL = r.bins.reduce((x, b) => x + b.edge, 0), cL = r.bins.reduce((x, b) => x + b.cut, 0), dims = [...new Set([...r.bins.map(b => `${b.L} × ${b.W}`)])];
    const list = l => l.map(i => '№' + esc(i.p.n ?? '') + ' ' + fmtL(i.L) + '×' + fmtL(i.W)).join(', ');
    return `<tr><td>${esc(r.k)}${r.rot ? '' : ' <span class="muted">· без поворота</span>'}</td><td>${dims.join('<br>') || `${r.s.L} × ${r.s.W}`}</td><td>${groups.get(r.k).length}</td><td>${r.bins.length}</td><td>${f2(a)}</td><td>${sa ? f1(a / sa * 100) + ' %' : '—'}</td><td>${f1(eL)}</td><td>${f1(cL)}</td></tr>${r.big.length ? `<tr class="glue"><td colspan="8">↳ Не помещаются в лист: ${list(r.big)}</td></tr>` : ''}${r.buf.length ? `<tr class="glue"><td colspan="8">↳ Не разложены, лежат в буфере: ${list(r.buf)}</td></tr>` : ''}`;
  });
  const rest = [];                                     // одинаковые остатки одного материала — одной строкой
  for (const r of res) {
    const m = new Map(); r.bins.forEach((b, i) => b.off.forEach(o => { const a = Math.max(o.w, o.h), c = Math.min(o.w, o.h), k = `${fmtL(a)}×${fmtL(c)}`, e = m.get(k) || { k, a, c, n: 0, sh: [] }; e.n++; if (!e.sh.includes(i + 1)) e.sh.push(i + 1); m.set(k, e); }));
    const l = [...m.values()].sort((x, y) => y.a * y.c - x.a * x.c); if (!l.length) continue;
    rest.push({ h: r.k, n: l.reduce((s, e) => s + e.n, 0), m2: l.reduce((s, e) => s + e.a * e.c * e.n, 0) / 1e6 }, ...l);
  }
  const restCols = (l, per) => `<div class="cut-rest">${chunk(l, per).map(c => `<table class="sct"><thead><tr><th>Остаток, мм</th><th>Кол.</th><th>Листы</th><th>м²</th></tr></thead><tbody>${c.map(e => e.h ? `<tr class="hd"><td colspan="4">${esc(e.h)} <span>· ${e.n} шт · ${f2(e.m2)} м²</span></td></tr>` : `<tr><td>${e.k}</td><td>${e.n}</td><td>${e.sh.length > 6 ? e.sh.slice(0, 5).join(', ') + '…' : e.sh.join(', ')}</td><td>${f2(e.a * e.c * e.n / 1e6)}</td></tr>`).join('')}</tbody></table>`).join('')}</div>`;
  const restSum = rest.filter(e => e.h).reduce((a, e) => [a[0] + e.n, a[1] + e.m2], [0, 0]), restT = `Остатки${restSum[0] ? ` — ${restSum[0]} шт, ${f2(restSum[1])} м²` : ''}`;
  const lines = res.reduce((a, r) => a + 1 + (r.big.length ? 1 + Math.floor(r.big.length / 9) : 0) + (r.buf.length ? 1 + Math.floor(r.buf.length / 9) : 0), 0);
  const room = Math.floor((455 - lines * 21 - (eList.length ? 34 + Math.ceil(eList.length / 3) * 17 : 0)) / 17), fitsHere = Math.ceil(rest.length / 3) <= room;
  const restPages = fitsHere || !rest.length ? [] : chunk(rest, 96);
  const total = only ? only.N : 1 + restPages.length + res.reduce((a, r) => a + r.bins.length, 0);
  const edgeHtml = eList.length ? `<h3>Кромка</h3><div class="cut-edges">${eList.map(([n, l]) => `<span><b>${codes.get(n)}</b> ${esc(n)} — ${f1(l / 1000)} м</span>`).join('')}</div>` : '';
  const resizedN = [...byId.values()].filter(i => i.p._was).length;
  let n = 1;
  const pages = [`<section class="sheet sc-sheet">${head(n, 'Раскрой: ' + model.name, subM, `${meta.model3d ? qr('', '3D-модель', meta.model3d) : ''}${qr('pack', 'Все карты кроя')}`)}
    <div class="sc-tabs cut-sum"><h3>Сводка по материалам</h3><table class="sct"><thead><tr><th>Материал</th><th>Лист, мм</th><th>Деталей</th><th>Листов</th><th>Детали, м²</th><th>Использование</th><th>Кромка, м</th><th>Длина реза, м</th></tr></thead><tbody>${rows.join('') || '<tr><td colspan="8">Нет деталей для раскроя</td></tr>'}</tbody></table>
    ${edgeHtml}${rest.length ? `<h3>${restT}</h3>${fitsHere ? restCols(rest, Math.max(1, Math.ceil(rest.length / 3))) : `<p class="cut-n">Список остатков — на ${restPages.length > 1 ? `листах 2–${restPages.length + 1}` : 'листе 2'}.</p>`}` : ''}
    <p class="cut-n">Размеры деталей — ${parts[0] && parts[0]._list ? 'из списка' : 'из Базиса'} (длина × ширина)${resizedN ? `; звёздочкой отмечены детали, размер которых изменён здесь (${resizedN})` : ''}. Криволинейные детали нарисованы по контуру внутри габарита, «фрез.» — с фрезеровкой или пазом. Кромка — толстая полоса с белым пунктиром по стороне детали. Длина реза — сумма резов листа, общий рез соседних деталей считается один раз. Остатки — свободные места от 150 × 150 мм. Проверьте раскрой перед распилом: текстура листа идёт вдоль его длинной стороны; учитывается запретом поворота у материала и направлением, заданным у детали.</p></div>
    ${foot(n)}</section>`];
  for (const l of restPages) { n++; pages.push(`<section class="sheet sc-sheet">${head(n, restT, subM, qr('pack', 'Все карты кроя'))}<div class="sc-tabs cut-sum">${restCols(l, Math.ceil(l.length / 3))}</div>${foot(n)}</section>`); }
  const texMark = u => { const g = cfg.vis.tex === 'no' ? '' : u.gr || (cfg.vis.tex === 'all' ? u.g : ''); return g ? ` <i class="cut-gr" title="Текстура вдоль ${g === 'L' ? 'длины' : 'ширины'}">${g === 'L' ? '⇔' : '⇕'}</i>` : ''; };
  const hist = HIST.get(pkey) || HIST.set(pkey, []).get(pkey);
  const cards = [];                                    // { r, b, i, n } — для QR и ссылок на лист
  for (const r of res) {
    r.bins.forEach((b, i0) => {
      const i = only ? only.i : i0, of = only ? only.B : r.bins.length; n = only ? only.n : n + 1; cards.push({ r, b, i, n });
      // список рядом с картой: размер букв — чтобы поместился по высоте листа; больше 44 деталей — в два столбца
      const mine = [...b.used.reduce(addEdges, new Map())].sort((x, y) => y[1] - x[1]), hEx = Math.max(0, mine.length - 1) * 15 + (mine.length > 1 ? 10 : 0);
      const clN = b.used.length > 44 ? Math.ceil(b.used.length / 2) : b.used.length || 1, clF = Math.max(5.5, Math.min(10.5, ((455 - hEx) / clN - 2.8) / 1.22)).toFixed(1);
      const sk = r.k + '|' + i, own = cfg.sdir[sk], at = `data-k="${esc(r.k)}" data-i="${i}"`;
      const bar = `<div class="cut-sdir noprint"><form class="cut-ss" ${at} title="Размер только этого листа. Не поместившиеся детали перейдут на другие листы"><span>Размер листа, мм</span> <input type="number" name="L" value="${b.L}" min="100" max="6000" step="any" aria-label="Длина этого листа"> × <input type="number" name="W" value="${b.W}" min="100" max="6000" step="any" aria-label="Ширина этого листа"><button>Изменить</button></form><label>Направление кроя <select ${at} data-sdir><option value="">${r.man ? 'разложить лист заново…' : `как в настройках (${dName(cfg.dir)})`}</option>${DIRS.map(([v, t]) => `<option value="${v}"${!r.man && own === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <button type="button" data-op="flip" ${at} title="Поменять длину и ширину этого листа местами">⇄ Длина ↔ ширина</button><button type="button" data-op="add" ${at} title="Добавить пустой лист этого материала после этого">＋ Пустой лист</button><button type="button" data-op="del" ${at} title="Удалить лист; детали с него перейдут в буфер">🗑 Удалить лист</button>
        ${hist.length ? '<button type="button" data-op="undo" title="Отменить последнее действие (Ctrl+Z)">↶ Отменить</button>' : ''}${r.man ? `<button type="button" data-op="auto" ${at} title="Убрать ручную раскладку этого материала и разложить детали автоматически">↻ Разложить заново</button>` : ''}
        ${b.bad && b.bad.length ? `<b class="cut-warn">⚠ Накладываются или ближе пропила: ${b.bad.map(u => '№' + esc(u.p.n ?? '')).join(', ')}</b>` : ''}</div>`;
      const offTxt = b.off.length ? b.off.map(o => `${fmtL(o.w)}×${fmtL(o.h)}`).join('<br>') : '—';
      const used = b.used.reduce((y, u) => y + u.L * u.W, 0) / (b.L * b.W) * 100;
      pages.push(`<section class="sheet sc-sheet" data-ak="${esc(`${r.k} — лист ${i + 1}`)}">${head(n, `${r.k} — лист ${i + 1} из ${of}`, `${subM.replace(/ · крой: [^·]*$/, '')} · крой: ${r.man ? 'ручная раскладка' : dName(b.dir || cfg.dir)} · лист ${b.L}×${b.W} · деталей ${b.used.length} · использование ${f1(used)} %`, qr('s' + (cards.length - 1), 'Этот лист'))}${bar}
      <div class="cut-body${b.used.length > 44 ? ' two' : ''}">${sheetSvg(b, cfg, r.color, codes, r.k, i)}
        <div class="cut-list" style="--clf:${clF}px"><div class="cut-lt">${chunk(b.used.slice().sort(numCmp), clN).map(part => `<table class="sct"><thead><tr><th>№</th><th>Д × Ш</th><th>Кр.</th><th>Кр., м</th></tr></thead><tbody>${part.map(u => { const fg = figOf(u.p), el = edgeLen(u); return `<tr data-row="${esc(u.id)}"><td>${esc(u.p.n ?? '')}${fg ? ` <i class="cut-fgm">${fg}</i>` : ''}</td><td class="cut-sz" data-id="${esc(u.id)}" title="${u.p._was ? `Было ${fmtL(u.p._was[0])}×${fmtL(u.p._was[1])}. ` : ''}Нажмите, чтобы изменить размер или направление текстуры">${fmtL(u.L)}×${fmtL(u.W)}${u.p._was ? '*' : ''}${u.r ? ' ↻' : ''}${texMark(u)}</td><td>${edgeCell(u.p, codes)}</td><td>${el ? f2(el / 1000) : ''}</td></tr>`; }).join('')}</tbody></table>`).join('')}</div>
          <table class="sct cut-tot"><tbody>${mine.length ? mine.map(([e, l]) => `<tr><td colspan="2" class="cut-ek"><b>${codes.get(e)}</b> ${esc(e)} — ${f2(l / 1000)} м</td></tr>`).join('') : ''}<tr><th>Кромка, м</th><td>${f2(b.edge)}</td></tr><tr><th>Длина реза, м</th><td>${f2(b.cut)}</td></tr><tr><th>Остатки, мм</th><td>${offTxt}</td></tr></tbody></table></div></div>
      ${foot(n)}</section>`);
    });
  }
  const matRow = (k, i) => { const s = cfg.size[k]; return `<div><label class="chk"><input type="checkbox" data-m="${i}"${cfg.off.includes(k) ? '' : ' checked'}> ${esc(k)} (${groups.get(k).length} дет.)</label>
        <span class="muted">лист</span> <input type="number" data-sl="${i}" value="${s ? s.L : ''}" placeholder="${cfg.L}" style="width:72px"> × <input type="number" data-sw="${i}" value="${s ? s.W : ''}" placeholder="${cfg.W}" style="width:72px"><button type="button" data-swap="${i}" title="Поменять длину и ширину листов этого материала местами">⇄</button>
        <label class="chk" title="Снимите, если у материала есть текстура и детали нельзя поворачивать"><input type="checkbox" data-mr="${i}"${rotOf(k) ? ' checked' : ''}> поворот</label>${cfg.vis.fill === 'mat' ? `<input type="color" data-mc="${i}" title="Цвет деталей этого материала" value="${cfg.vis.mc[k] || (resOf(k) || {}).color || '#dbeafe'}">` : ''}${cfg.off.includes(k) ? '' : `<button type="button" data-op="add" data-k="${esc(k)}" data-i="-1">＋ пустой лист</button>`}${plan.m[k] ? `<button type="button" data-op="auto" data-k="${esc(k)}" title="Сейчас раскладка ручная">↻ разложить заново</button>` : ''}</div>`; };
  const opt = (a, v) => a.map(([x, t]) => `<option value="${x}"${v === x ? ' selected' : ''}>${t}</option>`).join('');
  root.innerHTML = `<div class="dochead noprint"><h1>Раскрой</h1><span class="muted">${esc(model.name)} · ${total} лист(ов)</span>
      <button class="primary" id="cutPrint">🖨 Печать / сохранить в PDF</button><button id="cutXls" title="Excel: позиции, размеры, количество, кромка по сторонам, отверстия, пазы и фрезеровки">📋 Список</button><button id="cutCsv" title="Список деталей для программ раскроя (Excel, Базис-Раскрой, Cutting)">⬇ CSV</button></div>
    ${only ? `<p class="cut-only noprint">Открыт один лист по QR-коду. ${meta.all ? `<a href="${esc(meta.all)}">Все карты кроя</a>` : ''}</p>` : `
    <details class="asmset cutset noprint" data-o="set"><summary>⚙ Настройки раскроя</summary>
      <div class="row"><label>Лист, мм <input type="number" data-k="L" value="${cfg.L}" min="300" max="6000" style="width:80px"> × <input type="number" data-k="W" value="${cfg.W}" min="300" max="6000" style="width:80px"></label><button type="button" data-swap="all" title="Поменять длину и ширину всех листов местами">⇄ Длина ↔ ширина</button>
        <label>Пропил, мм <input type="number" data-k="kerf" value="${cfg.kerf}" min="0" max="20" step="0.5" style="width:60px"></label>
        <label>Обрезка края, мм <input type="number" data-k="trim" value="${cfg.trim}" min="0" max="100" style="width:60px"></label>
        <label class="chk"><input type="checkbox" data-k="rot"${cfg.rot ? ' checked' : ''}> Можно поворачивать детали (для всех)</label>
        <label>Направление кроя <select data-k="dir">${opt(DIRS, cfg.dir)}</select></label></div>
      <p class="muted" style="margin:4px 0">Щёлкните деталь на карте — она повернётся на 90°. Потяните — переставите на другое место, другой лист или в «Буфер» справа (пальцем: подержите и тяните; во время переноса клавиша R поворачивает). Правая кнопка или долгое нажатие (на карте и в списке деталей) — размер, направление текстуры и другие действия.${Object.keys(cfg.prot || {}).length ? ` Повёрнуто вручную: ${Object.keys(cfg.prot).length} — <a href="#" id="cutProtReset">сбросить</a>.` : ''}</p>
      <div class="row cut-au"><label>Конструктор <input type="text" data-au="au" maxlength="80" value="${esc(C.au || '')}" placeholder="Имя — внизу каждого листа"></label>
        ${CTN.map((x, i) => `<span class="ctp"><label>${i ? `Связь ${i + 1}` : 'Связь с конструктором 1'} <select data-au="ctk${x}">${opt(Object.entries(CT).map(([k, v]) => [k, v[0]]), C['ctk' + x])}</select></label><input type="text" data-au="ctv${x}" maxlength="80" value="${esc(C['ctv' + x] || '')}" placeholder="Номер, ник или адрес" aria-label="Связь с конструктором ${i + 1}: номер, ник или адрес"></span>`).join('')}</div>
      <p class="muted" style="margin:4px 0">Размер одного листа меняется над самим листом: «Размер листа, мм».</p><div class="bl">${keys.map(matRow).join('')}</div>
      <button id="cutReset">Сбросить настройки</button>${isPlain(plan) ? '' : ' <button id="cutPlanReset">Сбросить ручную раскладку и размеры</button>'}</details>
    <details class="asmset cutset cutvis noprint" data-o="vis"><summary>🎨 Вид карт кроя</summary>${visHtml(cfg.vis)}</details>
    <details class="asmset cutset cncset noprint" data-o="cnc"><summary>⚙ ЧПУ: G-код (Nesting) и этикетки</summary><div class="cncbox"></div></details>`}
    <p class="cut-qn noprint" hidden></p>
    <div class="cut-ann"><div class="sc cut">${(only ? pages.slice(-1) : pages).join('')}</div></div>`;
  const wrap = root.querySelector('.cut-ann');
  const redraw = () => { const sc = root.closest('.page'), y = scrollY, sy = sc ? sc.scrollTop : 0; renderCutting(root, model, meta); scrollTo(0, y); if (sc) sc.scrollTop = sy; };
  // общие настройки (bqr-cut) одни на все модели: повороты и размеры чужих материалов в них не трогаем
  const mine = (k, x) => k === 'prot' ? seen.has(x) : keys.some(q => x === q || (k === 'sdir' && x.startsWith(q + '|')));
  const here = c => { const o = coreOf(c); for (const k of ['prot', 'size', 'mrot', 'sdir']) o[k] = Object.fromEntries(Object.entries(o[k] || {}).filter(([x]) => mine(k, x))); o.off = (o.off || []).filter(k => groups.has(k)); return o; };
  const keep = () => { const g = load(), v = { ...g, ...cfg }; for (const k of ['prot', 'size', 'mrot', 'sdir']) v[k] = { ...Object.fromEntries(Object.entries(g[k] || {}).filter(([x]) => !mine(k, x))), ...cfg[k] }; v.off = [...new Set([...g.off.filter(k => !groups.has(k)), ...cfg.off])]; save(v); plan.c = coreOf(cfg); plan.ts = Date.now(); storePlan(pkey, plan); if (meta.state) meta.state = JSON.parse(JSON.stringify(plan)); DIRTY.add(pkey); };
  const again = () => { keep(); redraw(); };
  const snap = () => { hist.push(JSON.stringify({ p: { ...plan, c: coreOf(cfg) } })); if (hist.length > 60) hist.shift(); };
  const act = fn => { snap(); if (fn() === false) { hist.pop(); return false; } again(); return true; };
  const undo = () => { const h = hist.pop(); if (!h) return; const o = JSON.parse(h).p; for (const k of Object.keys(plan)) delete plan[k]; Object.assign(plan, o); Object.assign(cfg, o.c); again(); };

  // ---------- действия с листами и деталями ----------
  const man = k => plan.m[k] || (plan.m[k] = { b: resOf(k).bins.map(b => ({ L: b.L, W: b.W, d: b.dir, u: b.used.map(u => [u.id, r2(u.x), r2(u.y), u.r ? 1 : 0]) })), f: [] });
  // в плане — ровно то, что на экране: сюда же попадают листы, добавленные сами (модель изменилась)
  const sync = k => { const r = resOf(k), m = man(k); if (r && r.man) { m.b = r.bins.map(b => ({ L: b.L, W: b.W, d: b.dir, u: b.used.map(u => [u.id, r2(u.x), r2(u.y), u.r ? 1 : 0]) })); m.f = r.buf.map(i => i.id); } return m; };
  const live = b => b.u.map(([id, x, y, r]) => { const it = byId.get(id); return { id, x, y, r, w: r ? it.W : it.L, h: r ? it.L : it.W }; });
  const pull = (m, id) => { for (const b of m.b) b.u = b.u.filter(u => u[0] !== id); m.f = m.f.filter(x => x !== id); };
  const freeSpot = (m, b, id) => {                      // свободное место на листе по MaxRects
    const [uw, uh] = area(b), it = byId.get(id), K = cfg.kerf, bin = newBin(uw + K, uh + K); for (const u of live(b)) place(bin, { x: u.x, y: u.y, w: u.w + K, h: u.h + K });
    const f = findPos(bin, it.gr ? orients(it, cfg, K, b.L, b.W) : [[it.L + K, it.W + K, false], ...(rotOf(it.k) ? [[it.W + K, it.L + K, true]] : [])], 'ss'); return f && [id, r2(f.x), r2(f.y), f.r ? 1 : 0];
  };
  const ops = {
    cfg, byId, area, live, undo,
    listOf: (k, i, id) => { const r = resOf(k); return r && r.bins[i] ? r.bins[i].used.filter(u => u.id !== id) : []; },
    move: (id, k, i, x, y, r) => act(() => { const m = sync(k); pull(m, id); m.b[i].u.push([id, r2(x), r2(y), r ? 1 : 0]); }),
    toBuf: id => act(() => { const m = sync(byId.get(id).k); pull(m, id); m.f.push(id); }),
    put: ids => act(() => {                              // из буфера — на свободные места, не хватило — новый лист
      let left = 0;
      for (const id of ids.slice().sort((a, b) => byId.get(b).L * byId.get(b).W - byId.get(a).L * byId.get(a).W)) {
        const k = byId.get(id).k, m = sync1(k); let pos = null, bin = null;
        for (const b of m.b) if ((pos = freeSpot(m, b, id))) { bin = b; break; }
        if (!pos) { const s = sizeOf(k), b = { L: s.L, W: s.W, d: cfg.dir, u: [] }; pos = freeSpot(m, b, id); if (pos) { m.b.push(b); bin = b; } }
        if (!pos) { left++; continue; }
        pull(m, id); bin.u.push(pos);
      }
      if (left) say(`Не помещаются в лист: ${left}`); if (left === ids.length) return false;
    }),
    turn: id => {
      if (byId.get(id).gr) return say('У детали задано направление текстуры — измените его в меню (правая кнопка или долгое нажатие)');
      const k = byId.get(id).k, r = resOf(k), u = r.bins.flatMap(b => b.used).find(x => x.id === id); if (!u) return;
      if (!r.man) return act(() => { cfg.prot[u.pid] = !u.r; });
      const i = r.bins.findIndex(b => b.used.includes(u)), b = r.bins[i], p = spot(b.used.filter(x => x !== u), u.x, u.y, u.h, u.w, ...area(b), cfg.kerf);
      if (!p) return say('Повёрнутая деталь на этом листе не помещается');
      act(() => { const m = sync(k), e = m.b[i].u.find(x => x[0] === id); e[1] = r2(p.x); e[2] = r2(p.y); e[3] = u.r ? 0 : 1; });
    },
    size: (id, L, W) => act(() => {
      const it = byId.get(id), k = it.k, r = resOf(k), same = Math.abs(L - it.p0.L) < 0.05 && Math.abs(W - it.p0.W) < 0.05;
      const s = sizeOf(k), big = Math.max(s.L, s.W) - 2 * cfg.trim, sm = Math.min(s.L, s.W) - 2 * cfg.trim;
      if (Math.max(L, W) > big || Math.min(L, W) > sm) { say(`Деталь ${fmtL(L)}×${fmtL(W)} больше листа ${s.L}×${s.W}`); return false; }
      if (same) delete plan.size[id]; else plan.size[id] = [L, W];
      if (!r || !r.man) return;
      const m = sync(k), i = m.b.findIndex(b => b.u.some(u => u[0] === id)); if (i < 0) return;
      const b = m.b[i], e = b.u.find(u => u[0] === id), p = spot(live(b).filter(u => u.id !== id), e[1], e[2], e[3] ? W : L, e[3] ? L : W, ...area(b), cfg.kerf);
      if (p) { e[1] = r2(p.x); e[2] = r2(p.y); } else { pull(m, id); m.f.push(id); say('С новым размером деталь на листе не помещается — она в буфере'); }
    }),
    need: (id, k, i) => { const r = resOf(k), b = r && r.bins[i]; return b ? needR(byId.get(id), b.L, b.W) : null; },
    // Направление текстуры: g — 'L', 'W' или '' (как в модели). Деталь поворачивается вслед за текстурой листа.
    grain: (ids, g) => act(() => {
      const it0 = byId.get(ids[0]), k = it0.k, r = resOf(k), man1 = r && r.man, sh = man1 ? r.bins.map(b => [b.L, b.W]) : [], s = sizeOf(k); sh.push([s.L, s.W]);
      if (g && !sh.some(([L, W]) => { const q = needR({ gr: g }, L, W), [w, h] = q ? [it0.W, it0.L] : [it0.L, it0.W]; return w <= L - 2 * cfg.trim + 0.05 && h <= W - 2 * cfg.trim + 0.05; })) { say('С таким направлением текстуры деталь на лист не помещается'); return false; }
      const m = man1 ? sync(k) : null; let out = 0;
      for (const id of ids) {
        const it = byId.get(id); if (g) plan.grain[id] = g; else delete plan.grain[id]; it.gr = g; if (!m || !g) continue;
        const b = m.b.find(x => x.u.some(u => u[0] === id)); if (!b) continue;
        const e = b.u.find(u => u[0] === id), q = needR(it, b.L, b.W); if (q === !!e[3]) continue;
        const p = spot(live(b).filter(u => u.id !== id), e[1], e[2], q ? it.W : it.L, q ? it.L : it.W, ...area(b), cfg.kerf);
        if (p) { e[1] = r2(p.x); e[2] = r2(p.y); e[3] = q ? 1 : 0; } else { pull(m, id); m.f.push(id); out++; }
      }
      if (out) say(`Повёрнутые по текстуре на листе не помещаются — в буфере: ${out}`);
    }),
    add: (k, i) => act(() => { const s = sizeOf(k), m = sync(k); m.b.splice(i + 1, 0, { L: s.L, W: s.W, d: cfg.dir, u: [] }); }),
    del: (k, i) => act(() => { const m = sync(k), [b] = m.b.splice(i, 1); m.f.push(...b.u.map(u => u[0])); say(b.u.length ? `Лист удалён, деталей в буфере: ${m.f.length}` : 'Пустой лист удалён'); }),
    flip: (k, i) => act(() => {
      if (plan.m[k]) { const b = sync(k).b[i]; [b.L, b.W] = [b.W, b.L]; b.u = b.u.map(([id, x, y, r]) => [id, y, x, r ? 0 : 1]); return; }
      const f = k + '|' + i; if (plan.flip[f]) delete plan.flip[f]; else plan.flip[f] = 1;
    }),
    // Свой размер одного листа. Детали остаются на местах; не помещаются — лист раскладывается заново, лишнее уходит
    // на другие листы, а не хватило — на новые обычного размера. Пока раскладка автоматическая, следующие листы считаются заново.
    sheet: (k, i, L, W) => act(() => {
      const r = resOf(k), was = r.bins[i], s = sizeOf(k), auto = !r.man && !Object.keys({ ...cfg.sdir, ...plan.flip }).some(x => x.startsWith(k + '|'));
      if (was.L === L && was.W === W) return false;
      const m = sync(k), b = m.b[i], c = { ...cfg, rot: rotOf(k) }, row = u => [u.id, r2(u.x), r2(u.y), u.r ? 1 : 0], n0 = m.b.length; b.L = L; b.W = W;
      const lay = ids => { const q = nest(ids.map(x => byId.get(x)), { ...c, dir: b.d }, L, W), got = q.bins[0] ? q.bins[0].used : [], on = new Set(got.map(u => u.id)); b.u = got.map(row); return ids.filter(x => !on.has(x)); };
      if (auto) {
        const left = lay([...m.b.slice(i).flatMap(x => x.u.map(u => u[0])), ...r.big.map(x => x.id)]); m.b.length = i + 1;
        if (left.length) for (const x of nest(left.map(x => byId.get(x)), c, s.L, s.W).bins) m.b.push({ L: s.L, W: s.W, d: cfg.dir, u: x.used.map(row) });
      } else {
        const [uw, uh] = area(b), out = live(b).some(u => u.x + u.w > uw + 0.05 || u.y + u.h > uh + 0.05) ? lay(b.u.map(u => u[0])) : [], big = r.big.map(x => x.id);
        for (const id of [...out, ...big]) {
          let pos = null, to = big.includes(id) ? [b] : m.b.filter(x => x !== b); to = to.find(x => (pos = freeSpot(m, x, id)));
          if (!to && !big.includes(id)) { const x = { L: s.L, W: s.W, d: cfg.dir, u: [] }; pos = freeSpot(m, x, id); if (pos) m.b.push(to = x); }
          if (to) to.u.push(pos); else if (!big.includes(id)) m.f.push(id);
        }
      }
      const d = m.b.length - n0; say(`Лист ${i + 1}: ${fmtL(L)}×${fmtL(W)}${b.u.length || !was.used.length ? '' : ' — детали на него не помещаются'}${d ? ` · листов стало ${m.b.length}` : ''}${m.f.length > r.buf.length ? ` · в буфере: ${m.f.length}` : ''}`);
    }),
    auto: k => act(() => { delete plan.m[k]; for (const f of Object.keys(plan.flip)) if (f.startsWith(k + '|')) delete plan.flip[f]; }),
    relay: (k, i, dir) => act(() => {
      const m = sync(k), b = m.b[i], its = b.u.map(u => byId.get(u[0])), q = nest(its, { ...cfg, dir, rot: rotOf(k), prot: {} }, b.L, b.W), got = q.bins[0] ? q.bins[0].used : [];
      const ok = new Set(got.map(u => u.id)), out = its.filter(x => !ok.has(x.id)); b.d = dir; b.u = got.map(u => [u.id, r2(u.x), r2(u.y), u.r ? 1 : 0]);
      if (out.length) { m.f.push(...out.map(x => x.id)); say(`Не поместились и ушли в буфер: ${out.length}`); }
    }),
  };
  const synced = new Set(), sync1 = k => synced.has(k) ? plan.m[k] : (synced.add(k), sync(k));   // внутри одного действия план берётся с экрана один раз

  const akey = 'bqr-cut-ann:' + (model.name || '');
  // Пометки листа держались за полный заголовок «… лист 1 из 3»; число листов теперь меняется — ключ без «из N», старые находим
  const annGet = () => { try { const v = JSON.parse(localStorage.getItem(akey)) || {}; for (const k of Object.keys(v)) { const s = k.replace(/ — лист (\d+) из \d+$/, ' — лист $1'); if (s !== k && !(s in v)) { v[s] = v[k]; delete v[k]; } } return v; } catch { return {}; } };
  initAnnotations(wrap, { get: annGet, set: v => { try { localStorage.setItem(akey, JSON.stringify(v)); } catch { /* полно */ } } });
  if (!only) {
    wrap.addEventListener('change', e => {
      const sel = e.target.closest('select[data-sdir]'); if (!sel) return;
      const k = sel.dataset.k, idx = +sel.dataset.i, sk = k + '|' + idx;
      if (plan.m[k]) { if (sel.value) ops.relay(k, idx, sel.value); return; }
      act(() => {
        if (sel.value) cfg.sdir[sk] = sel.value; else delete cfg.sdir[sk];
        // у следующих листов этого материала номера могут сдвинуться — их выбор сбрасываем
        for (const x of Object.keys(cfg.sdir)) if (x.startsWith(k + '|') && +x.slice(x.lastIndexOf('|') + 1) > idx) delete cfg.sdir[x];
      });
    });
    root.querySelectorAll('[data-op]').forEach(b => { b.onclick = () => { const { op, k, i } = b.dataset; if (op === 'undo') undo(); else ops[op](k, +i); }; });
    root.querySelectorAll('.cut-ss').forEach(f => {      // «Изменить», Enter или уход из полей: введённое не теряется
      const { k, i } = f.dataset, back = () => { f.L.value = f.L.defaultValue; f.W.value = f.W.defaultValue; };
      const go = () => {
        if (!f.isConnected || (f.L.value === f.L.defaultValue && f.W.value === f.W.defaultValue)) return;
        const L = r2(+f.L.value), W = r2(+f.W.value); if (!(L >= 100 && W >= 100 && L <= 6000 && W <= 6000)) { back(); return say('Размер листа — от 100 до 6000 мм'); }
        ops.sheet(k, +i, L, W);
      };
      f.noValidate = true; f.onsubmit = e => { e.preventDefault(); go(); };
      f.addEventListener('focusout', e => { if (!f.contains(e.relatedTarget)) setTimeout(() => { if (!f.contains(document.activeElement)) go(); }, 250); });
    });
    root.querySelectorAll('[data-swap]').forEach(b => { b.onclick = () => act(() => {
      const all = b.dataset.swap === 'all', ks = all ? keys : [keys[+b.dataset.swap]], M = ks.filter(k => plan.m[k]).map(k => sync(k));
      if (all) { [cfg.L, cfg.W] = [cfg.W, cfg.L]; for (const k of keys) if (cfg.size[k]) cfg.size[k] = { L: cfg.size[k].W, W: cfg.size[k].L }; }
      else { const s = sizeOf(ks[0]); cfg.size[ks[0]] = { L: s.W, W: s.L }; }
      for (const m of M) for (const x of m.b) { [x.L, x.W] = [x.W, x.L]; x.u = x.u.map(([id, px, py, r]) => [id, py, px, r ? 0 : 1]); }
    }); });
  }
  try { initSheetZoom(root, wrap.querySelector('.sc')); } catch (e) { console.warn('zoom', e); }
  try { if (!only) initSheetNav(wrap.querySelector('.sc')); } catch (e) { console.warn('nav', e); }
  if (!only) try { initCutEdit(wrap, { res, ops, say, codes, edgeNames }); } catch (e) { console.warn('cut edit', e); }

  // ---------- ссылки для QR: владелец хранит раскладку в модели, у остальных она едет в самой ссылке ----------
  const st = { m: plan.m, size: plan.size, flip: plan.flip, grain: plan.grain, c: here(cfg) }, srv = meta.server;
  const same = (a, b) => { const o = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v); return o(a) === o(b); };
  const inBase = same(st, srv ? { m: srv.m || {}, size: srv.size || {}, flip: srv.flip || {}, grain: srv.grain || {}, c: { ...coreOf(DEF), ...(srv.c || {}) } } : { m: {}, size: {}, flip: {}, grain: {}, c: coreOf(DEF) });
  const store = !only && !inBase && !!meta.save && (meta.owner || DIRTY.has(pkey));
  if (store) { DIRTY.delete(pkey); meta.save({ ...st, ts: plan.ts || Date.now() }); }
  const short = !!meta.url && !parts.some(p => p._list) && (inBase || store);
  const put = (el, u) => { const t = document.createElement('div'); t.innerHTML = qrSvg(u, u.length > 300 ? 'L' : 'M'); const o = el.querySelector('svg'); if (o) o.remove(); if (t.firstChild) el.prepend(t.firstChild); el.title = u; };
  const packSheet = c => ({ t: 's', n: c.n, N: total, i: c.i, B: c.r.bins.length, k: c.r.k, g: keys.indexOf(c.r.k), L: c.b.L, W: c.b.W, f: cfg.trim, q: cfg.kerf, ...(c.b.used.some(u => u.gr) ? { z: c.b.used.map((u, i) => [i, u.gr === 'W' ? 2 : u.gr ? 1 : 0]).filter(z => z[1]) } : {}), ...(parts[0] && parts[0]._list ? { a: model.name, l: c.b.used.map(u => [u.p.n ?? '', r2(u.x), r2(u.y), u.r ? 1 : 0, u.L, u.W, ...'btlr'.split('').map(s => (u.p._et || {})[s] || 0)]), T: c.b.used[0] && c.b.used[0].p.t, M: c.b.used[0] && c.b.used[0].p.mat } : { u: c.b.used.map(u => [ix.get(u.id), r2(u.x), r2(u.y), u.r ? 1 : 0, ...(u.p._was ? [u.L, u.W] : [])]) }) });
  const packAll = () => { const I = id => ix.get(id), M = {}; for (const [k, m] of Object.entries(plan.m)) if (groups.has(k)) M[keys.indexOf(k)] = { b: m.b.map(b => [b.L, b.W, b.d, b.u.filter(u => ix.has(u[0])).map(u => [I(u[0]), ...u.slice(1)])]), f: m.f.filter(x => ix.has(x)).map(I) };
    const c = here(cfg), d = coreOf(DEF); for (const k of Object.keys(c)) if (same(c[k], d[k])) delete c[k];
    return { t: 'p', c, m: M, s: Object.entries(plan.size).filter(([id]) => ix.has(id)).map(([id, z]) => [I(id), ...z]), x: Object.keys(plan.flip).map(f => { const j = f.lastIndexOf('|'); return [keys.indexOf(f.slice(0, j)), +f.slice(j + 1)]; }).filter(f => f[0] >= 0), ...(Object.keys(plan.grain).some(id => ix.has(id)) ? { z: Object.entries(plan.grain).filter(([id]) => ix.has(id)).map(([id, g]) => [I(id), g === 'W' ? 2 : 1]) } : {}), ...(meta.list ? { l: meta.list() } : {}) }; };
  const links = async () => {
    if (!useQr) return;
    const els = [...wrap.querySelectorAll('.sc-qr[data-q]')].filter(e => !e.closest('.snav')), note = root.querySelector('.cut-qn');
    if (only) { els.forEach(e => put(e, location.href)); return; }
    if (short) { for (const e of els) put(e, meta.url + '&tab=cut' + (e.dataset.q === 'pack' ? '' : '&sheet=' + cards[+e.dataset.q.slice(1)].n)); return; }
    for (const e of els) {
      let u = ''; try { u = meta.url + (parts[0] && parts[0]._list ? '' : '&tab=cut') + '#k=' + await pack(e.dataset.q === 'pack' ? packAll() : packSheet(cards[+e.dataset.q.slice(1)])); } catch { u = ''; }
      if (u && u.length < 2200) { put(e, u); e.classList.toggle('big', u.length > 620); }
      else { e.remove(); note.hidden = false; note.textContent = 'QR-код на весь пакет не поместился: в списке слишком много деталей. QR-коды на листах работают.'; }
    }
  };
  if (cards.length || !only) links();
  if (meta.sheet) { const c = cards.find(x => x.n === meta.sheet), el = c && wrap.querySelector(`.sc .cut-svg[data-i="${c.i}"][data-k="${CSS.escape(c.r.k)}"]`), s = el && el.closest('.sc-sheet'); meta.sheet = 0; if (s) setTimeout(() => s.scrollIntoView({ block: 'start' }), 350); }

  root.querySelector('#cutPrint').onclick = () => {
    const stl = document.createElement('style'); stl.textContent = '@page { size: A4 landscape; margin: 7mm; }';
    document.head.appendChild(stl); try { print(); } finally { stl.remove(); }
  };
  const whereOf = () => { const w = new Map(); cards.forEach(c => c.b.used.forEach(u => w.set(u.id, `${c.i + 1}`))); res.forEach(r => { r.buf.forEach(i => w.set(i.id, 'буфер')); r.big.forEach(i => w.set(i.id, 'не помещается')); }); return w; };
  root.querySelector('#cutXls').onclick = async e => {
    const b = e.currentTarget, t = b.textContent; b.disabled = true; b.textContent = 'Готовлю…';
    try { const m = await import('./cutxls.js'); await m.saveCutXls([...byId.values()], { edges: edgeNames, where: whereOf() }, `${model.name || 'Раскрой'} — список деталей`); }
    catch (x) { console.warn('cutxls', x); alert('Не удалось сделать Excel. Проверьте интернет и попробуйте ещё раз.'); }
    b.disabled = false; b.textContent = t;
  };
  root.querySelector('#cutCsv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['№', 'Название', 'Материал', 'Толщина', 'Длина', 'Ширина', 'Кол.', 'Кромка', 'Лист', 'Текстура'].map(q).join(';')];
    const where = new Map(); cards.forEach(c => c.b.used.forEach(u => where.set(u.id, `${c.i + 1}`))); res.forEach(r => { r.buf.forEach(i => where.set(i.id, 'буфер')); r.big.forEach(i => where.set(i.id, 'не помещается')); });
    for (const { p, id, g } of byId.values()) lines.push([p.n, p.name || p.label || '', p.mat || '', fmtL(p.t), fmtL(p.L), fmtL(p.W), 1, [...new Set(Object.values(edgeNames(p)))].join(', '), where.get(id) || '', g === 'L' ? 'вдоль длины' : g === 'W' ? 'вдоль ширины' : ''].map(q).join(';'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `${model.name || 'Раскрой'} — раскрой.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  if (only) return;
  const prr = root.querySelector('#cutProtReset'); if (prr) prr.onclick = e => { e.preventDefault(); act(() => { cfg.prot = {}; }); };
  if (!opened.has('init')) { opened.add('init'); opened.add('set'); }
  let cncOn = false;
  function cnc() {
    if (cncOn) return; cncOn = true; const el = root.querySelector('.cncbox');
    import('./cnc.js').then(m => m.cncPanel(el, { model, res, cfg, no: meta.noCnc || 0, sides: edgeSides, partUrl: meta.partUrl, setKerf: v => { cfg.kerf = v; again(); } })).catch(e => { console.warn('cnc', e); el.innerHTML = '<p class="muted">Не загрузилось — обновите страницу.</p>'; });
  }
  root.querySelectorAll('details[data-o]').forEach(d => { d.ontoggle = () => { if (d.open) opened.add(d.dataset.o); else opened.delete(d.dataset.o); if (d.open && d.dataset.o === 'cnc') cnc(); }; if (opened.has(d.dataset.o)) d.open = true; });
  const vb = root.querySelector('.cutvis');
  vb.onchange = e => { const k = e.target.dataset.v; if (!k) return; cfg.vis[k] = /^(lw|edgeW)$/.test(k) ? +e.target.value : e.target.value; again(); };
  vb.querySelector('[data-vr]').onclick = () => { cfg.vis = { ...VIS, mc: {} }; again(); };
  const set = root.querySelector('.asmset');
  set.onchange = e => {
    const t = e.target, d = t.dataset;
    if (d.au) { const a = CONT(); a[d.au] = t.value; try { localStorage.setItem('bqr-asm', JSON.stringify(a)); } catch { /* полно */ } redraw(); return; }   // те же поля, что в сборочном чертеже
    snap(); const was = new Map(keys.map(k => [k, sizeOf(k)]));
    if (d.mc) cfg.vis.mc[keys[+d.mc]] = t.value;
    else if (d.k === 'rot') { cfg.rot = t.checked; cfg.mrot = {}; }
    else if (d.k === 'dir') cfg.dir = t.value;
    else if (d.mr) { const k = keys[+d.mr]; cfg.mrot = cfg.mrot || {}; if (t.checked === !!cfg.rot) delete cfg.mrot[k]; else cfg.mrot[k] = t.checked; }
    else if (d.k) cfg[d.k] = d.k === 'L' || d.k === 'W' ? num(t.value, 300, 6000, DEF[d.k]) : num(t.value, 0, 100, DEF[d.k]);
    else if (d.m) { const k = keys[+d.m]; cfg.off = cfg.off.filter(x => x !== k); if (!t.checked) cfg.off.push(k); }
    else if (d.sl || d.sw) {
      const i = +(d.sl || d.sw), k = keys[i], v = a => set.querySelector(`[data-${a}="${i}"]`).value.trim(), [a, b] = [v('sl'), v('sw')], L = num(a || cfg.L, 300, 6000, 0), W = num(b || cfg.W, 300, 6000, 0);
      // заполнено одно поле — второе берём из общего размера (раньше введённое стиралось)
      if (!L || !W) { say('Размер листа — от 300 до 6000 мм'); hist.pop(); redraw(); return; }
      if ((a || b) && (L !== cfg.L || W !== cfg.W)) cfg.size[k] = { L, W }; else delete cfg.size[k];
    }
    // листы ручной раскладки, у которых был обычный размер, получают новый; что не влезло — отметится красным
    for (const k of keys) if (plan.m[k]) { const a = was.get(k), b = sizeOf(k); if (a.L !== b.L || a.W !== b.W) for (const x of plan.m[k].b) if (x.L === a.L && x.W === a.W) { x.L = b.L; x.W = b.W; } }
    again();
  };
  root.querySelector('#cutReset').onclick = () => { snap(); const v = { ...DEF, vis: { ...VIS, mc: {} } }; for (const k of Object.keys(v)) cfg[k] = v[k] && typeof v[k] === 'object' && !Array.isArray(v[k]) ? { ...v[k] } : Array.isArray(v[k]) ? [] : v[k]; again(); };
  const pr = root.querySelector('#cutPlanReset'); if (pr) pr.onclick = () => act(() => { plan.m = {}; plan.size = {}; plan.flip = {}; });
}

// Раскладка для калькулятора ЛДСП: items [{L,W,…}] → сколько листов, длина реза, что не помещается
export function layout(items, { L, W, kerf = 4, trim = 10, rot = true }) {
  const cfg = { ...DEF, kerf, trim, rot, prot: {}, sdir: {} }, r = nest(items.map((x, i) => ({ ...x, p: {}, id: 'i' + i, pid: 'i' + i })), cfg, L, W);
  return { sheets: r.bins.length, cut: r.bins.reduce((a, b) => a + cutLen(b, kerf), 0), area: r.bins.reduce((a, b) => a + b.used.reduce((c, u) => c + u.L * u.W, 0), 0), big: r.big };
}
// Лист или весь пакет, открытые по QR-коду: данные едут в самой ссылке (#k=…). Чужие числа приводим к числам.
const N = (v, a = 0, b = 10000) => { v = +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : a; };
export async function openPacked(hash) {
  const m = /[#&]k=([\w-]+)/.exec(hash || ''); if (!m) return null;
  const o = await unpack(m[1]); if (!o || !/^[sp]$/.test(o.t)) throw new Error('неизвестная ссылка');
  return o;
}
// Список деталей листа (раздел «Раскрой» с главной) → детали для renderCutting
export const packedList = o => (Array.isArray(o.l) ? o.l : []).slice(0, 600).map(r => listPart({ n: String(r[0]).slice(0, 40), name: '', mat: String(o.M || '').slice(0, 200), t: N(o.T, 0.1, 200), L: N(r[4], 1), W: N(r[5], 1), l1: N(r[6], 0, 50), l2: N(r[7], 0, 50), w1: N(r[8], 0, 50), w2: N(r[9], 0, 50) }));
export const listPart = p => { const S = [['l1', 'b'], ['l2', 't'], ['w1', 'l'], ['w2', 'r']].filter(([k]) => +p[k] > 0); return { k: 'p', n: p.n, name: p.name, mat: p.mat, L: +p.L, W: +p.W, t: +p.t, _list: true, _curved: false, _cutFig: '', _sides: S.map(x => x[1]), _et: Object.fromEntries(S.map(([k, s]) => [s, +p[k]])), _edges: Object.fromEntries(S.map(([k, s]) => [s, `Кромка ${fmtL(+p[k])} мм`])) }; };
// План из ссылки: s — один лист, p — весь пакет
export function planOf(o, model) {
  let parts = (model.own || []).filter(p => p.k === 'p' && (p._list || !isRoom(p)) && p.L > 0 && p.W > 0 && p.t > 0);
  if (o.t === 's' && !o.l) { { const U = o.u || [], z = new Map(o.z || []), keep = U.map((r, i) => [r, z.get(i)]).filter(x => parts[x[0][0]]); o.u = keep.map(x => x[0]); o.z = keep.map((x, i) => [i, x[1]]).filter(x => x[1]); } parts = o.u.map(r => parts[r[0]]); o.u = o.u.map((r, i) => [i, ...r.slice(1)]); }
  const seen = new Map(), cnt = new Map();
  const id = parts.map(p => { const q = pidOf(p), c = seen.get(q) || 0; seen.set(q, c + 1); const k = `${p.mat || 'Без материала'} · ${fmtL(p.t)} мм`; cnt.set(k, (cnt.get(k) || 0) + 1); return c ? q + '#' + c : q; });
  const keys = [...cnt.keys()].sort((a, b) => cnt.get(b) - cnt.get(a)), key = p => `${p.mat || 'Без материала'} · ${fmtL(p.t)} мм`;
  const grain = Object.fromEntries((Array.isArray(o.z) ? o.z : []).filter(z => Array.isArray(z) && id[z[0]]).map(z => [id[z[0]], z[1] === 2 ? 'W' : 'L']));
  if (o.t === 's') {
    const u = o.l ? o.l.slice(0, 600).map((r, i) => [i, ...r.slice(1)]) : o.u, k = u.length ? key(parts[u[0][0]]) : keys[0], size = {};
    if (!o.l) for (const r of u) if (r.length > 4) size[id[r[0]]] = [N(r[4], 1), N(r[5], 1)];
    return { ts: Date.now(), m: { [k]: { b: [{ L: N(o.L, 100), W: N(o.W, 100), d: 'both', u: u.map(r => [id[r[0]], N(r[1]), N(r[2]), r[3] ? 1 : 0]) }], f: [] } }, size, flip: {}, grain, own: parts, c: { ...coreOf(DEF), kerf: N(o.q, 0, 20), trim: N(o.f, 0, 100), off: [] } };
  }
  const M = {}; for (const [g, m] of Object.entries(o.m || {})) if (keys[g]) M[keys[g]] = { b: m.b.map(b => ({ L: N(b[0], 100), W: N(b[1], 100), d: ['both', 'along', 'across'].includes(b[2]) ? b[2] : 'both', u: b[3].filter(u => id[u[0]]).map(u => [id[u[0]], N(u[1]), N(u[2]), u[3] ? 1 : 0]) })), f: m.f.filter(i => id[i]).map(i => id[i]) };
  const c = { ...coreOf(DEF) }, x = o.c || {}, obj = v => v && typeof v === 'object' && !Array.isArray(v);
  for (const k of ['L', 'W']) if (x[k]) c[k] = N(x[k], 300, 6000); if ('kerf' in x) c.kerf = N(x.kerf, 0, 20); if ('trim' in x) c.trim = N(x.trim, 0, 100); if ('rot' in x) c.rot = !!x.rot; if (['both', 'along', 'across'].includes(x.dir)) c.dir = x.dir;
  if (Array.isArray(x.off)) c.off = x.off.map(String); for (const k of ['mrot', 'prot', 'sdir']) if (obj(x[k])) c[k] = x[k];
  if (obj(x.size)) c.size = Object.fromEntries(Object.entries(x.size).map(([k, v]) => [k, { L: N(v.L, 300, 6000), W: N(v.W, 300, 6000) }]));
  return { ts: Date.now(), m: M, size: Object.fromEntries((o.s || []).filter(r => id[r[0]]).map(r => [id[r[0]], [N(r[1], 1), N(r[2], 1)]])), flip: Object.fromEntries((o.x || []).filter(f => keys[f[0]]).map(f => [keys[f[0]] + '|' + N(f[1]), 1])), grain, c };
}
