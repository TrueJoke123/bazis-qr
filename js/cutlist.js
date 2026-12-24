// «Раскрой листового материала» с главной (?cut=1): свой список деталей → карты раскроя (cutting.js).
// Список: руками, вставкой из Excel (Ctrl+V) или файлом .xlsx/.xls/.csv (в том числе спецификация Базиса).
// Выгрузка .xlsx — в порядке колонок, который БАЗИС-Раскрой ждёт по умолчанию («Чтение из файлов Excel»).
import { esc, fmtL } from './model.js';
import { renderCutting, listPart, openPacked, packedList, planOf } from './cutting.js';

const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
const KEY = 'bqr-cutlist', MAX = 3000;
const empty = () => ({ n: '', name: '', mat: '', t: 16, L: '', W: '', q: 1, l1: '', l2: '', w1: '', w2: '' });
const COLS = [['n', '№'], ['name', 'Название'], ['mat', 'Материал'], ['t', 'Толщина'], ['L', 'Длина'], ['W', 'Ширина'], ['q', 'Кол.'], ['l1', 'Д1'], ['l2', 'Д2'], ['w1', 'Ш1'], ['w2', 'Ш2']];

// «2 800,5» → 2800.5
export function toNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  const m = String(v ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.').match(/^-?\d+(\.\d+)?/);
  return m ? +m[0] : 0;
}
// Толщина из названия материала: «ЛДСП Белый 16 мм», «2750х1830х16мм», «МДФ 16»
export function thickOf(mat) {
  const s = String(mat || '');
  const a = [...s.matchAll(/(\d+(?:[.,]\d+)?)\s*мм/gi)]; if (a.length) { const v = toNum(a[a.length - 1][1]); if (v > 0 && v <= 100) return v; }
  const b = s.match(/[xх×*]\s*(\d+(?:[.,]\d+)?)\s*$/i) || s.match(/\s(\d+(?:[.,]\d+)?)\s*$/); if (b) { const v = toNum(b[1]); if (v >= 2 && v <= 60) return v; }
  return 0;
}
const str = v => String(v ?? '').trim();
// Кромка: толщина числом; «да», «+», «1» словом — просто есть
const edgeVal = v => { const s = str(v); if (!s || /^(0|нет|-|—|no)$/i.test(s)) return ''; const n = toNum(s); return n > 0 ? n : (/\d/.test(s) ? '' : 0.4); };

