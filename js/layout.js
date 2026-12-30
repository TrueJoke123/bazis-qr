// KONTUR — расстановка кнопок: панели окна 3D можно перетащить мышью или пальцем
// куда удобно (вкладки вниз, легенду ЛДСП/МДФ/ХДФ наверх и т. п.) и сохранить расположение.
// Хранится в браузере (localStorage), координаты — в долях окна, чтобы переживать смену размера.

const KEY = 'bqr-layout';
const ITEMS = [
  { key: 'tabs', sel: '#tabs', name: 'Вкладки' },
  { key: 'dock', sel: '#tab-3d .dock', name: 'Нижняя панель' },
  { key: 'tl', sel: '#tlBox', name: 'Блоки' },
  { key: 'works', sel: '#wbShow', name: 'Работы' },
  { key: 'nav', sel: '#navPad', name: 'Виды и навигация' },
  { key: 'leg', sel: '#canvas .matlegend', name: 'ЛДСП / МДФ / ХДФ' },
  { key: 'side', sel: '.kapp.k-3d #kSide', name: 'Кнопки приложения' },
  { key: 'full', sel: '.kapp.k-3d:not(.docfull) #docFull', name: 'На весь экран' },
  { key: 'ftop', sel: '.kapp.k-3d.docfull #kFTop', name: 'Верхний ряд' },
  { key: 'cube', sel: '#canvas canvas.viewcube', name: 'Куб видов' },
];

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const save = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* приватный режим */ } };
let saved = load();
let editing = null;          // { pos: черновик координат, bar }

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function place(el, p) {
  if (!el) return;
  if (!p) {
    el.classList.remove('lay-moved', 'lay-top');
    for (const k of ['position', 'left', 'top', 'right', 'bottom', 'transform', 'margin', 'inset', 'zIndex', 'maxWidth']) el.style[k] = '';
    return;
  }
  const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  const x = clamp(p.x * W, 4, Math.max(4, W - r.width - 4)), y = clamp(p.y * H, 4, Math.max(4, H - r.height - 4));
  el.classList.add('lay-moved');
  // всплывающие меню у панели вверху экрана открываем вниз
  el.classList.toggle('lay-top', y + r.height / 2 < H * 0.45);
  // Панель крепим к ближнему краю экрана: у правого края — за правую сторону, внизу — за нижнюю.
  // Тогда раскрывающиеся кнопки («Виды», «Блоки», «⋮») растут внутрь экрана, а не уходят за край.
  const right = x + r.width / 2 > W / 2, bottom = y + r.height / 2 > H / 2;
  const z = el.matches('.dock') ? parseFloat(getComputedStyle(el).zoom) || 1 : 1;   // у нижней панели свой масштаб: её пиксели крупнее экранных
  Object.assign(el.style, {
    position: 'fixed', inset: 'auto',
    left: right ? 'auto' : x / z + 'px', right: right ? Math.max(4, W - x - r.width) / z + 'px' : 'auto',
    top: bottom ? 'auto' : y / z + 'px', bottom: bottom ? Math.max(4, H - y - r.height) / z + 'px' : 'auto',
    maxWidth: `calc((100vw - 8px) / ${z})`, transform: 'none', margin: '0', zIndex: '40',
  });
}

// Применить сохранённое расположение (зовём после создания 3D: легенда и куб появляются вместе с ним).
export function applyLayout() {
  const pos = editing ? editing.pos : saved, off = Array.isArray(pos.off) ? pos.off : [];
  document.querySelectorAll('.kside [data-k]').forEach(b => b.classList.toggle('lay-off', off.includes(b.dataset.k)));
  placeSide(pos);
  for (const it of ITEMS) {
    const el = document.querySelector(it.sel);
    if (el) place(el, pos[it.key]);
  }
}
addEventListener('resize', () => applyLayout());
// «Мои кнопки» (js/mytools.js) задают состав и порядок колонки: прежние «скрытые» и порядок отсюда уходят, места остаются
export const sideOff = () => (Array.isArray(saved.off) ? saved.off : []);
export function setSideOrder(ord) { saved = { ...saved, ord }; delete saved.off; if (!ord) delete saved.ord; save(saved); applyLayout(); }

