// Виды для вкладки «Чертёж»: точные проекции модели без перспективы — спереди, слева, сверху, 3/4 — и разрезы.
// Линии — векторные, только видимые; координаты в миллиметрах изделия (x вправо, y вниз), поэтому масштаб на листе настоящий.
// Стены и пол: плоскость разреза ставится сразу перед мебелью, поэтому мебель цела, а стены показаны в разрезе со штриховкой.
import * as THREE from 'three';
import { facadeFaces } from './facadedims.js';
const V3 = (...a) => new THREE.Vector3(...a), AX = ['x', 'y', 'z'];
const corners = b => Array.from({ length: 8 }, (_, i) => V3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z));

// Мебель и помещение: коробки, перёд изделия, шкафы. only — Set деталей (один блок) или null
function scene(v, only, face = 0) {
  const skip = v.docSkip || new Set(), its = v.items.filter(it => !it.part.buy && it.cat !== 'room' && it.box && !it.box.isEmpty() && !skip.has(it.part) && (!only || only.has(it.part)));
  const M = new THREE.Box3(); its.forEach(it => M.union(it.box));
  if (M.isEmpty()) return null;
  const fr = v._blockFront(its, v.facadeSet(), M), f = (fr.axis === 'z' ? V3(0, 0, fr.sign) : V3(fr.sign, 0, 0)).applyAxisAngle(V3(0, 1, 0), face * Math.PI / 2).round(), r = V3(f.z, 0, -f.x), room = v.items.filter(it => it.cat === 'room' && it.box && !it.box.isEmpty());
  return { its, M, f, r, room };
}
// Контуры среза детали в осях листа
function loopsOf(v, c, right, up) {
  const P = V3(), r = [];
  for (const { k, loops } of c.loops) { const p0 = v.section.all.find(x => x.k === k).p; for (const l of loops) r.push(l.map(q => { P[AX[k]] = p0; P[AX[(k + 1) % 3]] = q[0]; P[AX[(k + 2) % 3]] = q[1]; return [P.dot(right), P.dot(up)]; })); }
  return r;
}
// Срез закрывает больше 8 % вида мебели?
function covers(L, q) {
  let hit = 0; const N = 20;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const x = q[0] + (q[2] - q[0]) * (i + 0.5) / N, y = q[1] + (q[3] - q[1]) * (j + 0.5) / N; let on = false;
    for (const l of L) for (let a = 0, b = l.length - 1; a < l.length; b = a++) if (l[a][1] > y !== l[b][1] > y && x < (l[b][0] - l[a][0]) * (y - l[a][1]) / (l[b][1] - l[a][1]) + l[a][0]) on = !on;
    if (on) hit++; }
  return hit > N * N * 0.08;
}
export function planInfo(v, only, face) {
  const s = scene(v, only, face); if (!s) return null; const z = s.M.getSize(V3());
  return { w: Math.abs(z.dot(s.r)), d: Math.abs(z.dot(s.f)), h: z.y, walls: s.room.length > 0 };
}
// Куда разрезать по ширине: середина самого широкого шкафа, чтобы плоскость не попала в стойку
export function planMid(v, only, face) {
  const s = scene(v, only, face); if (!s) return 0; const u = b => { const a = b.min.dot(s.r), c = b.max.dot(s.r); return [Math.min(a, c), Math.max(a, c)]; }, B = new Map(), x0 = u(s.M)[0];
  for (const it of s.its) { const k = it.part.block || '—'; B.has(k) || B.set(k, new THREE.Box3()); B.get(k).union(it.box); }
  const w = [...B.values()].map(u).sort((a, b) => b[1] - b[0] - a[1] + a[0])[0], mid = (w[0] + w[1]) / 2;
  const st = s.its.filter(it => { const q = u(it.box); return q[1] - q[0] < 40; }).map(it => u(it.box)), hit = m => st.some(q => m > q[0] - 5 && m < q[1] + 5);
  for (const d of [0, 60, -60, 130, -130, 220, -220]) if (!hit(mid + d)) return Math.round(mid + d - x0);
  return Math.round(mid - x0);
}

