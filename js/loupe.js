// Лупа линейки: над курсором — круглое окно с увеличенной областью (рамка — цвет темы). Только мышь (компьютер).
// Картинка не растягивается, а рисуется той же камерой крупнее: сначала в угол холста, оттуда копируется в кружок,
// затем обычный кадр закрывает угол. Середина лупы — точка, куда встанет замер (угол детали или место под курсором).
import * as THREE from 'three';

const D = 164, ZOOM = 5, GAP = 26;                            // диаметр, увеличение, просвет до курсора (px)

export class Loupe {
  constructor(v) {
    this.v = v; this.last = null; this.wait = false;
    const el = this.el = document.createElement('div'); el.className = 'rloupe'; el.hidden = true;
    el.innerHTML = '<canvas></canvas><svg viewBox="0 0 100 100"><path d="M50 30V44M50 56V70M30 50H44M56 50H70"/><circle cx="50" cy="50" r="6"/></svg>';
    const dot = this.dot = document.createElement('i'); dot.className = 'rlsnap'; dot.hidden = true;
    v.el.append(dot, el);
    this.cv = el.querySelector('canvas'); this.cx = this.cv.getContext('2d');
    const c = v.renderer.domElement;
    c.addEventListener('pointerleave', () => this.hide());
    c.addEventListener('pointerdown', () => this.hide(true));
    c.addEventListener('pointerup', e => { if (this.v.measuring) this.move(e); });
    c.addEventListener('wheel', () => { if (this.last) requestAnimationFrame(() => this.last && this.move(this.last)); }, { passive: true });
  }
  static usable(e) { return e.pointerType === 'mouse' && !document.documentElement.classList.contains('kapp') && !document.body.classList.contains('kapp'); }
  hide(keep) { if (!keep) this.last = null; this.el.hidden = true; this.dot.hidden = true; }
  move(e) {
    if (!Loupe.usable(e) || e.type === 'pointermove' && e.buttons) { this.hide(); return; }
    this.last = { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType };
    if (this.wait) return;
    this.wait = true;
    requestAnimationFrame(() => { this.wait = false; if (this.last && this.v.measuring && !this.v._dead) this.draw(this.last); });
  }
  draw(e) {
    const v = this.v, R = v.renderer, c = R.domElement, r = c.getBoundingClientRect(), W = r.width, H = r.height;
    if (W < D || H < D) return;
    const p = v._measureHit(e), snap = !!(p && p.snap);
    if (v._mA && p) v._drawTemp(v._mA, p, true);
    let x = e.clientX - r.left, y = e.clientY - r.top;
    if (snap) { const q = p.clone().project(v.camera); x = (q.x + 1) / 2 * W; y = (1 - q.y) / 2 * H; }
    // крупный кадр — в левый нижний угол холста
    const px = R.getPixelRatio(), n = Math.round(D * px), s = D / ZOOM, tmp = v._mTemp, was = tmp && tmp.visible, cam = v.camera;
    if (tmp) tmp.visible = false;
    cam.setViewOffset(W, H, x - s / 2, y - s / 2, s, s);
    R.setScissorTest(true); R.setScissor(0, 0, D, D); R.setViewport(0, 0, D, D);
    try {
      R.render(v.scene, cam);
      if (this.cv.width !== n) this.cv.width = this.cv.height = n;
      this.cx.clearRect(0, 0, n, n); this.cx.drawImage(c, 0, c.height - n, n, n, 0, 0, n, n);
    } finally {
      cam.clearViewOffset(); R.setScissorTest(false); R.setViewport(0, 0, W, H);
      if (tmp) tmp.visible = was;
      v.render();
    }
    const px0 = e.clientX - r.left, py0 = e.clientY - r.top, up = py0 - GAP - D >= 4;    // у верхнего края — под курсором
    this.el.style.transform = `translate(${Math.min(Math.max(px0 - D / 2, 4), W - D - 4).toFixed(1)}px, ${(up ? py0 - GAP - D : py0 + GAP).toFixed(1)}px)`;
    this.el.classList.toggle('snap', snap); this.el.hidden = false;
    this.dot.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; this.dot.hidden = !snap;
  }
}
