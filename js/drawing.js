// Чертёж детали: контур, кромки, присадка, ординатные размеры, таблица отверстий.
import { elemPoints, elemLength, edgesOf, inPoly, fmt, fmtL, esc } from './model.js';

const EDGE_COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0ca678'];

export function edgeLegend(p) {
  const mats = [];
  for (const e of edgesOf(p)) {
    const key = e.mat + '|' + e.t;
    if (!mats.find(m => m.key === key)) mats.push({ key, mat: e.mat, t: e.t, w: e.w, sign: e.sign, color: EDGE_COLORS[mats.length % EDGE_COLORS.length], len: 0 });
    mats.find(m => m.key === key).len += e.len;
  }
  return mats;
}

// Фасад: знак открывания и «От нажатия» (Tip-On) прямо на эскизе. fn(p) → { l, ring, dash, tip, c, out } в осях детали;
// ставит app.js (данные — viewer.partOpen), показ — те же галочки «Вид чертежей», что у сборочного.
export const openHook = { fn: null };
function openMarks(p, f, P, mirror) {
  let o = null; try { o = openHook.fn(p); } catch (e) { console.warn('open marks', e); }
  if (!o) return '';
  const q = (x, y) => P(x, y).map(v => v.toFixed(1)), dash = o.dash !== (o.out === mirror), da = dash ? ` stroke-dasharray="${f} ${f * 0.6}"` : '', c = q(o.c[0], o.c[1]);
  const L = o.l.map(a => { const A = q(a[0], a[1]), B = q(a[2], a[3]); return `<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}"/>`; }).join('');
  return `<g class="drop" stroke="#0b7a55" stroke-width="${f * 0.13}" fill="none"${da}>${L}${o.ring ? `<circle cx="${c[0]}" cy="${c[1]}" r="${(o.ring.r).toFixed(1)}"/><circle cx="${c[0]}" cy="${c[1]}" r="${(o.ring.r * 0.2).toFixed(1)}" fill="#0b7a55"/>` : ''}</g>`
    + (o.tip ? `<text x="${c[0]}" y="${(+c[1] + (o.ring ? o.ring.r + f * 1.6 : f * 1.6)).toFixed(1)}" font-size="${f * 1.2}" text-anchor="middle" fill="#0b7a55" stroke="#fff" stroke-width="${f * 0.3}" paint-order="stroke">От нажатия</text>` : '');
}

// Система координат вида: длинная сторона горизонтально, (u, v) от левого нижнего угла.
export function viewMap(p, mirror) {
  const rot = p.dh > p.dw + 0.01;
  const W = rot ? p.dh : p.dw, H = rot ? p.dw : p.dh;
  const uv = (x, y) => {
    let u = rot ? y - p.bb.y0 : x - p.bb.x0;
    const v = rot ? p.bb.x1 - x : y - p.bb.y0;
    if (mirror) u = W - u;
    return [u, v];
  };
  const dir = (dx, dy) => { let du = rot ? dy : dx; const dv = rot ? -dx : dy; if (mirror) du = -du; return [du, dv]; };
  return { W, H, uv, dir, rot, mirror };
}

