// Знаки на листе «Чертёж»: размерные линии, проёмы внутри шкафов, посадка на замер, открывание, выноски.
// Всё считается в мм листа: z — сколько мм листа в мм изделия. Возвращают готовую разметку svg.
const n2 = v => +v.toFixed(2), mm = v => String(Math.round(v)), esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Размерная линия. dir 'h' — под или над видом, 'v' — слева. o: ends tick|arrow|dot|none, line thin|bold|dash, pos over|mid, in — внутри вида, без выносных линий
export function dimLine(dir, a, b, at, from, txt, fs, o = {}) {
  const t = fs * 0.32, h = dir === 'h', P = (u, w) => h ? `${n2(u)} ${n2(w)}` : `${n2(w)} ${n2(u)}`, s = Math.sign(at - from) || 1, m = (a + b) / 2, narrow = b - a < txt.length * fs * 0.62, ends = o.ends || 'tick', e = ends === 'tick' ? 0.9 : 0;
  const X = (p, q, w0, w1, c) => h ? `<line class="${c}" x1="${n2(p)}" y1="${n2(w0)}" x2="${n2(q)}" y2="${n2(w1)}"/>` : `<line class="${c}" x1="${n2(w0)}" y1="${n2(p)}" x2="${n2(w1)}" y2="${n2(q)}"/>`;
  let k = '', kc = 'dk';
  if (ends === 'tick') k = `M${n2(h ? a - t : at - t)} ${n2(h ? at + t : a + t)}l${n2(2 * t)} ${n2(-2 * t)}M${n2(h ? b - t : at - t)} ${n2(h ? at + t : b + t)}l${n2(2 * t)} ${n2(-2 * t)}`;
  else if (ends === 'arrow') { const L = Math.min(fs * 0.85, (b - a) * 0.45), w = L * 0.2; kc = 'dk f'; k = [[a, 1], [b, -1]].map(([u, q]) => `M${P(u, at)}L${P(u + q * L, at - w)}L${P(u + q * L, at + w)}Z`).join(''); }
  else if (ends === 'dot') { const r = fs * 0.17; kc = 'dk f'; k = [a, b].map(u => { const [x, y] = h ? [u, at] : [at, u]; return `M${n2(x - r)} ${n2(y)}a${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0Z`; }).join(''); }
  const size = narrow && !o.full ? Math.max(fs * 0.6, Math.min(fs, (b - a) / (txt.length * 0.62))) : fs, up = o.pos === 'mid' ? -size * 0.35 : 0.7;
  return `<g class="dmg${o.c ? ' ' + o.c : ''}" ${o.in ? '' : ` data-o="${h ? `0 ${s}` : `${s} 0`}"`}${o.k ? ` data-dk="${esc(o.k)}"` : ''}>` + (o.in ? '' : X(a, a, from + s * 0.8, at + s * 1.2, 'ext') + X(b, b, from + s * 0.8, at + s * 1.2, 'ext')) + X(a - (o.in ? 0 : e), b + (o.in ? 0 : e), at, at, 'dl' + (o.line === 'bold' ? ' b' : o.line === 'dash' ? ' d' : '')) + (k ? `<path class="${kc}" d="${k}"/>` : '')
    + (h ? `<text x="${n2(m)}" y="${n2(at - up)}" font-size="${n2(size)}">${txt}</text>` : `<text transform="translate(${n2(at - up)} ${n2(m)}) rotate(-90)" font-size="${n2(size)}">${txt}</text>`) + '</g>';
}

// Проёмы: ширина между стойками и высота между полками. s — снимок вида, cut — это разрез (тогда по срезу, иначе по деталям корпуса)
export function innerDims(s, z, fs, dm, cut) {
  const box = l => { const r = [1e9, 1e9, -1e9, -1e9]; for (const q of l) for (const p of q) { r[0] = Math.min(r[0], p[0]); r[1] = Math.min(r[1], p[1]); r[2] = Math.max(r[2], p[0]); r[3] = Math.max(r[3], p[1]); } return r; };
  const src = cut ? s.caps.filter(c => !c.room && !c.dr).map(c => ({ b: c.b, r: box(c.l) })) : s.panels || [], by = new Map(); let out = ''; const seen = new Set(), S = { in: true };
  for (const q of src) { by.has(q.b) || by.set(q.b, []); by.get(q.b).push(q.r); }
  for (const l of by.values()) {
    const V = l.filter(r => r[2] - r[0] < 60 && r[3] - r[1] > 150).sort((a, b) => a[0] - b[0]), H = l.filter(r => r[3] - r[1] < 60 && r[2] - r[0] > 100);
    for (let i = 0; i < V.length; i++) {
      const a = V[i], over = q => Math.min(a[3], q[3]) - Math.max(a[1], q[1]), b = V.slice(i + 1).find(q => q[0] - a[2] >= 60 && over(q) > 0.5 * Math.min(a[3] - a[1], q[3] - q[1])); if (!b) continue;
      if (V.slice(i + 1).some(q => q[0] - a[2] < 60 && q[0] >= a[0] && over(q) > 0.8 * (a[3] - a[1]))) continue;      // двойная стойка — считаем от второй
      const x0 = a[2], x1 = b[0], y0 = Math.max(a[1], b[1]), y1 = Math.min(a[3], b[3]), w = x1 - x0, k = [x0, x1, y0, y1].map(v => Math.round(v / 10)).join(); if (seen.has(k)) continue; seen.add(k);
      const hs = H.filter(r => r[0] < x0 + w * 0.3 && r[2] > x1 - w * 0.3 && r[1] > y0 - 60 && r[3] < y1 + 60).sort((p, q) => p[1] - q[1]), g = []; let e = null;
      for (const r of hs) { if (e != null && r[1] - e >= 40) g.push([e, r[1]]); e = Math.max(e == null ? -1e9 : e, r[3]); }
      if (!g.length) g.push([y0, y1]);
      const X = (x0 + w * 0.16) * z; for (const [p, q] of g) if ((q - p) * z > fs * 1.7) out += dm('v', p * z, q * z, X, X, mm(q - p), fs, S);
      const m = g.slice().sort((p, q) => q[1] - q[0] - p[1] + p[0])[0], Y = (m[0] + (m[1] - m[0]) * 0.72) * z; if (w * z > fs * 2) out += dm('h', x0 * z, x1 * z, Y, Y, mm(w), fs, S);
    }
  }
  return out;
}