// Какая колонка что значит. null — заголовка тут нет.
function mapHeader(row) {
  const m = {}, put = (k, i) => { if (!(k in m)) m[k] = i; };
  row.forEach((c, i) => {
    const s = str(c).toLowerCase().replace(/ё/g, 'е'); if (!s || s.length > 40) return;
    let x = s.match(/^([lw])([12])\s*-\s*(толщ|наим|обозн)/);
    if (x) { if (x[3] === 'толщ') put(x[1] + x[2], i); return; }
    if (/кром|облиц|edge/.test(s)) {
      if (/наим|обозн|поз|прип|артик/.test(s)) return;
      const n = s.match(/([lw])\s*([12])/); if (n) { put(n[1] + n[2], i); return; }
      const k = /дл|l/.test(s) ? 'l' : /ш|w/.test(s) ? 'w' : ''; if (k) put(k + '1' in m ? k + '2' : k + '1', i);
      return;
    }
    if (/^(д1|д2|ш1|ш2)$/.test(s)) { put((s[0] === 'д' ? 'l' : 'w') + s[1], i); return; }
    if (/тип материала|артикул|кроить|ориент/.test(s)) return;
    if (/длин|length|^l$|^дл\.?$/.test(s)) put('L', i);
    else if (/ширин|width|^w$|^шир\.?$|^ш$/.test(s)) put('W', i);
    else if (/^кол|количеств|^шт|qty|count/.test(s)) put('q', i);
    else if (/толщ|thick/.test(s)) put('t', i);
    else if (/материал|material/.test(s)) put('mat', i);
    else if (/наимен|назван|name|^деталь$/.test(s)) put('name', i);
    else if (/^поз|обозн|^№|^n$|номер/.test(s)) put('n', i);
  });
  return 'L' in m && 'W' in m ? m : null;
}
const SHEET = /лдсп|дсп|мдф|хдф|hdf|mdf|двп|фанер|стекл|зеркал|акрил|пластик|столешн/i;
// Таблица (массив строк) → детали. Понимает двухстрочную шапку и разделы «Спецификация на <материал>».
export function parseRows(rows, defMat = '') {
  const out = []; let map = null, sec = defMat, skipped = 0;
  rows.forEach((row, ri) => {
    row = row || []; const full = row.map(str).filter(Boolean); if (!full.length) return;
    if (full.length === 1) {
      const m = full[0].match(/^(?:спецификация на|материал\s*:?)\s+(.+)$/i);
      if (m) { sec = m[1].trim(); return; }
      if (SHEET.test(full[0]) && !toNum(full[0])) { sec = full[0]; return; }
    }
    let h = mapHeader(row);
    if (h) {   // шапка в две строки: недостающее — из строки выше
      if (full.length < 4 && ri) h = mapHeader(Array.from({ length: Math.max(row.length, (rows[ri - 1] || []).length) }, (_, i) => str(row[i]) || str((rows[ri - 1] || [])[i]))) || h;
      map = h; return;
    }
    const g = k => map && k in map ? row[map[k]] : undefined;
    let it;
    if (map) it = { n: str(g('n')), name: str(g('name')), mat: str(g('mat')) || sec, t: toNum(g('t')), L: toNum(g('L')), W: toNum(g('W')), q: 'q' in map ? toNum(g('q')) : 1, l1: edgeVal(g('l1')), l2: edgeVal(g('l2')), w1: edgeVal(g('w1')), w2: edgeVal(g('w2')) };
    else {     // без шапки: первые два числа — длина и ширина, третье — количество
      const nums = [], txt = [];
      row.forEach(c => { const s = str(c); if (!s) return; if (typeof c === 'number' || /^\d[\d\s\u00a0]*([.,]\d+)?$/.test(s)) nums.push(toNum(c)); else txt.push(s); });
      let i = nums.findIndex((v, k) => v >= 20 && nums[k + 1] >= 20); if (i < 0) return;
      const mi = txt.findIndex(s => SHEET.test(s));
      it = { n: i > 0 ? String(nums[0]) : '', name: txt.find((s, k) => k !== mi) || '', mat: mi >= 0 ? txt[mi] : sec, t: 0, L: nums[i], W: nums[i + 1], q: nums[i + 2] || 1, l1: '', l2: '', w1: '', w2: '' };
    }
    if (!(it.L > 0 && it.W > 0) || /^итог|^всего/i.test(it.name || it.n)) return;
    if (/^(профил|фурнит)/i.test(it.mat)) { skipped++; return; }   // погонаж по листам не кроят
    it.t = it.t || thickOf(it.mat) || 16; it.q = Math.max(1, Math.round(it.q || 1));
    out.push(it);
  });
  return { items: out, skipped };
}
async function readFile(file, X) {
  const buf = await file.arrayBuffer(); let wb;
  if (/\.(csv|txt|tsv)$/i.test(file.name)) {
    let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { s = new TextDecoder('windows-1251').decode(buf); }
    wb = X.read(s, { type: 'string', raw: true });
  } else wb = X.read(buf);
  // общий лист БАЗИСа и листы по материалам повторяют друг друга — берём первый непустой, остальные — если они другие
  let items = [], skipped = 0; const own = wb.SheetNames[0] === 'Все детали';
  for (const nm of own ? wb.SheetNames.slice(0, 1) : wb.SheetNames) {
    const r = parseRows(X.utils.sheet_to_json(wb.Sheets[nm], { header: 1, raw: true, defval: '' }), SHEET.test(nm) ? nm : '');
    items = items.concat(r.items); skipped += r.skipped;
  }
  return { items, skipped };
}
// Порядок колонок 1–22 — как в БАЗИС-Раскрой по умолчанию, дальше материал, толщина и тип
const BHEAD = ['Кроить', 'Позиция', 'Наименование', 'Длина', 'Ширина', 'Кол-во', 'Ориентация',
  ...['L1', 'L2', 'W1', 'W2'].flatMap(k => [`${k} - Наим.`, `${k} - Обозн.`, `${k} - Толщина`]), 'Паз', 'Приоритет', 'Комментарий', 'Материал', 'Толщина', 'Тип материала'];
