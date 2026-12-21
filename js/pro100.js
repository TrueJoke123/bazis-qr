// Импорт из PRO100: «Файл → Экспорт → OBJ…» (галочку «только выбранное» снять).
// OBJ из PRO100: объект на элемент («o 41_Стоевая» — номер_название), метры, Y вверх,
// материалы в .mtl (цвет Kd, текстура map_Kd, прозрачность d). Шкафов (групп) в OBJ нет —
// собираем их сами: касающиеся корпусные детали, идущие в выгрузке рядом (PRO100 пишет группу подряд).

const R = v => Math.round(v * 10) / 10;                     // мм, 0.1
const isEdge = n => /^пвх$|^кромк|^dystans|^дистанц/i.test(n);   // кромка — полосками, дистанцеры PRO100 — служебные точки
const buyRe = /опор|ножк|ручк|мойк|смесит|петл|направл|холод|плит|духов|вытяж|посудом|сушк|дистанц|dystans|kolo|koіo/i;

export function parseMtl(text) {
  const mats = {}; let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim(); if (!l) continue;
    const sp = l.indexOf(' '), k = sp < 0 ? l : l.slice(0, sp), v = sp < 0 ? '' : l.slice(sp + 1).trim();
    if (k === 'newmtl') { cur = mats[v] = { kd: [0.8, 0.8, 0.8], d: 1, map: '' }; continue; }
    if (!cur) continue;
    if (k === 'Kd') cur.kd = v.split(/\s+/).map(Number);
    else if (k === 'd') cur.d = Number(v);
    else if (k === 'Tr') cur.d = 1 - Number(v);
    else if (k === 'map_Kd') cur.map = v.replace(/\\/g, '/').split('/').filter(Boolean).pop() || '';
  }
  return mats;
}

// Текстура → маленькая картинка (для 3D) и её средний цвет (для подписи/спецификации).
async function texInfo(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const s = Math.min(1, 256 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data; let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < px.length; i += 16) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; }
    const hex = x => Math.round(x / n).toString(16).padStart(2, '0');
    return { tex: c.toDataURL('image/jpeg', 0.8), c: '#' + hex(r) + hex(gg) + hex(b) };
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

const toHex = kd => '#' + kd.slice(0, 3).map(x => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');

// Объекты OBJ: имя, вершины (мм) и треугольники (индексы в общий массив вершин), материал.
function parseObj(text, onProgress) {
  const V = [], objs = []; let cur = null, mtl = '';
  let pos = 0, line = 0; const len = text.length;
  while (pos < len) {
    let e = text.indexOf('\n', pos); if (e < 0) e = len;
    const c0 = text.charCodeAt(pos), c1 = text.charCodeAt(pos + 1);
    if (c0 === 118 && c1 === 32) {                           // 'v '
      const p = text.slice(pos + 2, e).trim().split(/\s+/);
      V.push(+p[0] * 1000, +p[1] * 1000, +p[2] * 1000);
    } else if (c0 === 102 && c1 === 32) {                    // 'f '
      if (!cur) { cur = { name: '', f: [], mtl }; objs.push(cur); }
      const p = text.slice(pos + 2, e).trim().split(/\s+/).map(t => { const i = parseInt(t, 10); return i < 0 ? V.length / 3 + i : i - 1; });
      for (let k = 1; k + 1 < p.length; k++) cur.f.push(p[0], p[k], p[k + 1]);
    } else if (c0 === 111 && c1 === 32) {                    // 'o '
      cur = { name: text.slice(pos + 2, e).trim(), f: [], mtl }; objs.push(cur);
    } else if (text.startsWith('usemtl ', pos)) {
      mtl = text.slice(pos + 7, e).trim(); if (cur && !cur.f.length) cur.mtl = mtl; else if (cur) { cur = { name: cur.name, f: [], mtl }; objs.push(cur); }
    }
    pos = e + 1;
    if (++line % 200000 === 0 && onProgress) onProgress(pos / len);
  }
  // Один элемент мог распасться на куски по материалам — склеиваем по имени подряд.
  const merged = [];
  for (const o of objs) {
    if (!o.f.length) continue;
    const last = merged[merged.length - 1];
    if (last && last.name === o.name && o.name) { last.f.push(...o.f); last.mtls.add(o.mtl); }
    else merged.push({ name: o.name, f: o.f, mtls: new Set([o.mtl]), mtl: o.mtl });
  }
  return { V, objs: merged };
}

// Сетка элемента: сварить вершины (0.1 мм), габарит.
function weld(V, f) {
  const map = new Map(), v = [], ff = [];
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const i of f) {
    const x = R(V[i * 3]), y = R(V[i * 3 + 1]), z = R(V[i * 3 + 2]), k = x + ',' + y + ',' + z;
    let j = map.get(k);
    if (j == null) {
      j = v.length / 3; map.set(k, j); v.push(x, y, z);
      if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z;
      if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z;
    }
    ff.push(j);
  }
  // Вырожденные треугольники выбрасываем.
  const out = [];
  for (let i = 0; i < ff.length; i += 3) if (ff[i] !== ff[i + 1] && ff[i + 1] !== ff[i + 2] && ff[i] !== ff[i + 2]) out.push(ff[i], ff[i + 1], ff[i + 2]);
  return { v, f: out, mn, mx };
}

