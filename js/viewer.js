// 3D-просмотр модели (three.js).
import * as THREE from 'three';
import { isFacade, isFacadeHead } from './facname.js';
import { makeGrid, gridStep } from './grid3d.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { matColor, rL, hardware } from './model.js';
import { explodeOffsets } from './explode.js';
import { cladLayers, cladGeo, cladMesh } from './clad.js';
import { edgeGeos, edgeTurn, edgeHint } from './edge.js';
import { hwPlaced } from './hwset.js';
import { libUrl } from './texlib.js';
import { ViewCube } from './viewcube.js';
import { prepareSurface } from './geom.js';
import { wallLegs, hideLegs } from './roomwalls.js';
import { Fast3D } from './fast3d.js';
import { bindDimDrag, clearGroup, dimKey } from './dimdrag.js';
import { Loupe } from './loupe.js';
import { drawSeq } from './seqdims.js';
import { drawFacadeDims, followFacades } from './facadedims.js';
import { dimStyle, endMark, ribbon, plate } from './dimstyle.js';
import { faceLabels, faceMat, viewSide, sideFront, sideOut } from './dimface.js';
import { PosCalls } from './poscalls.js';
import { Section, AXES, cleanSec, anyOn } from './section.js';
import { finLook, finOf } from './finish.js';

// Раскраска по материалам (режим «Рентген»).
const LEG_RE = /нож(к|ек)|опор|подпят|колес|колёс/i, TIP_RE = /tip-?\s?on|толкател|push|от нажатия/i;
const MATCOLORS = { ldsp: 0x2f6bff, mdf: 0x8b5cf6, hdf: 0x1faa5a, room: 0x16181d, other: 0x9aa0a8 };
function matCategory(p) {
  // Первый сегмент пути — имя самого проекта (напр. «Гардероб.Комната №-4»): его не учитываем,
  // иначе весь шкаф считался бы «помещением».
  const nm = (p.name || '') + ' ' + (p.path || '').split(' / ').slice(1).join(' / ') + ' ' + (p.des || '');
  if (/помещ|комнат/i.test(nm) || /(^|[\s/·])стена([\s/·_\-.,№\d]|$)/i.test(nm)
    || [p.name, ...(p.path || '').split(' / ').slice(1)].some(t => /^\s*стены([\s/·_\-.,№\d]|$)/i.test(t || ''))) return 'room';
  const s = p.mat || '';
  if (/^\s*(стена|помещ|потолок)/i.test(s) || /^\s*пол(\s|$)/i.test(s)) return 'room';    // материал «Стена прозрачная», «Пол» и т.п. — это помещение
  if (/лдсп/i.test(s)) return 'ldsp';
  if (/мдф|mdf/i.test(s)) return 'mdf';
  if (/хдф|hdf|двп/i.test(s)) return 'hdf';
  return 'other';
}

// Подсветка (эмуляция LED). У панели светится ТОЛЬКО паз с именем «Подсветка…» или «LED»;
// криволинейки, выемки и выборки — нет. Покупной светильник (лента, профиль) — по своему имени.
const LED_RE = /подсвет|рассеив|(^|[^a-z])led(?![a-z])/i, DIF_RE = /рассеив/i;
// Деталь-рассеиватель (по имени, материалу или изделию, в котором она лежит) светится целиком
const isDif = p => DIF_RE.test(p.name || '') || DIF_RE.test(p.mat || '') || DIF_RE.test(p.des || '') || DIF_RE.test(String(p.path || '').split(' / ').pop());
// Цвет света по температуре, K (приближение для чёрного тела)
function kelvin(k) {
  const t = k / 100, c = x => Math.max(0, Math.min(255, x)) / 255;
  return new THREE.Color().setRGB(t <= 66 ? 1 : c(329.7 * Math.pow(t - 60, -0.1332)), c(t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755)), t >= 66 ? 1 : t <= 19 ? 0 : c(138.52 * Math.log(t - 10) - 305.04), THREE.SRGBColorSpace);
}
const LED_COLOR = 0xffe4a8; // тёплый белый
const isGoods = p => !!p.buy || p.k === 'x';
const ledCuts = p => (Array.isArray(p.cuts) ? p.cuts.filter(c => LED_RE.test(c)).length : 0);
function isLed(p) {
  if (isDif(p)) return true;
  if (!isGoods(p)) return ledCuts(p) > 0;
  return !!p.led || LED_RE.test(p.name || '') || LED_RE.test(p.mat || '') || LED_RE.test(p.des || '');
}

const _v3a = new THREE.Vector3(), _v3b = new THREE.Vector3();
// Выпуклая оболочка точек [x, y]
export function convexHull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = l => { const h = []; for (const q of l) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], q) <= 1e-9) h.pop(); h.push(q); } h.pop(); return h; };
  return half(p).concat(half(p.reverse()));
}
// Видимые точки деталей по снимку номеров: Map(it → [x %, y %, сколько точек]); точка — своя, ближайшая к середине видимого
function visibleSpots(ids, W, H, items) {
  const n = items.length, sx = new Float64Array(n), sy = new Float64Array(n), c = new Uint32Array(n), st = 2;
  const id = (x, y) => { const k = ((H - 1 - y) * W + x) * 4; return (ids[k] | (ids[k + 1] << 8) | (ids[k + 2] << 16)) - 1; };
  for (let y = 0; y < H; y += st) for (let x = 0; x < W; x += st) { const i = id(x, y); if (i >= 0 && i < n) { sx[i] += x; sy[i] += y; c[i]++; } }
  const bx = new Float64Array(n), by = new Float64Array(n), bd = new Float64Array(n).fill(Infinity);
  for (let y = 0; y < H; y += st) for (let x = 0; x < W; x += st) { const i = id(x, y); if (i < 0 || i >= n) continue; const d = (x - sx[i] / c[i]) ** 2 + (y - sy[i] / c[i]) ** 2; if (d < bd[i]) { bd[i] = d; bx[i] = x; by[i] = y; } }
  const r = new Map(); items.forEach((it, i) => { if (c[i]) r.set(it, [bx[i] / W * 100, by[i] / H * 100, c[i] * st * st]); }); return r;
}
export class Viewer {
  constructor(el, model, onPick) {
    this.el = el; this.model = model; this.onPick = onPick;
    this.scene = new THREE.Scene();
    this.bgColor = new THREE.Color(); this.scene.background = this.bgColor;
    this.podiumOn = false; this.podium = null;   // подиум по умолчанию выключен — включают кнопкой «Подиум»
    this.xray = false; this.colorMode = 'color'; this.shadows = false; this.glow = false; this.dims = false; this.dimGroup = null; this.dimPos = {};
    this.hideFacades = false; this.innerGroup = null; this._facades = null;
    this.fit2 = false; this.fitGroup = null;
    // Настройки размеров (панель «Размеры»): общие / по шкафам, масштаб цифр, свой цвет.
    this.dimOpts = { overall: true, blocks: true, seq: false, facades: false, facColor: null, seqAxis: { h: true, w: true, d: true }, scale: 1, color: null, innerColor: null, fitColor: null, rulerColor: null, ends: 'tick', line: 'dash', lbl: 'edge', pos: 'over' };
    this.measuring = false; this.measureGroup = null; this._mA = null;
    this.autoRoom = true; this._occluded = new Set(); this._furnBox = null;
    this.updateTheme();
    this.camera = new THREE.PerspectiveCamera(40, 1, 5, 200000);
    // alpha: в теме «студия»/«неон» фон рисует CSS (стена, свет), сцена прозрачная.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    // п.5 без пересвета: мягкое сжатие ярких мест (Neutral) — светлые материалы не выгорают в белое
    this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(this.renderer.domElement);
    // Отражения: мягкая студия как environment map (зеркала и глянец отражают).
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    pmrem.dispose();
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    // Внутри кадра (tick) рисуем один раз в конце — иначе кадр рисуется дважды и камера «дрожит».
    this.controls.addEventListener('change', () => { if (!this._inTick) this.render(); });

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.8); this.scene.add(this.hemi);
    const dl = new THREE.DirectionalLight(0xffffff, 1.45); dl.position.set(1, 1.6, 1.2);
    dl.castShadow = false; dl.shadow.mapSize.set(2048, 2048); dl.shadow.bias = -0.0008;
    this.scene.add(dl); this.scene.add(dl.target); this.sun = dl;
    const dl2 = new THREE.DirectionalLight(0xffffff, 0.5); dl2.position.set(-1, 0.4, -1); this.scene.add(dl2); this.fill = dl2;
    this.realistic = false; this.studio = null;

    this.root = new THREE.Group(); this.scene.add(this.root);
    this.items = [];
    this.selected = null; this.ghost = false; this.explode = 0; this.block = ''; this.showFurn = true;
    this.hidden = new Set(); this.movers = []; this.manual = []; this.opened = false; this.openKind = '';
    this.tweens = [];
    this.build();
    this.resize();
    this.fit('iso', null, false);
    new ResizeObserver(() => this.resize()).observe(el);
    // Навигационный куб (правый верхний угол).
    try { this.viewcube = new ViewCube(this); el.appendChild(this.viewcube.el); this.viewcube.setStyle(this.styleColors()); this.viewcube.update(); }
    catch (e) { console.warn('viewcube', e); this.viewcube = null; }
    if (this.autoRoom) this.updateRoomOcclusion();
    const tick = now => {
      if (this._dead) return;
      this._inTick = true;
      let dirty = this.controls.update();
      this._inTick = false;
      if (this.tweens.length) {
        dirty = true;
        this.tweens = this.tweens.filter(t => {
          const k = Math.min(1, Math.max(0, (now - t.t0) / t.dur));
          t.step(t.ease ? t.ease(k) : k);
          return k < 1;
        });
        // анимация сдвинула камеру — сразу повернуть её на цель (иначе в кадре взгляд с прошлого кадра)
        if (!this._tour) this.camera.lookAt(this.controls.target);
      }
      if (dirty && this.dims && this.dimGroup && !this._shooting && viewSide(this)) this.rebuildDims();      // обошли изделие — размеры на видимую сторону
      if (dirty) { if (this.autoRoom) this.updateRoomOcclusion(); this._moving = true; this.render(); this._moving = false; if (this.viewcube) this.viewcube.update(); }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    this.bindPick(); bindDimDrag(this, el);
    this.controls.addEventListener('start', () => { this.controls.autoRotate = false; });
  }

  // Анимация: step(k) вызывается каждый кадр, k от 0 до 1. key — чтобы новая анимация того же вида заменяла старую.
  tween(dur, step, key, ease = easeOut) {
    if (key) this.tweens = this.tweens.filter(t => t.key !== key);
    this.tweens.push({ t0: performance.now(), dur, step, key, ease });
  }

  // Подготовка к показу: шейдеры компилируются заранее, текстуры загружены — первый кадр без рывка.
  async warmup(maxMs = 2500) {
    const lim = ms => new Promise(r => setTimeout(r, ms));
    const t0 = performance.now();
    try { if (this.renderer.compileAsync) await Promise.race([this.renderer.compileAsync(this.scene, this.camera), lim(maxMs)]); } catch { /* ok */ }
    await Promise.race([Promise.all(this._texLoads || []), lim(Math.max(300, maxMs - (performance.now() - t0)))]);
    this.render();
  }

  // Сборка при открытии: детали опускаются на место снизу вверх, по очереди. delay — начать позже (пока гаснет экран загрузки).
  intro(delay = 0) {
    const size = this.bbox.getSize(new THREE.Vector3());
    const lift = Math.max(size.y, 400) * 0.6;
    const ys = this.items.map(it => it.center.y);
    const y0 = Math.min(...ys), y1 = Math.max(...ys), span = Math.max(y1 - y0, 1);
    const n = this.items.length, total = Math.min(1400, 500 + n * 12);
    for (const it of this.items) {
      const dl = delay + (it.center.y - y0) / span * (total - 500) + Math.random() * 80;
      it.lift = lift;
      this.placeItem(it);
      const t0 = performance.now() + dl;
      this.tweens.push({ key: 'intro', t0, dur: 650, ease: easeOutBack, step: k => { it.lift = lift * (1 - k); this.placeItem(it); } });
    }
    this.render();
  }

  // Снимок, чертёж или рендер, пока детали ещё «слетаются», — сразу ставим их на место.
  endIntro() {
    if (!this.items.some(it => it.lift)) return;
    this.tweens = this.tweens.filter(t => t.key !== 'intro');
    for (const it of this.items) if (it.lift) { it.lift = 0; this.placeItem(it); }
  }

  placeItem(it) {
    const o = it.obj, m = it.mover;
    o.position.copy(it.center).sub(this.center).multiplyScalar(this.explode);
    if (it.lift) o.position.y += it.lift;
    if (it.bOff) o.position.add(it.bOff);                 // 3D-сборка: деталь подлетает на место
    if (m && (it.sub || m.up)) this._placeNested(it, o, m);
    else if (m && m.k > 0) {
      if (m.type === 'door') {
        o.quaternion.setFromAxisAngle(m.axis, m.angle * m.k);
        o.position.add(m.pivot).sub(m.pivot.clone().applyQuaternion(o.quaternion));
      } else { o.quaternion.identity(); o.position.addScaledVector(m.dir, m.dist * m.k); }
    } else o.quaternion.identity();
    if (this.fast) this.fast.dirty = true;
    if (this.studio) this.studio.moved();
  }

  // Движение внутри движения: своё, затем внешние — снаружи всё в координатах модели
  _placeNested(it, o, m) {
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion();
    const go = (x, k) => {
      if (!(k > 0)) return;
      if (x.type === 'door') { r.setFromAxisAngle(x.axis, x.angle * k); p.sub(x.pivot).applyQuaternion(r).add(x.pivot); q.premultiply(r); } else p.addScaledVector(x.dir, x.dist * k);
    };
    for (const s of it.sub || []) go(s, m.k);
    for (let u = m; u; u = u.up) go(u, u.k);
    o.quaternion.copy(q); o.position.add(p);
  }
  // Детали движения вместе с вложенными дверями и ящиками, которые едут на нём
  moverItems(m) { return m.ride && m.ride.length ? m.items.concat(...m.ride.map(x => this.moverItems(x))) : m.items; }

  // Медленное вращение (для клиента) — до первого касания.
  spin(on) { this.controls.autoRotate = on; this.controls.autoRotateSpeed = 0.8; }

