// «Показать присадку»: карта присадки одной детали — пласть A, пласть B и торцы с отверстиями.
// У каждого отверстия — обозначение (номер группы крепежа), в легенде — название крепежа, Ø и глубина.
// Размеры: ординаты каждого отверстия от левого нижнего угла вида (по X снизу, по Y слева), габариты.
// Подписи размеров раздвигаются, чтобы не налезали друг на друга.
import { fmt, fmtL, esc } from './model.js';
import { viewMap, grainMarks, grainNote } from './drawing.js';

const COLORS = ['#d9480f', '#1971c2', '#2f9e44', '#9c36b5', '#e67700', '#0c8599', '#c2255c', '#5c940d', '#3b5bdb', '#a61e4d'];
const cleanName = s => String(s || '').split(/[\r\n]/)[0].trim();
const SIDE = { A: 'пласть A', B: 'пласть B', E: 'торец' };

// Группы: одинаковый крепёж + Ø + глубина + сторона → одно обозначение.
function groups(p) {
  const map = new Map(), list = [];
  p.holes.forEach((h, i) => {
    const name = cleanName(h.f) || 'Отверстие';
    const key = [name, h.dia, h.dep, h.side, h.through ? 1 : 0].join('|');
    let g = map.get(key);
    if (!g) { g = { key, name, dia: h.dia, dep: h.dep, side: h.side, through: h.through, n: 0, no: 0, color: '' }; map.set(key, g); list.push(g); }
    g.n++; h._g = g; h._i = i + 1;
  });
  const ord = { A: 0, B: 1, E: 2 };
  list.sort((a, b) => ord[a.side] - ord[b.side] || b.dia - a.dia || a.name.localeCompare(b.name));
  list.forEach((g, i) => { g.no = i + 1; g.color = COLORS[i % COLORS.length]; });
  return list;
}

// Торец, в который сверлится отверстие: по направлению сверления на виде A.
function edgeOf(vm, h) {
  const [du, dv] = vm.dir(h.dx, h.dy);
  if (dv > 0.7) return 'b';
  if (dv < -0.7) return 't';
  if (du > 0.7) return 'l';
  if (du < -0.7) return 'r';
  return '';
}

// Раскладка подписей вдоль оси: каждая не ближе gap к соседней, по возможности над своей точкой.
function spread(vals, gap) {
  const idx = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
  const cl = [];
  for (const i of idx) {
    cl.push({ ids: [i], sum: vals[i] });
    for (;;) {
      const n = cl.length; if (n < 2) break;
      const a = cl[n - 2], b = cl[n - 1];
      const sa = a.sum / a.ids.length - (a.ids.length - 1) * gap / 2, sb = b.sum / b.ids.length - (b.ids.length - 1) * gap / 2;
      if (sa + a.ids.length * gap <= sb + 1e-9) break;
      a.ids.push(...b.ids); a.sum += b.sum; cl.pop();
    }
  }
  const out = new Array(vals.length);
  for (const c of cl) {
    const s = c.sum / c.ids.length - (c.ids.length - 1) * gap / 2;
    c.ids.forEach((id, k) => { out[id] = s + k * gap; });
  }
  return out;
}

const uniq = (arr, tol = 0.05) => {
  const s = [...arr].sort((a, b) => a - b), r = [];
  for (const v of s) if (!r.length || Math.abs(v - r[r.length - 1]) > tol) r.push(v);
  return r;
};

