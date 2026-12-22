// «Замеры помещения» (?room=1): план по стенам, проёмы и точки, развёртки стен, печать, DXF.
// Замер — руками (длина + направление, удобно с рулеткой у стены) или из DXF Leica DISTO (dxfread.js).
// Хранение — localStorage этого браузера; перенести на другое устройство можно файлом DXF или «Файл замера».
// Точки плана: мм, Y вниз (как на экране), обход по часовой — тогда развёртка стены слева направо = вид изнутри.
import { esc } from './model.js';
import { logoHtml } from './sheets.js';
import { parseDxf, flat, findLoops, area } from './dxfread.js';

const KEY = 'bqr-rooms';
const OPS = { win: ['Окно', 1400, 1400, 850], door: ['Дверь', 900, 2050, 0], gap: ['Проём', 900, 2100, 0] };
const MARKS = { sock: ['Розетка', '⏚'], sw: ['Выключатель', '⏻'], water: ['Вода', 'В'], sewer: ['Канализация', 'К'], gas: ['Газ', 'Г'], vent: ['Вытяжка', 'Вк'], light: ['Вывод света', '✳'], pipe: ['Труба / стояк', 'Т'], other: ['Точка', '•'] };
const mm = v => String(Math.round(v));
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const numv = (v, d = 0) => { const n = parseFloat(String(v).replace(/[\s\u00a0]/g, '').replace(',', '.')); return isFinite(n) ? n : d; };
const date = t => new Date(t).toLocaleDateString('ru-RU');
const fresh = (name, pts, extra = {}) => ({ id: uid(), name, addr: '', note: '', h: 2700, pts, closed: true, ops: [], marks: [], bg: [], bgt: [], at: Date.now(), ...extra });
const blankRect = (w = 4000, d = 3000) => [[0, 0], [w, 0], [w, d], [0, d]];

export function wallsOf(r) {
  const n = r.pts.length, m = r.closed ? n : n - 1, out = [];
  for (let i = 0; i < m; i++) { const a = r.pts[i], b = r.pts[(i + 1) % n], L = len(a, b) || 1; out.push({ i, a, b, L, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] }); }
  return out;
}
// Внутренний угол в точке i, градусы
export function angleAt(r, i) {
  const n = r.pts.length; if (!r.closed && (i === 0 || i === n - 1)) return null;
  const p = r.pts[(i + n - 1) % n], c = r.pts[i], q = r.pts[(i + 1) % n];
  let a = (Math.atan2(p[1] - c[1], p[0] - c[0]) - Math.atan2(q[1] - c[1], q[0] - c[0])) * 180 / Math.PI;
  a = ((a % 360) + 360) % 360; return a;
}
// Новая длина стены: дальше по обходу всё сдвигается, пока не встретится параллельная стена — она и примет разницу
export function setLength(r, i, L) {
  const W = wallsOf(r), w = W[i], n = r.pts.length; if (!w || !(L > 0)) return;
  const dx = w.u[0] * (L - w.L), dy = w.u[1] * (L - w.L);
  const at0 = i + 1 >= n;           // последняя стена упирается в начало — двигаем её начало назад
  if (at0) { for (let j = i; j > 0; j--) { r.pts[j] = [r.pts[j][0] - dx, r.pts[j][1] - dy]; const q = W[j - 1]; if (Math.abs(q.u[0] * w.u[1] - q.u[1] * w.u[0]) < 0.05) break; } return; }
  for (let j = i + 1; j < n; j++) { r.pts[j] = [r.pts[j][0] + dx, r.pts[j][1] + dy]; const q = W[j]; if (q && Math.abs(q.u[0] * w.u[1] - q.u[1] * w.u[0]) < 0.05) break; }
}
// Новый угол в начале стены i: поворачиваем всё, что дальше
export function setAngle(r, i, deg) {
  const old = angleAt(r, i); if (old == null || !(deg > 5 && deg < 355)) return;
  const d = (old - deg) * Math.PI / 180, c = Math.cos(d), s = Math.sin(d), [x0, y0] = r.pts[i];
  for (let j = i + 1; j < r.pts.length; j++) { const x = r.pts[j][0] - x0, y = r.pts[j][1] - y0; r.pts[j] = [x0 + x * c - y * s, y0 + x * s + y * c]; }
}
const normalize = r => { if (r.closed && area(r.pts) < 0) { const n = r.pts.length; r.pts.reverse(); const f = i => ((n - 2 - i) % n + n) % n; for (const o of [...r.ops, ...r.marks]) { const w = f(o.w); const L = wallsOf(r)[w].L; o.w = w; o.x = L - o.x - (o.b || 0); } } return r; };

