// Импорт из SketchUp. В SketchUp: «Файл → Экспорт → 3D-модель…» → COLLADA (.dae) — лучший вариант:
// сохраняются группы, компоненты и их названия, единицы и текстуры. Подходят и OBJ (.obj + .mtl), glTF (.glb/.gltf).
// Деталь = группа или компонент с гранями. Прямоугольная панель (в т.ч. повёрнутая) становится панелью
// сайта (чертёж, размеры, раскрой); остальное — сеткой. Шкафы (блоки) — по группам верхнего уровня.
import { parseMtl, packMesh } from './pro100.js';

const R = v => Math.round(v * 10) / 10;
const buyRe = /опор|ножк|ручк|мойк|смесит|петл|направл|холод|плит|духов|вытяж|посудом|сушк|handle|knob|leg|hinge|sink/i;
// Безымянные узлы SketchUp и других программ — не названия.
const anon = s => !s || /^(instance_?\d*|group_?\d*|component_?\d*|ID\d+|SketchUp|Model|mesh_?\d*|node_?\d*|object_?\d*|scene|root|RootNode|default|(Группа|Компонент|Group|Component)\s*#?\d*|skp_camera.*)$/i.test(String(s).trim());
const IMG = /\.(jpe?g|png|bmp|gif|webp|tga)$/i;
const base = s => String(s || '').replace(/\\/g, '/').split('/').filter(Boolean).pop() || '';

// Картинка → маленькая текстура для 3D и средний цвет.
function imgInfo(img) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  if (!w || !h) return null;
  const s = Math.min(1, 256 / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
  const px = g.getImageData(0, 0, c.width, c.height).data; let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < px.length; i += 16) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; }
  const hex = x => Math.round(x / n).toString(16).padStart(2, '0');
  return { tex: c.toDataURL('image/jpeg', 0.8), c: '#' + hex(r) + hex(gg) + hex(b) };
}
async function fileInfo(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    return imgInfo(img);
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
const hex3 = (r, g, b) => '#' + [r, g, b].map(x => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');

// Матрицы 4×4 построчно (как в COLLADA).
const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j]; o[i * 4 + j] = s;
  }
  return o;
}
function rotM(x, y, z, deg) {
  const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0,
    t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0, 0, 0, 0, 1];
}

