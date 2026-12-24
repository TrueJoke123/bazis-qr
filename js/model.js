// Разбор данных модели: контуры, габариты, присадка по деталям, блоки.

const TOL = 0.6;

export function arcPoints(x1, y1, x2, y2, cx, cy, ccw) {
  const r = Math.hypot(x1 - cx, y1 - cy);
  let a1 = Math.atan2(y1 - cy, x1 - cx), a2 = Math.atan2(y2 - cy, x2 - cx);
  if (ccw) { while (a2 <= a1 + 1e-9) a2 += Math.PI * 2; }
  else { while (a2 >= a1 - 1e-9) a2 -= Math.PI * 2; }
  const n = Math.max(3, Math.ceil(Math.abs(a2 - a1) / (Math.PI / 24)));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a1 + (a2 - a1) * i / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

export function circlePoints(cx, cy, r, n = 48) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return pts;
}

// Точки одного элемента контура в его собственном направлении.
export function elemPoints(e) {
  if (e[0] === 'L') return [[e[1], e[2]], [e[3], e[4]]];
  if (e[0] === 'A') return arcPoints(e[1], e[2], e[3], e[4], e[5], e[6], e[7]);
  if (e[0] === 'C') { const p = circlePoints(e[1], e[2], e[3]); p.push(p[0]); return p; }
  return [];
}

export function elemLength(e) {
  const p = elemPoints(e); let s = 0;
  for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return s;
}

const near = (a, b) => Math.abs(a[0] - b[0]) < TOL && Math.abs(a[1] - b[1]) < TOL;

// Собирает элементы в замкнутые контуры (полилинии).
export function buildLoops(c) {
  const segs = [], loops = [];
  c.forEach((e, i) => {
    if (e[0] === 'C') loops.push({ pts: circlePoints(e[1], e[2], e[3]), circle: true });
    else if (e[0] === 'L' || e[0] === 'A') { const p = elemPoints(e); if (p.length > 1) segs.push({ p, used: false, i }); }
  });
  for (const s0 of segs) {
    if (s0.used) continue;
    s0.used = true;
    const pts = s0.p.slice();
    let guard = 0;
    while (!near(pts[0], pts[pts.length - 1]) && guard++ < 5000) {
      const end = pts[pts.length - 1];
      let found = null, rev = false;
      for (const s of segs) {
        if (s.used) continue;
        if (near(s.p[0], end)) { found = s; break; }
        if (near(s.p[s.p.length - 1], end)) { found = s; rev = true; break; }
      }
      if (!found) break;
      found.used = true;
      const add = rev ? found.p.slice().reverse() : found.p;
      for (let k = 1; k < add.length; k++) pts.push(add[k]);
    }
    if (pts.length > 2 && near(pts[0], pts[pts.length - 1])) pts.pop();
    if (pts.length > 2) loops.push({ pts, circle: false });
  }
  loops.forEach(l => { l.area = polyArea(l.pts); });
  loops.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  return loops;
}

export function polyArea(p) {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] * p[i][1] - p[i][0] * p[j][1]);
  return s / 2;
}

export function inPoly(x, y, p) {
  let ins = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i][0], yi = p[i][1], xj = p[j][0], yj = p[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}

