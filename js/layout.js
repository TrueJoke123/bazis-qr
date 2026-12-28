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
  { key: 'mic', sel: '.kapp.k-3d #micBtn', name: 'Голос' },
  { key: 'full', sel: '.kapp.k-3d #docFull', name: 'На весь экран' },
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
  document.querySelectorAll('#kSide [data-k]').forEach(b => b.classList.toggle('lay-off', off.includes(b.dataset.k)));
  for (const it of ITEMS) {
    const el = document.querySelector(it.sel);
    if (el) place(el, pos[it.key]);
  }
}
addEventListener('resize', () => applyLayout());

function bar() {
  const b = document.createElement('div');
  b.className = 'laybar glass';
  b.innerHTML = `<span>${document.documentElement.classList.contains('kapp') ? 'Перетащите панели пальцем. Нажмите кнопку в колонке, чтобы скрыть её или вернуть' : 'Перетащите панели и кнопки мышью'}</span>
    <button class="btn grad" data-a="save" disabled>Сохранить расположение</button>
    <button class="btn ghost" data-a="reset" title="Вернуть всё на свои места">Сбросить</button>
    <button class="btn ghost" data-a="cancel">Отмена</button>`;
  b.onclick = e => {
    const a = e.target.closest('button') && e.target.closest('button').dataset.a; if (!a) return;
    if (a === 'save') { saved = editing.pos; save(saved); stopEdit(); toastLay('✓ Расположение кнопок сохранено'); }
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
  if (ITEMS.some(it => { const el = document.querySelector(it.sel); return el && el.contains(e.target); })) { e.preventDefault(); e.stopPropagation(); }
}

function onDown(e) {
  if (!editing || e.button > 0 || e.target.closest('.laybar')) return;
  const it = ITEMS.find(i => { const el = document.querySelector(i.sel); return el && el.contains(e.target); });
  if (!it) return;
  e.preventDefault(); e.stopPropagation();
  const el = document.querySelector(it.sel), r = el.getBoundingClientRect();
  const dx = e.clientX - r.left, dy = e.clientY - r.top, x0 = e.clientX, y0 = e.clientY; let moved = false;
  const one = it.key === 'side' && [...el.querySelectorAll('[data-k]')].find(b => { const q = b.getBoundingClientRect(); return e.clientY >= q.top && e.clientY <= q.bottom; });
  el.classList.add('lay-drag');
  const move = ev => {
    ev.preventDefault(); if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; moved = true;
    const p = { x: (ev.clientX - dx) / innerWidth, y: (ev.clientY - dy) / innerHeight };
    editing.pos = { ...editing.pos, [it.key]: p };
    place(el, p);
    editing.bar.querySelector('[data-a=save]').disabled = false;
  };
  const up = () => {
    if (!moved && one) {                                   // нажатие без сдвига: скрыть кнопку колонки или вернуть
      const k = one.dataset.k, off = Array.isArray(editing.pos.off) ? editing.pos.off : [];
      editing.pos = { ...editing.pos, off: off.includes(k) ? off.filter(v => v !== k) : [...off, k] };
      applyLayout(); editing.bar.querySelector('[data-a=save]').disabled = false;
    }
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