// Направление текстуры зелёными стрелками. grain из Базиса: 1 — вдоль оси X детали, 2 — вдоль Y;
// 0 или нет (PRO100, SketchUp, «не задано») — стрелок нет: выдумывать направление нельзя, по чертежу пилят.
const GRAIN = '#16a34a';
export const hasGrain = p => (p.grain === 1 || p.grain === 2) && !/^\s*(стекло|зеркало)/i.test(p.mat || '');
export function grainMarks(p, vm, f) {
  if (!hasGrain(p)) return '';
  const W = vm.W, H = vm.H, hor = Math.abs(vm.dir(p.grain === 1 ? 1 : 0, p.grain === 2 ? 1 : 0)[0]) > 0.5;
  const A = hor ? W : H, B = hor ? H : W;           // A — вдоль текстуры, B — поперёк
  const h = Math.min(f * 1.1, B * 0.22, A * 0.18), len = Math.max(Math.min(A * 0.3, f * 9), h * 3), w = Math.min(f * 0.22, h * 0.3);
  const at = (a, b) => hor ? [a, H - b] : [b, H - a];
  // стрелка целиком на материале: не в вырезе и не мимо скруглённого края; по возможности — не на отверстии
  const loops = (p.loops && p.loops.length ? p.loops.map(l => l.pts) : [p.outer]).filter(l => l && l.length > 2).map(l => l.map(q => vm.uv(q[0], q[1])));
  const mat = (a, b) => { const u = hor ? a : b, v = hor ? b : a; let c = false; for (const l of loops) if (inPoly(u, v, l)) c = !c; return !loops.length || c; };
  const hs = (p.holes || []).filter(o => o.side !== 'E').map(o => { const [u, v] = vm.uv(o.lx, o.ly); return [hor ? u : v, hor ? v : u, o.dia / 2]; });
  const ok = (a, b) => { for (let i = 0; i <= 8; i++) for (const d of [-h / 2, 0, h / 2]) if (!mat(a - len / 2 + len * i / 8, b + d)) return false; return true; };
  const free = (a, b) => !hs.some(o => Math.abs(o[0] - a) < len / 2 + o[2] + f && Math.abs(o[1] - b) < h / 2 + o[2] + f);
  const n = B < h * 7 ? 1 : 3, out = [];
  for (let i = 0; i < n; i++) {
    const a0 = n === 1 ? 0.5 : [0.3, 0.5, 0.7][i], b0 = n === 1 ? 0.5 : [0.75, 0.5, 0.25][i], c = [];
    for (const da of [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3]) for (const db of n === 1 ? [0, 0.15, -0.15, 0.3, -0.3] : [0, 0.06, -0.06, 0.11, -0.11]) {
      const a = Math.min(Math.max((a0 + da) * A, len / 2 + h * 0.3), A - len / 2 - h * 0.3), b = (b0 + db) * B; if (ok(a, b)) c.push([a, b]);
    }
    const q = c.find(x => free(x[0], x[1])) || c[0]; if (q) out.push(q);
  }
  const pt = (a, b) => at(a, b).map(v => v.toFixed(2)).join(' ');
  const one = ([a, b]) => { const s = a - len / 2, e = a + len / 2, k = h * 1.3;
    return `<path d="M${pt(s + k * 0.8, b)}L${pt(e - k * 0.8, b)}" fill="none" stroke="${GRAIN}" stroke-width="${w.toFixed(3)}"/><path d="M${pt(s, b)}L${pt(s + k, b - h / 2)}L${pt(s + k, b + h / 2)}ZM${pt(e, b)}L${pt(e - k, b - h / 2)}L${pt(e - k, b + h / 2)}Z" fill="${GRAIN}"/>`; };
  return out.length ? `<g class="grain"><title>Направление текстуры</title>${out.map(one).join('')}</g>` : '';
}
// Подпись к стрелкам в углу чертежа: x, y — левый край строки.
export function grainNote(p, vm, f, x, y) {
  if (!hasGrain(p)) return '';
  const m = y - f * 0.3, l = f * 2.4, a = f * 0.6;
  return `<path d="M${x + a * 0.8} ${m}H${x + l - a * 0.8}" stroke="${GRAIN}" stroke-width="${f * 0.16}"/><path d="M${x} ${m}l${a} ${-a / 2.6}v${a / 1.3}zM${x + l} ${m}l${-a} ${-a / 2.6}v${a / 1.3}z" fill="${GRAIN}"/><text x="${x + l + f * 0.4}" y="${y}" font-size="${f * 0.9}" fill="${GRAIN}">текстура</text>`;
}