function distSeg(x, y, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  let t = L ? ((x - a[0]) * dx + (y - a[1]) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
function distPoly(x, y, p) {
  let d = Infinity;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) d = Math.min(d, distSeg(x, y, p[j], p[i]));
  return d;
}

// Матрица ЛСК детали: m = [o(3), ax(3), ay(3), az(3)]
export function toGlobal(m, x, y, z) {
  return [m[0] + x * m[3] + y * m[6] + z * m[9], m[1] + x * m[4] + y * m[7] + z * m[10], m[2] + x * m[5] + y * m[8] + z * m[11]];
}
export function toLocal(m, p) {
  const dx = p[0] - m[0], dy = p[1] - m[1], dz = p[2] - m[2];
  return [dx * m[3] + dy * m[4] + dz * m[5], dx * m[6] + dy * m[7] + dz * m[8], dx * m[9] + dy * m[10] + dz * m[11]];
}
function dirLocal(m, d) {
  return [d[0] * m[3] + d[1] * m[4] + d[2] * m[5], d[0] * m[6] + d[1] * m[7] + d[2] * m[8], d[0] * m[9] + d[1] * m[10] + d[2] * m[11]];
}

// Сжатая сетка из скрипта 4.15+: { qv, qf } — разности в VLQ, координаты в 0,01 мм → обычные { v, f }.
const VLQ = new Int8Array(128).fill(-1);
[...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].forEach((c, i) => { VLQ[c.charCodeAt(0)] = i; });
function unvlq(s) {
  const out = [];
  for (let i = 0, n = 0, mul = 1; i < s.length; i++) {
    const d = VLQ[s.charCodeAt(i)];
    n += (d & 31) * mul;
    if (d & 32) { mul *= 32; continue; }
    out.push(n % 2 ? -(n - 1) / 2 : n / 2); n = 0; mul = 1;
  }
  return out;
}
export function unpackMesh(m) {
  if (!m || m.qv == null) return m;
  const v = unvlq(m.qv), f = unvlq(m.qf || '');
  for (let i = 3; i < v.length; i++) v[i] += v[i - 3];
  for (let i = 1; i < f.length; i++) f[i] += f[i - 1];
  for (let i = 0; i < v.length; i++) v[i] /= 100;
  return { v, f };
}
function fitSharedMesh(p) {
  const v = p.mesh.v, m = p.m, o = m.slice(0, 3), g = p.gab;
  const ax = [m.slice(3, 6), m.slice(6, 9), m.slice(9, 12)];
  // Деталь повёрнута не на кратный 90° угол (труба под наклоном 6°): габарит — AABB повёрнутого тела,
  // по нему форму не подогнать (сдвигало трубу на 70 мм). Оставляем форму как есть.
  if (ax.some(d => { const s = d.map(Math.abs).sort((x, y) => y - x); return s[1] > 0.01; })) return;
  const map = [];
  let changed = false;
  for (let a = 0; a < 3; a++) {
    const d = ax[a], w = d.map(Math.abs).indexOf(Math.max(...d.map(Math.abs)));
    if (Math.abs(d[w]) < 0.99) { map.push(null); continue; }        // наклонная ось — габарит её не задаёт
    // Нужный диапазон по оси ЛСК: проекция габарита (по мировой оси w) на эту ось.
    const e0 = (g[w] - o[w]) * d[w], e1 = (g[w + 3] - o[w]) * d[w];
    const lo = Math.min(e0, e1), hi = Math.max(e0, e1);
    let m0 = Infinity, m1 = -Infinity;
    for (let i = a; i < v.length; i += 3) { m0 = Math.min(m0, v[i]); m1 = Math.max(m1, v[i]); }
    if (!(m1 > m0) || (Math.abs(m0 - lo) < 0.5 && Math.abs(m1 - hi) < 0.5)) { map.push(null); continue; }
    // Зеркальная копия (подвеска штанги слева/справа): нужный диапазон — отражение формы, [-m1, -m0].
    // Скрипт до 4.11 склеивал её с обычной в одну форму — отражаем по этой оси, а не сдвигаем.
    const tol = Math.max(0.6, (m1 - m0) * 0.01);
    if (Math.abs(lo + m1) < tol && Math.abs(hi + m0) < tol) { map.push([m1, -(hi - lo) / (m1 - m0), lo]); changed = true; continue; }
    map.push([m0, (hi - lo) / (m1 - m0), lo]); changed = true;
  }
  if (!changed) return;
  const nv = new Array(v.length);
  for (let i = 0; i < v.length; i++) { const t = map[i % 3]; nv[i] = t ? t[2] + (v[i] - t[0]) * t[1] : v[i]; }
  // Нечётное число отражений выворачивает треугольники — меняем порядок вершин, чтобы нормали смотрели наружу.
  const flips = map.filter(t => t && t[1] < 0).length;
  let f = p.mesh.f;
  if (flips % 2) { f = f.slice(); for (let i = 0; i + 2 < f.length; i += 3) { const t = f[i + 1]; f[i + 1] = f[i + 2]; f[i + 2] = t; } }
  p.mesh = { f, v: nv };      // своя копия формы (общая остаётся у тех, кому подходит)
}

// Насколько габарит детали при выдавливании [z0, z0+d] расходится с габаритом из Базиса.
function gabErr(part, bb, z0, d) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const x of [bb.x0, bb.x1]) for (const y of [bb.y0, bb.y1]) for (const z of [z0, z0 + d]) {
    const g = toGlobal(part.m, x, y, z);
    for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], g[k]); mx[k] = Math.max(mx[k], g[k]); }
  }
  let e = 0;
  for (let k = 0; k < 3; k++) e += Math.abs(mn[k] - part.gab[k]) + Math.abs(mx[k] - part.gab[k + 3]);
  return e;
}
// То же, что gabErr(z0, z1 − z0) при z1 > z0, но слагаемыми: f(z0) + g(z1).
function gabErr2(part, bb) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity], az = part.m.slice(9, 12);
  for (const x of [bb.x0, bb.x1]) for (const y of [bb.y0, bb.y1]) {
    const g = toGlobal(part.m, x, y, 0);
    for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], g[k]); mx[k] = Math.max(mx[k], g[k]); }
  }
  const side = first => z => {
    let e = 0;
    for (let k = 0; k < 3; k++) e += (az[k] >= 0) === first ? Math.abs(mn[k] + az[k] * z - part.gab[k]) : Math.abs(mx[k] + az[k] * z - part.gab[k + 3]);
    return e;
  };
  return { f: side(true), g: side(false) };
}
// Толщина откладывается от пласти в +Z или −Z — выбираем по габариту из Базиса.
// У выдавливаний Базис иногда отдаёт «толщину», не равную длине (трубы, стояки):
// тогда длину и начало берём прямо из габарита. Возвращает [z0, глубина].
function pickZ(part, bb) {
  if (!part.gab) return [0, part.t];
  let best = [0, part.t], err = Infinity;
  for (const z0 of [0, -part.t, -part.t / 2]) {
    const e = gabErr(part, bb, z0, part.t);
    if (e < err - 0.01) { err = e; best = [z0, part.t]; }
  }
  const az = part.m.slice(9, 12), o = part.m.slice(0, 3);
  if (part.k === 'x' && err > 3) {
    let lo = Infinity, hi = -Infinity;
    for (const i of [0, 3]) for (const j of [1, 4]) for (const k of [2, 5]) {
      const c = [part.gab[i], part.gab[j], part.gab[k]];
      const z = (c[0] - o[0]) * az[0] + (c[1] - o[1]) * az[1] + (c[2] - o[2]) * az[2];
      lo = Math.min(lo, z); hi = Math.max(hi, z);
    }
    if (hi - lo > 0.1) {
      if (Math.max(...az.map(Math.abs)) > 0.99) {
        const e = gabErr(part, bb, lo, hi - lo);
        if (e < err) { err = e; best = [lo, hi - lo]; }
      } else {
        // Наклонная труба: подбираем начало и конец перебором по сетке, потом уточняем.
        let step = (hi - lo) / 40, a0 = lo, a1 = hi;
        const E = gabErr2(part, bb);
        for (let pass = 0; pass < 3; pass++) {
          let bz = best[0], bd = best[1], be = err;
          // Ошибка = f(начало) + g(конец): хватает одного прохода с конца вместо перебора всех пар.
          const n = Math.floor((a1 - a0) / step + 1e-6);
          for (let i = n - 1, j = n, g = Infinity; i >= 0; i--) {
            const ge = E.g(a0 + (i + 1) * step); if (ge <= g) { g = ge; j = i + 1; }
            const e = E.f(a0 + i * step) + g;
            if (e < be || (e === be && be < err)) { be = e; bz = a0 + i * step; bd = (j - i) * step; }
          }
          if (be < err) { err = be; best = [bz, bd]; }
          a0 = best[0] - step; a1 = best[0] + best[1] + step; step /= 10;
        }
      }
    }
  }
  return best;
}

