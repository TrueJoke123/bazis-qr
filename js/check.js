// «Анализ модели»: ошибки конструктива по данным выгрузки (список — как в анализе Базиса).
// runCheck(model, cfg) — только расчёт, без DOM; openCheck(ctx) — панель поверх 3D.
// Настройки — localStorage 'bqr-check': { off: [ключи], v: { параметр: число } }.
import { toLocal, toGlobal, inPoly, partBox, roomPart, elemPoints, elemLength, edgesOf } from './model.js';
import { grooves } from './sections.js';
import { kindOf } from './sheets.js';

// [ключ, название, пояснение, параметры [[ключ, подпись, по умолчанию]], нужно: 'h' отверстия, 'p' петли, 'a' припуск, 'x' недоступно]
export const LIST = [
  ['edge', 'Ошибки торцевого сверления', 'Отверстие не посередине торца или слишком близко к пласти', [['mid', 'Отклонение от середины торца, мм', 0.5], ['wall', 'Стенка до пласти не меньше, мм', 2]], 'h'],
  ['minp', 'Минимальные детали с кромкой', 'Деталь слишком мала для кромочного станка', [['mw', 'Ширина детали не меньше, мм', 60], ['ml', 'Длина детали не меньше, мм', 150]]],
  ['rad', 'Мин. радиус с кромкой', 'Кромка на дуге слишком малого радиуса', [['r', 'Радиус не меньше, мм', 40]]],
  ['loose', 'Панель не закреплена', 'У панели и рядом с ней нет ни одного отверстия под крепёж', [['lt', 'Не проверять панели тоньше, мм', 10]], 'h'],
  ['big', 'Детали больше листа', 'Деталь не помещается на лист', [['sl', 'Длина листа, мм', 2800], ['sw', 'Ширина листа, мм', 2070], ['st', 'Обрезка края листа, мм', 10]]],
  ['joint', 'Стыки без крепежа', 'Торец одной панели стоит на пласти другой, а крепежа в стыке нет', [['jl', 'Стык не короче, мм', 100], ['jt', 'Не проверять панели тоньше, мм', 10]], 'h'],
  ['groove', 'Минимальный размер паза', 'Паз уже, чем толщина пилы или фрезы', [['gw', 'Ширина паза не меньше, мм', 3]]],
  ['tex', 'Ошибки текстуры', 'У материала нет ни картинки, ни цвета или материал не назначен', []],
  ['shelf', 'Петля в полку', 'Корпус петли попадает в полку, дно или крышу', [['hh', 'Запас вдоль двери от центра петли, мм', 20]], 'p'],
  ['face', 'Назначение лицевой стороны', 'Базис не передаёт на сайт, какая сторона лицевая', [], 'x'],
  ['allow', 'Отсутствует прифуговка', 'У кромки припуск на прифуговку равен 0', [['at', 'Проверять кромку толщиной от, мм', 0]], 'a'],
  ['hole', 'Мин. отверстия в пласть', 'Отверстие слишком тонкое или почти пробивает панель насквозь', [['hd', 'Диаметр не меньше, мм', 2], ['hr', 'Остаток материала под отверстием, мм', 1.5]], 'h'],
  ['hin', 'Петли внутри панели', 'Чашка петли закрыта другой панелью', [], 'p'],
  ['cnc', 'MAX Деталь для ЧПУ', 'Деталь с отверстиями или пазами больше стола станка', [['cl', 'Длина стола, мм', 2800], ['cw', 'Ширина стола, мм', 1300]]],
  ['dup', 'Дубликаты панелей', 'Две одинаковые панели стоят на одном месте', []],
  ['frac', 'Дробные размеры', 'Длина или ширина не в целых миллиметрах', [['fs', 'Размер кратен, мм', 1]]],
  ['open', 'Открытые торцы', 'Торец ЛДСП виден, а кромки на нём нет', [['ol', 'Не проверять торцы короче, мм', 20]]],
  ['hinge', 'Ошибки петель', 'Мало петель для высоты двери или чашка не на своём месте от края', [['h2', 'Две петли — дверь до, мм', 900], ['h3', 'Три петли — до, мм', 1600], ['h4', 'Четыре петли — до, мм', 2100], ['e0', 'От края двери до чашки от, мм', 2.5], ['e1', 'От края двери до чашки до, мм', 9]], 'p'],
  ['cross', 'Пересечение панелей', 'Панели заходят друг в друга (пазы учтены)', [['ct', 'Глубина больше, мм', 0.5]]],
];
const WHY = { h: 'В модели нет отверстий — проверить нечего', p: 'В модели нет дверей на петлях', a: 'Отправьте модель заново скриптом KONTUR 4.30 или новее: в этой выгрузке нет данных о прифуговке', x: 'Базис не передаёт эти данные на сайт — проверка пока недоступна' };

