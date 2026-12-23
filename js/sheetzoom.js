// Увеличение листов сборочного и раскроя: каждый лист — в своей рамке и увеличивается внутри неё,
// соседние листы стоят на месте. Ctrl + колесо или двойное касание, щипок двумя пальцами, кнопки «＋ / －»;
// увеличенный лист двигается мышью или пальцем. Лист всегда вписан в ширину страницы: на узком экране уменьшен, на широком увеличен. В печать не попадает.
const mem = new Map();                                  // раздел:заголовок листа → {z, x, y}, чтобы перерисовка не сбивала
const MAX = 8;
export function initSheetZoom(root, box) {
  if (!root || !box) return;
  const list = [...box.querySelectorAll('.sc-sheet')].map((el, i) => {
    let w = el.parentElement;
    if (!w.classList.contains('sc-zw')) { w = document.createElement('div'); w.className = 'sc-zw'; el.replaceWith(w); w.appendChild(el); }
    const h = el.querySelector('.sc-head h1'), key = `${root.id}:${h ? h.textContent : i}`;
    return { el, w, key, n: i + 1, k: 1, W: 0, H: 0, ...(mem.get(key) || { z: 1, x: 0, y: 0 }) };
  });
  if (!list.length) return;
  const of = new Map(list.map(s => [s.w, s])), at = t => { const w = t && t.closest && t.closest('.sc-zw'); return w && of.get(w); };
  let cur = null;
  const bar = document.createElement('div');
  bar.className = 'szoom noprint';
  bar.innerHTML = '<button type="button" data-z="-" title="Уменьшить этот лист">－</button><span></span><button type="button" data-z="+" title="Увеличить этот лист (или Ctrl + колесо мыши над листом)">＋</button><button type="button" data-z="1" title="Обычный размер листа">1:1</button>';
  root.prepend(bar);
  const lab = bar.querySelector('span');
  // лист, к которому относятся кнопки: последний под мышью или пальцем, пока он на экране, иначе самый видимый
  const vis = s => { const r = s.w.getBoundingClientRect(); return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); };
  const pick = () => cur && vis(cur) > 80 ? cur : (cur = list.reduce((a, s) => vis(s) > vis(a) ? s : a, list[0]));
  const show = () => { const s = pick(); lab.textContent = `${Math.round(s.z * 100)} %`; lab.title = `Лист ${s.n}`; };
  const draw = s => {
    const k = s.k * s.z, fw = s.W * s.k, fh = s.H * s.k;
    s.x = Math.min(0, Math.max(fw - s.W * k, s.x)); s.y = Math.min(0, Math.max(fh - s.H * k, s.y));
    const plain = s.z === 1 && s.k === 1;
    s.w.classList.toggle('on', !plain); s.w.classList.toggle('zoomed', s.z > 1);
    s.w.style.width = plain ? '' : fw + 'px'; s.w.style.height = plain ? '' : fh + 'px';
    s.el.style.transform = plain ? '' : `translate(${s.x}px, ${s.y}px) scale(${k})`;
    mem.set(s.key, { z: s.z, x: s.x, y: s.y });
    if (s === cur) show();
  };
  const fit = () => {
    const cw = box.clientWidth; if (!cw) return;
    for (const s of list) {
      const W = s.el.offsetWidth, H = s.el.offsetHeight; if (!W || !H) continue;
      s.W = W; s.H = H; s.k = cw / W; if (Math.abs(s.k - 1) < .004) s.k = 1; draw(s);
    }
  };
  // точка (cx, cy) экрана остаётся на месте
  const zoomTo = (s, z, cx, cy) => {
    if (!s.W) fit();
    z = Math.min(MAX, Math.max(1, z)); if (Math.abs(z - 1) < 0.03) z = 1;
    const r = s.w.getBoundingClientRect(), px = (cx == null ? r.width / 2 : cx - r.left), py = (cy == null ? r.height / 2 : cy - r.top);
    s.x = px - (px - s.x) * z / s.z; s.y = py - (py - s.y) * z / s.z; s.z = z; cur = s; draw(s);
  };
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-z]'); if (!b) return;
    const s = pick(), v = b.dataset.z; zoomTo(s, v === '1' ? 1 : s.z * (v === '+' ? 1.25 : 1 / 1.25));
  });
  box.addEventListener('wheel', e => {
    const s = (e.ctrlKey || e.metaKey) && at(e.target); if (!s) return;
    e.preventDefault();                          // не даём браузеру менять масштаб всей страницы
    zoomTo(s, s.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
  }, { passive: false });
  // мышь: увеличенный лист двигаем за любое место; в «Редактировать» — кроме того, что двигается само
  const busy = t => t.closest('button, a, input, select, .annobj, .annl > *, [contenteditable]') || (box.closest('.ann-edit') && t.closest('svg text, svg.co g, svg.co circle, g.dmg'));
  box.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') { const s = at(e.target); if (s && s !== cur) { cur = s; show(); } } });
  box.addEventListener('pointerdown', e => {
    const s = at(e.target); if (!s) return; cur = s; show();
    if (e.pointerType !== 'mouse' || e.button || s.z === 1 || busy(e.target)) return;
    const x0 = e.clientX - s.x, y0 = e.clientY - s.y, sx = e.clientX, sy = e.clientY; let moved = false;
    const mv = ev => { if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return; moved = true; s.x = ev.clientX - x0; s.y = ev.clientY - y0; draw(s); };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (moved) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 0); }
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    if (!e.target.closest('text')) e.preventDefault();
  });
  // пальцы: двумя — масштаб и сдвиг, одним — сдвиг увеличенного листа (у края листа страница листается как обычно)
  let g = null, tap = null;
  const two = t => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1 });
  const start = e => {
    const s = at(e.target); g = null; if (!s) return; cur = s;
    if (e.touches.length === 2) { g = { s, ...two(e.touches), z: s.z }; e.preventDefault(); }
    else if (e.touches.length === 1 && s.z > 1 && !busy(e.target)) g = { s, one: true, x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  box.addEventListener('touchstart', start, { passive: false });
  box.addEventListener('touchmove', e => {
    if (!g) return; const s = g.s;
    if (!g.one && e.touches.length === 2) {
      e.preventDefault(); const t = two(e.touches);
      s.x += t.x - g.x; s.y += t.y - g.y; zoomTo(s, s.z * t.d / g.d, t.x, t.y); g = { s, ...t }; tap = null; return;
    }
    if (!g.one || e.touches.length !== 1) return;
    const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y;
    if (!g.go) {                                  // лист уже у края в эту сторону — пусть листается страница
      const y = Math.min(0, Math.max(s.H * s.k * (1 - s.z), s.y + dy));
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(y - s.y) < 0.5) { g = null; return; }
      g.go = true;
    }
    if (e.cancelable) e.preventDefault();
    s.x += dx; s.y += dy; g.x = t.clientX; g.y = t.clientY; draw(s); tap = null;
  }, { passive: false });
  box.addEventListener('touchend', e => {
    if (e.touches.length) { start(e); return; }
    const s = at(e.target), t = e.changedTouches[0]; g = null;
    if (!s || !t || box.closest('.ann-edit') || busy(e.target)) return;
    const now = performance.now();
    if (tap && tap.s === s && now - tap.t < 320 && Math.hypot(tap.x - t.clientX, tap.y - t.clientY) < 30) { e.preventDefault(); zoomTo(s, s.z > 1 ? 1 : 2.5, t.clientX, t.clientY); tap = null; }
    else tap = { s, t: now, x: t.clientX, y: t.clientY };
  }, { passive: false });
  let raf = 0; const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (box.isConnected) fit(); }); };
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => { if (!box.isConnected) { ro.disconnect(); return; } later(); }); ro.observe(box); list.forEach(s => ro.observe(s.el)); }
  fit(); show();
}
