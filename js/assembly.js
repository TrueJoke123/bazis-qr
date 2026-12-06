// Схема сборки: обложка + лист на каждый блок (3D-вид с позициями + таблицы деталей по материалам)
// + общая фурнитура + расход материалов. Печать → PDF. Штамп по ГОСТ, названия блоков красным.
import { edgesOf, fmt, esc } from './model.js';

const rmm = v => String(Math.round(v || 0));
function polyArea(pts) { let s = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(s / 2); }
function partArea(p) { return (p.outer && p.outer.length > 2 ? polyArea(p.outer) : (p.L || 0) * (p.W || 0)) / 1e6; }

// Кромка детали кратко: сколько сторон и материал (для колонки «Инфо»).
function edgeInfo(p) {
  const e = edgesOf(p);
  if (!e.length) return '';
  const mats = [...new Set(e.map(x => x.mat))].join(', ');
  return 'кромка ' + e.length + ' ст.' + (mats ? ' · ' + mats : '');
}

// Группировка одинаковых деталей блока по материалам.
function blockGroups(model, b) {
  const byMat = new Map();
  for (const p of model.own) {
    if (p.block !== b) continue;
    if (!byMat.has(p.mat)) byMat.set(p.mat, new Map());
    const key = [p.name, rmm(p.L), rmm(p.W), rmm(p.t)].join('|');
    const g = byMat.get(p.mat);
    const r = g.get(key) || { p, ns: [], q: 0 };
    r.ns.push(p.n); r.q++; g.set(key, r);
  }
  return byMat;
}

function fmtDate(d) {
  const x = d ? new Date(d) : new Date();
  return isNaN(x) ? String(d) : x.toLocaleDateString('ru-RU');
}
function stamp(n, total, title, model, author) {
  const date = fmtDate(model.date);
  return `<div class="st gost">
    <div class="st-l"><div class="st-big">Схема сборки</div><div class="st-ttl">${esc(title)}</div></div>
    <div class="st-r">
      <div><i>Изделие</i>${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''}</div>
      <div><i>Разраб.</i>${esc(author || 'PROFI3D')}</div>
      <div class="st-rr"><span><i>Дата</i>${esc(date)}</span><span><i>Лист</i>${n} / ${total}</span></div>
    </div></div>`;
}

// Деталь помещения (стена, пол, потолок) — не мебель, в схему сборки не идёт.
const isRoom = p => /^\s*(стена|помещ|потолок)/i.test(p.mat || '') || /^\s*пол(\s|$)/i.test(p.mat || '')
  || /помещ|комнат/i.test((p.name || '') + ' ' + (p.path || ''));

