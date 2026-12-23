// Листы A4 в стиле сборочного чертежа: полный лист детали (чертёж, паспорт, контур, радиусы, отверстия),
// вкладка «Деталировка» и бланки стекла и зеркал. Листы деталей использует и сам сборочный чертёж (assembly.js).
import { edgesOf, fmtL, esc, toGlobal, polyArea, hierPos, cmpPos } from './model.js';
import { initAnnotations } from './annotate.js';
import { initSheetZoom } from './sheetzoom.js';
import { initSheetNav } from './sheetnav.js';
import { drawingSVG, edgeLegend, holeTable, isCurved, contourTable, cutoutTable, cutoutsOf } from './drawing.js';

const f2 = v => (v || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f3 = v => (v || 0).toLocaleString('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const mm1 = v => String(Math.round((v || 0) * 10) / 10).replace('.', ',');
const areaOf = p => (p.outer && p.outer.length > 2 ? Math.abs(polyArea(p.outer)) : (p.L || 0) * (p.W || 0)) / 1e6;
const num = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const title1 = p => String(p.name || p.label || '').split(/\r?\n/)[0].trim();
const today = () => new Date().toLocaleDateString('ru-RU');

// Деталь помещения (стена, пол, потолок) — не мебель.
// Первый сегмент пути — имя проекта («Гардероб П образный.Комната №-4»): его не учитываем, иначе весь шкаф — «комната».
export const isRoom = p => /^\s*(стена|помещ|потолок)/i.test(p.mat || '') || /^\s*пол(\s|$)/i.test(p.mat || '')
  || /помещ|комнат/i.test((p.name || '') + ' ' + (p.path || '').split(' / ').slice(1).join(' / '))
  || /(^|[\s/·])стена([\s/·]|$)/i.test((p.name || '') + ' ' + (p.path || '').split(' / ').slice(1).join(' / '));

/* global qrcode */
export function qrSvg(text) {
  if (!text || typeof qrcode === 'undefined') return '';
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-1 -1 ${n + 2} ${n + 2}" shape-rendering="crispEdges"><rect x="-1" y="-1" width="${n + 2}" height="${n + 2}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// ------------------------------------------------------------ склейка
// Склеенные детали одного блока: пласти соприкасаются и контуры совпадают. Map: деталь → { parts (по порядку), total }.
export function glueOf(model) {
  const list = model.own.filter(p => p.k === 'p' && p.m && p.bb && isFinite(p.bb.x0) && p.t > 0 && !p.bend && !isRoom(p));
  const up = new Map(list.map(p => [p, p])), root = p => { while (up.get(p) !== p) p = up.get(p); return p; };
  const box = (a, b) => {                       // габарит детали b в осях детали a
    const m = a.m, r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], z0 = b.z0 || 0, z1 = z0 + (b.ed || b.t);
    for (const x of [b.bb.x0, b.bb.x1]) for (const y of [b.bb.y0, b.bb.y1]) for (const z of [z0, z1]) {
      const g = toGlobal(b.m, x, y, z), d = [g[0] - m[0], g[1] - m[1], g[2] - m[2]];
      for (let k = 0; k < 3; k++) { const v = d[0] * m[3 + k * 3] + d[1] * m[4 + k * 3] + d[2] * m[5 + k * 3]; r[k] = Math.min(r[k], v); r[k + 3] = Math.max(r[k + 3], v); }
    }
    return r;
  };
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if ((a.block || '') !== (b.block || '')) continue;
    if (Math.abs(a.m[9] * b.m[9] + a.m[10] * b.m[10] + a.m[11] * b.m[11]) < 0.9999) continue;
    const sa = areaOf(a), sb = areaOf(b); if (!sa || !sb || Math.min(sa, sb) < 0.9 * Math.max(sa, sb)) continue;
    const r = box(a, b), z0 = a.z0 || 0, z1 = z0 + (a.ed || a.t);
    if (Math.abs(r[2] - z1) > 0.6 && Math.abs(r[5] - z0) > 0.6) continue;
    // пласти лежат одна на другой: площади и общая часть ≥ 90% большей детали (допускаем небольшой свес)
    const w = Math.min(r[3], a.bb.x1) - Math.max(r[0], a.bb.x0), h = Math.min(r[4], a.bb.y1) - Math.max(r[1], a.bb.y0);
    const A = (a.bb.x1 - a.bb.x0) * (a.bb.y1 - a.bb.y0), B = (r[3] - r[0]) * (r[4] - r[1]);
    if (w <= 0 || h <= 0 || w * h < 0.9 * Math.max(A, B)) continue;
    up.set(root(b), root(a));
  }
  const sets = new Map(); for (const p of list) { const r = root(p); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(p); }
  const res = new Map();
  for (const s of sets.values()) {
    if (s.length < 2) continue;
    const r0 = s[0], at = p => box(r0, p)[2], top = p => box(r0, p)[5];
    s.sort((x, y) => at(x) - at(y));
    // толщина склеенной детали — по пакету слоёв (не сумма, если слои лежат рядом)
    const st = Math.max(...s.map(top)) - Math.min(...s.map(at)), sum = s.reduce((k, p) => k + p.t, 0);
    const g = { parts: s, total: Math.abs(st - sum) < 1 ? sum : st };
    for (const p of s) res.set(p, g);
  }
  return res;
}
export const glueText = g => `склеенная деталь из ${g.parts.length} дет.: ${g.parts.map(p => mm1(p.t)).join(' + ')} = ${mm1(g.total)} мм (поз. ${g.parts.map(p => p.n).join(' + ')})`;

// Одинаковые детали (материал, размеры, контур, кромка, отверстия, пазы) — одной записью с количеством.
const keyOf = p => [p.mat, p.t, p.L, p.W, JSON.stringify(p.c || p.outer || ''), edgesOf(p).map(e => [e.side, e.mat, Math.round(e.len)]).join(';'),
  holeTable(p), (p.cuts || []).join(';'), p.bend ? p.bend.R + '/' + p.bend.ang : ''].join('|');
export function groupSame(list) {
  const m = new Map();
  for (const p of list) { const k = keyOf(p); if (!m.has(k)) m.set(k, { key: k, p, parts: [] }); m.get(k).parts.push(p); }
  return [...m.values()];
}

// ------------------------------------------------------------ логотип на листах
// Базовый знак KONTUR (три ромба + надпись) — на чертежах, если мастер не загрузил свой логотип.
// Векторный: печатается чётко и попадает в DXF.
export function baseLogo() {
  const rh = (cy, c) => `<path d="M6 ${cy}L40 ${cy + 15}L74 ${cy}L40 ${cy - 15}Z" fill="none" stroke="${c}" stroke-width="5" stroke-linejoin="round"/>`;
  return `<svg class="sc-logo sc-blogo" viewBox="0 0 250 80" aria-label="KONTUR">${rh(58, '#e8399f')}${rh(40, '#7c4ddb')}${rh(22, '#0aa6c2')}`
    + `<text x="86" y="53" font-size="38" letter-spacing="3" fill="#111" font-style="normal" font-family="'GOST A', 'Arial Narrow', Arial, sans-serif">KONTUR</text></svg>`;
}
// logo: data:-картинка мастера, 'base' — базовый знак, пусто — без логотипа.
export const logoHtml = logo => !logo ? '' : logo === 'base' ? baseLogo() : `<img class="sc-logo" src="${esc(logo)}" alt="">`;

// ------------------------------------------------------------ лист детали
// Логотип — слева в одну линию с заголовком и QR-кодом.
const headHtml = (n, total, title, sub, meta, qr, cap) => `
  <div class="sc-head">${logoHtml(meta.logo)}<h1>${esc(title)}</h1><div class="sc-meta">лист ${n} из ${total} · ${meta.date || today()}<br>${esc(meta.doc || 'Деталировка')}</div>
    ${qr ? `<div class="sc-qr" title="${esc(qr)}">${qrSvg(qr)}<small>${esc(cap)}</small></div>` : ''}</div>
  <div class="sc-sub">${sub}</div>`;

// Раскладка таблиц по колонкам: высота строк измеряется в скрытом листе, остаток переходит в следующую колонку.
const COL = 105, FULL = 146;
let ruler = null;
function measure(html) {
  if (!ruler) { ruler = document.createElement('div'); ruler.className = 'sheet sc-sheet sc-ruler'; document.body.appendChild(ruler); }
  ruler.innerHTML = `<div class="sc-tabs" style="width:${COL}mm">${html}</div>`;
  const box = ruler.firstElementChild, px = box.getBoundingClientRect().width / COL || 3.78;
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
export function flow(html) {
  const cols = []; let cur = [], left = FULL;
  const next = () => { cols.push(cur.join('')); cur = []; left = FULL; };
  const bl = measure(html); let head = '';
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
        if (head) { cur.push(head.replace(/<\/h(\d)>$/, ' (продолжение)</h$1>')); left -= 7; }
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
  const cols = flow(partInfo(p, parts.length, nums, glue, meta.doc === 'Сборочный чертёж'));
  const qr = meta.qr !== false && meta.partUrl ? meta.partUrl(p) : '';
  const sheet = (body, cls, more) => (n, total) => `<section class="sheet sc-sheet">${headHtml(n, total, name + (more ? ' (продолжение)' : ''), sub, meta, more ? '' : qr, 'Деталь в 3D')}
    <div class="sc-body ${cls}">${body}</div><div class="sc-foot">${n} / ${total}</div></section>`;
  const out = [sheet(`<div class="pd-draw">${drawingSVG(p)}</div><div class="sc-tabs">${cols[0] || ''}</div>`, 'part')];
  for (let i = 1; i < cols.length; i += 2) out.push(sheet(`<div class="sc-tabs">${cols[i]}</div><div class="sc-tabs">${cols[i + 1] || ''}</div>`, 'cols2', true));
  return out;
}

// Печать одной открытой вкладки: A4 альбомная.
export function printSheets() {
  const st = document.createElement('style'); st.textContent = '@page { size: A4 landscape; margin: 7mm; }';
  document.head.appendChild(st); window.print(); setTimeout(() => st.remove(), 1000);
}

// ------------------------------------------------------------ вкладка «Деталировка»
const DET = { b: null, curv: false, view: 'table' };
function procText(p) {
  const r = [];
  const cuts = (p.cuts || []).filter(Boolean);
  if (cuts.length) r.push('пазы: ' + cuts.map(esc).join(', '));
  const co = cutoutsOf(p).length; if (co) r.push('вырезы: ' + co);
  const ho = (p.holes || []).length; if (ho) r.push('отв.: ' + ho);
  return r.join('; ') || '—';
}
// Шапка листа деталировки: логотип слева, договор, изделие, дата и QR на цифровую деталировку.
function detHead(model, meta) {
  const row = (k, v) => `<div><span>${k}</span><b>${v ? esc(v) : '—'}</b></div>`;
  return `<div class="det-head">${logoHtml(meta.logo || 'base')}
    <div class="dh-f">${row('Договор', model.order || '')}${row('Изделие', model.name || '')}${row('Дата', today())}</div>
    ${meta.detUrl ? `<div class="sc-qr" title="${esc(meta.detUrl)}">${qrSvg(meta.detUrl)}<small>Деталировка онлайн</small></div>` : ''}</div>`;
}
export function renderDetail(root, model, meta) {
  const own = model.own.filter(p => p.k === 'p' && !isRoom(p));
  // Номер детали — позиция из Базиса; если в модели позиций нет совсем — порядковый номер.
  const hasPos = own.some(p => hierPos(p)), posOf = p => (hasPos ? hierPos(p) || null : p.n), posAll = g => [...new Set(g.parts.map(posOf).filter(x => x != null && x !== ''))].sort(cmpPos);
  const blocks = [...new Set(own.map(p => p.block || '—'))];
  if (DET.id !== model.id) { DET.id = model.id; DET.b = null; DET.curv = false; DET.view = 'table'; }
  if (DET.b === null) DET.b = groupSame(own).length <= 150 || blocks.length < 2 ? '' : blocks[0];
  const list = groupSame(own.filter(p => (!DET.b || (p.block || '—') === DET.b) && (!DET.curv || isCurved(p) || p.bend)));

  const tabbar = `<div class="row noprint sh-set">
      <span class="seg2"><button data-p="vt"${DET.view === 'table' ? ' class="on" aria-pressed="true"' : ''}>Таблица</button><button data-p="vd"${DET.view === 'draw' ? ' class="on" aria-pressed="true"' : ''}>Чертежи</button></span>
      <label>Блок <select data-p="b"><option value="">Все блоки</option>${blocks.map(b => `<option value="${esc(b)}"${b === DET.b ? ' selected' : ''}>${esc(b === '—' ? 'Без блока' : b)}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" data-p="curv"${DET.curv ? ' checked' : ''}> Только криволинейные</label></div>`;

  let body;
  if (DET.view === 'table') {
    const chk = (meta.check && meta.check.get && meta.check.get()) || {};
    const rows = list.map((g, i) => {
      const p = g.p, d = hw(p), h = d[0], w = d[1], qn = g.parts.length;
      const ed = edgesOf(p);
      const em = [...new Set(ed.map(e => e.mat).filter(Boolean))].join(', ');
      const edge = ed.length ? `${ed.length} ст.${em ? ' · ' + esc(em) : ''}` : '—';
      const ns = g.parts.map(x => x.n);
      const have = ns.filter(n => chk[n]).length, all = qn > 0 && have === qn;
      return `<tr>
        <td style="text-align:center">${hasPos ? posAll(g).map(esc).join(', ') || '—' : i + 1}</td>
        <td>${esc(title1(p))}${qn > 1 && !hasPos ? ` <small class="muted">№${ns.join(', ')}</small>` : ''}</td>
        <td>${p.mat ? esc(p.mat) : '<span class="muted">—</span>'}</td>
        <td style="text-align:center;white-space:nowrap">${fmtL(h)} × ${fmtL(w)} × ${fmtL(p.t)}</td>
        <td style="text-align:center">${qn}</td>
        <td>${edge}</td>
        <td>${procText(p)}</td>
        <td style="text-align:center"><label class="chk" style="justify-content:center"><input type="checkbox" data-ns="${ns.join(',')}"${all ? ' checked' : ''}>${qn > 1 ? ` <small class="muted">${have}/${qn}</small>` : ''}</label></td>
      </tr>`;
    }).join('');
    body = `${detHead(model, meta)}<div class="det-wrap"><table class="tbl det-tbl"><thead><tr>
        <th>${hasPos ? 'Поз.' : '№'}</th><th>Наименование</th><th>Материал</th><th>Размеры, мм<br><small class="muted">В×Ш×Т</small></th><th>Кол-во</th><th>Кромка</th><th>Пазы / обработка</th><th>Наличие</th>
      </tr></thead><tbody>${rows || '<tr><td colspan="8" class="muted">Ничего не найдено.</td></tr>'}</tbody></table></div>`;
  } else {
    const glue = glueOf(model), sheets = [];
    for (const g of list) sheets.push(...partSheets(g.p, { ...meta, logo: meta.logo || 'base', doc: 'Деталировка', date: today(), parts: g.parts, glue: glue.get(g.p), num: posOf }));
    body = `<div class="sc sc-lazy">${sheets.map((f, i) => f(i + 1, sheets.length)).join('') || '<p class="muted">Ничего не найдено.</p>'}</div>`;
  }

  root.innerHTML = `<div class="dochead noprint"><h1>Деталировка</h1>
      <span class="muted">${esc(model.name || '')} · ${list.length} поз.</span>
      <button class="primary" data-p="print">🖨 ${DET.view === 'table' ? 'Печать таблицы' : 'Печать в PDF'}</button></div>
    ${tabbar}${body}`;
  const q = k => root.querySelector(`[data-p="${k}"]`);
  q('print').onclick = () => { if (DET.view === 'table') window.print(); else printSheets(); };
  q('b').onchange = e => { DET.b = e.target.value; renderDetail(root, model, meta); };
  q('curv').onchange = e => { DET.curv = e.target.checked; renderDetail(root, model, meta); };
  const vt = q('vt'), vd = q('vd');
  if (vt) vt.onclick = () => { DET.view = 'table'; renderDetail(root, model, meta); };
  if (vd) vd.onclick = () => { DET.view = 'draw'; renderDetail(root, model, meta); };
  if (meta.check && meta.check.toggle) root.querySelectorAll('input[data-ns]').forEach(cb => {
    cb.onchange = () => { meta.check.toggle(cb.dataset.ns.split(',').map(Number), cb.checked); renderDetail(root, model, meta); };
  });
}

// ------------------------------------------------------------ бланки стекла и зеркал
const KIND = {
  glass: { title: 'Бланк стекла', one: 'стекло', none: 'В модели нет стёкол. Строки можно добавить вручную.' },
  mirror: { title: 'Бланк зеркал', one: 'зеркало', none: 'В модели нет зеркал. Строки можно добавить вручную.' },
};
export function kindOf(model, p) {
  const i = (model.mats || {})[p.mat] || {}, n = p.mat || '';
  if (!p.outer || p.outer.length < 3) return '';
  // Полка телом выдавливания и стекло внутри фасада-изделия — тоже в бланк, но только по названию материала.
  // Акриловые короба покупных ящиков стекольщик не режет.
  if (p.buy || p.k !== 'p') return /акрил|орг\.?\s?стекл|плекс/i.test(n) ? '' : /зеркал/i.test(n) ? 'mirror' : /стекло|стёкла|стекла/i.test(n) ? 'glass' : '';
  if (/зеркал/i.test(n)) return 'mirror';
  if (/стекл/i.test(n)) return 'glass';
  if (i.mir >= 0.3 && !(i.tr > 0)) return 'mirror';
  return i.tr > 0 ? 'glass' : '';
}
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const COLS = [['pos', 'Поз.'], ['name', 'Наименование'], ['mat', 'Материал'], ['h', 'Высота, мм'], ['w', 'Ширина, мм'], ['t', 'Толщина, мм'], ['q', 'Кол.'],
  ['s', 'Площадь, м²'], ['edge', 'Обработка кромки'], ['holes', 'Отверстия и вырезы'], ['note', 'Примечание']];
const FIELDS = [['order', 'Заказ'], ['client', 'Заказчик'], ['phone', 'Телефон'], ['date', 'Дата'], ['due', 'Срок'], ['note', 'Комментарий']];

// Высота — сторона вдоль вертикали изделия; у лежащей детали — длинная.
function hw(p) {
  const x = p.dw, y = p.dh; if (!x || !y) return [p.L, p.W];
  if (p.m && Math.abs(p.m[7]) > 0.7) return [y, x];
  if (p.m && Math.abs(p.m[4]) > 0.7) return [x, y];
  return [Math.max(x, y), Math.min(x, y)];
}
function holesText(p) {
  const d = new Map(); for (const h of p.holes) d.set(h.dia, (d.get(h.dia) || 0) + 1);
  const r = [...d].map(([k, q]) => `Ø${mm1(k)}${q > 1 ? ' × ' + q : ''}`), c = cutoutsOf(p).length;
  if (c) r.push('вырезы: ' + c); if ((p.cuts || []).length) r.push('пазы: ' + p.cuts.length);
  return r.join('; ');
}

// ctx: { get() → все правки бланков, save(правки), date, logo, partUrl, editNote }
export function renderBlank(root, model, kind, ctx) {
  const K = KIND[kind], all = ctx.get() || {}, st = { f: {}, r: {}, del: [], add: [], ...(all[kind] || {}) };
  const groups = groupSame(model.parts.filter(p => kindOf(model, p) === kind && !isRoom(p)));
  const put = () => {
    const next = { ...(ctx.get() || {}) };
    const empty = !Object.keys(st.f).length && !Object.keys(st.r).length && !st.del.length && !st.add.length;
    if (empty) delete next[kind]; else next[kind] = st;
    ctx.save(next);
  };
  const rows = groups.map(g => {
    const p = g.p, [h, w] = hw(p), id = hash(g.key);
    return { id, g, d: { pos: g.parts.map(x => x.n != null ? '№' + x.n : '').filter(Boolean).join(', ') || (p.buy ? 'в изделии' : ''), name: title1(p), mat: p.mat || '', h: mm1(h), w: mm1(w), t: mm1(p.t), q: String(g.parts.length),
      edge: edgeLegend(p).map(e => e.mat).join('; '), holes: holesText(p), note: [isCurved(p) ? 'криволинейное, см. эскиз' : '', p.bend ? `гнутое R${mm1(p.bend.R)}` : ''].filter(Boolean).join('; ') },
      area: areaOf(p) };
  }).filter(r => !st.del.includes(r.id)).concat(st.add.map(a => ({ id: a, d: { q: '1' }, area: 0, own: true })));
  const val = (r, k) => (st.r[r.id] && st.r[r.id][k] !== undefined ? st.r[r.id][k] : r.d[k] || '');
  const changed = (r, k) => st.r[r.id] && st.r[r.id][k] !== undefined;
  const one = r => changed(r, 'h') || changed(r, 'w') || r.own ? num(val(r, 'h')) * num(val(r, 'w')) / 1e6 : r.area;
  const sum = () => rows.reduce((a, r) => { const q = num(val(r, 'q')); return [a[0] + q, a[1] + one(r) * q]; }, [0, 0]);
  const fd = { order: [model.name, model.order].filter(Boolean).join(' · '), date: today() };
  const fv = k => (st.f[k] !== undefined ? st.f[k] : fd[k] || '');
  const ed = 'contenteditable="plaintext-only" spellcheck="false"';

  // Криволинейные и гнутые — сразу за бланком, каждое полным листом со всеми размерами и отверстиями; прямые — эскизами по четыре на лист.
  const shown = rows.filter(r => r.g), plain = shown.filter(r => !isCurved(r.g.p) && !r.g.p.bend), full = shown.filter(r => !plain.includes(r));
  const m1 = { ...ctx, logo: ctx.logo || 'base', doc: K.title, date: fv('date') || today() }, sheets = [];
  // Шапка как в сборочном: логотип слева, название по центру, справа QR — модель с подсвеченными деталями бланка.
  const url = ctx.markUrl ? ctx.markUrl(kind) : '';
  const bHead = (n, total, title, sub) => `<div class="sc-head sc-asm"><div class="sc-l">${logoHtml(m1.logo)}</div><h1>${esc(title)}</h1><div class="sc-r"><div class="sc-meta">лист ${n} из ${total} · ${esc(m1.date)}<br>${K.title}</div>
    ${url ? `<div class="sc-qr" title="${esc(url)}">${qrSvg(url)}<small>${kind === 'glass' ? 'стекло' : 'зеркала'} в 3D</small></div>` : ''}</div></div><div class="sc-sub">${sub}</div>`;
  for (const r of full) sheets.push(...partSheets(r.g.p, { ...m1, parts: r.g.parts }));
  for (let i = 0; i < plain.length; i += 4) sheets.push((n, total) => `<section class="sheet sc-sheet">${bHead(n, total, 'Эскизы', esc(fv('order')))}
    <div class="sc-body sk4">${plain.slice(i, i + 4).map(r => `<div class="sk"><b>${esc(val(r, 'pos'))} · ${esc(val(r, 'name'))}</b>
      <small>${esc(val(r, 'h'))} × ${esc(val(r, 'w'))} × ${esc(val(r, 't'))} мм · ${esc(val(r, 'q'))} шт.</small>
      ${changed(r, 'h') || changed(r, 'w') ? '<small class="warn">Размер в бланке изменён вручную, на эскизе — размер из модели</small>' : ''}<div class="skd">${drawingSVG(r.g.p)}</div></div>`).join('')}</div>
    <div class="sc-foot">${n} / ${total}</div></section>`);
  const total = sheets.length + 1, s0 = sum();

  root.innerHTML = `<div class="blank-ann"><div class="dochead noprint"><h1>${K.title}</h1><span class="muted">${esc(model.name || '')} · ${rows.length} поз.</span>
      <button class="primary" data-p="print">🖨 Печать в PDF</button></div>
    <p class="muted noprint"><span>Данные взяты из модели. Нажмите на любую ячейку, чтобы изменить её.</span> <span>${esc(ctx.editNote || '')}</span></p>
    <div class="row noprint sh-set"><button data-p="add">+ Строка</button>${ctx.brand ? '<button data-p="brand">Сменить логотип</button>' : ''}<button data-p="reset"${all[kind] ? '' : ' hidden'}>Вернуть данные модели</button></div>
    <div class="sc"><section class="sheet sc-sheet sc-blank">${bHead(1, total, K.title, '')}
      <div class="bf">${FIELDS.map(([k, t]) => `<div class="bf-${k}"><span>${t}</span><b ${ed} data-f="${k}">${esc(fv(k))}</b></div>`).join('')}</div>
      <table class="sct bt"><thead><tr><th>№</th>${COLS.map(([k, t]) => `<th class="c-${k}">${t}</th>`).join('')}<th class="noprint"></th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr data-id="${esc(r.id)}"><td>${i + 1}</td>${COLS.map(([k]) => k === 's' ? `<td class="c-s">${f2(one(r) * num(val(r, 'q')))}</td>`
        : `<td class="c-${k}${changed(r, k) && !r.own ? ' mod' : ''}" ${ed} data-c="${k}">${esc(val(r, k))}</td>`).join('')}<td class="noprint"><button class="bx" title="Удалить строку" aria-label="Удалить строку">✕</button></td></tr>`).join('')}
      ${rows.length ? '' : `<tr class="noprint"><td colspan="13" class="bn">${K.none}</td></tr>`}</tbody>
      <tfoot><tr class="tot"><td colspan="7">Итого</td><td data-t="q">${mm1(s0[0])}</td><td data-t="s">${f2(s0[1])}</td><td colspan="4"></td></tr></tfoot></table>
      <div class="bs"><span>Заказ сдал</span><span>Заказ принял</span></div>
      <div class="sc-foot">1 / ${total}</div></section>${sheets.map((f, i) => f(i + 2, total)).join('')}</div></div>`;

  const again = () => renderBlank(root, model, kind, ctx), q = k => root.querySelector(`[data-p="${k}"]`);
  q('print').onclick = printSheets;
  if (ctx.brand) q('brand').onclick = ctx.brand;
  const wrap = root.firstElementChild, box = wrap.querySelector('.sc'), akey = `bqr-blank-ann:${kind}:${model.name || ''}`;
  try {
    initAnnotations(wrap, { get: () => { try { return JSON.parse(localStorage.getItem(akey)) || {}; } catch { return {}; } }, set: v => { try { localStorage.setItem(akey, JSON.stringify(v)); } catch { /* память браузера заполнена */ } } });
    initSheetZoom(wrap, box); initSheetNav(box);
  } catch (e) { console.warn('blank tools', e); }
  q('add').onclick = () => {
    const id = '+' + Date.now().toString(36); st.add = [...st.add, id]; put(); again();
    const c = root.querySelector(`tr[data-id="${id}"] [data-c="name"]`); if (c) c.focus();
  };
  // Сброс стирает правки — со вторым нажатием.
  q('reset').onclick = e => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Стереть все правки?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Вернуть данные модели'; } }, 4000); return; }
    const next = { ...(ctx.get() || {}) }; delete next[kind]; ctx.save(next); again();
  };
  const body = root.querySelector('.sc-blank');
  body.onclick = e => {
    const b = e.target.closest('.bx'); if (!b) return;
    const id = b.closest('tr').dataset.id;
    if (st.add.includes(id)) st.add = st.add.filter(x => x !== id); else st.del = [...st.del, id];
    if (st.r[id]) { st.r = { ...st.r }; delete st.r[id]; }
    put(); again();
  };
  body.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && e.target.isContentEditable) { e.preventDefault(); e.target.blur(); } };
  body.oninput = e => {
    const el = e.target, v = el.textContent.trim();
    q('reset').hidden = false;
    if (el.dataset.f) { const k = el.dataset.f; st.f = { ...st.f }; if (v === (fd[k] || '')) delete st.f[k]; else st.f[k] = v; return put(); }
    const tr = el.closest('tr'), r = tr && rows.find(x => x.id === tr.dataset.id), k = el.dataset.c; if (!r || !k) return;
    const c = { ...(st.r[r.id] || {}) }; if (v === (r.d[k] || '')) delete c[k]; else c[k] = v;
    st.r = { ...st.r }; if (Object.keys(c).length) st.r[r.id] = c; else delete st.r[r.id];
    el.classList.toggle('mod', changed(r, k) && !r.own);
    if ('hwq'.includes(k)) {
      tr.querySelector('.c-s').textContent = f2(one(r) * num(val(r, 'q')));
      const s = sum(); root.querySelector('[data-t="q"]').textContent = mm1(s[0]); root.querySelector('[data-t="s"]').textContent = f2(s[1]);
    }
    put();
  };
}
