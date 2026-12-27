// «Лицом к зрителю»: цифры размеров в 3D всегда повёрнуты к камере, а сами размеры встают на видимую сторону изделия.
// Настройка dimOpts.face (по умолчанию включена). В снимках для чертежей размеры не участвуют — там ничего не меняется.
import * as THREE from 'three';

const V3 = THREE.Vector3, v = new V3(), x = new V3(), y = new V3(), r = new V3(), u = new V3(), p = new V3(), q = new V3(), M = new THREE.Matrix4(), P = new THREE.Matrix4();
export const faceOn = o => !(o && o.face === false);

// Глубину цифры считаем по её опорной точке, придвинутой к камере на пол-ширины: повёрнутая цифра не «тонет» в фасаде,
// но если размер закрыт другой деталью — по-прежнему не видна.
export function faceMat(m) {
  const near = m.userData.near = { value: new V3() }, on = m.userData.on = { value: 0 };
  m.onBeforeCompile = s => {
    s.uniforms.uNear = near; s.uniforms.uFace = on;
    s.vertexShader = 'uniform vec3 uNear;\nuniform float uFace;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      if (uFace > 0.5) { vec4 fA = projectionMatrix * viewMatrix * vec4(uNear, 1.0); if (fA.w > 0.0) gl_Position.z = fA.z / fA.w * gl_Position.w; }`);
  };
  m.customProgramCacheKey = () => 'kontur-face';
  return m;
}

// Цифра f = { pos, tx, ty, w, h }: ось текста — вдоль линии размера, как она видна на экране.
function turn(o, cam) {
  const f = o.userData.face, par = o.parent;
  p.copy(f.pos).applyMatrix4(par.matrixWorld);
  if (cam.isOrthographicCamera) cam.getWorldDirection(v).negate(); else v.copy(cam.position).sub(p).normalize();
  r.setFromMatrixColumn(cam.matrixWorld, 0); u.setFromMatrixColumn(cam.matrixWorld, 1);
  x.copy(f.tx).transformDirection(par.matrixWorld); x.addScaledVector(v, -x.dot(v));
  if (x.length() < 0.3) x.copy(r).addScaledVector(v, -r.dot(v));      // смотрим вдоль линии — цифра по горизонтали экрана
  x.normalize(); y.crossVectors(v, x);
  const up = y.dot(u); if (up < -0.05 || (Math.abs(up) <= 0.05 && x.dot(u) < 0)) { x.negate(); y.negate(); }
  // Отступ от линии держим на экране: линия под углом не должна проходить по цифре
  q.copy(f.off).transformDirection(par.matrixWorld);
  const d = f.off.length(); if (d > 0.5) { const s = q.dot(y) >= 0 ? 1 : -1; p.addScaledVector(q, -d).addScaledVector(y, s * Math.max(d, f.h * 0.6)); }
  M.makeBasis(x, y, v).setPosition(p);
  o.matrix.multiplyMatrices(P.copy(par.matrixWorld).invert(), M); o.matrixWorld.copy(M);
  const ud = o.material.userData; if (ud.near) { ud.near.value.copy(p).addScaledVector(v, f.w / 2 + f.h / 2 + d + 6); ud.on.value = 1; }
}
function flat(o) { const f = o.userData.face; o.matrix.copy(f.base); o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, f.base); if (o.material.userData.on) o.material.userData.on.value = 0; }