// Блок = ШКАФ, а не тип детали. Путь в выгрузке: «Изделие / T1 / Бок Левый БП / …» — последний
// сегмент это ТИП (на кухне все фасады лежат в одном «Фасад», все дна в «Дно»), а шкаф — уровень
// сразу под общим «стволом» пути. Ствол = цепочка сегментов, в которой лежит подавляющее
// большинство деталей (≥85%). p.group — прежний «тип» (последний сегмент) для подписи детали.
// Слой Базиса («Мебель», «Стена») — не блок: блоки берём уже внутри слоя. Скрипт с 4.29 присылает список слоёв
// (model.layers — пути), в старых выгрузках слой узнаём по имени или по тому, что в папке лежат целые шкафы.
const LAYER_NAME = /^(мебель|стен[аы]|помещени\S*|комната|замер\S*|сло[йи]([\s\d:].*)?|layer.*|размеры.*|техника|аксессуары|фурнитура|декор|потолок|пол|м|с)$/i;
const TYPE_NAME = /корпус|ящик|фасад|двер|направл|направ\.|опор|нож|профил|комплект|секци|антресол|бок|дно|крыш|полк|стойк|щит|подсвет|петл|ручк|цокол/i;
const CAB_NAME = /^(шк|т|t|н|n|в|b|м|m|нм|вм|п|p|ш|блок|модуль)?[\s.-]*\d+[а-яa-z]?(\s|$)|шкаф|тумб|комод|стол|пенал|гардероб|стеллаж|остров|кухн/i;
function layerPaths(model, segs, parts) {
  if (Array.isArray(model.layers)) return new Set(model.layers);
  const tops = new Map();
  segs.forEach((s, i) => { if (s.length && !parts[i].buy) { if (!tops.has(s[0])) tops.set(s[0], []); tops.get(s[0]).push(s); } });
  const all = [...tops.keys()], out = new Set();
  for (const [name, list] of tops) {
    if (LAYER_NAME.test(name)) { out.add(name); continue; }
    if (all.length < 2 || CAB_NAME.test(name)) continue;      // единственная папка — и так общий ствол
    const kids = new Map(); for (const s of list) if (s.length > 1) kids.set(s[1], (kids.get(s[1]) || 0) + 1);
    const cabs = [...kids].filter(([k, n]) => n >= 3 && (CAB_NAME.test(k) || !TYPE_NAME.test(k)));
    if (cabs.length > 1 && cabs.reduce((a, c) => a + c[1], 0) >= list.length * 0.5) out.add(name);
  }
  return out;
}
function assignBlocks(parts, model) {
  const segs = parts.map(p => (p.path || '').split(' / ').map(s => s.trim()).filter(Boolean));
  const layers = layerPaths(model, segs, parts), byLayer = new Map();
  segs.forEach((s, i) => {                                    // слои бывают вложенными — снимаем все сверху
    let n = 0; while (n < s.length && layers.has(s.slice(0, n + 1).join(' / '))) n++;
    const key = s.slice(0, n).join(' / ');
    parts[i].layer = key; parts[i].group = s.length ? s[s.length - 1] : '';
    segs[i] = s.slice(n);
    if (!byLayer.has(key)) byLayer.set(key, []); byLayer.get(key).push(i);
  });
  model.layerNames = [...byLayer.keys()].filter(Boolean);
  for (const [layer, all] of byLayer) {
    let depth = 0;
    for (;;) {   // п.2, п.26 блоки — как в структуре Базиса: спускаемся, только пока ВСЕ детали лежат в одной папке
      const top = segs[all[0]][depth];
      if (top == null || all.some(i => segs[i][depth] !== top)) break;
      depth++;
    }
    for (const i of all) {
      const p = parts[i], s = segs[i], m = /(ШК-\d+[А-Яа-яA-Za-z]?)\s*$/.exec(p.name || '');
      // Деталь лежит прямо в слое — вне блоков; прямо в корне ствола — его имя.
      p.block = m ? m[1] : s.length ? s[Math.min(depth, s.length - 1)] : '—';
    }
  }
}

const r1 = v => Math.round(v * 10) / 10;
export const fmt = v => String(r1(v)).replace('.', ',');
// Единицы длины: мм или дюймы с точностью 1/16 (223 1/2"). Выбор хранится на устройстве.
let UNIT = (() => { try { return localStorage.getItem('bqr-unit') === 'in' ? 'in' : 'mm'; } catch { return 'mm'; } })();
export const getUnit = () => UNIT;
export function setUnit(u) { UNIT = u === 'in' ? 'in' : 'mm'; try { localStorage.setItem('bqr-unit', UNIT); } catch {} }
export function inch(mm) {
  const s = Math.round(mm / 25.4 * 16), a = Math.abs(s), w = Math.floor(a / 16);
  let f = a % 16, d = 16; while (f && f % 2 === 0) { f /= 2; d /= 2; }
  return (s < 0 ? '-' : '') + (w ? String(w) : '') + (w && f ? ' ' : '') + (f ? f + '/' + d : (w ? '' : '0')) + '"';
}
export const fmtL = v => UNIT === 'in' ? inch(v) : fmt(v);       // длина в выбранных единицах
export const rL = v => UNIT === 'in' ? inch(v) : String(Math.round(v));   // целые мм / дюймы
export const uSfx = () => UNIT === 'in' ? '' : ' мм';

