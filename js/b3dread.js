// Чтение файла Базис-Мебельщика (.b3d) прямо в браузере: 3D-модель без Базиса и без скрипта KONTUR.
// Файл: «BZ85», дальше разделы. Раздел: 01 00 00 ff, признак сжатия (1 — zlib), таблица имён, дерево узлов
// (имя, число вложенных, тип значения, значение). Первый раздел — карточка файла (Header), второй — модель (Document).
// На выходе — тот же формат, что у скрипта выгрузки (format 'bazisqr'), поэтому остальной сайт разницы не видит.
// Чего в файле нет: цвета и картинки материалов (они в библиотеке Базиса) — сайт берёт цвет по названию.
import { minus, poly, solidOf, toMesh } from './subtract.js';

/* ---------- Распаковка zlib. Своя, потому что за сжатым разделом в файле могут идти другие данные ---------- */
const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CL = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15], LIMIT = 400e6;
function tree(len) {                                         // длины кодов → таблица «15 бит → (символ << 4 | длина)»
  const cnt = new Uint16Array(16), next = new Uint16Array(16); let max = 1;
  for (const l of len) if (l) { cnt[l]++; if (l > max) max = l; }
  for (let i = 1, c = 0; i < 16; i++) { next[i] = c = (c + (i > 1 ? cnt[i - 1] : 0)) << 1; }
  const t = new Uint16Array(1 << max);
  for (let s = 0; s < len.length; s++) {
    const l = len[s]; if (!l) continue;
    let c = next[l]++, r = 0; for (let i = 0; i < l; i++) { r = r << 1 | c & 1; c >>= 1; }
    for (let i = r; i < t.length; i += 1 << l) t[i] = s << 4 | l;
  }
  return { t, m: t.length - 1 };
}
export function inflate(src, at) {
  let p = at + 2, bits = 0, nb = 0, out = new Uint8Array(1 << 20), n = 0;
  const need = k => { while (nb < k) { if (p >= src.length) throw new Error('файл оборван'); bits |= src[p++] << nb; nb += 8; } };
  const get = k => { if (!k) return 0; need(k); const v = bits & (1 << k) - 1; bits >>>= k; nb -= k; return v; };
  const sym = T => {
    while (nb < 15 && p < src.length) { bits |= src[p++] << nb; nb += 8; }
    const e = T.t[bits & T.m], l = e & 15; if (!l || l > nb) throw new Error('файл повреждён');
    bits >>>= l; nb -= l; return e >> 4;
  };
  const room = k => { if (n + k > out.length) { if (n + k > LIMIT) throw new Error('модель слишком большая'); const b = new Uint8Array(Math.max(out.length * 2, n + k)); b.set(out.subarray(0, n)); out = b; } };
  let fixed = null, last = 0;
  while (!last) {
    last = get(1); const type = get(2);
    if (type === 0) {
      p -= nb >> 3; bits = nb = 0;
      const l = src[p] | src[p + 1] << 8; p += 4; if (p + l > src.length) throw new Error('файл оборван');
      room(l); out.set(src.subarray(p, p + l), n); n += l; p += l; continue;
    }
    if (type === 3) throw new Error('файл повреждён');
    let L, D;
    if (type === 1) {
      if (!fixed) { const a = new Uint8Array(288); a.fill(8, 0, 144); a.fill(9, 144, 256); a.fill(7, 256, 280); a.fill(8, 280); fixed = [tree(a), tree(new Uint8Array(30).fill(5))]; }
      [L, D] = fixed;
    } else {
      const hl = get(5) + 257, hd = get(5) + 1, hc = get(4) + 4, c = new Uint8Array(19), a = new Uint8Array(hl + hd);
      for (let i = 0; i < hc; i++) c[CL[i]] = get(3);
      const C = tree(c);
      for (let i = 0; i < a.length;) {
        const s = sym(C); if (s < 16) { a[i++] = s; continue; }
        const v = s === 16 ? a[i - 1] : 0; let k = s === 16 ? 3 + get(2) : s === 17 ? 3 + get(3) : 11 + get(7); while (k-- && i < a.length) a[i++] = v;
      }
      L = tree(a.subarray(0, hl)); D = tree(a.subarray(hl));
    }
    for (;;) {
      const s = sym(L);
      if (s < 256) { if (n >= out.length) room(1); out[n++] = s; continue; }
      if (s === 256) break;
      const l = LB[s - 257] + get(LE[s - 257]), q = sym(D), d = DB[q] + get(DE[q]);
      if (d > n) throw new Error('файл повреждён'); room(l);
      for (let i = 0; i < l; i++, n++) out[n] = out[n - d];
    }
  }
  return { data: out.subarray(0, n), end: p - (nb >> 3) + 4 };   // 4 байта контрольной суммы
}