// Посадка на замер: зазоры от изделия до стен, пола и потолка, найденных разрезом помещения
// add — границы, которых в модели нет: пол под изделием, стена за ним
export function fitDims(s, z, fs, dm, add = []) {
  const polys = [...s.caps.filter(c => c.room).flatMap(c => c.l), ...add]; if (!polys.length) return '';
  const cast = (x, y, dx, dy) => { let r = Infinity; for (const l of polys) for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const [ax, ay] = l[j], [bx, by] = l[i]; if (dx) { if (ay > y !== by > y) { const q = ax + (bx - ax) * (y - ay) / (by - ay), d = (q - x) * dx; if (d > -2) r = Math.min(r, Math.max(0, d)); } } else if (ax > x !== bx > x) { const q = ay + (by - ay) * (x - ax) / (bx - ax), d = (q - y) * dy; if (d > -2) r = Math.min(r, Math.max(0, d)); } } return r; };
  const A = Math.max(...s.blocks.map(b => (b[2] - b[0]) * (b[3] - b[1]))), B = s.blocks.filter(b => (b[2] - b[0]) * (b[3] - b[1]) > A * 0.04); let out = '';
  for (const b of B) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let best = null;
    for (const q of [0.5, 0.35, 0.65, 0.12, 0.88]) {
      const x = dx ? (dx < 0 ? b[0] : b[2]) : b[0] + (b[2] - b[0]) * q, y = dy ? (dy < 0 ? b[1] : b[3]) : b[1] + (b[3] - b[1]) * q, r = cast(x, y, dx, dy); if (!isFinite(r) || r > 6000) continue;
      if (B.some(c => c !== b && (dx ? y > c[1] && y < c[3] && (dx < 0 ? c[0] < x - 5 : c[2] > x + 5) : x > c[0] && x < c[2] && (dy < 0 ? c[1] < y - 5 : c[3] > y + 5)))) continue;   // между изделием и стеной — другой шкаф
      if (!best || r < best.r - 1) best = { r, x, y };
    }
    if (!best || best.r < 1) continue;
    const { r, x, y } = best, S = { in: true, full: true, c: 'ft', ends: 'tick' };
    out += dx ? dm('h', Math.min(x, x + dx * r) * z, Math.max(x, x + dx * r) * z, y * z, y * z, mm(r), fs, S) : dm('v', Math.min(y, y + dy * r) * z, Math.max(y, y + dy * r) * z, x * z, x * z, mm(r), fs, S);
  }
  return out;
}

// Ширина и высота прямоугольников внутри вида: блоки, фасады. l — [[x0, y0, x1, y1], …], c — класс цвета
export function rectDims(l, z, fs, dm, c, kx = 0.12) {
  let out = ''; const seen = new Set(), S = { in: true, c }, busy = [], room = (a, b, w, h) => !busy.some(q => a < q[0] + q[2] && q[0] < a + w && b < q[1] + q[3] && q[1] < b + h), spot = (v, lim, f) => { for (let i = 0; i < 7; i++) { const u = v + lim * i; if (f(u)) return u; } return v; };
  for (const [x0, y0, x1, y1] of l) {
    const w = (x1 - x0) * z, h = (y1 - y0) * z, k = [x0, y0, x1, y1].map(v => Math.round(v / 8)).join(); if (seen.has(k) || w < fs * 1.2 || h < fs * 1.2) continue; seen.add(k);
    const tw = mm(x1 - x0).length * fs * 0.6, th = mm(y1 - y0).length * fs * 0.6, cx = (x0 + x1) / 2 * z, cy = (y0 + y1) / 2 * z;      // подписи соседних прямоугольников не ложатся друг на друга
    const Y = spot(y1 * z - Math.max(fs * 0.4, Math.min(h * kx, fs * 1.6)), -fs * 1.25, v => v - fs > y0 * z && room(cx - tw / 2, v - fs, tw, fs * 1.1)); busy.push([cx - tw / 2, Y - fs, tw, fs * 1.1]);
    const X = spot(x0 * z + Math.max(fs * 1.25, Math.min(w * kx, fs * 2)), fs * 1.25, v => v < x1 * z && room(v - fs, cy - th / 2, fs * 1.1, th)); if (h > fs * 2.4) busy.push([X - fs, cy - th / 2, fs * 1.1, th]); out += dm('h', x0 * z, x1 * z, Y, Y, mm(x1 - x0), fs, S); if (h > fs * 2.4) out += dm('v', y0 * z, y1 * z, X, X, mm(y1 - y0), fs, S);
  }
  return out;
}