export function renderAssembly(root, model, viewer, meta = {}) {
  const author = meta.author || 'PROFI3D';
  const blocks = (model.blocks || []).filter(b => b && b !== '—'
    && !(model.own || []).filter(p => p.block === b).every(isRoom));
  const loose = (model.own || []).some(p => p.block === '—');
  const sheetBlocks = blocks.concat(loose ? ['—'] : []);
  const total = 1 + sheetBlocks.length + 2;  // обложка + блоки + фурнитура + материалы

  // Снимки из 3D-просмотрщика (вид спереди по блокам, фасады спрятаны).
  let cover = null, shots = [];
  try {
    if (viewer && viewer.shotBlocks) {
      cover = viewer.shotModel ? viewer.shotModel('iso') : null;
      shots = viewer.shotBlocks(sheetBlocks);
    }
  } catch (e) { console.warn('assembly shots', e); }
  const shotOf = b => shots.find(s => s.block === b);

  let page = 0;
  const out = [`<div class="dochead noprint"><h1>Схема сборки</h1>
    <span class="muted">${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · ${sheetBlocks.length} блок(ов)</span>
    <button class="primary" id="asmPrint">🖨 Печать в PDF</button></div>
    <p class="muted noprint">Каждый блок — на отдельном листе: вид спереди (фасады скрыты, видно наполнение), номера позиций, таблицы деталей по материалам. При печати выберите «Альбомная», поля минимальные.</p>
    <div class="asm">`];

  // --- Обложка
  page++;
  out.push(`<section class="sheet cover gost">
    <div class="cv-top"><div class="cv-h">Схема сборки</div>
      <div class="cv-name">${esc(model.name)}</div>
      ${model.order ? `<div class="cv-ord">${esc(model.order)}</div>` : ''}</div>
    ${cover && cover.url ? `<img class="cv-img" src="${cover.url}" alt="общий вид">` : '<div class="cv-img ph">Нет 3D-вида</div>'}
    <div class="cv-list"><b>Состав:</b> ${sheetBlocks.map(b => `<span class="blk">${esc(b === '—' ? 'Детали вне блоков' : b)}</span>`).join(' ')}</div>
    ${stamp(page, total, 'Общий вид', model, author)}
  </section>`);

  // --- Лист на каждый блок
  for (const b of sheetBlocks) {
    page++;
    const label = b === '—' ? 'Детали вне блоков' : b;
    const sh = shotOf(b);
    const groups = blockGroups(model, b);
    let view;
    if (sh && sh.url) {
      const marks = (sh.marks || []).map(m => `<b class="mk" style="left:${m.x.toFixed(1)}%;top:${m.y.toFixed(1)}%">${m.n}</b>`).join('');
      view = `<div class="sh-view">
        <img src="${sh.url}" alt="${esc(label)}">
        <div class="mk-wrap">${marks}</div>
        <div class="dim dim-b">${rmm(sh.w)}</div>
        <div class="dim dim-l"><span>${rmm(sh.h)}</span></div>
        <div class="dim dim-d">глубина ${rmm(sh.d)}</div>
      </div>`;
    } else view = `<div class="sh-view ph">Нет вида для «${esc(label)}»</div>`;

    let tables = '';
    for (const [mat, g] of groups) {
      const t = [...g.values()][0] ? [...g.values()][0].p.t : '';
      const tShow = t && !(mat || '').includes(String(Math.round(t))) ? ' · ' + fmt(t) + ' мм' : '';
      tables += `<div class="mat">Материал: <b>${esc(mat)}</b>${tShow}</div>
        <table class="tbl asm-tbl"><thead><tr><th>№</th><th>Обозн.</th><th>Наименование</th><th>Кол.</th><th>Размер, мм</th><th>Инфо</th></tr></thead><tbody>`;
      let i = 0;
      for (const r of g.values()) {
        i++;
        tables += `<tr><td>${i}</td><td class="pz">${r.ns.join(', ')}</td><td>${esc(r.p.name || r.p.label)}</td><td>${r.q}</td><td>${rmm(r.p.L)} × ${rmm(r.p.W)}</td><td class="muted">${esc(edgeInfo(r.p))}</td></tr>`;
      }
      tables += '</tbody></table>';
    }
    if (!tables) tables = '<p class="muted">В этом блоке нет своих деталей.</p>';

    out.push(`<section class="sheet gost">
      <h2 class="sh-h"><span class="blk">${esc(label)}</span><small>${esc(model.name)}</small></h2>
      ${view}
      <div class="sh-tables">${tables}</div>
      ${stamp(page, total, label, model, author)}
    </section>`);
  }

  // --- Фурнитура и комплектующие (вся модель)
  page++;
  const furn = new Map();
  for (const f of model.furn || []) furn.set(f.name, (furn.get(f.name) || 0) + 1);
  for (const f of model.fasteners || []) if (!f.buy) furn.set(f.name, (furn.get(f.name) || 0) + 1);
  const furnRows = [...furn].filter(([k]) => k).sort((a, b) => a[0].localeCompare(b[0], 'ru'));
  out.push(`<section class="sheet gost">
    <h2 class="sh-h"><span>Фурнитура и комплектующие</span><small>вся модель</small></h2>
    <table class="tbl asm-tbl"><thead><tr><th>№</th><th>Наименование</th><th>Кол.</th></tr></thead><tbody>
    ${furnRows.map(([k, v], i) => `<tr><td>${i + 1}</td><td>${esc(k)}</td><td>${v}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Нет данных.</td></tr>'}
    </tbody></table>
    ${stamp(page, total, 'Фурнитура', model, author)}
  </section>`);

  // --- Расход материалов
  page++;
  const matSum = new Map();
  for (const p of model.own) {
    const g = matSum.get(p.mat) || { mat: p.mat, t: p.t, q: 0, area: 0 };
    g.q++; g.area += partArea(p); matSum.set(p.mat, g);
  }
  const matRows = [...matSum.values()].sort((a, b) => b.area - a.area);
  const totArea = matRows.reduce((s, g) => s + g.area, 0), totQ = matRows.reduce((s, g) => s + g.q, 0);
  out.push(`<section class="sheet gost">
    <h2 class="sh-h"><span>Расход материалов</span></h2>
    <table class="tbl asm-tbl"><thead><tr><th>№</th><th>Материал</th><th>Толщ., мм</th><th>Кол., шт</th><th>Площадь, м²</th></tr></thead><tbody>
    ${matRows.map((g, i) => `<tr><td>${i + 1}</td><td>${esc(g.mat)}</td><td>${fmt(g.t)}</td><td>${g.q}</td><td>${fmt(g.area)}</td></tr>`).join('')}
    <tr class="tot"><td></td><td><b>Итого</b></td><td></td><td><b>${totQ}</b></td><td><b>${fmt(totArea)}</b></td></tr>
    </tbody></table>
    ${stamp(page, total, 'Расход материалов', model, author)}
  </section>`);

  out.push('</div>');
  root.innerHTML = out.join('');
  const pr = root.querySelector('#asmPrint');
  if (pr) pr.onclick = () => {
    const st = document.createElement('style');
    st.textContent = '@page { size: A4 landscape; margin: 8mm; }';
    document.head.appendChild(st);
    try { print(); } finally { st.remove(); }
  };
}