// Прямоугольная панель вдоль осей: все вершины в углах габарита.
function isBox(w) {
  if (w.v.length / 3 > 64) return false;
  for (let i = 0; i < w.v.length; i += 3) for (let k = 0; k < 3; k++) {
    const x = w.v[i + k]; if (Math.abs(x - w.mn[k]) > 0.3 && Math.abs(x - w.mx[k]) > 0.3) return false;
  }
  return true;
}

// Сетка «покупного» в сжатом виде { qv, qf } (как у скрипта Базиса 4.15+, разбирает model.js unpackMesh):
// координаты в 0,01 мм, разности, VLQ-строка. Строку база пишет в десятки раз быстрее, чем массив чисел —
// большие кухни из PRO100 сохранялись дольше лимита сервера.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function vlq(vals) {
  let s = '';
  for (const x of vals) {
    let n = x < 0 ? -2 * x + 1 : 2 * x;
    do { let d = n % 32; n = Math.floor(n / 32); if (n > 0) d |= 32; s += B64[d]; } while (n > 0);
  }
  return s;
}
export function packMesh(m) {
  const q = m.v.map(x => Math.round(x * 100)), dv = q.map((x, i) => i < 3 ? x : x - q[i - 3]);
  const df = m.f.map((x, i) => i ? x - m.f[i - 1] : x);
  return { qv: vlq(dv), qf: vlq(df) };
}