/* ---------- Дерево узлов ---------- */
const ansi = new TextDecoder('windows-1251'), wide = new TextDecoder('utf-16le');
function section(b, at) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), u = o => dv.getUint32(o, true); let o = at;
  const names = []; for (let n = u(o), i = (o += 4, 0); i < n; i++) { const l = u(o); if (l > 4096) throw new Error('таблица имён'); names.push(ansi.decode(b.subarray(o + 4, o + 4 + l))); o += 4 + l; }
  const node = depth => {
    if (depth > 200) throw new Error('дерево');
    const k = u(o), n = u(o + 4), t = b[o + 8], x = { n: k === 0xffffffff ? '' : names[k], v: null, c: [] }; o += 9;
    if (x.n === undefined) throw new Error('имя узла');
    if (t === 1 || t === 2) x.v = t === 2;
    else if (t === 3) x.v = b[o++];
    else if (t === 4) { x.v = dv.getInt32(o, true); o += 4; }
    else if (t === 5 || t === 9) { x.v = dv.getFloat64(o, true); o += 8; }
    else if (t === 6) { const l = u(o) * 2; x.v = wide.decode(b.subarray(o + 4, o + 4 + l)); o += 4 + l; }
    else if (t === 7) { const l = u(o); x.v = b.subarray(o + 4, o + 4 + l); o += 4 + l; }
    else if (t !== 0 && t !== 8) throw new Error('вид значения ' + t);
    for (let i = 0; i < n; i++) { if (depth === 0 && names[u(o)] === 'Undo') break; x.c.push(node(depth + 1)); }   // история правок не нужна
    return x;
  };
  const root = node(0); return { root, end: o };
}
const kid = (x, k) => x && x.c.find(c => c.n === k), val = (x, k, d) => { const c = kid(x, k); return c && c.v !== null ? c.v : d; };
export function isB3d(b) { return b.length > 12 && b[0] === 66 && b[1] === 90 && b[2] === 56 && b[3] === 53; }
export function readB3d(b) {
  if (!isB3d(b)) throw new Error('Это не файл Базис-Мебельщика .b3d (или он сохранён очень старой версией). Откройте его в Базисе и сохраните заново.');
  let o = 4, head = null, doc = null;
  try {
    while (!doc && o + 5 < b.length && b[o] === 1 && b[o + 3] === 255) {
      const z = b[o + 4]; o += 5; let r;
      if (z === 1) { const q = inflate(b, o); r = section(q.data, 0).root; o = q.end; } else { const q = section(b, o); r = q.root; o = q.end; }
      if (r.n === 'Header') { head = r; if (kid(r, 'Encrypt')) throw Object.assign(new Error('locked'), { locked: 1 }); } else if (r.n === 'Document') doc = r;
    }
  } catch (e) {
    if (e.locked) throw new Error('Эта модель закрыта паролем в Базисе — сайт её не открывает. Снимите защиту в Базисе, сохраните файл и загрузите его снова.');
    throw new Error('Файл .b3d не прочитался (' + e.message + '). Откройте его в Базисе, сохраните заново и попробуйте ещё раз.');
  }
  if (!doc || !kid(doc, 'Model')) throw new Error('В этом файле .b3d нет модели.');
  return { head, doc };
}

