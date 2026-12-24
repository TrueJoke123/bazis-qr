// Структура модели как в Базисе (скрипт 4.32+): model.tree — узлы в порядке Базиса {p родитель, n имя, k вид, u сборочная
// единица, i сколько деталей до узла}, у деталей, крепежа и фурнитуры nd — номер узла. У старых выгрузок есть только путь.
import { unpackMesh, partBox, hierPos } from './model.js';

const nodesOf = m => Array.isArray(m && m.tree) && m.tree.length ? m.tree : null;

// До подготовки модели: порядок деталей, точные формы, разные шкафы с одним именем — «Тумба», «Тумба (2)».
export function applyTree(model) {
  if (!model || model._tree || !Array.isArray(model.parts)) return;
  model.parts.forEach((p, i) => { p._i = i; });
  if (Array.isArray(model.fshapes)) model.fshapes = model.fshapes.map(unpackMesh);
  // Форма детали пришла точной — ставим её как есть, без подгонки под габарит (она нужна старым выгрузкам).
  if (model.exact && Array.isArray(model.meshes)) {
    model.meshes = model.meshes.map(unpackMesh);
    for (const p of model.parts) if (p.mi != null && !p.mesh && model.meshes[p.mi]) { p.mesh = model.meshes[p.mi]; delete p.mi; }
  }
  const T = nodesOf(model); if (!T) return;
  model._tree = true;
  const has = new Set();                                         // узлы, внутри которых есть свои детали
  for (const p of model.parts) if (!p.buy) for (let k = p.nd; k != null && T[k] && !has.has(k); k = T[k].p) has.add(k);
  const seen = new Map(), path = [];
  T.forEach((t, i) => {
    let n = t.n || 'Без названия';
    if (has.has(i) && !t.buy && t.k !== 'l') { const key = t.p + '\u0001' + n, c = (seen.get(key) || 0) + 1; seen.set(key, c); if (c > 1) n += ` (${c})`; }
    t.name = n; path[i] = t.p >= 0 ? path[t.p] + ' / ' + n : n; t.path = path[i];
  });
  for (const l of [model.parts, model.fasteners, model.furn]) for (const x of l || []) if (x.nd != null && path[x.nd] != null) x.path = path[x.nd];
  const lay = T.filter(t => t.k === 'l').map(t => t.path); if (lay.length) model.layers = lay;
}

// Дерево для «Объектов»: { name, path, kids: Map, parts, all, u, pos, at, fast: Map(имя → сколько) }
export function treeRoot(model) {
  const T = nodesOf(model); if (!T) return null;
  const mk = (t, i) => ({ name: t.name || t.n || 'Без названия', path: t.path || '', kids: new Map(), parts: [], all: [], fast: new Map(), u: !!t.u, k: t.k, pos: t.des || t.pos || '', at: (t.i || 0) - 0.5 + i * 1e-6 });
  const root = { name: '', path: '', kids: new Map(), parts: [], all: [], fast: new Map() }, N = T.map(mk);
  T.forEach((t, i) => (N[t.p] || root).kids.set('#' + i, N[i]));
  const up = i => N[i] || root;
  for (const p of model.parts) {
    up(p.nd).parts.push(p); root.all.push(p);
    for (let k = p.nd; k != null && N[k]; k = T[k].p) N[k].all.push(p);
  }
  for (const f of model.fasteners || []) { const n = up(f.nd), nm = String(f.name || 'Крепёж').split(/[\r\n]/)[0]; n.fast.set(nm, (n.fast.get(nm) || 0) + 1); }
  return root;
}

const box = l => l.reduce((b, p) => { const w = partBox(p); if (w) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], w[k]); b[k + 3] = Math.max(b[k + 3], w[k + 3]); } return b; }, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
const mainPos = l => { const c = new Map(); for (const p of l) { const s = hierPos(p).split(/[.\-\/]/); if (s.length > 1) { const k = s.slice(0, -1).join('.'); c.set(k, (c.get(k) || 0) + 1); } } const t = [...c].sort((a, b) => b[1] - a[1])[0]; return t && t[1] >= l.length * 0.5 ? t[0] : ''; };

