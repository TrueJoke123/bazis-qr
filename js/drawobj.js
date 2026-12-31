// «Чертёж»: то, что человек ставит на лист сам, — замеры, выноски, штриховки, текст, — и таблицы: списки, описание цветов, логотип.
// Объекты лежат в p.obj: { id, v — вид, k: dim | call | hat | txt, … }. Точки — в мм изделия от начала вида (org снимка), сдвиги — в мм листа.
import { edgesOf, matColor } from './model.js';
import { hwTotals, hwPlaced } from './hwset.js';
import { logoHtml } from './sheets.js';

const n2 = v => +v.toFixed(2), esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, d = 0) => v.toFixed(d).replace('.', ','), hex = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '';
export const DIMS = [['len', 'По двум точкам'], ['hor', 'По горизонтали'], ['ver', 'По вертикали'], ['ang', 'Угол (сторона, вершина, сторона)'], ['rad', 'Радиус (три точки на дуге)'], ['dia', 'Диаметр (три точки на окружности)'], ['area', 'Площадь (два угла)']];
export const NPTS = { len: 2, hor: 2, ver: 2, ang: 3, rad: 3, dia: 3, area: 2 };
export const HATS = [['d45', 'Наклонная'], ['d135', 'Наклонная обратная'], ['x', 'Косая клетка'], ['hor', 'Горизонтальная'], ['ver', 'Вертикальная'], ['grid', 'Клетка'], ['dot', 'Точки'], ['brick', 'Кирпич'], ['wood', 'Дерево'], ['ins', 'Утеплитель'], ['glass', 'Стекло'], ['fill', 'Сплошная заливка']];

// Рисунок штриховки: st — шаг, мм листа
export function hatPat(id, h, c, st) {
  const s = Math.min(20, Math.max(0.8, st || 2.5)), P = (w, q, d, a = 0, x = '') => `<pattern id="${id}" width="${n2(w)}" height="${n2(q)}" patternUnits="userSpaceOnUse"${a ? ` patternTransform="rotate(${a})"` : ''}><path d="${d}" fill="none" style="stroke:${c};stroke-width:.18px"${x}/></pattern>`, H = `M0 ${n2(s / 2)}H${n2(s)}`, V = `M${n2(s / 2)} 0V${n2(s)}`;
  switch (h) {
    case 'd135': return P(s, s, H, 45); case 'x': return P(s, s, H + V, 45); case 'hor': return P(s, s, H); case 'ver': return P(s, s, V); case 'grid': return P(s, s, H + V);
    case 'dot': return `<pattern id="${id}" width="${n2(s)}" height="${n2(s)}" patternUnits="userSpaceOnUse"><circle cx="${n2(s / 2)}" cy="${n2(s / 2)}" r=".28" style="fill:${c};stroke:none"/></pattern>`;
    case 'brick': return P(s * 2, s * 2, `M0 .1H${n2(2 * s)}M0 ${n2(s)}H${n2(2 * s)}M${n2(s / 2)} 0V${n2(s)}M${n2(s * 1.5)} ${n2(s)}V${n2(2 * s)}`);
    case 'wood': return P(s * 6, s * 2, `M0 ${n2(s * 0.5)}q${n2(s * 1.5)} ${n2(-s * 0.5)} ${n2(s * 3)} 0t${n2(s * 3)} 0M0 ${n2(s * 1.5)}q${n2(s * 1.5)} ${n2(s * 0.5)} ${n2(s * 3)} 0t${n2(s * 3)} 0`);
    case 'ins': return P(s * 2, s * 2, `M0 ${n2(s * 2)}L${n2(s)} 0L${n2(s * 2)} ${n2(s * 2)}`);
    case 'glass': return P(s * 4, s * 4, `M${n2(s)} ${n2(s * 2.4)}l${n2(s * 1.4)} ${n2(-s * 1.4)}M${n2(s * 1.5)} ${n2(s * 2.8)}l${n2(s * 1.8)} ${n2(-s * 1.8)}M${n2(s * 2.3)} ${n2(s * 2.9)}l${n2(s * 1.2)} ${n2(-s * 1.2)}`);
    default: return P(s, s, H, -45);
  }
}

