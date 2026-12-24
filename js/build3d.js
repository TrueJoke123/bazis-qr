// 3D-сборка: пошаговая инструкция по модели. Готовое изделие — прозрачный контур, собранное — как есть,
// детали текущего этапа подсвечены, подлетают на место и подписаны. Слева — что ставим и какой крепёж.
// Порядок: по блокам; в блоке — дно, боковины, крыша, перегородки, задняя стенка, полки, планки/цоколь,
// ящики, двери, покупная фурнитура. Открывается кнопкой «3D-сборка» или ссылкой ...&build=<блок> (QR на листе).
import * as THREE from 'three';
import { esc, hardware } from './model.js';

const KIND = {
  bottom: 'Дно', legs: 'Опоры', sideL: 'Стойка левая', sideR: 'Стойка правая', side: 'Боковина', top: 'Крыша', part: 'Перегородка',
  shelfFix: 'Полка на жёстком крепеже', back: 'Задняя стенка (ХДФ)', shelf: 'Съёмная полка', rail: 'Планка', plinth: 'Цоколь',
  drawer: 'Ящик', doorL: 'Фасад левый', doorR: 'Фасад правый', door: 'Фасад', furn: 'Фурнитура',
};
// п.12 порядок: дно – опоры – стойка левая – стойка правая – крыша – полки с жёстким крепежом – ХДФ – съёмные полки – фасады слева направо
const ORDER = ['bottom', 'legs', 'sideL', 'sideR', 'top', 'part', 'shelfFix', 'rail', 'plinth', 'back', 'shelf', 'drawer', 'doorL', 'door', 'doorR', 'furn'];
const LEG = /нож|опор|колес|колёс|подпят|ролик/i;
const HARD = /конфирм|евровинт|эксцентр|минификс|minifix|rafix|стяж|шкант|саморез|уголок/i;
const isRoom = it => it.cat === 'room';     // как в 3D: первый сегмент пути («Гардероб.Комната №-4») не считается