// ---------------------------------------------------------------- чертежи
const box = p => { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of p) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; return a; };
function dimLine(a, b, n, off, fs, txt, cls = '') {   // размер вдоль a→b, отнесённый на off по нормали n
  const A = [a[0] + n[0] * off, a[1] + n[1] * off], B = [b[0] + n[0] * off, b[1] + n[1] * off], L = len(A, B); if (L < 1) return '';
  let g = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI; if (g > 90.01 || g <= -89.99) g += 180;
  const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], t = fs * 0.35;
  const tick = p => `M${p[0] - (u[0] + n[0]) * t} ${p[1] - (u[1] + n[1]) * t}L${p[0] + (u[0] + n[0]) * t} ${p[1] + (u[1] + n[1]) * t}`;
  const ext = p => `M${p[0]} ${p[1]}L${p[0] + n[0] * (off + t)} ${p[1] + n[1] * (off + t)}`;
  const f = Math.min(fs, L / Math.max(2, txt.length) * 1.7);
  return `<g class="rm-dim ${cls}"><path d="${ext(a)}${ext(b)}M${A}L${B}"/><path class="tk" d="${tick(A)}${tick(B)}"/><text transform="translate(${m[0]} ${m[1]}) rotate(${g})" y="${-fs * 0.25}" font-size="${f}">${txt}</text></g>`;
}
export function planSvg(r, { sel = -1, edit = false, draft = null } = {}) {
  const P = r.pts.length ? r.pts : [[0, 0]], all = [...P, ...r.bg.flatMap(s => [s.slice(0, 2), s.slice(2, 4)])];
  let [x0, y0, x1, y1] = box(all); const S = Math.max(x1 - x0, (y1 - y0) * 1.5, 1500), fs = S * 0.026, m = fs * 6.4, T = Math.min(150, S * 0.02);
  x0 -= m; y0 -= m; x1 += m; y1 += m;
  let s = `<svg class="rm-svg${edit ? ' ed' : ''}" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" preserveAspectRatio="xMidYMid meet" data-fs="${fs}">`;
  s += r.bg.map(q => `<line class="rm-bg" x1="${q[0]}" y1="${q[1]}" x2="${q[2]}" y2="${q[3]}"><title>${mm(Math.hypot(q[2] - q[0], q[3] - q[1]))} мм</title></line>`).join('');
  s += r.bgt.map(t => `<text class="rm-bgt" x="${t[0]}" y="${t[1]}" font-size="${fs * 0.7}">${esc(t[2])}</text>`).join('');
  if (r.closed && P.length > 2) s += `<polygon class="rm-floor" points="${P.map(p => p.join()).join(' ')}"/>`;
  const W = wallsOf(r);
  for (const w of W) {
    const n = [w.u[1], -w.u[0]], at = x => [w.a[0] + w.u[0] * x, w.a[1] + w.u[1] * x], o = (p, d) => [p[0] + n[0] * d, p[1] + n[1] * d];
    const mt = i => { const a = angleAt(r, i % r.pts.length); return a == null ? 0 : Math.max(-3 * T, Math.min(3 * T, T * Math.tan((180 - a) * Math.PI / 360))); }, e0 = mt(w.i), e1 = mt(w.i + 1);   // стык стен «на ус»
    s += `<path class="rm-wall${w.i === sel ? ' on' : ''}" data-w="${w.i}" d="M${w.a}L${w.b}L${o([w.b[0] + w.u[0] * e1 , w.b[1] + w.u[1] * e1 ], T)}L${o([w.a[0] - w.u[0] * e0 , w.a[1] - w.u[1] * e0 ], T)}Z"/>`;
    const ops = r.ops.filter(q => q.w === w.i).sort((a, b) => a.x - b.x);
    for (const q of ops) {
      const a = at(q.x), b = at(q.x + q.b); s += `<path class="rm-open" d="M${a}L${b}L${o(b, T)}L${o(a, T)}Z"/>`;
      if (q.t === 'win') s += `<path class="rm-win" d="M${o(a, T / 2)}L${o(b, T / 2)}"/>`;
      if (q.t === 'door') { const c = o(a, -q.b); s += `<path class="rm-door" d="M${a}L${c}A${q.b} ${q.b} 0 0 1 ${b}"/>`; }
    }
    const mk = r.marks.filter(q => q.w === w.i);
    for (const q of mk) { const p = o(at(q.x), -fs * 0.9); s += `<g class="rm-mk"><path d="M${at(q.x)}L${p}"/><circle cx="${p[0]}" cy="${p[1]}" r="${fs * 0.62}"/><text x="${p[0]}" y="${p[1] + fs * 0.25}" font-size="${fs * 0.7}">${(MARKS[q.t] || MARKS.other)[1]}</text><title>${esc(q.s || (MARKS[q.t] || MARKS.other)[0])}</title></g>`; }
    if (ops.length) {      // цепочка: простенки и проёмы
      const xs = [0, ...ops.flatMap(q => [q.x, q.x + q.b]), w.L].map(x => Math.max(0, Math.min(w.L, x)));
      for (let i = 0; i + 1 < xs.length; i++) if (xs[i + 1] - xs[i] > 5) s += dimLine(at(xs[i]), at(xs[i + 1]), n, T + fs * 1.5, fs * 0.8, mm(xs[i + 1] - xs[i]));
    }
    s += dimLine(w.a, w.b, n, T + fs * (ops.length ? 3.4 : 1.7), fs, mm(w.L), 'big');
    const dr = ops.find(q => q.t === 'door' && q.x < w.L / 2 + fs && q.x + q.b > w.L / 2 - fs), cx = !dr ? w.L / 2 : dr.x > w.L - dr.x - dr.b ? dr.x / 2 : (dr.x + dr.b + w.L) / 2;
    const c = o(at(cx), -fs * (mk.some(q => Math.abs(q.x - cx) < fs * 2) ? 2.6 : 1.4)); s += `<g class="rm-no"><circle cx="${c[0]}" cy="${c[1]}" r="${fs * 0.75}"/><text x="${c[0]}" y="${c[1] + fs * 0.32}" font-size="${fs * 0.9}">${w.i + 1}</text></g>`;
  }
  r.pts.forEach((p, i) => {
    const a = angleAt(r, i); if (a != null && Math.abs(a - 90) > 0.3 && Math.abs(a - 270) > 0.3) { const w = W[i], q = W[(i + W.length - 1) % W.length], v = [w.u[0] - q.u[0], w.u[1] - q.u[1]], l = Math.hypot(...v) || 1, k = a > 180 ? -1 : 1; s += `<text class="rm-ang" x="${p[0] + v[0] / l * fs * 2.4 * k}" y="${p[1] + v[1] / l * fs * 2.4 * k + fs * 0.3}" font-size="${fs * 0.8}">${a.toFixed(1).replace('.', ',')}°</text>`; }
    if (edit) s += `<circle class="rm-pt" data-p="${i}" cx="${p[0]}" cy="${p[1]}" r="${fs * 0.55}"/>`;
  });
  if (r.closed && P.length === 4 && !edit) s += `<path class="rm-diag" d="M${P[0]}L${P[2]}M${P[1]}L${P[3]}"/>` + [[0, 2, 0.3], [1, 3, 0.3]].map(([a, b, k]) => { const q = [P[a][0] + (P[b][0] - P[a][0]) * k, P[a][1] + (P[b][1] - P[a][1]) * k]; let g = Math.atan2(P[b][1] - P[a][1], P[b][0] - P[a][0]) * 180 / Math.PI; if (g > 90 || g < -90) g += 180; return `<text class="rm-ang" transform="translate(${q}) rotate(${g})" y="${-fs * 0.3}" font-size="${fs * 0.75}">${mm(len(P[a], P[b]))}</text>`; }).join('');
  return s + '</svg>';
}
function wallSvg(r, w) {      // развёртка: вид на стену из комнаты
  const L = w.L, H = r.h, S = Math.max(L, H * 1.7), fs = S * 0.038, ops = r.ops.filter(q => q.w === w.i).sort((a, b) => a.x - b.x), mk = r.marks.filter(q => q.w === w.i).sort((a, b) => a.x - b.x), Y = z => H - z;
  let s = `<svg class="rm-svg" viewBox="${-fs * 5} ${-fs} ${L + fs * 10} ${H + fs * (6.6 + (ops.length ? 0 : -2) + (mk.length ? 2 : 0))}"><rect class="rm-face" x="0" y="0" width="${L}" height="${H}"/>`;
  for (const q of ops) {
    s += `<rect class="rm-op ${q.t}" x="${q.x}" y="${Y(q.z + q.h)}" width="${q.b}" height="${q.h}"/><text class="rm-ot" x="${q.x + q.b / 2}" y="${Y(q.z + q.h / 2) - fs * 0.3}" font-size="${Math.min(fs, q.b / 6)}">${(OPS[q.t] || OPS.gap)[0]}</text><text class="rm-ot" x="${q.x + q.b / 2}" y="${Y(q.z + q.h / 2) + fs}" font-size="${Math.min(fs, q.b / 6)}">${mm(q.b)}×${mm(q.h)}</text>`;
    if (q.z > 0) s += dimLine([q.x + q.b * 0.15, H], [q.x + q.b * 0.15, Y(q.z)], [-1, 0], 0, fs * 0.85, mm(q.z));
  }
  let y = H; const row = (xs, k, cls) => { let t = ''; for (let i = 0; i + 1 < xs.length; i++) if (xs[i + 1] - xs[i] > 5) t += dimLine([xs[i], H], [xs[i + 1], H], [0, 1], k, fs * (cls ? 1 : 0.85), mm(xs[i + 1] - xs[i]), cls); return t; };
  let k = fs * 1.8;
  if (mk.length) { s += row([0, ...mk.map(q => q.x)], k); k += fs * 1.9; }
  if (ops.length) { s += row([0, ...ops.flatMap(q => [q.x, q.x + q.b]), L].map(x => Math.max(0, Math.min(L, x))), k); k += fs * 1.9; }
  s += row([0, L], k, 'big') + dimLine([0, H], [0, 0], [-1, 0], fs * 2, fs, mm(H), 'big');
  const top = ops.filter(q => q.t !== 'win' || q.z + q.h < H - 5); if (top.length) { const q = top[top.length - 1]; s += dimLine([L, H], [L, Y(q.z + q.h)], [1, 0], fs * 2, fs * 0.85, mm(q.z + q.h)); }
  for (const q of mk) { const p = [q.x, Y(q.z)]; s += `<g class="rm-mk"><path d="M${p[0]} ${H}L${p}"/><circle cx="${p[0]}" cy="${p[1]}" r="${fs * 0.6}"/><text x="${p[0]}" y="${p[1] + fs * 0.25}" font-size="${fs * 0.7}">${(MARKS[q.t] || MARKS.other)[1]}</text><text class="l" x="${p[0] + fs * 0.9}" y="${p[1] - fs * 0.5}" font-size="${fs * 0.8}">${esc(q.s || (MARKS[q.t] || MARKS.other)[0])} h=${mm(q.z)}</text></g>`; }
  return s + '</svg>';
}
const stat = r => { const W = wallsOf(r), per = W.reduce((a, w) => a + w.L, 0), fl = r.closed ? Math.abs(area(r.pts)) / 1e6 : 0, op = r.ops.reduce((a, q) => a + q.b * q.h, 0) / 1e6; return { per, fl, wall: per * r.h / 1e6 - op, op }; };
const n2 = v => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function sheetsHtml(r, logo = 'base') {
  const W = wallsOf(r), st = stat(r), total = 1 + Math.ceil(W.length / 2);
  const head = (n, t) => `<div class="sc-head sc-asm"><div class="sc-l">${logoHtml(logo || 'base')}</div><h1>${esc(t)}</h1><div class="sc-r"><div class="sc-meta">лист ${n} из ${total} · ${date(r.at)}<br>Замер помещения</div></div></div>`;
  const sub = `<div class="sc-sub">${[r.addr && 'Адрес: ' + r.addr, `высота ${mm(r.h)} мм`, r.closed && `пол ${n2(st.fl)} м²`, `периметр ${n2(st.per / 1000)} м`, `стены без проёмов ${n2(st.wall)} м²`].filter(Boolean).map(esc).join(' · ')}</div>`;
  const p = [`<section class="sheet sc-sheet">${head(1, r.name || 'Замер')}${sub}<div class="rm-page">${planSvg(r)}</div>${r.note ? `<p class="cut-n">${esc(r.note)}</p>` : ''}<div class="sc-foot">Размеры в мм, по внутренним сторонам стен</div></section>`];
  for (let i = 0; i < W.length; i += 2) p.push(`<section class="sheet sc-sheet">${head(p.length + 1, `${r.name || 'Замер'}: развёртки стен`)}<div class="rm-two">${W.slice(i, i + 2).map(w => `<div><b>Стена ${w.i + 1}</b>${wallSvg(r, w)}</div>`).join('')}</div><div class="sc-foot">Вид изнутри помещения, размеры в мм</div></section>`);
  return `<div class="sc rm-sheets">${p.join('')}</div>`;
}
// ---------------------------------------------------------------- DXF
export function roomDxf(r) {
  const o = [], enc = s => String(s).replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')), f = v => (Math.round(v * 100) / 100).toString();
  const line = (l, a, b) => o.push(0, 'LINE', 8, l, 10, f(a[0]), 20, f(-a[1]), 30, 0, 11, f(b[0]), 21, f(-b[1]), 31, 0);
  const text = (l, p, h, s, g = 0) => o.push(0, 'TEXT', 8, l, 10, f(p[0]), 20, f(-p[1]), 30, 0, 40, f(h), 1, enc(s), 50, f(g));
  o.push(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
  const LY = [['WALLS', 7], ['WINDOWS', 5], ['DOORS', 3], ['POINTS', 1], ['TEXT', 8]];
  o.push(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, LY.length); for (const [n, c] of LY) o.push(0, 'LAYER', 2, n, 70, 0, 62, c, 6, 'CONTINUOUS'); o.push(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (const w of wallsOf(r)) {
    line('WALLS', w.a, w.b); const n = [w.u[1], -w.u[0]], at = (x, d = 0) => [w.a[0] + w.u[0] * x + n[0] * d, w.a[1] + w.u[1] * x + n[1] * d], g = -Math.atan2(w.u[1], w.u[0]) * 180 / Math.PI;
    text('TEXT', at(w.L / 2, 150), 80, mm(w.L), g);
    for (const q of r.ops.filter(q => q.w === w.i)) { const l = q.t === 'win' ? 'WINDOWS' : 'DOORS'; line(l, at(q.x, 100), at(q.x + q.b, 100)); line(l, at(q.x), at(q.x, 100)); line(l, at(q.x + q.b), at(q.x + q.b, 100)); text('TEXT', at(q.x, 300), 60, `${(OPS[q.t] || OPS.gap)[0]} ${mm(q.b)}x${mm(q.h)} h=${mm(q.z)}`, g); }
    for (const q of r.marks.filter(q => q.w === w.i)) { const p = at(q.x); o.push(0, 'CIRCLE', 8, 'POINTS', 10, f(p[0]), 20, f(-p[1]), 30, 0, 40, 30); text('POINTS', at(q.x, -120), 60, `${q.s || (MARKS[q.t] || MARKS.other)[0]} h=${mm(q.z)}`, g); }
  }
  o.push(0, 'ENDSEC', 0, 'EOF'); return o.join('\r\n') + '\r\n';
}
// DXF → замер. loops остаются в r.loops: можно взять другой контур
export function fromDxf(text, name, plane = '') {
  const D = parseDxf(text); if (!D.segs.length && !D.points.length) throw new Error('в файле нет линий');
  const F = flat(D, plane), L = findLoops(F), fl = p => [p[0], -p[1]];
  const r = fresh(name, [], { closed: false, bg: F.segs.slice(0, 4000).map(s => [...fl(s.a), ...fl(s.b)]), bgt: F.texts.slice(0, 300).map(t => [...fl(t.p), t.s]), plane: F.plane, src: 'dxf' });
  r.loops = L.slice(0, 20).map(l => ({ a: l.a, pts: l.pts.map(fl), gaps: l.gaps.map(g => g.map(fl)) }));
  if (L.length) takeLoop(r, 0); else {   // контура нет — цепочка линий как есть
    const c = F.segs.filter(s => !s.arc), pts = c.length ? [c[0].a, c[0].b] : []; for (let i = 1; i < c.length; i++) { if (len(pts[pts.length - 1], c[i].a) < 10) pts.push(c[i].b); else break; }
    r.pts = pts.map(fl);
  }
  return r;
}
export function takeLoop(r, i) {
  const l = r.loops[i]; r.pts = l.pts.map(p => p.slice()); r.closed = true; r.ops = []; r.marks = []; if (area(r.pts) < 0) r.pts.reverse();
  for (const [a, b] of l.gaps) for (const w of wallsOf(r)) {
    const t = p => (p[0] - w.a[0]) * w.u[0] + (p[1] - w.a[1]) * w.u[1], h = p => Math.abs((p[0] - w.a[0]) * w.u[1] - (p[1] - w.a[1]) * w.u[0]);
    if (h(a) < 60 && h(b) < 60) { const x = Math.min(t(a), t(b)), e = Math.max(t(a), t(b)); if (x > -5 && e < w.L + 5 && e - x > 300) { r.ops.push({ id: uid(), w: w.i, t: 'door', x: Math.round(x), b: Math.round(e - x), h: 2050, z: 0 }); break; } }
  }
}

// ---------------------------------------------------------------- страница
export function roomPage(root, { logo, toast = () => {} } = {}) {
  let all; try { all = JSON.parse(localStorage.getItem(KEY)) || []; } catch { all = []; }
  let r = null, sel = -1, undo = [];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { toast('В браузере закончилось место — удалите старые замеры'); } };
  const dl = (name, data, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name.replace(/[\\/:*?"<>|]+/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  const load = async f => {
    if (!f) return;
    try {
      const b = await f.arrayBuffer(); let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { s = new TextDecoder('windows-1251').decode(b); }
      const nm = f.name.replace(/\.[^.]+$/, '').slice(0, 80); let q;
      if (/\.json$/i.test(f.name)) { const j = JSON.parse(s); if (!j.kontur_room || !Array.isArray(j.room.pts)) throw new Error('это не файл замера KONTUR'); q = { ...fresh(nm, []), ...j.room, id: uid() }; }
      else { q = fromDxf(s, nm); q.dxf = s.length < 4e5 ? s : ''; }
      all.unshift(q); save(); open(q);
      toast(q.closed ? `✓ Замер загружен: стен ${q.pts.length}` : 'Замкнутый контур не найден — чертёж показан подложкой, обведите стены');
    } catch (x) { toast('Не удалось прочитать файл: ' + esc(x.message)); }
  };
  root.ondragover = e => e.preventDefault();
  root.ondrop = e => { const f = e.dataTransfer.files[0]; if (f && /\.(dxf|json)$/i.test(f.name)) { e.preventDefault(); e.stopPropagation(); load(f); } };
  const pick = '<input type="file" id="rmFile" accept=".dxf,.json" hidden>';
  const bindPick = () => { const f = root.querySelector('#rmFile'), b = root.querySelector('#rmOpen'); if (b) b.onclick = () => f.click(); f.onchange = e => { load(e.target.files[0]); e.target.value = ''; }; };

  function list() {
    r = null;
    root.innerHTML = `<div class="doc rm"><div class="homehead"><div><small>План, проёмы, развёртки стен</small><h1>Замеры помещения</h1></div></div>
      <div class="cl-bar"><button class="btn grad sm" data-new="rect">＋ <span>Прямоугольная комната</span></button><button class="btn ghost sm" data-new="l"><span>Г-образная</span></button>
        <button class="btn ghost sm" data-new="draw"><span>По стенам: длина и направление</span></button><button class="btn ghost sm" id="rmOpen">⬆ <span>Загрузить DXF (Leica DISTO)</span></button>${pick}</div>
      <p class="muted">Замер из Leica DISTO: в приложении DISTO Plan или в самом дальномере выгрузите чертёж в DXF и загрузите его сюда. Замеры хранятся в этом браузере.</p>
      <div class="rm-list">${all.map(q => `<div class="scard" data-id="${q.id}"><div class="rm-th">${planSvg(q)}</div><div class="sch"><b>${esc(q.name || 'Замер')}</b><span class="sp"></span><span class="muted">${date(q.at)}</span></div>
        <p>${q.closed ? n2(stat(q).fl) + ' м² · ' : ''}стен ${wallsOf(q).length}${q.addr ? ' · ' + esc(q.addr) : ''}</p><div class="sacts"><button class="btn sm grad" data-go="${q.id}">Открыть</button><button class="btn sm ghost" data-rm="${q.id}">Удалить</button></div></div>`).join('') || '<p class="muted">Пока замеров нет.</p>'}</div></div>`;
    bindPick();
    root.querySelector('.rm').onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.new) { const q = fresh('Замер ' + (all.length + 1), d.new === 'rect' ? blankRect() : d.new === 'l' ? [[0, 0], [5000, 0], [5000, 2500], [2500, 2500], [2500, 4500], [0, 4500]] : [], { closed: d.new !== 'draw' }); all.unshift(q); save(); open(q); }
      else if (d.go) open(all.find(q => q.id === d.go));
      else if (d.rm && confirm('Удалить этот замер?')) { all = all.filter(q => q.id !== d.rm); save(); list(); }
    };
  }
  function open(q) {
    r = q; sel = r.pts.length ? 0 : -1; undo = [];
    root.innerHTML = `<div class="doc rm"><div class="rm-ed noprint">
      <div class="cl-bar"><button class="btn ghost sm" id="rmBack">← <span>Все замеры</span></button><input id="rmName" maxlength="80" placeholder="Название" value="${esc(r.name)}"><input id="rmAddr" maxlength="120" placeholder="Адрес, клиент" value="${esc(r.addr || '')}">
        <label>Высота, мм <input id="rmH" inputmode="decimal" value="${mm(r.h)}" style="width:80px"></label></div>
      <div class="cl-bar"><button class="btn ghost sm" id="rmUndo">↶ <span>Отменить</span></button><button class="btn grad sm" id="rmPrint">🖨 <span>Печать / PDF</span></button><button class="btn ghost sm" id="rmDxf">⬇ <span>DXF</span></button><button class="btn ghost sm" id="rmJson" title="Чтобы открыть замер на другом устройстве">⬇ <span>Файл замера</span></button></div>
      <div id="rmLoops"></div>
      <div class="rm-grid"><div class="rm-plan" id="rmPlan"></div><div class="rm-side" id="rmSide"></div></div>
      <label class="rm-note">Примечание <textarea id="rmNote" rows="2" maxlength="600">${esc(r.note || '')}</textarea></label></div><div id="rmSheets"></div></div>`;
    const $ = s => root.querySelector(s);
    $('#rmBack').onclick = () => { save(); list(); };
    for (const [id, k] of [['rmName', 'name'], ['rmAddr', 'addr'], ['rmNote', 'note']]) $('#' + id).oninput = e => { r[k] = e.target.value; save(); sheets(); };
    $('#rmH').onchange = e => { push(); r.h = Math.max(100, numv(e.target.value, 2700)); draw(); };
    $('#rmUndo').onclick = () => { const s = undo.pop(); if (!s) return; Object.assign(r, JSON.parse(s)); draw(); };
    $('#rmPrint').onclick = () => { sheets(true); const st = document.createElement('style'); st.textContent = '@page { size: A4 landscape; margin: 7mm; }'; document.head.appendChild(st); try { print(); } finally { st.remove(); } };
    $('#rmDxf').onclick = () => dl(`${r.name || 'Замер'}.dxf`, roomDxf(r), 'application/dxf');
    $('#rmJson').onclick = () => { const { dxf, loops, ...x } = r; dl(`${r.name || 'Замер'}.json`, JSON.stringify({ kontur_room: 1, room: x }), 'application/json'); };
    bindPlan($('#rmPlan')); bindSide($('#rmSide'));
    draw();
  }
  const push = () => { undo.push(JSON.stringify({ pts: r.pts, closed: r.closed, ops: r.ops, marks: r.marks, h: r.h })); if (undo.length > 60) undo.shift(); };
  let tm = 0;
  const sheets = now => { clearTimeout(tm); const f = () => { const b = root.querySelector('#rmSheets'); if (b && r) b.innerHTML = r.pts.length > 1 ? sheetsHtml(r, logo) : ''; }; if (now) f(); else tm = setTimeout(f, 300); };
  function draw() {
    const n = wallsOf(r).length; r.ops = r.ops.filter(q => q.w < n); r.marks = r.marks.filter(q => q.w < n); if (sel >= n) sel = n - 1;
    save(); root.querySelector('#rmPlan').innerHTML = planSvg(r, { sel, edit: true }); side(); sheets();
    const lp = root.querySelector('#rmLoops');
    lp.innerHTML = r.src === 'dxf' ? `<div class="cl-bar rm-lp">${(r.loops || []).length > 1 ? `<span class="muted">Контур:</span>${r.loops.map((l, i) => `<button class="btn ghost sm" data-loop="${i}">${n2(l.a / 1e6)} м²</button>`).join('')}` : ''}${r.dxf ? `<label class="muted">Вид <select id="rmPl">${[['xy', 'план'], ['xz', 'стена, спереди'], ['yz', 'стена, сбоку']].map(([v, t]) => `<option value="${v}"${r.plane === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}<button class="btn ghost sm" id="rmBg">Убрать подложку</button></div>` : '';
    lp.querySelectorAll('[data-loop]').forEach(b => b.onclick = () => { push(); takeLoop(r, +b.dataset.loop); sel = 0; draw(); });
    const pl = lp.querySelector('#rmPl'); if (pl) pl.onchange = () => { try { const q = fromDxf(r.dxf, r.name, pl.value); Object.assign(r, { pts: q.pts, closed: q.closed, ops: q.ops, marks: [], bg: q.bg, bgt: q.bgt, loops: q.loops, plane: q.plane }); sel = 0; undo = []; draw(); } catch (x) { toast(esc(x.message)); } };
    const bg = lp.querySelector('#rmBg'); if (bg) bg.onclick = () => { r.bg = []; r.bgt = []; r.src = ''; delete r.dxf; delete r.loops; draw(); };
  }
  function side() {
    const W = wallsOf(r), w = W[sel], st = stat(r), f = (k, id, v, ex = '') => `<input data-k="${k}" data-id="${id}" inputmode="decimal" value="${mm(v)}"${ex}>`;
    root.querySelector('#rmSide').innerHTML = `
      ${!r.closed ? `<div class="rm-box"><h3>Следующая стена</h3><div class="rm-next"><input id="rmL" inputmode="decimal" placeholder="Длина, мм"><div class="rm-dirs"><button data-dir="-1,0" title="Влево">←</button><button data-dir="0,-1" title="Вверх">↑</button><button data-dir="0,1" title="Вниз">↓</button><button data-dir="1,0" title="Вправо">→</button></div></div>
        <div class="cl-bar"><button class="btn ghost sm" data-act="back">Убрать последнюю</button>${r.pts.length > 2 ? '<button class="btn grad sm" data-act="close">Замкнуть контур</button>' : ''}</div><p class="muted">Введите длину и нажмите направление. Идите вдоль стен по кругу.</p></div>` : ''}
      ${W.length ? `<div class="rm-box"><h3>Стены</h3><table class="rm-t"><thead><tr><th>№</th><th>Длина, мм</th><th title="Внутренний угол в начале стены">Угол, °</th></tr></thead><tbody>${W.map(q => { const a = angleAt(r, q.i); return `<tr data-row="${q.i}"${q.i === sel ? ' class="on"' : ''}><td>${q.i + 1}</td><td>${f('len', q.i, q.L)}</td><td>${a == null ? '—' : `<input data-k="ang" data-id="${q.i}" inputmode="decimal" value="${a.toFixed(1).replace('.0', '')}">`}</td></tr>`; }).join('')}</tbody></table>
        <p class="muted">${r.closed ? `Пол ${n2(st.fl)} м² · ` : ''}периметр ${n2(st.per / 1000)} м · стены ${n2(st.wall)} м²</p></div>` : ''}
      ${w ? `<div class="rm-box"><h3>Стена ${sel + 1}: проёмы и точки</h3><div class="cl-bar">${Object.entries(OPS).map(([k, o]) => `<button class="btn ghost sm" data-op="${k}">＋ ${o[0]}</button>`).join('')}<select id="rmMk"><option value="">＋ Точка…</option>${Object.entries(MARKS).map(([k, o]) => `<option value="${k}">${o[0]}</option>`).join('')}</select><button class="btn ghost sm" data-act="split" title="Добавить угол посередине стены">＋ Угол</button></div>
        ${r.ops.some(q => q.w === sel) ? `<table class="rm-t"><thead><tr><th></th><th>От угла</th><th>Ширина</th><th>Высота</th><th>От пола</th><th></th></tr></thead><tbody>${r.ops.filter(q => q.w === sel).map(q => `<tr><td>${(OPS[q.t] || OPS.gap)[0]}</td><td>${f('x', q.id, q.x)}</td><td>${f('b', q.id, q.b)}</td><td>${f('h', q.id, q.h)}</td><td>${f('z', q.id, q.z)}</td><td><button data-del="${q.id}">✕</button></td></tr>`).join('')}</tbody></table>` : ''}
        ${r.marks.some(q => q.w === sel) ? `<table class="rm-t"><thead><tr><th></th><th>От угла</th><th>От пола</th><th>Подпись</th><th></th></tr></thead><tbody>${r.marks.filter(q => q.w === sel).map(q => `<tr><td>${(MARKS[q.t] || MARKS.other)[0]}</td><td>${f('x', q.id, q.x)}</td><td>${f('z', q.id, q.z)}</td><td><input data-k="s" data-id="${q.id}" maxlength="40" value="${esc(q.s || '')}"></td><td><button data-del="${q.id}">✕</button></td></tr>`).join('')}</tbody></table>` : ''}
        <p class="muted">Угол отсчёта — левый, если смотреть на стену из комнаты.</p></div>` : ''}`;
  }
  function bindSide(b) {
    const item = id => r.ops.find(q => q.id === id) || r.marks.find(q => q.id === id);
    b.onchange = e => {
      const t = e.target, { k, id } = t.dataset;
      if (t.id === 'rmMk') { if (!t.value) return; push(); r.marks.push({ id: uid(), w: sel, t: t.value, x: Math.round(wallsOf(r)[sel].L / 2), z: { sock: 300, sw: 900, water: 500, sewer: 200, vent: 2300, light: 2000 }[t.value] || 300, s: '' }); return draw(); }
      if (!k) return; push();
      if (k === 'len') { const v = numv(t.value); if (v > 0) setLength(r, +id, v); } else if (k === 'ang') setAngle(r, +id, numv(t.value));
      else if (k === 's') item(id).s = t.value; else item(id)[k] = Math.max(0, numv(t.value));
      draw();
    };
    b.onkeydown = e => { if (e.key === 'Enter' && e.target.dataset.k) e.target.blur(); };
    b.onclick = e => {
      const row = e.target.closest('tr[data-row]'); if (row && +row.dataset.row !== sel) { sel = +row.dataset.row; const k = e.target.dataset.k; draw(); if (k) { const i = b.querySelector(`[data-k="${k}"][data-id="${sel}"]`); i.focus(); i.select(); } return; }
      const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
      if (d.dir) {
        const L = numv(b.querySelector('#rmL').value); if (!(L > 0)) { toast('Сначала введите длину стены'); return b.querySelector('#rmL').focus(); }
        push(); if (!r.pts.length) r.pts = [[0, 0]]; const [x, y] = d.dir.split(',').map(Number), p = r.pts[r.pts.length - 1]; r.pts.push([p[0] + x * L, p[1] + y * L]); sel = r.pts.length - 2; draw(); b.querySelector('#rmL').focus(); return;
      }
      if (d.op) { const o = OPS[d.op], L = wallsOf(r)[sel].L, w = Math.min(o[1], Math.round(L * 0.8)); push(); r.ops.push({ id: uid(), w: sel, t: d.op, x: Math.round((L - w) / 2), b: w, h: Math.min(o[2], r.h - o[3]), z: o[3] }); }
      else if (d.del) { push(); r.ops = r.ops.filter(q => q.id !== d.del); r.marks = r.marks.filter(q => q.id !== d.del); }
      else if (d.act === 'back') { if (!r.pts.length) return; push(); r.pts.pop(); if (r.pts.length === 1) r.pts = []; }
      else if (d.act === 'close') { push(); const p = r.pts, n = p.length, g = len(p[0], p[n - 1]); if (g < 60) p.pop(); r.closed = true; normalize(r); toast(g < 60 ? `✓ Контур замкнут, невязка ${mm(g)} мм` : `✓ Последняя стена получилась ${mm(g)} мм`); }
      else if (d.act === 'split') { push(); const w = wallsOf(r)[sel], h = w.L / 2; r.pts.splice(sel + 1, 0, [w.a[0] + w.u[0] * h, w.a[1] + w.u[1] * h]); for (const q of [...r.ops, ...r.marks]) if (q.w > sel) q.w++; else if (q.w === sel && q.x >= h) { q.w++; q.x -= h; } toast('Угол добавлен — потяните его на плане'); }
      else return;
      draw();
    };
  }
  function bindPlan(b) {
    let drag = null;
    const at = e => { const s = b.querySelector('svg'), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(s.getScreenCTM().inverse()); return [p.x, p.y]; };
    b.onpointerdown = e => { const t = e.target; if (t.dataset.p != null) { push(); drag = +t.dataset.p; b.setPointerCapture(e.pointerId); e.preventDefault(); } else if (t.dataset.w != null) { sel = +t.dataset.w; draw(); } };
    b.onpointermove = e => {
      if (drag == null) return; const p = at(e).map(v => Math.round(v / 10) * 10), n = r.pts.length, fs = +b.querySelector('svg').dataset.fs;
      for (const q of [r.pts[(drag + 1) % n], r.pts[(drag + n - 1) % n]]) for (const k of [0, 1]) if (Math.abs(p[k] - q[k]) < fs) p[k] = q[k];   // прилипание к прямому углу
      r.pts[drag] = p; const vb = b.querySelector('svg').getAttribute('viewBox'); b.innerHTML = planSvg(r, { sel, edit: true }); b.querySelector('svg').setAttribute('viewBox', vb);
    };
    b.onpointerup = b.onpointercancel = () => { if (drag == null) return; drag = null; draw(); };
    b.ondblclick = e => { const i = e.target.dataset.p; if (i == null || r.pts.length < 4) return; push(); r.pts.splice(+i, 1); r.ops = r.ops.filter(q => q.w !== +i); r.marks = r.marks.filter(q => q.w !== +i); for (const q of [...r.ops, ...r.marks]) if (q.w > +i) q.w--; draw(); };
  }
  list();
}