// Окружность по трём точкам
export function circle3(a, b, c) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-3) return null; const q = p => p[0] * p[0] + p[1] * p[1];
  const x = (q(a) * (b[1] - c[1]) + q(b) * (c[1] - a[1]) + q(c) * (a[1] - b[1])) / d, y = (q(a) * (c[0] - b[0]) + q(b) * (a[0] - c[0]) + q(c) * (b[0] - a[0])) / d; return { c: [x, y], r: Math.hypot(a[0] - x, a[1] - y) };
}
// Значение замера. s — снимок вида (на 3D-виде длина считается вдоль ближайшей оси изделия), real — у вида есть настоящий размер
export function dimValue(o, s, iso, real = true) {
  if (o.txt) return o.txt; if (!real) return '?'; const [a, b, c] = o.p, dx = b[0] - a[0], dy = b[1] - a[1];
  if (o.t === 'hor') return num(Math.abs(dx)); if (o.t === 'ver') return num(Math.abs(dy));
  if (o.t === 'area') return num(Math.abs(dx * dy) / 1e6, 2) + ' м²';
  if (o.t === 'ang') { let q = Math.abs(Math.atan2(a[1] - b[1], a[0] - b[0]) - Math.atan2(c[1] - b[1], c[0] - b[0])) * 180 / Math.PI; if (q > 180) q = 360 - q; return num(q, Math.abs(q - Math.round(q)) > 0.05 ? 1 : 0) + '°'; }
  if (o.t === 'rad' || o.t === 'dia') { const k = circle3(a, b, c); return !k ? '?' : o.t === 'rad' ? 'R' + num(k.r) : 'Ø' + num(k.r * 2); }
  const L = Math.hypot(dx, dy); if (!iso || !s || !s.ax) return num(L);
  let best = null; for (const [x, y] of s.ax) { const l = Math.hypot(x, y); if (l < 0.05 || L < 1) continue; const q = Math.abs(dx * y - dy * x) / (l * L); if (!best || q < best[0]) best = [q, L / l]; }
  return best && best[0] < 0.06 ? num(best[1]) : '≈' + num(L);
}

const mark = (x, y, ux, uy, fs, e) => {                      // конец размерной линии: (ux, uy) — внутрь размера
  if (e === 'none') return ''; if (e === 'dot') { const r = fs * 0.17; return `<path class="dk f" d="M${n2(x - r)} ${n2(y)}a${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0Z"/>`; }
  if (e === 'arrow') { const L = fs * 0.85, w = L * 0.2, X = x + ux * L, Y = y + uy * L; return `<path class="dk f" d="M${n2(x)} ${n2(y)}L${n2(X - uy * w)} ${n2(Y + ux * w)}L${n2(X + uy * w)} ${n2(Y - ux * w)}Z"/>`; }
  const t = fs * 0.32, c = Math.SQRT1_2, vx = (ux - uy) * c * t * 1.4, vy = (ux + uy) * c * t * 1.4; return `<path class="dk" d="M${n2(x - vx)} ${n2(y - vy)}L${n2(x + vx)} ${n2(y + vy)}"/>`;
};
const label = (x, y, a, t, fs) => { while (a > 90.01) a -= 180; while (a <= -90.01) a += 180; return `<text transform="translate(${n2(x)} ${n2(y)}) rotate(${n2(a)})" y="-0.8" font-size="${n2(fs)}">${esc(t)}</text>`; };
const wide = (t, fs) => t.length * fs * 0.56;

