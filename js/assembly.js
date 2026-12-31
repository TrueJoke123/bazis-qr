// Сборочный чертёж (как образец «…_сборочный_чертёж.pdf»): A4 альбомный, шрифт ГОСТ тип А.
// Лист 1 — общий вид: спецификация сборочных единиц, материалы, фурнитура и крепёж, кромка + изометрия
// с выносками на блоки и QR всей модели. Дальше — по листу на блок: спецификация деталей по материалам
// (кромка, габарит), фурнитура блока + изометрия с выносками на детали и QR на 3D-сборку этого блока.
import { edgesOf, fmt, fmtL, rL, esc, drawerGroups, hierPos, hasHier, cmpPos, kitText } from './model.js';
import { hwSet, hwUnits, hwBar, hwBind, HW_NAMES, MODES as HWM } from './hwset.js';
import { unitGroups, mergeUnits } from './tree.js';
import { isRoom, qrSvg, glueOf, glueText, groupSame, logoHtml } from './sheets.js';
import { partSheets, flow } from './asmsheets.js';
import { isCurved } from './drawing.js';
import { initAnnotations } from './annotate.js';
import { initSheetZoom } from './sheetzoom.js';
import { initSheetNav } from './sheetnav.js';
import { declutterSheets } from './declutter.js';
import { cutSections } from './sections.js';
import { convexHull } from './viewer.js';
import { cleanSec, anyOn } from './section.js';
import { bindFrames, bindDimDel } from './sheetframe.js';
import { expInset, expBody, gapOf, GAPS } from './explode.js';
import { secShot, secBody, secInset, secRatio, secName, sheetSection, bindInsets, boxH, secMode, SEC_MODES } from './secui.js';

const rmm = v => String(Math.round(v || 0));
const f1 = v => (Math.round((v || 0) * 10) / 10).toLocaleString('ru-RU');
const f2 = v => (v || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f3 = v => (v || 0).toLocaleString('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const gab = (a, b, c) => `${f1(a)} x ${f1(b)} x ${f1(c)}`;
function polyArea(pts) { let s = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(s / 2); }
// Погонажный материал — вытянутый профиль (плинтус, труба, лента): считается длиной, а не площадью
const isLin = p => p.k === 'x' && Math.abs(p.t || 0) >= Math.max(100, 2 * Math.max(p.L || 0, p.W || 0)), linLen = p => Math.abs(p.t || 0);
const partArea = p => isLin(p) ? 0 : (p.outer && p.outer.length > 2 ? polyArea(p.outer) : (p.L || 0) * (p.W || 0)) / 1e6;
// Одна и та же фурнитура бывает записана по-разному: регистр, пробелы, кавычки, ё/е.
const normName = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'`“”]/g, '').replace(/[×х](?=\s*\d)/g, 'x').replace(/\s+/g, ' ').trim().replace(/[.,;]+$/, '');
const splitName = n => { const [t, a] = String(n || '').split(/\r\n?|\n/); return { title: (t || '').trim(), art: (a || '').trim() }; };
// Кромка детали: «Д,Д,Ш» — длинные (вдоль длины) и короткие стороны.
function edgeCode(p) {
  const e = edgesOf(p); if (!e.length) return '';
  const longX = (p.bb ? (p.bb.x1 - p.bb.x0) >= (p.bb.y1 - p.bb.y0) : true);
  return e.map(x => {
    if (x.side === 'b' || x.side === 't') return longX ? 'Д' : 'Ш';
    if (x.side === 'l' || x.side === 'r') return longX ? 'Ш' : 'Д';
    return 'Ф';
  }).sort().join(',');
}
const edgeShort = m => { const t = String(m || '').match(/(\d+(?:[.,]\d+)?)\s*[x×х*]\s*(\d+(?:[.,]\d+)?)/i) || String(m || '').match(/(\d+)\s*\/\s*(\d+(?:[.,]\d+)?)/); return t ? `${t[2]}x${t[1]}`.replace('.', ',') : ''; };

// Выноски: номера по кругу вокруг изображения, линии к точкам деталей.
// each — выноска у каждой фурнитуры (стоящие рядом одинаковые — одной), иначе одна на вид.
// Ширина надписи чертёжным шрифтом при размере 1 (жирный GOST, как у выносок).
let mctx = null;
const textW = t => {
  if (!mctx) mctx = document.createElement('canvas').getContext('2d');
  mctx.font = `700 100px ${getComputedStyle(document.documentElement).getPropertyValue('--gost') || 'sans-serif'}`;
  return mctx.measureText(t).width / 100;
};
// Выноски с полкой и надписями: два столбца по бокам вида, полка — у высоты своей детали. Над полкой — номер
// в кругу (num) и название (t), под полкой — размер или количество (b). PD — запас полки с обеих сторон от надписи.
// Рамка номера выноски: круг, квадрат или без рамки (cfg.cf). Квадрат меньше круга — соседние углы не задевают друг друга;
// без рамки остаётся белый круг без линии (.nb): под номером не видно чертежа, и за него удобно тащить.
const frameOf = (cf, x, y, r) => { const n = v => v.toFixed(2), a = r * 0.86;
  return cf === 'q' ? `<rect x="${n(x - a)}" y="${n(y - a)}" width="${n(2 * a)}" height="${n(2 * a)}"/>` : `<circle${cf === 'n' ? ' class="nb"' : ''} cx="${n(x)}" cy="${n(y)}" r="${n(r)}"/>`; };
const BIG = { n: 1.22 };                                // без рамки номер крупнее
const off = o => o.m.off ? ' style="display:none"' : '';  // скрыта, но место занимает: на листе есть ручные правки выносок
// Кольцо выносок: контур изделия на виде (shot.hull), отодвинутый на gap; за рамку вида (отступы ex, ey) не выходит.
function ringOf(shot, VW, H, gap, ex, ey) {
  if (!shot.hull || shot.hull.length < 3) return null;
  const c = v => Math.max(ex, Math.min(VW - ex, v)), d = v => Math.max(ey, Math.min(H - ey, v)), p = [];
  for (const [x, y] of shot.hull) for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12; p.push([c(x + gap * Math.cos(a)), d(y + gap * Math.sin(a))]); }
  const h = convexHull(p); if (h.length < 3) return null;
  const xs = h.map(q => q[0]), ys = h.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  let len = 0; h.forEach((q, i) => { const n = h[(i + 1) % h.length]; len += Math.hypot(n[0] - q[0], n[1] - q[1]); });
  const at = t => {                                      // точка кольца в направлении t от центра
    const ux = Math.cos(t), uy = Math.sin(t); let best = 0;
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length], ax = a[0] - cx, ay = a[1] - cy, ex1 = b[0] - a[0], ey1 = b[1] - a[1], D = ux * ey1 - uy * ex1; if (Math.abs(D) < 1e-12) continue;
      const r = (ax * ey1 - ay * ex1) / D, k = (ax * uy - ay * ux) / D; if (r > best && k >= -1e-6 && k <= 1 + 1e-6) best = r;
    }
    return [cx + ux * best, cy + uy * best];
  };
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const side = (a, b, s) => {                            // край кольца слева (s < 0) или справа на высоте от a до b
    const A = Math.max(y0, Math.min(y1, a)), B = Math.max(y0, Math.min(y1, b)); let m = s < 0 ? Infinity : -Infinity; const put = x => { m = s < 0 ? Math.min(m, x) : Math.max(m, x); };
    h.forEach((q, i) => { const n = h[(i + 1) % h.length]; if (q[1] >= A && q[1] <= B) put(q[0]); for (const y of [A, B]) if ((q[1] - y) * (n[1] - y) <= 0 && Math.abs(n[1] - q[1]) > 1e-9) put(q[0] + (n[0] - q[0]) * (y - q[1]) / (n[1] - q[1])); });
    return m;
  };
  return { cx, cy, len, at, side };
}
function nameCallouts(pts, H, M, cf, cs = 1, VW = 100, ring = null) {
  const L = [], R = []; pts.sort((a, b) => a.x - b.x).forEach((o, i) => (i < pts.length / 2 ? L : R).push(o));
  let lines = '', balls = ''; const F0 = 2.1, F = F0 * cs, RC = F * 0.85, PD = 1.1, GT = 0.6, GB = 0.5, n2 = v => v.toFixed(2);   // GT, GB — просвет от полки до надписи над ней и под ней
  for (const [col, sx] of [[L, -1], [R, 1]]) {
    if (!col.length) continue;
    col.sort((a, b) => a.y - b.y);
    const up = o => o.num ? 2 * RC + GT + 0.05 : F * 0.8 + GT + 0.3, dn = o => (o.b ? F * 0.8 + GB : 0) + 0.55, n = col.length;
    const k = Math.min(1, (H - 2) / col.reduce((a, o) => a + up(o) + dn(o), 0)), fs = F * k, rc = RC * k, ys = col.map(o => o.y);
    for (let i = 0; i < n; i++) ys[i] = Math.max(ys[i], (i ? ys[i - 1] + dn(col[i - 1]) * k : 1) + up(col[i]) * k);
    ys[n - 1] = Math.min(ys[n - 1], H - 1 - dn(col[n - 1]) * k + 0.3); for (let i = n - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - (up(col[i + 1]) + dn(col[i])) * k);
    const xf = sx < 0 ? -1.5 : VW + 1.5, room0 = M - 3.1 - 2 * PD;
    // длинная надпись — мельче, но не выходит за рамку
    const tw = t => textW(t) * 1.06, fit = (t, f, w0) => { const f1 = Math.max(Math.min(f, F0 * k) * 0.7, Math.min(f, w0 / tw(t))); let q = t; if (tw(t) * f1 > w0 * 1.01) { while (q.length > 3 && tw(q + '…') * f1 > w0) q = q.slice(0, -1); q = q.trimEnd() + '…'; } return { q, f: f1, w: tw(q) * f1 }; };
    col.forEach((o, i) => {
      const cls = o.m.f ? ' class="f"' : '', y = ys[i], cw = o.num ? 2 * rc + (o.t ? 0.5 * k : 0) : 0, x = ring ? Math.min(Math.max(ring.side(y - up(o) * k, y + dn(o) * k, sx), -1.5), VW + 1.5) : xf, room = room0 + Math.abs(x - xf), a = o.t ? fit(o.t, fs, room - cw) : null, b = o.b ? fit(o.b, fs * 0.88, room) : null;
      const w = Math.max(cw + (a ? a.w : 0), b ? b.w : 0, 2) + 2 * PD * k, x0 = sx < 0 ? x - w : x, x1 = x0 + w, xt = x0 + PD * k, yc = y - rc - GT * k, st = ' style="text-anchor:start"';
      lines += `<line${cls}${off(o)} x1="${n2(x)}" y1="${n2(y)}" x2="${n2(o.x)}" y2="${n2(o.y)}"/><circle class="${o.m.f ? 'fdot' : 'dot'}"${off(o)} cx="${n2(o.x)}" cy="${n2(o.y)}" r="0.35"/>`;
      balls += `<g${cls}${off(o)} data-sh="${n2(x0)} ${n2(x1)} ${n2(y)}"><title>${esc([o.num, o.t, o.b].filter(Boolean).join(' · '))}</title><path d="M${n2(x0)} ${n2(y)}L${n2(x1)} ${n2(y)}"/>`
        + (o.num ? `${frameOf(cf, xt + rc, yc, rc)}<text${o.t ? ' class="x2"' : ''} x="${n2(xt + rc)}" y="${n2(yc + rc * 0.34)}" font-size="${n2(rc * 0.95 * (BIG[cf] || 1) * Math.min(1, 3.4 / o.num.length))}">${esc(o.num)}</text>` : '')
        + (a ? `<text class="nm" x="${n2(xt + cw)}" y="${n2(o.num ? yc + a.f * 0.34 : y - (GT + 0.35) * k)}" font-size="${n2(a.f)}"${st}>${esc(a.q)}</text>` : '')
        + (b ? `<text class="x2" x="${n2(xt)}" y="${n2(y + b.f * 0.76 + GB * k)}" font-size="${n2(b.f)}"${st}>${esc(b.q)}</text>` : '') + '</g>';
    });
  }
  return [lines, balls];
}
// Фурнитура и крепёж — по алфавиту, числа в названиях — по величине
const abc = (a, b) => String(a).localeCompare(String(b), 'ru', { numeric: true, sensitivity: 'base' });
// Одинаковые позиции: остаётся одна выноска (самая близкая к краю вида).
function uniqMarks(ms, keyOf, R, cx = 50) {
  const m = new Map();
  for (const o of ms) { const k = keyOf(o), d = Math.hypot(o.x - cx, (o.y - 50) * R), x = m.get(k); if (!x) m.set(k, { o, d, q: 1 }); else { x.q++; if (d > x.d) { x.o = o; x.d = d; } } }
  return [...m.values()].map(x => ({ ...x.o, q: x.q }));
}
const TTW = 160, TTX = 1.19;                            // место картинки на титульном, мм, и во сколько раз оно может расшириться
const NM = 36;                                         // поле под названия, в единицах вида
function callouts(shot, labelOf, fLabelOf, each, o2 = {}) {
  const R = shot.ratio || 0.95, H = 100 * R, VW = shot.w || 100, cx0 = VW / 2; let cx = cx0, cy = H / 2, rx = shot.rx || VW / 2 - 4, ry = H / 2 - 3.5;
  const inV = m => m.x > -5 && m.x < VW + 5 && m.y > -5 && m.y < 105, cs = o2.cs || 1;
  // За рамку вида не выносим: точка у самого края остаётся внутри рамки; фурнитура за рамкой, если такая же видна внутри, — без выноски
  const e0 = 0.6, inF = m => m.x >= 0 && m.x <= VW && m.y >= 0 && m.y <= 100, clampM = m => (inF(m) ? m : { ...m, x: Math.min(VW - e0, Math.max(e0, m.x)), y: Math.min(100 - e0 / R, Math.max(e0 / R, m.y)) });
  const seen = new Set(((fLabelOf && shot.fmarks) || []).filter(inF).map(m => fLabelOf(m)));
  // фурнитура: точка на каждом экземпляре, выноска «Ф1» — одна на вид (к самому крайнему экземпляру)
  const far = new Map(), alls = []; let dots = '';
  for (const m0 of (fLabelOf && shot.fmarks) || []) {
    const l = fLabelOf(m0); if (!l || !inV(m0)) continue;
    const m = clampM(m0), so = (o2.soft && o2.soft.has(l)) || (!inF(m0) && seen.has(l));
    if (!so) dots += `<circle class="fdot" cx="${m.x.toFixed(2)}" cy="${(m.y * R).toFixed(2)}" r="0.32"/>`;
    const d = Math.hypot(m.x - cx, (m.y - 50) * R), o = far.get(l); if (!o || d > o.d) far.set(l, { d, m: { ...m, f: l, off: so } });
    alls.push({ d, m: { ...m, f: l, off: so } });
  }
  let fm = [...far.values()];
  if (each && !o2.uniq && !o2.fnames) {                                         // все выноски; не помещаются — объединяем соседние одинаковые шире
    const room = Math.max(20, 90 - (labelOf ? (o2.uniq ? uniqMarks((shot.marks || []).filter(inV), o2.uniq, R, cx) : (shot.marks || []).filter(inV)).length : 0));
    alls.sort((a, b) => b.d - a.d);
    for (let R0 = 2.5; ; R0 *= 1.6) {
      fm = [];
      for (const o of alls) if (!fm.some(x => x.m.f === o.m.f && Math.hypot(x.m.x - o.m.x, (x.m.y - o.m.y) * R) < R0)) fm.push(o);
      if (fm.length <= room || R0 > 150) break;
    }
  }
  let own = (labelOf ? shot.marks || [] : []).filter(inV).map(clampM); if (o2.uniq) own = uniqMarks(own, o2.uniq, R, cx);
  const pts = own.concat(fm.map(o => o.m))
    .map(m => ({ m, x: m.x, y: m.y * R })).map(o => ({ ...o, a: Math.atan2((o.y - cy) / ry, (o.x - cx) / rx) }));
  const N = pts.length; if (!N && !dots) return '';
  if (o2.names || o2.fnames) {
    const [ln, bl] = nameCallouts(pts.map(o => {
      const e = o.m.f ? (o2.fnames ? o2.fnames(o.m.f) : { num: o.m.f }) : { num: String(labelOf(o.m)), ...(o2.names ? o2.names(o.m) : {}) };
      if (!o.m.f && o.m.q > 1) e.b = [e.b, `${o.m.q} шт.`].filter(Boolean).join(' — ');
      return { ...o, ...e };
    }), H, NM, o2.cf, cs, VW, o2.old ? null : ringOf(shot, VW, H, 3, -1.5, 0.5));
    return `<svg class="co" viewBox="${-NM} 0 ${VW + 2 * NM} ${H}" preserveAspectRatio="none">${dots}${ln}${bl}</svg>`;
  }
  let r = Math.max(1.35, Math.min(2.3, 2.6 - N * 0.012)) * cs;
  if (cs > 1) { rx = Math.min(rx, VW / 2 - r - 1.5); ry = Math.min(ry, H / 2 - r - 1); for (const o of pts) o.a = Math.atan2((o.y - cy) / ry, (o.x - cx) / rx); }   // крупные номера — тоже внутри рамки
  // Номера — вокруг самого изделия: кольцо повторяет его контур. Много номеров — кольцо шире. На листах с ручной правкой выносок
  // (o2.old) — прежний эллипс вокруг вида: правки привязаны к нему.
  let ring = null;
  if (!o2.old && N) for (let g = r + 2.2; g < 40; g += 1.2) { const q = ringOf(shot, VW, H, g, r + 1.6, r + 1.2); if (!q) break; const grew = !ring || q.len > ring.len + 0.5; if (grew) ring = q; if (!grew || N * (2 * r + 1.6) <= q.len) break; }
  if (ring) { cx = ring.cx; cy = ring.cy; for (const o of pts) o.a = Math.atan2(o.y - cy, o.x - cx); }
  // Раскладываем по длине дуги: соседние кружки не ближе своего диаметра,
  // затем меняем местами номера, у которых линии-выноски пересекаются (пока пересечения есть).
  const K = 720, cum = [0], ell = ring ? ring.at : t => [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  for (let k = 1; k <= K; k++) { const p0 = ell(-Math.PI + 2 * Math.PI * (k - 1) / K), p1 = ell(-Math.PI + 2 * Math.PI * k / K); cum.push(cum[k - 1] + Math.hypot(p1[0] - p0[0], p1[1] - p0[1])); }
  const PER = cum[K];
  const sOf = t => { const u = ((t + Math.PI) / (2 * Math.PI)) * K, k = Math.max(0, Math.min(K - 1, Math.floor(u))); return cum[k] + (cum[k + 1] - cum[k]) * (u - k); };
  const tOf = sv => { sv = ((sv % PER) + PER) % PER; let lo = 0, hi = K; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= sv) lo = m; else hi = m; } const k = lo + (sv - cum[lo]) / Math.max(1e-9, cum[lo + 1] - cum[lo]); return -Math.PI + 2 * Math.PI * k / K; };
  if (N && N * (2 * r + 0.6) > PER) r = Math.max(0.8, PER / N / 2 - 0.3);
  const pad = N ? Math.max(0.25, Math.min(0.95, (PER / N - 2 * r - 0.3) / 2)) : 0;      // запас полки по бокам от номера
  const fs = r * 0.95, dmin = Math.min(2 * r + Math.max(0.6, 2 * pad + 0.3), N ? PER / N : 0);
  for (const o of pts) o.s = sOf(o.a);
  pts.sort((a, b) => a.s - b.s);
  for (let it = 0; it < 300 && N > 1; it++) {                // раздвигаем кружки по дуге
    let moved = false;
    for (let i = 0; i < N; i++) {
      const a = pts[i], b = pts[(i + 1) % N];
      let d = b.s - a.s; if (i === N - 1) d += PER;
      if (d < dmin - 1e-6) { const sh = (dmin - d) / 2; a.s -= sh; b.s += sh; moved = true; }
    }
    if (!moved) break;
  }
  // п.16 номер выноски не ставим на точку фурнитуры: сдвигаем вдоль эллипса, пока не освободится
  const fd = ((fLabelOf && shot.fmarks) || []).filter(inV).map(m => [m.x, m.y * R]);
  if (fd.length && N) for (let it = 0; it < 8; it++) {
    let any = false;
    for (const o of pts) {
      const [bx, by] = ell(tOf(o.s));
      if (fd.some(([x, y]) => Math.hypot(x - bx, y - by) < r + 0.8)) { o.s += dmin * 0.6; any = true; }
    }
    if (!any) break;
    for (const o of pts) o.s = ((o.s % PER) + PER) % PER;
    pts.sort((a, b) => a.s - b.s);
    for (let k = 0; k < 100 && N > 1; k++) { let mv = false; for (let i = 0; i < N; i++) { const a = pts[i], b = pts[(i + 1) % N]; let d = b.s - a.s; if (i === N - 1) d += PER; if (d < dmin - 1e-6) { b.s += dmin - d; mv = true; } } if (!mv) break; }
  }
  const slots = pts.map(o => ell(tOf(o.s)));
  const as = pts.map((o, i) => i);                             // слот i → выноска as[i]
  const cross = (p1, p2, p3, p4) => {
    const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0)) && Math.abs(d1) > 1e-9 && Math.abs(d2) > 1e-9;
  };
  const tgt = i => [pts[as[i]].x, pts[as[i]].y];
  for (let pass = 0; pass < 40; pass++) {                       // распутываем пересекающиеся выноски
    let sw = false;
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      if (cross(slots[i], tgt(i), slots[j], tgt(j))) { const t = as[i]; as[i] = as[j]; as[j] = t; sw = true; }
    }
    if (!sw) break;
  }
  const sg = Math.min(0.5, r * 0.28);                          // просвет между номером и полкой
  // запас полки у номера: рядом стоящий номер или его полка — короче, чтобы не наезжали
  const padOf = i => {
    const [x, y] = slots[i]; let q = pad;
    slots.forEach(([x2, y2], j) => {
      if (j === i) return; const dy = y + r + sg - y2, dx = Math.abs(x - x2) - 2 * r;
      if (Math.abs(dy) < r + 0.15) q = Math.min(q, dx - 0.2); if (Math.abs(y - y2) < 0.5) q = Math.min(q, dx / 2 - 0.15);
    });
    return Math.max(0, q);
  };
  let lines = '', balls = '';
  for (let i = 0; i < N; i++) {
    const o = pts[as[i]], [bx, by] = slots[i];
    const cls = o.m.f ? ' class="f"' : '';
    // номер стоит на полке, линия — от ближнего к детали конца полки
    const w = r + padOf(i), sy = by + r + sg, sx = o.x < bx ? bx - w : bx + w;
    lines += `<line${cls}${off(o)} x1="${sx.toFixed(2)}" y1="${sy.toFixed(2)}" x2="${o.x.toFixed(2)}" y2="${o.y.toFixed(2)}"/>`;
    lines += `<circle class="${o.m.f ? 'fdot' : 'dot'}"${off(o)} cx="${o.x.toFixed(2)}" cy="${o.y.toFixed(2)}" r="0.35"/>`;
    balls += `<g${cls}${off(o)} data-sh="${(bx - w).toFixed(2)} ${(bx + w).toFixed(2)} ${sy.toFixed(2)}"><path d="M${(bx - w).toFixed(2)} ${sy.toFixed(2)}L${(bx + w).toFixed(2)} ${sy.toFixed(2)}"/>${frameOf(o2.cf, bx, by, r)}<text x="${bx.toFixed(2)}" y="${(by + fs * 0.36).toFixed(2)}" font-size="${((BIG[o2.cf] || 1) * (o.m.f ? fs * 0.82 : fs * Math.min(1, 3.4 / String(labelOf(o.m)).length))).toFixed(2)}">${esc(o.m.f || labelOf(o.m))}</text></g>`;
  }
  return `<svg class="co" viewBox="0 0 ${VW} ${H}" preserveAspectRatio="none">${dots}${lines}${balls}</svg>`;
}
// Знаки открывания фасадов и «От нажатия» — отдельным слоем (номера выносок и их правки не сдвигаются).
function openSvg(shot, vb) {
  let l = '', t = ''; const n = v => v.toFixed(2);
  for (const o of shot.ops || []) {
    if (o.l.length || o.ring) l += `<g class="${o.dash ? 'opi' : 'opo'}" data-f="${o.key || ''}">${o.l.map(a => `<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(a[2])}" y2="${n(a[3])}"/>`).join('')}${o.ring ? `<circle cx="${n(o.ring.c[0])}" cy="${n(o.ring.c[1])}" r="${n(o.ring.r)}"/><circle class="fd" cx="${n(o.ring.c[0])}" cy="${n(o.ring.c[1])}" r="${n(o.ring.r * 0.2)}"/>` : ''}</g>`;
    if (o.tip) {
      const fs = 1.55, d = Math.min(5, Math.max(2.4, o.h * 0.22)), x = o.c[0] + 1.6, y = o.c[1] + d;
      t += `<g class="dmg otip"><line x1="${n(x)}" y1="${n(y - fs * 0.5)}" x2="${n(o.c[0])}" y2="${n(o.c[1])}"/><circle class="fd" cx="${n(o.c[0])}" cy="${n(o.c[1])}" r="0.3"/><text x="${n(x)}" y="${n(y + fs * 0.4)}" font-size="${fs}">От нажатия</text></g>`;
    }
  }
  return l || t ? `<svg class="op" viewBox="${vb}" preserveAspectRatio="none">${l}${t}</svg>` : '';
}
// Габариты на виде: линия вдоль ребра, цифра снаружи.
function dimsSvg(shot, vb) {
  const n = v => v.toFixed(2); let s = '';
  for (const { a, b, o, t } of shot.dims || []) {
    const k = 4.2, A = [a[0] + o[0] * k, a[1] + o[1] * k], B = [b[0] + o[0] * k, b[1] + o[1] * k], e = 5;
    let g = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI; if (g > 90.1) g -= 180; if (g <= -89.9) g += 180;
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / L, uy = (B[1] - A[1]) / L, tk = p => `<line x1="${n(p[0] - (ux + o[0]) * 0.6)}" y1="${n(p[1] - (uy + o[1]) * 0.6)}" x2="${n(p[0] + (ux + o[0]) * 0.6)}" y2="${n(p[1] + (uy + o[1]) * 0.6)}" class="s"/>`;
    const nx = Math.sin(g * Math.PI / 180), ny = -Math.cos(g * Math.PI / 180), up = nx * o[0] + ny * o[1] > 0, fz = shot.dfs || 2.5, off = up ? 0.7 : fz + 0.1;
    const x = (A[0] + B[0]) / 2 + o[0] * off, y = (A[1] + B[1]) / 2 + o[1] * off;
    s += `<g class="dmg" data-o="${o[0]} ${o[1]}"><line class="s ext" x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(a[0] + o[0] * e)}" y2="${n(a[1] + o[1] * e)}"/><line class="s ext" x1="${n(b[0])}" y1="${n(b[1])}" x2="${n(b[0] + o[0] * e)}" y2="${n(b[1] + o[1] * e)}"/><line class="dl" x1="${n(A[0])}" y1="${n(A[1])}" x2="${n(B[0])}" y2="${n(B[1])}"/>${tk(A)}${tk(B)}<text x="${n(x)}" y="${n(y)}" font-size="${fz}" transform="rotate(${n(g)} ${n(x)} ${n(y)})">${t}</text></g>`;
  }
  return s ? `<svg class="vd" viewBox="${vb}" preserveAspectRatio="none">${s}</svg>` : '';
}
// Снимок шире обычного (на всю ширину листа): координаты — в прежних единицах (высота 95), чтобы размер
// номеров, линий и надписей на бумаге не менялся. rx — номера не дальше поля вокруг самого изделия.
function widen(s, base = 0.95) {
  if (!s || !s.url || s.w || Math.abs(s.ratio - base) < 1e-6) return s;
  const k = base / s.ratio, P = p => [p[0] * k, p[1] * k], M = m => ({ ...m, x: m.x * k }), w = 100 * k;
  const half = s.ext ? Math.max(Math.abs(s.ext[0]), Math.abs(s.ext[2])) * w / 2 : w / 2;
  return { ...s, ratio: base, w, hull: (s.hull || []).map(P), rx: Math.min(w / 2 - 4, half + 26), marks: (s.marks || []).map(M), fmarks: (s.fmarks || []).map(M),
    ops: (s.ops || []).map(o => ({ ...o, l: o.l.map(a => a.map(v => v * k)), c: P(o.c), h: o.h * k, w: o.w * k, ...(o.ring ? { ring: { ...o.ring, c: P(o.ring.c), r: o.ring.r * k } } : {}) })),
    dims: (s.dims || []).map(d => ({ ...d, a: P(d.a), b: P(d.b) })) };
}
function viewBox(shot, labelOf, fLabelOf, each, o2 = {}) {
  if (!shot || !shot.url) return '<div class="sc-view ph">Нет 3D-вида</div>';
  const H = 100 * (shot.ratio || 0.95), co = callouts(shot, labelOf, fLabelOf, each, o2);
  const wide = o2.names || o2.fnames, mx = wide && co ? NM : (shot.dims || []).length && !shot.nm ? 8 : 0, my = wide || !mx ? 0 : 8, VW = shot.w || 100, W = VW + 2 * mx, HH = H + 2 * my, vb = `${-mx} ${-my} ${W} ${HH}`, pc = v => (v * 100).toFixed(3) + '%';
  return `<div class="sc-view${mx ? ' wide' : ''}${shot.w || (wide && co) ? ' full' : ''}${shot.nm || shot.cut ? ' cut' : ''}" style="aspect-ratio:${(W / HH).toFixed(4)}${o2.fr && o2.fr.w ? `;width:${o2.fr.w.toFixed(1)}mm;height:auto;max-width:none` : ''}"><img src="${shot.url}" alt=""${mx ? ` style="inset:auto;left:${pc(mx / W)};top:${pc(my / HH)};width:${pc(VW / W)};height:${pc(H / HH)}"` : ''}>${co}${openSvg(shot, vb)}${dimsSvg(shot, vb)}</div>`;
}

