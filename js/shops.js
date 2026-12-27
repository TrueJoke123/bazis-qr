// «Мои магазины» для сметы: человек сам добавляет, откуда брать цены.
//  web   — сайт магазина: сервер (функция prices) ищет там товары так же, как на profikz.kz и mebelschik.kz;
//  price — свой прайс из Excel/CSV: хранится в настройках (ключ bqr-price:<id>), работает всегда.
// Отдельный товар по ссылке — itemByUrl(). Список — ключ bqr-shops, вместе с настройками лежит в аккаунте (cloudset.js).
import { esc, safeUrl } from './model.js';
import { session } from './backend.js';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';

export const BASE = { profikz: 'profikz.kz', mebelschik: 'mebelschik.kz' };
const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs', MAXROWS = 6000, MAXLEN = 330000;
const SIGN = { KZT: '₸', RUB: '₽', UZS: 'сўм', KGS: 'сом', BYN: 'Br', UAH: '₴', USD: '$', EUR: '€' };
const get = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export function shops() { const s = get('bqr-shops', null) || {}; return { list: Array.isArray(s.list) ? s.list : [], off: s.off || [], first: s.first !== false, rate: s.rate || {} }; }
const save = s => put('bqr-shops', s);
export const shopName = id => BASE[id] || (shops().list.find(x => x.id === id) || {}).name || String(id || '').replace(/^url:/, '');
export const active = () => { const s = shops(); return s.list.filter(x => !s.off.includes(x.id)); };
export const baseSites = () => { const s = shops(); return Object.keys(BASE).filter(k => !s.off.includes(k)); };
export const sourceNames = () => [...active().map(x => x.name), ...baseSites().map(k => BASE[k])];