// Один вид: рамка W×H (или контур детали), отверстия-окружности, ординаты и габариты.
// pts — [{u, v, r, g, through, tip}], u/v — от левого нижнего угла вида.
function viewSVG({ W, H, f, pts, title, outline, note, grain }) {
  const tick = f * 0.08, gap = f * 1.15;
  const xs = uniq(pts.map(o => o.u)), ys = uniq(pts.map(o => o.v));
  const padL = f * 4 + (ys.length ? f * 4.2 : f * 1.5), padB = f * 4 + (xs.length ? f * 4.6 : f * 1.5), padT = f * (note ? 3.9 : 2.6), padR = f * 2;
  const Y = v => H - v;
  const o = [];
  const vbW = W + padL + padR;
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" class="drw dr-view" data-vbw="${vbW.toFixed(2)}" viewBox="${-padL} ${-padT} ${W + padL + padR} ${H + padT + padB}" font-family="'GOST A', 'Arial Narrow', Arial, sans-serif">`);
  o.push(`<rect x="${-padL}" y="${-padT}" width="${W + padL + padR}" height="${H + padT + padB}" fill="#fff"/>`);
  o.push(`<text x="${-padL + f * 0.4}" y="${-padT + f * 1.4}" font-size="${f * 1.1}" font-weight="bold" fill="#212529">${esc(title)}</text>`);
  if (note) o.push(`<text x="${-padL + f * 0.4}" y="${-padT + f * 2.75}" font-size="${f * 0.85}" fill="#868e96">${esc(note)}</text>`);
  o.push(outline ? outline(Y) : `<rect x="0" y="0" width="${W}" height="${H}" fill="#f8f9fa" stroke="#111" stroke-width="${f * 0.12}"/>`);
  if (grain) o.push(grain(-padL + f * 0.4, H + padB - f * 0.3));
  // базовый угол — начало координат ординат
  o.push(`<circle cx="0" cy="${H}" r="${f * 0.32}" fill="#fff" stroke="#212529" stroke-width="${tick * 1.4}"/><text x="${-f * 0.5}" y="${H + f * 1.25}" font-size="${f * 0.85}" text-anchor="end" fill="#212529">0</text>`);

  // ординаты по X (снизу)
  const yB = H + f * 1.3, yT = yB + f * 1.4, lx = spread(xs, gap);
  xs.forEach((x, i) => {
    const top = Math.max(...pts.filter(q => Math.abs(q.u - x) <= 0.05).map(q => q.v + q.r));
    o.push(`<path d="M${x} ${Y(Math.min(top, H))}V${yB}L${lx[i]} ${yT}" fill="none" stroke="#adb5bd" stroke-width="${tick}" stroke-dasharray="${f * 0.25} ${f * 0.15}"/>`);
    o.push(`<text transform="translate(${lx[i] + f * 0.32} ${yT + f * 0.25}) rotate(90)" font-size="${f * 0.95}" fill="#212529">${fmtL(x)}</text>`);
  });
  // ординаты по Y (слева)
  const xB = -f * 1.3, xT = xB - f * 1.4, ly = spread(ys, gap);
  ys.forEach((v, i) => {
    const left = Math.min(...pts.filter(q => Math.abs(q.v - v) <= 0.05).map(q => q.u - q.r));
    o.push(`<path d="M${Math.max(left, 0)} ${Y(v)}H${xB}L${xT} ${Y(ly[i])}" fill="none" stroke="#adb5bd" stroke-width="${tick}" stroke-dasharray="${f * 0.25} ${f * 0.15}"/>`);
    o.push(`<text x="${xT - f * 0.3}" y="${Y(ly[i]) + f * 0.33}" font-size="${f * 0.95}" text-anchor="end" fill="#212529">${fmtL(v)}</text>`);
  });

  // отверстия: цвет и номер группы, сквозные — с крестом
  for (const q of pts) {
    const cx = q.u, cy = Y(q.v), r = Math.max(q.r, f * 0.12);
    o.push(`<g><title>${esc(q.tip)}</title><circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r}" fill="${q.g.color}" fill-opacity=".18" stroke="${q.g.color}" stroke-width="${f * 0.12}"/>`);
    if (q.through) o.push(`<path d="M${cx - r} ${cy}H${cx + r}M${cx} ${cy - r}V${cy + r}" stroke="${q.g.color}" stroke-width="${f * 0.08}"/>`);
    o.push(`<text x="${(cx + r * 0.75 + f * 0.15).toFixed(2)}" y="${(cy - r * 0.75 - f * 0.12).toFixed(2)}" font-size="${f * 0.8}" font-weight="bold" fill="${q.g.color}">${q.g.no}</text></g>`);
  }

  // габариты
  const yd = H + padB - f * 1.2, xd = -padL + f * 1.2, a = f * 0.55;
  o.push(`<path d="M0 ${H}V${yd + f * 0.4}M${W} ${H}V${yd + f * 0.4}M0 0H${xd - f * 0.4}M0 ${H}H${xd - f * 0.4}" stroke="#ced4da" stroke-width="${tick}"/>`);
  o.push(`<path d="M0 ${yd}H${W}" stroke="#212529" stroke-width="${tick * 1.4}"/><path d="M0 ${yd}l${a} ${-a / 3}v${a * 2 / 3}zM${W} ${yd}l${-a} ${-a / 3}v${a * 2 / 3}z" fill="#212529"/>`);
  o.push(`<text x="${W / 2}" y="${yd - f * 0.35}" font-size="${f * 1.15}" text-anchor="middle" font-weight="bold">${fmtL(W)}</text>`);
  o.push(`<path d="M${xd} 0V${H}" stroke="#212529" stroke-width="${tick * 1.4}"/><path d="M${xd} 0l${-a / 3} ${a}h${a * 2 / 3}zM${xd} ${H}l${-a / 3} ${-a}h${a * 2 / 3}z" fill="#212529"/>`);
  o.push(`<text transform="translate(${xd - f * 0.35} ${H / 2}) rotate(-90)" font-size="${f * 1.15}" text-anchor="middle" font-weight="bold">${fmtL(H)}</text>`);
  o.push('</svg>');
  return o.join('');
}