// ---------- COLLADA (.dae) ----------
function readDae(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Файл .dae повреждён или это не COLLADA.');
  const kids = (el, tag) => [...el.children].filter(c => c.localName === tag);
  const kid = (el, tag) => kids(el, tag)[0];
  const byId = new Map();
  for (const el of doc.getElementsByTagName('*')) { const id = el.getAttribute('id'); if (id) byId.set(id, el); }
  const ref = u => byId.get(String(u || '').replace(/^#/, ''));
  const nums = el => (el ? el.textContent.trim().split(/\s+/).filter(Boolean).map(Number) : []);
  const asset = doc.getElementsByTagName('asset')[0];
  const unitEl = asset && kid(asset, 'unit'), upEl = asset && kid(asset, 'up_axis');
  const unit = unitEl && +unitEl.getAttribute('meter') || 1;
  const up = upEl ? upEl.textContent.trim() : 'Y_UP';
  // Мир сайта: мм, Y вверх, Z к зрителю. SketchUp: Z вверх, Y — вглубь.
  const k = unit * 1000;
  const toW = up === 'Z_UP' ? (x, y, z) => [x * k, z * k, -y * k] : up === 'X_UP' ? (x, y, z) => [-y * k, x * k, z * k] : (x, y, z) => [x * k, y * k, z * k];

  // Материалы: id → { name, c, tr, img }.
  const mats = new Map();
  const matOf = id => {
    if (mats.has(id)) return mats.get(id);
    const m = byId.get(id); let out = { name: m && m.getAttribute('name') || id, c: '#cccccc', tr: 0, img: '' };
    const ie = m && kid(m, 'instance_effect'), fx = ie && ref(ie.getAttribute('url'));
    if (fx) {
      const tech = fx.getElementsByTagName('technique')[0];
      const sh = tech && [...tech.children].find(c => /^(lambert|phong|blinn|constant)$/.test(c.localName));
      const dif = sh && kid(sh, 'diffuse');
      const col = dif && kid(dif, 'color'), tex = dif && kid(dif, 'texture');
      if (col) { const v = nums(col); out.c = hex3(v[0], v[1], v[2]); }
      if (tex) {
        // texture → sampler2D → surface → image → файл
        const np = sid => [...fx.getElementsByTagName('newparam')].find(p => p.getAttribute('sid') === sid);
        let id = tex.getAttribute('texture'), s = np(id);
        if (s) { const src = s.getElementsByTagName('source')[0]; const su = src && np(src.textContent.trim()); const init = su && su.getElementsByTagName('init_from')[0]; if (init) id = init.textContent.trim(); }
        const im = byId.get(id), init = im && im.getElementsByTagName('init_from')[0];
        out.img = base(decodeURIComponent((init ? init.textContent : id).trim()));
      }
      const tp = sh && kid(sh, 'transparent'), ty = sh && kid(sh, 'transparency');
      if (tp && kid(tp, 'color')) {
        const v = nums(kid(tp, 'color')), f = ty ? +nums(kid(ty, 'float'))[0] || 1 : 1;
        const op = (tp.getAttribute('opaque') || 'A_ONE') === 'RGB_ZERO' ? 1 - (v[0] + v[1] + v[2]) / 3 * f : (v[3] == null ? 1 : v[3]) * f;
        if (op < 0.99) out.tr = Math.round((1 - Math.max(0, op)) * 100) / 100;
      }
    }
    mats.set(id, out); return out;
  };

  // Сетка: список { pos[], tri[], sym } по примитивам.
  const geoCache = new Map();
  const geom = g => {
    if (geoCache.has(g)) return geoCache.get(g);
    const out = [], mesh = kid(g, 'mesh');
    if (mesh) {
      const src = new Map();
      for (const s of kids(mesh, 'source')) {
        const fa = s.getElementsByTagName('float_array')[0], acc = s.getElementsByTagName('accessor')[0];
        src.set(s.getAttribute('id'), { a: nums(fa), st: acc ? +acc.getAttribute('stride') || 3 : 3 });
      }
      const vert = kid(mesh, 'vertices');
      let posSrc = null;
      if (vert) for (const inp of kids(vert, 'input')) if (inp.getAttribute('semantic') === 'POSITION') posSrc = src.get(inp.getAttribute('source').slice(1));
      for (const pr of [...mesh.children].filter(c => /^(triangles|polylist|polygons|trifans|tristrips)$/.test(c.localName))) {
        const ins = kids(pr, 'input'); let off = 0, stride = 0, ps = posSrc;
        for (const inp of ins) {
          const o = +inp.getAttribute('offset') || 0; stride = Math.max(stride, o + 1);
          const sem = inp.getAttribute('semantic');
          if (sem === 'VERTEX') off = o;
          else if (sem === 'POSITION') { off = o; ps = src.get(inp.getAttribute('source').slice(1)); }
        }
        if (!ps) continue;
        const polys = [];
        if (pr.localName === 'polygons') for (const p of kids(pr, 'p')) polys.push(nums(p));
        else if (pr.localName === 'triangles') { const p = nums(kid(pr, 'p')); for (let i = 0; i + 3 * stride <= p.length; i += 3 * stride) polys.push(p.slice(i, i + 3 * stride)); }
        else if (pr.localName === 'polylist') {
          const vc = nums(kid(pr, 'vcount')), p = nums(kid(pr, 'p')); let i = 0;
          for (const n of vc) { polys.push(p.slice(i, i + n * stride)); i += n * stride; }
        } else for (const p of kids(pr, 'p')) polys.push(nums(p));
        const tri = [];
        for (const p of polys) {
          const idx = []; for (let i = off; i < p.length; i += stride) idx.push(p[i]);
          if (pr.localName === 'tristrips') { for (let i = 0; i + 2 < idx.length; i++) tri.push(...(i % 2 ? [idx[i + 1], idx[i], idx[i + 2]] : [idx[i], idx[i + 1], idx[i + 2]])); }
          else for (let i = 1; i + 1 < idx.length; i++) tri.push(idx[0], idx[i], idx[i + 1]);
        }
        out.push({ pos: ps.a, st: ps.st, tri, sym: pr.getAttribute('material') || '' });
      }
    }
    geoCache.set(g, out); return out;
  };

  const nodeM = el => {
    let M = I4();
    for (const c of el.children) {
      const v = nums(c);
      if (c.localName === 'matrix' && v.length >= 16) M = mul(M, v);
      else if (c.localName === 'translate') M = mul(M, [1, 0, 0, v[0], 0, 1, 0, v[1], 0, 0, 1, v[2], 0, 0, 0, 1]);
      else if (c.localName === 'rotate') M = mul(M, rotM(v[0], v[1], v[2], v[3]));
      else if (c.localName === 'scale') M = mul(M, [v[0], 0, 0, 0, 0, v[1], 0, 0, 0, 0, v[2], 0, 0, 0, 0, 1]);
    }
    return M;
  };

  const items = [];
  let guard = 0;
  const visit = (el, PM, path, alias, inMat) => {
    if (++guard > 200000) return;
    const M = mul(PM, nodeM(el));
    const own = !anon(alias) ? alias : !anon(el.getAttribute('name')) ? el.getAttribute('name') : '';
    const geos = kids(el, 'instance_geometry'), subs = kids(el, 'node'), insts = kids(el, 'instance_node');
    // Обёртка вставки компонента (только instance_node) — проходим насквозь, имя вставки передаём дальше.
    if (!geos.length && !subs.length && insts.length === 1) {
      const t = ref(insts[0].getAttribute('url')); if (t) visit(t, M, path, own, inMat); return;
    }
    if (geos.length) {
      const it = { name: own, path, P: [], area: new Map() };
      for (const ig of geos) {
        const g = ref(ig.getAttribute('url')); if (!g) continue;
        const bind = new Map();
        for (const im of ig.getElementsByTagName('instance_material')) bind.set(im.getAttribute('symbol'), im.getAttribute('target').replace(/^#/, ''));
        for (const pr of geom(g)) {
          const mid = bind.get(pr.sym) || inMat || pr.sym, mat = mid ? matOf(mid) : null;
          const mn = mat ? mat.name : 'Материал';
          const { pos, st, tri } = pr;
          for (let i = 0; i + 2 < tri.length; i += 3) {
            const q = [];
            for (let j = 0; j < 3; j++) {
              const b = tri[i + j] * st, x = pos[b], y = pos[b + 1], z = pos[b + 2];
              q.push(...toW(M[0] * x + M[1] * y + M[2] * z + M[3], M[4] * x + M[5] * y + M[6] * z + M[7], M[8] * x + M[9] * y + M[10] * z + M[11]));
            }
            it.P.push(...q);
            const a = triArea(q, 0); it.area.set(mn, (it.area.get(mn) || 0) + a);
          }
        }
      }
      if (it.P.length) items.push(it);
    }
    const sub = own && el.localName === 'node' && (subs.length + insts.length) ? [...path, own] : path;
    for (const c of subs) visit(c, M, sub, '', inMat);
    for (const c of insts) { const t = ref(c.getAttribute('url')); if (t) visit(t, M, sub, '', inMat); }
  };
  const vs = doc.getElementsByTagName('instance_visual_scene')[0];
  const scene = (vs && ref(vs.getAttribute('url'))) || doc.getElementsByTagName('visual_scene')[0];
  if (!scene) throw new Error('В файле .dae нет сцены.');
  for (const n of kids(scene, 'node')) visit(n, I4(), [], '', '');
  const matList = new Map();
  for (const m of mats.values()) matList.set(m.name, m);
  return { items, mats: matList };
}

// ---------- OBJ (+ .mtl) ----------
// SketchUp пишет «g Mesh12 Тумба Model» (группы через пробел) и «# File units = millimeters».
function readObj(text, mtlText) {
  const um = /#\s*File units\s*=\s*(\w+)/i.exec(text.slice(0, 2000));
  const U = { meters: 1000, centimeters: 10, millimeters: 1, inches: 25.4, feet: 304.8 };
  let k = um && U[um[1].toLowerCase()];
  const V = []; const items = []; let cur = null, mtl = '';
  const start = nm => {
    let t = nm.trim().split(/\s+/).filter(x => x && x !== 'Model' && !/^Mesh\d+$/i.test(x));
    const name = t.length ? t[t.length - 1] : '';
    cur = { name: anon(name) ? '' : name, path: t.slice(0, -1).filter(x => !anon(x)), P: [], area: new Map(), raw: [] };
    items.push(cur);
  };
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (l.startsWith('v ')) { const p = l.slice(2).trim().split(/\s+/); V.push(+p[0], +p[1], +p[2]); }
    else if (l.startsWith('f ')) {
      if (!cur) start('');
      const p = l.slice(2).trim().split(/\s+/).map(t => { const i = parseInt(t, 10); return i < 0 ? V.length / 3 + i : i - 1; });
      for (let j = 1; j + 1 < p.length; j++) cur.raw.push(p[0], p[j], p[j + 1], mtl);
    } else if (l.startsWith('g ') || l.startsWith('o ')) start(l.slice(2));
    else if (l.startsWith('usemtl ')) mtl = l.slice(7).trim();
  }
  if (!k) {   // единиц нет: по габариту (мебель 0,3–10 м)
    let mx = 0; for (let i = 0; i < V.length; i++) mx = Math.max(mx, Math.abs(V[i]));
    k = mx < 30 ? 1000 : mx < 400 ? 10 : 1;
  }
  const defs = mtlText ? parseMtl(mtlText) : {};
  const mats = new Map();
  for (const [id, m] of Object.entries(defs)) mats.set(id, { name: id, c: hex3(...m.kd), tr: m.d < 1 ? Math.round((1 - m.d) * 100) / 100 : 0, img: m.map || '' });
  const out = [];
  for (const it of items) {
    for (let i = 0; i < it.raw.length; i += 4) {
      const q = [];
      for (let j = 0; j < 3; j++) { const b = it.raw[i + j] * 3; q.push(V[b] * k, V[b + 1] * k, V[b + 2] * k); }
      it.P.push(...q); const mn = it.raw[i + 3] || 'Материал';
      it.area.set(mn, (it.area.get(mn) || 0) + triArea(q, 0));
    }
    delete it.raw;
    if (it.P.length) out.push(it);
  }
  // Одна группа могла распасться на куски по материалам — склеиваем подряд идущие с тем же именем и путём.
  const merged = [];
  for (const it of out) {
    const last = merged[merged.length - 1];
    if (last && it.name && last.name === it.name && last.path.join('/') === it.path.join('/')) {
      last.P.push(...it.P); for (const [m, a] of it.area) last.area.set(m, (last.area.get(m) || 0) + a);
    } else merged.push(it);
  }
  return { items: merged, mats };
}

// ---------- glTF (.glb / .gltf) ----------
async function readGltf(file, files) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const urls = [];
  const man = new THREE.LoadingManager();
  man.setURLModifier(u => {
    if (/^(data|blob):/.test(u)) return u;
    const f = files.get(base(decodeURIComponent(u)).toLowerCase());
    if (!f) return u;
    const b = URL.createObjectURL(f); urls.push(b); return b;
  });
  const buf = await file.arrayBuffer();
  const gl = await new Promise((ok, bad) => new GLTFLoader(man).parse(buf, '', ok, e => bad(new Error('glTF не читается: ' + (e && e.message || e)))));
  const root = gl.scene; root.updateMatrixWorld(true);
  const mats = new Map(), items = [], v = new THREE.Vector3();
  const names = new Map();
  const matName = m => {
    if (names.has(m)) return names.get(m);
    let n = m.name || 'Материал ' + (names.size + 1); while ([...names.values()].includes(n)) n += '*';
    names.set(m, n);
    mats.set(n, { name: n, c: m.color ? '#' + m.color.getHexString() : '#cccccc', tr: m.transparent && m.opacity < 1 ? Math.round((1 - m.opacity) * 100) / 100 : 0, image: m.map && m.map.image || null });
    return n;
  };
  const pathOf = o => { const p = []; for (let x = o.parent; x && x !== root; x = x.parent) if (!anon(x.name)) p.unshift(x.name); return p; };
  root.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    // Несколько примитивов одного узла GLTFLoader кладёт детьми группы — считаем одной деталью.
    const multi = o.parent && o.parent !== root && o.parent.children.length > 1 && o.parent.children.every(c => c.isMesh && !c.children.length) && o.parent.children.every(c => /_\d+$/.test(c.name) || !c.name);
    const owner = multi ? o.parent : o;
    let it = owner._skp;
    if (!it) { it = owner._skp = { name: anon(owner.name) ? '' : owner.name.replace(/_\d+$/, ''), path: pathOf(owner), P: [], area: new Map() }; items.push(it); }
    const g = o.geometry, pos = g.attributes.position, idx = g.index;
    const ml = Array.isArray(o.material) ? o.material : [o.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: idx ? idx.count : pos.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mn = matName(ml[gr.materialIndex || 0] || ml[0]);
      for (let i = gr.start; i + 2 < gr.start + gr.count; i += 3) {
        const q = [];
        for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j).applyMatrix4(o.matrixWorld); q.push(v.x * 1000, v.y * 1000, v.z * 1000); }
        it.P.push(...q); it.area.set(mn, (it.area.get(mn) || 0) + triArea(q, 0));
      }
    }
  });
  urls.forEach(u => URL.revokeObjectURL(u));
  return { items: items.filter(i => i.P.length), mats };
}