export async function importPro100(files, onProgress = () => {}) {
  const list = [...files];
  const objF = list.find(f => /\.obj$/i.test(f.name));
  if (!objF) throw new Error('Нужен файл .obj — в PRO100: Файл → Экспорт → OBJ… (снимите «только выбранное»).');
  const mtlF = list.find(f => /\.mtl$/i.test(f.name));
  const imgs = new Map(list.filter(f => /\.(jpe?g|png|bmp|gif|webp)$/i.test(f.name)).map(f => [f.name.toLowerCase(), f]));
  onProgress('Читаю OBJ…', 0.02);
  const text = await objF.text();
  const { V, objs } = parseObj(text, p => onProgress('Читаю OBJ…', 0.02 + p * 0.4));
  const mtlDefs = mtlF ? parseMtl(await mtlF.text()) : {};

  // Материалы: имя — по текстуре (в PRO100 текстура = декор), иначе по цвету.
  onProgress('Материалы и текстуры…', 0.45);
  const mats = {}, matName = {};
  for (const [id, m] of Object.entries(mtlDefs)) {
    const base = m.map ? m.map.replace(/\.[a-z]+$/i, '').replace(/^[\d.]+\)\s*/, '').replace(/[.\s]+$/, '').trim() : '';
    let name = base && !/^[0-9a-z]{16,}$/i.test(base) && !/^\d+$/.test(base) ? base : (m.d < 0.6 ? 'Стекло' : 'Материал ' + id.replace(/\D/g, ''));
    if (m.d < 0.6 && !/стекл/i.test(name)) name = 'Стекло ' + name;
    while (Object.values(matName).includes(name) && matName[id] !== name) name += '*';
    matName[id] = name;
    const info = { c: toHex(m.kd), cu: 0, tw: 600, th: 600 };
    if (m.d < 1) info.tr = Math.round((1 - m.d) * 100) / 100;
    const img = m.map && imgs.get(m.map.toLowerCase());
    if (img) { const t = await texInfo(img); if (t) { info.tex = t.tex; info.c = t.c; } }
    mats[name] = info;
  }

  onProgress('Детали…', 0.55);
  const parts = [], meshes = [], meshKey = new Map();
  let n = 0;
  for (let oi = 0; oi < objs.length; oi++) {
    const o = objs[oi];
    const name = (o.name.replace(/^\d+_?/, '') || '').trim();
    if (isEdge(name)) continue;
    const w = weld(V, o.f); if (!w.f.length) continue;
    const s = [w.mx[0] - w.mn[0], w.mx[1] - w.mn[1], w.mx[2] - w.mn[2]];
    const gab = [...w.mn, ...w.mx].map(R);
    const mat = matName[o.mtl] || 'Материал';
    const t = Math.min(...s);
    const p = { n: ++n, pos: String(n), name: name || 'Фурнитура', des: '', mat, gab, path: '', ord: oi };
    if (isBox(w) && t >= 2.5 && name && !buyRe.test(name)) {
      // Панель: толщина — по самой тонкой оси, контур — прямоугольник в двух других.
      const ti = s.indexOf(t), [ai, bi] = [0, 1, 2].filter(k => k !== ti);
      const ax = [0, 0, 0], ay = [0, 0, 0]; ax[ai] = 1; ay[bi] = 1;
      // z = x × y
      const cr = [ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]];
      const o0 = [w.mn[0], w.mn[1], w.mn[2]];
      if (cr[ti] < 0) o0[ti] = w.mx[ti];                         // ось Z смотрит в −: начало на дальней грани
      const L = R(s[ai]), H = R(s[bi]);
      p.k = 'p'; p.t = R(t); p.w = L; p.h = H;
      p.m = [...o0.map(R), ...ax, ...ay, ...cr];
      p.c = [['L', 0, 0, L, 0], ['L', L, 0, L, H], ['L', L, H, 0, H], ['L', 0, H, 0, 0]];
      p.grain = 0;
    } else {
      // Объёмное (ручки, опоры, мойка, техника) — сеткой в ЛСК с началом в углу габарита.
      const lv = w.v.map((x, i) => R(x - w.mn[i % 3]));
      const key = lv.length + ':' + w.f.length + ':' + lv.slice(0, 60).join(',') + ':' + lv.slice(-30).join(',');
      let mi = meshKey.get(key);
      if (mi == null) { mi = meshes.length; meshes.push({ v: lv, f: w.f }); meshKey.set(key, mi); }
      p.k = 'x'; p.t = R(s[2]); p.mi = mi; p.c = [];
      p.m = [w.mn[0], w.mn[1], w.mn[2], 1, 0, 0, 0, 1, 0, 0, 0, 1].map(R);
      if (!name || buyRe.test(name) || s.some(x => x < 2.5)) p.buy = 1;
    }
    parts.push(p);
    if (oi % 50 === 0) onProgress('Детали…', 0.55 + 0.3 * oi / objs.length);
  }

  // Шкафы. Групп в OBJ нет, но PRO100 выгружает элементы шкаф за шкафом. Идём по порядку:
  // деталь остаётся в текущем шкафу, если в основном лежит внутри его габарита (или шкаф
  // только начат и она его касается); иначе — ищем шкаф, внутри которого она лежит, или
  // начинаем новый. Мелкие группы (фасады, фальшпанели, карнизы) потом приклеиваем к
  // шкафу с наибольшей площадью касания.
  onProgress('Собираю шкафы…', 0.88);
  const panels = parts.filter(p => !p.buy);
  const touch = (a, b, e = 2) => a[0] - e <= b[3] && b[0] - e <= a[3] && a[1] - e <= b[4] && b[1] - e <= a[4] && a[2] - e <= b[5] && b[2] - e <= a[5];
  const inside = (g, B, e = 2) => {           // доля объёма детали внутри габарита (с запасом e)
    let v = 1, iv = 1;
    for (let i = 0; i < 3; i++) {
      const d = Math.max(g[i + 3] - g[i], 0.1);
      v *= d; iv *= Math.max(0, Math.min(g[i + 3], B[i + 3] + e) - Math.max(g[i], B[i] - e));
    }
    return iv / v;
  };
  const contact = (g, B, e = 3) => {          // площадь касания/пересечения (по двум наибольшим сторонам)
    if (!touch(g, B, e)) return 0;
    const d = [0, 1, 2].map(i => Math.max(0, Math.min(g[i + 3], B[i + 3] + e) - Math.max(g[i], B[i] - e))).sort((x, y) => y - x);
    return d[0] * d[1];
  };
  const grow = (B, g) => { for (let i = 0; i < 3; i++) { B[i] = Math.min(B[i], g[i]); B[i + 3] = Math.max(B[i + 3], g[i + 3]); } };
  // Корпусные детали (без фасадов) связываем, если они касаются гранью и идут в выгрузке
  // рядом (≤ 6 корпусных деталей между ними): соседние шкафы касаются, но выгружены порознь.
  const faceRe = /фасад|фальш|карниз|цокол/i;
  const body = panels.filter(p => !faceRe.test(p.name));
  const par = body.map((_, i) => i), root = i => (par[i] === i ? i : (par[i] = root(par[i])));
  const face = (a, b) => {                    // касание/пересечение по площади, а не по ребру
    if (!touch(a, b, 1)) return false;
    const d = [0, 1, 2].map(i => Math.min(a[i + 3], b[i + 3]) - Math.max(a[i], b[i])).sort((x, y) => y - x);
    return d[0] > 5 && d[1] > 1;
  };
  for (let i = 0; i < body.length; i++) for (let j = i + 1; j < body.length && j <= i + 6; j++)
    if (face(body[i].gab, body[j].gab)) par[root(i)] = root(j);
  const gm = new Map();
  body.forEach((p, i) => { const r = root(i); if (!gm.has(r)) gm.set(r, { g: [], b: [...p.gab] }); const x = gm.get(r); x.g.push(p); grow(x.b, p.gab); });
  let groups = [...gm.values()];
  const loose = panels.filter(p => faceRe.test(p.name));
  if (loose.length) groups.push({ g: loose, b: [0, 0, 0, 0, 0, 0] });
  // Каркас шкафа — группа, где есть боковина/стойка/дно; остальное (фасады, карнизы,
  // одиночки) приклеиваем к каркасу с наибольшим касанием.
  const carcRe = /бок|стоев|стойк|дно|крыш/i;
  const isCarc = x => x.g.length >= 3 && x.g.filter(p => carcRe.test(p.name)).length >= 2;
  const carc = groups.filter(isCarc);
  for (const x of groups) if (!isCarc(x) && carc.length) {
    for (const p of x.g) {
      let best = null, bs = 0;
      for (const c of carc) { const s2 = contact(p.gab, c.b, 25); if (s2 > bs) { bs = s2; best = c; } }
      if (best) { best.g.push(p); x.g = x.g.filter(q => q !== p); }
    }
  }
  groups = groups.filter(x => x.g.length);
  // Нумерация шкафов слева направо, сверху вниз — как смотрят на изделие.
  const gl = groups.map(({ g }) => {
    const b = g.reduce((a, p) => [Math.min(a[0], p.gab[0]), Math.min(a[1], p.gab[1]), Math.min(a[2], p.gab[2]), Math.max(a[3], p.gab[3]), Math.max(a[4], p.gab[4]), Math.max(a[5], p.gab[5])], [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    return { g, b };
  }).sort((a, b) => (b.b[1] > 1200) - (a.b[1] > 1200) || (a.b[0] + a.b[2]) - (b.b[0] + b.b[2]));
  const blocks = [];
  let k = 0;
  for (const { g, b } of gl) {
    const single = !isCarc({ g });
    const nm = single ? 'Отдельные детали' : 'Шкаф ' + (++k);
    g.forEach(p => { p.path = 'PRO100 / ' + nm; });
    if (!single) blocks.push({ nm, b });
  }
  // Покупное — в шкаф, которого касается (или в «Фурнитура и техника»).
  for (const p of parts) if (p.buy) {
    let bl = null, bs = 0;
    for (const x of blocks) { const s2 = contact(p.gab, x.b) + (inside(p.gab, x.b) > 0.5 ? 1e9 : 0); if (s2 > bs) { bs = s2; bl = x; } }
    p.path = 'PRO100 / ' + (bl ? bl.nm : 'Фурнитура и техника');
  }
  for (const p of parts) delete p.ord;

  const name = objF.name.replace(/\.obj$/i, '');
  const data = {
    v: 1, format: 'bazisqr', source: 'pro100', id: 'pro100-' + name, name, file: name, order: '', code: '',
    date: new Date().toISOString(), parts, meshes: meshes.map(packMesh), mats, holes: [], fasteners: [], furn: []
  };
  onProgress('Готово', 1);
  return { name, data, count: parts.filter(p => !p.buy).length };
}
