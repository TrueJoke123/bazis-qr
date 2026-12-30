// Виды для вкладки «Чертёж»: точные проекции модели без перспективы — спереди, слева, сверху, 3/4 — и разрезы.
// Линии — векторные, только видимые; координаты в миллиметрах изделия (x вправо, y вниз), поэтому масштаб на листе настоящий.
// Стены и пол: плоскость разреза ставится сразу перед мебелью, поэтому мебель цела, а стены показаны в разрезе со штриховкой.
import * as THREE from 'three';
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
const DRAWER = /ящ|нсм|tandem|тандем|legrabox|merivobox|antaro/i;

// o: { view: front|left|top|iso…, only, fac, hw, walls, color, look: ''|half|halfc, cut: мм от левого края / низа / переда (разрез), ex: взрыв-схема 0…2, px,
//      marks: снять и точки деталей (parts), фурнитуру (hwu — список hwPlaced) и блоки, open: знаки открывания }
export function planShot(v, o) {
  const S = scene(v, o.only, o.face); if (!S) return null;
  const { its, M, f, r, room } = S, Y = V3(0, 1, 0), iso = /^iso/.test(o.view), q0 = ISO[o.view] || ISO.isoR, ex = iso && +o.ex || 0;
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
      v.hidden = new Set(v.items.filter(it => skip.has(it.part) || (it.cat !== 'room' && !it.part.buy && !mine.has(it.part))).map(it => it.part)); v.block = '';
      Object.assign(v, { hideFacades: o.fac === false, showFurn: true, dark: false, realistic: false, buildState: null, glow: false }); if (pod) pod.visible = false; if (v.grid) v.grid.visible = false; if (v.furnBoxes) v.furnBoxes.visible = false; if (fg) fg.visible = false;
      if (o.look) { v.colorMode = o.look === 'half' ? 'half' : 'xray'; v.xray = o.look === 'halfc'; }
      if (ex) v.setExplode(ex);
      v.applyVisibility(); v.scene.background = new THREE.Color(0xffffff);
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
        v.camera = cam; v.render();
        // стена, которую плоскость режет поверх мебели, загородила бы вид — её не показываем
        if (v.section.sec) { const q = span(M), hid = []; for (const [it, c] of v.section.caps) if (it.cat === 'room' && c.g.visible && covers(loopsOf(v, c, right, up), q)) hid.push(it); if (hid.length) { hid.forEach(it => { it.obj.visible = false; }); v.render(); } }
        const tag = o.marks || o.open || o.look === 'halfc' ? {} : null, url = o.color || o.look ? v.renderer.domElement.toDataURL('image/jpeg', 0.92) : '', seen = new Set(), lines = [], n = q => Math.round(q * 10) / 10;
        for (const e of v._vecEdges(false, false, (8 + W / size * 6) / (2 * R + 9), tag)) {
          const q = [n(e[0] / 100 * W), n(e[1] / 100 * H), n(e[2] / 100 * W), n(e[3] / 100 * H)]; if (Math.hypot(q[0] - q[2], q[1] - q[3]) < W / 2000) continue;
          const k = q[0] < q[2] || (q[0] === q[2] && q[1] < q[3]) ? q.join() : [q[2], q[3], q[0], q[1]].join(); if (!seen.has(k)) { seen.add(k); if (o.look === 'halfc' && e.it) q.c = '#' + e.it.lines.material.color.getHexString(); lines.push(q); }
        }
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
        if (o.open && !cut) res.open = v.facadeMarks().filter(m => m.f.n.dot(to) > 0.12 && (mine.has(m.part) || (m.part.buy && near.containsPoint(m.it.box.getCenter(V3())))) && !skip.has(m.part)).filter(m => { const s = tag.vis.get(m.it), g = m.f; return s && s[2] * (W / size) ** 2 > 0.2 * (g.u1 - g.u0) * (g.v1 - g.v0) * m.f.n.dot(to); }).map(m => {      // закрытые другими деталями фасады без знаков
          const g = m.f, d = ex ? away(m.it) : V3(), at = (a, b, c) => xy(V3().addScaledVector(g.u, a).addScaledVector(g.v, b).addScaledVector(g.n, g.n1 + c).add(d)); return { ...v.openLines(m, at), tip: !!m.tip, c: at((g.u0 + g.u1) / 2, (g.v0 + g.v1) / 2, 0) };
        });
        return { ...res, view: o.view, w: n(W), h: n(H), box: local(Q.isEmpty() ? M : Q), blocks: [...bl.values()].map(local), url, lines, caps, walls };
      });
    } finally {
      if (ex) v.setExplode(0);
      v.camera = cam0; v.section.set(null); if (fg) fg.visible = fv; if (v.furnBoxes) v.furnBoxes.visible = fb;
      Object.assign(v, { hideFacades: keep.hf, showFurn: keep.sf, dark: keep.dark, realistic: keep.real, buildState: keep.bs, glow: keep.glow }); if (pod) pod.visible = podV; if (v.grid) v.grid.visible = gr;
    }
  }, ratio);
}