// Объект на виде. fr: { z — мм листа в мм изделия, o — начало вида, s — снимок, iso, real }, fs — кегль, C — настройки листа
export function objSvg(o, fr, fs0, C, sel) {
  const P = q => [(q[0] - fr.o[0]) * fr.z, (q[1] - fr.o[1]) * fr.z], fs = fs0 * (o.s || 1), c = hex(o.c), st = c ? ` style="--c-dim:${c};--c-call:${c}"` : '', e = C.dend || 'tick'; let r = '';
  if (o.k === 'hat') {
    const l = (o.poly || [[o.r[0], o.r[1]], [o.r[2], o.r[1]], [o.r[2], o.r[3]], [o.r[0], o.r[3]]]).map(P), d = 'M' + l.map(q => `${n2(q[0])} ${n2(q[1])}`).join('L') + 'Z', id = 'dwh' + o.id, col = c || '#111111';
    r = (o.h === 'fill' ? '' : hatPat(id, o.h, col, o.st)) + `<path class="dw-hat" d="${d}" style="fill:${o.h === 'fill' ? col : `url(#${id})`};${o.h === 'fill' ? 'fill-opacity:.45;' : ''}stroke:${o.nb ? 'none' : col}"/>`;
  } else if (o.k === 'call') {
    const [x, y] = P(o.a), X = x + o.d[0], Y = y + o.d[1], sd = o.d[0] < 0 ? -1 : 1, l = String(o.t || '').split('\n').slice(0, 6), w = Math.max(6, ...l.map(t => wide(t, fs))) * sd, L = Math.hypot(...o.d) || 1;
    r = `<path class="ln" d="M${n2(x)} ${n2(y)}L${n2(X)} ${n2(Y)}H${n2(X + w)}"/>${o.e === 'arrow' ? mark(x, y, o.d[0] / L, o.d[1] / L, fs, 'arrow').replace('dk f', 'fl') : `<circle data-end="1" cx="${n2(x)}" cy="${n2(y)}" r="${n2(fs * 0.16)}"/>`}` + l.map((t, i) => `<text x="${n2(X + w / 2)}" y="${n2(i ? Y + fs * (0.95 + (i - 1) * 1.1) : Y - fs * 0.25)}" font-size="${n2(fs)}">${esc(t)}</text>`).join('') + `<path class="ohit" d="M${n2(x)} ${n2(y)}L${n2(X)} ${n2(Y)}H${n2(X + w)}"/>`;
  } else if (o.k === 'dim') {
    const t = dimValue(o, fr.s, fr.iso, fr.real), pt = o.p.map(P), f = o.off || 0;
    if (o.t === 'area') { const [a, b] = pt, x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]); r = `<rect class="dl d" x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}"/><text x="${n2(x + w / 2)}" y="${n2(y + h / 2 + fs * 0.3)}" font-size="${n2(fs)}">${t}</text><rect class="ohit" x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}"/>`; }
    else if (o.t === 'ang') {
      const [a, v, b] = pt, A = Math.atan2(a[1] - v[1], a[0] - v[0]); let D = Math.atan2(b[1] - v[1], b[0] - v[0]) - A; while (D > Math.PI) D -= 2 * Math.PI; while (D < -Math.PI) D += 2 * Math.PI;
      const R = Math.max(5, f || Math.min(25, 0.7 * Math.min(Math.hypot(a[0] - v[0], a[1] - v[1]), Math.hypot(b[0] - v[0], b[1] - v[1])))), at = (q, k = R) => [v[0] + Math.cos(q) * k, v[1] + Math.sin(q) * k], p0 = at(A), p1 = at(A + D), m = at(A + D / 2, R + fs * 0.9), s = Math.sign(D) || 1, arc = `M${n2(p0[0])} ${n2(p0[1])}A${n2(R)} ${n2(R)} 0 0 ${D > 0 ? 1 : 0} ${n2(p1[0])} ${n2(p1[1])}`, ray = (q, w) => { const z = at(q, Math.max(R + 1.5, Math.hypot(w[0] - v[0], w[1] - v[1]))); return `M${n2(v[0])} ${n2(v[1])}L${n2(z[0])} ${n2(z[1])}`; };
      r = `<path class="dl" d="${ray(A, a)}${ray(A + D, b)}${arc}"/>${mark(...p0, -Math.sin(A) * s, Math.cos(A) * s, fs, 'arrow')}${mark(...p1, Math.sin(A + D) * s, -Math.cos(A + D) * s, fs, 'arrow')}<text x="${n2(m[0])}" y="${n2(m[1] + fs * 0.3)}" font-size="${n2(fs)}">${t}</text><path class="ohit" d="${arc}"/>`;
    } else if (o.t === 'rad' || o.t === 'dia') {
      const k = circle3(...o.p); if (!k) return ''; const cc = P(k.c), R = k.r * fr.z, q = o.ang ?? Math.atan2(pt[1][1] - cc[1], pt[1][0] - cc[0]), u = [Math.cos(q), Math.sin(q)], a = [cc[0] + u[0] * R, cc[1] + u[1] * R], b = o.t === 'dia' ? [cc[0] - u[0] * R, cc[1] - u[1] * R] : [cc[0] + u[0] * Math.max(0, R - 40), cc[1] + u[1] * Math.max(0, R - 40)], d = `M${n2(b[0])} ${n2(b[1])}L${n2(a[0])} ${n2(a[1])}`;
      r = `<path class="dl" d="${d}"/>${mark(...a, -u[0], -u[1], fs, 'arrow')}${o.t === 'dia' ? mark(...b, u[0], u[1], fs, 'arrow') : ''}${label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, q * 180 / Math.PI, t, fs)}<path class="ohit" d="${d}"/>`;
    } else {
      const [a, b] = pt; let A, B, n;                           // n — куда отодвинута размерная линия
      if (o.t === 'hor') { n = [0, 1]; const y = a[1] + f; A = [a[0], y]; B = [b[0], y]; } else if (o.t === 'ver') { n = [1, 0]; const x = a[0] + f; A = [x, a[1]]; B = [x, b[1]]; }
      else { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; A = [a[0] + n[0] * f, a[1] + n[1] * f]; B = [b[0] + n[0] * f, b[1] + n[1] * f]; }
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], ext = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 0.6) return ''; const w = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; return `M${n2(p[0] + w[0] * 0.6)} ${n2(p[1] + w[1] * 0.6)}L${n2(q[0] + w[0])} ${n2(q[1] + w[1])}`; }, d = `M${n2(A[0])} ${n2(A[1])}L${n2(B[0])} ${n2(B[1])}`;
      r = `<path class="dl" d="${d}${ext(a, A)}${ext(b, B)}"/>${mark(...A, ...u, fs, e)}${mark(...B, -u[0], -u[1], fs, e)}${label((A[0] + B[0]) / 2, (A[1] + B[1]) / 2, Math.atan2(u[1], u[0]) * 180 / Math.PI, t, fs)}<path class="ohit" d="${d}"/>`;
    }
  }
  return `<g class="dw-o ${o.k === 'call' ? 'co u' : o.k}${sel ? ' on' : ''}" data-o="${o.id}"${st}>${r}</g>`;
}
export const txtHtml = (o, F, sel) => `<div class="dw-tx${sel ? ' on' : ''}" data-o="${o.id}" style="left:${n2(o.x)}mm;top:${n2(o.y)}mm;font-size:${n2(4 * F * (o.s || 1))}mm${hex(o.c) ? `;color:${o.c}` : ''}${o.b ? ';font-weight:700' : ''}">${esc(o.t || 'Текст').replace(/\n/g, '<br>')}</div>`;

