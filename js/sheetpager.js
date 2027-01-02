// Листы на весь экран (js/docfull.js): телефон и приложение показывают по одному листу, экран — альбомный.
// Где экран не поворачивается по команде (iPhone, старое приложение), поворачивается сам лист.
// Палец в сторону — другой лист, два пальца или двойное касание — увеличение. Показываются копии: сами листы не меняются.
let P = null;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sheetsOf = tab => [...tab.querySelectorAll('.sc-sheet')].filter(s => !s.closest('.snav-p, .shp, .annloupe') && s.offsetParent);

export const pagerStage = () => P && P.st;
export const pagerTab = () => P && P.tab;
export const pagerLive = () => !!(P && P.box.isConnected && P.list.every(s => s.isConnected));
// Листание голосом: '+', '-', 'end' или номер. '' — получилось
export function pagerGo(k) {
  const n = P.list.length, now = P.i, to = k === '+' ? now + 1 : k === '-' ? now - 1 : k === 'end' ? n - 1 : k - 1;
  if (to < 0) return k === '-' ? 'Это первый лист' : 'Такого листа нет'; if (to >= n) return k === '+' ? 'Это последний лист' : 'Всего листов: ' + n;
  P.go(to - now); return '';
}
export function closePager() {
  if (!P) return; const p = P; P = null;
  p.free(); p.box.remove(); document.documentElement.classList.remove('shpon');
  const s = p.list[p.i]; if (s && s.isConnected) (s.closest('.sc-zw') || s).scrollIntoView({ block: 'start' });
}
export function openPager(tab) {
  closePager();
  const list = sheetsOf(tab); if (!list.length) return false;
  const seen = s => { const r = s.getBoundingClientRect(); return Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); };
  let i = list.reduce((a, s, k) => seen(s) > seen(list[a]) ? k : a, 0);
  const box = document.createElement('div'); box.className = 'shp noprint';
  box.innerHTML = '<div class="shp-st"><div class="shp-v"></div><button type="button" class="shp-a l" data-s="-1" aria-label="Предыдущий лист">‹</button><button type="button" class="shp-a r" data-s="1" aria-label="Следующий лист">›</button><div class="shp-n" aria-live="polite"></div></div>';
  (list[0].closest('.sc') || tab).append(box);          // внутри своего раздела: те же стили, что у листов
  const st = box.firstChild, view = st.firstChild, lab = st.querySelector('.shp-n');
  let W = 1, H = 1, rot = false, z = 1, x = 0, y = 0, dx = 0;
  const made = new Map();
  const get = k => {
    if (k < 0 || k >= list.length) return null;
    let o = made.get(k); if (o) return o;
    const d = document.createElement('div'); d.className = 'shp-p';
    const c = list[k].cloneNode(true); c.removeAttribute('id'); c.style.transform = '';
    c.querySelectorAll('.noprint, .annres, .anntip, script').forEach(e => e.remove());
    c.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
    c.inert = true; d.append(c); view.append(d); o = { d, c, w: c.offsetWidth || 1062, h: c.offsetHeight || 733 }; made.set(k, o); return o;
  };
  const draw = anim => {
    for (const [k, o] of made) if (Math.abs(k - i) > 1) { o.d.remove(); made.delete(k); }
    for (const k of [i, i - 1, i + 1]) {
      const o = get(k); if (!o) continue;
      const f = Math.min(W / o.w, H / o.h), s = f * (k === i ? z : 1);
      if (k === i) {
        const w = o.w * s, h = o.h * s;
        x = w <= W ? (W - w) / 2 : clamp(x, W - w, 0); y = h <= H ? (H - h) / 2 : clamp(y, H - h, 0);
      }
      const px = k === i ? x + dx : (W - o.w * f) / 2 + (k - i) * (W + 24) + dx, py = k === i ? y : (H - o.h * f) / 2;
      o.d.style.transition = anim ? 'transform .22s ease-out' : 'none';
      o.d.style.transform = `translate(${px}px, ${py}px) scale(${s})`;
    }
    lab.textContent = `${i + 1} / ${list.length}`;
    st.querySelector('.l').hidden = !i; st.querySelector('.r').hidden = i === list.length - 1;
  };
  const go = d => { const n = clamp(i + d, 0, list.length - 1); if (n !== i) { i = n; z = 1; } dx = 0; if (P) P.i = i; draw(true); };
  const size = () => {
    const iw = innerWidth, ih = innerHeight; rot = ih > iw; W = rot ? ih : iw; H = rot ? iw : ih;
    st.style.width = W + 'px'; st.style.height = H + 'px'; st.style.transform = rot ? `translateX(${iw}px) rotate(90deg)` : ''; draw();
  };
  const loc = e => rot ? [e.clientY, innerWidth - e.clientX] : [e.clientX, e.clientY];
  const zoom = (n, cx, cy) => {
    const o = get(i), f = Math.min(W / o.w, H / o.h); n = clamp(n, 1, 8); if (n < 1.04) n = 1;
    const mx = (cx - x) / (f * z), my = (cy - y) / (f * z); z = n; x = cx - mx * f * z; y = cy - my * f * z;
  };
  const pt = new Map(); let g = null, tap = null, moved = false;
  const grip = () => {
    const a = [...pt.values()]; if (!a.length) { g = null; return; }
    g = a.length > 1 ? { two: 1, d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) || 1, z } : { px: a[0][0], py: a[0][1], x, y };
  };
  view.addEventListener('pointerdown', e => { if (e.button > 0) return; if (!pt.size) moved = false; pt.set(e.pointerId, loc(e)); try { view.setPointerCapture(e.pointerId); } catch { /* ok */ } if (pt.size > 1) { dx = 0; moved = true; } grip(); });
  view.addEventListener('pointermove', e => {
    if (!pt.has(e.pointerId) || !g) return; pt.set(e.pointerId, loc(e)); const a = [...pt.values()];
    if (g.two) { if (a.length > 1) zoom(g.z * Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) / g.d, (a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2); }
    else { const ex = a[0][0] - g.px, ey = a[0][1] - g.py; if (Math.hypot(ex, ey) > 8) moved = true; if (z > 1) { x = g.x + ex; y = g.y + ey; } else dx = ex; }
    draw();
  });
  const up = e => {
    if (!pt.delete(e.pointerId)) return;
    if (!pt.size) {
      if (z === 1 && Math.abs(dx) > Math.min(90, W * 0.12) && e.type === 'pointerup') go(dx < 0 ? 1 : -1);
      else { dx = 0; draw(true); }
      if (!moved && e.type === 'pointerup') {
        const [cx, cy] = loc(e), t = Date.now();
        if (tap && t - tap.t < 320 && Math.hypot(cx - tap.x, cy - tap.y) < 40) { zoom(z > 1 ? 1 : 2.5, cx, cy); draw(true); tap = null; } else tap = { t, x: cx, y: cy };
      }
    }
    grip();
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('wheel', e => { e.preventDefault(); const [cx, cy] = loc(e); zoom(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), cx, cy); draw(); }, { passive: false });
  st.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) go(+b.dataset.s); });
  // жесты листов сайта (увеличение, правка размеров) на копиях не нужны
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'click', 'dblclick', 'mousedown', 'contextmenu']) box.addEventListener(t, e => e.stopPropagation());
  const key = e => { const d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key]; if (d) { e.preventDefault(); go(d); } };
  addEventListener('resize', size); addEventListener('keydown', key);
  document.documentElement.classList.add('shpon');
  P = { box, st, tab, list, i, go, free() { removeEventListener('resize', size); removeEventListener('keydown', key); } };
  size();
  return true;
}
