// Выноски с номерами позиций поверх 3D (кнопка «Позиции»). Номер — позиция из Базиса; если в модели позиций нет — номер по порядку,
// как в «Деталировке». Подписываются детали, которые видно: какие — считается по кадру, где каждая деталь закрашена своим номером.
// Точка выноски стоит на видимом месте детали и едет вместе с ней; список пересчитывается, когда вид остановился.
import * as THREE from 'three';
import { hierPos } from './model.js';

const E = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const VS = 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', FS = 'uniform vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }';
const MAX = 260;
const DIRS = [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1.2], [1.3, 0], [-1.3, 0], [0, 1.2]];

export class PosCalls {
  constructor(v) {
    this.v = v; this.opt = { size: 1, color: '#22c55e', once: false }; this.list = []; this.mats = new Map();
    this.el = document.createElement('div'); this.el.className = 'bncall poscall'; v.el.appendChild(this.el);
  }
  drop() { clearTimeout(this.t); this.dead = true; this.el.remove(); for (const m of this.mats.values()) m.dispose(); this.mats.clear(); if (this.rt) this.rt.dispose(); }
  // Подпись детали; '' — нет позиции
  label(p) { return this.byPos ? hierPos(p) || '' : p.n != null ? String(p.n) : ''; }
  reset() {
    const own = this.v.items.filter(it => it.part && !it.part.buy && it.cat !== 'room').map(it => it.part);
    this.byPos = own.some(p => hierPos(p)); this.pick(); this.draw(); return this.list.length;
  }
  hiddenNow() { const v = this.v; return v._shooting || v.buildState || !v.el.clientWidth; }
  tick() {
    if (this.dead || this.busy) return;
    this.draw(); clearTimeout(this.t);
    const go = () => { if (!this.dead) { this.pick(); this.draw(); } };
    if (performance.now() - (this.at || 0) > 900) this.t = setTimeout(go, 0); else this.t = setTimeout(go, 160);      // долго крутят — обновляем и на ходу
  }
  shown() { return this.v.items.filter(it => it.obj.visible && it.mesh && it.mesh.visible && !it.dim && it.part && !it.part.buy && it.cat !== 'room' && it.box && !it.box.isEmpty() && this.label(it.part)); }
  // Какие детали видно и где на них поставить точку
  pick() {
    this.at = performance.now(); if (this.hiddenNow()) { this.list = []; return; }
    const v = this.v, seeAll = v.xray || v.colorMode === 'xray' || v.colorMode === 'wire' || v.colorMode === 'half', its = this.shown();
    let out = [];
    if (seeAll) {
      const c = new THREE.Vector3();
      out = its.map(it => { it.mesh.geometry.computeBoundingBox(); it.mesh.geometry.boundingBox.getCenter(c); return { it, at: it.obj.worldToLocal(it.mesh.localToWorld(c.clone())), n: (it.part.L || 1) * (it.part.W || 1) }; });
    } else out = this.byFrame(its);
    out.sort((a, b) => b.n - a.n);
    if (this.opt.once) { const seen = new Set(); out = out.filter(x => { const k = (x.it.part.block || '') + '|' + this.label(x.it.part); return !seen.has(k) && seen.add(k); }); }
    this.list = out.slice(0, MAX); this.places = null;
  }
  byFrame(its) {
    const v = this.v, r = v.renderer, k = Math.min(1, 640 / Math.max(v.el.clientWidth, v.el.clientHeight)), W = Math.max(2, Math.round(v.el.clientWidth * k)), H = Math.max(2, Math.round(v.el.clientHeight * k));
    if (!this.rt || this.rt.width !== W || this.rt.height !== H) { if (this.rt) this.rt.dispose(); this.rt = new THREE.WebGLRenderTarget(W, H); }
    const idx = new Map(its.map((it, i) => [it, i + 1])), keep = [], hid = [], buf = new Uint8Array(W * H * 4), bg = v.scene.background;
    const mat = id => { let m = this.mats.get(id); if (!m) { m = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Vector3((id & 255) / 255, (id >> 8 & 255) / 255, (id >> 16 & 255) / 255) } }, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide }); this.mats.set(id, m); } return m; };
    this.busy = true;
    try {
      const mesh = new Map(v.items.filter(it => it.mesh).map(it => [it.mesh, it]));
      v.scene.traverseVisible(o => {
        const it = mesh.get(o);
        if (it) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!idx.has(it) && m.transparent && m.opacity < 0.9) hid.push(o); else { keep.push([o, o.material]); } }
        else if (o.isMesh || o.isLine || o.isSprite || o.isPoints) hid.push(o);          // рёбра, размеры, пол, крепёж — не мешают
      });
      const lay = hid.map(o => [o, o.layers.mask]); for (const [o] of lay) o.layers.mask = 0;
      for (const [o] of keep) o.material = mat(idx.get(mesh.get(o)) || 0);
      v.scene.background = null; const t0 = r.getRenderTarget(), ca = r.getClearAlpha(), cc = r.getClearColor(new THREE.Color()), sh = r.shadowMap.autoUpdate;
      try { r.shadowMap.autoUpdate = false; r.setClearColor(0x000000, 0); r.setRenderTarget(this.rt); r.clear(); r.render(v.scene, v.camera); r.readRenderTargetPixels(this.rt, 0, 0, W, H, buf); }
      finally { r.setRenderTarget(t0); r.setClearColor(cc, ca); r.shadowMap.autoUpdate = sh; v.scene.background = bg; for (const [o, m] of lay) o.layers.mask = m; for (const [o, m] of keep) o.material = m; }
    } finally { this.busy = false; }
    const S = new Map();
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
      const id = buf[i] | buf[i + 1] << 8 | buf[i + 2] << 16; if (!id) continue;
      let s = S.get(id); if (!s) S.set(id, s = { n: 0, x: 0, y: 0, d: Infinity }); s.n++; s.x += x; s.y += y;
    }
    for (const s of S.values()) { s.x /= s.n; s.y /= s.n; }
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {            // ближайшая к середине точка самой детали
      const id = buf[i] | buf[i + 1] << 8 | buf[i + 2] << 16, s = id && S.get(id); if (!s) continue;
      const d = (x - s.x) ** 2 + (y - s.y) ** 2; if (d < s.d) { s.d = d; s.px = x; s.py = y; }
    }
    const rc = new THREE.Raycaster(), P = new THREE.Vector2(), out = [];
    for (const [id, s] of S) {
      const it = its[id - 1]; if (!it || s.n < 6) continue;
      rc.setFromCamera(P.set((s.px + 0.5) / W * 2 - 1, (s.py + 0.5) / H * 2 - 1), v.camera);
      const h = rc.intersectObject(it.mesh, false)[0]; if (!h) continue;
      out.push({ it, at: it.obj.worldToLocal(h.point.clone()), n: s.n });
    }
    return out;
  }
  draw() {
    const v = this.v, el = this.el, hide = this.hiddenNow(); el.hidden = hide; if (hide) return;
    const W = v.el.clientWidth, H = v.el.clientHeight, k = this.opt.size || 1, fs = Math.round(12 * k), bh = fs + 7, q = new THREE.Vector3(), first = !this.places, used = [], pts = [];
    if (first) this.places = new Map();
    v.camera.updateMatrixWorld();
    for (const c of this.list) {
      if (!c.it.obj.visible) continue;
      q.copy(c.at); c.it.obj.updateWorldMatrix(true, false); c.it.obj.localToWorld(q).project(v.camera); if (Math.abs(q.z) > 1) continue;
      const x = (q.x + 1) / 2 * W, y = (1 - q.y) / 2 * H; if (x < 2 || x > W - 2 || y < 2 || y > H - 2) continue;
      pts.push({ c, x, y, t: this.label(c.it.part) });
    }
    const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    let svg = '', html = ''; const col = this.opt.color, lost = [];
    for (const p of pts) {
      const w = p.t.length * fs * 0.62 + 10; let place = this.places.get(p.c);
      if (first) {
        place = null; const r0 = 15 + 5 * k;
        for (let ring = 0; ring < 4 && !place; ring++) for (const [dx, dy] of DIRS) {
          const R = r0 + ring * (bh + 3), cx = dx * (R + (dx ? w / 2 : 0)), cy = dy * R, b = [p.x + cx - w / 2 - 1, p.y + cy - bh / 2 - 1, p.x + cx + w / 2 + 1, p.y + cy + bh / 2 + 1];
          if (b[0] < 0 || b[1] < 0 || b[2] > W || b[3] > H || used.some(u => hit(u, b))) continue;
          used.push(b); place = [cx, cy]; break;
        }
        if (!place) { lost.push(p); continue; }
        this.places.set(p.c, place);
      }
      if (!place) continue;
      const X = p.x + place[0], Y = p.y + place[1];
      svg += `<path d="M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${X.toFixed(1)} ${Y.toFixed(1)}"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(2.2 * Math.max(1, k)).toFixed(1)}"/>`;
      html += `<div class="psc" style="transform:translate(${X.toFixed(1)}px,${Y.toFixed(1)}px) translate(-50%,-50%);font-size:${fs}px">${E(p.t)}</div>`;
    }
    el.style.setProperty('--pc', col); this.lost = lost.length;
    el.innerHTML = `<svg width="${W}" height="${H}">${svg}</svg>${html}`;
  }
}