/* ---------- Геометрия ---------- */
const r2 = v => Math.round(v * 100) / 100 || 0, r5 = v => Math.round(v * 1e5) / 1e5 || 0;
const UNIT = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];           // точка и три оси, как m у деталей
const pt = (m, x, y, z) => [m[0] + m[3] * x + m[6] * y + m[9] * z, m[1] + m[4] * x + m[7] * y + m[10] * z, m[2] + m[5] * x + m[8] * y + m[11] * z];
const dir = (m, x, y, z) => [m[3] * x + m[6] * y + m[9] * z, m[4] * x + m[7] * y + m[10] * z, m[5] * x + m[8] * y + m[11] * z];
const back = (m, p) => { const d = [p[0] - m[0], p[1] - m[1], p[2] - m[2]]; return [3, 6, 9].map(i => d[0] * m[i] + d[1] * m[i + 1] + d[2] * m[i + 2]); };
const mul = (a, b) => [...pt(a, b[0], b[1], b[2]), ...dir(a, b[3], b[4], b[5]), ...dir(a, b[6], b[7], b[8]), ...dir(a, b[9], b[10], b[11])];
function trans(x) {
  const t = kid(x, 'Trans'); if (!t) return UNIT;
  let q = ['Rx', 'Ry', 'Rz', 'Rw'].map(k => val(t, k, k === 'Rw' ? 1 : 0)); const l = Math.hypot(...q) || 1; q = q.map(v => v / l); const [a, b, c, w] = q;
  return [val(t, 'X', 0), val(t, 'Y', 0), val(t, 'Z', 0), 1 - 2 * (b * b + c * c), 2 * (a * b + c * w), 2 * (a * c - b * w), 2 * (a * b - c * w), 1 - 2 * (a * a + c * c), 2 * (b * c + a * w), 2 * (a * c + b * w), 2 * (b * c - a * w), 1 - 2 * (a * a + b * b)];
}
// Контур: [L x1 y1 x2 y2] | [A x1 y1 x2 y2 cx cy направление] | [C cx cy r]
function contour(b, exact) {
  const out = []; if (!b || b.length < 4) return out;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), f = (o, n) => Array.from({ length: n }, (_, i) => { const v = dv.getFloat64(o + 1 + i * 8, true); return exact ? v : r2(v); });
  for (let n = dv.getUint32(0, true), o = 4; n-- && o < b.length;) {
    const t = b[o] & 3;
    if (b[o] === 0x14 || t === 1) { out.push(['C', ...f(o, 3)]); o += 25; }
    else if (t === 0) { out.push(['L', ...f(o, 4)]); o += 33; }
    else if (t === 2) { const v = f(o, 6); out.push(['A', v[2], v[3], v[4], v[5], v[0], v[1], b[o + 49] ? 1 : 0]); o += 50; }   // в файле первым идёт центр
    else break;
  }
  return out;
}
function points(e, step = 0.13) {                           // элемент контура → точки
  if (e[0] === 'L') return [[e[1], e[2]], [e[3], e[4]]];
  if (e[0] === 'C') { const n = Math.max(16, Math.min(48, Math.round(6.29 / step))); return Array.from({ length: n + 1 }, (_, i) => [e[1] + e[3] * Math.cos(i / n * 2 * Math.PI), e[2] + e[3] * Math.sin(i / n * 2 * Math.PI)]); }
  const [, x1, y1, x2, y2, cx, cy, ccw] = e, r = Math.hypot(x1 - cx, y1 - cy), a = Math.atan2(y1 - cy, x1 - cx); let d = Math.atan2(y2 - cy, x2 - cx) - a;
  if (ccw && d <= 1e-9) d += 2 * Math.PI; if (!ccw && d >= -1e-9) d -= 2 * Math.PI;
  const n = Math.max(2, Math.ceil(Math.abs(d) / step)); return Array.from({ length: n + 1 }, (_, i) => i === 0 ? [x1, y1] : i === n ? [x2, y2] : [cx + r * Math.cos(a + d * i / n), cy + r * Math.sin(a + d * i / n)]);
}
function chains(c) {                                          // отрезки в любом порядке → цепочки точек
  const left = c.map(e => points(e)), out = [], eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
  while (left.length) {
    const ch = left.shift().slice();
    for (let go = !eq(ch[0], ch[ch.length - 1]) || ch.length < 4; go;) {
      go = false; const e = ch[ch.length - 1], s = ch[0];
      for (let i = 0; i < left.length; i++) {
        const q = left[i], a = q[0], b = q[q.length - 1];
        if (eq(e, a)) ch.push(...q.slice(1)); else if (eq(e, b)) ch.push(...q.slice().reverse().slice(1)); else if (eq(s, b)) ch.unshift(...q.slice(0, -1)); else if (eq(s, a)) ch.unshift(...q.slice(1).reverse()); else continue;
        left.splice(i, 1); go = !eq(ch[0], ch[ch.length - 1]); break;
      }
    }
    out.push({ pts: ch, closed: ch.length > 3 && eq(ch[0], ch[ch.length - 1]) });
  }
  return out;
}
const area = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const inside = (q, p) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > q[1]) !== (p[j][1] > q[1]) && q[0] < (p[j][0] - p[i][0]) * (q[1] - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
function rings(c) {                                           // контур → [{outer, holes}]
  const R = chains(c).filter(x => x.pts.length > 3).map(x => x.closed ? x.pts.slice(0, -1) : x.pts).filter(p => Math.abs(area(p)) > 0.01).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a))), out = [];
  for (const p of R) { const h = out.find(o => inside(p[0], o.outer) && !o.holes.some(q => inside(p[0], q))); h ? h.holes.push(p) : out.push({ outer: p, holes: [] }); }
  return out;
}
// Тело: сечение S (кольца), перенесённое по кадрам. at(i, x, y) — точка сечения на i-м кадре. → многоугольники
function sweep(S, n, at, closed, T) {
  const V2 = r => r.map(q => new T.Vector2(q[0], q[1])), out = [], put = (...v) => { const p = poly(v); p && out.push(p); };
  for (const { outer, holes } of S) {
    const O = area(outer) < 0 ? outer.slice().reverse() : outer, H = holes.map(h => area(h) > 0 ? h.slice().reverse() : h), all = [O, ...H].flat();
    if (!closed) for (const t of T.ShapeUtils.triangulateShape(V2(O), H.map(V2))) {
      let v = t.map(i => all[i]); if (area(v) < 0) v.reverse();
      put(...v.map(q => at(n - 1, q[0], q[1]))); put(...v.slice().reverse().map(q => at(0, q[0], q[1])));
    }
    for (let i = 0; i + 1 < n + (closed ? 1 : 0); i++) for (const r of [O, ...H]) r.forEach((q, k) => {
      const w = r[(k + 1) % r.length], j = (i + 1) % n, a = at(i, ...q), b = at(i, ...w), c = at(j, ...w), d = at(j, ...q); put(a, b, c); put(a, c, d);
    });
  }
  return out;
}
const volume = ps => { let s = 0; for (const p of ps) for (let i = 2; i < p.v.length; i++) { const [a, b, c] = [p.v[0], p.v[i - 1], p.v[i]]; s += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } return s; };
const outward = ps => volume(ps) < 0 ? ps.map(p => poly(p.v.slice().reverse())).filter(Boolean) : ps;
function boxOf(pts, m) { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const q of pts) { const p = m ? back(m, q) : q; for (let i = 0; i < 3; i++) { if (p[i] < b[i]) b[i] = p[i]; if (p[i] > b[i + 3]) b[i + 3] = p[i]; } } return b; }
function triData(b) {                                         // готовая сетка: списки треугольников по 112 байт
  if (!b || b.length < 8) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), v = [], f = [], map = new Map(); let o = 4, mat = '';
  const id = p => { const x = r2(dv.getFloat32(p, true)), y = r2(dv.getFloat32(p + 4, true)), z = r2(dv.getFloat32(p + 8, true)), k = x + ',' + y + ',' + z; let i = map.get(k); if (i === undefined) { map.set(k, i = v.length / 3); v.push(x, y, z); } return i; };
  for (let n = dv.getUint32(0, true); n-- && o + 137 <= b.length;) {
    const l = dv.getUint32(o, true) * 2, nm = wide.decode(b.subarray(o + 4, o + 4 + l)); if (!mat) mat = nm; o += 4 + l + 129;
    let k = dv.getUint32(o, true); o += 4; if (o + k * 112 > b.length) return null;
    for (; k--; o += 112) { const a = id(o), c = id(o + 12), d = id(o + 24); if (a !== c && c !== d && a !== d) f.push(a, c, d); }
  }
  return f.length ? { v, f, mat } : null;
}

