// Вкладка «Раскрой» (п.4): раскладка деталей модели по листам материала.
// Детали — прямоугольниками по размеру из Базиса (длина × ширина; фигурные — по габариту),
// группы — по материалу и толщине. Алгоритм MaxRects (лучшее совпадение по короткой стороне),
// между деталями — ширина пропила, по краю листа — обрезка. Печать — A4 альбомная (можно сохранить в PDF).
import { esc, fmtL } from './model.js';
import { isRoom, logoHtml } from './sheets.js';

const DEF = { L: 2800, W: 2070, kerf: 4, trim: 10, rot: true, off: [], size: {}, mrot: {} };
const load = () => { let c; try { c = { ...DEF, ...(JSON.parse(localStorage.getItem('bqr-cut')) || {}) }; } catch { c = { ...DEF }; } c.mrot = { ...(c.mrot || {}) }; c.size = { ...(c.size || {}) }; c.off = [...(c.off || [])]; return c; };
const save = c => { try { localStorage.setItem('bqr-cut', JSON.stringify(c)); } catch { /* приватный режим */ } };
const num = (v, a, b, d) => { v = +v; return isFinite(v) && v >= a && v <= b ? v : d; };
const f1 = v => (Math.round(v * 10) / 10).toLocaleString('ru-RU');
const f2 = v => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COLORS = ['#dbeafe', '#fde68a', '#bbf7d0', '#fecdd3', '#e9d5ff', '#fed7aa', '#a5f3fc', '#d9f99d'];

// Один лист: свободные прямоугольники MaxRects.
function newBin(w, h) { return { w, h, free: [{ x: 0, y: 0, w, h }], used: [] }; }
// mode 'bl' — ряды сверху вниз, слева направо (как пилят на форматке); поворот — только если без него не влезает
// или так же удобно; 'ss' — плотнее по короткой стороне. Раскладка берёт тот вариант, где меньше листов.
function findPos(bin, w, h, rot, mode = 'bl') {
  let best = null;
  for (const f of bin.free) {
    for (const [ww, hh, r] of rot ? [[w, h, false], [h, w, true]] : [[w, h, false]]) {
      if (ww > f.w + 1e-6 || hh > f.h + 1e-6) continue;
      let a, b;
      if (mode === 'bl') { a = f.y + hh + (r ? 0.5 : 0); b = f.x; }
      else { a = Math.min(f.w - ww, f.h - hh) + (r ? 0.5 : 0); b = Math.max(f.w - ww, f.h - hh); }
      if (!best || a < best.a - 1e-6 || (Math.abs(a - best.a) <= 1e-6 && b < best.b)) best = { x: f.x, y: f.y, w: ww, h: hh, r, a, b };
    }
  }
  return best;
}
function place(bin, n) {
  const out = [];
  for (const f of bin.free) {
    if (n.x >= f.x + f.w || n.x + n.w <= f.x || n.y >= f.y + f.h || n.y + n.h <= f.y) { out.push(f); continue; }
    if (n.x > f.x) out.push({ x: f.x, y: f.y, w: n.x - f.x, h: f.h });
    if (n.x + n.w < f.x + f.w) out.push({ x: n.x + n.w, y: f.y, w: f.x + f.w - n.x - n.w, h: f.h });
    if (n.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: n.y - f.y });
    if (n.y + n.h < f.y + f.h) out.push({ x: f.x, y: n.y + n.h, w: f.w, h: f.y + f.h - n.y - n.h });
  }
  bin.free = out.filter((a, i) => a.w > 1 && a.h > 1 && !out.some((b, j) => j !== i && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h && (j < i || a.w !== b.w || a.h !== b.h || a.x !== b.x || a.y !== b.y)));
}
// Раскладка группы деталей: [{ p, L, W }] → листы. Не влезающие в лист — отдельным списком.
export function nest(items, cfg, SL, SW) {
  const A = nest1(items, cfg, SL, SW, 'bl');
  if (!cfg.rot) return A;
  const B = nest1(items, cfg, SL, SW, 'ss');
  return B.bins.length < A.bins.length ? B : A;
}
function nest1(items, cfg, SL, SW, mode) {
  const k = cfg.kerf, uw = SL - 2 * cfg.trim, uh = SW - 2 * cfg.trim;
  const bins = [], big = [];
  const list = items.slice().sort((a, b) => b.L * b.W - a.L * a.W || b.L - a.L);
  for (const it of list) {
    const w = it.L + k, h = it.W + k;
    if (!((w <= uw + k && h <= uh + k) || (cfg.rot && h <= uw + k && w <= uh + k))) { big.push(it); continue; }
    let pos = null, bin = null;
    for (const b of bins) { pos = findPos(b, w, h, cfg.rot, mode); if (pos) { bin = b; break; } }
    if (!pos) { bin = newBin(uw + k, uh + k); bins.push(bin); pos = findPos(bin, w, h, cfg.rot, mode); }
    if (!pos) { big.push(it); continue; }
    bin.used.push({ ...it, x: pos.x, y: pos.y, w: pos.w - k, h: pos.h - k, r: pos.r });
    place(bin, pos);
  }
  return { bins, big };
}

