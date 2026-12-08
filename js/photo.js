// «Рендер»: фотореалистичный снимок текущего вида (трассировка лучей, three-gpu-pathtracer).
// Отдельная сцена и отдельный холст: живой 3D-вид не трогаем. Результат — картинка (dataURL).
import * as THREE from 'three';

const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

// Сцена для трассировки: видимые детали (без контурных линий, размеров, подсказок), пол, стены-угол, свет.
function buildScene(v, GradientEquirectTexture) {
  const scene = new THREE.Scene();
  v.scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const add = (src, mat) => {
    const m = new THREE.Mesh(src.geometry, mat);
    m.matrixAutoUpdate = false; m.matrix.copy(src.matrixWorld); m.matrixWorld.copy(src.matrixWorld);
    scene.add(m);
    box.expandByObject(src);
  };
  for (const it of v.items) {
    if (!shown(it.mesh)) continue;
    const s = it.mesh.material;
    if (s.opacity < 0.05) continue;
    const mat = new THREE.MeshPhysicalMaterial({ color: s.color.clone(), map: s.map || null });
    const glass = s.opacity < 0.98;
    const hex = s.color.getHex();
    if (!s.map && (hex === 0x00ff00 || (s.color.g > 0.9 && s.color.r < 0.2 && s.color.b < 0.2))) {   // «зелёная заглушка» Базиса → хром
      mat.color.set(0xd9dde2); mat.metalness = 1; mat.roughness = 0.14;
    } else if (it.part.buy) { mat.metalness = Math.max(s.metalness, 0.75); mat.roughness = Math.min(s.roughness, 0.3); }
    else if (s.metalness > 0.6) { mat.metalness = s.metalness; mat.roughness = Math.min(s.roughness, 0.05); }   // зеркало
    else if (glass) { mat.transmission = 1 - s.opacity * 0.5; mat.roughness = 0.03; mat.ior = 1.5; mat.thickness = 4; }
    else if (it.cat === 'mdf') { mat.roughness = 0.5; mat.clearcoat = 0.08; mat.clearcoatRoughness = 0.4; }  // крашеный МДФ
    else if (it.cat === 'room') { mat.roughness = 0.9; }
    else { mat.roughness = 0.62; }
    add(it.mesh, mat);
    // Подсветка (LED): если включена — светящаяся полоса.
    if (it.glowBar && shown(it.glowBar)) {
      add(it.glowBar, new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffd9a0, emissiveIntensity: 12 }));
    }
  }
  // Ножки/опоры без своей формы (непрозрачные габариты фурнитуры).
  if (v.furnBoxes) v.furnBoxes.children.forEach(m => {
    if (!shown(m) || m.material.transparent) return;
    add(m, new THREE.MeshStandardMaterial({ color: m.material.color.clone(), metalness: 0.8, roughness: 0.25 }));
  });
  if (box.isEmpty()) box.copy(v.bbox);

  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z, 600), y0 = box.min.y;

  // Только изделие на белом: белый пол (даёт мягкую тень под изделием), белый фон.
  // После расчёта пол «дотягивается» до чистого белого (см. whiten) — шва с фоном не видно.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span * 60, span * 60),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.35 }));   // свечение выравнивает пол до белого, тень остаётся
  floor.rotation.x = -Math.PI / 2; floor.position.set(c.x, y0 - 0.6, c.z); scene.add(floor); scene.userData.floor = floor;

  // Студия: светлый верх, серый низ — мягкий рассеянный свет со всех сторон; фон — белый.
  const env = new GradientEquirectTexture(256);
  env.topColor.set(0xffffff); env.bottomColor.set(0x77746f); env.exponent = 1.6; env.update();
  scene.environment = env; scene.environmentIntensity = 1.0;
  scene.background = null;              // прозрачный — в картинке станет белым (whiten)

  // Свет: «студия» со всех сторон + большой мягкий «софтбокс» высоко сверху-сбоку (со стороны камеры).
  // Без затухания (decay 0) — пол освещён ровно и после whiten весь белый; тень от изделия мягкая.
  const dir = new THREE.Vector3().subVectors(v.camera.position, c).setY(0).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x), D = span * 6;
  const key = new THREE.PointLight(0xfff8f0, 1.4, 0, 0);
  key.radius = span * 1.1;
  key.position.copy(c).addScaledVector(dir, D * 0.32).addScaledVector(side, D * 0.3).setY(y0 + D * 0.85);
  scene.add(key);
  return scene;
}

