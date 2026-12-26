// Покупные изделия и фурнитура: один подсчёт для спецификации, Excel, сборочного чертежа, сметы и печати.
// Покупное изделие — сборка с признаком «покупное» в Базисе (furn), фурнитура — крепёж и фурнитура Базиса (fasteners и furn с type 'fastener').
// Параметрическая — изделие, размер которого меняется в модели («эластичное» в Базисе, el): труба, профиль, пантограф.
// Каждое можно «разбивать на составляющие» (s) или «считать как цельное» (w): независимые настройки, общие для всех моделей;
// у листа сборочного чертежа могут быть свои. Параметрическая не выбрана — считается как остальные изделия её вида.
import { hardware, roomPart, kitText, partBox } from './model.js';

const KEY = 'bqr-hwset', TOL = 60;
export const HW_NAMES = { b: 'Покупное изделие', f: 'Фурнитура', p: 'Параметрическая фурнитура' };
export const HW_TITLES = { b: 'Покупные изделия', f: 'Фурнитура и крепёж' };
export const MODES = { s: 'Разбивать на составляющие', w: 'Считать как цельное' };
export function hwSet() {
  let v = null; try { v = JSON.parse(localStorage.getItem(KEY)); } catch { /* по умолчанию */ }
  return { b: v && v.b === 'w' ? 'w' : 's', f: v && v.f === 'w' ? 'w' : 's', p: v && MODES[v.p] ? v.p : '' };
}
const put = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* без хранилища */ } };