function sheetSvg(bin, SL, SW, cfg, color) {
  const t = cfg.trim, fs = Math.max(34, Math.min(SL, SW) * 0.032);
  let s = `<svg class="cut-svg" viewBox="${-(fs * 1.4 + 10)} ${-(fs * 1.4 + 10)} ${SL + fs * 1.4 + 30} ${SW + fs * 1.4 + 30}" preserveAspectRatio="xMidYMid meet">
    <defs><pattern id="cutHatch" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="40" stroke="#c7c7c7" stroke-width="6"/></pattern></defs>
    <rect class="cut-sheet" x="0" y="0" width="${SL}" height="${SW}" fill="url(#cutHatch)"/>`;
  for (const u of bin.used) {
    const x = t + u.x, y = t + u.y, sz = `${fmtL(u.r ? u.W : u.L)}×${fmtL(u.r ? u.L : u.W)}`, f = Math.min(fs, u.h * 0.32, u.w / Math.max(4, sz.length) * 1.6);
    s += `<g><rect x="${x}" y="${y}" width="${u.w}" height="${u.h}" fill="${color}"/>`;
    if (f >= 10) s += `<text x="${x + u.w / 2}" y="${y + u.h / 2 - f * 0.15}" font-size="${f.toFixed(0)}">№${esc(u.p.n ?? '')}</text><text x="${x + u.w / 2}" y="${y + u.h / 2 + f * 0.95}" font-size="${(f * 0.8).toFixed(0)}">${sz}</text>`;
    s += '</g>';
  }
  return s + `<text class="cut-dim" x="${SL / 2}" y="${-fs * 0.35}" font-size="${fs}">${SL}</text><text class="cut-dim" x="${-fs * 0.35}" y="${SW / 2}" font-size="${fs}" transform="rotate(-90 ${-fs * 0.35} ${SW / 2})">${SW}</text></svg>`;
}

