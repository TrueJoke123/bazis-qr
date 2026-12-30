// «Бланк малярки» и «Техническое задание на шпонирование»: список деталей под покраску или шпон и листы самих деталей.
// Детали находятся по материалу, названию и облицовке; лишние и недостающие отмечаются галочками. Вкладки видит только владелец и админ.
// Правки лежат там же, где у бланков стекла и зеркал: ctx.get()/save(), ключи paint и veneer.
import { isRoom, qrSvg, groupSame, logoHtml, partSheets, printSheets } from './sheets.js';
import { drawingSVG, isCurved, cutoutsOf, hasGrain } from './drawing.js';
import { hierPos, cmpPos } from './model.js';
import { initAnnotations } from './annotate.js';
import { initSheetZoom } from './sheetzoom.js';
import { initSheetNav } from './sheetnav.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mm1 = v => String(Math.round((+v || 0) * 10) / 10).replace('.', ','), num = s => parseFloat(String(s).replace(/\s/g, '').replace(',', '.')) || 0, f2 = v => v.toFixed(2).replace('.', ',');
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const SIDES = [['2e', '2 стороны и торцы'], ['1e', '1 сторона и торцы'], ['2', '2 стороны'], ['1', '1 сторона'], ['e', 'Только торцы']];
const PAINT = /эмал|краск|крашен|окраш|покрас|под\s+грунт|(^|[^a-zа-я])(ral|рал|ncs)([^a-zа-я]|$)/i, VENEER = /шпон/i;
const KIND = {
  paint: { title: 'Бланк малярки', re: PAINT, what: 'под покраску', none: 'Деталей под покраску в модели не нашлось. Отметьте их в списке «Какие детали в бланке» или добавьте строку.', qr: 'покраска в 3D', view: 'sk',
    cols: [['pos', 'Поз.'], ['name', 'Наименование'], ['mat', 'Материал'], ['h', 'Длина, мм'], ['w', 'Ширина, мм'], ['t', 'Толщина, мм'], ['q', 'Кол.'], ['sd', 'Красить'], ['color', 'Цвет'], ['s', 'Площадь, м²'], ['work', 'Фрезеровка, вырезы'], ['note', 'Примечание']],
    fields: [['order', 'Заказ'], ['client', 'Заказчик'], ['phone', 'Телефон'], ['date', 'Дата'], ['due', 'Срок'], ['color', 'Цвет (RAL, NCS)'], ['gloss', 'Блеск'], ['system', 'Грунт и лак'], ['firm', 'Маляр'], ['note', 'Комментарий']] },
  veneer: { title: 'Техническое задание на шпонирование', re: VENEER, what: 'под шпон', none: 'Деталей под шпон в модели не нашлось. Отметьте их в списке «Какие детали в бланке» или добавьте строку.', qr: 'шпон в 3D', view: 'full',
    cols: [['pos', 'Поз.'], ['name', 'Наименование'], ['mat', 'Материал'], ['h', 'Длина, мм'], ['w', 'Ширина, мм'], ['t', 'Толщина, мм'], ['q', 'Кол.'], ['sd', 'Шпонировать'], ['color', 'Шпон'], ['dir', 'Направление текстуры'], ['s', 'Площадь, м²'], ['note', 'Примечание']],
    fields: [['order', 'Заказ'], ['client', 'Заказчик'], ['phone', 'Телефон'], ['date', 'Дата'], ['due', 'Срок'], ['color', 'Порода шпона'], ['gloss', 'Толщина шпона, мм'], ['system', 'Подбор рисунка'], ['firm', 'Отделка (лак, масло)'], ['note', 'Комментарий']] },
};
const dims = p => [Math.max(p.L || 0, p.W || 0), Math.min(p.L || 0, p.W || 0)];
const textOf = p => [p.mat, p.name, ...(p.plast || []), ...(p.clad || []).map(c => c && c.m)].filter(Boolean).join(' | ');
// Маляру не нужны стекло, металл и покупные изделия, даже если в названии есть RAL
const auto = (kind, p) => KIND[kind].re.test(textOf(p)) && !p.buy && !/стекл|зеркал|металл|алюмин|стал[ьи]/i.test(p.mat || '');
const keyOf = g => hash(g.key), usable = p => !isRoom(p) && !p.buy && p.L > 0 && p.W > 0;
const picked = (kind, g, st) => st.on.includes(keyOf(g)) || (!st.off.includes(keyOf(g)) && auto(kind, g.p));
const state = (all, kind) => ({ f: {}, r: {}, on: [], off: [], add: [], side: '', split: 0, view: KIND[kind].view, ...((all || {})[kind] || {}) });
// Детали бланка — для подсветки в 3D по QR (&mark=paint | veneer)
export const finishParts = (model, kind, all) => { const st = state(all, kind); return groupSame(model.parts.filter(usable)).filter(g => picked(kind, g, st)).flatMap(g => g.parts); };

