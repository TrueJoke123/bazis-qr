// Вкладка «Чертёж»: листы А1–А4 с видами изделия — спереди, слева, сверху, 3D-виды, взрыв-схема, разрезы, увеличенные места,
// рендер, выноски, QR на 3D-модель и основная надпись (штамп). Виды — точные проекции (js/planview.js), масштаб настоящий.
// Настройки: общие — bqr-dw, по модели — bqr-dw:<id> (первый лист — сам объект, остальные — more[], их отличия от общих — o),
// пометки режима «Редактировать» — bqr-dw-ann:<id>. Знаки — js/drawmarks.js, кнопки по бокам — js/drawtools.js.
import { planShot, planInfo, planMid, ISO } from './planview.js';
import { qrSvg } from './sheets.js';
import { initAnnotations } from './annotate.js';
import { initSheetZoom } from './sheetzoom.js';
import { hierPos, hasHier, cmpPos } from './model.js';
import { hwPlaced } from './hwset.js';
import { CT, CTN } from './assembly.js';
import { dimLine, innerDims, fitDims, rectDims, openSvg, calloutsSvg, coSvg, callWidth } from './drawmarks.js';
import { objSvg, txtHtml, table, logoBox, removable } from './drawobj.js';
import { secShot } from './secui.js';
import { flatSvg } from './section.js';
import { cutSections } from './sections.js';
import { drawingSVG } from './drawing.js';
import { drawTools } from './drawtools.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const load = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const FMT = { A1: [841, 594, 1.45], A2: [594, 420, 1.2], A3: [420, 297, 1], A4: [297, 210, 0.85] };       // ширина, высота, размер надписей
export const SCALES = [1, 2, 2.5, 4, 5, 10, 15, 20, 25, 40, 50, 75, 100];
const FINE = [0.2, 0.25, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15, 18, 20, 22, 25, 30, 35, 40, 45, 50, 60, 75, 100, 125, 150];   // масштабы при изменении размера вида за угол
export const VIEWS = [['front', 'Вид спереди'], ['left', 'Вид слева'], ['top', 'Вид сверху'], ['iso', '3D-вид'], ['render', 'Рендер']];
export const CUTS = [['left', 'поперёк ширины, от левого края', 'w'], ['top', 'по высоте, от низа', 'h'], ['front', 'вглубь, от переда', 'd']], LET = 'АБВГДЕЖИКЛМНПРСТ';
export const DEF = { fmt: 'A3', ori: '', stamp: 'gost', mode: 'line', iso: 'isoR', isoC: true, walls: 'auto', fac: true, hw: true, dims: 'all', inner: false, fit: false, dend: 'tick', dlin: 'thin', dpos: 'over', bd: false, fdim: false, bn: '', sp: false, opt: true, lg: true, lwk: 100, zl: true, fr: true, fw: 420, fh: 297, cp: false, ch: false, cb: false, ct: 'n', opn: false, caps: true, wh: false, zr: 'circle', tz: 100, qr: true, open: false, who: {}, col: {} };
export const COLORS = [['txt', 'Надписи', '#111111'], ['dim', 'Размеры', '#111111'], ['cut', 'Разрезы и их обозначения', '#111111'], ['sym', 'Символы: открывание, стены', '#111111'], ['call', 'Выноски', '#111111'], ['fit', 'Посадка на замер', '#1f9d55'], ['zoom', 'Увеличенные места', '#111111'], ['line', 'Линии видов', '#111111']];
const COMMON = new Set(['stamp', 'own', 'or', 'ow', 'col', 'who', 'wh', 'caps', 'zr', 'zl', 'tb', 'lwk']);                 // едины для всех листов
const n2 = v => +v.toFixed(2), mm = v => String(Math.round(v)), sc = n => n < 1 ? String(+(1 / n).toFixed(2)).replace('.', ',') + ':1' : '1:' + String(+(+n).toFixed(2)).replace('.', ',');
const near = k => FINE.reduce((a, b) => Math.abs(Math.log(b / k)) < Math.abs(Math.log(a / k)) ? b : a);
let shots = new Map(), shotsOf = null;
const UI = { id: null, s: 0, v: null, panel: '', tool: '', undo: [], redo: [], last: '' };             // что выбрано и история правок (до закрытия страницы)

// Границы шкафов → цепочка размеров; ближе min мм друг к другу — одна граница
function chain(list, i, lo, hi, min) {
  const e = [...new Set(list.flatMap(b => [b[i], b[i + 2]]))].filter(v => v > lo + min && v < hi - min).sort((a, b) => a - b), r = [lo];
  for (const v of e) if (v - r[r.length - 1] >= min) r.push(v);
  r.push(hi); return r.length > 2 ? r : null;
}
const areaB = b => (b[2] - b[0]) * (b[3] - b[1]);
// Проёмы между горизонтальными деталями (дно, полки, крышка) на разрезе поперёк ширины: [верх, низ]
function shelves(s) {
  const p = []; for (const c of s.caps) if (!c.room) for (const l of c.l) { const X = l.map(q => q[0]), Y = l.map(q => q[1]), w = Math.max(...X) - Math.min(...X), a = Math.min(...Y), b = Math.max(...Y); if (b - a < 60 && w > (s.box[2] - s.box[0]) * 0.35) p.push([a, b]); }
  p.sort((a, b) => a[0] - b[0]); const r = []; let e = null; for (const q of p) { if (e != null && q[0] - e >= 60) r.push([e, q[0]]); e = Math.max(e == null ? -1 : e, q[1]); }
  return r;
}
function band(x, y, w, h, st) {                              // условная стена или пол: линия и штриховка
  let d = ''; const v = w < h, L = v ? h : w, T = v ? w : h;
  for (let q = -T; q < L; q += st) { const a = Math.max(0, q), b = Math.min(L, q + T); d += v ? `M${n2(x + w - (a - q))} ${n2(y + a)}L${n2(x + w - (b - q))} ${n2(y + b)}` : `M${n2(x + a)} ${n2(y + h - (a - q))}L${n2(x + b)} ${n2(y + h - (b - q))}`; }
  return d;
}

const fixSheet = p => { for (const k of ['off', 'pos', 'vs', 'fs', 'wd', 'st', 'call', 'nd', 'cap', 'ddel', 'ds', 'tw', 'cpos', 'lw', 'hl', 'hn', 'dir']) if (!p[k] || typeof p[k] !== 'object') p[k] = {}; for (const k of ['isos', 'zooms', 'xv', 'scs', 'gr', 'tb', 'obj']) if (!Array.isArray(p[k])) p[k] = []; return p; };

