// Навигационный куб в правом верхнем углу: показывает ориентацию модели
// (как повёрнуто изделие относительно камеры) и позволяет щелчком по грани
// встать на нужный вид. Отдельный маленький рендерер — не попадает в снимки PDF.
import * as THREE from 'three';

// Грани BoxGeometry идут в порядке: +X, -X, +Y, -Y, +Z, -Z.
// В этой модели: +Z — перёд изделия, +Y — верх, +X — правая сторона.
const FACES = [
  { label: 'Право', view: 'right' },  // +X
  { label: 'Лево', view: 'left' },    // -X
  { label: 'Верх', view: 'top' },     // +Y
  { label: 'Низ', view: 'bottom' },   // -Y
  { label: 'Перёд', view: 'front' },  // +Z
  { label: 'Зад', view: 'back' },     // -Z
];

// Компас под кубом: +Z (перёд изделия) — юг, к зрителю; -Z — север.
const COMPASS = [
  { t: 'С', x: 0, z: -1 }, { t: 'Ю', x: 0, z: 1 }, { t: 'В', x: 1, z: 0 }, { t: 'З', x: -1, z: 0 },
];

export class ViewCube {
  constructor(viewer, size = 128) {
    this.viewer = viewer;
    const cv = document.createElement('canvas');
    cv.className = 'viewcube';
    cv.title = 'Навигационный куб: щёлкните по грани, чтобы встать на этот вид. Компас: С — зад изделия, Ю — перёд';
    this.el = cv;

    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(size, size, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1.6, 1.6, 1.6, -1.6, 0.1, 100);
    this.style = { line: '#3a342e', text: '#2b2724', neon: false, dark: false };

    // Куб: грани прозрачные (только для щелчка), видны рёбра и подписи.
    const geo = new THREE.BoxGeometry(1.25, 1.25, 1.25);
    this.faceMats = FACES.map(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.FrontSide }));
    this.cube = new THREE.Mesh(geo, this.faceMats);
    this.cube.position.y = 0.15;
    this.scene.add(this.cube);
    this.edgeMat = new THREE.LineBasicMaterial({ color: 0x3a342e, transparent: true });
    this.cube.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), this.edgeMat));

    // Компас: кольцо с рисками и буквы сторон света.
    this.compass = new THREE.Group(); this.compass.position.y = -0.62; this.scene.add(this.compass);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x3a342e, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.07, 96), this.ringMat);
    ring.rotation.x = -Math.PI / 2; this.compass.add(ring);
    const tk = [];
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2, r0 = i % 6 === 0 ? 0.86 : 0.93;
      tk.push(Math.sin(a) * r0, 0, Math.cos(a) * r0, Math.sin(a) * 1.0, 0, Math.cos(a) * 1.0);
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tk, 3));
    this.tickMat = new THREE.LineBasicMaterial({ color: 0x3a342e, transparent: true, opacity: 0.8 });
    this.compass.add(new THREE.LineSegments(tg, this.tickMat));
    this.letters = COMPASS.map(d => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
      sp.position.set(d.x * 1.33, 0, d.z * 1.33); sp.scale.set(0.42, 0.42, 1); sp.userData.t = d.t;
      this.compass.add(sp); return sp;
    });
    this.setStyle(this.style);

    this.ray = new THREE.Raycaster();
    this.v = new THREE.Vector2();
    this._down = null;
    cv.addEventListener('pointerdown', e => { this._down = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', e => this._click(e));
  }

  // Стиль пользователя: цвет линий и подписей (неон — со свечением).
  setStyle(st) {
    if (!st) return;
    this.style = st;
    FACES.forEach((f, i) => {
      const m = this.faceMats[i]; if (m.map) m.map.dispose();
      m.map = this._faceTex(f.label); m.opacity = 1; m.needsUpdate = true;
    });
    this.edgeMat.color.set(st.line); this.edgeMat.opacity = st.neon ? 1 : 0.85;
    this.ringMat.color.set(st.line); this.tickMat.color.set(st.line);
    for (const sp of this.letters) {
      if (sp.material.map) sp.material.map.dispose();
      sp.material.map = this._letterTex(sp.userData.t); sp.material.needsUpdate = true;
    }
    this.el.classList.toggle('neon', !!st.neon);
    this.update();
  }

  _font(px) { return `700 ${px}px 'GOST A','Arial Narrow',Arial,sans-serif`; }
  // Текстура грани: прозрачная, только подпись (у неона — со свечением) и лёгкая заливка для «стекла».
  _faceTex(text) {
    const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d'), st = this.style;
    g.fillStyle = st.neon ? 'rgba(0,0,0,0.0)' : (st.dark ? 'rgba(255,255,255,0.04)' : 'rgba(43,39,36,0.04)');
    g.fillRect(0, 0, s, s);
    g.font = this._font(30); g.textAlign = 'center'; g.textBaseline = 'middle';
    if (st.neon) { g.shadowColor = st.text; g.shadowBlur = 12; }
    g.fillStyle = st.neon ? '#ffffff' : st.text;
    if (st.neon) { g.fillText(text, s / 2, s / 2); g.fillStyle = st.text; g.shadowBlur = 6; }
    g.fillText(text, s / 2, s / 2);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  _letterTex(text) {
    const s = 64, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d'), st = this.style;
    g.font = this._font(40); g.textAlign = 'center'; g.textBaseline = 'middle';
    if (st.neon) { g.shadowColor = st.text; g.shadowBlur = 10; }
    g.fillStyle = st.text; g.fillText(text, s / 2, s / 2 + 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _click(e) {
    if (!this._down || Math.hypot(e.clientX - this._down[0], e.clientY - this._down[1]) > 5) return;
    const r = this.el.getBoundingClientRect();
    this.v.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    this.ray.setFromCamera(this.v, this.camera);
    const hit = this.ray.intersectObject(this.cube, false)[0];
    if (!hit || !hit.face) return;
    const n = hit.face.normal;
    let view;
    if (Math.abs(n.x) > 0.5) view = n.x > 0 ? 'right' : 'left';
    else if (Math.abs(n.y) > 0.5) view = n.y > 0 ? 'top' : 'bottom';
    else view = n.z > 0 ? 'front' : 'back';
    this.viewer.fit(view);
  }

  // Кадр: мини-камера смотрит на куб с того же направления, что и основная камера.
  update() {
    const cam = this.viewer.camera, t = this.viewer.controls && this.viewer.controls.target;
    if (!cam || !t) return;
    const dir = cam.position.clone().sub(t);
    if (dir.lengthSq() < 1e-6) return;
    dir.normalize();
    this.camera.position.copy(dir.multiplyScalar(4));
    this.camera.up.copy(cam.up);
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    try { this.renderer.dispose(); this.renderer.forceContextLoss(); } catch { /* ok */ }
    if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el);
  }
}
