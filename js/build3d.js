// 3D-сборка: пошаговая инструкция по модели. Готовое изделие — прозрачный контур, собранное — как есть,
// детали текущего этапа подсвечены, подлетают на место и подписаны. Слева — что ставим и какой крепёж.
// Порядок: по блокам; в блоке — дно, боковины, крыша, перегородки, задняя стенка, полки, планки/цоколь,
// ящики, двери, покупная фурнитура. Открывается кнопкой «3D-сборка» или ссылкой ...&build=<блок> (QR на листе).
import * as THREE from 'three';
import { esc } from './model.js';

const KIND = {
  bottom: 'Дно', side: 'Боковина', top: 'Крыша', part: 'Перегородка', back: 'Задняя стенка',
  shelf: 'Полка', rail: 'Планка', plinth: 'Цоколь', drawer: 'Ящик', door: 'Дверь', furn: 'Фурнитура',
};
const ORDER = ['bottom', 'side', 'top', 'part', 'back', 'shelf', 'rail', 'plinth', 'drawer', 'door', 'furn'];
const isRoom = it => it.cat === 'room' || /^\s*(стена|помещ|потолок)/i.test(it.part.mat || '') || /помещ|комнат/i.test((it.part.name || '') + ' ' + (it.part.path || ''));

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
      else push('door', mi, front.clone().multiplyScalar(span * 0.45));
    }
    for (const it of own) {
      if (used.has(it)) continue;
      const p = it.part, m = p.m, n = new THREE.Vector3(m[9], m[10], m[11]).normalize();
      const c = it.box.getCenter(new THREE.Vector3()), s = it.box.getSize(new THREE.Vector3()), t = p.t || 16;
      let kind, from;
      if (Math.abs(n.y) > 0.7) {
        if (c.y - box.min.y < t * 1.5 + 30) { kind = 'bottom'; from = new THREE.Vector3(0, span * 0.5, 0); }
        else if (box.max.y - c.y < t * 1.5 + 2) { kind = 'top'; from = new THREE.Vector3(0, span * 0.5, 0); }
        else { kind = 'shelf'; from = front.clone().multiplyScalar(span * 0.5); }
      } else if (t <= 6 && s.y > 200) { kind = 'back'; from = front.clone().multiplyScalar(-span * 0.5); }
      else if (Math.abs(lat === 'x' ? n.x : n.z) > 0.7) {
        const lo = lat === 'x' ? box.min.x : box.min.z, hi = lat === 'x' ? box.max.x : box.max.z, cc = lat === 'x' ? c.x : c.z;
        const out = new THREE.Vector3(lat === 'x' ? 1 : 0, 0, lat === 'z' ? 1 : 0);
        if (cc - lo < t + 3) { kind = 'side'; from = out.multiplyScalar(-span * 0.5); }
        else if (hi - cc < t + 3) { kind = 'side'; from = out.multiplyScalar(span * 0.5); }
        else { kind = 'part'; from = new THREE.Vector3(0, span * 0.5, 0); }
      } else {
        kind = s.y < 160 && c.y - box.min.y < 200 ? 'plinth' : 'rail';
        from = front.clone().multiplyScalar(span * 0.45);
      }
      push(kind, [it], from);
    }
    const buy = its.filter(it => it.part.buy);
    if (buy.length) push('furn', buy, new THREE.Vector3(0, span * 0.35, 0));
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
    <div class="b3d-tags" id="b3dTags"></div>`;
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
    stopPlay(); cancelAnimationFrame(raf); removeEventListener('keydown', key);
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
