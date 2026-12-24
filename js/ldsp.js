// «Калькулятор ЛДСП» (?ldsp=1): сколько листов, кромки и распила нужно на список деталей, сколько это стоит и весит.
// Листы считаются настоящей раскладкой (та же, что в «Раскрое»), а не площадью с запасом.
import { esc } from './model.js';
import { layout } from './cutting.js';
const KEY = 'bqr-ldsp';
const SHEETS = [[2750, 1830], [2800, 2070], [2500, 1830], [2440, 1220], [2440, 1830]];
const PRICES = [['sheet', 'Лист ЛДСП', 'тг/шт', 25000], ['e1', 'Кромка тонкая 0,4', 'тг/м', 150], ['e2', 'Кромка толстая 2 мм', 'тг/м', 350], ['cut', 'Распил', 'тг/м', 100], ['glue', 'Кромление (работа)', 'тг/м', 100]];
const EDGE = [['', '—'], ['1', '0,4'], ['2', '2']];
const num = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const money = v => Math.round(v).toLocaleString('ru-RU') + ' ₸';
const r2 = v => String(Math.round(v * 100) / 100).replace('.', ',');
const blank = () => ({ n: '', L: '', W: '', q: 1, l1: '', l2: '', w1: '', w2: '' });

// Расчёт без экрана: s — { L, W, T, kerf, trim, rot, waste }, p — цены, rows — детали
export function ldsp(rows, s, p) {
  const items = [], o = { q: 0, m2: 0, e1: 0, e2: 0 };
  for (const r of rows) {
    const L = num(r.L), W = num(r.W), q = Math.min(1000, Math.max(0, Math.round(num(r.q)))); if (!(L > 0 && W > 0 && q > 0)) continue;
    o.q += q; o.m2 += L * W * q / 1e6;
    for (const [k, len] of [['l1', L], ['l2', L], ['w1', W], ['w2', W]]) if (r[k]) o['e' + r[k]] += len * q / 1000;
    for (let i = 0; i < q && items.length < 3000; i++) items.push({ L, W, n: r.n });
  }
  if (!items.length) return null;
  const SL = num(s.L), SW = num(s.W); if (!(SL > 100 && SW > 100)) return null;
  const f = layout(items, { L: SL, W: SW, kerf: num(s.kerf), trim: num(s.trim), rot: s.rot !== false }), k = 1 + num(s.waste) / 100, c = x => Math.max(0, num(p[x]));
  o.sheets = f.sheets; o.big = f.big; o.cut = f.cut; o.use = f.sheets ? f.area / (f.sheets * SL * SW) * 100 : 0;
  o.kg = o.m2 * num(s.T) / 1000 * 700; o.e1 *= k; o.e2 *= k;
  o.cSheet = o.sheets * c('sheet'); o.cE1 = o.e1 * c('e1'); o.cE2 = o.e2 * c('e2'); o.cCut = o.cut * c('cut'); o.cGlue = (o.e1 + o.e2) * c('glue');
  o.sum = o.cSheet + o.cE1 + o.cE2 + o.cCut + o.cGlue; return o;
}

