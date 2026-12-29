// Облицовка пласти (в Базисе — «пластик» на панели): своя текстура на той стороне, где она наклеена.
// Сетка детали уже содержит её толщину: основа лежит между 0 и t, всё, что выше t или ниже 0, — облицовка.
import * as THREE from 'three';
const E = 0.05;

// Слои облицовки по сетке: [{ up, lo, hi, m, o }]. clads — [{ m, t, o }] в порядке Базиса (в старых моделях — только имена).
export function cladLayers(p) {
  const cl = (p.clad || (p.plast || []).map(m => ({ m }))).filter(c => c && c.m), M = p.mesh, t = Math.abs(p.t || 0);
  if (!cl.length || !M || !M.v || !M.f || !(t > 0) || cl.length > 6) return [];
  let z0 = Infinity, z1 = -Infinity; for (let i = 2; i < M.v.length; i += 3) { const z = M.v[i]; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const H = Math.max(0, z1 - t), h = Math.max(0, -z0); if (H <= E && h <= E) return [];
  // какая сторона встречается в сетке первой — при равных толщинах это первая облицовка
  let first = 1; for (const i of M.f) { const z = M.v[i * 3 + 2]; if (z > t + E) { first = 1; break; } if (z < -E) { first = 0; break; } }
  let best = null;
  for (let k = 0; k < 1 << cl.length; k++) {
    const up = cl.map((_, i) => ((k >> i) & 1) === 1), n = up.filter(Boolean).length; if ((H > E) !== (n > 0) || (h > E) !== (n < cl.length)) continue;
    const sum = s => cl.reduce((a, c, i) => a + (up[i] === s ? +c.t || 0 : 0), 0), known = cl.every(c => c.t > 0);
    const err = (known ? Math.abs(sum(true) - H) + Math.abs(sum(false) - h) : 0) + (up[0] === !!first ? 0 : 0.01); if (!best || err < best.err) best = { err, up };
  }
  if (!best) best = { up: cl.map(() => H > E) };          // облицовок больше, чем сторон в сетке, — все на одной
  const out = [];
  for (const s of [true, false]) {
    const L = cl.filter((_, i) => best.up[i] === s), T = s ? H : h; if (!L.length || T <= E) continue; const sum = L.reduce((a, c) => a + (+c.t || 0), 0); let q = 0;
    L.forEach((c, i) => { const w = sum > 0 && L.every(x => x.t > 0) ? c.t / sum * T : T / L.length, a = q, b = i === L.length - 1 ? T : q + w; q = b; out.push({ up: s, lo: s ? t + a : -b, hi: s ? t + b : -a, m: c.m, o: c.o || 0 }); });
  }
  return out;
}

// Кусок готовой поверхности детали, лежащий в слое; swap — повернуть рисунок на 90°
export function cladGeo(geo, l, swap) {
  const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, pos = [], nor = [], uv = [];
  for (let i = 0; i + 2 < P.count; i += 3) {
    const z = [P.getZ(i), P.getZ(i + 1), P.getZ(i + 2)], a = Math.min(...z), b = Math.max(...z);
    if (a < l.lo - E || b > l.hi + E || (l.up ? b <= l.lo + E : a >= l.hi - E)) continue;
    for (let j = i; j < i + 3; j++) { pos.push(P.getX(j), P.getY(j), P.getZ(j)); nor.push(N.getX(j), N.getY(j), N.getZ(j)); if (U) { const u = U.getX(j), v = U.getY(j); if (swap) uv.push(v, -u); else uv.push(u, v); } }
  }
  if (!pos.length) return null; const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); if (U) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// Накладка поверх детали. Вид (рентген, подсветка, разрез, прозрачность) каждый кадр берёт у самой детали.
export function cladMesh(it, geo, look) {
  const mt0 = new THREE.MeshStandardMaterial({ color: look.map ? '#ffffff' : look.col, map: look.map, roughness: look.r, metalness: look.m, envMapIntensity: look.e, transparent: true, opacity: 1, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 0 });
  const o = new THREE.Mesh(geo, mt0), c = new THREE.Color(); o.receiveShadow = true; o.renderOrder = 1; o.raycast = () => {}; o.userData.clad = true; o.userData.host = it; o.userData.look = look;
  o.onBeforeRender = () => {
    const s = it.mesh.material, mt = o.material, fin = o.userData.fin; if (!s || !s.isMeshStandardMaterial) return;
    const own = s.map === it.map && s.color.equals(c.set(it.base)), flat = !own && !s.map && s.color.equals(c.set(it.flat)), map = own && !(fin && fin.noMap) ? look.map : null;
    if (mt.map !== map) { mt.map = map; mt.needsUpdate = true; }
    if (own) mt.color.set(look.map ? '#ffffff' : look.col); else if (flat) mt.color.set(look.col); else mt.color.copy(s.color);
    mt.opacity = s.opacity / (it.baseOp || 1) * (own ? (fin ? fin.op : look.op) : 1); if (mt.opacity > 1) mt.opacity = 1; mt.depthWrite = s.depthWrite; mt.emissive.copy(s.emissive); mt.emissiveIntensity = s.emissiveIntensity;
    if (mt.clippingPlanes !== s.clippingPlanes) { mt.clippingPlanes = s.clippingPlanes; mt.clipIntersection = s.clipIntersection; mt.needsUpdate = true; }
  };
  return o;
}
