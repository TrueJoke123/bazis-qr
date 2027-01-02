// «Примерить в комнате»: изделие поверх камеры телефона в настоящем размере.
// Три способа: 'xr' — WebXR (Android, Chrome): телефон сам находит пол и стены; 'cam' — просто камера и датчики поворота (любой телефон, компьютер), размер примерный;
// iPhone — просмотрщик Apple (файл USDZ делается в браузере). На сервер ничего не уходит: снимки комнаты остаются в телефоне.
import * as THREE from 'three';
const V3 = THREE.Vector3, KEY = 'bqr-ar', $ = (s, r = document) => r.querySelector(s);
export const DEF = { sc: 1, place: 'floor', h: 0, room: 0, nofac: 0, mode: 'real', op: 100, light: 100, est: 1, shadow: 55, dims: 0, edges: 0, step: 1, ph: 150, fov: 62, ret: 1 };
let S = null, C = null, A = null, shots = [];
const load = () => { let o = {}; try { o = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* ok */ } return { ...DEF, ...o, sc: 1, h: 0, op: 100 }; };   // размер, высота и прозрачность — каждый раз заново
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* ok */ } };
const mm = m => Math.round(m * 1000);

// Что умеет устройство
export async function arDevice() {
  const ua = navigator.userAgent, app = /KONTURApp/.test(ua), ios = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  let xr = false; try { xr = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-ar'); } catch { /* нет */ }
  const a = document.createElement('a'), ql = ios && !!(a.relList && a.relList.supports && a.relList.supports('ar'));
  return { app, ios, android, xr, ql, phone: ios || android, cam: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) };
}
// Замер проёма против изделия: got и need в мм. Телефон ошибается на 2–3 см, поэтому малый запас — повод перемерить рулеткой
export function fitText(got, need, kind) {
  const d = Math.round(got - need), w = { w: 'Ширина', h: 'Высота', d: 'Глубина' }[kind];
  const t = `${w} проёма ≈ ${got} мм, изделие ${need} мм. `;
  if (d < -30) return { k: 'bad', t: t + `Не войдёт: не хватает ${-d} мм.` };
  if (d < 30) return { k: 'mid', t: t + `Впритык (${d >= 0 ? 'запас' : 'не хватает'} ${Math.abs(d)} мм) — это в пределах ошибки телефона. Перемерьте рулеткой.` };
  return { k: 'ok', t: t + `Войдёт, запас ≈ ${d} мм. Перед изготовлением перемерьте рулеткой.` };
}

// ------------------------------------------------------------ изделие в метрах
function material(src, it, part) {
  const white = S.mode === 'white', m = new THREE.MeshStandardMaterial({ color: white ? 0xf1eeea : src.color ? src.color.clone() : 0xcccccc, map: white ? null : src.map || null, roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
  const hex = src.color ? src.color.getHex() : 0, fin = it && it.fin;
  if (!white) {
    if (fin) { m.metalness = fin.m; m.roughness = fin.r; }
    else if (!src.map && (hex === 0x00ff00 || (src.color && src.color.g > .9 && src.color.r < .2 && src.color.b < .2))) { m.color.set(0xd9dde2); m.metalness = 1; m.roughness = .2; }
    else if (part && part.buy) { m.metalness = Math.max(src.metalness || 0, .6); m.roughness = .35; }
    else if (src.metalness > .6) { m.metalness = 1; m.roughness = .05; }
  }
  const own = src.userData && src.userData.op != null ? src.userData.op : src.opacity, glass = own > .05 && own < .6 && part && /стекл|glass/i.test((part.mat || '') + (part.name || ''));
  let op = S.op / 100; if (S.mode === 'xray') op *= .35; if (glass) op *= Math.max(.25, own);
  if (op < .99) { m.transparent = true; m.opacity = op; m.depthWrite = op > .9; }
  return m;
}
function label(text) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 320; c.height = 88; g.font = '700 50px "GOST A", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0,0,0,.72)'; g.beginPath(); g.roundRect(4, 4, 312, 80, 22); g.fill(); g.fillStyle = '#fff'; g.fillText(text, 160, 46);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(.2, .055, 1); s.renderOrder = 20; return s;
}
const line = (pts, col = 0xa855f7) => { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true })); l.renderOrder = 19; return l; };
const wipe = g => { for (const o of [...g.children]) { g.remove(o); o.traverse(x => { if (x.userData.own && x.geometry) x.geometry.dispose(); const m = x.material; if (m) { if (x.isSprite && m.map) m.map.dispose(); m.dispose(); } }); } };
// Движения фасадов: свои, чтобы открывать в комнате. После выхода 3D-вид прежний
function moversKeep(v) { const was = [...(v.movers || []), ...(v.manual || [])].map(m => [m, m.k]); return () => { for (const [m, k] of was) setK(v, m, k); if (v.fast) v.fast.dirty = true; }; }
function setK(v, m, k) { m.k = k; for (const it of v.moverItems(m)) { v.placeItem(it); it.obj.updateMatrixWorld(true); } }
// G — точка на полу под серединой изделия, вперёд — +Z; внутри inner — детали в мм из 3D-вида
export function buildModel(v) {
  const G = new THREE.Group(), inner = new THREE.Group(), box = new THREE.Box3(), fac = v.facadeSet(), list = [];
  const is = it => it.obj && it.mesh && !v.hidden.has(it.part) && (v.showFurn !== false || !it.part.buy);
  for (const it of v.items) if (is(it) && it.cat !== 'room') { it.mesh.updateWorldMatrix(true, false); if (!it.mesh.geometry.boundingBox) it.mesh.geometry.computeBoundingBox(); box.union(it.mesh.geometry.boundingBox.clone().applyMatrix4(it.mesh.matrixWorld)); }
  if (v.furnBoxes && v.showFurn !== false) for (const m of v.furnBoxes.children) if (!m.material.transparent) box.expandByObject(m);
  if (box.isEmpty()) box.copy(v.bbox);
  const add = (src, mat, it) => { const m = new THREE.Mesh(src.geometry, mat); m.matrixAutoUpdate = false; m.matrix.copy(src.matrixWorld); m.castShadow = true; m.userData = { src, it }; inner.add(m); list.push(m); return m; };
  for (const it of v.items) {
    if (!is(it) || (it.cat === 'room' && !S.room) || (S.nofac && fac.has(it.part)) || (it.mesh.material.opacity < .05 && it.mesh.material.userData.op == null && !v.xray)) continue;
    const m = add(it.mesh, material(it.mesh.material, it, it.part), it); if (it.cat === 'room') m.castShadow = false;
    if (S.mode === 'real') for (const o of it.clads || []) { const L = o.userData.look || {}, k = m.material.clone(); k.map = L.map || null; k.color.set(k.map || !L.col ? '#ffffff' : L.col); add(o, k, it); }
    if (S.edges && !it.part.buy) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(it.mesh.geometry, 30), new THREE.LineBasicMaterial({ color: 0x2b2b2b })); e.matrixAutoUpdate = false; e.matrix.copy(it.mesh.matrixWorld); e.userData = { src: it.mesh, own: true }; inner.add(e); list.push(e); }
  }
  if (v.furnBoxes && v.showFurn !== false) for (const m of v.furnBoxes.children) if (!m.material.transparent) add(m, material(m.material, null, { buy: 1 }), null);
  const f = v.viewDir('front', ''), yaw = Math.atan2(f[0], f[2]), c = box.getCenter(new V3()), z = box.getSize(new V3()), side = Math.abs(f[0]) > Math.abs(f[2]);
  inner.matrixAutoUpdate = false;
  inner.matrix.makeRotationY(-yaw).multiply(new THREE.Matrix4().makeScale(.001, .001, .001)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  G.add(inner);
  return { G, inner, list, w: side ? z.z : z.x, h: z.y, d: side ? z.x : z.z };     // w, h, d — мм
}
const sync = M => { for (const m of M.list) m.matrix.copy(m.userData.src.matrixWorld); M.inner.updateMatrixWorld(true); };
function dims(M) {
  const g = new THREE.Group(), w = M.w / 2000, h = M.h / 1000, d = M.d / 2000, o = .04, t = .015, k = 1 / S.sc;
  const P = (x, y, z) => new V3(x, y, z), zf = d + o * k, xr = w + o * k, T = t * k;
  g.add(line([P(-w, 0, zf), P(w, 0, zf), P(-w, -T, zf), P(-w, T, zf), P(w, -T, zf), P(w, T, zf), P(xr, 0, d), P(xr, h, d), P(xr - T, 0, d), P(xr + T, 0, d), P(xr - T, h, d), P(xr + T, h, d), P(xr, 0, -d), P(xr, 0, d), P(xr, -T, -d), P(xr, T, -d)]));
  for (const [v, p] of [[M.w, P(0, .05 * k, zf)], [M.h, P(xr, h / 2, d)], [M.d, P(xr, .05 * k, 0)]]) { const s = label(Math.round(v) + ''); s.position.copy(p); s.scale.multiplyScalar(k); g.add(s); }
  return g;
}

