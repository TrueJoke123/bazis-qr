// Разрезы фрезеровок, пазов и выборок детали — по её 3D-сетке.
// Скрипт Базиса пазы отдельно не выгружает (только названия), но деталь с пазами приходит сеткой (p.mesh),
// в которой паз уже вырезан. Дно паза — горизонтальные треугольники между пластями. По каждому такому дну
// строим разрез поперёк паза: сечение сетки плоскостью, штриховка, ширина и глубина паза, отступ от края.

const EPS = 0.05;

// Сечение сетки плоскостью axis = c (axis 0 — x, 1 — y). Отрезки в координатах (u, z), u — другая ось пласти.
function slice(v, f, axis, c) {
  const segs = [], ua = 1 - axis;
  for (let i = 0; i < f.length; i += 3) {
    const pts = [];
    for (let k = 0; k < 3; k++) {
      const a = f[i + k] * 3, b = f[i + (k + 1) % 3] * 3;
      const sa = v[a + axis] - c, sb = v[b + axis] - c;
      if ((sa > 0) === (sb > 0)) continue;
      const t = sa / (sa - sb);
      pts.push([v[a + ua] + (v[b + ua] - v[a + ua]) * t, v[a + 2] + (v[b + 2] - v[a + 2]) * t]);
    }
    if (pts.length === 2 && Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) > 1e-4) segs.push(pts);
  }
  return segs;
}
// Отрезки → замкнутые контуры (для штриховки).
function loops(segs) {
  const key = p => Math.round(p[0] * 50) + ',' + Math.round(p[1] * 50);
  const adj = new Map();
  segs.forEach((s, i) => { for (const e of [0, 1]) { const k = key(s[e]); if (!adj.has(k)) adj.set(k, []); adj.get(k).push([i, e]); } });
  const used = new Set(), out = [];
  for (let i = 0; i < segs.length; i++) {
    if (used.has(i)) continue;
    used.add(i); const L = [segs[i][0], segs[i][1]];
    for (let guard = 0; guard < segs.length; guard++) {
      const nx = (adj.get(key(L[L.length - 1])) || []).find(([j]) => !used.has(j)); if (!nx) break;
      used.add(nx[0]); L.push(segs[nx[0]][1 - nx[1]]);
    }
    if (L.length > 3) out.push(L);
  }
  return out;
}
const inside = (polys, u, z) => {
  let c = false;
  for (const P of polys) for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > z) !== (yj > z) && u < (xj - xi) * (z - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
};

