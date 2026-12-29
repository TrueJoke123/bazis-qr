// «Студия»: живой 3D как на фотографии — мягкие тени, свет сбоку, включённая подсветка, цвета и текстуры без искажений.
// Мощное устройство: ещё и затенение в углах и стыках (GTAO). Слабое (телефон) — без него и с лёгкими тенями.
// Пока вид крутят, рисуем проще; остановились — через миг полное качество.
import * as THREE from 'three';
import { roomPaint, hdrTexture } from './photo.js';

export const weakDevice = () => { const n = navigator; return matchMedia('(pointer: coarse)').matches || (n.deviceMemory && n.deviceMemory <= 4) || (n.hardwareConcurrency && n.hardwareConcurrency <= 4); };

export class Studio {
  constructor(v, lite) { this.v = v; this.lite = lite; this.on = false; this.held = false; this.slow = 0; this.last = 0; this.lag = 0; this.pr = lite ? Math.min(devicePixelRatio, 1.5) : v.renderer.getPixelRatio(); this.low = lite ? Math.min(1, this.pr) : this.pr; }

  async start() {
    const v = this.v, r = v.renderer;
    if (!this.lite) {
      try {
        const A = 'three/addons/postprocessing/';
        const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { OutputPass }] = await Promise.all([import(A + 'EffectComposer.js'), import(A + 'RenderPass.js'), import(A + 'GTAOPass.js'), import(A + 'OutputPass.js')]);
        const sz = r.getSize(new THREE.Vector2()), comp = new EffectComposer(r, new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 }));
        const ao = new GTAOPass(v.scene, v.camera, 16, 16), span = Math.max(v.bbox.getSize(new THREE.Vector3()).length(), 500);
        ao.updateGtaoMaterial({ radius: Math.min(Math.max(span * 0.012, 40), 140), distanceExponent: 1.6, thickness: 25, scale: 1.3, samples: 16 });
        ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
        comp.addPass(new RenderPass(v.scene, v.camera)); comp.addPass(ao); comp.addPass(new OutputPass());
        this.comp = comp; this.ao = ao; this.size(sz.x, sz.y);
      } catch (e) { console.warn('studio', e); this.lite = true; }   // дополнения не загрузились — простой вариант
    }
    // Что отражается в глянце и зеркалах: фотостудия с окнами света, а не ровная серая комната
    try {
      const t = hdrTexture({ m: 'studio', r: 0 }, Math.PI / 2, new THREE.Color(1, 1, 1)), h = new Uint16Array(t.image.data.length);
      for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(t.image.data[i]);
      const e = new THREE.DataTexture(h, t.image.width, t.image.height, THREE.RGBAFormat, THREE.HalfFloatType); e.mapping = t.mapping; e.minFilter = e.magFilter = THREE.LinearFilter; e.wrapS = THREE.RepeatWrapping; e.needsUpdate = true;
      const pm = new THREE.PMREMGenerator(r); this.env = pm.fromEquirectangular(e); pm.dispose(); e.dispose(); t.dispose();
    } catch (e) { console.warn('studio env', e); }
    if (v._dead || this.dead) return;
    this.oldPr = r.getPixelRatio();
    this.led = !v.glow && v.hasLed();                       // подсветку включили мы — мы и выключим
    this.apply(); this.on = true; v.studio = this; if (this.led) v.setGlow(true);
    this.begin = () => { this.held = true; }; this.end = () => { this.held = false; this.later(); };
    v.controls.addEventListener('start', this.begin); v.controls.addEventListener('end', this.end);
    if (this.lite) r.setPixelRatio(this.pr);
    v._applyBg(); v.applyVisibility();
  }
  stop() {
    this.dead = true; if (!this.on) return;
    const v = this.v; clearTimeout(this.t); this.on = false; v.studio = null;
    v.controls.removeEventListener('start', this.begin); v.controls.removeEventListener('end', this.end);
    this.restore(); v.renderer.setPixelRatio(this.oldPr);
    if (this.led) v.setGlow(false);
    if (this.comp) { this.ao.dispose(); this.comp.dispose(); this.comp = null; }
    if (this.env) this.env.dispose();
    for (const k in this.bgs || {}) this.bgs[k].dispose();
    v._applyBg(); v.applyVisibility();
  }

  // Свет студии ставится и снимается целиком: чертежи и документы снимаются в обычном свете (pause / resume)
  apply() {
    const v = this.v, r = v.renderer, s = v.sun, sh = s.shadow, bb = v.bbox, c = v.center, span = Math.max(...bb.getSize(new THREE.Vector3()).toArray(), 100);
    this.keep = { map: v.scene.environment, env: v.scene.environmentIntensity, hemi: v.hemi.intensity, sun: s.intensity, sc: s.color.getHex(), fill: v.fill.intensity, fc: v.fill.color.getHex(), pos: s.position.clone(), fp: v.fill.position.clone(), cast: s.castShadow, nb: sh.normalBias, b: sh.bias, ms: sh.mapSize.x, g: v.ground && v.ground.visible, go: v.ground && v.ground.material.opacity, grid: v.grid && v.grid.visible, au: r.shadowMap.autoUpdate };
    const led = v.hasLed();
    if (this.env) v.scene.environment = this.env.texture;
    v.scene.environmentIntensity = led ? 0.62 : 0.78; v.hemi.intensity = led ? 0.45 : 0.6;
    s.intensity = led ? 2 : 2.35; s.color.set(0xfff6ea); s.position.set(c.x + span * 0.95, bb.max.y + span * 0.75, c.z + span * 1.05);   // окно справа спереди
    v.fill.intensity = 0.5; v.fill.color.set(0xeaf1ff); v.fill.position.set(-1, 0.5, 0.7);
    s.castShadow = true; sh.normalBias = 4; sh.bias = -0.0004; sh.radius = this.lite ? 2.5 : 4; this.map(this.lite ? 1024 : 2048); this.type(THREE.PCFShadowMap);   // этот вид теней умеет мягкий край
    if (v.ground) { v.ground.visible = !v.podiumOn; v.ground.material.opacity = 0.34; }
    if (v.grid) v.grid.visible = false;
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;   // тени пересчитываем, только когда что-то сдвинулось
    v.realistic = true; for (const it of v.items) v._surface(it); if (v.glowLights) v._glowPaint();
  }
  restore() {
    const v = this.v, k = this.keep, s = v.sun, r = v.renderer; if (!k) return; this.keep = null; v.scene.environment = k.map;
    v.scene.environmentIntensity = k.env; v.hemi.intensity = k.hemi; s.intensity = k.sun; s.color.setHex(k.sc); s.position.copy(k.pos);
    v.fill.intensity = k.fill; v.fill.color.setHex(k.fc); v.fill.position.copy(k.fp);
    s.castShadow = v.shadows; s.shadow.normalBias = k.nb; s.shadow.bias = k.b; s.shadow.radius = 1; this.map(k.ms); this.type(THREE.PCFSoftShadowMap);
    if (v.ground) { v.ground.visible = v.shadows; v.ground.material.opacity = k.go; }
    if (v.grid) v.grid.visible = this.grid != null ? this.grid : k.grid;
    r.shadowMap.autoUpdate = k.au; r.shadowMap.needsUpdate = true;
    v.realistic = false; for (const it of v.items) { it.mesh.castShadow = true; v._surface(it); } if (v.glowLights) v._glowPaint();
  }
  // Фон студии: светлее в середине, темнее к краям; лёгкое зерно — чтобы не было видно полос
  backdrop(dark) {
    const k = dark ? 'd' : 'l'; this.bgs = this.bgs || {}; if (this.bgs[k]) return this.bgs[k];
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), G = g.createRadialGradient(256, 270, 20, 256, 256, 380);
    for (const [a, x] of dark ? [[0, '#57565a'], [0.55, '#38373a'], [1, '#1c1c1e']] : [[0, '#efece8'], [0.55, '#dedad4'], [1, '#b9b4ac']]) G.addColorStop(a, x);
    g.fillStyle = G; g.fillRect(0, 0, 512, 512); const d = g.getImageData(0, 0, 512, 512);
    for (let i = 0; i < d.data.length; i += 4) { const n = Math.random() * 3 - 1.5; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
    g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return this.bgs[k] = t;
  }
  pause() { if (!this.on || this.off) return false; clearTimeout(this.t); this.off = true; this.restore(); return true; }
  resume() { this.off = false; this.apply(); this.v._applyBg(); this.v.applyVisibility(); }
  type(t) { const r = this.v.renderer; if (r.shadowMap.type === t) return; r.shadowMap.type = t; this.v.scene.traverse(o => { for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.needsUpdate = true; }); }
  map(n) { const sh = this.v.sun.shadow; if (sh.mapSize.x === n) return; sh.mapSize.set(n, n); if (sh.map) { sh.map.dispose(); sh.map = null; } }

  // После applyVisibility: стекло и полупрозрачное теней не бросает, стены — светлая краска, а не серая плёнка из Базиса
  sync() {
    const v = this.v; if (this.off) return;
    const paint = v.colorMode === 'color' && !v.buildState && !v.mark;
    for (const it of v.items) {
      const m = it.mesh.material, c = paint && it.obj.visible && !it.dim && roomPaint(it);
      if (c) { m.color.copy(c); m.opacity = 1; m.depthWrite = true; }
      it.mesh.castShadow = m.opacity > 0.6 && it.cat !== 'room';
    }
    v.renderer.shadowMap.needsUpdate = true;
  }
  moved() { this.v.renderer.shadowMap.needsUpdate = true; }

  size(w, h) { if (!this.comp) return; this.comp.setPixelRatio(Math.min(this.v._shooting || w * h > 4e6 ? 1 : this.pr, Math.sqrt(5e6 / (w * h)))); this.comp.setSize(w, h); }
  // Кадр. fast — кадр движения: без затенения стыков, на телефоне ещё и мельче
  draw(fast) {
    const v = this.v, r = v.renderer, plain = () => r.render(v.scene, v.camera);
    if (this.off || v._shooting) return plain();
    if (fast || this.held) {
      // кадры движения идут реже 30 в секунду — рисуем их мельче, но не мельче 0,6
      const t = performance.now(), dt = t - this.last; this.last = t;
      if (dt < 250) { this.lag = this.lag * 0.8 + dt * 0.2; if (this.lag > 34 && this.low > 0.6) { this.low = Math.max(0.6, this.low * 0.8); this.lag = 20; } }
      if (r.getPixelRatio() !== this.low) r.setPixelRatio(this.low);
      plain(); this.later(); return;
    }
    if (this.comp && !(v.section && v.section.sec)) {
      const t = performance.now(); this.comp.render();
      if (this.slow >= 0 && this.slow < 3) {                // первые кадры меряем: видеокарта не тянет — переходим на простой вариант
        const px = new Uint8Array(4); r.getContext().readPixels(0, 0, 1, 1, 6408, 5121, px);
        if (this.slow++ && performance.now() - t > 700) this.simple();
      }
    } else plain();
  }
  simple() { this.lite = true; if (this.comp) { this.ao.dispose(); this.comp.dispose(); this.comp = null; } this.pr = Math.min(this.pr, 1.5); this.map(1024); this.later(); }
  later() { clearTimeout(this.t); this.t = setTimeout(() => { if (!this.on || this.off || this.held) return; const r = this.v.renderer; if (r.getPixelRatio() !== this.pr) r.setPixelRatio(this.pr); this.v.render(); }, 180); }
}