export function faceLabels(vw) {
  const on = faceOn(vw.dimOpts) && !vw._shooting;
  for (const g of [vw.dimGroup, vw.innerGroup, vw.facGroup]) {
    if (!g || !g.visible || !g.parent) continue;
    g.updateMatrixWorld();
    g.traverse(o => { if (o.userData.face) { if (on) turn(o, vw.camera); else { flat(o); o.visible = true; } } });
  }
  if (on && !vw._faceT) vw._faceT = setTimeout(() => { vw._faceT = 0; cover(vw); }, 160);
}
// Размер закрыт другой деталью (глубина шкафа под столешницей) — цифру прячем целиком, а не кусками.
const ray = new THREE.Raycaster();
function cover(vw) {
  if (vw._dead || vw._shooting || !faceOn(vw.dimOpts)) return;
  const solid = m => { const k = Array.isArray(m) ? m[0] : m; return !k || !k.transparent || k.opacity > 0.9; };
  let list = null, ch = false; const cam = vw.camera, o0 = new V3(), d = new V3();
  for (const g of [vw.dimGroup, vw.innerGroup]) {
    if (!g || !g.visible || !g.parent) continue;
    g.traverse(o => {
      if (!o.userData.face) return;
      let vis = true;
      if (o.material.depthTest) {
        list = list || vw.items.filter(it => it.obj.visible && !it.dim && solid(it.mesh.material)).map(it => it.mesh);
        p.copy(o.userData.face.pos).sub(o.userData.face.off).applyMatrix4(o.parent.matrixWorld);
        if (cam.isOrthographicCamera) { cam.getWorldDirection(d); o0.copy(p).addScaledVector(d, -cam.far / 2); } else { o0.copy(cam.position); d.copy(p).sub(o0).normalize(); }
        ray.set(o0, d); ray.near = 0; ray.far = Math.max(o0.distanceTo(p) - 4, 0);
        vis = !ray.intersectObjects(list, false).length;
      }
      if (o.visible !== vis) { o.visible = vis; ch = true; }
    });
  }
  if (ch) vw.render();
}

// С какой стороны смотрим. Переключается с запасом, чтобы размеры не прыгали у границы. fx — слева, fz — сзади.
export function viewSide(vw) {
  const s = vw._side || (vw._side = { fx: false, fz: false, px: false, nx: false, nz: false });
  if (!faceOn(vw.dimOpts)) { const was = s.fx || s.fz || s.px || s.nx || s.nz; s.fx = s.fz = s.px = s.nx = s.nz = false; return was; }
  vw.camera.getWorldDirection(v).negate(); const l = Math.hypot(v.x, v.z); if (l < 0.12) return false;      // почти сверху — не трогаем
  const X = v.x / l, Z = v.z / l, key = [s.fx, s.fz, s.px, s.nx, s.nz].join(), hy = (cur, val, a, b) => val < a ? true : val > b ? false : cur;
  s.fx = hy(s.fx, X, -0.35, -0.12); s.fz = hy(s.fz, Z, -0.2, -0.05);
  s.px = hy(s.px, X, -0.2, -0.05); s.nx = hy(s.nx, -X, -0.2, -0.05); s.nz = hy(s.nz, -Z, -0.2, -0.05);      // шкаф лицом вправо, влево, назад — и смотрим ему в спину
  return key !== [s.fx, s.fz, s.px, s.nx, s.nz].join();
}
// Лицо шкафа, на котором рисовать размеры: смотрим сзади — задняя сторона.
export function sideFront(vw, fr) {
  const s = vw._side; if (!s) return fr;
  const back = fr.axis === 'z' ? (fr.sign > 0 ? s.fz : s.nz) : fr.sign > 0 ? s.px : s.nx;
  return back ? { ...fr, sign: -fr.sign } : fr;
}
// Общие и последовательные размеры: отражаем на видимую сторону габарита B.
export function sideOut(vw, B, p1, p2, off, n) {
  const s = vw._side; if (!s || !B || !(s.fx || s.fz)) return;
  const d = u.copy(p2).sub(p1), k = Math.abs(d.y) > Math.abs(d.x) && Math.abs(d.y) > Math.abs(d.z) ? 'y' : Math.abs(d.x) > Math.abs(d.z) ? 'x' : 'z';
  if (s.fx && k !== 'x') { for (const t of [p1, p2]) t.x = B.min.x + B.max.x - t.x; off.x = -off.x; }
  if (s.fz && k !== 'z') { for (const t of [p1, p2]) t.z = B.min.z - 1.5; n.z = -n.z; }
}
