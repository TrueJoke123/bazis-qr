// Листы сборочного с масштабом чертежа и таблиц: раскладка таблиц по колонкам и лист детали.
// Отдельно от sheets.js: тот входит в общие правила агента (rulesver.js), «Деталировка» и бланки печатаются по нему.
import { fmtL, esc, polyArea } from './model.js';
import { drawingSVG, edgeLegend, holeTable, isCurved, contourTable, cutoutTable } from './drawing.js';
import { qrSvg, glueText, logoHtml } from './sheets.js';

const f3 = v => (v || 0).toLocaleString('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const mm1 = v => String(Math.round((v || 0) * 10) / 10).replace('.', ',');
const areaOf = p => (p.outer && p.outer.length > 2 ? Math.abs(polyArea(p.outer)) : (p.L || 0) * (p.W || 0)) / 1e6;
const title1 = p => String(p.name || p.label || '').split(/\r?\n/)[0].trim();
const today = () => new Date().toLocaleDateString('ru-RU');

const headHtml = (n, total, title, sub, meta, qr, cap) => `
  <div class="sc-head">${logoHtml(meta.logo)}<h1>${esc(title)}</h1><div class="sc-meta">лист ${n} из ${total} · ${meta.date || today()}<br>${esc(meta.doc || 'Деталировка')}</div>
    ${qr ? `<div class="sc-qr" title="${esc(qr)}">${qrSvg(qr)}<small>${esc(cap)}</small></div>` : ''}</div>
  <div class="sc-sub">${sub}</div>`;

// Раскладка таблиц по колонкам: высота строк измеряется в скрытом листе, остаток переходит в следующую колонку.
const COL = 105, FULL = 146;
let ruler = null;
function measure(html, col = COL, z = 1) {
  if (!ruler) { ruler = document.createElement('div'); ruler.className = 'sheet sc-sheet sc-ruler'; document.body.appendChild(ruler); }
  ruler.innerHTML = z === 1 ? `<div class="sc-tabs" style="width:${col}mm">${html}</div>` : `<div style="width:${col}mm"><div class="sc-tabs" style="zoom:${z}">${html}</div></div>`;
  const wrap = ruler.firstElementChild, box = z === 1 ? wrap : wrap.firstElementChild, px = wrap.getBoundingClientRect().width / col || 3.78;
  const res = [];
  const h = el => el.getBoundingClientRect().height / px;
  for (const el of box.children) {
    if (el.tagName === 'TABLE') {
      res.push({ cls: el.className, thead: el.tHead ? el.tHead.outerHTML : '', hh: el.tHead ? h(el.tHead) : 0,
        rows: [...(el.tBodies[0] ? el.tBodies[0].rows : [])].map(r => [r.outerHTML, h(r)]) });
    } else res.push({ html: el.outerHTML, hh: h(el) + 2.2, title: /^H\d$/.test(el.tagName) });
  }
  ruler.innerHTML = '';
  return res;
}
// o: col — ширина колонки, мм (число или номер колонки → ширина), full — её высота, z — масштаб таблиц
export function flow(html, o = {}) {
  const full = o.full || FULL, z = o.z || 1, col = o.col || COL;
  const cols = []; let cur = [], left = full;
  const next = () => { cols.push(cur.join('')); cur = []; left = full; };
  const bl = measure(html, col, z); let head = '';
  bl.forEach((b, i) => {
    if (!b.rows) {
      const nx = bl[i + 1], need = b.hh + (b.title && nx && nx.rows ? nx.hh + (nx.rows[0] ? nx.rows[0][1] : 0) + 4 : 0);
      if (need > left && cur.length) next();
      cur.push(b.html); left -= b.hh; head = b.title ? b.html : ''; return;
    }
    let rows = [], open = () => { left -= b.hh + 1; };
    const close = () => { if (rows.length) cur.push(`<table class="${b.cls}">${b.thead}<tbody>${rows.join('')}</tbody></table>`); rows = []; };
    if (b.rows.length && left < b.hh + b.rows[0][1] + 1 && cur.length) { next(); }
    open();
    for (const [r, hh] of b.rows) {
      if (hh > left && (rows.length || cur.length)) {
        close(); next();
        if (head) { cur.push(head.replace(/(?: \(продолжение\))?<\/h(\d)>$/, ' (продолжение)</h$1>')); left -= 7 * z; }
        open();
      }
      rows.push(r); left -= hh;
    }
    close();
  });
  if (cur.length) next();
  return cols;
}

// Все данные о детали таблицами.
function partInfo(p, qty, nums, glue, asm) {
  const row = (k, v) => v ? `<tr><td>${k}</td><td>${v}</td></tr>` : '';
  const g = p.gab, size = `${fmtL(p.L)} × ${fmtL(p.W)} × ${fmtL(p.t)}`;
  const b = p.bend, vm = p.outer && p.outer.length > 2;
  const lg = edgeLegend(p);
  const tbl = h => h.replace(/class="tbl/g, 'class="sct pd').replace(/<table>/g, '<table class="sct pd">');
  const cut = cutoutTable(p, false, !asm) || '';
  return `<table class="sct pd kv"><tbody>
    ${row('Позиция', nums.map(n => '№' + n).join(', '))}${row('Количество', qty + ' шт.')}
    ${row('Блок', p.block && p.block !== '—' ? esc(p.block) : '')}${row('Материал', esc(p.mat || ''))}
    ${row(b ? 'Развёртка' : 'Размер', size)}
    ${b ? row('Радиус гиба', `наружный R${fmtL(b.R)}, внутренний R${fmtL(b.q)}, угол ${mm1(b.ang * 2 * 180 / Math.PI)}°`) : ''}
    ${b && g ? row('Габарит после гиба', [0, 1, 2].map(i => fmtL(Math.abs(g[i + 3] - g[i]))).join(' × ')) : ''}
    ${row('Площадь', vm || p.L ? f3(areaOf(p)) + ' м²' : '')}
    ${row('Пазы', (p.cuts || []).map(esc).join('; '))}
    ${row('Склейка', glue ? esc(glueText(glue)) : '')}
    </tbody></table>
    ${lg.length ? `<h3>Кромка</h3><table class="sct pd"><thead><tr><th>Обозн.</th><th>Материал</th><th>Длина</th></tr></thead><tbody>${lg.map(m =>
      `<tr><td><span class="pd-e" style="background:${m.color}"></span>${esc(m.sign || '')}</td><td>${esc(m.mat || '')}${m.t ? ' · ' + mm1(m.t) + ' мм' : ''}</td><td>${fmtL(m.len)}</td></tr>`).join('')}</tbody></table>` : ''}
    ${isCurved(p) ? (asm ? tbl(cut) : `<h3>Контур</h3>${tbl(contourTable(p))}${tbl(cut)}`) : ''}
    <h3>Отверстия${p.holes.length ? ' · ' + p.holes.length : ''}</h3>${tbl(holeTable(p))}
    <p class="pd-n">X, Y — от левого нижнего угла чертежа. Сплошные отверстия — на видимой пласти, пунктир — на обратной, жёлтые — в торец.</p>`;
}

// Листы одной детали: массив функций (номер листа, всего) → html. meta: { doc, date, logo, qr, parts, glue, partUrl }.
export function partSheets(p, meta) {
  const parts = meta.parts || [p], nums = parts.map(x => meta.num ? meta.num(x) : x.n).filter((n, i, a) => n != null && a.indexOf(n) === i), glue = meta.glue;
  const name = `${nums.length ? '№' : ''}${nums.length > 3 ? nums.slice(0, 3).join(', ') + '…' : nums.join(', ')} ${title1(p)}`.trim();
  const sub = `${esc(p.mat || '')} · ${fmtL(p.L)} × ${fmtL(p.W)} × ${fmtL(p.t)} · ${parts.length} шт.${p.block && p.block !== '—' ? ' · ' + esc(p.block) : ''}${p.bend ? ' · на чертеже развёртка' : ''}`;
  const tz = meta.tz || 1, dz = meta.dz || 1, fr = meta.fr || null, solo = fr ? fr.w > 200 : dz > 1.25, dw = fr ? Math.round(fr.w) : Math.round(155 * (dz > 1 ? dz : 1));   // масштаб таблиц и чертежа (сборочный)
  const cols = flow(partInfo(p, parts.length, nums, glue, meta.doc === 'Сборочный чертёж'), tz === 1 && dz === 1 && !fr ? {} : { z: tz, col: solo ? 128 : 260 - dw }), Z = h => tz === 1 ? h || '' : `<div style="zoom:${tz}">${h || ''}</div>`;
  const qr = meta.qr !== false && meta.partUrl ? meta.partUrl(p) : '';
  const sheet = (body, cls, more, st = '') => (n, total) => `<section class="sheet sc-sheet">${headHtml(n, total, name + (more ? ' (продолжение)' : ''), sub, meta, more ? '' : qr, 'Деталь в 3D')}
    <div class="sc-body ${cls}"${st}>${body}</div><div class="sc-foot">${n} / ${total}</div></section>`;
  const draw = fr ? `<div class="pd-draw dz" style="width:${fr.w.toFixed(1)}mm;height:${fr.h.toFixed(1)}mm;min-height:0;margin:0 auto;--dw:${((fr.w - 5) * dz).toFixed(1)}mm;--dh:${((fr.h - 5) * dz).toFixed(1)}mm">${drawingSVG(p)}</div>` : dz === 1 ? `<div class="pd-draw">${drawingSVG(p)}</div>` : `<div class="pd-draw dz" style="--dw:${(151 * dz).toFixed(1)}mm;--dh:${(132 * dz).toFixed(1)}mm">${drawingSVG(p)}</div>`;
  // крупный чертёж занимает место таблиц, очень крупный — весь лист, таблицы переходят на следующий
  const out = [solo ? sheet(draw, 'part', false, ' style="grid-template-columns:1fr"') : sheet(`${draw}<div class="sc-tabs">${Z(cols[0])}</div>`, 'part', false, fr || dz > 1 ? ` style="grid-template-columns:${dw}mm ${260 - dw}mm"` : '')];
  for (let i = solo ? 0 : 1; i < cols.length; i += 2) out.push(sheet(`<div class="sc-tabs">${Z(cols[i])}</div><div class="sc-tabs">${Z(cols[i + 1])}</div>`, 'cols2', true));
  return out;
}