export function drawingSVG(p, { mirror = false, full = isCurved(p) } = {}) {
  const vm = viewMap(p, mirror);
  const W = vm.W, H = vm.H, D = Math.max(W, H);
  // мелкие сечения (профили, уплотнители) — шрифт по размеру детали, иначе подписи закрывают контур
  // без верхнего предела: у длинных деталей (4 м) подписи иначе теряются при показе по ширине окна
  const f = Math.max(Math.min(9, D / 14), D / 42, 0.4);
  const P = (x, y) => { const [u, v] = vm.uv(x, y); return [u, H - v]; };
  const viewSide = mirror ? 'B' : 'A';
  const legend = edgeLegend(p);
  const colorOf = b => (legend.find(m => m.key === b.mat + '|' + b.t) || {}).color || '#e8590c';
  const butts = new Map(); for (const b of p.butts || []) butts.set(b.e, b);

  const padL = f * 7, padB = f * 7, padT = full ? f * 10 : f * 3, padR = full ? f * 10 : f * 3;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" class="drw" viewBox="${-padL} ${-padT} ${W + padL + padR} ${H + padT + padB}" style="--dd:${(f * 0.55).toFixed(2)} ${(f * 0.35).toFixed(2)}" font-family="'GOST A', 'Arial Narrow', Arial, sans-serif">`);
  out.push(`<rect x="${-padL}" y="${-padT}" width="${W + padL + padR}" height="${H + padT + padB}" fill="#fff"/>`);

  // Контур по элементам
  (p.c || []).forEach((e, i) => {
    const pts = elemPoints(e); if (pts.length < 2) return;
    const d = 'M' + pts.map(q => { const s = P(q[0], q[1]); return s[0].toFixed(2) + ' ' + s[1].toFixed(2); }).join(' L');
    const b = butts.get(i);
    out.push(`<path d="${d}" fill="none" stroke="#111" stroke-width="${f * 0.12}"/>`);
    if (b) out.push(`<path d="${d}" fill="none" stroke="${colorOf(b)}" stroke-width="${f * 0.55}" stroke-opacity="0.85" stroke-linecap="butt"/>`);
  });

  out.push(grainMarks(p, vm, f));
  if (openHook.fn) out.push(openMarks(p, f, P, mirror));

  // Отверстия
  const fx = new Set(), fy = new Set();
  let k = 0;
  for (const h of p.holes) {
    k++;
    const [cx, cy] = P(h.lx, h.ly), r = h.dia / 2;
    if (h.side === 'E') {
      const [du, dv] = vm.dir(h.dx, h.dy), dx = du, dy = -dv, len = Math.max(h.dep, 3);
      const nx = -dy, ny = dx;
      const pts = [[cx + nx * r, cy + ny * r], [cx + nx * r + dx * len, cy + ny * r + dy * len], [cx - nx * r + dx * len, cy - ny * r + dy * len], [cx - nx * r, cy - ny * r]];
      out.push(`<polygon points="${pts.map(q => q[0].toFixed(2) + ',' + q[1].toFixed(2)).join(' ')}" fill="#fff3bf" stroke="#c92a2a" stroke-width="${f * 0.1}"/>`);
      out.push(`<text x="${(cx + dx * (len + f * 0.9)).toFixed(1)}" y="${(cy + dy * (len + f * 0.9) + f * 0.35).toFixed(1)}" font-size="${f * 0.8}" text-anchor="middle" fill="#c92a2a">${k}</text>`);
      continue;
    }
    const front = h.side === viewSide || h.through;
    if (front) { fx.add(Math.round(cx * 10) / 10); fy.add(Math.round(cy * 10) / 10); }
    out.push(`<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r}" fill="${front ? '#495057' : 'none'}" fill-opacity="${front ? 0.25 : 0}" stroke="${front ? '#212529' : '#868e96'}" stroke-width="${f * 0.1}" ${front ? '' : `stroke-dasharray="${f * 0.3} ${f * 0.2}"`}/>`);
    if (h.through) out.push(`<path d="M${cx - r} ${cy}H${cx + r}M${cx} ${cy - r}V${cy + r}" stroke="#212529" stroke-width="${f * 0.08}"/>`);
    out.push(`<text x="${(cx + r + f * 0.2).toFixed(1)}" y="${(cy - r - f * 0.15).toFixed(1)}" font-size="${f * 0.9}" fill="#495057">${k}</text>`);
  }

  // Ординатные размеры отверстий лицевой стороны
  const tick = f * 0.08;
  const xs = [...fx].sort((a, b) => a - b), ys = [...fy].sort((a, b) => a - b);
  const yBase = H + f * 1.2;
  for (const x of xs) {
    out.push(`<path d="M${x} ${H}V${yBase}" stroke="#868e96" stroke-width="${tick}" stroke-dasharray="${f * 0.2} ${f * 0.15}"/>`);
    out.push(`<text transform="translate(${x + f * 0.3} ${yBase + f * 0.3}) rotate(90)" font-size="${f * 0.95}" fill="#343a40">${fmtL(x)}</text>`);
  }
  const xBase = -f * 1.2;
  for (const y of ys) {
    out.push(`<path d="M0 ${y}H${xBase}" stroke="#868e96" stroke-width="${tick}" stroke-dasharray="${f * 0.2} ${f * 0.15}"/>`);
    out.push(`<text x="${xBase - f * 0.3}" y="${y + f * 0.3}" font-size="${f * 0.95}" text-anchor="end" fill="#343a40">${fmtL(H - y)}</text>`);
  }

  // Габаритные размеры
  const yd = H + f * 5.3, xd = -f * 5.5, a = f * 0.6;
  out.push(`<path d="M0 ${H}V${yd + f * 0.5}M${W} ${H}V${yd + f * 0.5}M${-f * 0.1} ${0}H${xd - f * 0.5}M${-f * 0.1} ${H}H${xd - f * 0.5}" stroke="#495057" stroke-width="${tick}"/>`);
  out.push(`<path class="dml" d="M0 ${yd}H${W}" stroke="#212529" stroke-width="${tick * 1.4}"/><path d="M0 ${yd}l${a} ${-a / 3}v${a * 2 / 3}zM${W} ${yd}l${-a} ${-a / 3}v${a * 2 / 3}z" fill="#212529"/>`);
  out.push(`<text x="${W / 2}" y="${yd - f * 0.35}" font-size="${f * 1.25}" text-anchor="middle" font-weight="bold">${fmtL(W)}</text>`);
  out.push(`<path class="dml" d="M${xd} 0V${H}" stroke="#212529" stroke-width="${tick * 1.4}"/><path d="M${xd} 0l${-a / 3} ${a}h${a * 2 / 3}zM${xd} ${H}l${-a / 3} ${-a}h${a * 2 / 3}z" fill="#212529"/>`);
  out.push(`<text transform="translate(${xd - f * 0.35} ${H / 2}) rotate(-90)" font-size="${f * 1.25}" text-anchor="middle" font-weight="bold">${fmtL(H)}</text>`);
  if (full) out.push(contourMarks(p, vm, f, P));
  out.push(`<text x="${W + padR - f * 0.3}" y="${-padT + f * 1.1}" font-size="${f * 0.9}" text-anchor="end" fill="#495057">Вид со стороны ${viewSide}</text>`);
  out.push(grainNote(p, vm, f, -padL + f * 0.4, H + padB - f * 0.35));
  out.push('</svg>');
  return out.join('');
}

