// «Расчёт количества петель» (?hinge=1): по высоте, ширине и весу фасада — сколько петель и где сверлить чашки.
import { esc } from './model.js';
const KEY = 'bqr-hinges';
// плотность, кг/м³
export const MATS = [['ldsp', 'ЛДСП', 700], ['mdf', 'МДФ', 780], ['mdfac', 'МДФ с акрилом / пластиком', 850], ['fan', 'Фанера', 680], ['wood', 'Массив (дуб, ясень)', 720], ['pine', 'Массив (сосна)', 520], ['glass', 'Стекло / зеркало', 2500]];
const HT = [900, 1600, 2000, 2400, 2800], WT = [6, 12, 17, 22, 27];   // до такой высоты / веса хватает 2, 3, 4, 5, 6 петель
const num = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const r1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
export function hinges(f) {
  const H = num(f.h), W = num(f.w), T = num(f.t), D = (MATS.find(m => m[0] === f.mat) || MATS[0])[2];
  if (!(H > 0 && W > 0 && T > 0)) return null;
  const kg = H * W * T * D / 1e9 + num(f.add), eff = kg * Math.max(1, W / 600);   // широкий фасад сильнее тянет петлю
  const by = (a, v) => { const i = a.findIndex(x => v <= x); return i < 0 ? a.length + 2 : i + 2; };
  const nh = by(HT, H), nw = by(WT, eff), auto = Math.max(nh, nw), n = num(f.n) >= 2 ? Math.min(12, Math.round(num(f.n))) : auto;
  const warn = [];
  if (H > 2800 || eff > 27) warn.push('Очень большой или тяжёлый фасад — уточните у производителя петель');
  if (W > 600) warn.push('Шире 600 мм — нагрузка на петли увеличена в расчёте');
  if (n < auto) warn.push(`По расчёту нужно не меньше ${auto}`);
  const e = Math.min(num(f.e) || 100, H / 3), pos = []; for (let i = 0; i < n; i++) pos.push(e + (H - 2 * e) * i / (n - 1));
  // петля не должна попасть на полку: отодвигаем на 50 мм от её оси
  const sh = String(f.sh || '').split(/[;\s]+/).map(num).filter(v => v > 0 && v < H), out = pos.map(p => { const s = sh.find(x => Math.abs(x - p) < 50); return s === undefined ? p : p >= s || p < 100 ? s + 50 : s - 50; });
  if (sh.length && out.some((p, i) => p !== pos[i])) warn.push('Петли сдвинуты, чтобы не попасть на полки');
  return { H, W, T, kg, n, auto, why: nw > nh ? 'по весу' : nh > nw ? 'по высоте' : 'по высоте и весу', pos: out.map(v => Math.round(v)), warn };
}
function sketch(f, r) {
  const k = Math.min(150 / r.W, 250 / r.H), w = r.W * k, h = r.H * k, L = f.side !== 'r', x0 = 62, y0 = 14, xc = L ? x0 + Math.max(4, 22.5 * k) : x0 + w - Math.max(4, 22.5 * k), dx = L ? x0 - 16 : x0 + w + 16;
  const y = v => y0 + h - v * k, all = [0, ...r.pos, r.H], tx = L ? dx - 4 : dx + 4;
  return `<svg class="hsk" viewBox="0 0 ${w + 124} ${h + 44}" role="img" aria-label="Эскиз фасада с петлями"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" class="hf"/>
    <path class="ho" d="M${L ? x0 : x0 + w} ${y0}L${L ? x0 + w : x0} ${y0 + h / 2}L${L ? x0 : x0 + w} ${y0 + h}"/>
    ${r.pos.map(v => `<circle cx="${xc}" cy="${y(v)}" r="${Math.max(3.4, 17.5 * k)}" class="hc"/>`).join('')}
    <line class="hd" x1="${dx}" y1="${y0}" x2="${dx}" y2="${y0 + h}"/>
    ${all.map(v => `<line class="hd" x1="${dx - 3}" y1="${y(v)}" x2="${dx + 3}" y2="${y(v)}"/>`).join('')}
    ${all.slice(1).map((v, i) => `<text x="${tx}" y="${y((v + all[i]) / 2) + 3.5}" text-anchor="${L ? 'end' : 'start'}">${Math.round(v - all[i])}</text>`).join('')}
    <text x="${x0 + w / 2}" y="${y0 + h + 14}" text-anchor="middle">${r1(r.W)}</text><text x="${x0 + w / 2}" y="${y0 - 4}" text-anchor="middle">${esc(f.name || '')}</text></svg>`;
}
export function hingePage(root) {
  const blank = p => ({ name: '', h: 720, w: 450, t: 16, mat: 'ldsp', add: '', q: 1, type: 'Накладная', side: 'l', e: 100, k: 5, sh: '', n: '', ...(p || {}) });
  let list; try { list = JSON.parse(localStorage.getItem(KEY)); } catch { /* нет */ }
  if (!Array.isArray(list) || !list.length) list = [blank({ name: 'Фасад 1' })];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* память заполнена */ } };
  const sel = (a, v, k) => `<select data-k="${k}">${a.map(([x, t]) => `<option value="${x}"${x === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const inp = (f, k, t, u = '', ph = '') => `<label>${t}<span><input data-k="${k}" type="text" ${/name|sh/.test(k) ? '' : 'inputmode="decimal"'} value="${esc(f[k] ?? '')}" placeholder="${ph}">${u ? `<i>${u}</i>` : ''}</span></label>`;
  const res = f => { const r = hinges(f); if (!r) return '<p class="muted">Введите высоту, ширину и толщину фасада.</p>';
    return `<div class="hres"><div class="hbig"><b>${r.n}</b><span>${r.n < 5 ? 'петли' : 'петель'} на фасад<small>${num(f.n) >= 2 ? 'задано вручную' : r.why} · вес ${r1(r.kg)} кг</small></span></div>
      <table class="htab"><thead><tr><th>Петля</th><th>От низа, мм</th><th>От верха, мм</th></tr></thead><tbody>${r.pos.map((v, i) => `<tr><td>${i + 1}</td><td>${v}</td><td>${Math.round(r.H - v)}</td></tr>`).join('')}</tbody></table>
      <p class="muted">Чашка Ø35 мм, глубина 12–13 мм, центр в ${r1((num(f.k) || 5) + 17.5)} мм от края фасада.</p>${r.warn.map(w => `<p class="hwarn">${w}</p>`).join('')}</div>${sketch(f, r)}`; };
  const total = () => {
    const m = new Map(); let n = 0, q = 0; for (const f of list) { const r = hinges(f), c = Math.max(0, Math.round(num(f.q))); if (!r) continue; q += c; n += r.n * c; m.set(f.type, (m.get(f.type) || 0) + r.n * c); }
    root.querySelector('.htot').innerHTML = `<b>Всего петель: ${n}</b><span>${[...m].map(([t, c]) => `${esc(t.toLowerCase())} — ${c}`).join(', ')}</span><span class="muted">фасадов: ${q}</span>`;
  };
  const draw = () => {
    root.innerHTML = `<div class="doc util"><div class="homehead"><div><small>По высоте, ширине и весу фасада</small><h1>Расчёт количества петель</h1></div><span class="sp"></span>
      <button class="btn grad noprint" data-a="add">＋ Добавить фасад</button><button class="btn ghost noprint" data-a="print">🖨 Печать</button></div>
      <div class="htot"></div>
      ${list.map((f, i) => `<section class="hcard" data-i="${i}"><div class="hform">
        ${inp(f, 'name', 'Название', '', 'Фасад ' + (i + 1))}${inp(f, 'h', 'Высота', 'мм')}${inp(f, 'w', 'Ширина', 'мм')}${inp(f, 't', 'Толщина', 'мм')}
        <label>Материал${sel(MATS, f.mat, 'mat')}</label>${inp(f, 'q', 'Фасадов', 'шт.')}
        <label>Петля${sel([['Накладная', 'Накладная'], ['Полунакладная', 'Полунакладная'], ['Вкладная', 'Вкладная'], ['Угловая', 'Угловая']], f.type, 'type')}</label>
        <label>Петли${sel([['l', 'Слева'], ['r', 'Справа']], f.side, 'side')}</label>
        <details><summary>Дополнительно</summary><div>${inp(f, 'add', 'Ручка, декор', 'кг', '0')}${inp(f, 'e', 'Крайняя петля от края', 'мм')}${inp(f, 'k', 'Край фасада — край чашки', 'мм')}${inp(f, 'n', 'Петель вручную', 'шт.', 'авто')}${inp(f, 'sh', 'Полки на высоте', 'мм', '350 700')}</div></details>
        <div class="hbtn noprint"><button data-a="copy">Повторить</button><button data-a="rm"${list.length > 1 ? '' : ' disabled'}>Удалить</button></div></div><div class="hout">${res(f)}</div></section>`).join('')}
      <p class="muted">Расчёт по общепринятой таблице для четырёхшарнирных петель: до 900 мм и 6 кг — 2 петли, до 1600 мм и 12 кг — 3, до 2000 мм и 17 кг — 4, до 2400 мм и 22 кг — 5. Для своей фурнитуры сверяйтесь с каталогом производителя.</p></div>`;
    total();
  };
  root.oninput = e => {
    const k = e.target.dataset.k, c = e.target.closest('.hcard'); if (!k || !c) return;
    const f = list[+c.dataset.i]; f[k] = e.target.value; save(); c.querySelector('.hout').innerHTML = res(f); total();
  };
  root.onclick = e => {
    const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a, c = b.closest('.hcard'), i = c ? +c.dataset.i : 0;
    if (a === 'print') return print();
    if (a === 'add') list.push(blank({ name: 'Фасад ' + (list.length + 1) }));
    if (a === 'copy') list.splice(i + 1, 0, { ...list[i], name: list[i].name + ' (2)' });
    if (a === 'rm') list.splice(i, 1);
    save(); draw(); if (a === 'add') root.querySelector('.hcard:last-of-type').scrollIntoView({ block: 'center' });
  };
  draw();
}
