// Вкладка «Чертёж»: общий чертёж изделия на одном листе А1, А2 или А3 — вид спереди, слева, сверху и 3D-вид, стены,
// разрезы, рендер, QR на 3D-модель и основная надпись (штамп). Виды — точные проекции (js/planview.js), масштаб настоящий.
// Настройки: общие — bqr-dw, по модели — bqr-dw:<id>, пометки режима «Редактировать» — bqr-dw-ann:<id>.
import { planShot, planInfo, planMid } from './planview.js';
import { qrSvg } from './sheets.js';
import { initAnnotations } from './annotate.js';
import { initSheetZoom } from './sheetzoom.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const load = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const FMT = { A1: [841, 594, 1.45], A2: [594, 420, 1.2], A3: [420, 297, 1] };       // ширина, высота, размер надписей
const SCALES = [1, 2, 2.5, 4, 5, 10, 15, 20, 25, 40, 50, 75, 100], STAMPS = [['gost', 'ГОСТ 2.104, форма 1'], ['simple', 'Простой'], ['own', 'Свой (картинка)'], ['none', 'Без штампа']];
const VIEWS = [['front', 'Вид спереди'], ['left', 'Вид слева'], ['top', 'Вид сверху'], ['iso', '3D-вид'], ['render', 'Рендер']];
const CUTS = [['left', 'поперёк ширины, от левого края', 'w'], ['top', 'по высоте, от низа', 'h'], ['front', 'вглубь, от переда', 'd']], LET = 'АБВГДЕЖИКЛМНПРСТ';
const DEF = { fmt: 'A3', stamp: 'gost', mode: 'line', iso: 'isoR', isoC: true, walls: 'auto', fac: true, hw: true, dims: 'all', tz: 100, qr: true, open: false, who: {} };
const opts = (l, c) => l.map(([v, t]) => `<option value="${v}"${String(v) === String(c) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const n2 = v => +v.toFixed(2), mm = v => String(Math.round(v)), sc = n => '1:' + String(n).replace('.', ',');
let shots = new Map(), shotsOf = null;

// Числа и линии размеров, мм листа. dir 'h' — под или над видом, 'v' — слева
function dimLine(dir, a, b, at, from, txt, fs) {
  const t = fs * 0.32, h = dir === 'h', P = (u, w) => h ? `${n2(u)} ${n2(w)}` : `${n2(w)} ${n2(u)}`, s = Math.sign(at - from) || 1, m = (a + b) / 2, narrow = b - a < txt.length * fs * 0.62;
  const d = `M${P(a, from + s * 0.8)}L${P(a, at + s * 1.2)}M${P(b, from + s * 0.8)}L${P(b, at + s * 1.2)}M${P(a - 0.9, at)}L${P(b + 0.9, at)}`, k = `M${n2(h ? a - t : at - t)} ${n2(h ? at + t : a + t)}l${n2(2 * t)} ${n2(-2 * t)}M${n2(h ? b - t : at - t)} ${n2(h ? at + t : b + t)}l${n2(2 * t)} ${n2(-2 * t)}`;
  const size = narrow ? Math.max(fs * 0.6, Math.min(fs, (b - a) / (txt.length * 0.62))) : fs;
  return `<path class="dl" d="${d}"/><path class="dk" d="${k}"/>` + (h ? `<text x="${n2(m)}" y="${n2(at - 0.7)}" font-size="${n2(size)}">${txt}</text>` : `<text transform="translate(${n2(at - 0.7)} ${n2(m)}) rotate(-90)" font-size="${n2(size)}">${txt}</text>`);
}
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

export function renderDrawing(root, model, viewer, meta = {}) {
  const gk = 'bqr-dw', id = model.id || model.name || '', mk = gk + ':' + id, cfg = { ...DEF, ...load(gk) }, per = { off: {}, pos: {}, vs: {}, fs: {}, f: {}, sc: '', what: '', ...load(mk) };
  if (!FMT[cfg.fmt]) cfg.fmt = 'A3'; for (const k of ['off', 'pos', 'vs', 'fs', 'f']) if (!per[k] || typeof per[k] !== 'object') per[k] = {};
  if (shotsOf !== model || !meta.keep) { shots = new Map(); shotsOf = model; }
  const blocks = (model.blocks || []).filter(b => b && b !== '—'); if (per.what && !blocks.includes(per.what)) per.what = '';
  const only = per.what ? new Set((model.own || []).filter(p => p.block === per.what)) : null, inf = planInfo(viewer, only, +per.face || 0), again = () => { const y = scroller(root); save(gk, cfg); save(mk, per); renderDrawing(root, model, viewer, { ...meta, keep: true, top: y.scrollTop }); };
  if (!inf) { root.innerHTML = '<div class="dochead"><h1>Чертёж</h1></div><p class="muted">В модели нет деталей для чертежа.</p>'; return; }
  if (!Array.isArray(per.secs)) per.secs = [{ v: 'left', at: planMid(viewer, only, +per.face || 0) }];
  const [SW, SH, F0] = FMT[cfg.fmt], TZ = Math.min(200, Math.max(60, +cfg.tz || 100)) / 100, F = F0 * TZ, fs = 3 * F, real = cfg.walls !== 'no' && cfg.walls !== 'line' && inf.walls, sham = cfg.walls === 'line' || (cfg.walls === 'auto' && !inf.walls);
  const shot = o => { const k = JSON.stringify([per.what, o]); if (!shots.has(k)) { let s = null; try { s = planShot(viewer, { ...o, only }); } catch (e) { console.warn('чертёж', e); } shots.set(k, s); } return shots.get(k); };
  const base = { fac: cfg.fac, hw: cfg.hw, walls: real, color: cfg.mode === 'color', px: cfg.fmt === 'A1' ? 3000 : 2200 }, rnd = (meta.render && meta.render()) || {};

  // ---- что стоит на листе
  const V = []; const on = k => !per.off[k];
  if (on('front')) V.push({ id: 'front', row: 0, t: 'Вид спереди', s: shot({ face: +per.face || 0, ...base, view: 'front' }) });
  if (on('left')) V.push({ id: 'left', row: 0, t: 'Вид слева', s: shot({ face: +per.face || 0, ...base, view: 'left' }) });
  per.secs.forEach((q, i) => { const L = LET[i % LET.length], len = inf[CUTS.find(c => c[0] === q.v)[2]], at = Math.min(len - 1, Math.max(1, +q.at || len / 2)); V.push({ id: 's' + i, row: 0, t: `${L}–${L}`, cut: { ...q, at, L }, s: shot({ face: +per.face || 0, ...base, view: q.v, cut: at }) }); });
  if (on('top')) V.push({ id: 'top', row: 1, t: 'Вид сверху', s: shot({ face: +per.face || 0, ...base, view: 'top' }) });
  const G = V.filter(x => x.s); const FX = [];
  if (on('iso')) { const s = shot({ face: +per.face || 0, ...base, view: cfg.iso, color: cfg.isoC || cfg.mode === 'color' }); if (s) FX.push({ id: 'iso', t: '3D-вид', s, r: s.h / s.w }); }
  if (on('render') && rnd.url) FX.push({ id: 'render', t: 'Рендер', url: rnd.url, r: 0.62 });

  // ---- размещение: самый крупный масштаб, при котором всё помещается
  const st = cfg.stamp === 'gost' ? [185, 55] : cfg.stamp === 'simple' ? [185, 30] : cfg.stamp === 'own' && cfg.own ? [Math.min(SW - 25, cfg.ow || 185), (cfg.ow || 185) * (cfg.or || 0.3)] : [0, 0], qrS = cfg.qr && meta.url ? 30 : 0;
  const X0 = 20, X1 = SW - 5, Y0 = 5, Y1 = SH - 5, zoneX = X1 - st[0] - (qrS ? qrS + 6 : 0), zoneY = Y1 - Math.max(st[1], qrS ? qrS + 8 : 0) - 2, D = 6.2 * F;   // zone — угол со штампом и QR
  const mar = x => { const dv = cfg.dims === 'no' ? 0 : cfg.dims === 'all' ? 2 : 1, wl = sham ? 4 : 0; return { l: 3 + dv * D + wl, r: 4 + (x.id === 'left' || x.cut ? 2 : 0), t: 6 * F + (x.id === 'front' && dv === 2 ? D : 0), b: 3 + dv * D + (sham ? 4 : 0) }; };
  const NOf = (x, N) => +per.vs[x.id] || N;
  function place(N, need) {
    const rows = [[], []]; let R = [], ok = true;
    for (const x of G) { const k = NOf(x, N), m = mar(x); rows[x.row].push({ x, k, m, w: x.s.w / k, h: x.s.h / k }); }
    const lines = []; for (const r of rows) { let cur = null; for (const q of r) { const fw = q.m.l + q.w + q.m.r; if (!cur || cur.x + fw > X1 - 2) lines.push(cur = { x: X0 + 2, h: 0, q: [] }); if (X0 + 2 + fw > X1) ok = false; q.px = cur.x + q.m.l; cur.x += fw; cur.q.push(q); cur.h = Math.max(cur.h, q.m.t + q.h + q.m.b); } }
    // виды одного ряда стоят на общей линии низа (вид слева — на уровне вида спереди)
    let y = Y0 + 2; for (const l of lines) { const t = Math.max(...l.q.map(q => q.m.t)), hh = Math.max(...l.q.map(q => q.h)), b = Math.max(...l.q.map(q => q.m.b)); l.y = y; for (const q of l.q) { q.py = y + t + hh - q.h; if (q.py + q.h + q.m.b > zoneY && q.px + q.w + q.m.r > zoneX) ok = false; } l.h = t + hh + b; y += l.h; }
    if (y > Y1) ok = false;
    // 3D-вид и рендер — в самые большие свободные места справа от рядов
    const free = lines.map((l, i) => { const y1 = i === lines.length - 1 ? Y1 : l.y + l.h; return { x: l.x + 3, y: l.y, w: X1 - 3 - l.x - 3, h: (y1 > zoneY && X1 > zoneX ? Math.min(y1, zoneY) : y1) - l.y - 2 }; });
    if (lines.length) { const l = lines[lines.length - 1]; free.push({ x: l.x + 3, y: l.y, w: zoneX - l.x - 6, h: Y1 - l.y - 2 }); if (Y1 - y > 45) free.push({ x: X0 + 3, y, w: zoneX - X0 - 6, h: Y1 - y - 2 }); } else free.push({ x: X0 + 3, y: Y0 + 2, w: X1 - X0 - 6, h: zoneY - Y0 - 4 });
    const fit = (f, x) => { const w = Math.min(f.w, (f.h - 6 * F) / x.r); return w * w * x.r; }, hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, min = 50 * F0;
    for (const x of FX) {
      const f = free.filter(q => q.w > 20 && q.h > 20).sort((a, b) => fit(b, x) - fit(a, x))[0]; if (!f) { ok = false; R.push({ x, px: X0 + 6, py: Y0 + 12, w: min, h: min * x.r }); continue; }
      const two = FX.length > 1 && x === FX[0] && f.w > f.h * 1.5, box = two && free.filter(q => q !== f && !hit(q, f) && fit(q, FX[1]) > min * min * FX[1].r).length === 0 ? { ...f, w: f.w / 2 - 2 } : f;
      const w = Math.min(box.w, (box.h - 6 * F) / x.r) * Math.min(1, (per.fs[x.id] || 100) / 100), W = w * Math.max(1, (per.fs[x.id] || 100) / 100); if (w < min && !per.fs[x.id]) ok = false;
      R.push({ x, px: box.x + Math.max(0, (box.w - W) / 2), py: box.y + 6 * F, w: W, h: W * x.r });
      const used = { x: box.x, y: box.y, w: box.w, h: Math.min(box.h, W * x.r + 8 * F) }; for (const q of free.slice()) if (hit(q, used)) { free.splice(free.indexOf(q), 1); if (q.x + q.w - used.x - used.w > 30) free.push({ ...q, x: used.x + used.w + 3, w: q.x + q.w - used.x - used.w - 3 }); if (q.y + q.h - used.y - used.h > 30) free.push({ ...q, y: used.y + used.h + 2, h: q.y + q.h - used.y - used.h - 2 }); }
    }
    return ok || !need ? { N, ok, items: [...lines.flatMap(l => l.q), ...R] } : null;
  }
  let P = null; if (+per.sc) P = place(+per.sc, false); else { for (const N of SCALES) if ((P = place(N, true))) break; P = P || place(SCALES[SCALES.length - 1], false); }

  // ---- рисуем
  const viewHtml = q => {
    const { x, w, h, k } = q, pos = per.pos[x.id] || [q.px, q.py], cap = (t, a = '') => `<div class="dw-cap" style="font-size:${n2(3.3 * F)}mm;top:${n2(-6 * F - (a || 0))}mm">${t}</div>`;
    const at = `style="left:${n2(pos[0])}mm;top:${n2(pos[1])}mm;width:${n2(w)}mm;height:${n2(h)}mm" data-v="${x.id}"`;
    if (x.url) return `<div class="dw-v" ${at}>${cap(x.t)}<img src="${esc(x.url)}" alt="Рендер" class="dw-r"></div>`;
    const s = x.s, z = w / s.w, L = s.lines.map(l => `M${n2(l[0] * z)} ${n2(l[1] * z)}L${n2(l[2] * z)} ${n2(l[3] * z)}`).join(''), lw = n2(0.2 * F0), C = c => c.l.map(l => 'M' + l.map(p => `${n2(p[0] * z)} ${n2(p[1] * z)}`).join('L') + 'Z').join('');
    let g = `<path d="${L}" stroke-width="${lw}"/>`; const cp = s.caps.map(C).join(''); if (cp) g += `<path d="${cp}" stroke-width="${n2(0.42 * F0)}"/>`;
    let out = '', b = s.box.map(v => v * z), iso = x.id === 'iso', wl = 0;
    if (!iso) {
      if (sham) {                                              // условные стена и пол
        const T = 3; wl = T; let d = ''; const lx = x.id === 'left' || (x.cut && x.cut.v === 'left'), tp = x.id === 'top' || (x.cut && x.cut.v === 'top');
        if (tp) d += `M${n2(b[0] - 3)} ${n2(b[1])}H${n2(b[2] + 3)}`; else d += `M${n2(b[0] - (lx ? 0 : 3))} ${n2(b[3])}H${n2(b[2] + 3)}`; if (lx) d += `M${n2(b[0])} ${n2(b[1] - 3)}V${n2(b[3])}`;
        const hb = tp ? band(b[0] - 3, b[1] - T, b[2] - b[0] + 6, T, 1.6 * F0) : band(b[0] - (lx ? T : 3), b[3], b[2] - b[0] + 3 + (lx ? T : 3), T, 1.6 * F0) + (lx ? band(b[0] - T, b[1] - 3, T, b[3] - b[1] + 3, 1.6 * F0) : '');
        out += `<path d="${d}" stroke-width="${n2(0.42 * F0)}"/><path d="${hb}" stroke-width="${n2(0.1 * F0)}"/>`;
      }
      if (cfg.dims !== 'no') {
        const [x0, y0, x1, y1] = b, below = Math.max(s.walls ? h : y1, y1) + wl, left = Math.min(s.walls ? 0 : x0, x0) - wl, min = Math.max(20 * z, 2.2 * F) / z, A0 = Math.max(...s.blocks.map(areaB)), M = s.blocks.filter(q2 => areaB(q2) > A0 * 0.2), half = (s.box[1] + s.box[3]) / 2, all = cfg.dims === 'all', side = x.id === 'left' || x.cut && x.cut.v === 'left', front = x.id === 'front' || (x.cut && x.cut.v === 'front');
        const low = front ? M.filter(q2 => q2[3] > half) : M, high = front ? M.filter(q2 => q2[3] <= half) : [], cx = all && !side ? chain(low, 0, s.box[0], s.box[2], min) : null, cy = all && !side ? chain(M, 1, s.box[1], s.box[3], min) : null, ch = all && high.length && x.id === 'front' ? chain(high, 0, s.box[0], s.box[2], min) : null;
        const row = (c, d, a0, from) => { for (let i = 1; i < c.length; i++) out += dimLine(d, c[i - 1] * z, c[i] * z, a0, from, mm(c[i] - c[i - 1]), fs * 0.9); };
        if (cx) row(cx, 'h', below + D * 0.85, below); out += dimLine('h', x0, x1, below + D * (cx ? 1.85 : 0.85), below, mm(s.box[2] - s.box[0]), fs);
        if (cy) row(cy, 'v', left - D * 0.55, left); const sh = all && side && x.cut ? shelves(s) : [];           // на разрезе — высота проёмов между полками
        for (const [a, c] of sh) if ((c - a) * z > 1.6 * F) out += dimLine('v', a * z, c * z, left - D * 0.55, left, mm(c - a), fs * 0.9);
        out += dimLine('v', y0, y1, left - D * (cy || sh.length ? 1.55 : 0.55), left, mm(s.box[3] - s.box[1]), fs);
        if (ch) row(ch, 'h', Math.min(0, y0) - D * 0.35, Math.min(0, y0));
      }
      // след секущей плоскости: на виде спереди — разрезы по ширине и высоте, на виде сверху — вглубь
      for (const v of V) { const c = v.cut; if (!c || !v.s || !(x.id === 'front' ? c.v !== 'front' : x.id === 'top' && c.v === 'front')) continue;
        const a = 7 * F0, vert = c.v === 'left', p = (vert ? s.box[0] + c.at : c.v === 'top' ? s.box[3] - c.at : s.box[3] - c.at) * z, e0 = vert ? b[1] - 4 : b[0] - 4, e1 = vert ? b[3] + 3 : b[2] + 3, sg = c.v === 'left' ? 1 : c.v === 'top' ? 1 : -1;   // стрелка — куда смотрим
        const ln = (q0, q1) => vert ? `M${n2(p)} ${n2(q0)}V${n2(q1)}` : `M${n2(q0)} ${n2(p)}H${n2(q1)}`, ar = q0 => vert ? `M${n2(p)} ${n2(q0)}h${n2(a * 0.7 * sg)}m${n2(-1.8 * sg)} -0.7l${n2(1.8 * sg)} 0.7l${n2(-1.8 * sg)} 0.7` : `M${n2(q0)} ${n2(p)}v${n2(a * 0.7 * sg)}m-0.7 ${n2(-1.8 * sg)}l0.7 ${n2(1.8 * sg)}l0.7 ${n2(-1.8 * sg)}`;
        out += `<path d="${ln(e0, e0 + a)}${ln(e1 - a, e1)}" stroke-width="${n2(0.6 * F0)}"/><path d="${ar(e0 + 1)}${ar(e1 - 1)}" stroke-width="${n2(0.2 * F0)}"/>` + [e0 + 1, e1 - 1].map((q0, i) => vert ? `<text class="lt" x="${n2(p - 2.6 * F0 * sg)}" y="${n2(q0 + (i ? 0 : 2.5 * F0))}" font-size="${n2(4 * F)}">${c.L}</text>` : `<text class="lt" x="${n2(q0 + (i ? 2.5 : -2.5) * F0)}" y="${n2(p - 1)}" font-size="${n2(4 * F)}">${c.L}</text>`).join('');
      }
    }
    const off = !iso && k !== P.N; const up = x.id === 'front' && cfg.dims === 'all' ? D : 0;
    return `<div class="dw-v" ${at}>${cap(esc(x.t) + (iso ? '' : off ? ` <small>(${sc(k)})</small>` : ''), up)}${s.url ? `<img src="${s.url}" alt="">` : ''}<svg class="dw-l" viewBox="0 0 ${n2(w)} ${n2(h)}">${g}</svg><svg class="dw-d" viewBox="0 0 ${n2(w)} ${n2(h)}">${out}</svg></div>`;
  };
  const fld = { name: (model.name || '') + (per.what ? ' · ' + per.what : ''), num: model.order || '', mat: '', firm: meta.firm || '', lit: '', mass: '', date: new Date().toLocaleDateString('ru-RU'), ...per.f }, who = { dev: meta.author || '', ...cfg.who };
  const cell = (x, y, w, h, html, c = '', k = '') => `<div class="sx ${c}" style="left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm"${k ? ` contenteditable="plaintext-only" spellcheck="false" data-f="${k}" title="Нажмите и впишите"` : ''}>${html}</div>`, E = (x, y, w, h, k, c = '') => cell(x, y, w, h, esc(k[0] === '@' ? who[k.slice(1)] || '' : fld[k] || ''), c, k);
  const COL = [7, 10, 23, 15, 10];
  const gost = () => { let r = ''; for (let i = 0; i < 5; i++) { let x = 0; COL.forEach((w, j) => { r += cell(x, i * 5, w, 5, i === 4 ? ['Изм.', 'Лист', '№ докум.', 'Подп.', 'Дата'][j] : '', 's'); x += w; }); }
    [['Разраб.', 'dev'], ['Пров.', 'chk'], ['Т. контр.', 'tch'], ['', 'x1'], ['Н. контр.', 'nor'], ['Утв.', 'app']].forEach(([t, k], i) => { const y = 25 + i * 5; r += cell(0, y, 17, 5, t, 's l') + E(17, y, 23, 5, '@' + k, 's l') + cell(40, y, 15, 5, '', 's') + E(55, y, 10, 5, 'd_' + k, 's'); });
    return r + E(65, 0, 120, 15, 'num', 'b1') + E(65, 15, 70, 25, 'name', 'b2') + E(65, 40, 70, 15, 'mat', 'm') + cell(135, 15, 15, 5, 'Лит.', 's') + cell(150, 15, 17, 5, 'Масса', 's') + cell(167, 15, 18, 5, 'Масштаб', 's') + E(135, 20, 15, 15, 'lit', 'm') + E(150, 20, 17, 15, 'mass', 'm') + cell(167, 20, 18, 15, sc(P.N), 'm') + cell(135, 35, 20, 5, 'Лист 1', 's') + cell(155, 35, 30, 5, 'Листов 1', 's') + E(135, 40, 50, 15, 'firm', 'm'); };
  const simple = () => cell(0, 0, 25, 7.5, 'Изделие', 's l') + E(25, 0, 95, 7.5, 'name', 'm l') + cell(0, 7.5, 25, 7.5, 'Заказ', 's l') + E(25, 7.5, 95, 7.5, 'num', 'm l') + cell(0, 15, 25, 7.5, 'Конструктор', 's l') + E(25, 15, 95, 7.5, '@dev', 'm l') + cell(0, 22.5, 25, 7.5, 'Компания', 's l') + E(25, 22.5, 95, 7.5, 'firm', 'm l') + cell(120, 0, 30, 7.5, 'Масштаб', 's l') + cell(150, 0, 35, 7.5, sc(P.N), 'm') + cell(120, 7.5, 30, 7.5, 'Дата', 's l') + E(150, 7.5, 35, 7.5, 'date', 'm') + cell(120, 15, 30, 7.5, 'Формат', 's l') + cell(150, 15, 35, 7.5, cfg.fmt.replace('A', 'А'), 'm') + cell(120, 22.5, 30, 7.5, 'Лист', 's l') + cell(150, 22.5, 35, 7.5, '1 из 1', 'm');
  const stamp = !st[0] ? '' : `<div class="dw-st" style="width:${n2(st[0])}mm;height:${n2(st[1])}mm">${cfg.stamp === 'own' ? `<img src="${esc(cfg.own)}" alt="Штамп">` : cfg.stamp === 'gost' ? gost() : simple()}</div>`;
  const big = P.items.some(q => { const p = per.pos[q.x.id] || [q.px, q.py]; return p[0] < X0 || p[1] < Y0 || p[0] + q.w > X1 + 1 || p[1] + q.h > Y1 + 1; });
  const vN = [['', 'Как у листа'], ...SCALES.map(N => [N, sc(N)])];
  root.innerHTML = `<div class="dochead noprint"><h1>Чертёж</h1><span class="muted">${esc(model.name)} · ${cfg.fmt.replace('A', 'А')} · масштаб ${sc(P.N)}</span><button class="primary" id="dwPrint">🖨 Печать в PDF</button></div>
    <p class="muted noprint">Общий чертёж изделия на одном листе. Клетки штампа заполняются прямо на листе: нажмите и впишите. Вид можно перетащить кнопкой «Переставить виды». Вкладку видите только вы, по ссылкам её нет.</p>
    <div class="row noprint asmcall dw-top"><label>Лист <select data-g="fmt">${opts([['A1', 'А1 (841 × 594)'], ['A2', 'А2 (594 × 420)'], ['A3', 'А3 (420 × 297)']], cfg.fmt)}</select></label><label>Масштаб <select data-p="sc">${opts([['', `Подобрать (${+per.sc ? 'авто' : sc(P.N)})`], ...SCALES.map(N => [N, sc(N)])], per.sc)}</select></label>
      <label>Штамп <select data-g="stamp">${opts(STAMPS, cfg.stamp)}</select></label>${cfg.stamp === 'own' ? `<label class="btn dw-up">${cfg.own ? 'Заменить картинку' : 'Загрузить свой штамп'}<input type="file" id="dwOwn" accept="image/*" hidden></label>${cfg.own ? `<label>Ширина, мм <input type="number" data-g="ow" min="40" max="400" value="${cfg.ow || 185}" style="width:76px"></label>` : ''}` : ''}
      ${blocks.length > 1 ? `<label>Что чертить <select data-p="what">${opts([['', 'Всё изделие'], ...blocks.map(b => [b, b])], per.what)}</select></label>` : ''}
      <button type="button" class="callsw" id="dwMove" aria-pressed="false">✥ Переставить виды</button>${Object.keys(per.pos).length ? '<button type="button" class="callsw" id="dwPos0">Вернуть расстановку</button>' : ''}</div>
    ${big || !P.ok ? `<p class="noprint dw-warn">При масштабе ${sc(P.N)} виды не помещаются на лист целиком или накладываются. Выберите масштаб мельче, лист больше или уберите часть видов.</p>` : ''}
    <details class="asmset noprint"${cfg.open ? ' open' : ''}><summary>⚙ Настройки чертежа</summary>
      <div class="row">${VIEWS.map(([k, t]) => k === 'render' && !rnd.url ? '' : `<label class="chk"><input type="checkbox" data-v0="${k}"${on(k) ? ' checked' : ''}> ${t}</label>`).join('')}<button type="button" class="btn" id="dwRen">${rnd.url ? 'Заменить рендер' : 'Добавить рендер'}</button></div>
      <div class="row"><label>Стиль видов <select data-g="mode">${opts([['line', 'Чёрно-белый'], ['color', 'В цвете']], cfg.mode)}</select></label><label>Перёд изделия <select data-p="face">${opts([[0, 'Определить самому'], [1, 'Правая сторона'], [2, 'Задняя сторона'], [3, 'Левая сторона']], +per.face || 0)}</select></label><label>3D-вид <select data-g="iso">${opts([['isoR', '3/4 справа'], ['isoL', '3/4 слева']], cfg.iso)}</select></label><label class="chk"><input type="checkbox" data-c="isoC"${cfg.isoC ? ' checked' : ''}> 3D-вид в цвете</label>
        <label>Стены и пол <select data-g="walls">${opts([['auto', inf.walls ? 'Из модели' : 'Условные (в модели стен нет)'], ['line', 'Условные линии'], ['no', 'Не показывать']], cfg.walls)}</select></label></div>
      <div class="row"><label>Размеры <select data-g="dims">${opts([['all', 'Габариты и шкафы'], ['gab', 'Только габариты'], ['no', 'Без размеров']], cfg.dims)}</select></label><label>Размер надписей <select data-g="tz">${opts([70, 85, 100, 115, 130, 150].map(v => [v, v + ' %']), cfg.tz)}</select></label>
        ${[['fac', 'Фасады'], ['hw', 'Ручки, ножки, профили'], ['qr', 'QR на 3D-модель']].map(([k, t]) => `<label class="chk"><input type="checkbox" data-c="${k}"${cfg[k] ? ' checked' : ''}> ${t}</label>`).join('')}</div>
      <div class="row dw-sc"><b>Масштаб по видам:</b>${G.map(x => `<label>${esc(x.t)} <select data-vs="${x.id}">${opts(vN, per.vs[x.id] || '')}</select></label>`).join('')}${FX.map(x => `<label>${x.t} <select data-fs="${x.id}">${opts([50, 75, 100, 125, 150, 200].map(v => [v, v + ' %']), per.fs[x.id] || 100)}</select></label>`).join('')}</div>
      <div class="dw-secs"><b>Разрезы</b>${per.secs.map((q, i) => { const c = CUTS.find(o => o[0] === q.v) || CUTS[0], len = Math.round(inf[c[2]]); return `<div class="row"><b>${LET[i % LET.length]}–${LET[i % LET.length]}</b><select data-sv="${i}">${CUTS.map(o => `<option value="${o[0]}"${o === c ? ' selected' : ''}>${o[1]}</option>`).join('')}</select><input type="range" data-sr="${i}" min="1" max="${len - 1}" value="${Math.round(q.at)}"><input type="number" data-sa="${i}" min="1" max="${len - 1}" value="${Math.round(q.at)}" style="width:86px"> мм<button type="button" class="btn" data-sd="${i}" title="Убрать разрез">✕</button></div>`; }).join('')}${per.secs.length < 8 ? '<button type="button" class="btn" id="dwSec">＋ Добавить разрез</button>' : ''}</div></details>
    <div class="sc bwx"><div class="sc-sheet dw-sheet" data-ak="Чертёж" style="width:${SW}mm;height:${SH}mm"><div class="dw-fr"></div>${P.items.map(viewHtml).join('')}
      ${qrS ? `<div class="dw-qr" style="right:${n2(SW - X1 + st[0] + (st[0] ? 3 : 2))}mm">${qrSvg(meta.url)}<small>3D-модель</small></div>` : ''}${stamp}</div></div>`;

  // ---- управление
  const $ = q => root.querySelector(q), all = (q, ev, fn) => root.querySelectorAll(q).forEach(el => { el[ev] = e => fn(el, e); }), num = v => v === '' ? '' : isNaN(+v) ? v : +v;
  all('[data-g]', 'onchange', el => { cfg[el.dataset.g] = num(el.value); if (el.dataset.g === 'fmt') per.pos = {}; again(); }); all('[data-c]', 'onchange', el => { cfg[el.dataset.c] = el.checked; again(); });
  all('[data-p]', 'onchange', el => { per[el.dataset.p] = num(el.value); per.pos = {}; if (el.dataset.p === 'what') per.what = el.value; if (el.dataset.p !== 'sc') per.secs = null; again(); }); all('[data-v0]', 'onchange', el => { per.off[el.dataset.v0] = el.checked ? 0 : 1; again(); });
  all('[data-vs]', 'onchange', el => { if (el.value) per.vs[el.dataset.vs] = +el.value; else delete per.vs[el.dataset.vs]; again(); }); all('[data-fs]', 'onchange', el => { per.fs[el.dataset.fs] = +el.value; again(); });
  all('[data-sv]', 'onchange', el => { const q = per.secs[el.dataset.sv]; q.v = el.value; q.at = Math.round(inf[CUTS.find(c => c[0] === q.v)[2]] / 2); again(); });
  all('[data-sr]', 'oninput', el => { root.querySelector(`[data-sa="${el.dataset.sr}"]`).value = el.value; }); all('[data-sr], [data-sa]', 'onchange', el => { const i = el.dataset.sr ?? el.dataset.sa; per.secs[i].at = Math.min(+el.max, Math.max(1, +el.value || 1)); again(); });
  all('[data-sd]', 'onclick', el => { const i = +el.dataset.sd; per.secs.splice(i, 1); for (const k of ['pos', 'vs']) for (let j = i; j < 9; j++) { if (per[k]['s' + (j + 1)] !== undefined) per[k]['s' + j] = per[k]['s' + (j + 1)]; else delete per[k]['s' + j]; } again(); });
  const det = $('.asmset'); det.ontoggle = () => { cfg.open = det.open; save(gk, cfg); };
  if ($('#dwSec')) $('#dwSec').onclick = () => { const had = per.secs.map(q => q.v), v = !had.includes('left') ? 'left' : !had.includes('top') ? 'top' : 'left'; per.secs.push({ v, at: v === 'left' ? (had.includes('left') ? Math.round(inf.w / 3) : planMid(viewer, only, +per.face || 0)) : Math.round(inf.h / 2) }); again(); };
  if ($('#dwPos0')) $('#dwPos0').onclick = () => { per.pos = {}; again(); };
  $('#dwRen').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const f = i.files[0]; if (!f) return; const r = new FileReader(); r.onload = async () => { try { await meta.putRender(r.result); delete per.off.render; again(); } catch (e) { meta.toast && meta.toast('Не получилось: ' + e.message); } }; r.readAsDataURL(f); }; i.click(); };
  const own = $('#dwOwn'); if (own) own.onchange = async () => { const f = own.files[0]; if (!f) return; try { const q = await picture(f); Object.assign(cfg, { own: q.src, or: q.r, ow: cfg.ow || 185 }); if (!save(gk, cfg)) throw new Error('память браузера заполнена'); again(); } catch (e) { meta.toast && meta.toast('Штамп не загрузился: ' + e.message); } };
  all('.dw-st [data-f]', 'onblur', el => { const k = el.dataset.f, t = el.textContent.trim().slice(0, 200); if (k[0] === '@') { cfg.who = { ...cfg.who, [k.slice(1)]: t }; save(gk, cfg); } else { per.f[k] = t; save(mk, per); } });
  all('.dw-st [data-f]', 'onkeydown', (el, e) => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
  $('#dwPrint').onclick = () => { const s = document.createElement('style'); s.textContent = `@page { size: ${SW}mm ${SH}mm; margin: 0; } @page dw { size: ${SW}mm ${SH}mm; margin: 0; } @media print { html, body, .sc-zw, .dw-sheet { page: dw !important; } }`; document.head.appendChild(s); try { print(); } finally { setTimeout(() => s.remove(), 1000); } };

  // Перестановка видов: тянуть мышью или пальцем
  const sheet = $('.dw-sheet'), mv = $('#dwMove');
  mv.onclick = () => { const v = !sheet.classList.contains('mv'); sheet.classList.toggle('mv', v); mv.classList.toggle('on', v); mv.setAttribute('aria-pressed', v); mv.textContent = v ? '✓ Готово' : '✥ Переставить виды'; if (v) sheet.scrollIntoView({ block: 'nearest' }); else again(); };
  sheet.addEventListener('pointerdown', e => {
    const el = sheet.classList.contains('mv') && e.target.closest('.dw-v'); if (!el) return; e.preventDefault(); e.stopPropagation();
    const k = sheet.getBoundingClientRect().width / SW, x = e.clientX, y = e.clientY, p = [parseFloat(el.style.left), parseFloat(el.style.top)]; el.setPointerCapture(e.pointerId); el.classList.add('drag');
    const go = q => { const r = [p[0] + (q.clientX - x) / k, p[1] + (q.clientY - y) / k]; el.style.left = r[0] + 'mm'; el.style.top = r[1] + 'mm'; per.pos[el.dataset.v] = r.map(n2); }, end = () => { el.classList.remove('drag'); el.removeEventListener('pointermove', go); save(mk, per); };
    el.addEventListener('pointermove', go); el.addEventListener('pointerup', end, { once: true }); el.addEventListener('pointercancel', end, { once: true });
  }, true);
  try { const ak = gk + '-ann:' + id; initAnnotations(root, { get: () => load(ak), set: v => save(ak, v) }); } catch (e) { console.warn('annotate', e); }
  try { initSheetZoom(root, $('.sc')); } catch (e) { console.warn('zoom', e); }
  if (meta.top != null) scroller(root).scrollTop = meta.top;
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