export function holeTable(p, mirror = false) {
  if (!p.holes.length) return '<p class="muted">Отверстий нет.</p>';
  const sideName = { A: 'Пласть A', B: 'Пласть B', E: 'Торец' };
  const vm = viewMap(p, mirror);
  const rows = p.holes.map((h, i) => {
    const [u, v] = vm.uv(h.lx, h.ly);
    return `<tr><td>${i + 1}</td><td>${sideName[h.side]}${h.through ? ', сквоз.' : ''}</td><td>${fmtL(u)}</td><td>${fmtL(v)}</td><td>${h.side === 'E' ? fmtL(h.z) : ''}</td><td>${fmt(h.dia)}</td><td>${fmt(h.dep)}</td><td class="muted">${esc(h.f)}</td></tr>`;
  }).join('');
  return `<table class="tbl"><thead><tr><th>№</th><th>Где</th><th>X</th><th>Y</th><th title="Для торцевых: от пласти B">Z</th><th>Ø</th><th>Глуб.</th><th>Крепёж</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function edgeTable(p) {
  const lg = edgeLegend(p);
  if (!lg.length) return '<p class="muted">Без кромки.</p>';
  return '<div class="legend">' + lg.map(m => `<span><i style="background:${m.color}"></i>${esc(m.mat)} ${m.t ? fmt(m.t) + ' мм' : ''} — ${fmt(m.len / 1000)} м</span>`).join('') + '</div>';
}

// ------------------------------------------------------------ криволинейные детали
// Криволинейная (фигурная) деталь: в контуре есть дуги/окружности, скосы, вырезы
// (внутренние контуры) или внешний контур — не прямоугольник (Г-образная, с пазом-выборкой).
export function isCurved(p) {
  if (p._curved !== undefined) return p._curved;
  const c = p.c || [];
  let r = false;
  if (c.length && p.outer && p.outer.length > 2) {
    if (c.some(e => e[0] === 'A' || e[0] === 'C')) r = true;
    else if ((p.loops || []).length > 1) r = true;
    else if (c.some(e => e[0] === 'L' && Math.abs(e[1] - e[3]) > 0.05 && Math.abs(e[2] - e[4]) > 0.05)) r = true;
    else r = corners(p.outer).length > 4;
  }
  p._curved = r;
  return r;
}

// Вершины контура без промежуточных точек на одной прямой.
function corners(pts) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (l > 1e-9 && Math.abs(cr) / l > 0.002) out.push(b);
  }
  return out;
}

const deg = r => r * 180 / Math.PI;
const fa = v => String(Math.round(v * 10) / 10).replace('.', ',') + '°';

// Сведения по элементам контура в координатах вида (u, v от левого нижнего угла).
export function contourInfo(p, mirror = false) {
  const vm = viewMap(p, mirror), res = [];
  (p.c || []).forEach((e, i) => {
    const it = { i: i + 1, t: e[0], e };
    if (e[0] === 'L') {
      it.a = vm.uv(e[1], e[2]); it.b = vm.uv(e[3], e[4]);
      it.len = Math.hypot(e[3] - e[1], e[4] - e[2]);
      let ang = deg(Math.atan2(it.b[1] - it.a[1], it.b[0] - it.a[0]));
      ang = Math.abs(ang); if (ang > 90) ang = 180 - ang;          // острый угол к горизонтали вида
      it.ang = ang;
      it.skew = ang > 0.05 && ang < 89.95;
    } else if (e[0] === 'A') {
      it.a = vm.uv(e[1], e[2]); it.b = vm.uv(e[3], e[4]); it.c = vm.uv(e[5], e[6]);
      it.r = Math.hypot(e[1] - e[5], e[2] - e[6]);
      it.len = elemLength(e);
      it.sweep = deg(it.len / Math.max(it.r, 1e-9));
      it.chord = Math.hypot(e[3] - e[1], e[4] - e[2]);
    } else if (e[0] === 'C') {
      it.c = vm.uv(e[1], e[2]); it.r = e[3]; it.len = 2 * Math.PI * e[3];
    }
    res.push(it);
  });
  return res;
}

// Вырезы — внутренние замкнутые контуры (окружности тоже).
export function cutoutsOf(p, mirror = false) {
  const vm = viewMap(p, mirror);
  const outerLoop = (p.loops || []).find(l => !l.circle);
  return (p.loops || []).filter(l => l !== outerLoop).map(l => {
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const q of l.pts) { const [u, v] = vm.uv(q[0], q[1]); u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v); }
    return { circle: l.circle, u0, v0, u1, v1, w: u1 - u0, h: v1 - v0, area: Math.abs(l.area) };
  });
}

// Пометки чертежа фигурной детали: номера элементов, R дуг, Ø окружностей, углы скосов,
// размеры вырезов, ординатные размеры вершин контура сверху и справа.
function contourMarks(p, vm, f, P) {
  const out = [], info = contourInfo(p, vm.mirror);
  const W = vm.W, H = vm.H, outer = p.outer;
  const blue = '#1864ab', tick = f * 0.08;
  const T = (x, y, txt, o = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${f * 0.95}" fill="${blue}" ${o}>${txt}</text>`;
  // направление «внутрь детали» от середины элемента (локальные координаты)
  // материал = внутри внешнего контура и вне вырезов: номера элементов ставим в материал
  const holesL = (p.loops || []).filter(l => l.pts !== outer).map(l => l.pts);
  const inMat = (x, y) => inPoly(x, y, outer) && !holesL.some(h => inPoly(x, y, h));
  const inward = (m, nx, ny) => inMat(m[0] + nx * 2, m[1] + ny * 2) ? [nx, ny] : [-nx, -ny];
  const us = [], vs = [];
  const many = info.length > 80;
  for (const it of info) {
    const e = it.e;
    if (it.t === 'L') {
      const m = [(e[1] + e[3]) / 2, (e[2] + e[4]) / 2], L = it.len || 1;
      const [ix, iy] = inward(m, -(e[4] - e[2]) / L, (e[3] - e[1]) / L);
      us.push(it.a[0], it.b[0]); vs.push(it.a[1], it.b[1]);
      if (it.len > f * 2.2 && !many) {
        const q = P(m[0] + ix * f * 1.1, m[1] + iy * f * 1.1);
        out.push(`<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${f * 0.72}" fill="#fff" stroke="${blue}" stroke-width="${tick}"/>` + T(q[0], q[1] + f * 0.33, it.i, 'text-anchor="middle"'));
      }
      if (it.skew) {
        const q = P(m[0] - ix * f * 1.5, m[1] - iy * f * 1.5);
        out.push(T(q[0], q[1] + f * 0.3, `${fmtL(it.len)} ∠${fa(it.ang)}`, 'text-anchor="middle" font-weight="bold"'));
      }
    } else if (it.t === 'A') {
      const pts = elemPoints(e), m = pts[Math.floor(pts.length / 2)];
      const dx = e[5] - m[0], dy = e[6] - m[1], d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
      us.push(it.a[0], it.b[0]); vs.push(it.a[1], it.b[1]);
      const pm = P(m[0], m[1]);
      // выноска радиуса: от дуги к центру (не дальше 3,5f), стрелка на дуге
      const ll = Math.min(it.r, f * 3.5), q = P(m[0] + nx * ll, m[1] + ny * ll);
      const a = f * 0.5, sx = (q[0] - pm[0]) / ll, sy = (q[1] - pm[1]) / ll;
      out.push(`<path d="M${pm[0].toFixed(1)} ${pm[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}" stroke="${blue}" stroke-width="${tick}"/>`);
      out.push(`<path d="M${pm[0].toFixed(1)} ${pm[1].toFixed(1)}l${(sx * a - sy * a / 3).toFixed(2)} ${(sy * a + sx * a / 3).toFixed(2)}l${(sy * a * 2 / 3).toFixed(2)} ${(-sx * a * 2 / 3).toFixed(2)}z" fill="${blue}"/>`);
      if (it.r < Math.max(W, H) * 0.6) {
        const c = P(e[5], e[6]), k = f * 0.5;
        out.push(`<path d="M${c[0] - k} ${c[1]}h${2 * k}M${c[0]} ${c[1] - k}v${2 * k}" stroke="${blue}" stroke-width="${tick}"/>`);
      }
      out.push(T(q[0] + sx * f * 0.3, q[1] + sy * f * 0.3 + f * 0.3, `R${fmtL(it.r)}${many ? '' : ' (' + it.i + ')'}`, `text-anchor="${sx < -0.3 ? 'end' : sx > 0.3 ? 'start' : 'middle'}" font-weight="bold"`));
    } else if (it.t === 'C') {
      const c = P(e[1], e[2]), k = f * 0.5;
      us.push(it.c[0]); vs.push(it.c[1]);
      out.push(`<path d="M${c[0] - k} ${c[1]}h${2 * k}M${c[0]} ${c[1] - k}v${2 * k}" stroke="${blue}" stroke-width="${tick}"/>`);
      out.push(T(c[0] + it.r * 0.72 + f * 0.2, c[1] - it.r * 0.72 - f * 0.2, `Ø${fmtL(it.r * 2)}`, 'font-weight="bold"'));
    }
  }
  // вырезы: размер посередине
  for (const z of cutoutsOf(p, vm.mirror)) {
    if (z.circle) continue;
    // две строки по центру выреза; шрифт уменьшаем, чтобы надпись поместилась внутри
    const l2 = `${fmtL(z.w)}×${fmtL(z.h)}`, fs = Math.max(f * 0.45, Math.min(f * 0.95, z.w * 0.9 / (0.56 * Math.max(5, l2.length)), z.h * 0.4));
    const cx = (z.u0 + z.u1) / 2, cy = H - (z.v0 + z.v1) / 2;
    // п.18 внутренние размеры выреза: стрелки по ширине и высоте внутри него (если вырез не крошечный)
    const ya = H - z.v1, yz = H - z.v0, ar = Math.min(f * 0.5, z.w * 0.12, z.h * 0.12);
    if (z.w > f * 3 && z.h > f * 3) {
      const yy = ya + Math.min(z.h * 0.22, f * 1.6), xx = z.u0 + Math.min(z.w * 0.22, f * 1.6), fz = Math.min(f * 0.9, z.h * 0.18, z.w * 0.18);
      out.push(`<g class="dmg"><path class="dml" d="M${z.u0.toFixed(1)} ${yy.toFixed(1)}H${z.u1.toFixed(1)}" stroke="${blue}" stroke-width="${tick}"/><path d="M${z.u0.toFixed(1)} ${yy.toFixed(1)}l${ar} ${-ar / 3}v${ar * 2 / 3}zM${z.u1.toFixed(1)} ${yy.toFixed(1)}l${-ar} ${-ar / 3}v${ar * 2 / 3}z" fill="${blue}"/>`
        + `<text x="${cx.toFixed(1)}" y="${(yy - fz * 0.25).toFixed(1)}" font-size="${fz.toFixed(2)}" fill="${blue}" text-anchor="middle">${fmtL(z.w)}</text></g>`);
      out.push(`<g class="dmg"><path class="dml" d="M${xx.toFixed(1)} ${ya.toFixed(1)}V${yz.toFixed(1)}" stroke="${blue}" stroke-width="${tick}"/><path d="M${xx.toFixed(1)} ${ya.toFixed(1)}l${-ar / 3} ${ar}h${ar * 2 / 3}zM${xx.toFixed(1)} ${yz.toFixed(1)}l${-ar / 3} ${-ar}h${ar * 2 / 3}z" fill="${blue}"/>`
        + `<text transform="translate(${(xx + fz * 0.95).toFixed(1)} ${cy.toFixed(1)}) rotate(-90)" font-size="${fz.toFixed(2)}" fill="${blue}" text-anchor="middle">${fmtL(z.h)}</text></g>`);
      out.push(`<text x="${cx.toFixed(1)}" y="${(cy + fs * 0.4).toFixed(1)}" font-size="${fs.toFixed(2)}" fill="${blue}" text-anchor="middle" font-weight="bold">вырез</text>`);
    } else {
      out.push(`<text x="${cx.toFixed(1)}" y="${(cy - fs * 0.15).toFixed(1)}" font-size="${fs.toFixed(2)}" fill="${blue}" text-anchor="middle" font-weight="bold">вырез</text>`);
      out.push(`<text x="${cx.toFixed(1)}" y="${(cy + fs * 0.95).toFixed(1)}" font-size="${fs.toFixed(2)}" fill="${blue}" text-anchor="middle" font-weight="bold">${l2}</text>`);
    }
    us.push(z.u0, z.u1); vs.push(z.v0, z.v1);
  }
  // ординаты вершин контура: X — над деталью, Y — справа
  const uniq = arr => { const s = [...new Set(arr.map(v => Math.round(v * 10) / 10))].sort((a, b) => a - b); return s.filter((v, i) => i === 0 || v - s[i - 1] > 0.2); };
  const rowU = [-f * 1.2, -f * 5.6], rowV = [W + f * 1.2, W + f * 5.6];
  let lastU = [-Infinity, -Infinity], lastV = [-Infinity, -Infinity];
  for (const u of uniq(us)) {
    let r = u - lastU[0] >= f * 1.2 ? 0 : (u - lastU[1] >= f * 1.2 ? 1 : 0);
    lastU[r] = u;
    out.push(`<path d="M${u} 0V${rowU[r]}" stroke="${blue}" stroke-opacity=".55" stroke-width="${tick}" stroke-dasharray="${f * 0.2} ${f * 0.15}"/>`);
    out.push(`<text transform="translate(${u + f * 0.3} ${rowU[r] - f * 0.3}) rotate(-90)" font-size="${f * 0.95}" fill="${blue}">${fmtL(u)}</text>`);
  }
  for (const v of uniq(vs)) {
    const y = H - v;
    let r = v - lastV[0] >= f * 1.2 ? 0 : (v - lastV[1] >= f * 1.2 ? 1 : 0);
    lastV[r] = v;
    out.push(`<path d="M${W} ${y}H${rowV[r]}" stroke="${blue}" stroke-opacity=".55" stroke-width="${tick}" stroke-dasharray="${f * 0.2} ${f * 0.15}"/>`);
    out.push(`<text x="${rowV[r] + f * 0.3}" y="${y + f * 0.3}" font-size="${f * 0.95}" fill="${blue}">${fmtL(v)}</text>`);
  }
  return out.join('');
}