function sideOf(kind, p) {
  if (kind === 'paint') return /не\s*лам/i.test(p.mat || '') ? '2e' : /(^|[^а-я])лам/i.test(p.mat || '') ? '1e' : '2e';
  const c = (p.clad || p.plast || []).filter(x => VENEER.test((x && x.m) || x || '')).length; return c === 1 ? '1e' : '2e';
}
function colorOf(kind, p) {
  const t = textOf(p), m = kind === 'paint' ? t.match(/(ral|рал)\s*-?\s*(\d{4})/i) || t.match(/ncs\s*s?\s*[\dA-Zа-я-]{4,}/i) : t.match(/шпон[а-я]*\s+([^|,;(]{3,30})/i);
  return !m ? '' : kind === 'veneer' ? m[1].trim() : /^ncs/i.test(m[0]) ? m[0].toUpperCase() : 'RAL ' + m[2];
}
const areaRow = (h, w, t, s) => (h * w * (s[0] === 'e' ? 0 : +s[0]) + (s.includes('e') ? 2 * (h + w) * t : 0)) / 1e6;   // стороны и торцы по всему периметру
let openPick = false, find = '';

export function renderFinish(root, model, kind, ctx) {
  const K = KIND[kind], st = state(ctx.get(), kind), groups = groupSame(model.parts.filter(usable)), today = new Date().toLocaleDateString('ru-RU');
  const put = () => { const next = { ...(ctx.get() || {}) }; if (!Object.keys(st.f).length && !Object.keys(st.r).length && !st.on.length && !st.off.length && !st.add.length && !st.side && !st.split && st.view === K.view) delete next[kind]; else next[kind] = { ...st }; ctx.save(next); };
  const posOf = g => { const l = [...new Set(g.parts.map(x => hierPos(x) || (x.n != null ? '№' + x.n : '')).filter(Boolean))].sort(cmpPos); return l.length > 4 ? l.slice(0, 4).join(', ') + '…' : l.join(', '); };
  const rows = groups.filter(g => picked(kind, g, st)).map(g => {
    const p = g.p, [h, w] = dims(p), gr = hasGrain(p) ? (p.grain === 1 ? p.dw : p.dh) || 0 : 0, c = cutoutsOf(p).length, z = (p.cuts || []).filter(Boolean).length, ho = (p.holes || []).length;
    return { id: keyOf(g), g, d: { pos: posOf(g), name: p.name || '', mat: p.mat || '', h: mm1(h), w: mm1(w), t: mm1(p.t), q: String(g.parts.length), sd: st.side || sideOf(kind, p), color: colorOf(kind, p), dir: gr ? `вдоль ${mm1(gr)} мм` : '',
      work: [z ? 'пазы: ' + z : '', c ? 'вырезы: ' + c : '', ho ? 'отв.: ' + ho : ''].filter(Boolean).join('; '), note: [isCurved(p) ? 'криволинейная, см. лист детали' : '', p.bend ? `гнутая R${mm1(p.bend.R)}` : ''].filter(Boolean).join('; ') } };
  }).sort((a, b) => cmpPos(a.d.pos, b.d.pos)).concat(st.add.map(id => ({ id, own: true, d: { q: '1', sd: st.side || '2e' } })));
  const val = (r, k) => (st.r[r.id] && st.r[r.id][k] !== undefined ? st.r[r.id][k] : r.d[k] || ''), changed = (r, k) => !!st.r[r.id] && st.r[r.id][k] !== undefined && !r.own;
  const fd = { order: [model.name, model.order].filter(Boolean).join(' · '), date: today }, fv = k => (st.f[k] !== undefined ? st.f[k] : fd[k] || ''), color = r => val(r, 'color') || fv('color');
  const area = r => areaRow(num(val(r, 'h')), num(val(r, 'w')), num(val(r, 't')), val(r, 'sd')) * num(val(r, 'q')), edge = r => val(r, 'sd').includes('e') ? areaRow(num(val(r, 'h')), num(val(r, 'w')), num(val(r, 't')), 'e') * num(val(r, 'q')) : 0, sum = l => l.reduce((a, r) => [a[0] + num(val(r, 'q')), a[1] + area(r), a[2] + edge(r)], [0, 0, 0]);
  // Один общий бланк или свой на каждую толщину
  const thick = r => mm1(num(val(r, 't'))), ts = [...new Set(rows.map(thick))].sort((a, b) => num(a) - num(b)), secs = st.split && ts.length ? ts.map(t => ({ t, rows: rows.filter(r => thick(r) === t) })) : [{ t: '', rows }], secOf = r => secs.find(s => s.rows.includes(r));
  const ed = 'contenteditable="plaintext-only" spellcheck="false"', url = ctx.markUrl ? ctx.markUrl(kind) : '', N = K.cols.length, si = K.cols.findIndex(c => c[0] === 's'), qi = K.cols.findIndex(c => c[0] === 'q');
  const head = (n, total, title) => `<div class="sc-head sc-asm"><div class="sc-l">${logoHtml(ctx.logo || 'base')}</div><h1>${esc(title)}</h1><div class="sc-r"><div class="sc-meta">лист ${n} из ${total} · ${esc(fv('date'))}<br>${esc(fv('order'))}</div>
    ${url ? `<div class="sc-qr" title="${esc(url)}">${qrSvg(url)}<small>${K.qr}</small></div>` : ''}</div></div>`;
  const byColor = l => { const m = new Map(); for (const r of l) { const k = color(r) || (kind === 'paint' ? 'цвет не указан' : 'шпон не указан'); m.set(k, (m.get(k) || 0) + area(r)); } return m.size > 1 || !m.has(kind === 'paint' ? 'цвет не указан' : 'шпон не указан') ? [...m].map(([k, s]) => `${esc(k)} — <b>${f2(s)} м²</b>`).join('; ') : ''; };
  const under = l => { const s = sum(l), c = byColor(l); return `${kind === 'paint' ? 'Под покраску' : 'Под шпон'}: стороны ${f2(s[1] - s[2])} м² + торцы ${f2(s[2])} м² = <b>${f2(s[1])} м²</b>${c ? '<br>' + c : ''}`; };

  // Таблица режется на листы А4 по высоте строк
  const lines = r => Math.max(1, Math.ceil(String(val(r, 'name')).length / 28), Math.ceil(String(val(r, 'mat')).length / 34), Math.ceil(String(val(r, 'pos')).length / 11), Math.ceil(String(val(r, 'note')).length / 20), Math.ceil(String(val(r, 'work')).length / 20), Math.ceil(String(val(r, 'color')).length / 17));
  const paged = l => {
    const pages = [[]]; let left = 88; for (const r of l) { const h = lines(r) * 3.7 + 2.4; if (left < h && pages[pages.length - 1].length) { pages.push([]); left = 138; } pages[pages.length - 1].push(r); left -= h; }
    if (left < 26 && pages[pages.length - 1].length > 3) pages.push(pages[pages.length - 1].splice(-3));   // место под итог и подписи
    return pages;
  };
  const tr = (r, i) => `<tr data-id="${esc(r.id)}"><td>${i + 1}</td>${K.cols.map(([k]) => k === 's' ? `<td class="c-s">${f2(area(r))}</td>` : k === 'sd' ? `<td class="c-sd${changed(r, k) ? ' mod' : ''}"><select class="noprint" data-sd aria-label="Стороны">${SIDES.map(([v, t]) => `<option value="${v}"${v === val(r, 'sd') ? ' selected' : ''}>${t}</option>`).join('')}</select><span class="fb-p">${(SIDES.find(x => x[0] === val(r, 'sd')) || SIDES[0])[1]}</span></td>`
    : `<td class="c-${k}${changed(r, k) ? ' mod' : ''}" ${ed} data-c="${k}"${k === 'color' && fv('color') ? ` data-ph="${esc(fv('color'))}"` : ''}>${esc(val(r, k))}</td>`).join('')}<td class="noprint"><button class="bx" title="Убрать из бланка" aria-label="Убрать из бланка">✕</button></td></tr>`;
  const sheets = [], big = () => url ? `<div class="fb-qr" title="${esc(url)}">${qrSvg(url)}<small>${kind === 'paint' ? 'Наведите камеру: 3D-модель, крашеные детали подсвечены' : 'Наведите камеру: 3D-модель, детали под шпон подсвечены'}</small></div>` : '';
  secs.forEach((S, si0) => { const pages = paged(S.rows); let k0 = 0; pages.forEach((pg, i) => { const from = k0, last = i === pages.length - 1; k0 += pg.length; sheets.push((n, total) => { const s = sum(S.rows); return `<section class="sheet sc-sheet sc-blank fb" data-sec="${si0}" data-ak="${kind === 'paint' ? 'Малярка' : 'Шпон'}${S.t ? ' ' + S.t + ' мм ·' : ''} ${i + 1}">${head(n, total, K.title + (S.t ? ' · ' + S.t + ' мм' : ''))}
    ${i ? '' : `<div class="fb-top"><div class="bf fb-f">${K.fields.map(([k, t]) => `<div class="bf-${k}"><span>${t}</span><b ${ed} data-f="${k}">${esc(fv(k))}</b></div>`).join('')}</div>${big()}</div>`}
    <table class="sct bt"><thead><tr><th>№</th>${K.cols.map(([k, t]) => `<th class="c-${k}">${t}</th>`).join('')}<th class="noprint"></th></tr></thead><tbody>${pg.map((r, j) => tr(r, from + j)).join('')}${rows.length ? '' : `<tr class="noprint"><td colspan="${N + 2}" class="bn">${K.none}</td></tr>`}</tbody>
    ${last ? `<tfoot><tr class="tot"><td colspan="${qi + 1}">Итого</td><td data-t="q">${mm1(s[0])}</td><td colspan="${si - qi - 1}"></td><td data-t="s">${f2(s[1])}</td><td colspan="${N - si}"></td></tr></tfoot>` : ''}</table>
    ${last ? `<div class="fb-c">${under(S.rows)}</div><div class="bs"><span>Заказ сдал</span><span>Заказ принял</span></div>` : ''}<div class="sc-foot">${n} / ${total}</div></section>`; }); }); });

  // Листы деталей: каждая на своём листе или эскизы по четыре; криволинейные и гнутые — всегда целым листом
  const withG = rows.filter(r => r.g), full = st.view === 'no' ? [] : withG.filter(r => st.view === 'full' || isCurved(r.g.p) || r.g.p.bend), small = st.view === 'sk' ? withG.filter(r => !full.includes(r)) : [];
  const task = r => { const s = SIDES.find(x => x[0] === val(r, 'sd')) || SIDES[0]; return [`${kind === 'paint' ? 'Красить' : 'Шпонировать'}: <b>${s[1].toLowerCase()}</b>`, color(r) ? `${kind === 'paint' ? 'цвет' : 'шпон'}: <b>${esc(color(r))}</b>` : '', kind === 'paint' && fv('gloss') ? `блеск: <b>${esc(fv('gloss'))}</b>` : '', kind === 'veneer' && val(r, 'dir') ? `текстура: <b>${esc(val(r, 'dir'))}</b>` : '', `площадь: <b>${f2(area(r))} м²</b>`, val(r, 'note') ? esc(val(r, 'note')) : ''].filter(Boolean).join(' · '); };
  for (const r of full) partSheets(r.g.p, { ...ctx, logo: ctx.logo || 'base', doc: K.title, date: fv('date') || today, parts: r.g.parts }).filter((f, i) => !i || f(1, 1).includes('<table')).forEach((f, i) => sheets.push((n, total) => i ? f(n, total) : f(n, total).replace('<div class="sc-body', () => `<div class="fb-task">${task(r)}</div><div class="sc-body`)));
  for (let i = 0; i < small.length; i += 4) sheets.push((n, total) => `<section class="sheet sc-sheet" data-ak="Эскизы ${i / 4 + 1}">${head(n, total, 'Эскизы деталей')}<div class="sc-body sk4">${small.slice(i, i + 4).map(r => `<div class="sk"><b>${esc(val(r, 'pos'))} · ${esc(val(r, 'name'))}</b><small>${esc(val(r, 'h'))} × ${esc(val(r, 'w'))} × ${esc(val(r, 't'))} мм · ${esc(val(r, 'q'))} шт.</small><small>${task(r)}</small><div class="skd">${drawingSVG(r.g.p)}</div></div>`).join('')}</div><div class="sc-foot">${n} / ${total}</div></section>`);

  // Выбор деталей: материалы, внутри — детали
  const byMat = new Map(); for (const g of groups) { const m = g.p.mat || 'Без материала'; byMat.has(m) || byMat.set(m, []); byMat.get(m).push(g); }
  const pick = [...byMat].sort((a, b) => a[0].localeCompare(b[0], 'ru')).map(([m, l]) => { const c = l.filter(g => picked(kind, g, st)).length;
    return `<details class="fb-m" data-m="${esc(m)}"><summary><input type="checkbox" data-pm="${esc(m)}"${c === l.length ? ' checked' : ''}${c && c < l.length ? ' data-some' : ''} aria-label="Все детали материала"> ${esc(m)} <small class="muted">${c} из ${l.length}</small></summary>${l.map(g => `<label><input type="checkbox" data-pg="${keyOf(g)}"${picked(kind, g, st) ? ' checked' : ''}> ${esc(posOf(g))} ${esc(g.p.name || '')} <small class="muted">${mm1(g.p.L)} × ${mm1(g.p.W)} × ${mm1(g.p.t)} · ${g.parts.length} шт.</small></label>`).join('')}</details>`; }).join('');
  const total = sheets.length, has = !!(ctx.get() || {})[kind];
  root.innerHTML = `<div class="blank-ann"><div class="dochead noprint"><h1>${K.title}</h1><span class="muted">${esc(model.name || '')} · ${rows.length} поз. · ${total} лист(ов)</span><button class="primary" data-p="print">🖨 Печать в PDF</button></div>
    <p class="muted noprint">Детали ${K.what} найдены по материалу и названию. Нажмите на любую ячейку, чтобы изменить её. Стороны выбираются для всех деталей сразу или у каждой в столбце «${K.cols.find(c => c[0] === 'sd')[1]}», торцы входят в площадь. Вкладку видите только вы, по ссылкам её нет. ${esc(ctx.editNote || '')}</p>
    <div class="row noprint sh-set"><button data-p="add">+ Строка</button><label>Листы деталей <select data-p="view">${[['full', 'Каждая на своём листе'], ['sk', 'Эскизы по 4 на лист'], ['no', 'Не нужны']].map(([v, t]) => `<option value="${v}"${v === st.view ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>${kind === 'paint' ? 'Красить все детали' : 'Шпонировать все детали'} <select data-p="side">${[['', 'Как подобрал сайт'], ...SIDES].map(([v, t]) => `<option value="${v}"${v === st.side ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Бланк <select data-p="split"><option value="0">Общий на все толщины</option><option value="1"${st.split ? ' selected' : ''}>Отдельный на каждую толщину${ts.length > 1 ? ' (' + ts.join(', ') + ' мм)' : ''}</option></select></label>${ctx.brand ? '<button data-p="brand">Сменить логотип</button>' : ''}<button data-p="reset"${has ? '' : ' hidden'}>Вернуть данные модели</button></div>
    <details class="asmset noprint fb-pick"${openPick ? ' open' : ''}><summary>☑ Какие детали в бланке</summary><input type="search" placeholder="Поиск по материалу и названию" value="${esc(find)}" aria-label="Поиск детали">${pick}</details>
    <div class="sc">${sheets.map((f, i) => f(i + 1, total)).join('')}</div></div>`;

  const wrap = root.firstElementChild, box = wrap.querySelector('.sc'), q = k => root.querySelector(`[data-p="${k}"]`), ak = `bqr-blank-ann:${kind}:${model.id || model.name || ''}`;
  const opened = () => [...root.querySelectorAll('.fb-m[open]')].map(x => x.dataset.m), again = () => { const o = opened(), pk = root.querySelector('.fb-pick'), y = pk.scrollTop; openPick = pk.open; renderFinish(root, model, kind, ctx); root.querySelectorAll('.fb-m').forEach(x => { if (o.includes(x.dataset.m)) x.open = true; }); root.querySelector('.fb-pick').scrollTop = y; };
  try { initAnnotations(wrap, { get: () => { try { return JSON.parse(localStorage.getItem(ak)) || {}; } catch { return {}; } }, set: v => { try { localStorage.setItem(ak, JSON.stringify(v)); } catch { /* память браузера заполнена */ } } }); initSheetZoom(wrap, box); initSheetNav(box); } catch (e) { console.warn('finish tools', e); }
  q('print').onclick = printSheets; if (ctx.brand) q('brand').onclick = ctx.brand;
  q('view').onchange = e => { st.view = e.target.value; put(); again(); };
  q('split').onchange = e => { st.split = +e.target.value; put(); again(); };
  q('side').onchange = e => {                                  // общий выбор: стороны, заданные отдельным деталям, уступают ему
    st.side = e.target.value; st.r = Object.fromEntries(Object.entries(st.r).map(([k, v]) => { const { sd, ...o } = v; return [k, o]; }).filter(x => Object.keys(x[1]).length)); put(); again(); };
  q('add').onclick = () => { const id = '+' + Date.now().toString(36); st.add = [...st.add, id]; put(); again(); const c = root.querySelector(`tr[data-id="${id}"] [data-c="name"]`); if (c) c.focus(); };
  q('reset').onclick = e => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Стереть все правки?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Вернуть данные модели'; } }, 4000); return; } const next = { ...(ctx.get() || {}) }; delete next[kind]; ctx.save(next); again(); };

  const pk = root.querySelector('.fb-pick'), set = (gs, on) => { for (const g of gs) { const k = keyOf(g), a = auto(kind, g.p); st.on = st.on.filter(x => x !== k); st.off = st.off.filter(x => x !== k); if (on && !a) st.on.push(k); if (!on && a) st.off.push(k); } put(); again(); };
  pk.ontoggle = () => { openPick = pk.open; }; pk.querySelectorAll('[data-some]').forEach(i => { i.indeterminate = true; });
  const search = () => { const t = find.trim().toLowerCase(); pk.querySelectorAll('.fb-m').forEach(m => { let any = !t || m.dataset.m.toLowerCase().includes(t); const all = any; m.querySelectorAll('label').forEach(l => { const on = all || l.textContent.toLowerCase().includes(t); l.hidden = !on; any = any || on; }); m.hidden = !any; if (t && any && !all) m.open = true; }); };
  pk.querySelector('input[type=search]').oninput = e => { find = e.target.value; search(); }; search();
  pk.addEventListener('change', e => { const t = e.target; if (t.dataset.pm !== undefined) set(byMat.get(t.dataset.pm), t.checked); else if (t.dataset.pg) set(groups.filter(g => keyOf(g) === t.dataset.pg), t.checked); });

  const sums = r => secs.forEach((S, i) => { if (r && S !== secOf(r)) return; const s = sum(S.rows), g = k => box.querySelector(`[data-sec="${i}"] ${k}`), a = g('[data-t="q"]'), b = g('[data-t="s"]'), c = g('.fb-c'); if (a) a.textContent = mm1(s[0]); if (b) b.textContent = f2(s[1]); if (c) c.innerHTML = under(S.rows); });
  const totals = r => { const t = box.querySelector(`tr[data-id="${CSS.escape(r.id)}"] .c-s`); if (t) t.textContent = f2(area(r)); sums(r); };
  const write = (r, k, v) => { const c = { ...(st.r[r.id] || {}) }; if (v === (r.d[k] || '')) delete c[k]; else c[k] = v; st.r = { ...st.r }; if (Object.keys(c).length) st.r[r.id] = c; else delete st.r[r.id]; put(); q('reset').hidden = false; totals(r); };
  const rowOf = el => { const x = el.closest('tr[data-id]'); return x && rows.find(r => r.id === x.dataset.id); };
  box.addEventListener('input', e => {
    const el = e.target, v = (el.textContent || '').trim();
    if (el.dataset.f) { const k = el.dataset.f; st.f = { ...st.f }; if (v === (fd[k] || '')) delete st.f[k]; else st.f[k] = v; put(); q('reset').hidden = false; box.querySelectorAll(`[data-f="${k}"]`).forEach(x => { if (x !== el) x.textContent = v; }); if (k === 'color') { box.querySelectorAll('td[data-c="color"]').forEach(c => v ? c.dataset.ph = v : delete c.dataset.ph); sums(); } return; }
    if (!el.dataset.c) return; const r = rowOf(el); if (!r) return; write(r, el.dataset.c, v); el.classList.toggle('mod', changed(r, el.dataset.c));
  });
  box.addEventListener('change', e => { if (e.target.dataset.sd === undefined) return; const r = rowOf(e.target); if (r) { write(r, 'sd', e.target.value); again(); } });
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && e.target.isContentEditable && e.target.closest('.fb')) { e.preventDefault(); e.target.blur(); } });
  box.addEventListener('click', e => { const b = e.target.closest('.fb .bx'); if (!b) return; const r = rowOf(b); if (!r) return; if (st.r[r.id]) { st.r = { ...st.r }; delete st.r[r.id]; } if (r.own) { st.add = st.add.filter(x => x !== r.id); put(); again(); } else set([r.g], false); });
}