// ------------------------------------------------------------ окно выбора
const CHIP = (k, list) => `<div class="ar-ch">${list.map(([v, t]) => `<button type="button" data-k="${k}" data-v="${v}" class="${String(S[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
const SW = (k, t) => `<label class="ar-sw"><input type="checkbox" data-k="${k}"${S[k] ? ' checked' : ''}><span>${t}</span></label>`;
const RNG = (k, t, a, b, st, u) => `<label class="ar-rg"><span>${t}</span><input type="range" data-k="${k}" min="${a}" max="${b}" step="${st}" value="${S[k]}"><output>${S[k]}${u}</output></label>`;
function setHtml(kind) {                                   // kind: 'xr' | 'cam' | 'ql'
  const live = kind !== 'ql';
  return `<h4>Размер</h4>${CHIP('sc', [[1, 'Настоящий'], [.5, '1:2'], [.2, '1:5'], [.1, '1:10, на столе']])}
    ${kind === 'cam' ? '' : `<h4>Куда ставить</h4>${CHIP('place', [['floor', 'Пол, стол'], ['wall', 'К стене']])}`}
    <h4>Вид</h4>${CHIP('mode', [['real', 'Материалы'], ['white', 'Белый'], ...(live ? [['xray', 'Прозрачный']] : [])])}
    ${SW('nofac', 'Скрыть фасады')}${SW('room', 'Показать стены из модели')}${SW('dims', 'Размеры Ш × В × Г')}${live ? SW('edges', 'Контуры деталей') + RNG('op', 'Плотность', 20, 100, 5, '%') : ''}
    ${live ? `<h4>Свет и тень</h4>${RNG('light', 'Яркость', 40, 180, 5, '%')}${RNG('shadow', 'Тень на полу', 0, 100, 5, '%')}${kind === 'xr' ? SW('est', 'Свет как в комнате') + SW('ret', 'Метка на полу и стене') : ''}
    <h4>Точное место</h4>${CHIP('step', [[1, 'шаг 1 см'], [5, '5 см'], [20, '20 см']])}${RNG('h', 'Поднять над полом', 0, 250, 1, ' см')}` : ''}
    ${kind === 'cam' ? `<h4>Камера</h4>${RNG('ph', 'Высота телефона', 60, 200, 5, ' см')}${RNG('fov', 'Угол обзора', 45, 85, 1, '°')}<p class="muted">Без точного режима размер примерный: подвиньте «Высоту телефона», пока изделие не встанет на пол.</p>` : ''}
    <button type="button" class="btn sm" data-a="def">Вернуть настройки</button>`;
}
function bindSet(root, kind, done) {
  root.innerHTML = setHtml(kind);
  root.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'def') { S = { ...DEF }; keep(); bindSet(root, kind, done); return done('*'); }
    if (!b.dataset.k) return; const v = b.dataset.v; S[b.dataset.k] = isNaN(+v) ? v : +v; keep(); root.querySelectorAll(`[data-k="${b.dataset.k}"]`).forEach(x => x.classList.toggle('on', x === b)); done(b.dataset.k);
  };
  root.oninput = e => { const i = e.target, k = i.dataset.k; if (!k) return; if (i.type === 'checkbox') S[k] = i.checked ? 1 : 0; else { S[k] = +i.value; const o = i.parentElement.querySelector('output'); o.textContent = o.textContent.replace(/^-?[\d.]+/, i.value); } keep(); done(k); };
}
// c: { viewer, name, url — ссылка клиенту, qrSvg, dialog, closeDialog, toast, copyText, esc }
export async function openAR(c) {
  C = c; S = load(); const D = await arDevice(), link = c.url + (c.url.includes('?') ? '&' : '?') + 'ar=1', kind = D.ql ? 'ql' : D.xr ? 'xr' : 'cam';
  const chrome = D.app ? 'googlechrome://navigate?url=' + encodeURIComponent(link) : '', desk = !D.phone && !D.xr;
  const html = `<h2>Примерить в комнате</h2><div class="ar-d">
    ${desk ? `<p>Наведите камеру телефона на QR-код: изделие «${c.esc(c.name)}» откроется сразу для примерки.</p><div class="qrwrap">${c.qrSvg(link)}</div>` : ''}
    ${D.xr ? '<p>Телефон найдёт пол и поставит изделие в настоящем размере. Можно обойти его вокруг.</p><button type="button" class="btn grad big" data-go="xr">Поставить в комнате</button>' : ''}
    ${D.ql ? '<p>Изделие откроется в просмотре Apple в настоящем размере.</p><a class="btn grad big off" rel="ar" id="arQl"><img alt=""><span>Готовлю…</span></a>' : ''}
    ${D.app && !D.xr ? '<p>Точная примерка работает в браузере Chrome.</p><button type="button" class="btn grad big" data-go="chrome">Открыть в Chrome</button>' : D.android && !D.xr ? '<p>Точной примерки здесь нет: нужен Chrome и телефон с «Сервисами Google Play для AR». Есть простой режим.</p>' : ''}
    ${D.cam ? `<button type="button" class="btn big" data-go="cam">${desk ? 'Попробовать с камерой компьютера' : 'Простой режим через камеру'}</button>${desk ? '' : '<small class="muted">Простой режим: размер примерный, изделие держится на месте, пока вы стоите и поворачиваетесь.</small>'}` : ''}
    <button type="button" class="btn" data-go="copy">Скопировать ссылку на примерку</button>
    ${desk ? '' : '<details><summary>Настройки</summary><div class="ar-set"></div></details>'}
    <div class="ar-sh"></div><p class="err" role="alert"></p></div>`;
  c.dialog(html, box => {
    const err = box.querySelector('.err'), set = box.querySelector('.ar-set');
    let t = 0, n = 0; const ql = box.querySelector('#arQl');
    const make = async () => {
      if (!ql) return; const my = ++n; ql.classList.add('off'); ql.querySelector('span').textContent = 'Готовлю…';
      try { const u = await usdz(); if (my !== n || !ql.isConnected) return; if (ql.href) URL.revokeObjectURL(ql.href.split('#')[0]); ql.href = u + '#allowsContentScaling=0'; ql.classList.remove('off'); ql.querySelector('span').textContent = 'Поставить в комнате'; }
      catch (e) { console.warn('usdz', e); ql.querySelector('span').textContent = 'Не получилось'; err.textContent = 'Модель не подготовилась для просмотра Apple. Попробуйте простой режим.'; }
    };
    if (set) bindSet(set, kind, () => { clearTimeout(t); t = setTimeout(make, 500); });
    if (ql) setTimeout(make, 60);
    drawShots(box.querySelector('.ar-sh'));
    box.querySelectorAll('[data-go]').forEach(b => { b.onclick = async () => {
      const g = b.dataset.go; err.textContent = '';
      if (g === 'copy') return c.toast(await c.copyText(link) ? '✓ Ссылка скопирована' : 'Не удалось скопировать');
      if (g === 'chrome') { location.href = chrome; setTimeout(() => { if (!document.hidden) err.textContent = 'Chrome не открылся. Скопируйте ссылку и вставьте её в Chrome.'; }, 2500); return; }
      b.disabled = true; try { await start(g); } catch (e) { err.textContent = why(e, g); } b.disabled = false;
    }; });
  });
}
const why = (e, g) => /NotAllowed|Permission|denied/i.test(e.name + e.message) ? 'Нет доступа к камере. Разрешите её в настройках браузера для этого сайта.' : /NotFound|Devices/i.test(e.name) ? 'Камера не найдена.' : g === 'xr' ? 'Примерка не запустилась: ' + e.message + '. Попробуйте простой режим.' : 'Камера не запустилась: ' + e.message;
// Файл для iPhone
// iPhone: файл весь текстовый, подробная фурнитура раздувает его до сотен мегабайт — густые сетки упрощаем
const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
function thin(g, cap) {
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index, n = I ? I.count : P.count;
  if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, s = b.getSize(new V3()), big = Math.max(s.x, s.y, s.z) || 1;
  for (let c = big / Math.min(96, Math.max(8, Math.sqrt(cap) * 1.6)); ; c *= 1.4) {
    const cell = new Map(), vert = new Map(), pos = [], nor = [], uv = [], idx = [], at = [0, 0, 0], ce = [0, 0, 0];
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) { const v = I ? I.getX(i + k) : i + k, q = Math.round((P.getX(v) - b.min.x) / c) + 128 * (Math.round((P.getY(v) - b.min.y) / c) + 128 * Math.round((P.getZ(v) - b.min.z) / c)); at[k] = v; let r = cell.get(q); if (r === undefined) cell.set(q, r = v); ce[k] = r; }
      if (ce[0] === ce[1] || ce[1] === ce[2] || ce[0] === ce[2]) continue;
      for (let k = 0; k < 3; k++) { const v = at[k], r = ce[k], key = r * 125 + (N ? Math.round(N.getX(v) * 1.5) + 2 + 5 * (Math.round(N.getY(v) * 1.5) + 2 + 5 * (Math.round(N.getZ(v) * 1.5) + 2)) : 0); let w = vert.get(key); if (w === undefined) { vert.set(key, w = pos.length / 3); pos.push(P.getX(r), P.getY(r), P.getZ(r)); if (N) nor.push(N.getX(v), N.getY(v), N.getZ(v)); if (U) uv.push(U.getX(r), U.getY(r)); } idx.push(w); }
    }
    if (idx.length / 3 > cap && c < big / 3) continue;
    if (!idx.length) return null;
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (N) o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); if (U) o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(idx); if (!N) o.computeVertexNormals(); return o;
  }
}
export function slim(M, budget = 160000) {
  const all = new Map(); for (const m of M.list) if (m.isMesh && !all.has(m.geometry)) all.set(m.geometry, tris(m.geometry));
  let cap = 20000; while (cap > 150 && [...all.values()].reduce((s, n) => s + Math.min(n, cap), 0) > budget) cap *= .8;
  const to = new Map(); for (const [g, n] of all) if (n > cap) to.set(g, thin(g, cap));
  for (const m of M.list) if (to.has(m.geometry)) { const g = to.get(m.geometry); if (g) m.geometry = g; else m.removeFromParent(); }
}
export async function usdz() {
  const { USDZExporter } = await import('three/addons/exporters/USDZExporter.js'), M = buildModel(C.viewer), sc = new THREE.Scene();
  M.G.scale.setScalar(S.sc); if (S.dims) { const g = dims(M); g.traverse(o => { if (o.isSprite) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: o.material.map, side: THREE.FrontSide })); m.position.copy(o.position); m.scale.copy(o.scale); M.G.add(m); } }); }
  slim(M); for (const m of M.list) if (m.material) m.material.side = THREE.FrontSide;
  sc.add(M.G); sc.updateMatrixWorld(true);
  const wall = S.place === 'wall', b = await new USDZExporter().parseAsync(sc, { quickLookCompatible: true, maxTextureSize: 1024, ar: { anchoring: { type: 'plane' }, planeAnchoring: { alignment: wall ? 'vertical' : 'horizontal' } } });
  return URL.createObjectURL(new Blob([b], { type: 'model/vnd.usdz+zip' }));
}