// Донья пазов: горизонтальные треугольники строго между пластями, сгруппированные по касанию и уровню.
function bottoms(v, f, z0, z1) {
  const tri = [];
  for (let i = 0; i < f.length; i += 3) {
    const a = f[i] * 3, b = f[i + 1] * 3, c = f[i + 2] * 3, z = v[a + 2];
    if (Math.abs(v[b + 2] - z) > EPS || Math.abs(v[c + 2] - z) > EPS || z < z0 + 0.3 || z > z1 - 0.3) continue;
    const xs = [v[a], v[b], v[c]], ys = [v[a + 1], v[b + 1], v[c + 1]];
    const ar = Math.abs((xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0])) / 2;
    if (ar < 0.5) continue;
    tri.push({ z, i, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
  }
  const up = tri.map((_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < tri.length; i++) for (let j = i + 1; j < tri.length; j++) {
    const a = tri[i], b = tri[j];
    if (Math.abs(a.z - b.z) > 0.1 || a.x0 > b.x1 + 0.5 || b.x0 > a.x1 + 0.5 || a.y0 > b.y1 + 0.5 || b.y0 > a.y1 + 0.5) continue;
    up[root(i)] = root(j);
  }
  const g = new Map();
  for (let i = 0; i < tri.length; i++) {
    const r = root(i), t = tri[i], o = g.get(r);
    if (!o) g.set(r, { ...t, f: [t.i] }); else { o.f.push(t.i); o.x0 = Math.min(o.x0, t.x0); o.x1 = Math.max(o.x1, t.x1); o.y0 = Math.min(o.y0, t.y0); o.y1 = Math.max(o.y1, t.y1); }
  }
  return [...g.values()];
}

const r1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
const SCALES = [10, 8, 5, 4, 3, 2.5, 2, 1.5, 1, 0.75, 0.5, 0.4, 0.25];
let uid = 0;

// Разрезы детали: [{ svg, text, sig }]. Пусто, если у детали нет сетки или пазов в ней.
// п.19 план детали сверху: деталь, где на ней паз/выборка, длина обработки и отступы от всех краёв, мм
function planSvg(X, Y, b, upOpen) {
  if (Y[1] - Y[0] > X[1] - X[0]) { [X, Y] = [Y, X]; b = { x0: b.y0, x1: b.y1, y0: b.x0, y1: b.x1 }; }   // длинная сторона — по горизонтали
  const L = X[1] - X[0], W = Y[1] - Y[0]; if (!(L > 1 && W > 1)) return '';
  const k = Math.min(96 / L, 34 / W), PX = 13, PY = 8, w = L * k, h = W * k;
  const x = u => PX + (u - X[0]) * k, y = v => PY + (Y[1] - v) * k;
  const gx0 = x(Math.max(X[0], b.x0)), gx1 = x(Math.min(X[1], b.x1)), gy0 = y(Math.min(Y[1], b.y1)), gy1 = y(Math.max(Y[0], b.y0));
  const n = v => String(Math.round(v * 10) / 10).replace('.', ',');
  const T = (tx, ty, t, rot) => `<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" class="dt"${rot ? ` transform="rotate(-90 ${tx.toFixed(2)} ${ty.toFixed(2)})"` : ''}>${t}</text>`;
  const hl = (x1, x2, yy, t, up, sl) => Math.abs(x2 - x1) < 0.3 ? '' : `<g class="dmg${sl ? ' slot' : ''}"><line x1="${x1.toFixed(2)}" y1="${yy.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${yy.toFixed(2)}" class="dm"/>${T((x1 + x2) / 2, yy + (up ? -0.9 : 3), t)}</g>`;
  const vl = (y1, y2, xx, t, lf, sl) => Math.abs(y2 - y1) < 0.3 ? '' : `<g class="dmg${sl ? ' slot' : ''}"><line x1="${xx.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${xx.toFixed(2)}" y2="${y2.toFixed(2)}" class="dm"/>${T(xx + (lf ? -0.9 : 3), (y1 + y2) / 2, t, 1)}</g>`;
  const along = (b.x1 - b.x0) >= (b.y1 - b.y0);
  let g = `<rect x="${PX}" y="${PY}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#fff" stroke="#111" stroke-width=".35"/>`
    + `<rect x="${gx0.toFixed(2)}" y="${gy0.toFixed(2)}" width="${Math.max(0.4, gx1 - gx0).toFixed(2)}" height="${Math.max(0.4, gy1 - gy0).toFixed(2)}" fill="#ffd8a8" stroke="#e8590c" stroke-width=".3"${upOpen ? '' : ' stroke-dasharray="1 .6"'}/>`;
  // габарит детали снизу и слева
  g += hl(PX, PX + w, PY + h + 5.5, n(L)) + vl(PY, PY + h, PX - 6, n(W), 1);
  // отступы паза от краёв: сверху — по длине, справа — по ширине
  const ty = PY - 2.2, rx = PX + w + 2.2;
  g += hl(PX, gx0, ty, n(Math.max(X[0], b.x0) - X[0]), 1) + hl(gx0, gx1, ty, n(Math.min(X[1], b.x1) - Math.max(X[0], b.x0)), 1, 1) + hl(gx1, PX + w, ty, n(X[1] - Math.min(X[1], b.x1)), 1);
  g += vl(PY, gy0, rx, n(Y[1] - Math.min(Y[1], b.y1))) + vl(gy0, gy1, rx, n(Math.min(Y[1], b.y1) - Math.max(Y[0], b.y0)), 0, 1) + vl(gy1, PY + h, rx, n(Math.max(Y[0], b.y0) - Y[0]));
  const VW = PX + w + 9, VH = PY + h + 8.5;
  return `<svg class="cutsec cutplan" viewBox="0 0 ${VW.toFixed(1)} ${VH.toFixed(1)}" style="width:${VW.toFixed(1)}mm"><title>${along ? 'Обработка вдоль длины' : 'Обработка поперёк'}${upOpen ? '' : ' (с обратной стороны)'}</title>${g}</svg>`;
}

export function cutSections(p, max = 4) {
  const m = p && p.mesh; if (!m || !m.v || !m.f || !m.v.length) return [];
  const v = m.v, f = m.f;
  let z0 = Infinity, z1 = -Infinity, X = [Infinity, -Infinity], Y = [Infinity, -Infinity];
  for (let i = 0; i < v.length; i += 3) {
    z0 = Math.min(z0, v[i + 2]); z1 = Math.max(z1, v[i + 2]);
    X[0] = Math.min(X[0], v[i]); X[1] = Math.max(X[1], v[i]); Y[0] = Math.min(Y[0], v[i + 1]); Y[1] = Math.max(Y[1], v[i + 1]);
  }
  const T = z1 - z0; if (!(T > 1)) return [];
  const out = [], seen = new Map();
  for (const b of bottoms(v, f, z0, z1).sort((a, c) => (c.x1 - c.x0) * (c.y1 - c.y0) - (a.x1 - a.x0) * (a.y1 - a.y0))) {
    // плоскость разреза — поперёк длинной стороны паза, через его середину
    const axis = (b.x1 - b.x0) >= (b.y1 - b.y0) ? 0 : 1;
    const c = (axis ? (b.y0 + b.y1) : (b.x0 + b.x1)) / 2 + 0.0137;
    const segs = slice(v, f, axis, c); if (segs.length < 3) continue;
    const polys = loops(segs);
    const U = axis ? [X[0], X[1]] : [Y[0], Y[1]];
    // ширина паза в месте разреза — по сечению самого дна
    const bf = []; for (const i of b.f) bf.push(f[i], f[i + 1], f[i + 2]);
    const bu = slice(v, bf, axis, c).flat().map(q => q[0]); if (!bu.length) continue;
    const ua = Math.min(...bu), ub = Math.max(...bu), um = (ua + ub) / 2;
    const w = ub - ua; if (!(w > 0.5)) continue;
    // открыт паз вверх (к верхней пласти) или вниз: над/под дном — пусто
    const upOpen = !inside(polys, um, b.z + 0.3), dnOpen = !inside(polys, um, b.z - 0.3);
    if (upOpen === dnOpen) continue;
    const d = upOpen ? z1 - b.z : b.z - z0;
    const e = Math.min(ua - U[0], U[1] - ub);
    const kind = w > 60 && (axis ? b.y1 - b.y0 : b.x1 - b.x0) > 60 ? 'выборка' : e < 0.6 ? 'четверть' : 'паз';
    const sig = [kind, Math.round(w * 2), Math.round(d * 2), Math.round(e)].join('|');
    if (seen.has(sig)) { seen.get(sig).n++; continue; }
    // окна показа: у краёв паза (широкий паз — с разрывом посередине), край детали рядом — тоже показываем
    const M = Math.max(10, Math.min(30, T * 1.4));
    let win = w <= 50 ? [[ua - M, ub + M]] : [[ua - M, ua + M], [ub - M, ub + M]];
    win = win.map(([a, z]) => [a - U[0] < M * 1.6 ? U[0] - 2 : Math.max(U[0] - 2, a), U[1] - z < M * 1.6 ? U[1] + 2 : Math.min(U[1] + 2, z)]);
    const W = win.reduce((s, x) => s + x[1] - x[0], 0) + (win.length - 1) * 6 / 1;
    const s = SCALES.find(k => W * k <= 118 && T * k <= 34) || 0.25;
    const id = 'kh' + (++uid), GAP = 7, PX = 6, PY = 9;
    const H = T * s;
    let x = PX, body = '';
    const zy = z => PY + (z1 - z) * s;
    const pathOf = (a, ox) => polys.map(P => 'M' + P.map(q => `${(ox + (q[0] - a) * s).toFixed(2)} ${zy(q[1]).toFixed(2)}`).join('L') + 'Z').join('');
    const pos = [];
    win.forEach(([a, z], i) => {
      const wpx = (z - a) * s, cid = `${id}c${i}`;
      body += `<clipPath id="${cid}"><rect x="${x.toFixed(2)}" y="${PY - 2}" width="${wpx.toFixed(2)}" height="${(H + 4).toFixed(2)}"/></clipPath>`
        + `<path clip-path="url(#${cid})" d="${pathOf(a, x)}" fill="url(#${id})" fill-rule="evenodd" stroke="#111" stroke-width=".35"/>`;
      const brk = xx => `<path d="M${xx.toFixed(2)} ${PY - 2}l1.2 ${(H + 4) * 0.3}l-2.4 ${(H + 4) * 0.2}l1.2 ${(H + 4) * 0.5}" fill="none" stroke="#666" stroke-width=".25"/>`;
      if (a > U[0]) body += brk(x); if (z < U[1]) body += brk(x + wpx);
      pos.push({ a, z, x });
      x += wpx + GAP;
    });
    const xOf = u => { const o = pos.find(q => u >= q.a - 0.01 && u <= q.z + 0.01) || pos[0]; return o.x + (u - o.a) * s; };
    // размеры: ширина над открытой стороной, глубина — рядом со стенкой, отступ от ближнего края
    const yFace = upOpen ? PY : PY + H, ydim = upOpen ? PY - 4.5 : PY + H + 4.5, yb = zy(b.z);
    const dim = (x1, y1, x2, y2, t, tx, ty) => `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" class="dm"/>`
      + `<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" class="dt">${t}</text>`;
    const xa = xOf(ua), xb = xOf(ub);
    body += `<line x1="${xa.toFixed(2)}" y1="${yFace}" x2="${xa.toFixed(2)}" y2="${ydim}" class="ex"/><line x1="${xb.toFixed(2)}" y1="${yFace}" x2="${xb.toFixed(2)}" y2="${ydim}" class="ex"/>`;
    body += w <= 50 ? dim(xa, ydim, xb, ydim, r1(w), (xa + xb) / 2, upOpen ? ydim - 1 : ydim + 3.2) : `<text x="${((xa + xb) / 2).toFixed(2)}" y="${(upOpen ? ydim - 1 : ydim + 3.2).toFixed(2)}" class="dt">${r1(w)}</text>`;
    const xd = xb + 3.5;
    body += dim(xd, yFace, xd, yb, r1(d), xd + 1.2, (yFace + yb) / 2 + 1.1).replace('class="dt"', 'class="dt l"');
    if (e > 0.6 && e < 2 * M) {
      const left = ua - U[0] <= U[1] - ub, xe = left ? xOf(U[0]) : xOf(U[1]), xg = left ? xa : xb, yy = upOpen ? PY + H + 4.5 : PY - 4.5;
      body += `<line x1="${xe.toFixed(2)}" y1="${(upOpen ? PY + H : PY)}" x2="${xe.toFixed(2)}" y2="${yy}" class="ex"/><line x1="${xg.toFixed(2)}" y1="${(upOpen ? PY + H : PY)}" x2="${xg.toFixed(2)}" y2="${yy}" class="ex"/>`
        + dim(xe, yy, xg, yy, r1(e), (xe + xg) / 2, upOpen ? yy + 3.2 : yy - 1);
    }
    const VW = Math.max(x - GAP + PX + 8, 40), VH = H + PY * 2 + 1;
    const svg = `<svg class="cutsec" viewBox="0 0 ${VW.toFixed(1)} ${VH.toFixed(1)}" style="width:${VW.toFixed(1)}mm">`
      + `<defs><pattern id="${id}" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="2" stroke="#555" stroke-width=".22"/></pattern></defs>${body}</svg>`;
    let plan = ''; try { plan = planSvg(X, Y, b, upOpen); } catch (x) { console.warn('plan', x); }
    const o = { svg, plan, kind, w, d, e, scale: s, along: axis ? 'Y' : 'X', n: 1, sig, vw: VW, vh: VH };
    seen.set(sig, o); out.push(o);
    if (out.length >= max) break;
  }
  for (const o of out) o.text = `${o.kind === 'выборка' ? 'Выборка' : o.kind === 'четверть' ? 'Четверть' : 'Паз'} ${r1(o.w)} × ${r1(o.d)} мм${o.e > 0.6 ? ', от края ' + r1(o.e) : ''}${o.n > 1 ? ' — ' + o.n + ' шт.' : ''} · М ${String(o.scale).replace('.', ',')}:1`;
  return out;
}

// Прямоугольные пазы, четверти и выборки детали для программы ЧПУ (cnc.js):
// [{ x0, y0, x1, y1, d — глубина, up — открыт к верхней пласти (z1), rect — прямоугольный ли }], координаты детали.
export function grooves(p) {
  const m = p && p.mesh; if (!m || !m.v || !m.f || !m.v.length) return [];
  const v = m.v, f = m.f; let z0 = Infinity, z1 = -Infinity;
  for (let i = 2; i < v.length; i += 3) { z0 = Math.min(z0, v[i]); z1 = Math.max(z1, v[i]); }
  if (!(z1 - z0 > 1)) return [];
  const out = [];
  for (const b of bottoms(v, f, z0, z1)) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0; if (w < 0.5 || h < 0.5) continue;
    let area = 0; for (const i of b.f) { const [A, B, C] = [f[i] * 3, f[i + 1] * 3, f[i + 2] * 3]; area += Math.abs((v[B] - v[A]) * (v[C + 1] - v[A + 1]) - (v[C] - v[A]) * (v[B + 1] - v[A + 1])) / 2; }
    const axis = w >= h ? 0 : 1, c = (axis ? b.y0 + b.y1 : b.x0 + b.x1) / 2 + 0.0137, segs = slice(v, f, axis, c); if (segs.length < 3) continue;
    const bf = []; for (const i of b.f) bf.push(f[i], f[i + 1], f[i + 2]);
    const bu = slice(v, bf, axis, c).flat().map(q => q[0]); if (!bu.length) continue;
    const polys = loops(segs), um = (Math.min(...bu) + Math.max(...bu)) / 2, up = !inside(polys, um, b.z + 0.3), dn = !inside(polys, um, b.z - 0.3);
    if (up === dn) continue;
    out.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, d: up ? z1 - b.z : b.z - z0, up, rect: area > w * h * 0.97 });
  }
  return out;
}
