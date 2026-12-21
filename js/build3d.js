// 3D-сборка: пошаговая инструкция по модели. Готовое изделие — прозрачный контур, собранное — как есть,
// детали текущего этапа подсвечены, подлетают на место и подписаны. Слева — что ставим и какой крепёж.
// Порядок: по блокам; в блоке — дно, боковины, крыша, перегородки, задняя стенка, полки, планки/цоколь,
// ящики, двери, покупная фурнитура. Открывается кнопкой «3D-сборка» или ссылкой ...&build=<блок> (QR на листе).
import * as THREE from 'three';
import { esc } from './model.js';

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
export function buildSteps(v, model, block) {
  const all = v.items.filter(it => !isRoom(it));
  const blocks = block ? [block] : [...new Set((model.blocks || []).filter(b => b && b !== '—'))].concat(all.some(it => (it.part.block || '—') === '—') ? ['—'] : []);
  const steps = [];
  const fac = v.facadeSet ? v.facadeSet() : new Set();
  for (const b of blocks) {
    const its = all.filter(it => (it.part.block || '—') === b);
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
    if (rest.length) push('furn', rest, new THREE.Vector3(0, span * 0.35, 0));
    // внутри вида: снизу вверх, слева направо
    const key = st => { const bb = new THREE.Box3(); st.items.forEach(it => it.box && bb.union(it.box)); const c = bb.getCenter(new THREE.Vector3()); return c.y * 10 + (lat === 'x' ? c.x : c.z) * 0.001; };
    for (const k of ORDER) for (const st of (bySt.get(k) || []).sort((a, b) => key(a) - key(b))) steps.push(st);
  }
  // крепёж этапа: отверстия деталей этапа, каждый экземпляр крепежа — один раз (на первом этапе, где встретился)
  const seen = new Set();
  for (const st of steps) {
    const f = new Map();
    for (const it of st.items) for (const h of it.part.holes || []) {
      if (!h.f || h.fi == null || h.fi < 0 || seen.has(h.fi)) continue;
      seen.add(h.fi); f.set(h.f, (f.get(h.f) || 0) + 1);
    }
    st.fast = [...f].sort((a, b) => b[1] - a[1]);
  }
  return steps;
}

export function openBuild3D(v, model, { block = '', toast } = {}) {
  const host = v.el;
  const old = host.querySelector('.b3d'); if (old) old.remove();
  const steps = buildSteps(v, model, block);
  if (!steps.length) { if (toast) toast('Нечего собирать: в ' + (block ? 'блоке нет деталей' : 'модели нет деталей')); return; }
  const scope = new Set(steps.flatMap(st => st.items));
  const totalParts = [...scope].filter(it => !it.part.buy).length;
  const totalFast = steps.reduce((a, st) => a + st.fast.reduce((x, f) => x + f[1], 0), 0);
  const saved = { block: v.block, hidden: new Set(v.hidden), explode: v.explode, glow: v.glow };
  if (v.explode) { v.explode = 0; for (const it of v.items) v.placeItem(it); }
  if (v.resetManual) v.resetManual();
  for (const m of v.movers || []) if (m.k) { m.k = 0; for (const it of m.items) v.placeItem(it); }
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
      <div class="b3d-row"><button class="btn sm" id="b3dFit" title="Показать всё">В центр</button><button class="btn sm" id="b3dClose">✕ Закрыть сборку</button></div>
    </div>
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
  const show = (i, anim = true) => {
    i = Math.max(0, Math.min(steps.length, i));
    const back = i < cur; cur = i;
    const st = steps[i - 1];
    const state = new Map();
    steps.forEach((s, k) => s.items.forEach(it => state.set(it.part, k < i - 1 ? 'done' : k === i - 1 ? 'cur' : 'ghost')));
    v.buildState = state;
    for (const it of v.items) if (it.bOff) { it.bOff = null; v.placeItem(it); }
    if (st && anim && !back) {
      for (const it of st.items) {
        it.bOff = st.from.clone(); v.placeItem(it);
        v.tweens.push({ t0: performance.now(), dur: 750, ease: k => 1 - Math.pow(1 - k, 3), step: k => { it.bOff = k >= 1 ? null : st.from.clone().multiplyScalar(1 - k); v.placeItem(it); } });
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
    for (const it of st.items) for (const h of it.part.holes || []) {
      if (hp || !h.f || h.fi == null || h.fi < 0) continue;
      const w = holesW.find(x => x.f === h.fi && x.p);
      if (w) hp = { w, name: h.f };
    }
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
    }, 900);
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

  const stopPlay = () => { clearInterval(play); play = 0; $('#b3dPlay').textContent = '▶'; };
  $('#b3dPrev').onclick = () => { stopPlay(); show(cur - 1); };
  $('#b3dNext').onclick = () => { stopPlay(); show(cur + 1); };
  $('#b3dRange').oninput = e => { stopPlay(); show(+e.target.value, false); };
  $('#b3dPlay').onclick = () => {
    if (play) return stopPlay();
    if (cur >= steps.length) show(0, false);
    $('#b3dPlay').textContent = '❚❚';
    play = setInterval(() => { if (cur >= steps.length) return stopPlay(); show(cur + 1); }, 1500);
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