// Гнутая панель, чью форму Базис не отдал: контур приходит развёрткой (прямой полосой), а габарит —
// уже согнутый. Если длина развёртки и габарит сходятся с одной дугой, сгибаем полосу по ней.
// Не сходятся (прямые участки, несколько радиусов) — форму не выдумываем, остаётся плоской.
const RAW_GEO = (() => { try { return localStorage.getItem('bqr-raw') === '1'; } catch { return false; } })();
export function bendStrip(p, bb) {
  const m = p.m, g = p.gab, t = Math.abs(p.t || 0);
  if (!(t > 0) || p.loops.length !== 1) return null;
  if (p.outer.some(q => Math.min(q[0] - bb.x0, bb.x1 - q[0]) > 0.1 && Math.min(q[1] - bb.y0, bb.y1 - q[1]) > 0.1)) return null;
  let area = 0;
  p.outer.forEach((q, i) => { const r = p.outer[(i + 1) % p.outer.length]; area += (q[0] * r[1] - r[0] * q[1]) / 2; });
  if (Math.abs(Math.abs(area) - p.dw * p.dh) > 1) return null;            // только прямоугольная полоса
  // Габарит в осях детали: точен, когда её оси идут вдоль осей модели.
  for (let k = 3; k < 12; k++) if (Math.abs(m[k]) > 1e-3 && Math.abs(m[k]) < 0.999) return null;
  const a = toLocal(m, g.slice(0, 3)), b = toLocal(m, g.slice(3, 6));
  const lo = a.map((v, i) => Math.min(v, b[i])), hi = a.map((v, i) => Math.max(v, b[i])), size = hi.map((v, i) => v - lo[i]);
  if (size[2] < t + 3) return null;
  const u = p.dw - size[0] > p.dh - size[1] ? 0 : 1, len = u ? p.dh : p.dw;
  if (Math.abs(size[1 - u] - (u ? p.dw : p.dh)) > 2 || len - size[u] < 1) return null;
  const s = hi[2] > -lo[2] ? 1 : -1;                                      // куда выгнута: +Z или −Z детали
  // Контур лежит на наружной (out) или внутренней стороне дуги; ang — половина угла дуги.
  const ext = (ang, out) => {
    const r = len / (2 * ang), R = out ? r : r + t, q = R - t;
    return [2 * R * (ang < Math.PI / 2 ? Math.sin(ang) : 1), R - Math.min(q * Math.cos(ang), R * Math.cos(ang)), R, q];
  };
  let best = null;
  for (const out of [true, false]) for (let ang = 0.02; ang < 3.1; ang += 0.0005) {
    const e = ext(ang, out);
    if (e[3] <= 0) continue;
    const err = Math.max(Math.abs(e[0] - size[u]), Math.abs(e[1] - size[2]));
    if (!best || err < best.err) best = { err, ang, R: e[2], q: e[3] };
  }
  if (!best || best.err > Math.max(1.5, len * 0.002)) return null;
  const { ang, R, q } = best, n = Math.max(8, Math.ceil(ang * 2 / (Math.PI / 60)));
  p.bend = { ang, R, q };                       // наружный и внутренний радиус, половина угла — для чертежей
  const cu = (lo[u] + hi[u]) / 2, cz = (s > 0 ? hi[2] : lo[2]) - s * R, w0 = lo[1 - u], w1 = hi[1 - u];
  const v = [], f = [];
  for (let i = 0; i <= n; i++) {
    const c = -ang + 2 * ang * i / n;
    for (const [r, w] of [[R, w0], [R, w1], [q, w1], [q, w0]]) {
      const x = cu + r * Math.sin(c);
      v.push(u ? w : x, u ? x : w, cz + s * r * Math.cos(c));
    }
  }
  const quad = (A, B, C, D) => (s > 0) === (u === 0) ? f.push(A, B, C, A, C, D) : f.push(A, C, B, A, D, C);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const A = i * 4 + k, B = i * 4 + (k + 1) % 4;
    quad(A, A + 4, B + 4, B);
  }
  quad(0, 1, 2, 3); quad(n * 4 + 3, n * 4 + 2, n * 4 + 1, n * 4);
  return { v, f };
}

export function prepare(model) {
  // Служебные объекты Базиса (габаритная рамка модели, материал «~$$$ModelLimits») — не изделие:
  // раздувают габарит и камеру. Старые выгрузки их содержат, новый скрипт уже отсекает.
  model.parts = model.parts.filter(p => !/^~\$\$\$/.test(p.mat || '') && !/^Габаритная рамка$/i.test(p.name || ''));
  // Общие сетки (скрипт 4.1+): одинаковые покупные детали (ножки) ссылаются на одну форму — p.mi.
  if (Array.isArray(model.meshes)) model.meshes = model.meshes.map(unpackMesh);
  for (const p of model.parts) if (p.mesh) p.mesh = unpackMesh(p.mesh);
  if (Array.isArray(model.meshes)) for (const p of model.parts) if (p.mi != null && !p.mesh) p.mesh = model.meshes[p.mi] || null;
  // Скрипт склеивает в одну форму и детали с разной длиной/местом (профили MF дверей разной высоты,
  // верхний и нижний кусок «профиля под петли»): форма первой детали. Подгоняем форму под габарит
  // этой детали из Базиса — по каждой оси ЛСК, которая совпадает с осью мира (габарит — AABB).
  for (const p of model.parts) if (p.mi != null && p.mesh && p.mesh.v && p.gab) fitSharedMesh(p);
  // «Использовать цвет» в материале Базиса (cu = 1): Базис рисует деталь цветом, текстуру не показывает —
  // и мы так же. Скрипт до 4.7 всё равно вкладывал картинку и подменял цвет её средним тоном;
  // для таких старых выгрузок белые материалы («…белый…») возвращаем к белому.
  for (const [nm, info] of Object.entries(model.mats || {})) {
    // Материала нет в базе Базиса на компьютере выгрузки — Базис отдаёт «пустой» материал
    // ярко-зелёного цвета (#00ff00). Это не настоящий цвет: берём цвет по названию материала.
    if (info && !info.tex && /^#00ff00$/i.test(info.c || '')) delete info.c;
    if (!info || info.cu !== 1 || !info.tex) continue;
    delete info.tex;
    if (/бел|white/i.test(nm)) info.c = '#f4f4f2';
  }
  for (const p of model.parts) {
    p.loops = buildLoops(p.c || []);
    const outer = p.loops.find(l => !l.circle) || p.loops[0];
    p.outer = outer ? outer.pts : [];
    const bb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const l of p.loops) for (const q of l.pts) {
      bb.x0 = Math.min(bb.x0, q[0]); bb.y0 = Math.min(bb.y0, q[1]); bb.x1 = Math.max(bb.x1, q[0]); bb.y1 = Math.max(bb.y1, q[1]);
    }
    // Тела без плоского контура (ножки-тела вращения, импортированные 3D-модели, сложные
    // профили) приходят только сеткой (p.mesh.v в ЛСК детали) — габарит берём из её вершин.
    let meshZ = null;
    if (!isFinite(bb.x0) && p.mesh && p.mesh.v && p.mesh.v.length >= 9) {
      let z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < p.mesh.v.length; i += 3) {
        const x = p.mesh.v[i], y = p.mesh.v[i + 1], z = p.mesh.v[i + 2];
        bb.x0 = Math.min(bb.x0, x); bb.x1 = Math.max(bb.x1, x); bb.y0 = Math.min(bb.y0, y); bb.y1 = Math.max(bb.y1, y);
        z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      }
      meshZ = [z0, z1 - z0];
    }
    p.bb = bb;
    p.dw = bb.x1 - bb.x0; p.dh = bb.y1 - bb.y0;
    p.L = Math.max(p.dw, p.dh); p.W = Math.min(p.dw, p.dh);
    if (meshZ) { [p.z0, p.ed] = meshZ; if (!(p.t > 0)) p.t = r1(meshZ[1]); }
    else [p.z0, p.ed] = pickZ(p, bb);
    if (p.k === 'p' && !p.mesh && p.gab && !RAW_GEO) p.mesh = bendStrip(p, bb);   // «Как в Базисе» — полосу не сгибаем
    p.holes = [];
    p.label = p.des || p.name || ('Деталь ' + (p.n || ''));
  }
  assignBlocks(model.parts, model);
  assignHoles(model);
  model.own = model.parts.filter(p => !p.buy).sort((a, b) => a.n - b.n);
  model.byN = new Map(model.own.map(p => [p.n, p]));
  model.blocks = [...new Set(model.own.map(p => p.block))].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
  return model;
}

