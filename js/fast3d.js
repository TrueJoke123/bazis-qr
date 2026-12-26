// Присадка и крепёж в 3D (п.5–7): всё, что Базис держит в отверстиях, стоит на своих местах и двигается вместе
// с деталью, в которую входит (двери, ящики, разнесение, 3D-сборка).
// • крепёж со своей формой из Базиса (скрипт 4.29+: fasteners[i].s — форма из model.fshapes, .m — место) рисуется ею;
//   у остального формы в выгрузке нет — тело по отверстиям, металлом;
// • устья отверстий на деталях — тёмные круги; кнопка «Отверстия» — красные тела отверстий (v.holeGroup).
import * as THREE from 'three';

const LEGS = /нож|опор|колес|колёс|подпят|ролик/i;            // у них настоящая форма — отдельными деталями
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0), FWD = new THREE.Vector3(0, 0, 1), ONE = new THREE.Vector3(1, 1, 1);

export class Fast3D {
  constructor(v) {
    this.v = v; this.dirty = true; this.build = null; this.only = null;
    const model = v.model, holes = model.holes || [], fs = model.fasteners || [];
    this.group = new THREE.Group(); this.bodies = new THREE.Group(); this.group.add(this.bodies);
    this.e = []; this.owner = this._owners(holes);
    const q = new THREE.Quaternion(), pos = new THREE.Vector3();
    // Формы из Базиса
    const shaped = new Map();
    fs.forEach((f, i) => { if (f.s != null && f.m && (model.fshapes || [])[f.s]) { if (!shaped.has(f.s)) shaped.set(f.s, []); shaped.get(f.s).push(i); } });
    const hasShape = new Set(), firstHole = new Map();
    holes.forEach((h, i) => { if (h.f >= 0 && !firstHole.has(h.f)) firstHole.set(h.f, i); });
    for (const [s, list] of shaped) {
      const sh = model.fshapes[s]; if (!sh || !sh.v || !sh.f || !sh.f.length) continue;
      let geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(sh.v, 3)); geo.setIndex(sh.f);
      const flat = geo.toNonIndexed(); geo.dispose(); geo = flat; geo.computeVertexNormals();
      const im = this._mesh(geo, new THREE.MeshStandardMaterial({ color: sh.c || 0xb4bac2, metalness: sh.c ? 0.3 : 0.65, roughness: 0.4, side: THREE.DoubleSide }), list.length, this.bodies);
      list.forEach((fi, i) => {
        const m = fs[fi].m, hi = firstHole.get(fi); hasShape.add(fi);
        const base = new THREE.Matrix4().set(m[3], m[6], m[9], m[0], m[4], m[7], m[10], m[1], m[5], m[8], m[11], m[2], 0, 0, 0, 1);
        const own = hi != null ? this.owner[hi] : this._at(fs[fi].g ? [0, 1, 2].map(k => (fs[fi].g[k] + fs[fi].g[k + 3]) / 2) : m.slice(0, 3));
        this.e.push({ im, i, base, fi, own, d: hi != null ? new THREE.Vector3(...holes[hi].d).normalize() : new THREE.Vector3(0, -1, 0) });
      });
    }
    // Остальной крепёж — тело по отверстию, головка вровень с деталью
    const list = holes.map((h, i) => i).filter(i => { const h = holes[i]; return h.f >= 0 && fs[h.f] && !hasShape.has(h.f) && !LEGS.test(fs[h.f].name || ''); });
    if (list.length) {
      const im = this._mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 14), new THREE.MeshStandardMaterial({ color: 0xb4bac2, metalness: 0.65, roughness: 0.35 }), list.length, this.bodies);
      list.forEach((hi, i) => {
        const h = holes[hi], d = new THREE.Vector3(...h.d).normalize(), len = Math.max(h.dep, 2), r = h.dia * 0.9;
        pos.set(...h.p).addScaledVector(d, len / 2 - 0.45);
        this.e.push({ im, i, base: new THREE.Matrix4().compose(pos, q.setFromUnitVectors(UP, d), new THREE.Vector3(r, len, r)), fi: h.f, own: this.owner[hi], d });
      });
    }
    // Устья отверстий на панелях (сквозные — с двух сторон)
    this.m = [];
    for (const it of v.items) if (!it.part.buy) for (const h of it.part.holes || []) {
      const w = holes[h.hi]; if (!w) continue;
      const d = new THREE.Vector3(...w.d).normalize(), gap = Math.max(0, w.dep - h.dep);
      this.m.push({ it, n: d.clone().negate(), p: new THREE.Vector3(...w.p).addScaledVector(d, gap - 0.25), r: h.dia });
      if (h.through) this.m.push({ it, n: d, p: new THREE.Vector3(...w.p).addScaledVector(d, gap + (it.part.t || 0) + 0.25), r: h.dia });
    }
    if (this.m.length) {
      this.mouths = this._mesh(new THREE.CircleGeometry(0.5, 22), new THREE.MeshBasicMaterial({ color: 0x17191d }), this.m.length, this.group);
      this.m.forEach(o => { o.base = new THREE.Matrix4().compose(o.p, q.setFromUnitVectors(FWD, o.n), new THREE.Vector3(o.r, o.r, 1)); });
    }
    // «Отверстия» — красные тела
    this.red = this._mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 12), new THREE.MeshBasicMaterial({ color: 0xd2232a }), Math.max(1, holes.length), v.scene);
    this.red.visible = false; if (!holes.length) this.red.count = 0;
    this.r = holes.map((h, i) => {
      const d = new THREE.Vector3(...h.d).normalize(), len = Math.max(h.dep, 2);
      return { fi: h.f, own: this.owner[i], base: new THREE.Matrix4().compose(pos.set(...h.p).addScaledVector(d, len / 2), q.setFromUnitVectors(UP, d), new THREE.Vector3(h.dia, len, h.dia)) };
    });
    this.drawn = new Set(this.e.map(e => e.fi));               // крепёж, у которого есть тело
    v.scene.add(this.group);
  }
  _mesh(geo, mat, n, parent) {
    const im = new THREE.InstancedMesh(geo, mat, n);
    if (parent === this.bodies) { const c = new THREE.Color(0xffffff); for (let i = 0; i < n; i++) im.setColorAt(i, c); }
    im.frustumCulled = false; im.raycast = () => {}; parent.add(im); return im;
  }
  // Чьё отверстие: деталь, в которой оно сделано, иначе — то, на чём лежит его устье (покупной профиль, петля)
  _owners(holes) {
    const own = new Array(holes.length).fill(null);
    for (const it of this.v.items) for (const h of it.part.holes || []) if (h.hi != null) own[h.hi] = it;
    holes.forEach((h, i) => { if (!own[i]) own[i] = this._at(h.p, h.d, h.dep); });
    return own;
  }
  _at(p, d, dep = 0) {
    const a = new THREE.Vector3(...p), b = d ? a.clone().addScaledVector(new THREE.Vector3(...d), dep) : a;
    let best = null, bd = 30;
    for (const it of this.v.items) {
      if (!it.box || it.box.isEmpty() || it.cat === 'room') continue;
      const x = Math.min(it.box.distanceToPoint(a), it.box.distanceToPoint(b) + 0.5);
      if (x < bd) { bd = x; best = it; }
    }
    return best;
  }
  // 3D-сборка: st — Map(номер крепежа → 'done' | 'cur'), lift — на сколько мм текущий крепёж не дошёл до места
  setBuild(st, lift = 0) {
    this.build = st; this.lift = lift; this.dirty = true;
    const c = new THREE.Color();
    for (const e of this.e) e.im.setColorAt(e.i, c.set(st && st.get(e.fi) === 'cur' ? 0xffa21f : 0xffffff));
    for (const im of this.bodies.children) if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }
  // Снимок для чертежа: только эти номера крепежа, свой цвет
  shot(ids, color) {
    this.only = ids; this.dirty = true;
    for (const im of this.bodies.children) { if (im.userData.c == null) im.userData.c = im.material.color.getHex(); im.material.color.setHex(color == null ? im.userData.c : color); }
    this.place();
  }
  place() {
    this.dirty = false;
    const sc = this.v.section && this.v.section.sec && this.v.section.mode === 'block' ? this.v.section : null, C = new THREE.Vector3(), cut = (own, p) => sc && own && sc.cut(p, own);   // «каждый блок»: срезанный крепёж
    const v = this.v, M = new THREE.Matrix4(), T = new THREE.Matrix4(), L = new THREE.Vector3(), free = !v.block && !v.buildState;
    const put = (im, i, own, base, shift) => {
      if (own) { const o = own.obj; T.compose(o.position, o.quaternion, ONE); M.multiplyMatrices(T, base); } else M.copy(base);
      if (shift) { M.elements[12] += shift.x; M.elements[13] += shift.y; M.elements[14] += shift.z; }
      im.setMatrixAt(i, M);
    };
    // в сборке деталь «есть», когда она собрана или ставится сейчас
    const here = it => it ? it.obj.visible && (!v.buildState || ['done', 'cur'].includes(v.buildState.get(it.part))) : free;
    for (const e of this.e) {
      const st = this.build && this.build.get(e.fi);
      const on = this.only ? this.only.has(e.fi) : this.build ? !!st : here(e.own);
      if (!on || cut(e.own, C.setFromMatrixPosition(e.base))) { e.im.setMatrixAt(e.i, ZERO); continue; }
      put(e.im, e.i, this.only || this.build ? null : e.own, e.base, st === 'cur' && this.lift ? L.copy(e.d).multiplyScalar(-this.lift) : null);
    }
    this.m.forEach((o, i) => here(o.it) && !cut(o.it, o.p) ? put(this.mouths, i, o.it, o.base) : this.mouths.setMatrixAt(i, ZERO));
    if (this.red.visible) { this.r.forEach((o, i) => here(o.own) && !(this.build && this.build.has(o.fi) && this.drawn.has(o.fi)) ? put(this.red, i, o.own, o.base) : this.red.setMatrixAt(i, ZERO)); this.red.instanceMatrix.needsUpdate = true; }
    for (const im of this.bodies.children) im.instanceMatrix.needsUpdate = true;
    if (this.mouths) { this.mouths.instanceMatrix.needsUpdate = true; this.mouths.visible = !this.only; }
  }
}
