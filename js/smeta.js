// Вкладка «Смета»: количества из модели + реальные цены с profikz.kz и mebelschik.kz.
// Правило для листовых (ЛДСП/МДФ/ХДФ): точное совпадение названия декора и толщины — берём эту цену,
// иначе — средняя цена за м² такого материала той же толщины. Фурнитура/крепёж: точное совпадение
// (по артикулу или полному названию), иначе «не найдено» — цену можно вписать руками (запоминается).
import { edgesOf, fmt, esc, safeUrl } from './model.js';
import { hwTotals, HW_TITLES } from './hwset.js';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';

const SITE_NAME = { profikz: 'profikz.kz', mebelschik: 'mebelschik.kz' };
const DAY = 24 * 3600 * 1000;
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ok */ } },
};
const endpoint = () => ls.get('bqr-prices-url', '') || SUPABASE_URL + '/functions/v1/prices';

// ---------------------------------------------------------------- нормализация названий
const norm = s => (s || '').toLowerCase().replace(/ё/g, 'е').replace(/(\d)\s*[×xх*]\s*(?=\d)/g, '$1*')
  .replace(/[«»"'(),.;:!]/g, ' ').replace(/\s+/g, ' ').trim();
const SHEET_RE = /(лдсп|лмдф|мдф|хдф|двп|дсп|фанер|ldsp|mdf|hdf|dsp)/i;
const SHEET_LAT = { 'лмдф': 'мдф', 'двп': 'хдф', ldsp: 'лдсп', mdf: 'мдф', hdf: 'хдф', dsp: 'дсп' };      // «HDF 3 мм» = ХДФ
const sheetType = s => { const m = (s || '').match(SHEET_RE); if (!m) return ''; const t = m[1].toLowerCase(); return SHEET_LAT[t] || t; };
const DIMS_RE = /(\d{3,4})\s*[*×xх]\s*(\d{3,4})\s*[*×xх]\s*(\d{1,2}(?:[.,]\d)?)/i;
// Декор: название без типа материала, размеров, толщины, «мм» (по словам —  в JS не работает с кириллицей).
const NOISE = new Set(['лдсп', 'лмдф', 'мдф', 'хдф', 'дсп', 'двп', 'фанера', 'мм', 'кромка', 'пвх', 'abs', 'абс', 'pvc', 'шт', 'лист', 'плита', 'е1', 'e1', 'е0', 'мебельная',
  'лам', 'ldsp', 'mdf', 'hdf', 'dsp', 'односторонняя', 'одностор', 'двусторонняя', 'двустор']);
// «белый» = «белая» = «белое»: у прилагательных отрезаем окончание
const stem = w => w.length > 4 ? w.replace(/(ый|ий|ой|ая|яя|ое|ее|ые|ие)$/, '') : w;
function decorOf(name) {
  return norm(name).split(' ').filter(w => w && !NOISE.has(w) && !/^(ламинир|лакир)/.test(w) && !/^[\d*/]+(мм)?$/.test(w) && !(/\d/.test(w) && /[-/]/.test(w)))
    .map(stem).join(' ');
}
// Стены, пол, помещение — не мебель, в смету не идут (как в 3D: «Помещение», «Комната», «Стена»).
function isRoom(p) {
  const nm = (p.name || '') + ' ' + (p.path || '').split(' / ').slice(1).join(' / ') + ' ' + (p.des || '');
  return /помещ|комнат/i.test(nm) || /(^|[\s/·])(стена|стены|пол|потолок)([\s/·]|$)/i.test(nm);
}
// «4,5x13», «7х50» — одни цифры (x между цифрами не буква): такие строки не считаем
const hasLetters = s => /[a-zа-яё]/i.test((s || '').replace(/(\d)\s*[xх×*]\s*(?=\d)/gi, '$1 '));
function thickOf(name, fallback) {
  const m = (name || '').match(/(\d{1,2}(?:[.,]\d)?)\s*мм/i) || (name || '').match(/\b(\d{1,2}(?:[.,]\d)?)\b/);
  const t = m ? parseFloat(m[1].replace(',', '.')) : 0;
  return t >= 2 && t <= 60 ? t : (fallback || 0);
}
const sheetInfo = it => { const m = it.name.match(DIMS_RE); return m && +m[1] >= 1000 && +m[2] >= 1000 ? { w: +m[1], h: +m[2], t: parseFloat(m[3].replace(',', '.')) } : null; };   // полки 400*200*16 — не лист
const isHalf = n => /1\s*\/\s*2|половин|под заказ|обрез/i.test(n);

// ---------------------------------------------------------------- запросы цен (с кэшем на сутки)
async function query(q, page = 1) {
  const key = 'bqr-smeta-q:' + norm(q) + (page > 1 ? '#' + page : '');
  const c = ls.get(key, null);
  if (c && Date.now() - c.t < DAY) return { items: c.items, last: c.last || {}, cached: true };
  const r = await fetch(endpoint() + '?q=' + encodeURIComponent(q) + (page > 1 ? '&page=' + page : ''), { headers: { apikey: SUPABASE_KEY } });
  if (!r.ok) throw new Error(r.status === 404 ? 'сервер цен ещё не включён (функция prices в Supabase)' : 'сервер цен: HTTP ' + r.status);
  const d = await r.json();
  const items = (d.items || []).filter(i => i.price > 0);
  ls.set(key, { t: Date.now(), items, last: d.last || {} });
  return { items, last: d.last || {}, cached: false };
}

// ---------------------------------------------------------------- строки сметы из модели
function polyArea(p) { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(s / 2); }
function splitName(n) { const [title, art] = String(n || '').split(/\r\n?|\n/); return { title: (title || '').trim(), art: (art || '').trim() }; }

export function smetaRows(model) {
  const rows = [];
  const mats = new Map();
  const own = model.own.filter(p => !isRoom(p));
  for (const p of own) {
    const g = mats.get(p.mat) || { mat: p.mat, area: 0, n: 0, ts: new Map() };
    g.area += (p.outer && p.outer.length ? polyArea(p.outer) : p.L * p.W) / 1e6; g.n++;
    g.ts.set(p.t, (g.ts.get(p.t) || 0) + 1);
    mats.set(p.mat, g);
  }
  for (const g of mats.values()) {
    const type = sheetType(g.mat);
    const tMain = [...g.ts].sort((a, b) => b[1] - a[1])[0][0];
    if (type) rows.push({ kind: 'sheet', key: 'sheet:' + g.mat, name: g.mat, type, t: thickOf(g.mat, tMain), area: g.area, n: g.n });
    else { const s = splitName(g.mat); if (!hasLetters(s.title)) continue; rows.push({ kind: 'item', group: 'Прочие материалы', key: 'item:' + g.mat, name: s.title || g.mat, art: s.art, qty: g.n, unit: 'шт' }); }
  }
  const edges = new Map();
  for (const p of own) for (const e of edgesOf(p)) {
    const k = (e.mat || 'Кромка') + '|' + (e.t || '');
    const r = edges.get(k) || { mat: e.mat || 'Кромка', t: e.t || 0, len: 0 };
    r.len += e.len / 1000; edges.set(k, r);
  }
  for (const r of edges.values()) rows.push({ kind: 'edge', key: 'edge:' + r.mat + '|' + r.t, name: r.mat + (r.t && !/мм/i.test(r.mat) ? ' ' + fmt(r.t) + ' мм' : ''), mat: r.mat, t: r.t, len: r.len });
  const cnt = (top, group) => {                             // разбивка — как выбрано в спецификации и сборке
    for (const { name: nm, q } of hwTotals(model, top)) { const s = splitName(nm); if (!hasLetters(s.title)) continue; rows.push({ kind: 'item', group, key: 'item:' + nm, name: s.title || nm, art: s.art, qty: q, unit: 'шт' }); }
  };
  cnt('b', HW_TITLES.b);
  cnt('f', HW_TITLES.f);
  return rows;
}

// ---------------------------------------------------------------- подбор цен
function priceSheet(row, exactItems, avgItems) {
  const want = decorOf(row.name);
  const exact = exactItems.filter(it => sheetType(it.name) === row.type && !isHalf(it.name)).filter(it => {
    const si = sheetInfo(it); if (!si) return false;
    if (row.t && Math.abs(si.t - row.t) > 0.3) return false;
    return want && decorOf(it.name) === want;
  }).sort((a, b) => a.price - b.price);
  if (exact.length) {
    const it = exact[0], si = sheetInfo(it), sa = si.w * si.h / 1e6;
    return { mode: 'exact', it, perSheet: it.price, sheetArea: sa, perM2: it.price / sa };
  }
  const all = avgItems.filter(it => sheetType(it.name) === row.type && !isHalf(it.name)).map(it => ({ it, si: sheetInfo(it) })).filter(x => x.si);
  let pool = all.filter(x => !row.t || Math.abs(x.si.t - row.t) <= 0.3), near = 0;
  if (!pool.length && all.length && row.t) {            // такой толщины нет — берём ближайшую
    near = all.reduce((b, x) => Math.abs(x.si.t - row.t) < Math.abs(b - row.t) ? x.si.t : b, all[0].si.t);
    pool = all.filter(x => Math.abs(x.si.t - near) <= 0.3);
  }
  if (!pool.length) return { mode: 'none', cands: similar(row.name, avgItems.filter(it => sheetType(it.name) === row.type)) };
  const per = pool.map(x => x.it.price / (x.si.w * x.si.h / 1e6));
  let avg = per.reduce((a, b) => a + b, 0) / per.length;
  if (near && row.t) avg *= row.t / near;                  // другая толщина — цена пропорционально толщине
  const sa = pool.reduce((a, x) => a + x.si.w * x.si.h / 1e6, 0) / pool.length;
  return { mode: 'avg', n: pool.length, near, perM2: avg, sheetArea: sa, perSheet: avg * sa };
}
function priceEdge(row, exactItems, avgItems) {
  const dec = decorOf;
  const want = dec(row.mat);
  const isM = it => /кромк/i.test(it.name) && (!it.unit || /^м/i.test(it.unit)) && !/рулон|бухт/i.test(it.name);
  const exact = exactItems.filter(it => isM(it) && want && dec(it.name) === want).sort((a, b) => a.price - b.price);
  if (exact.length) return { mode: 'exact', it: exact[0], perM: exact[0].price };
  const pool = avgItems.filter(isM);
  if (!pool.length) return { mode: 'none', cands: similar(row.mat, avgItems) };
  return { mode: 'avg', n: pool.length, perM: pool.reduce((a, it) => a + it.price, 0) / pool.length };
}
// Похожие товары (для ручного выбора): по числу общих слов, затем по цене.
function similar(name, items, n = 8) {
  const want = new Set(decorOf(name).split(' ').filter(w => w.length > 1));
  return items.map(it => ({ it, sc: decorOf(it.name).split(' ').filter(w => want.has(w)).length }))
    .filter(x => x.sc > 0).sort((a, b) => b.sc - a.sc || a.it.price - b.it.price).slice(0, n).map(x => x.it);
}
// Категории фурнитуры: если точного товара на сайтах нет — берём самый похожий из той же категории
// (на сайтах нет Blum Tandem / Tip-On / Minifix, ножки называются «Опора …» и т.п.).
// qs — запросы категории, f — какие товары к ней относятся, pages — сколько страниц поиска собирать.
const CATS = [
  { re: /петл/, qs: ['петля'], f: /^петл/, pages: 99 },
  { re: /штангодерж/, qs: ['штангодержатель'], f: /^штангодерж/ },
  { re: /полкодерж/, qs: ['полкодержатель'], f: /^полкодерж/ },
  { re: /штанг/, qs: ['штанга'], f: /^штанга/ },
  { re: /ножк|опор/, qs: ['опора', 'ножка'], f: /^(опора|ножка)/ },
  { re: /направляющ|tandem|тандем|movento|legrabox|метабокс|шариков/, qs: ['направляющая', 'направляющие'], f: /^направляющ/ },
  { re: /tip-?on|толкател|push/, qs: ['толкатель'], f: /толкател/ },
  { re: /эксцентрик|minifix|минификс|rafix/, qs: ['эксцентрик', 'стяжка'], f: /(эксцентрик|^стяжка)/ },
  { re: /конфирмат/, qs: ['конфирмат', 'винт-конфирмат'], f: /^(винт-)?конфирмат/ },
  { re: /шкант/, qs: ['шкант'], f: /^шкант/ },
  { re: /евровинт/, qs: ['евровинт'], f: /^евровинт/ },
  { re: /саморез/, qs: ['саморез'], f: /^саморез/ },
  { re: /подпятник/, qs: ['подпятник'], f: /^подпятник/ },
  { re: /ручк/, qs: ['ручка'], f: /^ручка/ },
  { re: /профил/, qs: ['профиль'], f: /профил/ },
];
function catOf(row) {
  const n = norm(row.name);
  const c = CATS.find(c => c.re.test(n));
  if (c) return { ...c, id: c.qs[0], pages: c.pages || 4 };
  const w = n.split(' ').find(w => w.length >= 4 && /^[а-я]+$/.test(w));      // иначе — по первому слову названия
  return w ? { id: w, qs: [w], f: new RegExp('^' + w.slice(0, 5)), pages: 3 } : null;
}
// Похожесть: общие слова (по первым 5 буквам) + близость чисел (размеры, длина, диаметр).
const words = s => new Set(norm(s).replace(/[*\-/=]/g, ' ').split(' ').filter(w => w.length >= 3 && !/\d/.test(w)).map(w => w.slice(0, 5)));
// «3м» = 3000 мм; «551H» (код модели) — не размер
const nums = s => [...String(s || '').toLowerCase().matchAll(/(\d+(?:[.,]\d+)?)(\s*м(?![мa-zа-я]))?(?![a-z\d])/g)]
  .map(m => parseFloat(m[1].replace(',', '.')) * (m[2] ? 1000 : 1)).filter(x => x >= 2);
const head = s => (norm(s).match(/[a-zа-я]+/) || [''])[0].slice(0, 5);
function likeness(row, it, cat) {
  const a = words(row.name), b = words(it.name);
  let sc = [...a].filter(w => b.has(w)).length;
  const h = head(it.name);                                   // сам товар, а не «держатель толкателя»
  if (h && (h === head(row.name) || (cat && h === head(cat.id)))) sc += 1;
  const bn = nums(it.name);
  for (const n of nums(row.name)) { const c = Math.max(0, ...bn.map(m => 1 - Math.abs(n - m) / Math.max(n, m))); if (c > 0.999) sc += 1.5; else if (c > 0.8) sc += c; }
  return sc;
}
function bestSimilar(row, pool) {
  const cands = pool.filter(it => !/уп\.?\s*\d+\s*шт/i.test(it.name))          // упаковки по 30 шт — не цена за штуку
    .map(it => ({ it, sc: likeness(row, it, row.cat) })).sort((a, b) => b.sc - a.sc || a.it.price - b.it.price).map(x => x.it);
  return cands.length ? { mode: 'similar', it: cands[0], per: cands[0].price, cands } : { mode: 'none', cands: [] };
}
function priceItem(row, items) {
  const art = norm(row.art), title = norm(row.name);
  const ok = items.filter(it => {
    const n = norm(it.name);
    if (art && art.length >= 4 && (' ' + n + ' ').includes(' ' + art + ' ')) return true;
    return n === title;
  }).sort((a, b) => a.price - b.price);
  return ok.length ? { mode: 'exact', it: ok[0], per: ok[0].price } : { mode: 'none', cands: similar(row.art + ' ' + row.name, items) };
}

// ---------------------------------------------------------------- вкладка
export function renderSmeta(root, model, { toast } = {}) {
  const mid = model.id || model.name || 'm';
  const opt = ls.get('bqr-smeta-opt:' + mid, { waste: 15, work: 0 });
  const over = ls.get('bqr-smeta-over', {});              // ручные цены: по ключу строки (общие для всех моделей)
  const rows = smetaRows(model);
  // Повторное открытие вкладки запускает новый расчёт — старый тихо останавливается.
  const gen = root._smGen = (root._smGen || 0) + 1, alive = () => root._smGen === gen;
  const res = new Map();                                   // key → результат подбора
  let busy = false, progText = '';

  const money = v => (Math.round(v) || 0).toLocaleString('ru-RU') + ' ₸';
  const srcHtml = (r, p) => {
    const o = over[r.key];
    if (o && typeof o === 'object') return `<a class="sm-src hand" href="${esc(safeUrl(o.url))}" target="_blank" rel="noopener" title="${esc(o.name)}">выбрано: ${esc(SITE_NAME[o.site] || o.site)}</a> <button class="sm-reset" data-k="${esc(r.key)}" title="Сбросить выбор">×</button>`;
    if (o != null) return `<span class="sm-src hand">вручную</span> <button class="sm-reset" data-k="${esc(r.key)}" title="Сбросить ручную цену">×</button>`;
    if (!p) return busy ? '<span class="sm-src wait">ищу…</span>' : '<span class="sm-src none">—</span>';
    if (p.mode === 'exact') return `<a class="sm-src ok" href="${esc(safeUrl(p.it.url))}" target="_blank" rel="noopener" title="${esc(p.it.name)}">${esc(SITE_NAME[p.it.site] || p.it.site)}</a>`;
    if (p.mode === 'avg') return `<span class="sm-src avg" title="Точного названия на сайтах нет — средняя по ${p.n} позициям${p.near ? ', такой толщины на сайтах нет — взята ближайшая (' + fmt(p.near) + ' мм) с пересчётом на толщину' : ''}">средняя (${p.n})${p.near ? ' · ' + fmt(p.near) + ' мм' : ''}</span>`;
    const q = encodeURIComponent(r.art || r.name);
    if (p.mode === 'similar') {
      const groups = Object.keys(SITE_NAME).map(site => [site, p.cands.map((it, i) => [it, i]).filter(([it]) => it.site === site)]).filter(g => g[1].length);
      return `<a class="sm-src avg" href="${esc(safeUrl(p.it.url))}" target="_blank" rel="noopener" title="Точного товара на сайтах нет — взят самый похожий: ${esc(p.it.name)}">похожий · ${esc(SITE_NAME[p.it.site] || p.it.site)}</a>
        <select class="sm-pick" data-k="${esc(r.key)}" title="Выбрать другой товар этой категории"><option value="">другой… (${p.cands.length})</option>${groups.map(([site, l]) => `<optgroup label="${SITE_NAME[site]}">${l.map(([it, i]) => `<option value="${i}">${esc(it.name)} — ${Math.round(it.price).toLocaleString('ru-RU')} ₸</option>`).join('')}</optgroup>`).join('')}</select>`;
    }
    if (p.cands && p.cands.length) {
      const opt = (it, i) => `<option value="${i}">${esc(it.name)} — ${Math.round(it.price).toLocaleString('ru-RU')} ₸</option>`;
      const groups = Object.keys(SITE_NAME).map(site => [site, p.cands.map((it, i) => [it, i]).filter(([it]) => it.site === site)]).filter(g => g[1].length);
      return `<select class="sm-pick" data-k="${esc(r.key)}" title="Точного названия на сайтах нет — выберите подходящий товар"><option value="">${p.all ? `не найдено — все ${p.all} (${p.cands.length})…` : 'не найдено — выбрать похожий…'}</option>${groups.map(([site, l]) => `<optgroup label="${SITE_NAME[site]}">${l.map(([it, i]) => opt(it, i)).join('')}</optgroup>`).join('')}</select>`;
    }
    if (p.loadingAll) return '<span class="sm-src wait">собираю все петли с сайтов…</span>';
    return `<span class="sm-src none">не найдено · <a href="https://profikz.kz/catalog/?q=${q}" target="_blank" rel="noopener">profikz</a> · <a href="https://mebelschik.kz/catalog/?q=${q}" target="_blank" rel="noopener">mebelschik</a></span>`;
  };
  // количество, единица и цена за единицу строки
  const calc = r => {
    const p = res.get(r.key), k = 1 + (+opt.waste || 0) / 100, o0 = over[r.key], o = o0 && typeof o0 === 'object' ? o0.p : o0;
    if (r.kind === 'sheet') {
      const sa = (p && p.sheetArea) || 5.06;
      const sheets = Math.max(1, Math.ceil(r.area * k / sa));
      const per = o != null ? +o : p && p.perSheet;
      return { qty: sheets, unit: 'лист', per, sum: per ? sheets * per : 0, note: `${fmt(r.area)} м² + ${opt.waste}% · лист ${fmt(sa)} м²` };
    }
    if (r.kind === 'edge') {
      const m = Math.ceil(r.len * 1.1 * 10) / 10, per = o != null ? +o : p && p.perM;
      return { qty: m, unit: 'м', per, sum: per ? m * per : 0, note: `${fmt(r.len)} м + 10%` };
    }
    const per = o != null ? +o : p && p.per;
    const pick = o0 && typeof o0 === 'object' ? o0.name : p && p.mode === 'similar' && o == null ? p.it.name : '';
    return { qty: r.qty, unit: r.unit, per, sum: per ? r.qty * per : 0, note: [r.art ? 'арт. ' + r.art : '', pick ? '≈ ' + pick : ''].filter(Boolean).join(' · ') };
  };

  const draw = () => {
    if (!alive()) return;
    const groups = [['Листовые материалы', rows.filter(r => r.kind === 'sheet')], ['Кромка', rows.filter(r => r.kind === 'edge')],
      ...['Прочие материалы', HW_TITLES.b, HW_TITLES.f].map(g => [g, rows.filter(r => r.kind === 'item' && r.group === g)])].filter(g => g[1].length);
    let total = 0, missing = 0;
    let h = `<div class="dochead"><h1>Смета</h1><button id="smUpd" ${busy ? 'disabled' : ''} title="Заново взять цены с сайтов (иначе — из памяти, сутки)">${busy ? 'Ищу цены…' : '↻ Обновить цены'}</button><button onclick="print()">Печать</button></div>
      <p class="muted">${esc(model.name || '')}${model.order ? ' · ' + esc(model.order) : ''} · цены: profikz.kz, mebelschik.kz · <span id="smProg">${esc(progText)}</span></p>
      <div class="sm-opts"><label>Запас на распил листа <input id="smWaste" type="number" min="0" max="80" step="1" value="${opt.waste}"> %</label>
      <label>Работа / сборка <input id="smWork" type="number" min="0" step="1000" value="${opt.work || 0}"> ₸</label></div>`;
    for (const [g, list] of groups) {
      let sub = 0;
      h += `<h2>${g}</h2><table class="tbl sm"><thead><tr><th>Наименование</th><th>Кол-во</th><th>Цена за ед.</th><th>Сумма</th><th>Цена с сайта</th></tr></thead><tbody>`;
      for (const r of list) {
        const c = calc(r); sub += c.sum; if (!c.per) missing++;
        h += `<tr><td>${esc(r.name)}${c.note ? `<br><small class="muted">${esc(c.note)}</small>` : ''}</td><td>${fmt(c.qty)} ${esc(c.unit)}</td>
          <td><input class="sm-pr" data-k="${esc(r.key)}" type="number" min="0" step="1" value="${c.per ? Math.round(c.per) : ''}" placeholder="—"></td>
          <td class="sm-sum">${c.sum ? money(c.sum) : '—'}</td><td>${srcHtml(r, res.get(r.key))}</td></tr>`;
      }
      total += sub;
      h += `</tbody><tfoot><tr><td colspan="3">Итого: ${g.toLowerCase()}</td><td class="sm-sum">${money(sub)}</td><td></td></tr></tfoot></table>`;
    }
    const work = +opt.work || 0;
    h += `<div class="sm-total"><div>Материалы и фурнитура: <b>${money(total)}</b></div>${work ? `<div>Работа: <b>${money(work)}</b></div>` : ''}
      <div class="sm-grand">Итого: <b>${money(total + work)}</b></div>
      ${missing ? `<div class="muted">Без цены: ${missing} поз. — впишите цену руками, она запомнится.</div>` : ''}
      <div class="muted small">Цены — розничные с сайтов на момент запроса. «средняя» — точного названия на сайтах нет, взята средняя цена такого материала той же толщины. «похожий» — такого товара на сайтах нет, взят самый похожий из той же категории (≈ под названием), его можно сменить.</div></div>`;
    root.innerHTML = h;
    root.querySelector('#smUpd').onclick = () => fetchAll(true);
    root.querySelector('#smWaste').onchange = e => { opt.waste = Math.max(0, +e.target.value || 0); ls.set('bqr-smeta-opt:' + mid, opt); draw(); };
    root.querySelector('#smWork').onchange = e => { opt.work = Math.max(0, +e.target.value || 0); ls.set('bqr-smeta-opt:' + mid, opt); draw(); };
    root.querySelectorAll('.sm-pr').forEach(inp => inp.onchange = () => {
      const k = inp.dataset.k, v = inp.value.trim();
      if (v === '') delete over[k]; else over[k] = Math.max(0, +v || 0);
      ls.set('bqr-smeta-over', over); draw();
    });
    root.querySelectorAll('.sm-pick').forEach(sel => sel.onchange = () => {
      const k = sel.dataset.k, p = res.get(k), it = p && p.cands && p.cands[+sel.value];
      if (!it) return;
      const r = rows.find(x => x.key === k);
      // лист: цена за лист; кромка/штуки — цена за единицу как на сайте
      over[k] = { p: it.price, name: it.name, url: it.url, site: it.site };
      if (r && r.kind === 'sheet') { const si = sheetInfo(it); if (si) res.set(k, { ...p, sheetArea: si.w * si.h / 1e6 }); }
      ls.set('bqr-smeta-over', over); draw();
    });
    root.querySelectorAll('.sm-reset').forEach(b => b.onclick = () => { delete over[b.dataset.k]; ls.set('bqr-smeta-over', over); draw(); });
  };

  async function fetchAll(force) {
    if (busy) return;
    busy = true; if (force) res.clear(); draw();
    if (force) for (const k of Object.keys(localStorage)) if (k.startsWith('bqr-smeta-q:')) ls.del(k);
    const prog = t => { progText = t; const e = root.querySelector('#smProg'); if (e) e.textContent = t; };
    // список запросов: точный + «средний» для листовых и кромки, артикул/название для остального
    const jobs = [];
    for (const r of rows) {
      if (r.kind === 'sheet') {
        const T = r.type.toUpperCase(), t = r.t || '', d = decorOf(r.name);
        const qs = r.type === 'мдф' ? ['МДФ ' + (d || 'лам'), 'МДФ лам', 'МДФ ламинированная 2800*2070*' + t]     // на сайтах: «МДФ ламинированная …»
          : r.type === 'хдф' ? ['ХДФ ' + (d || 'белая'), 'ХДФ белая', 'ХДФ лакированная']                        // «ХДФ лакированная белая …»
          : r.type === 'лдсп' ? ['ЛДСП ' + d, 'ЛДСП ' + t, 'ЛДСП 2800*2070*' + t, 'ЛДСП 2750*1830*' + t]
          : [T + ' ' + d, T + ' ' + t];
        jobs.push({ r, qs: [...new Set(qs.map(x => x.trim()))] });
      } else if (r.kind === 'edge') jobs.push({ r, qs: ['кромка ' + decorOf(r.mat), 'кромка ПВХ'] });
      else {
        // артикул, полное название и запросы категории (из них берём похожий, если точного нет)
        r.cat = catOf(r);
        jobs.push({ r, qs: [...new Set([r.art && r.art.length >= 4 ? r.art : '', r.name, ...(r.cat ? r.cat.qs : [])].filter(Boolean))] });
      }
    }
    const queries = [...new Set(jobs.flatMap(j => j.qs))];
    const got = new Map();
    let i = 0, lastNet = 0, err = '';
    // сайты просят не чаще раза в 3 с; пауза считается от начала запроса, из памяти — без паузы
    const ask = async (q, page = 1) => {
      const key = 'bqr-smeta-q:' + norm(q) + (page > 1 ? '#' + page : '');
      const wait = 3000 - (performance.now() - lastNet);
      if (lastNet && wait > 0 && !ls.get(key, null)) await new Promise(r => setTimeout(r, wait));
      const t0 = performance.now(), d = await query(q, page); if (!d.cached) lastNet = t0;
      return d;
    };
    for (const q of queries) {
      if (!alive()) return;
      i++; prog(`ищу цены ${i} из ${queries.length}…`);
      try { got.set(q, (await ask(q)).items); } catch (x) { err = x.message || String(x); got.set(q, []); }
      for (const j of jobs) if (j.qs.every(x => got.has(x)) && !res.has(j.r.key)) {
        const lists = j.qs.map(x => got.get(x) || []), a = lists[0], flat = lists.flat();
        const uniq = [...new Map(flat.map(it => [it.url, it])).values()];          // один товар мог найтись в нескольких запросах
        let pr = j.r.kind === 'sheet' ? priceSheet(j.r, a, uniq) : j.r.kind === 'edge' ? priceEdge(j.r, a, uniq) : priceItem(j.r, uniq);
        if (j.r.kind === 'item' && pr.mode === 'none' && j.r.cat) pr = bestSimilar(j.r, uniq.filter(it => j.r.cat.f.test(norm(it.name))));
        res.set(j.r.key, pr);
        draw(); prog(`ищу цены ${i} из ${queries.length}…`);
      }
    }
    // Точного товара нет — собираем категорию со всех (до cat.pages) страниц поиска и выбираем похожий заново.
    const loose = rows.filter(r => r.kind === 'item' && r.cat && (res.get(r.key) || {}).mode !== 'exact');
    const cats = [...new Map(loose.map(r => [r.cat.id, r.cat])).values()];
    for (const c of cats) {
      const list = [];
      for (const q of c.qs) {
        if (!alive()) return;
        try {
          const first = await ask(q); list.push(...first.items);
          const pages = Math.min(c.pages, Math.max(1, ...Object.values(first.last || {})));
          for (let pg = 2; pg <= pages && alive(); pg++) { prog(`собираю «${c.id}»: страница ${pg} из ${pages}…`); list.push(...(await ask(q, pg)).items); }
        } catch (x) { err = x.message || String(x); }
      }
      for (const r of loose.filter(r => r.cat.id === c.id)) {
        const own = [r.art && r.art.length >= 4 ? r.art : '', r.name].filter(Boolean).flatMap(q => got.get(q) || []);
        const pool = [...new Map([...list, ...own].filter(it => c.f.test(norm(it.name))).map(it => [it.url, it])).values()];
        res.set(r.key, bestSimilar(r, pool)); draw();
      }
    }
    busy = false; draw();
    prog(err ? 'часть цен не получена: ' + err : 'цены обновлены ' + new Date().toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }));
    if (err && toast) toast('Смета: ' + esc(err), 4000);
  }

  draw();
  fetchAll(false);
}
