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

export class ViewCube {
  constructor(viewer, size = 92) {
    this.viewer = viewer;
    const cv = document.createElement('canvas');
    cv.className = 'viewcube';
    cv.title = 'Навигационный куб: щёлкните по грани, чтобы встать на этот вид';
    this.el = cv;

    this.renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(size, size, false);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1.35, 1.35, 1.35, -1.35, 0.1, 100);

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const d = new THREE.DirectionalLight(0xffffff, 0.55); d.position.set(2, 3, 4); this.scene.add(d);

    const mats = FACES.map(f => new THREE.MeshBasicMaterial({ map: this._faceTex(f.label) }));
    this.cube = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), mats);
    this.scene.add(this.cube);
    this.cube.add(new THREE.LineSegments(
      new THREE.EdgesGeometry(this.cube.geometry),
      new THREE.LineBasicMaterial({ color: 0x9aa4b4 })
    ));

    this.ray = new THREE.Raycaster();
    this.v = new THREE.Vector2();
    this._down = null;
    cv.addEventListener('pointerdown', e => { this._down = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', e => this._click(e));
  }

  // Текстура грани: светлая плитка с рамкой и подписью.
  _faceTex(text) {
    const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d');
    g.fillStyle = '#eef1f6'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#c4ccd8'; g.lineWidth = 6; g.strokeRect(3, 3, s - 6, s - 6);
    g.fillStyle = '#1b2330';
    g.font = "600 25px 'GOST A','Arial Narrow',Manrope,Arial,sans-serif";
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, s / 2, s / 2);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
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
    const cam = this.viewer.camera, t = this.viewer.controls.target;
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