function triArea(P, i) {
  const ax = P[i + 3] - P[i], ay = P[i + 4] - P[i + 1], az = P[i + 5] - P[i + 2];
  const bx = P[i + 6] - P[i], by = P[i + 7] - P[i + 1], bz = P[i + 8] - P[i + 2];
  return Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2;
}

// Сварить вершины (0,1 мм) и выбросить вырожденные треугольники.
function weld(P) {
  const map = new Map(), v = [], f = [];
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const id = i => {
    const x = R(P[i]), y = R(P[i + 1]), z = R(P[i + 2]), key = x + ',' + y + ',' + z;
    let j = map.get(key);
    if (j == null) {
      j = v.length / 3; map.set(key, j); v.push(x, y, z);
      const c = [x, y, z]; for (let k = 0; k < 3; k++) { if (c[k] < mn[k]) mn[k] = c[k]; if (c[k] > mx[k]) mx[k] = c[k]; }
    }
    return j;
  };
  for (let i = 0; i + 8 < P.length + 0; i += 9) {
    const a = id(i), b = id(i + 3), c = id(i + 6);
    if (a !== b && b !== c && a !== c) f.push(a, b, c);
  }
  return { v, f, mn, mx };
}

// Прямоугольная панель в любом повороте: нормали граней — ровно три взаимно перпендикулярных направления,
// все вершины — в углах габарита по этим осям. Возвращает оси, начало и размеры.
function boxFrame(w) {
  if (w.v.length / 3 > 64 || w.f.length < 12) return null;
  const dirs = [];
  for (let i = 0; i < w.f.length; i += 3) {
    const a = w.f[i] * 3, b = w.f[i + 1] * 3, c = w.f[i + 2] * 3, V = w.v;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2];
    const vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n);
    if (l < 1e-3) continue; n = n.map(x => x / l);
    const d = dirs.find(d => Math.abs(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]) > 0.9995);
    if (!d) { if (dirs.length >= 3) return null; dirs.push(n); }
  }
  if (dirs.length !== 3) return null;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (Math.abs(dot(dirs[0], dirs[1])) > 1e-3 || Math.abs(dot(dirs[0], dirs[2])) > 1e-3 || Math.abs(dot(dirs[1], dirs[2])) > 1e-3) return null;
  // Ось, близкую к мировой, выравниваем точно (убираем шум округления).
  const ax = dirs.map(d => { const k = d.findIndex(x => Math.abs(x) > 0.99999); if (k < 0) return d; const o = [0, 0, 0]; o[k] = Math.sign(d[k]); return o; })
    .map(d => { const k = d.map(Math.abs).indexOf(Math.max(...d.map(Math.abs))); return d[k] < 0 ? d.map(x => -x) : d; });
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], pr = [];
  for (let i = 0; i < w.v.length; i += 3) {
    const p = [w.v[i], w.v[i + 1], w.v[i + 2]], q = ax.map(a => dot(a, p)); pr.push(q);
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
  }
  for (const q of pr) for (let k = 0; k < 3; k++) if (Math.abs(q[k] - lo[k]) > 0.3 && Math.abs(q[k] - hi[k]) > 0.3) return null;
  return { ax, lo, hi, s: [0, 1, 2].map(k => hi[k] - lo[k]) };
}

