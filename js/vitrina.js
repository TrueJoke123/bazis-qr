// «Калькулятор стоимости витрины» (?vitrina=1): профиль, стекло, навесы, крепёж и уплотнитель по размерам, наценка и итоговая цена.
import { esc } from './model.js';
const KEY = 'bqr-vitrina';
const PRICES = [['profile', 'Профиль', 'тг/п.м', 2000], ['glass', 'Стекло', 'тг/м²', 12000], ['hinge', 'Навесы', 'тг/шт', 1800], ['fast', 'Крепёж', 'тг/компл', 1400], ['seal', 'Уплотнитель', 'тг/п.м', 250]];
const num = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const money = v => Math.round(v).toLocaleString('ru-RU') + ' ₸';
const r2 = v => String(Math.round(v * 100) / 100).replace('.', ',');
// 1 навес на каждые 500 мм высоты + 1 дополнительный
export function vitrina(r, p) {
  const h = num(r.h), w = num(r.w), q = Math.max(0, Math.round(num(r.q))); if (!(h > 0 && w > 0 && q > 0)) return null;
  const per = (h + w) * 2 / 1000, area = h * w / 1e6, hin = Math.ceil(h / 500) + 1, c = k => Math.max(0, num(p[k]));
  const o = { h, w, q, per: per * q, area: area * q, hin: hin * q, profile: per * c('profile') * q, glass: area * c('glass') * q, hinges: hin * c('hinge') * q, fast: c('fast') * q, seal: per * c('seal') * q };
  o.sum = o.profile + o.glass + o.hinges + o.fast + o.seal; return o;
}
export function vitrinaPage(root) {
  let st; try { st = JSON.parse(localStorage.getItem(KEY)); } catch { /* нет */ }
  if (!st || typeof st !== 'object') st = {};
  const p = st.p = { ...Object.fromEntries(PRICES.map(x => [x[0], x[3]])), k: '1,5', ...(st.p || {}) };
  if (!Array.isArray(st.l) || !st.l.length) st.l = [{ h: 2020, w: 540, q: 1 }];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* память заполнена */ } };
  const inp = (k, t, u, v) => `<label>${t}<span><input data-k="${k}" type="text" inputmode="decimal" value="${esc(v ?? '')}">${u ? `<i>${u}</i>` : ''}</span></label>`;
  const calc = () => {
    const rows = st.l.map(r => vitrina(r, p)).filter(Boolean), S = k => rows.reduce((a, r) => a + r[k], 0), sum = S('sum'), k = num(p.k) || 1, fin = sum * k;
    root.querySelector('.htot').innerHTML = `<b>Итоговая цена: ${money(fin)}</b><span>себестоимость ${money(sum)}</span><span>наценка (×${r2(k)}) ${money(fin - sum)}</span><span class="muted">витрин: ${S('q')}</span>`;
    root.querySelector('.vout').innerHTML = rows.length ? `<table class="htab"><thead><tr>${['Размер, мм', 'Кол.', 'Профиль', 'Стекло', 'Навесы', 'Крепёж', 'Уплотн.', 'Сумма'].map(t => `<th>${t}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => `<tr><td>${r2(r.h)} × ${r2(r.w)}</td><td>${r.q}</td><td>${money(r.profile)}<small>${r2(r.per)} п.м</small></td><td>${money(r.glass)}<small>${r2(r.area)} м²</small></td><td>${money(r.hinges)}<small>${r.hin} шт.</small></td><td>${money(r.fast)}</td><td>${money(r.seal)}</td><td><b>${money(r.sum)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><th>ИТОГО</th><th>${S('q')}</th>${['profile', 'glass', 'hinges', 'fast', 'seal', 'sum'].map(x => `<th>${money(S(x))}</th>`).join('')}</tr></tfoot></table>` : '<p class="muted">Введите высоту, ширину и количество.</p>';
  };
  const draw = () => {
    root.innerHTML = `<div class="doc util vit"><div class="homehead"><div><small>Профиль, стекло, навесы, крепёж и уплотнитель</small><h1>Калькулятор стоимости витрины</h1></div><span class="sp"></span>
      <button class="btn grad noprint" data-a="add">＋ Добавить размер</button><button class="btn ghost noprint" data-a="print">🖨 Печать</button></div>
      <div class="htot"></div>
      <div class="vgrid noprint"><section class="hcard"><h3>Размеры витрин</h3>${st.l.map((r, i) => `<div class="hform vrow" data-i="${i}">${inp('h', 'Высота', 'мм', r.h)}${inp('w', 'Ширина', 'мм', r.w)}${inp('q', 'Кол-во', 'шт.', r.q)}<button data-a="rm" title="Удалить размер" aria-label="Удалить размер"${st.l.length > 1 ? '' : ' disabled'}>✕</button></div>`).join('')}</section>
      <section class="hcard"><h3>Цены</h3><div class="hform vpr">${PRICES.map(([k, t, u]) => inp(k, t, u, p[k])).join('')}${inp('k', 'Коэффициент наценки', '×', p.k)}</div><div class="hbtn"><button data-a="def">Цены по умолчанию</button></div></section></div>
      <section class="hcard vres"><h3>Расчёт</h3><div class="vout"></div></section>
      <p class="muted">Навесы: 1 на каждые 500 мм высоты + 1 дополнительный. Размеры и цены сохраняются на этом устройстве.</p></div>`;
    calc();
  };
  root.oninput = e => {
    const k = e.target.dataset.k, r = e.target.closest('.vrow'); if (!k) return;
    (r ? st.l[+r.dataset.i] : p)[k] = e.target.value; save(); calc();
  };
  root.onclick = e => {
    const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'print') return print();
    if (a === 'add') st.l.push({ h: '', w: '', q: 1 });
    if (a === 'rm') st.l.splice(+b.closest('.vrow').dataset.i, 1);
    if (a === 'def') { for (const x of PRICES) p[x[0]] = x[3]; p.k = '1,5'; }
    save(); draw(); if (a === 'add') root.querySelector('.vrow:last-child input').focus();
  };
  draw();
}