// Каждое отверстие крепежа относим к детали, в которую оно сверлится.
// hi — номер отверстия в model.holes. Если устье не на самой детали, а на теле фурнитуры перед ней (площадка петли
// поднята на 1–3 мм), отверстие относим к детали, в которую оно реально входит, с глубиной внутри детали.
function assignHoles(model) {
  const own = model.parts.filter(p => !p.buy && p.outer.length > 2);
  (model.holes || []).forEach((h, hi) => {
    let far = null;
    for (const p of own) {
      const q0 = toLocal(p.m, h.p), d = dirLocal(p.m, h.d);
      const z0 = p.z0, z1 = p.z0 + p.t, R = 1 + (h.dep || 0), B = p.bb;
      if (q0[2] < z0 - R || q0[2] > z1 + R || q0[0] < B.x0 - R || q0[0] > B.x1 + R || q0[1] < B.y0 - R || q0[1] > B.y1 + R) continue;
      let side = null, gap = 0, q = q0;
      if (Math.abs(d[2]) > 0.9) {
        side = d[2] < 0 ? 'A' : 'B'; gap = ((side === 'A' ? z1 : z0) - q0[2]) / d[2];
        if (gap <= -1.2 || (gap >= 1.2 && gap > h.dep - 0.4)) continue;
        if (gap >= 1.2) q = q0.map((v, k) => v + d[k] * gap); else gap = 0;
        if (!inPoly(q[0], q[1], p.outer)) continue;
      } else if (Math.abs(d[2]) < 0.15) {
        side = 'E';
        const hit = s => { const x = q0[0] + d[0] * s, y = q0[1] + d[1] * s, z = q0[2] + d[2] * s;
          return z >= z0 - 1 && z <= z1 + 1 && distPoly(x, y, p.outer) <= 1.5 && inPoly(x + d[0] * 3, y + d[1] * 3, p.outer); };
        while (!hit(gap)) { gap += 0.5; if (gap > h.dep - 0.4) { gap = -1; break; } }
        if (gap < 0) continue;
        if (gap) q = q0.map((v, k) => v + d[k] * gap);
      } else continue;
      if (gap && far && far.gap <= gap) continue;
      const rec = { p, gap, h: {
        side, x: q[0] - B.x0, y: q[1] - B.y0, z: side === 'E' ? q[2] - z0 : 0,
        lx: q[0], ly: q[1], dx: d[0], dy: d[1],
        dia: h.dia, dep: gap ? Math.round((h.dep - gap) * 10) / 10 : h.dep, through: side !== 'E' && h.dep - gap >= p.t - 0.2,
        f: h.f >= 0 && model.fasteners[h.f] ? model.fasteners[h.f].name : '', fi: h.f, hi
      } };
      far = rec; if (!gap) break;
    }
    if (far) far.p.holes.push(far.h);
  });
  for (const p of own) p.holes.sort((a, b) => (a.side + a.x.toFixed(1).padStart(8) + a.y.toFixed(1).padStart(8))
    .localeCompare(b.side + b.x.toFixed(1).padStart(8) + b.y.toFixed(1).padStart(8)));
}

// К какой стороне габарита относится элемент контура (для схемы кромок на бирке).
export function elemSide(p, e) {
  const pts = elemPoints(e); if (!pts.length) return null;
  const m = pts[Math.floor(pts.length / 2)], bb = p.bb, t = 1.5;
  const mx = (pts[0][0] + pts[pts.length - 1][0]) / 2, my = (pts[0][1] + pts[pts.length - 1][1]) / 2;
  const x = e[0] === 'L' ? mx : m[0], y = e[0] === 'L' ? my : m[1];
  if (Math.abs(y - bb.y0) < t) return 'b';
  if (Math.abs(y - bb.y1) < t) return 't';
  if (Math.abs(x - bb.x0) < t) return 'l';
  if (Math.abs(x - bb.x1) < t) return 'r';
  return 'o';
}

