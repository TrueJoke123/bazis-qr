// Раскрой → «Список»: Excel со списком деталей и всеми видами обработки.
import { fmtL } from './model.js';
import { viewMap, isCurved, contourInfo, cutoutsOf, cornerAngles } from './drawing.js';
import { cutSections } from './sections.js';

const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
const r1 = v => Math.round(v * 10) / 10, tryDo = (f, d) => { try { return f(); } catch { return d; } };
const plain = s => String(s || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
const SIDE = { b: 'длинная 1', t: 'длинная 2', l: 'короткая 1', r: 'короткая 2' }, FACE = { A: 'Пласть A', B: 'Пласть B', E: 'Торец' };

// Все обработки одной детали строками: [вид, где, X, Y, Z, Ø / ширина, высота, глубина, примечание]
export function worksOf(p) {
  const out = [], vm = tryDo(() => viewMap(p, false), null);
  if (vm) for (const h of p.holes || []) { const [u, v] = vm.uv(h.lx, h.ly); out.push(['Отверстие', FACE[h.side] + (h.through ? ', сквозное' : ''), r1(u), r1(v), h.side === 'E' ? r1(h.z) : '', r1(h.dia), '', r1(h.dep), String(h.f || '').replace(/[\r\n]+/g, ' · ')]); }
  const sec = tryDo(() => cutSections(p, 20), []);
  for (const s of sec) { const t = plain(s.text); out.push([t.split(' ')[0] || 'Паз', s.along === 'X' ? 'вдоль X' : 'вдоль Y', '', '', '', r1(s.w), '', r1(s.d), t]); }
  for (const c of p.plast || []) out.push(['Облицовка пласти', '', '', '', '', '', '', '', String(c)]);
  for (const c of p.cuts || []) out.push(['Паз (Базис)', '', '', '', '', '', '', '', String(c)]);
  if (vm) for (const z of tryDo(() => cutoutsOf(p), [])) out.push([z.circle ? 'Вырез круглый' : 'Вырез', 'насквозь', r1(z.u0), r1(z.v0), '', r1(z.w), z.circle ? '' : r1(z.h), r1(p.t), 'X, Y — от левого и нижнего края']);
  if (vm && tryDo(() => isCurved(p), false)) {
    const inf = tryDo(() => contourInfo(p), []);
    for (const i of inf) if (i.t === 'A') out.push(['Криволинейный срез', 'контур', r1(i.a[0]), r1(i.a[1]), '', '', '', r1(p.t), `Дуга R${fmtL(i.r)}, длина ${fmtL(i.len)}`]);
      else if (i.t === 'L' && i.skew) out.push(['Скос', 'контур', r1(i.a[0]), r1(i.a[1]), '', '', '', r1(p.t), `Длина ${fmtL(i.len)}, угол ${r1(i.ang)}°`.replace('.', ',')]);
    for (const a of tryDo(() => cornerAngles(p), [])) out.push(['Угол контура', 'контур', r1(a.uv[0]), r1(a.uv[1]), '', '', '', '', `Внутренний угол ${r1(a.ang)}°`.replace('.', ',')]);
  }
  return out;
}

const sum = w => {                                       // «Отверстие Ø5 × 12 — 4 шт.; …»
  const m = new Map(); for (const x of w) { const k = x[0] === 'Отверстие' ? `${x[1]}: Ø${fmtL(x[5])} × ${fmtL(x[7])}` : x[8] && !/^X, Y/.test(x[8]) ? (/^(Дуга|Длина|Внутр)/.test(x[8]) ? `${x[0]}: ${x[8]}` : x[8]) : `${x[0]} ${fmtL(x[5])}${x[6] ? ' × ' + fmtL(x[6]) : ''}`; m.set(k, (m.get(k) || 0) + 1); }
  return [...m].map(([k, n]) => n > 1 ? `${k} — ${n} шт.` : k).join('; ');
};

// items — [{ p, id, g }] из раскроя; одинаковые детали — одной строкой с количеством
export function cutRows(items, { edges, where }) {
  const by = new Map();
  for (const { p, id, g } of items) {
    const e = edges(p), w = worksOf(p), k = JSON.stringify([p.name || p.label, p.mat, r1(p.t), r1(p.L), r1(p.W), e, g, w]);
    if (!by.has(k)) by.set(k, { p, e, g, w, ns: [], sh: new Set() }); const o = by.get(k); o.ns.push(p.n); o.sh.add(where.get(id) || '');
  }
  const L = [...by.values()].sort((a, b) => String(a.p.mat).localeCompare(String(b.p.mat), 'ru') || (parseFloat(a.ns[0]) || 0) - (parseFloat(b.ns[0]) || 0));
  const list = [['Поз.', 'Название', 'Материал', 'Толщина, мм', 'Длина, мм', 'Ширина, мм', 'Кол-во, шт.', 'Кромка: длинная 1', 'Кромка: длинная 2', 'Кромка: короткая 1', 'Кромка: короткая 2', 'Стороны кромления', 'Кромка, м (на все)', 'Текстура', 'Форма', 'Отверстия', 'Пазы, фрезеровки, вырезы', 'Площадь, м² (на все)', 'Листы раскроя']];
  const work = [['Поз.', 'Название', 'Кол-во деталей', 'Обработка', 'Где', 'X, мм', 'Y, мм', 'Z, мм (торец)', 'Ø / ширина, мм', 'Высота, мм', 'Глубина, мм', 'Примечание']];
  for (const { p, e, g, w, ns, sh } of L) {
    const n = ns.length, pos = ns.join(', '), name = p.name || p.label || '', sd = 'btlr'.split('').filter(s => e[s]), len = sd.reduce((a, s) => a + (s === 'b' || s === 't' ? p.L : p.W), 0);
    list.push([pos, name, p.mat || '', r1(p.t), r1(p.L), r1(p.W), n, e.b || '', e.t || '', e.l || '', e.r || '', sd.length === 4 ? 'по кругу' : sd.map(s => SIDE[s]).join(', ') || 'без кромки', Math.round(len * n / 10) / 100,
      g === 'L' ? 'вдоль длины' : g === 'W' ? 'вдоль ширины' : '', tryDo(() => isCurved(p), false) ? 'фигурная' : 'прямоугольная', sum(w.filter(x => x[0] === 'Отверстие')), sum(w.filter(x => x[0] !== 'Отверстие')), Math.round(p.L * p.W * n / 1e3) / 1e3, [...sh].filter(Boolean).join(', ')]);
    for (const x of w) work.push([pos, name, n, ...x]);
  }
  return { list, work };
}

export async function saveCutXls(items, o, name) {
  const { list, work } = cutRows(items, o), X = await import(XLSX_URL), wb = X.utils.book_new();
  for (const [t, rows] of [['Детали', list], ['Обработка', work]]) {
    const ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map((_, c) => ({ wch: Math.min(60, Math.max(8, ...rows.map(r => String(r[c] ?? '').length + 2))) }));
    ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) }; X.utils.book_append_sheet(wb, ws, t);
  }
  X.writeFile(wb, name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 90) + '.xlsx');
  return { list, work };
}