// ------------------------------------------------------------ примерка
const IC = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const UI = kind => `<canvas class="ar-cv"></canvas><div class="ar-top"><button type="button" data-a="x" aria-label="Закрыть">✕</button><div class="ar-tip" role="status"></div></div>
  <div class="ar-pad" hidden><button type="button" data-a="l" aria-label="Влево">←</button><button type="button" data-a="f" aria-label="Дальше">↑</button><button type="button" data-a="b" aria-label="Ближе">↓</button><button type="button" data-a="r" aria-label="Вправо">→</button><button type="button" data-a="tl" aria-label="Повернуть влево">⟲</button><button type="button" data-a="tr" aria-label="Повернуть вправо">⟳</button></div>
  <div class="ar-meas" hidden><div class="ar-ch"><button type="button" data-m="w" class="on">Ширина</button><button type="button" data-m="h">Высота</button><button type="button" data-m="d">Глубина</button></div><button type="button" class="btn grad" data-a="pt">Поставить точку</button><button type="button" class="btn" data-a="mx">Готово</button></div>
  <div class="ar-sheet" hidden><div class="ar-set"></div></div>
  <div class="ar-bar"><button type="button" data-a="put">${IC('<path d="M12 3v11M8 10l4 4 4-4"/><path d="M4 17l8 4 8-4"/>')}<span>Поставить</span></button><button type="button" data-a="open">${IC('<path d="M5 21V4l9-1v19zM14 5h5v15h-5"/><path d="M11 12v1.500"/>')}<span>Открыть</span></button>
  <button type="button" class="ar-ph" data-a="photo" aria-label="Снимок комнаты"><i></i></button>
  ${kind === 'xr' ? `<button type="button" data-a="meas">${IC('<path d="M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2"/>')}<span>Замер</span></button>` : `<button type="button" data-a="pads">${IC('<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>')}<span>Двигать</span></button>`}
  <button type="button" data-a="set">${IC('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100"/>')}<span>Настройки</span></button></div>`;