// ---------------- Настройки вида листов: общие — на устройстве, по блокам — ещё и по модели
const VIEWS = [['isoR', '3/4 справа'], ['isoL', '3/4 слева'], ['topR', '3/4 справа сверху'], ['topL', '3/4 слева сверху'], ['front', 'Спереди'], ['back', 'Сзади'], ['left', 'Слева'], ['right', 'Справа'], ['top', 'Сверху'], ['cam', 'Как повёрнута 3D-модель']];
const MODES = [['xray', 'Прозрачный'], ['color', 'В цвете'], ['half', 'В цвете полупрозрачный'], ['line', 'Чёрно-белый'], ['xline', 'Чёрно-белый прозрачный']];
const FLAGS = [['fac', 'Фасады'], ['furn', 'Фурнитура и крепёж'], ['pTab', 'Таблица деталей'], ['fTab', 'Таблица фурнитуры'], ['curv', 'Листы криволинейных деталей'], ['cover', 'Лист общего вида'], ['report', 'Отчёт по проекту'], ['cuts', 'Разрезы фрезеровок и пазов'], ['front', 'Вид спереди с размерами полок'], ['opn', 'Открывание фасадов'], ['tip', 'Надпись «От нажатия» (Tip-On)'], ['uniq', 'Скрыть одинаковые позиции'], ['qr', 'QR-код'], ['logo', 'Логотип']];
const DEF = { view: 'isoR', mode: 'xray', fac: true, furn: true, pCall: true, fCall: true, pTab: true, fTab: true, curv: true, cover: true, qr: true, logo: true, cuts: true, front: true, report: true, num: 'auto', call: 'n', fcall: 'n', cf: 'c', cs: 100, dz: 100, tz: 100, fr: 100, sm: '', fvm: 'gap', fvS: true, fvW: true, fvH: true, fvC: false, fvF: false, opn: true, tip: true, uniq: false, lc: '', cc: '', au: '', ctk: 'tel', ctv: '', ctk2: 'wa', ctv2: '', ctk3: 'tg', ctv3: '' };
export const CTN = ['', '2', '3'];                               // три способа связи: ключи ctk/ctv, ctk2/ctv2, ctk3/ctv3
// Связь с конструктором внизу листа: значок и текст
export const CT = { tel: ['Телефон', '<path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z"/>'],
  wa: ['WhatsApp', '<path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 1.8a8.2 8.2 0 1 1-4.3 15.2l-.3-.2-2.9.8.8-2.8-.2-.3A8.2 8.2 0 0 1 12 3.800z" fill-rule="evenodd"/><path d="M8.900 7.200c-.2-.4-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.300-.3.300-.9.900-.9 2.100s.9 2.400 1 2.600c.1.200 1.800 2.800 4.400 3.800 2.100.900 2.600.700 3 .700.500-.1 1.500-.600 1.700-1.200.2-.6.200-1.100.1-1.200 0-.1-.2-.2-.5-.300l-1.700-.8c-.2-.1-.4-.1-.6.100l-.8 1c-.1.200-.3.200-.5.100a6.700 6.700 0 0 1-3.300-2.900c-.2-.3 0-.4.100-.5l.6-.7c.1-.2.100-.3 0-.5z"/>'],
  tg: ['Telegram', '<path d="M9.78 18.650l.28-4.230 7.680-6.920c.34-.310-.07-.460-.52-.190L7.740 13.300 3.640 12c-.88-.250-.89-.860.200-1.300l15.970-6.160c.73-.330 1.430.180 1.150 1.300l-2.720 12.810c-.19.910-.74 1.130-1.500.710L12.600 16.300l-1.990 1.930c-.23.230-.42.420-.83.420z"/>'],
  mail: ['Почта', '<path d="M3 5h18v14H3zm2 2.300V17h14V7.300l-7 5.200zM6.200 7l5.800 4.300L17.800 7z" fill-rule="evenodd"/>'],
  max: ['MAX', '<path d="M20.500 11.300c0 3.900-3.700 7-8.300 7-.9 0-1.800-.1-2.600-.4L4.500 19.500l1.400-3.600C4.100 14.600 3.200 13 3.200 11.300c0-3.900 3.700-7 8.300-7s9 3.100 9 7z" fill="none" stroke="currentColor" stroke-width="2"/>'],
  ig: ['Instagram', '<path d="M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" fill="none" stroke="currentColor" stroke-width="2"/>'],
  web: ['Сайт', '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18" fill="none" stroke="currentColor" stroke-width="1.800"/>'] };