// 3D-виды: [ключ, название, направление взгляда: вправо, вверх, к зрителю]
export const ISO = { isoR: ['3/4 справа', 0.6, 0.5, 1], isoL: ['3/4 слева', -0.6, 0.5, 1], isoBR: ['3/4 сзади справа', 0.6, 0.5, -1], isoBL: ['3/4 сзади слева', -0.6, 0.5, -1], isoTR: ['Сверху справа', 0.45, 1.2, 0.8], isoTL: ['Сверху слева', -0.45, 1.2, 0.8], isoDR: ['Снизу справа', 0.6, -0.5, 1], isoDL: ['Снизу слева', -0.6, -0.5, 1], isoF: ['Прямо, чуть сверху', 0, 0.28, 1] };
// Подсветка деталей: на время снимка у меша свой материал; вид «Чёрно-белый» — картинка, где видна только сама заливка
const hull = l => { l = l.map(p => p.map(v => Math.round(v * 10) / 10)).sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = q => { const r = []; for (const p of q) { while (r.length > 1 && (r[r.length - 1][0] - r[r.length - 2][0]) * (p[1] - r[r.length - 2][1]) - (r[r.length - 1][1] - r[r.length - 2][1]) * (p[0] - r[r.length - 2][0]) <= 0.01) r.pop(); r.push(p); } r.pop(); return r; }; return [...half(l), ...half(l.slice().reverse())]; };
let painted = [];
function paint(l, hl, flat) { for (const it of l) { const m0 = it.mesh.material, c = new THREE.Color(hl[it.part.n]), m = flat ? new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, side: THREE.DoubleSide }); m.toneMapped = false; m.clippingPlanes = m0.clippingPlanes; const cl = (it.clads || []).filter(o => o.visible); cl.forEach(o => { o.visible = false; }); painted.push([it, m0, cl]); it.mesh.material = m; } }
function unpaint() { for (const [it, m, cl] of painted) { it.mesh.material.dispose(); it.mesh.material = m; cl.forEach(o => { o.visible = true; }); } painted = []; }
function tinted(v, l, hl, pic) {
  const ms = new Map(); v.scene.traverse(o => { for (const m of [].concat(o.material || [])) if (!ms.has(m)) { ms.set(m, m.colorWrite); m.colorWrite = false; } });
  try { paint(l, hl, true); v.render(); return pic(); } finally { unpaint(); for (const [m, c] of ms) m.colorWrite = c; }
}
// Вид сверху: след открытого фасада — дверь под 90° с дугой, ящик и откидная дверь — прямоугольник, купе — стрелка вдоль
function swings(v, mine, M, noFac) {
  if (noFac) return []; const seen = new Set(), out = [];
  for (const m of v.facadeMarks()) {
    if (!mine.has(m.part) || !m.type || Math.abs(m.f.n.y) > 0.3) continue; const f = m.f, w = f.u1 - f.u0, h = f.v1 - f.v0, P = (a, d) => V3().addScaledVector(f.u, a).addScaledVector(f.n, f.n1 + d), sg = m.inward ? -1 : 1; let l = null;
    if (m.type === 'door' && (m.side === 'left' || m.side === 'right')) { const a = m.side === 'left' ? f.u0 : f.u1, k = m.side === 'left' ? 1 : -1; l = [P(a, 0)]; for (let i = 0; i <= 14; i++) { const t = Math.PI / 2 * (1 - i / 14); l.push(P(a + k * w * Math.cos(t), sg * w * Math.sin(t))); } }
    else if (m.type === 'door') l = [P(f.u0, 0), P(f.u0, sg * h), P(f.u1, sg * h), P(f.u1, 0)];
    else if (m.type === 'drawer') { const s = M.getSize(V3()), d = Math.min(450, Math.max(150, Math.abs(s.dot(f.n)) * 0.75)); l = [P(f.u0, 0), P(f.u0, d), P(f.u1, d), P(f.u1, 0)]; }
    else if (m.type === 'slide') { const k = m.dir.dot(f.u) >= 0 ? 1 : -1, a = k > 0 ? f.u0 : f.u1, b = a + k * w * 0.8; l = [P(a, 40), P(b, 40), P(b - k * 60, 70), P(b, 40), P(b - k * 60, 10)]; }
    if (!l) continue; const key = l.slice(0, 4).map(p => [p.x, p.z].map(q => Math.round(q / 5)).join()).join('|'); if (seen.has(key)) continue; seen.add(key); out.push({ l });
  }
  return out;
}
const DRAWER = /ящ|нсм|tandem|тандем|legrabox|merivobox|antaro/i;