export async function start(kind) {
  if (A) return; const v = C.viewer, ui = document.createElement('div'); ui.id = 'arUi'; ui.className = kind; ui.innerHTML = UI(kind);
  const tip = (t, k = '') => { const e = $('.ar-tip', ui); e.textContent = t; e.className = 'ar-tip ' + k; };
  const a = { kind, ui, tip, v, placed: false, yaw: 0, y: 0, floorY: 0, pos: new V3(), n: null, anim: [], open: false, hit: null, meas: null, last: performance.now(), want: null };
  let session = null, stream = null, video = null;
  // разрешения — сразу из нажатия, до долгой подготовки
  if (kind === 'xr') session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'local-floor'], optionalFeatures: ['dom-overlay', 'camera-access', 'light-estimation'], domOverlay: { root: ui } });
  else {
    const O = window.DeviceOrientationEvent, ask = O && O.requestPermission ? O.requestPermission().catch(() => '') : null;
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (ask) await ask;
    video = document.createElement('video'); video.playsInline = true; video.muted = true; video.srcObject = stream; video.className = 'ar-video'; ui.prepend(video); video.play().catch(() => {});
  }
  A = a; document.body.append(ui); document.documentElement.classList.add('ar-on'); tip('Готовлю изделие…');
  const back = moversKeep(v); v.render = () => {};           // обычный 3D-вид на это время стоит
  let R = null, M = null, est = null, closed = false, dimG = null, hts = null, htsP = null, listeners = [];
  const on = (t, e, f, o) => { t.addEventListener(e, f, o); listeners.push(() => t.removeEventListener(e, f, o)); };
  const close = () => {
    if (closed) return; closed = true; for (const f of listeners) f(); if (R) { R.setAnimationLoop(null); }
    if (stream) stream.getTracks().forEach(t => t.stop()); if (session) { try { session.end().catch(() => {}); } catch { /* уже закрыта */ } }
    back(); delete v.render; if (v.invalidate) v.invalidate(); if (M) wipe(M.inner); if (dimG) wipe(dimG); if (est) est.dispose(); if (R) { R.dispose(); R.forceContextLoss(); }
    ui.remove(); document.documentElement.classList.remove('ar-on'); A = null; const h = $('.ar-sh'); if (h) drawShots(h); if (C.done) C.done();
  };
  a.close = close; if (session) session.addEventListener('end', close);
  try {
    R = new THREE.WebGLRenderer({ canvas: $('.ar-cv', ui), alpha: true, antialias: true, preserveDrawingBuffer: false }); R.setPixelRatio(Math.min(2, devicePixelRatio)); R.setClearColor(0, 0); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, .05, 60), { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js'), pm = new THREE.PMREMGenerator(R), env = pm.fromScene(new RoomEnvironment(), .04).texture; pm.dispose(); scene.environment = env;
    const hemi = new THREE.HemisphereLight(0xffffff, 0x8f8a84, 1), sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6; sun.shadow.bias = -.0006; scene.add(hemi, sun, sun.target);
    const shMat = new THREE.ShadowMaterial({ opacity: .5 }), floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const ret = new THREE.Group(), ring = new THREE.Mesh(new THREE.RingGeometry(.07, .085, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide })), dot = new THREE.Mesh(new THREE.CircleGeometry(.008, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })); ret.add(ring, dot); ret.matrixAutoUpdate = false; ret.visible = false; scene.add(ret);
    const mg = new THREE.Group(); scene.add(mg);
    const need = () => ({ w: M.w * S.sc, h: M.h * S.sc, d: M.d * S.sc });
    const place = () => {
      const G = M.G; G.scale.setScalar(S.sc); G.rotation.y = a.yaw; G.position.copy(a.pos); G.position.y = a.pos.y + S.h / 100; G.visible = a.placed; G.updateMatrixWorld(true);
      const r = Math.max(M.w, M.d, M.h) / 1000 * S.sc; floor.visible = a.placed && S.shadow > 0; floor.scale.setScalar(r * 4); floor.position.set(a.pos.x, a.pos.y + .001, a.pos.z); shMat.opacity = S.shadow / 100 * .75;
      sun.target.position.copy(G.position); sun.position.copy(G.position).add(new V3(.35, 1, .55).applyAxisAngle(new V3(0, 1, 0), a.yaw).multiplyScalar(r * 2 + .5)); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); const q = sun.shadow.camera; q.left = q.bottom = -r * 1.3; q.right = q.top = r * 1.3; q.near = .01; q.far = r * 6 + 2; q.updateProjectionMatrix();
    };
    const light = () => { const k = S.light / 100, e = est && est.userData.on && S.est; scene.environment = e && est.environment ? est.environment : env; scene.environmentIntensity = .55 * k; hemi.intensity = e ? .25 * k : .9 * k; sun.intensity = 1.5 * k; if (est) est.visible = !!e; };
    const build = () => { if (M) { scene.remove(M.G); wipe(M.inner); } M = buildModel(v); a.M = M; if (dimG) { wipe(dimG); dimG = null; } if (S.dims) { dimG = dims(M); M.G.add(dimG); } scene.add(M.G); place(); light(); };
    const curCam = () => { if (kind !== 'xr') return cam; const x = R.xr.getCamera(); return x.cameras && x.cameras[0] || x; };
    const ray = (x, y) => { const c = curCam(), r = new THREE.Raycaster(); c.updateWorldMatrix(false, false); const o = new V3().setFromMatrixPosition(c.matrixWorld), p = new V3(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, .5).applyMatrix4(c.projectionMatrix.clone().invert()).applyMatrix4(c.matrixWorld); r.set(o, p.sub(o).normalize()); r.camera = c; return r; };
    const eye = () => new V3().setFromMatrixPosition(curCam().matrixWorld), ahead = () => { const d = new V3(0, 0, -1).transformDirection(curCam().matrixWorld); d.y = 0; return d.lengthSq() < 1e-4 ? new V3(0, 0, -1) : d.normalize(); };
    const face = () => { const e = eye(); a.yaw = Math.atan2(e.x - a.pos.x, e.z - a.pos.z); };
    const put = () => {
      if (kind === 'cam') { const d = ahead(), tv = Math.tan(cam.fov * Math.PI / 360), far = Math.min(9, Math.max(.8, M.w / 2000 * S.sc / (tv * cam.aspect) * 1.15, M.h / 2000 * S.sc / tv * 1.3) + M.d / 2000 * S.sc); a.n = null; a.pos.copy(eye()).addScaledVector(d, far); a.pos.y = 0; face(); if (!a.sens) { cam.lookAt(a.pos.x, Math.max(.1, (M.h / 2000 * S.sc + S.h / 100)), a.pos.z); cam.updateMatrixWorld(true); } }
      else {
        const h = a.hit; if (!h) return tip('Поводите телефоном над полом: он ищет поверхность', 'mid');
        if (S.place === 'wall') { if (!h.wall) return tip('Наведите метку на стену', 'mid'); a.n = h.n.clone(); a.yaw = Math.atan2(h.n.x, h.n.z); a.pos.copy(h.p).addScaledVector(h.n, M.d / 2000 * S.sc); a.pos.y = a.floorY; }
        else { if (h.wall) return tip('Это стена. Наведите метку на пол или выберите в настройках «К стене»', 'mid'); a.n = null; a.pos.copy(h.p); a.floorY = h.p.y; face();
          const e = eye(), to = h.p.clone().sub(e).setY(0), need = M.d / 2000 * S.sc + .7, L = to.length(); if (L < need) a.pos.add((L > .01 ? to.multiplyScalar(1 / L) : to.set(-Math.sin(a.yaw), 0, -Math.cos(a.yaw))).multiplyScalar(need - L)); }   // большое изделие — перед человеком, а не вокруг него
      }
      a.placed = true; place(); tip('Потяните — сдвинется, двумя пальцами — повернётся. Нажмите на фасад — откроется.'); $('[data-a=put] span', ui).textContent = 'Место';
    };
    a.put = put;
    const act = {
      x: close, put: () => { if (a.placed && kind === 'xr') { a.placed = false; place(); $('[data-a=put] span', ui).textContent = 'Поставить'; tip(S.place === 'wall' ? 'Наведите метку на стену и нажмите «Поставить»' : 'Наведите метку на пол и нажмите «Поставить»'); } else put(); },
      open: () => { a.open = !a.open; for (const [m, to, del] of v.openPlan(a.open)) a.anim.push({ m, to, at: performance.now() + del }); $('[data-a=open] span', ui).textContent = a.open ? 'Закрыть' : 'Открыть'; if (!v.movers.length && !v.manual.length) tip('У этой модели нет движения фасадов', 'mid'); },
      photo: () => { a.want = true; },
      pads: () => { const p = $('.ar-pad', ui); p.hidden = !p.hidden; }, set: () => { const s = $('.ar-sheet', ui); s.hidden = !s.hidden; if (!s.hidden) { $('.ar-pad', ui).hidden = false; $('.ar-meas', ui).hidden = true; a.meas = null; } else if (kind === 'xr') $('.ar-pad', ui).hidden = true; },
      meas: () => { a.meas = { k: 'w', p: [] }; $('.ar-meas', ui).hidden = false; $('.ar-sheet', ui).hidden = true; $('.ar-pad', ui).hidden = true; wipe(mg); tip('Наведите метку на один край проёма и нажмите «Поставить точку»'); },
      mx: () => { a.meas = null; wipe(mg); $('.ar-meas', ui).hidden = true; tip(''); },
      pt: () => {
        const q = a.meas; if (!q) return; if (!a.hit) return tip('Поверхность ещё не найдена. Поводите телефоном', 'mid'); if (q.p.length > 1) { q.p = []; wipe(mg); }
        q.p.push(a.hit.p.clone()); const s = new THREE.Mesh(new THREE.SphereGeometry(.012), new THREE.MeshBasicMaterial({ color: 0xa855f7, depthTest: false })); s.userData.own = true; s.position.copy(a.hit.p); mg.add(s);
        if (q.p.length < 2) return tip('Теперь второй край'); const [A1, B1] = q.p, got = mm(q.k === 'h' ? Math.abs(A1.y - B1.y) : Math.hypot(A1.x - B1.x, A1.z - B1.z)), f = fitText(got, Math.round(need()[q.k]), q.k);
        const l = line([A1, B1]); l.userData.own = true; const b = label(got + ' мм'); b.position.copy(A1).lerp(B1, .5); mg.add(l, b); tip(f.t, f.k);
      },
    };
    const move = (dx, dz) => { const s = S.step / 100, t = Math.atan2(eye().x - a.pos.x, eye().z - a.pos.z), q = Math.round(t / (Math.PI / 2)) * Math.PI / 2, y = a.n ? a.yaw : q; a.pos.add(new V3(dx * s, 0, a.n ? 0 : dz * s).applyAxisAngle(new V3(0, 1, 0), y)); if (a.n && dz) S.h = Math.max(0, S.h - dz * S.step); place(); };
    Object.assign(act, { l: () => move(-1, 0), r: () => move(1, 0), f: () => move(0, -1), b: () => move(0, 1), tl: () => { a.yaw += Math.PI / (S.step > 1 ? 4 : 36); place(); }, tr: () => { a.yaw -= Math.PI / (S.step > 1 ? 4 : 36); place(); } });
    ui.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.m && a.meas) { a.meas = { k: b.dataset.m, p: [] }; wipe(mg); ui.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); return tip('Поставьте две точки по краям'); } const f = act[b.dataset.a]; if (f) f(); });
    ui.addEventListener('beforexrselect', e => e.preventDefault());
    bindSet($('.ar-sheet .ar-set', ui), kind, k => { if (['light', 'est', 'shadow'].includes(k)) { light(); place(); } else if (['h', 'ph', 'fov', 'step', 'ret', 'place'].includes(k)) place(); else build(); });
    // пальцы: один — двигает, два — поворачивают, короткое нажатие — фасад
    const pt = new Map(); let g0 = null;
    const grab = () => { const p = [...pt.values()]; if (p.length === 2) { g0 = { two: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x), yaw: a.yaw }; return; } if (p.length !== 1 || !a.placed) { g0 = null; return; } const pl = plane(), h = ray(p[0].x, p[0].y).ray.intersectPlane(pl, new V3()); g0 = { pl, off: h ? a.pos.clone().sub(h) : null, h0: S.h, hy: h && h.y, x: p[0].x, y: p[0].y, t: performance.now(), moved: false }; };
    const plane = () => a.n ? new THREE.Plane().setFromNormalAndCoplanarPoint(a.n, a.pos) : new THREE.Plane(new V3(0, 1, 0), -(a.pos.y + S.h / 100));
    const area = e => !e.target.closest('button, input, .ar-sheet, .ar-shot, label');
    on(ui, 'pointerdown', e => { if (!area(e)) return; pt.set(e.pointerId, { x: e.clientX, y: e.clientY }); grab(); });
    on(ui, 'pointermove', e => {
      const p = pt.get(e.pointerId); if (!p) return; p.x = e.clientX; p.y = e.clientY; if (!g0) return;
      if (g0.two != null) { const q = [...pt.values()]; if (q.length < 2 || a.n) return; a.yaw = g0.yaw - (Math.atan2(q[1].y - q[0].y, q[1].x - q[0].x) - g0.two); return place(); }
      if (!g0.moved && Math.hypot(p.x - g0.x, p.y - g0.y) < 9) return; g0.moved = true;
      const h = g0.off && ray(p.x, p.y).ray.intersectPlane(g0.pl, new V3()); if (!h || h.distanceTo(eye()) > 15) return; const y = a.pos.y; a.pos.copy(h).add(g0.off); a.pos.y = y; if (a.n) { S.h = Math.max(0, Math.round(g0.h0 + (h.y - g0.hy) * 100)); } place();
    });
    const up = e => { const was = pt.delete(e.pointerId), g = g0; if (!was) return; if (g && g.two == null && !g.moved && performance.now() - g.t < 500 && e.type === 'pointerup') tap(e.clientX, e.clientY); grab(); }; on(ui, 'pointerup', up); on(ui, 'pointercancel', up);
    const tap = (x, y) => {
      const h = ray(x, y).intersectObjects(M.list.filter(m => m.isMesh), false)[0], it = h && h.object.userData.it; if (!it) return; let m = it.mover; if (!m) { const r = v._frontRoot ? v._frontRoot(it) : null; m = r && r.mover; } if (!m) return;
      const was = a.anim.filter(t => t.m === m).pop(), to = (was ? was.to : m.k) > .5 ? 0 : 1; a.anim = a.anim.filter(t => t.m !== m); a.anim.push({ m, to, at: 0 });
    };
    on(window, 'keydown', e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } }, true);
    // ---- кадр
    const step = now => {
      const dt = Math.min(.1, (now - a.last) / 1000); a.last = now; let ch = false;
      a.anim = a.anim.filter(t => { if (now < t.at) return true; const d = t.to - t.m.k, s = dt / 1.1; setK(v, t.m, Math.abs(d) <= s ? t.to : t.m.k + Math.sign(d) * s); ch = true; return Math.abs(d) > s; });
      if (ch) sync(M);
    };
    build();
    if (kind === 'xr') {
      R.xr.enabled = true; R.xr.setReferenceSpaceType('local-floor');
      try { const { XREstimatedLight } = await import('three/addons/webxr/XREstimatedLight.js'); est = new XREstimatedLight(R); est.userData.on = false; est.visible = false; scene.add(est); est.addEventListener('estimationstart', () => { est.userData.on = true; light(); }); est.addEventListener('estimationend', () => { est.userData.on = false; }); } catch { est = null; }
      await R.xr.setSession(session); if (!session.domOverlayState) { close(); throw new Error('браузер не показывает кнопки поверх камеры'); }
      const vs = await session.requestReferenceSpace('viewer'); hts = await session.requestHitTestSource({ space: vs }); try { htsP = await session.requestHitTestSource({ space: vs, entityTypes: ['plane', 'point'] }); } catch { htsP = null; }
      tip(S.place === 'wall' ? 'Поводите телефоном вдоль стены, наведите метку и нажмите «Поставить»' : 'Поводите телефоном над полом, наведите метку и нажмите «Поставить»');
      const mt = new THREE.Matrix4();
      R.setAnimationLoop((t, fr) => {
        if (closed || !fr) return; step(performance.now()); a.hit = null;
        const src = a.meas && htsP || hts, rs = R.xr.getReferenceSpace(), hs = src ? fr.getHitTestResults(src) : []; let h0 = null;
        for (const h of hs) { const p = h.getPose(rs); if (!p) continue; mt.fromArray(p.transform.matrix); const n = new V3().setFromMatrixColumn(mt, 1).normalize(), wall = Math.abs(n.y) < .5, x = { p: new V3().setFromMatrixPosition(mt), n: n.clone().setY(0).normalize(), wall, m: mt.clone() }; h0 = h0 || x; if (a.meas || (S.place === 'wall') === wall) { h0 = x; break; } }
        if (h0) { a.hit = h0; if (!h0.wall && h0.p.y < a.floorY) a.floorY = h0.p.y; } ret.visible = !!h0 && (!a.placed || !!a.meas) && (S.ret || !!a.meas); if (h0) ret.matrix.copy(h0.m);
        R.render(scene, cam);
        if (a.want) { a.want = null; try { xrPhoto(R, scene, session, fr, rs, ret, a); } catch (e) { console.warn('photo', e); noPhoto(a); } }
      });
    } else {
      const q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), q = new THREE.Quaternion(), eu = new THREE.Euler(), ax = new V3(0, 0, 1); let has = false; cam.rotation.set(-.18, 0, 0);
      on(window, 'deviceorientation', e => { if (e.beta == null) return; eu.set(e.beta * Math.PI / 180, (e.alpha || 0) * Math.PI / 180, -e.gamma * Math.PI / 180, 'YXZ'); q.setFromEuler(eu).multiply(q1).multiply(new THREE.Quaternion().setFromAxisAngle(ax, -((screen.orientation && screen.orientation.angle) || window.orientation || 0) * Math.PI / 180)); if (!has) { has = a.sens = true; cam.quaternion.copy(q); cam.position.y = S.ph / 100; cam.updateMatrixWorld(true); put(); } });
      const size = () => { const w = innerWidth, h = innerHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.fov = h >= w ? S.fov : 2 * Math.atan(Math.tan(S.fov * Math.PI / 360) * h / w) * 180 / Math.PI; cam.updateProjectionMatrix(); }; on(window, 'resize', size);
      cam.position.set(0, S.ph / 100, 0); size(); cam.updateMatrixWorld(true); put(); let f0 = S.fov;
      R.setAnimationLoop(t => { if (closed) return; step(performance.now()); if (has) cam.quaternion.slerp(q, .35); cam.position.y = S.ph / 100; if (f0 !== S.fov) { f0 = S.fov; size(); } R.render(scene, cam);
        if (a.want) { a.want = null; camPhoto(R.domElement, video, a); } });
    }
  } catch (e) { close(); throw e; }
}