export function ldspPage(root, { toast = () => {} } = {}) {
  let st; try { st = JSON.parse(localStorage.getItem(KEY)); } catch { /* нет */ }
  if (!st || typeof st !== 'object') st = {};
  const s = st.s = { L: 2750, W: 1830, T: 16, kerf: 4, trim: 10, rot: true, waste: 5, ...(st.s || {}) }, p = st.p = { ...Object.fromEntries(PRICES.map(x => [x[0], x[3]])), k: '1', ...(st.p || {}) };
  if (!Array.isArray(st.l) || !st.l.length) st.l = [{ ...blank(), n: 'Боковина', L: 2000, W: 560, q: 2, l1: '2' }, { ...blank(), n: 'Полка', L: 768, W: 540, q: 4, l1: '1' }];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* память заполнена */ } };
  const inp = (k, t, u, v, a = '') => `<label>${t}<span><input data-k="${k}" type="text" ${a || 'inputmode="decimal"'} value="${esc(v ?? '')}">${u ? `<i>${u}</i>` : ''}</span></label>`;
  const ed = (k, t, v) => `<label>${t}<select data-k="${k}">${EDGE.map(([x, n]) => `<option value="${x}"${x === (v || '') ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const calc = () => {
    const o = ldsp(st.l, s, p), top = root.querySelector('.htot'), out = root.querySelector('.vout');
    if (!o) { top.innerHTML = ''; out.innerHTML = '<p class="muted">Введите длину, ширину и количество.</p>'; return; }
    const k = Math.max(0, num(p.k)) || 1;
    top.innerHTML = `<div><b>${o.sheets}</b><span>шт. — листы ${esc(s.L)}×${esc(s.W)}</span></div><div><b>${r2(o.m2)} м²</b><span>деталей, ${o.q} шт.</span></div><div><b>${r2(o.kg)} кг</b><span>вес деталей</span></div><div><b>${money(o.sum * k)}</b><span>${k === 1 ? 'стоимость' : `с наценкой ×${r2(k)}`}</span></div>`;
    const row = (t, a, c) => `<tr><td>${t}</td><td>${a}</td><td><b>${money(c)}</b></td></tr>`;
    out.innerHTML = `${o.big.length ? `<p class="hwarn">⚠ Не помещаются в лист: ${o.big.map(b => `${b.n ? esc(b.n) + ' ' : ''}${r2(b.L)}×${r2(b.W)}`).join(', ')}</p>` : ''}
      <table class="htab"><thead><tr><th>Что</th><th>Сколько</th><th>Стоимость</th></tr></thead><tbody>${row('Листы ЛДСП', `${o.sheets} шт.`, o.cSheet)}${o.e1 ? row('Кромка 0,4', `${r2(o.e1)} м`, o.cE1) : ''}${o.e2 ? row('Кромка 2 мм', `${r2(o.e2)} м`, o.cE2) : ''}${row('Распил', `${r2(o.cut)} м`, o.cCut)}${o.cGlue ? row('Кромление', `${r2(o.e1 + o.e2)} м`, o.cGlue) : ''}</tbody>
      <tfoot><tr><th>ИТОГО</th><th>листы заполнены на ${r2(o.use)} %</th><th>${money(o.sum)}</th></tr>${k !== 1 ? `<tr><th>С НАЦЕНКОЙ</th><th>×${r2(k)}</th><th>${money(o.sum * k)}</th></tr>` : ''}</tfoot></table>`;
  };
  const draw = () => {
    const pre = SHEETS.findIndex(x => x[0] === num(s.L) && x[1] === num(s.W));
    root.innerHTML = `<div class="doc util vit ldsp"><div class="homehead"><div><small>Листы, кромка, распил и вес по списку деталей</small><h1>Калькулятор ЛДСП</h1></div><span class="sp"></span>
      <button class="btn grad noprint" data-a="cut">Карты кроя</button><button class="btn ghost noprint" data-a="print">🖨 Печать</button></div>
      <div class="htot"></div>
      <section class="hcard"><h3>Детали</h3>${st.l.map((r, i) => `<div class="hform vrow lrow" data-i="${i}">${inp('n', 'Название', '', r.n, 'maxlength="60"')}${inp('L', 'Длина', 'мм', r.L)}${inp('W', 'Ширина', 'мм', r.W)}${inp('q', 'Кол-во', 'шт.', r.q)}<div class="ledge">${ed('l1', 'Кр. Д1', r.l1)}${ed('l2', 'Кр. Д2', r.l2)}${ed('w1', 'Кр. Ш1', r.w1)}${ed('w2', 'Кр. Ш2', r.w2)}</div><button class="noprint" data-a="rm" title="Удалить деталь" aria-label="Удалить деталь"${st.l.length > 1 ? '' : ' disabled'}>✕</button></div>`).join('')}
        <div class="hbtn noprint"><button data-a="add">＋ Добавить деталь</button><button data-a="clear">Очистить список</button></div></section>
      <div class="vgrid noprint"><section class="hcard"><h3>Лист</h3><div class="hform vpr"><label>Формат<select data-s="fmt">${SHEETS.map((x, i) => `<option value="${i}"${i === pre ? ' selected' : ''}>${x[0]} × ${x[1]}</option>`).join('')}<option value=""${pre < 0 ? ' selected' : ''}>свой размер</option></select></label>
        ${inp('L', 'Длина листа', 'мм', s.L)}${inp('W', 'Ширина листа', 'мм', s.W)}${inp('T', 'Толщина', 'мм', s.T)}${inp('kerf', 'Пропил', 'мм', s.kerf)}${inp('trim', 'Обрезка края', 'мм', s.trim)}${inp('waste', 'Запас кромки', '%', s.waste)}</div>
        <label class="chk"><input type="checkbox" data-s="rot"${s.rot !== false ? ' checked' : ''}> Детали можно поворачивать (нет рисунка)</label></section>
      <section class="hcard"><h3>Цены</h3><div class="hform vpr">${PRICES.map(([k, t, u]) => inp(k, t, u, p[k])).join('')}${inp('k', 'Коэффициент наценки', '×', p.k)}</div><div class="hbtn"><button data-a="def">Цены по умолчанию</button></div></section></div>
      <section class="hcard vres"><h3>Расчёт</h3><div class="vout"></div></section>
      <p class="muted">Количество листов — по настоящей раскладке деталей с пропилом и обрезкой края. Вес — при плотности 700 кг/м³. Цены по умолчанию примерные: поставьте свои, они сохраняются на этом устройстве.</p></div>`;
    calc();
  };
  let t = 0; const later = () => { clearTimeout(t); t = setTimeout(calc, 180); };
  root.oninput = e => {
    const k = e.target.dataset.k, r = e.target.closest('.vrow'); if (!k) return;
    if (r) st.l[+r.dataset.i][k] = e.target.value; else if (e.target.closest('.hcard').querySelector('[data-s]')) s[k] = e.target.value; else p[k] = e.target.value;
    save(); later();
  };
  root.onchange = e => {
    const k = e.target.dataset.s; if (!k) return;
    if (k === 'rot') s.rot = e.target.checked; else if (e.target.value !== '') { [s.L, s.W] = SHEETS[+e.target.value]; draw(); }
    save(); calc();
  };
  root.onclick = e => {
    const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'print') return print();
    if (a === 'cut') {                                    // те же детали — в «Раскрой» с картами
      const ok = st.l.filter(r => num(r.L) > 0 && num(r.W) > 0 && num(r.q) > 0); if (!ok.length) return toast('Введите хотя бы одну деталь');
      let old = null; try { old = JSON.parse(localStorage.getItem('bqr-cutlist')); } catch { /* нет */ }
      if (old && (old.items || []).some(x => +x.L > 0) && !confirm('В разделе «Раскрой» уже есть список деталей. Заменить его?')) return;
      const E = { 1: 0.4, 2: 2 }, T = num(s.T) || 16;
      try {
        localStorage.setItem('bqr-cutlist', JSON.stringify({ name: 'Из калькулятора ЛДСП', items: ok.map((r, i) => ({ n: String(i + 1), name: r.n || '', mat: `ЛДСП ${r2(T)} мм`, t: T, L: num(r.L), W: num(r.W), q: Math.round(num(r.q)), l1: E[r.l1] || '', l2: E[r.l2] || '', w1: E[r.w1] || '', w2: E[r.w2] || '' })) }));
        const c = JSON.parse(localStorage.getItem('bqr-cut')) || {}; Object.assign(c, { L: num(s.L), W: num(s.W), kerf: num(s.kerf), trim: num(s.trim), rot: s.rot !== false }); localStorage.setItem('bqr-cut', JSON.stringify(c)); localStorage.removeItem('bqr-cut-plan:cutlist');
      } catch { return toast('Не хватает памяти браузера'); }
      location.href = './?cut=1'; return;
    }
    if (a === 'add') st.l.push(blank());
    if (a === 'clear') st.l = [blank()];
    if (a === 'rm') st.l.splice(+b.closest('.vrow').dataset.i, 1);
    if (a === 'def') { for (const x of PRICES) p[x[0]] = x[3]; p.k = '1'; }
    save(); draw(); if (a === 'add') root.querySelector('.vrow:last-of-type input').focus();
  };
  draw();
}
