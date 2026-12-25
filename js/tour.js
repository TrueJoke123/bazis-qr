// Подсказки для нового пользователя: по шагам подсвечивает кнопки и объясняет, что они делают.
// Показываются один раз (отметка в localStorage), заново — из «Справки». Шаг, чей кнопки нет на экране, пропускается.

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const LS = { get: k => { try { return localStorage.getItem(k); } catch { return '1'; } }, set: k => { try { localStorage.setItem(k, '1'); } catch { /* ok */ } } };

// Шаги для страницы модели (3D и документы).
export const MODEL_STEPS = [
  { title: 'Добро пожаловать в KONTUR', text: 'Короткая подсказка по экрану — 1 минута.\nПовернуть модель — зажмите левую кнопку мыши (на телефоне — один палец), приблизить — колесо или щипок, сдвинуть — правая кнопка или два пальца.' },
  { sel: '#tabs', title: 'Вкладки', text: '3D-модель и документы по ней. Под «⋮» — детали, спецификация, сборочный чертёж, чек-лист, бирки с QR и деталировка.' },
  { sel: '#bBlocks, #blockSel', title: 'Блоки', text: 'Показать один шкаф или тумбу. «Все» — вернуть всю модель и сбросить вид.' },
  { sel: '#navPad', title: 'Виды', text: 'Быстрый поворот: спереди, сбоку, сверху, 3D. Кубик справа вверху тоже поворачивает модель — нажмите на грань.' },
  { sel: '#bOpen', title: 'Открыть', text: 'Открыть всё, только дверцы или только ящики. Одну дверь — двойной щелчок по ней.' },
  { sel: '#bDimPanel', title: 'Размеры', text: 'Габариты изделия и шкафов, внутренние размеры, посадка на замер и линейка.' },
  { sel: '#bFacadeTop', title: 'Скрыть фасады', text: 'Прячет все фасады, только дверные или только у ящиков — видно внутреннее устройство и размеры между полками.' },
  { sel: '#bCallout', title: 'Выноска', text: 'Щёлкните по детали и напишите текст — выноска сохранится в модели. Цвет контура выбирается в окне выноски.' },
  { sel: '#bBuild', title: '3D-сборка', text: 'Пошаговая инструкция: что ставить, в каком порядке и каким крепежом.' },
  { sel: '#bMore', title: 'Все инструменты', text: 'Остальные кнопки: присадка, фурнитура, тени, экскурсия, скриншот и другие.' },
  { sel: '#shareBtn', title: 'Поделиться', text: 'Ссылка и QR для клиента — модель откроется на телефоне без лишних деталей.' },
  { sel: '#helpBtn', title: 'Справка', text: 'Подробная справка. Там же можно снова показать эти подсказки.' },
];
// Шаги для стартовой страницы.
export const HOME_STEPS = [
  { title: 'Добро пожаловать в KONTUR', text: 'Сайт показывает мебель из Базиса и PRO100 в 3D: ссылка и QR для клиента, детали, чертежи, бирки и сборка для цеха. Пара подсказок по экрану.' },
  { sel: '.loginbox', title: 'Вход и регистрация', text: 'Аккаунт бесплатный: в нём хранятся ваши модели, ссылки и QR для клиентов.' },
  { sel: '#stBazis, .hero a[download]', title: 'Скрипт для Базиса', text: 'Скачайте скрипт KONTUR, положите в папку скриптов Базиса и запустите на открытой модели — она появится на сайте.' },
  { sel: '#stWorks', title: 'Мои работы', text: 'Все ваши модели: открыть, поделиться, удалить.' },
  { sel: '#stKromka, .hero a[href="kromka.html"]', title: 'Калькулятор кромки', text: 'Онлайн-сервис: сколько метров кромки осталось в бухте и хватит ли на заказ.' },
  { sel: '#styleBtn', title: 'Оформление', text: 'Светлая или тёмная тема, неон, фон и вид кнопок.' },
  { sel: '#helpBtn', title: 'Справка', text: 'Как пользоваться 3D-просмотрщиком. Там же можно снова показать эти подсказки.' },
];

const shown = el => { if (!el || el.closest('[hidden]')) return false; const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
const find = sel => { for (const s of sel.split(',')) { const el = [...document.querySelectorAll(s.trim())].find(shown); if (el) return el; } return null; };

let active = null;
// key — отметка «уже показывали»; force — показать даже если уже видели.
export function startTour(steps, { key, force = false } = {}) {
  if (active) active.end();
  if (!force && key && LS.get(key)) return;
  const list = steps.filter(s => !s.sel || find(s.sel));
  if (!list.length) return;
  const ov = document.createElement('div'); ov.className = 'tourov noprint';
  ov.innerHTML = '<div class="tourhole"></div><div class="tourtip glass" role="dialog" aria-live="polite"></div>';
  document.body.appendChild(ov);
  const hole = ov.querySelector('.tourhole'), tip = ov.querySelector('.tourtip');
  let i = 0;
  const pos = () => {
    const s = list[i], el = s.sel && find(s.sel), pad = 6;
    if (el) {
      const r = el.getBoundingClientRect();
      Object.assign(hole.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px', display: '' });
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let y = r.bottom + 14; if (y + h > innerHeight - 8) y = r.top - h - 14; if (y < 8) y = Math.min(innerHeight - h - 8, r.bottom + 14);
      const x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
      tip.style.left = x + 'px'; tip.style.top = Math.max(8, y) + 'px'; tip.classList.remove('mid');
    } else {
      Object.assign(hole.style, { left: '50%', top: '50%', width: '0px', height: '0px' });
      tip.style.left = Math.max(8, (innerWidth - tip.offsetWidth) / 2) + 'px'; tip.style.top = Math.max(8, (innerHeight - tip.offsetHeight) / 2) + 'px'; tip.classList.add('mid');
    }
  };
  const draw = () => {
    const s = list[i], last = i === list.length - 1;
    tip.innerHTML = `<div class="tthead"><b>${esc(s.title)}</b><span class="muted">${i + 1} / ${list.length}</span></div>
      <p>${esc(s.text).replace(/\n/g, '<br>')}</p>
      <div class="ttbtns"><button type="button" class="btn ghost sm" data-t="skip">${last ? 'Закрыть' : 'Пропустить'}</button><span class="sp"></span>
        ${i ? '<button type="button" class="btn ghost sm" data-t="prev">Назад</button>' : ''}<button type="button" class="btn grad sm" data-t="next">${last ? 'Готово' : 'Далее'}</button></div>`;
    pos(); tip.querySelector('[data-t=next]').focus({ preventScroll: true });
  };
  const end = () => { if (!active) return; active = null; if (key) LS.set(key); ov.remove(); removeEventListener('resize', pos); removeEventListener('keydown', onKey, true); };
  const onKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); end(); }
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft' && i) { i--; draw(); }
  };
  const next = () => { if (i < list.length - 1) { i++; draw(); } else end(); };
  tip.onclick = e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    if (b.dataset.t === 'skip') end(); else if (b.dataset.t === 'prev') { i = Math.max(0, i - 1); draw(); } else next();
  };
  ov.addEventListener('pointerdown', e => { if (!tip.contains(e.target)) e.stopPropagation(); });
  addEventListener('resize', pos); addEventListener('keydown', onKey, true);
  active = { end };
  draw();
}