// ------------------------------------------------------------ снимок комнаты
const noPhoto = a => a.tip('Браузер не отдал кадр камеры. Сделайте обычный снимок экрана кнопками телефона.', 'mid');
function camPhoto(cv, video, a) {
  if (!video.videoWidth) return noPhoto(a); const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = cv.width; c.height = cv.height; const k = Math.max(c.width / video.videoWidth, c.height / video.videoHeight), w = video.videoWidth * k, h = video.videoHeight * k;
  g.drawImage(video, (c.width - w) / 2, (c.height - h) / 2, w, h); g.drawImage(cv, 0, 0); shot(c, a);
}
// WebXR: картинка камеры и изделие складываются в отдельном кадре размером со снимок камеры
function xrPhoto(R, scene, session, fr, rs, ret, a) {
  const pose = fr.getViewerPose(rs), view = pose && pose.views.find(x => x.camera); if (!view) return noPhoto(a);
  const gl = R.getContext(), tex = new XRWebGLBinding(session, gl).getCameraImage(view.camera); if (!tex) return noPhoto(a);
  const k = Math.min(1, 2048 / Math.max(view.camera.width, view.camera.height)), W = Math.round(view.camera.width * k), H = Math.round(view.camera.height * k);
  const cam = new THREE.PerspectiveCamera(); cam.matrixAutoUpdate = false; cam.matrix.fromArray(view.transform.matrix); cam.matrixWorld.copy(cam.matrix); cam.matrixWorldInverse.copy(cam.matrix).invert(); cam.matrixWorldAutoUpdate = false; cam.projectionMatrix.fromArray(view.projectionMatrix); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), out = new THREE.WebGLRenderTarget(W, H), ct = new THREE.Texture(), p = R.properties.get(ct); p.__webglTexture = tex; p.__webglInit = true;
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { c: { value: ct }, f: { value: rt.texture } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D c, f; varying vec2 u; void main(){ vec4 x = texture2D(f, u); vec3 l = x.a > 0. ? clamp(x.rgb / x.a, 0., 1.) : vec3(0.); vec3 s = mix(l * 12.92, 1.055 * pow(l, vec3(1. / 2.4)) - .055, step(.0031308, l)); gl_FragColor = vec4(mix(texture2D(c, u).rgb, s, x.a), 1.); }' }));
  const s2 = new THREE.Scene(); s2.add(q); const was = R.getRenderTarget(), rv = ret.visible; ret.visible = false; R.xr.enabled = false;
  const px = new Uint8Array(W * H * 4);
  try { R.setRenderTarget(rt); R.clear(); R.render(scene, cam); R.setRenderTarget(out); R.render(s2, new THREE.Camera()); R.readRenderTargetPixels(out, 0, 0, W, H, px); }
  finally { R.xr.enabled = true; ret.visible = rv; R.setRenderTarget(was); R.resetState(); p.__webglTexture = undefined; p.__webglInit = undefined; rt.dispose(); out.dispose(); q.geometry.dispose(); q.material.dispose(); }
  const c = document.createElement('canvas'), g = c.getContext('2d'), im = g.createImageData(W, H); c.width = W; c.height = H; for (let y = 0; y < H; y++) im.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); g.putImageData(im, 0, 0); shot(c, a);
}
function shot(c, a) {
  c.toBlob(b => {
    if (!b) return noPhoto(a); const s = { b, u: URL.createObjectURL(b) }; shots.push(s); if (shots.length > 8) URL.revokeObjectURL(shots.shift().u);
    a.ui.classList.add('flash'); setTimeout(() => a.ui.classList.remove('flash'), 250); $('.ar-shot', a.ui)?.remove();
    const d = document.createElement('div'); d.className = 'ar-shot'; d.innerHTML = `<img src="${s.u}" alt="Снимок комнаты"><div><button type="button" class="btn grad" data-s="save">Сохранить</button><button type="button" class="btn" data-s="send">Отправить</button><button type="button" class="btn" data-s="x">Дальше</button></div>`;
    d.onclick = e => { const k = e.target.dataset.s; if (k === 'save') save(s); if (k === 'send') send(s, a); if (k === 'x') d.remove(); }; a.ui.append(d);
  }, 'image/jpeg', .92);
}
const fn = () => (C.name || 'KONTUR').replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' — в комнате.jpg';
function save(s) { const a = document.createElement('a'); a.href = s.u; a.download = fn(); (document.querySelector('#arUi') || document.body).append(a); a.click(); a.remove(); }
async function send(s, a) { const f = new File([s.b], fn(), { type: 'image/jpeg' }); if (!navigator.canShare || !navigator.canShare({ files: [f] })) return save(s); try { await navigator.share({ files: [f], title: C.name }); } catch (e) { if (e.name !== 'AbortError' && a) a.tip('Сейчас не отправить. Снимок останется в окне «Примерить в комнате» — отправьте после выхода.', 'mid'); } }
function drawShots(h) {
  if (!h) return; h.innerHTML = shots.length ? `<h4>Снимки</h4><div class="ar-l">${shots.map((s, i) => `<figure><img src="${s.u}" alt="Снимок ${i + 1}"><button type="button" data-i="${i}" data-s="save">Сохранить</button><button type="button" data-i="${i}" data-s="send">Отправить</button></figure>`).join('')}</div>` : '';
  h.onclick = e => { const s = shots[+e.target.dataset.i]; if (s && e.target.dataset.s) (e.target.dataset.s === 'save' ? save : send)(s); };
}
export const arState = () => A;