// Таблица элементов контура фигурной детали.
export function contourTable(p, mirror = false) {
  const info = contourInfo(p, mirror);
  if (!info.length) return '';
  const xy = q => q ? `${fmtL(q[0])}; ${fmtL(q[1])}` : '';
  const name = { L: 'Прямая', A: 'Дуга', C: 'Окружность' };
  const rows = info.map(it => `<tr><td>${it.i}</td><td>${name[it.t] || it.t}${it.skew ? ' (скос)' : ''}</td><td>${xy(it.a)}</td><td>${xy(it.b)}</td><td>${fmtL(it.len)}</td>` +
    `<td>${it.r ? (it.t === 'C' ? 'Ø' + fmtL(it.r * 2) : 'R' + fmtL(it.r)) : ''}</td><td>${it.c ? xy(it.c) : ''}</td>` +
    `<td>${it.t === 'L' ? fa(it.ang) : it.t === 'A' ? fa(it.sweep) : ''}</td><td>${it.t === 'A' ? fmtL(it.chord) : ''}</td></tr>`).join('');
  return `<table class="tbl ctbl"><thead><tr><th>№</th><th>Элемент</th><th>Начало X; Y</th><th>Конец X; Y</th><th>Длина</th><th>R / Ø</th><th>Центр X; Y</th><th title="Прямая — угол к горизонтали вида; дуга — центральный угол">Угол</th><th>Хорда</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// Внутренние углы между соседними прямыми внешнего контура (скосы, Г-образные выборки).
export function cornerAngles(p, mirror = false) {
  const vm = viewMap(p, mirror), c = corners(p.outer || []), res = [];
  const n = c.length;
  for (let i = 0; i < n; i++) {
    const a = c[(i + n - 1) % n], b = c[i], d = c[(i + 1) % n];
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [d[0] - b[0], d[1] - b[1]];
    let ang = deg(Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1)))));
    // вогнутая вершина (внутренний угол > 180°)
    const mid = [b[0] + (v1[0] / Math.hypot(...v1) + v2[0] / Math.hypot(...v2)) * 0.5, b[1] + (v1[1] / Math.hypot(...v1) + v2[1] / Math.hypot(...v2)) * 0.5];
    if (!inPoly(mid[0], mid[1], p.outer)) ang = 360 - ang;
    if (Math.abs(ang - 90) < 0.05) continue;
    // только вершины, где сходятся две прямые (точки разбивки дуг не в счёт)
    const nL = (p.c || []).filter(e => e[0] === 'L' && ((Math.abs(e[1] - b[0]) < 0.6 && Math.abs(e[2] - b[1]) < 0.6) || (Math.abs(e[3] - b[0]) < 0.6 && Math.abs(e[4] - b[1]) < 0.6))).length;
    if (nL < 2) continue;
    res.push({ uv: vm.uv(b[0], b[1]), ang });
  }
  return res;
}

export function cutoutTable(p, mirror = false, corners = true) {
  const zs = cutoutsOf(p, mirror);
  const ca = corners ? cornerAngles(p, mirror) : [];
  let h = '';
  if (zs.length) h += `<h3>Вырезы</h3><table class="tbl"><thead><tr><th>№</th><th>Тип</th><th>X от левого края</th><th>Y от нижнего края</th><th>Ширина</th><th>Высота</th><th>До правого</th><th>До верхнего</th></tr></thead><tbody>` +
    zs.map((z, i) => `<tr><td>${i + 1}</td><td>${z.circle ? 'Круглый Ø' + fmtL(z.w) : 'Фигурный'}</td><td>${fmtL(z.u0)}</td><td>${fmtL(z.v0)}</td><td>${fmtL(z.w)}</td><td>${fmtL(z.h)}</td><td>${fmtL(viewMap(p, mirror).W - z.u1)}</td><td>${fmtL(viewMap(p, mirror).H - z.v1)}</td></tr>`).join('') + '</tbody></table>';
  if (ca.length) h += `<h3>Углы контура</h3><table class="tbl"><thead><tr><th>Вершина X; Y</th><th>Внутренний угол</th></tr></thead><tbody>` +
    ca.map(c => `<tr><td>${fmtL(c.uv[0])}; ${fmtL(c.uv[1])}</td><td>${fa(c.ang)}</td></tr>`).join('') + '</tbody></table>';
  return h;
}