// o: { view: front|left|top|iso…, only, fac, hw, walls, color, look: ''|half|halfc, cut: мм от левого края / низа / переда (разрез), ex: взрыв-схема 0…2, px,
//      marks: снять и точки деталей (parts), фурнитуру (hwu — список hwPlaced) и блоки, open: знаки открывания (сверху — дуги пунктиром), dir: свой ракурс [вправо, вверх, к зрителю],
//      fd: фасады с размерами, hl: { номер детали: цвет } — подсветка, fast: только быстрая картинка, hit: [x, y] мм вида → какая деталь под точкой }
export function planShot(v, o) {
  const S = scene(v, o.only, o.face); if (!S) return null;
  const { its, M, f, r, room } = S, Y = V3(0, 1, 0), iso = /^iso/.test(o.view), q0 = Array.isArray(o.dir) && o.dir.length === 3 ? ['', ...o.dir] : ISO[o.view] || ISO.isoR, ex = iso && +o.ex || 0;
  // to — к зрителю, right и up — оси листа
  const to = iso ? r.clone().multiplyScalar(q0[1]).addScaledVector(Y, q0[2]).addScaledVector(f, q0[3]).normalize() : o.view === 'left' ? r.clone().negate() : o.view === 'top' ? Y.clone() : f.clone();
  const right = iso ? Y.clone().cross(to).normalize() : o.view === 'left' ? f.clone() : r.clone(), up = iso ? to.clone().cross(right).normalize() : o.view === 'top' ? f.clone().negate() : Y.clone();
  const span = b => { const e = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of corners(b)) { const a = p.dot(right), c = p.dot(up); e[0] = Math.min(e[0], a); e[1] = Math.min(e[1], c); e[2] = Math.max(e[2], a); e[3] = Math.max(e[3], c); } return e; };
  // взрыв-схема: детали разъезжаются от середины модели, кадр — по разъехавшимся
  const away = it => it.center ? it.center.clone().sub(v.center).multiplyScalar(ex) : V3(), boxOf = it => ex ? it.box.clone().translate(away(it)) : it.box, MX = ex ? its.reduce((b, it) => b.union(boxOf(it)), new THREE.Box3()) : M;
  const walls = o.walls && room.length > 0 && !ex, F = span(MX), E = F.slice();
  if (walls && !iso) {                                        // стены целиком, если они не намного шире мебели; иначе — с обрывом
    const R = new THREE.Box3(); room.forEach(it => R.union(it.box)); const q = span(R), W = [F[2] - F[0], F[3] - F[1]];
    for (const i of [0, 1]) { const m = 200 + W[i] * 0.22; E[i] = Math.max(Math.min(F[i], q[i]), F[i] - m); E[i + 2] = Math.min(Math.max(F[i + 2], q[i + 2]), F[i + 2] + m); }
  }
  const swing = o.open && o.view === 'top' && !ex && o.cut == null ? swings(v, new Set(its.map(it => it.part)), M, o.fac === false) : [];   // вид сверху: куда выходят открытые фасады
  for (const m of swing) for (const p of m.l) { const a = p.dot(right), c = p.dot(up); E[0] = Math.min(E[0], a - 6); E[1] = Math.min(E[1], c - 6); E[2] = Math.max(E[2], a + 6); E[3] = Math.max(E[3], c + 6); }
  const pad = iso ? Math.max(E[2] - E[0], E[3] - E[1]) * (walls ? 0.12 : 0.02) : 4; E[0] -= pad; E[1] -= pad; E[2] += pad; E[3] += pad;
  const W = E[2] - E[0], H = E[3] - E[1], ratio = H / W, px = o.px || 2200, size = ratio > 1 ? px / ratio : px;
  const all = MX.clone(); room.forEach(it => all.union(it.box)); const R = all.getSize(V3()).length() + 1000;
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 1, 2 * R + 10), mid = V3().addScaledVector(right, (E[0] + E[2]) / 2).addScaledVector(up, (E[1] + E[3]) / 2).addScaledVector(to, MX.getCenter(V3()).dot(to));
  cam.up.copy(up); cam.position.copy(mid).addScaledVector(to, R); cam.lookAt(mid); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const keep = { hf: v.hideFacades, sf: v.showFurn, dark: v.dark, real: v.realistic, bs: v.buildState, glow: v.glow }, pod = v.podium && v.podium.g, podV = pod && pod.visible, gr = v.grid && v.grid.visible, cam0 = v.camera;
  const mine = new Set(its.map(it => it.part)), skip = v.docSkip || new Set(), hidRoom = new Set(walls ? [] : room.map(it => it.part));
  return v._withShotCanvas(size, () => {
    const fb = v.furnBoxes && v.furnBoxes.visible, fg = v.fast && v.fast.group, fv = fg && fg.visible;
    try {
      v.hidden = new Set(v.items.filter(it => skip.has(it.part) || (o.noRoom && it.cat === 'room') || (it.cat !== 'room' && !it.part.buy && !mine.has(it.part))).map(it => it.part)); v.block = '';
      Object.assign(v, { hideFacades: o.fac === false, showFurn: true, dark: false, realistic: false, buildState: null, glow: false }); if (pod) pod.visible = false; if (v.grid) v.grid.visible = false; if (v.furnBoxes) v.furnBoxes.visible = false; if (fg) fg.visible = false;
      if (o.look) { v.colorMode = o.look === 'half' ? 'half' : 'xray'; v.xray = o.look === 'halfc'; }
      if (ex) v.setExplode(ex);
      v.applyVisibility(); v.scene.background = null;                    // фон прозрачный: виды на листе не закрывают друг друга
      const near = M.clone().expandByScalar(60);
      for (const it of v.items) { if (it.glowBar) it.glowBar.visible = false; if (it.part.buy && it.cat !== 'room') it.obj.visible = o.hw !== false && !skip.has(it.part) && !!it.box && (!o.only || near.intersectsBox(it.box)); }
      if (o.look === 'halfc') for (const it of v.items) if (it.cat === 'room') { it.mesh.material.color.set(0xe4e6e9); it.mesh.material.opacity = 0.35; }
      return v.withShot({ ks: new Map(), hide: hidRoom, auto: iso && walls ? () => cam : null }, () => {
        const cut = o.cut != null && !iso;
        if (!iso && (cut || walls)) {
          const k = Math.abs(to.x) > 0.5 ? 0 : Math.abs(to.y) > 0.5 ? 1 : 2, a = AX[k], sg = Math.sign(to[a]), hi = sg > 0 ? M.max[a] : M.min[a], lo = sg > 0 ? M.min[a] : M.max[a];
          // разрез: слева направо, снизу вверх, от переда вглубь
          const at = !cut ? hi + sg * 1.5 : o.view === 'front' ? hi - sg * o.cut : lo + (o.view === 'left' ? hi - lo - sg * o.cut : sg * o.cut), B = all.clone().expandByScalar(100), sec = { x: { on: false, t: 0.5, f: 1 }, y: { on: false, t: 0.5, f: 1 }, z: { on: false, t: 0.5, f: 1 } };
          sec[a] = { on: true, t: (at - B.min[a]) / (B.max[a] - B.min[a]), f: sg }; v.section.set(sec, 'all', B, { white: true });
        }
        v.camera = cam;
        const hot = o.hl ? its.filter(it => o.hl[it.part.n] && it.obj.visible && it.mesh) : [], tint = !o.color && !o.look && hot.length > 0;
        if (o.fast) { v.render(); return { url: v.renderer.domElement.toDataURL('image/webp', 0.7), w: W, h: H }; }
        if (o.hit) {
          v.render(); const c = V3().addScaledVector(right, E[0] + o.hit[0]).addScaledVector(up, E[3] - o.hit[1]).addScaledVector(to, MX.getCenter(V3()).dot(to) + R), rc = new THREE.Raycaster(c, to.clone().negate(), 0, 2 * R + 10), pl = v.section.sec && v.section.all[0].plane;
          const map = new Map(its.filter(it => it.obj.visible && it.mesh).map(it => [it.mesh, it])), h = rc.intersectObjects([...map.keys()], false).find(x => !(pl && pl.distanceToPoint(x.point) < 0)); if (!h) return null;
          const it = map.get(h.object); return { p: it.part, poly: hull(corners(boxOf(it)).map(p => [p.dot(right), -p.dot(up)])) };
        }
        if (!tint) paint(hot, o.hl);
        v.render();
        // стена, которую плоскость режет поверх мебели, загородила бы вид — её не показываем
        if (v.section.sec) { const q = span(M), hid = []; for (const [it, c] of v.section.caps) if (it.cat === 'room' && c.g.visible && covers(loopsOf(v, c, right, up), q)) hid.push(it); if (hid.length) { hid.forEach(it => { it.obj.visible = false; }); v.render(); } }
        const tag = o.marks || o.open || o.fd || o.look === 'halfc' ? {} : null, pic = () => v.renderer.domElement.toDataURL('image/webp', 0.92); let url = o.color || o.look ? pic() : ''; const seen = new Set(), lines = [], n = q => Math.round(q * 10) / 10;
        for (const e of v._vecEdges(false, false, (8 + W / size * 6) / (2 * R + 9), tag)) {
          const q = [n(e[0] / 100 * W), n(e[1] / 100 * H), n(e[2] / 100 * W), n(e[3] / 100 * H)]; if (Math.hypot(q[0] - q[2], q[1] - q[3]) < W / 2000) continue;
          const k = q[0] < q[2] || (q[0] === q[2] && q[1] < q[3]) ? q.join() : [q[2], q[3], q[0], q[1]].join(); if (!seen.has(k)) { seen.add(k); if (o.look === 'halfc' && e.it) q.c = '#' + e.it.lines.material.color.getHexString(); lines.push(q); }
        }
        if (tint) url = tinted(v, hot, o.hl, pic); else unpaint();
        const caps = [];
        if (v.section.sec) for (const [it, c] of v.section.caps) if (c.g.visible && c.loops.length) caps.push({ room: it.cat === 'room', b: it.part.block || '—', dr: DRAWER.test(it.part.name || ''), l: loopsOf(v, c, right, up).map(l => l.map(q => [n(q[0] - E[0]), n(E[3] - q[1])])) });
        const local = b => { const q = span(b); return [q[0] - E[0], E[3] - q[3], q[2] - E[0], E[3] - q[1]].map(n); }, bl = new Map();
        const Q = new THREE.Box3(), pl = v.section.sec && v.section.all[0].plane, gone = b => pl && corners(b).every(c => pl.distanceToPoint(c) < 0.5);   // отрезанное в размеры не входит
        for (const it of its) { if (!it.obj.visible || gone(it.box)) continue; Q.union(it.box); const k = it.part.block || '—'; bl.has(k) || bl.set(k, new THREE.Box3()); bl.get(k).union(it.box); }
        const fac = v.facadeSet(), xy = p => [n(p.dot(right) - E[0]), n(E[3] - p.dot(up))];
        const res = { panels: iso ? [] : its.filter(it => it.obj.visible && !gone(it.box) && !fac.has(it.part) && !DRAWER.test(it.part.name || '')).map(it => ({ b: it.part.block || '—', r: local(it.box) })) };
        if (o.marks) {                                          // точки для выносок: детали, фурнитура, блоки
          res.parts = []; const area = new Map();
          for (const it of its) { const s = tag.vis.get(it); if (!s || !it.obj.visible) continue; const k = it.part.block || '—', a = [n(s[0] / 100 * W), n(s[1] / 100 * H)], q = s[2] * (W / size) ** 2; res.parts.push({ p: it.part, a, q }); const o1 = area.get(k); if (!o1 || q > o1.q) area.set(k, { a, q }); }
          res.blk = [...area].filter(x => x[0] !== '—').map(([b, x]) => ({ b, a: x.a }));
          const nr = M.clone().expandByScalar(80); res.hw = (o.hwu || []).filter(u => u.p && nr.containsPoint(V3(...u.p)) && !(pl && pl.distanceToPoint(V3(...u.p)) < 0)).map(u => { const p = V3(...u.p); if (ex) p.add(p.clone().sub(v.center).multiplyScalar(ex)); return { t: u.name, a: xy(p), z: p.dot(to) }; });
        }
        if (o.fd && !iso) res.fcs = facadeFaces(v).filter(m => mine.has(m.it.part) && !skip.has(m.it.part) && m.it.obj.visible && Math.abs(m.f.n.dot(to)) > 0.95).filter(m => { const s = tag.vis.get(m.it), g = m.f; return s && s[2] * (W / size) ** 2 > 0.2 * (g.u1 - g.u0) * (g.v1 - g.v0); }).map(m => {
          const g = m.f, at = (a, b) => xy(V3().addScaledVector(g.u, a).addScaledVector(g.v, b).addScaledVector(g.n, g.n1)), a = at(g.u0, g.v0), b = at(g.u1, g.v1); return { n: m.it.part.n, r: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] }; });
        if (swing.length) res.open = swing.map(m => { const l = []; for (let i = 1; i < m.l.length; i++) l.push([...xy(m.l[i - 1]), ...xy(m.l[i])]); return { l, dash: true, c: [0, 0] }; });
        else if (o.open && !cut) res.open = v.facadeMarks().filter(m => m.f.n.dot(to) > 0.12 && (mine.has(m.part) || (m.part.buy && near.containsPoint(m.it.box.getCenter(V3())))) && !skip.has(m.part)).filter(m => { const s = tag.vis.get(m.it), g = m.f; return s && s[2] * (W / size) ** 2 > 0.2 * (g.u1 - g.u0) * (g.v1 - g.v0) * m.f.n.dot(to); }).map(m => {      // закрытые другими деталями фасады без знаков
          const g = m.f, d = ex ? away(m.it) : V3(), at = (a, b, c) => xy(V3().addScaledVector(g.u, a).addScaledVector(g.v, b).addScaledVector(g.n, g.n1 + c).add(d)); return { ...v.openLines(m, at), tip: !!m.tip, c: at((g.u0 + g.u1) / 2, (g.v0 + g.v1) / 2, 0) };
        });
        return { ...res, view: o.view, w: n(W), h: n(H), box: local(Q.isEmpty() ? M : Q), blocks: [...bl.values()].map(local), bn: [...bl.keys()], url, lines, caps, walls, org: [E[0], -E[3]], sw: swing.length > 0, ax: AX.map((k, i) => { const e = V3().setComponent(i, 1); return [e.dot(right), -e.dot(up)]; }), dir: q0.slice(1) };
      });
    } finally {
      unpaint(); if (ex) v.setExplode(0);
      v.camera = cam0; v.section.set(null); if (fg) fg.visible = fv; if (v.furnBoxes) v.furnBoxes.visible = fb;
      Object.assign(v, { hideFacades: keep.hf, showFurn: keep.sf, dark: keep.dark, realistic: keep.real, buildState: keep.bs, glow: keep.glow }); if (pod) pod.visible = podV; if (v.grid) v.grid.visible = gr;
    }
  }, ratio);
}