  build() {
    const lineMat = new THREE.LineBasicMaterial({ color: 0x1b1f24, transparent: true, opacity: 0.45 });
    const box = new THREE.Box3();
    const mats = this.model.mats || {};
    const loader = new THREE.TextureLoader(), texCache = new Map(), geoCache = new Map();
    const texOf = info => {
      if (!info || !info.tex) return null;
      // Одна картинка может стоять у разных материалов с разным размером, поворотом и сдвигом.
      const key = [info.tw, info.th, info.pw, info.ph, info.ang, info.dx, info.dy, info.tex].join('|');
      if (!texCache.has(key)) {
        // Текстуры ждём до показа модели (warmup), чтобы детали не появлялись белыми и не «перекрашивались» на глазах.
        let done; (this._texLoads || (this._texLoads = [])).push(new Promise(r => { done = r; }));
        const t = loader.load(info.tex, () => { try { this.renderer.initTexture(t); } catch { /* ok */ } this.render(); done(); }, undefined, () => done());
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        // Размер текстуры в мм: из Базиса, иначе считаем 1 px исходной картинки = 1 мм.
        const w = info.tw || info.pw || 1000, h = info.th || info.ph || 1000;
        t.repeat.set(1 / w, 1 / h);
        if (info.ang) t.rotation = info.ang * Math.PI / 180;
        if (info.dx || info.dy) t.offset.set((info.dx || 0) / w, (info.dy || 0) / h);
        texCache.set(key, t);
      }
      return texCache.get(key);
    };
    this._texOf = texOf;                                      // «Материалы» (applyMats) — та же загрузка картинок
    // Геометрия детали: плавные скругления, текстура по поверхности, контуры без лишних линий.
    const surface = (pos, idx, bent) => {
      const s = prepareSurface(pos, idx, bent), geo = new THREE.BufferGeometry(), edges = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
      edges.setAttribute('position', new THREE.BufferAttribute(s.lines, 3));
      return { geo, edges };
    };
    for (const p of this.model.parts) {
      if (!p.outer.length && !p.mesh) continue;
      let geo, edges = null;
      if (p.mesh && geoCache.has(p.mesh)) {
        // Та же форма у нескольких деталей (18 одинаковых ножек) — одна геометрия на всех.
        ({ geo, edges } = geoCache.get(p.mesh));
      } else if (p.mesh && p.mesh.f && p.mesh.f.length) {
        // Настоящая форма из Базиса: с выборками, фрезеровкой, пазами.
        // Гнутая панель выходит за свою толщину — текстура идёт по изгибу.
        let z0 = Infinity, z1 = -Infinity;
        for (let i = 2; i < p.mesh.v.length; i += 3) { const z = p.mesh.v[i]; if (z < z0) z0 = z; if (z > z1) z1 = z; }
        ({ geo, edges } = surface(p.mesh.v, p.mesh.f, p.k === 'p' && !(p.plast && p.plast.length) && z1 - z0 > Math.abs(p.t || 0) + 1));
        geoCache.set(p.mesh, { geo, edges });
      } else {
        const shape = new THREE.Shape(p.outer.map(q => new THREE.Vector2(q[0], q[1])));
        for (const l of p.loops) if (l.pts !== p.outer) shape.holes.push(new THREE.Path(l.pts.map(q => new THREE.Vector2(q[0], q[1]))));
        geo = new THREE.ExtrudeGeometry(shape, { depth: p.ed || p.t, bevelEnabled: false, curveSegments: 8 });
        geo.translate(0, 0, p.z0);
        ({ geo, edges } = surface(geo.attributes.position.array, geo.index && geo.index.array, false));
      }
      const info = mats[p.mat];
      const map = texOf(info);
      // Правило: есть текстура — берём текстуру, нет — цвет материала из Базиса (ЛДСП, МДФ, зеркало, стекло…).
      const trv0 = info && info.tr > 0 ? Math.min(1, info.tr > 1 ? info.tr / 100 : info.tr) : 0;
      // Зеркало — по названию или сильному отражению; у стекла в Базисе бывает лёгкое отражение (0.04) — это не зеркало.
      const mirror = /зеркал/i.test(p.mat) || (info && info.mir >= 0.3 && !(trv0 > 0) && !/стекл/i.test(p.mat));
      // Покупное (ножки, профили, ручки) — цвет материала из Базиса, если он есть, иначе «металл».
      // Без материала (крепёж Aristo: кронштейны, подвески, заглушки) — цвет по названию: «Чёрный» — чёрный.
      const buyCol = /ч[её]рн|антрацит|black/i.test((p.mat || '') + ' ' + (p.name || '')) ? '#2e2e31' : '#a7adb5';
      const col = p.buy ? ((info && info.c) || buyCol) : ((info && info.c) || p.col || matColor(p.mat));
      // Прозрачность — ровно как в Базисе: непрозрачность = 1 − прозрачность (TransparentValue
      // приходит 0…1 или 0…100). Стекло без заданной прозрачности — 35% по умолчанию.
      const trv = info && info.tr > 0 ? Math.min(1, info.tr > 1 ? info.tr / 100 : info.tr) : 0;
      const glass = !mirror && (trv > 0 || /стекл/i.test(p.mat));
      const glassOp = trv > 0 ? Math.max(0.04, 1 - trv) : 0.35;
      const mir01 = mirror ? (info && info.mir ? Math.min(1, info.mir) : 1) : 0;
      // Блеск и слабое отражение материала из Базиса (0…1 или 0…100) — глянец, но не зеркало.
      const to01 = v => v > 0 ? Math.min(1, v > 1 ? v / 100 : v) : 0;
      const gloss = info && !mirror ? Math.max(to01(info.shine), to01(info.mir)) : 0;
      const mat = new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : col, map,
        roughness: p.buy && !map ? 0.4 : (mirror ? Math.max(0.02, 0.45 * (1 - mir01)) : glass ? 0.05 : 0.8 - 0.55 * gloss),
        metalness: p.buy && !map ? 0.5 : (mirror ? Math.min(1, 0.2 + 0.8 * mir01) : 0),
        envMapIntensity: mirror ? (1.0 + mir01) : 0.4 + 0.5 * gloss,
        transparent: true, opacity: glass ? glassOp : 1,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      // Направление текстуры детали из Базиса (TextureOrientation): 1 — горизонтальное, 2 — вертикальное.
      // Волокно — вдоль длинной стороны материала (у Egger 2800 мм — высота картинки). Как в Базисе:
      // вертикальное — волокно вдоль высоты детали (Y контура), горизонтальное — вдоль ширины (X контура).
      // Картинка без поворота кладёт свою высоту вдоль Y контура; поворачиваем, когда нужно иначе.
      let mgeo = geo;
      const tallTex = ((info && (info.th || info.ph)) || 0) >= ((info && (info.tw || info.pw)) || 0);
      const rotTex = p.grain === 1 ? tallTex : p.grain === 2 ? !tallTex : false;
      if (map && rotTex && mgeo.attributes.uv) {
        mgeo = geo.clone();
        const uv = mgeo.attributes.uv;
        for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); uv.setXY(i, uv.getY(i), -u); }
        uv.needsUpdate = true;
      }
      const mesh = new THREE.Mesh(mgeo, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const lines = new THREE.LineSegments(edges, lineMat.clone());
      const g = new THREE.Group(); g.add(mesh); g.add(lines);
      const m = p.m;
      const M = new THREE.Matrix4().set(m[3], m[6], m[9], m[0], m[4], m[7], m[10], m[1], m[5], m[8], m[11], m[2], 0, 0, 0, 1);
      const inner = new THREE.Group(); inner.matrixAutoUpdate = false; inner.matrix.copy(M); inner.add(g);
      const outer = new THREE.Group(); outer.add(inner);
      this.root.add(outer);
      mesh.userData.item = { part: p, obj: outer, mesh, lines, base: map ? '#ffffff' : col, flat: col, map, baseOp: glass ? glassOp : 1, cat: matCategory(p), led: isLed(p), geo0: geo };
      this.items.push(mesh.userData.item);
      if (!p.buy) for (const l of cladLayers(p)) {           // облицовка пласти — своей текстурой
        const ci = mats[l.m], cm = texOf(ci), gr = l.o || p.grain, tall = ((ci && (ci.th || ci.ph)) || 0) >= ((ci && (ci.tw || ci.pw)) || 0), cg = cladGeo(geo, l, !!cm && (gr === 1 ? tall : gr === 2 ? !tall : false)); if (!cg) continue;
        const pc = v => v > 0 ? Math.min(1, v > 1 ? v / 100 : v) : 0, gl = Math.max(pc(ci && ci.shine), pc(ci && ci.mir)), mr = /зеркал/i.test(l.m), tr = pc(ci && ci.tr);
        const o = cladMesh(mesh.userData.item, cg, { map: cm, col: (ci && ci.c) || matColor(l.m), r: mr ? 0.05 : 0.8 - 0.55 * gl, m: mr ? 1 : 0, e: mr ? 2 : 0.4 + 0.5 * gl, op: tr > 0 ? Math.max(0.04, 1 - tr) : 1, name: l.m });
        g.add(o); (mesh.userData.item.clads || (mesh.userData.item.clads = [])).push(o);
      }
      if (!p.buy && (p.butts || []).length) for (const [m, e] of edgeGeos(p, geo)) {   // кромка: полоса на торце (js/edge.js)
        const ci = mats[m], cm = texOf(ci), c = (ci && ci.c) || edgeHint(m), it = mesh.userData.item, sm = it.mesh.material, own = !!(cm || c);
        const o = cladMesh(it, e.geo, { name: m, edge: true, map: null, col: '#fff', r: 0.6, m: 0, e: 0.4, op: 1 }); o.userData.edge = { t: e.t, w: e.w, own, info: ci, map: cm, col: c, r: own ? 0.55 : sm.roughness, m: own ? 0 : sm.metalness };
        g.add(o); (it.clads || (it.clads = [])).push(o); this._edgeLook(it, o, null, null);
      }
    }
    // Фурнитура без своей геометрии — полупрозрачный габарит.
    const withGeo = new Set(this.model.parts.filter(p => p.buy).map(p => p.fi));
    this.furnBoxes = new THREE.Group(); this.scene.add(this.furnBoxes);
    (this.model.furn || []).forEach((f, i) => {
      if (withGeo.has(i) || !f.gab) return;
      const s = [f.gab[3] - f.gab[0], f.gab[4] - f.gab[1], f.gab[5] - f.gab[2]];
      if (s.some(v => v <= 0)) return;
      // Ножка/опора без своей формы — вертикальный цилиндр по габариту, а не «кубик».
      const leg = /нож|опор|подпят/i.test(f.name || '') && s[1] >= Math.max(s[0], s[2]) * 0.8;
      const geo = leg ? new THREE.CylinderGeometry(Math.min(s[0], s[2]) / 2, Math.min(s[0], s[2]) / 2, s[1], 24) : new THREE.BoxGeometry(...s);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: leg ? 0x9aa0a8 : 0x7d8792, transparent: !leg, opacity: leg ? 1 : 0.55, metalness: leg ? 0.7 : 0.4, roughness: leg ? 0.3 : 0.4 }));
      mesh.position.set(f.gab[0] + s[0] / 2, f.gab[1] + s[1] / 2, f.gab[2] + s[2] / 2);
      mesh.userData.fi = i; this.furnBoxes.add(mesh);
    });
    this.root.updateMatrixWorld(true);
    for (const it of this.items) {
      box.setFromObject(it.obj);
      it.box = box.clone();
      it.center = box.getCenter(new THREE.Vector3());
    }
    this.bbox = new THREE.Box3().setFromObject(this.root);
    this.center = this.bbox.getCenter(new THREE.Vector3());
    this.setupStage();
    try { this.findMovers(); } catch (e) { console.warn('movers', e); this.movers = []; }
    // Крепёж и присадка: js/fast3d.js — стоят в деталях и едут вместе с ними
    this.fast = new Fast3D(this); this.fastMesh = this.fast.group; this.holeGroup = this.fast.red;
    this.section = new Section(this);                         // «Сечение» — js/section.js
  }

  // ---------------------------------------------------------------- двери и ящики
  // Дверь — деталь с чашками петель (отверстия Ø30+), сторона петель — по этим отверстиям.
  // Без петель (Tip-On и т. п.) — по названию «Фасад/Ф …», сторона — «Л/П» в названии или край блока.
  // Ящик — детали с «ЯЩ-N» в названии (или в пути «Ящик…»): выдвигаются вместе вперёд.
  // Анимация из Базиса (скрипт 4.12+, model.animV): двигается ТОЛЬКО то, у чего в Базисе задан тип анимации
  // блока (AnimType) или свойство «Анимация» при типе «Нет» (t 21, 22), и так, как задано. Нет анимации в Базисе — нет и на сайте. Ось Z блока смотрит наружу
  // (у ящика и двери фасад — с края Z max), X — вправо, если смотреть на фасад снаружи.
  moversFromBazis() {
    const A = this.model.anims || [], groups = new Map();
    for (const it of this.items) {
      const a = it.part.an;
      if (a == null || !A[a]) continue;
      if (!groups.has(a)) groups.set(a, []);
      groups.get(a).push(it);
    }
    const V = (a, i) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]);
    let cur = -1; const own = new Map(), add = m => { own.set(cur, m); this.movers.push(m); };
    for (const [i, list] of groups) {
      const a = A[i], m = a.m, L = a.l, t = a.t; cur = i;
      if (!m || !L) continue;
      const o = V(m, 0), X = V(m, 3).normalize(), Yl = V(m, 6).normalize(), Z = V(m, 9).normalize();
      const P = (x, y, z) => o.clone().addScaledVector(X, x).addScaledVector(Yl, y).addScaledVector(Z, z);
      const c = P((L[0] + L[3]) / 2, (L[1] + L[4]) / 2, (L[2] + L[5]) / 2);
      if (t >= 2 && t <= 5) {
        // 2 — дверь левая (петли слева, X min), 3 — правая (X max), 4 — откидная (петли снизу, Y min),
        // 5 — подъёмная (петли сверху, Y max). Поворот у наружной плоскости (Z max), свободный край — наружу (+Z).
        // Ось петли — со смещением DoorShift от края внутрь двери (скрипт 4.13+, как в Базисе).
        const sh = a.sh > 0 ? Math.min(a.sh, 60) : 0;
        const pivot = t === 2 ? P(L[0] + sh, 0, L[5]) : t === 3 ? P(L[3] - sh, 0, L[5]) : t === 4 ? P(0, L[1] + sh, L[5]) : P(0, L[4] - sh, L[5]);
        const axis = (t <= 3 ? Yl : X).clone();
        const q = new THREE.Quaternion().setFromAxisAngle(axis, 0.2);
        const sign = c.clone().sub(pivot).applyQuaternion(q).add(pivot).sub(c).dot(Z) >= 0 ? 1 : -1;
        // Угол открывания — из Базиса (DoorAngle), иначе 100° для распашных и 90° для откидных/подъёмных.
        const ang = THREE.MathUtils.degToRad(a.ang > 0 ? Math.min(a.ang, 180) : t <= 3 ? 100 : 90);
        add({ type: 'door', items: list, pivot, axis, angle: ang * sign, k: 0, bazis: t });
      } else if (t === 6 || t === 7) {
        // Купе: левая едет вправо, правая — влево — на расстояние из Базиса (Animation.Distance), иначе на 90% ширины.
        add({ type: 'slide', items: list, dir: X.clone().multiplyScalar(t === 6 ? 1 : -1), dist: a.dist > 0 ? a.dist : (L[3] - L[0]) * 0.9, k: 0, bazis: t });
      } else if (t === 8) {
        // Ящик: вперёд по Z блока на выдвижение из Базиса (Animation.Distance), иначе на 3/4 глубины.
        add({ type: 'drawer', items: list, dir: Z.clone(), dist: a.dist > 0 ? a.dist : Math.min(Math.max((L[5] - L[2]) * 0.75, 150), 600), k: 0, bazis: t });
      } else if ((t === 21 || t === 22) && a.ax) {
        // Тип элемента (салон) «Нет», но в свойстве «Анимация» задан поворот или сдвиг (скрипт 4.31+). Ось — от первой
        // точки ко второй в координатах блока, поворот по правилу правой руки, как в самом Базисе.
        const p0 = P(a.ax[0], a.ax[1], a.ax[2]), dir = P(a.ax[3], a.ax[4], a.ax[5]).sub(p0), len = dir.length();
        if (!(len > 0.5)) continue;
        dir.divideScalar(len);
        if (t === 21) {
          const r = c.clone().sub(p0); r.addScaledVector(dir, -r.dot(dir));          // от оси к середине блока
          const angle = THREE.MathUtils.degToRad(Math.max(-360, Math.min(360, a.ang || 90)));
          const inward = Math.abs(dir.dot(Z)) < 0.5 && r.clone().applyAxisAngle(dir, Math.sign(angle) * 0.2).sub(r).dot(Z) < 0;
          if (a.sh && r.length() > 1) p0.addScaledVector(r.normalize(), Math.max(-60, Math.min(60, a.sh)));
          add({ type: 'door', items: list, pivot: p0, axis: dir, angle, k: 0, bazis: t, ...(inward ? { neg: true } : {}) });
        } else add({ type: Math.abs(dir.dot(Z)) > 0.7 ? 'drawer' : 'slide', items: list, dir, dist: a.dist > 0 ? a.dist : len, k: 0, bazis: t });
      }
    }
    this._nestMovers(A, groups, own);
    for (const m of this.movers) for (const it of m.items) it.mover = m;
  }

  // Анимация внутри анимации, как в Базисе: движения складываются. У направляющих ящика свой сдвиг — назад на столько же,
  // на сколько ящик едет вперёд, поэтому на месте они и остаются (без сложения уезжали сквозь заднюю стенку).
  // Своя анимация изделия (t 21, 22) идёт вместе с внешней; дверь или ящик (t 2–8) внутри подвижного блока открываются сами.
  _nestMovers(A, groups, own) {
    const T = Array.isArray(this.model.tree) ? this.model.tree : null, nm = s => String(s || '').replace(/\s+/g, ' ').trim(), at = new Map(), pre = new Map();
    for (const [i, list] of groups) {
      const p = list[0].part, name = nm(A[i].name);
      if (T) for (let k = p.nd, g = 0; k != null && T[k] && g < 60; k = T[k].p, g++) if (nm(T[k].n) === name) { if (!at.has(k)) at.set(k, i); pre.set(i, k); break; }
      if (!pre.has(i)) { const s = nm(p.path).split(' / '), q = s.lastIndexOf(name); if (q > 0) pre.set(i, s.slice(0, q + 1).join(' / ')); }
    }
    const parentOf = i => {
      if (A[i].pa != null) return A[i].pa;                       // скрипт 4.33+
      const me = pre.get(i); if (me == null) return -1;
      if (typeof me === 'number') { for (let k = T[me].p, g = 0; k != null && T[k] && g < 60; k = T[k].p, g++) if (at.has(k)) return at.get(k); return -1; }
      const c = new THREE.Box3(); for (const it of groups.get(i)) c.union(it.box); const o = c.getCenter(new THREE.Vector3()); let best = -1, bl = 0, bd = Infinity;
      for (const [j, q] of pre) {
        if (j === i || typeof q !== 'string' || !me.startsWith(q + ' / ')) continue;
        const b = new THREE.Box3(); for (const it of groups.get(j)) b.union(it.box); if (!b.expandByScalar(60).containsPoint(o)) continue;
        const d = b.getCenter(new THREE.Vector3()).distanceTo(o); if (q.length > bl || (q.length === bl && d < bd)) { best = j; bl = q.length; bd = d; }
      }
      return best;
    };
    const link = [];
    for (const [i, m] of own) { let j = parentOf(i), g = 0; while (j >= 0 && !own.has(j) && g++ < 60) j = parentOf(j); if (j >= 0 && j !== i) link.push([m, own.get(j)]); }
    for (const [m, up] of link) m.up = up;
    for (const [m] of link) { let g = 0; for (let u = m.up; u && g < 60; u = u.up, g++) if (u === m) { m.up = null; break; } }
    const drop = new Set();
    for (const [m, up] of link) {
      if (!m.up) continue; if (m.bazis < 21) { (up.ride = up.ride || []).push(m); continue; }
      drop.add(m); m.tied = true; if (m.type !== 'door' && up.type !== 'door' && !up.up && m.dir.clone().multiplyScalar(m.dist).addScaledVector(up.dir, up.dist).length() < Math.max(3, up.dist * 0.03)) { m.still = true; continue; }
      (up.ride = up.ride || []).push(m);
    }
    // стоящее на месте — обычные неподвижные детали, связанное — детали внешнего движения со своей добавкой (it.sub)
    this.movers = this.movers.filter(m => !drop.has(m));
    for (const m of drop) {
      if (m.still) continue; let u = m.up; while (u.tied && !u.still && u.up) u = u.up; if (u.still) continue;
      const sub = []; for (let q = m; q !== u; q = q.up) sub.push(q); for (const it of m.items) { it.sub = sub; u.items.push(it); }
    }
    for (const m of this.movers) if (m.ride) m.ride = m.ride.filter(x => !drop.has(x));
  }
  findMovers() {
    this.movers = [];
    if (this.model.animV) { this.moversFromBazis(); return; }
    const items = this.items, Y = new THREE.Vector3(0, 1, 0);
    const own = it => !it.part.buy;
    const blockBox = new Map();
    for (const it of items) {
      const b = it.part.block || '—';
      if (!blockBox.has(b)) blockBox.set(b, new THREE.Box3());
      if (own(it)) blockBox.get(b).union(it.box);
    }
    const blockCenter = it => { const b = blockBox.get(it.part.block || '—'); return b && !b.isEmpty() ? b.getCenter(new THREE.Vector3()) : this.center.clone(); };
    const normalOf = it => { const m = it.part.m; return new THREE.Vector3(m[9], m[10], m[11]).normalize(); };
    const range = (box, axis) => {
      let a = Infinity, b = -Infinity;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const d = axis.x * x + axis.y * y + axis.z * z; a = Math.min(a, d); b = Math.max(b, d);
      }
      return [a, b];
    };
    const used = new Set();
    // Детали, прикреплённые к фасаду: вставки в выборках, зеркала, ручки, профили рамки.
    const attach = (base, n, h, extraOut = 90) => {
      const [h0, h1] = range(base, h), [y0, y1] = [base.min.y, base.max.y], [n0, n1] = range(base, n);
      const out = [];
      for (const it of items) {
        if (used.has(it)) continue;
        const [a0, a1] = range(it.box, h), [b0, b1] = range(it.box, n);
        if (a0 < h0 - 3 || a1 > h1 + 3 || it.box.min.y < y0 - 3 || it.box.max.y > y1 + 3) continue;
        if (b0 < n0 - 30 || b1 > n1 + extraOut) continue;
        out.push(it);
      }
      return out;
    };

    // Ящики. Детали ящика: «ЯЩ-N» в названии (группа по номеру), «… ящ.» в названии
    // или «Ящик…» в пути (компонент Базиса) — такие группируем по касанию друг с другом.
    const isDrawer = it => {
      const p = it.part, nm = p.name || '';
      if (/ЯЩ(?:ИК)?[\s.-]*\d+/i.test(nm)) return 'n';
      if (/ПЛ/.test(nm)) return '';
      if (/(^|[\s.])ящ\.?(\s|$)/i.test(nm) || (p.path || '').split(' / ').some(x => /ящик/i.test(x))) return 'g';
      return '';
    };
    const groups = new Map(), loose = [];
    // Ящик-сборка Базиса (напр. «НСМ Blum - 1 ШК-5»): внутри неё фасад «Ф Ящика…», короб и
    // покупные боковины. Выдвигаем ВСЮ сборку — родителя фасада ящика, если она размером с ящик.
    const inAsm = new Set();
    {
      const segsOf = it => (it.part.path || '').split(' / ');
      for (const fr of items) {
        const nm = fr.part.name || '';
        if (fr.part.buy || !/ящик|ящ\./i.test(nm) || !/^ф[\s.-]|фасад/i.test(nm)) continue;
        const segs = segsOf(fr), idx = segs.findIndex(s => /ящик|ящ\./i.test(s));
        const pre = (idx < 0 ? segs : segs.slice(0, idx)).join(' / ');
        // Сборка-ящик может лежать прямо в корне выгрузки («НСМ Blum Tip-On 550мм - 2 / Фасад ящика»).
        if (!pre || (pre.split(' / ').length < 2 && !/ящ|нсм|blum|tandem|метабокс|legrabox|hettich|направл/i.test(pre))) continue;
        let mem = items.filter(it => !inAsm.has(it) && ((it.part.path || '') === pre || (it.part.path || '').startsWith(pre + ' / ')));
        if (mem.length < 2 || mem.length > 40) continue;
        // Несколько ящиков в одной сборке с одинаковым путём (три ящика консоли рядом): делим по фасадам —
        // ящику принадлежат детали, чей центр ближе всего к его фасаду (в плоскости фасада).
        const fronts = mem.filter(it => !it.part.buy && /ящик|ящ\./i.test(it.part.name || '') && /^ф[\s.-]|фасад/i.test(it.part.name || ''));
        if (fronts.length > 1) {
          const pl = fr.box.max.x - fr.box.min.x >= fr.box.max.z - fr.box.min.z ? 'x' : 'z';
          const dist = (f, it) => {
            const c = (it.box.min[pl] + it.box.max[pl]) / 2, cy = (it.box.min.y + it.box.max.y) / 2;
            return Math.max(0, f.box.min[pl] - c, c - f.box.max[pl]) + Math.max(0, f.box.min.y - cy, cy - f.box.max.y);
          };
          const near = it => { let b = null, bd = Infinity; for (const f of fronts) { const d = dist(f, it); if (d < bd) { bd = d; b = f; } } return b; };
          mem = mem.filter(it => fronts.includes(it) ? it === fr : near(it) === fr);
        }
        if (mem.length < 2) continue;
        // Проверка «это шкаф целиком, а не ящик» — уже после деления по фасадам: четыре ящика
        // комода в одной папке Базиса вместе выше одного фасада, но каждый по отдельности — ящик.
        const fh = fr.box.max.y - fr.box.min.y;
        { const bb = new THREE.Box3(); mem.forEach(it => bb.union(it.box)); if (bb.max.y - bb.min.y > fh * 2.5 + 150) continue; }
        mem.forEach(it => inAsm.add(it));
        groups.set('a' + pre + '#' + groups.size, mem);
      }
    }
    for (const it of items) {
      if (inAsm.has(it)) continue;
      const t = isDrawer(it); if (!t) continue;
      if (t === 'n') { const k = 'n' + (it.part.block || '') + '#' + /ЯЩ(?:ИК)?[\s.-]*(\d+)/i.exec(it.part.name)[1]; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
      else loose.push(it);
    }
    // Боковины «Б ящ л1 / Б ящ п1» номер ящика по имени не дают (после «ящ» стоит «л»/«п»), а стенки
    // и дно рядом — «З ящ1», «Дно ящ1». Деталь из той же папки Базиса, что и ровно один ящик с номером, — его.
    for (let i = loose.length - 1; i >= 0; i--) {
      const pth = loose[i].part.path || '';
      if (pth.split(' / ').length < 2) continue;
      const hits = [...groups].filter(([k, l]) => k.startsWith('n') && l.some(it => it.part.path === pth));
      if (hits.length === 1) { hits[0][1].push(loose[i]); loose.splice(i, 1); }
    }
    // Связные группы по касанию габаритов (два одинаковых ящика в одном компоненте разделяются).
    const par = loose.map((_, i) => i), root = i => par[i] === i ? i : (par[i] = root(par[i]));
    const grown = loose.map(it => it.box.clone().expandByScalar(1));
    for (let i = 0; i < loose.length; i++) for (let j = i + 1; j < loose.length; j++) if (grown[i].intersectsBox(grown[j])) par[root(i)] = root(j);
    loose.forEach((it, i) => { const k = 'g' + root(i); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); });

    const isFacadeName = it => /^ф[\s.-]/i.test(it.part.name || '') || isFacade(it.part.name);
    const ov = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
    // Сторона «наружу» у фасада: корпус (боковины/дно/полки/щиты) лежит с ВНУТРЕННЕЙ стороны.
    // В выгрузке блоки часто сгруппированы по типу (все «Фасад» в одном блоке), поэтому центр
    // блока как ориентир не годится — определяем сторону по реальной геометрии корпуса рядом.
    const structRe = /бок|дно|полк|щит|крыш|топ|стен|хдф|задн|короб|стойк|планк|панел|перегор|закладн|цокол/i;   // корпусные детали
    const doorSet = new Set();                                    // кандидаты в двери (заполняется ниже)
    const facadeOutward = (it, n) => {
      const ax = Math.abs(n.x) >= Math.abs(n.z) ? 'x' : 'z';     // ось нормали (двери горизонтальные)
      const pl = ax === 'x' ? 'z' : 'x';                          // вторая ось плоскости фасада
      const nax = n[ax], fb = it.box, c = it.center;
      let signed = 0;
      // Стены/пол помещения не считаем (стена напротив шкафа переворачивала дверь внутрь).
      // Тонкие боковины/полки перекрывают проём лишь на толщину — порог min(30, размер детали).
      for (const o of items) {
        if (o === it || o.part.buy || o.cat === 'room' || doorSet.has(o)) continue;
        if (/стена|помещ|потолок/i.test(o.part.mat || '') || /^\s*пол(\s|$)/i.test(o.part.mat || '')) continue;
        const b = o.box;
        const oy = ov(fb.min.y, fb.max.y, b.min.y, b.max.y), sy = b.max.y - b.min.y;
        if (oy < Math.min(30, sy * 0.9)) continue;                        // перекрытие проёма по высоте
        const w = ov(fb.min[pl], fb.max[pl], b.min[pl], b.max[pl]), sp = b.max[pl] - b.min[pl];
        if (w < Math.min(30, sp * 0.9)) continue;                         // и по второй оси
        const d = (b.min[ax] + b.max[ax]) / 2 - c[ax];
        if (Math.abs(d) < 25 || Math.abs(d) > 700) continue;              // ближний корпус; в плоскости фасада (рамка, соседний фасад) — не в счёт
        // Вес — по близости: свой корпус примыкает к фасаду вплотную, а шкаф у противоположной стены
        // (в 600 мм напротив, с кучей полок) не должен перевешивать и разворачивать дверь внутрь.
        const gap = Math.max(0, d > 0 ? b.min[ax] - fb.max[ax] : fb.min[ax] - b.max[ax]);
        signed += Math.sign(d * nax) * (structRe.test(o.part.name || '') ? 2 : 1) / (1 + gap / 40);   // >0: корпус со стороны +n
      }
      if (signed > 0) n.negate();          // корпус с +n стороны → наружу это -n (нормаль смотрела внутрь)
      return n;
    };
    // Фасад ящика: тонкая вертикальная деталь сразу перед коробом ящика, по размеру как ящик.
    const findFront = (B, list) => {
      let best = null, bestS = 0;
      for (const it of items) {
        if (used.has(it) || it.part.buy || list.includes(it)) continue;
        const n = normalOf(it); if (Math.abs(n.y) > 0.3) continue;
        const ax = Math.abs(n.x) > Math.abs(n.z) ? 'x' : 'z', oa = ax === 'x' ? 'z' : 'x', fb = it.box;
        if (fb.max[ax] - fb.min[ax] > 60) continue;
        const before = fb.min[ax] >= B.max[ax] - 30 && fb.min[ax] <= B.max[ax] + 60;
        const behind = fb.max[ax] <= B.min[ax] + 30 && fb.max[ax] >= B.min[ax] - 60;
        if (!before && !behind) continue;
        const oy = ov(fb.min.y, fb.max.y, B.min.y, B.max.y) / Math.max(1, B.max.y - B.min.y);
        const oo = ov(fb.min[oa], fb.max[oa], B.min[oa], B.max[oa]) / Math.max(1, B.max[oa] - B.min[oa]);
        if (oy < 0.5 || oo < 0.6) continue;
        if (fb.max.y - fb.min.y > (B.max.y - B.min.y) * 2.5 + 150) continue;   // это дверь перед несколькими ящиками
        const sc = oy * oo + (isFacadeName(it) ? 0.5 : 0);
        if (sc > bestS) { bestS = sc; best = it; }
      }
      return best;
    };
    // Группа только из покупных деталей (направляющие Blum внутри «Ящик …») — не отдельный ящик:
    // она едет с ящиком, в чьей сборке лежит (общий путь до сегмента «Ящик…»).
    const buyOnly = [];
    const asmKey = it => { const segs = (it.part.path || '').split(' / '), i = segs.findIndex(x => /ящик/i.test(x)); return i < 0 ? '' : segs.slice(0, i + 1).join(' / '); };
    for (const [, list0] of groups) {
      let list = list0;
      if (list.length && list.every(it => it.part.buy)) { buyOnly.push(...list); continue; }
      if (list.length < 2) continue;
      let front = list.find(isFacadeName) || null;
      const body = new THREE.Box3(); list.filter(it => it !== front).forEach(it => body.union(it.box));
      if (!front) { front = findFront(body, list); if (front) list = list.concat([front]); }
      let dir;
      if (front) dir = normalOf(front);
      else { const s = body.getSize(new THREE.Vector3()); dir = s.x < s.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1); }
      dir.y = 0; if (dir.lengthSq() < 1e-6) continue; dir.normalize();
      const c = body.getCenter(new THREE.Vector3());
      // Направление — от короба ящика к фасаду (наружу).
      const ref = front ? front.center.clone().sub(c) : c.clone().sub(blockCenter(list[0]));
      if (dir.dot(ref) < 0) dir.negate();
      list.forEach(it => used.add(it));
      const extra = front ? attach(front.box, dir, new THREE.Vector3().crossVectors(Y, dir).normalize()) : [];
      extra.forEach(it => used.add(it));
      const [d0, d1] = range(body, dir);
      this.movers.push({ type: 'drawer', items: list.concat(extra), dir, dist: Math.min(Math.max((d1 - d0) * 0.7, 150), 600), k: 0 });
    }
    for (const it of buyOnly) {
      const key = asmKey(it); if (!key) continue;
      let best = null, bd = 80;                                     // ближайший ящик той же сборки (их бывает несколько с одним путём)
      for (const mv of this.movers) {
        if (mv.type !== 'drawer' || !mv.items.some(o => asmKey(o) === key)) continue;
        const bb = new THREE.Box3(); mv.items.forEach(o => bb.union(o.box));
        const dd = bb.distanceToPoint(it.box.getCenter(new THREE.Vector3())); if (dd < bd) { bd = dd; best = mv; }
      }
      if (best && !used.has(it)) { best.items.push(it); used.add(it); }
    }

    // Модели из PRO100: ни петель-отверстий, ни «ящик» в названиях фасадов. Выдвижное (ящики, бутылочница,
    // карго) узнаём по тому, что стоит ЗА фасадом: покупные боковины/корзина/направляющие и детали «…ящика»
    // в пределах фасада уходят вглубь шкафа на 250+ мм. Лишь петли у края — это дверь (ниже).
    // Фасад без всего позади и шире своей высоты в 1,5 раза — тоже ящик (в стопке ящиков).
    if (this.model.source === 'pro100' || this.model.source === 'sketchup') {
      for (const f of items) {
        const nm = f.part.name || '';
        if (used.has(f) || f.part.buy || !/фасад/i.test(nm) || /фальш/i.test(nm)) continue;
        const fb = f.box, s = fb.getSize(new THREE.Vector3());
        const ax = s.x < s.z ? 'x' : 'z', pl = ax === 'x' ? 'z' : 'x';
        if (s[ax] > 40 || s.y < 60 || fb.max.y < 170) continue;          // цоколь — не ящик
        const mem = [];
        for (const o of items) {
          if (o === f || used.has(o)) continue;
          const b = o.box;
          if (b.min.y < fb.min.y - 15 || b.max.y > fb.max.y + 15 || b.min[pl] < fb.min[pl] - 15 || b.max[pl] > fb.max[pl] + 15) continue;
          if (!o.part.buy && !/ящик/i.test(o.part.name || '')) continue;
          const front = b.min[ax] >= fb.max[ax] - 2, back = b.max[ax] <= fb.min[ax] + 2;
          if (!front && !back) continue;
          if ((front ? b.min[ax] - fb.max[ax] : fb.min[ax] - b.max[ax]) > 700) continue;
          mem.push({ o, sg: front ? 1 : -1 });
        }
        // Выдвижное крепится к фасаду: от фасада по касающимся деталям (зазор ≤ 3 мм), и среди
        // прикреплённых прямо к фасаду есть длинная вглубь (боковина ящика, рейка карго ≥ 200 мм).
        // У двери к фасаду прикреплены только петли — короткие; посуда в шкафу фасада не касается.
        const chain = sgn => {
          const cand = mem.filter(x => x.sg === sgn).map(x => x.o);
          const side = [], seen = new Set(), queue = [fb];
          let longDirect = false;
          while (queue.length) {
            const src = queue.shift(), b0 = src.clone().expandByScalar(3);
            for (const o of cand) if (!seen.has(o) && b0.intersectsBox(o.box)) {
              seen.add(o); side.push(o); queue.push(o.box);
              if (src === fb && o.box.max[ax] - o.box.min[ax] >= 200) longDirect = true;
            }
          }
          const body = new THREE.Box3(); side.forEach(o => body.union(o.box));
          const depth = side.length ? body.max[ax] - body.min[ax] : 0;
          const faceArea = s[pl] * s.y;
          const big = side.some(o => { const z = o.box.getSize(new THREE.Vector3()); return o.part.buy && z[pl] * z.y > faceArea * 0.7; });   // встроенная техника
          return { side, depth, ok: longDirect && depth >= 250 && side.length >= 3 && !big, any: cand.length };
        };
        const cp = chain(1), cn = chain(-1);
        const best = cp.ok && (!cn.ok || cp.depth >= cn.depth) ? cp : cn.ok ? cn : null;
        const pullOut = !!best, side = best ? best.side : [], depth = best ? best.depth : 0;
        // Без ничего позади — ящик, только если похож на фасад ящика: не ниже 90 мм и не под потолком
        // (карниз/фриз 100 мм на высоте 2,4 м и мелкие планки «Фасад» из PRO100 — не ящики).
        const plainDrawer = !pullOut && !cp.any && !cn.any && s[pl] >= s.y * 1.5 && s.y >= 90 && fb.min.y < 1900;
        if (!pullOut && !plainDrawer) continue;
        const out = new THREE.Vector3(); out[ax] = 1;
        if (pullOut) out[ax] = best === cp ? -1 : 1;                     // наружу — от содержимого
        else facadeOutward(f, out);
        const dir = out;
        [f, ...side].forEach(o => used.add(o));
        this.movers.push({ type: 'drawer', items: [f, ...side], dir, dist: pullOut ? Math.min(Math.max(depth * 0.75, 150), 500) : 300, k: 0 });
      }
    }

    // Двери
    // Дверь — только панель с петлями: чашка петли (отверстие ≥30 мм), крепёж «петля» на панели
    // или покупная петля вплотную. Нет петель — не дверь, не открываем (даже если называется «фасад»).
    const fsx = this.model.fasteners || [];
    // Только чашка петли (≥30 мм, или ≥20 мм у крепежа «петля»): ответная планка петли крепится шурупами к боковине —
    // по ней боковина не должна становиться дверью.
    const cups = (this.model.holes || []).filter(h => h.dia >= 30 || (h.dia >= 20 && h.f >= 0 && fsx[h.f] && /петл/i.test(fsx[h.f].name || '')))
      .map(h => new THREE.Vector3(...h.p));
    // Сама петля, а не монтажная планка/профиль «под петли» (они на стойке, по ним стойка не дверь).
    const hingeBoxes = items.filter(o => o.part.buy && /петл/i.test(o.part.name || '') && !/под\s*петл|профил|планк|ответн/i.test(o.part.name || '')).map(o => o.box);
    const doorCand = [];
    // Рамочная дверь из покупных деталей (алюминиевый профиль MF и т.п. + стекло): петли — в профиле «под петли».
    const frameRe = /профил|стекл|уголок для сборки|фрезеровк/i;
    {
      // Одна рамочная дверь = одно стекло; каждый профиль/уголок/фрезеровка — к ближайшему стеклу (соседние рамки не склеиваются).
      const glass = items.filter(o => o.part.buy && !used.has(o) && /стекл/i.test(o.part.name || '') && o.box.max.y - o.box.min.y > 300);
      const mem = glass.map(() => []);
      for (const o of items) {
        if (!o.part.buy || used.has(o) || /стекл/i.test(o.part.name || '') || !frameRe.test(o.part.name || '')) continue;
        // Сначала по пути в выгрузке («… / ШК-15 / Фасад П ШК-15 / …» — деталь лежит в сборке своей двери),
        // иначе — ближайшее стекло по центру детали (у соседних рамок зазор ~20 мм, боксы касаются обеих).
        const c = o.box.getCenter(new THREE.Vector3()), op = o.part.path || '';
        const byPath = glass.map((g, i) => i).filter(i => { const gp = glass[i].part.path || ''; return gp && gp.split(' / ').length >= 2 && (op === gp || op.startsWith(gp + ' / ')); });
        let bi = -1, bd = byPath.length ? 400 : 60;
        (byPath.length ? byPath : glass.map((g, i) => i)).forEach(i => { const d = glass[i].box.distanceToPoint(c); if (d < bd) { bd = d; bi = i; } });
        if (bi >= 0) mem[bi].push(o);
      }
      glass.forEach((g, i) => {
        const hinge = mem[i].filter(o => /под\s*петл/i.test(o.part.name || ''));
        if (!hinge.length) return;                                     // стекло без профиля под петли — не дверь
        const box = g.box.clone(); mem[i].forEach(o => box.union(o.box));
        const inBox = cups.filter(c => box.distanceToPoint(c) < 3);
        mem[i].filter(o => /фрезеровк/i.test(o.part.name || '')).forEach(o => inBox.push(o.box.getCenter(new THREE.Vector3())));
        if (!inBox.length) { const lng = hinge.reduce((a, b) => (b.box.max.y - b.box.min.y > a.box.max.y - a.box.min.y ? b : a)); inBox.push(lng.box.getCenter(new THREE.Vector3())); }
        doorCand.push({ it: g, cups: inBox, frame: mem[i] });
      });
    }
    const lidCand = [];
    for (const it of items) {
      if (used.has(it) || it.part.buy) continue;
      const nm = it.part.name || '';
      const n = normalOf(it);
      if (Math.abs(n.y) > 0.7) { lidCand.push(it); continue; }   // горизонтальные — откидные крышки/двери (ниже)
      const inBox = cups.filter(c => it.box.containsPoint(c) || it.box.distanceToPoint(c) < 2);
      if (!inBox.length && !structRe.test(nm)) {   // петля фурнитурой без отверстий — её центр как чашка (не у корпуса)
        const g = it.box.clone().expandByScalar(3);
        for (const hb of hingeBoxes) if (g.intersectsBox(hb)) inBox.push(hb.getCenter(new THREE.Vector3()));
      }
      if (inBox.length) doorCand.push({ it, cups: inBox });
      // Петель в выгрузке нет, но деталь названа фасадом/дверью — тоже дверь (сторона петель — по «Л/П» в названии или краю блока).
      // «ПН» — накладная панель (декор сбоку, радиусный торец): не дверь.
      else if ((isFacade(nm) || /^ф[\s.-]/i.test(nm)) && !/ящик|яшик|ящ\.|выдв|купе|раздвиж/i.test(nm) && (isFacadeHead(nm) || !structRe.test(nm)) && !/(^|[\s.-])ПН([\s.-]|$)/.test(nm)) {
        const sz = it.box.getSize(new THREE.Vector3());
        if (sz.y > 150 && Math.max(sz.x, sz.z) > 150) doorCand.push({ it, cups: [], byName: true });
      }
    }
    doorCand.forEach(dc => doorSet.add(dc.it));
    doorCand.sort((a, b) => (a.byName ? 1 : 0) - (b.byName ? 1 : 0) || b.cups.length - a.cups.length);
    for (const dc of doorCand) {
      const it = dc.it; if (used.has(it)) continue;
      used.add(it);
      const frame = [it], dbox = it.box.clone();
      let n;
      if (dc.frame) {
        for (const o of dc.frame) if (!used.has(o)) { used.add(o); frame.push(o); dbox.union(o.box); }
        const s = dbox.getSize(new THREE.Vector3());
        n = s.x < s.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
        facadeOutward({ box: dbox, center: dbox.getCenter(new THREE.Vector3()), part: it.part }, n);
      } else {
        n = normalOf(it); n.y = 0; n.normalize();
        facadeOutward(it, n);              // сторона «наружу» — по геометрии корпуса рядом, не по центру блока
      }
      const h = new THREE.Vector3().crossVectors(Y, n).normalize();
      // Рамочная дверь (алюминиевый профиль + стекло): петли в одном профиле —
      // собираем все касающиеся детали в той же плоскости.
      if (!dc.frame) {
        const [hh0, hh1] = range(it.box, h);
        if (Math.min(hh1 - hh0, it.box.max.y - it.box.min.y) < 80) {
          const [s0, s1] = range(it.box, n);
          let grew = true;
          while (grew) {
            grew = false;
            const g = dbox.clone().expandByScalar(1.5);
            for (const o of items) {
              if (used.has(o) || o.part.buy || !g.intersectsBox(o.box)) continue;
              const [o0, o1] = range(o.box, n);
              if (o1 - o0 > 60 || o0 < s0 - 15 || o1 > s1 + 15) continue;
              used.add(o); frame.push(o); dbox.union(o.box); grew = true;
            }
          }
        }
      }
      const extra = frame.slice(1).concat(dc.frame ? [] : attach(dbox, n, h)); extra.forEach(x => used.add(x));   // рамка из профилей уже полная — закладные стойки не цепляем
      const [h0, h1] = range(dbox, h), [n0, n1] = range(dbox, n), y0 = dbox.min.y, y1 = dbox.max.y;
      let edge;
      if (dc.cups.length) {
        const m = new THREE.Vector3(); dc.cups.forEach(p => m.add(p)); m.multiplyScalar(1 / dc.cups.length);
        const hc = m.dot(h), d = { l: hc - h0, r: h1 - hc, t: y1 - m.y, b: m.y - y0 };
        edge = Object.keys(d).reduce((a, k) => d[k] < d[a] ? k : a, 'l');
      } else {
        const nm = ' ' + (it.part.name || '') + ' ';
        if (/\sЛ[\s.]/.test(nm)) edge = 'l';
        else if (/\sП[\s.]/.test(nm)) edge = 'r';
        else { const bb = blockBox.get(it.part.block || '—'); const [b0, b1] = bb && !bb.isEmpty() ? range(bb, h) : [h0, h1]; edge = (h0 - b0) <= (b1 - h1) ? 'l' : 'r'; }
      }
      const pivot = new THREE.Vector3(), axis = new THREE.Vector3();
      const at = (hv, yv) => h.clone().multiplyScalar(hv).add(n.clone().multiplyScalar(n1)).setY(yv);
      if (edge === 'l' || edge === 'r') { pivot.copy(at(edge === 'l' ? h0 : h1, 0)); axis.copy(Y); }
      else { pivot.copy(at(0, edge === 't' ? y1 : y0)); axis.copy(h); }
      const ang = edge === 'l' || edge === 'r' ? THREE.MathUtils.degToRad(100) : THREE.MathUtils.degToRad(80);
      // Направление поворота: свободный край уходит наружу.
      const q = new THREE.Quaternion().setFromAxisAngle(axis, 0.2);
      const dmid = dbox.getCenter(new THREE.Vector3());
      const moved = dmid.clone().sub(pivot).applyQuaternion(q).add(pivot);
      const sign = moved.sub(dmid).dot(n) >= 0 ? 1 : -1;
      this.movers.push({ type: 'door', items: [it].concat(extra), pivot, axis, angle: ang * sign, k: 0 });
    }

    // Откидные: горизонтальный фасад с чашками петель, или «Фасад/Дверь/Крышка», лежащий в сборке «Дверь…»
    // (крышка скамьи, откидная дверь шкафа, нарисованного лёжа). Петли — у края с чашками, без них — у заднего края.
    for (const it of lidCand) {
      if (used.has(it)) continue;
      const nm = it.part.name || '', path = it.part.path || '';
      const inBox = cups.filter(c => it.box.distanceToPoint(c) < 2);
      if (!inBox.length && !((isFacade(nm) || /крышк/i.test(nm)) && /двер|крышк|откид/i.test(path + ' ' + nm))) continue;
      if (structRe.test(nm) && !inBox.length) continue;
      const b = it.box, sz = b.getSize(new THREE.Vector3());
      if (sz.x < 150 || sz.z < 150 || sz.y > 60) continue;
      // Наружу (вверх/вниз) — сторона без корпуса; вес детали — по близости к фасаду.
      let signed = 0;
      for (const o of items) {
        if (o === it || o.part.buy || o.cat === 'room' || used.has(o)) continue;
        const ob = o.box;
        if (ov(b.min.x, b.max.x, ob.min.x, ob.max.x) < 30 || ov(b.min.z, b.max.z, ob.min.z, ob.max.z) < 30) continue;
        const d = (ob.min.y + ob.max.y) / 2 - (b.min.y + b.max.y) / 2;
        if (Math.abs(d) < 25 || Math.abs(d) > 700) continue;
        const gap = Math.max(0, d > 0 ? ob.min.y - b.max.y : b.min.y - ob.max.y);
        signed += Math.sign(d) / (1 + gap / 40);
      }
      const up = signed > 0 ? -1 : 1;                           // корпус сверху → открывается вниз
      used.add(it);
      // Вместе с фасадом: детали той же сборки «Дверь…», касающиеся его (вставка ХДФ, планка).
      const segs = path.split(' / '), di = segs.findIndex(x => /двер|крышк/i.test(x));
      const pre = di >= 0 ? segs.slice(0, di).join(' / ') : '';
      const g = b.clone().expandByScalar(70), extra = [];
      for (const o of items) {
        if (used.has(o) || o === it || o.part.buy || !pre) continue;
        if (!(o.part.path || '').startsWith(pre) || !g.containsBox(o.box)) continue;
        extra.push(o); used.add(o);
      }
      // Край петель: по чашкам, иначе задний (меньший Z — у стены).
      let edge;
      if (inBox.length) {
        const m = new THREE.Vector3(); inBox.forEach(p => m.add(p)); m.multiplyScalar(1 / inBox.length);
        const d = { x0: m.x - b.min.x, x1: b.max.x - m.x, z0: m.z - b.min.z, z1: b.max.z - m.z };
        edge = Object.keys(d).reduce((a, k) => d[k] < d[a] ? k : a, 'x0');
      } else edge = sz.x >= sz.z ? 'z0' : 'x0';
      const yF = up > 0 ? b.max.y : b.min.y;
      const pivot = new THREE.Vector3((b.min.x + b.max.x) / 2, yF, (b.min.z + b.max.z) / 2);
      let axis;
      if (edge[0] === 'x') { pivot.x = edge === 'x0' ? b.min.x : b.max.x; axis = new THREE.Vector3(0, 0, 1); }
      else { pivot.z = edge === 'z0' ? b.min.z : b.max.z; axis = new THREE.Vector3(1, 0, 0); }
      const ang = THREE.MathUtils.degToRad(95);
      const c = b.getCenter(new THREE.Vector3());
      const q = new THREE.Quaternion().setFromAxisAngle(axis, 0.2);
      const sign = (c.clone().sub(pivot).applyQuaternion(q).add(pivot).y - c.y) * up >= 0 ? 1 : -1;
      this.movers.push({ type: 'door', items: [it].concat(extra), pivot, axis, angle: ang * sign, k: 0 });
    }
    for (const m of this.movers) for (const it of m.items) it.mover = m;
  }

  moverOf(part) { const it = this.items.find(i => i.part === part); return it && it.mover || null; }

  // Открыть/закрыть всё или одну дверь/ящик. Скорость — this.openSpeed (0.4…2, 1 — обычно).
  // Двери открываются почти вместе; ящики одной колонны — по очереди: при открытии снизу вверх,
  // при закрытии сверху вниз. Колонны идут одновременно.
  moverDur(m) { return (m.type === 'door' ? 1500 : 1150) / (this.openSpeed || 1) / (m.spd || 1); }
  // kind: 'all' — всё, 'door' — дверцы (и купе), 'drawer' — ящики и дверцы, которые стоят у них на пути
  setOpen(on, kind = 'all') {
    this.opened = on; this.openKind = on ? kind : '';
    for (const [m, to, delay] of this.openPlan(on, kind)) if (to || !m.manual || m.k > 0 || this.moverOpen(m)) this.animMover(m, to, delay);
  }
  // Ящик или дверца — по самому движению (тип из Базиса или заданный вручную), а не по имени
  isBox(m) {
    if (m.type !== 'slide' || m.bazis !== 22 || !m.dir) return m.type === 'drawer';
    // сдвиг без типа элемента: объёмный короб или панель, едущая от лица, — ящик; плоская, едущая вбок, — купе
    if (m._bx == null) {
      const b = new THREE.Box3(); for (const it of m.items) if (it.box && !it.box.isEmpty()) b.union(it.box);
      const z = b.isEmpty() ? [0, 0, 0] : b.getSize(new THREE.Vector3()).toArray(), i = z.indexOf(Math.min(...z)); m._bx = z[i] > 60 || Math.abs(m.dir.toArray()[i]) > 0.7;
    }
    return m._bx;
  }
  // Есть ли что открывать: { door, drawer } — сколько движений
  openCount() { const c = { door: 0, drawer: 0 }; for (const m of [...this.movers, ...this.manual]) c[this.isBox(m) ? 'drawer' : 'door']++; return c; }
  // Дверцы, через которые ящики прошли бы насквозь: путь ящика пересекает закрытую дверцу
  _doorsAhead() {
    const all = [...this.movers, ...this.manual], out = new Set(), box = m => { const b = new THREE.Box3(); for (const it of m.items) if (it.box && !it.box.isEmpty()) b.union(it.box); return b; };
    const doors = all.filter(m => !this.isBox(m)).map(m => [m, box(m)]).filter(x => !x[1].isEmpty());
    for (const m of all) if (this.isBox(m) && m.dir) {
      const b = box(m); if (b.isEmpty()) continue;
      const way = b.clone().union(b.clone().translate(m.dir.clone().multiplyScalar(m.dist || 0))).expandByScalar(-4);
      for (const [d, db] of doors) if (!d.items.some(it => m.items.includes(it)) && way.intersectsBox(db)) out.add(d);
    }
    return out;
  }
  // Порядок открывания всего: [движение, куда, задержка мс]
  openPlan(on, kind = 'all') {
    const ahead = on && kind === 'drawer' ? this._doorsAhead() : null;
    const want = m => on && (kind === 'all' || (kind === 'drawer' ? this.isBox(m) || ahead.has(m) : !this.isBox(m))) ? 1 : 0;
    const plan = this.manual.map(m => [m, want(m), 0]);   // и заданные вручную
    const doors = this.movers.filter(m => m.type === 'door'), boxes = this.movers.filter(m => m.type !== 'door');
    const cen = m => { if (!m._c) { const b = new THREE.Box3(); for (const it of m.items) b.union(it.box); m._c = b.getCenter(new THREE.Vector3()); } return m._c; };
    const cols = new Map();
    for (const m of boxes) {
      const c = cen(m), key = (m.items[0].part.block || '') + '|' + Math.round(c.x / 60) + '|' + Math.round(c.z / 60);
      if (!cols.has(key)) cols.set(key, []); cols.get(key).push(m);
    }
    const sp = this.openSpeed || 1;
    // при открытии: сначала двери, потом ящики; при закрытии — наоборот
    const dStart = on ? 0 : 0, bStart = on && doors.some(want) ? 500 / sp : 0;
    doors.forEach((m, i) => plan.push([m, want(m), (on ? dStart : (boxes.length ? 700 / sp : 0)) + Math.min(i * 90, 900) / sp]));
    for (const col of cols.values()) {
      col.sort((a, b) => on ? cen(a).y - cen(b).y : cen(b).y - cen(a).y);
      col.forEach((m, i) => plan.push([m, want(m), (on ? bStart : 0) + i * this.moverDur(m) * 0.55]));
    }
    return plan;
  }
  toggleMover(m) { if (m) this.animMover(m, m.k > 0.5 ? 0 : 1, 0); }
  // Окно рендера: что под точкой кадра (доли 0…1) у камеры cam — { mover } фасада или ящика, { room } — деталь помещения.
  // Сам 3D-вид не меняется: двери каждого окна живут в самом окне (withShot).
  shotHit(x, y, cam) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), cam);
    const hit = this.section.first(ray.intersectObjects(this.items.filter(it => it.obj.visible && !it.dim).map(it => it.mesh), false)), it = hit && hit.object.userData.item;
    if (!it) return null;
    if (it.cat === 'room') return { room: it.part };
    if (it.mover) return { mover: it.mover };
    const f = this.manualInfo(it.part); if (!f || !f.front) return null;
    this.setManual(it.part, { open: false });                // движение для фасада без анимации Базиса: создаём закрытым
    const m = this._frontRoot(it).mover; if (!m) return null;
    this.tweens = this.tweens.filter(t => t.mover !== m); m.k = 0;
    return { mover: m };
  }
  // Детали помещения: стены, пол, потолок и мелочь на них
  roomParts() { return this.items.filter(it => it.cat === 'room' && this._roomBase(it)).map(it => it.part); }
  _roomBase(it) { const p = it.part; return !this.hidden.has(p) && (p.buy ? this.showFurn && !this.block : !this.block || p.block === this.block); }
  // Кадр со своими дверями и стенами: o.ks — Map(движение → 0…1), o.hide — спрятанные детали помещения,
  // o.auto() — камера кадра: спрятать то, что загораживает изделие от неё; без неё стены видны. После fn всё как было.
  withShot(o, fn) {
    if (this.buildState) return fn();
    const kWas = [], vis = [], its = new Set(), cam = this.camera, tgt = this.controls.target;
    const put = () => { for (const it of its) { this.placeItem(it); it.obj.updateMatrixWorld(true); } if (its.size && this.fast) this.fast.place(); };
    if (o.ks) for (const m of [...this.movers, ...this.manual]) { const k = o.ks.get(m) || 0; if (Math.abs(k - m.k) > 1e-6) { kWas.push([m, m.k]); m.k = k; for (const it of this.moverItems(m)) its.add(it); } }
    const next = this._legNext;
    try {
      put();
      let occ = null, legs = null;
      const c = o.auto && o.auto();
      if (c) {
        const p = cam.position.clone(), t = tgt.clone();
        try { cam.position.copy(c.position); tgt.copy(c.position).addScaledVector(c.getWorldDirection(new THREE.Vector3()), 1000); occ = this.computeOccludedRoom(); legs = this._legNext; }
        finally { cam.position.copy(p); tgt.copy(t); this._legNext = next; }
      }
      for (const it of this.items) if (it.cat === 'room') {
        vis.push([it, it.obj.visible]);
        it.obj.visible = this._roomBase(it) && !(o.hide && o.hide.has(it.part)) && !(occ && occ.has(it.part));
        if (it._legs) hideLegs(it, legs && legs.get(it) || 0);
      }
      return fn();
    } finally {
      for (const [m, k] of kWas) m.k = k;
      put(); if (its.size && this.fast) this.fast.dirty = true;
      for (const [it, on] of vis) { it.obj.visible = on; if (it._legs) hideLegs(it, this.autoRoom && this._legHide && this._legHide.get(it) || 0); }
    }
  }
  // ---- «Обзор»: габариты блока, открыть двери/ящики одного блока, облёт блока камерой
  blockBoxOf(b) {
    const box = new THREE.Box3();
    for (const it of this.items) { const p = it.part; if (!p || p.buy || it.cat === 'room' || !it.box) continue; if (!b || (p.block || '—') === b) box.union(it.box); }
    return box.isEmpty() ? null : box;
  }
  openBlock(b, on) { for (const m of [...this.movers, ...this.manual]) if (!b || (m.items[0].part.block || '—') === b) { if (on ? m.k < 1 : m.k > 0) this.animMover(m, on ? 1 : 0, 0); } }
  // Перелёт к блоку (вид спереди-сбоку-сверху) и медленный облёт вокруг него dur мс — как видеосъёмка.
  reviewShot(box, dur, side = 1) {
    if (this._tour) { this.tour(0); if (this.onTourEnd) this.onTourEnd(); }
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const r = Math.max(s.length() / 2, 300);
    const vf = THREE.MathUtils.degToRad(this.camera.fov / 2), hf = Math.atan(Math.tan(vf) * this.camera.aspect);
    const dist = r / Math.sin(Math.min(vf, hf)) * 1.3;
    // Смотрим на блок со стороны комнаты: от блока к центру изделия (угловые кухни — боковые шкафы сбоку),
    // плюс немного спереди и сверху. Прямой ряд — просто спереди-сбоку.
    const mc = this.bbox.getCenter(new THREE.Vector3()), h = mc.clone().sub(c); h.y = 0;
    const d0 = h.length() > Math.max(250, r * 0.6) ? h.normalize().multiplyScalar(0.9).add(new THREE.Vector3(0, 0.38, 0.55)).normalize()
      : new THREE.Vector3(0.42 * side, 0.32, 1).normalize();
    this.camera.near = Math.min(this.camera.near, dist / 100); this.camera.far = Math.max(this.camera.far, dist * 20); this.camera.updateProjectionMatrix();
    const fromT = this.controls.target.clone(), fromOff = this.camera.position.clone().sub(fromT);
    const r0 = fromOff.length(), dir0 = fromOff.clone().normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(dir0, d0), q0 = new THREE.Quaternion();
    const fly = Math.min(1400, Math.max(700, dur * 0.25)), Y = new THREE.Vector3(0, 1, 0), sweep = -0.32 * side;
    this.controls.autoRotate = false;
    let flown = false;
    this.tween(fly, k => {
      const off = dir0.clone().applyQuaternion(q0.clone().slerp(q, k)).multiplyScalar(r0 + (dist - r0) * k);
      this.controls.target.copy(fromT).lerp(c, k); this.camera.position.copy(this.controls.target).add(off);
      if (k === 1) flown = true;
    }, 'cam', easeInOut);
    // затем плавный облёт ~18° (отдельная анимация с тем же ключом — новая съёмка её отменит)
    this.tweens.push({ key: 'cam', t0: performance.now() + fly, dur: Math.max(500, dur - fly), ease: k => k, step: k2 => {
      if (!flown) return;
      this.controls.target.copy(c);
      this.camera.position.copy(c).add(d0.clone().applyAxisAngle(Y, sweep * k2).multiplyScalar(dist * (1 - 0.06 * k2)));
    } });
  }
  // Экранные координаты точки сцены (для пометок поверх 3D); null — если точка за камерой.
  toScreen(v) {
    const p = v.clone().project(this.camera); if (p.z > 1) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, w: r.width, h: r.height };
  }
  // Открыта ли дверь/ящик — с учётом идущей анимации (куда едет, а не где сейчас).
  moverOpen(m) { const t = this.tweens.find(t => t.mover === m); return t ? t.to > 0.5 : m.k > 0.5; }

  // ---- Ручное открывание: фасад без анимации из Базиса. Движение создаётся по требованию и лежит в this.manual
  // (не в this.movers: «Открыть всё», обзор, сборка и внутренние размеры его не учитывают).
  // Оси фасада: n — наружу, v — вверх (у крышки — назад), u — вправо, если смотреть снаружи.
  _frontFrame(it) {
    if (it._ff) return it._ff;
    const m = it.part.m, dot = (b, a) => (b.min.x + b.max.x) / 2 * a.x + (b.min.y + b.max.y) / 2 * a.y + (b.min.z + b.max.z) / 2 * a.z;
    const n = new THREE.Vector3(m[9], m[10], m[11]).normalize();
    const c0 = dot(it.box, n), pt = new THREE.Vector3(), near = it.box.clone().expandByScalar(0.6);
    // Чашки петель (≥30 мм) сверлят с внутренней стороны — самый надёжный признак.
    const cups = (this.model.holes || []).filter(h => h.dia >= 30 && near.containsPoint(pt.set(...h.p))).map(h => new THREE.Vector3(...h.p));
    let inner = 0;
    for (const p of cups) inner += Math.sign(p.dot(n) - c0);
    if (!inner) {
      // Иначе — с какой стороны корпус: соседние детали, перекрывающие фасад по обеим осям плоскости (ближние весомее).
      const ax = ['x', 'y', 'z'].sort((a, b) => Math.abs(n[b]) - Math.abs(n[a])), fb = it.box, N = ax[0];
      for (const o of this.items) {
        if (o === it || o.part.buy || !o.box) continue;
        const b = o.box;
        if ([ax[1], ax[2]].some(a => Math.min(fb.max[a], b.max[a]) - Math.max(fb.min[a], b.min[a]) < Math.min(30, (b.max[a] - b.min[a]) * 0.9))) continue;
        const d = (b.min[N] + b.max[N] - fb.min[N] - fb.max[N]) / 2;
        if (Math.abs(d) < 25 || Math.abs(d) > 700) continue;
        const gap = Math.max(0, d > 0 ? b.min[N] - fb.max[N] : fb.min[N] - b.max[N]);
        if (o.cat === 'room' && (gap > 60 || b.max[N] - b.min[N] > 300)) continue;   // стена считается, только если панель висит прямо на ней
        inner += Math.sign(d * n[N]) / (1 + gap / 40);
      }
    }
    // Корпуса рядом нет: в замере панель или зеркало смотрит внутрь помещения, отдельное изделие — наружу.
    if (!inner && this.bbox) inner = (dot(this.bbox, n) - c0) * (this.items.some(o => o.cat === 'room') ? -1 : 1);
    if (it.mover && !it.mover.manual && it.mover.pivot) {
      // Дверь уже нашлась сама: наружу — туда, куда она открывается.
      const r = it.box.getCenter(pt).sub(it.mover.pivot), d = r.clone().applyAxisAngle(it.mover.axis, Math.sign(it.mover.angle) * 0.2).sub(r).dot(n);
      if (Math.abs(d) > 1) inner = -d;
    }
    if (inner > 0) n.negate();
    const v = Math.abs(n.y) > 0.7 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    v.addScaledVector(n, -v.dot(n)).normalize();
    const f = { n, v, u: new THREE.Vector3().crossVectors(v, n).normalize() };
    Object.assign(f, this._frontExtent([it], f));
    // Сторона петель: ближайший к чашкам край; без чашек — наружный край блока, у широких низких — верх/низ.
    const w = f.u1 - f.u0, h = f.v1 - f.v0; f.cups = cups.length;
    if (cups.length) {
      const avg = fn => cups.reduce((a, p) => a + fn(p), 0) / cups.length;
      f.side = [['left', avg(p => p.dot(f.u) - f.u0)], ['right', avg(p => f.u1 - p.dot(f.u))], ['top', avg(p => f.v1 - p.dot(f.v))], ['bottom', avg(p => p.dot(f.v) - f.v0)]].sort((a, b) => a[1] - b[1])[0][0];
    } else if (Math.abs(n.y) > 0.7) f.side = 'top';
    else if (w > h * 1.8) f.side = (it.box.min.y + it.box.max.y) / 2 > 1300 ? 'top' : 'bottom';
    else { const bb = this.blockBoxOf(it.part.block || '—'); f.side = bb && (f.u0 + f.u1) / 2 - dot(bb, f.u) > 30 ? 'right' : 'left'; }
    return it._ff = f;
  }
  _frontExtent(items, f) {
    const r = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, n0: Infinity, n1: -Infinity }, P = new THREE.Vector3();
    for (const it of items) {
      const pos = it.mesh.geometry.attributes.position, M = it.obj.children[0].matrix;
      for (let i = 0; i < pos.count; i++) {
        P.fromBufferAttribute(pos, i).applyMatrix4(M);
        for (const a of ['u', 'v', 'n']) { const d = P.dot(f[a]); if (d < r[a + 0]) r[a + 0] = d; if (d > r[a + 1]) r[a + 1] = d; }
      }
    }
    return r;
  }
  // Главная деталь двери — самая большая: рамка из профилей и накладки считаются по ней.
  _frontRoot(it) {
    const area = o => (o.part.L || 0) * (o.part.W || 0);
    return it && it.mover ? it.mover.items.filter(o => !o.part.buy && o.part.m).reduce((a, o) => area(o) > area(a) ? o : a, it) : it;
  }
  // Что показать в карточке; null — вручную не открывается (фурнитура, помещение, анимация из Базиса, ящик, купе).
  manualInfo(part) {
    const own = this.items.find(i => i.part === part), m = own && own.mover, it = this._frontRoot(own);
    if (!it || part.buy || it.cat === 'room' || !part.m || !it.box || (m && (m.bazis || m.type !== 'door'))) return null;
    const f = this._frontFrame(it);
    const front = !!m || (Math.min(part.L || 0, part.W || 0) >= 60 && (this.facadeSet().has(part) || isFacade(part.name) || /^ф[\s.-]/i.test(part.name || '')));
    let side = f.side, deg = 60;
    if (m) {
      deg = Math.round(THREE.MathUtils.radToDeg(Math.abs(m.angle)));
      if (m.neg) deg = -deg;
      const a = Math.abs(m.axis.dot(f.v)) > 0.7 ? 'u' : 'v', near0 = m.pivot.dot(f[a]) < (f[a + 0] + f[a + 1]) / 2;
      side = m.side || (a === 'u' ? (near0 ? 'left' : 'right') : (near0 ? 'bottom' : 'top'));
    }
    return { front, side, deg, open: !!m && this.moverOpen(m), moved: !!m, saved: !!m && (m.manual || !!m.orig) };
  }
  // opt: side — left/right/top/bottom, deg — угол, open — открыть/закрыть.
  setManual(part, opt) {
    const info = this.manualInfo(part); if (!info) return;
    const it = this._frontRoot(this.items.find(i => i.part === part)), f = this._frontFrame(it);
    let m = it.mover;
    if (!m) {
      m = { type: 'door', items: [it, ...this._frontAttached(it, f)], k: 0, manual: true };
      this.manual.push(m);
      for (const o of m.items) o.mover = m;
    }
    const side = opt.side || info.side, deg = opt.deg || info.deg, open = opt.open ?? info.open;
    if (!m.manual && !m.orig && (opt.side || opt.deg)) m.orig = { side: m.side, pivot: m.pivot, axis: m.axis, angle: m.angle, neg: m.neg };
    const turn = !m.side || side !== info.side;
    if (turn && (m.manual || side !== info.side)) {
      // Новая сторона петель: ставим на место и открываем заново уже с неё. Ось — у наружной плоскости фасада.
      m.k = 0;
      const own = m.manual ? [it] : m.items.filter(o => !o.part.buy), e = this._frontExtent(own.length ? own : m.items, f);
      const at = (u, v) => new THREE.Vector3().addScaledVector(f.u, u).addScaledVector(f.v, v).addScaledVector(f.n, e.n1);
      const cu = (e.u0 + e.u1) / 2, cv = (e.v0 + e.v1) / 2, vert = side === 'left' || side === 'right';
      m.pivot = at(side === 'left' ? e.u0 : side === 'right' ? e.u1 : cu, side === 'top' ? e.v1 : side === 'bottom' ? e.v0 : cv);
      m.axis = (vert ? f.v : f.u).clone(); m.side = side;
      m.angle = THREE.MathUtils.degToRad(Math.abs(deg)); m.neg = deg < 0;
      const r = at(cu, cv).sub(m.pivot);
      if ((r.clone().applyAxisAngle(m.axis, 0.2).sub(r).dot(f.n) < 0) !== m.neg) m.angle = -m.angle;   // свободный край — наружу, при отрицательном угле — внутрь
      for (const o of m.items) this.placeItem(o);
    } else if (deg !== info.deg) {
      // Новый угол: едем от текущего положения, без рывка.
      const flip = (deg < 0) !== !!m.neg, a = Math.sign(m.angle) * (flip ? -1 : 1) * THREE.MathUtils.degToRad(Math.abs(deg));
      m.k = flip ? 0 : m.k * m.angle / a; m.angle = a; m.neg = deg < 0;
      if (flip) for (const o of m.items) this.placeItem(o);
    }
    this.animMover(m, open ? 1 : 0, 0);
  }
  // Вернуть фасад как был: ручное движение убрать, у двери с автоматическими петлями — прежние петли.
  clearManual(part) {
    const it = this.items.find(i => i.part === part), m = it && it.mover; if (!m || !(m.manual || m.orig)) return;
    this.tweens = this.tweens.filter(t => t.mover !== m);
    m.k = 0;
    for (const o of m.items) this.placeItem(o);
    if (m.manual) { this.manual = this.manual.filter(x => x !== m); for (const o of m.items) o.mover = null; }
    else { Object.assign(m, m.orig); delete m.orig; }
    this.render();
  }
  // п.3 ящик: насколько выдвигается (% от исходного хода) и скорость. null — у детали нет ящика.
  drawerInfo(part) {
    const it = this.items.find(i => i.part === part), m = it && it.mover;
    if (!m || (m.type !== 'drawer' && m.type !== 'slide')) return null;
    return { pct: Math.round((m.dist0 ? m.dist / m.dist0 : 1) * 100), spd: m.spd || 1, open: this.moverOpen(m), mm: Math.round(m.dist), rev: !!m.rev };
  }
  setDrawer(part, opt) {
    const it = this.items.find(i => i.part === part), m = it && it.mover; if (!m || (m.type !== 'drawer' && m.type !== 'slide')) return;
    if (opt.pct) { if (!m.dist0) m.dist0 = m.dist; m.dist = m.dist0 * Math.min(1.5, Math.max(0.1, opt.pct / 100)); for (const o of m.items) this.placeItem(o); }
    if (opt.spd) m.spd = Math.min(3, Math.max(0.25, +opt.spd));
    if (opt.flip) { this.tweens = this.tweens.filter(t => t.mover !== m); m.k = 0; for (const o of m.items) this.placeItem(o); m.dir = m.dir.clone().negate(); m.rev = !m.rev; if (!m.rev) delete m.rev; }
    if (opt.reset) { if (m.dist0) m.dist = m.dist0; delete m.dist0; delete m.spd; for (const o of m.items) this.placeItem(o); }
    if (opt.play) { this.tweens = this.tweens.filter(t => t.mover !== m); m.k = 0; for (const o of m.items) this.placeItem(o); this.animMover(m, 1, 0); }
    else if (opt.open != null) this.animMover(m, opt.open ? 1 : 0, 0);
    this.render();
  }
  // Ручной ящик: блок, у которого в Базисе нет анимации. parts — детали блока (key — его путь, для хранения);
  // на каждый фасад внутри — свой ящик: детали делятся по ближайшему фасаду. Едет наружу от корпуса на 3/4 глубины.
  makeDrawers(parts, key) {
    const set = new Set(parts), its = this.items.filter(i => set.has(i.part) && i.cat !== 'room' && i.box);
    for (const it of its) if (it.mover && it.mover.type === 'door' && (it.mover.manual || it.mover.orig)) this.clearManual(it.part);
    const free = its.filter(i => !i.mover);
    const area = o => (o.part.L || 0) * (o.part.W || 0), fs = this.facadeSet(), pan = free.filter(o => !o.part.buy && o.part.m);
    let fronts = pan.filter(o => Math.min(o.part.L || 0, o.part.W || 0) >= 60 && (fs.has(o.part) || /фасад|^ф[\s.-]/i.test(o.part.name || '')));
    const BACK = /задн|(^|[\s-])зс([\s.]|$)/i;
    let noFront = false;
    if (!fronts.length) { noFront = true; const v = pan.filter(o => Math.abs(o.part.m[10]) < 0.3 && !BACK.test(o.part.name || '')), bk = pan.filter(o => BACK.test(o.part.name || '')), b = (bk.length ? bk : v.length ? v : pan).reduce((a, o) => !a || area(o) > area(a) ? o : a, null); if (b) fronts = [b]; }
    if (!fronts.length) return [];
    const F = fronts.map(fr => ({ fr, f: this._frontFrame(fr), list: [] })), c = new THREE.Vector3();
    const gap = (x, a, b) => Math.max(0, a - x, x - b);
    for (const it of free) {
      it.box.getCenter(c);
      let best = F[0], bd = Infinity;
      for (const g of F) { const d = gap(c.dot(g.f.u), g.f.u0, g.f.u1) + gap(c.dot(g.f.v), g.f.v0, g.f.v1); if (d < bd) { bd = d; best = g; } }
      best.list.push(it);
    }
    const out = [];
    for (const g of F) {
      if (!g.list.length) continue;
      const n = g.f.n.clone(); let d0 = Infinity, d1 = -Infinity;
      // Наружу — туда, где фасад относительно короба: центр остальных деталей ящика лежит позади фасада.
      { const rest = g.list.filter(o => o !== g.fr), cc = new THREE.Vector3(), t = new THREE.Vector3();
        if (rest.length) { rest.forEach(o => cc.add(o.box.getCenter(t))); cc.divideScalar(rest.length);
          if (g.fr.box.getCenter(t).dot(n) < cc.dot(n) - 1) n.negate(); } }
      // Внутренний ящик без фасада: наружу — от задней стенки.
      if (noFront) { const bk = g.list.find(o => !o.part.buy && BACK.test(o.part.name || '')), rest = g.list.filter(o => o !== bk);
        if (bk && rest.length) { const cc = new THREE.Vector3(), t = new THREE.Vector3(); rest.forEach(o => cc.add(o.box.getCenter(t))); cc.divideScalar(rest.length);
          if (bk.box.getCenter(t).dot(n) > cc.dot(n) + 1) n.negate(); } }
      for (const it of g.list) { const b = it.box, ctr = b.getCenter(new THREE.Vector3()).dot(n), h = (Math.abs(n.x) * (b.max.x - b.min.x) + Math.abs(n.y) * (b.max.y - b.min.y) + Math.abs(n.z) * (b.max.z - b.min.z)) / 2; d0 = Math.min(d0, ctr - h); d1 = Math.max(d1, ctr + h); }
      const m = { type: 'drawer', items: g.list, dir: n, dist: Math.min(Math.max((d1 - d0) * 0.75, 150), 600), k: 0, manual: true, mk: key || '' };
      this.manual.push(m); for (const o of m.items) o.mover = m; out.push(m);
    }
    this.render();
    return out;
  }
  // Заданное вручную открывание — для хранения в модели: номер детали, имя (проверка), петли, угол.
  animState() {
    const doors = [...this.manual, ...this.movers.filter(m => m.orig)].map(m => {
      const it = this._frontRoot(m.items[0]), f = this.manualInfo(it.part);
      return f && { i: this.items.indexOf(it), k: it.part.name || '', side: f.side, deg: f.deg };
    }).filter(Boolean);
    const drs = [...this.movers, ...this.manual].filter(m => (m.type === 'drawer' || m.type === 'slide') && (m.dist0 || m.spd || m.manual || m.rev)).map(m => {
      const it = m.items.find(o => !o.part.buy) || m.items[0];
      const r = { i: this.items.indexOf(it), k: it.part.name || '', dr: Math.round((m.dist0 ? m.dist / m.dist0 : 1) * 100), sp: m.spd || 1 };
      if (m.manual) r.mk = m.mk;
      if (m.rev) r.rv = 1;
      return r;
    });
    return doors.concat(drs);
  }
  applyAnim(list) {
    const made = new Set();
    for (const s of Array.isArray(list) ? list : []) {
      if (s.mk != null && !made.has(s.mk)) {           // ручной ящик: сначала создать заново по пути блока
        made.add(s.mk);
        const key = s.mk, own = this.items.filter(o => { const q = o.part.path || ''; return q === key || q.startsWith(key + ' / '); }).map(o => o.part);
        if (own.length) this.makeDrawers(own, key);
      }
      const it = this._savedItem(s);
      if (it && s.dr) { if (s.rv && !(it.mover && it.mover.rev)) this.setDrawer(it.part, { flip: true }); this.setDrawer(it.part, { pct: +s.dr, spd: +s.sp || 1 }); continue; }
      if (it && ['left', 'right', 'top', 'bottom'].includes(s.side) && s.deg && Math.abs(s.deg) <= 180) this.setManual(it.part, { side: s.side, deg: +s.deg, open: false });
    }
  }
  // Ручки и накладки, лежащие на фасаде, едут вместе с ним; петли и доводчики остаются на корпусе.
  _frontAttached(it, f) {
    const P = new THREE.Vector3();
    return this.items.filter(o => {
      if (o === it || o.mover || o.cat === 'room' || !o.box) return false;
      if (o.part.buy && /петл|планк|навес|доводч|амортиз|газлифт|лифт|подъ[её]мн|направл/i.test(o.part.name || '')) return false;
      const r = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, n0: Infinity, n1: -Infinity };
      for (let i = 0; i < 8; i++) {
        P.set(i & 1 ? o.box.max.x : o.box.min.x, i & 2 ? o.box.max.y : o.box.min.y, i & 4 ? o.box.max.z : o.box.min.z);
        for (const a of ['u', 'v', 'n']) { const d = P.dot(f[a]); r[a + 0] = Math.min(r[a + 0], d); r[a + 1] = Math.max(r[a + 1], d); }
      }
      if (r.u0 < f.u0 - 5 || r.u1 > f.u1 + 5 || r.v0 < f.v0 - 5 || r.v1 > f.v1 + 5) return false;
      return r.n0 >= f.n0 - (o.part.buy ? 30 : 1) && r.n0 <= f.n1 + 3 && r.n1 >= f.n0 + 1 && r.n1 <= f.n1 + 120;
    });
  }
  // Прозрачность детали: 0 — как есть, 1 — не видно. Фасад и ящик меняются целиком (кроме фурнитуры на них).
  setSee(part, k) {
    const it = this.items.find(i => i.part === part); if (!it) return;
    for (const o of it.mover ? it.mover.items : [it]) if (!o.part.buy || o === it) o.see = +k || 0;
    this.applyVisibility();
  }
  seeOf(part) { const it = this.items.find(i => i.part === part); return (it && it.see) || 0; }
  // «Материалы» (js/textures.js): своя картинка и направление рисунка — для материала, блока или детали.
  applyMats(st) {
    const R = (st && st.r) || {}, T = (st && st.t) || {}, mats = this.model.mats || {}, one = new Map(); this._matSt = st || null;
    for (const k in R) if (k.startsWith('p:')) { const it = this._savedItem({ i: +k.slice(2), k: R[k].k || '' }); if (it) one.set(it, R[k]); }
    const clads = it => { for (const o of it.clads || []) if (o.userData.edge) this._edgeLook(it, o, R['m:' + o.userData.look.name], T); else { const f = finLook((R['m:' + o.userData.look.name] || {}).f, o.userData.look); this._finMat({ mesh: o }, f); o.userData.fin = f; o.material.roughness = f ? f.r : o.userData.look.r; o.material.metalness = f ? f.m : o.userData.look.m; } };   // кромка и облицовка меняются, даже если сама деталь прежняя
    const rotated = this._rotGeo || (this._rotGeo = new Map());
    for (const it of this.items) if (it._legs) hideLegs(it, 0);          // сетку меняем у целой стены, крылья спрячет applyVisibility
    for (const it of this.items) {
      const p = it.part, mesh = it.mesh, mt = mesh.material;
      const r = p.buy ? {} : { ...R['m:' + p.mat], ...R[`b:${p.block || ''}|${p.mat}`], ...one.get(it) };
      if (!it.o0) { if (!r.t && !r.g && !r.q && !r.f) { clads(it); continue; } it.o0 = { geo: mesh.geometry, map: it.map, base: it.base, flat: it.flat, op: it.baseOp, r: mt.roughness, m: mt.metalness, e: mt.envMapIntensity }; }
      const o = it.o0; let map = o.map, flat = o.flat, look = o, info = mats[p.mat];
      if (r.t && r.t[0] === '@') {
        const src = this.items.find(x => x.part.mat === r.t.slice(1) && !x.part.buy), so = src && (src.o0 || { map: src.map, flat: src.flat, op: src.baseOp, r: src.mesh.material.roughness, m: src.mesh.material.metalness, e: src.mesh.material.envMapIntensity });
        if (so) { info = mats[r.t.slice(1)]; map = so.map; flat = so.flat; look = so; }
      } else if (r.t && T[r.t] && (T[r.t].l ? libUrl(T[r.t].l) : /^data:image\/(webp|jpeg|png);base64,/.test(T[r.t].u || ''))) {   // своя картинка или из «Библиотеки»
        const x = T[r.t], w = Math.min(10000, Math.max(20, +r.w || 1000)); info = { tex: x.l ? libUrl(x.l) : x.u, tw: w, th: w * (x.a > 0 ? x.a : 1) };
        map = this._texFor(r.t, info); flat = /^#[0-9a-f]{6}$/i.test(x.c || '') ? x.c : '#cccccc'; look = { op: 1, r: 0.65, m: 0, e: 0.4 };
      }
      const tall = ((info && (info.th || info.ph)) || 0) >= ((info && (info.tw || info.pw)) || 0), g = r.g || p.grain;
      const rot = !!map && (g === 1 ? tall : g === 2 ? !tall : false) !== !!r.q;
      let geo = it.geo0;
      if (rot && geo.attributes.uv) {
        if (!rotated.has(geo)) { const c = geo.clone(), uv = c.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i); uv.setXY(i, uv.getY(i), -u); } rotated.set(geo, c); }
        geo = rotated.get(geo);
      }
      const fin = finLook(r.f, look); it.fin = fin; it.finLook0 = look;
      if (fin && fin.noMap) { map = null; const c = new THREE.Color(fin.tint === 'mirror' ? '#e8ecef' : flat); flat = '#' + (fin.tint === 'mirror' ? c.multiplyScalar(Math.min(1.1, 0.45 + fin.b / 90)) : c.lerp(new THREE.Color('#ffffff'), 0.6)).getHexString(); }
      mesh.geometry = geo; it.map = map; it.flat = flat; it.base = map ? '#ffffff' : flat; it.baseOp = fin ? fin.op : look.op; it.look = { r: fin ? fin.r : look.r, m: fin ? fin.m : look.m }; mt.envMapIntensity = look.e;
      this._finMat(it, fin); this._surface(it);
      clads(it);
    }
    this.applyVisibility(); this.render();
  }
  // Вид кромки: своя картинка → вид из Базиса → как у самой детали
  _edgeLook(it, o, r, T) {
    const E = o.userData.edge, L = o.userData.look, mats = this.model.mats || {}; r = r || {}; let info = E.info, map = E.map, col = E.col, rr = E.r, mm = E.m, own = E.own;
    const src = r.t && r.t[0] === '@' ? this.items.find(x => x.part.mat === r.t.slice(1) && !x.part.buy) : null, x = r.t && T && T[r.t];
    if (src) { const so = src.o0 || { map: src.map, flat: src.flat, r: src.mesh.material.roughness, m: src.mesh.material.metalness }; info = mats[r.t.slice(1)]; map = so.map; col = so.flat; rr = so.r; mm = so.m; own = true; }
    else if (x && (x.l ? libUrl(x.l) : /^data:image\/(webp|jpeg|png);base64,/.test(x.u || ''))) { const w = Math.min(10000, Math.max(20, +r.w || 1000)); info = { tex: x.l ? libUrl(x.l) : x.u, tw: w, th: w * (x.a > 0 ? x.a : 1) }; map = this._texFor(r.t, info); col = /^#[0-9a-f]{6}$/i.test(x.c || '') ? x.c : '#cccccc'; rr = 0.6; mm = 0; own = true; }
    if (!own) { info = mats[it.part.mat]; map = it.map; col = it.flat; rr = it.look ? it.look.r : E.r; mm = it.look ? it.look.m : E.m; }
    const f = r.f ? finLook(r.f, { op: 1, r: rr, m: mm }) : own ? null : it.fin || null; if (f && r.f && f.noMap) map = null;
    L.map = map; L.col = col; L.op = own ? 1 : it.baseOp; L.r = rr; L.m = mm;
    const tall = ((info && (info.th || info.ph)) || 0) >= ((info && (info.tw || info.pw)) || 0); edgeTurn(o, !!map && tall !== !!r.q);
    this._finMat({ mesh: o }, f); o.userData.fin = f; o.material.roughness = f ? f.r : rr; o.material.metalness = f ? f.m : mm;
  }
  // Кромки модели для «Материалов»: [{ m, t, w, n деталей }]
  edgeList() {
    const r = new Map(); for (const it of this.items) for (const o of it.clads || []) if (o.userData.edge) { const m = o.userData.look.name, x = r.get(m) || { m, t: o.userData.edge.t, w: o.userData.edge.w, n: 0 }; if (!(x.w > 0)) x.w = o.userData.edge.w; x.n++; r.set(m, x); }
    return [...r.values()].sort((a, b) => b.n - a.n);
  }
  _edgeOf(m) { for (const it of this.items) for (const o of it.clads || []) if (o.userData.edge && o.userData.look.name === m) return o; return null; }
  // Яркость блика умеет только «физический» материал: ставим его тем деталям, которым она задана
  _finMat(it, fin) {
    let m = it.mesh.material; if (!fin && !m.isMeshPhysicalMaterial) return;
    if (!m.isMeshPhysicalMaterial) { const n = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(n, m); n.defines = { STANDARD: '', PHYSICAL: '' }; n.clippingPlanes = m.clippingPlanes; n.visible = m.visible; it.mesh.material = n; m.dispose(); m = n; }
    m.specularIntensity = fin ? fin.spec : 1; m.ior = fin ? fin.ior : 1.5;
  }
  // Настройки поверхности для ползунков: f — заданные, cur — что на экране сейчас
  finNow(mat, part) { const it = this.items.find(x => (part ? x.part === part : x.part.mat === mat && !x.part.buy)); if (!it) { const o = this._edgeOf(mat); return finOf(o ? { op: o.userData.look.op, r: o.userData.look.r, m: o.userData.look.m } : { op: 1, m: 0, r: 0.8 }); } const l = it.finLook0 || { op: it.baseOp, ...(it.look || { r: it.mesh.material.roughness, m: it.mesh.material.metalness }) }; return finOf(l); }
  // Размер картинки меняют ползунком: одна текстура на картинку и размер, лишние не копим
  _texFor(id, info) {
    const C = this._ownTex || (this._ownTex = new Map()), key = id + '|' + info.tw; if (C.has(key)) return C.get(key);
    let t = [...C].find(([k, x]) => x && x.image && k.startsWith(id + '|')); t = t ? t[1].clone() : this._texOf(info);
    t.repeat.set(1 / info.tw, 1 / info.th); if (t.image) t.needsUpdate = true; C.set(key, t); return t;
  }
  matName(p) { const st = this._matSt; if (!st) return ''; const it = this.items.find(x => x.part === p), i = this.items.indexOf(it), r = { ...st.r['m:' + p.mat], ...st.r[`b:${p.block || ''}|${p.mat}`], ...st.r['p:' + i] }; return !r.t ? '' : r.t[0] === '@' ? r.t.slice(1) : (st.t[r.t] || {}).n || ''; }
  flatOf(mat) { const it = this.items.find(x => x.part.mat === mat && !x.part.buy); if (it) return (it.o0 || it).flat; const o = this._edgeOf(mat); return o ? o.userData.look.col : ''; }
  seeState() { return this.items.map((it, i) => it.see ? { i, k: it.part.name || '', v: it.see } : null).filter(Boolean); }
  applySee(list) {
    for (const s of Array.isArray(list) ? list : []) {
      const it = this._savedItem(s);
      if (it && s.v > 0 && s.v <= 1) it.see = +s.v;
    }
    this.applyVisibility();
  }
  // Деталь из сохранённой записи: по номеру, а если модель перевыгрузили и номер уже не тот — по единственному такому имени.
  _savedItem(s) {
    const it = this.items[s.i];
    if (it && (it.part.name || '') === s.k) return it;
    const same = this.items.filter(o => (o.part.name || '') === s.k);
    return same.length === 1 ? same[0] : null;
  }
  // Всё открытое вручную — на место, сразу (перед 3D-сборкой).
  resetManual() {
    for (const m of this.manual) { this.tweens = this.tweens.filter(t => t.mover !== m); m.k = 0; for (const it of m.items) this.placeItem(it); }
  }
  animMover(m, to, delay) {
    const from = m.k, its = this.moverItems(m);
    this.tweens = this.tweens.filter(t => t.mover !== m);
    this.tweens.push({ mover: m, to, t0: performance.now() + delay, dur: this.moverDur(m) * Math.min(1, Math.max(0.35, Math.abs(to - from))), ease: easeInOutSine,
      step: e => { m.k = from + (to - from) * e; for (const it of its) this.placeItem(it); } });
    if (this.onMover) this.onMover(m);
  }

  // Скрыть / показать детали.
  setHidden(parts, hide) {
    for (const p of parts) { if (hide) this.hidden.add(p); else this.hidden.delete(p); }
    this.applyVisibility();
  }
  showAll() { this.hidden.clear(); this.onlyBox = null; this.applyVisibility(); }
  // Оставить только эти детали; фурнитура-«кубики» вне их габарита тоже прячется.
  showOnly(parts) {
    const keep = new Set(parts), b = new THREE.Box3();
    for (const it of this.items) if (keep.has(it.part)) b.union(it.box); else this.hidden.add(it.part);
    this.onlyBox = b.isEmpty() ? null : b.expandByScalar(5); this.applyVisibility();
  }

  // Цвета сцены из текущей темы сайта (светлая/тёмная).
  updateTheme() {
    this._applyBg();
    this._podiumTheme();
    if (this.dims) this.rebuildDims();
    if (this.facGroup) this.buildFacadeDims();
    if (this.hideFacades && this.items) { if (this.innerGroup) { this.scene.remove(this.innerGroup); disposeTree(this.innerGroup); this.innerGroup = null; } this.buildInnerDims(); }
    if (this.fit2 && this.items) { if (this.fitGroup) { this.scene.remove(this.fitGroup); disposeTree(this.fitGroup); this.fitGroup = null; } this.buildFitDims(); }
    if (this.measures && this.measures.length) this._rebuildMeasures();
    if (this.items) this.applyVisibility(); else this.render && this.renderer && this.render();
  }

  // Фон сцены. --bg3d: цвет или transparent (тогда фон — CSS страницы: стена студии / кирпич с неоном),
  // --bg3d-base — цвет этого фона для снимков и для выбора светлых/тёмных цветов размеров.
  _applyBg(solid = false) {
    // Сетка-пол — только на экране: в снимках, обложке и документах её нет
    if (this.grid) { if (solid) { if (this._gridWas === undefined) this._gridWas = this.grid.visible; this.grid.visible = false; } else if (this._gridWas !== undefined) { this.grid.visible = this._gridWas; this._gridWas = undefined; } }
    const css = getComputedStyle(document.documentElement);
    const v = css.getPropertyValue('--bg3d').trim(), base = css.getPropertyValue('--bg3d-base').trim();
    const transparent = !v || v === 'transparent';
    this.bgColor.set((transparent ? base : v) || '#eef1f4');
    this.dark = this.bgColor.getHSL({}).l < 0.5;
    if (this.studio && this.realistic) { this.bgColor.set(this.dark ? 0x3a3a3d : 0xe2dfda); this.scene.background = this.studio.backdrop(this.dark); return; }
    this.scene.background = (transparent && !solid) ? null : this.bgColor;
  }
  // Цвет неона из темы (настройки бренда) — для кольца подиума.
  neonColor() {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--neon').trim();
    return v || '#a855f7';
  }

  // Вид: 'color' — текстуры, 'edges' — рёбра (ровный цвет и чёткие контуры), 'wire' — каркас (только линии),
  // 'half' — полупрозрачно, 'xray' — рентген (всё полупрозрачное, видно внутренности и присадку).
  setMode(m) { this.colorMode = m; this.xray = m === 'xray'; this.applyVisibility(); }

  setShadows(on) {
    this.shadows = on; if (this.studio) return;               // в «Студии» тени всегда, выбор вступит в силу после неё
    this.sun.castShadow = on; if (this.ground) this.ground.visible = on;
    this.renderer.shadowMap.needsUpdate = true; this.render();
  }
  setGridStep(v) { if (this.grid) this.grid.setStep(v); this.render(); }
  setGrid(on) { if (this.studio) this.studio.grid = on; if (this.grid) this.grid.visible = on; this.render(); }

  // Тонкая светящаяся полоска-«паз» внутри LED-детали (строится один раз, следует за деталью).
  // #10: светится только паз, а не вся деталь целиком.
  buildGlowStrips() {
    this.glowStrips = [];
    const dif = this.items.some(i => i.led && isDif(i.part));
    for (const it of this.items.filter(i => i.led)) {
      const geo0 = it.mesh.geometry;
      if (isDif(it.part)) {                                  // рассеиватель: светится вся его форма, в том числе гнутая
        const m = new THREE.Mesh(geo0, new THREE.MeshBasicMaterial({ color: LED_COLOR, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        m.visible = false; m.renderOrder = 6; it.mesh.add(m); it.glowBar = m; this.glowStrips.push(m);
        continue;
      }
      if (dif && isGoods(it.part)) continue;                 // профиль при рассеивателе сам не светится
      if (!geo0.boundingBox) geo0.computeBoundingBox();
      // Панель с пазом подсветки: светятся сами грани паза (дно и стенки) по всей длине.
      const groove = isGoods(it.part) ? null : grooveGeometry(geo0, ledCuts(it.part));
      if (groove) {
        const gm = new THREE.Mesh(groove, new THREE.MeshBasicMaterial({
          color: LED_COLOR, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        gm.visible = false; gm.renderOrder = 6;
        it.mesh.add(gm); it.glowBar = gm; this.glowStrips.push(gm);
        continue;
      }
      const bb = geo0.boundingBox, s = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
      // Сам светильник (профиль, лента — покупное): светится целиком. Паз в сетке не нашёлся — не светим ничего.
      if (isGoods(it.part)) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(Math.max(s.x * 1.02, 1.5), Math.max(s.y * 1.02, 1.5), Math.max(s.z * 1.02, 1.5)),
          new THREE.MeshBasicMaterial({ color: LED_COLOR }));
        bar.position.copy(c); bar.visible = false; bar.renderOrder = 6;
        it.mesh.add(bar); it.glowBar = bar; this.glowStrips.push(bar);
        continue;
      }
    }
  }
  // Подсветка: свечение паза LED-элементов + мягкий свет на соседние детали.
  // Если в модели нет помеченных элементов — кнопка ничего не меняет (это норма).
  setGlow(on) {
    this.glow = on;
    if (!this.glowStrips) this.buildGlowStrips();
    const leds = this.items.filter(it => it.glowBar);
    if (!this.glowLights) { this.glowLights = new THREE.Group(); this.scene.add(this.glowLights); }
    if (on && !this.glowLights.children.length && leds.length) {
      // мягкий свет на соседние детали — от самого паза, слабый; у длинных полос несколько точек, всего не больше 14
      const L = leds.map(it => { it.glowBar.updateWorldMatrix(true, false); const b = new THREE.Box3().setFromObject(it.glowBar); return { b, s: b.getSize(new THREE.Vector3()) }; });
      for (const x of L) x.d = Math.max(x.s.x, x.s.y, x.s.z, 50);
      L.sort((p, q) => q.d - p.d);
      let left = 14;
      for (const [i, x] of L.entries()) {
        const n = Math.min(3, Math.max(1, Math.round(x.d / 700)), left - (L.length - 1 - i) > 1 ? left - (L.length - 1 - i) : 1); if (left <= 0) break;
        for (let k = 0; k < n; k++, left--) {
          const pl = new THREE.PointLight(LED_COLOR, 0, Math.max(x.d / n, 250) * 1.2, 1.4), ax = x.d === x.s.x ? 'x' : x.d === x.s.y ? 'y' : 'z';
          x.b.getCenter(pl.position); pl.position[ax] = x.b.min[ax] + x.s[ax] * (k + 0.5) / n; this.glowLights.add(pl);
        }
      }
    }
    this._glowPaint();
    this.applyVisibility();        // покажет/спрячет полоски-пазы и обновит рендер
    return leds.length;
  }

  // Вид света: яркость 0,1–2 и температура, K (js/ledpanel.js)
  setGlowLook(b, k) { this.glowLook = { b, c: kelvin(k) }; this._glowPaint(); this.render(); }
  _glowPaint() {
    const g = this.glowLook || { b: 1, c: new THREE.Color(LED_COLOR) };
    for (const m of this.glowStrips || []) m.material.color.copy(g.c).multiplyScalar(0.45 + 0.55 * Math.min(1, g.b));
    if (this.glowLights) for (const pl of this.glowLights.children) { pl.color.copy(g.c); pl.intensity = this.glow ? Math.max(60, pl.distance * 0.3) * g.b * (this.realistic ? 1.8 : 1) : 0; }
  }
  hasLed() { return !!(this.items && this.items.some(i => i.led)); }

  // ---------------------------------------------------------------- авторазмеры
  // Пунктирная образмерка (выносные + размерные линии дашем, подписи-спрайты в мм):
  // общие габариты модели, габариты блоков ШК-N, просветы между полками, габариты ящиков.
  // Всё в отдельной группе this.dimGroup, которую setDims(false) просто прячет.
  setDims(on) {
    this.dims = on;
    if (on) { if (!this.dimGroup) this.buildDims(); if (this.dimGroup) this.dimGroup.visible = true; }
    else if (this.dimGroup) this.dimGroup.visible = false;
    this.render();
  }
  rebuildDims() {
    if (this.dimGroup) { this.scene.remove(this.dimGroup); disposeTree(this.dimGroup); this.dimGroup = null; }
    if (this.dims) { this.buildDims(); if (this.dimGroup) this.dimGroup.visible = true; }
    this.render();
  }
  // Свои места размеров (потянули мышью или пальцем, см. dimdrag.js): { ключ: [поперёк, вдоль] }.
  // Замеры линейкой (ключ «m:») живут до закрытия модели и наружу не отдаются.
  setDimPos(o) { this.dimPos = { ...(o || {}) }; this.setDimOpts({}); }
  dimPosState() { const o = {}; for (const k in this.dimPos) if (!k.startsWith('m:')) o[k] = this.dimPos[k]; return o; }
  // Размер, который можно двигать: своя группа, paint(сдвиг линии, сдвиг цифры вдоль, d) рисует её заново.
  _movable(key, a, b, w, n, h, top, paint) {
    const g = new THREE.Group(), col = this.dimColor, lh = this.dimLabelH, lt = this._labelLight;
    this._g.add(g);
    const D = g.userData.dim = { key, a, b, w, n, h, top, g, along: b.clone().sub(a).normalize(), line: null };
    D.repaint = () => {
      const kg = this._g, kc = this.dimColor, kl = this.dimLabelH, kt = this._labelLight; this._labelLight = lt;
      clearGroup(g); this._g = g; this.dimColor = col; this.dimLabelH = lh;
      const [W, T, over] = this.dimPos[key] || [0, 0], s = w.clone().multiplyScalar(W);
      D.line = [a.clone().add(s), b.clone().add(s)];
      paint(s, T, D);
      D.over = !!over; if (over) for (const o of g.children) o.material.depthTest = false;
      this._g = kg; this.dimColor = kc; this.dimLabelH = kl; this._labelLight = kt;
      g.updateMatrixWorld(true);
    };
    D.repaint();
  }
  // Цифра уехала за конец линии — линию продолжаем до неё.
  _reach(a, b, along, T) {
    const over = Math.abs(T) - a.distanceTo(b) / 2;
    if (over <= 0) return [a, b];
    return T > 0 ? [a, b.clone().addScaledVector(along, over)] : [a.clone().addScaledVector(along, -over), b];
  }
  // Новые настройки размеров — перестраиваем все включённые размеры (красные, синие, зелёные, замеры).
  setDimOpts(o) {
    Object.assign(this.dimOpts, o);
    if (this.dims) this.rebuildDims();
    if (this.hideFacades && this.items) { if (this.innerGroup) { this.scene.remove(this.innerGroup); disposeTree(this.innerGroup); this.innerGroup = null; } this.buildInnerDims(); }
    if (this.fit2 && this.items) { if (this.fitGroup) { this.scene.remove(this.fitGroup); disposeTree(this.fitGroup); this.fitGroup = null; } this.buildFitDims(); }
    this._rebuildMeasures(); this.buildFacadeDims();
    this.render();
  }
  // «Размер фасадов» — своя группа: работает и без «Авторазмеров»
  buildFacadeDims() {
    if (this.facGroup) { this.scene.remove(this.facGroup); disposeTree(this.facGroup); this.facGroup = null; }
    if (!this.dimOpts.facades || !this.items || !this.items.length || !this.bbox) return;
    this.facGroup = drawFacadeDims(this, rmm); this.scene.add(this.facGroup);
  }

  // --- Режим «Скрыть фасады»: прячем двери/фасады, показываем синие внутренние размеры.
  // Множество деталей-фасадов: двери, передние панели ящиков, детали с «фасад/дверь» в имени.
  facadeSet() {
    if (this._facades) return this._facades;
    const set = new Set();
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const it of this.items) { const p = it.part; if (p && !p.buy && it.cat !== 'room' && isFacade(p.name)) set.add(p); }
    for (const m of this.movers || []) {
      if (m.type === 'door') { for (const it of m.items) set.add(it.part); }
      else if (m.type === 'drawer') {
        let front = null, fz = -Infinity;
        for (const it of m.items) {
          const mm = it.part && it.part.m; if (!mm) continue;
          const nz = Math.abs(V(mm[9], mm[10], mm[11]).normalize().z);
          if (nz > 0.6 && it.box && it.box.max.z > fz) { fz = it.box.max.z; front = it.part; }
        }
        if (front) set.add(front);
      }
    }
    this._facades = set; return set;
  }
  // Что сейчас прячет «Скрыть фасады»: hideFacades — true (все), 'door' (фасады дверей) или 'drawer' (фасады ящиков).
  // Ящик узнаём по движению (из Базиса или заданному вручную); у фасада без движения — по имени.
  hidFac() {
    const all = this.facadeSet(), k = this.hideFacades; if (!k || k === true) return all;
    if (this._hidF && this._hidF.k === k && this._hidF.all === all) return this._hidF.set;
    const box = this._boxParts(), set = new Set();
    for (const p of all) if (box.has(p) === (k === 'drawer')) set.add(p);
    this._hidF = { k, all, set }; return set;
  }
  _boxParts() {
    const mv = new Map(); for (const m of [...(this.movers || []), ...(this.manual || [])]) for (const it of m.items) if (it.part && !mv.get(it.part)) mv.set(it.part, this.isBox(m));
    const set = new Set(); for (const p of this.facadeSet()) if (mv.has(p) ? mv.get(p) : /ящ/i.test((p.name || '') + ' ' + (p.des || ''))) set.add(p);
    return set;
  }
  facadeCount() { const all = this.facadeSet().size, drawer = this._boxParts().size; return { all, drawer, door: all - drawer }; }

  // Съёмные полки: горизонтальная панель БЕЗ крепления (нет присадки в теле),
  // находящаяся внутри блока (боковины слева и справа). Исключаем ящики, фасады,
  // планки/царги/цоколи и прочие наружные элементы.
  removableShelfSet() {
    const set = new Set();
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const drawers = new Set();
    for (const mv of this.movers || []) if (mv.type === 'drawer') for (const it of mv.items) drawers.add(it.part);
    const facades = this.facadeSet();
    const trimRe = /планк|царг|цокол|плинтус|карниз|фальш|крагис|зеркал|крыш|кровл|потол|^дно|столешн|подиум/i;
    const holes = this.model.holes || [];
    // Крепление полки = отверстие, которое ВХОДИТ в тело полки (середина или конец сверления внутри неё).
    // Отверстия под полкодержатели сверлятся в боковины рядом с полкой — это не крепление,
    // как и крепёж соседних деталей, лишь касающийся полки.
    const fs = this.model.fasteners || [];
    const supportRe = /полкодерж|полкоде?рж|держатель полк|штифт|pin/i;
    const inside = (box, x, y, z) => x > box.min.x + 0.5 && x < box.max.x - 0.5 && y > box.min.y + 0.5 && y < box.max.y - 0.5 && z > box.min.z + 0.5 && z < box.max.z - 0.5;
    const hasHoleIn = box => {
      for (const h of holes) {
        if (h.f >= 0 && fs[h.f] && supportRe.test(fs[h.f].name || '')) continue;
        const p = h.p, d = h.d || [0, 0, 0], L = h.dep || 0;
        if (inside(box, p[0] + d[0] * L / 2, p[1] + d[1] * L / 2, p[2] + d[2] * L / 2)
          || inside(box, p[0] + d[0] * L * 0.95, p[1] + d[1] * L * 0.95, p[2] + d[2] * L * 0.95)) return true;
      }
      return false;
    };
    // Вертикальные панели (боковины) по блокам — для проверки «внутри блока».
    const sidesByBlock = new Map();
    const normalOf = p => p.m ? V(p.m[9], p.m[10], p.m[11]).normalize() : V(0, 1, 0);
    for (const it of this.items) {
      const p = it.part; if (!p || p.buy || it.cat === 'room' || !it.box) continue;
      if (Math.abs(normalOf(p).y) < 0.3) {
        const b = p.block || '—';
        if (!sidesByBlock.has(b)) sidesByBlock.set(b, []);
        sidesByBlock.get(b).push(it.box);
      }
    }
    for (const it of this.items) {
      const p = it.part; if (!p || p.buy || it.cat === 'room' || !it.box) continue;
      if (drawers.has(p) || facades.has(p)) continue;
      if (trimRe.test(p.name || '')) continue;
      if (Math.abs(normalOf(p).y) < 0.6) continue;              // только горизонтальные панели
      const s = it.box.getSize(new THREE.Vector3());
      if (Math.min(s.x, s.z) < 120) continue;                   // не узкая планка
      if (hasHoleIn(it.box)) continue;                          // есть крепление → не съёмная
      const sides = sidesByBlock.get(p.block || '—') || [];
      const cy = (it.box.min.y + it.box.max.y) / 2;
      let left = false, right = false;
      for (const sb of sides) {
        if (sb.max.y < cy - 5 || sb.min.y > cy + 5) continue;    // боковина перекрывает полку по высоте
        if (sb.max.z < it.box.min.z - 5 || sb.min.z > it.box.max.z + 5) continue;
        if (sb.max.x <= it.box.min.x + 5) left = true;
        if (sb.min.x >= it.box.max.x - 5) right = true;
      }
      if (left && right) set.add(p);
    }
    return set;
  }

  // --- Авто-скрытие стен/пола/потолка, когда они закрывают изделие от камеры.
  setAutoRoom(on) {
    this.autoRoom = on;
    if (!on) { this._occluded = new Set(); this._legHide = null; }
    else { this._occluded = this.computeOccludedRoom(); this._legHide = this._legNext; }
    this.applyVisibility();
  }

  furnitureBox() {
    if (this._furnBox) return this._furnBox;
    const b = new THREE.Box3();
    for (const it of this.items) { const p = it.part; if (!p || p.buy || it.cat === 'room' || !it.box) continue; b.union(it.box); }
    this._furnBox = b.isEmpty() ? null : b;
    return this._furnBox;
  }
  // Габариты блоков изделия (для выбора ближайшего к камере).
  blockBoxes() {
    if (this._blockBoxes) return this._blockBoxes;
    const map = new Map();
    for (const it of this.items) { const p = it.part; if (!p || p.buy || it.cat === 'room' || !it.box) continue; const b = p.block || '—'; if (!map.has(b)) map.set(b, new THREE.Box3()); map.get(b).union(it.box); }
    this._blockBoxes = [...map.values()].filter(b => !b.isEmpty());
    return this._blockBoxes;
  }

  // Какие детали помещения мешают обзору: они ближе к камере, чем ближайший к камере блок изделия.
  computeOccludedRoom() {
    const occ = new Set(), gone = [], kept = [], legHide = new Map();   // gone/kept — спрятанные и видимые стены: [min, max]; legHide — крылья угловых стен
    this._legNext = legHide;
    const boxes = this.blockBoxes(); if (!boxes.length) return occ;
    const cam = this.camera.position, tgt = this.controls.target;
    let dx = tgt.x - cam.x, dy = tgt.y - cam.y, dz = tgt.z - cam.z;
    const L = Math.hypot(dx, dy, dz); if (L < 1) return this._occluded || occ;
    dx /= L; dy /= L; dz /= L;
    const adx = Math.abs(dx), ady = Math.abs(dy), adz = Math.abs(dz);
    const depth = (box, sign) => {
      const cx = (box.min.x + box.max.x) / 2, cy = (box.min.y + box.max.y) / 2, cz = (box.min.z + box.max.z) / 2;
      const hx = (box.max.x - box.min.x) / 2, hy = (box.max.y - box.min.y) / 2, hz = (box.max.z - box.min.z) / 2;
      return (cx - cam.x) * dx + (cy - cam.y) * dy + (cz - cam.z) * dz + sign * (hx * adx + hy * ady + hz * adz);
    };
    // ближайший к камере блок изделия — относительно него прячем мешающие поверхности
    let fNear = Infinity, ref = null;
    for (const b of boxes) { const n = depth(b, -1); if (n < fNear) { fNear = n; ref = b; } }
    if (!ref) return occ;
    // Плоскостная проверка: стена/пол/потолок прячется, если камера СНАРУЖИ неё — по ту сторону
    // её внутренней грани (смотрим сзади → прячем заднюю стену, снизу → пол, сверху → потолок).
    const fb = this.furnitureBox(), fc = fb ? fb.getCenter(new THREE.Vector3()) : tgt;
    const camA = [cam.x, cam.y, cam.z], fcA = [fc.x, fc.y, fc.z], dirA = [dx, dy, dz];
    for (const it of this.items) {
      const p = it.part; if (!p || it.cat !== 'room' || !it.box || it.box.isEmpty()) continue;
      if (depth(it.box, 1) < fNear + 20) { occ.add(p); continue; }   // вся поверхность ближе ближней грани блока
      const mn = it.box.min.toArray(), mx = it.box.max.toArray();
      const sz = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
      const ord = [0, 1, 2].sort((a, b) => sz[a] - sz[b]), ax = ord[0];
      // Стена углом (Г, П) одной деталью: прячем только мешающее крыло, остальные стены остаются.
      const legs = Math.min(sz[0], sz[2]) >= 900 && sz[1] >= 900 ? wallLegs(it) : null;
      if (legs) {
        let hide = 0;
        legs.forEach((l, k) => {
          const [lo, hi] = [l.box[0][l.ax], l.box[1][l.ax]], s = (lo + hi) / 2 >= fcA[l.ax] ? 1 : -1;
          if ((camA[l.ax] - (s > 0 ? lo : hi)) * s > 1) { hide |= 1 << k; gone.push(l.box); } else kept.push(l.box);
        });
        if (hide === (1 << legs.length) - 1) occ.add(p); else if (hide) legHide.set(it, hide);
        continue;
      }
      if (sz[ax] > sz[ord[1]] * 0.5) continue;                  // не плита — только проверка по глубине
      if (sz[ord[2]] < 1000) continue;                          // мелкая деталь из «стенового» материала (вытяжка, мойка) — не стена и не потолок
      const w = this._wallSlab(it, ax), c = (w.lo + w.hi) / 2, s = c >= fcA[ax] ? 1 : -1;
      const inner = s > 0 ? w.lo : w.hi;
      if ((camA[ax] - inner) * s > 1) { occ.add(p); const a = mn.slice(), b = mx.slice(); a[ax] = w.lo; b[ax] = w.hi; gone.push([a, b]); continue; }
      // Боковой выступ стены (ниша): прячем, только если смотрим почти точно сбоку, через него.
      for (const [a, end, sg] of w.arms) if ((camA[a] - end) * sg > 0 && -dirA[a] * sg > 0.85) { occ.add(p); break; }
    }
    // Мелочь на стене (профили, короба, штробы) прячется и видна вместе со стеной.
    if (gone.length || kept.length) for (const it of this.items) {
      const p = it.part; if (!p || it.cat !== 'room' || !it.box || it.box.isEmpty()) continue;
      const mn = it.box.min.toArray(), mx = it.box.max.toArray();
      if (mn.some((v, i) => mx[i] - v > 800)) continue;
      const on = ([a, b]) => mn.every((v, i) => { const c = (v + mx[i]) / 2; return c > a[i] - 100 && c < b[i] + 100; });
      if (gone.some(on)) occ.add(p); else if (kept.some(on)) occ.delete(p);
    }
    return occ;
  }

  // Сама плита стены по оси толщины — две самые большие параллельные грани. Габарит не годится: у стены
  // с боковыми выступами (Г- и П-образной) его середина оказывается перед мебелью, и перёд путался с задом.
  // arms — выступы: [ось, координата торца, сторона].
  _wallSlab(it, ax) {
    if (it._slab && it._slab.ax === ax) return it._slab;
    const mn = it.box.min.toArray(), mx = it.box.max.toArray(), res = { ax, lo: mn[ax], hi: mx[ax], arms: [] };
    it._slab = res; if (ax === 1) return res;                      // пол и потолок — по габариту, как раньше
    const g = it.mesh && it.mesh.geometry, pos = g && g.attributes.position; if (!pos) return res;
    it.mesh.updateWorldMatrix(true, false);
    const ix = g.index, N = ix ? ix.count : pos.count, area = [new Map(), new Map(), new Map()];
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), M = it.mesh.matrixWorld;
    const at = (v, i) => v.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(M);
    for (let i = 0; i + 2 < N; i += 3) {
      at(A, i); at(B, i + 1).sub(A); at(C, i + 2).sub(A);
      const n = B.cross(C), l = n.length(); if (l < 1e-6) continue;
      const na = n.toArray(), a = na.findIndex(v => Math.abs(v) > l * 0.99); if (a < 0) continue;
      const k = Math.round(A.getComponent(a)); area[a].set(k, (area[a].get(k) || 0) + l / 2);
    }
    const top = [...area[ax]].sort((a, b) => b[1] - a[1]);
    if (top.length < 2 || top[1][1] < top[0][1] * 0.4) return res;
    res.lo = Math.min(top[0][0], top[1][0]); res.hi = Math.max(top[0][0], top[1][0]);
    const t = res.hi - res.lo; if (mx[ax] - mn[ax] - t < 50) return res;
    for (const a of [0, 2]) if (a !== ax) {
      const cap = t * (mx[3 - ax - a] - mn[3 - ax - a]);           // торец ровной стены без выступа
      for (const [end, sg] of [[mn[a], -1], [mx[a], 1]]) if ((area[a].get(Math.round(end)) || 0) > cap * 1.5) res.arms.push([a, end, sg]);
    }
    return res;
  }

  updateRoomOcclusion() {
    const occ = this.computeOccludedRoom();
    const prev = this._occluded || new Set();
    const legs = this._legNext, was = this._legHide || new Map();
    let same = occ.size === prev.size && legs.size === was.size;
    if (same) for (const [it, m] of legs) if (was.get(it) !== m) { same = false; break; }
    if (same) for (const p of occ) if (!prev.has(p)) { same = false; break; }
    if (!same) { this._occluded = occ; this._legHide = legs; this.applyVisibility(); }
  }

  setHideFacades(on) {
    this.hideFacades = on; this._hidF = null;
    if (this.innerGroup) { this.scene.remove(this.innerGroup); disposeTree(this.innerGroup); this.innerGroup = null; }
    this.applyVisibility();
    if (on) this.buildInnerDims();
    if (this.dims) this.rebuildDims();   // красные размеры лежат на фасадах — без фасадов переносим их на корпус
    if (this.blockNames) { this._dropNames(); this.buildBlockNames(); }
    this.render();
  }

  buildInnerDims() {
    if (!this.items || !this.items.length) return;
    const g = this.innerGroup = new THREE.Group(); this.scene.add(g); this._g = g;
    const bb = this.bbox, size = bb.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z, 100);
    const u = Math.max(span * 0.06, 60);
    const zc = bb.max.z;
    this.dimColor = this.dimOpts.innerColor ?? (this.dark ? 0x7db4ff : 0x1e5fd6);     // синий — внутренние размеры (или свой цвет)
    this.dimLabelH = Math.max(span * 0.04, 48);
    const V = (x, y, z) => new THREE.Vector3(x, y, z), Y = V(0, 1, 0);
    const own = it => it.part && !it.part.buy;
    const facades = this.facadeSet();

    // Горизонтальные перегородки (дно/полка/верх) определяем ПО ГЕОМЕТРИИ (нормаль≈Y, тонкая,
    // широкая), а не по названию — иначе теряются «Верх»/«Дно» и часть полок. Группируем по
    // вертикальным КОЛОНКАМ (пересечение по X и Z), не по блокам (блоки в выгрузке — по типу).
    const ovl = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
    const rodRe = /штанг|перекладин|рейл|труб/i, exclRe = /планк|царг|цокол|карн|штап|уплотн|фальш/i;
    const drawerParts = new Set();
    for (const mv of this.movers || []) if (mv.type === 'drawer') for (const it of mv.items) if (it.part) drawerParts.add(it.part);
    const levels = [];
    for (const it of this.items) {
      const p = it.part;
      if (!own(it) || facades.has(p) || drawerParts.has(p)) continue;
      const nm = p.name || '', dir = p.m ? V(p.m[9], p.m[10], p.m[11]).normalize() : Y;
      const s = it.box.getSize(new THREE.Vector3());
      const isRod = rodRe.test(nm);
      const isDiv = Math.abs(dir.y) >= 0.6 && s.y < 60 && s.x > 60 && s.z > 60 && !exclRe.test(nm);
      if (isDiv || isRod) levels.push({ b: it.box, rod: isRod, it });
    }
    const par = levels.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i]));
    for (let i = 0; i < levels.length; i++) for (let j = i + 1; j < levels.length; j++) {
      const a = levels[i].b, c = levels[j].b;
      const o = ovl(a.min.x, a.max.x, c.min.x, c.max.x), w = Math.min(a.max.x - a.min.x, c.max.x - c.min.x);
      const oz = ovl(a.min.z, a.max.z, c.min.z, c.max.z), wz = Math.min(a.max.z - a.min.z, c.max.z - c.min.z);
      if ((levels[i].it.part.block || '—') !== (levels[j].it.part.block || '—')) continue;   // верхний и нижний шкаф — разные колонки
      if (w > 0 && o >= w * 0.6 && wz > 0 && oz >= wz * 0.6) par[find(i)] = find(j);
    }
    const cols = new Map();
    levels.forEach((l, i) => { const k = find(i); if (!cols.has(k)) cols.set(k, []); cols.get(k).push(l); });
    // Размеры лежат НА лицевой плоскости колонки (по передним кромкам полок), цифры плоские —
    // как у nikdimigr; ничего не висит перед шкафом. Сторона «лица» — по фасадам шкафа.
    const byBlock = new Map();
    for (const it of this.items) if (own(it) && it.box) { const k = it.part.block || '—'; if (!byBlock.has(k)) byBlock.set(k, []); byBlock.get(k).push(it); }
    this._dimSeen = [];
    for (const list of cols.values()) {
      if (list.length < 2) continue;                              // нужна хотя бы пара перегородок (просвет)
      const cb = new THREE.Box3(); for (const l of list) cb.union(l.b);
      const fr = this._blockFront(byBlock.get(list[0].it.part.block || '—') || [], facades, cb);
      const P = this._facePlane(cb, fr), W = Math.abs(P.u1 - P.u0), du = Math.sign(P.u1 - P.u0);
      if (W < 60) continue;
      const h = Math.min(Math.max(W * 0.16, 48), 95);
      // Цепочка — ВНУТРИ секции: посередине ширины и чуть вглубь от передних кромок полок,
      // от верха нижней полки до низа верхней — сразу видно, между чем размер.
      const uc = (P.u0 + P.u1) / 2;
      const D = fr.axis === 'z' ? cb.max.z - cb.min.z : cb.max.x - cb.min.x;
      const inset = Math.min(D * 0.3, 160) + 1.5;
      const at = (u, y) => P.at(u, y).addScaledVector(P.n, -inset);
      list.sort((a, c) => a.b.min.y - c.b.min.y);
      // В колонку попадают и полки разных отсеков (стойка делит шкаф, сверху общая полка). Поэтому просвет
      // ищем между полками, которые перекрываются по ширине, и рисуем посередине их общей части,
      // не перекрытой полками между ними, — размер оказывается внутри своего отсека.
      const uR = l => fr.axis === 'z' ? [l.b.min.x, l.b.max.x] : [l.b.min.z, l.b.max.z];
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const yA = list[i].b.max.y, yB = list[j].b.min.y, gap = yB - yA;
        if (gap < 20) continue;
        const [a0, a1] = uR(list[i]), [b0, b1] = uR(list[j]);
        let pieces = [[Math.max(a0, b0), Math.min(a1, b1)]];
        if (pieces[0][1] - pieces[0][0] < 40) continue;
        for (let k = 0; k < list.length && pieces.length; k++) {
          if (k === i || k === j) continue;
          const lk = list[k]; if (lk.b.min.y < yA - 1 || lk.b.max.y > yB + 1) continue;
          const [k0, k1] = uR(lk), next = [];
          for (const [p0, p1] of pieces) {
            if (k1 <= p0 || k0 >= p1) { next.push([p0, p1]); continue; }
            if (k0 > p0) next.push([p0, k0]);
            if (k1 < p1) next.push([k1, p1]);
          }
          pieces = next;
        }
        let best = null; for (const p of pieces) if (!best || p[1] - p[0] > best[1] - best[0]) best = p;
        if (!best || best[1] - best[0] < 40) continue;
        const um = (best[0] + best[1]) / 2, hh = Math.min(h, gap * 0.4, (best[1] - best[0]) * 0.45);
        this._flatDim(at(um, yA), at(um, yB), P.n, rmm(gap), hh, at(um + du, yA).sub(at(um, yA)).normalize());
      }
      for (const l of list) if (l.rod) {
        const c = l.b.getCenter(new THREE.Vector3());
        const at = P.at(fr.axis === 'z' ? c.x : c.z, c.y + h * 0.9);
        this._flatLabel('Штанга', at, P.at(P.u1, 0).sub(P.at(P.u0, 0)).normalize(), V(0, 1, 0), P.n, h * 0.8);
      }
    }

    // Внутреннее пространство ящиков: ширина и глубина — по дну ящика (между боковинами, между
    // передней и задней стенкой), высота — от дна до верха боковин, у задней стенки.
    const facRe = /ф\.?\s*ящ|фасад/i;
    for (const mv of this.movers || []) {
      if (mv.type !== 'drawer') continue;
      // без покупных (направляющие Blum ниже дна сбивали «пол» ящика) и без фасада
      let its = mv.items.filter(it => it.box && !it.box.isEmpty() && !facades.has(it.part) && !facRe.test((it.part && it.part.name) || ''));
      if (its.some(it => it.part && !it.part.buy)) its = its.filter(it => it.part && !it.part.buy);
      if (!its.length) continue;
      const box = new THREE.Box3(); for (const it of its) box.union(it.box);
      const c = box.getCenter(new THREE.Vector3());
      const fr = this._blockFront(mv.items.filter(it => it.part && it.box), facades, box);
      const ua = fr.axis === 'z' ? 'x' : 'z', da = fr.axis;
      const thin = (sz, ax) => { const o = ['x', 'y', 'z'].filter(k => k !== ax); return sz[ax] <= 40 && sz[ax] < 0.25 * Math.min(sz[o[0]], sz[o[1]]); };
      const bs = box.getSize(new THREE.Vector3());
      const span = ax => {
        let lo = box.min[ax], hi = box.max[ax];
        const ox = ax === ua ? da : ua;                          // стенка идёт почти на всю длину и высоту ящика
        for (const it of its) {                                  // (перегородки органайзера — не стенки)
          const sz = it.box.getSize(new THREE.Vector3()); if (!thin(sz, ax)) continue;
          if (sz[ox] < bs[ox] * 0.6 || sz.y < bs.y * 0.6) continue;
          if (it.box.max[ax] <= c[ax]) lo = Math.max(lo, it.box.max[ax]); else if (it.box.min[ax] >= c[ax]) hi = Math.min(hi, it.box.min[ax]);
        }
        return [lo, hi];
      };
      const [u0, u1] = span(ua), [d0, d1] = span(da);
      // дно — самая большая по площади горизонтальная панель в нижней части ящика
      let fl = box.min.y, flA = 0;
      for (const it of its) {
        const sz = it.box.getSize(new THREE.Vector3()), A = sz.x * sz.z;
        if (!thin(sz, 'y') || it.box.min.y > box.min.y + bs.y * 0.6 || A < bs.x * bs.z * 0.3) continue;
        if (A > flA * 1.05 || (A > flA * 0.95 && it.box.max.y < fl)) { fl = it.box.max.y; flA = A; }
      }
      const top = box.max.y, iw = u1 - u0, id = d1 - d0, ih = top - fl;
      if (iw < 40 || id < 40 || ih < 20) continue;
      // размеры ящика — в своей группе, которая едет вместе с ящиком при открывании (см. render)
      const dg = new THREE.Group(); dg.userData.mover = mv; g.add(dg); this._g = dg;
      const mk = (u, y, d) => { const v = V(0, y, 0); v[ua] = u; v[da] = d; return v; };
      const uDir = mk(1, 0, 0).sub(mk(0, 0, 0)), fDir = mk(0, 0, fr.sign).sub(mk(0, 0, 0));
      const dFront = fr.sign > 0 ? d1 : d0, dBack = fr.sign > 0 ? d0 : d1;
      const h = Math.min(Math.max(iw * 0.08, 24), 48, id * 0.2);
      const y1 = fl + 1.5;
      // ширина — на дне у передней стенки, цифра — к центру ящика
      const dW = dFront - fr.sign * Math.min(id * 0.22, 90);
      this._flatDim(mk(u0, y1, dW), mk(u1, y1, dW), Y, rmm(iw), h, fDir.clone().negate());
      // глубина — на дне, ближе к левой боковине
      const uD = u0 + Math.min(iw * 0.22, 90);
      this._flatDim(mk(uD, y1, dBack), mk(uD, y1, dFront), Y, rmm(id), h, uDir);
      // высота — у задней стенки
      if (ih >= 30) {
        const uH = u1 - Math.min(iw * 0.18, 70), dH = dBack + fr.sign * 1.5;
        this._flatDim(mk(uH, fl, dH), mk(uH, top, dH), fDir, rmm(ih), Math.min(h, ih * 0.4), uDir.clone().negate());
      }
      this._g = g;
    }

    // Подпись съёмных полок: горизонтальная панель без крепления — надпись лежит на самой полке.
    const rem = this.removableShelfSet();
    for (const it of this.items) {
      if (!own(it) || !rem.has(it.part)) continue;
      const b = it.box, sz = b.getSize(new THREE.Vector3());
      const fr = this._blockFront(byBlock.get(it.part.block || '—') || [], facades, b);
      // Ось текста — вдоль лица шкафа, «верх» текста — от лица вглубь: читается, глядя на шкаф спереди-сверху.
      const tx = fr.axis === 'z' ? V(fr.sign, 0, 0) : V(0, 0, -fr.sign), nY = V(0, 1, 0);
      const ty = nY.clone().cross(tx);
      const w = fr.axis === 'z' ? sz.x : sz.z, d = fr.axis === 'z' ? sz.z : sz.x;
      const c = b.getCenter(new THREE.Vector3()); c.y = b.max.y + 1;
      const front = fr.axis === 'z' ? V(0, 0, fr.sign) : V(fr.sign, 0, 0);
      c.addScaledVector(front, d * 0.22);
      this._flatLabel('Съёмная полка', c, tx, ty, nY, Math.max(Math.min(w * 0.12, d * 0.4, 75), 24));
    }
    this.render();
  }

  // --- Режим «Посадка на замер»: отступы изделия от стен, пола и потолка (по блокам).
  setFit2(on) {
    this.fit2 = on;
    if (this.fitGroup) { this.scene.remove(this.fitGroup); disposeTree(this.fitGroup); this.fitGroup = null; }
    let n = 0;
    if (on) n = this.buildFitDims();
    this.render();
    return n;
  }

  buildFitDims() {
    if (!this.items || !this.items.length) return 0;
    const g = this.fitGroup = new THREE.Group(); this.scene.add(g); this._g = g;
    const span0 = Math.max(this.bbox.getSize(new THREE.Vector3()).length(), 100);
    const u = Math.max(span0 * 0.03, 50);
    this.dimColor = this.dimOpts.fitColor ?? (this.dark ? 0x7fe0a6 : 0x1f9d55);      // зелёный — посадка/замер (или свой цвет)
    this.dimLabelH = Math.max(span0 * 0.018, 44);
    const V = (x, y, z) => new THREE.Vector3(x, y, z), Box3 = THREE.Box3;

    // Поверхности помещения: детали-«room» + крупные габаритные боксы (стена/замер).
    const roomBoxes = [];
    for (const it of this.items) if (it.cat === 'room' && it.box && !it.box.isEmpty()) roomBoxes.push(it.box);
    for (const f of this.model.furn || []) {
      if (f.gab && /стен|помещ|комнат|замер|санузел/i.test(f.name || '')) roomBoxes.push(new Box3(V(f.gab[0], f.gab[1], f.gab[2]), V(f.gab[3], f.gab[4], f.gab[5])));
    }

    // Блоки изделия: по блоку Базиса (ШК-1, ШК-2…), внутри блока — связные части (если блок «по типу»
    // разнесён по комнате). Закладные, планки и т.п. не считаем: они не определяют посадку.
    const skipRe = /закладн|заклад\.|планк|уплотн|наличник|добор/i;
    const parts = this.items.filter(it => it.part && !it.part.buy && it.cat !== 'room' && it.box && !it.box.isEmpty() && !skipRe.test(it.part.name || ''));
    const byBlock = new Map();
    for (const it of parts) { const k = it.part.block || '—'; if (!byBlock.has(k)) byBlock.set(k, []); byBlock.get(k).push(it); }
    const blocks = [], carcass = new Set(), compItems = new Map();
    // Корпус: свои бока/дно/крыша (не ящика). Такой блок — самостоятельный шкаф/тумба, даже если его
    // целиком охватывает другой блок (обрамление из планок, внешних боков, «щита нижнего»).
    const carcRe = /^\s*(бок|дно|крыша|стойк)/i;
    for (const [, arr] of byBlock) {
      const isCarc = arr.some(it => carcRe.test(it.part.name || '') && !/ящик/i.test(it.part.name || ''));
      const par = arr.map((_, i) => i), find = i => par[i] === i ? i : (par[i] = find(par[i]));
      const grown = arr.map(it => it.box.clone().expandByScalar(30));
      for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) if (grown[i].intersectsBox(grown[j])) par[find(i)] = find(j);
      const m = new Map();
      const mi = new Map();
      arr.forEach((it, i) => { const k = find(i); if (!m.has(k)) { m.set(k, new Box3()); mi.set(k, []); } m.get(k).union(it.box); mi.get(k).push(it); });
      for (const [k, B] of m) { const sz = B.getSize(new THREE.Vector3()); if (!B.isEmpty() && Math.max(sz.x, sz.y, sz.z) >= 120) { blocks.push(B); compItems.set(B, mi.get(k)); if (isCarc && m.size === 1) carcass.add(B); } }
    }
    // Сборки внутри шкафа (ящики, корзины, «НСМ Blum…») — не отдельные блоки: их не меряем.
    const vol = b => { const s = b.getSize(new THREE.Vector3()); return s.x * s.y * s.z; };
    for (let i = blocks.length - 1; i >= 0; i--) {
      const B = blocks[i];
      if (carcass.has(B)) continue;
      if (blocks.some(C => C !== B && vol(C) > vol(B) && C.clone().expandByScalar(30).containsBox(B))) blocks.splice(i, 1);
    }
    if (!blocks.length) return 0;
    // Пола в модели нет (нет деталей помещения под изделием) — пол на уровне низа изделия.
    let floorY = Infinity; for (const B of blocks) floorY = Math.min(floorY, B.min.y);
    const virtFloor = !roomBoxes.some(b => b.max.y <= floorY + 25);
    const vFloor = virtFloor ? new Box3(V(-1e7, floorY - 1, -1e7), V(1e7, floorY, 1e7)) : null;
    if (vFloor) roomBoxes.push(vFloor);

    const ov = (B, box, o) => Math.min(B.max[o], box.max[o]) - Math.max(B.min[o], box.min[o]);
    const tol = 25, maxWall = 3000, maxBlock = 800;
    let count = 0;
    const done = new Set();
    const dirs = [
      { a: 'x', s: -1 }, { a: 'x', s: 1 },
      { a: 'y', s: -1 }, { a: 'y', s: 1 },
      { a: 'z', s: -1 },
    ];
    // Препятствия — стены и габариты блоков. Блок-обрамление (ниша из внешних боков и крыши вокруг тумбы)
    // охватывает другие блоки: его габарит не годится, препятствия — его детали (до ближайшей панели).
    const obstacles = roomBoxes.map(b => ({ b, room: true }));
    blocks.forEach((C, i) => {
      const wrap = blocks.some(D => D !== C && C.clone().expandByScalar(30).containsBox(D));
      if (!wrap) { obstacles.push({ b: C, room: false, bi: i }); return; }
      for (const it of compItems.get(C) || []) obstacles.push({ b: it.box, room: false, bi: i });
    });
    blocks.forEach((B, bi) => {
      const sz = B.getSize(new THREE.Vector3()), cen = B.getCenter(new THREE.Vector3()), Bin = B.clone().expandByScalar(1);
      for (const d of dirs) {
        const a = d.a, oth = ['x', 'y', 'z'].filter(k => k !== a);
        let best = null, bestO = null;
        for (const O of obstacles) {
          const box = O.b; if (!O.room && (O.bi === bi || Bin.containsBox(box))) continue;
          if (a === 'y' && d.s < 0 && !O.room) continue;      // вниз — всегда до пола (высота подвеса от пола)
          let okOv = true;
          for (const o of oth) { const len = ov(B, box, o); if (len < Math.min(sz[o] * 0.2, 60) || len <= 0) { okOv = false; break; } }
          if (!okOv) continue;
          // ближайшая грань препятствия по ту сторону грани блока
          const f = d.s < 0 ? box.max[a] : box.min[a];
          if (d.s < 0 ? f > B.min[a] + tol : f < B.max[a] - tol) continue;
          if (best == null || (d.s < 0 ? f > best : f < best)) { best = f; bestO = O; }
        }
        if (best == null) continue;
        const gap = d.s < 0 ? B.min[a] - best : best - B.max[a];
        if (gap < 1 || gap > (bestO.room ? maxWall : maxBlock)) continue;
        if (bestO.b === vFloor && gap < tol) continue;          // стоит на «полу» — ножки/зазор в пару мм не подписываем
        if (!bestO.room) {                                       // зазор между блоками — один раз на пару
          const key = (bi < bestO.bi ? bi + '-' + bestO.bi + a + d.s : bestO.bi + '-' + bi + a + (-d.s));
          if (done.has(key)) continue; done.add(key);
        } else if (a !== 'y') {                                  // одинаковый отступ до той же стены — один раз (пол/потолок — у каждого блока)
          const key = 'r' + roomBoxes.indexOf(bestO.b) + a + d.s + Math.round(gap);
          if (done.has(key)) continue; done.add(key);
        }
        const p1 = cen.clone(), p2 = cen.clone();
        if (d.s < 0) { p1[a] = B.min[a]; p2[a] = best; } else { p1[a] = B.max[a]; p2[a] = best; }
        // размер — на лицевой плоскости блока; глубину (до задней стены) — по верху блока
        if (a === 'z') p1.y = p2.y = B.max.y;
        else {
          p1.z = p2.z = bestO.room ? B.max.z : Math.min(B.max.z, bestO.b.max.z);
          if (a === 'y') p1.x = p2.x = cen.x + sz.x * 0.25;
          else { const y0 = Math.max(B.min.y, bestO.b.min.y), y1 = Math.min(B.max.y, bestO.b.max.y); p1.y = p2.y = (y0 + y1) / 2; }
        }
        const along = p2.clone().sub(p1); if (along.length() < 1) continue; along.normalize();
        const perp = a === 'y' ? V(1, 0, 0) : V(0, 1, 0);
        const text = rmm(gap);
        this._movable(dimKey('f', p1, p2), p1, p2, perp, along.clone().cross(perp), this.dimLabelH, true, (s, T, D) => {
          const [a, b] = D.line;
          if (s.lengthSq() > 1) for (const [p, q] of [[p1, a], [p2, b]]) this._dash([p, q], u);
          this._dash(this._reach(a, b, along, T), u);
          this._slash(a, along, perp, u); this._slash(b, along, perp, u, -1);
          this._label(text, a.clone().add(b).multiplyScalar(0.5).addScaledVector(perp, u * 0.22).addScaledVector(along, T), this.dimLabelH);
        });
        count++;
      }
    });
    this.render();
    return count;
  }

  buildDims() {
    if (!this.items || !this.items.length) return;
    const g = this.dimGroup = new THREE.Group(); this.scene.add(g); this._g = g;
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    this.dimColor = this.dimOpts.color ?? (this.dark ? 0xff9f9f : 0xd81e2c);      // свой цвет или «чертёжный» красный
    // Как у nikdimigr: размеры не висят перед изделием, а лежат НА лицевой плоскости каждого шкафа,
    // внутри его контура: ширина — под верхней кромкой, высота — у левой кромки. Подписи плоские,
    // лежат на той же плоскости; что закрыто другими деталями — не видно (depthTest).
    const own = it => it.part && !it.part.buy && it.cat !== 'room' && it.box && !it.box.isEmpty();
    const fac = this.facadeSet();
    const blocks = new Map();
    for (const it of this.items) {
      if (!own(it)) continue;
      const b = it.part.block || '—';
      if (this.block && b !== this.block) continue;
      if (!blocks.has(b)) blocks.set(b, { box: new THREE.Box3(), core: new THREE.Box3(), items: [] });
      const r = blocks.get(b); r.box.union(it.box); r.items.push(it);
      // Контур шкафа — без планок, цоколей и фальш-панелей: они бывают во всю высоту стены и «раздувают» шкаф.
      if (!/планк|цокол|карниз|уплотн|фальш/i.test((it.part.group || '') + ' ' + (it.part.name || ''))
        && !(this.hideFacades && this.hidFac().has(it.part))) { r.core.union(it.box); (r.coreItems = r.coreItems || []).push(it); }
    }
    this._dimSeen = []; viewSide(this);
    // Шкаф: есть фасады, «бок/стенка/стойка» в названии или хотя бы две вертикальные панели почти во всю высоту
    // (открытые стеллажи без фасадов, боковины названы «Стойка Л/П»).
    const isCabinet = r => {
      if (r.items.some(it => fac.has(it.part) || /бок|стенк|стойк/i.test((it.part.group || '') + ' ' + (it.part.name || '')))) return true;
      const H = r.box.max.y - r.box.min.y;
      return r.items.filter(it => it.part.m && Math.abs(new THREE.Vector3(it.part.m[9], it.part.m[10], it.part.m[11]).normalize().y) < 0.3
        && it.box.max.y - it.box.min.y >= H * 0.6).length >= 2;
    };
    for (const [name, r] of blocks) {
      if (r.items.length < 3 && !this.block) continue;      // одиночные детали (стеновая панель «с») — без размеров
      // Шкаф — это корпус (боковины) или фасады; блок из одних планок/цоколей («PL») не меряем.
      if (!this.block && !this.dimOpts.blocks) continue;    // «По шкафам» выключено
      if (!this.block && !isCabinet(r)) continue;
      const B = r.core.isEmpty() ? r.box : r.core, fr = this._blockFront(r.items, fac, B);
      this._faceDims(B, sideFront(this, fr), !!this.block, r.coreItems || r.items, 'b:' + name);
      if (this.block) this._shelfGaps(r.items, fac, B, fr);
    }
    if (this.dimOpts.seq || (!this.block && this.dimOpts.overall)) this._overallDims(blocks);
    this.render();
  }

  // Общие габариты всей модели: высота слева, ширина сверху, глубина справа у пола — вплотную к изделию
  // (вынос небольшой, на плоскости ближайшего шкафа), а не на «самой выступающей точке» кухни.
  _overallDims(blocks) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    // Весь размер изделия — с цоколями, пристеночными и потолочными планками (и покупным цоколем).
    const B = new THREE.Box3(), fac = this.facadeSet();
    for (const it of this.items) {
      if (!it.box || it.box.isEmpty() || it.cat === 'room' || (it.part.buy && !/цокол|плинтус/i.test(it.part.name || ''))) continue;
      if (this.block && (it.part.buy || (it.part.block || '—') !== this.block)) continue;
      if (!(this.hideFacades && this.hidFac().has(it.part))) B.union(it.box);
    }
    if (B.isEmpty()) return;
    B.min.y = this._legFloor(B, this.block || undefined);                 // и с ножками, опорами, подпятниками: от пола
    this._outBox = B;
    const S = B.getSize(new THREE.Vector3()), span = Math.max(S.x, S.y, S.z);
    const h = Math.min(Math.max(span * 0.034, 50), 160), off = h * 1.6;
    // Последовательные размеры — ближе к изделию, общие габариты — за ними
    const q = this.dimOpts.seq ? drawSeq(this, blocks, B, h, off, rmm) : { h: 0, w: 0, d: 0 };
    if (this.block || !this.dimOpts.overall) return;
    // Передняя плоскость: самого левого шкафа — для высоты, самого высокого — для ширины.
    let left = null, top = null;
    for (const r of blocks.values()) {
      const b = r.core.isEmpty() ? r.box : r.core;
      if (!left || b.min.x < left.min.x - 1) left = b;
      if (!top || b.max.y > top.max.y + 1) top = b;
    }
    if (!left) left = top = B;
    const zL = left.max.z + 1.5, zT = top.max.z + 1.5;
    this._outDim(V(B.min.x, B.min.y, zL), V(B.min.x, B.max.y, zL), V(-off - q.h, 0, 0), V(0, 0, 1), rmm(S.y), h, 'o:h');
    this._outDim(V(B.min.x, B.max.y, zT), V(B.max.x, B.max.y, zT), V(0, off + q.w, 0), V(0, 0, 1), rmm(S.x), h, 'o:w');
    if (S.z > 1) this._outDim(V(B.max.x, B.min.y, B.max.z), V(B.max.x, B.min.y, B.min.z), V(off + q.d, 0, 0), V(0, 1, 0), rmm(S.z), h, 'o:d');
  }
  // Низ изделия с учётом ножек, опор и подпятников. Ножка со своей формой — по ней; ножка-крепёж без формы —
  // по высоте из названия («h100»), у регулируемых («100-115») — до пола модели (y = 0), если он в этих пределах.
  _legFloor(B, block) {
    let y = B.min.y; const re = LEG_RE, base = B.min.y;
    for (const it of this.items) {
      if (!it.part.buy || it.cat === 'room' || !it.box || it.box.isEmpty() || !re.test(it.part.name || '')) continue;
      const b = it.box; if (b.max.y < base - 40 || b.min.y > base || base - b.min.y > 300) continue;
      if (b.max.x < B.min.x - 5 || b.min.x > B.max.x + 5 || b.max.z < B.min.z - 5 || b.min.z > B.max.z + 5) continue;
      y = Math.min(y, b.min.y);
    }
    if (y < base - 1) return y;
    for (const u of hardware(this.model)) {
      if (!re.test(u.name || '') || !u.p || (block && u.block !== block) || Math.abs(u.p[1] - base) > 130) continue;
      const a = u.name.match(/(\d{2,3})\s*[-–]\s*(\d{2,3})/), h = u.name.match(/(?:^|[\s(])[hнH]\s*=?\s*(\d{2,3})/);
      if (a) { if (base >= +a[1] - 5 && base <= +a[2] + 5) y = Math.min(y, 0); } else if (h) y = Math.min(y, u.p[1] - base > +h[1] * 0.5 ? u.p[1] - +h[1] : base - +h[1]);   // цоколь до пола: ножка крепится выше низа изделия
    }
    return y;
  }

  // Как открываются фасады: для знаков на сборочных чертежах и эскизах. Дверь — сторона петель (из анимации
  // Базиса, ручной настройки или по чашкам петель), ящик — вперёд, купе — вбок. tip — толкатель (Tip-On) рядом.
  facadeMarks() {
    const fac = this.facadeSet(), seen = new Set(), out = [];
    const area = o => (o.part.L || 0) * (o.part.W || 0), big = l => l.reduce((a, o) => !a || area(o) > area(a) ? o : a, null);
    const sideOf = (m, f) => { const a = Math.abs(m.axis.dot(f.v)) > 0.7 ? 'u' : 'v', near0 = m.pivot.dot(f[a]) < (f[a + 0] + f[a + 1]) / 2; return a === 'u' ? (near0 ? 'left' : 'right') : (near0 ? 'bottom' : 'top'); };
    // покупной фасад (рамочный, со стеклом): осей детали нет — плоскость по габариту, лицо — куда открывается или от середины блока
    const boxFrame = (it, d) => {
      const z = it.box.getSize(new THREE.Vector3()), k = z.x <= z.y && z.x <= z.z ? 'x' : z.z <= z.y ? 'z' : ''; if (!k || z[k] > 120) return null;
      const n = new THREE.Vector3(); n[k] = 1; const c = it.box.getCenter(new THREE.Vector3()); let o = 0;
      if (d.dir && d.type === 'drawer') o = d.dir.dot(n);
      else if (d.mv && d.mv.pivot) { const q = c.clone().sub(d.mv.pivot); o = q.clone().applyAxisAngle(d.mv.axis, Math.sign(d.mv.angle) * 0.2).sub(q).dot(n) * (d.inward ? -1 : 1); }
      if (Math.abs(o) < 1e-3) { const b = this.blockBoxOf(it.part.block || '—'); o = b && !b.isEmpty() ? c[k] - (b.min[k] + b.max[k]) / 2 : 1; }
      if (o < 0) n.negate();
      const v = new THREE.Vector3(0, 1, 0), u = new THREE.Vector3().crossVectors(v, n), us = [it.box.min.dot(u), it.box.max.dot(u)], ns = [it.box.min.dot(n), it.box.max.dot(n)];
      return { n, v, u, u0: Math.min(...us), u1: Math.max(...us), v0: it.box.min.y, v1: it.box.max.y, n0: Math.min(...ns), n1: Math.max(...ns) };
    };
    const buyF = o => o.part.buy && o.box && !o.box.isEmpty() && o.cat !== 'room' && /фасад|двер/i.test(o.part.name || '') && !/петл|ручк|профиль|навес|держат|направл/i.test(o.part.name || '');
    const bigB = l => l.filter(buyF).map(o => [o, o.box.getSize(new THREE.Vector3())]).map(([o, z]) => [o, z.y * Math.max(z.x, z.z)]).sort((a, b) => b[1] - a[1])[0];
    const add = (it, d) => {
      const f = it.part.buy ? boxFrame(it, d) : { ...this._frontFrame(it) }; if (!f) return;
      if (it.part.buy && d.type === 'door') d.side = sideOf(d.mv, f);
      if (d.dir && d.type === 'drawer' && f.n.dot(d.dir) < 0) { f.n = f.n.clone().negate(); f.u = f.u.clone().negate(); Object.assign(f, this._frontExtent([it], f)); }
      if (f.u1 - f.u0 < 60 || f.v1 - f.v0 < 60) return;
      out.push({ it, part: it.part, f, ...d, tip: null });
    };
    for (const m of [...(this.movers || []), ...(this.manual || [])]) {
      const own = m.items.filter(o => !o.part.buy && o.part.m && o.box && o.cat !== 'room' && !seen.has(o));
      const bb = bigB(m.items), o1 = big(own.filter(o => fac.has(o.part))) || (m.type === 'door' ? big(own) : null);
      const it = bb && (!o1 || bb[1] > area(o1)) ? bb[0] : o1;
      m.items.forEach(o => seen.add(o)); if (!it) continue;
      if (m.type === 'door') {
        if (it.part.buy) { add(it, { type: 'door', mv: m, inward: !!m.neg }); continue; }
        const side = sideOf(m, this._frontFrame(it));
        add(it, { type: 'door', side: m.side || side, inward: !!m.neg });
      } else add(it, { type: m.type, dir: m.dir.clone().normalize() });
    }
    for (const it of this.items) {
      if (!seen.has(it) && buyF(it)) { add(it, /ящ/i.test(it.part.name) ? { type: 'drawer' } : { type: '' }); continue; }
      if (seen.has(it) || it.part.buy || !fac.has(it.part) || !it.part.m || !it.box || it.cat === 'room') continue;
      const f = this._frontFrame(it); add(it, /ящ/i.test(it.part.name || '') ? { type: 'drawer', dir: f.n } : f.cups ? { type: 'door', side: f.side } : { type: '' });
    }
    // толкатели: петля «Tip-On» сама по себе — лишь петля без пружины, её не считаем
    for (const u of hardware(this.model)) {
      if (!u.p || !TIP_RE.test(u.name || '') || /петл|hinge/i.test(u.name)) continue;
      const rail = /направл|tandem|тандем|movento|legrabox|merivobox/i.test(u.name); let best = null, bd = rail ? 700 : 150;
      for (const m of out) {
        if (rail && m.type !== 'drawer') continue;
        const b = m.it.box, d = Math.hypot(...['x', 'y', 'z'].map((k, i) => Math.max(b.min[k] - u.p[i], 0, u.p[i] - b.max[k])));
        if (d < bd) { bd = d; best = m; }
      }
      if (best && !best.tip) best.tip = u.p;
    }
    // Правки из сборочного («Открывание фасадов»): auto — как определилось само, t — вид знака, i — внутрь, tip — от нажатия
    const ov = this._facadeEdits();
    for (const m of out) {
      const c = m.it.box.getCenter(new THREE.Vector3());
      m.key = m.part.buy ? 'b' + ['x', 'y', 'z'].map(k => Math.round(c[k])).join('_') : 'n' + m.part.n;
      m.auto = { t: m.type === 'door' ? m.side || '' : m.type === 'slide' ? (m.dir.dot(m.f.u) >= 0 ? 'sr' : 'sl') : m.type || '', i: !!m.inward, tip: !!m.tip };
      const o = ov[m.key]; if (!o || typeof o !== 'object') continue;
      if (typeof o.t === 'string') {
        m.side = undefined;
        if (o.t === 'drawer') m.type = 'drawer';
        else if (o.t === 'sl' || o.t === 'sr') { m.type = 'slide'; m.dir = m.f.u.clone().multiplyScalar(o.t === 'sr' ? 1 : -1); }
        else if (['left', 'right', 'top', 'bottom'].includes(o.t)) { m.type = 'door'; m.side = o.t; } else m.type = '';
      }
      if (typeof o.i === 'boolean') m.inward = o.i;
      if (typeof o.tip === 'boolean') m.tip = o.tip ? m.tip || c.toArray() : null;
    }
    return out;
  }
  _facadeEdits() { try { return (JSON.parse(localStorage.getItem('bqr-asm:' + (this.model.name || ''))) || {}).fop || {}; } catch { return {}; } }
  // Знак открывания отрезками. at(u, v, dn) → точка картинки [x, y]. Дверь — треугольник, вершина у свободного края
  // (ГОСТ 21.201); ящик — стрелка вперёд (в лоб — кружок с точкой); купе — стрелка вбок.
  openLines(m, at) {
    const f = m.f, um = (f.u0 + f.u1) / 2, vm = (f.v0 + f.v1) / 2, w = f.u1 - f.u0, h = f.v1 - f.v0, l = [];
    const arrow = (a, b) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / L, y = (b[1] - a[1]) / L, k = L * 0.28;
      l.push([...a, ...b], [...b, b[0] - (x + y * 0.5) * k, b[1] - (y - x * 0.5) * k], [...b, b[0] - (x - y * 0.5) * k, b[1] - (y + x * 0.5) * k]);
    };
    let ring = null;
    if (m.type === 'door') {
      const c = { left: [[f.u0, f.v0], [f.u0, f.v1], [f.u1, vm]], right: [[f.u1, f.v0], [f.u1, f.v1], [f.u0, vm]], top: [[f.u0, f.v1], [f.u1, f.v1], [um, f.v0]], bottom: [[f.u0, f.v0], [f.u1, f.v0], [um, f.v1]] }[m.side];
      if (c) { const q = c.map(p => at(p[0], p[1], 0)); l.push([...q[0], ...q[2]], [...q[1], ...q[2]]); }
    } else if (m.type === 'drawer') {
      const a = at(um, vm, 0), b = at(um, vm, Math.min(Math.max(w, h) * 0.3, 160)), e = at(um + 100, vm, 0), k = Math.hypot(e[0] - a[0], e[1] - a[1]) / 100;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 25 * k) arrow(a, b); else ring = { c: a, r: Math.min(w, h) * 0.12 * k };
    } else if (m.type === 'slide') { const s = m.dir.dot(f.u) >= 0 ? 1 : -1; arrow(at(um - s * w * 0.25, vm, 0), at(um + s * w * 0.25, vm, 0)); }
    return { l, ring, dash: !!m.inward };
  }
  // Знак открывания на эскизе самой детали — в её осях: отрезки [x1,y1,x2,y2]; out — лицо фасада со стороны +Z.
  partOpen(part) {
    if (!this.items || !part || !part.m) return null;
    if (!this._pm || this._pmT < performance.now() - 1500) this._pm = this.facadeMarks();
    this._pmT = performance.now();
    const m = this._pm.find(x => x.part === part); if (!m || !(m.type || m.tip)) return null;
    const M = part.m, V = (i) => new THREE.Vector3(M[i], M[i + 1], M[i + 2]), o = V(0), X = V(3), Y = V(6), f = m.f;
    const at = (u, v, d) => { const q = new THREE.Vector3().addScaledVector(f.u, u).addScaledVector(f.v, v).addScaledVector(f.n, f.n1 + d).sub(o); return [q.dot(X), q.dot(Y)]; };
    return { ...this.openLines(m, at), tip: !!m.tip, type: m.type, c: at((f.u0 + f.u1) / 2, (f.v0 + f.v1) / 2, 0), out: f.n.dot(V(9)) > 0 };
  }
  // Фасады блока спереди: контуры и знаки открывания. null — фасадов нет.
  facadeSvg(block, only, o = {}) {
    const all = this.items.filter(it => !it.part.buy && it.cat !== 'room' && it.box && !it.box.isEmpty() && !(this.docSkip && this.docSkip.has(it.part)) && (only ? only.has(it.part) : (it.part.block || '—') === block));
    if (!all.length) return null;
    const B = new THREE.Box3(); all.forEach(it => B.union(it.box));
    const fr = this._blockFront(all, this.facadeSet(), B), n = fr.axis === 'z' ? new THREE.Vector3(0, 0, fr.sign) : new THREE.Vector3(fr.sign, 0, 0);
    const own = new Set(all), in3 = new THREE.Box3().copy(B).expandByScalar(60), ms = this.facadeMarks().filter(m => !(this.docSkip && this.docSkip.has(m.it.part)) && (own.has(m.it) || (m.it.part.buy && in3.containsPoint(m.it.box.getCenter(new THREE.Vector3())) && (m.it.part.block || block) === block)) && m.f.n.dot(n) > 0.7);
    if (!ms.length || !ms.some(m => o.sizes || (o.open && m.type) || (o.tip && m.tip))) return null;
    B.min.y = this._legFloor(B, block);
    const U = new THREE.Vector3(0, 1, 0).cross(n), us = [B.min, B.max].map(p => p.dot(U)), U0 = Math.min(...us), U1 = Math.max(...us), Y1 = B.max.y, W = U1 - U0, H = B.max.y - B.min.y;
    const S = Math.max(W, H), fs = Math.max(14, S * 0.024), pad = fs * 4.5, X = u => u - U0 + pad, Yp = y => Y1 - y + pad, n1 = v => v.toFixed(1);
    const line = (a, c = '') => `<line${c} x1="${n1(a[0])}" y1="${n1(a[1])}" x2="${n1(a[2])}" y2="${n1(a[3])}"/>`;
    const at = (u, v) => [u, v], P = new THREE.Vector3();
    let fd = ''; let g = `<rect x="${n1(X(U0))}" y="${n1(Yp(Y1))}" width="${n1(W)}" height="${n1(H)}" class="bodyr"/>`, d = '', tx = '';
    for (const m of ms) {
      const f = m.f, pt = (u, v) => { P.set(0, 0, 0).addScaledVector(f.u, u).addScaledVector(f.v, v).addScaledVector(f.n, f.n1); return [X(P.dot(U)), Yp(P.y)]; };
      const a = pt(f.u0, f.v1), b = pt(f.u1, f.v0);
      g += `<rect x="${n1(Math.min(a[0], b[0]))}" y="${n1(Math.min(a[1], b[1]))}" width="${n1(Math.abs(b[0] - a[0]))}" height="${n1(Math.abs(b[1] - a[1]))}"/>`;
      if (o.open && m.type) {
        const q = this.openLines(m, pt); d += `<g class="${q.dash ? 'opi' : 'opo'}" data-f="${m.key}">${q.l.map(l => line(l)).join('')}${q.ring ? `<circle cx="${n1(q.ring.c[0])}" cy="${n1(q.ring.c[1])}" r="${n1(q.ring.r)}"/><circle class="fd" cx="${n1(q.ring.c[0])}" cy="${n1(q.ring.c[1])}" r="${n1(q.ring.r * 0.2)}"/>` : ''}</g>`;
      }
      if (o.sizes) {                                       // размеры самого фасада: ширина — внизу, высота — слева
        const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), z = Math.min(fs * 0.85, (x1 - x0) * 0.22, (y1 - y0) * 0.22), k = `${n1(f.u0)}:${n1(f.v0)}`, xv = x0 + z * 1.5, yh = y1 - z * 0.7;
        const tk = (x, y) => line([x - z * 0.3, y + z * 0.3, x + z * 0.3, y - z * 0.3]);
        fd += `<g class="dmg" data-dk="fw:${k}">${line([x0, yh, x1, yh])}${tk(x0, yh)}${tk(x1, yh)}<text x="${n1((x0 + x1) / 2)}" y="${n1(yh - z * 0.3)}" font-size="${n1(z)}">${Math.round(x1 - x0)}</text></g><g class="dmg" data-dk="fh:${k}">${line([xv, y0, xv, y1])}${tk(xv, y0)}${tk(xv, y1)}<text x="${n1(xv - z * 0.3)}" y="${n1((y0 + y1) / 2)}" font-size="${n1(z)}" transform="rotate(-90 ${n1(xv - z * 0.3)} ${n1((y0 + y1) / 2)})">${Math.round(y1 - y0)}</text></g>`;
      }
      if (o.tip && m.tip) {
        const c = pt((f.u0 + f.u1) / 2, (f.v0 + f.v1) / 2), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]), up = h > w * 1.4 && w < fs * 6.5, k = Math.min(fs * 0.85, (up ? h : w) / 6.5), y = c[1] + (m.type === 'drawer' ? Math.min(h * 0.32, k * 2.4) : h * 0.22);
        tx += `<text x="${n1(c[0])}" y="${n1(y)}" font-size="${n1(k)}"${up ? ` transform="rotate(-90 ${n1(c[0])} ${n1(y)})"` : ''}>От нажатия</text>`;
      }
    }
    const tick = (x, y) => line([x - fs * 0.35, y + fs * 0.35, x + fs * 0.35, y - fs * 0.35]);
    const yb = Yp(B.min.y) + fs * 2.2, xr = X(U1) + fs * 2.2, ym = Yp((B.min.y + B.max.y) / 2);
    const e = ' class="ext"';
    const dm = '<g class="dmg" data-o="0 1" data-dk="W">' + line([X(U0), yb, X(U1), yb]) + tick(X(U0), yb) + tick(X(U1), yb) + `<text x="${n1(X((U0 + U1) / 2))}" y="${n1(yb - fs * 0.3)}" font-size="${n1(fs)}">${Math.round(W)}</text>`
      + line([X(U0), Yp(B.min.y), X(U0), yb + fs * 0.6], e) + line([X(U1), Yp(B.min.y), X(U1), yb + fs * 0.6], e) + '</g><g class="dmg" data-o="1 0" data-dk="H">'
      + line([xr, Yp(B.min.y), xr, Yp(Y1)]) + tick(xr, Yp(B.min.y)) + tick(xr, Yp(Y1)) + `<text x="${n1(xr - fs * 0.3)}" y="${n1(ym)}" font-size="${n1(fs)}" transform="rotate(-90 ${n1(xr - fs * 0.3)} ${n1(ym)})">${Math.round(H)}</text>`
      + line([X(U1), Yp(B.min.y), xr + fs * 0.6, Yp(B.min.y)], e) + line([X(U1), Yp(Y1), xr + fs * 0.6, Yp(Y1)], e) + '</g>';
    return { svg: `<svg class="fv" viewBox="0 0 ${n1(W + 2 * pad)} ${n1(H + 2 * pad)}" preserveAspectRatio="xMidYMid meet"><g class="fvb">${g}</g><g class="fvo">${d}</g><g class="fvd">${dm}${fd}</g><g class="fvt">${tx}</g></svg>` };
  }

  // Размер с выносными: точки p1,p2 на изделии, линия — сдвинута на off, цифра — снаружи.
  _outDim(p1, p2, off, n, text, h, key, lab) {
    p1 = p1.clone(); p2 = p2.clone(); off = off.clone(); n = n.clone(); sideOut(this, this._outBox, p1, p2, off, n);
    this._flatDim(p1.clone().add(off), p2.clone().add(off), n, text, h, off.clone().normalize(), key, [p1, p2], lab);
  }

  // Куда смотрит шкаф: ось и знак нормали лицевой стороны (по фасадам; нет фасадов — вперёд, +Z).
  // Вид спереди блока для сборочного чертежа: контуры деталей (без фасадов) в плоскости лица шкафа
  // и цепочки просветов между полками в каждом отсеке. SVG в миллиметрах; null — у блока нет полок.
  // o.seq — размеры последовательно от верха дна; o.cols — ширина секций между стойками.
  frontSvg(block, only, o = {}) {   // only — Set деталей, если лист не всего блока
    const V = (x, y, z) => new THREE.Vector3(x, y, z), Y = V(0, 1, 0);
    const its = (this.items || []).filter(it => it.part && !it.part.buy && it.cat !== 'room' && it.box && !it.box.isEmpty() && !(this.docSkip && this.docSkip.has(it.part)) && (only ? only.has(it.part) : (it.part.block || '—') === block));
    if (!its.length) return null;
    const fac = this.facadeSet(), drw = new Set();
    for (const mv of this.movers || []) if (mv.type === 'drawer') for (const it of mv.items) if (it.part) drw.add(it.part);
    const B = new THREE.Box3(); its.forEach(it => B.union(it.box));
    const fr = this._blockFront(its, fac, B);
    const uOf = (x, z) => fr.axis === 'z' ? (fr.sign > 0 ? x : -x) : (fr.sign > 0 ? -z : z);
    const dOf = (x, z) => fr.axis === 'z' ? z * fr.sign : x * fr.sign;
    const rect = b => { const us = [uOf(b.min.x, b.min.z), uOf(b.max.x, b.max.z)]; return { u0: Math.min(...us), u1: Math.max(...us), y0: b.min.y, y1: b.max.y, d: Math.max(dOf(b.min.x, b.min.z), dOf(b.max.x, b.max.z)), dn: Math.min(dOf(b.min.x, b.min.z), dOf(b.max.x, b.max.z)) }; };
    const body = its.filter(it => !fac.has(it.part)).map(it => ({ ...rect(it.box), it }));
    if (!body.length) return null;
    // полки, дно, крыша — по геометрии (как внутренние размеры в 3D)
    const exclRe = /планк|царг|цокол|карн|штап|уплотн|фальш|штанг|перекладин|рейл|труб/i;
    const lv = body.filter(r => {
      const p = r.it.part; if (drw.has(p)) return false;
      const dir = p.m ? V(p.m[9], p.m[10], p.m[11]).normalize() : Y, sz = r.it.box.getSize(V(0, 0, 0));
      return Math.abs(dir.y) >= 0.6 && sz.y < 60 && sz.x > 60 && sz.z > 60 && !exclRe.test(p.name || '');
    }).sort((a, c) => a.y0 - c.y0);
    if (lv.length < 3) return null;
    const lvS = new Set(lv), shFront = Math.max(...lv.map(r => r.d)), shBack = Math.min(...lv.map(r => r.dn));
    // стойки и перегородки внутри шкафа: размер ставим рядом с ними, а не поверх (иначе их пришлось бы прятать)
    const posts = body.filter(r => !lvS.has(r) && !drw.has(r.it.part) && r.dn < shFront - 5 && r.d > shBack + 5);
    const dims = [];
    for (let i = 0; i < lv.length; i++) for (let j = i + 1; j < lv.length; j++) {
      const yA = lv[i].y1, yB = lv[j].y0, gap = yB - yA;
      if (gap < 20) continue;
      let pieces = [[Math.max(lv[i].u0, lv[j].u0), Math.min(lv[i].u1, lv[j].u1)]];
      if (pieces[0][1] - pieces[0][0] < 40) continue;
      for (let k = 0; k < lv.length && pieces.length; k++) {
        if (k === i || k === j) continue;
        const l = lv[k]; if (l.y0 < yA - 1 || l.y1 > yB + 1) continue;
        const next = [];
        for (const [p0, p1] of pieces) { if (l.u1 <= p0 || l.u0 >= p1) { next.push([p0, p1]); continue; } if (l.u0 > p0) next.push([p0, l.u0]); if (l.u1 < p1) next.push([l.u1, p1]); }
        pieces = next;
      }
      // вычитаем стойки, перекрывающие промежуток по высоте; если места не осталось — как было
      let free = pieces;
      for (const l of posts) {
        if (Math.min(yB, l.y1) - Math.max(yA, l.y0) < 10) continue;
        const next = [];
        for (const [p0, p1] of free) { if (l.u1 <= p0 || l.u0 >= p1) { next.push([p0, p1]); continue; } if (l.u0 > p0) next.push([p0, l.u0]); if (l.u1 < p1) next.push([l.u1, p1]); }
        free = next;
      }
      if (free.some(p => p[1] - p[0] >= 40)) pieces = free;
      let best = null; for (const p of pieces) if (!best || p[1] - p[0] > best[1] - best[0]) best = p;
      if (best && best[1] - best[0] >= 40) dims.push({ u: (best[0] + best[1]) / 2, y0: yA, y1: yB, gap, p0: best[0], p1: best[1], lo: i, hi: j });
    }
    if (!dims.length) return null;
    const U0 = Math.min(...body.map(r => r.u0)), U1 = Math.max(...body.map(r => r.u1)), Yb = Math.min(...body.map(r => r.y0)), Y0 = this._legFloor(new THREE.Box3(V(B.min.x, Yb, B.min.z), B.max.clone()), block), Y1 = Math.max(...body.map(r => r.y1));
    const W = U1 - U0, H = Y1 - Y0, S = Math.max(W, H), fs = Math.max(14, S * 0.024), m = fs * 4.5;
    const X = u => (u - U0 + m).toFixed(1), Yp = y => (Y1 - y + m).toFixed(1), r0 = v => String(Math.round(v));
    if (o.seq) {                                           // от верха дна отсека до низа каждой полки над ним: линии рядом, короткая — первая
      const one = new Set(); for (let i = 0; i < dims.length; i++) { const d = dims[i], k = [d.y0, d.y1, d.p0, d.p1].map(r0).join(); if (one.has(k)) dims.splice(i--, 1); else one.add(k); }
      const by = dims.slice().sort((a, c) => a.y0 - c.y0 || a.u - c.u);
      for (const d of by) { d.dn = by.find(e => e.hi === d.lo && Math.min(e.p1, d.p1) - Math.max(e.p0, d.p0) > 20) || null; if (d.dn) (d.dn.up = d.dn.up || []).push(d); d.base = d.dn ? d.dn.base : d.y0; }
      for (const leaf of by.filter(d => !d.up).sort((a, c) => c.y1 - a.y1)) {
        const ch = []; for (let d = leaf; d && !d.put; d = d.dn) { d.put = true; ch.unshift(d); }
        const a = Math.max(...ch.map(d => d.p0)), b = Math.min(...ch.map(d => d.p1)), sp = Math.min(fs * 1.7, (b - a) / (ch.length + 1));
        ch.forEach((d, i) => { d.u = (a + b) / 2 + (i - (ch.length - 1) / 2) * sp; d.t0 = d.y0; d.y0 = d.base; d.gap = d.y1 - d.base; });
      }
    }
    const tick = (x, y) => `<line x1="${(x - fs * 0.35).toFixed(1)}" y1="${(y + fs * 0.35).toFixed(1)}" x2="${(x + fs * 0.35).toFixed(1)}" y2="${(y - fs * 0.35).toFixed(1)}"/>`;
    // скрываем то, что мешает видеть полки и размеры: ящики, детали целиком перед полками
    // и всё (кроме полок), что закрывает линию размера
    const hides = r => {
      if (lvS.has(r)) return false;
      if (drw.has(r.it.part)) return true;
      if (r.dn >= shFront - 5) return true;
      if (r.d <= shBack + 5) return false;                     // задняя стенка и всё, что за полками, не мешает
      return dims.some(d => d.u > r.u0 + 1 && d.u < r.u1 - 1 && Math.min(d.y1, r.y1) - Math.max(d.y0, r.y0) > 10);
    };
    let g = '';
    for (const r of body.filter(r => !hides(r)).sort((a, c) => a.d - c.d))
      g += `<rect x="${X(r.u0)}" y="${Yp(r.y1)}" width="${(r.u1 - r.u0).toFixed(1)}" height="${(r.y1 - r.y0).toFixed(1)}"/>`;
    if (Y0 < Yb - 1) g += `<path class="flr" d="M${X(U0)} ${Yp(Y0)}H${X(U1)}"/>`;   // пол под ножками
    let dm = '';
    for (const d of dims) {
      const x = +X(d.u), ya = +Yp(d.y0), yb = +Yp(d.y1), yt = d.t0 == null ? ya : +Yp(d.t0), ym = (yt + yb) / 2, tf = Math.min(fs, (yt - yb) * 0.45);
      dm += `<g class="dmg" data-dk="${o.seq ? 'q' : 's'}:${r0(d.y0)}:${r0(d.y1)}:${r0(d.p0)}"><line x1="${x}" y1="${ya}" x2="${x}" y2="${yb}"/>${tick(x, ya)}${tick(x, yb)}<text x="${(x - fs * 0.5).toFixed(1)}" y="${ym.toFixed(1)}" font-size="${tf.toFixed(1)}" transform="rotate(-90 ${(x - fs * 0.5).toFixed(1)} ${ym.toFixed(1)})">${r0(d.gap)}</text></g>`;
    }
    // габариты: ширина снизу, высота справа
    const yb = +Yp(Y0) + fs * 2.2, xr = +X(U1) + fs * 2.2;
    dm += `<g class="dmg" data-o="0 1" data-dk="W"><line x1="${X(U0)}" y1="${yb}" x2="${X(U1)}" y2="${yb}"/>${tick(+X(U0), yb)}${tick(+X(U1), yb)}<text x="${((+X(U0) + +X(U1)) / 2).toFixed(1)}" y="${(yb - fs * 0.3).toFixed(1)}" font-size="${fs.toFixed(1)}">${r0(W)}</text>`;
    dm += `<line class="ext" x1="${X(U0)}" y1="${Yp(Y0)}" x2="${X(U0)}" y2="${(yb + fs * 0.6).toFixed(1)}"/><line class="ext" x1="${X(U1)}" y1="${Yp(Y0)}" x2="${X(U1)}" y2="${(yb + fs * 0.6).toFixed(1)}"/></g>`;
    dm += `<g class="dmg" data-o="1 0" data-dk="H"><line x1="${xr}" y1="${Yp(Y0)}" x2="${xr}" y2="${Yp(Y1)}"/>${tick(xr, +Yp(Y0))}${tick(xr, +Yp(Y1))}<text x="${(xr - fs * 0.3).toFixed(1)}" y="${((+Yp(Y0) + +Yp(Y1)) / 2).toFixed(1)}" font-size="${fs.toFixed(1)}" transform="rotate(-90 ${(xr - fs * 0.3).toFixed(1)} ${((+Yp(Y0) + +Yp(Y1)) / 2).toFixed(1)})">${r0(H)}</text>`;
    dm += `<line class="ext" x1="${X(U1)}" y1="${Yp(Y0)}" x2="${(xr + fs * 0.6).toFixed(1)}" y2="${Yp(Y0)}"/><line class="ext" x1="${X(U1)}" y1="${Yp(Y1)}" x2="${(xr + fs * 0.6).toFixed(1)}" y2="${Yp(Y1)}"/></g>`;
    if (o.cols) {                                          // просветы между боковинами и стойками — вверху каждой секции
      const vs = body.filter(r => !lvS.has(r) && !drw.has(r.it.part) && r.u1 - r.u0 < 60 && r.y1 - r.y0 > 150 && r.dn < shFront - 5 && r.d > shBack + 5), used = new Set();
      for (const a of vs) for (const b of vs) {
        if (b.u0 - a.u1 < 40) continue;
        let free = [[Math.max(a.y0, b.y0), Math.min(a.y1, b.y1)]];
        for (const c of vs) if (c !== a && c !== b && c.u0 >= a.u1 - 1 && c.u1 <= b.u0 + 1) free = free.flatMap(([p, q]) => c.y1 <= p || c.y0 >= q ? [[p, q]] : [[p, c.y0], [c.y1, q]].filter(x => x[1] - x[0] > 1));
        const t = free.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0]; if (!t || t[1] - t[0] < 100) continue;
        const k = `c:${r0(a.u1)}:${r0(b.u0)}:${r0(t[0])}`; if (used.has(k)) continue; used.add(k);
        const y = +Yp(t[1]) + fs * 2.4, x0 = +X(a.u1), x1 = +X(b.u0), tf = Math.min(fs, (x1 - x0) * 0.3);
        dm += `<g class="dmg" data-dk="${k}"><line x1="${x0}" y1="${y.toFixed(1)}" x2="${x1}" y2="${y.toFixed(1)}"/>${tick(x0, y)}${tick(x1, y)}<text x="${(x0 + (x1 - x0) * 0.24).toFixed(1)}" y="${(y - fs * 0.3).toFixed(1)}" font-size="${tf.toFixed(1)}">${r0(b.u0 - a.u1)}</text></g>`;
      }
    }
    const vw = W + 2 * m, vh = H + 2 * m;
    return { dims: dims.length, ratio: vh / vw, svg: `<svg class="fv" viewBox="0 0 ${vw.toFixed(1)} ${vh.toFixed(1)}" preserveAspectRatio="xMidYMid meet"><g class="fvb">${g}</g><g class="fvd">${dm}</g></svg>` };
  }

  _blockFront(items, fac, B) {
    const c = B.getCenter(new THREE.Vector3());
    let ax = 0, az = 0, sx = 0, sz = 0;
    for (const it of items) {
      if (!fac.has(it.part)) continue;
      const m = it.part.m, n = new THREE.Vector3(m[9], m[10], m[11]).normalize();
      const w = it.box.getSize(new THREE.Vector3()), area = Math.max(w.x, w.z) * w.y;
      ax += Math.abs(n.x) * area; az += Math.abs(n.z) * area;
      const fc = it.box.getCenter(new THREE.Vector3());
      sx += (fc.x - c.x) * area; sz += (fc.z - c.z) * area;
    }
    if (ax + az === 0) {
      // Фасадов нет (открытый шкаф): лицо — напротив задней стенки (ХДФ/задняя), иначе — к центру модели.
      let bx = 0, bz = 0, bw = 0;
      for (const it of items) {
        if (!/хдф|задн|двп/i.test((it.part.name || '') + ' ' + (it.part.mat || '')) || !it.part.m) continue;
        const n = new THREE.Vector3(it.part.m[9], it.part.m[10], it.part.m[11]).normalize();
        if (Math.abs(n.y) > 0.3) continue;
        const fc = it.box.getCenter(new THREE.Vector3()), w = it.box.getSize(new THREE.Vector3());
        const area = Math.max(w.x, w.z) * w.y; bx += (fc.x - c.x) * area; bz += (fc.z - c.z) * area; bw += area;
      }
      if (bw > 0) { if (Math.abs(bx) > Math.abs(bz)) return { axis: 'x', sign: bx > 0 ? -1 : 1 }; return { axis: 'z', sign: bz > 0 ? -1 : 1 }; }
      const mc = this.bbox.getCenter(new THREE.Vector3()), dx = mc.x - c.x, dz = mc.z - c.z;
      if (Math.abs(dx) > Math.abs(dz) * 1.2) return { axis: 'x', sign: dx < 0 ? -1 : 1 };
      return { axis: 'z', sign: dz < 0 ? -1 : 1 };
    }
    if (ax > az * 1.5) return { axis: 'x', sign: sx < 0 ? -1 : 1 };
    return { axis: 'z', sign: sz < 0 ? -1 : 1 };
  }

  // Плоскость лица шкафа: точка на плоскости по (горизонталь u, высота y) + нормаль и ось ширины.
  _facePlane(B, fr) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    if (fr.axis === 'z') {
      const z = (fr.sign > 0 ? B.max.z : B.min.z) + fr.sign * 1.5;
      // Ширина читается слева направо, глядя на лицо шкафа.
      const u0 = fr.sign > 0 ? B.min.x : B.max.x, u1 = fr.sign > 0 ? B.max.x : B.min.x;
      return { n: V(0, 0, fr.sign), at: (u, y) => V(u, y, z), u0, u1 };
    }
    const x = (fr.sign > 0 ? B.max.x : B.min.x) + fr.sign * 1.5;
    const u0 = fr.sign > 0 ? B.max.z : B.min.z, u1 = fr.sign > 0 ? B.min.z : B.max.z;
    return { n: V(fr.sign, 0, 0), at: (u, y) => V(x, y, u), u0, u1 };
  }

  // Ширина и высота шкафа на его лицевой плоскости, внутри контура.
  _faceDims(B, fr, big, items, key) {
    const P = this._facePlane(B, fr);
    const W = Math.abs(P.u1 - P.u0), H = B.max.y - B.min.y;
    if (W < 40 || H < 40) return;
    // Высота цифр, мм: в общем виде одна для всей модели (узкие шкафы не получают «мелочь»), у выбранного шкафа — по нему.
    const sz = this.bbox.getSize(new THREE.Vector3()), span = Math.max(sz.x, sz.y, sz.z);
    const h = Math.min(big ? Math.max(Math.min(W, H) * 0.14, 45) : Math.max(span * 0.027, 45), 130, W * 0.3, H * 0.3);
    const du = Math.sign(P.u1 - P.u0), inset = Math.min(h * 1.6, W * 0.25, H * 0.25);
    // Ширина — под верхней кромкой.
    const yW = B.max.y - inset;
    this._flatDim(P.at(P.u0, yW), P.at(P.u1, yW), P.n, rmm(W), h, P.at(P.u0, yW - 1).sub(P.at(P.u0, yW)).normalize(), key + ':w');
    // Высота — у той кромки, где деталь действительно во всю высоту (обычно боковина слева).
    // Иначе линия «1995» шла бы через пустую нишу над холодильником и было бы непонятно, что это.
    const uOf = v => fr.axis === 'z' ? v.x : v.z;
    const full = (items || []).filter(it => it.box.max.y - it.box.min.y >= H * 0.9);
    const near = u => full.some(it => Math.min(Math.abs(uOf(it.box.min) - u), Math.abs(uOf(it.box.max) - u)) < 60);
    const atEnd = !near(P.u0) && near(P.u1);
    const uH = atEnd ? P.u1 - du * inset : P.u0 + du * inset;
    this._flatDim(P.at(uH, B.min.y), P.at(uH, B.max.y), P.n, rmm(H), h, P.at(uH + (atEnd ? -du : du), B.min.y).sub(P.at(uH, B.min.y)).normalize(), key + ':h');
    // Глубина — на верхней плоскости шкафа, от лица вглубь.
    const f = fr.axis === 'z' ? new THREE.Vector3(0, 0, fr.sign) : new THREE.Vector3(fr.sign, 0, 0);
    const D = fr.axis === 'z' ? B.max.z - B.min.z : B.max.x - B.min.x;
    if (D > 60) {
      const a = P.at(uH, B.max.y + 1.5).addScaledVector(f, -1.5), b = a.clone().addScaledVector(f, -D);
      this._flatDim(a, b, new THREE.Vector3(0, 1, 0), rmm(D), Math.min(h, D * 0.3), P.at(uH + (atEnd ? -du : du), 0).sub(P.at(uH, 0)).normalize(), key + ':d');
    }
  }

  // Просветы между полками выбранного шкафа — цепочка на лицевой плоскости внутри шкафа.
  _shelfGaps(items, fac, B, fr) {
    const shelves = items.filter(it => !fac.has(it.part)
      && Math.abs(new THREE.Vector3(it.part.m[9], it.part.m[10], it.part.m[11]).normalize().y) >= 0.6
      && it.box.max.y - it.box.min.y < 60 && it.box.max.x - it.box.min.x > 60 && it.box.max.z - it.box.min.z > 60
      && !/планк|царг|цокол|карн|уплотн|фальш/i.test(it.part.name || '')
      && !(this.movers || []).some(m => m.type === 'drawer' && m.items.includes(it)));
    if (shelves.length < 2) return;
    shelves.sort((a, c) => a.box.min.y - c.box.min.y);
    const P = this._facePlane(B, fr), W = Math.abs(P.u1 - P.u0);
    const du = Math.sign(P.u1 - P.u0), h = Math.min(Math.max(W * 0.11, 40), 75);
    const uc = P.u0 + du * Math.min(W * 0.32, h * 5);
    for (let i = 0; i + 1 < shelves.length; i++) {
      const y0 = shelves[i].box.max.y, y1 = shelves[i + 1].box.min.y;
      if (y1 - y0 < 12) continue;
      this._flatDim(P.at(uc, y0), P.at(uc, y1), P.n, rmm(y1 - y0), h * 0.9, P.at(uc + du, y0).sub(P.at(uc, y0)).normalize());
    }
  }

  // Плоский размер: линия a→b на плоскости с нормалью n, засечки, цифра лежит на плоскости рядом
  // с линией со стороны side (единичный вектор в плоскости, внутрь шкафа).
  // key — постоянное имя размера (для запоминания места), from — точки на изделии, от которых идут выносные.
  // lab — {h, out}: своя высота цифры и вынос наружу (узкие звенья последовательного размера).
  _flatDim(a, b, n, text, h, side, key, from, lab) {
    // Тот же отрезок уже размерен (два блока с общей кромкой) — второй раз не рисуем.
    if (this._dimSeen) {
      if (this._dimSeen.some(([p, q]) => (p.distanceTo(a) < 40 && q.distanceTo(b) < 40) || (p.distanceTo(b) < 40 && q.distanceTo(a) < 40))) return;
      this._dimSeen.push([a.clone(), b.clone()]);
    }
    const h0 = h, a0 = a, b0 = b;
    h = h * (this.dimOpts.scale || 1);     // засечки и отступ цифры — по масштабу; саму цифру масштабирует _flatLabel
    this._movable(key || dimKey('l', a, b), a, b, side.clone().normalize(), n, h, false, (s, T, D) => {
      const along = D.along, col = this.dimColor, [a, b] = D.line;
      const line = (pts, w, dashed) => {
        const mat = dashed
          ? new THREE.LineDashedMaterial({ color: col, transparent: true, opacity: w, dashSize: Math.max(h * 0.28, 6), gapSize: Math.max(h * 0.16, 4) })
          : new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: w });
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
        if (dashed) l.computeLineDistances();
        l.renderOrder = 998; this._g.add(l);
      };
      // Выносные: у общих размеров всегда, у остальных — когда размер отодвинули.
      for (const [p, q] of from ? [[from[0], a], [from[1], b]] : [[a0, a], [b0, b]]) {
        const d = q.clone().sub(p), L = d.length(); if (L < h0 * 0.3) continue; d.divideScalar(L);
        line([p.clone().addScaledVector(d, Math.min(from ? h0 * 0.2 : 0, L * 0.3)), q.clone().addScaledVector(d, h0 * 0.4)], 0.8);
      }
      const st = dimStyle(this.dimOpts), len = a.distanceTo(b), lh = lab ? lab.h : Math.min(h0, len * 0.45), cross = side.clone().normalize();
      const lw = st.pos === 'mid' ? lh * (this.dimOpts.scale || 1) * this._labelAspect(text) : 0;
      const inLine = st.pos === 'mid' && !(lab && lab.out) && (st.lbl === 'edge' || st.lbl === 'plain' ? lw * 1.25 : lw) < len * 0.8;   // цифра в линии — если помещается
      const seg = (p, q) => { if (st.line === 'bold') this._g.add(ribbon(p, q, cross, h * 0.055, col, { opacity: 0.95 })); else line([p, q], 0.95, st.line === 'dash'); };
      const [r0, r1] = this._reach(a, b, along, T), cut = inLine ? [len / 2 + T - lw / 2 - h * 0.08, len / 2 + T + lw / 2 + h * 0.08] : null, on = x => a.clone().addScaledVector(along, x);
      if (!cut) seg(r0, r1);                                        // размерная линия; засечки — сплошные
      else { const s0 = -r0.distanceTo(a), s1 = len + r1.distanceTo(b); if (cut[0] > s0) seg(r0, on(Math.min(cut[0], s1))); if (cut[1] < s1) seg(on(Math.max(cut[1], s0)), r1); }
      if (st.ends === 'tick') {
        const t = along.clone().add(side.clone().multiplyScalar(-1)).normalize().multiplyScalar(h * 0.32);
        for (const p of [a, b]) line([p.clone().sub(t), p.clone().add(t)], 1);
      } else {
        const s = h * 0.62, out = st.ends === 'arrow' && len < s * 2.6;   // узко — стрелки снаружи
        [[a, 1], [b, -1]].forEach(([p, d]) => { const m = endMark(st.ends, p, along.clone().multiplyScalar(out ? -d : d), cross, s, col); if (m) this._g.add(m); if (out) line([p, p.clone().addScaledVector(along, -d * s * 1.5)], 0.95); });
      }
      // Цифра: ось текста — вдоль линии, «вверх» текста — n × along; разворачиваем, чтобы не читалась вверх ногами.
      let tx = along.clone(), ty = n.clone().cross(tx);
      if (ty.y < -0.5 || (Math.abs(ty.y) < 0.5 && tx.y < -0.5)) { tx.negate(); ty.negate(); }
      const mid = a.clone().add(b).multiplyScalar(0.5).addScaledVector(along, T);
      // Сторона цифры — та, куда «вверх» текста смотрит в сторону side, иначе с другой стороны линии.
        const off = ty.dot(side) >= 0 ? 1 : -1, m0 = mid.clone();
      if (!inLine) mid.add(ty.clone().multiplyScalar(off * h * (st.lbl === 'edge' || st.lbl === 'plain' ? 0.62 : 0.7)));
      mid.add(n.clone().multiplyScalar(0.5));
      if (lab && lab.out) mid.addScaledVector(side, lab.out);
      this._flatLabel(text, mid, tx, ty, n, lh, lab && lab.out ? null : mid.clone().sub(m0));
    });
  }
  // Ширина надписи к её высоте (как на холсте _flatLabel)
  _labelAspect(text) {
    const c = this._lctx || (this._lctx = document.createElement('canvas').getContext('2d')); c.font = "700 64px 'GOST A','Arial Narrow',Manrope,Arial,sans-serif";
    return (Math.ceil(c.measureText(text).width) + 20) / 91;
  }

  _flatLabel(text, pos, tx, ty, n, h, off) {
    h *= this.dimOpts.scale || 1;
    const fs = 64, pad = 10;
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    const font = `700 ${fs}px 'GOST A','Arial Narrow',Manrope,Arial,sans-serif`;
    ctx.font = font;
    cv.width = Math.ceil(ctx.measureText(text).width) + pad * 2; cv.height = Math.ceil(fs * 1.1) + pad * 2;
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const c = '#' + this.dimColor.toString(16).padStart(6, '0');
    // Светлая обводка — цифра читается и на тёмном фасаде, и на светлом.
    const lbl = dimStyle(this.dimOpts).lbl, tc = plate(ctx, cv.width, cv.height, lbl, c, this.dark && !this._labelLight);
    ctx.lineJoin = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = this.dark && !this._labelLight ? 'rgba(20,22,28,.9)' : 'rgba(255,255,255,.92)';
    if (lbl === 'edge') ctx.strokeText(text, cv.width / 2, cv.height / 2 + 2);
    ctx.fillStyle = tc || c; ctx.fillText(text, cv.width / 2, cv.height / 2 + 2);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const w = h * cv.width / cv.height;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      faceMat(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
    m.matrixAutoUpdate = false;
    m.matrix.makeBasis(tx.clone().normalize(), ty.clone().normalize(), n.clone().normalize()).setPosition(pos);
    m.userData.face = { pos: pos.clone(), tx: tx.clone().normalize(), off: off || new THREE.Vector3(), w, h, base: m.matrix.clone() };      // поворот к зрителю — dimface.js
    m.renderOrder = 999; this._g.add(m);
  }

  // Размер между двумя точками p1,p2: выносные (dir·ext), размерная линия, засечки, подпись.
  _linDim(p1, p2, dir, ext, text, u) {
    const o = dir.clone().multiplyScalar(ext);
    const a = p1.clone().add(o), b = p2.clone().add(o);
    const over = dir.clone().multiplyScalar(u * 0.12), back = dir.clone().multiplyScalar(u * 0.06);
    this._dash([p1.clone().sub(back), a.clone().add(over)], u);
    this._dash([p2.clone().sub(back), b.clone().add(over)], u);
    this._dash([a, b], u);
    const along = b.clone().sub(a).normalize();
    this._slash(a, along, dir, u); this._slash(b, along, dir, u, -1);
    const mid = a.clone().add(b).multiplyScalar(0.5).add(dir.clone().multiplyScalar(u * 0.26));
    this._label(text, mid, this.dimLabelH);
  }

  _dash(pts, u) {
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    if (dimStyle(this.dimOpts).line !== 'dash') { const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: this.dimColor, transparent: true, depthTest: false })); l.renderOrder = 998; this._g.add(l); return; }
    const mat = new THREE.LineDashedMaterial({ color: this.dimColor, dashSize: u * 0.16, gapSize: u * 0.1, transparent: true, depthTest: false });
    const l = new THREE.Line(geo, mat); l.computeLineDistances(); l.renderOrder = 998;
    this._g.add(l);
  }
  // Короткая «засечка» 45° на конце размерной линии (сплошная, для читаемости).
  _slash(at, along, out, u, inw = 1) {
    const k = dimStyle(this.dimOpts).ends;
    if (k !== 'tick') { const m = endMark(k, at, along.clone().multiplyScalar(inw).normalize(), out.clone().normalize(), u * 0.24, this.dimColor, { depthTest: false }); if (m) this._g.add(m); return; }
    const d = along.clone().normalize().add(out.clone().normalize()).normalize().multiplyScalar(u * 0.1);
    const geo = new THREE.BufferGeometry().setFromPoints([at.clone().sub(d), at.clone().add(d)]);
    const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: this.dimColor, transparent: true, depthTest: false }));
    l.renderOrder = 998; this._g.add(l);
  }
  // Подпись размера — спрайт с текстом (пилюля цвета размеров), всегда повёрнут к камере.
  _label(text, pos, h) {
    h *= this.dimOpts.scale || 1;
    const lines = String(text).split('\n'), fs = 54, padX = 22, padY = 12, lh = fs * 1.15;
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    const font = `700 ${fs}px 'GOST A','Arial Narrow',Manrope,Arial,sans-serif`;
    ctx.font = font;
    const tw = Math.ceil(Math.max(...lines.map(s => ctx.measureText(s).width)));
    cv.width = tw + padX * 2; cv.height = Math.ceil(lh * lines.length) + padY * 2;
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    rrect(ctx, 1, 1, cv.width - 2, cv.height - 2, 18);
    const lbl = dimStyle(this.dimOpts).lbl, cs = '#' + this.dimColor.toString(16).padStart(6, '0');
    if (lbl === 'edge' || lbl === 'fill') { ctx.fillStyle = cs; ctx.fill(); ctx.fillStyle = '#ffffff'; }     // обычный вид — цветная плашка
    else { ctx.clearRect(0, 0, cv.width, cv.height); ctx.fillStyle = plate(ctx, cv.width, cv.height, lbl, cs, this.dark) || cs; }
    lines.forEach((s, i) => ctx.fillText(s, cv.width / 2, padY + lh * (i + 0.5)));
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    spr.renderOrder = 1000; spr.scale.set(h * cv.width / cv.height, h, 1); spr.position.copy(pos);
    this._g.add(spr);
  }

  // ---------------------------------------------------------------- наименования блоков (п.34)
  // Надпись с именем блока (ШК-1 …) лежит на лицевой плоскости блока, по центру, повёрнута к зрителю этого лица.
  // Цвет — выбранный пользователем, с контрастной обводкой. Прячется при разнесении деталей и в снимках.
  setBlockNames(on, color, scale, opt) {
    this.blockNames = !!on;
    if (color) this.blockNameColor = color;
    if (scale) this.blockNameScale = Math.min(4, Math.max(0.3, +scale || 1));
    if (opt) this.blockNameOpt = { ...(this.blockNameOpt || {}), ...opt };
    this._dropNames();
    if (on) {
      this.buildBlockNames();
      // Шрифт ГОСТ А: если ещё не загружен — перерисуем надписи, когда загрузится.
      const F = document.fonts;
      if (F && !F.check("700 120px 'GOST A'")) F.load("700 120px 'GOST A'").then(() => { if (this.blockNames) { this._dropNames(); this.buildBlockNames(); this.render(); } }).catch(() => {});
    }
    this.render();
  }
  // Выноски с номерами позиций (js/poscalls.js)
  setPosCalls(on, opt) {
    if (on && !this.posCalls) this.posCalls = new PosCalls(this);
    if (!this.posCalls) return 0;
    if (opt) this.posCalls.opt = { ...this.posCalls.opt, ...opt };
    if (!on) { this.posCalls.drop(); this.posCalls = null; return 0; }
    return this.posCalls.reset();
  }
  _dropNames() { if (this.nameGroup) { this.scene.remove(this.nameGroup); disposeTree(this.nameGroup); this.nameGroup = null; } this.nameCalls = null; if (this._ncEl) this._ncEl.innerHTML = ''; }
  // п.1 выноски с именами блоков: точка на лице блока, линия, рамка с именем (HTML поверх 3D).
  // Цвет рамки, цвет текста и размер — из настроек кнопки. Позиции пересчитываются при каждой отрисовке.
  _drawCallouts() {
    const L = this.nameCalls, el = this._ncEl;
    if (!el) return;
    const show = L && L.length && this.blockNames && !(this.explode > 0.001) && !this._shooting && !this.buildState;
    el.hidden = !show; if (!show) return;
    const o = this.blockNameOpt || {}, W = this.el.clientWidth, H = this.el.clientHeight, k = this.blockNameScale || 1;
    const vis = new Set(); for (const it of this.items) if (it.obj.visible && it.part && !it.part.buy) vis.add(it.part.block || '—');
    const cx = W / 2, cy = H / 2, pts = [];
    for (const c of L) {
      if (!vis.has(c.block)) continue;
      const v = c.at.clone().project(this.camera); if (v.z > 1 || v.z < -1) continue;
      const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; if (x < -50 || x > W + 50 || y < -50 || y > H + 50) continue;
      pts.push({ c, x, y });
    }
    // подписи — наружу от центра экрана, вверх; соседние раздвигаем по высоте
    const fs = Math.round(14 * k), bh = fs + 12;
    for (const p of pts) { const dx = p.x - cx; p.lx = p.x + Math.sign(dx || 1) * (40 + 30 * k); p.ly = p.y - (46 + 30 * k); p.left = dx < 0; }
    pts.sort((a, b) => a.ly - b.ly);
    for (let i = 0; i < pts.length; i++) for (let j = 0; j < i; j++) {
      const a = pts[j], b = pts[i];
      if (a.left === b.left && Math.abs(a.lx - b.lx) < 160 * k && b.ly - a.ly < bh + 4) b.ly = a.ly + bh + 4;
    }
    const sc = o.stroke || '#a855f7', tc = o.text || '#ffffff', bg = o.bg || 'rgba(10,10,14,.78)';
    let svg = '', html = '';
    for (const p of pts) {
      svg += `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${p.lx.toFixed(1)}" y2="${p.ly.toFixed(1)}" stroke="${sc}" stroke-width="${(1.5 * Math.max(1, k)).toFixed(1)}"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(3.2 * Math.max(1, k)).toFixed(1)}" fill="${sc}"/>`;
      const nm = String(p.c.name).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
      html += `<div class="bnc" style="left:${p.lx.toFixed(1)}px;top:${p.ly.toFixed(1)}px;transform:translate(${p.left ? '-100%' : '0'},-50%);border-color:${sc};color:${tc};background:${bg};font-size:${fs}px">${nm}</div>`;
    }
    el.innerHTML = `<svg width="${W}" height="${H}">${svg}</svg>${html}`;
  }
  _namesVis() {
    if (!this.nameGroup) return;
    this.nameGroup.visible = !!this.blockNames && !(this.explode > 0.001) && !this._shooting && !this.buildState;
    const vis = new Set();
    for (const it of this.items) if (it.obj.visible && it.part && !it.part.buy) vis.add(it.part.block || '—');
    for (const m of this.nameGroup.children) m.visible = vis.has(m.userData.block);
  }
  buildBlockNames() {
    if (!this.items || !this.items.length) return 0;
    const fac = this.facadeSet(), blocks = new Map();
    for (const it of this.items) {
      const p = it.part;
      if (!p || p.buy || it.cat === 'room' || !it.box || it.box.isEmpty()) continue;
      const b = p.block || '—';
      if (b === '—') continue;
      if (!blocks.has(b)) blocks.set(b, { box: new THREE.Box3(), core: new THREE.Box3(), items: [] });
      const r = blocks.get(b); r.box.union(it.box); r.items.push(it);
      if (!/планк|цокол|карниз|уплотн|фальш/i.test((p.group || '') + ' ' + (p.name || '')) && !(this.hideFacades && this.hidFac().has(p))) r.core.union(it.box);
    }
    const g = this.nameGroup = new THREE.Group(); g.name = 'blockNames'; this.scene.add(g);
    const col = this.blockNameColor || '#ffffff';
    const lum = c => { const x = new THREE.Color(c); return 0.299 * x.r + 0.587 * x.g + 0.114 * x.b; };
    const edge = lum(col) > 0.55 ? 'rgba(0,0,0,.78)' : 'rgba(255,255,255,.9)';
    let n = 0;
    // Лицо каждого блока. Блок «вразброс» (цоколи, планки по всей кухне): центр его габарита пустой —
    // тогда надпись ставим на самую большую его деталь, лицом туда же, куда смотрит ближайший обычный блок.
    const info = [];
    for (const [name, r] of blocks) {
      const B0 = r.core.isEmpty() ? r.box : r.core, fr0 = this._blockFront(r.items, fac, B0), c = B0.getCenter(new THREE.Vector3());
      const e = 80;                                  // щели между дверями/ящиками не считаем пустотой
      const covered = r.items.some(it => (fr0.axis === 'z' ? it.box.min.x - e <= c.x && c.x <= it.box.max.x + e : it.box.min.z - e <= c.z && c.z <= it.box.max.z + e) && it.box.min.y - e <= c.y && c.y <= it.box.max.y + e);
      info.push({ name, r, B: B0, fr: fr0, covered });
    }
    // Главное лицо модели — куда смотрит большинство обычных блоков (по суммарной ширине).
    const votes = new Map();
    for (const o of info) if (o.covered) { const k = o.fr.axis + o.fr.sign, z = o.B.getSize(new THREE.Vector3()); votes.set(k, (votes.get(k) || 0) + (o.fr.axis === 'z' ? z.x : z.z)); }
    let mainFr = null, mv = -1;
    for (const o of info) if (o.covered) { const v = votes.get(o.fr.axis + o.fr.sign); if (v > mv) { mv = v; mainFr = o.fr; } }
    for (const o of info) {
      if (o.covered) continue;
      const fr = o.r.items.some(it => fac.has(it.part)) ? o.fr : (mainFr || o.fr);   // с фасадами — своё лицо
      const area = it => { const z = it.box.getSize(new THREE.Vector3()); return (fr.axis === 'z' ? z.x : z.z) * z.y; };
      const cand = o.r.items.filter(it => fac.has(it.part)), pool = cand.length ? cand : o.r.items;   // лучше — на фасад
      const a = pool.reduce((m, it) => area(it) > area(m) ? it : m, pool[0]);
      o.B = a.box.clone(); o.fr = fr;
    }
    if ((this.blockNameOpt || {}).mode !== 'face') {
      this.nameCalls = [];
      for (const { name, B, fr } of info) {
        const pl = this._facePlane(B, fr), sz = B.getSize(new THREE.Vector3());
        const at = pl.at((pl.u0 + pl.u1) / 2, B.min.y + sz.y * 0.62).add(pl.n.clone().multiplyScalar(2));
        this.nameCalls.push({ name, block: name, at }); n++;
      }
      if (!this._ncEl) { this._ncEl = document.createElement('div'); this._ncEl.className = 'bncall'; this.el.appendChild(this._ncEl); }
      this._namesVis(); this._drawCallouts();
      return n;
    }
    for (const { name, B, fr, r } of info) {
      const sz = B.getSize(new THREE.Vector3());
      // Подписываем каждый блок из структуры модели, даже маленький (полка, планка): минимум 30 мм по стороне.
      const pl = this._facePlane(B, fr);
      const W = Math.max(30, Math.abs(pl.u1 - pl.u0)), H = Math.max(30, sz.y);
      // Текст на канве
      const fs = 120, pad = 26, cv = document.createElement('canvas'), ctx = cv.getContext('2d');
      const font = `700 ${fs}px 'GOST A', 'Arial Narrow', Arial, sans-serif`;
      ctx.font = font;
      const tw = Math.ceil(ctx.measureText(name).width);
      cv.width = tw + pad * 2; cv.height = Math.ceil(fs * 1.3) + pad * 2;
      ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 16; ctx.strokeStyle = edge; ctx.strokeText(name, cv.width / 2, cv.height / 2 + 4);
      ctx.fillStyle = col; ctx.fillText(name, cv.width / 2, cv.height / 2 + 4);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      // Размер: высота надписи ~34% меньшей стороны лица (60…330 мм), но не шире 85% ширины блока.
      const ar = cv.width / cv.height;
      let h = Math.min(330, Math.max(24, Math.min(W, H) * 0.34));
      h *= this.blockNameScale || 1;
      if (h * ar > W * 0.95) h = W * 0.95 / ar;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.FrontSide });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * ar, h), mat);
      const uc = (pl.u0 + pl.u1) / 2, yc = B.min.y + sz.y / 2, at = pl.at(uc, yc);
      // Плоский блок (столешница буквой Г): надпись — на кромке детали в этой точке, а не в воздухе.
      const ax = fr.axis, inPt = it => (ax === 'z' ? it.box.min.x <= uc + 1 && uc - 1 <= it.box.max.x : it.box.min.z <= uc + 1 && uc - 1 <= it.box.max.z) && it.box.min.y <= yc + 1 && yc - 1 <= it.box.max.y;
      const hit = r.items.filter(it => inPt(it) && B.intersectsBox(it.box));
      if (hit.length && sz.y < 120) at[ax] = fr.sign > 0 ? Math.max(...hit.map(it => it.box.max[ax])) : Math.min(...hit.map(it => it.box.min[ax]));
      mesh.position.copy(at).add(pl.n.clone().multiplyScalar(1.5));
      mesh.rotation.y = fr.axis === 'z' ? (fr.sign > 0 ? 0 : Math.PI) : (fr.sign > 0 ? Math.PI / 2 : -Math.PI / 2);
      mesh.renderOrder = 900; mesh.userData.block = name;
      g.add(mesh); n++;
    }
    this._namesVis();
    return n;
  }

  // ---------------------------------------------------------------- снимки для схемы сборки
  // Снимок всей модели (обложка): PNG dataURL в заданном виде.
  shotModel(view = 'iso', size = 1600) {
    return this._withShotCanvas(size, () => {
      this.block = ''; this.hidden = new Set(); this.applyVisibility();
      this.fit(view, this.bbox, false); this.render();
      return { url: this.renderer.domElement.toDataURL('image/png') };
    });
  }
  // Снимки для обложки ленты (4:3): готовые виды, модель вписана в кадр. 'cam' — ровно то, что сейчас на экране.
  // room — показывать стены и пол помещения. → [{view, canvas}]
  // ar — высота к ширине, bg — цвет фона (миниатюра ссылки — на чёрном)
  shotCover(views, room = false, w = 960, ar = 0.75, bg = '') {
    const h = Math.round(w * ar), out = [];
    const grab = view => {
      const src = this.renderer.domElement, c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = bg || '#f4f2ee'; g.fillRect(0, 0, w, h);
      const k = Math.max(w / src.width, h / src.height), dw = src.width * k, dh = src.height * k;
      g.imageSmoothingQuality = 'high'; g.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
      out.push({ view, canvas: c });
    };
    if (views.includes('cam')) { const g = this.grid && this.grid.visible; if (g) this.grid.visible = false; this.render(); grab('cam'); if (g) { this.grid.visible = true; this.render(); } }
    const rest = views.filter(v => v !== 'cam'); if (!rest.length) return out;
    const size = new THREE.Vector2(); this.renderer.getSize(size);
    try {
      this._withShotCanvas(w, () => {
        if (bg) this.scene.background = new THREE.Color(bg);
        if (!room) { this.hidden = new Set([...this.hidden, ...this.items.filter(it => it.cat === 'room').map(it => it.part)]); this.applyVisibility(); }
        const box = this.visibleBox(), c = box.getCenter(new THREE.Vector3());
        for (const v of rest) {
          this.fit(this.viewDir(v, ''), box, false);
          for (let n = 0; n < 4; n++) {              // ближе или дальше, чтобы модель заняла 88 % кадра
            let m = 0;
            for (let i = 0; i < 8; i++) {
              const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.camera);
              m = Math.max(m, Math.abs(p.x), Math.abs(p.y));
            }
            if (!(m > 0.05 && m < 20)) break;
            this.camera.position.sub(c).multiplyScalar(m / 0.88).add(c); this.camera.lookAt(c); this.camera.updateMatrixWorld();
          }
          this.render(); grab(v);
        }
      }, ar);
    } finally { if (this.studio) { this.studio.size(size.x, size.y); this.render(); } }
    return out;
  }
  // По одному снимку на блок: вид спереди, фасады спрятаны (видно внутренности),
  // + позиции деталей (Обозн.) спроецированы в проценты от кадра.
  shotBlocks(blocks, size = 1500) {
    const doorParts = new Set();
    for (const m of this.movers || []) if (m.type === 'door') for (const it of m.items) doorParts.add(it.part);
    return this._withShotCanvas(size, () => blocks.map(b => {
      this.hidden = new Set(doorParts); this.block = b; this.applyVisibility();
      const box = new THREE.Box3();
      for (const it of this.items) if (it.part.block === b && !it.part.buy && it.obj.visible) box.expandByObject(it.obj);
      if (box.isEmpty()) return { block: b, empty: true };
      // Снимаем шкаф с той стороны, куда смотрят его фасады (угловой/торцевой шкаф — сбоку, а не в торец).
      const its = this.items.filter(it => it.part.block === b && !it.part.buy && it.box);
      const fr = this._blockFront(its, this.facadeSet(), box);
      const view = fr.axis === 'z' ? (fr.sign > 0 ? 'front' : 'back') : (fr.sign > 0 ? 'right' : 'left');
      this.fit(view, box, false); this.render();
      const url = this.renderer.domElement.toDataURL('image/png');
      const marks = [];
      for (const it of this.items) {
        const p = it.part;
        if (p.block !== b || p.buy || this.hidden.has(p)) continue;
        const v = it.center.clone().project(this.camera);
        if (v.z > 1 || v.z < -1) continue;
        marks.push({ n: p.n, x: (v.x + 1) / 2 * 100, y: (1 - (v.y + 1) / 2) * 100 });
      }
      const s = box.getSize(new THREE.Vector3());
      return { block: b, url, marks, w: fr.axis === 'z' ? s.x : s.z, h: s.y, d: fr.axis === 'z' ? s.z : s.x };
    }), 0.72);
  }
  // Направление взгляда относительно фасадов блока: 3/4 справа и слева, спереди, сзади, с боков, сверху.
  // 'cam' — так, как сейчас повёрнута модель на вкладке 3D.
  viewDir(view, block, cam) {
    if (view === 'cam' && cam) return cam;
    if (Array.isArray(view) && view.length === 3) return view;   // свой ракурс листа («Повернуть в модели»)
    let f = [0, 0, 1];
    const its = this.items.filter(it => !it.part.buy && it.box && it.cat !== 'room' && (!block || it.part.block === block));
    if (block && its.length) {
      const B = new THREE.Box3(); its.forEach(it => B.union(it.box));
      const fr = this._blockFront(its, this.facadeSet(), B);
      f = fr.axis === 'z' ? [0, 0, fr.sign] : [fr.sign, 0, 0];
    }
    const r = [f[2], 0, -f[0]], mix = (kr, ky, kf) => [r[0] * kr + f[0] * kf, ky, r[2] * kr + f[2] * kf];
    return ({ isoL: mix(-0.55, 0.45, 1), front: mix(0, 0, 1), back: mix(0, 0, -1), right: mix(1, 0, 0), left: mix(-1, 0, 0), top: mix(0, 1, 0.0001), topR: mix(0.6, 1.15, 0.95), topL: mix(-0.6, 1.15, 0.95) })[view] || mix(0.55, 0.45, 1);
  }

  // Сборочный чертёж: вид на белом (без подиума и стен). По умолчанию детали блока полупрозрачные с контурами — видно всё.
  // block '' — вся модель, точки выносок — центры блоков; иначе — центры деталей блока (n — номер детали).
  // opts: view(block) — вид, mode 'xray'|'color'|'line', noFac — без фасадов, hw — показать фурнитуру и крепёж.
  // fmarks — все экземпляры фурнитуры блока: {key: имя, x, y}.
  // opts.groups — Map(ключ → { parts: Set, units: [], drawer }): лист не всего блока, а его части
  // (ящик отдельно, шкаф без ящиков). Ключ передаётся в blocks вместо имени блока.
  shotIso(blocks, size = 1400, ratio = 0.95, opts = {}) {
    const cam = this.camera.position.clone().sub(this.controls.target).normalize().toArray();
    const skip = this.docSkip || new Set();                  // детали, которых по свойствам Базиса нет в документации
    const units = hwPlaced(this.docModel || this.model), hw = opts.hw !== false, mode0 = opts.mode || 'xray';
    const fmk = opts.open || opts.tip ? this.facadeMarks() : [];
    const legOwner = new Map(units.flatMap(u => [...(u.hf || []), ...(u.kind === 'furn' ? [u.fi] : [])].map(i => [i, u.block])));
    const ownBlocks = new Set((this.model.own || []).map(p => p.block));
    const keep = { hf: this.hideFacades, sf: this.showFurn, dark: this.dark, real: this.realistic, bs: this.buildState };
    const fm = this.fast;
    const glow = this.glow, pod = this.podium && this.podium.g, podV = pod && pod.visible, gr = this.grid && this.grid.visible;
    const one = b => {
      const room = new Set(this.items.filter(it => it.cat === 'room' || skip.has(it.part)).map(it => it.part));
      const grp = opts.groups && opts.groups.get(b);
      const mine = (opts.units && opts.units(b)) || (grp ? grp.units : units.filter(u => !b || u.block === b));
      const furnIds = new Set(mine.flatMap(u => [...(u.kind === 'furn' ? [u.fi] : []), ...(u.hf || [])])), fastIds = new Set(mine.flatMap(u => [...(u.kind === 'fast' ? [u.fi] : []), ...(u.fsi != null ? [u.fsi] : []), ...(u.hs || [])]));
      const vw = opts.view && opts.view(b), mode = mode0 === 'xray' && !opts.sec && (vw === 'topR' || vw === 'topL') ? 'xline' : mode0;   // «3/4 сверху» прозрачным — белые панели с тонкими чёрными линиями
      const bw = mode === 'xline', m0 = b || bw || opts.sec || mode === 'half' ? mode : mode === 'line' ? 'line' : 'color', m = bw ? 'xray' : m0;   // xline — как «Прозрачный», но белым с чёрными линиями
      if (grp) for (const it of this.items) if (!it.part.buy && !grp.parts.has(it.part)) room.add(it.part);
      this.hidden = room; this.block = grp ? '' : b; this.dark = false; this.realistic = false; this.glow = false; this.buildState = null;
      this.hideFacades = !!opts.noFac; this.showFurn = hw;
      if (pod) pod.visible = false; if (this.grid) this.grid.visible = false;
      this.xray = m === 'xray'; this.colorMode = m === 'xray' || m === 'half' ? m : 'color';
      this.applyVisibility();
      for (const it of this.items) if (it.glowBar) it.glowBar.visible = false;   // без светящихся LED-полос
      this.scene.background = opts.clear ? null : new THREE.Color(0xffffff);   // clear — картинка без фона (вкладка «Чертёж»)
      const ownOf = () => this.items.filter(it => !it.part.buy && !room.has(it.part) && it.obj.visible && it.box);
      let own = ownOf();
      if (!own.length && this.hideFacades) { this.hideFacades = false; this.applyVisibility(); own = ownOf(); }   // блок из одних фасадов — показываем их
      const box = new THREE.Box3(); own.forEach(it => box.union(it.box));
      if (box.isEmpty()) return { block: b, empty: true };
      const cutS = opts.sec ? cleanSec(opts.sec(b)) : null, cutB = cutS && anyOn(cutS) ? box.clone() : null;   // сечение листа
      // Ноги и опоры — на чертеже всегда: под изделием в его плане. Остальная фурнитура — если включена.
      const legRe = /нож|опор|подпят|колес|колёс/i, hot = bw ? 0x8a8f96 : 0xe8731a;
      for (const it of this.items) {
        if (!it.part.buy || !it.box || it.box.isEmpty()) continue;
        if (it.cat === 'room' || skip.has(it.part)) { it.obj.visible = false; continue; }   // стены, пол, потолок — на чертеже не нужны
        const id = it.part.fi ?? it.part, mineIt = hw && furnIds.has(id);
        const c = it.box.getCenter(new THREE.Vector3());
        // Опора — только своего блока (по выгрузке Базиса). Если блок опоры не определён —
        // по месту: центр опоры строго под этим блоком, без захода на соседний.
        const owner = legOwner.get(id), known = owner && ownBlocks.has(owner);
        const ob = grp && !grp.drawer ? grp.block : b;
        const leg = !(grp && (grp.drawer || grp.sub)) && legRe.test((it.part.name || '') + ' ' + (it.part.path || '')) && (!b || (known ? owner === ob
          // и доходит до низа блока сверху: под навесным шкафом ножки нижнего не рисуем
          : it.box.min.y <= box.min.y + 30 && it.box.max.y >= box.min.y - 40 && c.x >= box.min.x && c.x <= box.max.x && c.z >= box.min.z && c.z <= box.max.z));
        it.obj.visible = mineIt || leg;
        if (!it.obj.visible) continue;
        if (leg) box.union(it.box);
        if (m === 'xray') {                       // фурнитура в прозрачном корпусе — сплошная, другим цветом
          const mt = it.mesh.material; mt.color.set(hot); mt.opacity = 1; mt.depthWrite = true;
          it.lines.material.color.set(bw ? 0x222222 : 0x8a3c00); it.lines.material.opacity = 0.5; it.lines.material.depthTest = true;
        }
      }
      if (m === 'line') for (const it of this.items) {   // чертёжный вид: белые детали, чёрные линии, невидимое скрыто
        const mt = it.mesh.material; if (mt.map) { mt.map = null; mt.needsUpdate = true; }
        mt.color.set(it.part.buy ? 0x000000 : 0xffffff); mt.opacity = 1; mt.depthWrite = true;
        mt.emissive.set(it.part.buy ? 0xf0a060 : 0xffffff); mt.emissiveIntensity = 1;
        it.lines.visible = true; it.lines.material.color.set(0x111111); it.lines.material.opacity = 0.95; it.lines.material.depthTest = true;
      }
      if (bw) for (const it of this.items) {              // чёрно-белый прозрачный
        const z = it.part.buy && it.box ? it.box.getSize(new THREE.Vector3()).toArray().sort((p, q) => q - p) : null;
        if (z && z[1] < 200) continue;                    // мелкая фурнитура — серая, крупные покупные изделия — прозрачные
        const mt = it.mesh.material; if (mt.map) { mt.map = null; mt.needsUpdate = true; }
        mt.color.set(0xffffff); mt.emissive.set(0xffffff); mt.emissiveIntensity = 1; mt.opacity = 0.05; mt.depthWrite = false; mt.transparent = true;
        it.lines.visible = true; it.lines.material.color.set(0x111111); it.lines.material.opacity = 0.75;
      }
      if (opts.lineColor) for (const it of this.items) {   // свой цвет контуров деталей (настройка «Вид чертежей»)
        if (it.part.buy || !it.lines) continue;
        it.lines.material.color.set(opts.lineColor); it.lines.material.opacity = Math.max(it.lines.material.opacity, 0.9);
      }
      this.furnBoxes.visible = hw;
      for (const g of this.furnBoxes.children) g.visible = furnIds.has(g.userData.fi);
      if (fm) {
        this._shotFast = hw;
        fm.shot(fastIds, m === 'color' || m === 'half' ? null : hot);
      }
      if (opts.hl) for (const it of this.items) {          // миниатюра изделия: нужный блок — цветом
        if (it.part.buy || !opts.hl(it.part)) continue;
        const mt = it.mesh.material; mt.color.set(0xff8a1e); mt.emissive.set(0xff8a1e); mt.emissiveIntensity = 0.55; mt.opacity = 1; mt.depthWrite = true; it.lines.material.color.set(0x7a3500);
      }
      if (opts.explode) this._explodeShot(opts.explode, own, !b && opts.blockOf);
      if (!grp || (!grp.drawer && !grp.sub)) box.min.y = this._legFloor(box, b || undefined);   // высота — от пола, с ножками
      // Кадр — с фурнитурой листа (опоры, петли сбоку): иначе она и её выноски уходят за рамку. Очень далёкую не считаем — деталь стала бы мелкой
      const vbox = opts.explode ? this._xp.box.clone() : box.clone();
      if (opts.fitHw && b && !opts.explode) {
        const lim = box.getSize(new THREE.Vector3()).length() * 0.6, far = box.clone().expandByScalar(lim), P3 = new THREE.Vector3();
        for (const it of this.items) if (it.part.buy && it.obj.visible && it.box && !it.box.isEmpty() && far.containsBox(it.box)) vbox.union(it.box);
        if (hw) for (const u of mine) if (far.containsPoint(P3.set(...u.p))) vbox.expandByPoint(P3);
      }
      let dir = this.viewDir((opts.view && opts.view(b)) || 'iso', grp ? grp.block : b, cam);
      if (cutB) {                                         // срез — лицом к зрителю
        this.section.set(cutS, 'all', cutB, { white: m === 'line' });
        const L = Math.hypot(...dir) || 1; dir = dir.map((x, i) => { const o = cutS[AXES[i]]; return o.on ? o.f * Math.max(Math.abs(x / L), i === 1 ? 0.4 : 0.55) : x / L; });
      }
      const fbox = cutB && opts.fitCut ? vbox.clone() : vbox;                                       // на листе — кадр по оставшейся части
      if (fbox !== vbox) for (const a of AXES) if (cutS[a].on) { const at = cutB.min[a] + (cutB.max[a] - cutB.min[a]) * cutS[a].t; if (cutS[a].f > 0) fbox.max[a] = Math.max(fbox.min[a] + 1, at); else fbox.min[a] = Math.min(fbox.max[a] - 1, at); }
      this.fit(dir, fbox, false); if (opts.tight) this._tightFit(fbox, opts.tight); this.render();
      const url = this.renderer.domElement.toDataURL('image/png');
      const vec = opts.vec ? this._vecEdges(m === 'xray' || m === 'half', opts.vec === 3) : null;   // линии деталей вектором — для выгрузки листа в DXF
      const pr = v => { const q = v.clone().project(this.camera); return { x: (q.x + 1) / 2 * 100, y: (1 - (q.y + 1) / 2) * 100 }; };
      let cutI = null;
      if (cutB) {
        const c = cutB.getCenter(new THREE.Vector3()), axes = {}, size = {};
        for (const a of AXES) { const p = c.clone(), q = c.clone(); p[a] = cutB.min[a]; q[a] = cutB.max[a]; const A = pr(p), E = pr(q); axes[a] = [E.x - A.x, (E.y - A.y) * ratio]; size[a] = cutB.max[a] - cutB.min[a]; }
        cutI = { axes, size, flat: Object.fromEntries(AXES.filter(a => cutS[a].on).map(a => [a, this.section.flat(a)])) };
        this.section.set(null);
      }
      const marks = [];
      if (b) for (const it of opts.explode ? own.filter(x => !this._xp.tiny.has(x)) : own) marks.push({ n: it.part.n, ...pr(it.box.getCenter(new THREE.Vector3())) });
      else {
        const bx = new Map();
        for (const it of own) { const k = opts.blockOf ? opts.blockOf(it.part) : it.part.block || '—'; if (!bx.has(k)) bx.set(k, new THREE.Box3()); bx.get(k).union(it.box); }
        for (const [k, bb] of bx) marks.push({ block: k, ...pr(bb.getCenter(new THREE.Vector3())) });
      }
      const fmarks = opts.explode ? (b && hw ? mine.flatMap(u => { const o = this._xp.fi.get(u.fi) || (u.hf || []).map(i => this._xp.fi.get(i)).find(Boolean); return o ? [{ key: u.name, ...pr(new THREE.Vector3(...u.p).add(o)) }] : []; }) : []) : b && hw ? mine.map(u => ({ key: u.name, ...pr(new THREE.Vector3(...u.p)) })) : [];
      const s = box.getSize(new THREE.Vector3()), xy = v => { const q = pr(v); return [q.x, q.y * ratio]; };
      // знаки открывания и «От нажатия»: только фасады, повёрнутые к зрителю
      const ops = [], shown = new Set(own), Q = new THREE.Vector3();
      for (const k of fmk) {
        if (!(shown.has(k.it) || (k.it.part.buy && k.it.obj.visible))) continue;
        const f = k.f, at = (u, v, d) => xy(Q.set(0, 0, 0).addScaledVector(f.u, u).addScaledVector(f.v, v).addScaledVector(f.n, f.n1 + d));
        const mid = new THREE.Vector3().addScaledVector(f.u, (f.u0 + f.u1) / 2).addScaledVector(f.v, (f.v0 + f.v1) / 2).addScaledVector(f.n, f.n1);
        if (this.camera.position.clone().sub(mid).normalize().dot(f.n) < 0.15) continue;
        const c = xy(mid), a = at(f.u0, f.v0, 0), e = at(f.u1, f.v1, 0);
        ops.push({ key: k.key, type: k.type, ...(k.type && opts.open ? this.openLines(k, at) : { l: [] }), tip: !!(opts.tip && k.tip), c, w: Math.abs(e[0] - a[0]), h: Math.abs(e[1] - a[1]) });
      }
      // габариты на виде: по каждой оси — ребро коробки на контуре (снизу и слева)
      const dims = [];
      if (opts.dims) {
        const C = xy(box.getCenter(new THREE.Vector3())), ax = ['x', 'y', 'z'];
        ax.forEach((k, i) => {
          const [p, q] = ax.filter(a => a !== k); let best = null;
          for (const a of ['min', 'max']) for (const c of ['min', 'max']) {
            const v = new THREE.Vector3(); v[p] = box[a][p]; v[q] = box[c][q];
            v[k] = box.min[k]; const A = xy(v); v[k] = box.max[k]; const E = xy(v), mx = (A[0] + E[0]) / 2, my = (A[1] + E[1]) / 2, w = i === 1 || Math.abs(E[0] - A[0]) < Math.abs(E[1] - A[1]) * 0.1 ? -mx : my;
            if (!best || w > best.w + 1e-6) best = { w, a: A, b: E, m: [mx, my] };
          }
          const L = Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1]); if (L < 4) return;
          let o = [-(best.b[1] - best.a[1]) / L, (best.b[0] - best.a[0]) / L]; if (o[0] * (best.m[0] - C[0]) + o[1] * (best.m[1] - C[1]) < 0) o = [-o[0], -o[1]];
          dims.push({ a: best.a, b: best.b, o, t: rmm([s.x, s.y, s.z][i]) });
        });
      }
      return { block: b, url, marks, fmarks, size: [s.x, s.y, s.z], ratio, vec, ops, dims, cut: cutI, ext: this._extOf(vbox), hull: this._hullOf(this.items.filter(it => it.obj.visible && it.box && !it.box.isEmpty()).map(it => it.box).concat(this.furnBoxes.visible ? this.furnBoxes.children.filter(g => g.visible).map(g => new THREE.Box3().setFromObject(g)) : []), ratio) };
    };
    const one1 = b => { try { return one(b); } finally { this._explodeBack(); } };
    return this._withShotCanvas(size, () => {
      try { return blocks.map(one1); } finally {
        this.hideFacades = keep.hf; this.showFurn = keep.sf; this.dark = keep.dark; this.realistic = keep.real; this.buildState = keep.bs; this.glow = glow;
        if (pod) pod.visible = podV; if (this.grid) this.grid.visible = gr;
        for (const g of this.furnBoxes.children) g.visible = true;
        if (fm) { this._shotFast = null; fm.shot(null, null); fm.dirty = true; }
      }
    }, ratio);
  }
  // Взрыв-схема для снимка: детали расходятся с просветом gap (js/explode.js), вся модель — целыми блоками.
  // Заметная фурнитура едет с ближайшей деталью, мелкий крепёж не рисуется — он в таблице.
  _explodeShot(gap, own, blockOf) {
    const G = new Map(), V3 = (a) => new THREE.Vector3(...a), all = new THREE.Box3(), xp = this._xp = { keep: [], fi: new Map(), box: all };
    const tiny = new Set(), z0 = new THREE.Vector3();    // мелочь, выгруженная деталями (крючки, заглушки), — едет с соседней деталью и без выноски
    if (!blockOf) { for (const it of own) { it.box.getSize(z0); if (Math.max(z0.x, z0.y, z0.z) < 60) tiny.add(it); } if (tiny.size === own.length) tiny.clear(); }
    xp.tiny = tiny;
    for (const it of own) { if (tiny.has(it)) continue; const k = blockOf ? blockOf(it.part) : it; if (!G.has(k)) G.set(k, { l: [], b: new THREE.Box3() }); const g = G.get(k); g.l.push(it); g.b.union(it.box); }
    const gs = [...G.values()], offs = explodeOffsets(gs.map(g => [...g.b.min.toArray(), ...g.b.max.toArray()]), gap), near = [];
    const put = (it, o) => { xp.keep.push([it, it.box, it.bOff]); it.box = it.box.clone().translate(o); it.bOff = o; this.placeItem(it); it.obj.updateMatrixWorld(true); all.union(it.box); };
    gs.forEach((g, i) => { const o = V3(offs[i]); for (const it of g.l) near.push([it.box, o]); for (const it of g.l) put(it, o); });
    const s = new THREE.Vector3(), c = new THREE.Vector3();
    for (const it of this.items) {
      if (!(it.part.buy || tiny.has(it)) || !it.obj.visible || !it.box || it.box.isEmpty()) continue;
      it.box.getSize(s); if (it.part.buy && Math.max(s.x, s.y, s.z) < 40) { it.obj.visible = false; continue; }
      it.box.getCenter(c); let o = null, d = Infinity; for (const [b, q] of near) { const e = b.distanceToPoint(c); if (e < d) { d = e; o = q; } }
      if (!o) continue; if (it.part.fi != null) xp.fi.set(it.part.fi, o); put(it, o);
    }
    if (!blockOf) { const fs = this.facadeSet(); if (own.some(it => !fs.has(it) && !fs.has(it.part) && !tiny.has(it))) for (const it of own) if (fs.has(it) || fs.has(it.part)) { const mt = it.mesh.material; mt.transparent = true; mt.opacity = 0.12; mt.depthWrite = false; } }
    this.furnBoxes.visible = false; if (this.fast) this.fast.shot(new Set(), null);
  }
  _explodeBack() {
    if (!this._xp) return;
    for (const [it, b, o] of this._xp.keep.reverse()) { it.box = b; it.bOff = o; this.placeItem(it); it.obj.updateMatrixWorld(true); } this._xp = null;
  }

  // Контурные линии видимых деталей текущего кадра — отрезками в долях кадра (0…100 по x и y).
  // all — все линии (как в «Прозрачном»); иначе только видимые: кадр рисуется ещё раз, каждая деталь
  // своим цветом-номером, и точка линии видна, если рядом на кадре — пиксели её же детали.
  // own — допуск по глубине (доли кадра): прятать и те рёбра детали, что закрыты ею самой (вкладка «Чертёж»).
  _vecEdges(all, d3, own = 0, tag = null) {   // d3 — к отрезку на экране ещё точки ребра в модели, их глубина и концы всего ребра (для размеров на листах)
    const r = this.renderer, sz = r.getDrawingBufferSize(new THREE.Vector2()), W = sz.x, H = sz.y;
    const items = this.items.filter(it => it.obj.visible && it.mesh && it.lines);
    this.scene.updateMatrixWorld(true);
    let ids = null, deep = null;
    if (!all) {
      const rt = new THREE.WebGLRenderTarget(W, H), keep = items.map(it => [it, it.mesh.material, it.lines.visible]);
      const vs = '#include <clipping_planes_pars_vertex>\nvoid main() { vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}';
      const fs = 'uniform vec3 c; uniform float z;\n#include <clipping_planes_pars_fragment>\nvoid main() {\n#include <clipping_planes_fragment>\nif (z > 0.5) { float q = floor(gl_FragCoord.z * 1048575.0); gl_FragColor = vec4(mod(q, 256.0) / 255.0, mod(floor(q / 256.0), 256.0) / 255.0, floor(q / 65536.0) / 255.0, 1.0); } else gl_FragColor = vec4(c, 1.0); }';
      const hide = [this.furnBoxes, this.fastMesh, this.section.g, ...items.flatMap(it => it.clads || [])].filter(Boolean).map(o => [o, o.visible]);
      try {
        items.forEach((it, i) => {
          const id = i + 1;
          it.mesh.material = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Vector3((id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255) }, z: { value: 0 } },
            vertexShader: vs, fragmentShader: fs, side: THREE.DoubleSide, ...(this.section.sec ? { clipping: true, clippingPlanes: this.section.of(it).clip } : {}) });
          it.lines.visible = false;
        });
        for (const [o] of hide) o.visible = false;
        const bg = this.scene.background; this.scene.background = new THREE.Color(0, 0, 0);
        r.setRenderTarget(rt); r.render(this.scene, this.camera);
        ids = new Uint8Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, ids);
        if (own) { for (const it of items) it.mesh.material.uniforms.z.value = 1; r.render(this.scene, this.camera); deep = new Uint8Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, deep); }
        r.setRenderTarget(null); this.scene.background = bg;
      } finally {
        for (const [it, mt, lv] of keep) { if (it.mesh.material !== mt) it.mesh.material.dispose(); it.mesh.material = mt; it.lines.visible = lv; }
        for (const [o, v] of hide) o.visible = v;
        rt.dispose();
      }
      if (tag) tag.vis = visibleSpots(ids, W, H, items);   // где на кадре видна каждая деталь — для выносок
    }
    const idAt = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return 0; const k = ((H - 1 - y) * W + x) * 4; return ids[k] | (ids[k + 1] << 8) | (ids[k + 2] << 16); };
    const seen = (id, px, py, z) => { const x = Math.round(px), y = Math.round(py);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (idAt(x + dx, y + dy) === id && (!own || zAt(x + dx, y + dy) >= z - own)) return true; return false; };
    const zAt = (x, y) => { const k = ((H - 1 - y) * W + x) * 4; return (deep[k] | (deep[k + 1] << 8) | (deep[k + 2] << 16)) / 1048575; };
    const out = [], a = new THREE.Vector3(), b = new THREE.Vector3();
    const toPx = v => [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H];
    if (this.section.sec) for (const it of items) { const c = this.section.caps.get(it); if (c && c.g.visible) for (const o of c.l) {   // контуры и штриховка среза
      const p = o.geometry.attributes.position; for (let k = 0; k + 1 < p.count; k += 2) { a.fromBufferAttribute(p, k); b.fromBufferAttribute(p, k + 1); if (o.material.clippingPlanes.some(q => q.distanceToPoint(a) < 0 || q.distanceToPoint(b) < 0)) continue; a.project(this.camera); b.project(this.camera); const [x1, y1] = toPx(a), [x2, y2] = toPx(b); out.push([x1 / W * 100, y1 / H * 100, x2 / W * 100, y2 / H * 100]); } } }
    items.forEach((it, i) => {
      if (!it.lines.visible && !all) return;
      const pos = it.lines.geometry.attributes.position, mw = it.lines.matrixWorld, id = i + 1;
      for (let k = 0; k + 1 < pos.count; k += 2) {
        a.fromBufferAttribute(pos, k).applyMatrix4(mw); b.fromBufferAttribute(pos, k + 1).applyMatrix4(mw);
        if (this.section.sec) { let gone = false; for (const q of this.section.of(it)) { const da = q.plane.distanceToPoint(a), db = q.plane.distanceToPoint(b); if (da < 0 && db < 0) { gone = true; break; } if (da < 0) a.lerp(b, da / (da - db)); else if (db < 0) b.lerp(a, db / (db - da)); } if (gone) continue; }
        const D3 = d3 ? [a, b].flatMap(v => [v.x, v.y, v.z, -v.clone().applyMatrix4(this.camera.matrixWorldInverse).z]) : null;
        a.project(this.camera); b.project(this.camera);
        if (Math.abs(a.z) > 1 || Math.abs(b.z) > 1) continue;
        const [x1, y1] = toPx(a), [x2, y2] = toPx(b);
        if (D3) D3.push(x1 / W * 100, y1 / H * 100, x2 / W * 100, y2 / H * 100);
        if (all) { out.push([x1 / W * 100, y1 / H * 100, x2 / W * 100, y2 / H * 100, ...(D3 || [])]); continue; }
        const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 3));
        let run = null;
        for (let j = 0; j <= n; j++) {
          const t = j / n, px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t, v = seen(id, px, py, own ? (a.z + (b.z - a.z) * t + 1) / 2 : 0);
          if (v && !run) run = [px, py];
          if ((!v || j === n) && run) { const ex = v ? px : x1 + (x2 - x1) * (j - 1) / n, ey = v ? py : y1 + (y2 - y1) * (j - 1) / n;
            if (Math.hypot(ex - run[0], ey - run[1]) > 1) { const q = [run[0] / W * 100, run[1] / H * 100, ex / W * 100, ey / H * 100, ...(D3 || [])]; if (tag) q.it = it; out.push(q); } run = null; }
        }
      }
    });
    return out;
  }
  // Скриншот ТЕКУЩЕГО вида в высоком разрешении (только модель, без интерфейса).
  // Куб навигации, легенда и панели — отдельные слои и в снимок не попадают.
  shot4K(maxW = 3840) {
    const r = this.renderer, cam = this.camera;
    const old = new THREE.Vector2(); r.getSize(old);
    const vw = this.el.clientWidth || old.x || 1600, vh = this.el.clientHeight || old.y || 1000;
    const ar = vw / vh;
    const W = Math.round(ar >= 1 ? maxW : maxW * ar), H = Math.round(ar >= 1 ? maxW / ar : maxW);
    const savedAspect = cam.aspect, savedPR = r.getPixelRatio();
    r.setPixelRatio(1);
    r.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
    if (this.studio) this.studio.size(W, H);
    this._applyBg(true);
    this.render();
    let url;
    try { url = r.domElement.toDataURL('image/png'); } finally {
      this._applyBg();
      r.setSize(old.x, old.y, false); r.setPixelRatio(savedPR);
      if (this.studio) this.studio.size(old.x, old.y);
      cam.aspect = savedAspect; cam.updateProjectionMatrix();
      this.render();
    }
    return url;
  }

  // Снимок части вида: a — { x, y, w, h } в долях окна (null — весь вид), long — длинная сторона картинки, px.
  // Область рисуется сразу в нужном размере, а не вырезается из готовой картинки.
  shotArea(a, long = 3840, { clear = false, type = 'image/png' } = {}) {
    const r = this.renderer, cam = this.camera, old = new THREE.Vector2(); r.getSize(old);
    const vw = this.el.clientWidth || old.x, vh = this.el.clientHeight || old.y, c = a || { x: 0, y: 0, w: 1, h: 1 }, ar = vw * c.w / (vh * c.h);
    const top = Math.min(long, r.capabilities.maxTextureSize, r.getContext().getParameter(r.getContext().MAX_RENDERBUFFER_SIZE));
    const W = Math.max(1, Math.round(ar >= 1 ? top : top * ar)), H = Math.max(1, Math.round(ar >= 1 ? top / ar : top)), FW = W / c.w, FH = H / c.h;
    const pr = r.getPixelRatio(), asp = cam.aspect, bg = this.scene.background, vo = cam.view && cam.view.enabled ? { ...cam.view } : null;
    let url;
    try {
      r.setPixelRatio(1); r.setSize(W, H, false); if (!cam.isOrthographicCamera) cam.aspect = vw / vh;
      cam.setViewOffset(FW, FH, FW * c.x, FH * c.y, W, H);
      if (this.studio) this.studio.size(W, H);
      this._applyBg(true); if (clear) this.scene.background = null;
      this.render(); url = r.domElement.toDataURL(type, 0.94);
    } finally {
      if (vo) cam.setViewOffset(vo.fullWidth, vo.fullHeight, vo.offsetX, vo.offsetY, vo.width, vo.height); else cam.clearViewOffset();
      this._applyBg(); this.scene.background = bg;
      r.setSize(old.x, old.y, false); r.setPixelRatio(pr); if (this.studio) this.studio.size(old.x, old.y);
      cam.aspect = asp; cam.updateProjectionMatrix(); this.render();
    }
    return { url, w: W, h: H };
  }

  // Общая обвязка: временно переключает буфер рендера на нужный размер и восстанавливает состояние.
  // Границы коробки в кадре: [x0, y0, x1, y1] в −1…1 (y вверх).
  _extOf(box) {
    const e = [Infinity, Infinity, -Infinity, -Infinity], v = new THREE.Vector3(); this.camera.updateMatrixWorld();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.camera);
      e[0] = Math.min(e[0], v.x); e[1] = Math.min(e[1], v.y); e[2] = Math.max(e[2], v.x); e[3] = Math.max(e[3], v.y);
    }
    return e;
  }
  // Силуэт изделия на снимке: выпуклый контур всех коробок, точки [x, y] в единицах вида (ширина 100) — вокруг него стоят выноски.
  _hullOf(boxes, ratio) {
    const pts = [], v = new THREE.Vector3(); this.camera.updateMatrixWorld();
    for (const b of boxes) for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(this.camera);
      if (Math.abs(v.z) <= 1) pts.push([Math.max(0, Math.min(100, (v.x + 1) * 50)), Math.max(0, Math.min(100, (1 - v.y) * 50)) * ratio]);   // за рамкой — по рамке
    }
    return convexHull(pts);
  }
  // Камера ближе и точно по центру: коробка занимает fill[0] ширины и fill[1] высоты кадра (что наступит раньше).
  _tightFit(box, fill) {
    const cam = this.camera, tg = this.controls.target, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
    const tv = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), th = tv * cam.aspect;
    for (let k = 0; k < 6; k++) {
      const e = this._extOf(box); if (!e.every(Number.isFinite)) return;
      cam.matrixWorld.extractBasis(X, Y, Z);
      const d = cam.position.distanceTo(tg), mv = X.multiplyScalar((e[0] + e[2]) / 2 * d * th).add(Y.multiplyScalar((e[1] + e[3]) / 2 * d * tv));
      cam.position.add(mv); tg.add(mv);
      const q = Math.max(0.4, Math.min(2.5, Math.max((e[2] - e[0]) / 2 / fill[0], (e[3] - e[1]) / 2 / fill[1])));
      cam.position.sub(tg).multiplyScalar(q).add(tg);
    }
    const d = cam.position.distanceTo(tg); cam.near = Math.min(cam.near, d / 100); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  _withShotCanvas(size, fn, ratio = 0.66) {
    this.endIntro();
    const r = this.renderer, cam = this.camera;
    const old = new THREE.Vector2(); r.getSize(old);
    const save = { aspect: cam.aspect, block: this.block, hidden: new Set(this.hidden), dims: this.dims, explode: this.explode, pos: cam.position.clone(), tgt: this.controls.target.clone(), near: cam.near, far: cam.far, xray: this.xray, colorMode: this.colorMode, autoRoom: this.autoRoom };
    if (this.dims) this.setDims(false);
    const namesG = this.nameGroup; this._shooting = true; if (namesG) namesG.visible = false; if (this.facGroup) this.facGroup.visible = false;
    const cut0 = this.section && this.section.state; if (cut0) this.section.set(null);   // разрез с экрана в снимки чертежа не попадает
    this.autoRoom = false;                                   // в снимках для PDF помещение не прячем автоматически
    this.xray = false; this.colorMode = 'color';            // снимки для PDF — всегда в обычном цвете
    if (this.explode) { this.explode = 0; for (const it of this.items) this.placeItem(it); }
    const W = Math.round(size), H = Math.round(size * ratio);
    r.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
    const st = this.studio && this.studio.pause() ? this.studio : null;   // чертежи и документы — в обычном свете
    this._applyBg(true);
    let res;
    try { res = fn(); } finally {
      this._applyBg();
      this.autoRoom = save.autoRoom;
      this.xray = save.xray; this.colorMode = save.colorMode;
      this.hidden = save.hidden; this.block = save.block; this.applyVisibility();
      if (save.explode) { this.explode = save.explode; for (const it of this.items) this.placeItem(it); }
      r.setSize(old.x, old.y, false);
      cam.aspect = save.aspect; cam.near = save.near; cam.far = save.far; cam.updateProjectionMatrix();
      cam.position.copy(save.pos); this.controls.target.copy(save.tgt); this.controls.update();
      if (save.dims) this.setDims(true);
      if (cut0) this.section.put(cut0);
      this._shooting = false; if (st) st.resume(); if (namesG) this._namesVis();
      this.render();
    }
    return res;
  }

  // Пол под тени + сетка, и теневая камера солнца по габаритам модели.
  setupStage() {
    const bb = this.bbox, size = bb.getSize(new THREE.Vector3()), c = this.center;
    const span = Math.max(size.x, size.z, size.y, 100), y0 = bb.min.y - size.y * 0.002;
    const sun = this.sun;
    sun.position.set(c.x + span * 0.6, bb.max.y + span * 0.9, c.z + span * 0.5);
    sun.target.position.copy(c); sun.target.updateMatrixWorld();
    const sc = sun.shadow.camera, r = span * 0.95;
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 1; sc.far = span * 4; sc.updateProjectionMatrix();
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(span * 6, span * 6), new THREE.ShadowMaterial({ opacity: 0.26 }));
    this.ground.rotation.x = -Math.PI / 2; this.ground.position.set(c.x, y0, c.z);
    this.ground.receiveShadow = true; this.ground.visible = false; this.scene.add(this.ground);
    this.grid = makeGrid(Math.hypot(size.x, size.z) * 0.75 + 1100, gridStep());
    this.grid.position.set(c.x, y0 + size.y * 0.0005, c.z); this.grid.visible = false; this.scene.add(this.grid);
    this._gridTheme();
    this._buildPodium(bb, y0);
  }

  // Круглый подиум под изделием (как в шоуруме). В тёмной теме по краю — неоновое кольцо.
  // Если в модели есть помещение (стены/пол) — подиум не нужен.
  _buildPodium(bb, y0) {
    if (this.items.some(it => it.cat === 'room')) return;
    const fb = this.furnitureBox() || bb, sz = fb.getSize(new THREE.Vector3()), c = fb.getCenter(new THREE.Vector3());
    const R = Math.max(sz.x, sz.z) * 0.56 + 60, h = Math.min(Math.max(R * 0.06, 40), 110);
    const g = new THREE.Group(); g.name = 'podium';
    const mat = new THREE.MeshStandardMaterial({ color: 0xf2ede6, roughness: 0.85, metalness: 0 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 1.005, h, 128, 1), mat);
    body.position.y = -h / 2; body.receiveShadow = true; g.add(body);
    const ringMat = new THREE.MeshBasicMaterial({ color: this.neonColor(), toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R + 1, Math.max(R * 0.006, 5), 12, 160), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = -1; g.add(ring);
    const glowMat = new THREE.MeshBasicMaterial({ color: this.neonColor(), transparent: true, opacity: 0.18, depthWrite: false, toneMapped: false });
    const glow = new THREE.Mesh(new THREE.TorusGeometry(R + 2, Math.max(R * 0.02, 14), 12, 160), glowMat);
    glow.rotation.x = Math.PI / 2; glow.position.y = -1; g.add(glow);
    g.position.set(c.x, y0 - 0.5, c.z);
    this.podium = { g, mat, ring, glow, ringMat, glowMat };
    this.scene.add(g);
    this._podiumTheme();
  }
  _podiumTheme() {
    this._gridTheme();
    if (this.viewcube && this.viewcube.setStyle) this.viewcube.setStyle(this.styleColors());
    const P = this.podium; if (!P) return;
    P.g.visible = this.podiumOn;
    P.mat.color.set(this.dark ? 0x0a0a0a : 0xa89b8b);
    P.mat.roughness = this.dark ? 0.6 : 0.85;
    const n = this.neonColor();
    P.ringMat.color.set(n); P.glowMat.color.set(n);
    P.ring.visible = P.glow.visible = this.neonOn();
  }
  // Неон включён в «Оформление»?
  neonOn() { return document.documentElement.dataset.neon === 'on'; }
  // Цвета «стиля пользователя» для куба, компаса и сетки: неон или обычные линии темы.
  styleColors() {
    const neon = this.neonOn();
    return { neon, dark: this.dark, line: neon ? this.neonColor() : (this.dark ? '#d9d6d1' : '#3a342e'),
             text: neon ? this.neonColor() : (this.dark ? '#f2f0ed' : '#2b2724') };
  }
  // Сетка пола — в стиле: неоновая или под цвет темы.
  _gridTheme() {
    const g = this.grid; if (!g) return;
    const st = this.styleColors();
    g.material.color.set(st.neon ? st.line : (this.dark ? 0x6b6762 : 0x9c8f80));
    g.material.opacity = st.neon ? 0.85 : 0.75; g.material.toneMapped = false; g.material.needsUpdate = true;
  }
  setPodium(on) { this.podiumOn = on; this._podiumTheme(); this.render(); }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    if (this.studio) this.studio.size(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.render();
  }
  render() {
    if (this.fastMesh) { this.fastMesh.visible = this._shotFast != null ? this._shotFast : this.colorMode !== 'wire' || !!this.buildState; this.fast.bodies.visible = this._shotFast != null || !!this.buildState || this.showFurn !== false; }
    // п.4 оптимизация: в режиме «Цвет» крепёж издали не видно (он внутри деталей) — не рисуем его.
    // Вблизи, при открытых фасадах/ящиках или скрытых деталях — рисуем. В «Рентгене» не трогаем.
    if (this.fastMesh && this.fastMesh.visible && this._shotFast == null && !this.buildState && !this.xray && this.colorMode !== 'wire' && this.colorMode !== 'half' && this.bbox && !this.bbox.isEmpty()) {
      const S = this.bbox.getSize(_v3a).length(), d = this.camera.position.distanceTo(this.bbox.getCenter(_v3b));
      const open = this.opened || this.explode > 0.01 || this.block || (this.movers || []).some(m => m.k > 0.02) || (this.manual || []).some(m => m.k > 0.02);
      const inside = this.bbox.containsPoint(this.camera.position);
      const far = d > S * 1.4 || (!open && !inside && !(this.hidden && this.hidden.size) && !this.ghost && d > S * 0.75);
      this.fastMesh.visible = !far;
    }
    if (this.fast && this.fast.dirty) this.fast.place();
    if (this.section) this.section.sync();
    if (this.innerGroup) for (const dg of this.innerGroup.children) {      // размеры ящиков едут вместе с ящиком
      const mv = dg.userData && dg.userData.mover; if (!mv) continue;
      dg.position.set(0, 0, 0); if (mv.k > 0 && mv.dir) dg.position.addScaledVector(mv.dir, mv.dist * mv.k);
    }
    if (this.facGroup) { this.facGroup.visible = !this._shooting && !this.buildState; followFacades(this, this.facGroup); }
    faceLabels(this);
    if (this.studio) this.studio.draw(this._moving);
    else this.renderer.render(this.scene, this.camera);
    if (this.nameCalls) this._drawCallouts();
    if (this.posCalls) this.posCalls.tick();
    if (this.section && this.section.onTick && !this._shooting) this.section.onTick();
  }

  // ---------------------------------------------------------------- «Студия» (js/studio.js): живой 3D как на фото
  async setStudio(on) {
    if (this._stBusy) return !!this.studio; this._stBusy = true;
    try {
      if (on && !this.studio) { const { Studio, weakDevice } = await import('./studio.js'); if (!this._dead) await new Studio(this, weakDevice()).start(); }
      else if (!on && this.studio) this.studio.stop();
    } finally { this._stBusy = false; }
    return !!this.studio;
  }
  // Блеск детали: свои настройки (js/finish.js) → вид из Базиса, в «Студии» чуть живее
  _surface(it) {
    const mt = it.mesh.material, L = it.look || (it.look = { r: mt.roughness, m: mt.metalness });
    mt.roughness = L.r; mt.metalness = L.m;
    if (!this.realistic || it.fin || L.m > 0.6 || L.r < 0.3) return;
    if (it.part.buy) mt.roughness = Math.min(L.r, 0.32); else if (it.cat !== 'room') mt.roughness = Math.min(L.r, it.cat === 'mdf' ? 0.42 : 0.6);
  }
  snapshot() { this.render(); return this.renderer.domElement; }

  visibleBox() {
    const b = new THREE.Box3();
    for (const it of this.items) if (it.obj.visible && !it.dim) b.expandByObject(it.obj);
    return b.isEmpty() ? this.bbox.clone() : b;
  }

  // Аксонометрия (параллельная проекция, без искажения перспективы) / перспектива.
  // Камеру не меняем: узкий угол обзора (3°) с дальнего расстояния — на вид это аксонометрия,
  // а вращение, зум, выбор деталей и размеры работают как прежде.
  setProjection(axo) {
    const cam = this.camera, tgt = this.controls.target, newF = axo ? 3 : 40;
    this.axo = !!axo;
    if (Math.abs(cam.fov - newF) < 0.01) return;
    const k = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(newF / 2));
    const off = cam.position.clone().sub(tgt).multiplyScalar(k), d = off.length();
    cam.fov = newF; cam.position.copy(tgt).add(off);
    cam.near = d / 100; cam.far = d * 20; cam.updateProjectionMatrix();
    this.controls.update(); this.render();
  }
  // «Экскурсия»: вид от первого лица с высоты глаз человека заданного роста (мм).
  // Мышь/палец — осмотреться, W/S/A/D или стрелки — идти, колесо — шаг вперёд/назад.
  tour(height) {
    const cam = this.camera, ctl = this.controls;
    if (!height) {
      if (!this._tour) return;
      const t = this._tour; this._tour = null;
      removeEventListener('keydown', t.kd); removeEventListener('keyup', t.ku); removeEventListener('blur', t.bl); this.renderer.domElement.removeEventListener('wheel', t.wh, true);
      const el = this.renderer.domElement; el.removeEventListener('pointermove', t.pm); el.removeEventListener('pointerleave', t.pl); el.removeEventListener('pointerdown', t.pd);
      el.style.cursor = '';
      cancelAnimationFrame(t.raf);
      Object.assign(ctl, t.ctl); cam.fov = t.fov; cam.near = t.near; cam.far = t.far; cam.updateProjectionMatrix();
      cam.position.copy(t.pos); ctl.target.copy(t.tgt); ctl.update(); this.render();
      return;
    }
    const eye = height * 0.93;                          // глаза ниже макушки ≈ на 7%
    const bb = this.bbox, c = bb.getCenter(new THREE.Vector3());
    if (this._tour) {                                    // смена роста на ходу
      this._tour.y = bb.min.y + eye; this._tour.h = height; this._tour.wake(); return;
    }
    const t = this._tour = { h: height, keys: new Set(), pos: cam.position.clone(), tgt: ctl.target.clone(), fov: cam.fov, near: cam.near, far: cam.far,
      ctl: { enableZoom: ctl.enableZoom, enablePan: ctl.enablePan, enableRotate: ctl.enableRotate, rotateSpeed: ctl.rotateSpeed, minDistance: ctl.minDistance, maxDistance: ctl.maxDistance } };
    this.axo = false;
    cam.fov = 65; cam.near = 5; cam.far = Math.max(60000, bb.getSize(new THREE.Vector3()).length() * 10); cam.updateProjectionMatrix();
    const y = bb.min.y + eye, z = bb.max.z + Math.max(1200, (bb.max.y - bb.min.y) * 0.9);
    cam.position.set(c.x, y, z);
    ctl.target.copy(cam.position).add(c.clone().sub(cam.position).setLength(10));   // точка вращения — у самых глаз, взгляд на изделие
    // Взгляд ведёт сама мышь (без нажатия): камера поворачивается за курсором, у края экрана — продолжает поворот.
    Object.assign(ctl, { enableZoom: false, enablePan: false, enableRotate: false, rotateSpeed: -0.35, minDistance: 0, maxDistance: Infinity });
    ctl.update(); this.render();
    // Плавность: клавиши, колесо, мышь и кнопки задают только ЦЕЛЬ (скорость, остаток пути, угол взгляда),
    // а кадр подтягивает к ней камеру по времени — без рывков и одинаково на 60 и 144 Гц.
    const d0 = ctl.target.clone().sub(cam.position);
    t.yaw = t.yawT = Math.atan2(d0.x, d0.z); t.pitch = t.pitchT = 0; t.y = y;
    t.vf = t.vs = 0; t.pf = t.ps = 0;                    // скорость (мм/с) и остаток пути от колеса и кнопок (мм)
    const walk = (fw, side) => {
      t.pf = Math.max(-3000, Math.min(3000, t.pf + fw)); t.ps = Math.max(-3000, Math.min(3000, t.ps + side)); t.wake();
    };
    const look = (yaw, pitch) => { t.yawT += yaw; t.pitchT = Math.max(-1.35, Math.min(1.35, t.pitchT + pitch)); t.wake(); };
    this._walk = walk; this._look = look;
    const el = this.renderer.domElement, SENS = 0.0022;
    t.edge = 0; t.drag = null;
    t.pm = e => {
      const r = el.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
      if (e.pointerType === 'mouse') {
        // у левого/правого края (12%) — плавный поворот, пока курсор там
        t.edge = fx < 0.12 ? (0.12 - fx) / 0.12 : fx > 0.88 ? -(fx - 0.88) / 0.12 : 0; if (t.edge) t.wake();
        if (e.movementX || e.movementY) look(-e.movementX * SENS, -e.movementY * SENS);
      } else if (t.drag) {                               // палец: тянуть — осмотреться
        look(-(e.clientX - t.drag[0]) * SENS * 1.4, -(e.clientY - t.drag[1]) * SENS * 1.4); t.drag = [e.clientX, e.clientY];
      }
    };
    t.pd = e => { if (e.pointerType !== 'mouse') { t.drag = [e.clientX, e.clientY]; const up = () => { t.drag = null; removeEventListener('pointerup', up); }; addEventListener('pointerup', up); } };
    t.pl = () => { t.edge = 0; };
    el.addEventListener('pointermove', t.pm); el.addEventListener('pointerleave', t.pl); el.addEventListener('pointerdown', t.pd);
    el.style.cursor = 'crosshair';
    const K = { KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, -1], ArrowLeft: [0, -1], KeyD: [0, 1], ArrowRight: [0, 1] };
    t.kd = e => { if (K[e.code] && !/INPUT|TEXTAREA|SELECT/.test((e.target.tagName || ''))) { t.keys.add(e.code); t.fast = e.shiftKey; t.wake(); e.preventDefault(); } else if (e.key === 'Shift') t.fast = true; };
    t.ku = e => { t.keys.delete(e.code); if (e.key === 'Shift') t.fast = false; };
    t.bl = () => { t.keys.clear(); t.fast = false; t.edge = 0; };      // окно потеряло фокус — не «уезжать» дальше
    t.wh = e => { e.preventDefault(); e.stopPropagation(); // колесо мыши даёт шаг ≈250 мм, тачпад — много мелких событий
      walk(-Math.max(-250, Math.min(250, e.deltaY * (e.deltaMode ? 80 : 2.5))), 0); };
    addEventListener('keydown', t.kd); addEventListener('keyup', t.ku); addEventListener('blur', t.bl); this.renderer.domElement.addEventListener('wheel', t.wh, { capture: true, passive: false });
    let last = 0;
    const loop = now => {
      const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 1 / 60; last = now;
      let f = 0, s = 0; for (const k of t.keys) { f += K[k][0]; s += K[k][1]; }
      const n = Math.hypot(f, s) || 1, v = t.fast ? 2600 : 1400;       // Shift — быстрее; по диагонали не быстрее, чем прямо
      const kv = 1 - Math.exp(-dt * (f || s ? 7 : 9)), kp = 1 - Math.exp(-dt * 8), kl = 1 - Math.exp(-dt * 16);
      t.vf += (f / n * v - t.vf) * kv; t.vs += (s / n * v - t.vs) * kv;
      if (t.edge) t.yawT += t.edge * 1.6 * dt;
      const a = t.pf * kp, b = t.ps * kp; t.pf -= a; t.ps -= b;
      t.yaw += (t.yawT - t.yaw) * kl; t.pitch += (t.pitchT - t.pitch) * kl;
      const mf = t.vf * dt + a, ms = t.vs * dt + b, sy = Math.sin(t.yaw), cy = Math.cos(t.yaw), dy = t.y - cam.position.y;
      cam.position.x += sy * mf - cy * ms; cam.position.z += cy * mf + sy * ms; cam.position.y += dy * kp;
      const cp = Math.cos(t.pitch);
      ctl.target.set(cam.position.x + sy * cp * 10, cam.position.y + Math.sin(t.pitch) * 10, cam.position.z + cy * cp * 10);
      ctl.update(); this.render();
      const moving = t.keys.size || t.edge || Math.hypot(t.vf, t.vs) > 1 || Math.hypot(t.pf, t.ps) > 0.5
        || Math.abs(t.yawT - t.yaw) + Math.abs(t.pitchT - t.pitch) > 2e-4 || Math.abs(dy) > 0.5;
      if (moving) t.raf = requestAnimationFrame(loop); else { t.raf = 0; last = 0; t.vf = t.vs = t.pf = t.ps = 0; }
    };
    t.wake = () => { if (!t.raf && this._tour === t) t.raf = requestAnimationFrame(loop); };
    t.wake();
  }
  get touring() { return !!this._tour; }
  // Кнопки экскурсии на телефоне: code — клавиша «идти», turn — поворот (1 влево, -1 вправо)
  tourKey(code, turn, on) { const t = this._tour; if (!t) return; if (code) { if (on) t.keys.add(code); else t.keys.delete(code); } else t.edge = on ? turn * 0.75 : 0; t.wake(); }
  // Кнопки навигации: повернуть (left/right/up/down), приблизить/отдалить (in/out), сдвинуть (pl/pr/pu/pd).
  nudge(kind) {
    if (this._tour) {                                    // в экскурсии: вперёд/назад, поворот, шаг вбок
      if (kind === 'up' || kind === 'in') return this._walk(400, 0);
      if (kind === 'down' || kind === 'out') return this._walk(-400, 0);
      if (kind === 'pl') return this._walk(0, -300);
      if (kind === 'pr') return this._walk(0, 300);
      if (kind === 'left' || kind === 'right') {
        this._look((kind === 'left' ? 1 : -1) * Math.PI / 12, 0);
      }
      return;
    }
    const cam = this.camera, tgt = this.controls.target.clone();
    const off = cam.position.clone().sub(tgt);
    const to = { pos: null, tgt };
    if (kind === 'left' || kind === 'right') {
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), (kind === 'left' ? -1 : 1) * Math.PI / 12);
    } else if (kind === 'up' || kind === 'down') {
      const sph = new THREE.Spherical().setFromVector3(off);
      sph.phi = Math.min(Math.PI - 0.05, Math.max(0.05, sph.phi + (kind === 'up' ? -1 : 1) * Math.PI / 14));
      off.setFromSpherical(sph);
    } else if (kind === 'in' || kind === 'out') {
      off.multiplyScalar(kind === 'in' ? 0.8 : 1.25);
    } else {
      // сдвиг на 15% видимой ширины вдоль экранных осей
      const d = off.length() * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.3;
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      const v = kind === 'pl' ? right.multiplyScalar(-d) : kind === 'pr' ? right.multiplyScalar(d) : kind === 'pu' ? up.multiplyScalar(d) : up.multiplyScalar(-d);
      to.tgt = tgt.clone().add(v);
    }
    const p0 = cam.position.clone(), t0 = this.controls.target.clone(), p1 = to.tgt.clone().add(off), t1 = to.tgt;
    const o0 = p0.clone().sub(t0);
    this.tween(260, k => {
      const t = t0.clone().lerp(t1, k);
      // поворот — по дуге (через нормализованное смещение), зум — по длине
      const o = o0.clone().lerp(off, k).setLength(o0.length() + (off.length() - o0.length()) * k);
      this.controls.target.copy(t); cam.position.copy(t).add(o);
      if (k === 1) { const dd = o.length(); cam.near = Math.min(cam.near, dd / 100); cam.far = Math.max(cam.far, dd * 20); cam.updateProjectionMatrix(); }
    }, 'cam', easeInOut);
  }
  // Показать деталь крупно (поиск по номеру).
  focusPart(p) {
    const it = this.items.find(x => x.part === p); if (!it || !it.box || it.box.isEmpty()) return false;
    const b = it.box.clone(), s = b.getSize(new THREE.Vector3());
    b.expandByScalar(Math.max(60, Math.max(s.x, s.y, s.z) * 0.12));
    this.fit('keep', b);
    return true;
  }

  fit(view = 'iso', box, animate = true) {
    if (this._tour) { this.tour(0); if (this.onTourEnd) this.onTourEnd(); }
    box = box || this.visibleBox();
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const r = Math.max(s.length() / 2, 50);
    const vf = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const hf = Math.atan(Math.tan(vf) * this.camera.aspect);
    const dist = r / Math.sin(Math.min(vf, hf)) * 1.02;
    const dirs = {
      front: [0, 0, 1], back: [0, 0, -1],
      side: [1, 0, 0], right: [1, 0, 0], left: [-1, 0, 0],
      top: [0, 1, 0.0001], bottom: [0, -1, 0.0001],
      iso: [0.55, 0.45, 1]
    };
    if (Array.isArray(view)) dirs.custom = view;
    // 'keep' — смотреть с той же стороны, что и сейчас (поиск детали).
    const d = view === 'keep' ? this.camera.position.clone().sub(this.controls.target).normalize()
      : new THREE.Vector3(...(dirs.custom || dirs[view] || dirs.iso)).normalize();
    const toPos = c.clone().addScaledVector(d, dist);
    this.camera.near = Math.min(this.camera.near, dist / 100); this.camera.far = Math.max(this.camera.far, dist * 20);
    this.camera.updateProjectionMatrix();
    if (!animate) {
      this.camera.near = dist / 100; this.camera.far = dist * 20; this.camera.updateProjectionMatrix();
      this.camera.position.copy(toPos); this.controls.target.copy(c);
      this.controls.update(); this.render(); return;
    }
    // Плавный перелёт камеры: по сфере вокруг цели, чтобы не проходить сквозь изделие.
    const fromT = this.controls.target.clone(), fromP = this.camera.position.clone();
    const fromOff = fromP.clone().sub(fromT), toOff = toPos.clone().sub(c);
    const r0 = fromOff.length(), r1 = toOff.length();
    const q0 = new THREE.Quaternion(), q = new THREE.Quaternion().setFromUnitVectors(fromOff.clone().normalize(), toOff.clone().normalize());
    const dir0 = fromOff.clone().normalize();
    this.tween(700, k => {
      const qq = q0.clone().slerp(q, k);
      const off = dir0.clone().applyQuaternion(qq).multiplyScalar(r0 + (r1 - r0) * k);
      this.controls.target.copy(fromT).lerp(c, k);
      this.camera.position.copy(this.controls.target).add(off);
      if (k === 1) { this.camera.near = dist / 100; this.camera.far = dist * 20; this.camera.updateProjectionMatrix(); }
    }, 'cam', easeInOut);
  }

  setExplode(k, animate = false) {
    if (!animate) {
      this.tweens = this.tweens.filter(t => t.key !== 'explode');
      this.explode = k;
      for (const it of this.items) this.placeItem(it);
      this._namesVis();
      this.render(); return;
    }
    const from = this.explode;
    this.tween(600, e => { this.explode = from + (k - from) * e; for (const it of this.items) this.placeItem(it); this._namesVis(); }, 'explode', easeInOut);
  }

  applyVisibility() {
    if (this.onVis) Promise.resolve().then(() => this.onVis(this.hidden.size));   // кнопка «Вернуть скрытые»
    if (!this.glowStrips && this.items && this.items.length) this.buildGlowStrips();
    for (const it of this.items) {
      const p = it.part;
      const bs = this.buildState ? (this.buildState.get(p) || 'off') : null;   // 3D-сборка: ghost / done / cur / off
      it.obj.visible = bs ? bs !== 'off' : !this.hidden.has(p) && (p.buy ? (this.showFurn && !this.block) : (!this.block || p.block === this.block))
        && !(this.hideFacades && this.hidFac().has(p))
        && !(this.autoRoom && it.cat === 'room' && this._occluded.has(p));
      if (it._legs) hideLegs(it, this.autoRoom && this._legHide && this._legHide.get(it) || 0);
      const sel = this.selected && this.selected.part === p;
      it.dim = !!(this.ghost && this.selected && !sel);
      const mt = it.mesh.material, xr = this.xray && !sel;
      // Подсветка горит: в рентгене — всегда у помеченных LED, либо по кнопке «Подсветка».
      const ledGlow = it.led && (xr || this.glow);
      const see = bs ? 0 : it.see || 0;
      let op = it.dim ? 0.12 : it.baseOp * (1 - see), lineOp = it.dim ? 0.08 : 0.45 * (1 - see * 0.6);
      if (xr) {
        // Рентген как раньше: детали полупрозрачные (видно насквозь), но КОНТУР красим по материалам
        // (ЛДСП — синий, МДФ — фиолетовый, ХДФ — зелёный, помещение — чёрный). Паз подсветки светится.
        op = it.dim ? 0.05 : 0.16; lineOp = it.dim ? 0.12 : 0.9;
      }
      const cm = bs || sel ? 'color' : this.colorMode;
      if (cm === 'half') { op *= 0.38; lineOp = Math.max(lineOp, it.dim ? 0.08 : 0.75); }
      if (cm === 'edges' || cm === 'wire') lineOp = it.dim ? 0.12 : 1;
      if (it.clads) for (const o of it.clads) o.visible = cm !== 'wire';
      mt.visible = cm !== 'wire';                             // «Каркас»: грани не рисуются, но деталь выбирается щелчком
      mt.opacity = op; mt.depthWrite = mt.opacity === 1;
      const flat = cm === 'edges';
      const wantMap = xr || flat ? null : it.map;
      if (mt.map !== wantMap) { mt.map = wantMap; mt.needsUpdate = true; }
      mt.color.set(xr ? (this.dark ? 0x9fd0ff : 0x3d6fa8) : flat ? it.flat : it.base);
      it.lines.material.opacity = lineOp;
      it.lines.visible = !this.realistic || xr || cm === 'edges' || cm === 'wire';               // в «Рендере» без контурных линий
      // Контуры красим по материалу (ЛДСП синий, МДФ фиолетовый, ХДФ зелёный) — и в рентгене, и в обычном виде.
      const matLine = (it.cat === 'ldsp' || it.cat === 'mdf' || it.cat === 'hdf') ? MATCOLORS[it.cat] : (this.dark ? 0xcfe6ff : 0x1b1f24);
      it.lines.material.color.set(xr ? (MATCOLORS[it.cat] ?? MATCOLORS.other) : matLine);
      if (cm === 'edges') it.lines.material.color.set(mt.color.getHSL({}).l < 0.12 ? 0x9aa3ad : 0x08090b);
      it.lines.material.depthTest = !this.xray;
      // Деталь целиком НЕ светится — светится только паз (отдельная полоска it.glowBar).
      if (it.glowBar) {
        it.glowBar.visible = it.obj.visible && ledGlow;
        // в рентгене паз виден сквозь полупрозрачный корпус (рисуется поверх, а не под синими панелями)
        const gmat = it.glowBar.material;
        // transparent: в рентгене паз попадает в список прозрачных и рисуется ПОСЛЕ синих панелей (renderOrder 999)
        if (gmat.depthTest === !!this.xray) { gmat.depthTest = !this.xray; gmat.transparent = !!this.xray; gmat.needsUpdate = true; }
        it.glowBar.renderOrder = this.xray ? 999 : 6;
      }
      mt.emissive.set(sel ? 0xff7a00 : 0x000000); mt.emissiveIntensity = sel ? 0.4 : 0;
      if (this.picked && this.picked.has(p)) { mt.emissive.set(0xff7a00); mt.emissiveIntensity = 0.28; it.lines.visible = true; it.lines.material.color.set(0xff7a00); it.lines.material.opacity = 1; }   // выбраны в «Материалах»: рисунок остаётся виден
      if (this.mark) {                                       // детали бланка стекла или зеркал (ссылка &mark=)
        if (this.mark.has(it.part)) { if (mt.map) { mt.map = null; mt.needsUpdate = true; } mt.color.set(0xff7a00); mt.emissive.set(0xff7a00); mt.emissiveIntensity = 0.55; mt.opacity = 0.96; mt.depthWrite = true; }
        else if (!sel) { mt.opacity *= 0.2; mt.depthWrite = false; }
      }
      if (bs === 'ghost') {                                  // ещё не собрано — прозрачный контур
        mt.opacity = 0.06; mt.depthWrite = false; if (mt.map) { mt.map = null; mt.needsUpdate = true; }
        mt.color.set(this.dark ? 0x9fd0ff : 0x8fb3d9); it.lines.material.opacity = 0.28; it.lines.material.color.set(this.dark ? 0x9fd0ff : 0x5b87b8);
        it.lines.visible = true;
      } else if (bs === 'cur') { mt.emissive.set(0xff8a1f); mt.emissiveIntensity = 0.45; it.lines.material.opacity = 0.9; it.lines.material.color.set(0xc2410c); }
      if (this.buildSee && (bs === 'done' || bs === 'cur')) {  // «Насквозь»: видно присадку и крепёж внутри деталей
        mt.opacity = Math.min(mt.opacity, bs === 'cur' ? 0.5 : 0.3); mt.depthWrite = false; it.lines.material.opacity = 0.85;
      }
    }
    if (this.studio) this.studio.sync();
    this.furnBoxes.visible = this.buildState ? true : this.showFurn && !this.block;
    for (const g of this.furnBoxes.children) g.visible = this.buildState ? /done|cur/.test(this.buildState.get(g) || '') : !this.onlyBox || this.onlyBox.containsPoint(g.position);
    if (this.fast) this.fast.dirty = true;
    this._namesVis();
    this.render();
  }

  setBlock(b) { this.block = b; this.applyVisibility(); if (this.dims) this.rebuildDims(); this.fit('iso'); }

  select(part, opts = {}) {
    this.selected = part ? this.items.find(it => it.part === part) : null;
    this.ghost = !!(part && opts.ghost);
    this.applyVisibility();
    if (part && opts.focus) {
      const b = new THREE.Box3().setFromObject(this.selected.obj);
      const all = this.visibleBox();
      // Показываем деталь в контексте изделия, но ближе.
      const mix = new THREE.Box3(b.min.clone().lerp(all.min, 0.5), b.max.clone().lerp(all.max, 0.5));
      this.fit('iso', mix);
    }
  }

  bindPick() {
    const ray = new THREE.Raycaster(), v = new THREE.Vector2();
    let down = null, wait = 0, fired = null;                 // fired — карточка, открытая первым нажатием двойного щелчка
    const cv = this.renderer.domElement;
    cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    // Средняя кнопка (колёсико) по двери или ящику — открыть / закрыть.
    this.controls.mouseButtons.MIDDLE = null;
    cv.addEventListener('mousedown', e => {
      if (e.button !== 1) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      v.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(v, this.camera);
      const hit = this.section.first(ray.intersectObjects(this.items.filter(it => it.obj.visible && !it.dim).map(it => it.mesh), false));
      if (hit && hit.object.userData.item.mover) this.toggleMover(hit.object.userData.item.mover);
    });
    cv.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
    // Двойной щелчок по двери или ящику — открыть / закрыть.
    cv.addEventListener('dblclick', e => {
      if (this.measuring || this.pickHook) return;
      clearTimeout(wait); wait = 0;
      const r = cv.getBoundingClientRect();
      v.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(v, this.camera);
      const hit = this.section.first(ray.intersectObjects(this.items.filter(it => it.obj.visible && !it.dim).map(it => it.mesh), false));
      if (!hit || !hit.object.userData.item.mover) return;
      if (fired && e.timeStamp - fired.t < 900) this.onPick(fired.prev);      // щёлкали медленно, карточка успела открыться — убираем
      fired = null;
      this.toggleMover(hit.object.userData.item.mover);
    });
    cv.addEventListener('pointermove', e => { if (this.measuring) this._measureMove(e); });
    cv.addEventListener('pointerup', e => {
      if (e.button === 1 || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;   // колёсико только открывает двери
      if (this.measuring) { this._measureClick(e); return; }
      // По двери или ящику карточку показываем чуть позже: вдруг это двойное нажатие — тогда только анимация.
      clearTimeout(wait); wait = 0;
      const part = at(e), it = part && this.items.find(x => x.part === part);
      if (this.pickHook) { this.pickHook(part); return; }
      if (!it || !it.mover) { fired = null; this.onPick(part); return; }
      if (fired && e.timeStamp - fired.t < 700 && fired.part === part) return;    // второе нажатие медленной пары — решит dblclick
      const prev = this.selected ? this.selected.part : null, t = e.timeStamp;
      wait = setTimeout(() => { wait = 0; fired = { t, prev, part }; this.onPick(part); }, 300);
    });
    const at = e => {
      const r = cv.getBoundingClientRect();
      v.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
      ray.setFromCamera(v, this.camera);
      const meshes = this.items.filter(it => it.obj.visible && !it.dim).map(it => it.mesh);
      const hit = this.section.first(ray.intersectObjects(meshes, false));
      return hit ? hit.object.userData.item.part : null;
    };
    this._pickAt = e => this.onPick(at(e));
  }

  // ---------------------------------------------------------------- линейка (замер мышью)
  // Щелчок — первая точка, второй щелчок — вторая: рисуется размер между ними (в мм).
  // Точка прилипает к ближайшей вершине детали (угол, кромка) в радиусе 18 px, даже если курсор чуть мимо детали.
  // Мышью — ещё и лупа над курсором (loupe.js).
  setMeasure(on) {
    this.measuring = on; this._mA = null; this._clearTemp();
    this.renderer.domElement.style.cursor = on ? 'crosshair' : '';
    if (on && !this.loupe) this.loupe = new Loupe(this);
    if (!on && this.loupe) this.loupe.hide();
    this.render();
  }
  clearMeasures() { this.measures = []; for (const k in this.dimPos) if (k.startsWith('m:')) delete this.dimPos[k]; this._mA = null; this._clearTemp(); this._rebuildMeasures(); }
  cancelMeasure() { this._mA = null; this._clearTemp(); this.render(); }
  measureCount() { return (this.measures || []).length; }
  _measureColor() { return this.dimOpts.rulerColor ?? (this.dark ? 0xffb066 : 0xe8590c); }
  _measureH() { const s = this.bbox.getSize(new THREE.Vector3()); return Math.min(Math.max(Math.max(s.x, s.y, s.z) * 0.022, 30), 110); }
  _measureHit(e) {
    const cv = this.renderer.domElement, r = cv.getBoundingClientRect();
    const v = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    const ray = new THREE.Raycaster(), SN = 18, u = new THREE.Vector2();
    const meshes = this.items.filter(it => it.obj.visible && !it.dim).map(it => it.mesh);
    const cast = (dx, dy) => { u.set(v.x + dx * 2 / r.width, v.y + dy * 2 / r.height); ray.setFromCamera(u, this.camera); return this.section.first(ray.intersectObjects(meshes, false)); };
    const hit = cast(0, 0), P = new THREE.Vector3(), Q = new THREE.Vector3(), eye = this.camera.position;
    let best = null, bd = SN * SN;
    // Привязка к вершине. Из совпавших на экране (передний и задний угол плиты) — та, что ближе к зрителю.
    const near = h => {
      const pos = h.object.geometry.attributes.position, m = h.object.matrixWorld;
      for (let i = 0; i < pos.count; i++) {
        P.fromBufferAttribute(pos, i).applyMatrix4(m); Q.copy(P).project(this.camera);
        const dx = (Q.x - v.x) * r.width / 2, dy = (Q.y - v.y) * r.height / 2, d0 = dx * dx + dy * dy; if (d0 >= SN * SN) continue;
        const d = d0 + 40 * Math.min(1, Math.max(0, P.distanceTo(eye) - h.distance) / 60);
        if (d < bd) { bd = d; best = P.clone(); }
      }
    };
    if (hit) near(hit);
    if (!best) {                                               // курсор рядом с углом, но мимо детали или на соседней
      const seen = new Set(hit ? [hit.object] : []);
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, h = cast(Math.cos(a) * 12, Math.sin(a) * 12); if (h && !seen.has(h.object)) { seen.add(h.object); near(h); } }
    }
    if (best) best.snap = true;
    return best || (hit ? hit.point.clone() : null);
  }
  _measureClick(e) {
    const p = this._measureHit(e);
    if (!p) return;
    if (!this._mA) { this._mA = p; this._drawTemp(p, p); return; }
    (this.measures = this.measures || []).push([this._mA, p]);
    this._mA = null; this._clearTemp(); this._rebuildMeasures();
    if (this.onMeasure) this.onMeasure(this.measures.length);
  }
  _measureMove(e) {
    if (this.loupe && Loupe.usable(e)) { this.loupe.move(e); return; }
    if (!this._mA || this._mvPending) return;
    this._mvPending = true;
    requestAnimationFrame(() => { this._mvPending = false; const p = this._measureHit(e); if (p && this._mA) this._drawTemp(this._mA, p); });
  }
  _clearTemp() { if (this._mTemp) { this.scene.remove(this._mTemp); disposeTree(this._mTemp); this._mTemp = null; } }
  _drawTemp(a, b, quiet) {
    this._clearTemp();
    const g = this._mTemp = new THREE.Group(); this.scene.add(g);
    this._drawMeasure(g, a, b, true);
    if (!quiet) this.render();
  }
  _rebuildMeasures() {
    if (this.measureGroup) { this.scene.remove(this.measureGroup); disposeTree(this.measureGroup); this.measureGroup = null; }
    if (this.measures && this.measures.length) {
      const g = this.measureGroup = new THREE.Group(); this.scene.add(g);
      for (const [a, b] of this.measures) {
        if (a.distanceTo(b) < 0.5) { this._drawMeasure(g, a, b, false); continue; }
        const along = b.clone().sub(a).normalize(), w = new THREE.Vector3(0, 1, 0).addScaledVector(along, -along.y);
        if (w.length() < 0.1) w.set(1, 0, 0).addScaledVector(along, -along.x);
        w.normalize();
        const keepG = this._g; this._g = g;
        this._movable(dimKey('m', a, b), a, b, w, along.clone().cross(w), this._measureH(), true, (s, T, D) => this._drawMeasure(this._g, a, b, false, D.line, T));
        this._g = keepG;
      }
    }
    this.render();
  }
  _drawMeasure(g, a, b, temp, line, T = 0) {
    const col = this._measureColor(), h = this._measureH() * (this.dimOpts.scale || 1);
    const [la, lb] = line || [a, b], along = b.clone().sub(a).normalize();
    const segs = [this._reach(la, lb, along, T)]; if (la.distanceTo(a) > 1) segs.push([a, la], [b, lb]);
    for (const pts of segs) {
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: temp ? 0.7 : 1 }));
      ln.renderOrder = 1001; g.add(ln);
    }
    const r = h * 0.09;
    const ends = dimStyle(this.dimOpts).ends, eye = this.camera.position.clone().sub(a).normalize(), perp = eye.cross(along);
    const mark = !temp && a.distanceTo(b) > h && (ends === 'arrow' || ends === 'none') ? ends : '';      // у линейки точки — обычный вид
    if (mark === 'arrow' && perp.lengthSq() > 1e-4) [[la, 1], [lb, -1]].forEach(([p, d]) => { const m = endMark('arrow', p, along.clone().multiplyScalar(d), perp.normalize(), h * 0.5, col, { depthTest: false }); m.renderOrder = 1001; g.add(m); });
    if (!mark) for (const p of a.distanceTo(b) > 0.5 ? [a, b] : [a]) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true }));
      dot.position.copy(p); dot.renderOrder = 1001; g.add(dot);
    }
    const d = a.distanceTo(b);
    if (d < 0.5) return;
    const keepG = this._g, keepC = this.dimColor, keepS = this.dimOpts.scale;
    this._g = g; this.dimColor = col; this.dimOpts.scale = 1;
    this._label(rmm(d), la.clone().add(lb).multiplyScalar(0.5).addScaledVector(along, T).add(new THREE.Vector3(0, h * 0.7, 0)), h);
    this._g = keepG; this.dimColor = keepC; this.dimOpts.scale = keepS;
  }

  toggleHoles(on) { this.holeGroup.visible = on; this.fast.dirty = true; this.render(); }
  toggleFurn(on) { this.showFurn = on; this.applyVisibility(); }

  // Какие категории материалов есть в модели (для легенды ЛДСП/МДФ/ХДФ).
  presentMats() {
    const have = new Set();
    for (const it of this.items) if (!it.part.buy) have.add(it.cat);
    return have;
  }

  // Освобождаем WebGL-контексты при открытии другой модели (их число в браузере ограничено).
  dispose() {
    this._dead = true;
    if (this.viewcube) { this.viewcube.dispose(); this.viewcube = null; }
    try { this.renderer.dispose(); this.renderer.forceContextLoss(); } catch { /* ok */ }
    if (this.renderer.domElement && this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
  }
}

