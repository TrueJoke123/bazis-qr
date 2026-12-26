// «Бланк стекла» с кнопкой «Разделять по толщине»: на каждую толщину — свой бланк со своими правками и пометками.
// Сам бланк рисует renderBlank (sheets.js); здесь ему отдаётся модель, где оставлено стекло одной толщины.
import { renderBlank, kindOf, isRoom, printSheets } from './sheets.js';
import { blankTools } from './blanktools.js';

const KEY = 'bqr-glass-split';
const mm = t => String(Math.round((+t || 0) * 10) / 10).replace('.', ',');
const on = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
let cur = '';                                               // открытая толщина

export function renderMirror(root, model, ctx) {
  root.innerHTML = '<div class="gs-b"></div>'; const box = root.firstElementChild;
  blankTools(box, ctx, () => 'mirror'); box._blank = () => renderBlank(box, model, 'mirror', ctx); box._blank();
}
export function renderGlass(root, model, ctx) {
  const by = new Map();
  for (const p of model.parts) if (!isRoom(p) && kindOf(model, p) === 'glass') { const k = mm(p.t); if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  const ks = [...by.keys()].sort((a, b) => parseFloat(a.replace(',', '.')) - parseFloat(b.replace(',', '.'))), split = on() && ks.length > 0;
  if (!ks.includes(cur)) cur = ks[0] || '';
  const cnt = k => by.get(k).length;
  root.innerHTML = `<div class="gsplit noprint"><button type="button" class="btn sm gs-on${split ? ' on' : ''}" aria-pressed="${split}" title="Стекло каждой толщины — в отдельном бланке">${split ? '✓ ' : ''}Разделять по толщине</button>
    ${split ? `<span class="gs-t" role="group" aria-label="Толщина">${ks.map(k => `<button type="button" data-t="${k}" class="${k === cur ? 'on' : ''}" aria-pressed="${k === cur}">${k} мм <small>${cnt(k)} шт.</small></button>`).join('')}</span>
      ${ks.length > 1 ? '<button type="button" class="btn sm gs-all">🖨 Печать всех бланков</button>' : '<span class="muted">В этой модели стекло одной толщины</span>'}` : ''}</div><div class="gs-b"></div>`;
  const box = root.querySelector('.gs-b');
  let shown = 'glass'; blankTools(box, ctx, () => shown);
  // Бланк одной толщины: общие правки бланка — начальные, дальше у каждой толщины свои
  const one = k => {
    const id = shown = 'glass@' + k, set = new Set(by.get(k));
    const m = Object.create(model, { parts: { value: model.parts.filter(p => set.has(p)) }, name: { value: `${model.name || ''} · стекло ${k} мм` } });
    renderBlank(box, m, 'glass', { ...ctx,
      get: () => { const a = ctx.get() || {}, v = a[id] || (a.glass && { ...a.glass, add: [] }); return v ? { glass: v } : {}; },
      save: n => { const a = { ...(ctx.get() || {}) }; if (n.glass) a[id] = n.glass; else if (a.glass) a[id] = { f: {}, r: {}, del: [], add: [] }; else delete a[id]; ctx.save(a); } });
  };
  const th = (el, k) => { el.classList.add('gs-th'); el.style.setProperty('--gth', `" · ${k} мм"`); };   // толщина в заголовке каждого листа
  box._blank = () => { if (split) { one(cur); th(box, cur); } else renderBlank(box, model, 'glass', ctx); }; box._blank();
  const again = () => renderGlass(root, model, ctx);
  root.querySelector('.gs-on').onclick = () => { try { localStorage.setItem(KEY, on() ? '' : '1'); } catch { /* приватный режим */ } again(); };
  root.querySelectorAll('.gs-t [data-t]').forEach(b => { b.onclick = () => { cur = b.dataset.t; again(); }; });
  const all = root.querySelector('.gs-all');
  if (all) all.onclick = async () => {
    all.disabled = true; const out = [];
    for (const k of ks) { one(k); await new Promise(r => setTimeout(r, 120)); out.push(...[...box.querySelectorAll('.sc .sc-sheet')].filter(s => !s.closest('.snav')).map(s => { const c = s.cloneNode(true); c.style.zoom = c.style.transform = ''; th(c, k); return c; })); }
    const w = document.createElement('div'); w.className = 'blank-ann'; const sc = document.createElement('div'); sc.className = 'sc'; sc.append(...out); w.append(sc); box.dataset.print = 1; box.replaceChildren(w);
    const back = () => { removeEventListener('afterprint', back); if (root.isConnected) again(); };
    addEventListener('afterprint', back); printSheets();
  };
}