// Этапы сборки для блоков (block = '' — вся модель по блокам).
// order — свой порядок этапов: { '<блок>' или '' (вся модель): [ключи этапов] }.
export function buildSteps(v, model, block, order = {}) {
  const units = hardware(model), ub = new Map(units.filter(u => u.kind === 'furn').map(u => [u.fi, u.block || '—']));
  const blockOf = it => it.part.buy ? (ub.get(it.part.fi) || it.part.block || '—') : (it.part.block || '—');
  const boxes = ((v.furnBoxes && v.furnBoxes.children) || []).filter(g => ub.has(g.userData.fi));
  const stepOf = new Map(), idx = new Map(v.items.map((it, i) => [it, i]));
  const all = v.items.filter(it => !isRoom(it));
  const blocks = block ? [block] : [...new Set((model.blocks || []).filter(b => b && b !== '—'))].concat(all.some(it => blockOf(it) === '—') ? ['—'] : []);
  const steps = [];
  const fac = v.facadeSet ? v.facadeSet() : new Set();
  for (const b of blocks) {
    const its = all.filter(it => blockOf(it) === b);
    const own = its.filter(it => !it.part.buy && it.box);
    if (!own.length) continue;
    const box = new THREE.Box3(); own.forEach(it => box.union(it.box));
    const fr = v._blockFront ? v._blockFront(own, fac, box) : { axis: 'z', sign: 1 };
    const front = new THREE.Vector3(fr.axis === 'x' ? fr.sign : 0, 0, fr.axis === 'z' ? fr.sign : 0);
    const lat = fr.axis === 'z' ? 'x' : 'z';
    const size = box.getSize(new THREE.Vector3()), span = Math.max(size.x, size.y, size.z, 400);
    const label = b === '—' ? 'Детали вне блоков' : b;
    const bySt = new Map();
    const push = (kind, items, from) => { const l = bySt.get(kind) || []; l.push({ kind, items, from, block: b, label }); bySt.set(kind, l); };
    const used = new Set();
    // ящики и двери — целиком, как их собирает просмотрщик («Открыть»)
    for (const m of v.movers || []) {
      const mi = m.items.filter(it => its.includes(it)); if (!mi.length) continue;
      mi.forEach(it => used.add(it));
      if (m.type === 'drawer') push('drawer', mi, m.dir.clone().multiplyScalar(span * 0.5));
      else {                                                    // фасад левый/правый — по положению в блоке
        const bb = new THREE.Box3(); mi.forEach(it => it.box && bb.union(it.box));
        const c = bb.getCenter(new THREE.Vector3()), bc = box.getCenter(new THREE.Vector3());
        const d = (lat === 'x' ? c.x - bc.x : c.z - bc.z) * (fr.axis === 'z' ? fr.sign : -fr.sign);
        push(Math.abs(d) < size[lat] * 0.08 ? 'door' : d < 0 ? 'doorL' : 'doorR', mi, front.clone().multiplyScalar(span * 0.45));
      }
    }
    for (const it of own) {
      if (used.has(it)) continue;
      const p = it.part, m = p.m, n = new THREE.Vector3(m[9], m[10], m[11]).normalize();
      const c = it.box.getCenter(new THREE.Vector3()), s = it.box.getSize(new THREE.Vector3()), t = p.t || 16;
      let kind, from;
      if (Math.abs(n.y) > 0.7) {
        if (c.y - box.min.y < t * 1.5 + 30) { kind = 'bottom'; from = new THREE.Vector3(0, span * 0.5, 0); }
        else if (box.max.y - c.y < t * 1.5 + 2) { kind = 'top'; from = new THREE.Vector3(0, span * 0.5, 0); }
        else {                                                   // полка: на конфирматах/эксцентриках — жёсткая, иначе съёмная (на полкодержателях)
          kind = (p.holes || []).some(h => HARD.test(String(h.f || ''))) ? 'shelfFix' : 'shelf';
          from = front.clone().multiplyScalar(span * 0.5);
        }
      } else if (t <= 6 && s.y > 200) { kind = 'back'; from = front.clone().multiplyScalar(-span * 0.5); }
      else if (Math.abs(lat === 'x' ? n.x : n.z) > 0.7) {
        const lo = lat === 'x' ? box.min.x : box.min.z, hi = lat === 'x' ? box.max.x : box.max.z, cc = lat === 'x' ? c.x : c.z;
        const out = new THREE.Vector3(lat === 'x' ? 1 : 0, 0, lat === 'z' ? 1 : 0);
        // левая/правая — как видит человек, стоящий перед фасадом
        const leftLo = (lat === 'x') === (fr.sign > 0);
        if (cc - lo < t + 3) { kind = leftLo ? 'sideL' : 'sideR'; from = out.multiplyScalar(-span * 0.5); }
        else if (hi - cc < t + 3) { kind = leftLo ? 'sideR' : 'sideL'; from = out.multiplyScalar(span * 0.5); }
        else { kind = 'part'; from = new THREE.Vector3(0, span * 0.5, 0); }
      } else {
        kind = s.y < 160 && c.y - box.min.y < 200 ? 'plinth' : 'rail';
        from = front.clone().multiplyScalar(span * 0.45);
      }
      // имя детали из Базиса точнее догадки по положению
      const nm = String(p.name || '').toLowerCase();
      if (/(^|[^а-я])дно/.test(nm)) { kind = 'bottom'; from = new THREE.Vector3(0, span * 0.5, 0); }
      else if (/крыш/.test(nm)) { kind = 'top'; from = new THREE.Vector3(0, span * 0.5, 0); }
      else if (/хдф|двп|задн/.test(nm)) { kind = 'back'; from = front.clone().multiplyScalar(-span * 0.5); }
      else if (/перегор/.test(nm)) kind = 'part';
      else if (/полк/.test(nm) && !/shelf/.test(kind)) { kind = (p.holes || []).some(h => HARD.test(String(h.f || ''))) ? 'shelfFix' : 'shelf'; from = front.clone().multiplyScalar(span * 0.5); }
      push(kind, [it], from);
    }
    const buy = its.filter(it => it.part.buy && !used.has(it));
    const legs = buy.filter(it => LEG.test(it.part.name || ''));
    if (legs.length) push('legs', legs, new THREE.Vector3(0, -span * 0.35, 0));
    const rest = buy.filter(it => !legs.includes(it));
    const bx = boxes.filter(g => ub.get(g.userData.fi) === b);
    if (rest.length || bx.length) { push('furn', rest, new THREE.Vector3(0, span * 0.35, 0)); bySt.get('furn')[0].boxes = bx; }
    // внутри вида: снизу вверх, слева направо
    const key = st => { const bb = new THREE.Box3(); st.items.forEach(it => it.box && bb.union(it.box)); const c = bb.getCenter(new THREE.Vector3()); return c.y * 10 + (lat === 'x' ? c.x : c.z) * 0.001; };
    for (const k of ORDER) for (const st of (bySt.get(k) || []).sort((a, b) => key(a) - key(b))) steps.push(st);
  }
  // покупное, которое не попало ни в один блок (нет своих деталей рядом) — отдельным этапом в конце
  if (!block) {
    const inSt = new Set(steps.flatMap(st => st.items)), bxs = new Set(steps.flatMap(st => st.boxes || []));
    const lost = all.filter(it => it.part.buy && !inSt.has(it)), lostB = boxes.filter(g => !bxs.has(g));
    if (lost.length || lostB.length) steps.push({ kind: 'furn', items: lost, boxes: lostB, from: new THREE.Vector3(0, 300, 0), block: '—', label: 'Фурнитура вне блоков' });
  }
  for (const st of steps) st.key = st.block + '|' + st.kind + '|' + (st.items.length ? idx.get(st.items[0]) : 'x');
  // свой порядок; у всей модели без своего порядка — порядки её блоков
  let out = steps;
  if (order[block]) out = applyOrder(steps, order[block]);
  else if (block && order['']) out = applyOrder(steps, order['']);
  else if (!block) out = blocks.concat('').flatMap(k => { const g = steps.filter(st => k ? st.block === k : !blocks.includes(st.block)); return order[k] ? applyOrder(g, order[k]) : g; });
  // крепёж: ставится на последнем этапе из тех, чьи детали он соединяет (раньше некуда), каждый — один раз
  out.forEach((st, i) => { st.fis = new Set(); st.items.forEach(it => stepOf.set(it, i)); });
  const at = new Map(), fs = model.fasteners || [];
  (model.holes || []).forEach((h, hi) => {
    if (!(h.f >= 0) || !fs[h.f]) return;
    const s = stepOf.get(v.fast.owner[hi]); if (s != null) at.set(h.f, Math.max(s, at.get(h.f) ?? -1));
  });
  // без отверстий (уголок, кронштейн): этап фурнитуры своего блока, иначе последний этап блока
  for (const u of units) if (u.kind === 'fast' && !at.has(u.fi)) {
    let s = out.findIndex(st => st.block === u.block && st.kind === 'furn');
    if (s < 0) out.forEach((st, i) => { if (st.block === u.block) s = i; });
    if (s < 0 && !block) s = out.length - 1;
    if (s >= 0) at.set(u.fi, s);
  }
  const twin = new Set(units.map(u => u.fsi).filter(x => x != null));   // это же изделие уже есть в списке деталей этапа
  for (const [fi, s] of at) out[s].fis.add(fi);
  for (const st of out) {
    const f = new Map();
    for (const fi of st.fis) if (!twin.has(fi)) { const n = String(fs[fi].name || 'Крепёж').split(/\r\n?|\n/)[0]; f.set(n, (f.get(n) || 0) + 1); }
    st.fast = [...f].sort((a, b) => b[1] - a[1]);
  }
  return out;
}
// Этапы по списку ключей; новые (которых в списке нет) остаются сразу за своим обычным предыдущим.
function applyOrder(steps, keys) {
  const by = new Map(steps.map(st => [st.key, st])), res = [];
  for (const k of keys) if (by.has(k) && !res.includes(by.get(k))) res.push(by.get(k));
  steps.forEach((st, i) => { if (!res.includes(st)) res.splice(i ? res.indexOf(steps[i - 1]) + 1 : 0, 0, st); });
  return res;
}