// Пол вдали от изделия должен стать чисто белым, как фон: меряем самые светлые полосы у нижнего края
// (это пол) и поднимаем яркость всего кадра так, чтобы они стали 255. Тень под изделием остаётся.
function whiten(src, asCanvas) {
  const W = src.width, H = src.height, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(src, 0, 0);
  const img = x.getImageData(0, 0, W, H), a = img.data;
  const lum = (i) => 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];
  let best = 0;
  for (const fy of [0.97, 0.9]) for (let k = 0; k < 12; k++) {         // 24 пятна у низа кадра, берём самое светлое
    const cx = Math.round((k + 0.5) / 12 * W), cy = Math.round(fy * H), r = Math.max(4, Math.round(W / 200));
    let s = 0, n = 0;
    for (let yy = cy - r; yy <= cy + r; yy++) for (let xx = cx - r; xx <= cx + r; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; s += lum((yy * W + xx) * 4); n++;
    }
    if (n) best = Math.max(best, s / n);
  }
  const f = best > 120 ? Math.min(255 / best, 1.6) : 1;
  if (f > 1.005) {
    for (let i = 0; i < a.length; i += 4) { a[i] = Math.min(255, a[i] * f); a[i + 1] = Math.min(255, a[i + 1] * f); a[i + 2] = Math.min(255, a[i + 2] * f); }
    x.putImageData(img, 0, 0);
  }
  return asCanvas ? c : c.toDataURL('image/png');
}
// Цветной фон: изделие как есть, а белый пол (с тенью) окрашиваем в цвет фона — умножением, тень остаётся.
// Маска изделия — тот же кадр без пола, все детали белым на чёрном.
function tint(img, r, scene, cam, bg) {
  const W = img.width, H = img.height, floor = scene.userData.floor;
  const bgc = new THREE.Color(bg), br = bgc.r, bgG = bgc.g, bb = bgc.b;
  const keep = scene.background, ov = scene.overrideMaterial;
  if (floor) floor.visible = false;
  scene.background = new THREE.Color(0x000000); scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  r.toneMapping = THREE.NoToneMapping; r.setClearColor(0x000000, 1); r.setRenderTarget(null); r.render(scene, cam);
  scene.background = keep; scene.overrideMaterial.dispose(); scene.overrideMaterial = ov; if (floor) floor.visible = true;
  const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
  const mx = mc.getContext('2d'); mx.filter = 'blur(0.7px)'; mx.drawImage(r.domElement, 0, 0, W, H);
  const m = mx.getImageData(0, 0, W, H).data, x = img.getContext('2d'), id = x.getImageData(0, 0, W, H), a = id.data;
  // bgc в линейном пространстве — переводим в sRGB для холста
  const to = v => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)) / 255;
  const k = [to(br), to(bgG), to(bb)];
  for (let i = 0; i < a.length; i += 4) {
    const o = m[i] / 255;                                    // 1 — изделие, 0 — пол/фон
    for (let j = 0; j < 3; j++) a[i + j] = o * a[i + j] + (1 - o) * a[i + j] * k[j];
  }
  x.putImageData(id, 0, 0);
  return img.toDataURL('image/png');
}

// opts: { maxW, samples, onCanvas(canvas), onProgress(k, samples), signal: { stop, cancel } }
// signal.stop — досчитать сейчас (с шумоподавлением), signal.cancel — бросить. → Promise<dataURL | null>
export async function photoRender(v, opts = {}) {
  const [{ WebGLPathTracer, GradientEquirectTexture, DenoiseMaterial }, { FullScreenQuad }] = await Promise.all([
    import('three-gpu-pathtracer'), import('three/addons/postprocessing/Pass.js')]);
  const vw = v.el.clientWidth || 1600, vh = v.el.clientHeight || 1000, ar = vw / vh;
  const maxW = opts.maxW || 2400;
  const W = Math.round(ar >= 1 ? maxW : maxW * ar), H = Math.round(ar >= 1 ? maxW / ar : maxW);
  const canvas = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, preserveDrawingBuffer: true });
  r.setClearColor(0xffffff, 0);
  r.setPixelRatio(1); r.setSize(W, H, false);
  r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.05;   // белое остаётся белым
  r.outputColorSpace = THREE.SRGBColorSpace;
  const cam = v.camera.clone(); cam.aspect = W / H; cam.near = Math.max(cam.near, 2); cam.updateProjectionMatrix();
  const scene = buildScene(v, GradientEquirectTexture);
  if (opts.onCanvas) opts.onCanvas(canvas);
  const pt = new WebGLPathTracer(r);
  pt.tiles.set(3, 3);                    // считаем по частям — страница не «замерзает»
  pt.bounces = 6; pt.transmissiveBounces = 6; pt.filterGlossyFactor = 0.5;
  pt.renderDelay = 0; pt.fadeDuration = 0; pt.minSamples = 1; pt.dynamicLowRes = false; pt.rasterizeScene = false;
  pt.textureSize.set(2048, 2048);
  try {
    if (opts.onProgress) opts.onProgress(0, 0);
    await new Promise(res => setTimeout(res, 30));          // дать странице показать «Подготовка…»
    pt.setScene(scene, cam);
    const total = opts.samples || 400, sig = opts.signal || {};
    const frame = () => new Promise(res => setTimeout(res, 0));   // не rAF: считаем и во вкладке на фоне
    const gl = r.getContext(), px = new Uint8Array(4);
    let n = 1;                                               // сколько кусков считать за один шаг
    while (pt.samples < total && !sig.stop && !sig.cancel) {
      if (gl.isContextLost()) throw new Error('видеокарта сбросила расчёт — попробуйте меньший размер');
      const t0 = performance.now();
      for (let i = 0; i < n && pt.samples < total; i++) pt.renderSample();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // ждём видеокарту: иначе очередь копится и всё «зависает»
      const dt = performance.now() - t0;
      if (dt < 35) n++; else if (dt > 90 && n > 1) n--;
      if (opts.onProgress) opts.onProgress(Math.min(1, pt.samples / total), Math.floor(pt.samples), pt);
      await frame();
    }
    if (sig.cancel) return null;
    // Шумоподавление по краям (тем сильнее, чем меньше проходов) — финальный кадр.
    const sp = Math.max(1, pt.samples), q = new FullScreenQuad(new DenoiseMaterial({
      map: pt.target.texture, sigma: sp < 60 ? 4 : sp < 200 ? 3 : 2, threshold: sp < 60 ? 0.12 : sp < 200 ? 0.07 : 0.04, kSigma: 1 }));
    r.setRenderTarget(null); r.autoClear = true; q.render(r);
    q.material.dispose(); q.dispose();
    const bg = (opts.bg || '#ffffff').toLowerCase();
    if (bg === '#ffffff' || bg === '#fff') return whiten(canvas);
    return tint(whiten(canvas, true), r, scene, cam, bg);
  } finally {
    try { pt.dispose(); } catch { /* ok */ }
    r.dispose(); r.forceContextLoss();
  }
}