const r6 = x => Math.round(x * 1e6) / 1e6;

export async function importSketchup(fileList, onProgress = () => {}) {
  const list = [...fileList];
  const main = list.find(f => /\.dae$/i.test(f.name)) || list.find(f => /\.gl(b|tf)$/i.test(f.name)) || list.find(f => /\.obj$/i.test(f.name));
  if (/\.skp$/i.test((list[0] || {}).name || '') && !main) throw new Error('Файл .skp сайт не читает. В SketchUp: Файл → Экспорт → 3D-модель → COLLADA (.dae), и перетащите сюда .dae вместе с папкой текстур.');
  if (!main) throw new Error('Нужен файл .dae (лучше), .obj или .glb — в SketchUp: Файл → Экспорт → 3D-модель.');
  const files = new Map(list.map(f => [f.name.toLowerCase(), f]));
  onProgress('Читаю ' + main.name + '…', 0.05);
  let r;
  if (/\.dae$/i.test(main.name)) r = readDae(await main.text());
  else if (/\.obj$/i.test(main.name)) { const mf = list.find(f => /\.mtl$/i.test(f.name)); r = readObj(await main.text(), mf ? await mf.text() : ''); }
  else r = await readGltf(main, files);
  if (!r.items.length) throw new Error('В файле нет граней. Проверьте, что экспортируется вся модель (не «только выделенное»).');

  // Материалы и текстуры.
  onProgress('Материалы и текстуры…', 0.35);
  const mats = {};
  for (const [name, m] of r.mats) {
    const info = { c: m.c, cu: 0, tw: 600, th: 600 };
    if (m.tr) info.tr = m.tr;
    let t = null;
    if (m.image) t = imgInfo(m.image);
    else if (m.img) { const f = files.get(m.img.toLowerCase()); if (f) t = await fileInfo(f); }
    if (t) { info.tex = t.tex; info.c = t.c; }
    mats[name] = info;
  }

  onProgress('Детали…', 0.5);
  const parts = [], meshes = [], meshKey = new Map();
  const anyPath = r.items.some(it => it.path.length);
  let n = 0;
  for (let i = 0; i < r.items.length; i++) {
    const it = r.items[i];
    const w = weld(it.P); if (!w.f.length) continue;
    let mat = 'Материал', best = -1;
    for (const [m, a] of it.area) if (a > best) { best = a; mat = m; }
    if (!mats[mat]) mats[mat] = { c: '#cccccc', cu: 0, tw: 600, th: 600 };
    const name = it.name || 'Деталь';
    const path = ['SketchUp', ...(it.path.length ? it.path : [anyPath ? 'Отдельные детали' : 'Изделие'])].join(' / ');
    const p = { n: ++n, pos: String(n), name, des: '', mat, gab: [...w.mn, ...w.mx].map(R), path };
    const bx = boxFrame(w);
    const t = bx ? Math.min(...bx.s) : 0;
    if (bx && t >= 2.5 && it.name && !buyRe.test(name)) {
      const ti = bx.s.indexOf(t), [ai, bi] = [0, 1, 2].filter(k => k !== ti).sort((a, b) => bx.s[b] - bx.s[a]);
      const A = bx.ax[ai], B = bx.ax[bi];
      const cr = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
      const c = [bx.lo[0], bx.lo[1], bx.lo[2]];
      const T = bx.ax[ti]; if (cr[0] * T[0] + cr[1] * T[1] + cr[2] * T[2] < 0) c[ti] = bx.hi[ti];
      const o0 = [0, 1, 2].map(k => c[0] * bx.ax[0][k] + c[1] * bx.ax[1][k] + c[2] * bx.ax[2][k]);
      const L = R(bx.s[ai]), H = R(bx.s[bi]);
      p.k = 'p'; p.t = R(t); p.w = L; p.h = H;
      p.m = [...o0.map(R), ...A.map(r6), ...B.map(r6), ...cr.map(r6)];
      p.c = [['L', 0, 0, L, 0], ['L', L, 0, L, H], ['L', L, H, 0, H], ['L', 0, H, 0, 0]];
      p.grain = 0;
    } else {
      // Объёмное (ручки, опоры, гнутое) — сеткой от угла габарита.
      const s = [w.mx[0] - w.mn[0], w.mx[1] - w.mn[1], w.mx[2] - w.mn[2]];
      const lv = w.v.map((x, j) => R(x - w.mn[j % 3]));
      const key = lv.length + ':' + w.f.length + ':' + lv.slice(0, 60).join(',') + ':' + lv.slice(-30).join(',');
      let mi = meshKey.get(key);
      if (mi == null) { mi = meshes.length; meshes.push({ v: lv, f: w.f }); meshKey.set(key, mi); }
      p.k = 'x'; p.t = R(Math.min(...s)); p.mi = mi; p.c = [];
      p.m = [w.mn[0], w.mn[1], w.mn[2], 1, 0, 0, 0, 1, 0, 0, 0, 1].map(R);
      if (!it.name || buyRe.test(name) || s.some(x => x < 2.5)) p.buy = 1;
    }
    parts.push(p);
    if (i % 50 === 0) onProgress('Детали…', 0.5 + 0.45 * i / r.items.length);
  }
  if (!parts.length) throw new Error('Не нашлось ни одной детали.');
  // Неиспользуемые материалы убираем из списка.
  const used = new Set(parts.map(p => p.mat));
  for (const k of Object.keys(mats)) if (!used.has(k)) delete mats[k];

  const name = main.name.replace(/\.(dae|obj|glb|gltf)$/i, '');
  const data = {
    v: 1, format: 'bazisqr', source: 'sketchup', id: 'skp-' + name, name, file: name, order: '', code: '',
    date: new Date().toISOString(), parts, meshes: meshes.map(packMesh), mats, holes: [], fasteners: [], furn: []
  };
  onProgress('Готово', 1);
  return { name, data, count: parts.filter(p => !p.buy).length };
}