// Большие сетки — в том же сжатом виде { qv, qf }, что у скрипта (разбирает unpackMesh в model.js)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function packMesh(m) {
  const enc = (a, st, k) => { const o = []; for (let i = 0; i < a.length; i++) { const d = Math.round(a[i] * k) - (i >= st ? Math.round(a[i - st] * k) : 0); let n = d < 0 ? -d * 2 + 1 : d * 2; do { const c = n % 32; n = Math.floor(n / 32); o.push(B64[c + (n ? 32 : 0)]); } while (n); } return o.join(''); };
  m.qv = enc(m.v, 3, 100); m.qf = enc(m.f, 1, 1); delete m.v; delete m.f;
}

/* ---------- Документ → модель сайта ---------- */
const FAST_LEG = /нож|опор|колес|колёс|подпят|ролик/i;
const clean = s => String(s == null ? '' : s).trim(), matOf = s => String(s || '').split(/[\r\n]/)[0].trim();
export async function b3dToModel(bytes, name, prog) {
  const { head, doc } = readB3d(bytes), T = await import('three');
  const parts = [], holes = [], fasteners = [], furn = [], anims = [], fshapes = [], tree = [], layers = [], meshes = [], mats = {}, seen = new Set(), shapeId = new Map(), meshId = new Map();
  const lib = new Map(); for (const e of (kid(doc, 'FurnList') || { c: [] }).c) lib.set(val(e, 'FastID'), e);
  const st = { anim: -1, node: -1, pos: [] }, note = m => { if (m && !mats[m]) mats[m] = { cu: 0 }; };
  const total = Math.max(1, (kid(doc, 'Model') || { c: [] }).c.length); let last = Date.now();
  const share = m => { if (m.f.length < 60) return { mesh: m }; const k = m.f.length + '|' + m.v.join(); let i = meshId.get(k); if (i === undefined) { i = meshes.length; meshes.push(m); meshId.set(k, i); } return { mi: i }; };
  const cutUp = (A, list) => { for (const L of list) if (L.length) { const B = minus(A, L); if (B.length && B.length < 20000) A = B; } return A; };
  const slab = (S, z0, z1) => outward(sweep(S, 2, (i, x, y) => [x, y, i ? z1 : z0], false, T));

  // Тело операции в осях родителя узла: многоугольники (для «Вычитания тел»)
  const solid = (x, m) => {
    const M = mul(m, trans(x)), t = val(x, 'Type'), put = ps => outward(ps.map(p => poly(p.v.map(v => pt(M, ...v)))).filter(Boolean)); let r = null;
    if (t === 2004) r = extrude(x); else if (t === 2001) r = along(x); else if (t === 2002) r = turned(x); else if (t === 2003) r = ball(x);
    else if (t === 4002) { const th = val(x, 'Thick', 16); r = slab(rings(contour(val(x, 'Contour'))), 0, th); }
    else if (t === 10000) { const d = triData(val(x, 'TriData')); if (d && d.f.length < 6000) r = solidOf({ mesh: d }, T); }
    else if (t === 1004) return differ(x, M);
    else { const o = kid(x, 'Objs'); return o ? o.c.flatMap(c => solid(c, M) || []) : null; }
    return r && put(r);
  };
  const differ = (x, M) => { const k = (kid(x, 'Objs') || { c: [] }).c.map(c => solid(c, M)).filter(q => q && q.length); return k.length ? cutUp(k[0], k.slice(1)) : null; };
  function extrude(x) {
    const th = val(x, 'Thickness', 0), S = rings(contour(val(x, 'Contour'))); let A = S.length ? slab(S, Math.min(0, th), Math.max(0, th)) : [];
    const P = (kid(x, 'ClipPlanes') || { c: [] }).c; if (!P.length || !A.length) return A;
    const b = boxOf(A.flatMap(p => p.v)), R = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) * 2 + 10, C = [0, 1, 2].map(i => (b[i] + b[i + 3]) / 2);
    return cutUp(A, P.map(p => {                             // остаётся сторона, куда смотрит нормаль
      const n = ['x', 'y', 'z'].map(k => val(p, k, 0)), d = val(p, 'd', 0), s = n[0] * C[0] + n[1] * C[1] + n[2] * C[2] + d, o = C.map((c, i) => c - n[i] * s), u0 = Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
      let u = [n[1] * u0[2] - n[2] * u0[1], n[2] * u0[0] - n[0] * u0[2], n[0] * u0[1] - n[1] * u0[0]]; const l = Math.hypot(...u); u = u.map(v => v / l); const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      return outward(sweep([{ outer: [[-R, -R], [R, -R], [R, R], [-R, R]], holes: [] }], 2, (i, a, c) => o.map((v, k) => v + u[k] * a + w[k] * c + n[k] * (i ? -R : 0)), false, T));
    }));
  }
  // Сечение вдоль пути в плоскости XY: сечение стоит поперёк пути, x — вбок, y — вверх (Z)
  function frames(path) {
    const pts = path.pts.filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 1e-3), cl = path.closed && pts.length > 3; if (cl) pts.pop();
    const n = pts.length, d = i => { const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    return { n, cl, F: pts.map((p, i) => {
      const b = cl || i < n - 1 ? d(i) : d(i - 1), a = cl || i ? d((i - 1 + n) % n) : b, t = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(...t) || 1, u = [t[0] / l, t[1] / l], k = Math.max(0.2, u[0] * b[0] + u[1] * b[1]);
      return { p, s: [-u[1] / k, u[0] / k] };                // в углах сечение растягивается по биссектрисе
    }) };
  }
  function along(x) {
    const S = rings(contour(val(x, 'Contour'))), W = chains(contour(val(x, 'Trajectory'), true)); if (!S.length || !W.length) return [];
    return W.flatMap(w => { const { n, cl, F } = frames(w); return n < 2 ? [] : outward(sweep(S, n, (i, a, b) => [F[i].p[0] + F[i].s[0] * a, F[i].p[1] + F[i].s[1] * a, b], cl, T)); });
  }
  function turned(x) {
    const S = rings(contour(val(x, 'Contour'))), n = 32; if (!S.length) return [];
    return outward(sweep(S, n, (i, a, b) => [a * Math.cos(i / n * 2 * Math.PI), b, a * Math.sin(i / n * 2 * Math.PI)], true, T));
  }
  function ball(x) { const r = val(x, 'Radius', 0), S = [{ outer: Array.from({ length: 13 }, (_, i) => { const a = (i / 12 - 0.5) * Math.PI; return [r * Math.cos(a), r * Math.sin(a)]; }), holes: [] }]; return r > 0 ? outward(sweep(S, 24, (i, a, b) => [a * Math.cos(i / 12 * Math.PI), b, a * Math.sin(i / 12 * Math.PI)], true, T)) : []; }

  // Пазы и выемки панели: сечение вдоль пути или контур с глубиной. Front — на лицевой пласти (Z = толщина)
  function carve(c, th, clad) {
    const con = contour(val(c, 'Contour'), true), way = contour(val(c, 'Trajectory'), true), front = !!val(c, 'Front', false), E = 0.02; if (!con.length) return [];
    if (!way.length) { const g = val(c, 'Thickness', 0); if (!g) return []; const lo = front ? th - Math.abs(g) : -clad - 1, hi = front ? th + clad + 1 : Math.abs(g); return slab(rings(con), lo, hi); }
    const S = rings(con); if (!S.length) return [];
    S.forEach(s => [s.outer, ...s.holes].forEach(r => r.forEach(q => { if (Math.abs(q[1]) < 0.05) q[1] -= 1; else if (Math.abs(q[1] - th) < 0.05) q[1] += 1; })));   // край паза чуть за пласть: срез без плёнки
    return chains(way).flatMap(w => { const { n, cl, F } = frames(w); if (n < 2) return []; const D = i => { const a = F[Math.max(0, i - 1)].p, b = F[Math.min(n - 1, i + 1)].p, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
      return outward(sweep(S, n, (i, a, b) => { const e = cl ? 0 : i === 0 ? -E : i === n - 1 ? E : 0, d = e ? D(i) : [0, 0]; return [F[i].p[0] + F[i].s[0] * a + d[0] * e, F[i].p[1] + F[i].s[1] * a + d[1] * e, b]; }, cl, T)); });
  }

  const addPart = (x, kind, buy, path, fi, m, mesh) => {
    const mat = matOf(val(x, 'Mat', mesh && mesh.mat || '')), rec = { k: kind, name: clean(val(x, 'Name')), des: clean(val(x, 'Des')), pos: String(val(x, 'ArtPos', '')), mat, t: 0, c: [], m: m.slice(0, 3).map(r2).concat(m.slice(3).map(r5)), gab: null, path }; let P = [];
    if (kind === 'p') {
      const th = rec.t = r2(val(x, 'Thick', 16)); rec.c = contour(val(x, 'Contour')); if (!rec.c.length) return [];
      const pl = (kid(x, 'Plastics') || { c: [] }).c, cuts = (kid(x, 'Cuts') || { c: [] }).c.filter(c => c.c.length), xy = rec.c.flatMap(e => points(e)), b = [Math.min(...xy.map(q => q[0])), Math.min(...xy.map(q => q[1])), Math.max(...xy.map(q => q[0])), Math.max(...xy.map(q => q[1]))];
      rec.w = r2(b[2] - b[0]); rec.h = r2(b[3] - b[1]);
      let lo = 0, hi = th; const clad = pl.map(q => { const t = val(q, 'Thick', 0), o = val(q, 'TexDir', 0); val(q, 'Side', 0) ? lo -= t : hi += t; const r = { m: matOf(val(q, 'Mat')), t: r2(t) }; if (o) r.o = o; note(r.m); return r; });
      let A = null; const bent = val(x, 'Bent') && contour(val(x, 'BentContour'), true);
      if (bent && bent.length) A = bend(rec.c, bent, th, b);
      else if (clad.length || cuts.length) {
        const S = rings(rec.c); if (S.length) { A = slab(S, lo, hi);
          for (const c of cuts) { try { const B = carve(c, th, Math.max(hi - th, -lo)); if (B.length && B.length < 900) A = cutUp(A, [B]); } catch (e) { console.warn('паз', e); } } }
      }
      if (A && A.length) { const q = toMesh(A); q.v = q.v.map(r2); if (q.f.length) Object.assign(rec, share(q)); P = A.flatMap(p => p.v); }
      else for (const [a, c] of xy) P.push([a, c, 0], [a, c, th]);
      const bt = (kid(x, 'Butts') || { c: [] }).c.map(q => { const mt = matOf(val(q, 'Mat')), w = mt.match(/(\d+(?:[.,]\d+)?)\s*[*xх×/]\s*(\d+(?:[.,]\d+)?)/i), t = r2(val(q, 'Thick', 0)); note(mt); return { a: r2(val(q, 'Allowance', 0)), e: val(q, 'Elem', -1), mat: mt, sign: clean(val(q, 'Sign')), t, w: r2(val(q, 'Width', w ? Math.max(+w[1].replace(',', '.'), +w[2].replace(',', '.')) : 0)) }; });
      if (bt.length) rec.butts = bt; if (clad.length) { rec.plast = clad.map(q => q.m); rec.clad = clad; }
      if (cuts.length) rec.cuts = cuts.map(q => String(val(q, 'Name', 'паз'))); if (val(x, 'TexDir', 0)) rec.grain = val(x, 'TexDir');
    } else if (kind === 'x') {
      rec.t = r2(val(x, 'Thickness', 20)); rec.c = contour(val(x, 'Contour')); const clip = (kid(x, 'ClipPlanes') || { c: [] }).c.length;
      const A = extrude(x); if (!A.length) return []; P = A.flatMap(p => p.v); if (clip || rings(rec.c).length > 1) Object.assign(rec, share(toMesh(A)));
    } else { if (!mesh || !mesh.f.length) return []; Object.assign(rec, share({ v: mesh.v, f: mesh.f })); for (let i = 0; i < mesh.v.length; i += 3) P.push([mesh.v[i], mesh.v[i + 1], mesh.v[i + 2]]); }
    note(mat); P = P.map(q => pt(m, ...q)); rec.gab = boxOf(P).map(r2);
    if (st.node >= 0) rec.nd = st.node; if (st.anim >= 0) rec.an = st.anim; if (buy) { rec.buy = 1; rec.fi = fi; } else if (st.pos.length && rec.pos) rec.hp = st.pos.concat(rec.pos).join('.');
    parts.push(rec); return P;
  };
  // Гнутая панель: контур — развёртка, BentContour — линия гиба в плоскости XZ (x развёртки идёт вдоль неё)
  function bend(c, line, th, b) {
    const w = chains(line)[0]; if (!w) return null; const S = rings(c); if (S.length !== 1 || S[0].holes.length) return null;
    const pts = w.pts, len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = len[len.length - 1]; if (Math.abs(L - (b[2] - b[0])) > 5) return null;
    const { F, n } = frames({ pts, closed: false }), y0 = b[1], y1 = b[3]; if (n !== pts.length) return null;
    return outward(sweep([{ outer: [[0, y0], [th, y0], [th, y1], [0, y1]], holes: [] }], n, (i, a, y) => [F[i].p[0] + F[i].s[0] * a, y, F[i].p[1] + F[i].s[1] * a], false, T));
  }

  const kitOf = x => { const cnt = new Map(); (function go(o, d) { for (const c of (kid(o, 'Objs') || { c: [] }).c) { if (val(c, 'Vis') === false) continue; const t = val(c, 'Type'), n = clean(val(c, 'Name')); if ((t === 3001 || t === 4001 || t === 4004) && n) cnt.set(n, (cnt.get(n) || 0) + 1); else if (d < 8) go(c, d + 1); } })(x, 0); return [...cnt].slice(0, 40); };
  const info = (x, rec) => { if (st.node >= 0) rec.nd = st.node; const k = kitOf(x); if (k.length) rec.kit = k; return rec; };
  const addHoles = (e, m, fi) => {
    for (const h of (kid(e, 'Holes') || { c: [] }).c) {
      const dia = r2(val(h, 'Radius', 0) * 2); if (!(dia > 0)) continue;
      const p = pt(m, val(h, 'X', 0), val(h, 'Y', 0), val(h, 'Z', 0)), d = dir(m, val(h, 'DirX', 0), val(h, 'DirY', 0), val(h, 'DirZ', 0)), key = p.map(v => Math.round(v * 10)).join('_') + '_' + Math.round(dia * 10) + '_' + d.map(v => Math.round(v * 10)).join('');
      if (seen.has(key)) continue; seen.add(key); holes.push({ p: p.map(r2), d: d.map(v => Math.round(v * 1e4) / 1e4 || 0), dia, dep: r2(val(h, 'Depth', 0)), f: fi });
    }
  };
  // Каждый узел возвращает точки в мировых осях — из них габариты изделий и блоков с анимацией
  const walk = async (x, up, path, buy, fi, depth) => {
    if (depth > 40 || val(x, 'Vis') === false) return [];
    if (Date.now() - last > 60) { last = Date.now(); prog && prog(parts.length); await new Promise(r => setTimeout(r)); }
    const t = val(x, 'Type'), nm = clean(val(x, 'Name')), M = mul(up, trans(x));
    if (/^~\$\$\$/.test(val(x, 'Mat', '')) || t === 1001 || (t >= 6000 && t < 10000)) return [];   // рамка, размеры, вспомогательные линии
    if (t === 3001) {
      const e = lib.get(val(x, 'FastID')), f = fasteners.length, rec = info(x, { name: nm, buy: buy ? 1 : 0 }); if (path) rec.path = path; fasteners.push(rec); if (!e) return [];
      addHoles(e, M, f); const lo = ['MinX', 'MinY', 'MinZ'].map(k => val(e, k, 0)), hi = ['MaxX', 'MaxY', 'MaxZ'].map(k => val(e, k, 0)), P = [];
      for (const a of [lo[0], hi[0]]) for (const b of [lo[1], hi[1]]) for (const c of [lo[2], hi[2]]) P.push(pt(M, a, b, c));
      rec.g = boxOf(P).map(r2); const d = kid(e, 'TriData'); if (!d) return P;
      if (FAST_LEG.test(nm)) { const q = triData(d.v); if (q) { let to = fi; if (!(buy && fi >= 0)) { delete rec.g; to = furn.length; furn.push(info(x, { name: nm, type: 'fastener', gab: boxOf(P).map(r2), path })); } addPart(x, 'm', true, path, to, M, q); } return P; }
      const k = val(e, 'FastID'); let i = shapeId.get(k); if (i === undefined) { const q = triData(d.v); i = q && q.f.length < 90000 ? fshapes.push({ v: q.v, f: q.f }) - 1 : -1; shapeId.set(k, i); }
      if (i >= 0) { rec.s = i; rec.m = M.slice(0, 3).map(r2).concat(M.slice(3).map(r5)); } return P;
    }
    if (t === 4002) return addPart(x, 'p', buy, path, fi, M);
    if (t === 2004 || t === 999) return addPart(x, 'x', buy, path, fi, M);
    if (t === 10000) return addPart(x, 'm', buy, path, fi, M, triData(val(x, 'TriData')));
    if (t === 2001 || t === 2002 || t === 2003) return addPart(x, 'm', buy, path, fi, M, toMesh(t === 2001 ? along(x) : t === 2002 ? turned(x) : ball(x)));
    if (t === 1004) { const A = differ(x, UNIT); if (!A || !A.length) return []; const o = (kid(x, 'Objs') || { c: [] }).c[0], mat = val(o, 'Mat', '');
      return addPart({ n: '', v: null, c: x.c.concat({ n: 'Mat', v: val(x, 'Mat', mat), c: [] }) }, 'm', buy, path, fi, M, toMesh(A)); }
    const ks = (kid(x, 'Objs') || { c: [] }).c; if (!ks.length) return [];
    const goods = !buy && (t === 4001 || t === 4004); let b2 = buy, f2 = fi, G = null; if (goods) { b2 = true; f2 = furn.length; G = info(x, { name: nm, type: clean(val(x, 'FurnType')), gab: null, path }); furn.push(G); }
    const sub = path ? path + ' / ' + nm : nm, was = { ...st }, an = kid(x, 'Anim'), kind = val(x, 'SalonType', 0), at = val(an, 'AnimType', 0); let A = null;
    if (kind >= 2 && kind <= 8) A = { t: kind }; else if (at === 1 || at === 2) A = { t: 20 + at };
    const ax = an && ['AxisStart', 'AxisEnd'].map(k => ['x', 'y', 'z'].map(c => val(kid(an, k), c, 0))), dist = ax ? Math.hypot(...ax[0].map((v, i) => v - ax[1][i])) : 0;
    if (A && A.t > 20 && !(dist > 0.5)) A = null; if (A) { st.anim = anims.length; anims.push(A); }
    const ps = clean(val(x, 'ArtPos')), ds = clean(val(x, 'Des')); st.pos = ps && ps !== '0' ? st.pos.concat(ps) : st.pos;
    const nd = { p: st.node, n: nm, k: t === 1002 ? 'l' : t === 4001 ? 'a' : t === 4004 ? 't' : 'b', i: parts.length }; if (b2) nd.buy = 1; if (ps && ps !== '0') nd.pos = ps; if (ds) nd.des = ds; st.node = tree.push(nd) - 1;
    if (t === 1002 && !layers.includes(sub)) layers.push(sub);
    const P = []; for (const c of ks) for (const q of await walk(c, M, sub, b2, f2, depth + 1)) P.push(q);
    if (G && P.length) G.gab = boxOf(P).map(r2);
    if (A) { const l = P.length ? boxOf(P, M) : [0, 0, 0, 1, 1, 1]; Object.assign(A, { name: nm, m: M.slice(0, 3).map(r2).concat(M.slice(3).map(r5)), l: l.map(r2), pa: was.anim });
      if (A.t <= 5 || A.t === 21) { A.ang = r2(val(an, 'Limit', 0)) || 90; A.sh = r2(val(an, 'Shift', 0)); } else if (dist > 0.5) A.dist = r2(dist); if (A.t > 20) A.ax = [...ax[0], ...ax[1]].map(r2); }
    st.anim = was.anim; st.node = was.node; st.pos = was.pos; return P;
  };
  let i = 0; for (const x of kid(doc, 'Model').c) { await walk(x, UNIT, '', false, -1, 0); prog && prog(parts.length, ++i / total); }
  if (!parts.length) throw new Error('В этом файле .b3d нет деталей — сохраните в Базисе модель с мебелью.');
  for (const q of [...meshes, ...fshapes, ...parts.map(p => p.mesh).filter(Boolean)]) if (q.f.length > 90) packMesh(q);
  const art = kid(head, 'Article'), title = clean(val(art, 'Name')) || name;
  return { format: 'bazisqr', v: 1, name: name || title, order: clean(val(art, 'OrderName')), code: '', file: name || title, date: new Date().toISOString(), mats, parts, meshes, anims, animV: 1, holes, fasteners, fshapes, tree, exact: 1, layers: layers.length ? layers : undefined, furn, src: 'b3d' };
}
