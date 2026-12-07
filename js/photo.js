// «Рендер»: фотореалистичный снимок текущего вида (трассировка лучей, three-gpu-pathtracer).
// Отдельная сцена и отдельный холст: живой 3D-вид не трогаем. Результат — картинка (dataURL).
import * as THREE from 'three';

// Бетон для пола: мягкие пятна + мелкое зерно (без внешних картинок).
function concrete() {
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const x = cv.getContext('2d');
  x.fillStyle = '#a19e99'; x.fillRect(0, 0, N, N);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 420; i++) {                // пятна (рисуем и со сдвигом на N — бесшовно)
    const px = rnd() * N, py = rnd() * N, r = 6 + rnd() * 34, l = rnd() < 0.5 ? 255 : 0;
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
      const g = x.createRadialGradient(px + dx, py + dy, 0, px + dx, py + dy, r);
      g.addColorStop(0, `rgba(${l},${l},${l},${0.018 + rnd() * 0.018})`); g.addColorStop(1, `rgba(${l},${l},${l},0)`);
      x.fillStyle = g; x.fillRect(px + dx - r, py + dy - r, r * 2, r * 2);
    }
  }
  const d = x.getImageData(0, 0, N, N), a = d.data;
  for (let i = 0; i < a.length; i += 4) { const n = (rnd() - 0.5) * 14; a[i] += n; a[i + 1] += n; a[i + 2] += n; }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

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
  const hasRoom = v.items.some(it => it.cat === 'room' && shown(it.mesh));

  // Пол — светлый бетон (матовый), чуть ниже изделия.
  const floorTex = concrete(); floorTex.repeat.set(span * 40 / 1600, span * 40 / 1600);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(span * 40, span * 40),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: floorTex, roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(c.x, y0 - 0.6, c.z); scene.add(floor);

  // Угол комнаты позади изделия (со стороны, противоположной камере): даёт мягкий отражённый свет и глубину.
  if (!hasRoom) {
    const cam = v.camera.position, wallMat = new THREE.MeshStandardMaterial({ color: 0xe9e7e3, roughness: 0.95 });
    const sx = cam.x > c.x ? -1 : 1, sz = cam.z > c.z ? -1 : 1, H = Math.max(size.y * 1.6, 2800), L = span * 12;
    const off = span * 1.4;
    const w1 = new THREE.Mesh(new THREE.PlaneGeometry(L, H), wallMat);
    w1.position.set(c.x, y0 + H / 2, c.z + sz * (size.z / 2 + off)); w1.rotation.y = sz > 0 ? Math.PI : 0; scene.add(w1);
    const w2 = new THREE.Mesh(new THREE.PlaneGeometry(L, H), wallMat);
    w2.position.set(c.x + sx * (size.x / 2 + off), y0 + H / 2, c.z); w2.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2; scene.add(w2);
  }

  // Небо/студия: светлый верх, серый низ — мягкий рассеянный свет со всех сторон.
  const env = new GradientEquirectTexture(256);
  env.topColor.set(0xffffff); env.bottomColor.set(0x77746f); env.exponent = 1.6; env.update();
  scene.environment = env; scene.background = env; scene.environmentIntensity = 1.0; scene.backgroundIntensity = 1.0;

  // «Окно»: большой мягкий источник сверху-спереди, со стороны камеры — мягкие тени, как на фото.
  const dir = new THREE.Vector3().subVectors(v.camera.position, c).setY(0).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const win = new THREE.RectAreaLight(0xfff6ec, 9, span * 1.6, span * 1.6);
  win.position.copy(c).addScaledVector(dir, span * 1.1).addScaledVector(side, span * 0.7).setY(y0 + Math.max(size.y, 2000) * 1.5);
  win.lookAt(c.x, y0 + size.y * 0.3, c.z);
  scene.add(win);
  return scene;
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
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, H, false);
  r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 0.85;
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
    return canvas.toDataURL('image/png');
  } finally {
    try { pt.dispose(); } catch { /* ok */ }
    r.dispose(); r.forceContextLoss();
  }
}