const rmm = v => rL(v);
function rrect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
// Грани паза в сетке детали: треугольники, которые НЕ лежат на наружных плоскостях габарита
// (дно и стенки выборки), сгруппированные по связности; берём вытянутые группы (паз во всю длину),
// круглые выборки (чашки петель) отбрасываем. Нет таких граней — null.
// want — сколько пазов подсветки названо в детали: больше не светим.
function grooveGeometry(geo0, want = 1) {
  const geo = geo0.index ? geo0.toNonIndexed() : geo0;
  const pos = geo.attributes.position, n = pos.count, bb = geo0.boundingBox, eps = 0.3;
  const lo = [bb.min.x, bb.min.y, bb.min.z], hi = [bb.max.x, bb.max.y, bb.max.z];
  const v = i => [pos.getX(i), pos.getY(i), pos.getZ(i)];
  const tris = [];
  for (let i = 0; i + 2 < n; i += 3) {
    const a = v(i), b = v(i + 1), c = v(i + 2);
    let outer = false;
    for (let k = 0; k < 3 && !outer; k++) {
      if (Math.abs(a[k] - lo[k]) < eps && Math.abs(b[k] - lo[k]) < eps && Math.abs(c[k] - lo[k]) < eps) outer = true;
      if (Math.abs(a[k] - hi[k]) < eps && Math.abs(b[k] - hi[k]) < eps && Math.abs(c[k] - hi[k]) < eps) outer = true;
    }
    if (!outer) tris.push([a, b, c]);
  }
  if (!tris.length) return null;
  // связность по общим вершинам
  const key = p => p.map(x => Math.round(x * 10)).join(',');
  const par = tris.map((_, i) => i), find = i => (par[i] === i ? i : (par[i] = find(par[i])));
  const seen = new Map();
  tris.forEach((t, i) => t.forEach(p => { const k = key(p); if (seen.has(k)) par[find(i)] = find(seen.get(k)); else seen.set(k, i); }));
  const comps = new Map();
  tris.forEach((t, i) => { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(t); });
  const found = [];
  for (const list of comps.values()) {
    const out = [];
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const t of list) for (const p of t) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    const ext = [0, 1, 2].map(k => mx[k] - mn[k]).sort((x, y) => y - x);
    // Прямой узкий паз: длинный, не шире 60 мм. Криволинейный край и широкая выемка сюда не проходят.
    if (!(ext[0] >= 40 && ext[0] >= ext[1] * 4 && ext[1] <= 60)) continue;
    // Паз открыт с одной стороны; четверть по кромке — с двух, её берём, только если пазов нет.
    let open = 0;
    for (let k = 0; k < 3; k++) if (mx[k] - mn[k] < ext[0] - eps) open += (Math.abs(mn[k] - lo[k]) < eps) + (Math.abs(mx[k] - hi[k]) < eps);
    for (const t of list) for (const p of t) out.push(...p);
    // «Рассеиватель»: светящийся прямоугольник вровень с пластью на открытой стороне паза
    for (let k = 0; k < 3; k++) {
      const atLo = Math.abs(mn[k] - lo[k]) < eps, atHi = Math.abs(mx[k] - hi[k]) < eps;
      if (atLo === atHi || mx[k] - mn[k] < eps) continue;
      const w = atLo ? lo[k] - 0.4 : hi[k] + 0.4, a = (k + 1) % 3, b = (k + 2) % 3;
      const P = (ua, ub) => { const p = [0, 0, 0]; p[k] = w; p[a] = ua; p[b] = ub; return p; };
      const q = [P(mn[a], mn[b]), P(mx[a], mn[b]), P(mx[a], mx[b]), P(mn[a], mx[b])];
      out.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    }
    // Паз под заднюю стенку (3–4 мм) уже светодиодного — он в конце очереди.
    found.push({ out, rank: (open === 1 ? 0 : 2) + (ext[1] < 5 ? 1 : 0), len: ext[0] });
  }
  if (!found.length) return null;
  found.sort((a, b) => a.rank - b.rank || b.len - a.len);
  const out = [];
  for (const f of found.slice(0, Math.max(1, want))) for (const x of f.out) out.push(x);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return g;
}

function disposeTree(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const m = o.material;
    if (m) { (Array.isArray(m) ? m : [m]).forEach(x => { if (x.map) x.map.dispose(); x.dispose(); }); }
  });
}

const easeOut = k => 1 - Math.pow(1 - k, 3);
const easeInOut = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const easeInOutSine = k => -(Math.cos(Math.PI * k) - 1) / 2;      // плавный старт и остановка (двери, ящики)
const easeOutBack = k => { const c1 = 1.2, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
