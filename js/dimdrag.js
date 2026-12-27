// Перемещение размеров в 3D: потянуть за цифру или линию мышью или пальцем.
// Размер = группа с описанием { key, a, b, w, n, paint }: a–b — концы линии, w — куда линию можно отодвинуть,
// n — нормаль плоскости, в которой размер лежит. Сдвиг хранится в viewer.dimPos[key] = [поперёк линии, цифра вдоль линии, поверх деталей], мм.
// Третье число 1 — размер поставили туда, где его закрывает деталь: рисуем поверх, иначе он пропал бы и его не вернуть.
import * as THREE from 'three';

const V3 = THREE.Vector3;
// Устойчивый ключ размера по его концам: порядок концов и доли миллиметра не важны.
export const dimKey = (kind, a, b) => kind + ':' + [a, b].map(p => p.toArray().map(Math.round).join(',')).sort().join('/');

export function clearGroup(g) {
  for (const o of g.children.slice()) {
    g.remove(o);
    if (o.geometry && !o.isSprite) o.geometry.dispose();      // у спрайтов геометрия общая
    if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
  }
}

export function bindDimDrag(viewer, host) {
  const cv = viewer.renderer.domElement, ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  let cur = null, replay = false, mine = false;
  const aim = e => {
    const r = cv.getBoundingClientRect();
    v2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(v2, viewer.camera);
    return r;
  };
  const list = () => {
    const out = [];
    for (const g of [viewer.dimGroup, viewer.innerGroup, viewer.fitGroup, viewer.facGroup, viewer.measureGroup])
      if (g && g.visible && g.parent) g.traverse(o => { if (o.userData.dim) out.push(o.userData.dim); });
    return out;
  };
  // Цифра закрыта другой деталью — браться не за что (стекло и полупрозрачное не закрывают).
  const hidden = P => {
    const o = viewer.camera.getWorldPosition(new V3()), d = P.clone().sub(o), len = d.length();
    const rc = new THREE.Raycaster(o, d.normalize(), 0, Math.max(len - 12, 0));
    const solid = m => { const x = Array.isArray(m) ? m[0] : m; return !x || !x.transparent || x.opacity > 0.9; };
    return rc.intersectObjects(viewer.items.filter(it => it.obj.visible && !it.dim && solid(it.mesh.material)).map(it => it.mesh), false).length > 0;
  };
  // Цифра, повёрнутая к зрителю (dimface.js), краем заходит в фасад: видна ли она, решает точка на самой линии.
  const spot = o => { const f = o.userData.face, on = f && o.material.userData.on; return on && on.value ? f.pos.clone().sub(f.off).applyMatrix4(o.parent.matrixWorld) : null; };
  const px = (p, r) => { const q = p.clone().project(viewer.camera); return q.z > 1 ? null : [(q.x + 1) / 2 * r.width, (1 - q.y) / 2 * r.height]; };
  function find(e) {
    const r = aim(e), x = e.clientX - r.left, y = e.clientY - r.top, touch = e.pointerType === 'touch', tol = touch ? 18 : 7;
    let best = null;
    const add = (D, d, P, label, see) => { if (!best || d < best.d) best = { D, d, P, label, see: see || P }; };
    for (const D of list()) {
      for (const o of D.g.children) {
        if ((!o.isSprite && !(o.isMesh && o.material.map)) || !o.visible) continue;
        const hit = ray.intersectObject(o, false)[0], c = new V3().setFromMatrixPosition(o.matrixWorld);
        if (hit) { add(D, 0, hit.point, true, spot(o)); continue; }
        const q = px(c, r); if (!q) continue;
        const d = Math.hypot(q[0] - x, q[1] - y); if (d < tol) add(D, d, c, true, spot(o));
      }
      if (touch || !D.line) continue;                          // пальцем — только за цифру: линия слишком тонкая
      const A = D.g.localToWorld(D.line[0].clone()), B = D.g.localToWorld(D.line[1].clone()), p = px(A, r), q = px(B, r);
      if (!p || !q) continue;
      const vx = q[0] - p[0], vy = q[1] - p[1], L = vx * vx + vy * vy; if (L < 100) continue;
      const k = Math.max(0, Math.min(1, ((x - p[0]) * vx + (y - p[1]) * vy) / L)), d = Math.hypot(p[0] + vx * k - x, p[1] + vy * k - y);
      if (d < 5) { const s = new V3(); ray.ray.distanceSqToSegment(A, B, undefined, s); add(D, d + 8, s, false); }
    }
    return best && (best.D.top || best.D.over || !hidden(best.see)) ? best : null;
  }
  // Точка под курсором в плоскости размера; плоскость видна почти с ребра — берём плоскость экрана.
  const onPlane = (c, e) => { aim(e); return ray.ray.intersectPlane(c.plane, new V3()); };
  function stop() {
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', cancel, true);
    cur = null; mine = false; cv.style.cursor = '';
  }
  function put(D, v) {
    if (v && (v[0] || v[1] || v[2])) viewer.dimPos[D.key] = v; else delete viewer.dimPos[D.key];
    D.repaint(); viewer.render();
  }
  function move(e) {
    if (!cur || e.pointerId !== cur.id) return;
    e.stopPropagation(); e.preventDefault();
    const c = cur, D = c.hit.D;
    if (!c.moved) {
      if (Math.hypot(e.clientX - c.x, e.clientY - c.y) < 5) return;
      c.moved = true;
    }
    if (!D.g.parent) return;                                   // размеры за это время перестроили
    const p = onPlane(c, e); if (!p) return;
    p.sub(c.p0);
    const len = D.a.distanceTo(D.b), h = D.h, lim = Math.max(viewer.bbox.getSize(new V3()).length(), len) * 0.6;
    let W = c.v0[0] + p.dot(D.w), T = c.v0[1] + (c.hit.label ? p.dot(D.along) : 0);
    W = Math.max(-lim, Math.min(lim, W)); T = Math.max(-len / 2 - h * 3, Math.min(len / 2 + h * 3, T));
    if (Math.abs(W) < h * 0.3) W = 0;                          // рядом с исходным местом — прилипает
    if (Math.abs(T) < h * 0.5) T = 0;
    put(D, [Math.round(W), Math.round(T), 1]);                 // пока тянем — поверх всего
  }
  function up(e) {
    if (!cur || e.pointerId !== cur.id) return;
    e.stopPropagation();
    const c = cur; stop();
    if (!c.moved) { if (viewer._pickAt) viewer._pickAt(e); return; }      // просто щёлкнули — выбрать деталь под размером
    const D = c.hit.D, v = viewer.dimPos[D.key];
    if (v && D.g.parent) {
      const o = D.g.children.find(x => x.isSprite || (x.isMesh && x.material.map));
      const shut = (v[0] || v[1]) && !D.top && o && hidden(spot(o) || new V3().setFromMatrixPosition(o.matrixWorld));
      put(D, shut ? [v[0], v[1], 1] : [v[0], v[1]]);
    }
    if (viewer.onDimMove) viewer.onDimMove();
  }
  function cancel(e) { if (cur && e.pointerId === cur.id) { const c = cur; stop(); if (c.moved) put(c.hit.D, c.v0); } }
  host.addEventListener('pointerdown', e => {
    if (replay || e.target !== cv) return;
    if (cur) {                                                 // второй палец — это масштаб: размер на место, оба пальца отдаём камере
      const c = cur; stop(); if (c.moved) put(c.hit.D, c.v0);
      replay = true;
      try { cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: c.id, pointerType: c.type, isPrimary: true, button: 0, buttons: 1, clientX: c.x, clientY: c.y, bubbles: true })); } finally { replay = false; }
      return;
    }
    if (e.button !== 0 || viewer.measuring || viewer._tour || (cv.style.cursor && !mine)) return;
    const hit = find(e); if (!hit) return;
    const D = hit.D, dir = ray.ray.direction, n = Math.abs(dir.dot(D.n)) > 0.2 ? D.n : dir.clone();
    e.stopPropagation(); e.preventDefault();
    cur = { hit, id: e.pointerId, type: e.pointerType, x: e.clientX, y: e.clientY, v0: (viewer.dimPos[D.key] || [0, 0]).slice(), plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, hit.P), moved: false };
    cur.p0 = onPlane(cur, e) || hit.P.clone();
    mine = true; cv.style.cursor = 'grabbing';
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', cancel, true);
  }, true);
  // Подсказка курсором: над размером — «рука».
  let wait = false;
  cv.addEventListener('pointermove', e => {
    if (cur || e.pointerType === 'touch' || e.buttons || wait || viewer.measuring || viewer._tour || (cv.style.cursor && !mine)) return;
    wait = true;
    requestAnimationFrame(() => {
      wait = false; if (cur || (cv.style.cursor && !mine)) return;
      const on = !!find(e); if (on === mine) return;
      mine = on; cv.style.cursor = on ? 'grab' : '';
    });
  });
}