export function bazisRows(items) {
  const e = v => v === '' || v == null ? ['', '', ''] : [`Кромка ${fmtL(+v)} мм`, '', +v];
  return [BHEAD, ...items.map(p => ['Да', p.n, p.name, +p.L, +p.W, +p.q, '', ...e(p.l1), ...e(p.l2), ...e(p.w1), ...e(p.w2), '', '', '', p.mat, +p.t, 'Площадной'])];
}
const good = p => +p.L > 0 && +p.W > 0 && +p.t > 0 && +p.q > 0;

export async function cutListPage(root, { logo, toast = () => {}, base = '' } = {}) {
  const url = base ? base + '?cut=1' : ''; let guest = null, plan = null;            // guest — открыто по QR-коду: свой список на этом устройстве не трогаем
  if (/[#&]k=/.test(location.hash)) try {
    const o = await openPacked(location.hash);
    if (o.t === 's') {
      const m = { id: 'cutlist', name: String(o.a || 'Раскрой').slice(0, 80), own: packedList(o) }, p = planOf(o, m); root.innerHTML = '<div class="doc cl"><div id="clRes"></div></div>';
      renderCutting(root.querySelector('#clRes'), m, { logo, toast, url, state: p, only: { n: +o.n || 1, N: +o.N || 1, i: +o.i || 0, B: +o.B || 1 } }); return;
    }
    const L = o.l || {}, s = (v, n) => String(v ?? '').slice(0, n);
    guest = { name: s(L.a, 80), items: (L.i || []).slice(0, 300).map(r => ({ n: s(r[0], 40), name: s(r[1], 120), mat: s((L.m || [])[r[2]], 200), t: toNum(r[3]) || 16, L: toNum(r[4]), W: toNum(r[5]), q: toNum(r[6]) || 1, l1: r[7] || '', l2: r[8] || '', w1: r[9] || '', w2: r[10] || '' })) };
    plan = o;
  } catch (e) { console.warn('ссылка раскроя', e); toast('Ссылка на карты кроя повреждена'); }
  let st; try { st = JSON.parse(localStorage.getItem(KEY)); } catch { st = null; }
  if (guest) st = guest;
  if (!st || !Array.isArray(st.items)) st = { name: '', items: [] };
  if (!st.items.length) st.items = [empty()];
  const save = () => { if (guest) return; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* приватный режим */ } };
  root.innerHTML = `<div class="doc cl">
    <div class="homehead noprint"><div><small>Список деталей → карты раскроя</small><h1>Раскрой листового материала</h1></div></div>
    ${guest ? '<p class="cut-only noprint">Список открыт по QR-коду и на этом устройстве не сохранён. <button class="btn sm" id="clKeep">Сохранить вместо моего списка</button></p>' : ''}
    <div class="cl-bar noprint">
      <input id="clName" placeholder="Название заказа" maxlength="80" value="${esc(st.name || '')}">
      <button class="btn grad sm" id="clOpen">⬆ <span>Загрузить из Excel</span></button>
      <button class="btn ghost sm" id="clBaz" title="Файл .xlsx: в БАЗИС-Раскрой — Файл → Открыть, колонки уже стоят по порядку">⬇ <span>Для Базис-Раскроя (Excel)</span></button>
      <button class="btn ghost sm" id="clTpl">⬇ <span>Пустой образец</span></button>
      <button class="btn ghost sm" id="clClear">Очистить</button>
      <input type="file" id="clFile" accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt,.ods" hidden></div>
    <p class="muted noprint">Впишите детали, вставьте строки из Excel (Ctrl+V в любую ячейку) или загрузите файл. Подходит и спецификация из Базиса. Д1, Д2, Ш1, Ш2 — толщина кромки на длинных и коротких сторонах, пусто — без кромки. Список хранится в этом браузере.</p>
    <div class="cl-wrap noprint"><table class="cl-t"><thead><tr>${COLS.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody></tbody></table></div>
    <datalist id="clMats"></datalist>
    <div class="cl-foot noprint"><button class="btn ghost sm" id="clAdd">＋ <span>Строка</span></button><span class="muted" id="clSum"></span></div>
    <div id="clRes"></div></div>`;
  const $ = s => root.querySelector(s), tb = $('tbody'), res = $('#clRes');
  const inp = (p, i, k) => `<input data-i="${i}" data-c="${k}" value="${esc(p[k] ?? '')}"${k === 'mat' ? ' list="clMats"' : ''}${['name', 'mat', 'n'].includes(k) ? '' : ' inputmode="decimal"'}>`;
  const rowsDraw = () => {
    tb.innerHTML = st.items.map((p, i) => `<tr>${COLS.map(([k]) => `<td class="c-${k}">${inp(p, i, k)}</td>`).join('')}<td class="c-x"><button data-dup="${i}" title="Повторить строку">⧉</button><button data-del="${i}" title="Удалить строку">✕</button></td></tr>`).join('');
  };
  let tm = 0;
  const calc = () => {
    save();
    const ok = st.items.filter(good), cnt = ok.reduce((a, p) => a + +p.q, 0), mats = [...new Set(st.items.map(p => p.mat).filter(Boolean))];
    $('#clMats').innerHTML = mats.map(m => `<option value="${esc(m)}">`).join('');
    $('#clSum').textContent = cnt ? `Строк: ${ok.length} · деталей: ${cnt} · площадь: ${(ok.reduce((a, p) => a + p.L * p.W * p.q, 0) / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} м²` : '';
    if (!cnt) { res.innerHTML = ''; return; }
    if (cnt > MAX) { res.innerHTML = `<p class="muted">Деталей ${cnt} — больше ${MAX}. Разделите список на части.</p>`; return; }
    const own = [];
    for (const [i, p] of ok.entries()) for (let j = 0; j < +p.q; j++) own.push(listPart({ ...p, n: p.n || String(i + 1) }));
    const model = { id: 'cutlist', name: st.name || 'Список деталей', own }, list = () => { const m = [...new Set(ok.map(p => p.mat || ''))]; return { a: st.name || '', m, i: ok.map(p => [p.n || '', p.name || '', m.indexOf(p.mat || ''), +p.t, +p.L, +p.W, +p.q, ...['l1', 'l2', 'w1', 'w2'].map(k => +p[k] || 0)]) }; };
    renderCutting(res, model, { logo, toast, url, list, ...(plan ? { state: planOf(plan, model) } : {}) }); plan = null;
  };
  const later = () => { clearTimeout(tm); tm = setTimeout(calc, 500); };
  const add = (items, at) => {   // пустые строки при загрузке не нужны
    const keep = p => str(p.L) || str(p.W) || str(p.name);
    if (at == null) st.items = [...st.items.filter(keep), ...items]; else st.items.splice(at, keep(st.items[at]) ? 0 : 1, ...items);
    rowsDraw(); calc();
  };
  tb.oninput = e => {
    const d = e.target.dataset, p = st.items[d.i]; if (!p) return;
    const k = d.c, v = e.target.value;
    p[k] = ['n', 'name', 'mat'].includes(k) ? v : (v.trim() === '' ? '' : toNum(v));
    if (k === 'mat') { const t = thickOf(v); if (t) { p.t = t; tb.querySelector(`[data-i="${d.i}"][data-c="t"]`).value = t; } }
    later();
  };
  tb.onkeydown = e => {
    if (e.key !== 'Enter') return; e.preventDefault();
    const { i, c } = e.target.dataset; if (i == null) return;
    if (+i === st.items.length - 1) { const l = st.items[i]; st.items.push({ ...empty(), mat: l.mat, t: l.t }); rowsDraw(); save(); }
    const n = tb.querySelector(`[data-i="${+i + 1}"][data-c="${c}"]`); if (n) { n.focus(); n.select(); }
  };
  tb.addEventListener('paste', e => {
    const s = (e.clipboardData || window.clipboardData).getData('text'); if (!/[\t\n]/.test(s.trim())) return;
    const { i, c } = e.target.dataset; if (i == null) return; e.preventDefault();
    const rows = s.replace(/\r/g, '').split('\n').filter(x => x.trim()).map(x => x.split('\t'));
    if (rows.some(r => mapHeader(r))) { const r = parseRows(rows); add(r.items, +i); toast(`✓ Добавлено строк: ${r.items.length}`); return; }
    // без шапки — раскладываем от текущей ячейки, как в Excel
    const from = COLS.findIndex(x => x[0] === c);
    rows.forEach((r, k) => {
      const p = st.items[+i + k] || (st.items[+i + k] = empty());
      r.forEach((v, j) => { const col = COLS[from + j]; if (!col) return; p[col[0]] = ['n', 'name', 'mat'].includes(col[0]) ? v.trim() : v.trim() === '' ? '' : toNum(v); if (col[0] === 'mat') p.t = thickOf(v) || p.t; });
    });
    rowsDraw(); calc();
  });
  tb.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.del) { st.items.splice(+b.dataset.del, 1); if (!st.items.length) st.items.push(empty()); }
    else { const i = +b.dataset.dup; st.items.splice(i + 1, 0, { ...st.items[i] }); }
    rowsDraw(); calc();
  };
  if (guest) $('#clKeep').onclick = e => { if (localStorage.getItem(KEY) && !confirm('Заменить сохранённый на этом устройстве список?')) return; guest = null; save(); e.target.closest('p').remove(); toast('✓ Список сохранён'); };
  $('#clAdd').onclick = () => { const l = st.items[st.items.length - 1]; st.items.push({ ...empty(), mat: l ? l.mat : '', t: l ? l.t : 16 }); rowsDraw(); save(); tb.querySelector(`[data-i="${st.items.length - 1}"][data-c="name"]`).focus(); };
  $('#clName').oninput = e => { st.name = e.target.value; later(); };
  $('#clClear').onclick = () => { if (!confirm('Удалить весь список деталей?')) return; st = { name: '', items: [empty()] }; $('#clName').value = ''; rowsDraw(); calc(); };
  const load = async f => {
    if (!f) return;
    try {
      const X = await import(XLSX_URL), r = await readFile(f, X);
      if (!r.items.length) return toast('В файле не нашлись колонки «Длина» и «Ширина»');
      if (!st.name) { st.name = f.name.replace(/\.[^.]+$/, '').slice(0, 80); $('#clName').value = st.name; }
      add(r.items); toast(`✓ Загружено строк: ${r.items.length}${r.skipped ? ` · профили пропущены: ${r.skipped}` : ''}`);
    } catch (x) { toast('Не удалось прочитать файл: ' + esc(x.message)); }
  };
  $('#clOpen').onclick = () => $('#clFile').click();
  $('#clFile').onchange = e => { load(e.target.files[0]); e.target.value = ''; };
  root.ondragover = e => e.preventDefault();
  root.ondrop = e => { const f = e.dataTransfer.files[0]; if (f && /\.(xlsx?|xlsm|csv|tsv|txt|ods)$/i.test(f.name)) { e.preventDefault(); e.stopPropagation(); load(f); } };
  const write = async (sheets, name) => {
    try {
      const X = await import(XLSX_URL), wb = X.utils.book_new(), used = new Set();
      for (let [n, rows] of sheets) {
        n = (n || 'Без материала').replace(/[\\/?*[\]:]/g, ' ').slice(0, 28); let u = n, i = 2; while (used.has(u.toLowerCase())) u = `${n} ${i++}`; used.add(u.toLowerCase());
        const ws = X.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map((_, c) => ({ wch: Math.min(40, Math.max(6, ...rows.map(r => String(r[c] ?? '').length + 2))) }));
        X.utils.book_append_sheet(wb, ws, u);
      }
      X.writeFile(wb, name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 90) + '.xlsx');
    } catch (x) { toast('Не удалось сделать Excel: ' + esc(x.message)); }
  };
  $('#clBaz').onclick = () => {
    const ok = st.items.filter(good); if (!ok.length) return toast('Список деталей пуст');
    const by = new Map(); for (const p of ok) { const k = `${p.mat || 'Без материала'}${thickOf(p.mat) ? '' : ` ${fmtL(+p.t)} мм`}`; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
    write([['Все детали', bazisRows(ok)], ...(by.size > 1 ? [...by].map(([k, v]) => [k, bazisRows(v)]) : [])], (st.name || 'Список деталей') + ' — для Базис-Раскроя');
  };
  $('#clTpl').onclick = () => write([['Детали', [['№', 'Название', 'Материал', 'Толщина', 'Длина', 'Ширина', 'Кол-во', 'Кромка L1', 'Кромка L2', 'Кромка W1', 'Кромка W2'], [1, 'Бок', 'ЛДСП Белый 16 мм', 16, 720, 560, 2, 2, '', 0.4, 0.4]]]], 'Образец списка деталей');
  rowsDraw(); calc();
}