export function renderCutting(root, model, meta = {}) {
  const cfg = load();
  const parts = (model.own || []).filter(p => p.k === 'p' && !isRoom(p) && p.L > 0 && p.W > 0 && p.t > 0);
  const groups = new Map();
  for (const p of parts) {
    const key = `${p.mat || 'Без материала'} · ${fmtL(p.t)} мм`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ p, L: p.L, W: p.W });   // длина — вдоль текстуры, как в Базисе
  }
  const keys = [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length);
  const rotOf = k => (cfg.mrot && k in cfg.mrot) ? !!cfg.mrot[k] : !!cfg.rot;
  const sizeOf = k => { const s = cfg.size[k]; return s && s.L > 0 && s.W > 0 ? s : { L: cfg.L, W: cfg.W }; };
  const date = new Date().toLocaleDateString('ru-RU');
  const res = keys.filter(k => !cfg.off.includes(k)).map((k, gi) => { const s = sizeOf(k); return { k, s, color: COLORS[gi % COLORS.length], rot: rotOf(k), ...nest(groups.get(k), { ...cfg, rot: rotOf(k) }, s.L, s.W) }; });
  const total = res.reduce((a, r) => a + r.bins.length, 0) + 1;
  const head = (n, title, sub) => `<div class="sc-head sc-asm"><div class="sc-l">${logoHtml(meta.logo || 'base')}</div><h1>${esc(title)}</h1><div class="sc-r"><div class="sc-meta">лист ${n} из ${total} · ${date}<br>Карта раскроя</div></div></div><div class="sc-sub">${sub}</div>`;
  const subM = `Название: ${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · пропил ${cfg.kerf} мм · обрезка края ${cfg.trim} мм${keys.every(k => !rotOf(k)) ? ' · без поворота деталей' : ''}`;
  const rows = res.map(r => {
    const a = r.bins.reduce((x, b) => x + b.used.reduce((y, u) => y + u.L * u.W, 0), 0) / 1e6, sa = r.bins.length * r.s.L * r.s.W / 1e6;
    return `<tr><td>${esc(r.k)}${r.rot ? '' : ' <span class="muted">· без поворота</span>'}</td><td>${r.s.L} × ${r.s.W}</td><td>${groups.get(r.k).length}</td><td>${r.bins.length}</td><td>${f2(a)}</td><td>${sa ? f1(a / sa * 100) + ' %' : '—'}</td></tr>${r.big.length ? `<tr class="glue"><td colspan="6">↳ Не помещаются в лист: ${r.big.map(i => '№' + esc(i.p.n ?? '') + ' ' + fmtL(i.L) + '×' + fmtL(i.W)).join(', ')}</td></tr>` : ''}`;
  }).join('');
  let n = 1;
  const pages = [`<section class="sheet sc-sheet">${head(n, 'Раскрой: ' + model.name, subM)}
    <div class="sc-tabs"><h3>Сводка по материалам</h3><table class="sct"><thead><tr><th>Материал</th><th>Лист, мм</th><th>Деталей</th><th>Листов</th><th>Детали, м²</th><th>Использование</th></tr></thead><tbody>${rows || '<tr><td colspan="6">Нет деталей для раскроя</td></tr>'}</tbody></table>
    <p class="cut-n">Размеры деталей — из Базиса (длина × ширина, фигурные детали — по габариту). Проверьте раскрой перед распилом: направление текстуры учитывается только запретом поворота.</p></div>
    <div class="sc-foot">${n} / ${total}</div></section>`];
  for (const r of res) r.bins.forEach((b, i) => {
    n++;
    const used = b.used.reduce((y, u) => y + u.L * u.W, 0) / (r.s.L * r.s.W) * 100;
    pages.push(`<section class="sheet sc-sheet">${head(n, `${r.k} — лист ${i + 1} из ${r.bins.length}`, `${subM} · лист ${r.s.L}×${r.s.W} · деталей ${b.used.length} · использование ${f1(used)} %`)}
      <div class="cut-body">${sheetSvg(b, r.s.L, r.s.W, cfg, r.color)}
        <div class="cut-list"><table class="sct"><thead><tr><th>№</th><th>Д × Ш</th></tr></thead><tbody>${b.used.slice().sort((x, y) => (x.p.n || 0) - (y.p.n || 0)).map(u => `<tr><td>${esc(u.p.n ?? '')}</td><td>${fmtL(u.L)}×${fmtL(u.W)}${u.r ? ' ↻' : ''}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="sc-foot">${n} / ${total}</div></section>`);
  });
  root.innerHTML = `<div class="dochead noprint"><h1>Раскрой</h1><span class="muted">${esc(model.name)} · ${total} лист(ов)</span>
      <button class="primary" id="cutPrint">🖨 Печать / сохранить в PDF</button><button id="cutCsv" title="Список деталей для программ раскроя (Excel, Базис-Раскрой, Cutting)">⬇ CSV</button></div>
    <details class="asmset cutset noprint" open><summary>⚙ Настройки раскроя</summary>
      <div class="row"><label>Лист, мм <input type="number" data-k="L" value="${cfg.L}" min="300" max="6000" style="width:80px"> × <input type="number" data-k="W" value="${cfg.W}" min="300" max="3500" style="width:80px"></label>
        <label>Пропил, мм <input type="number" data-k="kerf" value="${cfg.kerf}" min="0" max="20" step="0.5" style="width:60px"></label>
        <label>Обрезка края, мм <input type="number" data-k="trim" value="${cfg.trim}" min="0" max="100" style="width:60px"></label>
        <label class="chk"><input type="checkbox" data-k="rot"${cfg.rot ? ' checked' : ''}> Можно поворачивать детали (для всех)</label></div>
      <div class="bl">${keys.map((k, i) => { const s = cfg.size[k]; return `<div><label class="chk"><input type="checkbox" data-m="${i}"${cfg.off.includes(k) ? '' : ' checked'}> ${esc(k)} (${groups.get(k).length} дет.)</label>
        <span class="muted">лист</span> <input type="number" data-sl="${i}" value="${s ? s.L : ''}" placeholder="${cfg.L}" style="width:72px"> × <input type="number" data-sw="${i}" value="${s ? s.W : ''}" placeholder="${cfg.W}" style="width:72px">
        <label class="chk" title="Снимите, если у материала есть текстура и детали нельзя поворачивать"><input type="checkbox" data-mr="${i}"${rotOf(k) ? ' checked' : ''}> поворот</label></div>`; }).join('')}</div>
      <button id="cutReset">Сбросить настройки</button></details>
    <div class="sc cut">${pages.join('')}</div>`;
  const set = root.querySelector('.asmset');
  set.onchange = e => {
    const t = e.target, d = t.dataset;
    if (d.k === 'rot') { cfg.rot = t.checked; cfg.mrot = {}; }
    else if (d.mr) { const k = keys[+d.mr]; cfg.mrot = cfg.mrot || {}; if (t.checked === !!cfg.rot) delete cfg.mrot[k]; else cfg.mrot[k] = t.checked; }
    else if (d.k) cfg[d.k] = num(t.value, 0, 6000, DEF[d.k]);
    else if (d.m) { const k = keys[+d.m]; cfg.off = cfg.off.filter(x => x !== k); if (!t.checked) cfg.off.push(k); }
    else if (d.sl || d.sw) {
      const i = +(d.sl || d.sw), k = keys[i], L = num(set.querySelector(`[data-sl="${i}"]`).value, 300, 6000, 0), W = num(set.querySelector(`[data-sw="${i}"]`).value, 300, 3500, 0);
      if (L && W) cfg.size[k] = { L, W }; else delete cfg.size[k];
    }
    save(cfg); const y = scrollY; renderCutting(root, model, meta); scrollTo(0, y);
  };
  root.querySelector('#cutReset').onclick = () => { save({}); renderCutting(root, model, meta); };
  root.querySelector('#cutPrint').onclick = () => {
    const st = document.createElement('style'); st.textContent = '@page { size: A4 landscape; margin: 7mm; }';
    document.head.appendChild(st); try { print(); } finally { st.remove(); }
  };
  root.querySelector('#cutCsv').onclick = () => {
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['№', 'Название', 'Материал', 'Толщина', 'Длина', 'Ширина', 'Кол.'].map(q).join(';')];
    for (const p of parts) lines.push([p.n, p.name || p.label || '', p.mat || '', fmtL(p.t), fmtL(p.L), fmtL(p.W), 1].map(q).join(';'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `${model.name || 'Раскрой'} — раскрой.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}