// Кнопки левой колонки приложения по одной: pos.one[ключ] = место на экране (доли свободного поля между шапкой и нижней
// панелью), pos.ord — свой порядок в колонке. Переставленные лежат в #kFree, остальные — в #kSide.
let sideKeys = [];
const field = r => {                                        // где кнопке можно стоять
  const a = document.querySelector('#kTop'), b = document.querySelector('#kBar'), t = a && a.getBoundingClientRect(), n = b && b.getBoundingClientRect();
  const y0 = (t && t.height ? t.bottom : 0) + 4, y1 = (n && n.height ? n.top : innerHeight) - 4;
  return { x0: 4, y0, w: Math.max(1, innerWidth - 8 - r.width), h: Math.max(1, y1 - y0 - r.height) };
};
function placeSide(pos) {
  const side = document.querySelector('#kSide'), free = document.querySelector('#kFree'); if (!side || !free) return;
  if (pos.sep) return placeSep(pos, side, free);
  const one = pos.one || {}, ord = Array.isArray(pos.ord) ? pos.ord : [], keys = [...ord.filter(k => sideKeys.includes(k)), ...sideKeys.filter(k => !ord.includes(k))];
  let prev = null;
  for (const k of keys) {
    const b = document.querySelector(`.kside [data-k="${k}"]`), p = one[k]; if (!b) continue;
    if (p) {
      if (b.parentElement !== free) free.append(b);
      const r = { width: b.offsetWidth || 54, height: b.offsetHeight || 46 }, f = field(r);
      b.style.left = f.x0 + clamp(p.x, 0, 1) * f.w + 'px'; b.style.top = f.y0 + clamp(p.y, 0, 1) * f.h + 'px';
    } else {
      b.style.left = b.style.top = '';
      const next = prev ? prev.nextElementSibling : side.firstElementChild;
      if (next !== b) side.insertBefore(b, next);
      prev = b;
    }
  }
}
// Кнопки разделены (pos.sep): каждая стоит сама по себе и соседей не двигает. Кнопка, у которой места ещё нет
// (была скрыта, когда разделяли), встаёт на первое свободное у левого, потом у правого края.
const vis = b => b.offsetWidth > 0;
function placeSep(pos, side, free) {
  const one = pos.one || {}, busy = [], wait = [];
  const set = (b, x, y) => { b.style.left = x + 'px'; b.style.top = y + 'px'; if (vis(b)) busy.push({ x, y, w: b.offsetWidth, h: b.offsetHeight }); };
  for (const k of sideKeys) {
    const b = document.querySelector(`.kside [data-k="${k}"]`); if (!b) continue; if (b.parentElement !== free) free.append(b);
    const p = one[k], f = field({ width: b.offsetWidth || 54, height: b.offsetHeight || 46 });
    if (p) set(b, f.x0 + clamp(p.x, 0, 1) * f.w, f.y0 + clamp(p.y, 0, 1) * f.h); else wait.push([b, f]);
  }
  for (const [b, f] of wait) {
    const w = b.offsetWidth || 54, h = b.offsetHeight || 46; let at = null;
    for (const x of [f.x0 + 4, f.x0 + f.w - 4]) for (let y = f.y0 + 4; !at && y <= f.y0 + f.h; y += h + 5) if (!busy.some(q => x < q.x + q.w && q.x < x + w && y < q.y + q.h && q.y < y + h)) at = [x, y];
    set(b, ...(at || [f.x0 + 4, f.y0 + 4]));
  }
}
const frac = r => { const f = field(r); return { x: clamp((r.left - f.x0) / f.w, 0, 1), y: clamp((r.top - f.y0) / f.h, 0, 1) }; };
// Первый перенос: остальные кнопки колонки остаются ровно там, где стоят сейчас
function split(pos) {
  if (pos.sep) return pos;
  const one = { ...(pos.one || {}) };
  document.querySelectorAll('#kSide [data-k]').forEach(b => { const r = b.getBoundingClientRect(); if (r.width) one[b.dataset.k] = frac(r); });
  return { ...pos, one, sep: 1 };
}
// Подержать палец на кнопке и тянуть: в любое место экрана — останется там, соседние кнопки не сдвигаются.
export function initSideDrag(side, free) {
  sideKeys = [...side.querySelectorAll('[data-k]')].map(b => b.dataset.k);
  let d = null, skip = 0;
  const drop = ok => {
    if (!d) return; const c = d; d = null; clearTimeout(c.t);
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', cancel, true);
    if (!c.ghost) return;
    skip = Date.now() + 400; const g = c.ghost.getBoundingClientRect(); c.box.remove(); c.b.classList.remove('lay-from');
    if (!ok || !c.moved) return;
    saved = split(saved); saved.one = { ...saved.one, [c.b.dataset.k]: frac(g) }; save(saved); applyLayout();
  };
  const put = e => { const f = field(d.r); d.ghost.style.left = clamp(e.clientX - d.dx, f.x0, f.x0 + f.w) + 'px'; d.ghost.style.top = clamp(e.clientY - d.dy, f.y0, f.y0 + f.h) + 'px'; };
  const move = e => {
    if (!d || e.pointerId !== d.id) return;
    const far = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (!d.ghost) { if (far > 10) drop(false); return; }      // повёл раньше срока — это прокрутка колонки
    e.preventDefault(); if (far > 6) d.moved = true; if (d.moved) put(e);
  };
  const up = e => { if (d && e.pointerId === d.id) drop(true); }, cancel = e => { if (d && e.pointerId === d.id) drop(false); };
  const down = e => {
    const b = e.target.closest('[data-k]'); if (!b || editing || e.button > 0) return;
    if (d) return drop(false);                                // второй палец — отмена
    const r = b.getBoundingClientRect();
    d = { b, r, id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, ghost: null, moved: false };
    d.t = setTimeout(() => {
      if (!d) return;
      const box = document.createElement('div'); box.className = 'kside lay-ghost'; const g = b.cloneNode(true); box.append(g); document.body.append(box);
      Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      g.removeAttribute('data-k'); g.removeAttribute('data-for'); d.ghost = g; d.box = box; b.classList.add('lay-from');
      try { if (navigator.vibrate) navigator.vibrate(15); } catch { /* нет вибрации */ }
    }, 420);
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', cancel, true);
  };
  for (const el of [side, free]) {
    el.addEventListener('pointerdown', down);
    el.addEventListener('touchmove', e => { if (d && d.ghost) e.preventDefault(); }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('click', e => { if (Date.now() < skip) { e.preventDefault(); e.stopPropagation(); } }, true);
  }
  applyLayout();
  if (window.ResizeObserver) new ResizeObserver(() => { if (free.offsetWidth) placeSide(editing ? editing.pos : saved); }).observe(free);   // колонка снова показана: места — по нынешним панелям
}

function bar() {
  const b = document.createElement('div');
  b.className = 'laybar glass';
  b.innerHTML = `<span>${document.documentElement.classList.contains('kapp') ? 'Перетащите панели пальцем. Нажмите кнопку в колонке, чтобы скрыть её или вернуть. Одну кнопку можно переставить и без этого режима: подержите на ней палец и тяните' : 'Перетащите панели и кнопки мышью'}</span>
    <button class="btn grad" data-a="save" disabled>Сохранить расположение</button>
    <button class="btn ghost" data-a="reset" title="Вернуть всё на свои места">Сбросить</button>
    <button class="btn ghost" data-a="tools" title="Добавить, убрать или поменять кнопки">Мои кнопки</button>
    <button class="btn ghost" data-a="cancel">Отмена</button>`;
  b.onclick = e => {
    const a = e.target.closest('button') && e.target.closest('button').dataset.a; if (!a) return;
    if (a === 'save') { saved = editing.pos; save(saved); stopEdit(); toastLay('✓ Расположение кнопок сохранено'); }
    else if (a === 'tools') { stopEdit(); document.querySelector('#bTools').click(); }
    else if (a === 'reset') { editing.pos = {}; applyLayout(); b.querySelector('[data-a=save]').disabled = false; }
    else stopEdit();
  };
  return b;
}

function toastLay(t) {
  const d = document.createElement('div'); d.className = 'laytoast glass'; d.textContent = t;
  document.body.appendChild(d); setTimeout(() => d.remove(), 2400);
}

// Во время расстановки клики по кнопкам не срабатывают — их можно только тянуть.
function swallow(e) {
  if (!editing || e.target.closest('.laybar')) return;
  if (e.target.closest('.kside')) { e.preventDefault(); e.stopPropagation(); return; }   // кнопки колонки: см. sideDown
  if (ITEMS.some(it => { const el = document.querySelector(it.sel); return el && el.contains(e.target); })) { e.preventDefault(); e.stopPropagation(); }
}

// Режим «Переставить кнопки»: каждая кнопка колонки тянется сама по себе; нажатие без сдвига скрывает её или возвращает
function sideDown(e, b) {
  e.preventDefault(); e.stopPropagation();
  const k = b.dataset.k, r = b.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, x0 = e.clientX, y0 = e.clientY; let moved = false;
  const dirty = () => { editing.bar.querySelector('[data-a=save]').disabled = false; };
  const move = ev => {
    if (!editing || ev.pointerId !== e.pointerId) return; ev.preventDefault();
    if (!moved) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; moved = true; editing.pos = split(editing.pos); applyLayout(); b.classList.add('lay-drag'); }
    const g = { left: ev.clientX - dx, top: ev.clientY - dy, width: r.width, height: r.height };
    editing.pos = { ...editing.pos, one: { ...editing.pos.one, [k]: frac(g) } }; placeSide(editing.pos); dirty();
  };
  const up = ev => {
    if (ev.pointerId !== e.pointerId) return; b.classList.remove('lay-drag');
    removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
    if (moved || !editing || ev.type !== 'pointerup') return;
    const off = Array.isArray(editing.pos.off) ? editing.pos.off : [];
    editing.pos = { ...editing.pos, off: off.includes(k) ? off.filter(v => v !== k) : [...off, k] }; applyLayout(); dirty();
  };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}