// Сборочные единицы внутри шкафов: [{ key, block, label, prefix, pos, parts, box, unit, top }].
// Из Базиса — свойство «Сборочная единица»; у старых выгрузок — по составным позициям (01.05.02 — деталь 2 сборки 01.05).
export function unitGroups(model, own) {
  const T = nodesOf(model), byU = new Map(), flag = T && T.some(t => t.u && !t.buy);
  for (const p of own) {
    if (flag) {
      let up = -1; const ch = [];
      for (let k = p.nd; k != null && T[k]; k = T[k].p) if (T[k].u && !T[k].buy) ch.push(k);
      ch.forEach((k, j) => { if (!byU.has(k)) byU.set(k, { id: 'n' + k, label: T[k].name || T[k].n, prefix: T[k].path, pos: '', all: [], parts: [], up: -1 }); const u = byU.get(k); u.all.push(p); if (!j) u.parts.push(p); u.up = ch[j + 1] ?? up; });
    } else {
      const s = hierPos(p).split('.'); if (s.length < 3) continue;
      const k = s.slice(0, -1).join('.'); if (!byU.has(k)) byU.set(k, { id: 'p' + k, label: '', prefix: '', pos: k, all: [], parts: [], up: -1 });
      const u = byU.get(k); u.all.push(p); u.parts.push(p);
    }
  }
  const out = [], size = new Map(); for (const p of own) size.set(p.block || '—', (size.get(p.block || '—') || 0) + 1);
  for (const [k, u] of byU) {
    const b = u.all[0].block || '—';
    // сам шкаф (все его детали) — и так отдельный лист; сборка на несколько шкафов листов не добавляет
    if (u.all.some(p => (p.block || '—') !== b) || u.all.length >= size.get(b) || !u.parts.length || (!flag && u.parts.length < 2)) { u.skip = true; continue; }
    if (!u.label) {                                               // имя — общая папка деталей
      const segs = u.parts.map(p => String(p.path || '').split(' / ')); let n = 0; while (segs[0][n] != null && segs.every(s => s[n] === segs[0][n])) n++;
      u.label = (segs[0][n - 1] || '').trim(); u.prefix = segs[0].slice(0, n).join(' / ');
      if (!u.label || u.label === b) { u.label = 'Сборка ' + k; u.prefix = ''; }
    } else u.pos = mainPos(u.parts);
    out.push({ key: 'се\u0001' + u.id, block: b, label: u.label, prefix: u.prefix, pos: u.pos, parts: u.parts, all: u.all, box: box(u.parts), unit: true, real: !!flag, _k: k });
  }
  const live = new Map(out.map(o => [o._k, o]));
  for (const o of out) { const up = byU.get(o._k).up; o.top = !live.has(up); }
  return out;
}

// Ящики (угаданы по названиям) вместе со сборочными единицами Базиса: деталь попадает на один лист.
export function mergeUnits(dws, units) {
  if (!units.length) return dws;
  const inU = new Map(); for (const u of units) for (const p of u.parts) inU.set(p, u);
  const keep = dws.filter(d => {
    const us = new Set(d.parts.map(p => inU.get(p)).filter(Boolean)); if (!us.size) return true;
    // ящик сам отмечен сборочной единицей (или собран из них) — лист даёт Базис
    return ![...us].some(u => u.parts.filter(p => d.parts.includes(p)).length >= u.parts.length * 0.6);
  });
  const inD = new Set(keep.flatMap(d => d.parts));
  for (const u of units) if (u.parts.some(p => inD.has(p))) { u.parts = u.parts.filter(p => !inD.has(p)); u.box = box(u.parts); }
  return [...units.filter(u => u.parts.length), ...keep];
}
