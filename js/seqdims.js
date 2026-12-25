// «Последовательный размер»: цепочка размеров в одну линию за габаритом изделия — цоколь, нижний модуль, столешница,
// фартук, верхний модуль, антресоль, фальшпанели и просветы между ними. По высоте — слева, по ширине — перед изделием
// на полу (нижний ряд) и сверху (верхний ряд), по глубине — справа на полу. Включается в панели «Размеры».
import * as THREE from 'three';

const NAMED = /цокол|плинтус|столешн|фартук|фальш|стенов|карниз/i;           // отдельные детали, которые стоят в цепочке сами по себе
const MODULE = /корпус|антресол|модул|тумб|шкаф|пенал|секци|НМ|ВМ/i;          // сборка внутри блока, которая сама — модуль
const SMALL = /клипс|уплотн|профил|опор|нож|рейк|канал|заглуш/i;
const TOL = 3;

// Самая полная цепочка без наложений: важна и покрытая длина, и число звеньев (высокий пенал не должен
// закрывать собой разбивку соседних модулей). units — [{a, b, w}], a < b.
export function bestChain(units, lo, hi) {
  const total = hi - lo, m = new Map();
  for (const u of units) { const a = Math.max(lo, u.a), b = Math.min(hi, u.b); if (b - a < 2) continue; const k = Math.round(a / TOL) + ':' + Math.round(b / TOL), o = m.get(k); if (!o || (u.w || 1) > o.w) m.set(k, { a, b, w: u.w || 1 }); }
  const L = [...m.values()].sort((p, q) => p.b - q.b), D = [];
  L.forEach((u, i) => {
    let best = 0, pr = -1;
    for (let j = 0; j < i; j++) if (L[j].b <= u.a + TOL && D[j].v > best) { best = D[j].v; pr = j; }
    const l = u.b - u.a;
    D.push({ v: best + l * 0.5 + (l > total * 0.55 ? 0 : total * 0.14 * u.w), pr });
  });
  let k = -1; D.forEach((d, i) => { if (k < 0 || d.v > D[k].v) k = i; });
  const seg = []; for (; k >= 0; k = D[k].pr) seg.unshift(L[k]);
  // точки цепочки подряд: просветы между звеньями и до краёв изделия — тоже размеры
  const pts = [lo]; for (const s of seg) { if (s.a - pts[pts.length - 1] >= 8) pts.push(s.a); if (s.b - pts[pts.length - 1] > TOL) pts.push(s.b); }   // щель меньше 8 мм — в соседнее звено
  if (hi - pts[pts.length - 1] >= 8) pts.push(hi); else if (pts.length > 1) pts[pts.length - 1] = hi;
  return pts;
}

// Узкое звено (столешница 38, фальшпанель 18): цифра не помещается между засечками — выносим её наружу рядами.
export function labelRows(pts, texts, h) {
  const rows = [[]], out = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const len = pts[i + 1] - pts[i], c = (pts[i] + pts[i + 1]) / 2, w = texts[i].length * h * 0.5 + h * 0.3;
    if (w <= len) { out.push({ h, row: 0 }); rows[0].push([c - w / 2, c + w / 2]); continue; }
    const f = 0.8, w2 = w * f; let r = 1;
    while ((rows[r] = rows[r] || []).some(([a, b]) => a < c + w2 / 2 + h * 0.15 && b > c - w2 / 2 - h * 0.15)) r++;
    rows[r].push([c - w2 / 2, c + w2 / 2]); out.push({ h: h * f, row: r });
  }
  return { out, rows: rows.length - 1 };
}