// Контур детали на виде (для фигурных деталей — настоящий контур, с вырезами).
function partOutline(p, vm, f) {
  return Y => {
    const loops = (p.loops && p.loops.length ? p.loops.map(l => l.pts) : [p.outer]).filter(l => l && l.length > 2);
    if (!loops.length) return `<rect x="0" y="0" width="${vm.W}" height="${vm.H}" fill="#f8f9fa" stroke="#111" stroke-width="${f * 0.12}"/>`;
    const d = loops.map(l => 'M' + l.map(q => { const [u, v] = vm.uv(q[0], q[1]); return u.toFixed(2) + ' ' + Y(v).toFixed(2); }).join('L') + 'Z').join('');
    return `<path d="${d}" fill="#f8f9fa" fill-rule="evenodd" stroke="#111" stroke-width="${f * 0.12}" stroke-linejoin="round"/>`;
  };
}

export function hasDrill(p) { return !!(p && p.holes && p.holes.length); }

// Лист «Присадка» для окна чертежа.
export function drillSheet(p) {
  if (!hasDrill(p)) return '<p class="muted">На детали нет присадки.</p>';
  const gl = groups(p);
  const vA = viewMap(p, false), vB = viewMap(p, true);
  const D = Math.max(vA.W, vA.H), f = Math.max(Math.min(9, D / 14), D / 42, 0.4);
  const tip = (h, extra = '') => `${h._g.no}. ${h._g.name} · Ø${fmt(h.dia)} × ${fmt(h.dep)}${h.through ? ' сквозное' : ''} · ${SIDE[h.side]}${extra}`;
  const views = [];

  // пласти
  for (const [side, vm, title] of [['A', vA, 'Пласть A (лицевая)'], ['B', vB, 'Пласть B (обратная, вид с этой стороны)']]) {
    const hs = p.holes.filter(h => h.side === side || (h.side !== 'E' && h.through));
    if (!hs.length) continue;
    const pts = hs.map(h => { const [u, v] = vm.uv(h.lx, h.ly); return { u, v, r: h.dia / 2, g: h._g, through: h.through, tip: tip(h, ` · X ${fmtL(u)}, Y ${fmtL(v)}`) }; });
    views.push(viewSVG({ W: vm.W, H: vm.H, f, pts, title, outline: partOutline(p, vm, f), grain: (x, y) => grainMarks(p, vm, f) + grainNote(p, vm, f, x, y), note: `отверстий: ${hs.length}` }));
  }

  // торцы: вид на торец снаружи; по горизонтали — вдоль торца, по вертикали — от пласти B (снизу) к пласти A
  const EDGE = { b: 'Торец нижний', t: 'Торец верхний', l: 'Торец левый', r: 'Торец правый' };
  const byEdge = { b: [], t: [], l: [], r: [] }, other = [];
  for (const h of p.holes.filter(h => h.side === 'E')) { const e = edgeOf(vA, h); (e ? byEdge[e] : other).push(h); }
  for (const e of ['b', 't', 'l', 'r']) {
    const hs = byEdge[e]; if (!hs.length) continue;
    const L = e === 'b' || e === 't' ? vA.W : vA.H;
    const pts = hs.map(h => { const [u, v] = vA.uv(h.lx, h.ly); const s = e === 'b' || e === 't' ? u : v; return { u: s, v: h.z, r: h.dia / 2, g: h._g, through: false, tip: tip(h, ` · вдоль ${fmtL(s)}, от пласти B ${fmtL(h.z)}`) }; });
    views.push(viewSVG({ W: L, H: p.t, f, pts, title: `${EDGE[e]} (по виду A)`, note: `снизу — пласть B · отверстий: ${hs.length}` }).replace('<svg ', '<svg data-edge="1" '));
  }

  const refW = Math.max(1, ...views.map(v => +(v.match(/data-vbw="([\d.]+)"/) || [0, 1])[1]));
  const leg = gl.map(g => `<tr><td><b class="drg" style="background:${g.color}">${g.no}</b></td><td>${esc(g.name)}</td><td>Ø${fmt(g.dia)} × ${fmt(g.dep)}${g.through ? ', сквоз.' : ''}</td><td>${SIDE[g.side]}</td><td>${g.n}</td></tr>`).join('');
  const rows = p.holes.map(h => {
    let x = '', y = '', z = '';
    if (h.side === 'E') { const [u, v] = vA.uv(h.lx, h.ly); const e = edgeOf(vA, h); x = fmtL(u); y = fmtL(v); z = fmtL(h.z); }
    else { const vm = h.side === 'B' && !h.through ? vB : vA; const [u, v] = vm.uv(h.lx, h.ly); x = fmtL(u); y = fmtL(v); }
    return `<tr><td>${h._i}</td><td><b class="drg" style="background:${h._g.color}">${h._g.no}</b></td><td>${SIDE[h.side]}${h.side === 'E' && edgeOf(vA, h) ? ' ' + EDGE[edgeOf(vA, h)].replace('Торец ', '') : ''}${h.through ? ', сквоз.' : ''}</td><td>${x}</td><td>${y}</td><td>${z}</td><td>${fmt(h.dia)}</td><td>${fmt(h.dep)}</td><td>${esc(h._g.name)}</td></tr>`;
  }).join('');
  return `<div class="drill">
    <h3>Обозначения</h3>
    <table class="tbl drleg"><thead><tr><th>Обозн.</th><th>Крепёж</th><th>Ø × глубина</th><th>Где</th><th>Кол.</th></tr></thead><tbody>${leg}</tbody></table>
    ${views.map(v => {
      // все виды — в одном масштабе: ширина svg пропорциональна ширине его поля
      const w = +(v.match(/data-vbw="([\d.]+)"/) || [0, refW])[1];
      // торцы тонкие — показываем крупнее (до 3:1 к пластям), но не шире окна
      const k = v.includes('data-edge') ? 3 : 1;
      return `<div class="dwrap drv">${v.replace('class="drw dr-view"', `class="drw dr-view" style="width:calc(${Math.min(100, 100 * k * w / refW).toFixed(3)}% * var(--dz, 1))"`)}</div>`;
    }).join('')}
    ${other.length ? `<p class="muted">В фигурный торец: ${other.length} отв. — см. таблицу.</p>` : ''}
    <h3>Все отверстия</h3>
    <div class="dinfo"><table class="tbl"><thead><tr><th>№</th><th>Обозн.</th><th>Где</th><th>X</th><th>Y</th><th title="Для торцевых: от пласти B">Z</th><th>Ø</th><th>Глуб.</th><th>Крепёж</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted">Размеры — от левого нижнего угла вида (точка «0»): по X — снизу, по Y — слева. Пласть B показана как видна с её стороны (зеркально). Для торцов: по горизонтали — вдоль торца по виду A, по вертикали — от пласти B. X, Y в таблице — по виду A (для глухих отверстий пласти B — по виду B).</p>
  </div>`;
}