const f1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
const nm = p => String(p.name || p.des || 'Деталь').replace(/\s+/g, ' ').trim();
const FACADE = /фасад|двер|створк|^ф[\s.-]/i;

// Радиус дуги по трём точкам
function arcR(e) {
  const q = elemPoints(e); if (q.length < 3) return Infinity;
  const [a, b, c] = [q[0], q[Math.floor(q.length / 2)], e[0] === 'C' ? q[Math.floor(q.length / 4)] : q[q.length - 1]];
  const A = Math.hypot(b[0] - c[0], b[1] - c[1]), B = Math.hypot(a[0] - c[0], a[1] - c[1]), C = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const S = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  return S > 1e-6 ? A * B * C / (4 * S) : Infinity;
}

export function params(cfg) {
  const v = {}; for (const [, , , ps] of LIST) for (const [k, , d] of ps) { const x = cfg && cfg.v ? +cfg.v[k] : NaN; v[k] = cfg && cfg.v && cfg.v[k] != null && cfg.v[k] !== '' && x >= 0 ? x : d; }
  return v;
}

export function runCheck(model, cfg = {}) {
  const V = params(cfg), res = {}, off = new Set(cfg.off || []);
  for (const [k] of LIST) res[k] = { items: [], no: '' };
  const add = (k, parts, t) => res[k].items.push({ parts, t });
  // ---- тела: габарит в мире и «точка внутри» с учётом вырезов и пазов
  const own = model.parts.filter(p => !p.buy && !roomPart(p) && p.bb && isFinite(p.bb.x0) && p.m), R = [], byP = new Map();
  for (const p of own) {
    const b = partBox(p); if (!b) continue;
    let z0 = p.z0 || 0, z1 = z0 + (p.ed || p.t || 0); if (z1 < z0) [z0, z1] = [z1, z0];
    const o = toGlobal(p.m, 0, 0, 0), ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(a => toGlobal(p.m, ...a).map((v, i) => v - o[i]));
    const r = { p, b, z0, z1, ax, flat: p.k === 'p' && p.outer.length > 2 && !p.bend, t: z1 - z0 };
    r.cut = r.flat ? (p.loops || []).filter(l => l.pts !== p.outer).map(l => l.pts) : [];
    Object.defineProperty(r, 'gr', { get() { if (!this._g) { try { this._g = this.flat && p.mesh ? grooves(p) : []; } catch { this._g = []; } } return this._g; } });
    R.push(r); byP.set(p, r);
  }
  const inB = (b, q, e) => q[0] >= b[0] - e && q[1] >= b[1] - e && q[2] >= b[2] - e && q[0] <= b[3] + e && q[1] <= b[4] + e && q[2] <= b[5] + e;
  // e > 0 — глубже поверхности на e, e < 0 — допуск наружу
  const solid = (r, q, e) => {
    if (!inB(r.b, q, -e)) return false;
    if (!r.flat) return r.p.k !== 'x' || r.p.outer.length < 3 || (l => inPoly(l[0], l[1], r.p.outer))(toLocal(r.p.m, q));
    const [x, y, z] = toLocal(r.p.m, q), B = r.p.bb;
    if (z < r.z0 + e || z > r.z1 - e || x < B.x0 + e || x > B.x1 - e || y < B.y0 + e || y > B.y1 - e) return false;
    if (!inPoly(x, y, r.p.outer) && !(e < 0 && [[-e, 0], [e, 0], [0, -e], [0, e]].some(d => inPoly(x + d[0], y + d[1], r.p.outer)))) return false;
    if (r.cut.some(c => inPoly(x, y, c))) return false;
    return !r.gr.some(g => x > g.x0 - 0.3 && x < g.x1 + 0.3 && y > g.y0 - 0.3 && y < g.y1 + 0.3 && (g.up ? z > r.z1 - g.d - 0.3 : z < r.z0 + g.d + 0.3));
  };
  const P = R.filter(r => r.flat), holes = model.holes || [], kind = new Map(P.map(r => [r.p, kindOf(model, r.p)]));
  const glass = r => !!kind.get(r.p);

  // ---- петли: чашка (Ø 26–40) в пласти двери
  const cups = [];
  for (const r of P) for (const h of r.p.holes) {
    if (h.side === 'E' || h.dia < 25 || h.dia > 41 || !(/петл|hinge/i.test(h.f || '') || Math.abs(h.dia - 35) < 0.6)) continue;
    const B = r.p.bb, dx = Math.min(h.lx - B.x0, B.x1 - h.lx), dy = Math.min(h.ly - B.y0, B.y1 - h.ly), H = holes[h.hi]; if (!H) continue;
    if (Math.min(dx, dy) > 60) continue;                    // чашка далеко от края — это не петля
    cups.push({ r, h, a: dx < dy ? 1 : 0, e: Math.min(dx, dy) - h.dia / 2, lo: dx < dy ? h.lx - B.x0 < B.x1 - h.lx : h.ly - B.y0 < B.y1 - h.ly, q: toGlobal(r.p.m, h.lx, h.ly, h.side === 'A' ? r.z1 : r.z0), n: H.d.map(v => -v) });
  }
  const doors = new Set(cups.map(c => c.r));
  const door = r => doors.has(r) || FACADE.test(r.p.name || '');
  for (const [k, , , , need] of LIST) if ((need === 'h' && !holes.length) || (need === 'p' && !cups.length) || need === 'x' || (need === 'a' && !P.some(r => (r.p.butts || []).some(b => b.a != null)))) res[k].no = WHY[need];
  const go = (k, f) => { if (!off.has(k) && !res[k].no) f(); };

  go('edge', () => { for (const r of P) { const bad = [];
    for (const h of r.p.holes) if (h.side === 'E') {
      const d = Math.abs(h.z - r.t / 2), w = r.t / 2 - d - h.dia / 2;
      if (w < V.wall && w < r.t / 2 - h.dia / 2 - 0.05) bad.push(`Ø${f1(h.dia)}: до пласти ${f1(Math.max(0, w))} мм`); else if (d > V.mid) bad.push(`Ø${f1(h.dia)}: от середины торца ${f1(d)} мм`);
    }
    if (bad.length) add('edge', [r.p], uniq(bad)); } });
  go('minp', () => { for (const r of P) if ((r.p.butts || []).length && (r.p.W < V.mw || r.p.L < V.ml)) add('minp', [r.p], `${f1(r.p.L)} × ${f1(r.p.W)} мм`); });
  go('rad', () => { for (const r of P) { const q = edgesOf(r.p).filter(b => b.elem[0] !== 'L').map(b => arcR(b.elem)).filter(x => x < V.r - 0.05); if (q.length) add('rad', [r.p], 'радиус ' + uniq(q.map(x => 'R' + f1(x)))); } });
  go('loose', () => { for (const r of P) { if (r.t < V.lt || glass(r) || r.p.holes.length) continue; if (!holes.some(h => inB(r.b, h.p, 12))) add('loose', [r.p], 'нет крепежа рядом'); } });
  const over = (r, L, W) => Math.max(r.p.dw, r.p.dh) > Math.max(L, W) + 0.05 || Math.min(r.p.dw, r.p.dh) > Math.min(L, W) + 0.05;
  go('big', () => { for (const r of P) if (!/столешн|камень|кварц|акрил/i.test((r.p.mat || '') + ' ' + (r.p.name || '')) && over(r, V.sl - 2 * V.st, V.sw - 2 * V.st)) add('big', [r.p], `${f1(r.p.L)} × ${f1(r.p.W)} мм`); });
  go('cnc', () => { for (const r of P) if ((r.p.holes.length || (r.p.cuts || []).length) && over(r, V.cl, V.cw)) add('cnc', [r.p], `${f1(r.p.L)} × ${f1(r.p.W)} мм`); });
  go('groove', () => { for (const r of P) { const q = r.gr.map(g => Math.min(g.x1 - g.x0, g.y1 - g.y0)).filter(w => w < V.gw - 0.05); if (q.length) add('groove', [r.p], 'паз ' + uniq(q.map(w => f1(w) + ' мм'))); } });
  go('tex', () => { for (const r of R) { const n = r.p.mat || '', i = (model.mats || {})[n]; if (!n || /^noname$/i.test(n)) add('tex', [r.p], 'материал не назначен'); else if (!i || (!i.tex && !i.c)) add('tex', [r.p], n + ': нет картинки'); } });
  go('allow', () => { for (const r of P) { const b = (r.p.butts || []).filter(x => x.a != null && x.t >= V.at), z = b.filter(x => !(x.a > 0)); if (z.length) add('allow', [r.p], `без прифуговки ${z.length} из ${b.length} кромок`); } });
  go('hole', () => { for (const r of P) { const bad = [];
    for (const h of r.p.holes) if (h.side !== 'E') { const rest = r.t - h.dep; if (h.dia < V.hd - 0.01) bad.push(`Ø${f1(h.dia)}`); else if (!h.through && rest < V.hr - 0.01) bad.push(`Ø${f1(h.dia)}: остаётся ${f1(rest)} мм`); }
    if (bad.length) add('hole', [r.p], uniq(bad)); } });
  go('dup', () => { const m = new Map();
    for (const r of P) { const k = [...r.b.map(v => Math.round(v)), Math.round(r.p.L), Math.round(r.p.W)].join(); const o = m.get(k); if (o) add('dup', [r.p, o.p], `совпадает с «${nm(o.p)}»`); else m.set(k, r); } });
  go('frac', () => { const s = V.fs || 1, bad = v => Math.abs(v / s - Math.round(v / s)) * s > 0.05; for (const r of P) if (bad(r.p.L) || bad(r.p.W)) add('frac', [r.p], `${f1(r.p.L)} × ${f1(r.p.W)} мм`); });

  go('open', () => {
    const edged = new Set(P.filter(r => (r.p.butts || []).length).map(r => r.p.mat));
    for (const r of P) {
      const s = r.p.mat || ''; if (r.t < 10 || glass(r) || /^закл|заклад/i.test(r.p.name || '') || /мдф|хдф|mdf|hdf|двп/i.test(s) || !(/дсп/i.test(s) || edged.has(s))) continue;
      const has = new Set((r.p.butts || []).map(b => b.e)), bad = [];
      (r.p.c || []).forEach((e, i) => {
        if (has.has(i)) return; const len = elemLength(e); if (len < V.ol) return;
        const q = elemPoints(e), z = (r.z0 + r.z1) / 2; let open = 0;
        for (const f of [0.2, 0.5, 0.8]) {
          let acc = 0, j = 1, l = 0; for (; j < q.length; j++) { l = Math.hypot(q[j][0] - q[j - 1][0], q[j][1] - q[j - 1][1]); if (acc + l >= len * f || j === q.length - 1) break; acc += l; }
          const k = l ? (len * f - acc) / l : 0, dx = (q[j][0] - q[j - 1][0]) / (l || 1), dy = (q[j][1] - q[j - 1][1]) / (l || 1), x = q[j - 1][0] + dx * l * k, y = q[j - 1][1] + dy * l * k;
          let nx = -dy, ny = dx; if (inPoly(x + nx * 0.3, y + ny * 0.3, r.p.outer) && !r.cut.some(c => inPoly(x + nx * 0.3, y + ny * 0.3, c))) { nx = -nx; ny = -ny; }
          const g = toGlobal(r.p.m, x + nx, y + ny, z);
          if (!R.some(o => o !== r && solid(o, g, -0.6))) open++;
        }
        if (open) bad.push(`${f1(len)} мм`);
      });
      if (bad.length) add('open', [r.p], 'без кромки: ' + uniq(bad));
    }
  });

  go('shelf', () => { for (const c of cups) {
    const A = c.r.ax[c.a], T = c.r.ax[1 - c.a].map(v => c.lo ? -v : v), hit = new Set();
    for (const r of P) {
      if (r === c.r || doors.has(r) || Math.abs(r.ax[2][0] * A[0] + r.ax[2][1] * A[1] + r.ax[2][2] * A[2]) < 0.9) continue;
      for (const d of [6, 20, 40, 55]) for (const u of [0, 15]) for (const v of [-1, -0.5, 0, 0.5, 1]) if (!hit.has(r) && solid(r, c.q.map((q, i) => q + c.n[i] * d + T[i] * u + A[i] * v * V.hh), 0.3)) hit.add(r);
    }
    for (const r of hit) add('shelf', [c.r.p, r.p], `петля двери «${nm(c.r.p)}» попадает в «${nm(r.p)}»`);
  } });
  go('hin', () => { for (const c of cups) { const A = c.r.ax[c.a], q = c.q.map((v, i) => v + c.n[i] * 6);
    for (const r of P) if (r !== c.r && Math.abs(r.ax[2][0] * A[0] + r.ax[2][1] * A[1] + r.ax[2][2] * A[2]) < 0.9 && solid(r, q, 0.3)) { add('hin', [c.r.p, r.p], `чашка закрыта деталью «${nm(r.p)}»`); break; } } });
  go('hinge', () => { for (const r of doors) {
    const cs = cups.filter(c => c.r === r), bad = [], B = r.p.bb, side = new Map();
    for (const c of cs) { const k = c.a + '' + c.lo; side.set(k, [...(side.get(k) || []), c]); }
    const s = [...side.values()].sort((a, b) => b.length - a.length)[0], H = s[0].a ? B.y1 - B.y0 : B.x1 - B.x0, need = H <= V.h2 ? 2 : H <= V.h3 ? 3 : H <= V.h4 ? 4 : 5;
    if (s.length < need) bad.push(`петель ${s.length}, для ${f1(H)} мм нужно ${need}`);
    for (const c of cs) if (c.e < V.e0 - 0.05 || c.e > V.e1 + 0.05) { bad.push(`от края до чашки ${f1(c.e)} мм`); }
    if (bad.length) add('hinge', [r.p], uniq(bad));
  } });

  // ---- соседние пары
  if (!off.has('cross') || !(off.has('joint') || res.joint.no)) {
    const S = [...P].sort((a, b) => a.b[0] - b.b[0]), J = !off.has('joint') && !res.joint.no, X = !off.has('cross');
    const thin = r => { const k = r.ax[2].findIndex(v => Math.abs(v) > 0.999); return k; };
    const fis = new Map(P.map(r => [r, new Set(r.p.holes.map(h => h.fi).filter(f => f >= 0))]));
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length && S[j].b[0] <= S[i].b[3] + 1; j++) {
      const a = S[i], b = S[j], o = [0, 1, 2].map(k => [Math.max(a.b[k], b.b[k]), Math.min(a.b[k + 3], b.b[k + 3])]), d = o.map(q => q[1] - q[0]);
      if (d.some(v => v < -1)) continue;
      const mn = Math.min(...d);
      if (X && mn > V.ct) {
        const n = d.map(v => v < 25 ? 4 : 9), e = Math.min(0.25, V.ct / 2 || 0.1); let k = 0;
        for (let x = 0; x < n[0] && !k; x++) for (let y = 0; y < n[1] && !k; y++) for (let z = 0; z < n[2] && !k; z++) { const q = [x, y, z].map((v, i) => o[i][0] + d[i] * (v + 0.5) / n[i]); if (solid(a, q, e) && solid(b, q, e)) k = 1; }
        // паз есть в списке детали, но формы в выгрузке нет — тонкую панель в пазу ошибкой не считаем
        if (k && !((Math.min(a.t, b.t) <= 10) && ((a.t > b.t ? a : b).p.cuts || []).length && !(a.t > b.t ? a : b).gr.length)) { add('cross', [a.p, b.p], `«${nm(a.p)}» и «${nm(b.p)}»: на ${f1(mn)} мм`); continue; }
      }
      if (J && mn <= 1 && a.t >= V.jt && b.t >= V.jt && !door(a) && !door(b) && !glass(a) && !glass(b)) {
        const c = d.indexOf(mn), ta = thin(a), tb = thin(b); if (ta < 0 || tb < 0 || (ta === c) === (tb === c)) continue;   // нужен торец к пласти
        const rest = [0, 1, 2].filter(k => k !== c); if (Math.max(d[rest[0]], d[rest[1]]) < V.jl || Math.min(d[rest[0]], d[rest[1]]) < 8) continue;
        const mid = o.map(q => (q[0] + q[1]) / 2), up = a.b[c] > b.b[c] ? 1 : -1, A = [...mid], B = [...mid]; A[c] += up * 1.5; B[c] -= up * 1.5;
        if (!solid(a, A, 0) || !solid(b, B, 0)) continue;
        if ([...fis.get(a)].some(f => fis.get(b).has(f))) { const box = o.map(q => [q[0] - 60, q[1] + 60]); if (holes.some(h => fis.get(a).has(h.f) && fis.get(b).has(h.f) && h.p.every((v, k) => v >= box[k][0] && v <= box[k][1]))) continue; }
        if (holes.some(h => h.p.every((v, k) => v >= o[k][0] - 14 && v <= o[k][1] + 14))) continue;
        add('joint', [a.p, b.p], `«${nm(a.p)}» и «${nm(b.p)}»: стык ${f1(Math.max(d[rest[0]], d[rest[1]]))} мм`);
      }
    }
  }
  return res;
}
function uniq(a) { const m = new Map(); for (const x of a) m.set(x, (m.get(x) || 0) + 1); return [...m].slice(0, 4).map(([k, n]) => n > 1 ? `${k} (${n} шт.)` : k).join('; ') + (m.size > 4 ? '…' : ''); }