export function renderDrawing(root, model, viewer, meta = {}) {
  const gk = 'bqr-dw', id = model.id || model.name || '', mk = gk + ':' + id, ak = gk + '-ann:' + id, cfg = { ...DEF, ...load(gk) }, per = fixSheet({ off: {}, sc: '', what: '', f: {}, ...load(mk) });
  if (!FMT[cfg.fmt] && cfg.fmt !== 'own') cfg.fmt = 'A3'; if (!per.sp || typeof per.sp !== 'object') per.sp = {}; if (!per.born) { per.born = new Date().toLocaleDateString('ru-RU'); save(mk, per); } if (!per.f || typeof per.f !== 'object') per.f = {}; if (!cfg.col || typeof cfg.col !== 'object') cfg.col = {}; if (!Array.isArray(per.more)) per.more = []; per.more.forEach(fixSheet);
  if (shotsOf !== model || !meta.keep) { shots = new Map(); shotsOf = model; }
  if (UI.id !== id) Object.assign(UI, { id, s: 0, v: null, panel: '', tool: '', undo: [], redo: [], last: '' });
  const sheets = [per, ...per.more]; UI.s = Math.min(UI.s, sheets.length - 1);
  // ---- запись и отмена
  const snap = () => { const { own, ...c } = cfg; return JSON.stringify([c, per, load(ak)]); }, put = () => { save(gk, cfg); save(mk, per); };
  const commit = () => { const s = snap(); if (UI.last && s !== UI.last) { UI.undo.push(UI.last); if (UI.undo.length > 60) UI.undo.shift(); UI.redo = []; } UI.last = s; put(); };
  const redraw = () => { const y = scroller(root); renderDrawing(root, model, viewer, { ...meta, keep: true, top: y.scrollTop }); }, again = () => { commit(); redraw(); };
  const back = (from, to) => { if (!from.length) return; to.push(UI.last); const s = from.pop(); UI.last = s; const [c, p, a] = JSON.parse(s); save(ak, a || {}); save(gk, cfg.own ? { ...c, own: cfg.own } : c); save(mk, p); redraw(); };

  const bgs = load(gk + '-bg:' + id), blocks = (model.blocks || []).filter(b => b && b !== '—'), rnd = (meta.render && meta.render()) || {}, hier = hasHier(model.own), posOf = p => String((hier && hierPos(p)) || (p.n ?? '')), asm = load('bqr-asm'); let hwu = null;
  const R = sheets.map((p, i) => sheetOf(p, i, sheets.length)), A = R[UI.s];
  if (!R[0].inf && sheets.length === 1) { root.innerHTML = '<div class="dochead"><h1>Чертёж</h1></div><p class="muted">В модели нет деталей для чертежа.</p>'; return; }
  if (UI.v && !(A.items || []).some(q => q.x.id === UI.v)) UI.v = null; if (UI.o && !A.p.obj.some(o => o.id === UI.o)) UI.o = null;
  if (!UI.last) UI.last = snap();

  function sheetOf(p, idx, total) {
    const C = { ...cfg, ...(idx ? p.o || {} : {}) }; if (!FMT[C.fmt] && C.fmt !== 'own') C.fmt = 'A3';
    if (p.what && !blocks.includes(p.what)) p.what = '';
    const only = p.what ? new Set((model.own || []).filter(q => q.block === p.what)) : null, face = +p.face || 0, inf = planInfo(viewer, only, face); if (!inf) return { p, C, items: [], html: '' };
    if (!Array.isArray(p.secs)) p.secs = idx ? [] : [{ v: 'left', at: planMid(viewer, only, face) }];
    const lim = v => Math.min(3000, Math.max(100, +v || 300)), fm = C.fmt === 'own' ? [lim(C.fw), lim(C.fh)] : FMT[C.fmt], [f0, f1, F0] = fm[2] ? fm : [...fm, n2(Math.min(1.8, Math.max(0.7, (fm[0] * fm[1] / 124740) ** 0.3)))], tall = C.ori === 'p' && C.fmt !== 'own', SW = tall ? f1 : f0, SH = tall ? f0 : f1, TZ = Math.min(200, Math.max(60, +C.tz || 100)) / 100, F = F0 * TZ, fs = 3 * F, real = C.walls !== 'no' && C.walls !== 'line' && inf.walls, sham = C.walls === 'line' || (C.walls === 'auto' && !inf.walls);
    const calls = C.cp || C.ch || C.cb, hasCall = x => calls && !x.url && (p.call[x.id] ?? (x.id === 'front' || !!x.iso ? 1 : 0)), canOpen = v => v === 'top' ? C.opt : C.opn && (v === 'front' || v === 'left' || /^iso/.test(v)), marksOf = x => hasCall(x) || C.sp || C.bn === 'on';
    if ((calls || C.sp || C.bn === 'on') && !hwu) hwu = hwPlaced(viewer.docModel || model);
    const blkSet = b => new Set((model.own || []).filter(q => q.block === b)), full = ({ b, ...o }) => ({ ...o, only: b ? blkSet(b) : only, hwu: o.marks ? hwu : null }), hls = Object.keys(p.hl).length ? p.hl : null;
    const shot = o => { const k = JSON.stringify([p.what, o]); if (!shots.has(k)) { let s = null; try { s = planShot(viewer, full(o)); } catch (e) { console.warn('чертёж', e); } shots.set(k, s); } return shots.get(k); };
    const base = { face, fac: C.fac, hw: C.hw, walls: real, px: C.fmt === 'A1' ? 3000 : 2200 };
    const styleOf = (vid, iso) => p.st[vid] || (iso && C.isoC && C.mode === 'line' ? 'color' : C.mode);
    const take = (x, o) => { const s = styleOf(x.id, x.iso); x.st = s; x.o = { ...base, color: s === 'color', ...(s === 'half' || s === 'halfc' ? { look: s } : {}), ...o, ...(x.b ? { b: x.b, noRoom: 1, walls: false } : {}), ...(hls ? { hl: hls } : {}), ...(x.iso && p.dir[x.id] ? { dir: p.dir[x.id] } : {}), ...(C.fdim && !x.iso && o.cut == null && !p.nd[x.id] ? { fd: 1 } : {}), ...(marksOf(x) ? { marks: 1 } : {}), ...(canOpen(o.view) && o.cut == null ? { open: 1 } : {}) }; x.s = shot(x.o); return x; };

    // ---- что стоит на листе
    const V = []; const on = k => !p.off[k];
    if (on('front')) V.push(take({ id: 'front', vw: 'front', row: 0, t: 'Вид спереди' }, { view: 'front' }));
    if (on('left')) V.push(take({ id: 'left', vw: 'left', row: 0, t: 'Вид слева' }, { view: 'left' }));
    p.secs.forEach((q, i) => { const L = LET[i % LET.length], len = inf[CUTS.find(c => c[0] === q.v)[2]], at = Math.min(len - 1, Math.max(1, +q.at || len / 2)); V.push(take({ id: 's' + i, row: 0, t: `${L}–${L}`, cut: { ...q, at, L } }, { view: q.v, cut: at })); });
    if (on('top')) V.push(take({ id: 'top', vw: 'top', row: 1, t: 'Вид сверху' }, { view: 'top' }));
    const G = V.filter(x => x.s), FX = [], iso = (vid, view, ex) => { const x = take({ id: vid, iso: true, ex, view, t: ex ? 'Взрыв-схема' : '3D-вид' }, { view, ...(ex ? { ex } : {}) }); if (x.s) { x.r = x.s.h / x.s.w; FX.push(x); } };
    if (on('iso')) iso('iso', C.iso, +p.isoEx || 0);
    const XV = p.xv.filter(q => blocks.includes(q.b)).map(q => { const i3 = !!ISO[q.v]; return take(i3 ? { id: q.id, iso: true, ex: +q.ex || 0, view: q.v, b: q.b, t: q.b + (q.ex ? ' · взрыв-схема' : '') } : { id: q.id, vw: q.v, b: q.b, t: `${q.b} · ${{ left: 'вид слева', top: 'вид сверху' }[q.v] || 'вид спереди'}` }, { view: q.v, ...(q.ex ? { ex: +q.ex } : {}) }); }).filter(x => x.s);
    for (const q of p.isos) iso(q.id, ISO[q.v] ? q.v : 'isoR', +q.ex || 0);
    if (on('render') && rnd.url) FX.push({ id: 'render', t: 'Рендер', url: rnd.url, r: 0.62 });
    // подписи выносок
    const isSP = C.sp ? removable(viewer, model, hwu, per.sp) : () => false;
    for (const x of [...G, ...FX, ...XV]) {
      if (C.sp && x.s && x.s.parts) x.sps = x.s.parts.filter(q => isSP(q.p)).map(q => ({ a: q.a, t: 'СП', c: 'p', k: 'sp:' + q.p.n }));
      const l = x.lab = []; if (!hasCall(x) || !x.s || !x.s.parts) continue; const cutT = t => t.length > 34 ? t.slice(0, 33) + '…' : t;
      if (C.cp) { const m = new Map(), min = 14 * (x.s.w / 400) ** 2; for (const q of x.s.parts) { const n = posOf(q.p), t = C.ct === 't' ? q.p.name || n : C.ct === 'nt' ? `${n} ${q.p.name || ''}`.trim() : n; if (!t || q.q < min) continue; const o = m.get(t); if (!o || q.q > o.q) m.set(t, { a: q.a, t: cutT(t), c: 'p', q: q.q, k: 'p:' + t }); } l.push(...[...m.values()].sort((a, b) => b.q - a.q).slice(0, 80)); }
      if (C.ch) { const m = new Map(); for (const u of x.s.hw) { const o = m.get(u.t); if (!o) m.set(u.t, { a: u.a, k: 'h:' + u.t, t: cutT(String(u.t).split(/[\r\n]/)[0]), c: 'h', z: u.z, n: 1 }); else { o.n++; if (u.z > o.z) { o.z = u.z; o.a = u.a; } } } l.push(...[...m.values()].slice(0, 40).map(o => ({ ...o, t: o.n > 1 ? `${o.t} — ${o.n} шт.` : o.t }))); }
      if (C.cb) l.push(...x.s.blk.map(q => ({ a: q.a, t: cutT(q.b), c: 'b', k: 'b:' + q.b })));
    }
    const cfs = 2.7 * F, cwOf = x => callWidth(x.lab || [], cfs);

    // ---- размещение: самый крупный масштаб, при котором всё помещается
    const st = C.stamp === 'gost' ? [185, 55] : C.stamp === 'simple' ? [185, 30] : C.stamp === 'own' && C.own ? [Math.min(SW - 25, C.ow || 185), (C.ow || 185) * (C.or || 0.3)] : [0, 0], qrS = C.qr && meta.url ? 30 : 0;
    const cts = CTN.map(n => [(CT[asm['ctk' + n]] || CT.tel), String(asm['ctv' + n] || '').trim()]).filter(c => c[1]), auth = String(asm.au || '').trim(), whoOn = C.wh && (auth || cts.length > 0), whoS = whoOn ? [Math.min(80, 8 + Math.max(auth.length * 1.9, 24, ...cts.map(c => c[1].length * 1.75 + 5))) * F0, (6 + cts.length * 5.2 + (auth ? 5 : 0)) * F0] : [0, 0];
    const X0 = 20, X1 = SW - 5, Y0 = 5, Y1 = SH - 5, D = 6.2 * F, wrap = SW - 25 - st[0] < (qrS ? qrS + 6 : 0) + whoS[0], up = wrap ? st[1] + 2 : 0;   // узкий лист: QR и конструктор — над штампом
    const zoneX = X1 - (wrap ? Math.max(st[0], (qrS ? qrS + 6 : 0) + whoS[0]) : st[0] + (qrS ? qrS + 6 : 0) + (whoOn ? whoS[0] + 4 : 0)), zoneY = Y1 - (wrap ? up + Math.max(qrS ? qrS + 8 : 0, whoS[1]) : Math.max(st[1], qrS ? qrS + 8 : 0, whoS[1])) - 2;   // zone — угол со штампом и QR
    const dv0 = x => p.nd[x.id] || C.dims === 'no' ? 0 : C.dims === 'all' ? 2 : 1;
    const mar = x => { const dv = dv0(x), wl = sham ? 4 : 0, cw = cwOf(x); return { l: 3 + dv * D + wl + cw, r: 4 + (x.vw === 'left' || x.cut ? 2 : 0) + cw, t: 6 * F + (x.vw === 'front' && dv === 2 ? D : 0), b: 3 + dv * D + (sham ? 4 : 0) }; };
    const NOf = (x, N) => +p.vs[x.id] || N;
    function place(N, need) {
      const rows = [[], []]; let R = [], ok = true;
      for (const x of G) { const k = NOf(x, N), m = mar(x); rows[x.row].push({ x, k, m, w: x.s.w / k, h: x.s.h / k }); }
      const lines = []; for (const r of rows) { let cur = null; for (const q of r) { const fw = q.m.l + q.w + q.m.r; if (!cur || cur.x + fw > X1 - 2) lines.push(cur = { x: X0 + 2, h: 0, q: [] }); if (X0 + 2 + fw > X1) ok = false; q.px = cur.x + q.m.l; cur.x += fw; cur.q.push(q); cur.h = Math.max(cur.h, q.m.t + q.h + q.m.b); } }
    // виды одного ряда стоят на общей линии низа (вид слева — на уровне вида спереди)
    let y = Y0 + 2; for (const l of lines) { const t = Math.max(...l.q.map(q => q.m.t)), hh = Math.max(...l.q.map(q => q.h)), b = Math.max(...l.q.map(q => q.m.b)); l.y = y; for (const q of l.q) { q.py = y + t + hh - q.h; if (q.py + q.h + q.m.b > zoneY && q.px + q.w + q.m.r > zoneX) ok = false; } l.h = t + hh + b; y += l.h; }
    if (y > Y1) ok = false;
      // 3D-виды и рендер — в самые большие свободные места справа от рядов
      let free = lines.map((l, i) => { const y1 = i === lines.length - 1 ? Y1 : l.y + l.h; return { x: l.x + 3, y: l.y, w: X1 - 3 - l.x - 3, h: (y1 > zoneY && X1 > zoneX ? Math.min(y1, zoneY) : y1) - l.y - 2 }; });
      if (lines.length) { const l = lines[lines.length - 1]; free.push({ x: l.x + 3, y: l.y, w: zoneX - l.x - 6, h: Y1 - l.y - 2 }); if (Y1 - y > 45) free.push({ x: X0 + 3, y, w: zoneX - X0 - 6, h: Y1 - y - 2 }); } else free.push({ x: X0 + 3, y: Y0 + 2, w: X1 - X0 - 6, h: zoneY - Y0 - 4 });
      let grid = null;
      const pd = x => { const c = cwOf(x); return c ? c + 3 : 0; }, fit = (f, x) => { const w = Math.min(f.w - 2 * pd(x), (f.h - 6 * F) / x.r); return w > 0 ? w * w * x.r : 0; }, hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, min = 50 * F0;
      if (!lines.length && FX.length > 1) {                          // лист только с 3D-видами: ровная сетка, виды одного размера
        for (const a of [{ x: X0 + 3, y: Y0 + 2, w: X1 - X0 - 6, h: zoneY - Y0 - 4 }, { x: X0 + 3, y: Y0 + 2, w: zoneX - X0 - 6, h: Y1 - Y0 - 4 }]) for (let c = 1; c <= FX.length; c++) { const r = Math.ceil(FX.length / c), W = a.w / c - 4, Hh = a.h / r - 2, k = Math.min(...FX.map(x => Math.min(W - 2 * pd(x), (Hh - 6 * F) / x.r))); if (!grid || k > grid.k) grid = { a, c, W, Hh, k }; }
      }
      FX.forEach((x, xi) => {
        if (grid && grid.k > 15) { const w = grid.k * (p.fs[x.id] || 100) / 100, cx = grid.a.x + (xi % grid.c) * grid.a.w / grid.c, cy = grid.a.y + Math.floor(xi / grid.c) * (grid.Hh + 2); R.push({ x, px: cx + (grid.a.w / grid.c - w) / 2, py: cy + 6 * F + Math.max(0, (grid.Hh - 6 * F - w * x.r) / 2), w, h: w * x.r }); return; }
        const f = free.filter(q => q.w > 20 && q.h > 20).sort((a, b) => fit(b, x) - fit(a, x))[0]; if (!f || !fit(f, x)) { ok = false; R.push({ x, px: X0 + 6, py: Y0 + 12, w: min, h: min * x.r }); return; }
        const left = FX.length - xi, nx = FX[xi + 1]; let box = f;
        if (FX.length === 2 && !xi) box = f.w > f.h * 1.5 && free.filter(q => q !== f && !hit(q, f) && fit(q, nx) > min * min * nx.r).length === 0 ? { ...f, w: f.w / 2 - 2 } : f;
        else if (left > 1) {                                       // несколько 3D-видов: свободное место делится поровну сеткой
          const others = free.filter(q => q !== f && !hit(q, f) && fit(q, nx) > min * min * nx.r).length, n = Math.max(1, left - others); let bs = 0, g = [1, 1];
          for (let a = 1; a <= n; a++) { const b = Math.ceil(n / a), s = fit({ w: f.w / a - 2, h: f.h / b - 2 }, x); if (s > bs) { bs = s; g = [a, b]; } } if (bs) box = { ...f, w: f.w / g[0] - 2, h: f.h / g[1] - 1 };
        }
        const fsz = (p.fs[x.id] || 100) / 100, w = Math.min(box.w - 2 * pd(x), (box.h - 6 * F) / x.r) * Math.min(1, fsz), W = w * Math.max(1, fsz); if (w < min && !p.fs[x.id]) ok = false;
        R.push({ x, px: box.x + Math.max(0, (box.w - W) / 2), py: box.y + 6 * F, w: W, h: W * x.r });
        const used = { x: box.x, y: box.y, w: box.w, h: Math.min(box.h, W * x.r + 8 * F) }; for (const q of free.slice()) if (hit(q, used)) { free.splice(free.indexOf(q), 1); if (q.x + q.w - used.x - used.w > 30) free.push({ ...q, x: used.x + used.w + 3, w: q.x + q.w - used.x - used.w - 3 }); if (q.y + q.h - used.y - used.h > 30) free.push({ ...q, y: used.y + used.h + 2, h: q.y + q.h - used.y - used.h - 2 }); }
      });
      return ok || !need ? { N, ok, items: [...lines.flatMap(l => l.q), ...R] } : null;
    }
    const froz = Object.keys(p.pos).length && +p.sn; let P = null;       // froz — после ручной расстановки масштаб листа больше не подбирается, виды стоят на местах
    if (+p.sc || froz) P = place(+p.sc || froz, false); else { for (const N of SCALES) if ((P = place(N, true))) break; P = P || place(SCALES[SCALES.length - 1], false); }
    for (const q of P.items) if (!q.x.s || q.x.iso) { if (+p.wd[q.x.id]) { const w = +p.wd[q.x.id]; q.h *= w / q.w; q.w = w; } }
    // виды отдельных блоков, сечения, пазы, криволинейные детали, списки — встают на самое свободное место
    const put1 = (x, w, r, k) => { const W = k ? w : +p.wd[x.id] || w; P.items.push({ x, w: W, h: W * r, ...(k ? { k } : {}) }); };
    for (const x of XV) { if (x.iso) put1(x, 70 * F0, x.r = x.s.h / x.s.w); else { const k = NOf(x, P.N); put1(x, x.s.w / k, x.s.h / x.s.w, k); } }
    for (const q of p.scs) {
      if (q.b && !blocks.includes(q.b)) continue; const key = JSON.stringify(['sec', q.b || p.what, q.s, q.m, C.fac, C.hw]); if (!shots.has(key)) { let s = null; try { s = secShot(viewer, q.b || p.what || '', q.s, { ratio: 0.8, px: 1100, m: q.m, opts: { view: () => 'isoR', mode: 'color', noFac: !C.fac, hw: C.hw, clear: true } }); } catch (e) { console.warn('сечение', e); } shots.set(key, s); }
      const s = shots.get(key); if (!s || !s.cut) continue; const nm = q.b ? ' · ' + q.b : ''; if (!(q.hide || {})['3']) put1({ id: q.id, sc: q, url: s.url, t: 'Сечение' + nm }, 80 * F0, s.ratio || 0.8);
      for (const f of Object.values(s.cut.flat)) if (f && f.box && !(q.hide || {})[f.a]) { const W = (f.box[2] - f.box[0]) / P.N + 12, Hh = (f.box[3] - f.box[1]) / P.N + 9; put1({ id: q.id + f.a, sc: q, ax: f.a, flat: f, t: `Разрез по ${f.a.toUpperCase()}: ${mm(f.at)} мм${nm}` }, Math.max(24, W), Hh / W); }
    }
    for (const q of p.gr) { const d = (model.own || []).find(o => String(o.n) === String(q.n)); if (!d) continue; const vb = s => { const m = s && /viewBox="([-\d.]+) ([-\d.]+) ([\d.]+) ([\d.]+)"/.exec(s); return m ? [+m[3], +m[4]] : [100, 60]; }, nm = `${posOf(d)} · ${d.name || 'Деталь'}`;
      if (q.k === 'cv') { const svg = drawingSVG(d).replace(/<rect [^>]*fill="#fff"\/>/, ''), [w, h] = vb(svg); put1({ id: q.id, cv: svg, vb: w, t: nm }, Math.min(110, Math.max(45, w / P.N * 1.2)) * F0, h / w); }
      else { const l = cutSections(d, 4); if (!l.length) continue; const V4 = l.map(s => vb(s.svg)), W = Math.max(...V4.map(v => v[0])), Hh = V4.reduce((a, v) => a + v[1] + 7, 0); put1({ id: q.id, gv: l, vbs: V4, W, H: Hh, t: 'Пазы и фрезеровка: ' + nm }, W * F0, Hh / W); } }
    for (const q of p.tb) { const fs1 = !C.fac && viewer.facadeSet ? viewer.facadeSet() : null, x = { id: q.id, tb: q, k: q.k, b: q.b || p.what || '', t: '', parts: (model.own || []).filter(o => (!only || only.has(o)) && !(fs1 && fs1.has(o))) }; x.tab = table(model, x, p, C, F0 * TZ); put1(x, x.tab.w, x.tab.h / x.tab.w); }
    if (C.lg) put1({ id: 'logo', logo: true, t: '' }, 46 * F0, meta.logo ? 0.4 : 0.13);
    // увеличенные места и конструктор
    const src = new Map(P.items.map(q => [q.x.id, q]));
    p.zooms = p.zooms.filter(z => z && Array.isArray(z.r)); p.zooms.forEach((z, i) => { const o = src.get(z.of); if (!o || !o.x.s) return; if (z.o && o.x.s.org && (z.o[0] !== o.x.s.org[0] || z.o[1] !== o.x.s.org[1])) { const d = [z.o[0] - o.x.s.org[0], z.o[1] - o.x.s.org[1]]; z.r = z.r.map((v, j) => n2(v + d[j % 2])); z.o = o.x.s.org.map(n2); } const k0 = o.k || o.x.s.w / o.w, k = +p.vs[z.id] || near(k0 / 2.5), L = LET[(p.secs.length + i) % LET.length]; P.items.push({ x: { id: z.id, zoom: z, t: L, L, src: o }, k, w: (z.r[2] - z.r[0]) / k, h: (z.r[3] - z.r[1]) / k }); });
    if (whoOn) { const w = +p.wd.who || whoS[0]; P.items.push({ x: { id: 'who', who: true, t: '' }, w, h: whoS[1] * w / whoS[0], px: wrap ? X1 - (qrS ? qrS + 6 : 0) - w - 2 : zoneX, py: Y1 - up - whoS[1] - 2 }); }
    const rect = q => { const [x, y] = p.pos[q.x.id] || [q.px, q.py], m = q.x.s && !q.x.iso ? mar(q.x) : { l: 1 + cwOf(q.x), r: 1 + cwOf(q.x), t: q.x.who || q.x.logo || q.x.tb ? 1 : 6 * F, b: 1 }; return [x - m.l, y - m.t, x + q.w + m.r, y + q.h + m.b]; };
    const placed = P.items.filter(q => p.pos[q.x.id] || (q.px != null && !(froz && !q.x.who))).map(rect);
    for (const q of P.items) if (!p.pos[q.x.id] && !(q.px != null && !(froz && !q.x.who))) {       // новому виду на расставленном листе и увеличенному месту — самое свободное место
      const busy = [...placed, [zoneX, zoneY, X1, Y1]], w0 = q.w, h0 = q.h; let res = null;
      for (const f of q.k || +p.wd[q.x.id] ? [1] : [1, 0.85, 0.7, 0.58]) {                        // не влезает — уменьшаем, но не мельче, чем читается
      q.w = w0 * f; q.h = h0 * f; q.px = 0; q.py = 0; const m = rect({ ...q, x: { ...q.x } }), W = m[2] - m[0], H = m[3] - m[1], dx = -m[0], dy = -m[1]; let best = null;
      for (let y = Y0 + 1; y <= Math.max(Y0 + 1, Y1 - H); y += 5) for (let x = X0 + 1; x <= Math.max(X0 + 1, X1 - W); x += 5) { let s = 0; for (const b of busy) s += Math.max(0, Math.min(x + W, b[2]) - Math.max(x, b[0])) * Math.max(0, Math.min(y + H, b[3]) - Math.max(y, b[1])); if (!best || s < best[0]) best = [s, x, y]; }
      if (!res || best[0] < res[0] * 0.5) res = [best[0], best[1] + dx, best[2] + dy, f, W * H]; if (res[0] < 1) break; }
      q.px = res[1]; q.py = res[2]; q.w = w0 * res[3]; q.h = h0 * res[3]; if (res[0] > res[4] * 0.08) P.full = true; placed.push(rect(q));
    }

    // ---- рисуем
    const lwOf = v => (+C.lwk || 100) / 100 * (+p.lw[v] || 1), DO = { ends: C.dend, line: C.dlin, pos: C.dpos };
    const body = (s, z, w, h, L1 = 1) => { const lw = n2(0.2 * F0 * L1);                                                 // сам вид без размеров: картинка и линии
      const by = new Map(); for (const l of s.lines) { const c = l.c || ''; by.set(c, (by.get(c) || '') + `M${n2(l[0] * z)} ${n2(l[1] * z)}L${n2(l[2] * z)} ${n2(l[3] * z)}`); }
      let g = [...by].map(([c, d]) => `<path d="${d}" stroke-width="${lw}"${c ? ` style="stroke:${c}"` : ''}/>`).join('') || `<path d="" stroke-width="${lw}"/>`;
      const cp = s.caps.map(c => c.l.map(l => 'M' + l.map(q => `${n2(q[0] * z)} ${n2(q[1] * z)}`).join('L') + 'Z').join('')).join(''); if (cp) g += `<path class="ct" d="${cp}" stroke-width="${n2(0.42 * F0 * L1)}"/>`;
      return `${s.url ? `<img src="${s.url}" alt="">` : ''}<svg class="dw-l" data-mm="${n2(1 / z)}" viewBox="0 0 ${n2(w)} ${n2(h)}">${g}</svg>`;
    };
    const H = '<i class="dw-h nw noprint" data-h="nw"></i><i class="dw-h ne noprint" data-h="ne"></i><i class="dw-h sw noprint" data-h="sw"></i><i class="dw-h se noprint" data-h="se"></i>';
    const viewHtml = q => {
      const { x, w, h, k } = q, pos = p.pos[x.id] || [q.px, q.py], own = p.cap[x.id], tw = k0 => p.tw[x.id + '|' + k0] || {}, L1 = lwOf(x.id), cnt = {}, cap = (t, a = '') => !C.caps && !x.zoom && !x.cut || tw('cap').h ? '' : `<div class="dw-cap" data-tk="cap" style="font-size:${n2(3.3 * F * (tw('cap').s || 1))}mm;top:${n2(-6 * F - (a || 0) + (tw('cap').y || 0))}mm;margin-left:${n2(tw('cap').x || 0)}mm;margin-right:${n2(-(tw('cap').x || 0))}mm">${own != null && own !== '' ? esc(own) : t}</div>`;
      const at = `style="left:${n2(pos[0])}mm;top:${n2(pos[1])}mm;width:${n2(w)}mm;height:${n2(h)}mm" data-v="${x.id}"`;
      const obj = fr => { q.fr = fr; return p.obj.filter(o => o.v === x.id && o.k !== 'txt').sort((a, c) => (a.k === 'hat' ? 0 : 1) - (c.k === 'hat' ? 0 : 1)).map(o => objSvg(o, fr, fs, C, idx === UI.s && UI.o === o.id)).join(''); }, over = o => `<svg class="dw-d" data-vk="${esc(x.id)}" viewBox="0 0 ${n2(w)} ${n2(h)}" style="--lw:${n2(L1)}">${o}</svg>`;
      const dm = (dir, a, b, at0, from, txt, f, o = {}) => { const k0 = `${o.g || ''}${o.c || ''}${dir}${txt}`, key = `${k0}#${cnt[k0] = (cnt[k0] || 0) + 1}`, id = x.id + '|' + key; return p.ddel[id] ? '' : dimLine(dir, a, b, at0, from, txt, f * (p.ds[id] || 1), { ...DO, ...o, k: key }); };
      if (x.logo) return `<div class="dw-v" ${at}>${logoBox(meta.logo, per.born, w)}${H}</div>`;
      if (x.tb) return `<div class="dw-v" ${at}>${x.tab.html(w)}${H}</div>`;
      if (x.flat) { const g = flatSvg(x.flat, w, h), m = /data-mm="([\d.]+)"/.exec(g); return `<div class="dw-v dw-gv" ${at}>${cap(esc(x.t))}${g}${over(obj({ z: m ? 1 / +m[1] : 1, o: [0, 0], real: !!m }))}${H}</div>`; }
      if (x.cv) return `<div class="dw-v dw-gv" ${at}>${cap(esc(x.t))}${x.cv}${over(obj({ z: w / x.vb, o: [0, 0], real: true }))}${H}</div>`;
      if (x.gv) return `<div class="dw-v dw-gv g" ${at}>${cap(esc(x.t))}${x.gv.map((g, i) => `<div style="height:${n2((x.vbs[i][1] + 7) / x.H * 100)}%"><div style="height:${n2(x.vbs[i][1] / (x.vbs[i][1] + 7) * 100)}%">${g.svg.replace(/style="width:[^"]*"/, `style="width:${n2(x.vbs[i][0] / x.W * 100)}%"`)}</div><small style="font-size:${n2(2.8 * w / x.W)}mm">${esc(g.text || '')}</small></div>`).join('')}${over(obj({ z: 1, o: [0, 0], real: false }))}${H}</div>`;
      if (x.who) { const e = n2(3 * F0 * w / whoS[0]); return `<div class="dw-v dw-who" ${at}><div style="font-size:${e}mm">${auth ? `<b>Конструктор: ${esc(auth)}</b>` : ''}${cts.map(([c, t]) => `<span title="${c[0]}"><svg viewBox="0 0 24 24" fill="currentColor">${c[1]}</svg>${esc(t)}</span>`).join('')}</div>${H}</div>`; }
      if (x.url) return `<div class="dw-v" ${at}>${cap(x.t)}<img src="${esc(x.url)}" alt="Рендер" class="dw-r">${over(obj({ z: w / 100, o: [0, 0], real: false }))}${H}</div>`;
      if (x.zoom) {
        const s = x.src.x.s, r = x.zoom.r, z = 1 / k, W = s.w * z, Hh = s.h * z, rel = x.src.x.iso ? `${x.L}` : `${x.L} (${sc(k)})`;
        return `<div class="dw-v dw-z${C.zr === 'circle' ? ' c' : ''}" ${at}>${cap(rel)}<div class="dw-zi"><div style="left:${n2(-r[0] * z)}mm;top:${n2(-r[1] * z)}mm;width:${n2(W)}mm;height:${n2(Hh)}mm">${body(s, z, W, Hh, L1)}</div></div>${over(obj({ z, o: [(s.org || [0, 0])[0] + r[0], (s.org || [0, 0])[1] + r[1]], s, iso: !!x.src.x.iso, real: true }))}${H}</div>`;
      }
      const s = x.s, z = w / s.w; let out = '', b = s.box.map(v => v * z), wl = 0; const isIso = !!x.iso, dims = !p.nd[x.id];
      if (!isIso) {
        if (sham) {                                              // условные стена и пол
          const T = 3; wl = T; let d = ''; const lx = x.vw === 'left' || (x.cut && x.cut.v === 'left'), tp = x.vw === 'top' || (x.cut && x.cut.v === 'top');
          if (tp) d += `M${n2(b[0] - 3)} ${n2(b[1])}H${n2(b[2] + 3)}`; else d += `M${n2(b[0] - (lx ? 0 : 3))} ${n2(b[3])}H${n2(b[2] + 3)}`; if (lx) d += `M${n2(b[0])} ${n2(b[1] - 3)}V${n2(b[3])}`;
          const hb = tp ? band(b[0] - 3, b[1] - T, b[2] - b[0] + 6, T, 1.6 * F0) : band(b[0] - (lx ? T : 3), b[3], b[2] - b[0] + 3 + (lx ? T : 3), T, 1.6 * F0) + (lx ? band(b[0] - T, b[1] - 3, T, b[3] - b[1] + 3, 1.6 * F0) : '');
          out += `<path class="sy" d="${d}" stroke-width="${n2(0.42 * F0)}"/><path class="sy" d="${hb}" stroke-width="${n2(0.1 * F0)}"/>`;
        }
        if (C.dims !== 'no' && dims) {
          const [x0, y0, x1, y1] = b, below = Math.max(s.walls || s.sw ? h : y1, y1) + wl, left = Math.min(s.walls || s.sw ? 0 : x0, x0) - wl, min = Math.max(20 * z, 2.2 * F) / z, A0 = Math.max(...s.blocks.map(areaB)), M = s.blocks.filter(q2 => areaB(q2) > A0 * 0.2), half = (s.box[1] + s.box[3]) / 2, all = C.dims === 'all', side = x.vw === 'left' || x.cut && x.cut.v === 'left', front = x.vw === 'front' || (x.cut && x.cut.v === 'front');
          const low = front ? M.filter(q2 => q2[3] > half) : M, high = front ? M.filter(q2 => q2[3] <= half) : [], cx = all && !side ? chain(low, 0, s.box[0], s.box[2], min) : null, cy = all && !side ? chain(M, 1, s.box[1], s.box[3], min) : null, ch = all && high.length && x.vw === 'front' ? chain(high, 0, s.box[0], s.box[2], min) : null;
          const row = (c, d, a0, from) => { for (let i = 1; i < c.length; i++) out += dm(d, c[i - 1] * z, c[i] * z, a0, from, mm(c[i] - c[i - 1]), fs * 0.9, { g: 'c' }); };
          if (cx) row(cx, 'h', below + D * 0.85, below); out += dm('h', x0, x1, below + D * (cx ? 1.85 : 0.85), below, mm(s.box[2] - s.box[0]), fs);
          if (cy) row(cy, 'v', left - D * 0.55, left); const sh = all && side && x.cut && !C.inner ? shelves(s) : [];           // на разрезе — высота проёмов между полками
          for (const [a, c] of sh) if ((c - a) * z > 1.6 * F) out += dm('v', a * z, c * z, left - D * 0.55, left, mm(c - a), fs * 0.9, { g: 'c' });
          out += dm('v', y0, y1, left - D * (cy || sh.length ? 1.55 : 0.55), left, mm(s.box[3] - s.box[1]), fs);
          if (ch) row(ch, 'h', Math.min(0, y0) - D * 0.35, Math.min(0, y0));
        }
        if (C.inner && dims && (x.vw === 'front' || x.cut)) out += innerDims(s, z, fs * 0.8, (...a) => dm(...a.slice(0, 7), { ...a[7], g: 'i' }), !!x.cut);
        if (C.fit && dims) { const b = s.box, far = 1e5, hz = y => [[-far, y], [far, y], [far, y + 9], [-far, y + 9]]; out += fitDims(s, z, fs * 0.9, dm, s.walls || x.b ? [] : x.vw === 'top' ? [hz(b[1] - 9)] : [hz(b[3])]); }
        if (C.bd && dims) out += rectDims(s.blocks, z, fs * 0.9, dm, 'bk'); if (C.fdim && dims && s.fcs) out += rectDims(s.fcs.map(q2 => q2.r), z, fs * 0.8, dm, 'fc', 0.3);
        // след секущей плоскости: на виде спереди — разрезы по ширине и высоте, на виде сверху — вглубь
        for (const v of V) { const c = v.cut; if (!c || !v.s || !(x.id === 'front' ? c.v !== 'front' : x.id === 'top' && c.v === 'front')) continue;
          const a = 7 * F0, vert = c.v === 'left', pp = (vert ? s.box[0] + c.at : c.v === 'top' ? s.box[3] - c.at : s.box[3] - c.at) * z, e0 = vert ? b[1] - 4 : b[0] - 4, e1 = vert ? b[3] + 3 : b[2] + 3, sg = c.v === 'left' ? 1 : c.v === 'top' ? 1 : -1;   // стрелка — куда смотрим
          const ln = (q0, q1) => vert ? `M${n2(pp)} ${n2(q0)}V${n2(q1)}` : `M${n2(q0)} ${n2(pp)}H${n2(q1)}`, ar = q0 => vert ? `M${n2(pp)} ${n2(q0)}h${n2(a * 0.7 * sg)}m${n2(-1.8 * sg)} -0.7l${n2(1.8 * sg)} 0.7l${n2(-1.8 * sg)} 0.7` : `M${n2(q0)} ${n2(pp)}v${n2(a * 0.7 * sg)}m-0.7 ${n2(-1.8 * sg)}l0.7 ${n2(1.8 * sg)}l0.7 ${n2(-1.8 * sg)}`;
          out += `<path class="ct" d="${ln(e0, e0 + a)}${ln(e1 - a, e1)}" stroke-width="${n2(0.6 * F0)}"/><path class="ct" d="${ar(e0 + 1)}${ar(e1 - 1)}" stroke-width="${n2(0.2 * F0)}"/>` + [e0 + 1, e1 - 1].map((q0, i) => vert ? `<text class="lt" x="${n2(pp - 2.6 * F0 * sg)}" y="${n2(q0 + (i ? 0 : 2.5 * F0))}" font-size="${n2(4 * F)}">${c.L}</text>` : `<text class="lt" x="${n2(q0 + (i ? 2.5 : -2.5) * F0)}" y="${n2(pp - 1)}" font-size="${n2(4 * F)}">${c.L}</text>`).join('');
        }
      }
      if (s.open) out += openSvg(s.open, z, F0 * L1, fs);
      if (C.bn === 'on' && s.blk) { const l = !isIso && s.bn ? s.bn.map((b0, i) => ({ b: b0, a: [(s.blocks[i][0] + s.blocks[i][2]) / 2, (s.blocks[i][1] + s.blocks[i][3]) / 2] })).filter(o => s.blk.some(b1 => b1.b === o.b)) : s.blk; for (const o of l) { const t = tw('bn:' + o.b); if (o.b && o.b !== '—' && !t.h) out += `<text class="bn" data-tk="${esc('bn:' + o.b)}" x="${n2(o.a[0] * z + (t.x || 0))}" y="${n2(o.a[1] * z + F + (t.y || 0))}" font-size="${n2(4 * F * (t.s || 1))}">${esc(o.b)}</text>`; } }
      for (const q2 of P.items) if (q2.x.zoom && q2.x.src === q) { const r = q2.x.zoom.r.map(v => v * z), cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, rx = (r[2] - r[0]) / 2, ry = (r[3] - r[1]) / 2; out += `${C.zr === 'circle' ? `<ellipse class="zm" cx="${n2(cx)}" cy="${n2(cy)}" rx="${n2(rx)}" ry="${n2(ry)}"/>` : `<rect class="zm" x="${n2(r[0])}" y="${n2(r[1])}" width="${n2(2 * rx)}" height="${n2(2 * ry)}"/>`}<text class="zt" x="${n2(r[2] + 2 * F)}" y="${n2(r[1])}" font-size="${n2(4 * F)}">${q2.x.L}</text>`; }
      if ((x.lab || []).length) { const m = mar(x), cw = cwOf(x); out += calloutsSvg(x.lab, z, isIso ? 0 : -(m.l - cw - 1), isIso ? w : w + 1, h, cfs, p.cpos[x.id]); }
      for (const o of x.sps || []) out += coSvg(o, o.a[0] * z, o.a[1] * z, o.a[0] * z + 4 * F, o.a[1] * z - 3.5 * F, 1, cfs, (p.cpos[x.id] || {})[o.k]);
      out += obj({ z, o: s.org || [0, 0], s, iso: isIso, real: true });
      const off = !isIso && k !== P.N; const upc = x.vw === 'front' && C.dims === 'all' && dims ? D : 0;
      return `<div class="dw-v" ${at}>${cap(esc(x.t) + (isIso ? '' : off ? ` <small>(${sc(k)})</small>` : ''), upc || (x.vw === 'top' && sham ? 2.6 : 0))}${body(s, z, w, h, L1)}<svg class="dw-d" data-vk="${esc(x.id)}" data-mm="${isIso ? '' : n2(1 / z)}" viewBox="0 0 ${n2(w)} ${n2(h)}" style="--lw:${n2(L1)}">${out}</svg>${isIso ? '<i class="dw-rot noprint" title="Потяните — модель повернётся"></i>' : ''}${H}</div>`;
    };
    const fld = { name: (model.name || '') + (p.what ? ' · ' + p.what : ''), num: model.order || '', mat: '', firm: meta.firm || '', lit: '', mass: '', date: new Date().toLocaleDateString('ru-RU'), ...per.f }, who = { dev: meta.author || '', ...cfg.who };
  const cell = (x, y, w, h, html, c = '', k = '') => `<div class="sx ${c}" style="left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm${k && p.tw['st|' + k] ? ';font-size:' + n2((/b1/.test(c) ? 6 : /b2/.test(c) ? 4.6 : /\bs\b/.test(c) ? 2.5 : 3.4) * (p.tw['st|' + k].s || 1)) + 'mm' : ''}"${k ? ` contenteditable="plaintext-only" spellcheck="false" data-f="${k}" title="Нажмите и впишите"` : ''}>${html}</div>`, E = (x, y, w, h, k, c = '') => cell(x, y, w, h, esc(k[0] === '@' ? who[k.slice(1)] || '' : fld[k] || ''), c, k);
  const COL = [7, 10, 23, 15, 10];
  const gost = () => { let r = ''; for (let i = 0; i < 5; i++) { let x = 0; COL.forEach((w, j) => { r += cell(x, i * 5, w, 5, i === 4 ? ['Изм.', 'Лист', '№ докум.', 'Подп.', 'Дата'][j] : '', 's'); x += w; }); }
    [['Разраб.', 'dev'], ['Пров.', 'chk'], ['Т. контр.', 'tch'], ['', 'x1'], ['Н. контр.', 'nor'], ['Утв.', 'app']].forEach(([t, k], i) => { const y = 25 + i * 5; r += cell(0, y, 17, 5, t, 's l') + E(17, y, 23, 5, '@' + k, 's l') + cell(40, y, 15, 5, '', 's') + E(55, y, 10, 5, 'd_' + k, 's'); });
    return r + E(65, 0, 120, 15, 'num', 'b1') + E(65, 15, 70, 25, 'name', 'b2') + E(65, 40, 70, 15, 'mat', 'm') + cell(135, 15, 15, 5, 'Лит.', 's') + cell(150, 15, 17, 5, 'Масса', 's') + cell(167, 15, 18, 5, 'Масштаб', 's') + E(135, 20, 15, 15, 'lit', 'm') + E(150, 20, 17, 15, 'mass', 'm') + cell(167, 20, 18, 15, (G.length ? sc(P.N) : '—'), 'm') + cell(135, 35, 20, 5, 'Лист ' + (idx + 1), 's') + cell(155, 35, 30, 5, 'Листов ' + total, 's') + E(135, 40, 50, 15, 'firm', 'm'); };
  const simple = () => cell(0, 0, 25, 7.5, 'Изделие', 's l') + E(25, 0, 95, 7.5, 'name', 'm l') + cell(0, 7.5, 25, 7.5, 'Заказ', 's l') + E(25, 7.5, 95, 7.5, 'num', 'm l') + cell(0, 15, 25, 7.5, 'Конструктор', 's l') + E(25, 15, 95, 7.5, '@dev', 'm l') + cell(0, 22.5, 25, 7.5, 'Компания', 's l') + E(25, 22.5, 95, 7.5, 'firm', 'm l') + cell(120, 0, 30, 7.5, 'Масштаб', 's l') + cell(150, 0, 35, 7.5, (G.length ? sc(P.N) : '—'), 'm') + cell(120, 7.5, 30, 7.5, 'Дата', 's l') + E(150, 7.5, 35, 7.5, 'date', 'm') + cell(120, 15, 30, 7.5, 'Формат', 's l') + cell(150, 15, 35, 7.5, C.fmt === 'own' ? `${SW}×${SH}` : C.fmt.replace('A', 'А'), 'm') + cell(120, 22.5, 30, 7.5, 'Лист', 's l') + cell(150, 22.5, 35, 7.5, `${idx + 1} из ${total}`, 'm');
    const stamp = !st[0] ? '' : `<div class="dw-st" style="width:${n2(st[0])}mm;height:${n2(st[1])}mm">${C.stamp === 'own' ? `<img src="${esc(C.own)}" alt="Штамп">` : C.stamp === 'gost' ? gost() : simple()}</div>`;
    const big = P.items.some(q => { const a = p.pos[q.x.id] || [q.px, q.py]; return a[0] < X0 || a[1] < Y0 || a[0] + q.w > X1 + 1 || a[1] + q.h > Y1 + 1; });
    const col = Object.entries(C.col).filter(([, v]) => /^#[0-9a-f]{6}$/i.test(v)).map(([k, v]) => `--c-${k}:${v}`).join(';');
    const views = P.items.map(viewHtml).join('');
    // пунктир от увеличиваемого места к его изображению: по касательным двух кругов (рамок)
    const links = () => {
      if (!C.zl) return ''; let d = ''; for (const q of P.items) if (q.x.zoom) {
        const o = q.x.src, a = p.pos[o.x.id] || [o.px, o.py], b = p.pos[q.x.id] || [q.px, q.py], z = o.w / o.x.s.w, r = q.x.zoom.r.map(v => v * z), A = [a[0] + (r[0] + r[2]) / 2, a[1] + (r[1] + r[3]) / 2, (r[2] - r[0]) / 2, (r[3] - r[1]) / 2], B = [b[0] + q.w / 2, b[1] + q.h / 2, q.w / 2, q.h / 2], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy); if (L < 1) continue;
        if (C.zr === 'circle') { const s = (A[2] - B[2]) / L; if (Math.abs(s) >= 1) continue; const t = Math.atan2(dy, dx), g = Math.acos(s); for (const e of [g, -g]) { const u = [Math.cos(t + e), Math.sin(t + e)]; d += `M${n2(A[0] + u[0] * A[2])} ${n2(A[1] + u[1] * A[2])}L${n2(B[0] + u[0] * B[2])} ${n2(B[1] + u[1] * B[2])}`; } }
        else for (const [sx, sy] of dx * dy >= 0 ? [[1, -1], [-1, 1]] : [[1, 1], [-1, -1]]) d += `M${n2(A[0] + sx * A[2])} ${n2(A[1] + sy * A[3])}L${n2(B[0] + sx * B[2])} ${n2(B[1] + sy * B[3])}`;
      }
      return d ? `<svg class="dw-ln" viewBox="0 0 ${SW} ${SH}"><path d="${d}"/></svg>` : '';
    };
    const html = `<div class="sc-sheet dw-sheet" data-ak="${idx ? 'Чертёж ' + p.id : 'Чертёж'}" data-i="${idx}" style="width:${SW}mm;height:${SH}mm${col ? ';' + col : ''}">${p.bg && bgs[p.bg] ? `<img class="dw-bg" src="${esc(bgs[p.bg])}" alt="">` : ''}${C.fr ? '<div class="dw-fr"></div>' : ''}${views}${links()}${p.obj.filter(o => o.k === 'txt').map(o => txtHtml(o, F, idx === UI.s && UI.o === o.id)).join('')}
      ${qrS ? `<div class="dw-qr" style="right:${n2(SW - X1 + (wrap ? 2 : st[0] + (st[0] ? 3 : 2)))}mm${up ? `;bottom:${n2(8 + up)}mm` : ''}">${qrSvg(meta.url)}<small>3D-модель</small></div>` : ''}${stamp}</div>`;
    return { p, C, idx, inf, only, face, SW, SH, P, items: P.items, G, FX, big, froz, html, N: P.N, styleOf, hasCall, X0, X1, Y0, Y1, F, F0, full, pages: 1 };
  }

  const nameOf = i => sheets[i].name || 'Лист ' + (i + 1);
  root.innerHTML = `<div class="dochead noprint"><h1>Чертёж</h1><span class="muted">${esc(model.name)} · ${A.C.fmt === 'own' ? A.SW + ' × ' + A.SH : A.C.fmt.replace('A', 'А')}${A.C.ori === 'p' ? ' книжный' : ''} ${A.G && A.G.length ? ' · масштаб ' + sc(A.N) : ''}${sheets.length > 1 ? ` · листов ${sheets.length}` : ''}</span><button class="primary" id="dwPrint">🖨 Печать в PDF</button></div>
    <p class="muted noprint">Нажмите на вид, чтобы выбрать его: тяните — переместится, за угол — изменит размер. Слева — инструменты, справа — настройки. Клетки штампа заполняются прямо на листе. Вкладку видите только вы.</p>
    <p class="noprint dw-hint" hidden></p>
    <div class="dw-tabs noprint" role="tablist">${sheets.map((q, i) => `<span class="${i === UI.s ? 'on' : ''}"><button type="button" role="tab" aria-selected="${i === UI.s}" data-sh="${i}">${esc(nameOf(i))}</button>${i ? `<button type="button" class="x" data-shx="${i}" title="Удалить лист" aria-label="Удалить лист ${i + 1}">✕</button>` : ''}</span>`).join('')}<button type="button" class="add" id="dwAdd">＋ Лист</button></div>
    ${R.some(r => r.P && r.P.full) ? '<p class="noprint dw-warn">На листе не осталось свободного места — новое встало поверх видов. Передвиньте его, уменьшите за угол, возьмите лист больше или добавьте ещё один лист.</p>' : ''}
    ${R.filter(r => r.P && (r.big || !r.P.ok) && !r.froz).map(r => `<p class="noprint dw-warn">${sheets.length > 1 ? esc(nameOf(r.idx)) + ': при' : 'При'} масштабе ${sc(r.N)} виды не помещаются на лист целиком или накладываются. Выберите масштаб мельче, лист больше или уберите часть видов.</p>`).join('')}
    <div class="dw-wrap"><nav class="dw-tl noprint" aria-label="Инструменты"></nav><div class="sc bwx">${R.map(r => r.html).join('')}</div><nav class="dw-tr noprint" aria-label="Настройки"></nav><div class="dw-pn noprint" hidden></div></div>`;

  // ---- управление
  const all = (q, ev, fn) => root.querySelectorAll(q).forEach(el => { el[ev] = e => fn(el, e); }), $ = q => root.querySelector(q);
  // после ручной правки остальные виды листа остаются на своих местах
  const freeze = (r = A) => { const p = r.p; if (!Object.keys(p.pos).length || !p.sn) p.sn = r.N; for (const q of r.items) { if (!p.pos[q.x.id]) p.pos[q.x.id] = [n2(q.px), n2(q.py)]; if (!q.k && !q.x.zoom && !p.wd[q.x.id]) p.wd[q.x.id] = n2(q.w); } };
  const setK = (k, v) => { if (UI.s && !COMMON.has(k)) { A.p.o = { ...(A.p.o || {}), [k]: v }; } else cfg[k] = v; };
  const resize = (r, q, w, keep) => { freeze(r); const p = r.p, vid = q.x.id, a = p.pos[vid]; let f; if (q.k) { const k = near(q.k * q.w / w); f = q.k / k; p.vs[vid] = k; } else { f = w / q.w; p.wd[vid] = n2(w); } if (keep) p.pos[vid] = [n2(a[0] + (keep.includes('w') ? q.w * (1 - f) : keep === 'c' ? q.w * (1 - f) / 2 : 0)), n2(a[1] + (keep.includes('n') ? q.h * (1 - f) : keep === 'c' ? q.h * (1 - f) / 2 : 0))]; };
  const uid = c => c + Date.now().toString(36);
  const api = { root, UI, cfg, per, A, R, sheets, blocks, rnd, meta, model, asm, near, sc, again, redraw, commit, freeze, resize, setK, uid, nameOf,
    undo: () => back(UI.undo, UI.redo), redo: () => back(UI.redo, UI.undo), mid: () => planMid(viewer, A.only, A.face), viewer, shoot: (r, q, o) => { try { return planShot(viewer, { ...r.full({ ...q.x.o, marks: 0, open: 0, fd: 0 }), ...o }); } catch (e) { console.warn(e); return null; } },
    hwu: () => hwu || (hwu = hwPlaced(viewer.docModel || model)), dropMove: (r, k) => { const a = load(ak), s = a[r.idx ? 'Чертёж ' + r.p.id : 'Чертёж'], m = s && s.m, i = k.indexOf('|'), n = `S${k.slice(0, i)}:${k.slice(i + 1)}:1`; if (m && m[n]) { delete m[n]; save(ak, a); } },
    bgs, saveBg: (k, src) => { if (src) bgs[k] = src; else delete bgs[k]; return save(gk + '-bg:' + id, bgs); }, picture, forget: (p, v) => { for (const k of ['pos', 'vs', 'wd', 'cap', 'st', 'call', 'nd', 'lw', 'cpos', 'dir']) delete p[k][v]; for (const k of ['ddel', 'ds', 'tw']) for (const n of Object.keys(p[k])) if (n.startsWith(v + '|')) delete p[k][n]; p.obj = p.obj.filter(o => o.v !== v); }, saveAsm: v => { save('bqr-asm', Object.assign(load('bqr-asm'), v)); },
    addRender: () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files[0]; if (!f) return; const r = new FileReader(); r.onload = async () => { try { await meta.putRender(r.result); delete A.p.off.render; again(); } catch (e) { meta.toast && meta.toast('Не получилось: ' + e.message); } }; r.readAsDataURL(f); }; i.click(); },
    ownStamp: async f => { try { const q = await picture(f); Object.assign(cfg, { own: q.src, or: q.r, ow: cfg.ow || 185 }); if (!save(gk, cfg)) throw new Error('память браузера заполнена'); again(); } catch (e) { meta.toast && meta.toast('Штамп не загрузился: ' + e.message); } },
    delSheet: i => { const p = per.more[i - 1], a = load(ak); per.more.splice(i - 1, 1); if (UI.s >= i) UI.s = Math.max(0, UI.s - 1); UI.v = null; if (a['Чертёж ' + p.id]) { delete a['Чертёж ' + p.id]; save(ak, a); } again(); } };
  all('.dw-st [data-f]', 'onblur', el => { const k = el.dataset.f, t = el.textContent.trim().slice(0, 200); if (k[0] === '@') cfg.who = { ...cfg.who, [k.slice(1)]: t }; else per.f[k] = t; commit(); root.querySelectorAll(`.dw-st [data-f="${k}"]`).forEach(x => { if (x !== el) x.textContent = t; }); });
  all('.dw-st [data-f]', 'onkeydown', (el, e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
  $('#dwPrint').onclick = () => { const s = document.createElement('style'); s.textContent = drawPages(root); document.head.appendChild(s); try { print(); } finally { setTimeout(() => s.remove(), 1000); } };
  const tl = drawTools(api);
  try { initAnnotations(root, { get: () => load(ak), set: v => { const ok = save(ak, v); commit(); tl.bars(); return ok; } }); } catch (e) { console.warn('annotate', e); }
  try { initSheetZoom(root, $('.sc')); } catch (e) { console.warn('zoom', e); }
  if (meta.top != null) scroller(root).scrollTop = meta.top;
}
// Правила страниц для печати: у каждого листа свой размер бумаги
export function drawPages(root, first = true) {
  const l = [...root.querySelectorAll('.dw-sheet')].map(s => [s.dataset.i, s.style.width, s.style.height]); if (!l.length) return '';
  return (first ? `@page { size: ${l[0][1]} ${l[0][2]}; margin: 0; } @media print { html, body { page: dw0 !important; } }` : '') + l.map(([i, w, h]) => `@page dw${i} { size: ${w} ${h}; margin: 0; } @media print { .dw-sheet[data-i="${i}"], .sc-zw:has(> .dw-sheet[data-i="${i}"]) { page: dw${i} !important; } }`).join(' ');
}
const scroller = el => { let p = el; while (p && p !== document.body && p.scrollHeight - p.clientHeight < 40) p = p.parentElement; return p && p !== document.body ? p : document.scrollingElement; };
// Картинка штампа: до 1800 px в ширину, линии чёткие (PNG), тяжёлая — JPEG
function picture(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('это не картинка')); };
    im.onload = () => { const w0 = im.naturalWidth || 1800, h0 = im.naturalHeight || 540, k = Math.min(1, 1800 / w0), c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); let s = c.toDataURL('image/png'); for (let q = 0.9; s.length > 280000 && q > 0.3; q -= 0.15) s = c.toDataURL('image/jpeg', q); res({ src: s, r: c.height / c.width }); };
    im.src = u;
  });
}