function onDown(e) {
  if (!editing || e.button > 0 || e.target.closest('.laybar')) return;
  const kb = e.target.closest('.kside [data-k]'); if (kb) return sideDown(e, kb);
  const it = ITEMS.find(i => { const el = document.querySelector(i.sel); return el && el.contains(e.target); });
  if (!it) return;
  e.preventDefault(); e.stopPropagation();
  const el = document.querySelector(it.sel), r = el.getBoundingClientRect();
  const dx = e.clientX - r.left, dy = e.clientY - r.top, x0 = e.clientX, y0 = e.clientY; let moved = false;
  el.classList.add('lay-drag');
  const move = ev => {
    ev.preventDefault(); if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; moved = true;
    const p = { x: (ev.clientX - dx) / innerWidth, y: (ev.clientY - dy) / innerHeight };
    editing.pos = { ...editing.pos, [it.key]: p };
    place(el, p);
    editing.bar.querySelector('[data-a=save]').disabled = false;
  };
  const up = () => {
    el.classList.remove('lay-drag'); removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); };
  addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
}

export function startLayoutEdit() {
  if (editing) return;
  editing = { pos: { ...saved }, bar: bar() };
  document.body.appendChild(editing.bar);
  document.body.classList.add('layedit');
  for (const t of ['click', 'dblclick', 'mousedown', 'contextmenu']) addEventListener(t, swallow, true);
  addEventListener('pointerdown', onDown, true);
  document.querySelectorAll('.grp.open').forEach(g => g.classList.remove('open'));
  applyLayout();
}

function stopEdit() {
  if (!editing) return;
  editing.bar.remove(); editing = null;
  document.body.classList.remove('layedit');
  for (const t of ['click', 'dblclick', 'mousedown', 'contextmenu']) removeEventListener(t, swallow, true);
  removeEventListener('pointerdown', onDown, true);
  applyLayout();
}