// Что ставим в цепочку: корпуса блоков, модули внутри блоков, отдельные именованные детали.
function collect(v, blocks, facades) {
  const list = [], drawer = new Set(); for (const m of v.movers || []) if (m.type === 'drawer') for (const it of m.items) drawer.add(it);
  const add = (box, kind, w = 1) => { if (!box.isEmpty()) list.push({ box, kind, w }); };
  const size = b => b.getSize(new THREE.Vector3());
  for (const r of blocks.values()) {
    const sub = new Map(), core = new THREE.Box3(); let n = 0;
    for (const it of r.items) {
      const p = it.part, nm = p.name || '';
      if (facades.has(p)) { if (!(v.hideFacades && v.hidFac().has(p))) add(it.box.clone(), 'fac'); continue; }
      if (drawer.has(it)) continue;
      if (NAMED.test(nm) && !SMALL.test(nm)) { add(it.box.clone(), 'named', 1.2); continue; }
      if (/планк/i.test(nm)) continue;
      core.union(it.box); n++;
      const seg = String(p.path || '').split(' / ');
      for (let i = 0; i < seg.length; i++) if (MODULE.test(seg[i])) { const k = seg.slice(0, i + 1).join(' / '); if (!sub.has(k)) sub.set(k, { box: new THREE.Box3(), n: 0 }); const o = sub.get(k); o.box.union(it.box); o.n++; }
    }
    const big = b => { const s = size(b).toArray().sort((x, y) => x - y); return s[1] >= 150 && s[0] >= 60; };
    if (n >= 3 && big(core)) add(core, 'mod');
    for (const o of sub.values()) if (o.n >= 3 && o.n < n && big(o.box)) add(o.box, 'mod');
    if (n && n < 3 && size(core).length() > 300) add(core, 'one', 0.6);          // блок из одной-двух деталей: стеновая панель, накладка
  }
  return list;
}

// v — вьювер, blocks — как в buildDims, B — габарит изделия (с полом), h — высота цифры, off — отступ линии.
// Возвращает, на сколько отодвинуть общие габариты с каждой стороны: { h, w, d }.
export function drawSeq(v, blocks, B, h, off, fmt) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), ax = v.dimOpts.seqAxis || {}, U = collect(v, blocks, v.facadeSet()), push = { h: 0, w: 0, d: 0 };
  const hs = h * 0.8, sc = v.dimOpts.scale || 1;
  const row = (key, units, lo, hi, at, dir, n) => {
    if (!units.length || hi - lo < 5) return 0;
    const pts = bestChain(units, lo, hi), tx = pts.slice(1).map((p, i) => fmt(p - pts[i])), { out, rows } = labelRows(pts, tx, hs * sc);
    for (let i = 0; i + 1 < pts.length; i++)
      v._outDim(at(pts[i]), at(pts[i + 1]), dir.clone().multiplyScalar(off), n, tx[i], hs, `q:${key}:${Math.round(pts[i] - lo)}`, { h: out[i].h / sc, out: out[i].row * hs * sc * 1.02 });
    return hs * sc * (1.5 + rows * 1.02);
  };
  const lowY = B.min.y + 400, floor = u => u.box.min.y < lowY, iv = (u, k) => ({ a: u.box.min[k], b: u.box.max[k], w: u.w });
  if (ax.h !== false) push.h = row('h', U.filter(u => u.kind !== 'fac').map(u => iv(u, 'y')), B.min.y, B.max.y, y => V(B.min.x, y, B.max.z), V(-1, 0, 0), V(0, 0, 1));
  if (ax.w !== false) {
    const ok = U.filter(u => u.kind !== 'fac' && !/^named$/.test(u.kind) || (u.kind === 'named' && u.box.max.x - u.box.min.x < 200)), up = ok.filter(u => !floor(u)), dn = ok.filter(floor);
    if (dn.length) row('w', dn.map(u => iv(u, 'x')), B.min.x, B.max.x, x => V(x, B.min.y, B.max.z), V(0, 0, 1), V(0, 1, 0));
    if (up.length) push.w = row('u', up.map(u => iv(u, 'x')), B.min.x, B.max.x, x => V(x, B.max.y, B.max.z), V(0, 1, 0), V(0, 0, 1));
  }
  if (ax.d !== false && B.max.z - B.min.z > 5) {
    const dn = U.filter(floor);
    push.d = row('d', (dn.length ? dn : U).map(u => iv(u, 'z')), B.min.z, B.max.z, z => V(B.max.x, B.min.y, z), V(1, 0, 0), V(0, 1, 0));
  }
  return push;
}