// Вид спереди: какие размеры ставить
const FVM = [['gap', 'Между полками'], ['seq', 'Последовательно от дна']];
const FVD = [['S', 'Полки'], ['C', 'Ширина секций'], ['W', 'Общая ширина'], ['H', 'Общая высота'], ['F', 'Размеры фасадов']];
const CFR = [['c', 'Круг'], ['q', 'Квадрат'], ['n', 'Без рамки']];     // рамка номера выноски
const FOP = [['left', 'Петли слева'], ['right', 'Петли справа'], ['top', 'Петли сверху'], ['bottom', 'Петли снизу'], ['drawer', 'Ящик — вперёд'], ['sl', 'Вбок влево'], ['sr', 'Вбок вправо'], ['', 'Без знака']];
const HEX = /^#[0-9a-f]{6}$/i;
const load = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
// «3/4 справа/слева сверху»: номер в квадрате, название и размер у выноски. Свой выбор пользователя не трогаем; ушли с вида — как было.
const topLook = c => {
  const top = c.view === 'topR' || c.view === 'topL', look = { call: 's', fcall: 't', cf: 'q' }, was = { call: 'n', fcall: 'n', cf: 'c' };
  if (top === !!c.tp) return; c.tp = top;
  const [a, b] = top ? [was, look] : [look, was]; if (Object.keys(a).every(k => (c[k] || was[k]) === a[k])) Object.assign(c, b);
};
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } };
// «Повернуть в модели»: пока конструктор крутит блок на вкладке 3D — здесь его сессия (отмена при возврате).
let rot = null, scrollTo1 = null, scrollId = null, openF = null, openO = null, reuse = null, hold1 = null, openD = null, lastAt = null, annOn = false;
const opts = (list, cur) => list.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`).join('');

export const scrollToSheet = id => { scrollId = id; };
export function renderAssembly(root, model, viewer, meta = {}) {
  if (rot) rot.cancel();
  const cfg = { ...DEF, ...load('bqr-asm') }, mkey = 'bqr-asm:' + (model.name || ''), per = { off: [], view: {}, dir: {}, del: [], ...load(mkey) }; topLook(cfg);
  if (!per.dir || typeof per.dir !== 'object') per.dir = {};
  if (!Array.isArray(per.del)) per.del = [];
  if (!Array.isArray(per.secs)) per.secs = [];       // сечения: { id, key (блок, '' — вся модель) | all, after, at: 'in' | 'new', s, pos }
  if (!Array.isArray(per.exps)) per.exps = [];       // взрыв-схемы: { id, key, after, at: 'in' | 'new', gap, pos }
  if (!Array.isArray(per.extra)) per.extra = [];     // пустые листы: { id, after, title }
  if (!Array.isArray(per.order)) per.order = [];     // свой порядок листов: id подряд (и удалённых, и выключенных сейчас)
  if (!per.hideF || typeof per.hideF !== 'object') per.hideF = {};   // скрытые выноски фурнитуры: лист → названия
  if (!Array.isArray(per.hideAll)) per.hideAll = [];                 // то же для всех листов сразу
  for (const k of ['showF', 'soft']) if (!per[k] || typeof per[k] !== 'object') per[k] = {};   // showF: лист → показать вопреки общему списку; soft: скрыто без перестановки остальных
  if (!per.title || typeof per.title !== 'object') per.title = {};     // титульный лист: { on, поля }
  if (!per.fop || typeof per.fop !== 'object') per.fop = {};           // правки открывания фасадов: фасад → { t, i, tip }, читает viewer.facadeMarks
  const TT = per.title; if (!Array.isArray(TT.v)) TT.v = []; if (!Array.isArray(TT.matOff)) TT.matOff = []; if (!Array.isArray(TT.furOff)) TT.furOff = [];
  const tvN = TT.on ? Math.min(12, Math.max(0, TT.vn | 0)) : 0, tvOf = i => ({ v: 'isoR', d: true, ...(TT.v[i] || {}) });
  // «Размер чертежа» на титульном листе (tt) и листах видов (номер вида), % от обычного: камера ближе или дальше, линии и цифры те же
  if (!TT.z || typeof TT.z !== 'object') TT.z = {};
  const zOf = k => Math.min(200, Math.max(50, Math.round(+TT.z[k]) || Math.round(+cfg.dz) || 100)) / 100;
  // Масштаб чертежа (dz) и таблиц (tz) в процентах: общий — в «Вид чертежей», на листе — свой (per.dz, per.tz: ключ листа → %). 100 % — лист как прежде.
  // fr — своя рамка листа [ширина %, высота %]; hw — свой состав фурнитуры; fv — размеры вида спереди; fdel — удалённые размеры
  for (const k of ['dz', 'tz', 'fr', 'hw', 'fv', 'fdel']) if (!per[k] || typeof per[k] !== 'object') per[k] = {};
  const DZ = [50, 200], TZ = [60, 200], lim = (v, l) => Math.min(l[1], Math.max(l[0], Math.round(+v) || 100));
  const dzOf = id => lim(per.dz[id] ?? cfg.dz, DZ) / 100, tzOf = id => lim(per.tz[id] ?? cfg.tz, TZ) / 100;
  const FR = [40, 150], frPc = id => { const v = per.fr[id], c = lim(cfg.fr, FR); return Array.isArray(v) && v.length === 2 ? v.map(x => Math.min(400, Math.max(20, Math.round(+x) || 100))) : [c, c]; };
  // Рамка листа id: обычный размер W0 × H0 мм, предел MW × MH → { on — своя, w, h — мм }
  const frame = (id, W0, H0, MW, MH) => { const [a, b] = frPc(id), on = a !== 100 || b !== 100, f = { id, W0, H0, MW, MH, on, w: W0, h: H0 }; if (on) { f.w = Math.min(MW, Math.max(40, W0 * a / 100)); f.h = Math.min(MH, Math.max(35, H0 * b / 100)); } return f; };
  const fvOf = (key, k) => ((per.fv[key] || {})[k] ?? cfg['fv' + k]);
  // На листах уже правили выноски вручную — их расстановка привязана к порядку, поэтому оставляем прежний вид.
  if (!cfg.fMode) cfg.fMode = Object.values(load('bqr-asm-ann:' + (model.name || ''))).some(r => r && ['m', 'c', 't'].some(k => Object.keys(r[k] || {}).some(x => /^[CDS]\d/.test(x)))) ? 'type' : 'each';
  const isDir = v => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const own = (model.own || []).filter(p => !isRoom(p));
  // Номера: сквозные 1, 2, 3… или позиции из Базиса с иерархией (01.05 — деталь 5 сборки 01)
  const hier = cfg.num === 'b' || (cfg.num === 'auto' && hasHier(own));
  const lab = p => (hier && hierPos(p)) || (p.n ?? ''), byNum = new Map(own.map(p => [p.n, p]));
  const labN = n => { const p = byNum.get(n); return p ? lab(p) : n ?? ''; };
  // Сборки Базиса внутри одного блока сайта (все шкафы в общей папке): детали 01.xx, 02.xx… — отдельные блоки чертежа.
  const preOf = p => { const m = hier && String(hierPos(p)).match(/^(.+?)[.\-\/]/); return m ? m[1] : ''; };
  // Сборочные единицы Базиса: если блок сайта почти целиком из них состоит (общая папка со шкафами) — каждая отдельный блок
  // чертежа, иначе — свой лист внутри блока, как у ящика.
  const ug = unitGroups(model, own), uTop = new Map();
  const uTopB = b => ug.some(u => u.isTop && u.block === b);
  const split = new Set(), subName = new Map(), bkM = new Map();
  // Сборочные единицы отмечены в самой модели — делим по ним, а не по догадке из позиций.
  if (hier && !ug.some(u => u.real)) for (const b of new Set(own.map(p => p.block || '—'))) {
    const l = own.filter(p => (p.block || '—') === b), c = new Map(); for (const p of l) if (preOf(p)) c.set(preOf(p), (c.get(preOf(p)) || 0) + 1);
    if ([...c.values()].filter(n => n > 1).length > 1 && [...c.values()].reduce((a, n) => a + n, 0) >= l.length * 0.6) split.add(b);
  }
  for (const b of new Set(ug.map(u => u.block))) {
    const t = ug.filter(u => u.block === b && u.top), l = own.filter(p => (p.block || '—') === b);
    if (split.has(b) || t.length < 2 || t.reduce((a, u) => a + u.all.length, 0) < l.length * 0.6) continue;
    split.add(b); for (const u of t) { u.isTop = true; for (const p of u.all) uTop.set(p, u); }
  }
  for (const p of own) { const b = p.block || '—', u = uTop.get(p), t = u ? u.key : preOf(p); bkM.set(p, split.has(b) && t && (u || !uTopB(b)) ? b + '\u0002' + t : b); }
  for (const u of ug) if (u.isTop) subName.set(u.block + '\u0002' + u.key, u.label);
  for (const k of new Set(bkM.values())) if (k.includes('\u0002') && !subName.has(k)) {       // имя сборки — папка Базиса, в которой больше всего её деталей
    const c = new Map(); for (const p of own) if (bkM.get(p) === k) { const sg = String(p.path || '').split(' / ').map(x => x.trim()).filter(Boolean), i = sg.indexOf(p.block), n = sg[i + 1] || sg[sg.length - 1] || ''; c.set(n, (c.get(n) || 0) + 1); }
    const n = [...c].sort((x, y) => y[1] - x[1])[0]; subName.set(k, n && n[0] || k.split('\u0002')[1]);
  }
  const bk = p => bkM.get(p) || p.block || '—', rb = b => String(b).split('\u0002')[0];   // rb — блок сайта
  const all = (model.blocks || []).filter(b => b && b !== '—').concat('—').flatMap(b => { const ks = [...new Set(own.filter(p => (p.block || '—') === b).map(bk))]; return split.has(b) ? ks.sort(cmpPos) : ks; });
  let blocks = all.filter(b => !per.off.includes(b)); if (!blocks.length && !cfg.cover) blocks = all.slice();
  const glue = glueOf(model), hwU = k => ({ ...hwSet(), ...(per.hw[k] || {}) }), units = hwUnits(model).filter(u => u.p), hwAll = hwUnits(model), numOf = new Map(all.map((b, i) => [b, i + 1])), posB = new Map(all.map((b, i) => [b, String(i + 1)]));
  if (hier) {                                         // номер блока — общая часть позиций его деталей: «01» у 01.01, 01.02…
    const pre = all.map(b => { const c = new Map(), l = own.filter(p => bk(p) === b);
      for (const p of l) { const m = [0, preOf(p)]; if (m[1]) c.set(m[1], (c.get(m[1]) || 0) + 1); }
      const t = [...c].sort((x, y) => y[1] - x[1])[0]; return t && t[1] >= l.length * 0.5 ? t[0] : ''; });
    all.forEach((b, i) => { if (pre[i] && pre.filter(x => x === pre[i]).length === 1) posB.set(b, pre[i]); });
  }
  // Ящики внутри блоков — каждый на своём листе; лист блока — без них.
  const dws = mergeUnits(drawerGroups(own), ug.filter(u => !u.isTop)), dOf = new Map(), dByB = new Map(), keyBlock = new Map();
  for (const d of dws) d.ab = bk(d.parts.find(p => bk(p) !== rb(bk(p))) || d.parts[0]);   // блок чертежа, которому принадлежит ящик
  for (const d of dws) { for (const p of d.parts) dOf.set(p, d); if (!dByB.has(d.ab)) dByB.set(d.ab, []); dByB.get(d.ab).push(d); keyBlock.set(d.key, d.ab); }
  const inside = (d, c, t) => c && d.box && c.every((v, k) => v >= d.box[k] - t && v <= d.box[k + 3] + t);
  const unitDrawer = u => {
    if (u.part) return dOf.get(u.part) || null;             // крепёж — по детали, в которой его отверстия
    // покупное изделие: по пути в Базисе (группа ящика), иначе по месту — ручка торчит перед фасадом
    let cand = dws.filter(d => u.path && (u.path === d.prefix || String(u.path).startsWith(d.prefix + ' / ')));
    if (!cand.length) cand = dws.filter(d => inside(d, u.p, /ручк|кнопк/i.test(u.name || '') ? 40 : 3));
    if (!cand.length) return null;
    let best = cand[0], bd = Infinity;
    for (const d of cand) {                                // ближе всего к габариту ящика; внутри нескольких — к центру
      const out = Math.hypot(...[0, 1, 2].map(k => Math.max(d.box[k] - u.p[k], 0, u.p[k] - d.box[k + 3])));
      const x = out * 1e6 + Math.hypot(...[0, 1, 2].map(k => (d.box[k] + d.box[k + 3]) / 2 - u.p[k]));
      if (x < bd) { bd = x; best = d; }
    }
    return best;
  };
  // Фурнитура сборки: по детали с отверстиями, иначе — чей габарит ближе (меньший, если внутри нескольких)
  const subBox = [...subName.keys()].map(k => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of own) if (bk(p) === k && p.wb) for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], p.wb[i]); b[i + 3] = Math.max(b[i + 3], p.wb[i + 3]); } return { k, b }; });
  const ubOf = u => {
    const b = u.block || '—'; if (!split.has(b)) return b; if (u.part && bk(u.part) !== b) return bk(u.part);
    let r = b, bd = Infinity, bv = Infinity;
    for (const x of subBox) if (rb(x.k) === b) { let d = 0, v = 1; for (let i = 0; i < 3; i++) { d += Math.max(x.b[i] - u.p[i], 0, u.p[i] - x.b[i + 3]) ** 2; v *= x.b[i + 3] - x.b[i] + 1; } d = Math.sqrt(d); if (d < bd - 1 || (d < bd + 1 && v < bv)) { r = x.k; bd = d; bv = v; } }
    return r;
  };
  const ubM = new Map(units.map(u => [u, ubOf(u)])), keyU = u => { const d = unitDrawer(u); return d ? d.key : ubM.get(u) || ubOf(u); }, unitKey = new Map(units.map(u => [u, keyU(u)]));
  // Фурнитура листа: общая или со своим составом
  const uC = new Map(), unitsOf = k => { if (!per.hw[k]) return units.filter(u => unitKey.get(u) === k); if (!uC.has(k)) uC.set(k, hwUnits(model, hwU(k)).filter(u => u.p && keyU(u) === k)); return uC.get(k); };
  const groups = new Map();
  for (const k of new Set([...subName.keys(), ...split])) if (all.includes(k) && !dByB.has(k)) dByB.set(k, []);
  for (const [b, list] of dByB) {
    const inD = new Set(list.flatMap(d => d.parts));
    groups.set(b, { block: rb(b), sub: split.has(rb(b)), parts: new Set(own.filter(p => bk(p) === b && !inD.has(p))), units: units.filter(u => unitKey.get(u) === b) });
    for (const d of list) groups.set(d.key, { block: rb(b), drawer: true, parts: new Set(d.parts), units: units.filter(u => unitKey.get(u) === d.key) });
  }
  let total = 1, pageOf = () => 0;                  // считаются после разбивки блоков на листы и удаления
  const sheets = [], XT = new Map();                 // XT — таблицы и подписи блока для листа взрыв-схемы
  let cover = [];
  const date = new Date().toLocaleDateString('ru-RU');
  const labelB = b => b === '—' ? 'Детали вне блоков' : subName.get(b) || b;

  // размеры блоков и всей модели (по деталям)
  const bbOf = list => {
    const ps = list.filter(p => p.wb); if (!ps.length) return null;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of ps) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.wb[k]); mx[k] = Math.max(mx[k], p.wb[k + 3]); }
    return [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
  };
  // Параметры снимков 3D-видов (их же повторяет выгрузка листа в DXF — линии деталей те же).
  const shotOpts = { view: b => (isDir(per.dir[b]) && per.dir[b]) || (b && per.view[keyBlock.get(b) || b]) || cfg.view, mode: cfg.mode, noFac: !cfg.fac, hw: cfg.furn, groups, units: k => k && per.hw[k] ? unitsOf(k) : null, blockOf: bk, open: cfg.opn, tip: cfg.tip,
    lineColor: HEX.test(cfg.lc) ? cfg.lc : '' };
  // Снимки по требованию: рядом с таблицей — side, на весь лист — wide, на листах с ручными правками выносок — old
  // (прежний кадр: правки привязаны к его координатам).
  const KIND = { old: [0.95, {}], side: [1.02, { tight: [0.76, 0.78], fitHw: true }], wide: [0.95 / 1.74, { tight: [0.8, 0.78], fitHw: true }], dims: [0.95 / 1.86, { tight: [0.86, 0.86] }] };
  const SIDEH = 138, INW = 265, tabPct = z => z === 1 ? 47 : Math.min(62, Math.max(26, 47 * z)), vwOf = z => z === 1 ? 0 : INW * (1 - tabPct(z) / 100) - 5;   // рядом с таблицей: высота вида, ширина листа внутри полей, доля таблицы
  const annOld = load('bqr-asm-ann:' + (model.name || '')), edited = t => { const r = annOld[t]; return !!r && ['m', 'c', 't'].some(k => Object.keys(r[k] || {}).some(x => /^[CDS]\d/.test(x))); };
  const keys = blocks.flatMap(b => [b, ...(dByB.get(b) || []).map(d => d.key)]);
  const take = (key, kind, o = shotOpts, x = {}) => {
    if (!viewer || !viewer.shotIso) return null;
    try { const s = viewer.shotIso([key], 1400, x.ratio || KIND[kind][0], { ...o, ...(KIND[kind] || [])[1], ...(x.tight ? { tight: x.tight } : {}) })[0]; if (s && x.nm) s.nm = true; if (s && x.tight && x.cut !== false) s.cut = true; return x.fr ? widen(s, x.base || KIND.side[0]) : kind === 'wide' || kind === 'dims' || kind === 'tt' ? widen(s) : s; } catch (e) { console.warn('assembly shot', e); return null; }
  };
  // Меняли только выноски — снимки те же, заново не рисуем.
  const shotC = reuse || new Map(), dimO = { ...shotOpts, dims: true }; reuse = null;
  // Свой масштаб: камера ближе или дальше (z), рядом с таблицей другой ширины — другая рамка (vw — ширина вида, мм)
  const scx = (kind, z = 1, vw = 0) => z === 1 && !vw ? null : { tight: (KIND[kind][1].tight || [0.8, 0.8]).map(v => v * z), cut: z > 1.2, ...(vw ? { ratio: SIDEH / vw, fr: true } : {}) };
  // Рамка вида: kind — кадр, solo — вид на весь лист (иначе рядом с таблицей масштаба vt), mx, my — поля под названия и размеры.
  // Линии и цифры на бумаге остаются прежней величины: меняется само поле вида.
  const frV = (id, kind, { solo = false, vt = 1, mx = 0, my = 0, z = 1 } = {}) => {
    const K = { side: [100, 102], wide: [100 * 1.74, 95], dims: [186, 95], old: [100, 95] }[kind], vw = vwOf(vt) || INW - INW * 0.47 - 5, h0 = solo ? 146 : SIDEH;
    const WU = (solo || vt === 1 ? K[0] : 102 * vw / SIDEH) + 2 * mx, HU = K[1] + 2 * my, u = Math.min(h0 / HU, (solo ? INW : vw) / WU), f = frame(id, WU * u, HU * u, solo ? INW : 205, solo ? 154 : 148);
    if (!f.on) return f;
    const nm = kind === 'dims' && z > 1, hu = f.h / u - (nm ? 0 : 2 * my), wu = Math.max(20, f.w / u - (nm ? 0 : 2 * mx)), tt = (KIND[kind][1].tight || [0.8, 0.8]).map((v, i) => v * z * (nm ? (i ? 95 / 111 : 186 / 202) : 1));
    f.x = { ratio: hu / wu, base: hu / 100, fr: true, tight: tt, cut: z > 1.2, ...(nm ? { nm: true } : {}) }; return f;
  };
  const shotD = (key, kind, x = null) => { const k = kind + (x ? '@' + [x.tight[0].toFixed(3), (x.ratio || 0).toFixed(3), ...(x.base ? [x.base.toFixed(3)] : [])].join('@') : '') + '|' + key; if (!shotC.has(k)) { const s = take(key, kind, dimO, x || {}); shotC.set(k, s); } return shotC.get(k); };
  const shot1 = (key, kind, x) => { const s = shotD(key, kind, x); return s && { ...s, dims: [] }; };      // размеры — только на листе «вид спереди»
  if (!shotC.size && viewer && viewer.shotIso) try { for (const s of viewer.shotIso(keys, 1400, KIND.side[0], { ...dimO, ...KIND.side[1] })) shotC.set('side|' + s.block, s); } catch (e) { console.warn('assembly shots', e); }
  // Титульный: свои виды всей модели — ракурс и размеры по выбору
  const tvOpts = i => ({ ...shotOpts, view: () => { const d = per.dir['tv:' + i]; return isDir(d) ? d : tvOf(i).v; }, dims: !!tvOf(i).d, noFac: !cfg.fac || !!tvOf(i).nf, open: TT.open !== false, tip: TT.tip !== false });
  const tvName = i => `Вид ${i + 1}: ${isDir(per.dir['tv:' + i]) ? 'свой ракурс' : ((VIEWS.find(x => x[0] === tvOf(i).v) || VIEWS[0])[1]).toLowerCase()}`, tvOld = i => zOf(i) === 1 && !frame('tv:' + i, 1, 1, 9, 9).on && edited(tvName(i)), tvKind = i => tvOld(i) ? 'old' : tvOf(i).d ? 'dims' : 'wide',
    big = (kind, z) => z === 1 || !KIND[kind][1].tight ? {}
      // с размерами: при увеличении снимок занимает и поля рамки, иначе изделие обрезалось бы раньше размеров
      : kind === 'dims' && z > 1 ? { ratio: 111 / 202, nm: true, tight: KIND.dims[1].tight.map((v, i) => v * z * (i ? 95 / 111 : 186 / 202)) }
        : { tight: KIND[kind][1].tight.map(v => v * z) };
  const tvF = i => frV('tv:' + i, tvKind(i), { solo: true, z: zOf(i), ...(tvKind(i) === 'dims' ? { mx: 8, my: 8 } : {}) });
  // картинка титульного: рамка точно по месту на листе; при увеличении она сначала шире (за счёт столбца с текстом), потом ближе камера
  const ttLs = ['mat', 'fur'].some(k => TT[k] === 'm' || (TT[k] === 't' && String(TT[k + 'T'] || '').trim())), ttW0 = TTW * Math.min(TTX, Math.max(1, zOf('tt'))), ttF = frame('title', ttW0, ttLs ? 106 : 138, TTW * TTX, ttLs ? 106 : 140), ttH = ttF.h, ttW = ttF.w, ttR = zOf('tt') / (ttW0 / TTW);
  const tvShots = []; let ttShot = null;
  if (TT.on && viewer && viewer.shotIso) try {
    for (let i = 0; i < tvN; i++) { const k = 'tv|' + i; if (!shotC.has(k)) shotC.set(k, take('', tvKind(i), tvOpts(i), tvF(i).x || big(tvKind(i), zOf(i)))); tvShots.push(shotC.get(k)); }
    if (!((meta.render && meta.render()) || {}).url) { if (!shotC.has('tt')) shotC.set('tt', take('', 'tt', { ...shotOpts, open: TT.open !== false, tip: TT.tip !== false }, { ratio: ttH / ttW, tight: [0.9 * ttR, 0.86 * ttR] })); ttShot = shotC.get('tt'); }
  } catch (e) { console.warn('title shots', e); }
  const names = cfg.call === 't' || cfg.call === 's' ? m => { const p = byNum.get(m.n) || {}, n = String(p.name || p.label || '').split(/\r?\n/)[0].trim(); return { t: n !== String(lab(p)) ? n : '', b: cfg.call === 's' && p.L ? `${rL(p.L)} × ${rL(p.W)} × ${fmtL(p.t)}` : '' }; } : null;
  const uniq = cfg.uniq ? m => { const p = byNum.get(m.n) || {}; return hier && hierPos(p) ? String(lab(p)) : [p.name, p.mat, rL(p.L), rL(p.W), p.t].join('|'); } : null;
  if (!per.call || typeof per.call !== 'object') per.call = {};
  const csN = v => Math.min(250, Math.max(50, Math.round(+v) || 100)), csOf = k => csN((k != null && (per.call[k] || {}).z) || cfg.cs) / 100;   // размер номеров: общий, на листе — свой
  const csBox = (at, v, t, own) => `<span class="shz" title="${t}"><span class="muted">Размер номеров</span><button type="button" ${at}="-10" aria-label="Номера мельче"${v <= 50 ? ' disabled' : ''}>－</button><button type="button" ${at}="0" title="${own ? 'Как на остальных листах' : 'Вернуть обычный размер'}">${v} %</button><button type="button" ${at}="10" aria-label="Номера крупнее"${v >= 250 ? ' disabled' : ''}>＋</button></span>`;
  const co2 = { names, uniq, cf: cfg.cf, cs: csOf() }, fnOf = list => (cfg.fcall === 't' ? l => { const o = list.find(x => x.pos === l); return o ? { t: o.title, b: `${o.q} шт.` } : { num: l }; } : null);
  const shotOf = b => ['side', 'wide', 'old'].map(k => shotC.get(k + '|' + b)).find(Boolean) || shot1(b, 'side');
  // Выноски: общие переключатели вверху, на отдельном листе — своё значение
  const onP = k => ((per.call[k] || {}).p ?? cfg.pCall), onF = k => cfg.furn && ((per.call[k] || {}).f ?? cfg.fCall);
  // Что из фурнитуры скрыто на листе: общий список, поверх него — выбор самого листа
  const hidOf = k => { const h = new Set(per.hideAll.concat(per.hideF[k] || [])); for (const n of per.showF[k] || []) h.delete(n); return h; };
  const sizeOf = b => { const s = shotOf(b); if (s && s.size) return s.size; return bbOf(b ? own.filter(p => bk(p) === b) : own) || [0, 0, 0]; };

  const logo = meta.logo || 'base';                 // свой логотип мастера или базовый знак KONTUR
  const head = (n, title, sub, qrUrl, qrCap) => `
    <div class="sc-head sc-asm"><div class="sc-l">${cfg.logo ? logoHtml(logo) : ''}</div><h1>${esc(title)}</h1><div class="sc-r"><div class="sc-meta">лист ${n} из ${total} · ${date}<br>Сборочный чертёж</div>
      ${cfg.qr ? (Array.isArray(qrUrl) ? qrUrl : [[qrUrl, qrCap]]).filter(q => q[0]).map(([u, c]) => `<div class="sc-qr" title="${esc(u)}">${qrSvg(u)}<small>${esc(c)}</small></div>`).join('') : ''}</div></div>
    <div class="sc-sub">${sub}</div>`;
  const foot = n => `<div class="sc-foot">${n} / ${total}</div>`;

  // Титульный лист: листовой материал и фурнитура — из модели (галочками) или своим текстом; виды модели на следующих листах
  const ttMats = [...new Set(own.map(p => p.mat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
  const ttFur = (() => { const m = new Map(); for (const u of hwAll) { const t = splitName(u.name).title, k = normName(t); if (!k) continue; const o = m.get(k) || { t, nk: k, k: u.kind, q: 0 }; o.q += u.q; m.set(k, o); } return [...m.values()].sort((a, b) => abc(a.t, b.t)); })();
  function ttExtra() {
    const sec = (k, t, list) => `<div class="ttx"><label>${t} <select data-tm="${k}">${opts([['', 'Не показывать'], ['m', 'Выбрать из модели'], ['t', 'Заполнить самому']], TT[k] || '')}</select></label>
      ${TT[k] === 'm' ? `<div class="ttl">${list.map((n, i) => `<label class="chk"><input type="checkbox" data-tl="${k}:${i}"${TT[k + 'Off'].includes(n) ? '' : ' checked'}> ${esc(n)}</label>`).join('') || '<span class="muted">В модели ничего нет</span>'}</div>` : ''}
      ${TT[k] === 't' ? `<textarea data-tt="${k}T" rows="4" maxlength="1500" placeholder="Каждая строка — отдельной строкой на листе">${esc(TT[k + 'T'] || '')}</textarea>` : ''}</div>`;
    return `${sec('mat', 'Листовой материал', ttMats)}${sec('fur', 'Фурнитура', ttFur.map(o => o.t))}
      <div class="ttx"><label>Листов с видами модели после титульного <input type="number" data-tvn min="0" max="12" value="${tvN}"></label>
        ${Array.from({ length: tvN }, (_, i) => `<div class="ttv"><span>Вид ${i + 1}</span><select data-tv="${i}">${isDir(per.dir['tv:' + i]) ? '<option value="__own" selected>Свой (повёрнут в модели)</option>' : ''}${opts(VIEWS, isDir(per.dir['tv:' + i]) ? '' : tvOf(i).v)}</select><label class="chk"><input type="checkbox" data-td="${i}"${tvOf(i).d ? ' checked' : ''}> с размерами</label><label class="chk"><input type="checkbox" data-tf="${i}"${tvOf(i).nf ? ' checked' : ''}> скрыть фасады</label></div>`).join('')}</div>
      <div class="row"><label class="chk"><input type="checkbox" data-to="open"${TT.open !== false ? ' checked' : ''}> Открывание фасадов на титульном и его видах</label><label class="chk"><input type="checkbox" data-to="tip"${TT.tip !== false ? ' checked' : ''}> «От нажатия» на титульном и его видах</label></div>`;
  }
  const out = [`<div class="dochead noprint"><h1>Сборочный чертёж</h1>
    <span class="muted">${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · <span id="asmN"></span> лист(ов)</span>
    <button class="primary" id="asmPrint">🖨 Печать в PDF</button></div>
    <p class="muted noprint">Лист 1 — общий вид и сводные таблицы, дальше — по листу на блок. QR на листе блока: первый открывает сам блок в 3D, второй — его 3D-сборку. Печать: «Альбомная», поля минимальные.</p>
    ${hwAll.length ? hwBar(model) : ''}
    <div class="row noprint asmcall"><b>Выноски на чертежах:</b>
      <button type="button" class="callsw${cfg.pCall ? ' on' : ''}" data-call="pCall" aria-pressed="${!!cfg.pCall}">${cfg.pCall ? '✓' : '✕'} Детали</button>
      <button type="button" class="callsw${cfg.fCall && cfg.furn ? ' on' : ''}" data-call="fCall" aria-pressed="${!!(cfg.fCall && cfg.furn)}">${cfg.fCall && cfg.furn ? '✓' : '✕'} Фурнитура</button>
      ${ttFur.length ? `<details class="fhid fall"><summary title="Какие выноски фурнитуры показывать на всех листах">Ф Скрыть выборочно${per.hideAll.length && ttFur.some(o => per.hideAll.includes(o.nk)) ? ` <b>· скрыто ${ttFur.filter(o => per.hideAll.includes(o.nk)).length}</b>` : ''}</summary><div><span class="muted">Снимите галочку — выноски этой фурнитуры пропадут на всех листах. На отдельном листе можно выбрать иначе. В таблицах фурнитура остаётся.</span><label class="chk"><input type="checkbox" data-fa="*"${ttFur.every(o => per.hideAll.includes(o.nk)) ? '' : ' checked'}> <b>Все</b></label>${ttFur.map((o, i) => `<label class="chk"><input type="checkbox" data-fa="${i}"${per.hideAll.includes(o.nk) ? '' : ' checked'}> ${esc(o.t)} <span class="muted">${o.q} шт.</span></label>`).join('')}</div></details>` : ''}
      <label>Рамка номера <select data-cf>${opts(CFR, cfg.cf)}</select></label>
      ${csBox('data-cz', csN(cfg.cs), 'Размер номеров позиций на всех листах')}
      <span class="muted">На отдельном листе — кнопками над этим листом.</span></div>
    <div class="row noprint asmcall"><b>Масштаб на всех листах:</b> @@SC@@</div>
    <details class="asmset noprint"${load('bqr-asm').open ? ' open' : ''}><summary>⚙ Вид чертежей</summary>
      <div class="row"><label>Ракурс <select data-k="view">${opts(VIEWS, cfg.view)}</select></label><label>Стиль <select data-k="mode">${opts(MODES, cfg.mode)}</select></label><label>Вид сечений <select data-k="sm">${opts([['', 'Как стиль чертежей'], ...SEC_MODES], cfg.sm)}</select></label></div>
      <div class="row"><label>Размеры на виде спереди <select data-k="fvm">${opts(FVM, cfg.fvm)}</select></label>${FVD.map(([k, t]) => `<label class="chk"><input type="checkbox" data-k="fv${k}"${cfg['fv' + k] ? ' checked' : ''}> ${t}</label>`).join('')}</div>
      <div class="row"><label>Номера деталей <select data-k="num">${opts([['auto', 'Как в Базисе, если есть иерархия'], ['b', 'Позиции из Базиса (01.05)'], ['n', 'Сквозные (1, 2, 3…)']], cfg.num)}</select></label>
        <label>Выноски фурнитуры <select data-k="fMode">${opts([['each', 'У каждой'], ['type', 'Одна на вид изделия']], cfg.fMode)}</select></label>
        <label>Выноски деталей <select data-k="call">${opts([['n', 'Цифры'], ['t', 'Номера и названия'], ['s', 'Номера, названия и размеры']], cfg.call)}</select></label>
        <label>Подписи фурнитуры <select data-k="fcall">${opts([['n', 'Цифры'], ['t', 'Название фурнитуры']], cfg.fcall)}</select></label></div>
      <div class="row"><label>Конструктор <input type="text" data-k="au" maxlength="80" value="${esc(cfg.au)}" placeholder="Имя — внизу каждого листа"></label>
        ${CTN.map((n, i) => `<span class="ctp"><label>${i ? `Связь ${i + 1}` : 'Связь с конструктором 1'} <select data-k="ctk${n}">${opts(Object.entries(CT).map(([k, v]) => [k, v[0]]), cfg['ctk' + n])}</select></label><input type="text" data-k="ctv${n}" maxlength="80" value="${esc(cfg['ctv' + n])}" placeholder="Номер, ник или адрес" aria-label="Связь с конструктором ${i + 1}: номер, ник или адрес"></span>`).join('')}</div>
      <div class="row"><label class="chk"><input type="checkbox" data-tt="on"${per.title.on ? ' checked' : ''}> Титульный лист</label></div>
      ${per.title.on ? `<div class="ttf">${[['kind', 'Вид документа', 'Сборочный чертёж'], ['name', 'Название', model.name], ['ord', 'Заказ', model.order || ''], ['firm', 'Компания', ''], ['cust', 'Заказчик', ''], ['addr', 'Адрес', ''], ['tel', 'Телефон', ''], ['auth', 'Конструктор', ''], ['date', 'Дата', date], ['note', 'Примечание', '']].map(([k, t, ph]) => `<label>${t}<input type="text" data-tt="${k}" value="${esc(per.title[k] || '')}" placeholder="${esc(ph)}" maxlength="200"></label>`).join('')}</div>${ttExtra()}` : ''}
      <div class="row cols"><label>Контуры деталей <input type="color" data-k="lc" value="${HEX.test(cfg.lc) ? cfg.lc : '#1b1f24'}"></label>
        <label>Выноски деталей <input type="color" data-k="cc" value="${HEX.test(cfg.cc) ? cfg.cc : '#4f6bff'}"></label>
        ${cfg.lc || cfg.cc ? '<button type="button" id="asmCol">Цвета по умолчанию</button>' : '<span class="muted">Пока цвета не выбраны, контуры — по материалу (как в 3D).</span>'}</div>
      <div class="row">${FLAGS.map(([k, t]) => `<label class="chk"><input type="checkbox" data-k="${k}"${cfg[k] ? ' checked' : ''}> ${t}</label>`).join('')}</div>
      <div class="bl">${all.map((b, i) => `<div><label class="chk"><input type="checkbox" data-b="${i}"${per.off.includes(b) ? '' : ' checked'}> Блок ${i + 1}: ${esc(labelB(b))}</label><select data-v="${i}">${isDir(per.dir[b]) ? '<option value="__own" selected>Свой (повёрнут в модели)</option>' : ''}<option value="">Общий ракурс</option>${opts(VIEWS, isDir(per.dir[b]) ? '' : per.view[b])}</select></div>`).join('')}</div>
      <button id="asmReset">Сбросить настройки</button></details>
    <div id="asmDel"></div>
    <div class="sc${cfg.mode === 'line' || cfg.mode === 'xline' ? ' bw' : ''}"${HEX.test(cfg.cc) ? ` style="--co:${cfg.cc}"` : ''}>`];

  // Таблицы своего масштаба: сколько строк помещается, меряем; остаток — на следующие листы.
  const zt = (html, z) => z === 1 ? html : `<div style="zoom:${z}">${html}</div>`;
  const colMm = z => Math.min(130, INW * tabPct(z) / 100);
  // колонки → одна таблица (при разбивке заголовок и шапка повторяются — убираем повтор)
  const joinCols = cols => cols.reduce((a, c) => { const m = c.match(/^<h3>([^<]*) \(продолжение\)<\/h3><table[^>]*><thead>.*?<\/thead><tbody>/s); return a && m && a.endsWith('</tbody></table>') ? a.slice(0, -16) + c.slice(m[0].length) : a + c; }, '');
  const besideTab = (html, z, w = 0) => { const c = flow(html, { z, col: w ? Math.min(130, INW - 5 - w) : colMm(z), full: 148 }); return [c[0] || '', joinCols(c.slice(1))]; };
  // листы спецификации по две колонки: первый — с прежним id, следующие — id~2, id~3…
  const specPages = (html, id, T, hd) => { const z = tzOf(id), c = flow(html, { z, col: 128, full: 148 }), r = [];
    for (let i = 0; i < c.length; i += 2) { const k = i / 2, t = T + (k ? ` (продолжение${k > 1 ? ' ' + k : ''})` : ''); r.push({ id: id + (k ? '~' + (k + 1) : ''), title: t, tk: id, f: nn => `<section class="sheet sc-sheet">${hd(nn, t)}
      <div class="sc-body cols2${c.length === 1 ? ' one' : ''}"><div class="sc-tabs">${zt(c[i], z)}</div>${c.length === 1 ? '' : `<div class="sc-tabs">${zt(c[i + 1] || '', z)}</div>`}</div>${foot(nn)}</section>` }); }
    return r; };
  const grid = z => z === 1 ? '' : ` style="grid-template-columns:${tabPct(z).toFixed(1)}% 1fr"`;

  const gridF = (f, z) => f.on ? ` style="grid-template-columns:minmax(0, 1fr) ${f.w.toFixed(1)}mm"` : grid(z);

  // ---------------- Лист 1: общий вид
  if (cfg.cover) {
    const ms = sizeOf('');
    const unitRows = all.map((b, i) => { const s = sizeOf(b); return `<tr><td>${esc(posB.get(b))}</td><td>${esc(labelB(b))}</td><td>${gab(s[0], s[1], s[2]).replace(/,\d/g, '')}</td><td>1</td></tr>`; }).join('');
    const mats = new Map();
    for (const p of own) if (!isLin(p)) { const g = mats.get(p.mat) || { q: 0, a: 0 }; g.q++; g.a += partArea(p); mats.set(p.mat, g); }
    const linM = new Map(); for (const p of own) if (isLin(p)) { const g = linM.get(p.mat) || { q: 0, len: 0 }; g.q++; g.len += linLen(p) / 1000; linM.set(p.mat, g); }
    const matRows = [...mats].sort((a, b) => b[1].q - a[1].q).map(([m, g]) => `<tr><td>${esc(m)}</td><td>${g.q}</td><td>${f2(g.a)}</td></tr>`).join('');
    const furn = new Map();
    if (cfg.fTab) { const nm = new Map(); for (const u of per.hw[''] ? hwUnits(model, hwU('')) : hwAll) { const t = splitName(u.name).title, k = normName(t); if (!nm.has(k)) nm.set(k, t); furn.set(nm.get(k), (furn.get(nm.get(k)) || 0) + u.q); } }
    const furnRows = [...furn].sort((a, b) => abc(a[0], b[0]));
    const furnTot = furnRows.reduce((a, r) => a + r[1], 0);
    const edges = new Map();
    for (const p of own) for (const e of edgesOf(p)) { const k = (e.mat || 'Кромка') + (e.t ? '' : ''); const sh = edgeShort(e.mat); edges.set(k, { len: ((edges.get(k) || {}).len || 0) + e.len / 1000, sh }); }
    const edgeTot = [...edges.values()].reduce((a, e) => a + e.len, 0);
    const idx = posB;
    const sub = `Название: ${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · Габарит (Ш x В x Г): ${gab(ms[0], ms[1], ms[2])} · Количество: 1`;
    const tA = `<h3>Спецификация сборочных единиц</h3>
        <table class="sct pt"><thead><tr><th>Поз.</th><th>Название</th><th>Ш x В x Г, мм</th><th>Кол.</th></tr></thead><tbody>${unitRows}</tbody></table>
        ${mats.size ? `<h3>Площадные материалы</h3>
        <table class="sct"><thead><tr><th>Материал</th><th>Деталей</th><th>Площадь, м²</th></tr></thead><tbody>${matRows}</tbody></table>` : ''}${linM.size ? `<h3>Погонажные материалы</h3>
        <table class="sct"><thead><tr><th>Материал</th><th>Деталей</th><th>Длина, м</th></tr></thead><tbody>${[...linM].sort((a, b) => b[1].q - a[1].q).map(([m, g]) => `<tr><td>${esc(m)}</td><td>${g.q}</td><td>${f2(g.len)}</td></tr>`).join('')}</tbody></table>` : ''}`;
    const tB = `${furnRows.length ? `<h3>Фурнитура и крепёж (всего ${furnTot} шт.)</h3>
        <table class="sct"><thead><tr><th>Название</th><th>Кол.</th></tr></thead><tbody>${furnRows.map(([k, q]) => `<tr><td>${esc(k)}</td><td>${q}</td></tr>`).join('')}</tbody></table>` : ''}
        ${edges.size ? `<h3>Кромка без свесов</h3>
        <table class="sct"><thead><tr><th>Кромка</th><th>Длина, м</th></tr></thead><tbody>${[...edges].map(([k, e]) => `<tr><td>${esc(k)}${e.sh ? ' · ' + e.sh + ' мм' : ''}</td><td>${f3(e.len)}</td></tr>`).join('')}
          <tr class="tot"><td>Итого</td><td>${f3(edgeTot)}</td></tr></tbody></table>` : ''}`;
    XT.set('', { tab: tA + tB, sub: () => sub, title: model.name, qr: [[meta.url, '3D-модель']], lab: m => idx.get(m.block) || '', fl: null });
    // таблиц много — общий вид отдельным листом, сводная спецификация — на следующем (две колонки)
    const tall = (...n) => n.reduce((a, k) => a + (k ? k + 2.2 : 0), 0), long = tall(all.length, mats.size, linM.size) > 33 || tall(furnRows.length, edges.size && edges.size + 1) > 33;   // не входит в две колонки — на несколько листов
    const lines = all.length + mats.size + (linM.size ? linM.size + 3 : 0) + furnRows.length + edges.size + 14;
    const T1 = 'Общий вид: ' + model.name, cz = dzOf('cover'), beside = lines <= 36, ct = beside ? tzOf('cover') : 1, cs1 = tzOf('cover:spec'), coOld = edited(T1), ck = coOld && cz === 1 && ct === 1 && !frame('cover', 1, 1, 9, 9).on ? 'old' : beside ? 'side' : 'wide', cF = frV('cover', ck, { solo: !beside, vt: ct, z: cz }), cx = cF.x || scx(ck, cz, ck === 'side' ? vwOf(ct) : 0),
      view = viewBox(shot1('', ck, cx), onP('') ? m => idx.get(m.block) || '' : null, null, false, { cf: cfg.cf, cs: csOf(''), old: coOld, fr: cF.on ? cF : null });
    const hd = (nn, t) => head(nn, t, sub, meta.url, '3D-модель'), [tab1, tabR] = ct === 1 && !(cF.on && cF.w > cF.W0 + 1) ? [tA + tB, ''] : besideTab(tA + tB, ct, cF.on ? cF.w : 0);
    if (lines <= 36) {
      cover = [{ id: 'cover', title: T1, rot: '', kind: ck, sx: cx, fb: cF, hk: '', dk: 'cover', tk: 'cover', f: nn => `<section class="sheet sc-sheet">${head(nn, T1, sub, meta.url, '3D-модель')}
        <div class="sc-body"${gridF(cF, ct)}><div class="sc-tabs">${zt(tab1, ct)}</div>${view}</div>${foot(nn)}</section>` }, ...(tabR ? specPages(tabR, 'cover:spec', T1 + ' — спецификация', hd) : [])];
    } else {
      cover = [{ id: 'cover', title: T1, rot: '', kind: ck, sx: cx, fb: cF, hk: '', dk: 'cover', f: nn => `<section class="sheet sc-sheet">${head(nn, T1, sub, meta.url, '3D-модель')}
        <div class="sc-body solo">${view}</div>${foot(nn)}</section>` },
      ...(cs1 !== 1 || long ? specPages(tA + tB, 'cover:spec', T1 + ' — спецификация', hd) : [{ id: 'cover:spec', title: T1 + ' — спецификация', hk: '', tk: 'cover:spec', f: nn => `<section class="sheet sc-sheet">${head(nn, T1 + ' — спецификация', sub, meta.url, '3D-модель')}
        <div class="sc-body cols2"><div class="sc-tabs">${tA}</div><div class="sc-tabs">${tB}</div></div>${foot(nn)}</section>` }])];
    }
  }

  // ---------------- Листы блоков. Маленький блок — вид и спецификация на одном листе;
  // много деталей — два листа: 1) вид с выносками крупно, 2) спецификация (длинная — в две колонки).
  const PART_HEAD = '<thead><tr><th>Поз.</th><th>Название</th><th>Кромка</th><th>Габарит (Д x Ш x Т)</th><th>Кол.</th></tr></thead>';
  // Один «лист блока»: key — имя блока или ключ ящика, parts — его детали.
  const emit = ({ key, b, bi, parts, title, sub0 }) => {
    const s = sizeOf(key);
    const byMat = new Map();
    for (const p of parts) if (!isLin(p)) { if (!byMat.has(p.mat)) byMat.set(p.mat, []); byMat.get(p.mat).push(p); }
    let rows = [];                                     // строки таблицы деталей (по одной — для разбивки на колонки)
    if (cfg.pTab) for (const [mat, list] of byMat) {
      const a = list.reduce((x, p) => x + partArea(p), 0);
      rows.push(`<tr class="grp"><td colspan="5">${esc(mat)} — всего: ${list.length} шт. (площадь ${f2(a)} м²)</td></tr>`);
      // с позициями Базиса одинаковые детали одной позиции — одной строкой с количеством
      const rowsP = [];
      if (hier) for (const p of list.slice().sort((x, y) => cmpPos(lab(x), lab(y)))) {
        const k = [lab(p), rL(p.L), rL(p.W), p.t, p.name, edgeCode(p), glue.has(p) ? p.n : ''].join('|'), o = rowsP.find(x => x.k === k);
        if (o) o.q++; else rowsP.push({ k, p, q: 1 });
      } else for (const p of list) rowsP.push({ p, q: 1 });
      for (const { p, q } of rowsP) {
        rows.push(`<tr><td>${esc(lab(p))}</td><td>${esc(p.name || p.label || '')}</td><td>${edgeCode(p)}</td><td>${rL(p.L)} x ${rL(p.W)} x ${fmtL(p.t)}</td><td>${q}</td></tr>`);
        const g = glue.get(p);                          // склейка: из скольких деталей и какой толщины
        if (g) rows.push(`<tr class="glue"><td></td><td colspan="4">↳ ${esc(glueText(g).replace(/\(поз\.[^)]*\)/, () => `(поз. ${g.parts.map(lab).join(' + ')})`))}</td></tr>`);
      }
      const em = [...new Set(list.flatMap(p => edgesOf(p).map(e => e.mat)).filter(Boolean))];
      if (em.length) rows.push(`<tr class="enote"><td colspan="5">${em.map(m => `${edgeShort(m) ? edgeShort(m) + ' — ' : ''}${esc(m)}`).join(' · ')}</td></tr>`);
    }
    // погонаж — своей таблицей после площадных: сечение и длина; одинаковые — одной строкой
    const linBy = new Map(); if (cfg.pTab) for (const p of parts) if (isLin(p)) { if (!linBy.has(p.mat)) linBy.set(p.mat, []); linBy.get(p.mat).push(p); }
    for (const [mat, list] of linBy) {
      rows.push(`<tr class="grp" data-lin><td colspan="5">${esc(mat)} — всего: ${list.length} шт. (длина ${f2(list.reduce((x, p) => x + linLen(p), 0) / 1000)} м)</td></tr>`);
      const m = new Map(); for (const p of list.slice().sort((x, y) => cmpPos(lab(x), lab(y)))) { const k = [hier ? lab(p) : p.n, p.name, rL(linLen(p))].join('|'), o = m.get(k); if (o) o.q++; else m.set(k, { p, q: 1 }); }
      for (const { p, q } of m.values()) rows.push(`<tr data-lin><td>${esc(lab(p))}</td><td>${esc(p.name || p.label || '')}</td><td>${rL(p.L)} x ${rL(p.W)}</td><td>${rL(linLen(p))}</td><td>${q}</td></tr>`);
    }
    // фурнитура и крепёж блока: позиции Ф1, Ф2… — те же, что у выносок на виде
    // одно изделие — одна позиция, даже если в Базисе имя записано по-разному (регистр, пробелы, артикул)
    const fm = new Map(), same = new Map();
    for (const u of unitsOf(key)) {
      const s1 = splitName(u.name), k = normName(s1.title), o = same.get(k) || { title: s1.title, arts: new Map(), q: 0, k: u.kind, nk: k };
      const kt = kitText(u); if (kt) (o.kits || (o.kits = new Map())).set(kt, (o.kits.get(kt) || 0) + u.q);
      o.q += u.q; if (s1.art) { const a = normName(s1.art), x = o.arts.get(a) || { t: s1.art, q: 0 }; x.q += u.q; o.arts.set(a, x); }
      same.set(k, o); fm.set(u.name, o);
    }
    for (const o of same.values()) { const a = [...o.arts.values()]; o.art = a.length > 1 ? a.map(x => `${x.t} — ${x.q} шт.`).join('; ') : a.length ? a[0].t : ''; }
    const fall = [...same.values()].sort((x, y) => abc(x.title, y.title));
    fall.forEach((o, i) => { o.pos = 'Ф' + (i + 1); });
    const frows = cfg.fTab ? fall : [];
    const furnTbl = frows.length ? `<h3>Спецификация фурнитуры и комплектующих</h3>
        <table class="sct ft"><thead><tr><th>Поз.</th><th>Название</th><th>Артикул</th><th>Кол.</th></tr></thead><tbody>${frows.map(o => `<tr><td>${o.pos}</td><td>${esc(o.title)}</td><td>${esc(o.art)}</td><td>${o.q}</td></tr>${o.kits ? [...o.kits].slice(0, 6).map(([t, q]) => `<tr class="glue"><td></td><td colspan="3">↳ ${esc(t)}${o.kits.size > 1 ? ` — ${q} шт.` : ''}</td></tr>`).join('') : ''}`).join('')}</tbody></table>` : '';
    // склеенные детали блока: из скольких деталей и какой толщины
    const gset = cfg.pTab ? [...new Set(parts.map(p => glue.get(p)).filter(Boolean))] : [];
    const glueTbl = gset.length ? `<h3>Склеенные детали</h3>
        <table class="sct gt"><thead><tr><th>Поз.</th><th>Деталей</th><th>Толщины, мм</th><th>Итого, мм</th></tr></thead><tbody>${gset.map(g => `<tr><td>${g.parts.map(p => esc(lab(p))).join(' + ')}</td><td>${g.parts.length}</td><td>${g.parts.map(p => fmtL(p.t)).join(' + ')}</td><td>${fmtL(g.total)}</td></tr>`).join('')}</tbody></table>` : '';
    const partTbl = (rs, cap) => { const ln = rs.filter(r => / data-lin>/.test(r.slice(0, 30))), fl = ln.length ? rs.filter(r => !ln.includes(r)) : rs;
      return (fl.length ? `<h3>${linBy.size ? 'Площадные материалы' : 'Спецификация деталей'}${cap || ''}</h3><table class="sct pt">${PART_HEAD}<tbody>${fl.join('')}</tbody></table>` : '')
        + (ln.length ? `<h3>Погонажные материалы${fl.length ? '' : cap || ''}</h3><table class="sct pt"><thead><tr><th>Поз.</th><th>Название</th><th>Сечение, мм</th><th>Длина, мм</th><th>Кол.</th></tr></thead><tbody>${ln.join('')}</tbody></table>` : ''); };
    const label = title, sub = () => `${sub0()} · Габарит (Ш x В x Г): ${gab(s[0], s[1], s[2])} · Количество: 1`;
    const showP = onP(key), showF = onF(key), hid = hidOf(key), fl = showF ? fall : null;
    const qr = [[meta.block ? meta.block(rb(b)) : '', 'Блок в 3D'], [meta.build ? meta.build(rb(b)) : '', '3D-сборка блока']];
    XT.set(key, { tab: partTbl(rows) + glueTbl + furnTbl, sub, title: label, lab: m => labN(m.n), fl: m => (fm.get(m.key) || {}).pos || null, set: new Set(own.filter(p => key === b ? bk(p) === b : parts.includes(p))),
      qr: [[meta.inblock ? meta.inblock(rb(b)) : '', 'Блок в изделии'], [meta.block ? meta.block(rb(b)) : '', 'Блок в 3D']] });
    const ed = edited(`${label} — общий вид`) || edited(label); if (!ed) delete per.soft[key];
    const softN = new Set((per.soft[key] || []).filter(n => hid.has(n))), soft = new Set(fall.filter(o => softN.has(o.nk)).map(o => o.pos));
    const isOld = edited(`${label} — общий вид`) || edited(label), vz = dzOf('v:' + key), vt = tzOf('v:' + key), tt = tzOf('t:' + key);   // масштаб чертежа и таблиц листа и таблиц его спецификации
    const vOf = (kind, x) => viewBox(shot1(key, kind, x), showP ? m => labN(m.n) : null, showF ? m => { const o = fm.get(m.key); return o && (!hid.has(o.nk) || softN.has(o.nk)) ? o.pos : null; } : null, cfg.fMode === 'each', { ...co2, fr: vF.on ? vF : null, cs: csOf(key), soft, fnames: fnOf(fall), old: isOld });
    const fLines = frows.reduce((a, o) => a + (o.kits ? Math.min(6, o.kits.size) : 0), frows.length);
    const lines = rows.length + (linBy.size && byMat.size ? 3 : 0) + (frows.length ? fLines + 3 : 0) + (gset.length ? gset.length + 3 : 0) + 2;   // сколько строк займут таблицы
    const first = 'v:' + key, big = ed && vz === 1 && !frame(first, 1, 1, 9, 9).on && (vt === 1 || lines > 30 || lines <= 2);      // правили выноски — прежний кадр, пока масштаб обычный
    const wordy = (names && showP) || (cfg.fcall === 't' && showF);
    // узкое высокое изделие с длинной таблицей: на первом листе вид и начало таблицы рядом, остальное — на следующем
    const e1 = lines > 30 && !big && !wordy ? (shot1(key, 'side') || {}).ext : null, narrow = !!e1 && (e1[2] - e1[0]) / 1.02 < (e1[3] - e1[1]) * 1.02 && rows.length >= 12 && parts.length <= 60;
    const kind = big ? 'old' : lines <= 2 ? (wordy ? 'side' : 'wide') : (lines <= 30 && !(names && showP)) || narrow || wordy ? 'side' : 'wide', tabs = lines > 2 && ((lines <= 30 && !(names && showP)) || narrow), vt1 = tabs ? vt : 1, vF = frV(first, kind, { solo: !tabs, vt: vt1, z: vz, mx: wordy ? NM : 0 }), sx = vF.x || scx(kind, vz, kind === 'side' ? vwOf(vt1) : 0), view = vOf(kind, sx);
    const hdS = (nn, t) => head(nn, t, sub(), qr), specT = `${label} — спецификация`, shv = { id: first, rot: key, fl, kind, sx, fb: vF, hk: key, dk: first, ...(tabs ? { tk: first } : {}) };
    const fw1 = tabs && vF.on && vF.w > vF.W0 + 1;     // рамка шире обычного — таблице меньше места, остаток на следующий лист
    if (lines <= 2) {                                  // таблицы выключены — вид на весь лист
      sheets.push({ ...shv, title: label, f: nn => `<section class="sheet sc-sheet">${head(nn, label, sub(), qr)}
        <div class="sc-body solo">${view}</div>${foot(nn)}</section>` });
    } else if (lines <= 30 && !(names && showP)) {
      const all1 = partTbl(rows) + glueTbl + furnTbl, [t1, tR] = vt === 1 && !fw1 ? [all1, ''] : besideTab(all1, vt, vF.on ? vF.w : 0);
      sheets.push({ ...shv, title: label, f: nn => `<section class="sheet sc-sheet">
        ${head(nn, label, sub(), qr)}
        <div class="sc-body"${gridF(vF, vt)}><div class="sc-tabs">${zt(t1, vt)}</div>${view}</div>
        ${foot(nn)}</section>` });
      if (tR) sheets.push(...specPages(tR, 't:' + key, specT, hdS).map(x => ({ ...x, hk: key })));
    } else {
      const [n1, nR] = !narrow ? ['', ''] : vt === 1 && !fw1 ? [partTbl(rows.slice(0, 30)), ''] : besideTab(partTbl(rows), vt, vF.on ? vF.w : 0);
      sheets.push({ ...shv, title: `${label} — общий вид`, f: nn => `<section class="sheet sc-sheet">
        ${head(nn, `${label} — общий вид`, sub(), qr)}
        ${narrow ? `<div class="sc-body"${gridF(vF, vt1)}><div class="sc-tabs">${zt(n1, vt1)}</div>${view}</div>` : `<div class="sc-body solo">${view}</div>`}
        ${foot(nn)}</section>` });
      // спецификация: левая колонка — до ~40 строк деталей, остальное и фурнитура — справа
      if (tt !== 1 || vt1 !== 1 || (narrow && fw1)) { const h = (narrow ? vt === 1 && !fw1 ? partTbl(rows.slice(30), ' (продолжение)') : nR : partTbl(rows)) + glueTbl + furnTbl; if (h) sheets.push(...specPages(h, 't:' + key, specT, hdS).map(x => ({ ...x, hk: key }))); }
      else { const rows0 = rows; if (narrow) rows = rows.slice(30);
      const L = rows.length + (frows.length ? fLines + 3 : 0) + (gset.length ? gset.length + 3 : 0), cut = L > 38 ? Math.min(rows.length, Math.ceil(L / 2)) : rows.length;
      const left = rows.slice(0, Math.min(cut, rows.length)), right = rows.slice(left.length);
      rows = rows0; if (left.length || frows.length || gset.length) sheets.push({ id: 't:' + key, title: specT, hk: key, tk: 't:' + key, f: nn => `<section class="sheet sc-sheet">
        ${head(nn, `${label} — спецификация`, sub(), qr)}
        <div class="sc-body cols2${left.length ? '' : ' one'}"><div class="sc-tabs"${left.length ? '' : ' hidden'}>${partTbl(left, narrow ? ' (продолжение)' : '')}</div>
          <div class="sc-tabs">${partTbl(right, ' (продолжение)')}${glueTbl}${furnTbl}</div></div>
        ${foot(nn)}</section>` }); }
    }
    // вид спереди блока: полки без фасадов с просветами и рядом фасады со знаками открывания
    if (key === b && viewer) {
      const set = groups.has(b) ? new Set(own.filter(p => bk(p) === b)) : null; let fv = null, fo = null; const seqD = fvOf(key, 'm') === 'seq', fvS = fvOf(key, 'S'), fdel = Array.isArray(per.fdel[key]) ? per.fdel[key] : [];
      // выключенные и удалённые размеры остаются в разметке невидимыми: ручные сдвиги остальных привязаны к порядку
      const fvHide = (h, v) => h.replace(/<g class="dmg"( data-o="[^"]*")? data-dk="([^"]+)"/g, (m, o, k) => `${m} data-v="${v}"${fdel.includes(v + k) || (k === 'W' || k === 'H' ? !fvOf(key, k) : /^[sq]:/.test(k) && !fvS) ? ' style="display:none"' : ''}`);
      if (cfg.front && viewer.frontSvg) try { fv = viewer.frontSvg(b, set, { seq: seqD, cols: fvOf(key, 'C') }); } catch (e) { console.warn('front view', e); }
      if ((cfg.opn || cfg.tip || fvOf(key, 'F')) && viewer.facadeSvg) try { fo = viewer.facadeSvg(rb(b), set, { open: cfg.opn, tip: cfg.tip, sizes: fvOf(key, 'F') }); } catch (e) { console.warn('facade view', e); }
      if (fv) fv.svg = fvHide(fv.svg, 'a'); if (fo) fo.svg = fvHide(fo.svg, 'b');
      const capS = !fvS ? '' : seqD ? 'размеры от верха дна до низа каждой полки, мм' : 'просветы между полками, мм', cap1 = `без фасадов${capS ? ', размеры — '.replace(seqD ? 'размеры — ' : '\u0001', '') + capS : ''}`;
      const cap = fv && fo ? `слева без фасадов${capS ? ': ' + capS : ''}; справа: открывание фасадов` : fv ? cap1 : 'открывание фасадов: вершина знака — у ручки, штриховая — внутрь';
      const fz = dzOf('f:' + key), v3 = !fv !== !fo && fz <= 1 ? viewBox(shotD(key, 'side')) : '';   // один вид — рядом 3D с габаритами
      // крупнее обычного — каждый вид на своём листе во всю ширину
      const fSheet = (id, t, c, body, st) => { const F = frame(id, INW, 158, INW, 158); if (F.on) st = st.replace(/^( style=")?/, m => (m || ' style="') + `width:${F.w.toFixed(1)}mm;height:${F.h.toFixed(1)}mm;`).replace(/;?"?$/, '"'); sheets.push({ id, title: t, dk: 'f:' + key, fb: F, fk: key, f: nn => `<section class="sheet sc-sheet">
        ${head(nn, t, sub() + ' · ' + c, qr)}
        <div class="sc-body solo"><div class="sc-front two${fz === 1 ? '' : ' fz'}"${st}>${body}</div></div>${foot(nn)}</section>` }); };
      const fT = `${label} — вид спереди`, fst = fz === 1 ? '' : ` style="--fz:${fz}"`;
      if (fz > 1) { const l = [[fv, 'f:', fT, cap1], [fo, 'g:', `${label} — открывание фасадов`, 'вершина знака — у ручки, штриховая — внутрь']].filter(x => x[0]); l.forEach((x, i) => fSheet((i ? x[1] : 'f:') + key, x[2], x[3], x[0].svg, fst)); }
      else if (fv || fo) fSheet('f:' + key, fT, cap, `${fv ? fv.svg : ''}${fo ? fo.svg : ''}${v3 ? `<div class="sc-f3">${v3}</div>` : ''}`, fst);
    }
    // разрезы фрезеровок, пазов и выборок деталей блока (по 3D-сетке детали) — отдельными листами
    if (cfg.cuts) {
      const cards = [], rz = dzOf('r:' + key), big1 = h => rz === 1 ? h : h.replace(/style="width:([\d.]+)mm"/g, (_, w) => `style="width:${(w * rz).toFixed(1)}mm"`), RC = rz <= 1 ? 3 : rz <= 1.5 ? 2 : 1;
      for (const g of groupSame(parts.filter(p => p.cuts && p.cuts.length && p.mesh))) {
        let secs = []; try { secs = cutSections(g.p); } catch (e) { console.warn('cut sections', e); }
        if (!secs.length) continue;
        const ns = [...new Set(g.parts.map(lab))].filter(n => n !== '');
        cards.push({ h: 11 + secs.reduce((a, x) => a + x.vh * rz + 6 + (x.plan ? 46 * rz : 0), 0), html: `<div class="cutcard"><b>Поз. ${ns.join(', ')} · ${esc(String(g.p.name || g.p.label || '').split(/\r?\n/)[0])}</b>
          <small>${esc(g.p.mat || '')} · ${rL(g.p.L)} x ${rL(g.p.W)} x ${fmtL(g.p.t)} · ${g.parts.length} шт.${g.p.cuts.length ? ' · ' + esc([...new Set(g.p.cuts)].join(', ')) : ''}</small>
          ${secs.map(x => `<figure>${x.plan ? `<div class="cutplanw">${big1(x.plan)}<small>деталь сверху: где обработка, длина и отступы от краёв, мм</small></div>` : ''}${big1(x.svg)}<figcaption>${esc(x.text)}</figcaption></figure>`).join('')}</div>` });
      }
      const COLH = 150, pages = []; let col = [], cols = [], left = COLH;
      const flush = () => { if (col.length) cols.push(col.join('')); col = []; left = COLH; if (cols.length === RC) { pages.push(cols); cols = []; } };
      for (const c of cards) { if (c.h > left && col.length) flush(); col.push(c.html); left -= c.h; }
      flush(); if (cols.length) pages.push(cols);
      pages.forEach((pc, i) => sheets.push({ id: `r:${key}:${i}`, title: `${label} — разрезы фрезеровок${pages.length > 1 ? ' ' + (i + 1) : ''}`, dk: 'r:' + key, f: nn => `<section class="sheet sc-sheet">
        ${head(nn, `${label} — разрезы фрезеровок${i ? ' (продолжение)' : ''}`, sub(), qr)}
        <div class="sc-body cuts3${rz > 1 && RC < 3 ? ' c' + RC : ''}">${pc.map(h => `<div class="cutcol">${h}</div>`).join('')}</div>${foot(nn)}</section>` }));
    }
    const cF1 = (p, k) => frame(`c:${k}:${p.n}`, 156, 138, INW - 5, 146);
    // криволинейные и гнутые детали блока — полными листами: чертёж, контур, радиусы, отверстия
    if (cfg.curv) for (const g of groupSame(parts.filter(p => p.k === 'p' && (isCurved(p) || p.bend))))
      partSheets(g.p, { fr: (f => f.on ? f : null)(cF1(g.p, key)), doc: 'Сборочный чертёж', date, logo: cfg.logo ? logo : '', qr: cfg.qr, partUrl: meta.partUrl, parts: g.parts, glue: glue.get(g.p), num: lab, dz: dzOf(`c:${key}:${g.p.n}`), tz: tzOf(`c:${key}:${g.p.n}`) })
        .forEach((f, i) => sheets.push({ id: `c:${key}:${g.p.n}:${i}`, title: `${label} — деталь ${lab(g.p)} ${g.p.name || g.p.label || ''}`.trim(), ...(i ? {} : { dk: `c:${key}:${g.p.n}`, fb: cF1(g.p, key) }), tk: `c:${key}:${g.p.n}`, f: nn => f(nn, total) }));
    return first;
  };
  blocks.forEach(b => {
    const bi = numOf.get(b) - 1, list = dByB.get(b) || [], at = [];   // at — id первого листа каждого ящика
    const inD = new Set(list.flatMap(d => d.parts));
    const parts = own.filter(p => bk(p) === b && !inD.has(p)).sort((x, y) => (x.n || 0) - (y.n || 0));
    const more = () => list.length ? ` · ${list.some(d => d.unit) ? 'Сборочные единицы' : 'Ящики'}: ${list.map((d, j) => `${esc(d.label)}${pageOf(at[j]) ? ' — лист ' + pageOf(at[j]) : ''}`).join(', ')}` : '';
    emit({ key: b, b, bi, parts, title: `Блок ${posB.get(b)}${posB.get(b) === labelB(b) ? "" : ": " + labelB(b)}`, sub0: () => `Название: ${esc(labelB(b))}${more()}` });
    list.forEach((d, j) => {
      at[j] = emit({ key: d.key, b, bi, parts: d.parts, title: `Блок ${d.unit && hier && d.pos ? d.pos : `${posB.get(b)}.${hier ? (d.unit ? 'СЕ' : 'Я') : ''}${j + 1}`}: ${d.label}`, sub0: () => `Название: ${esc(d.label)} · ${d.unit ? 'сборочная единица' : 'ящик'} блока ${esc(posB.get(b))} «${esc(labelB(b))}»` });
    });
  });
  // Титульный лист (по желанию): поля — в «Вид чертежей», картинка — рендер, если он есть, иначе общий вид.
  function titleSheet() {
    if (!per.title.on) return [];
    const T = per.title, r = (meta.render && meta.render()) || {}, sh = ttShot || shotOf('');
    const pic = r.url || (sh && sh.url) || '', row = (k, v) => v ? `<tr><td>${k}</td><td>${esc(v)}</td></tr>` : '';
    const lst = (k, t, list) => { const l = T[k] === 'm' ? list.filter(n => !T[k + 'Off'].includes(n)) : T[k] === 't' ? String(T[k + 'T'] || '').split('\n').map(x => x.trim()).filter(Boolean) : []; return l.length ? `<div class="tt-l"><h3>${t}</h3><ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''; };
    const lists = lst('mat', 'Листовой материал', ttMats) + lst('fur', 'Фурнитура', ttFur.map(o => o.t)), ln = (lists.match(/<li>/g) || []).length;
    const extra = tvShots.map((s, i) => { const v = tvOf(i), t = tvName(i);
      return { id: 'tv:' + i, title: t, rot: 'tv:' + i, kind: tvKind(i), zk: i, fb: tvF(i), f: nn => `<section class="sheet sc-sheet">${head(nn, t, `Название: ${esc(T.name || model.name)}${v.d && s && s.size ? ` · Габарит${v.nf ? ' без фасадов' : ''} (Ш x В x Г): ${gab(...s.size)}` : ''}`, meta.url, '3D-модель')}
        <div class="sc-body solo">${viewBox(s, null, null, false, { fr: tvF(i).on ? tvF(i) : null })}</div>${foot(nn)}</section>` }; });
    return [{ id: 'title', title: 'Титульный лист', ...(pic ? { zk: 'tt', fb: ttF } : {}), tk: 'title', f: nn => `<section class="sheet sc-sheet sc-title${lists ? ' ls' : ''}">
      <div class="tt-top">${cfg.logo ? logoHtml(logo) : ''}<span>${esc(T.firm || '')}</span></div>
      <div class="tt-main" style="--ttw:${ttW.toFixed(1)}mm"><div><small>${esc(T.kind || 'Сборочный чертёж')}</small><h1>${esc(T.name || model.name)}</h1>
        <table class="sct pd kv"${tzOf('title') === 1 ? '' : ` style="zoom:${tzOf('title')}" data-fit`}><tbody>${row('Заказ', T.ord ?? (model.order || ''))}${row('Заказчик', T.cust)}${row('Адрес', T.addr)}${row('Телефон', T.tel)}${row('Конструктор', T.auth)}${row('Дата', T.date || date)}${row('Листов', String(total))}${row('Примечание', T.note)}</tbody></table>
        ${meta.url && cfg.qr ? `<div class="sc-qr tt-qr">${qrSvg(meta.url)}<small>3D-модель</small></div>` : ''}</div>
        ${pic ? `<div class="tt-pic">${r.url ? `<img src="${pic}" alt=""${ttR === 1 && !ttF.on ? '' : ` style="transform:scale(${ttR.toFixed(3)})${ttF.on ? `;max-height:${ttH.toFixed(1)}mm` : ''}"`}>` : viewBox(sh)}</div>` : ''}</div>${lists ? `<div class="tt-lists${ln > 14 ? ' sm' : ''}"${tzOf('title') === 1 ? '' : ` style="zoom:${tzOf('title')}" data-fit`}>${lists}</div>` : ''}${foot(nn)}</section>` }, ...extra];
  }
  // Отчёт по проекту: итоги, блоки, материалы, кромка, фурнитура, присадка.
  function reportSheets() {
    const area = l => l.reduce((a, p) => a + partArea(p), 0), tb = (h, cols, rs) => rs.length ? `<h3>${h}</h3><table class="sct pd"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rs.map(r => `<tr>${r.map(c => `<td>${esc(String(c))}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
    const ms = sizeOf(''), mats = new Map(), edges = new Map(), hol = new Map(), fur = new Map(), cuts = new Map(), lin = new Map();
    for (const p of own) {
      const k = p.mat + '\u0001' + (p.t || 0), g = mats.get(k) || { m: p.mat, t: p.t || 0, l: [] }; if (isLin(p)) { const o = lin.get(p.mat) || { q: 0, len: 0 }; o.q++; o.len += linLen(p) / 1000; lin.set(p.mat, o); } else { g.l.push(p); mats.set(k, g); }
      for (const e of edgesOf(p)) { const n = e.mat || 'Кромка', o = edges.get(n) || { len: 0, q: 0 }; o.len += e.len / 1000; o.q++; edges.set(n, o); }
      for (const h of p.holes || []) { const n = `Ø${f1(h.dia)} × ${h.through ? 'сквозное' : f1(h.dep)}`; hol.set(n, (hol.get(n) || 0) + 1); }
      for (const c of p.cuts || []) cuts.set(c, (cuts.get(c) || 0) + 1);
    }
    for (const u of per.hw.rep ? hwUnits(model, hwU('rep')) : hwAll) { const a = splitName(u.name), k = normName(a.title) + '|' + normName(a.art), o = fur.get(k) || { ...a, q: 0, k: u.kind }; o.q += u.q; fur.set(k, o); }
    const byQ = (a, b) => b[1] - a[1], fu = [...fur.values()].sort((a, b) => abc(a.title, b.title) || abc(a.art || '', b.art || '')), nh = [...hol.values()].reduce((a, x) => a + x, 0);
    const html = `<h3>Итоги</h3><table class="sct pd kv"><tbody>${[['Проект', model.name], ['Заказ', model.order], ['Габарит (Ш x В x Г), мм', gab(ms[0], ms[1], ms[2])], ['Блоков', all.length], ['Деталей', own.length],
      ['Криволинейных и гнутых', own.filter(p => p.k === 'p' && (isCurved(p) || p.bend)).length], ['Площадь деталей, м²', f2(area(own))], ['Погонаж, м', lin.size ? f2([...lin.values()].reduce((a, o) => a + o.len, 0)) : ''], ['Кромка, м', f2([...edges.values()].reduce((a, e) => a + e.len, 0))], ['Фурнитура и крепёж, шт.', hwAll.reduce((a, u) => a + u.q, 0)], ['Отверстий', nh], ['Пазов и фрезеровок', [...cuts.values()].reduce((a, x) => a + x, 0)]]
      .filter(r => r[1]).map(r => `<tr><td>${r[0]}</td><td>${esc(String(r[1]))}</td></tr>`).join('')}</tbody></table>`
      + tb('Блоки', ['Поз.', 'Название', 'Деталей', 'Площадь, м²', 'Фурнитуры'], all.map(b => { const l = own.filter(p => bk(p) === b); return [posB.get(b), labelB(b), l.length, f2(area(l)), units.reduce((a, u) => a + (ubM.get(u) === b ? u.q : 0), 0)]; }))
      + tb('Площадные материалы', ['Материал', 'Толщина, мм', 'Деталей', 'Площадь, м²'], [...mats.values()].sort((a, b) => area(b.l) - area(a.l)).map(g => [g.m, fmtL(g.t), g.l.length, f2(area(g.l))]))
      + tb('Погонажные материалы', ['Материал', 'Деталей', 'Длина, м'], [...lin].sort((a, b) => b[1].len - a[1].len).map(([n, o]) => [n, o.q, f2(o.len)]))
      + tb('Кромка', ['Кромка', 'Сторон', 'Длина, м'], [...edges].sort((a, b) => b[1].len - a[1].len).map(([n, e]) => [n, e.q, f2(e.len)]))
      + tb('Фурнитура и крепёж', ['Название', 'Артикул', 'Кол.'], fu.map(o => [o.title, o.art, o.q]))
      + tb('Отверстия', ['Ø × глубина, мм', 'Кол.'], [...hol].sort(byQ)) + tb('Пазы и фрезеровки', ['Обработка', 'Деталей'], [...cuts].sort(byQ));
    const rz = tzOf('rep'), cols = flow(html, rz === 1 ? {} : { z: rz, col: 128 }), res = [], T = 'Отчёт по проекту: ' + model.name;
    for (let i = 0; i < cols.length; i += 2) res.push({ id: 'rep:' + i / 2, title: T + (i ? ' ' + (i / 2 + 1) : ''), tk: 'rep', hk: 'rep', f: nn => `<section class="sheet sc-sheet">${head(nn, T + (i ? ' (продолжение)' : ''), subM, i ? '' : meta.url, '3D-модель')}
      <div class="sc-body cols2"><div class="sc-tabs">${zt(cols[i], rz)}</div><div class="sc-tabs">${zt(cols[i + 1] || '', rz)}</div></div>${foot(nn)}</section>` });
    return res;
  }
  // «Удалить страницу»: удалённые листы не рисуются и не печатаются, нумерация — по оставшимся.
  // Лист «Рендер» — в конце; не нужен — «Удалить страницу». QR открывает картинку рендера на телефоне.
  const rnd = (meta.render && meta.render()) || {};
  const subM = `Название: ${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''}`;
  const rF = frame('render', INW, 158, INW, 158);
  sheets.push({ id: 'render', title: 'Рендер: ' + model.name, render: true, ...(rnd.url ? { dk: 'render', fb: rF } : {}), f: nn => `<section class="sheet sc-sheet">${head(nn, 'Рендер: ' + model.name, subM, rnd.url && rnd.shared ? meta.renderUrl : '', 'Рендер на телефоне')}
    <div class="sc-body solo">${rnd.url ? `<div class="sc-rnd"${dzOf('render') === 1 && !rF.on ? '' : ` style="overflow:hidden${rF.on ? `;width:${rF.w.toFixed(1)}mm;height:${rF.h.toFixed(1)}mm;min-height:0` : ''}"`}><img src="${rnd.url}" alt="Рендер"${dzOf('render') === 1 && !rF.on ? '' : ` style="transform:scale(${dzOf('render')})${rF.on ? ';max-height:100%' : ''}"`}></div>${rnd.shared ? '' : '<p class="muted noprint sc-rnote">Рендер сохранён только в этом браузере: QR появится, когда владелец модели добавит рендер в чертёж.</p>'}`
      : `<div class="sc-rnd ph"><div class="noprint"><p>Рендера пока нет. Сделайте его — картинка встанет на этот лист.</p><button type="button" class="primary" data-a="photo">📷 Сделать рендер</button><p class="muted">Не нужен — удалите лист кнопкой «🗑 Удалить страницу».</p></div></div>`}</div>${foot(nn)}</section>` });
  if (cfg.report) sheets.splice(-1, 0, ...reportSheets());
  let built = titleSheet().concat(cfg.cover ? cover : [], sheets);
  // Пустые листы (п.2): со своей шапкой, нумерацией и QR на 3D-модель; вставляются после выбранного листа.
  for (const x of per.extra) {
    if (!x || !x.id) continue;
    const T = x.title || 'Лист', bl = { id: x.id, title: T, blank: true, f: nn => `<section class="sheet sc-sheet">${head(nn, T, subM, meta.url, '3D-модель')}
      <div class="sc-body solo sc-empty"></div>${foot(nn)}</section>` };
    const at = built.findIndex(sh => sh.id === x.after);
    built.splice(at < 0 ? built.length : at + 1, 0, bl);
  }
  // Сечения: отдельным листом или врезкой на листе с чертежом
  const keyOf = sh => { if (sh.exp) return sh.exp.key || ''; if (sh.sec) return sh.sec.key; if (sh.rot != null && !/^tv:/.test(sh.rot)) return sh.rot; const t = /^[fgtrc]:/.test(sh.id) ? sh.id.slice(2) : null; return t == null ? '' : ['', ...keys].filter(k => t === k || (k && (t.startsWith(k + ':') || t.startsWith(k + '~')))).sort((a, b) => b.length - a.length)[0] || ''; };
  const secC = (key, s, ratio, z = 1, m = '') => { const k = ['sec', key, JSON.stringify(s), ratio.toFixed(3), z, secMode(m, cfg.mode)].join('|'); if (!shotC.has(k)) { let q = null; try { q = secShot(viewer, key, s, { ratio, z, m, opts: shotOpts }); } catch (e) { console.warn('section shot', e); } shotC.set(k, q); } return shotC.get(k); };
  if (viewer && viewer.section) for (const x of per.secs) {
    if (!x || !x.id || !x.s) continue; const S = cleanSec(x.s); if (!anyOn(S)) continue; const M = x.m || cfg.sm;
    const nameOf = k => k ? (built.find(sh => sh.id === 'v:' + k) || {}).title || labelB(k) : model.name || 'Модель', used = t => built.some(sh => sh.title === t);
    const pages = x.all ? blocks.filter(b => built.some(sh => sh.id === 'v:' + b)).map(b => ({ id: `s:${x.id}:${b}`, key: b, after: 'v:' + b })) : x.at === 'in' && built.some(sh => sh.id === x.after) ? [] : [{ id: 's:' + x.id, key: x.key || '', after: x.after || (x.key ? 'v:' + x.key : 'cover') }];
    if (!pages.length) { const h = built.find(sh => sh.id === x.after), f0 = h.f, shot = secC(x.key || '', S, 0.8, 1, M); if (shot) h.f = nn => f0(nn).replace(/<\/section>\s*$/, () => secInset(shot, x.id, x.pos) + '</section>'); continue; }
    for (const g of pages) {
      const z = dzOf(g.id), H0 = boxH(['x', 'y', 'z'].filter(a => S[a].on).length), sF = frame(g.id, 128, H0, 215, H0 === 138 ? 146 : 86), sR = sF.on ? sF.h / sF.w : secRatio(S), shot = secC(g.key, S, sR, z, M); if (!shot) continue;
      let T = `${String(nameOf(g.key)).replace(/ — общий вид$/, '')} — сечение ${secName(S)}`; for (let n = 2; used(T); n++) T = T.replace(/( \(\d+\))?$/, ` (${n})`);
      const at = built.findIndex(sh => sh.id === g.after), sub1 = `${g.key ? `Блок: ${esc(labelB(g.key))} · ` : ''}Габарит (Ш x В x Г): ${gab(shot.size[0], shot.size[1], shot.size[2])}`;
      built.splice(at < 0 ? built.length : at + 1, 0, { id: g.id, title: T, dk: g.id, fb: sF, sec: { ...x, key: g.key, S, z, M, ratio: sR }, f: nn => `<section class="sheet sc-sheet">${head(nn, T, sub1, meta.url, '3D-модель')}<div class="sc-body solo">${secBody(shot, z, sF.on ? sF : null)}</div>${foot(nn)}</section>` });
    }
  }
  // Взрыв-схемы: врезкой на листе с основным видом или отдельным листом с видами, таблицами и двумя QR
  const xMode = cfg.mode === 'line' || cfg.mode === 'xline' ? 'line' : 'color', xIso = { ...shotOpts, open: false, tip: false, noFac: false };
  const xpOpts = { m: (key, gap) => [98 / 162, { ...xIso, mode: xMode, explode: gap, tight: [0.84, 0.86], view: k => { const v = shotOpts.view(k); return Array.isArray(v) || /^top[RL]$/.test(v) ? v : /L$/.test(v) ? 'topL' : 'topR'; } }],
    i: (key, gap) => [0.8, { ...xpOpts.m(key, gap)[1], tight: [0.92, 0.92] }],
    front: () => [0.84, { ...xIso, mode: 'line', dims: true, view: () => 'front', tight: [0.92, 0.92] }], top: () => [0.84, { ...xIso, mode: 'line', dims: true, view: () => 'top', tight: [0.92, 0.92] }], side: () => [0.84, { ...xIso, mode: 'line', dims: true, view: () => 'left', tight: [0.92, 0.92] }],
    t: key => [36 / 98, { ...xIso, mode: 'line', hw: false, view: () => 'isoR', tight: [0.9, 0.9], hl: p => (XT.get(key) || { set: new Set() }).set.has(p) }] };
  const xpShot = (what, key, gap, vec) => { const k = ['xp', what, key, what === 'm' || what === 'i' ? gap : ''].join('|'); if (!vec && shotC.has(k)) return shotC.get(k); let s = null;
    try { const [ratio, o] = xpOpts[what](key, gap); s = viewer.shotIso([what === 't' ? '' : key], what === 'm' ? 1600 : 900, ratio, { ...o, ...(vec ? { vec } : {}) })[0]; if (s && s.url && what === 'm') s = widen(s, 98 / 162);
      if (s && s.dims && s.dims.length) { const q = d => Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) / (parseFloat(d.t) || 1); s = { ...s, dfs: 5, dims: s.dims.slice().sort((x, y) => q(y) - q(x)).slice(0, 2) }; } } catch (e) { console.warn('explode shot', e); }
    if (!vec) shotC.set(k, s); return s; };
  const xpTag = (h, what) => h.replace('<img ', `<img data-xk="${what}" `);
  if (viewer && viewer._explodeShot) for (const x of per.exps) {
    if (!x || !x.id || !XT.has(x.key || '')) continue; const key = x.key || '', X = XT.get(key), gap = gapOf(x.gap), host = built.find(sh => sh.id === x.after);
    const main = w => { const s = xpShot(w, key, gap); return xpTag(viewBox(s, X.lab, w === 'i' ? null : X.fl, false, { cf: cfg.cf, cs: csOf(key), uniq }), w); };
    if (x.at === 'in' && host) { const f0 = host.f, v = main('i'); host.f = nn => f0(nn).replace(/<\/section>\s*$/, () => expInset(v, x.id, x.pos, gap) + '</section>'); continue; }
    let T = `${X.title} — взрыв-схема`; for (let n = 2; built.some(sh => sh.title === T); n++) T = T.replace(/( \(\d+\))?$/, ` (${n})`);
    const cols = flow(X.tab, { col: 98, full: key ? 104 : 146 }), hd = (nn, t) => head(nn, t, `${X.sub()} · Разнос деталей ${gap} мм`, X.qr);
    const body = () => expBody({ main: main('m'), table: cols[0] || '', thumb: key && xpTag(viewBox(xpShot('t', key)), 't'), thumbCap: 'Место блока в изделии',
      views: [['Вид спереди', 'front'], ['Вид сверху', 'top'], ['Вид сбоку', 'side']].map(([t, w]) => [t, xpTag(viewBox(xpShot(w, key)), w)]) });
    const html = body(), id = 'x:' + x.id, at = built.findIndex(sh => sh.id === x.after);
    built.splice(at < 0 ? built.length : at + 1, 0, { id, title: T, exp: x, f: nn => `<section class="sheet sc-sheet">${hd(nn, T)}${html}${foot(nn)}</section>` }, ...(cols.length > 1 ? specPages(joinCols(cols.slice(1)), id + ':t', `${T}, таблицы`, hd).map(p => ({ ...p, tk: undefined })) : []));
  }
  // Свой порядок листов: новый лист, которого в нём ещё нет, встаёт после своего обычного соседа.
  const order = [...new Set(per.order)];
  if (order.length) {
    built.forEach((sh, i) => { if (!order.includes(sh.id)) order.splice(i ? order.indexOf(built[i - 1].id) + 1 : 0, 0, sh.id); });
    const at = new Map(order.map((id, i) => [id, i])); built.sort((a, b) => at.get(a.id) - at.get(b.id));
  }
  const gone = built.filter(sh => per.del.includes(sh.id)), shown = built.filter(sh => !per.del.includes(sh.id));
  const nums = new Map(shown.map((sh, i) => [sh.id, i + 1]));
  pageOf = id => nums.get(id) || 0;
  total = shown.length;
  // Низ листа: номер, рядом — конструктор, в правом углу — связь с ним
  const auth = String(cfg.au || (TT.on && TT.auth) || '').trim(), cts = CTN.map(n => [CT[cfg['ctk' + n]] || CT.tel, String(cfg['ctv' + n] || '').trim()]).filter(c => c[1]);
  const fl = auth.length + cts.reduce((a, c) => a + c[1].length + 5, 0), flc = fl > 125 ? ' s2' : fl > 90 ? ' s1' : '';     // длинный низ листа — мельче, в одну строку
  const footer = h => auth || cts.length ? h.replace(/<div class="sc-foot">([^<]*)<\/div>/g, (x) => `<div class="sc-fl${flc}">${x}${auth ? `<span class="sc-by">Конструктор: ${esc(auth)}</span>` : ''}${cts.map(([ck, ct]) => `<span class="sc-ct" title="${ck[0]}: ${esc(ct)}"><svg viewBox="0 0 24 24" fill="currentColor" aria-label="${ck[0]}">${ck[1]}</svg>${esc(ct)}</span>`).join('')}</div>`) : h;
  // Фасады листа — для правки знаков открывания
  let facs = []; if (viewer && viewer.facadeMarks) try { facs = viewer.facadeMarks().sort((a, b) => cmpPos(String(lab(a.part)), String(lab(b.part)))); } catch (e) { console.warn('facade marks', e); }
  const facOf = sh => {
    const f = /^[fg]:/.test(sh.id), k = f ? sh.id.slice(2) : sh.rot, tt = sh.id === 'title' || /^tv:/.test(sh.rot || '');
    if (!(tt ? TT.open !== false || TT.tip !== false : cfg.opn || cfg.tip) || (!f && !cfg.fac) || (tt && sh.id === 'title' && (sh.zk == null || ((meta.render && meta.render()) || {}).url)) || (sh.id !== 'title' && k == null) || (/^tv:/.test(k || '') && tvOf(+k.slice(3)).nf)) return [];
    if (tt || k === '') return facs;
    const g = !f && groups.get(k); return facs.filter(m => m.part.buy ? (m.part.block || '—') === rb(g ? g.block : k) && !(g && g.drawer) : g ? g.parts.has(m.part) : bk(m.part) === k);
  };
  const facBox = sh => {
    const l = facOf(sh); if (!l.length) return '';
    const nameT = t => (FOP.find(x => x[0] === t) || FOP[7])[1].toLowerCase();
    return `<details class="fhid fopn"><summary title="Как открывается каждый фасад на этом листе">◁ Открывание фасадов</summary><div><span class="muted">Действует на всех листах этой модели. Нужный фасад подсвечивается на листе; можно нажать и на сам знак.</span>${l.map(m => { const o = per.fop[m.key] || {}, i = o.i ?? m.auto.i, tip = o.tip ?? m.auto.tip;
      return `<div class="fo" data-fk="${esc(m.key)}"><b>${esc([m.part.buy ? '' : lab(m.part), String(m.part.name || m.part.label || 'Фасад').split(/\r?\n/)[0]].filter(x => x !== '').join(' · '))}</b><select data-fo="t" aria-label="Открывание"><option value="auto">Как в модели (${nameT(m.auto.t)})</option>${FOP.map(([v, t]) => `<option value="${v || 'none'}"${o.t === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <label class="chk"><input type="checkbox" data-fo="i"${i ? ' checked' : ''}> внутрь</label><label class="chk"><input type="checkbox" data-fo="tip"${tip ? ' checked' : ''}> от нажатия</label></div>`; }).join('')}${l.some(m => per.fop[m.key]) ? '<button type="button" data-fo="reset">↺ Вернуть как в модели</button>' : ''}</div></details>`;
  };
  // «Чертёж» и «Таблицы» — масштаб на листе; средняя кнопка возвращает общий
  const SCT = { dz: ['Чертёж', 'Масштаб чертежа', DZ], tz: ['Таблицы', 'Масштаб таблиц', TZ], fr: ['Рамка', 'Размер рамки чертежа', FR] };
  const scVal = (k, sh) => Math.round((k === 'tz' ? tzOf(sh.tk) : sh.zk != null ? zOf(sh.zk) : dzOf(sh.dk)) * 100), scOwn = (k, sh) => k === 'tz' ? per.tz[sh.tk] != null : sh.zk != null ? TT.z[sh.zk] != null : per.dz[sh.dk] != null;
  const scHtml = (at, k, v, t, mid, own) => `<span class="shz" title="${t}"><span class="muted">${at === 'data-sc' ? SCT[k][0] : SCT[k][1]}</span><button type="button" ${at}="${k}:-10" aria-label="${SCT[k][1]}: меньше"${v <= SCT[k][2][0] ? ' disabled' : ''}>－</button><button type="button" ${at}="${k}:0" title="${mid}"${own ? ' class="own"' : ''}>${v} %</button><button type="button" ${at}="${k}:10" aria-label="${SCT[k][1]}: больше"${v >= SCT[k][2][1] ? ' disabled' : ''}>＋</button></span>`;
  const scBox = (k, sh) => scHtml('data-sc', k, scVal(k, sh), `${SCT[k][1]} на этом листе`, 'Вернуть общий масштаб', scOwn(k, sh));
  const frBox = sh => { const f = sh.fb, [a, b] = [f.w / f.W0, f.h / f.H0].map(v => Math.round(v * 100)), t = a === b ? `${a} %` : `${a} × ${b} %`;
    return `<span class="shz" title="Размер рамки чертежа на этом листе. Можно потянуть и за угол самой рамки"><span class="muted">Рамка</span><button type="button" data-sf="-10" aria-label="Рамка меньше">－</button><button type="button" data-sf="0" title="Вернуть общий размер рамки"${per.fr[f.id] ? ' class="own"' : ''}>${t}</button><button type="button" data-sf="10" aria-label="Рамка больше"${f.w >= f.MW - 0.5 && f.h >= f.MH - 0.5 ? ' disabled' : ''}>＋</button></span>`; };
  // Состав фурнитуры листа: как в общих кнопках или свой
  const hwBox = sh => { const o = per.hw[sh.hk] || {}, s0 = hwSet(); if (!s0.p) s0.p = s0.b; const n = Object.keys(o).length;
    return `<details class="fhid fhw"><summary title="Разбивать изделия на составляющие или считать цельными — только на этом листе">Состав фурнитуры${n ? ' <b>· свой</b>' : ''}</summary><div><span class="muted">Только для этого листа${sh.hk && sh.hk !== 'rep' ? ' и спецификации этого блока' : ''}.</span>${['b', 'f', 'p'].map(k => `<label>${HW_NAMES[k]} <select data-hk="${k}">${opts([['', `Как в общих (${HWM[s0[k]].toLowerCase()})`], ...Object.entries(HWM)], o[k] || '')}</select></label>`).join('')}</div></details>`; };
  // Размеры вида спереди
  const fvBox = sh => { const k = sh.fk, d = (per.fdel[k] || []).length;
    return `<details class="fhid fvs"><summary title="Какие размеры ставить на этом виде">↕ Размеры вида${d ? ` <b>· удалено ${d}</b>` : ''}</summary><div><label>Полки <select data-fv="m">${opts(FVM, fvOf(k, 'm'))}</select></label>${FVD.map(([q, t]) => `<label class="chk"><input type="checkbox" data-fv="${q}"${fvOf(k, q) ? ' checked' : ''}> ${t}</label>`).join('')}<span class="muted">Лишний размер: нажмите на него на листе и выберите «Удалить».</span>${d ? `<button type="button" data-fv="back">↺ Вернуть удалённые (${d})</button>` : ''}${per.fv[k] ? '<button type="button" data-fv="own">↺ Как в общих настройках</button>' : ''}</div></details>`; };
  // «Взрыв схема»: куда поставить и на сколько раздвинуть
  const expBox = sh => { const own = sh.exp || per.exps.find(x => x.at === 'in' && x.after === sh.id), g = gapOf(own && own.gap);
    return `<details class="fhid fexp"><summary title="Блок в разобранном виде: детали раздвинуты, номера — как в таблице">💥 Взрыв схема</summary><div><label>Просвет между деталями, мм <input type="number" data-xg min="${GAPS[0]}" max="${GAPS[1]}" step="10" value="${g}"></label>
      ${sh.exp ? '<button type="button" data-a="xset">Применить просвет</button>' : `<button type="button" data-a="xin">${own ? 'Обновить на этом чертеже' : 'Расположить на этом чертеже'}</button><button type="button" data-a="xnew">Вывести на следующий лист</button>`}
      ${own && !sh.exp ? '<button type="button" data-a="xdel">Убрать с этого чертежа</button>' : ''}</div></details>`; };
  const canRot = !!(viewer && viewer.camera && viewer.controls && viewer.shotIso && meta.tab);
  shown.forEach((sh, i) => {
    out.push(`<div class="sc-tools noprint" data-i="${i}"><label class="muted shno" title="Впишите другой номер — лист переедет на это место">Лист <input type="number" min="1" max="${total}" value="${i + 1}" data-no aria-label="Номер листа"> из ${total}</label>
      <button type="button" data-a="up" title="Переставить лист выше" aria-label="Переставить лист выше"${i ? '' : ' disabled'}>↑</button><button type="button" data-a="down" title="Переставить лист ниже" aria-label="Переставить лист ниже"${i < total - 1 ? '' : ' disabled'}>↓</button><span class="sp"></span>
      ${sh.rot != null && canRot ? `<button type="button" data-a="rot" title="Открыть этот блок на вкладке 3D, повернуть мышкой как нужно и применить к листу">⟳ Повернуть в модели</button>` : ''}
      ${sh.rot != null && isDir(per.dir[sh.rot]) ? `<button type="button" data-a="unrot" title="Вернуть ракурс из настроек «Вид чертежей»">↺ Обычный ракурс</button>` : ''}
      ${sh.rot != null && !/^tv:/.test(sh.rot) ? [['p', 'Выноски деталей', onP(sh.rot)], ...(sh.rot === '' ? [] : [['f', 'Выноски фурнитуры', onF(sh.rot)]])].map(([k, t, on]) => `<button type="button" class="callsw${on ? ' on' : ''}" data-cs="${k}" aria-pressed="${!!on}" title="${on ? 'Выключить' : 'Включить'} на этом листе">${on ? '✓' : '✕'} ${sh.rot === '' ? 'Выноски блоков' : t}</button>`).join('') : ''}
      ${sh.rot != null && !/^tv:/.test(sh.rot) && (onP(sh.rot) || (sh.rot !== '' && onF(sh.rot))) ? csBox('data-lz', Math.round(csOf(sh.rot) * 100), 'Размер номеров позиций на этом листе', true) : ''}
      ${sh.fl && sh.fl.length ? `<details class="fhid"><summary title="Какие выноски фурнитуры показывать на этом листе">Ф Скрыть выборочно${sh.fl.some(o => hidOf(sh.rot).has(o.nk)) ? ` <b>· скрыто ${sh.fl.filter(o => hidOf(sh.rot).has(o.nk)).length}</b>` : ''}</summary><div><span class="muted">Только на этом листе.</span><label class="chk"><input type="checkbox" data-fh="*"${sh.fl.every(o => hidOf(sh.rot).has(o.nk)) ? '' : ' checked'}> <b>Все</b></label>${sh.fl.map(o => `<label class="chk"><input type="checkbox" data-fh="${esc(o.nk)}"${hidOf(sh.rot).has(o.nk) ? '' : ' checked'}> ${o.pos} ${esc(o.title)}</label>`).join('')}${per.hideF[sh.rot] || per.showF[sh.rot] ? '<button type="button" data-fh0>↺ Как в общем списке</button>' : ''}</div></details>` : ''}
      ${facBox(sh)}
      ${sh.fk != null ? fvBox(sh) : ''}${sh.hk != null && hwAll.length ? hwBox(sh) : ''}
      ${sh.sec ? `<label class="muted">Вид сечения <select data-sm>${opts(SEC_MODES, secMode(sh.sec.M, cfg.mode))}</select></label>` : ''}${sh.fb ? frBox(sh) : ''}${sh.dk || sh.zk != null ? scBox('dz', sh) : ''}${sh.tk ? scBox('tz', sh) : ''}
      ${sh.render ? `<button type="button" data-a="photo" title="Открыть окно рендера; готовую картинку — кнопкой «В сборочный чертёж»">📷 ${rnd.url ? 'Новый рендер' : 'Сделать рендер'}</button>` : ''}
      ${viewer && viewer.section && canRot ? `<button type="button" data-a="sec" title="Разрезать этот блок или модель по X, Y, Z и поставить сечение на этот лист или на отдельный">✂ ${sh.sec ? 'Изменить сечение' : 'Сделать сечение'}</button>` : ''}
      ${viewer && viewer._explodeShot && XT.has(keyOf(sh)) ? expBox(sh) : ''}
      ${sh.blank ? '<button type="button" data-a="ren" title="Название листа в шапке">✎ Название</button>' : ''}
      <button type="button" data-a="blank" title="Добавить пустой лист после этого: шапка, номер и QR — как у остальных">＋ Пустой лист</button>
      <button type="button" data-a="dxf" title="Сохранить этот лист файлом DXF для AutoCAD (мм, 1:1 к листу A4). 3D-вид — контурами деталей">⬇ DXF</button>
      <button type="button" data-a="del" class="danger" title="Убрать лист из чертежа и печати. Вернуть можно кнопкой вверху">🗑 Удалить страницу</button></div>`);
    out.push(footer(sh.f(i + 1)));
  });

  out.push('</div>');
  const ownN = Object.keys(per.dz).length + Object.keys(per.tz).length + Object.keys(per.fr).length + Object.keys(TT.z).length;
  out[0] = out[0].replace('@@SC@@', () => ['fr', 'dz', 'tz'].map(k => scHtml('data-sa', k, lim(cfg[k], SCT[k][2]), `${SCT[k][1]} на всех листах, где не выбран свой`, 'Вернуть 100 %')).join(' ') + (ownN ? ` <button type="button" class="callsw" data-sr title="Убрать свой масштаб у отдельных листов">↺ Свой масштаб на листах: ${ownN}</button>` : ''));
  root.innerHTML = out.join('');
  root.querySelector('#asmN').textContent = total;
  const set = root.querySelector('.asmset');
  // После любой настройки остаёмся на том же листе: запоминаем лист, где работали (или самый видимый), и его место на экране
  const kids = [...root.querySelectorAll('.sc > .sc-tools')], sheetEls = [...root.querySelectorAll('.sc > .sc-sheet')], ids = shown.map(sh => sh.id);
  const boxOf = i => { const a = kids[i].getBoundingClientRect(), b = sheetEls[i].getBoundingClientRect(); return [a.top, b.bottom]; }, seen = i => { const [a, b] = boxOf(i); return Math.min(b, innerHeight) - Math.max(a, 0); };
  function here() {
    const at = lastAt; lastAt = null;
    if (at && at.top) { const e = root.querySelector(at.top); if (e) { const t = e.getBoundingClientRect().top; if (t > -innerHeight && t < innerHeight) return { sel: at.top, top: t }; } }
    let i = at && at.i != null && kids[at.i] && seen(at.i) > 0 ? at.i : -1;
    if (i < 0) { let m = 0; kids.forEach((k, j) => { const v = seen(j); if (v > m) { m = v; i = j; } }); if (i < 0 || (i === 0 && kids[0].getBoundingClientRect().top > innerHeight * 0.45)) return null; }
    return { id: ids[i], ids, i, top: kids[i].getBoundingClientRect().top };
  }
  const openOf = id => { const t = kids[ids.indexOf(id)]; return t ? { id, l: [...t.querySelectorAll('details[open]')].map(d => [d.className, (d.querySelector('div') || d).scrollTop]) } : null; };
  for (const ev of ['pointerdown', 'change', 'keydown', 'click']) root.addEventListener(ev, root[`_at_${ev}`] = (root[`_at_${ev}`] && root.removeEventListener(ev, root[`_at_${ev}`], true), e => {
    const t = e.target.closest ? e.target : null, k = t && t.closest('.sc-tools, .sc-sheet'); if (!t) return;
    if (k && k.closest('.sc')) { const i = k.matches('.sc-tools') ? +k.dataset.i : sheetEls.indexOf(k); lastAt = i >= 0 ? { i } : null; }
    else { const c = ['.asmset', '.asmcall', '.hwbar', '#asmDel'].find(q => t.closest(q)); lastAt = c ? { top: c === '#asmDel' ? '.asmset' : c } : null; }
  }), true);
  const again = () => { save('bqr-asm', { ...cfg, open: set.open }); save(mkey, per); if (hold1 == null && scrollId == null && !openO && scrollTo1 == null) hold1 = here(); if (hold1 && hold1.id) openD = openOf(hold1.id); annOn = root.classList.contains('ann-edit'); const y = scrollY; renderAssembly(root, model, viewer, meta); scrollTo(0, y); };
  hwBind(root, again);
  // Переставить лист: from — номер среди показанных, at — перед каким встать (total — в конец). Номера и ссылки «лист N» считаются заново.
  const moveSheet = (from, at) => {
    const sh = shown[from]; if (!sh || at === from || at === from + 1) return;
    const ids = (order.length ? order : built.map(x => x.id)).filter(id => id !== sh.id), next = shown[at];
    ids.splice(next ? ids.indexOf(next.id) : ids.indexOf(shown[total - 1].id) + 1, 0, sh.id);
    per.order = ids; scrollId = sh.id; reuse = shotC; again();
  };
  // масштаб листа: снимки остальных листов те же
  for (const b of root.querySelectorAll('[data-sc]')) b.onclick = () => {
    const sh = shown[+b.closest('.sc-tools').dataset.i], [k, d] = b.dataset.sc.split(':'), v = lim(scVal(k, sh) + +d, SCT[k][2]);
    const st = k === 'dz' && sh.zk != null ? TT.z : per[k], id = k === 'tz' ? sh.tk : sh.zk != null ? sh.zk : sh.dk;
    if (+d) st[id] = v; else delete st[id];
    if (k === 'dz' && sh.zk != null) shotC.delete(sh.zk === 'tt' ? 'tt' : 'tv|' + sh.zk);
    hold1 = { id: sh.id, top: b.closest('.sc-tools').getBoundingClientRect().top }; reuse = shotC; again();
  };
  const dropTv = () => { for (const k of [...shotC.keys()]) if (k === 'tt' || k.startsWith('tv|')) shotC.delete(k); };
  for (const b of root.querySelectorAll('[data-sa]')) b.onclick = () => { const [k, d] = b.dataset.sa.split(':'); cfg[k] = +d ? lim(lim(cfg[k], SCT[k][2]) + +d, SCT[k][2]) : 100; if (k !== 'tz') dropTv(); reuse = shotC; again(); };
  { const b = root.querySelector('[data-sr]'); if (b) b.onclick = () => { per.dz = {}; per.tz = {}; per.fr = {}; TT.z = {}; dropTv(); reuse = shotC; again(); }; }
  // рамка листа: кнопками — обе стороны сразу, за угол — как потянули; setFr(sh, null) — вернуть общий размер
  const setFr = (sh, v) => {
    const f = sh.fb; if (v) per.fr[f.id] = v; else delete per.fr[f.id];
    if (f.id === 'title') shotC.delete('tt'); else if (/^tv:/.test(f.id)) shotC.delete('tv|' + f.id.slice(3));
    hold1 = { id: sh.id, top: kids[shown.indexOf(sh)].getBoundingClientRect().top }; reuse = shotC; again();
  };
  for (const b of root.querySelectorAll('[data-sf]')) b.onclick = () => { const sh = shown[+b.closest('.sc-tools').dataset.i], f = sh.fb, d = +b.dataset.sf; setFr(sh, d ? [[f.w, f.W0, f.MW], [f.h, f.H0, f.MH]].map(([v, v0, m]) => Math.max(20, Math.min(Math.round(m / v0 * 100), Math.round(v / v0 * 100) + d))) : null); };
  bindFrames(sheetEls.map((el, i) => ({ el, f: shown[i].fb, beside: !!el.querySelector('.sc-body:not(.solo):not(.part) > .sc-view'), set: v => setFr(shown[i], v) })).filter(x => x.f));
  // состав фурнитуры, размеры вида спереди и вид сечения на листе
  const dropKey = k => { for (const c of [...shotC.keys()]) if (c.slice(c.indexOf('|') + 1) === k) shotC.delete(c); };
  root.querySelector('.sc').addEventListener('change', e => {
    const c = e.target.closest('[data-hk], [data-fv], [data-sm]'); if (!c) return; const sh = shown[+c.closest('.sc-tools').dataset.i]; if (!sh) return;
    if (c.dataset.hk) { const o = { ...(per.hw[sh.hk] || {}) }; if (c.value) o[c.dataset.hk] = c.value; else delete o[c.dataset.hk]; if (Object.keys(o).length) per.hw[sh.hk] = o; else delete per.hw[sh.hk]; if (sh.hk && sh.hk !== 'rep') dropKey(sh.hk); }
    else if (c.dataset.fv) per.fv[sh.fk] = { ...(per.fv[sh.fk] || {}), [c.dataset.fv]: c.type === 'checkbox' ? c.checked : c.value };
    else { const x = per.secs.find(o => o.id === sh.sec.id); if (!x) return; x.m = c.value; }
    reuse = shotC; again();
  });
  root.querySelector('.sc').addEventListener('click', e => {
    const c = e.target.closest('button[data-fv]'); if (!c) return; const sh = shown[+c.closest('.sc-tools').dataset.i]; delete (c.dataset.fv === 'back' ? per.fdel : per.fv)[sh.fk]; reuse = shotC; again();
  });
  bindDimDel(sheetEls.map((el, i) => ({ el, k: shown[i].fk })).filter(x => x.k != null), (k, id) => { per.fdel[k] = [...new Set((per.fdel[k] || []).concat(id))]; reuse = shotC; again(); });
  // размер номеров: в общей строке — для всех листов, над листом — только на нём (снимки те же)
  for (const b of root.querySelectorAll('[data-cz]')) b.onclick = () => { const d = +b.dataset.cz; cfg.cs = d ? csN(csN(cfg.cs) + d) : 100; for (const c of Object.values(per.call)) delete c.z; reuse = shotC; again(); };
  for (const b of root.querySelectorAll('[data-lz]')) b.onclick = () => {
    const k = shown[+b.closest('.sc-tools').dataset.i].rot, d = +b.dataset.lz, c = per.call[k] = { ...(per.call[k] || {}) };
    if (d) c.z = csN(Math.round(csOf(k) * 100) + d); else delete c.z;
    reuse = shotC; again();
  };
  for (const b of root.querySelectorAll('.asmcall [data-call]')) b.onclick = () => {
    const k = b.dataset.call, on = !b.classList.contains('on'); cfg[k] = on; if (on && k === 'fCall' && !cfg.furn) cfg.furn = true; else reuse = shotC;
    for (const c of Object.values(per.call)) delete c[k === 'pCall' ? 'p' : 'f'];      // общий переключатель — для всех листов
    again();
  };
  set.ontoggle = () => save('bqr-asm', { ...load('bqr-asm'), open: set.open });
  set.onchange = e => {
    const t = e.target, d = t.dataset;
    if (d.tm) TT[d.tm] = t.value;
    else if (d.tl) { const [k, i] = d.tl.split(':'), n = (k === 'mat' ? ttMats : ttFur.map(o => o.t))[+i], l = TT[k + 'Off'].filter(x => x !== n); if (!t.checked) l.push(n); TT[k + 'Off'] = l; }
    else if ('tvn' in d) TT.vn = Math.min(12, Math.max(0, Math.round(+t.value) || 0));
    else if (d.tv) { if (t.value === '__own') return; delete per.dir['tv:' + d.tv]; TT.v[+d.tv] = { ...tvOf(+d.tv), v: t.value }; }
    else if (d.td) TT.v[+d.td] = { ...tvOf(+d.td), d: t.checked };
    else if (d.tf) TT.v[+d.tf] = { ...tvOf(+d.tf), nf: t.checked };
    else if (d.to) TT[d.to] = t.checked;
    else if (d.tt) { if (d.tt === 'on') per.title.on = t.checked; else if (t.value.trim()) per.title[d.tt] = t.value.trim(); else delete per.title[d.tt]; }
    else if (d.k) { cfg[d.k] = t.type === 'checkbox' ? t.checked : t.type === 'text' ? t.value.trim() : t.value; if (d.k === 'view') topLook(cfg); if (['au', 'call', 'fcall', 'uniq', 'sm'].includes(d.k) || /^fv/.test(d.k) || /^ct[kv]/.test(d.k)) reuse = shotC; }
    else if (d.b) { const b = all[+d.b]; per.off = per.off.filter(x => x !== b); if (!t.checked) per.off.push(b); }
    else if (d.v) { const b = all[+d.v]; if (t.value === '__own') return; delete per.dir[b]; if (t.value) per.view[b] = t.value; else delete per.view[b]; }
    again();
  };
  { const c = set.querySelector('#asmCol'); if (c) c.onclick = () => { cfg.lc = ''; cfg.cc = ''; again(); }; }
  set.querySelector('#asmReset').onclick = () => { Object.assign(cfg, DEF, { fMode: 'each', au: cfg.au, ...Object.fromEntries(CTN.flatMap(n => ['ctk' + n, 'ctv' + n]).map(k => [k, cfg[k]])) }); per.hideF = {}; per.hideAll = []; per.showF = {}; per.soft = {}; per.fop = {}; per.title.on = false; per.off = []; per.view = {}; per.dir = {}; per.del = []; per.extra = []; per.order = []; per.dz = {}; per.tz = {}; per.fr = {}; per.hw = {}; per.fv = {}; per.fdel = {}; TT.z = {}; again(); };
  // удалённые листы: сколько и вернуть
  const delBox = root.querySelector('#asmDel');
  if (gone.length) {
    delBox.className = 'asmdel noprint';
    delBox.innerHTML = `<b>Удалено листов: ${gone.length}</b> <button type="button" data-all="1">Вернуть все</button>
      <span class="chips">${gone.map((sh, i) => `<button type="button" class="chip" data-g="${i}" title="Вернуть этот лист">↩ ${esc(sh.title)}</button>`).join('')}</span>`;
    delBox.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.all) per.del = []; else { const id = gone[+b.dataset.g].id; per.del = per.del.filter(x => x !== id); }
      again();
    };
  }
  if (per.order.length) {
    const o = document.createElement('div'); o.className = 'asmdel noprint';
    o.innerHTML = '<b>Порядок листов изменён</b> <button type="button">↺ Обычный порядок</button>';
    o.querySelector('button').onclick = () => { per.order = []; reuse = shotC; again(); };
    delBox.after(o);
  }
  root.querySelector('.sc').addEventListener('change', e => {
    const c = e.target.closest('[data-no]'); if (!c) return;
    const i = +c.closest('.sc-tools').dataset.i, v = Math.round(+c.value);
    if (!c.value || !Number.isFinite(v)) { c.value = i + 1; return; }
    const n = Math.min(total, Math.max(1, v)) - 1; if (n === i) { c.value = i + 1; return; }
    moveSheet(i, n > i ? n + 1 : n);
  });
  root.querySelector('.sc').addEventListener('click', e => {
    const c = e.target.closest('[data-cs]'); if (!c) return;
    const sh = shown[+c.closest('.sc-tools').dataset.i]; if (!sh) return;
    const on = !c.classList.contains('on'); if (on && c.dataset.cs === 'f' && !cfg.furn) cfg.furn = true; else reuse = shotC;
    per.call[sh.rot] = { ...(per.call[sh.rot] || {}), [c.dataset.cs]: on }; again();
  });
  root.querySelector('.sc').addEventListener('change', e => {
    const c = e.target.closest('[data-fh]'); if (!c) return;
    const sh = shown[+c.closest('.sc-tools').dataset.i]; if (!sh) return;
    const r = sh.rot, h = new Set(per.hideF[r] || []), s = new Set(per.showF[r] || []), k = c.dataset.fh;
    openF = { k: r, y: c.closest('.fhid > div').scrollTop };
    setHid(() => {
      for (const n of k === '*' ? sh.fl.map(o => o.nk) : [k]) { h.delete(n); s.delete(n); if (per.hideAll.includes(n) === c.checked) (c.checked ? s : h).add(n); }
      if (h.size) per.hideF[r] = [...h]; else delete per.hideF[r]; if (s.size) per.showF[r] = [...s]; else delete per.showF[r];
    });
  });
  root.querySelector('.sc').addEventListener('click', e => {
    const c = e.target.closest('[data-fh0]'); if (!c) return;
    const sh = shown[+c.closest('.sc-tools').dataset.i]; if (!sh) return;
    openF = { k: sh.rot, y: 0 }; setHid(() => { delete per.hideF[sh.rot]; delete per.showF[sh.rot]; });
  });
  // Выбор фурнитуры: fn меняет списки. На листах, где выноски уже двигали или правили, правки привязаны к порядку выносок —
  // там скрытые остаются на своих местах невидимыми (per.soft), чтобы остальные не сдвинулись.
  function setHid(fn) {
    const ann = load('bqr-asm-ann:' + (model.name || '')), moved = t => { const r = ann[t]; return !!r && ['m', 'c', 't'].some(k => Object.keys(r[k] || {}).some(x => /^[CDS]\d/.test(x))); };
    const L = sheets.filter(s => s.fl !== undefined).map(s => [s.rot, hidOf(s.rot), moved(s.title)]);
    fn();
    for (const [k, was, ed] of L) {
      const now = hidOf(k), so = new Set((per.soft[k] || []).filter(n => now.has(n))); if (ed) for (const n of now) if (!was.has(n)) so.add(n);
      if (so.size) per.soft[k] = [...so]; else delete per.soft[k];
    }
    reuse = shotC; again();
  }
  // Общий список — для всех листов: выбор этой фурнитуры на отдельных листах сбрасывается
  root.querySelector('.asmcall').addEventListener('change', e => {
    const c = e.target; if ('cf' in c.dataset) { cfg.cf = c.value; reuse = shotC; again(); return; }
    const k = c.dataset.fa; if (k == null) return;
    const ns = k === '*' ? ttFur.map(o => o.nk) : [ttFur[+k].nk];
    openF = { k: '*', y: c.closest('.fhid > div').scrollTop };
    setHid(() => {
      per.hideAll = per.hideAll.filter(n => !ns.includes(n)).concat(c.checked ? [] : ns);
      for (const m of [per.hideF, per.showF]) for (const r of Object.keys(m)) { m[r] = m[r].filter(n => !ns.includes(n)); if (!m[r].length) delete m[r]; }
    });
  });
  // «Открывание фасадов»: правка фасада — новые снимки только тех листов, где он виден
  const sc1 = root.querySelector('.sc'), toolsOf = i => root.querySelector(`.sc-tools[data-i="${i}"]`);
  const setFop = (keys, fn) => {
    const hit = new Set(['']);
    for (const m of facs) if (keys.includes(m.key)) { fn(m); hit.add(bk(m.part)); hit.add(rb(bk(m.part))); const d = dOf.get(m.part); if (d) hit.add(d.key); }
    for (const k of [...shotC.keys()]) if (k === 'tt' || k.startsWith('tv|') || hit.has(k.slice(k.indexOf('|') + 1))) shotC.delete(k);
    reuse = shotC; again();
  };
  sc1.addEventListener('change', e => {
    const c = e.target.closest('[data-fo]'); if (!c) return;
    const f = c.dataset.fo, key = c.closest('.fo').dataset.fk; openO = { id: shown[+c.closest('.sc-tools').dataset.i].id, key, top: c.closest('.sc-tools').getBoundingClientRect().top, y: c.closest('.fopn > div').scrollTop };
    setFop([key], m => {
      const o = { ...(per.fop[key] || {}) };
      if (f === 't') { if (c.value === 'auto') delete o.t; else o.t = c.value === 'none' ? '' : c.value; } else if (c.checked === m.auto[f]) delete o[f]; else o[f] = c.checked;
      if (Object.keys(o).length) per.fop[key] = o; else delete per.fop[key];
    });
  });
  const lit = (row, on) => { const s = row && row.closest('.sc-tools').dataset.i; if (s != null) (root.querySelectorAll('.sc .sc-sheet')[s] || root).querySelectorAll('[data-f]').forEach(g => g.classList.toggle('hl', on && g.dataset.f === row.dataset.fk)); };
  for (const [ev, on] of [['mouseover', true], ['focusin', true], ['mouseout', false], ['focusout', false]]) sc1.addEventListener(ev, e => { const r0 = e.target.closest('.fo'); if (r0) lit(r0, on); });
  const showFo = (i, key, y) => { const d = i >= 0 && toolsOf(i) && toolsOf(i).querySelector('.fopn'); if (!d) return; d.open = true; const r0 = [...d.querySelectorAll('.fo')].find(x => x.dataset.fk === key), b = d.querySelector('div'); if (y != null) b.scrollTop = y; else if (r0) b.scrollTop = r0.offsetTop - 40; if (r0) lit(r0, true); };
  sc1.addEventListener('click', e => {
    const b = e.target.closest('[data-fo="reset"]');
    if (b) { const ks = [...b.closest('.fopn').querySelectorAll('.fo')].map(x => x.dataset.fk); openO = { id: shown[+b.closest('.sc-tools').dataset.i].id, top: b.closest('.sc-tools').getBoundingClientRect().top }; setFop(ks, m => { delete per.fop[m.key]; }); return; }
    const g = e.target.closest('.sc-sheet [data-f]'); if (!g || g.closest('.ann-edit')) return;
    const i = [...root.querySelectorAll('.sc .sc-sheet')].indexOf(g.closest('.sc-sheet')); showFo(i, g.dataset.f); const t = toolsOf(i); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  // лист остаётся на том же месте экрана: список, в котором правят, не уезжает
  function keepTop(i, top) { let n = 0; const stop = () => { n = 99; }; for (const ev of ['wheel', 'touchmove', 'pointerdown', 'keydown']) addEventListener(ev, stop, { once: true, passive: true, capture: true }); const hold = () => { const t = typeof i === 'string' ? root.querySelector(i) : i >= 0 && toolsOf(i); if (n > 90) return; if (!t || !t.isConnected) return; const d = t.getBoundingClientRect().top - top; if (Math.abs(d) > 1) { let e = t.parentElement; while (e && !(e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; (e || window).scrollBy({ top: d, behavior: 'instant' }); } if (++n < 12) setTimeout(hold, 60); }; hold(); requestAnimationFrame(hold); }
  // «Сделать сечение»: окно с ползунками, результат — на этот лист или на отдельный
  function secEdit(sh, x) {
    const key = x && !x.all ? x.key || '' : keyOf(sh), base = sh.sec ? sh.sec.after || (key ? 'v:' + key : 'cover') : sh.id;
    sheetSection({ title: key ? labelB(key) : model.name || 'Вся модель', init: x && x.s, at: x && (x.at || 'new'), mode: secMode((x && x.m) || cfg.sm, cfg.mode), shoot: (s, px, m) => secShot(viewer, key, s, { ratio: 0.72, px, m, opts: shotOpts, still: true }), onSave: (s, at, m) => {
      let o = x; if (!o) { o = { id: Date.now().toString(36), key, after: sh.id }; per.secs.push(o); } else if (!o.all && sh.sec) o.after = base;
      if (o.all && at === 'in') { per.secs.push({ id: Date.now().toString(36), key, after: base, s, at, m }); per.del = per.del.concat(sh.id); }   // один блок из «каждого» — своей врезкой
      else { o.s = s; o.at = at; if (o.m || m !== secMode(cfg.sm, cfg.mode)) o.m = m; }
      scrollId = o.all ? (at === 'in' ? base : sh.id) : at === 'in' ? o.after : 's:' + o.id; reuse = shotC; again();
    } });
  }
  bindInsets(root, { save: (id, pos) => { const x = per.secs.find(o => o.id === id) || per.exps.find(o => o.id === id); if (x) { x.pos = pos; save(mkey, per); } }, act: (id, a, el) => {
    const ex = per.exps.find(o => o.id === id);
    if (ex && a === 'tight') { if (confirm('На этом листе мало свободного места — взрыв-схема закроет чертёж.\n\nВынести её на следующий лист?')) a = 'new'; else { ex.pos = [el.style.left, el.style.top, el.style.width].map(parseFloat); save(mkey, per); return; } }
    if (ex) { if (a === 'new') { ex.at = 'new'; delete ex.pos; scrollId = 'x:' + ex.id; } else { if (!confirm('Убрать взрыв-схему с листа?')) return; per.exps = per.exps.filter(o => o !== ex); } reuse = shotC; again(); return; }
    const x = per.secs.find(o => o.id === id), sh = x && shown.find(q => q.id === x.after); if (!sh) return;
    if (a === 'ed') { secEdit(sh, x); return; } if (!confirm('Убрать сечение с листа?')) return; per.secs = per.secs.filter(o => o.id !== id); hold1 = { id: sh.id, top: toolsOf(shown.indexOf(sh)).getBoundingClientRect().top }; reuse = shotC; again(); } });
  if (openO) { const o = openO; openO = null; const i = shown.findIndex(sh => sh.id === o.id); showFo(i, o.key, o.y);
    keepTop(i, o.top); }
  if (hold1) { const o = hold1, at = id => shown.findIndex(sh => sh.id === id); hold1 = null; let i = at(o.id);
    // листа больше нет: удалён — следующий за ним, исчез при пересчёте — предыдущий
    if (i < 0 && o.ids) { const n = o.ids.indexOf(o.id), a = o.ids.slice(n + 1), b = o.ids.slice(0, n).reverse(); for (const id of per.del.includes(o.id) ? a.concat(b) : b.concat(a)) if ((i = at(id)) >= 0) break; }
    keepTop(o.sel || i, o.top); }
  if (openD) { const o = openD, t = toolsOf(shown.findIndex(sh => sh.id === o.id)); openD = null; if (t) for (const [c, y] of o.l) { const d = [...t.querySelectorAll('details')].find(x => x.className === c); if (d) { d.open = true; const b = d.querySelector('div'); if (b) b.scrollTop = y; } } }
  // титульный: крупные таблицы не должны уходить за лист
  for (const sh of root.querySelectorAll('.sc-title:has([data-fit])')) { const l = [...sh.querySelectorAll('[data-fit]')]; for (let k = 0; k < 14 && sh.offsetHeight > sh.offsetWidth * 0.695; k++) for (const e of l) e.style.zoom = Math.max(0.5, e.style.zoom * 0.94); }
  if (openF != null) { const o = openF, i = shown.findIndex(sh => sh.rot === o.k && sh.fl); openF = null; const d = o.k === '*' ? root.querySelector('.asmcall .fhid') : i >= 0 && root.querySelector(`.sc-tools[data-i="${i}"] .fhid:not(.fopn)`); if (d) { d.open = true; d.querySelector('div').scrollTop = o.y; } }
  root.querySelector('.sc').addEventListener('click', e => {
    const ph = e.target.closest('.sc-rnd [data-a="photo"]');
    if (ph) { if (meta.photo) meta.photo(); return; }
    const b = e.target.closest('.sc-tools button'); if (!b) return;
    const sh = shown[+b.closest('.sc-tools').dataset.i]; if (!sh) return;
    if (b.dataset.a === 'photo') { if (meta.photo) meta.photo(); return; }
    if (b.dataset.a === 'sec') { secEdit(sh, sh.sec && per.secs.find(x => x.id === sh.sec.id)); return; }
    if (b.dataset.a === 'up' || b.dataset.a === 'down') { const i = shown.indexOf(sh); moveSheet(i, b.dataset.a === 'up' ? i - 1 : i + 2); return; }
    if (b.dataset.a === 'blank') {
      const used = new Set(built.map(x => x.title)); let k = 1; while (used.has('Лист ' + k)) k++;
      per.extra.push({ id: 'b:' + Date.now().toString(36), after: sh.id, title: 'Лист ' + k }); again(); return;
    }
    if (b.dataset.a === 'ren') {
      const x = per.extra.find(o => o.id === sh.id); if (!x) return;
      const t = prompt('Название листа', x.title || ''); if (t == null) return;
      const used = new Set(built.filter(o => o.id !== sh.id).map(o => o.title));
      x.title = t.trim() || x.title; if (used.has(x.title)) x.title += ' (2)'; again(); return;
    }
    if (/^x(in|new|set|del)$/.test(b.dataset.a)) {
      const g = gapOf((b.closest('.fexp').querySelector('[data-xg]') || {}).value), key = keyOf(sh), mine = sh.exp || per.exps.find(x => x.at === 'in' && x.after === sh.id);
      if (b.dataset.a === 'xdel') per.exps = per.exps.filter(x => x !== mine);
      else if (b.dataset.a === 'xnew') { const x = { id: Date.now().toString(36), key, after: sh.id, at: 'new', gap: g }; per.exps.push(x); scrollId = 'x:' + x.id; }
      else if (mine) mine.gap = g; else { per.exps.push({ id: Date.now().toString(36), key, after: sh.id, at: 'in', gap: g }); }
      reuse = shotC; again(); return;
    }
    if (b.dataset.a === 'del' && sh.exp) {
      if (!confirm(`Удалить лист «${sh.title}»?`)) return;
      per.exps = per.exps.filter(x => x.id !== sh.exp.id); reuse = shotC; again(); return;
    }
    if (b.dataset.a === 'del' && sh.blank) {
      if (!confirm(`Удалить пустой лист «${sh.title}»?`)) return;
      per.extra = per.extra.filter(o => o.id !== sh.id); again(); return;
    }
    if (b.dataset.a === 'del' && sh.sec && !sh.sec.all) {
      if (!confirm(`Удалить лист «${sh.title}»?`)) return;
      per.secs = per.secs.filter(x => x.id !== sh.sec.id); reuse = shotC; again(); return;
    }
    if (b.dataset.a === 'del') {
      if (!confirm(`Удалить лист «${sh.title}» из чертежа? Вернуть его можно кнопкой «Вернуть» вверху.`)) return;
      per.del = per.del.filter(x => x !== sh.id).concat(sh.id); again();
    } else if (b.dataset.a === 'unrot') { delete per.dir[sh.rot]; again(); }
    else if (b.dataset.a === 'rot') rotateIn(sh);
    else if (b.dataset.a === 'dxf') saveDxf(sh, (x => x && x.matches('.sc-sheet') ? x : x && x.querySelector('.sc-sheet'))(b.closest('.sc-tools').nextElementSibling), b);
  });
  if (scrollTo1 != null) {
    const i = shown.findIndex(sh => sh.rot === scrollTo1); scrollTo1 = null;
    if (i >= 0) keepTop(i, 72);
  }
  // «⬇ DXF»: лист — в DXF. 3D-вид на листе — картинка, поэтому его снимок повторяем с теми же настройками
  // и берём из него контуры деталей (без невидимых линий, в «Прозрачном» — все).
  // Линии 3D-видов листа: mode true — для DXF, 3 — с точками модели, для размеров
  function vecOf(sh, sec, mode) {
    const vec = new Map(), img = sec.querySelector('.sc-view img');
    if (img && sh.rot != null && viewer && viewer.shotIso) {
      const tv = /^tv:(\d+)$/.exec(sh.rot), zx = tv ? tvF(+tv[1]).x || big(sh.kind, zOf(+tv[1])) : sh.sx || {}, s = viewer.shotIso([tv ? '' : sh.rot], 1400, zx.ratio || KIND[sh.kind || 'old'][0], { ...(tv ? tvOpts(+tv[1]) : shotOpts), ...KIND[sh.kind || 'old'][1], ...(zx.tight ? { tight: zx.tight } : {}), vec: mode })[0];
      if (s && s.vec) vec.set(img, s.vec);
    } else if (img && sh.sec) { const s = secShot(viewer, sh.sec.key, sh.sec.S, { ratio: sh.sec.ratio, z: sh.sec.z, m: sh.sec.M, opts: shotOpts, vec: mode }); if (s && s.vec) vec.set(img, s.vec); }
    for (const e of sec.querySelectorAll('img[data-xk]')) { const x = sh.exp || per.exps.find(o => o.id === (e.closest('.secin') || { dataset: {} }).dataset.sid), s = x && xpShot(e.dataset.xk, x.key || '', gapOf(x.gap), mode); if (s && s.vec) vec.set(e, s.vec); }
    for (const e of sec.querySelectorAll('.secin:not(.expin)')) { const x = per.secs.find(o => o.id === e.dataset.sid), s = x && secShot(viewer, x.key || '', x.s, { ratio: 0.8, m: x.m || cfg.sm, opts: shotOpts, vec: mode }); if (s && s.vec) vec.set(e.querySelector('img'), s.vec); }
    return vec;
  }
  async function saveDxf(sh, sec, btn) {
    if (!sec) return;
    const t0 = btn.textContent; btn.disabled = true; btn.textContent = 'Готовлю DXF…';
    try {
      const { sheetToDxf, downloadDxf } = await import('./dxf.js');
      const vec = vecOf(sh, sec, true);
      downloadDxf(`${model.name || 'Сборочный чертёж'} — ${sh.title}`, sheetToDxf(sec, { vec }));
    } catch (e) { console.warn('dxf', e); alert('Не удалось сохранить DXF: ' + (e.message || e)); }
    btn.disabled = false; btn.textContent = t0;
  }
  // «Повернуть в модели»: блок (или ящик) один на вкладке 3D, конструктор крутит его как нужно,
  // «Применить» — направление взгляда запоминается для этого листа (по модели, на этом устройстве).
  function rotateIn(sh) {
    const store = sh.rot, tv = /^tv:(\d+)$/.exec(store), key = tv ? '' : store, grp = groups.get(key), V = viewer;
    const keep = { hid: new Set(V.hidden || []), block: V.block || '', pos: V.camera.position.clone(), tgt: V.controls.target.clone() };
    meta.tab('3d');
    const box = V.bbox.clone().makeEmpty();
    const its = V.items.filter(it => !it.part.buy && it.cat !== 'room' && it.box && (grp ? grp.parts.has(it.part) : !key || (it.part.block || '—') === key));
    its.forEach(it => box.union(it.box));
    const hid = new Set(V.items.filter(it => it.cat === 'room').map(it => it.part));
    if (grp) for (const it of V.items) {
      if (!it.part.buy) { if (!grp.parts.has(it.part)) hid.add(it.part); continue; }
      const c = it.box && !it.box.isEmpty() ? it.box.getCenter(V.camera.position.clone()) : null;   // фурнитура — только своя (внутри габарита)
      if (!c || box.isEmpty() || !box.clone().expandByScalar(40).containsPoint(c)) hid.add(it.part);
    }
    V.hidden = hid; V.block = grp ? '' : key; V.applyVisibility();
    const v = (isDir(per.dir[store]) && per.dir[store]) || (tv && tvOf(+tv[1]).v) || (key && per.view[keyBlock.get(key) || key]) || cfg.view;
    const dir = isDir(v) ? v : v === 'cam' ? 'keep' : V.viewDir(v, grp ? grp.block : key);
    try { V.fit(dir, box.isEmpty() ? undefined : box, false); } catch (e) { console.warn('rotate fit', e); }
    const host = document.querySelector('#tab-3d') || document.body;
    const bar = document.createElement('div'); bar.className = 'rotbar glass';
    bar.innerHTML = `<div><b>Повернуть в модели</b><span>${esc(sh.title)}: поверните мышкой (на телефоне — пальцем) так, как нужно на чертеже.</span></div>
      <button type="button" class="btn grad" data-a="ok">✓ Применить к листу</button><button type="button" class="btn ghost" data-a="no">Отмена</button>`;
    host.appendChild(bar);
    const finish = ok => {
      if (ok) {
        const d = V.camera.position.clone().sub(V.controls.target).normalize();
        per.dir[store] = [d.x, d.y, d.z].map(x => Math.round(x * 1e4) / 1e4);
        save(mkey, per);
      }
      bar.remove(); rot = null;
      V.hidden = keep.hid; V.block = keep.block; V.applyVisibility();
      V.camera.position.copy(keep.pos); V.controls.target.copy(keep.tgt); V.controls.update(); V.render && V.render();
    };
    rot = { cancel: () => finish(false) };
    bar.onclick = e => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      const ok = a.dataset.a === 'ok';
      finish(ok); scrollTo1 = store; meta.tab('assembly');
    };
  }
  const pr = root.querySelector('#asmPrint');
  if (pr) pr.onclick = () => {
    const st = document.createElement('style');
    st.textContent = '@page { size: A4 landscape; margin: 7mm; }';
    document.head.appendChild(st);
    try { print(); } finally { st.remove(); }
  };
  // правки титульного (у него нет заголовка в шапке) хранятся под «лист 1» — куда бы его ни переставили
  { const t = root.querySelector('.sc-sheet.sc-title'); if (t && !t.querySelector('.sc-head h1')) t.dataset.ak = 'лист 1'; }
  // Редактор пометок поверх листов (текст, картинки, выноски, цвета). Изолирован: ошибка не ломает чертёж.
  try {
    const akey = 'bqr-asm-ann:' + (model.name || '');
    initAnnotations(root, { get: () => load(akey), set: v => save(akey, v), vec: el => { const sh = shown[sheetEls.indexOf(el)]; return sh && vecOf(sh, el, 3); }, redraw: () => again(), editing: annOn }); annOn = false;
  } catch (e) { console.warn('annotate', e); }
  try { initSheetZoom(root, root.querySelector('.sc')); } catch (e) { console.warn('zoom', e); }
  try { declutterSheets(root); } catch (e) { console.warn('declutter', e); }
  try { initSheetNav(root.querySelector('.sc'), { move: moveSheet }); } catch (e) { console.warn('nav', e); }
  if (scrollId != null) {
    const i = shown.findIndex(sh => sh.id === scrollId); scrollId = null;
    if (i >= 0) keepTop(i, 72);
  }
}