// ---------- таблицы
const cache = new WeakMap(), partsOf = (model, b) => (model.own || []).filter(p => !b || p.block === b);
export function matRows(model, b) {
  const m = new Map(), e = new Map();
  for (const p of partsOf(model, b)) {
    const o = m.get(p.mat) || { n: p.mat || 'Без материала', q: 0, a: 0 }; o.q++; let s = p.L * p.W; if (p.outer && p.outer.length > 2) { s = 0; for (let i = 0, j = p.outer.length - 1; i < p.outer.length; j = i++) s += p.outer[j][0] * p.outer[i][1] - p.outer[i][0] * p.outer[j][1]; s = Math.abs(s) / 2; } o.a += Math.abs(s) / 1e6; m.set(p.mat, o);
    for (const q of edgesOf(p)) { const k = q.mat + (q.t ? ' ' + String(+(+q.t).toFixed(1)).replace('.', ',') + ' мм' : ''); e.set(k, (e.get(k) || 0) + q.len / 1000); }
  }
  return { sheet: [...m.values()].sort((a, c) => c.a - a.a), edge: [...e].sort((a, c) => c[1] - a[1]) };
}
export function hwRows(model, b) {
  if (!b) return [...hwTotals(model, 'b'), ...hwTotals(model, 'f')].map(o => [o.name, o.q]);
  const m = new Map(); for (const u of hwPlaced(model)) if (u.block === b) m.set(u.name, (m.get(u.name) || 0) + (u.q || 1)); return [...m].sort((a, c) => a[0].localeCompare(c[0], 'ru'));
}
const swatch = (c, op) => `<svg class="dw-sw" viewBox="0 0 8 4"><rect x=".15" y=".15" width="7.7" height="3.7" style="fill:${c};stroke:#111;stroke-width:.2px${op ? ';fill-opacity:' + op : ''}"/></svg>`;
let swi = 0;
// Описание цветов и штриховок: материалы, что видны на листе, штриховки и подсветка — собирается само
export function legRows(model, p, C, parts) {
  const m = new Map(), r = []; for (const q of parts) { const i = (model.mats || {})[q.mat]; if (!m.has(q.mat)) m.set(q.mat, (i && i.c) || q.col || matColor(q.mat)); }
  for (const [n, c] of m) r.push([swatch(c), n || 'Без материала']);
  const seen = new Set(); for (const o of p.obj) if (o.k === 'hat') { const n = o.n || (HATS.find(h => h[0] === o.h) || HATS[0])[1], k = [o.h, o.c, n].join(); if (seen.has(k)) continue; seen.add(k); const c = hex(o.c) || '#111111', id = 'dwl' + (++swi); r.push([o.h === 'fill' ? swatch(c, 0.45) : `<svg class="dw-sw" viewBox="0 0 8 4">${hatPat(id, o.h, c, Math.min(1.4, o.st || 2.5))}<rect x=".15" y=".15" width="7.7" height="3.7" style="fill:url(#${id});stroke:#111;stroke-width:.2px"/></svg>`, n]); }
  const h = new Map(); for (const [n, c] of Object.entries(p.hl)) { h.has(c) || h.set(c, []); h.get(c).push(+n); }
  for (const [c, l] of h) { const nm = p.hn[c] || [...new Set(l.map(n => (model.own.find(q => +q.n === n) || {}).name).filter(Boolean))].slice(0, 3).join(', '); r.push([swatch(c), nm || 'Подсвечено']); }
  return r;
}
// Таблица на листе: ширина задана, высота считается по строкам. Возвращает { w, h, html(w) }
export function table(model, x, p, C, F0) {
  const w0 = (x.k === 'leg' ? 62 : 95) * F0, S = []; let title = '';
  if (x.k === 'hw') { title = 'Фурнитура'; S.push({ h: ['Наименование', 'Кол-во'], r: hwRows(model, x.b).map(([n, q]) => [n, q + ' шт.']) }); }
  else if (x.k === 'mat') { title = 'Материалы'; const m = matRows(model, x.b); S.push({ h: ['Листовой материал', 'Деталей', 'Площадь'], r: m.sheet.map(o => [o.n, o.q, num(o.a, 2) + ' м²']) }); if (m.edge.length) S.push({ h: ['Кромка', '', 'Длина'], r: m.edge.map(([n, q]) => [n, '', num(q, 1) + ' м']) }); }
  else { title = 'Обозначения'; S.push({ leg: true, r: legRows(model, p, C, x.parts || partsOf(model, p.what)) }); }
  const cap = x.k === 'leg' ? 24 : x.k === 'hw' ? 44 : 33, rows = S.flatMap(s => [...(s.h ? [{ hd: 1, c: s.h, n: 1 }] : []), ...s.r.map(c => ({ c, leg: s.leg, n: Math.max(1, Math.ceil(String(c[s.leg ? 1 : 0]).length / cap)) }))]), hOf = l => l.reduce((a, q) => a + (q.n * 3.3 + 1.5), 0);
  if (!rows.some(q => !q.hd)) rows.push({ c: ['Нет данных', '', ''], n: 1 });
  let cols = 1; while (hOf(rows) / cols > 150 && cols < 4) cols++;
  const parts = []; if (cols > 1) { const lim = hOf(rows) / cols; let c = [], a = 0; const hd = rows[0].hd ? rows[0] : null; for (const q of rows) { if (a >= lim && parts.length < cols - 1) { parts.push(c); c = hd && !q.hd ? [hd] : []; a = 0; } c.push(q); a += q.n * 3.3 + 1.5; } parts.push(c); } else parts.push(rows);
  const W0 = w0 * parts.length, H0 = (Math.max(...parts.map(hOf)) + 6) * F0, nm = p.cap[x.id] || title + (x.b ? ' · ' + x.b : '');
  const tr = q => { const h = `style="height:${n2(q.n * 3.3 + 1.5)}em"`; return q.leg ? `<div class="r l" ${h}>${q.c[0]}<span>${esc(q.c[1])}</span></div>` : `<div class="r${q.hd ? ' hd' : ''} k${x.k === 'mat' ? 3 : 2}" ${h}>${q.c.slice(0, x.k === 'mat' ? 3 : 2).map(t => `<span>${esc(t)}</span>`).join('')}</div>`; };
  return { w: W0, h: H0, html: w => `<div class="dw-tb ${x.k}" style="font-size:${n2(F0 * w / W0)}mm"><b>${esc(nm)}</b><div class="cs">${parts.map(l => `<div>${l.map(tr).join('')}</div>`).join('')}</div></div>` };
}
export const logoBox = (logo, date, w) => `<div class="dw-lg" style="font-size:${n2(w / 48)}mm">${logoHtml(logo)}<span>Дата создания: ${esc(date)}</span></div>`;

// Съёмные полки: по названию или по полкодержателям под полкой; отметка вручную важнее
export function removable(viewer, model, hwu, own) {
  let auto = cache.get(model); if (!auto) {
    auto = new Set(); const pins = (hwu || []).filter(u => u.p && /полк[оа]?\s*-?держ/i.test(u.name));
    for (const it of viewer.items) { const q = it.part; if (q.buy || !it.box) continue; if (/съ[её]мн|вставн.*полк|полк.*вставн/i.test(q.name || '')) { auto.add(q.n); continue; } if (!/полк/i.test(q.name || '')) continue; const b = it.box; if (pins.filter(u => u.p[0] > b.min.x - 25 && u.p[0] < b.max.x + 25 && u.p[1] > b.min.y - 25 && u.p[1] < b.max.y + 25 && u.p[2] > b.min.z - 25 && u.p[2] < b.max.z + 25).length > 1) auto.add(q.n); }
    cache.set(model, auto);
  }
  return q => own && own[q.n] != null ? !!own[q.n] : auto.has(q.n);
}