// «5», «10x50», «Отверстие …» — присадка, а не фурнитура (то же правило, что в hardware())
const NOT_HW = /^\s*$|^[\d\s.,xх×*]+(\r|\n|$)|отверсти|^\s*(стена|помещ|потолок|пол)(\s|\d|$)/i;
const title = n => String(n || '').split(/\r\n?|\n/)[0].toLowerCase().replace(/ё/g, 'е').replace(/[«»"'`“”]/g, '').replace(/\s+/g, ' ').trim();

// Дерево: верхние изделия и то, что лежит внутри них. Одно и то же изделие, которое пришло и крепежом, и моделью, — одна запись.
function treeOf(model) {
  const F = model.furn || [], X = model.fasteners || [], units = hardware(model).map(u => ({ ...u })), hasF = new Set(), hasX = new Set();
  for (const u of units) { (u.kind === 'furn' ? hasF : hasX).add(u.fi); if (u.fsi != null) hasX.add(u.fsi); }
  // без места в модели (старые выгрузки: нет ни отверстий, ни габарита) — в списках есть, на чертеже нет
  const room = new Map();
  for (const p of model.parts || []) if (p.buy) { const o = room.get(p.fi) || { n: 0, r: 0 }; o.n++; if (roomPart(p)) o.r++; room.set(p.fi, o); }
  const lost = (l, kind, has) => l.forEach((f, i) => {
    if (has.has(i) || NOT_HW.test(f.name || '') || (kind === 'furn' && room.has(i) && room.get(i).r * 2 >= room.get(i).n)) return;
    if (kind === 'furn' && f.type === 'fastener') return;            // его двойник есть в крепеже
    units.push({ name: f.name, path: f.path, block: '—', p: null, kind, fi: i, kit: f.kit && f.kit.length ? f.kit : undefined, el: f.el });
  });
  lost(F, 'furn', hasF); lost(X, 'fast', hasX);
  units.forEach((u, i) => { u.i = i; });
  for (const u of units) {
    const f = (u.kind === 'furn' ? F : X)[u.fi] || {}, x = u.fsi != null ? X[u.fsi] || {} : null;
    u.top = u.kind === 'furn' && f.type !== 'fastener' ? 'b' : 'f';
    if (!u.kit && x && x.kit && x.kit.length) u.kit = x.kit;
    u.at = f.path || (x && x.path) || ''; u.sub = u.kind === 'furn' ? u.at + (u.at ? ' / ' : '') + (f.name || '') : '';
    u.par = !!(u.el || f.el || (x && x.el)); u.inn = u.kind === 'fast' ? !!f.buy : u.top === 'f' && !!(x && x.buy); u.kids = [];
  }
  // Тела самого параметрического изделия — труба, профиль, планка: в Базисе это не крепёж, поэтому в составе (kit) их нет
  for (const u of units) if (u.par && u.kind === 'furn') {
    const kit = new Set((u.kit || []).map(([n]) => title(n)));
    u.own = (model.parts || []).filter(p => p.buy && p.fi === u.fi && !roomPart(p) && !kit.has(title(p.name)) && (p.path === u.sub || (String(p.path || '').startsWith(u.sub + ' / ')
      && !p.path.slice(u.sub.length + 3).split(' / ').some(s => kit.has(title(s))))));
  }
  // чьё вложенное: по пути в Базисе (самый глубокий), среди одинаковых — в чей габарит попадает и где по составу ещё есть место
  const hosts = units.filter(u => u.kind === 'furn'), need = new Map(hosts.map(h => [h, new Map((h.kit || []).map(([n, q]) => [title(n), Math.max(1, +q || 1)]))]));
  const dist = (h, p) => { const g = h.g; if (!g || !p) return 0; let d = 0; for (let i = 0; i < 3; i++) d += Math.max(g[i] - p[i], 0, p[i] - g[i + 3]) ** 2; return Math.sqrt(d); };
  for (const u of units) {
    const byPath = u.at ? hosts.filter(h => h !== u && (u.at === h.sub || u.at.startsWith(h.sub + ' / '))) : [];
    if (!u.inn && !byPath.length) continue;
    let l = byPath;
    if (l.length) { const m = Math.max(...l.map(h => h.sub.length)); l = l.filter(h => h.sub.length === m); }
    else l = u.p ? hosts.filter(h => h !== u && h.top === 'b' && h.g && dist(h, u.p) < TOL) : [];
    const k = title(u.name), free = l.filter(h => need.get(h).get(k) > 0); if (free.length) l = free;
    let best = null, bd = Infinity; for (const h of l) { const d = dist(h, u.p); if (d < bd) { bd = d; best = h; } }
    let loop = best; while (loop && loop !== u) loop = loop.host;   // защита от кольца
    if (best && !loop) { u.host = best; best.kids.push(u); if (need.get(best).get(k) > 0) need.get(best).set(k, need.get(best).get(k) - 1); }
  }
  return units;
}

const cache = new WeakMap();
// → [{ name, q, block, p (null — места нет), kind, fi, fsi, top: 'b' | 'f', kit, el, hf, hs }]; hf, hs — чью форму ещё показывать вместе с записью
export function hwUnits(model, set = hwSet()) {
  let c = cache.get(model); if (!c) cache.set(model, c = { tree: treeOf(model) });
  const key = set.b + set.f + (set.p || ''); if (c[key]) return c[key];
  const ids = (u, o = { hf: [], hs: [] }) => { if (u.kind === 'furn') o.hf.push(u.fi); else o.hs.push(u.fi); if (u.fsi != null) o.hs.push(u.fsi); for (const k of u.kids) ids(k, o); return o; };
  const rec = (u, x) => ({ i: u.i, name: u.name, path: u.path, block: u.block, p: u.p, g: u.g, kind: u.kind, fi: u.fi, fsi: u.fsi, part: u.part, el: u.el, q: 1, ...x });
  const piecesOf = (u, top) => (u.own || []).map(p => {
    const g = partBox(p), mat = String(p.mat || '').trim(), nm = String(p.name || '').trim(), name = (!nm || /^(профиль|тело|панель|деталь)[\s\d]*$/i.test(nm) ? mat || nm : nm) || u.name;
    return rec(u, { top, name, g: g || u.g, p: g ? [0, 1, 2].map(k => (g[k] + g[k + 3]) / 2) : u.p, el: g ? [0, 1, 2].map(k => Math.round((g[k + 3] - g[k]) * 10) / 10).sort((a, b) => b - a) : undefined });
  });
  const open = (u, top) => {
    if (((u.par && set.p) || set[u.top]) === 'w') return [rec(u, { top, kit: u.kit, ...ids(u) })];
    const kit = (u.kit || []).filter(([n]) => !NOT_HW.test(n || ''));
    const own = piecesOf(u, top); if (kit.length + own.length + u.kids.length < 2) own.length = 0;   // из одной части — само изделие
    if (own.length && !kit.length) { const all = ids(u), r = [...own, ...u.kids.flatMap(k => open(k, top))]; Object.assign(r[0], { hf: all.hf, hs: all.hs }); return r; }
    if (!kit.length) return [rec(u, { top }), ...u.kids.flatMap(k => open(k, top))];
    const rest = [...u.kids], out = [];
    for (const [name, n] of kit) {
      const q = Math.max(1, +n || 1), mine = []; for (let i = 0; i < rest.length && mine.length < q;) if (title(rest[i].name) === title(name)) mine.push(...rest.splice(i, 1)); else i++;
      if (q > mine.length) out.push(rec(u, { top, name, q: q - mine.length, el: kit.length === 1 ? u.el : undefined }));
      for (const k of mine) out.push(...open({ ...k, name, block: u.block, p: k.p || u.p }, top));   // имя и блок — как у изделия, место — своё
    }
    for (const k of rest) out.push(...open(k, top));                  // лежит глубже: внутри составляющих
    const all = ids(u); if (out[0]) { out[0].hf = [...(out[0].hf || []), ...all.hf]; out[0].hs = [...(out[0].hs || []), ...all.hs]; }
    for (const o of own) { o.add = 1; out.push(o); }                  // трубы и профили — в конец всего списка: номера прежних выносок не сдвигаются
    return out;
  };
  return (c[key] = c.tree.filter(u => !u.host && !(u.inn && set.b === 'w')).flatMap(u => open(u, u.inn ? 'b' : u.top)).sort((x, y) => (x.add || 0) - (y.add || 0) || x.i - y.i));   // порядок прежний: к нему привязаны ручные правки выносок
}
// Для чертежа — только то, у чего есть место в модели
export const hwPlaced = (model, set) => hwUnits(model, set).filter(u => u.p);
// Сводный список: [{ name, q, note: [состав и размер] }] для покупных (b) или фурнитуры (f), по алфавиту
export function hwTotals(model, top) {
  const m = new Map();
  for (const u of hwUnits(model)) if (u.top === top) { const o = m.get(u.name) || { name: u.name, q: 0, note: new Set() }; o.q += u.q; const t = kitText(u); if (t) o.note.add(t); m.set(u.name, o); }
  return [...m.values()].map(o => ({ ...o, note: [...o.note] })).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
// Есть ли в модели что разбивать
export const hwCan = (model, top) => { hwUnits(model); return cache.get(model).tree.some(u => (top === 'p' ? u.par : u.top === top) && ((u.kit && u.kit.length) || u.kids.length || (u.own && u.own.length > 1))); };

// Кнопки с выбором. bar — разметка, bind — нажатия; onChange вызывается после смены выбора.
export function hwBar(model) {
  const s = hwSet(); if (!s.p) s.p = s.b;
  return `<div class="hwbar noprint" role="group" aria-label="Состав изделий">${['b', 'f', 'p'].map(k => `<span class="hwb"><button type="button" data-hw="${k}" aria-haspopup="menu" aria-expanded="false"><b>${HW_NAMES[k]}</b><small>${MODES[s[k]]}</small><i aria-hidden="true">▾</i></button>
    <span class="hwm" role="menu" hidden>${Object.entries(MODES).map(([v, t]) => `<button type="button" role="menuitemradio" aria-checked="${s[k] === v}" class="${s[k] === v ? 'on' : ''}" data-hwv="${k}${v}">${t}</button>`).join('')}${hwCan(model, k) ? '' : `<em>${k === 'p' ? 'В этой модели нет параметрической фурнитуры с записанным составом, поэтому список не изменится.' : 'В этой модели состав не записан, поэтому список не изменится.'}</em>`}</span></span>`).join('')}</div>`;
}
export function hwBind(root, onChange) {
  const bar = root.querySelector('.hwbar'); if (!bar) return;
  const close = () => { bar.querySelectorAll('.hwm').forEach(x => { x.hidden = true; }); bar.querySelectorAll('[data-hw]').forEach(x => x.setAttribute('aria-expanded', 'false')); document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); };
  const out = e => { if (!bar.isConnected || !e.target.closest('.hwb')) close(); };
  const key = e => { if (e.key === 'Escape') { const b = bar.querySelector('[aria-expanded="true"]'); close(); if (b) b.focus(); } };
  bar.addEventListener('click', e => {
    const v = e.target.closest('[data-hwv]'), b = e.target.closest('[data-hw]');
    if (v) { const s = hwSet(), [k, x] = v.dataset.hwv; close(); if (s[k] !== x) { s[k] = x; put(s); onChange(); } }
    else if (b) { const m = b.nextElementSibling, was = m.hidden; close(); if (was) { m.hidden = false; b.setAttribute('aria-expanded', 'true'); document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key, true); } }
  });
}
