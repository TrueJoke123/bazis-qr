// Вкладка «Раскрой» (п.4): раскладка деталей модели по листам материала.
// Детали — прямоугольниками по размеру из Базиса (длина × ширина; фигурные — по габариту),
// группы — по материалу и толщине. Алгоритм MaxRects (лучшее совпадение по короткой стороне),
// между деталями — ширина пропила, по краю листа — обрезка. Печать — A4 альбомная (можно сохранить в PDF).
import { esc, fmtL, edgesOf } from './model.js';
import { initAnnotations } from './annotate.js';
import { initSheetZoom } from './sheetzoom.js';
import { initSheetNav } from './sheetnav.js';
import { isCurved } from './drawing.js';
import { cutSections } from './sections.js';
import { isRoom, logoHtml } from './sheets.js';

const DEF = { L: 2800, W: 2070, kerf: 4, trim: 10, rot: true, off: [], size: {}, mrot: {}, prot: {}, dir: 'both', sdir: {}, vis: {} };
// Вид карт кроя
const VIS = { fill: 'mat', color: '#dbeafe', mc: {}, line: '#333333', lw: 2.5, ld: '', text: '#111111', scr: 'diag', scrC: '#c7c7c7', scrB: '#ffffff', off: 'back', offC: '#86b892', offB: '#f1faf3', edge: 'stripe', edgeC: '#c4101f', edgeW: 1 };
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
const orients = (it, cfg, k) => {
  const w = it.L + k, h = it.W + k, f = cfg.prot && cfg.prot[pidOf(it.p)];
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
    const fit = c => orients(it, c, k).filter(([w, h]) => w <= uw + k && h <= uh + k);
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
    const fit = c => orients(it, c, k).map(([w, h, r]) => across ? [h, w, r] : [w, h, r]).filter(([w, h]) => w <= UW + 1e-6 && h <= UH + 1e-6);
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
function nestSeq(items, cfg, SL, SW, k) {
  const own = Object.keys(cfg.sdir || {}).some(x => x.startsWith(k + '|'));
  if (!own) { const r = nest(items, cfg, SL, SW); r.bins.forEach(b => { b.dir = cfg.dir; }); return r; }
  const all = nest(items, cfg, SL, SW), big = all.big, bigSet = new Set(big.map(i => i.p));
  let rest = items.filter(i => !bigSet.has(i.p)); const bins = [];
  for (let i = 0; rest.length && i < 500; i++) {
    const dir = cfg.sdir[k + '|' + i] || cfg.dir;
    const r = nest(rest, { ...cfg, dir }, SL, SW); if (!r.bins.length) break;
    const b = r.bins[0]; b.dir = dir; b.own = !!cfg.sdir[k + '|' + i]; bins.push(b);
    const got = new Set(b.used.map(u => u.p)); rest = rest.filter(x => !got.has(x.p));
  }
  return { bins, big };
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

// Стороны с кромкой в осях детали: b/t — длинные (вдоль длины L), l/r — короткие
function edgeSides(p) {
  if (p._sides) return p._sides;   // свой список деталей (cutlist.js)
  let e = []; try { e = edgesOf(p); } catch { e = []; }
  const longX = p.bb ? (p.bb.x1 - p.bb.x0) >= (p.bb.y1 - p.bb.y0) : true;
  const out = new Set();
  for (const x of e) {
    const sd = x.side; if (!sd || !'btlr'.includes(sd)) continue;
    out.add(longX ? sd : { l: 't', r: 'b', b: 'l', t: 'r' }[sd]);
  }
  return [...out];
}
const edgeTxt = p => { const e = edgeSides(p); if (!e.length) return ''; return e.map(x => x === 'b' || x === 't' ? 'Д' : 'Ш').sort().join(','); };
function sheetSvg(bin, SL, SW, cfg, color) {
  const t = cfg.trim, fs = Math.max(34, Math.min(SL, SW) * 0.032), V = cfg.vis || VIS, dash = { dash: `${V.lw * 6} ${V.lw * 4}`, dot: `${V.lw * 1.2} ${V.lw * 2.4}` }[V.ld] || 'none';
  let s = `<svg class="cut-svg" style="--cvl:${V.line};--cvw:${V.lw};--cvd:${dash};--cvt:${V.text};--cve:${V.edgeC}" viewBox="${-(fs * 1.4 + 10)} ${-(fs * 1.4 + 10)} ${SL + fs * 1.4 + 30} ${SW + fs * 1.4 + 30}" preserveAspectRatio="xMidYMid meet">
    <defs>${hatch('cutHatch', V.scr, V.scrC, V.scrB)}${hatch('cutOff', V.off, V.offC, V.offB)}</defs>
    <rect class="cut-sheet" x="0" y="0" width="${SL}" height="${SW}" fill="url(#cutHatch)"/>`;
  for (const o of bin.off || []) s += `<rect class="cut-offr" x="${t + o.x}" y="${t + o.y}" width="${o.w}" height="${o.h}" fill="url(#cutOff)"/>`;
  for (const u of bin.used) {
    const x = t + u.x, y = t + u.y, sz = `${fmtL(u.r ? u.W : u.L)}×${fmtL(u.r ? u.L : u.W)}`, f = Math.min(fs, u.h * 0.32, u.w / Math.max(4, sz.length) * 1.6);
    s += `<g data-pid="${esc(pidOf(u.p))}" data-r="${u.r ? 1 : 0}"><rect x="${x}" y="${y}" width="${u.w}" height="${u.h}" fill="${color}"/>`;
    // кромка: красная полоса вдоль кромлённой стороны (Д — длинные, Ш — короткие)
    const ew = Math.max(9, fs * 0.26) * (V.edgeW || 1), side = edgeSides(u.p);
    const seg = (x1, y1, x2, y2) => V.edge === 'none' || V.edge === 'text' ? '' : V.edge === 'line' || V.edge === 'dash' ? `<line class="cut-edge" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${ew * 0.7}"${V.edge === 'dash' ? ` stroke-dasharray="${ew * 2.4} ${ew * 1.4}"` : ''}/>` : `<line class="cut-edge" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${ew}"/><line class="cut-edge2" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${ew * 0.42}" stroke-dasharray="${ew * 1.6} ${ew * 1.6}"/>`;
    const o = ew / 2, X0 = x + o, X1 = x + u.w - o, Y0 = y + o, Y1 = y + u.h - o;
    for (const sd of side) {
      const q = u.r ? { b: 'R', t: 'L', l: 'B', r: 'T' }[sd] : { b: 'B', t: 'T', l: 'L', r: 'R' }[sd];
      if (q === 'B') s += seg(X0, Y1, X1, Y1); else if (q === 'T') s += seg(X0, Y0, X1, Y0);
      else if (q === 'L') s += seg(X0, Y0, X0, Y1); else if (q === 'R') s += seg(X1, Y0, X1, Y1);
    }
    if (V.edge === 'text' && side.length) for (const sd of side) {   // буквой «К» у кромлёной стороны
      const q = u.r ? { b: 'R', t: 'L', l: 'B', r: 'T' }[sd] : { b: 'B', t: 'T', l: 'L', r: 'R' }[sd], z = Math.min(fs * 0.7, u.h * 0.2, u.w * 0.2);
      s += `<text class="cut-edget" font-size="${z.toFixed(0)}" x="${q === 'L' ? x + z * 0.6 : q === 'R' ? x + u.w - z * 0.6 : x + u.w / 2}" y="${q === 'T' ? y + z * 0.95 : q === 'B' ? y + u.h - z * 0.2 : y + u.h / 2 + z * 0.35}">К</text>`;
    }
    if (f >= 10) s += `<text x="${x + u.w / 2}" y="${y + u.h / 2 - f * 0.15}" font-size="${f.toFixed(0)}">№${esc(u.p.n ?? '')}</text><text x="${x + u.w / 2}" y="${y + u.h / 2 + f * 0.95}" font-size="${(f * 0.8).toFixed(0)}">${sz}</text>`;
    const fg = figOf(u.p);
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
      <button data-vr>Вернуть обычный вид</button></div>`;
}
const opened = new Set();                              // раскрытые панели — чтобы перерисовка их не закрывала
export function renderCutting(root, model, meta = {}) {
  const cfg = load();
  const parts = (model.own || []).filter(p => p.k === 'p' && (p._list || !isRoom(p)) && p.L > 0 && p.W > 0 && p.t > 0);
  const groups = new Map();
  for (const p of parts) {
    const key = `${p.mat || 'Без материала'} · ${fmtL(p.t)} мм`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ p, L: p.L, W: p.W });   // длина — вдоль текстуры, как в Базисе
  }
  const keys = [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length);
  const rotOf = k => (cfg.mrot && k in cfg.mrot) ? !!cfg.mrot[k] : !!cfg.rot;
  const sizeOf = k => { const s = cfg.size[k]; return s && s.L > 0 && s.W > 0 ? s : { L: cfg.L, W: cfg.W }; };
  const date = new Date().toLocaleDateString('ru-RU');
  const res = keys.filter(k => !cfg.off.includes(k)).map((k, gi) => { const s = sizeOf(k); return { k, s, color: cfg.vis.fill === 'none' ? '#ffffff' : cfg.vis.fill === 'one' ? cfg.vis.color : cfg.vis.mc[k] || COLORS[gi % COLORS.length], rot: rotOf(k), ...nestSeq(groups.get(k), { ...cfg, rot: rotOf(k) }, s.L, s.W, k) }; });
  for (const r of res) for (const b of r.bins) { b.off = offcuts(b, r.s.L, r.s.W, cfg); b.edge = b.used.reduce((a, u) => a + edgeLen(u), 0) / 1000; b.cut = cutLen(b, cfg.kerf); }
  const total = res.reduce((a, r) => a + r.bins.length, 0) + 1;
  const head = (n, title, sub) => `<div class="sc-head sc-asm"><div class="sc-l">${logoHtml(meta.logo || 'base')}</div><h1>${esc(title)}</h1><div class="sc-r"><div class="sc-meta">лист ${n} из ${total} · ${date}<br>Карта раскроя</div></div></div><div class="sc-sub">${sub}</div>`;
  const subM = `Название: ${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · пропил ${cfg.kerf} мм · обрезка края ${cfg.trim} мм${keys.every(k => !rotOf(k)) ? ' · без поворота деталей' : ''} · крой: ${({ both: 'вдоль + поперёк', along: 'вдоль', across: 'поперёк' })[cfg.dir] || 'вдоль + поперёк'}`;
  const rows = res.map(r => {
    const a = r.bins.reduce((x, b) => x + b.used.reduce((y, u) => y + u.L * u.W, 0), 0) / 1e6, sa = r.bins.length * r.s.L * r.s.W / 1e6;
    const eL = r.bins.reduce((x, b) => x + b.edge, 0), cL = r.bins.reduce((x, b) => x + b.cut, 0);
    return `<tr><td>${esc(r.k)}${r.rot ? '' : ' <span class="muted">· без поворота</span>'}</td><td>${r.s.L} × ${r.s.W}</td><td>${groups.get(r.k).length}</td><td>${r.bins.length}</td><td>${f2(a)}</td><td>${sa ? f1(a / sa * 100) + ' %' : '—'}</td><td>${f1(eL)}</td><td>${f1(cL)}</td></tr>${r.big.length ? `<tr class="glue"><td colspan="8">↳ Не помещаются в лист: ${r.big.map(i => '№' + esc(i.p.n ?? '') + ' ' + fmtL(i.L) + '×' + fmtL(i.W)).join(', ')}</td></tr>` : ''}`;
  }).join('');
  let n = 1;
  const pages = [`<section class="sheet sc-sheet">${head(n, 'Раскрой: ' + model.name, subM)}
    <div class="sc-tabs"><h3>Сводка по материалам</h3><table class="sct"><thead><tr><th>Материал</th><th>Лист, мм</th><th>Деталей</th><th>Листов</th><th>Детали, м²</th><th>Использование</th><th>Кромка, м</th><th>Длина реза, м</th></tr></thead><tbody>${rows || '<tr><td colspan="8">Нет деталей для раскроя</td></tr>'}</tbody></table>
    <p class="cut-n">Размеры деталей — ${parts[0] && parts[0]._list ? 'из списка' : 'из Базиса'} (длина × ширина, фигурные детали — по габариту, отмечены пунктиром: «фиг.» — криволинейная или с вырезом, «фрез.» — с фрезеровкой или пазом). Кромка — толстая полоса с белым пунктиром по стороне детали. Длина реза — сумма резов листа, общий рез соседних деталей считается один раз. Проверьте раскрой перед распилом: направление текстуры учитывается только запретом поворота.</p></div>
    <div class="sc-foot">${n} / ${total}</div></section>`];
  const DIRS = [['both', 'Вдоль + поперёк'], ['along', 'Вдоль'], ['across', 'Поперёк']], dName = d => (DIRS.find(x => x[0] === d) || DIRS[0])[1].toLowerCase();
  const chunk = (l, k) => { const o = []; for (let i = 0; i < l.length; i += k) o.push(l.slice(i, i + k)); return o; };
  for (const r of res) r.bins.forEach((b, i) => {
    n++;
    // список рядом с картой: размер букв — чтобы поместился по высоте листа; больше 44 деталей — в два столбца
    const clN = b.used.length > 44 ? Math.ceil(b.used.length / 2) : b.used.length || 1, clF = Math.max(5.5, Math.min(10.5, (470 / clN - 2.8) / 1.22)).toFixed(1);
    const sk = r.k + '|' + i, own = cfg.sdir[sk];
    const dirSel = `<label class="cut-sdir noprint">Направление кроя этого листа <select data-sdir="${esc(sk)}"><option value="">как в настройках (${dName(cfg.dir)})</option>${DIRS.map(([v, t]) => `<option value="${v}"${own === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
    const offTxt = b.off.length ? b.off.map(o => `${fmtL(o.w)}×${fmtL(o.h)}`).join('<br>') : '—';
    const used = b.used.reduce((y, u) => y + u.L * u.W, 0) / (r.s.L * r.s.W) * 100;
    pages.push(`<section class="sheet sc-sheet">${head(n, `${r.k} — лист ${i + 1} из ${r.bins.length}`, `${subM.replace(/ · крой: [^·]*$/, '')} · крой: ${dName(b.dir || cfg.dir)} · лист ${r.s.L}×${r.s.W} · деталей ${b.used.length} · использование ${f1(used)} %`)}${dirSel}
      <div class="cut-body${b.used.length > 44 ? ' two' : ''}">${sheetSvg(b, r.s.L, r.s.W, cfg, r.color)}
        <div class="cut-list" style="--clf:${clF}px"><div class="cut-lt">${chunk(b.used.slice().sort((x, y) => (x.p.n || 0) - (y.p.n || 0)), clN).map(part => `<table class="sct"><thead><tr><th>№</th><th>Д × Ш</th><th>Кр.</th><th>Кр., м</th></tr></thead><tbody>${part.map(u => { const fg = figOf(u.p), el = edgeLen(u); return `<tr><td>${esc(u.p.n ?? '')}${fg ? ` <i class="cut-fgm">${fg}</i>` : ''}</td><td>${fmtL(u.L)}×${fmtL(u.W)}${u.r ? ' ↻' : ''}</td><td>${edgeTxt(u.p)}</td><td>${el ? f2(el / 1000) : ''}</td></tr>`; }).join('')}</tbody></table>`).join('')}</div>
          <table class="sct cut-tot"><tbody><tr><th>Кромка, м</th><td>${f2(b.edge)}</td></tr><tr><th>Длина реза, м</th><td>${f2(b.cut)}</td></tr><tr><th>Остатки, мм</th><td>${offTxt}</td></tr></tbody></table></div></div>
      <div class="sc-foot">${n} / ${total}</div></section>`);
  });
  root.innerHTML = `<div class="dochead noprint"><h1>Раскрой</h1><span class="muted">${esc(model.name)} · ${total} лист(ов)</span>
      <button class="primary" id="cutPrint">🖨 Печать / сохранить в PDF</button><button id="cutCsv" title="Список деталей для программ раскроя (Excel, Базис-Раскрой, Cutting)">⬇ CSV</button></div>
    <details class="asmset cutset noprint" open><summary>⚙ Настройки раскроя</summary>
      <div class="row"><label>Лист, мм <input type="number" data-k="L" value="${cfg.L}" min="300" max="6000" style="width:80px"> × <input type="number" data-k="W" value="${cfg.W}" min="300" max="3500" style="width:80px"></label>
        <label>Пропил, мм <input type="number" data-k="kerf" value="${cfg.kerf}" min="0" max="20" step="0.5" style="width:60px"></label>
        <label>Обрезка края, мм <input type="number" data-k="trim" value="${cfg.trim}" min="0" max="100" style="width:60px"></label>
        <label class="chk"><input type="checkbox" data-k="rot"${cfg.rot ? ' checked' : ''}> Можно поворачивать детали (для всех)</label>
        <label>Направление кроя <select data-k="dir">${[['both', 'Вдоль + поперёк'], ['along', 'Вдоль'], ['across', 'Поперёк']].map(([v, t]) => `<option value="${v}"${cfg.dir === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <p class="muted" style="margin:4px 0">Щёлкните деталь на карте кроя — она повернётся на 90°; ещё щелчок — вернётся. Толстая полоса с белым пунктиром по краю детали — кромка (видна и в чёрно-белой печати).${Object.keys(cfg.prot || {}).length ? ` Повёрнуто вручную: ${Object.keys(cfg.prot).length} — <a href="#" id="cutProtReset">сбросить</a>.` : ''}</p>
      <div class="bl">${keys.map((k, i) => { const s = cfg.size[k]; return `<div><label class="chk"><input type="checkbox" data-m="${i}"${cfg.off.includes(k) ? '' : ' checked'}> ${esc(k)} (${groups.get(k).length} дет.)</label>
        <span class="muted">лист</span> <input type="number" data-sl="${i}" value="${s ? s.L : ''}" placeholder="${cfg.L}" style="width:72px"> × <input type="number" data-sw="${i}" value="${s ? s.W : ''}" placeholder="${cfg.W}" style="width:72px">
        <label class="chk" title="Снимите, если у материала есть текстура и детали нельзя поворачивать"><input type="checkbox" data-mr="${i}"${rotOf(k) ? ' checked' : ''}> поворот</label>${cfg.vis.fill === 'mat' ? `<input type="color" data-mc="${i}" title="Цвет деталей этого материала" value="${cfg.vis.mc[k] || (res.find(r => r.k === k) || {}).color || '#dbeafe'}">` : ''}</div>`; }).join('')}</div>
      <button id="cutReset">Сбросить настройки</button></details>
    <details class="asmset cutset cutvis noprint" data-o="vis"><summary>🎨 Вид карт кроя</summary>${visHtml(cfg.vis)}</details>
    <details class="asmset cutset cncset noprint" data-o="cnc"><summary>⚙ ЧПУ: G-код (Nesting) и этикетки</summary><div class="cncbox"></div></details>
    <div class="cut-ann"><div class="sc cut">${pages.join('')}</div></div>`;
  const wrap = root.querySelector('.cut-ann');
  const akey = 'bqr-cut-ann:' + (model.name || '');
  initAnnotations(wrap, { get: () => { try { return JSON.parse(localStorage.getItem(akey)) || {}; } catch { return {}; } }, set: v => { try { localStorage.setItem(akey, JSON.stringify(v)); } catch { /* полно */ } } });
  // поворот одной детали щелчком по карте (не в режиме пометок)
  wrap.addEventListener('click', e => {
    if (wrap.classList.contains('ann-edit')) return;
    const g = e.target.closest('.cut-svg g[data-pid]'); if (!g) return;
    cfg.prot[g.dataset.pid] = g.dataset.r !== '1';
    save(cfg); const y = scrollY; renderCutting(root, model, meta); scrollTo(0, y);
  });
  wrap.addEventListener('change', e => {
    const sel = e.target.closest('select[data-sdir]'); if (!sel) return;
    const sk = sel.dataset.sdir, mat = sk.slice(0, sk.lastIndexOf('|'));
    if (sel.value) cfg.sdir[sk] = sel.value; else delete cfg.sdir[sk];
    // у следующих листов этого материала номера могут сдвинуться — их выбор сбрасываем
    const idx = +sk.slice(sk.lastIndexOf('|') + 1);
    for (const x of Object.keys(cfg.sdir)) if (x.startsWith(mat + '|') && +x.slice(x.lastIndexOf('|') + 1) > idx) delete cfg.sdir[x];
    save(cfg); const y = scrollY; renderCutting(root, model, meta); scrollTo(0, y);
  });
  try { initSheetZoom(root, wrap.querySelector('.sc')); } catch (e) { console.warn('zoom', e); }
  try { initSheetNav(wrap.querySelector('.sc')); } catch (e) { console.warn('nav', e); }
  const pr = root.querySelector('#cutProtReset'); if (pr) pr.onclick = e => { e.preventDefault(); cfg.prot = {}; save(cfg); renderCutting(root, model, meta); };
  const again = () => { save(cfg); const y = scrollY, sc = root.closest('.page'), sy = sc ? sc.scrollTop : 0; renderCutting(root, model, meta); scrollTo(0, y); if (sc) sc.scrollTop = sy; };
  root.querySelectorAll('details[data-o]').forEach(d => { d.ontoggle = () => { if (d.open) opened.add(d.dataset.o); else opened.delete(d.dataset.o); if (d.open && d.dataset.o === 'cnc') cnc(); }; if (opened.has(d.dataset.o)) d.open = true; });
  let cncOn = false;
  function cnc() {
    if (cncOn) return; cncOn = true; const el = root.querySelector('.cncbox');
    import('./cnc.js').then(m => m.cncPanel(el, { model, res, cfg, sides: edgeSides, partUrl: meta.partUrl, setKerf: v => { cfg.kerf = v; again(); } })).catch(e => { console.warn('cnc', e); el.innerHTML = '<p class="muted">Не загрузилось — обновите страницу.</p>'; });
  }
  const vb = root.querySelector('.cutvis');
  vb.onchange = e => { const k = e.target.dataset.v; if (!k) return; cfg.vis[k] = /^(lw|edgeW)$/.test(k) ? +e.target.value : e.target.value; again(); };
  vb.querySelector('[data-vr]').onclick = () => { cfg.vis = { ...VIS, mc: {} }; again(); };
  const set = root.querySelector('.asmset');
  set.onchange = e => {
    const t = e.target, d = t.dataset;
    if (d.mc) cfg.vis.mc[keys[+d.mc]] = t.value;
    else if (d.k === 'rot') { cfg.rot = t.checked; cfg.mrot = {}; }
    else if (d.k === 'dir') cfg.dir = t.value;
    else if (d.mr) { const k = keys[+d.mr]; cfg.mrot = cfg.mrot || {}; if (t.checked === !!cfg.rot) delete cfg.mrot[k]; else cfg.mrot[k] = t.checked; }
    else if (d.k) cfg[d.k] = num(t.value, 0, 6000, DEF[d.k]);
    else if (d.m) { const k = keys[+d.m]; cfg.off = cfg.off.filter(x => x !== k); if (!t.checked) cfg.off.push(k); }
    else if (d.sl || d.sw) {
      const i = +(d.sl || d.sw), k = keys[i], L = num(set.querySelector(`[data-sl="${i}"]`).value, 300, 6000, 0), W = num(set.querySelector(`[data-sw="${i}"]`).value, 300, 3500, 0);
      if (L && W) cfg.size[k] = { L, W }; else delete cfg.size[k];
    }
    save(cfg); const y = scrollY; renderCutting(root, model, meta); scrollTo(0, y);
  };
  root.querySelector('#cutReset').onclick = () => { save({}); renderCutting(root, model, meta); };
  root.querySelector('#cutPrint').onclick = () => {
    const st = document.createElement('style'); st.textContent = '@page { size: A4 landscape; margin: 7mm; }';
    document.head.appendChild(st); try { print(); } finally { st.remove(); }
  };
  root.querySelector('#cutCsv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['№', 'Название', 'Материал', 'Толщина', 'Длина', 'Ширина', 'Кол.'].map(q).join(';')];
    for (const p of parts) lines.push([p.n, p.name || p.label || '', p.mat || '', fmtL(p.t), fmtL(p.L), fmtL(p.W), 1].map(q).join(';'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `${model.name || 'Раскрой'} — раскрой.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}