// ------------------------------------------------------------------ панель
const KEY = 'bqr-check';
const readCfg = () => { try { const c = JSON.parse(localStorage.getItem(KEY)) || {}; return { off: Array.isArray(c.off) ? c.off : [], v: c.v && typeof c.v === 'object' ? c.v : {} }; } catch { return { off: [], v: {} }; } };
// ctx: { host, model, viewer, esc, card(p), toast(t), onClose() }
export function openCheck({ host, model, viewer, esc, card, toast, onClose }) {
  let cfg = readCfg(), res = {}, sel = new Set(), rows = [], setOn = false;
  const prev = viewer.mark, box = document.createElement('div');
  box.id = 'chkPanel'; box.className = 'objpanel glass chk';
  box.innerHTML = `<div class="oph"><b>Анализ модели</b><span class="sp"></span><button class="btn ghost" data-a="set">Настройки</button><button class="btn ghost icon" data-a="x" title="Закрыть">✕</button></div>
    <div class="chk-b"><div class="chk-h">Ошибки:</div><div class="chk-c"></div><div class="chk-s" hidden></div><div class="chk-l"></div></div>`;
  document.body.appendChild(box);                          // поверх всего: и окон 3D, и нижних кнопок (css — .objpanel.chk)
  const place = () => { box.style.setProperty('--ct', Math.max(8, Math.round(host.getBoundingClientRect().top) + 14) + 'px'); };
  place(); const ro = new ResizeObserver(() => { if (!host.clientWidth) close(); else place(); }); ro.observe(host);   // ушли из 3D — окно закрывается
  const $ = s => box.querySelector(s), save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* приватный режим */ } };
  const live = () => LIST.filter(([k]) => !cfg.off.includes(k)), n = k => res[k].items.length;
  const label = p => (p.pos ? 'поз. ' + p.pos : '№ ' + (p.n ?? '—')) + ' · ' + nm(p);
  const paint = parts => { viewer.mark = parts.length ? new Set(parts) : null; viewer.applyVisibility(); };
  const chips = () => {
    const act = live().filter(([k]) => n(k)), total = act.reduce((a, [k]) => a + n(k), 0), all = act.length && act.every(([k]) => sel.has(k));
    $('.chk-c').innerHTML = live().map(([k, name, hint]) => `<button data-k="${k}" class="${sel.has(k) ? 'on' : ''}" ${n(k) ? '' : 'disabled'} title="${esc(res[k].no || hint)}"><span>${name}</span><i>${res[k].no ? '—' : n(k)}</i></button>`).join('')
      + `<button data-a="all" class="all ${all ? 'on' : ''}" ${total ? '' : 'disabled'}><span>Выделить все ошибки</span><i>${total}</i></button>`;
  };
  const list = () => {
    rows = live().filter(([k]) => sel.has(k)).flatMap(([k, name]) => res[k].items.map(x => ({ ...x, k, name })));
    let last = '';
    $('.chk-l').innerHTML = !rows.length ? `<p class="hint">${live().some(([k]) => n(k)) ? 'Нажмите на пункт — детали с ошибкой станут оранжевыми, ниже появится их список.' : 'Ошибок не найдено.'}</p>`
      : rows.slice(0, 400).map((x, i) => { const h = x.k !== last ? `<h4>${x.name}</h4>` : ''; last = x.k; return `${h}<div class="chk-r" data-i="${i}"><button data-a="go" title="Показать в 3D"><b>${esc(label(x.parts[0]))}</b><small>${esc(x.t)}</small></button><button data-a="card" class="btn ghost icon" title="Карточка детали">i</button></div>`; }).join('') + (rows.length > 400 ? '<p class="hint">Показаны первые 400.</p>' : '');
    paint(rows.flatMap(x => x.parts));
  };
  const sets = () => {
    const V = params(cfg);
    $('.chk-s').innerHTML = `<p class="hint">Выключенная проверка пропадает из списка. Настройки запоминаются для всех моделей.</p>`
      + LIST.map(([k, name, hint, ps]) => `<div class="chk-o"><label class="chk-t"><input type="checkbox" data-on="${k}" ${cfg.off.includes(k) ? '' : 'checked'}><span><b>${name}</b><small>${hint}</small></span></label>${ps.map(([q, t]) => `<label class="chk-v"><span>${t}</span><input type="number" min="0" step="any" data-v="${q}" value="${V[q]}"></label>`).join('')}</div>`).join('')
      + '<button class="btn ghost" data-a="def">Сбросить настройки</button>';
  };
  const calc = () => {
    try { res = runCheck(model, cfg); } catch (e) { console.error(e); toast('Анализ не получился: ' + (e.message || e)); for (const [k] of LIST) res[k] = { items: [], no: '' }; }
    for (const k of [...sel]) if (cfg.off.includes(k) || !n(k)) sel.delete(k);
    chips(); list();
  };
  const close = () => { ro.disconnect(); if (!box.isConnected) return; box.remove(); viewer.mark = prev && prev.size ? prev : null; viewer.applyVisibility(); onClose(); };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a, r = e.target.closest('.chk-r');
    if (b.dataset.k) { const k = b.dataset.k; if (!sel.delete(k)) sel.add(k); chips(); list(); }
    else if (a === 'all') { const act = live().filter(([k]) => n(k)).map(([k]) => k); sel = act.every(k => sel.has(k)) ? new Set() : new Set(act); chips(); list(); }
    else if (a === 'x') close();
    else if (a === 'set') { setOn = !setOn; box.classList.toggle('set', setOn); b.classList.toggle('on', setOn); b.textContent = setOn ? 'Готово' : 'Настройки'; if (setOn) sets(); $('.chk-s').hidden = !setOn; for (const s of ['.chk-h', '.chk-c', '.chk-l']) $(s).hidden = setOn; if (!setOn) calc(); }
    else if (a === 'def') { cfg = { off: [], v: {} }; save(); sets(); }
    else if (r) {
      const x = rows[+r.dataset.i]; box.querySelectorAll('.chk-r').forEach(q => q.classList.toggle('on', q === r));
      paint(x.parts); if (viewer.focusPart) viewer.focusPart(x.parts[0]);
      if (a === 'card') card(x.parts[0]);
    }
  });
  box.addEventListener('change', e => {
    const d = e.target.dataset;
    if (d.on) { cfg.off = cfg.off.filter(k => k !== d.on); if (!e.target.checked) cfg.off.push(d.on); }
    else if (d.v) { const v = parseFloat(String(e.target.value).replace(',', '.')); if (v >= 0) cfg.v[d.v] = v; else { delete cfg.v[d.v]; e.target.value = params(cfg)[d.v]; } }
    save();
  });
  calc();
  return { close };
}
