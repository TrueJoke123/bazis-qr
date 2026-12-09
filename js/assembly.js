// Сборочный чертёж (как образец «…_сборочный_чертёж.pdf»): A4 альбомный, шрифт ГОСТ тип А.
// Лист 1 — общий вид: спецификация сборочных единиц, материалы, фурнитура и крепёж, кромка + изометрия
// с выносками на блоки и QR всей модели. Дальше — по листу на блок: спецификация деталей по материалам
// (кромка, габарит), фурнитура блока + изометрия с выносками на детали и QR на 3D-сборку этого блока.
import { edgesOf, fmt, fmtL, rL, esc } from './model.js';

const rmm = v => String(Math.round(v || 0));
const f1 = v => (Math.round((v || 0) * 10) / 10).toLocaleString('ru-RU');
const f2 = v => (v || 0).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f3 = v => (v || 0).toLocaleString('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const gab = (a, b, c) => `${f1(a)} x ${f1(b)} x ${f1(c)}`;
function polyArea(pts) { let s = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(s / 2); }
const partArea = p => (p.outer && p.outer.length > 2 ? polyArea(p.outer) : (p.L || 0) * (p.W || 0)) / 1e6;
const splitName = n => { const [t, a] = String(n || '').split(/\r\n?|\n/); return { title: (t || '').trim(), art: (a || '').trim() }; };
// Деталь помещения (стена, пол, потолок) — не мебель.
// Первый сегмент пути — имя проекта («Гардероб П образный.Комната №-4»): его не учитываем, иначе весь шкаф — «комната».
const isRoom = p => /^\s*(стена|помещ|потолок)/i.test(p.mat || '') || /^\s*пол(\s|$)/i.test(p.mat || '')
  || /помещ|комнат/i.test((p.name || '') + ' ' + (p.path || '').split(' / ').slice(1).join(' / '))
  || /(^|[\s/·])стена([\s/·]|$)/i.test((p.name || '') + ' ' + (p.path || '').split(' / ').slice(1).join(' / '));

// Кромка детали: «Д,Д,Ш» — длинные (вдоль длины) и короткие стороны.
function edgeCode(p) {
  const e = edgesOf(p); if (!e.length) return '';
  const longX = (p.bb ? (p.bb.x1 - p.bb.x0) >= (p.bb.y1 - p.bb.y0) : true);
  return e.map(x => {
    if (x.side === 'b' || x.side === 't') return longX ? 'Д' : 'Ш';
    if (x.side === 'l' || x.side === 'r') return longX ? 'Ш' : 'Д';
    return 'Ф';
  }).sort().join(',');
}
const edgeShort = m => { const t = String(m || '').match(/(\d+(?:[.,]\d+)?)\s*[x×х*]\s*(\d+(?:[.,]\d+)?)/i) || String(m || '').match(/(\d+)\s*\/\s*(\d+(?:[.,]\d+)?)/); return t ? `${t[2]}x${t[1]}`.replace('.', ',') : ''; };

/* global qrcode */
function qrSvg(text) {
  if (!text || typeof qrcode === 'undefined') return '';
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-1 -1 ${n + 2} ${n + 2}" shape-rendering="crispEdges"><rect x="-1" y="-1" width="${n + 2}" height="${n + 2}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// Выноски: номера по кругу вокруг изображения, линии к точкам деталей.
function callouts(shot, labelOf) {
  const R = shot.ratio || 0.95, H = 100 * R, cx = 50, cy = H / 2, rx = 46, ry = H / 2 - 3.5;
  const pts = (shot.marks || []).filter(m => m.x > -5 && m.x < 105 && m.y > -5 && m.y < 105)
    .map(m => ({ m, x: m.x, y: m.y * R })).map(o => ({ ...o, a: Math.atan2((o.y - cy) / ry, (o.x - cx) / rx) }));
  pts.sort((a, b) => a.a - b.a);
  const N = pts.length; if (!N) return '';
  const gap = Math.min(2 * Math.PI / N, 0.3);
  for (let it = 0; it < 60; it++) {                       // раздвигаем номера, чтобы не налезали
    for (let i = 0; i < N; i++) {
      const a = pts[i], b = pts[(i + 1) % N];
      let d = b.a - a.a; if (i === N - 1) d += 2 * Math.PI;
      if (d < gap) { const s = (gap - d) / 2; a.a -= s; b.a += s; }
    }
  }
  const r = Math.max(1.35, Math.min(2.3, 2.6 - N * 0.012)), fs = r * 0.95;
  let lines = '', balls = '';
  for (const o of pts) {
    const bx = cx + rx * Math.cos(o.a), by = cy + ry * Math.sin(o.a);
    lines += `<line x1="${bx.toFixed(2)}" y1="${by.toFixed(2)}" x2="${o.x.toFixed(2)}" y2="${o.y.toFixed(2)}"/><circle class="dot" cx="${o.x.toFixed(2)}" cy="${o.y.toFixed(2)}" r="0.35"/>`;
    balls += `<g><circle cx="${bx.toFixed(2)}" cy="${by.toFixed(2)}" r="${r.toFixed(2)}"/><text x="${bx.toFixed(2)}" y="${(by + fs * 0.36).toFixed(2)}" font-size="${fs.toFixed(2)}">${esc(labelOf(o.m))}</text></g>`;
  }
  return `<svg class="co" viewBox="0 0 100 ${H}" preserveAspectRatio="none">${lines}${balls}</svg>`;
}
function viewBox(shot, labelOf) {
  if (!shot || !shot.url) return '<div class="sc-view ph">Нет 3D-вида</div>';
  return `<div class="sc-view" style="aspect-ratio:${(1 / (shot.ratio || 0.95)).toFixed(4)}"><img src="${shot.url}" alt="">${callouts(shot, labelOf)}</div>`;
}

export function renderAssembly(root, model, viewer, meta = {}) {
  const own = (model.own || []).filter(p => !isRoom(p));
  const blocks = (model.blocks || []).filter(b => b && b !== '—' && own.some(p => p.block === b));
  if (own.some(p => !p.block || p.block === '—')) blocks.push('—');
  let total = 1;                                    // считается после разбивки блоков на листы
  const sheets = [];
  let cover = () => '', coverN = 1;
  const date = new Date().toLocaleDateString('ru-RU');
  const labelB = b => b === '—' ? 'Детали вне блоков' : b;

  // размеры блоков и всей модели (по деталям)
  const bbOf = list => {
    const ps = list.filter(p => p.wb); if (!ps.length) return null;
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of ps) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p.wb[k]); mx[k] = Math.max(mx[k], p.wb[k + 3]); }
    return [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
  };
  let shots = [];
  try { if (viewer && viewer.shotIso) shots = viewer.shotIso([''].concat(blocks)); } catch (e) { console.warn('assembly shots', e); }
  const shotOf = b => shots.find(s => s.block === b);
  const sizeOf = b => { const s = shotOf(b); if (s && s.size) return s.size; return bbOf(b ? own.filter(p => (p.block || '—') === b) : own) || [0, 0, 0]; };

  const head = (n, title, sub, qrUrl, qrCap) => `
    <div class="sc-head"><h1>${esc(title)}</h1><div class="sc-meta">лист ${n} из ${total} · ${date}<br>Сборочный чертёж</div>
      ${qrUrl ? `<div class="sc-qr" title="${esc(qrUrl)}">${qrSvg(qrUrl)}<small>${esc(qrCap)}</small></div>` : ''}</div>
    <div class="sc-sub">${sub}</div>`;
  const foot = n => `<div class="sc-foot">${n} / ${total}</div>`;

  const out = [`<div class="dochead noprint"><h1>Сборочный чертёж</h1>
    <span class="muted">${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · ${total} лист(ов)</span>
    <button class="primary" id="asmPrint">🖨 Печать в PDF</button></div>
    <p class="muted noprint">Лист 1 — общий вид и сводные таблицы, дальше — по листу на блок. QR на листе блока открывает 3D-сборку этого блока. Печать: «Альбомная», поля минимальные.</p>
    <div class="sc">`];

  // ---------------- Лист 1: общий вид
  {
    const ms = sizeOf('');
    const units = blocks.map((b, i) => { const s = sizeOf(b); return `<tr><td>${i + 1}</td><td>${esc(labelB(b))}</td><td>${gab(s[0], s[1], s[2]).replace(/,\d/g, '')}</td><td>1</td></tr>`; }).join('');
    const mats = new Map();
    for (const p of own) { const g = mats.get(p.mat) || { q: 0, a: 0 }; g.q++; g.a += partArea(p); mats.set(p.mat, g); }
    const matRows = [...mats].sort((a, b) => b[1].q - a[1].q).map(([m, g]) => `<tr><td>${esc(m)}</td><td>${g.q}</td><td>${f2(g.a)}</td></tr>`).join('');
    const furn = new Map();
    for (const f of model.furn || []) { const k = splitName(f.name).title; if (k) furn.set(k, (furn.get(k) || 0) + 1); }
    for (const f of model.fasteners || []) if (!f.buy) { const k = splitName(f.name).title; if (k) furn.set(k, (furn.get(k) || 0) + 1); }
    const furnRows = [...furn].sort((a, b) => b[1] - a[1]);
    const furnTot = furnRows.reduce((a, r) => a + r[1], 0);
    const edges = new Map();
    for (const p of own) for (const e of edgesOf(p)) { const k = (e.mat || 'Кромка') + (e.t ? '' : ''); const sh = edgeShort(e.mat); edges.set(k, { len: ((edges.get(k) || {}).len || 0) + e.len / 1000, sh }); }
    const edgeTot = [...edges.values()].reduce((a, e) => a + e.len, 0);
    const shot = shotOf('');
    const idx = new Map(blocks.map((b, i) => [b, i + 1]));
    const sub = `Название: ${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · Габарит (Ш x В x Г): ${gab(ms[0], ms[1], ms[2])} · Количество: 1`;
    const tA = `<h3>Спецификация сборочных единиц</h3>
        <table class="sct pt"><thead><tr><th>Поз.</th><th>Название</th><th>Ш x В x Г, мм</th><th>Кол.</th></tr></thead><tbody>${units}</tbody></table>
        <h3>Материалы</h3>
        <table class="sct"><thead><tr><th>Материал</th><th>Деталей</th><th>Площадь, м²</th></tr></thead><tbody>${matRows}</tbody></table>`;
    const tB = `${furnRows.length ? `<h3>Фурнитура и крепёж (всего ${furnTot} шт.)</h3>
        <table class="sct"><thead><tr><th>Название</th><th>Кол.</th></tr></thead><tbody>${furnRows.map(([k, q]) => `<tr><td>${esc(k)}</td><td>${q}</td></tr>`).join('')}</tbody></table>` : ''}
        ${edges.size ? `<h3>Кромка без свесов</h3>
        <table class="sct"><thead><tr><th>Кромка</th><th>Длина, м</th></tr></thead><tbody>${[...edges].map(([k, e]) => `<tr><td>${esc(k)}${e.sh ? ' · ' + e.sh + ' мм' : ''}</td><td>${f3(e.len)}</td></tr>`).join('')}
          <tr class="tot"><td>Итого</td><td>${f3(edgeTot)}</td></tr></tbody></table>` : ''}`;
    const view = viewBox(shot, m => idx.get(m.block) || '');
    // таблиц много — общий вид отдельным листом, сводная спецификация — на следующем (две колонки)
    const lines = blocks.length + mats.size + furnRows.length + edges.size + 14;
    if (lines <= 36) {
      cover = () => `<section class="sheet sc-sheet">${head(1, 'Общий вид: ' + model.name, sub, meta.url, '3D-модель')}
        <div class="sc-body"><div class="sc-tabs">${tA}${tB}</div>${view}</div>${foot(1)}</section>`;
    } else {
      coverN = 2;
      cover = () => `<section class="sheet sc-sheet">${head(1, 'Общий вид: ' + model.name, sub, meta.url, '3D-модель')}
        <div class="sc-body solo">${view}</div>${foot(1)}</section>
        <section class="sheet sc-sheet">${head(2, 'Общий вид: ' + model.name + ' — спецификация', sub, meta.url, '3D-модель')}
        <div class="sc-body cols2"><div class="sc-tabs">${tA}</div><div class="sc-tabs">${tB}</div></div>${foot(2)}</section>`;
    }
  }

  // ---------------- Листы блоков. Маленький блок — вид и спецификация на одном листе;
  // много деталей — два листа: 1) вид с выносками крупно, 2) спецификация (длинная — в две колонки).
  const PART_HEAD = '<thead><tr><th>Поз.</th><th>Название</th><th>Кромка</th><th>Габарит (Д x Ш x Т)</th><th>Кол.</th></tr></thead>';
  let n = coverN;
  blocks.forEach((b, bi) => {
    const parts = own.filter(p => (p.block || '—') === b).sort((x, y) => (x.n || 0) - (y.n || 0));
    const s = sizeOf(b);
    const byMat = new Map();
    for (const p of parts) { if (!byMat.has(p.mat)) byMat.set(p.mat, []); byMat.get(p.mat).push(p); }
    const rows = [];                                   // строки таблицы деталей (по одной — для разбивки на колонки)
    for (const [mat, list] of byMat) {
      const a = list.reduce((x, p) => x + partArea(p), 0);
      rows.push(`<tr class="grp"><td colspan="5">${esc(mat)} — всего: ${list.length} шт. (площадь ${f2(a)} м²)</td></tr>`);
      for (const p of list) rows.push(`<tr><td>${p.n ?? ''}</td><td>${esc(p.name || p.label || '')}</td><td>${edgeCode(p)}</td><td>${rL(p.L)} x ${rL(p.W)} x ${fmtL(p.t)}</td><td>1</td></tr>`);
      const em = [...new Set(list.flatMap(p => edgesOf(p).map(e => e.mat)).filter(Boolean))];
      if (em.length) rows.push(`<tr class="enote"><td colspan="5">${em.map(m => `${edgeShort(m) ? edgeShort(m) + ' — ' : ''}${esc(m)}`).join(' · ')}</td></tr>`);
    }
    // фурнитура и крепёж блока: покупные детали блока + крепёж по отверстиям его деталей (каждый экземпляр — раз)
    const fm = new Map(), seen = new Set();
    for (const p of (model.parts || []).filter(p => p.buy && (p.block || '—') === b)) { const k = p.name || ''; const o = fm.get(k) || { ...splitName(k), q: 0 }; o.q++; fm.set(k, o); }
    for (const p of parts) for (const h of p.holes || []) {
      if (!h.f || h.fi == null || seen.has(h.fi)) continue; seen.add(h.fi);
      const o = fm.get(h.f) || { ...splitName(h.f), q: 0 }; o.q++; fm.set(h.f, o);
    }
    const frows = [...fm.values()].sort((x, y) => y.q - x.q);
    const furnTbl = frows.length ? `<h3>Спецификация фурнитуры и комплектующих</h3>
        <table class="sct pt"><thead><tr><th>Артикул</th><th>Название</th><th>Кол.</th></tr></thead><tbody>${frows.map(o => `<tr><td>${esc(o.art)}</td><td>${esc(o.title)}</td><td>${o.q}</td></tr>`).join('')}</tbody></table>` : '';
    const label = labelB(b), sub = `Название: ${esc(label)} · Габарит (Ш x В x Г): ${gab(s[0], s[1], s[2])} · Количество: 1`;
    const qr = meta.build ? meta.build(b) : '', view = viewBox(shotOf(b), m => m.n ?? '');
    const lines = rows.length + (frows.length ? frows.length + 3 : 0) + 2;   // сколько строк займут таблицы
    if (lines <= 30) {
      n++;
      sheets.push(nn => `<section class="sheet sc-sheet">
        ${head(nn, `Блок ${bi + 1}: ${label}`, sub, qr, '3D-сборка блока')}
        <div class="sc-body"><div class="sc-tabs"><h3>Спецификация деталей</h3>
          <table class="sct pt">${PART_HEAD}<tbody>${rows.join('')}</tbody></table>${furnTbl}</div>${view}</div>
        ${foot(nn)}</section>`);
    } else {
      n += 2;
      sheets.push(nn => `<section class="sheet sc-sheet">
        ${head(nn, `Блок ${bi + 1}: ${label} — общий вид`, sub, qr, '3D-сборка блока')}
        <div class="sc-body solo">${view}</div>
        ${foot(nn)}</section>`);
      // спецификация: левая колонка — до ~40 строк деталей, остальное и фурнитура — справа
      const L = rows.length + (frows.length ? frows.length + 3 : 0), cut = L > 38 ? Math.min(rows.length, Math.ceil(L / 2)) : rows.length;
      const left = rows.slice(0, Math.min(cut, rows.length)), right = rows.slice(left.length);
      sheets.push(nn => `<section class="sheet sc-sheet">
        ${head(nn, `Блок ${bi + 1}: ${label} — спецификация`, sub, qr, '3D-сборка блока')}
        <div class="sc-body cols2"><div class="sc-tabs"><h3>Спецификация деталей</h3>
          <table class="sct pt">${PART_HEAD}<tbody>${left.join('')}</tbody></table></div>
          <div class="sc-tabs">${right.length ? `<h3>Спецификация деталей (продолжение)</h3><table class="sct pt">${PART_HEAD}<tbody>${right.join('')}</tbody></table>` : ''}${furnTbl}</div></div>
        ${foot(nn)}</section>`);
    }
  });
  total = n;
  out.push(cover());
  sheets.forEach((f, i) => out.push(f(i + coverN + 1)));

  out.push('</div>');
  root.innerHTML = out.join('');
  const pr = root.querySelector('#asmPrint');
  if (pr) pr.onclick = () => {
    const st = document.createElement('style');
    st.textContent = '@page { size: A4 landscape; margin: 7mm; }';
    document.head.appendChild(st);
    try { print(); } finally { st.remove(); }
  };
}