export async function call(body) {
  const s = await session(); if (!s) throw new Error('нужно войти в аккаунт');
  let r; try { r = await fetch((get('bqr-prices-url', '') || SUPABASE_URL + '/functions/v1/prices'), { method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch { throw new Error('нет связи с сервером цен'); }
  const d = await r.json().catch(() => ({})); if (!r.ok || d.error) throw new Error(d.error || 'сервер цен: ' + r.status); return d;
}
// цена в тенге; валюта без курса — 0 (такой товар в смету не идёт)
export function toKzt(price, cur) { if (!cur || cur === 'KZT') return price; return price * (+shops().rate[cur] || 0); }
const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/(\d)\s*[×xх*]\s*(?=\d)/g, '$1*').replace(/[«»"'(),.;:!]/g, ' ').replace(/\s+/g, ' ').trim();
const SHEET = /(лдсп|лмдф|мдф|хдф|двп|дсп|фанер|ldsp|mdf|hdf|dsp)/i, LW = 2.75, LH = 1.83;
// лист без размера в названии считаем листом 2750×1830; цену за м² пересчитываем на лист
function fix(it) {
  if (SHEET.test(it.name) && !/кромк/i.test(it.name) && !/\d{3,4}\s*[*×xх]\s*\d{3,4}/i.test(it.name)) {
    const m = it.name.match(/(\d{1,2}(?:[.,]\d)?)\s*мм/i) || it.name.match(/(?:^|\s)(3|4|6|8|10|12|16|18|19|22|25)(?=\s|$)/); const m2 = /м\s*[2²]|кв/i.test(it.unit || '');
    it.dim = { w: LW * 1000, h: LH * 1000, t: m ? parseFloat(m[1].replace(',', '.')) : 0 }; if (m2) it.price *= LW * LH;
  }
  return it;
}
const mem = new Map();
function priceRows(id) { const raw = localStorage.getItem('bqr-price:' + id) || '[]', c = mem.get(id); if (c && c.raw === raw) return c.l; let l = []; try { l = JSON.parse(raw); } catch { /* пусто */ } l = l.map(r => ({ r, n: norm(r[0]), a: norm(r[1]) })); mem.set(id, { raw, l }); return l; }
const STOP = new Set(['мм', 'шт', 'для', 'пвх']);
export const isLocal = s => s.kind === 'price';
export async function searchShop(s, q) {
  if (s.kind === 'price') {
    const n = norm(q), w = n.split(' ').filter(x => x.length > 1 && !STOP.has(x)).map(x => x.length > 4 && /[а-я]$/.test(x) ? x.replace(/(ый|ий|ой|ая|яя|ое|ее|ые|ие|и|ы|а|я)$/, '') : x);
    if (!w.length) return [];
    let hit = priceRows(s.id).filter(x => (x.a && x.a === n) || w.every(y => x.n.includes(y)));
    if (!hit.length && w.length > 2) hit = priceRows(s.id).filter(x => w.filter(y => x.n.includes(y)).length >= Math.ceil(w.length * .6));
    return hit.slice(0, 300).map(({ r }) => fix({ name: r[0], art: r[1] || '', price: toKzt(r[2], s.cur), unit: r[3] || '', url: '', site: s.id, own: 1 })).filter(x => x.price > 0);
  }
  const d = await call({ mode: 'search', tpl: s.tpl, q });
  return (d.items || []).map(i => fix({ name: i.name, price: toKzt(i.price, i.cur || s.cur), unit: i.unit || '', url: i.url, site: s.id, own: 1 })).filter(i => i.price > 0);
}
export async function itemByUrl(url) {
  const { item } = await call({ mode: 'item', url }), p = toKzt(item.price, item.cur);
  if (!p) throw new Error(`цена в другой валюте (${item.price} ${SIGN[item.cur] || item.cur}) — впишите курс в «Мои магазины»`);
  return { p, name: item.name, url: item.url, site: 'url:' + new URL(item.url).hostname.replace(/^www\./, ''), u: 1 };
}

// ---------------------------------------------------------------- прайс из файла
const HEAD = { name: /наимен|назван|товар|номенклат|продук|материал|name/i, art: /артик|^арт|^код|sku/i, price: /цен|price|стоим|розн/i, unit: /^ед|едини|unit/i };
const pnum = v => { if (typeof v === 'number') return v; let t = String(v ?? '').replace(/[\s\u00a0\u202f']/g, ''); if (/,\d{3}(\D|$)/.test(t)) t = t.replace(/,/g, ''); const m = t.replace(',', '.').match(/^\D{0,4}(\d+(\.\d+)?)/); return m ? +m[1] : 0; };
export function parsePrice(rows) {
  let map = null, from = 0;
  for (let i = 0; i < Math.min(rows.length, 40) && !map; i++) {
    const m = {}; (rows[i] || []).forEach((c, j) => { const t = String(c ?? '').trim(); if (!t || t.length > 60) return; for (const k of ['price', 'art', 'unit', 'name']) if (m[k] === undefined && HEAD[k].test(t)) { m[k] = j; break; } });
    if (m.name !== undefined && m.price !== undefined) { map = m; from = i + 1; }
  }
  if (!map) {                                              // шапки нет: самый «текстовый» столбец — название, последний числовой — цена
    const W = Math.max(0, ...rows.slice(0, 50).map(r => r.length)), sc = [...Array(W)].map((_, j) => { let t = 0, n = 0; for (const r of rows.slice(0, 50)) { const c = r[j]; if (c === '' || c == null) continue; if (typeof c === 'number' || (pnum(c) && !/[a-zа-я]{3}/i.test(c))) n++; else t += String(c).length; } return { t, n }; });
    const nm = sc.reduce((a, x, j) => x.t > sc[a].t ? j : a, 0); let pr = -1; sc.forEach((x, j) => { if (j !== nm && x.n >= 1 && (pr < 0 || x.n >= sc[pr].n)) pr = j; });
    if (!W || pr < 0) return []; map = { name: nm, price: pr };
  }
  const out = [];
  for (const r of rows.slice(from)) { const n = String(r[map.name] ?? '').replace(/\s+/g, ' ').trim().slice(0, 160), p = pnum(r[map.price]); if (n.length > 2 && p > 0) out.push([n, map.art === undefined ? '' : String(r[map.art] ?? '').trim().slice(0, 40), Math.round(p * 100) / 100, map.unit === undefined ? '' : String(r[map.unit] ?? '').trim().slice(0, 10)]); }
  return out;
}
async function readPrice(f) {
  const X = await import(XLSX_URL), buf = await f.arrayBuffer(); let wb;
  if (/\.(csv|tsv|txt)$/i.test(f.name)) { let t = new TextDecoder('utf-8').decode(buf); if (t.includes('\ufffd')) t = new TextDecoder('windows-1251').decode(buf); wb = X.read(t, { type: 'string' }); } else wb = X.read(buf);
  return wb.SheetNames.flatMap(n => parsePrice(X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })));
}

// ---------------------------------------------------------------- окно
const uid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
export function shopsDialog({ dialog, toast, done }) {
  let msg = '', busy = false, found = null, changed = false;
  dialog('<div class="shops" id="shBox"></div>', box => {
    const el = box.querySelector('#shBox'), x0 = box.querySelector('[data-x]'), c0 = x0.onclick; x0.onclick = e => { c0(e); if (changed) done(); };
    const draw = () => {
      const s = shops(), cur = [...new Set(s.list.map(x => x.cur).filter(c => c && c !== 'KZT'))];
      const row = (id, name, sub, del) => `<div class="sh-row"><label><input type="checkbox" data-on="${id}"${s.off.includes(id) ? '' : ' checked'}> <b>${esc(name)}</b></label><small class="muted">${sub}</small>${del ? `<button class="btn ghost sm" data-del="${id}">Удалить</button>` : ''}</div>`;
      el.innerHTML = `<h2>Мои магазины</h2><p class="muted">Откуда смета берёт цены. Снимите галочку, чтобы не брать цены из магазина.</p>
        ${s.list.map(x => row(x.id, x.name, x.kind === 'price' ? `прайс из файла · ${x.n} поз. · ${new Date(x.t).toLocaleDateString('ru-RU')}` : 'сайт' + (x.cur && x.cur !== 'KZT' ? ' · цены в ' + (SIGN[x.cur] || x.cur) : ''), 1)).join('')}
        ${Object.entries(BASE).map(([k, n]) => row(k, n, 'встроенный', 0)).join('')}
        ${s.list.length ? `<label class="sh-first"><input type="checkbox" id="shFirst"${s.first ? ' checked' : ''}> Сначала искать в моих магазинах, во встроенных — если там не нашлось</label>` : ''}
        ${cur.map(c => `<label class="sh-rate">Курс: 1 ${SIGN[c] || c} = <input type="number" min="0" step="any" data-rate="${c}" value="${s.rate[c] || ''}" placeholder="впишите"> ₸${s.rate[c] ? '' : ' <b class="warn">без курса эти цены в смету не попадут</b>'}</label>`).join('')}
        <h3>Добавить сайт магазина</h3>
        <div class="sh-add"><input id="shUrl" placeholder="Например: satu.kz" inputmode="url" ${busy ? 'disabled' : ''}><button class="btn" id="shChk" ${busy ? 'disabled' : ''}>${busy ? 'Проверяю…' : 'Проверить'}</button></div>
        <p class="sh-msg" id="shMsg">${msg}</p>
        ${found ? `<div class="sh-found">${found.items.slice(0, 5).map(i => `<div><span>${esc(i.name)}</span><b>${(Math.round(i.price * 100) / 100).toLocaleString('ru-RU')} ${esc(SIGN[i.cur] || i.cur || '')}</b></div>`).join('')}<button class="btn" id="shAdd">Добавить «${esc(found.name)}»</button></div>` : ''}
        <h3>Добавить свой прайс</h3><p class="muted">Excel или CSV: нужны столбцы «Наименование» и «Цена», можно «Артикул» и «Ед. изм.». Работает и тогда, когда сайт магазина закрыт от чтения.</p>
        <button class="btn ghost" id="shFileB" ${busy ? 'disabled' : ''}>Выбрать файл прайса</button><input type="file" id="shFile" accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt,.ods" hidden>
        <p class="muted small">Один товар по ссылке добавляется прямо в смете: кнопка 🔗 в строке товара.</p>`;
      const $ = q => el.querySelector(q), ch = f => { const s = shops(); f(s); changed = true; if (!save(s)) toast('В браузере не хватает места для настроек'); draw(); };
      el.querySelectorAll('[data-on]').forEach(i => i.onchange = () => ch(s => { s.off = s.off.filter(x => x !== i.dataset.on); if (!i.checked) s.off.push(i.dataset.on); }));
      el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { if (b.dataset.sure) ch(s => { s.list = s.list.filter(x => x.id !== b.dataset.del); s.off = s.off.filter(x => x !== b.dataset.del); localStorage.removeItem('bqr-price:' + b.dataset.del); }); else { b.dataset.sure = 1; b.textContent = 'Точно удалить?'; } });
      el.querySelectorAll('[data-rate]').forEach(i => i.onchange = () => ch(s => { s.rate[i.dataset.rate] = Math.max(0, +i.value || 0); }));
      if ($('#shFirst')) $('#shFirst').onchange = e => ch(s => { s.first = e.target.checked; });
      const check = async () => {
        const url = $('#shUrl').value.trim(); if (!url || busy) return;
        busy = true; found = null; msg = 'Ищу на сайте «петля» и «ЛДСП», это до минуты…'; draw(); $('#shUrl').value = url;
        try {
          const d = await call({ mode: 'detect', url });
          if (d.ok) { found = d; msg = `✓ Цены читаются, товаров на странице: ${d.n}. Сверьте несколько цен с сайтом:`; }
          else msg = `✕ ${esc(d.error || 'Цены прочитать не получилось')}. Добавьте прайс этого магазина файлом или отдельные товары по ссылке.`;
        } catch (e) { msg = '✕ ' + esc(e.message) + '. Можно добавить прайс файлом.'; }
        busy = false; if (!el.isConnected) return; draw(); $('#shUrl').value = url;
      };
      $('#shChk').onclick = check; $('#shUrl').onkeydown = e => { if (e.key === 'Enter') check(); };
      if ($('#shAdd')) $('#shAdd').onclick = () => { const f = found; found = null; msg = '✓ Магазин добавлен'; ch(s => { s.list = s.list.filter(x => x.tpl !== f.tpl); s.list.push({ id: uid(), kind: 'web', name: f.name, tpl: f.tpl, cur: (f.items.find(i => i.cur) || {}).cur || '', t: Date.now() }); }); };
      $('#shFileB').onclick = () => $('#shFile').click();
      $('#shFile').onchange = async e => {
        const f = e.target.files[0]; if (!f) return; busy = true; msg = 'Читаю прайс…'; draw();
        try {
          let l = await readPrice(f); const all = l.length; if (!l.length) throw new Error('В файле не нашлось столбцов с названием и ценой');
          l = l.slice(0, MAXROWS); while (JSON.stringify(l).length > MAXLEN) l = l.slice(0, Math.floor(l.length * .9));
          const name = f.name.replace(/\.[^.]+$/, '').slice(0, 60), old = shops().list.find(x => x.kind === 'price' && x.name === name), id = old ? old.id : uid();
          if (!put('bqr-price:' + id, l)) throw new Error('В браузере не хватает места для такого прайса');
          busy = false; msg = `✓ Прайс «${esc(name)}»: ${l.length} поз.${l.length < all ? ` из ${all} (остальные не поместились)` : ''}${old ? ', прежний заменён' : ''}`;
          ch(s => { const r = { id, kind: 'price', name, n: l.length, cur: 'KZT', t: Date.now() }; s.list = old ? s.list.map(x => x.id === id ? r : x) : [...s.list, r]; }); if (!el.isConnected) { done(); toast('✓ Прайс добавлен в смету'); }
        } catch (x) { busy = false; msg = '✕ ' + esc(x.message || String(x)); if (el.isConnected) draw(); }
      };
    };
    draw();
  });
}
export { safeUrl };