// Кромки детали, сгруппированные по материалу.
export function edgesOf(p) {
  const res = [];
  for (const b of p.butts || []) {
    const e = (p.c || [])[b.e];
    if (!e) continue;
    res.push({ ...b, len: elemLength(e), side: elemSide(p, e), elem: e });
  }
  return res;
}

const PALETTE = ['#c8a77e', '#d9cbb3', '#8b6a4f', '#e8e2d6', '#a98467', '#b9b3a6', '#6f5b4b', '#d4b896', '#9c8f80', '#efe9dc'];
export function matColor(name) {
  const s = (name || '').toLowerCase();
  if (s.includes('бел')) return '#f1efe9';
  if (s.includes('черн') || s.includes('чёрн') || s.includes('антрацит')) return '#3b3b3d';
  if (s.includes('сер')) return '#9a9a9a';
  if (/бургунд|красн|бордо|вишн/.test(s)) return '#6e1f2a';
  if (/хром|металлик|алюмин|сталь/.test(s)) return '#b8bcc2';
  if (s.includes('хдф') || s.includes('двп')) return '#d8cfbf';
  let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Адрес из чужих данных годится для ссылки, только если он http(s): «javascript:…» выполнил бы код на сайте.
export function safeUrl(u) {
  try { const x = new URL(String(u ?? '').trim()); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; }
}

// Габарит детали в координатах модели: [x0, y0, z0, x1, y1, z1] или null.
export function partBox(p) {
  const b = p.bb, z0 = p.z0 || 0, z1 = z0 + (p.ed || p.t || 0); if (!b || !p.m || !isFinite(b.x0)) return null;
  const w = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [z0, z1]) { const g = toGlobal(p.m, x, y, z); for (let k = 0; k < 3; k++) { w[k] = Math.min(w[k], g[k]); w[k + 3] = Math.max(w[k + 3], g[k]); } }
  return w;
}
// Деталь помещения (стена, пол, потолок, штробы) — то же правило, что у 3D-просмотра.
// Первый сегмент пути — имя проекта: его не учитываем.
export function roomPart(p) {
  const nm = (p.name || '') + ' ' + String(p.path || '').split(' / ').slice(1).join(' / ') + ' ' + (p.des || ''), s = p.mat || '';
  return /помещ|комнат/i.test(nm) || /(^|[\s/·])стена([\s/·]|$)/i.test(nm) || /^\s*(стена|помещ|потолок)/i.test(s) || /^\s*пол(\s|$)/i.test(s);
}

