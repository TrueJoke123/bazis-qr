// Мобильный вид для Android-приложения KONTUR (по эскизам пользователя, 2026-12-21).
// Включается из app.js только в приложении (строка браузера «KONTURApp») или по ?kapp=1.
// Сайт не перестраивается: этот модуль добавляет свои панели и нажимает существующие кнопки сайта,
// цвета и шрифт — переменные из css/app.css (тема, неон). Стили — css/kapp.css (всё под .kapp).
import * as api from './backend.js';
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';
import { getLang, setLang, LANGS } from './i18n.js';
import { redrawTicker } from './ticker.js';
import { canVoice, wakeOn } from './voice.js';
import { openScanner } from './qrscan.js';
import { initSideDrag, sideOff, setSideOrder, applyLayout } from './layout.js';
import { addZone, listOf, setList } from './mytools.js';
const $ = s => document.querySelector(s);
const root = document.documentElement;
const SVG = p => `<svg viewBox="0 0 24 24">${p}</svg>`;
const I = {
  back: SVG('<path d="M15 5l-7 7 7 7"/>'),
  doc: SVG('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>'),
  share: SVG('<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
  cube: SVG('<path d="M12 3 3 8v8l9 5 9-5V8z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
  ruler: SVG('<rect x="2" y="8" width="20" height="8" rx="1.5" transform="rotate(-45 12 12)"/><path d="m9 9 1.5 1.5M12 6l1.5 1.5M6 12l1.5 1.5M15 3l1.5 1.5"/>'),
  layers: SVG('<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>'),
  mat: SVG('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18M5 8c3 2 11 2 14 0M5 16c3-2 11-2 14 0"/>'),
  expl: SVG('<path d="M12 3 4 7.5l8 4.5 8-4.5z"/><path d="m4 12.5 8 4.5 8-4.5" opacity=".55"/><path d="m4 17 8 4.5 8-4.5" opacity=".3"/>'),
  dims: SVG('<path d="M3 7h18M3 4v6M21 4v6"/><rect x="5" y="13" width="14" height="7" rx="1.5"/><path d="M9 13v3M13 13v3M17 13v3"/>'),
  xray: SVG('<path d="M12 3 3 8v8l9 5 9-5V8z" stroke-dasharray="2 2"/><ellipse cx="12" cy="12" rx="5" ry="3"/><circle cx="12" cy="12" r="1.3"/>'),
  view: SVG('<rect x="3" y="7" width="12" height="10" rx="2"/><path d="m15 11 6-3v8l-6-3"/>'),
  more: SVG('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
  folder: SVG('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  list: SVG('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  home: SVG('<path d="M3 11 12 3l9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>'),
  refresh: SVG('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'),
  user: SVG('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
  search: SVG('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>'),
  plus: SVG('<path d="M12 5v14M5 12h14"/>'),
  star: SVG('<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'),
  box: SVG('<path d="M3 7h18v4H3zM5 11v9h14v-9M10 15h4"/>'),
  palette: SVG('<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.8 2-1.8 0-1.3-1.2-1.6-1.2-2.7 0-.9.8-1.5 1.8-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>'),
  menu: SVG('<path d="M4 6h16M4 12h16M4 18h16"/>'),
  bell: SVG('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  help: SVG('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>'),
  globe: SVG('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
  qr: SVG('<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><path d="M8 8h3v3H8zM13 13h3v3h-3zM14 8h2v2M8 14h2v2"/>'),
  sun: SVG('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'),
  fac: SVG('<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 3v18" stroke-dasharray="2.5 2"/><path d="m3 21 18-18"/>'),
  pos: SVG('<circle cx="17" cy="7" r="5"/><path d="M13.4 10.6 5 19M17 9.3V4.8l-1.3 1"/><circle cx="4.5" cy="19.5" r="1.4"/>'),
  names: SVG('<path d="M4 4h9l7 7-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1.3"/>'),
  call: SVG('<path d="M4 20 12 11"/><circle cx="4.5" cy="19.5" r="1.4"/><rect x="11" y="4" width="10" height="7" rx="1.5"/>'),
  asm: SVG('<rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M12 2v7M9 6.5l3 3 3-3"/>'),
  cross: SVG('<path d="M12 3v18M3 12h18M12 3l-2.5 2.5M12 3l2.5 2.5M12 21l-2.5-2.5M12 21l2.5-2.5M3 12l2.5-2.5M3 12l2.5 2.5M21 12l-2.5-2.5M21 12l-2.5 2.5"/>'),
  chk: SVG('<path d="M9 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3"/><rect x="9" y="2.5" width="6" height="4" rx="1"/><path d="m8.5 14 2.5 2.5 4.5-5"/>'),
  sec: SVG('<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="M12 3v18M12 8l5-2.500M12 12.500l6-3M12 17l6-3"/>'),
  tex: SVG('<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M8 3.5c-1.5 5 2 8 0 17M12.5 3.5c-1.5 5 2 8 0 17M17 3.5c-1.5 5 2 8 0 17"/>'),
  tour: SVG('<circle cx="13" cy="4.5" r="2"/><path d="m9 21 2.5-6 3 2.5V21M11.5 15l1-6-4 2v3M12.5 9l2.5 3 3 .5"/>'),
  photo: SVG('<path d="M4 8h3.5L9 5.5h6L16.5 8H20a1.5 1.5 0 0 1 1.5 1.500V18a1.5 1.5 0 0 1-1.5 1.500H4A1.5 1.5 0 0 1 2.5 18V9.500A1.5 1.5 0 0 1 4 8z"/><circle cx="12" cy="13.3" r="3.6"/>'),
  mic: SVG('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>'),
  door: SVG('<path d="M5 3h10v18H5z"/><path d="m15 5 4 1.500v11L15 19"/><path d="M12 11v2"/>'),
  up: SVG('<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>'),
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } },
};
const click = sel => { const b = typeof sel === 'string' ? $(sel) : sel; if (b) b.click(); return !!b; };
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return n + ' ' + (m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c); };
const NATIVE = window.KonturAndroid || null;     // мост из Android-приложения (MainActivity.java)
const LANG_NAMES = { ru: 'Русский', kk: 'Қазақша', kz: 'Қазақша', en: 'English', uz: 'O‘zbekcha', tr: 'Türkçe', ky: 'Кыргызча' };
let H = null;

export function start(hooks) {
  H = hooks;
  // крупный системный шрифт Android увеличивает весь текст: подписи узких кнопок держим прежними, иначе не влезают
  { const p = document.createElement('p'); p.style.cssText = 'font-size:100px;position:absolute;visibility:hidden'; document.body.append(p); const z = parseFloat(getComputedStyle(p).fontSize) / 100; p.remove(); if (z > 1) document.documentElement.style.setProperty('--tz', z.toFixed(3)); }
  // Экскурсии сайта показывают на кнопки, которых в мобильном виде нет — в приложении их не запускаем.
  try { localStorage.setItem('kontur-tour-home', '1'); localStorage.setItem('kontur-tour-model', '1'); } catch { /* ok */ }
  build();
  noStickyHover();
  setInterval(sync, 300);
  sync();
  androidBridge();
  pageDots();
  setTimeout(() => checkUpdate(new URLSearchParams(location.search).get('upd') === '1'), 4000);
  pushStart();
}

// На сенсорном экране :hover «залипает» на нажатой кнопке, пока не коснёшься другого места, — в приложении такие правила снимаем
function noStickyHover() {
  if (!matchMedia('(hover: none)').matches) return;
  const walk = box => { for (let i = box.cssRules.length - 1; i >= 0; i--) {
    const r = box.cssRules[i];
    if (r.selectorText && r.selectorText.includes(':hover')) {
      const keep = r.selectorText.includes('(') ? '' : r.selectorText.split(',').filter(x => !x.includes(':hover')).join(',');
      if (keep) r.selectorText = keep; else if (!/:(focus|active)/.test(r.selectorText)) box.deleteRule(i);
    } else if (r.cssRules && r.cssRules.length) walk(r);
  } };
  for (const s of document.styleSheets) { try { walk(s); } catch { /* чужая таблица */ } }
}

// Левый столбик в 3D: ключ, кнопка сайта, значок, подпись, полное название
const SIDE = [
  ['open', '#bOpen', I.door, 'Открыть', 'Открыть двери и ящики'],
  ['fac', '#bFacadeTop', I.fac, 'Фасады', 'Скрыть фасады'],
  ['names', '#bNames', I.names, 'Блоки', 'Наименование блоков'],
  ['pos', '#bPos', I.pos, 'Позиции', 'Номера позиций деталей'],
  ['call', '#bCallout', I.call, 'Выноска', 'Выноска'],
  ['asm', '#bBuild', I.asm, '3D-сборка', '3D-сборка'],
  ['cross', '#bNav', I.cross, 'Виды', 'Крестик видов'],
  ['tour', '#bTour', I.tour, 'Экскурсия', 'Экскурсия'],
  ['sec', '#bSec', I.sec, 'Сечение', 'Сечение модели'],
  ['sel', '#bSel', SVG('<path d="M4 8V4h4M16 4h4v4M4 16v4h4"/><path d="m11 11 9 3.5-4 1.5-1.5 4z"/>'), 'Выделить', 'Выделить детали или блоки'],
  ['led', '#bLed', SVG('<path d="M9 18h6M10 21h4M8.5 15a6 6 0 1 1 7 0c-.6.5-.9 1.1-1 1.800h-5c-.1-.7-.4-1.300-1-1.800z"/>'), 'Свет', 'Подсветка: яркость и температура'],
  ['chk', '#bCheck', I.chk, 'Анализ', 'Анализ модели'],
  ['ar', '#bAR', SVG('<path d="M12 3 4 7.500v9L12 21l8-4.500v-9z"/><path d="M4 7.500 12 12l8-4.500M12 12v9"/><path d="M1.500 5V2h3M22.500 5V2h-3M1.500 19v3h3M22.500 19v3h-3"/>'), 'Комната', 'Примерить в комнате'],
  ['tex', '#bTex', I.tex, 'Материалы', 'Материалы: картинка и направление рисунка'],
];
// Остальные инструменты: сразу их в колонке нет, добавляет сам человек в «Мои кнопки» (js/mytools.js)
const EXTRA = [
  ['center', '#bCenter', SVG('<circle cx="12" cy="12" r="3"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>'), 'Центр', 'Центрировать'],
  ['err', '#bAgent', SVG('<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.3v.2"/>'), 'Ошибки', 'Ошибки модели'],
  ['studio', '#bStudio', SVG('<path d="M4 8h16l-2 6H6zM12 14v7M8 21h8M8 4.5V3M12 4.5V3M16 4.5V3"/>'), 'Студия', 'Студия'],
  ['lay', '#bLayout', SVG('<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/><path d="M14 7h4.5v4M10 17H5.5v-4"/>'), 'Кнопки', 'Переставить кнопки'],
  ['works', 'b:works', I.folder, 'Работы', 'Работы'],
  ['dims', '#bDimPanel', I.dims, 'Размеры', 'Размеры'],
  ['mic', '#micBtn', I.mic, 'Голос', 'Голосовое управление'],
  ['render', '#bRender', I.photo, 'Рендер', 'Рендер'],
  ['obj', '#bObj', SVG('<path d="M12 3 3 8l9 5 9-5z"/><path d="m3 13 9 5 9-5"/>'), 'Объекты', 'Объекты: блоки и детали'],
  ['find', '#bFind', I.search, 'Найти', 'Найти деталь по позиции'],
  ['unhide', '#bUnhide', SVG('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'), 'Вернуть', 'Вернуть скрытые'],
  ['shot', '#bShot', SVG('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 5"/>'), 'Снимок', 'Скриншот'],
  ['grid', '#bGrid', SVG('<path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>'), 'Сетка', 'Сетка'],
  ['shadow', '#bShadow', SVG('<circle cx="12" cy="9" r="5.5"/><path d="M5 19.5c2-1.5 12-1.5 14 0"/>'), 'Тени', 'Тени'],
  ['podium', '#bPodium', SVG('<ellipse cx="12" cy="10" rx="8.5" ry="3.5"/><path d="M3.5 10v4c0 2 3.8 3.5 8.5 3.5s8.5-1.5 8.5-3.5v-4"/>'), 'Подиум', 'Подиум'],
  ['holes', '#bHoles', SVG('<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><circle cx="8" cy="8" r="1.5"/><circle cx="16" cy="8" r="1.5"/><circle cx="8" cy="16" r="1.5"/><circle cx="16" cy="16" r="1.5"/>'), 'Присадка', 'Присадка: отверстия'],
  ['furn', '#bFurn', SVG('<path d="M8 3.5h8v5H8zM10 8.5v12h4v-12M10 12h4M10 16h4"/>'), 'Фурнитура', 'Фурнитура'],
  ['room', '#bRoom', SVG('<path d="M3 20V8l9-4.5L21 8v12M8 20v-8h8v8"/>'), 'Стены', 'Прятать стены'],
  ['axo', '#bAxo', SVG('<path d="M12 3 4 7.5v9l8 4.5 8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>'), 'Аксоном.', 'Аксонометрия'],
  ['notes', '#bNotes', SVG('<path d="M4 4.5h16v11h-9l-4.5 4v-4H4z"/>'), 'Заметки', 'Заметки к модели'],
  ['review', '#bReview', SVG('<circle cx="12" cy="12" r="8.5"/><path d="m10 8.5 6 3.5-6 3.5z"/>'), 'Обзор', 'Обзор'],
  ['tools', '#bTools', SVG('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'), 'Мои', 'Мои кнопки'],
];
const TOOLS = [...SIDE, ...EXTRA], tool = k => TOOLS.find(x => x[0] === k);
// Кнопка сайта этого инструмента. «Ошибки»: отчёт проверки, а если его у модели нет — «Анализ»
const target = k => { const t = tool(k); return !t ? null : k === 'works' ? document.body : k === 'err' ? $('#bAgent') || $('#bCheck') : $(t[1]); };
const none = k => { const t = target(k); return !t || t.hidden; };
function runTool(k) { if (k === 'works') return openWorks(); const t = target(k); if (t) t.click(); syncBar(); }
function openWorks() {                       // модели этой же папки; нет списка (чужая ссылка, одна модель) — страница «Мои работы»
  if (root.classList.contains('k-wks')) return PANELS.works.off();
  if (!$('#wbList') || !$('#wbList').children.length) {   // чужая ссылка или список ещё грузится — свои модели здесь же
    if (!H.loadWorks) { location.href = './?my=1'; return; }
    H.loadWorks().then(ok => { if (!ok) location.href = './?my=1'; else if (!root.classList.contains('k-wks')) openWorks(); }); return;
  }
  if ($('#worksBar').hidden) click('#wbShow');
  root.classList.add('k-wks'); syncBar();
  const cur = $('#wbList .on'); if (cur) cur.scrollIntoView({ block: 'nearest' });
}
// Места для кнопок в приложении: их состав и порядок человек меняет сам
function zones() {
  const all = () => TOOLS.map(([k, , icon, , name]) => ({ k, icon, name, hid: none(k) }));
  const col = () => { const s = listOf('side'), f = listOf('full'); document.querySelectorAll('.kside [data-k]').forEach(b => { const k = b.dataset.k; b.classList.toggle('tl-off', !s.includes(k) && !f.includes(k)); b.classList.toggle('fsx', !s.includes(k) && f.includes(k)); }); };
  addZone({ key: 'side', title: 'Слева', note: 'Колонка кнопок слева в 3D.', def: SIDE.map(x => x[0]), all, draw: () => queueMicrotask(col),
    before: () => { const off = sideOff(); if (off.length) setList('side', listOf('side').filter(k => !off.includes(k))); }, after: l => { col(); setSideOrder(l || undefined); } });
  addZone({ key: 'full', title: 'Слева, полный экран', note: 'Эти кнопки добавляются в колонку слева, когда включён полный экран.', def: ['center', 'asm'], all, draw: () => queueMicrotask(col), after: () => { col(); applyLayout(); } });
  addZone({ key: 'ftop', title: 'Сверху, полный экран', note: 'Ряд вверху по центру рядом с крестиком, когда включён полный экран.', def: ['err', 'tour', 'studio', 'lay'], max: 6, all,
    draw: l => { $('#kFTop').innerHTML = l.map(k => { const t = tool(k); return t ? `<button data-t="${k}" data-for="${t[1].slice(1)}" aria-label="${t[4]}">${t[2]}<i>${t[3]}</i></button>` : ''; }).join('') + `<button class="x" aria-label="Выйти из полного экрана">${SVG('<path d="M6 6l12 12M18 6 6 18"/>')}<i>Закрыть</i></button>`; syncBar(); } });
  addZone({ key: 'bar', title: 'Внизу', note: 'Нижняя панель: четыре кнопки, третья — большая посередине. «Ещё» остаётся всегда.', def: ['works', 'dims', 'mic', 'render'], max: 4, all,
    draw: l => { $('#kBar').innerHTML = l.map((k, i) => { const t = tool(k); return t ? `<button data-b="${k}" data-for="${t[1].slice(1)}" aria-label="${t[4]}"${i === 2 ? ' class="khome"' : ''}>${t[2]}<span>${t[3]}</span></button>` : ''; }).join('') + `<button data-b="more">${I.more}<span>Ещё</span></button>`; syncBar(); } });
}
// ------------------------------------------------------------------ панели
function build() {
  const top = document.createElement('div'); top.id = 'kTop'; top.className = 'ktop';
  top.innerHTML = `<button class="kb kback" id="kBack" aria-label="Назад">${I.back}</button>
    <button class="kb kback" id="kMenu" aria-label="Навигация">${I.menu}</button>
    <a class="klogo" href="./"><b>KONTUR</b></a><span class="kpill" id="kPill" hidden></span>
    <div class="kttl" id="kTtl" hidden><small>KONTUR</small><b>Смета и Детали</b><span id="kSub"></span></div>
    <span class="ksp"></span><div id="kTick"></div>
    <button class="kb ksq" id="kSmeta" aria-label="Смета и детали">${I.doc}</button>
    <button class="kb ksq" id="kStyle" aria-label="Оформление: тема и цвета">${I.sun}</button>
    <span class="kdt" id="kDocT" hidden><button class="kb ksq" data-k="edit" aria-label="Редактировать лист">✎</button><button class="kb ksq" data-k="-" aria-label="Уменьшить лист">－</button><button class="kb ksq" data-k="+" aria-label="Увеличить лист">＋</button></span>
    <button class="kb ksq" id="kShare" aria-label="Поделиться">${I.share}</button>
    <button class="kb ksq" id="kSearch" aria-label="Поиск">${I.search}</button>
    <span class="ksoc" id="kSoc"></span>`;
  document.body.appendChild(top);
  const brand = document.querySelector('header.top .brand');   // тот же узел, что на сайте: анимация orb.js и свой логотип (applyBrand)
  if (brand) { brand.classList.add('klogo'); brand.setAttribute('href', './'); top.querySelector('a.klogo').replaceWith(brand); }
  $('#kBack').onclick = () => {
    if (inDocs()) return H.showTab('3d');
    const same = document.referrer && new URL(document.referrer).origin === location.origin;
    if (same && history.length > 1) history.back(); else location.href = './?my=1';
  };
  $('#kSmeta').onclick = () => H.showTab(H.canSmeta() ? 'smeta' : 'parts');
  $('#kStyle').onclick = openStyle;
  $('#kShare').onclick = () => click('#shareBtn');
  $('#kDocT').onclick = e => {                            // те же кнопки, что на листе сайта, — рядом с «Поделиться»
    const b = e.target.closest('[data-k]'), t = b && docTab(); if (!t) return;
    const x = t.querySelector(b.dataset.k === 'edit' ? '.annedit' : `.szoom [data-z="${b.dataset.k}"]`); if (x) x.click(); sync();
  };
  $('#kMenu').onclick = navMenu;
  redrawTicker();
  $('#kSearch').onclick = () => {
    const s = inDocs() ? $('#pSearch') : $('#mSearch');
    if (inDocs() && H.tab !== 'parts') H.showTab('parts');
    if (s) { s.closest('.homehead, .bar')?.classList.add('kshow'); setTimeout(() => s.focus(), 50); }
    else H.toast('Поиск появится, когда моделей больше трёх');
  };

  const tabs = document.createElement('nav'); tabs.id = 'kTabs'; tabs.className = 'ktabs';
  document.body.appendChild(tabs);
  tabs.onclick = e => { const b = e.target.closest('[data-t]'); if (b) H.showTab(b.dataset.t); };

  const side = document.createElement('div'); side.id = 'kSide'; side.className = 'kside';
  side.innerHTML = TOOLS.map(([k, sel, ic, n, full]) => `<button data-k="${k}" data-for="${sel.slice(1)}" aria-label="${full}">${ic}<i>${n}</i></button>`).join('');
  document.body.appendChild(side);
  const free = document.createElement('div'); free.id = 'kFree'; free.className = 'kside'; document.body.appendChild(free);   // кнопки, переставленные по одной (js/layout.js)
  initSideDrag(side, free);
  side.onclick = free.onclick = e => { const b = e.target.closest('[data-k]'); if (b) runTool(b.dataset.k); };
  const ftop = document.createElement('div'); ftop.id = 'kFTop'; ftop.className = 'kftop'; document.body.appendChild(ftop);   // верхний ряд полного экрана: выбранные кнопки и крестик
  ftop.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) runTool(b.dataset.t); else click('#docFull'); };

  const info = document.createElement('div'); info.id = 'kInfo'; info.className = 'kinfo';
  document.body.appendChild(info);

  const bar = document.createElement('nav'); bar.id = 'kBar'; bar.className = 'kbar';
  document.body.appendChild(bar);
  zones();
  bar.onclick = e => {
    const b = e.target.closest('[data-b]'); if (!b) return;
    const k = b.dataset.b;
    if (k !== 'more') return runTool(k);
    if (k === 'more') {
      const on = root.classList.toggle('k-more'), dock = $('#tab-3d .dock');
      if (on && dock && !dock.classList.contains('open')) click('#bMore');   // сразу весь список, без второго «⋮»
    }
  };

  const foot = document.createElement('div'); foot.id = 'kFoot'; foot.className = 'kfoot';
  foot.innerHTML = `<div><small id="kTot1"></small><b id="kTot2"></b></div><button class="kgo" id="kOpen3d">${I.cube}<span>Открыть 3D</span></button>`;
  document.body.appendChild(foot);
  $('#kOpen3d').onclick = () => H.showTab('3d');

  // Все страницы, кроме 3D: язычок по центру над нижней панелью, из него выезжает микрофон
  const vt = document.createElement('button'); vt.id = 'kVoice'; vt.type = 'button'; vt.className = 'kvtab'; vt.innerHTML = SVG('<path d="m6 15 6-6 6 6"/>');
  const vset = on => { root.classList.toggle('k-vopen', on); vt.setAttribute('aria-expanded', on); vt.setAttribute('aria-label', on ? 'Спрятать микрофон' : 'Голосовое управление'); };
  document.body.appendChild(vt); vset(false); vt.onclick = () => vset(!root.classList.contains('k-vopen'));

  const nav = document.createElement('nav'); nav.id = 'kNav'; nav.className = 'knav';
  nav.innerHTML = `<a data-n="bell" href="#">${I.bell}<i class="kbdg" id="kBdg" hidden></i><span>Уведомления</span></a>
    <a data-n="help" href="#">${I.help}<span>Поддержка</span></a>
    <a data-n="home" class="khome" href="./">${I.home}<span>Домой</span></a>
    <a data-n="lang" href="#">${I.globe}<span id="kLang">Язык</span></a>
    <a data-n="prof" href="#">${I.user}<span>Профиль</span></a>`;
  document.body.appendChild(nav);
  nav.onclick = e => {
    const a = e.target.closest('[data-n]'); if (!a) return;
    const n = a.dataset.n;
    if (n === 'home') return;
    e.preventDefault();
    if (n === 'prof') return profile();
    if (n === 'help') return void click('#supBtn');
    if (n === 'lang') return langSheet();
    if (n === 'bell') { if (H.me) click('#bellBtn'); else { H.toast('Войдите, чтобы видеть уведомления'); click('#accBtn'); } }
  };
}

// Навигация: кнопка ☰ рядом с логотипом
function navMenu() {
  const last = LS.get('bqr-app-last', null);
  sheet(`<h3>Навигация</h3>
    <a href="./">${I.home}<span>Главная</span></a>
    <a href="./?my=1">${I.folder}<span>Мои работы</span></a>
    ${last ? `<a href="./?id=${encodeURIComponent(last.id)}">${I.cube}<span>Последняя модель в 3D${last.name ? ': ' + esc(last.name) : ''}</span></a>
    <a href="./?id=${encodeURIComponent(last.id)}&tab=parts">${I.list}<span>Смета и детали последней модели</span></a>` : ''}
    <button data-m="qr">${I.qr}<span>Сканер QR-кода</span></button>
    <button data-m="style">${I.palette}<span>Оформление</span></button>
    <button data-m="prof">${I.user}<span>Профиль</span></button>`, box => {
    box.onclick = e => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      const k = b.dataset.m; closeSheet();
      if (k === 'qr') openScanner(H);
      if (k === 'style') openStyle();
      if (k === 'prof') profile();
    };
  });
}
function langSheet() {
  const cur = getLang();
  sheet(`<h3>Язык интерфейса</h3>${LANGS.map(l => `<button data-l="${l}" class="${l === cur ? 'on' : ''}">${I.globe}<span>${LANG_NAMES[l] || l.toUpperCase()}</span></button>`).join('')}`, box => {
    box.onclick = e => { const b = e.target.closest('[data-l]'); if (!b) return; closeSheet(); setLang(b.dataset.l); };
  });
}

// В 3D открыта одна панель: новая закрывает прежнюю, иначе на телефоне они ложатся друг на друга.
const PANELS = {
  more: { on: () => root.classList.contains('k-more'), off: () => root.classList.remove('k-more') },
  works: { on: () => root.classList.contains('k-wks'), off: () => { root.classList.remove('k-wks'); if (!$('#worksBar').hidden) click('#wbHide'); } },
  view: { on: () => { const p = $('#navPad'); return !!p && getComputedStyle(p).display !== 'none'; }, off: () => click('#bNav') },
  obj: { on: () => visible($('#objPanel')), off: () => click('#objClose') },
  chk: { on: () => visible($('#chkPanel')), off: () => click('#chkPanel [data-a="x"]') },
  sec: { on: () => visible($('#secPanel')), off: () => click('#secPanel [data-a="x"]') },
  tex: { on: () => visible($('#texPanel')), off: () => click('#texPanel [data-a="x"]') },
  sel: { on: () => visible($('#selPanel')), off: () => click('#selPanel [data-a="x"]') },
  led: { on: () => visible($('#ledPanel')), off: () => click('#ledPanel [data-a="x"]') },
  shot: { on: () => visible($('#shotPanel')), off: () => click('#shotPanel [data-a="x"]') },
  dim: { on: () => visible($('#dimPanel')), off: () => click('#dimClose') },
  card: { on: () => visible($('#card')), off: () => click('#card .x') },
};
let wasOpen = [];
function onePanel() {
  if (root.classList.contains('k-wks') && $('#worksBar').hidden) root.classList.remove('k-wks');   // закрыли кнопкой «‹»
  let open = Object.keys(PANELS).filter(k => PANELS[k].on());
  if (open.length > 1) {
    const fresh = open.filter(k => !wasOpen.includes(k)), keep = fresh[fresh.length - 1] || open[open.length - 1];
    for (const k of open) if (k !== keep) PANELS[k].off();
    open = Object.keys(PANELS).filter(k => PANELS[k].on());
  }
  wasOpen = open;
  root.classList.toggle('k-panel', open.some(k => k !== 'view'));   // крестик видов маленький: левый столбик при нём остаётся
  // Режимы на весь экран: обзор, 3D-сборка, экскурсия, рендер — свои кнопки приложения прячем
  root.classList.toggle('k-full', !!document.querySelector('#canvas .b3d, #tab-3d .rvw, .view3d.touring') || !!document.querySelector('.photo-dlg:not([hidden]):not(.min)'));
}
function syncTop() {
  const soc = $('#kSoc');
  if (!soc.children.length) for (const id of ['wabtn', 'tgbtn', 'maxbtn']) {
    const b = document.getElementById(id); if (!b) break;
    const c = document.createElement('button'); c.innerHTML = b.innerHTML; c.style.background = b.style.background; c.setAttribute('aria-label', b.getAttribute('aria-label') || ''); c.onclick = () => b.click(); soc.append(c);
  }
  root.classList.toggle('k-tick', !!$('#kTick .ticker'));
  const n = $('#bellCnt'), d = $('#kBdg'), l = getLang().toUpperCase();
  d.hidden = !n || n.hidden; if (n && d.textContent !== n.textContent) d.textContent = n.textContent;
  if ($('#kLang').dataset.l !== l) { $('#kLang').dataset.l = l; $('#kLang').textContent = 'Язык · ' + l; }
}

// Какой экран сейчас: 3D модели, документы модели (смета, детали…), главная / «Мои работы».
const visible = el => el && !el.hidden;
const docTab = () => [...document.querySelectorAll('[id^="tab-"]')].find(t => !t.hidden && t.querySelector('.annbar'));
const in3d = () => !!H.model && visible($('#tab-3d'));
const inDocs = () => !!H.model && !in3d() && !visible($('#home'));

let lastModel = null, lastTabs = '', wasDocs = false;
function sync() {
  const m = H.model, d3 = in3d(), docs = inDocs(), works = !m && !!$('#mGrid'), home = !m;
  root.classList.toggle('k-3d', d3);
  root.classList.toggle('k-docs', docs);
  root.classList.toggle('k-home', home);
  root.classList.toggle('k-works', works);
  root.classList.toggle('k-vtab', home || (docs && (root.classList.contains('v-live') || root.classList.contains('v-hot'))));
  if (d3) onePanel(); else { root.classList.remove('k-more', 'k-panel', 'k-full', 'k-wks'); wasOpen = []; }
  $('#kSmeta').hidden = !d3 || H.client;   // ссылка для клиента — только 3D
  $('#kStyle').hidden = !d3;
  $('#kShare').hidden = !(d3 || docs) || !visible($('#shareBtn'));
  { const t = docs && docTab(), e = t && t.querySelector('.annedit'); $('#kDocT').hidden = !t; root.classList.toggle('k-dtools', !!t);
    const b = $('#kDocT [data-k="edit"]'); b.classList.toggle('on', !!e && e.classList.contains('on')); b.textContent = b.classList.contains('on') ? '✓' : '✎'; }
  $('#kSearch').hidden = !(works || (docs && H.tab === 'parts'));
  $('#kSoc').hidden = !home;
  syncTop();
  $('#kBack').hidden = home;
  $('#kTtl').hidden = !docs;
  document.querySelector('#kTop .klogo').hidden = docs && !root.classList.contains('k-tick') && !root.classList.contains('k-dtools');
  if (m && m !== lastModel) {
    lastModel = m;
    const id = new URLSearchParams(location.search).get('id');
    if (id) LS.set('bqr-app-last', { id, name: m.name || '' });
    const src = m.source === 'sketchup' ? 'SketchUp' : m.source === 'pro100' ? 'PRO100' : 'Базис';
    $('#kPill').textContent = src; $('#kPill').hidden = false;
    $('#kSub').innerHTML = I.cube + '<span>' + esc(m.name || '') + '</span>';
    const own = m.own || m.parts || [];
    const blocks = new Set(own.map(p => p.block).filter(b => b && b !== '—')).size;
    $('#kInfo').innerHTML = `<span>Модель: </span><b>${esc(m.name || '')}</b> · ${plural(own.length, 'деталь', 'детали', 'деталей')}${blocks > 1 ? ' · ' + plural(blocks, 'блок', 'блока', 'блоков') : ''}`;
  }
  if (!m) $('#kPill').hidden = true;
  if (docs !== wasDocs) { wasDocs = docs; dispatchEvent(new Event('kontur-screen')); }
  if (docs) syncDocs();
  if (d3) syncBar();
  if (works) decorateWorks();
}

function syncBar() {
  const dm = $('#bDims');
  const set = (k, on) => { const b = document.querySelector(`#kBar [data-b="${k}"]`); if (b) b.classList.toggle('on', !!on); };
  set('works', root.classList.contains('k-wks')); { const m = $('#micBtn'); set('mic', m && m.classList.contains('on')); }
  set('dims', PANELS.dim.on() || (dm && dm.classList.contains('on')));
  set('more', root.classList.contains('k-more'));
  document.querySelectorAll('#kBar [data-b]:not([data-b="more"])').forEach(b => { const k = b.dataset.b, t = target(k); b.classList.toggle('koff', none(k)); if (!/^(works|dims|mic)$/.test(k)) b.classList.toggle('on', !!t && t.classList.contains('on')); });
  document.querySelectorAll('#kFTop [data-t]').forEach(b => { const k = b.dataset.t, t = target(k); b.hidden = none(k); b.classList.toggle('on', !!t && k !== 'works' && t.classList.contains('on')); b.classList.toggle('alert', k === 'err' && !!$('#bAgent')); });
  for (const [k] of TOOLS) {               // кнопка сайта скрыта (например, у клиента) — нет её и здесь
    const b = document.querySelector(`.kside [data-k="${k}"]`), t = target(k); if (!b) continue;
    b.hidden = none(k);
    b.classList.toggle('on', !!t && k !== 'works' && t.classList.contains('on'));
  }
}

// Вкладки «Сметы и Деталей»: как на эскизе — Детали, Спецификация, Сборка, Чек-лист, Бирки (+ Смета у админа, раскрой и бланки).
function syncDocs() {
  const list = [['parts', 'Детали'], ['spec', 'Спецификация'], ['assembly', 'Сборка'], ['check', 'Чек-лист'], ['labels', 'Бирки'], ['cut', 'Раскрой'], ['detail', 'Деталировка'], ['glass', 'Бланк стекла'], ['mirror', 'Бланк зеркал']];
  if (H.canSmeta()) { list.splice(0, 0, ['smeta', 'Смета']); list.push(['draw', 'Чертёж'], ['paint', 'Бланк малярки'], ['veneer', 'ТЗ на шпонирование']); }
  list.push(['print', 'Печать']);
  const key = list.map(x => x[0]).join() + '|' + H.tab;
  if (key !== lastTabs) {
    lastTabs = key;
    const t = $('#kTabs');
    t.innerHTML = list.map(([k, n]) => `<button data-t="${k}" class="${k === H.tab ? 'on' : ''}">${n}</button>`).join('');
    const on = t.querySelector('.on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  }
  const m = H.model, own = m.own || [];
  let area = 0; for (const p of own) area += (p.L || 0) * (p.W || 0) / 1e6;
  const chk = H.store.get(H.ckKey(), {}), done = own.filter(p => chk[p.n]).length;
  $('#kTot1').textContent = `Итого: ${plural(own.length, 'деталь', 'детали', 'деталей')}`;
  $('#kTot2').textContent = `${area.toFixed(2).replace('.', ',')} м²${done ? ' · отмечено ' + done : ''}`;
  // Плашки над списком деталей: всего, материалы, отмечено
  const bar = document.querySelector('#tab-parts .bar');
  if (H.tab === 'parts' && bar && !$('#kChips')) {
    const mats = [...new Set(own.map(p => p.mat).filter(Boolean))];
    const c = document.createElement('div'); c.id = 'kChips'; c.className = 'kchips';
    c.innerHTML = `<span>Всего деталей: ${own.length}</span><span>Материал: ${esc(mats.slice(0, 2).join(', '))}${mats.length > 2 ? ' и ещё ' + (mats.length - 2) : ''}</span><span id="kChipDone"></span>`;
    bar.after(c);
  }
  const cd = $('#kChipDone'); if (cd) cd.textContent = done === own.length && own.length ? 'Все отмечены ✓' : `Отмечено: ${done} из ${own.length}`;
}

// ------------------------------------------------------------------ «Мои работы»
// Избранное, архив и статус карточки хранятся на этом телефоне (localStorage), в аккаунт не пишутся.
let wTab = 'all';
function decorateWorks() {
  const home = $('#home .doc'); if (!home) return;
  const grid = $('#mGrid'), cards = [...grid.querySelectorAll('.mcard')];
  const fav = LS.get('bqr-app-fav', {}), arch = LS.get('bqr-app-arch', {}), st = LS.get('bqr-app-st', {});
  if (!$('#kWH')) {
    const h = document.createElement('div'); h.id = 'kWH'; h.className = 'kwh';
    h.innerHTML = `<h1>Мои работы</h1><p class="kcnt" id="kCnt"></p>
      <div class="kwt" id="kWT"><button data-w="all">Работы</button><button data-w="ord">Модели папки</button><button data-w="fav">Избранное</button><button data-w="arch">Архив</button></div>`;
    home.prepend(h);
    $('#kWT').onclick = e => { const b = e.target.closest('[data-w]'); if (b) { wTab = b.dataset.w; for (const c of grid.querySelectorAll('.mcard')) delete c.dataset.k; decorateWorks(); } };
    grid.addEventListener('click', cardClick, true);
  }
  document.querySelectorAll('#kWT [data-w]').forEach(b => b.classList.toggle('on', b.dataset.w === wTab));
  let parts = 0, shown = 0;
  for (const c of cards) {
    const id = c.dataset.id, sm = c.querySelector('small');
    const n = +((sm && sm.textContent.match(/(\d+)\s*дет/)) || [0, 0])[1]; parts += n;
    const show = wTab === 'fav' ? !!fav[id] : wTab === 'arch' ? !!arch[id] : wTab === 'ord' ? !!c.dataset.ord && !arch[id] : !arch[id];
    c.hidden = !show; if (show) shown++;
    const key = [fav[id] ? 1 : 0, st[id] || '', wTab].join('|');
    if (c.dataset.k === key) continue;
    c.dataset.k = key;
    c.querySelectorAll('.kcx').forEach(x => x.remove());
    const s = st[id] || 'work', S = { work: ['В работе', 'w'], check: ['На проверке', 'c'], done: ['Готово', 'd'] }[s] || ['В работе', 'w'];
    const link = c.querySelector('.mcard-link');
    const meta = document.createElement('span'); meta.className = 'kcx kmeta';
    meta.innerHTML = `${n ? `<i>${plural(n, 'деталь', 'детали', 'деталей')}</i>` : ''}${c.dataset.ord ? `<i>Заказ ${esc(c.dataset.ord)}</i>` : ''}`;
    const chip = document.createElement('span'); chip.className = 'kcx kst k' + S[1]; chip.textContent = (s === 'done' ? '✓ ' : '● ') + S[0];
    link.append(meta, chip);
    const acts = document.createElement('span'); acts.className = 'kcx kca';
    acts.innerHTML = `${fav[id] ? `<b class="kfav">${I.star}</b>` : ''}<a class="kc3" href="?id=${encodeURIComponent(id)}" aria-label="Открыть 3D">${I.cube}</a><button class="kc3" data-k="more" aria-label="Ещё">${I.more}</button>`;
    c.append(acts);
  }
  // Группы «Модели папки» — по номеру заказа
  grid.querySelectorAll('.kgrp').forEach(g => g.remove());
  if (wTab === 'ord') {
    const seen = new Set();
    for (const c of cards) if (!c.hidden && !seen.has(c.dataset.ord)) { seen.add(c.dataset.ord); const g = document.createElement('div'); g.className = 'kgrp'; g.innerHTML = `${I.folder}<b>Заказ ${esc(c.dataset.ord)}</b>`; c.before(g); }
  }
  const empty = $('#kEmpty');
  if (!shown && !empty) { const p = document.createElement('p'); p.id = 'kEmpty'; p.className = 'muted kempty'; grid.after(p); }
  if ($('#kEmpty')) { $('#kEmpty').hidden = !!shown; $('#kEmpty').textContent = wTab === 'fav' ? 'В избранном пусто: «…» на карточке → «В избранное».' : wTab === 'arch' ? 'Архив пуст.' : wTab === 'ord' ? 'Нет моделей с номером заказа.' : 'Нет моделей.'; }
  $('#kCnt').textContent = `${plural(cards.filter(c => !arch[c.dataset.id]).length, 'проект', 'проекта', 'проектов')} · ${plural(parts, 'деталь', 'детали', 'деталей')}`;
}
function cardClick(e) {
  const b = e.target.closest('[data-k="more"]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const c = b.closest('.mcard'), id = c.dataset.id;
  const fav = LS.get('bqr-app-fav', {}), arch = LS.get('bqr-app-arch', {}), st = LS.get('bqr-app-st', {});
  const acts = c.querySelector('.mcard-acts');
  sheet(`<h3>${esc(c.dataset.name)}</h3>
    <div class="kst3"><span>Статус</span>${[['work', 'В работе'], ['check', 'На проверке'], ['done', 'Готово']].map(([k, n]) => `<button data-st="${k}" class="${(st[id] || 'work') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <button data-x="fav">${I.star}<span>${fav[id] ? 'Убрать из избранного' : 'В избранное'}</span></button>
    <button data-x="arch">${I.box}<span>${arch[id] ? 'Вернуть из архива' : 'В архив'}</span></button>
    <div class="kshacts"></div>`, box => {
    // Кнопки сайта (Поделиться, Обложка, В ленту, Базис, Удалить) — те же, что на карточке.
    const holder = box.querySelector('.kshacts');
    if (acts) for (const a of acts.children) {
      const k = a.cloneNode(true); holder.append(k);
      k.onclick = ev => { ev.preventDefault(); closeSheet(); a.click(); };
    }
    box.onclick = ev => {
      const s = ev.target.closest('[data-st]'), x = ev.target.closest('[data-x]');
      if (s) { st[id] = s.dataset.st; if (s.dataset.st === 'work') delete st[id]; LS.set('bqr-app-st', st); }
      else if (x && x.dataset.x === 'fav') { if (fav[id]) delete fav[id]; else fav[id] = 1; LS.set('bqr-app-fav', fav); }
      else if (x && x.dataset.x === 'arch') { if (arch[id]) delete arch[id]; else arch[id] = 1; LS.set('bqr-app-arch', arch); }
      else return;
      closeSheet(); delete c.dataset.k; decorateWorks();
    };
  });
}

// ------------------------------------------------------------------ нижний лист, профиль, оформление
function sheet(html, onOpen) {
  closeSheet();
  const w = document.createElement('div'); w.id = 'kSheet'; w.className = 'ksheetw';
  w.innerHTML = `<div class="ksheet"><i class="kgrab"></i>${html}</div>`;
  document.body.appendChild(w);
  w.onclick = e => { if (e.target === w) closeSheet(); };
  if (onOpen) onOpen(w.querySelector('.ksheet'));
}
function closeSheet() { const w = $('#kSheet'); if (w) w.remove(); }
function openStyle() { closeSheet(); const p = $('#stylePop'); if (p && p.hidden) click('#styleBtn'); }
function profile() {
  const me = H.me;
  sheet(`<h3>${me ? esc(me.login || 'Профиль') : 'Профиль'}</h3>
    <a href="./?my=1">${I.folder}<span>Мои работы</span></a>
    <button data-p="style">${I.palette}<span>Оформление: тема, неон, цвета</span></button>
    ${me ? `<button data-p="file">${I.up}<span>Загрузить файл модели (.json KONTUR, .dae, .obj, .glb)</span></button>
    <button data-p="b3dup">${I.doc}<span>Загрузить файл Базиса (.b3d)</span></button>` : ''}
    <button data-p="acc">${I.user}<span>${me ? 'Аккаунт: имя, логотип, выход' : 'Войти или зарегистрироваться'}</span></button>
    ${me ? `<button data-p="dev">${I.refresh}<span>Устройства, где выполнен вход</span></button>` : ''}
    <button data-p="b3d">${I.doc}<span>Как загрузить модель из Базиса</span></button>
    ${canVoice() ? `<button data-wake class="wkrow${wakeOn() ? ' on' : ''}">${I.mic}<span>Вызов голосом: слово «KONTUR»</span><em></em></button>
    <button type="button" data-vset data-p="vset">${I.mic}<span>Настройки голосового управления</span></button>` : ''}
    ${NATIVE && NATIVE.pushInfo ? `<button data-p="push">${I.bell}<span>Уведомления на телефоне</span></button>` : ''}
    ${NATIVE ? `<button data-p="upd">${I.refresh}<span>Проверить обновление приложения</span></button>` : ''}
    ${NATIVE ? `<p class="muted kver">Приложение KONTUR ${esc(NATIVE.version ? NATIVE.version() : '')}</p>` : ''}`, box => {
    box.onclick = e => {
      const b = e.target.closest('[data-p]'); if (!b) return;
      const k = b.dataset.p; closeSheet();
      if (k === 'style') openStyle();
      if (k === 'file') H.fileDialog();
      if (k === 'acc') click('#accBtn');
      if (k === 'dev') H.devicesDialog();
      if (k === 'b3d') b3dHelp();
      if (k === 'b3dup') pickB3d();
      if (k === 'upd') checkUpdate(true);
      if (k === 'push') pushSheet();
    };
  });
}
// Уведомления на телефон: приложение само спрашивает сервер раз в ~15 минут (Push.java, backend/schema24.sql).
const PUSH = [['edit', 'Правки моделей', 'моих и тех, что мне открыли по ссылке'], ['note', 'Заметки к моделям', ''], ['support', 'Ответы поддержки', ''], ['other', 'Заказы и другие служебные', ''], ['upd', 'Новая версия приложения', '']];
const pushInfo = () => { try { return JSON.parse(NATIVE.pushInfo()) || {}; } catch { return {}; } };
async function pushKey() {
  const me = H.me, p = pushInfo(); if (!me || (p.key && p.user === me.id)) return;
  if (p.key) { const old = NATIVE.pushStop(); if (old) await api.pushForget(old); }
  NATIVE.pushStart(me.id, SUPABASE_URL, SUPABASE_KEY, await api.pushRegister());
}
async function pushStart() {
  if (!NATIVE || !NATIVE.pushInfo) return;
  for (let i = 0; i < 20 && !H.me; i++) await new Promise(r => setTimeout(r, 1000));
  if (!H.me) return;
  try { await pushKey(); } catch { return; }          // сервер ещё не готов — попробуем в следующий раз
  const p = pushInfo(); if (p.allowed || p.asked || LS.get('bqr-push-no', false) || H.model || $('#kSheet')) return;
  sheet(`<h3>Уведомления на телефон</h3><p>Сообщим о правках и заметках к моделям, ответах поддержки и новой версии приложения.</p>
    <button data-u="on">${I.bell}<span>Включить</span></button><button data-u="no">${I.back}<span>Не нужно</span></button>`, box => {
    box.onclick = e => { const b = e.target.closest('[data-u]'); if (!b) return; closeSheet(); if (b.dataset.u === 'on') NATIVE.pushAsk(); else LS.set('bqr-push-no', true); };
  });
}
function pushSheet() {
  const p = pushInfo(), off = new Set(String(p.off || '').split(',').filter(Boolean));
  sheet(`<h3>Уведомления на телефоне</h3>
    ${p.allowed ? '' : `<button data-a="ask">${I.bell}<span>Телефон не разрешает уведомления. Разрешить</span></button>`}
    ${H.me ? '' : '<p class="muted">Войдите в аккаунт, чтобы узнавать о правках и ответах.</p>'}
    ${PUSH.map(([k, t, d]) => `<label class="kpush"><span>${t}${d ? `<small>${d}</small>` : ''}</span><input type="checkbox" data-g="${k}"${off.has(k) ? '' : ' checked'}></label>`).join('')}
    <p class="muted">Приходят не сразу: телефон проверяет новое примерно раз в 15 минут, во сне реже.</p>
    ${p.free ? '' : `<button data-a="bat">${I.doc}<span>Не приходят? Настройки приложения</span></button><p class="muted">Разрешите работу в фоне: «Батарея» → «Без ограничений». На Huawei: «Настройки → Батарея → Запуск приложений» → KONTUR → вручную, включите всё.</p>`}`, box => {
    box.onchange = e => { const g = e.target.dataset.g; if (!g) return; if (e.target.checked) off.delete(g); else off.add(g); NATIVE.pushOff([...off].join(',')); };
    box.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; closeSheet(); if (b.dataset.a === 'ask') NATIVE.pushAsk(); else NATIVE.pushBattery(); };
  });
}
function b3dHelp() {
  H.dialog(`<div class="help"><h2>Модель из Базиса</h2>
    <p>Есть три пути:</p>
    <ol>
      <li><b>Файл .b3d с телефона</b>: меню → «Загрузить файл Базиса (.b3d)» → «Создать 3D-модель». Сайт сам построит модель; цветов материалов в файле нет, они подбираются по названию.</li>
      <li><b>Скрипт KONTUR в Базисе</b> (самый точный путь, с цветами): откройте модель в Базисе на компьютере и запустите «KONTUR_Выгрузка» — модель сразу появится в «Моих работах» и здесь, в приложении.</li>
      <li><b>Файл .json KONTUR</b>: скрипт сохраняет копию каждой выгрузки в папке <b>%APPDATA%\\BazisQR\\models</b> на компьютере. Перешлите этот файл на телефон (Telegram, WhatsApp, почта) и откройте его приложением KONTUR — или «Профиль → Загрузить файл модели».</li>
    </ol>
    <p class="muted">Сам .b3d можно хранить вместе с моделью: кнопка «Базис» на карточке в «Моих работах» прикладывает файл, чтобы его можно было скачать и открыть в Базисе.</p></div>`);
}

// Файл .b3d с телефона: построить из него 3D-модель (js/b3dread.js) или приложить к одной из своих моделей —
// так же, как кнопка «Базис» на карточке (api.uploadBfile, до 50 МБ).
export function chooseB3d(f) {
  if (!/\.b3d$/i.test(f.name)) { H.toast('Это не файл Базиса: нужен файл с расширением .b3d', 5000); return; }
  if (!H.me) { H.toast('Сначала войдите: «Профиль → Войти»'); return; }
  sheet(`<h3>Файл Базиса</h3><p class="muted">📄 ${esc(f.name)} · ${(f.size / 1048576).toFixed(1)} МБ</p>
    <button data-c="make">${I.up}<span><b>Создать 3D-модель</b><small class="muted" style="display:block">Новая модель в «Моих работах»: 3D, чертежи, раскрой</small></span></button>
    <button data-c="att">${I.doc}<span><b>Приложить к файлу</b><small class="muted" style="display:block">Хранить .b3d вместе с уже загруженной моделью</small></span></button>`, box => {
    box.onclick = async e => {
      const b = e.target.closest('[data-c]'); if (!b) return; closeSheet();
      if (b.dataset.c === 'att') return attachB3d(f);
      try { await H.saveAnyFile([f], (t, k) => H.toast(esc(t) + (k ? ' · ' + Math.round(k * 100) + '%' : ''), 60000)); }
      catch (x) { H.toast('Ошибка: ' + esc(x && x.message || x), 9000); }
    };
  });
}
function pickB3d() {
  if (!H.me) { H.toast('Сначала войдите: «Профиль → Войти»'); return; }
  const inp = document.createElement('input'); inp.type = 'file';   // без accept: Android не знает тип .b3d и скрыл бы файл
  inp.onchange = () => { const f = inp.files[0]; if (f) chooseB3d(f); };
  inp.click();
}
export async function attachB3d(f) {
  if (!/\.b3d$/i.test(f.name)) { H.toast('Это не файл Базиса: нужен файл с расширением .b3d', 5000); return; }
  if (f.size > 50 * 1048576) { H.toast('Файл больше 50 МБ — такой не загрузить', 5000); return; }
  if (!H.me) { H.toast('Сначала войдите: «Профиль → Войти»'); return; }
  let rows;
  try { rows = await api.listModels(H.me.id); } catch (e) { H.toast('Ошибка: ' + esc(e && e.message || e), 6000); return; }
  if (!rows.length) { H.toast('В «Моих работах» пока нет моделей. Сначала выгрузите модель скриптом KONTUR из Базиса.', 7000); return; }
  if (rows[0].bfile_name === undefined) { H.toast('Файлы Базиса ещё не включены на сервере', 5000); return; }
  const base = f.name.replace(/\.b3d$/i, '').toLowerCase().trim();
  rows.sort((a, b) => ((b.name || '').toLowerCase().trim() === base) - ((a.name || '').toLowerCase().trim() === base));
  const item = r => `<button data-id="${esc(r.id)}">${I.doc}<span><b>${esc(r.name || 'Без названия')}</b>${r.ord ? ' · №' + esc(r.ord) : ''}
    <small class="muted" style="display:block">${r.bfile_name ? 'уже есть: ' + esc(r.bfile_name) + ' — заменится' : 'файла Базиса нет'}</small></span></button>`;
  sheet(`<h3>К какой модели приложить?</h3><p class="muted">📄 ${esc(f.name)} · ${(f.size / 1048576).toFixed(1)} МБ</p>
    <input class="kfind" type="search" placeholder="Поиск по названию" style="width:100%;margin:4px 0 8px;padding:11px 13px;border-radius:12px;border:1px solid var(--line);background:var(--bg2);color:var(--ink);font:15px var(--gost)">
    <div class="klist">${rows.map(item).join('')}</div>`, box => {
    const list = box.querySelector('.klist');
    box.querySelector('.kfind').oninput = e => { const q = e.target.value.toLowerCase(); list.innerHTML = rows.filter(r => (r.name || '').toLowerCase().includes(q) || String(r.ord || '').includes(q)).map(item).join(''); };
    list.onclick = async e => {
      const b = e.target.closest('[data-id]'); if (!b) return;
      const r = rows.find(x => String(x.id) === b.dataset.id); if (!r) return;
      if (r.bfile_name && !confirm(`У модели «${r.name}» уже есть файл «${r.bfile_name}». Заменить?`)) return;
      closeSheet(); H.toast('Загружаю ' + esc(f.name) + '…', 120000);
      try { await api.uploadBfile(r, f); H.toast('✓ Файл Базиса приложен к «' + esc(r.name) + '»', 5000); const c = document.querySelector(`.mcard[data-id="${CSS.escape(String(r.id))}"] .bfb`); if (c) { c.classList.add('on'); const s = c.querySelector('span'); if (s) s.textContent = 'Базис ✓'; } }
      catch (x) { H.toast('Ошибка: ' + esc(x && x.message || x), 8000); }
    };
  });
}

// Обновление приложения: script/android/version.json пишет build.py при сборке .apk.
// Сам себя Android-апп не обновляет — скачиваем новый .apk (DownloadManager в MainActivity), установку подтверждает человек.
const vnum = v => String(v || '0').split('.').reduce((a, x) => a * 1000 + (+x || 0), 0);
export async function checkUpdate(manual) {
  const N = window.KonturAndroid;
  if (!N || !N.version) return;
  const mine = String(N.version());
  if (!manual) { const t = +LS.get('bqr-app-updchk', 0); if (Date.now() - t < 12 * 3600e3) return; }
  let info;
  try { info = await (await fetch('script/android/version.json?t=' + Date.now(), { cache: 'no-store' })).json(); }
  catch { if (manual) H.toast('Не удалось проверить: нет связи с сайтом', 5000); return; }
  LS.set('bqr-app-updchk', Date.now());
  if (vnum(info.v) <= vnum(mine)) { if (manual) H.toast('✓ У вас последняя версия ' + esc(mine), 4000); return; }
  if (!manual && LS.get('bqr-app-updskip', '') === info.v) return;
  sheet(`<h3>Есть новая версия ${esc(info.v)}</h3><p class="muted">У вас ${esc(mine)}.</p>
    ${info.notes ? `<p>${esc(info.notes)}</p>` : ''}
    <button data-u="get">${I.up}<span>Скачать и установить</span></button>
    <button data-u="later">${I.back}<span>Позже</span></button>
    <p class="muted">Файл скачается в «Загрузки». Откройте его из уведомления и нажмите «Установить» — ваши работы и вход сохранятся.</p>`, box => {
    box.onclick = e => {
      const b = e.target.closest('[data-u]'); if (!b) return;
      if (b.dataset.u === 'later') { LS.set('bqr-app-updskip', info.v); return closeSheet(); }
      closeSheet(); H.toast('Скачиваю KONTUR ' + esc(info.v) + '… Откройте файл из уведомления.', 8000);
      location.href = new URL(info.file || 'script/android/KONTUR.apk', location.href).href + '?v=' + encodeURIComponent(info.v);
    };
  });
}

// Точки загрузки, как на сайте, пока открывается другая страница (WebView до загрузки показывает пустой экран).
function pageDots() {
  // Точки первого показа (#kBoot в index.html) убираем, когда на странице уже что-то есть
  const boot = $('#kBoot'), t0 = Date.now();
  if (boot) { const t = setInterval(() => {
    const h = $('#home'), ready = document.body.classList.contains('has-model') || document.querySelector('.loadscr:not([hidden])') || (h && !h.hidden && h.children.length);
    // заставка с логотипом — только при запуске приложения и пока логотип не дорисуется (3 с)
    const spl = root.classList.contains('k-spl'), wait = spl && window.konturSpl !== undefined && performance.now() - window.konturSpl < 3000;
    if ((ready && !wait) || Date.now() - t0 > 12000) {
      clearInterval(t); if (!spl) return boot.remove();
      try { sessionStorage.setItem('bqr-app-spl', '1'); } catch { /* ok */ }
      boot.classList.add('out'); setTimeout(() => { boot.remove(); root.classList.remove('k-spl'); }, 380);
    }
  }, 60); }
  const show = () => {
    if ($('#kLoad')) return;
    const d = document.createElement('div'); d.id = 'kLoad'; d.className = 'kload';
    d.innerHTML = '<div class="dots" aria-label="Загрузка"><i></i><i></i><i></i><i></i></div>';
    document.body.appendChild(d);
  };
  addEventListener('beforeunload', show);
  addEventListener('pageshow', () => { const d = $('#kLoad'); if (d) d.remove(); });
  // beforeunload в WebView бывает не всегда — дублируем по нажатию на ссылку сайта
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]'); if (!a || e.defaultPrevented || a.target || a.hasAttribute('download')) return;
    const u = new URL(a.href, location.href);
    if (u.origin === location.origin && (u.pathname !== location.pathname || u.search !== location.search) && !(u.hash && u.search === location.search)) setTimeout(() => { if (!e.defaultPrevented) show(); }, 0);
  });
}

// ------------------------------------------------------------------ Android: файлы «Открыть с помощью», скачивание, печать
function androidBridge() {
  if (!NATIVE) return;
  // Скачивание blob:/data: ссылок (PDF, CSV, DXF…) — WebView сам их не сохраняет.
  const save = async a => {
    try {
      const blob = await (await fetch(a.href)).blob();
      const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
      NATIVE.saveFile(a.download || 'KONTUR', blob.type || 'application/octet-stream', b64);
    } catch (e) { H.toast('Не удалось сохранить файл: ' + (e && e.message || e)); }
  };
  const isLocal = a => a && a.hasAttribute('download') && /^(blob|data):/.test(a.href || '');
  const oc = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (isLocal(this)) return void save(this); return oc.call(this); };
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a'); if (isLocal(a)) { e.preventDefault(); save(a); } }, true);
  if (NATIVE.print) window.print = () => NATIVE.print();
  // Файлы, открытые приложением KONTUR («Открыть с помощью» / «Поделиться»)
  const take = async () => {
    const n = +NATIVE.pendingCount(); if (!n) return;
    if (!H.me) { if (!take.asked) H.toast('Войдите в аккаунт («Профиль → Войти») — потом файл загрузится сам', 5000); take.asked = true; setTimeout(take, 3000); return; }
    const files = [];
    for (let i = 0; i < n; i++) {
      const name = NATIVE.pendingName(i), size = +NATIVE.pendingSize(i), parts = [];
      for (let off = 0; off < size; off += 1 << 20) {
        const b = atob(NATIVE.pendingChunk(i, off, 1 << 20)), u = new Uint8Array(b.length);
        for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k);
        parts.push(u);
      }
      files.push(new File(parts, name));
    }
    NATIVE.pendingClear();
    const bad = files.find(f => /\.b3d$/i.test(f.name));
    if (bad && files.length === 1) return chooseB3d(bad);
    H.toast('Загружаю ' + files.map(f => f.name).join(', ') + '…', 60000);
    try { await H.saveAnyFile(files, (t, k) => H.toast(esc(t) + (k ? ' · ' + Math.round(k * 100) + '%' : ''), 60000)); }
    catch (e) { H.toast('Ошибка: ' + esc(e && e.message || e), 8000); }
  };
  addEventListener('kontur-files', take);
  setTimeout(take, 1500);
}