const SPEEDS = [0.5, 1, 1.5, 2, 3];
const ls = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, x) => { try { localStorage.setItem(k, x); } catch { /* нет места */ } } };

// order: { get(), set(v) } — хранение своего порядка этапов
export function openBuild3D(v, model, { block = '', toast, order } = {}) {
  // ссылка со старого чертежа: такого блока больше нет (раньше блоком считался слой) — показываем всё изделие
  if (block && !v.items.some(it => (it.part.block || '—') === block)) block = '';
  let ord = { ...((order && order.get()) || {}) };
  const host = v.el;
  const old = host.querySelector('.b3d'); if (old) old.remove();
  let steps = buildSteps(v, model, block, ord);
  if (!steps.length) { if (toast) toast('Нечего собирать: в ' + (block ? 'блоке нет деталей' : 'модели нет деталей')); return; }
  const scope = new Set(steps.flatMap(st => st.items));
  const totalParts = [...scope].filter(it => !it.part.buy).length;
  const totalFast = steps.reduce((a, st) => a + st.fast.reduce((x, f) => x + f[1], 0), 0);
  const saved = { block: v.block, hidden: new Set(v.hidden), explode: v.explode, glow: v.glow, holes: v.holeGroup.visible, see: v.buildSee };
  let speed = +ls.get('bqr-b3d-speed', 1); if (!SPEEDS.includes(speed)) speed = 1;
  v.buildSee = ls.get('bqr-b3d-see', '1') !== '0'; v.holeGroup.visible = true;
  if (v.explode) { v.explode = 0; for (const it of v.items) v.placeItem(it); }
  if (v.resetManual) v.resetManual();
  { const l = (v.movers || []).filter(m => m.k); for (const m of l) m.k = 0; for (const m of l) for (const it of v.moverItems(m)) v.placeItem(it); }
  v.block = '';
  let cur = -1, play = 0;

  const ui = document.createElement('div');
  ui.className = 'b3d';
  ui.innerHTML = `
    <div class="b3d-l glass">
      <small class="b3d-cap">3D-сборка</small>
      <h3>${esc(block ? (block === '—' ? 'Детали вне блоков' : block) : model.name)}</h3>
      <div class="b3d-cnt"><span><i>этап</i><b id="b3dN">0</b>/${steps.length}</span><span><i>детали</i><b id="b3dP">0</b>/${totalParts}</span><span><i>крепёж</i><b id="b3dF">0</b>/${totalFast}</span></div>
      <div class="b3d-step" id="b3dStep"></div>
    </div>
    <div class="b3d-r glass">
      <div class="b3d-nav"><button class="b3d-b" id="b3dPrev" title="Назад (←)">‹</button>
        <div class="b3d-t"><b id="b3dTitle">Что собираем</b><small id="b3dSub"></small></div>
        <button class="b3d-b go" id="b3dPlay" title="Авто-сборка (пробел)">▶</button><button class="b3d-b" id="b3dNext" title="Дальше (→)">›</button></div>
      <input type="range" id="b3dRange" min="0" max="${steps.length}" value="0">
      <div class="b3d-row b3d-sp"><span>Скорость</span><div class="seg2" id="b3dSpeed">${SPEEDS.map(s => `<button data-s="${s}"${s === speed ? ' class="on"' : ''}>${String(s).replace('.', ',')}×</button>`).join('')}</div></div>
      <div class="b3d-row"><button class="btn sm" id="b3dSee" title="Детали полупрозрачные: видно отверстия и крепёж внутри">Насквозь</button><button class="btn sm" id="b3dOrd" title="Свой порядок этапов сборки">Порядок</button><button class="btn sm" id="b3dFit" title="Показать всё">В центр</button><button class="btn sm" id="b3dClose">✕ Закрыть</button></div>
    </div>
    <div class="b3d-ord glass" id="b3dOrder" hidden></div>
    <div class="b3d-tags" id="b3dTags"></div>
    <div class="b3d-loupe" id="b3dLoupe" hidden><div class="b3d-lc"><img alt=""><svg viewBox="0 0 100 100"><defs><marker id="b3dAr" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0 0L6 3L0 6z" fill="#ffd43b"/></marker></defs><line x1="50" y1="50" x2="50" y2="50" marker-end="url(#b3dAr)"/></svg></div><small></small></div>`;
  host.appendChild(ui);
  const $ = s => ui.querySelector(s);
  const scopeBox = new THREE.Box3(); scope.forEach(it => it.box && scopeBox.union(it.box));

  const partsLine = st => {
    const g = new Map();
    for (const it of st.items) { const p = it.part, k = (p.name || p.label || 'деталь') + (p.buy ? '' : ` · ${Math.round(p.L)}×${Math.round(p.W)}`); g.set(k, (g.get(k) || 0) + 1); }
    return [...g].map(([k, n]) => `<li><b>×${n}</b> ${esc(k)}</li>`).join('');
  };
  // до первого этапа показываем готовое изделие целиком, со всей присадкой и фурнитурой
  const stateOf = (k, i) => !i || k < i - 1 ? 'done' : k === i - 1 ? 'cur' : 'ghost';
  const show = (i, anim = true) => {
    i = Math.max(0, Math.min(steps.length, i));
    const back = i < cur; cur = i;
    const st = steps[i - 1];
    const state = new Map();
    steps.forEach((s, k) => s.items.forEach(it => state.set(it.part, stateOf(k, i))));
    steps.forEach((s, k) => (s.boxes || []).forEach(g => state.set(g, stateOf(k, i))));
    v.buildState = state;
    const fst = new Map();
    steps.forEach((s, k) => { const q = stateOf(k, i); if (q !== 'ghost') s.fis.forEach(fi => fst.set(fi, q)); });
    v.tweens = v.tweens.filter(t => t.key !== 'b3d');
    for (const it of v.items) if (it.bOff) { it.bOff = null; v.placeItem(it); }
    const fly = st && anim && !back;
    v.fast.setBuild(fst, fly && st.fis.size ? 90 : 0);
    if (fly && st.fis.size) v.tweens.push({ key: 'b3d', t0: performance.now() + (st.items.length ? 700 : 0) / speed, dur: 450 / speed, ease: k => k * (2 - k), step: k => { v.fast.lift = 90 * (1 - k); v.fast.dirty = true; } });
    if (fly) {
      for (const it of st.items) {
        it.bOff = st.from.clone(); v.placeItem(it);
        v.tweens.push({ key: 'b3d', t0: performance.now(), dur: 750 / speed, ease: k => 1 - Math.pow(1 - k, 3), step: k => { it.bOff = k >= 1 ? null : st.from.clone().multiplyScalar(1 - k); v.placeItem(it); } });
      }
    }
    v.applyVisibility();
    let parts = 0, fast = 0;
    steps.forEach((s, k) => { if (k < i) { parts += s.items.filter(it => !it.part.buy).length; fast += s.fast.reduce((a, f) => a + f[1], 0); } });
    $('#b3dN').textContent = i; $('#b3dP').textContent = parts; $('#b3dF').textContent = fast;
    $('#b3dRange').value = i;
    $('#b3dTitle').textContent = st ? `${KIND[st.kind]}${st.items.length > 1 && st.kind !== 'drawer' && st.kind !== 'door' ? ' (' + st.items.length + ')' : ''}` : (i ? 'Готово' : 'Что собираем');
    $('#b3dSub').textContent = st ? `этап ${i} из ${steps.length} · ${st.label}` : `${steps.length} этапов`;
    $('#b3dStep').innerHTML = st
      ? `<div class="b3d-what">${esc(st.label)} — ${KIND[st.kind].toLowerCase()}</div><ul class="b3d-list">${partsLine(st)}</ul>
         ${st.fast.length ? `<div class="b3d-cap">Крепёж</div><ul class="b3d-list fast">${st.fast.map(([n, q]) => `<li><b>×${q}</b> ${esc(n)}</li>`).join('')}</ul>` : ''}`
      : i ? '<p>Изделие собрано. Проверьте зазоры фасадов и отрегулируйте петли.</p>'
        : `<p>Разложите детали на ковре или картоне. Порядок сборки — по этапам: «›» или пробел — авто-сборка.</p>
           <div class="b3d-cap">Всего</div><ul class="b3d-list"><li><b>${totalParts}</b> деталей</li><li><b>${totalFast}</b> шт. крепежа</li></ul>`;
    tags(st);
    loupe(st);
  };
  // п.12 круглое окно-лупа: крупно место, куда идёт крепёж этапа, и стрелка — куда он заходит
  const fs = model.fasteners || [], holesW = model.holes || [];
  let lt = 0;
  const loupe = st => {
    clearTimeout(lt);
    const el = $('#b3dLoupe'); el.hidden = true;
    if (!st || !st.fast.length) return;
    let hp = null;
    for (const w of holesW) if (w.p && w.f >= 0 && st.fis.has(w.f)) { hp = { w, name: String((fs[w.f] || {}).name || '').split(/\r\n?|\n/)[0] }; break; }
    if (!hp) return;
    lt = setTimeout(() => {
      try {
        const cam = v.camera, P = new THREE.Vector3(...hp.w.p), D = new THREE.Vector3(...hp.w.d).normalize();
        const keep = { p: cam.position.clone(), q: cam.quaternion.clone(), near: cam.near, fast: v._shotFast };
        const len = Math.max(hp.w.dep || 20, 20);
        const tgt = P.clone().addScaledVector(D, len * 0.4);
        // смотрим сбоку от оси крепежа и немного со стороны камеры: видно и деталь, и куда он заходит
        const toCam = keep.p.clone().sub(tgt).normalize(), side = toCam.clone().addScaledVector(D, -toCam.dot(D));
        if (side.lengthSq() < 1e-4) side.set(0, 1, 0);
        side.normalize();
        cam.position.copy(tgt).addScaledVector(side, len * 3.2).addScaledVector(D, -len * 0.8);
        cam.near = 1; cam.lookAt(tgt); cam.updateProjectionMatrix();
        v._shotFast = true; v.render();
        const src = v.renderer.domElement, sz = 260, c2 = document.createElement('canvas'); c2.width = c2.height = sz;
        const k = Math.min(src.width, src.height), ctx = c2.getContext('2d');
        ctx.drawImage(src, (src.width - k) / 2, (src.height - k) / 2, k, k, 0, 0, sz, sz);
        // стрелка: направление сверления на этом кадре
        const a = P.clone().project(cam), b = P.clone().addScaledVector(D, len).project(cam), sc = src.height / k;
        const pt = q => [50 + q.x * 50 * (src.width / k), 50 - q.y * 50 * sc];
        cam.position.copy(keep.p); cam.quaternion.copy(keep.q); cam.near = keep.near; cam.updateProjectionMatrix();
        v._shotFast = keep.fast; v.render();
        el.querySelector('img').src = c2.toDataURL('image/png');
        const [x1, y1] = pt(a), [x2, y2] = pt(b), ln = el.querySelector('line');
        const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
        ln.setAttribute('x1', (x1 - dx / L * 22).toFixed(1)); ln.setAttribute('y1', (y1 - dy / L * 22).toFixed(1));
        ln.setAttribute('x2', (x1 + dx / L * 4).toFixed(1)); ln.setAttribute('y2', (y1 + dy / L * 4).toFixed(1));
        el.querySelector('small').textContent = `${hp.name} — заходит по стрелке`;
        el.hidden = false;
      } catch (e) { console.warn('loupe', e); }
    }, 300 + 1200 / speed);
  };
  // подписи деталей текущего этапа (следуют за моделью)
  let tagList = [];
  const tags = st => {
    const box = $('#b3dTags'); box.innerHTML = '';
    tagList = (st ? st.items.filter(it => !it.part.buy).slice(0, 8) : []).map(it => {
      const el = document.createElement('span'); el.className = 'b3d-tag';
      el.textContent = (it.part.n ? it.part.n + ' · ' : '') + (it.part.name || ''); box.appendChild(el); return { it, el };
    });
  };
  let raf = 0;
  const loop = () => {
    const r = host.getBoundingClientRect();
    for (const { it, el } of tagList) {
      const w = it.box.getCenter(new THREE.Vector3()).add(it.obj.position).project(v.camera);
      el.style.transform = `translate(${((w.x + 1) / 2 * r.width).toFixed(0)}px, ${((1 - (w.y + 1) / 2) * r.height).toFixed(0)}px)`;
      el.style.opacity = w.z > 1 ? 0 : 1;
    }
    raf = requestAnimationFrame(loop);
  };
  loop();

  const tick = () => {
    if (cur >= steps.length) return stopPlay();
    show(cur + 1);
    play = setTimeout(tick, (steps[cur - 1] && steps[cur - 1].fis.size ? 1900 : 1500) / speed);
  };
  const stopPlay = () => { clearTimeout(play); play = 0; $('#b3dPlay').textContent = '▶'; };
  $('#b3dPrev').onclick = () => { stopPlay(); show(cur - 1); };
  $('#b3dNext').onclick = () => { stopPlay(); show(cur + 1); };
  $('#b3dRange').oninput = e => { stopPlay(); show(+e.target.value, false); };
  $('#b3dPlay').onclick = () => {
    if (play) return stopPlay();
    if (cur >= steps.length) show(0, false);
    $('#b3dPlay').textContent = '❚❚';
    tick();
  };
  $('#b3dSpeed').onclick = e => {
    const s = +e.target.dataset.s; if (!s) return;
    speed = s; ls.set('bqr-b3d-speed', s);
    $('#b3dSpeed').querySelectorAll('button').forEach(x => x.classList.toggle('on', +x.dataset.s === s));
  };
  const seeBtn = $('#b3dSee'); seeBtn.classList.toggle('on', v.buildSee);
  seeBtn.onclick = () => { v.buildSee = !v.buildSee; ls.set('bqr-b3d-see', v.buildSee ? '1' : '0'); seeBtn.classList.toggle('on', v.buildSee); v.applyVisibility(); };
  // Свой порядок этапов: перетаскивание за ⠿ или стрелки
  const ordEl = $('#b3dOrder');
  const stName = st => { const n = [...new Set(st.items.map(it => it.part.name).filter(Boolean))]; return n.slice(0, 2).join(', ') + (n.length > 2 ? '…' : '') || (st.boxes && st.boxes.length ? 'покупные изделия' : ''); };
  const setOrder = keys => {
    if (keys) ord[block] = keys; else { delete ord[block]; if (!block) ord = {}; }
    const curKey = cur > 0 && steps[cur - 1] ? steps[cur - 1].key : '';
    if (order) order.set(ord);
    steps = buildSteps(v, model, block, ord);
    drawOrder(); show(curKey ? steps.findIndex(st => st.key === curKey) + 1 : 0, false);
  };
  const drawOrder = () => {
    const top = ordEl.querySelector('ol') ? ordEl.querySelector('ol').scrollTop : 0;
    ordEl.innerHTML = `<div class="b3d-oh"><b>Порядок сборки</b><button class="btn sm" data-o="reset"${ord[block] || (!block && Object.keys(ord).length) ? '' : ' disabled'}>Как было</button><button class="btn sm" data-o="close">Готово</button></div>
      <ol>${steps.map((st, i) => `<li data-k="${esc(st.key)}"><i class="b3d-grip" title="Перетащите">⠿</i><span><b>${i + 1}. ${KIND[st.kind]}</b><small>${esc((block ? '' : st.label + ' · ') + stName(st))}</small></span><button data-o="up" title="Раньше"${i ? '' : ' disabled'}>↑</button><button data-o="down" title="Позже"${i < steps.length - 1 ? '' : ' disabled'}>↓</button></li>`).join('')}</ol>`;
    ordEl.querySelector('ol').scrollTop = top;
  };
  const keysNow = () => [...ordEl.querySelectorAll('li')].map(li => li.dataset.k);
  $('#b3dOrd').onclick = () => { stopPlay(); ordEl.hidden = !ordEl.hidden; $('#b3dOrd').classList.toggle('on', !ordEl.hidden); if (!ordEl.hidden) drawOrder(); };
  ordEl.onclick = e => {
    const o = e.target.dataset.o, li = e.target.closest('li');
    if (o === 'close') $('#b3dOrd').click();
    else if (o === 'reset') setOrder(null);
    else if (o && li) { const k = keysNow(), i = k.indexOf(li.dataset.k), j = i + (o === 'up' ? -1 : 1); if (j < 0 || j >= k.length) return; [k[i], k[j]] = [k[j], k[i]]; setOrder(k); }
    else if (li && !e.target.closest('.b3d-grip')) show(keysNow().indexOf(li.dataset.k) + 1, false);
  };
  ordEl.onpointerdown = e => {
    const g = e.target.closest('.b3d-grip'); if (!g) return;
    e.preventDefault(); const li = g.closest('li'), ol = li.parentNode; li.classList.add('drag'); g.setPointerCapture(e.pointerId);
    g.onpointermove = m => {
      const r = ol.getBoundingClientRect();
      if (m.clientY < r.top + 24) ol.scrollTop -= 12; else if (m.clientY > r.bottom - 24) ol.scrollTop += 12;
      for (const x of ol.children) { if (x === li) continue; const q = x.getBoundingClientRect(); if (m.clientY > q.top && m.clientY < q.bottom) { ol.insertBefore(li, m.clientY < q.top + q.height / 2 ? x : x.nextSibling); break; } }
    };
    g.onpointerup = g.onpointercancel = () => { g.onpointermove = g.onpointerup = g.onpointercancel = null; li.classList.remove('drag'); setOrder(keysNow()); };
  };
  $('#b3dFit').onclick = () => v.fit('iso', scopeBox);
  const key = e => {
    if (e.target.closest && e.target.closest('input,textarea')) return;
    if (e.key === 'ArrowRight') $('#b3dNext').click(); else if (e.key === 'ArrowLeft') $('#b3dPrev').click();
    else if (e.key === ' ') { e.preventDefault(); $('#b3dPlay').click(); } else if (e.key === 'Escape') close();
  };
  addEventListener('keydown', key);
  const close = () => {
    stopPlay(); cancelAnimationFrame(raf); removeEventListener('keydown', key); clearTimeout(lt);
    for (const it of v.items) if (it.bOff) { it.bOff = null; v.placeItem(it); }
    v.tweens = v.tweens.filter(t => t.key !== 'b3d'); v.fast.setBuild(null); v.holeGroup.visible = saved.holes; v.buildSee = saved.see;
    v.buildState = null; v.block = saved.block; v.hidden = saved.hidden;
    if (saved.explode) { v.explode = saved.explode; for (const it of v.items) v.placeItem(it); }
    v.applyVisibility(); ui.remove(); host.classList.remove('b3d-on');
  };
  $('#b3dClose').onclick = close;
  host.classList.add('b3d-on');
  show(0, false);
  v.fit('iso', scopeBox);
  return { close };
}