// Знаки открывания фасадов
export function openSvg(list, z, F0, fs) {
  let a = '', b = '', t = '';
  for (const m of list || []) { const d = m.l.map(l => `M${n2(l[0] * z)} ${n2(l[1] * z)}L${n2(l[2] * z)} ${n2(l[3] * z)}`).join('') + (m.ring ? `M${n2((m.ring.c[0] - m.ring.r) * z)} ${n2(m.ring.c[1] * z)}a${n2(m.ring.r * z)} ${n2(m.ring.r * z)} 0 1 0 ${n2(2 * m.ring.r * z)} 0a${n2(m.ring.r * z)} ${n2(m.ring.r * z)} 0 1 0 ${n2(-2 * m.ring.r * z)} 0` : '');
    if (m.dash) b += d; else a += d; if (m.tip) t += `<text class="sy" x="${n2(m.c[0] * z)}" y="${n2(m.c[1] * z + fs)}" font-size="${n2(fs * 0.7)}">От нажатия</text>`; }
  const w = n2(0.13 * F0); return (a ? `<path class="sy" d="${a}" stroke-width="${w}"/>` : '') + (b ? `<path class="sy" d="${b}" stroke-width="${w}" stroke-dasharray="1.6 1"/>` : '') + t;
}

const wide = (t, fs) => t.length * fs * 0.56;
export const callWidth = (l, fs) => l.length ? Math.min(60, Math.max(...l.map(q => wide(q.t, fs)))) + 6 : 0;
// Выноски столбиками слева и справа от вида: l — [{ a: [x, y] мм изделия, t, c: 'p' | 'h' | 'b' }], L и R — откуда начинаются столбики, H — высота вида
export function calloutsSvg(l, z, L, R, H, fs, pos = {}, both = true) {
  if (!l.length) return ''; const q = l.map(o => ({ ...o, x: o.a[0] * z, y: o.a[1] * z })).sort((a, b) => a.x - b.x), step = fs * 1.5; let i = 0;
  if (both) { const mid = (L + R) / 2; i = q.filter(o => o.x < mid).length; const cap = Math.max(4, Math.floor(H / step)); if (i > cap && q.length - i < cap) i = Math.max(cap, q.length - cap); else if (q.length - i > cap && i < cap) i = Math.min(cap, q.length - 1); }
  const col = (g, side) => {
    if (!g.length) return ''; g.sort((a, b) => a.y - b.y); const need = (g.length - 1) * step, lo = Math.min(step, (H - need) / 2), hi = Math.max(H, lo + need); let y = lo - step; for (const o of g) { o.ty = Math.max(o.y, y + step); y = o.ty; }
    y = hi + step; for (let k = g.length - 1; k >= 0; k--) { g[k].ty = Math.min(g[k].ty, y - step); y = g[k].ty; }
    return g.map(o => coSvg(o, o.x, o.y, side < 0 ? L - 2 : R + 2, o.ty, side, fs, pos[o.k])).join('');
  };
  return both ? col(q.slice(0, i), -1) + col(q.slice(i), 1) : col(q, 1);
}
// Одна выноска: точка, линия, полка с текстом. P — правка человека: [сдвиг полки x, y, сдвиг точки x, y, размер, скрыта] в мм листа
export function coSvg(o, x, y, x0, ty, side, fs0, P) {
  P = P || []; if (P[5]) return ''; const fs = fs0 * (P[4] || 1), w = wide(o.t, fs), r = n2(fs * 0.13); let a = x0 + (P[0] || 0), b = a + side * w; ty += P[1] || 0; x += P[2] || 0; y += P[3] || 0; if (Math.abs(x - b) < Math.abs(x - a)) [a, b] = [b, a];
  return `<g class="co ${o.c}" data-ck="${esc(o.k)}"><path d="M${n2(x)} ${n2(y)}L${n2(a)} ${n2(ty)}H${n2(b)}"/><circle data-end="1" cx="${n2(x)}" cy="${n2(y)}" r="${r}"/>${o.c === 'b' ? `<rect x="${n2(Math.min(a, b) - 0.6)}" y="${n2(ty - fs * 1.15)}" width="${n2(w + 1.2)}" height="${n2(fs * 1.25)}"/>` : ''}<text x="${n2((a + b) / 2)}" y="${n2(ty - fs * 0.22)}" font-size="${n2(fs)}">${esc(o.t)}</text></g>`;
}