// Фурнитура и крепёж модели по экземплярам: {name, block, p: [x,y,z], kind: 'furn'|'fast', fi}.
// Блок — по пути изделия, иначе ближайший шкаф. «5», «10x50», «Отверстие …» — это присадка, а не фурнитура.
const NOT_HW = /^\s*$|^[\d\s.,xх×*]+(\r|\n|$)|отверсти|^\s*(стена|помещ|потолок|пол)(\s|\d|$)/i;
export function hardware(model) {
  if (model._hw) return model._hw;
  const box = new Map(), own = model.own || [];
  const grow = (b, w) => { for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], w[k]); b[k + 3] = Math.max(b[k + 3], w[k + 3]); } };
  const empty = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const wbOf = partBox;
  for (const p of own) { const w = wbOf(p); if (w) { if (!box.has(p.block)) box.set(p.block, empty()); grow(box.get(p.block), w); } }
  const near = (c, only) => {
    let best = '—', bd = Infinity, bv = Infinity;
    for (const [k, b] of box) {
      if (only && !only.includes(k)) continue;
      let d = 0, v = 1; for (let i = 0; i < 3; i++) { d += Math.max(b[i] - c[i], 0, c[i] - b[i + 3]) ** 2; v *= b[i + 3] - b[i] + 1; }
      d = Math.sqrt(d); if (d < bd - 1 || (d < bd + 1 && v < bv)) { best = k; bd = d; bv = v; }
    }
    return best;
  };
  // Блок по пути в Базисе: самый глубокий сегмент-блок. Сегмент «ШК-3, ШК-5» (общая группа
  // нескольких шкафов) — выбираем из перечисленных тот, к которому изделие ближе.
  const inPath = (path, c) => {
    let r = '';
    for (const s of String(path || '').split(' / ')) {
      const t = s.trim(); if (box.has(t)) { r = t; continue; }
      const ks = t.split(/\s*[,;]\s*/).filter(k => box.has(k));
      if (ks.length === 1) r = ks[0]; else if (ks.length > 1) r = near(c, ks);
    }
    return r;
  };
  const out = [], fb = new Map();
  for (const p of model.parts) if (p.buy) { const w = wbOf(p); if (!w) continue; const k = p.fi ?? p; if (!fb.has(k)) fb.set(k, { b: empty(), p }); grow(fb.get(k).b, w); }
  // Помещение (стены, пол, потолок), вставленное в Базисе «покупным изделием», — не фурнитура.
  const roomOf = new Map();
  for (const p of model.parts) if (p.buy) { const k = p.fi ?? p, o = roomOf.get(k) || { n: 0, r: 0 }; o.n++; if (roomPart(p)) o.r++; roomOf.set(k, o); }
  const add = (name, path, g, fi) => {
    if (NOT_HW.test(name || '') || !g || !isFinite(g[0])) return;
    const ro = roomOf.get(fi); if (ro && ro.r * 2 >= ro.n) return;
    const c = [(g[0] + g[3]) / 2, (g[1] + g[4]) / 2, (g[2] + g[5]) / 2];
    out.push({ name, path, block: inPath(path, c) || near(c), p: c, g, kind: 'furn', fi });
  };
  (model.furn || []).forEach((f, i) => add(f.name, f.path, f.gab || (fb.get(i) || {}).b, i));
  for (const [k, o] of fb) if (!(model.furn || [])[k]) add(o.p.name, o.p.path, o.b, k);
  const hp = new Map(), hb = new Map();
  for (const h of model.holes || []) if (h.f >= 0 && model.fasteners[h.f]) { if (!hp.has(h.f)) hp.set(h.f, []); hp.get(h.f).push(h.p); }
  const hpart = new Map();
  for (const p of own) for (const h of p.holes || []) if (h.fi >= 0 && !hb.has(h.fi)) { hb.set(h.fi, p.block); hpart.set(h.fi, p); }
  (model.fasteners || []).forEach((f, i) => {
    const ps = hp.get(i); if (NOT_HW.test(f.name || '')) return;
    if (!ps) {   // без своих отверстий (кронштейн, уголок, составное изделие) — место по габариту из Базиса (скрипт 4.28+)
      const g = f.g; if (!g || !isFinite(g[0])) return;
      const c = [0, 1, 2].map(k => (g[k] + g[k + 3]) / 2);
      out.push({ name: f.name, path: f.path, block: inPath(f.path, c) || near(c), p: c, kind: 'fast', fi: i }); return;
    }
    const c = [0, 1, 2].map(k => ps.reduce((a, p) => a + p[k], 0) / ps.length);
    out.push({ name: f.name, block: hb.get(i) || near(c), p: c, kind: 'fast', fi: i, part: hpart.get(i) });
  });
  // Одно изделие часто приходит дважды: покупным изделием (furn) и крепежом с отверстиями (fasteners) —
  // ручка, выдвижная штанга, полкодержатель. Это одна позиция: крепёж того же названия, чьи отверстия
  // лежат у габарита изделия, сливаем с ним. Блок берём по отверстиям (деталь, в которой они сделаны) —
  // он точнее пути в Базисе.
  const title = n => String(n || '').split(/\r\n?|\n/)[0].toLowerCase().replace(/ё/g, 'е').replace(/[«»"'`“”]/g, '').replace(/\s+/g, ' ').trim();
  const TOLD = 25, drop = new Set(), used = new Set();
  const furns = out.filter(u => u.kind === 'furn' && u.g && isFinite(u.g[0]));
  for (const f of out) if (f.kind === 'fast') {
    const t = title(f.name); let best = null, bd = Infinity;
    for (const u of furns) {
      if (used.has(u) || title(u.name) !== t) continue;
      const g = u.g, c = f.p;
      if (c[0] < g[0] - TOLD || c[0] > g[3] + TOLD || c[1] < g[1] - TOLD || c[1] > g[4] + TOLD || c[2] < g[2] - TOLD || c[2] > g[5] + TOLD) continue;
      const d = Math.hypot(c[0] - u.p[0], c[1] - u.p[1], c[2] - u.p[2]); if (d < bd) { bd = d; best = u; }
    }
    if (!best) continue;
    used.add(best); drop.add(f); best.fsi = f.fi; if (f.part) best.part = f.part;
    if (f.block && f.block !== '—') best.block = f.block;
  }
  for (const u of out) {   // состав и размер параметрического изделия
    const f = (u.kind === 'furn' ? (model.furn || [])[u.fi] : (model.fasteners || [])[u.fi]) || {};
    if (f.kit && f.kit.length) u.kit = f.kit; if (f.el) u.el = f.el;
  }
  return (model._hw = out.filter(u => !drop.has(u)));
}
// Составная фурнитура — её вложенными позициями: название самого составного изделия нигде не показываем.
// → [{ …f, name, q, kit: нет }]; у обычной — она сама с q = 1.
export function kitOpen(list) {
  return list.flatMap(f => f.kit && f.kit.length
    ? f.kit.map(([name, q]) => ({ ...f, name, q: Math.max(1, +q || 1), kit: undefined, el: f.kit.length === 1 ? f.el : undefined }))
    : [{ ...f, q: 1 }]);
}
// Фурнитура модели для чертежей и спецификаций (q — сколько штук в записи)
export const hwList = model => model._hwl || (model._hwl = kitOpen(hardware(model)));
// Состав изделия одной строкой: «в составе: шуруп × 4, планка × 2 · размер 564 × 60 × 30»
export function kitText(f) {
  const one = n => String(n || '').split(/\r\n?|\n/)[0].trim(), r = [];
  if (f && f.kit && f.kit.length) r.push('в составе: ' + f.kit.map(([n, q]) => one(n) + (q > 1 ? ' × ' + q : '')).join(', '));
  if (f && f.el && f.el.some(v => v > 0)) r.push('размер ' + f.el.map(v => fmtL(v)).join(' × ') + uSfx());
  return r.join(' · ');
}

// Ящики внутри блока — для отдельных листов сборочного чертежа.
// Ящик — группа в пути Базиса, имя которой начинается со слова на «ящ» («ЯЩ-1 ШК-5», «Ящик В-Slide…»,
// «Корпус ящика…», «Секция вкладных ящиков»). Первый сегмент пути (имя проекта) и сам блок не считаются.
// Одинаковые группы (несколько ящиков одной модели в шкафу) и секции из нескольких ящиков
// делятся по месту: детали, касающиеся друг друга, — один ящик. Ящик — от 3 деталей.
// Вход: детали блоков (без помещения). Выход: [{ key, block, label, parts: [], box, zone }], сверху вниз.
const DRAWER_RE = /(^|[^а-яёa-z])ящ/i, BOTTOM_RE = /(^|[^а-яёa-z])дно/i;
export function drawerGroups(parts) {
  const zones = new Map();
  for (const p of parts) {
    const seg = String(p.path || '').split(' / '), blk = p.block || '—';
    for (let i = 1; i < seg.length; i++) {
      const t = seg[i].trim();
      if (t === blk || !DRAWER_RE.test(t)) continue;
      const zk = blk + '\u0001' + seg.slice(0, i + 1).join(' / ');
      if (!zones.has(zk)) zones.set(zk, { block: blk, label: t, prefix: seg.slice(0, i + 1).join(' / '), parts: [] });
      zones.get(zk).parts.push(p); break;
    }
  }
  const out = [], TOL = 1;
  const touch = (a, b) => { for (let k = 0; k < 3; k++) if (a[k] > b[k + 3] + TOL || b[k] > a[k + 3] + TOL) return false; return true; };
  for (const z of zones.values()) {
    const all = parts.filter(p => (p.block || '—') === z.block);
    if (z.parts.length >= all.length) continue;                     // весь блок — сам ящик: он и так на своём листе
    const items = z.parts.map(p => ({ p, b: partBox(p) })), withB = items.filter(o => o.b), noB = items.filter(o => !o.b);
    // связные группы по касанию габаритов
    const id = withB.map((_, i) => i), root = i => { while (id[i] !== i) i = id[i] = id[id[i]]; return i; };
    for (let i = 0; i < withB.length; i++) for (let j = i + 1; j < withB.length; j++) if (touch(withB[i].b, withB[j].b)) id[root(i)] = root(j);
    const cl = new Map();
    withB.forEach((o, i) => { const r = root(i); if (!cl.has(r)) cl.set(r, []); cl.get(r).push(o); });
    let groups = [...cl.values()];
    const big = groups.filter(g => g.filter(o => o.p.k === 'p').length >= 3);
    if (!big.length) continue;                                         // одиночный фасад и т.п. — не ящик
    const center = g => { const b = boxOf(g); return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; };
    // мелочь (планка, ручка-профиль) — к ближайшему ящику
    for (const g of groups) if (!big.includes(g)) {
      const c = center(g); let best = big[0], bd = Infinity;
      for (const h of big) { const d = Math.hypot(...center(h).map((v, k) => v - c[k])); if (d < bd) { bd = d; best = h; } }
      best.push(...g);
    }
    if (noB.length) big[0].push(...noB);
    // Секция из нескольких ящиков, детали которых касаются друг друга: делим по днам —
    // деталь относится к ящику, чьё дно ниже её середины и выше всех других таких.
    for (const g of big.slice()) {
      const bots = g.filter(o => o.b && o.p.k === 'p' && BOTTOM_RE.test(o.p.name || '')).sort((a, b) => a.b[1] - b.b[1]);
      if (bots.length < 2) continue;
      const parts = bots.map(() => []);
      for (const o of g) {
        const cy = o.b ? (o.b[1] + o.b[4]) / 2 : bots[0].b[1];
        let k = 0; for (let i = 0; i < bots.length; i++) if (bots[i].b[1] <= cy + 1) k = i;
        parts[k].push(o);
      }
      if (parts.some(x => x.filter(o => o.p.k === 'p').length < 3)) continue;     // два дна у одного ящика — не делим
      big.splice(big.indexOf(g), 1, ...parts);
    }
    groups = big.map(g => ({ g, box: boxOf(g) })).sort((a, b) => b.box[4] - a.box[4]);
    groups.forEach((o, j) => out.push({ key: 'ящ\u0001' + z.block + '\u0001' + out.length, block: z.block, zone: z.label, prefix: z.prefix,
      label: z.label + (groups.length > 1 ? ` (${j + 1})` : ''), parts: o.g.map(x => x.p).sort((a, b) => (a.n || 0) - (b.n || 0)), box: o.box }));
  }
  // Фасад ящика, лежащий в Базисе среди фасадов шкафа («Ф ЯЩ-3 ШК-5»), — к ящику, перед которым он стоит.
  const taken = new Set(out.flatMap(d => d.parts)), EXP = 30;
  for (const p of parts) {
    if (taken.has(p) || p.k !== 'p' || !DRAWER_RE.test(p.name || '')) continue;
    const b = partBox(p); if (!b) continue;
    let best = null, bv = 0;
    for (const d of out) {
      if (d.block !== (p.block || '—')) continue;
      let v = 1; for (let k = 0; k < 3; k++) v *= Math.max(0, Math.min(b[k + 3], d.box[k + 3] + EXP) - Math.max(b[k], d.box[k] - EXP));
      if (v > bv) { bv = v; best = d; }
    }
    if (best) { best.parts.push(p); best.parts.sort((x, y) => (x.n || 0) - (y.n || 0)); taken.add(p); best.box = boxOf([{ b: best.box }, { b }]); }
  }
  // одинаковые подписи в одном блоке — пронумеровать
  const seen = new Map();
  for (const d of out) { const k = d.block + '\u0001' + d.label; seen.set(k, (seen.get(k) || 0) + 1); }
  const cnt = new Map();
  for (const d of out) { const k = d.block + '\u0001' + d.label; if (seen.get(k) > 1) { const n = (cnt.get(k) || 0) + 1; cnt.set(k, n); d.label += ` (${n})`; } }
  return out;
}
function boxOf(list) {
  const w = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const o of list) if (o.b) for (let k = 0; k < 3; k++) { w[k] = Math.min(w[k], o.b[k]); w[k + 3] = Math.max(w[k + 3], o.b[k + 3]); }
  return w;
}

// Иерархические позиции Базиса: «01.05», «T1-05» (сборочная единица . деталь). Берём обозначение детали, если оно
// такого вида; иначе позиции всех сборок над деталью + своя (p.hp, скрипт с 4.28); иначе просто позиция из Базиса.
const HIER = /^[\dA-Za-zА-Яа-яЁё]{1,6}(?:[.\-\/][\dA-Za-zА-Яа-яЁё]{1,5})+$/;
export function hierPos(p) {
  const d = String(p.des || '').trim(), pos = String(p.pos || '').trim();
  if (HIER.test(d) && /\d/.test(d) && (!pos || d.replace(/^.*[.\-\/]/, '').replace(/^0+/, '') === pos.replace(/^0+/, ''))) return d;
  return String(p.hp || '').trim() || pos;
}
// Есть ли в модели иерархия: у большинства деталей позиция составная.
export const hasHier = parts => { const l = (parts || []).filter(p => /[.\-\/]/.test(hierPos(p))); return l.length > 0 && l.length >= parts.length * 0.6; };
export const cmpPos = (a, b) => String(a).localeCompare(String(b), 'ru', { numeric: true });
