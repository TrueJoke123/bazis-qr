import * as cloudSet from './cloudset.js';
import { prepare, hierPos, edgesOf, fmt, fmtL, uSfx, getUnit, setUnit, esc, safeUrl, kitText, kitOpen } from './model.js';
import { applyTree, treeRoot } from './tree.js';
import { DR_NAME } from './names.js';
import { openHook, drawingSVG, holeTable, edgeTable, isCurved, contourTable, cutoutTable } from './drawing.js';
import { SIZES, labelHTML, qrSVG } from './labels.js';
import { renderAssembly } from './assembly.js';
import { renderDetail, kindOf, logoHtml } from './sheets.js';
import { loadLogo, localLogo, openLogo, closeLogo, initLogoPick } from './logopick.js';
import { renderGlass, renderMirror } from './glassblank.js';
import { readBrand, modelBrandDialog } from './modelbrand.js';
import { renderSmeta } from './smeta.js';
import { docFull, setFull, isFull, pager } from './docfull.js';
import { foldersBar, folderPage } from './folders.js';
import { initVoice, canVoice } from './voice.js';
import { GRID_STEPS, gridStep, saveGridStep, gridOn, saveGridOn } from './grid3d.js';
import { startTapFx } from './tapfx.js';
import { hwTotals, hwBar, hwBind, HW_TITLES } from './hwset.js';
import { USE, useModel, useNote, useAll, setUseAll, offText, offList } from './useflags.js';
import { openSelect } from './seltool.js';
import { openLed, ledSaved } from './ledpanel.js';
import { openShot } from './shotdlg.js';
import { dimStyle, dimStyleUi } from './dimstyle.js';
import * as api from './backend.js';
import { thumbAttr, scanThumbs, dropThumb, clearThumbs } from './thumbs.js';
import { SHARE_HOST, prettyLink, makeCard, drawCard, cardShot, loadPic } from './sharecard.js';
import { getShared, putShared, touchShared } from './sharecache.js';
import { initI18n } from './i18n.js';
import { applyLayout, startLayoutEdit } from './layout.js';
import { openTools } from './mytools.js';
import { makeOrb, mountOrbs } from './orb.js';
import { startTour, MODEL_STEPS, HOME_STEPS } from './tour.js';
import { drillSheet, hasDrill } from './drill.js';
import * as TK from './ticker.js';
import * as NY from './newyear.js';
import * as MEB from './mebelbg.js';
import { renderCutting, openPacked, planOf } from './cutting.js';
import { cutListPage } from './cutlist.js';
import { hingePage } from './hinge.js';
import { runnersPage } from './runners.js';
import { subtractBodies } from './subtract.js';
import { vitrinaPage } from './vitrina.js';
import { ldspPage } from './ldsp.js';
import { serviceUsed, drawServices, watchDownloads } from './usage.js';
import { coinsPage } from './coins.js';
import { pdfPage } from './pdfmerge.js';
import { roomPage } from './room.js';
try { TK.startTicker(); } catch (e) { console.warn('ticker', e); }
try { NY.startNy(); } catch (e) { console.warn('newyear', e); } startTapFx();
try { MEB.startMebel(); } catch (e) { console.warn('mebel', e); }
watchDownloads((...a) => api.rpcRaw(...a));                                            // отчёт «Сервисы»: скачивание программ
// Приложение (PWA, п.1): сервис-воркер и кнопка «Установить приложение», когда браузер это разрешает
// (Chrome, Edge, Яндекс на Android, Windows, Mac). Установленное приложение открывается без строки адреса.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === '127.0.0.1')) {
  try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* без приложения */ }
}
let installEv = null;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installEv = e;
  const acts = document.querySelector('header.top .actions'); if (!acts || document.getElementById('appBtn')) return;
  const b = document.createElement('button'); b.id = 'appBtn'; b.className = 'btn ghost'; b.title = 'Установить KONTUR как приложение на этот компьютер, планшет или телефон';
  b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg><span>Приложение</span>';
  b.onclick = async () => { if (!installEv) return; installEv.prompt(); const r = await installEv.userChoice.catch(() => null); if (r && r.outcome === 'accepted') b.remove(); installEv = null; };
  acts.prepend(b);
});
addEventListener('appinstalled', () => { const b = document.getElementById('appBtn'); if (b) b.remove(); });

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const BASE = location.origin + location.pathname.replace(/index\.html$/, '');
// Папка компьютера: у каждого компьютера свои модели (models/<папка>/...).
const W = /^[a-z0-9-]{3,80}$/.test(params.get('w') || '') ? params.get('w') : '';
const wq = W ? `w=${W}&` : '';
const modelPath = id => (W ? `models/${W}/` : 'models/') + encodeURIComponent(id) + '.json';
let model = null, viewer = null, current = '3d';
// Ссылка для клиента (?c=1): только 3D, без производственных вкладок.
let CLIENT = params.get('c') === '1';

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } }
};
// Для моделей из Supabase ссылки идут через секретный код (?s=), для старых — через ?m=.
const partUrl = p => model.supaShare
  ? `${BASE}?s=${model.supaShare}&d=${p.n}`
  : `${BASE}?${wq}m=${encodeURIComponent(model.id)}&d=${p.n}`;
const modelUrl = client => model.supaShare
  ? `${BASE}?s=${model.supaShare}${client ? '' : '&f=1'}`
  : `${BASE}?${wq}m=${encodeURIComponent(model.id)}${client ? '&c=1' : ''}`;
// Название модели в конце ссылки (&n=Кухня-Алексей): только чтобы человек отличал ссылки, сайт его не читает.
// Код идёт первым: если мессенджер оборвёт ссылку на кириллице, она всё равно откроется. В QR названия нет — он был бы плотнее.
const linkName = name => {
  const n = [...String(name || '').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-')].slice(0, 40).join('').replace(/^-+|-+$/g, '');
  return n ? '&n=' + n : '';
};
// Текущий пользователь (профиль из Supabase). account() — совместимость со старым кодом.
let me = null;
const account = () => me;

function toast(html, ms = 2600) {
  const t = $('#toast'); t.innerHTML = html; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.classList.remove('show'); }, ms);
}

const ICON = {
  cover: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m4 18 5.5-5 3.5 3 3-2.5 4 4"/></svg>',
  feed: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  cab: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M12 3v18M9.5 11v2M14.5 11v2"/></svg>',
  cube: '<svg viewBox="0 0 24 24"><path d="M12 2 21 7v10l-9 5-9-5V7z"/><path d="M12 12l9-5M12 12 3 7M12 12v10"/></svg>',
  qr: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v7h-4M14 18v3"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>',
  cut: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1"/><path d="M13 4v16M3 12h10M13 9h8M17 9v11"/></svg>',
  room: '<svg viewBox="0 0 24 24"><path d="M4 4h16v16h-6M10 20H4V4M14 20a4 4 0 0 0-4-4M4 9h3M4 13h2M9 4v3M14 4v2"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  key: '<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14 9l2 2"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/></svg>'
};
const LOGO = '<svg class="kl spinner" viewBox="0 0 32 32"><g fill="none"><path pathLength="1" class="k1" d="M3 23L16 29L29 23L16 17Z"/><path pathLength="1" class="k2" d="M3 16L16 22L29 16L16 10Z"/><path pathLength="1" class="k3" d="M3 9L16 15L29 9L16 3Z"/></g></svg>';
// Анимированные точки загрузки (синяя, красная, бирюзовая, фиолетовая).
const DOTS = '<div class="dots" aria-label="Загрузка"><i></i><i></i><i></i><i></i></div>';

// Легенда материалов в окне 3D: ЛДСП (синий), МДФ (фиолетовый), ХДФ (зелёный).
function matLegend(viewer) {
  const prev = document.querySelector('#canvas .matlegend'); if (prev) prev.remove();
  const have = viewer && viewer.presentMats ? viewer.presentMats() : new Set();
  const rows = [['ldsp', 'ЛДСП'], ['mdf', 'МДФ'], ['hdf', 'ХДФ']].filter(([c]) => have.has(c));
  if (!rows.length) return;
  const el = document.createElement('div');
  el.className = 'matlegend glass';
  el.innerHTML = rows.map(([c, l]) => `<span class="${c}">${l}</span>`).join('');
  $('#canvas').appendChild(el);
}

// ------------------------------------------------------------ окно-диалог
function dialog(html, onOpen) {
  const d = $('#dlg'), box = $('#dlgBox');
  box.innerHTML = '<button class="dx" data-x title="Закрыть">✕</button>' + html;
  d.hidden = false;
  box.querySelector('[data-x]').onclick = closeDialog;
  if (onOpen) onOpen(box);
}
function closeDialog() { $('#dlg').hidden = true; $('#dlgBox').innerHTML = ''; }

// Справка по 3D-просмотрщику — как пользоваться.
function helpDialog() {
  dialog(`<div class="help">
    <h2>Как пользоваться</h2>
    <p><a href="#" onclick="profi3dWhatsNew();return false">★ Что нового на сайте</a> · <a href="#" id="helpTour">💡 Показать подсказки по экрану</a> · <a href="kromka.html">Калькулятор остатка кромки</a></p>
    <h3>Просмотр модели</h3>
    <ul>
      <li><b>Повернуть</b> — зажмите левую кнопку мыши и ведите (на телефоне — одним пальцем).</li>
      <li><b>Приблизить</b> — колесо мыши (на телефоне — щипок двумя пальцами).</li>
      <li><b>Сдвинуть</b> — зажмите правую кнопку мыши или колесо (на телефоне — два пальца).</li>
      <li><b>Навигационный куб</b> справа вверху крутится вместе с моделью. Нажмите на грань куба — вид повернётся к ней.</li>
      <li><b>Спереди / Сбоку / Сверху / 3D</b> — быстрый поворот к стандартному виду.</li>
      <li><b>Крестик видов</b> справа: ▲ сверху, ◀ слева, 3D, ▶ справа, внизу — спереди; ＋/－ — приблизить и отдалить (вкл./выкл. — «Ещё» → «Крестик видов»).</li>
      <li><b>Модели папки</b> слева — другие модели владельца с картинками; ‹ — свернуть, «Работы» — открыть снова.</li>
      <li><b>Вид → Экскурсия</b> — прогулка от первого лица с высоты глаз (рост 150–190 см): мышь — осмотреться, W A S D / стрелки — идти.</li>
      <li><b>Вид → Перспектива / Аксонометрия</b> — обычный вид «как глазом» или параллельная проекция без искажений, как на чертеже.</li>
    </ul>
    <h3>Блоки и детали</h3>
    <ul>
      <li><b>Блок</b> (список слева вверху) — показать только один шкаф/тумбу. <b>Все</b> — вернуть всё и сбросить вид.</li>
      <li><b>Объекты</b> — дерево блоков и деталей: можно скрывать и показывать по отдельности.</li>
      <li><b>Вернуть скрытые</b> — появляется, когда что-то скрыто: одним нажатием снова показывает все скрытые детали и блоки.</li>
      <li><b>Найти</b> — введите номер позиции детали (как на бирке) или обозначение: деталь выделится и камера покажет её крупно.</li>
      <li>Нажмите на деталь — откроется карточка с названием, размером и материалом.</li>
      <li><b>Разнести</b> — ползунок разносит детали в стороны, чтобы увидеть внутреннее устройство.</li>
    </ul>
    <h3>Режимы и подсказки</h3>
    <ul>
      <li><b>Цвет / Рентген</b> — обычный вид или прозрачные детали с цветными контурами по материалу (ЛДСП — синий, МДФ — фиолетовый, ХДФ — зелёный).</li>
      <li><b>Открыть</b> — открыть все двери и выдвинуть ящики (ящики колонны — по очереди снизу вверх; скорость — «Ещё» → «Скорость открывания»). Одну дверь или ящик — щёлкните по ней колёсиком мыши или дважды.</li>
      <li><b>Присадка</b> — отверстия. <b>Фурнитура</b> — петли, ручки и т.п. <b>Тени</b>, <b>Сетка</b> (пол), <b>Подсветка</b> (LED).</li>
    </ul>
    <h3>Размеры</h3>
    <ul>
      <li><b>Авторазмеры</b> — ширина и высота каждого шкафа прямо на его лицевой стороне. Выберите блок в списке слева — покажутся его размеры и просветы между полками.</li>
      <li><b>Скрыть фасады</b> — прячет двери/фасады и показывает синие внутренние размеры; съёмные полки подписаны «Съёмная полка».</li>
      <li><b>Посадка на замер</b> — зелёные отступы изделия от стен, пола и потолка.</li>
      <li><b>Панель «Размеры»</b> (кнопка внизу) — общие габариты и размеры по шкафам отдельно, ползунок размера цифр, палитра цвета размеров и <b>линейка</b>: щёлкните две точки на модели — появится размер между ними (точка прилипает к углам деталей, Esc — отмена).</li>
      <li><b>Единицы</b> (в панели «Размеры») — миллиметры или дюймы с точностью 1/16.</li>
      <li><b>Прятать стены</b> — автоматически убирает стены/пол/потолок, когда они закрывают обзор.</li>
    </ul>
    <h3>Ещё</h3>
    <ul>
      <li>Вкладки вверху: <b>Детали</b>, <b>Спецификация</b>, <b>Смета</b> (цены с сайтов магазинов, можно добавить свои), <b>Сборка</b>, <b>Чек-лист</b>, <b>Бирки</b> (с QR-кодами).</li>
      <li><b>Поделиться</b> — ссылка и QR для клиента.</li>
    </ul>
  </div>`, box => {
    const t = box.querySelector('#helpTour');
    if (t) t.onclick = e => {
      e.preventDefault(); closeDialog();
      const onModel = !!viewer && !$('#tabs').hidden;
      if (onModel && current !== '3d') showTab('3d');
      setTimeout(() => startTour(onModel ? MODEL_STEPS : HOME_STEPS, { force: true }), onModel ? 350 : 50);
    };
  });
}

$('#dlg').onclick = e => { if (e.target.id === 'dlg') closeDialog(); };
// Esc по слоям: сначала закрывает окно, затем отменяет режим (линейка, выноска, обзор…), затем снимает выделение детали.
// Capture: состояние слоёв смотрим ДО того, как их закроют собственные обработчики Esc.
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.isComposing) return;
  const busy = !$('#dlg').hidden || !$('#modal').hidden || !!document.querySelector('.dock .grp.open, .b3d, .photo-dlg, .rvw')
    || !!(callouts && callouts.placing) || !!(viewer && viewer.measuring && viewer._mA);
  closeDialog(); $('#modal').hidden = true;
  if (busy || (e.target.matches && e.target.matches('textarea, select, [contenteditable], input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=color])')) || !viewer) return;
  if (viewer.touring) { $('#tourExit').click(); return; }
  if (viewer.selected || !$('#card').hidden) pick(null);
}, true);

// ------------------------------------------------------------ аккаунт (Supabase)
// Вход по логину + пароль. Почта по желанию (нужна только для восстановления пароля).
// Профиль хранится в бэкенде; здесь — тонкая обёртка над js/backend.js.
// Настройки из аккаунта (cloudset.js): если на другом устройстве их меняли, страница при открытии тихо перезагрузится.
let touched = false, first = true;
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { touched = true; }, { once: true, capture: true });
async function refreshMe() {
  try { me = await api.myProfile(); } catch { me = null; }
  if (me) api.sessionAlive().then(ok => { if (!ok) { me = null; updateAcc(); toast('На этом устройстве выполнен выход из аккаунта', 5000); } }).catch(() => {});
  const boot = first; first = false;
  if (me && !params.get('skp')) cloudSet.start(api, me.id, { apply: () => !boot || !touched, done: () => { if (boot) location.reload(); else applyStyle(); } });
  else cloudSet.stop();
  if (me) try { api.joinPresence(me); } catch { /* realtime недоступен */ }
  updateAcc();
  { const br = $('#bRender'); if (br) br.hidden = !(viewer && viewer.setStudio); }
  smetaVisible();
  return me;
}

// Анкета профиля: Имя, Пол, Страна, Город — обязательны (schema5.sql).
const COUNTRIES = ['Казахстан', 'Россия', 'Узбекистан', 'Кыргызстан', 'Беларусь', 'Таджикистан', 'Азербайджан', 'Армения', 'Грузия', 'Украина', 'Молдова', 'Туркменистан', 'Монголия', 'Турция', 'Германия', 'США'];
const infoReady = () => !!(me && 'first_name' in me);                 // в базе уже есть поля анкеты
const infoMissing = () => infoReady() && !(me.first_name && me.gender && me.country && me.city);
function infoFields(v = {}, cls = '') {
  return `<label class="${cls}">Имя<input name="first_name" value="${esc(v.first_name || '')}" maxlength="60" autocomplete="given-name"></label>
    <div class="frow2 ${cls}"><label>Пол<select name="gender"><option value="">—</option><option value="m"${v.gender === 'm' ? ' selected' : ''}>Мужской</option><option value="f"${v.gender === 'f' ? ' selected' : ''}>Женский</option></select></label>
    <label>Страна<input name="country" value="${esc(v.country || '')}" maxlength="60" list="countryList" autocomplete="country-name"></label></div>
    <label class="${cls}">Город<input name="city" value="${esc(v.city || '')}" maxlength="60" autocomplete="address-level2"></label>
    <datalist id="countryList">${COUNTRIES.map(c => `<option value="${c}">`).join('')}</datalist>`;
}
function readInfo(f) {
  const v = { first_name: f.first_name.value.trim(), gender: f.gender.value, country: f.country.value.trim(), city: f.city.value.trim() };
  if (v.first_name.length < 2) throw new Error('Укажите имя');
  if (!v.gender) throw new Error('Укажите пол');
  if (v.country.length < 2) throw new Error('Укажите страну');
  if (v.city.length < 2) throw new Error('Укажите город');
  return v;
}
// Обязательная анкета для тех, кто зарегистрировался раньше (или через скрипт Базиса).
function infoDialog() {
  dialog(`<h2>Расскажите о себе</h2><p class="muted">Заполните, пожалуйста, анкету — это обязательно для всех аккаунтов KONTUR.</p>
    <form class="form" id="infoForm">${infoFields(me)}<div class="err"></div><button class="btn grad big" type="submit"><span class="btxt">Сохранить</span></button></form>`, box => {
    const f = box.querySelector('#infoForm'), err = f.querySelector('.err');
    f.onsubmit = async e => {
      e.preventDefault(); err.textContent = '';
      try { const v = readInfo(f); await api.setMyInfo(v); Object.assign(me, v); closeDialog(); toast('✓ Спасибо!'); }
      catch (x) { err.textContent = dbErr(x); }
    };
  });
}

// Форма входа / регистрации с переключателем.
function authForm() {
  return `<div class="authwrap">
    <div class="sw authsw"><button type="button" data-m="in" class="on">Вход</button><button type="button" data-m="up">Регистрация</button></div>
    <form class="form" id="authForm" data-mode="in">
      <label>Логин<input name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label>Пароль<input name="pass" type="password" autocomplete="current-password" required></label>
      <label class="upOnly" hidden><span>Почта <span class="muted">(по желанию, для сброса пароля)</span></span><input name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false"></label>
      ${infoFields({}, 'upOnly')}
      <div class="err"></div>
      <button class="btn grad big" type="submit"><span class="btxt">Войти</span></button>
      <button type="button" class="linkbtn inOnly" id="forgotBtn">Забыли пароль?</button>
    </form>
  </div>`;
}

function bindAuth(root, onDone) {
  const form = root.querySelector('#authForm');
  const sw = root.querySelectorAll('.authsw button');
  const setMode = m => {
    form.dataset.mode = m;
    sw.forEach(b => b.classList.toggle('on', b.dataset.m === m));
    root.querySelectorAll('.upOnly').forEach(e => e.hidden = m !== 'up');
    root.querySelectorAll('.inOnly').forEach(e => e.hidden = m !== 'in');
    form.querySelector('.btxt').textContent = m === 'up' ? 'Создать аккаунт' : 'Войти';
    const ttl = root.querySelector('.authttl');
    if (ttl) ttl.textContent = m === 'up' ? ttl.dataset.up : ttl.dataset.in;
    form.pass.autocomplete = m === 'up' ? 'new-password' : 'current-password';
    form.querySelector('.err').textContent = '';
  };
  sw.forEach(b => { b.onclick = () => setMode(b.dataset.m); });
  setMode('in');
  const forgot = root.querySelector('#forgotBtn');
  if (forgot) forgot.onclick = () => forgotDialog(form.login.value);
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]'), err = form.querySelector('.err');
    btn.disabled = true; err.textContent = '';
    try {
      if (form.dataset.mode === 'up') await api.signUp(form.login.value, form.pass.value, form.email.value, readInfo(form));
      else await api.signIn(form.login.value, form.pass.value);
      await refreshMe();
      if (onDone) onDone();
    } catch (x) {
      err.textContent = x.message || String(x);
      form.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], { duration: 300 });
    } finally { btn.disabled = false; }
  };
}

// Устройства, где выполнен вход: сколько их, какие, выход на любом из них
const deviceName = ua => {
  ua = ua || '';
  if (/KONTUR-PRO100/i.test(ua)) return ['🧩', 'PRO100 на компьютере'];
  if (/^(KONTUR|PROFI3D)/i.test(ua)) return ['🪚', 'Базис-Мебельщик на компьютере'];
  if (/KONTURApp/i.test(ua)) { const m = /Android [\d.]+; ([^;)]+?)(?: Build|;|\))/.exec(ua); return ['📱', 'Приложение KONTUR' + (m && m[1].length > 1 ? ' · ' + m[1] : ' · Android')]; }
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /YaBrowser/.test(ua) ? 'Яндекс Браузер' : /Edg/.test(ua) ? 'Edge' : /OPR|Opera/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [/iPhone|iPad|Android/.test(os) ? '📱' : '💻', [br, os].filter(Boolean).join(' · ') || 'Другая программа'];
};
async function devicesDialog() {
  dialog('<h2>Устройства</h2><div class="devs"><p class="muted">Загружаю…</p></div>', async box => {
    const el = box.querySelector('.devs'), when = t => new Date(t).toLocaleString('ru', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const draw = async () => {
      let l; try { l = await api.mySessions(); } catch (e) { el.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
      el.innerHTML = `<p>Вход выполнен: <b>${l.length}</b></p>${l.map(s => { const [ic, n] = deviceName(s.ua); return `<div class="dev${s.cur ? ' cur' : ''}"><i>${ic}</i><div><b>${esc(n)}</b><small>${s.cur ? 'Это устройство' : 'Последний раз ' + when(s.used)}<br>Вход ${when(s.created_at)}</small></div>${s.cur ? '' : `<button data-end="${esc(s.id)}">Выйти</button>`}</div>`; }).join('')}
        ${l.length > 1 ? '<button class="btn big" data-all>Выйти на всех остальных</button>' : ''}
        <p class="muted">Каждая строка — отдельный вход: браузер, приложение, Базис. На отключённом устройстве работа закроется при следующем открытии сайта, самое позднее через час.</p>`;
    };
    el.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Точно выйти?'; return; }   // второе нажатие — подтверждение
      b.disabled = true;
      try { if (b.dataset.end) await api.endSession(b.dataset.end); else await api.endOthers(); toast('Готово: выход выполнен'); } catch (x) { toast('Не получилось: ' + x.message, 4000); }
      draw();
    };
    draw();
  });
}

// Диалог аккаунта: кабинет (вошёл) или вход/регистрация.
function accDialog() {
  if (me) {
    const adm = me.role === 'admin';
    dialog(`<h2>${esc(me.login)}</h2>
      <p class="muted">${adm ? 'Администратор. ' : ''}Вы вошли — работы открываются на любом устройстве.</p>
      <div class="form">
        <a class="btn grad big" href="./?my=1" style="justify-content:center;text-decoration:none">${ICON.list}<span>Мои работы</span></a>
        ${adm ? `<a class="btn grad big" href="./?admin=1" style="justify-content:center;text-decoration:none">${ICON.list}<span>Управление</span><em class="plusn" id="admPlus"></em></a>` : ''}
        <button class="btn big" id="brandBtn">${ICON.user}<span>Профиль и бренд</span></button>
        ${canVoice() ? `<button class="btn big" type="button" data-vset>${MIC_IC}<span>Голосовое управление</span></button>` : ''}
        <button class="btn big" id="pwBtn">${ICON.key}<span>Сменить пароль</span></button>
        <button class="btn big" id="emailBtn">${ICON.qr}<span>${me.hasRealEmail ? 'Почта: ' + esc(me.email || '') : 'Добавить почту для сброса'}</span></button>
        <button class="btn big" id="devBtn">${ICON.key}<span>Устройства и выход</span><em class="plusn" id="devN"></em></button>
        <button class="btn big" id="logout">${ICON.out}<span>Выйти</span></button>
      </div>`, box => {
        if (adm) admNews().then(n => { const e = box.querySelector('#admPlus'); if (e && n && (n.u || n.m)) e.textContent = [n.u ? `+${n.u} польз.` : '', n.m ? `+${n.m} мод.` : ''].filter(Boolean).join(' '); });
        box.querySelector('#emailBtn').onclick = () => emailDialog();
        box.querySelector('#brandBtn').onclick = () => brandDialog();
        box.querySelector('#devBtn').onclick = () => devicesDialog();
        api.mySessions().then(l => { const e = box.querySelector('#devN'); if (e && l.length) e.textContent = l.length; }).catch(() => {});
        box.querySelector('#pwBtn').onclick = () => passwordDialog();
        box.querySelector('#logout').onclick = async () => { try { const N = window.KonturAndroid, k = N && N.pushStop && N.pushStop(); if (k) await api.pushForget(k); } catch { /* ok */ } try { await api.signOut(); } catch {} await clearThumbs(); me = null; closeDialog(); updateAcc(); location.href = './'; };
      });
  } else {
    dialog(`<h2 class="authttl" data-in="Вход в KONTUR" data-up="Регистрация в KONTUR">Вход в KONTUR</h2>${authForm()}
      <p class="hint">Аккаунт также создаёт скрипт KONTUR в Базисе после выгрузки.</p>`,
      box => { bindAuth(box, () => { closeDialog(); location.href = './'; }); box.querySelector('input').focus(); });
  }
}

// Добавить/сменить почту для восстановления пароля.
function emailDialog() {
  dialog(`<h2>Почта для восстановления</h2>
    <p class="muted">Забудете пароль — пришлём ссылку на эту почту. Указывать не обязательно.</p>
    <form class="form" id="emForm">
      <label>Почта<input name="email" type="email" value="${esc(me.email || '')}" autocapitalize="none" spellcheck="false" required></label>
      <div class="err"></div>
      <button class="btn grad big" type="submit"><span>Сохранить</span></button>
    </form>`, box => {
      const form = box.querySelector('#emForm');
      form.onsubmit = async e => {
        e.preventDefault();
        const btn = form.querySelector('button'), err = form.querySelector('.err');
        btn.disabled = true; err.textContent = '';
        try {
          const note = await api.setRecoveryEmail(form.email.value);
          await refreshMe(); closeDialog();
          if (note === 'pending_confirm') toast('✓ Почта сохранена. Подтвердите её по ссылке из письма.', 5000);
          else if (note === 'needs_setup') toast('✓ Почта сохранена как контакт. Сброс пароля письмом заработает после настройки почты сервера.', 6000);
          else toast('✓ Почта сохранена');
        }
        catch (x) { err.textContent = x.message || String(x); btn.disabled = false; }
      };
      box.querySelector('input').focus();
    });
}

// Забыли пароль: ввести логин, получить письмо.
function forgotDialog(login) {
  dialog(`<h2>Сброс пароля</h2>
    <p class="muted">Введите логин. Если к аккаунту привязана почта — пришлём на неё ссылку для смены пароля.</p>
    <form class="form" id="fgForm">
      <label>Логин<input name="login" value="${esc(login || '')}" autocapitalize="none" spellcheck="false" required></label>
      <div class="err"></div>
      <button class="btn grad big" type="submit"><span>Прислать ссылку</span></button>
    </form>`, box => {
      const form = box.querySelector('#fgForm');
      form.onsubmit = async e => {
        e.preventDefault();
        const btn = form.querySelector('button'), err = form.querySelector('.err');
        btn.disabled = true; err.textContent = '';
        try {
          const em = await api.sendReset(form.login.value);
          // почту показываем частично: логин может ввести кто угодно
          const [u, d] = String(em).split('@'), mask = (u.length > 2 ? u.slice(0, 2) : u.slice(0, 1)) + '•••@' + d;
          closeDialog();
          dialog(`<h2>Письмо отправлено</h2>
            <p>Ссылка для смены пароля ушла на <b>${esc(mask)}</b>.</p>
            <p class="muted">Откройте письмо и нажмите на ссылку — откроется страница «Новый пароль». Если письма нет 5 минут — проверьте папку «Спам» или запросите ещё раз. Ссылка работает один раз и около часа.</p>
            <button class="btn grad big" id="fgOk"><span>Понятно</span></button>`, b => { b.querySelector('#fgOk').onclick = closeDialog; });
        }
        catch (x) { err.textContent = x.message || String(x); btn.disabled = false; }
      };
      box.querySelector('input').focus();
    });
}

// Страница смены пароля (открыта по ссылке из письма, ?reset=1 или #type=recovery).
async function resetPasswordPage() {
  $('#home').hidden = false;
  $('#tabs').hidden = true;
  const bad = why => {
    $('#home').innerHTML = `<div class="doc" style="max-width:440px;margin:0 auto">
      <h1>Новый пароль</h1><p>${why}</p>
      <button class="btn grad big" id="rsAgain"><span>Прислать новую ссылку</span></button>
      <p class="muted" style="margin-top:12px"><a href="./">На главную</a></p></div>`;
    $('#rsAgain').onclick = () => forgotDialog(me ? me.login : '');
  };
  if (api.recovery.error) return bad('Ссылка из письма устарела или уже была использована. Запросите новую — придёт свежее письмо.');
  $('#home').innerHTML = '<div class="doc" style="max-width:440px;margin:0 auto"><p class="muted">Проверяем ссылку…</p></div>';
  if (!(await api.hasSession().catch(() => false)))
    return bad('Ссылка не сработала. Откройте её из самого свежего письма или запросите новую.');
  $('#home').innerHTML = `<div class="doc" style="max-width:440px;margin:0 auto">
    <h1>Новый пароль</h1>
    <form class="form" id="rsForm">
      <label>Новый пароль<input name="pass" type="password" autocomplete="new-password" required></label>
      <div class="err"></div>
      <button class="btn grad big" type="submit"><span>Сохранить</span></button>
    </form></div>`;
  const form = $('#rsForm');
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = form.querySelector('button'), err = form.querySelector('.err');
    btn.disabled = true; err.textContent = '';
    try { await api.applyNewPassword(form.pass.value); toast('✓ Пароль изменён, вы вошли'); setTimeout(() => location.href = './', 1200); }
    catch (x) { err.textContent = x.message || String(x); btn.disabled = false; }
  };
  form.querySelector('input').focus();
}

// Новое для админов (+N зелёным): пользователи и модели, созданные после прошлого захода в «Управление»
// на этом устройстве. Админ, который ещё не заходил, видит новое за последние 7 дней (а не «ничего»).
function admSeen() { return LS.get('bqr-adm-seen') || new Date(Date.now() - 7 * 864e5).toISOString(); }
let admNewsCache = null;
async function admNews() {
  if (!(me && me.role === 'admin') || CLIENT) return null;
  // Один раз на открытие страницы и только числа: раньше здесь каждую минуту скачивались оба списка целиком.
  if (!admNewsCache) admNewsCache = api.newCounts(admSeen()).catch(() => { admNewsCache = null; return null; });
  return admNewsCache;
}
async function refreshAdmBadge() {
  const btn = $('#accBtn'); if (!btn) return;
  let b = btn.querySelector('.admplus');
  const n = params.get('admin') === '1' ? null : await admNews(), sum = n ? n.u + n.m : 0;
  if (!sum) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('em'); b.className = 'admplus'; btn.appendChild(b); }
  b.textContent = '+' + sum; b.title = `Новых с прошлого захода в «Управление»: пользователей ${n.u}, моделей ${n.m}`;
}
function updateAcc() {
  const el = $('#accName'); if (el) el.textContent = me ? me.login : 'Войти';
  const btn = $('#accBtn'); if (btn) btn.onclick = accDialog;
  updateReg();
}
// «Регистрация» — для тех, кто смотрит модель без аккаунта (в том числе по ссылке клиента).
// После регистрации остаёмся на этой же модели.
function updateReg() {
  const b = $('#regBtn'); if (!b) return;
  b.hidden = !!me || !model;
  b.onclick = () => {
    dialog(`<h2 class="authttl" data-in="Вход в KONTUR" data-up="Регистрация в KONTUR">Регистрация в KONTUR</h2>${authForm()}
      <p class="hint">Бесплатно. Свои модели из Базиса и PRO100, ссылки и QR-коды для клиентов.</p>`,
      box => {
        bindAuth(box, () => { closeDialog(); location.reload(); });
        const up = box.querySelector('.authsw [data-m=up]'); if (up) up.click();
        const i = box.querySelector('input'); if (i) i.focus();
      });
  };
}

// ------------------------------------------------------------ QR и «поделиться»
/* global qrcode */
function qrOf(text) { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q; }
function qrSvg(text) {
  const q = qrOf(text), n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><path d="${d}" fill="#111"/></svg>`;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
// Картинка для клиента: название, вид изделия, большой QR и ссылка.
async function sharePng(url, info) {
  info = info || { name: model.name, order: model.order, shot: (viewer && viewer.snapshot ? viewer.snapshot() : null) };
  try { await document.fonts.load("800 40px 'GOST A'"); } catch { /* шрифт не загрузился */ }
  const W2 = 1080, H2 = 1440, c = document.createElement('canvas'); c.width = W2; c.height = H2;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W2, H2);           // белая карточка без цветной рамки
  g.fillStyle = '#141a26'; g.font = '800 56px "GOST A", Arial Narrow, Arial'; g.textBaseline = 'top';
  let t = info.name; while (t.length > 4 && g.measureText(t).width > W2 - 200) t = t.slice(0, -2);
  if (t !== info.name) t += '…';
  g.fillText(t, 100, 100);
  g.fillStyle = '#677187'; g.font = '600 34px "GOST A", Arial Narrow, Arial';
  g.fillText((info.order ? info.order + ' · ' : '') + 'Наведите камеру на QR-код', 100, 176);
  // Снимок 3D
  let y = 250;
  const shot = info.shot;
  if (shot && shot.width) {
    const bw = W2 - 200, bh = 480, s = Math.min(bw / shot.width, bh / shot.height);
    const w = shot.width * s, h = shot.height * s;
    g.save(); roundRect(g, 100, y, bw, bh, 28); g.clip();
    g.fillStyle = '#eef1f6'; g.fillRect(100, y, bw, bh);
    g.drawImage(shot, 100 + (bw - w) / 2, y + (bh - h) / 2, w, h); g.restore();
    y += bh + 40;
  } else {
    y = 340;   // без 3D-картинки QR крупнее и по центру
  }
  const qcap = shot && shot.width ? 520 : 760;
  const q = qrOf(url), n = q.getModuleCount(), size = Math.min(qcap, H2 - y - 250), cell = Math.floor(size / n), qs = cell * n;
  const qx = (W2 - qs) / 2;
  g.fillStyle = '#111';
  for (let yy = 0; yy < n; yy++) for (let xx = 0; xx < n; xx++) if (q.isDark(yy, xx)) g.fillRect(qx + xx * cell, y + yy * cell, cell, cell);
  y += qs + 30;
  g.fillStyle = '#4f6bff'; g.font = '600 26px "GOST A", Arial Narrow, Arial'; g.textAlign = 'center';
  let u = url; while (u.length > 10 && g.measureText(u).width > W2 - 200) u = u.slice(0, -2);
  g.fillText(u === url ? u : u + '…', W2 / 2, y);
  g.fillStyle = '#141a26'; g.font = '800 34px "GOST A", Arial Narrow, Arial';
  g.fillText('KONTUR', W2 / 2, H2 - 110);
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}
function fileName(s) { return String(s).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'model'; }
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch { const i = document.createElement('textarea'); i.value = t; document.body.appendChild(i); i.select(); const ok = document.execCommand('copy'); i.remove(); return ok; }
}
// Кнопки «в начало / в конец» справа внизу на длинных страницах (документы модели, «Управление»).
function scrollEnds() {
  if (!window.__scrollEnds) { window.__scrollEnds = true;
    const box = document.createElement('div');
    box.id = 'scrollends'; box.className = 'noprint'; box.hidden = true;
    box.innerHTML = '<button data-se="top" title="В начало" aria-label="В начало"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button><button data-se="bot" title="В конец" aria-label="В конец"><svg viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg></button>';
    document.body.appendChild(box);
    const pane = () => { const p = document.querySelector('.page:not([hidden])'); return p && p.id !== 'tab-3d' && p.scrollHeight - p.clientHeight > 600 ? p : null; };
    const upd = () => { const p = pane(); box.hidden = !p; if (p) { box.classList.toggle('at-top', p.scrollTop < 40); box.classList.toggle('at-bot', p.scrollTop + p.clientHeight > p.scrollHeight - 40); } };
    box.onclick = e => { const b = e.target.closest('[data-se]'); if (!b) return; const p = document.querySelector('.page:not([hidden])'); if (!p) return; p.scrollTo({ top: b.dataset.se === 'top' ? 0 : p.scrollHeight, behavior: 'smooth' }); };
    document.addEventListener('scroll', upd, true);
    addEventListener('resize', upd);
    setInterval(upd, 1500);   // содержимое страницы могло вырасти (вкладки «Управления»)
    window.__seUpd = upd;
  }
}
// «Таймер»: через сколько ссылка (клиенту и цеху сразу) перестанет открываться. Видит только владелец или админ.
async function shareTimer(el, ref) {
  if (!el || !me || (!ref.id && !ref.code)) return;
  let r; try { r = await api.getShareUntil(ref); } catch { return; }
  if (!r || !el.isConnected) return;
  const show = () => {
    const t = r.until ? new Date(r.until) : null, over = t && t <= new Date();
    el.hidden = false;
    el.innerHTML = `<b>⏱ Таймер ссылки</b><div class="shtb">${[[0, 'Без срока'], [1, '1 день'], [3, '3 дня'], [7, '7 дней'], [30, '30 дней']].map(([d, n]) => `<button type="button" class="btn sm${!d && !t ? ' on' : ''}" data-d="${d}">${n}</button>`).join('')}</div>
      <small class="${over ? 'err' : 'muted'}">${!t ? 'Ссылка открывается всегда.' : over ? 'Срок вышел ' + fmtWhen(t) + ': по ссылке модель не открывается. Выберите новый срок.' : 'Ссылка для клиента и цеха откроется до ' + fmtWhen(t) + '. Сама модель останется у вас.'}</small>`;
  };
  show();
  el.onclick = async e => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const d = +b.dataset.d, until = d ? new Date(Date.now() + d * 864e5).toISOString() : null;
    el.querySelectorAll('button').forEach(x => { x.disabled = true; });
    try { await api.setShareUntil(r.id, until); r.until = until; toast(d ? '✓ Таймер включён' : '✓ Ссылка без срока'); }
    catch (x) { toast('Ошибка: ' + (x.message || x)); }
    show();
  };
}
// «Примерить в комнате» — js/ar.js
async function showAR() {
  if (!model || !viewer) return; if (current !== '3d') showTab('3d');
  try { const m = await import('./ar.js'); await m.openAR({ viewer, name: model.name || '', url: modelUrl(true), qrSvg, dialog, closeDialog, toast, copyText, esc }); }
  catch (e) { toast('Примерка не открылась: ' + e.message); }
}
function shareDialog(src) {
  let client = true;
  const name = src ? src.name : model.name;
  const link = cl => src ? `${BASE}?s=${src.code}${cl ? '' : '&f=1'}` : modelUrl(cl);
  const named = cl => prettyLink(link(cl) + linkName(name));   // с названием и миниатюрой, если включено (sharecard.js)
  // Обложка: чёрный фон, изделие, номер договора и название
  const cid = src ? src.id : model.supaId, code = src ? src.code : model.supaShare || params.get('s') || '', edit = !!(me && cid && (src || REV.edit));
  const C = { no: (src ? src.ord : model.order) || '', shot: null, dark: false }, gone = () => !document.querySelector('#shCard');
  const cover = (qr, w) => { const q = qr ? qrOf(link(client)) : null; return drawCard({ shot: C.shot, dark: C.dark, name, no: C.no, w, qr: q && { n: q.getModuleCount(), dark: (a, b) => q.isDark(a, b) } }); };
  const paint = async () => { const c = await cover(true, 1200), h = document.querySelector('#shCard'); if (h) { c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Обложка: ${C.no ? C.no + ', ' : ''}${name}`); h.replaceChildren(c); } if (edit && SHARE_HOST) makeCard(cid, await cover(false, 800), C.no + '|' + name + '|' + !!C.shot, api); };
  const coverBlob = async () => new Promise(async r => (await cover(true, 1600)).toBlob(r, 'image/png'));
  const pinfo = () => src ? { name: src.name, order: C.no, shot: null } : undefined;
  const draw = box => {
    const url = link(client);
    box.querySelector('.qrwrap').innerHTML = qrSvg(url);
    box.querySelector('#shLink').value = named(client);
    box.querySelector('#shHint').textContent = client
      ? 'Клиент увидит только 3D-модель: вращать, приближать, разносить детали. Без чертежей, присадки и бирок.'
      : 'Полная ссылка для цеха: детали, чертежи, присадка, спецификация, чек-лист и бирки.';
    box.querySelectorAll('.sw button').forEach(b => b.classList.toggle('on', (b.dataset.k === 'c') === client));
  };
  dialog(`<h2>Поделиться</h2><div class="muted">${esc(name)}</div>
    ${(CLIENT && !src) ? '' : '<div class="sw"><button data-k="c" class="on">Для клиента</button><button data-k="f">Для цеха</button></div>'}
    <div id="shCard"></div>${edit ? '<label class="shno">Номер договора <input id="shNo" maxlength="60" autocomplete="off"></label>' : ''}
    <div class="qrwrap"></div>
    <div class="linkrow"><input id="shLink" readonly><button class="btn primary" id="shCopy">${ICON.copy}<span>Копировать</span></button></div>
    <div class="sharebtns">
      <button class="btn big" id="shCov">${ICON.down}<span>Скачать обложку</span></button>
      <button class="btn big" id="shPng">${ICON.down}<span>Скачать QR</span></button>
      <button class="btn grad big" id="shSend">${ICON.share}<span>Отправить</span></button>
    </div>
    <div class="shtm" id="shTm" hidden></div>
    <p class="hint" id="shHint"></p>`, box => {
    draw(box);
    const noIn = box.querySelector('#shNo'); let noT = 0, noWas = C.no; if (noIn) noIn.value = C.no;
    (async () => {
      const inf = api && code ? await api.shareCard(code).catch(() => null) : null;
      if (src) { C.shot = await loadPic(await api.oneThumb(cid).catch(() => '')); } else if (viewer) { C.shot = cardShot(viewer, 1400); C.dark = true; }
      if (gone()) return; if (inf && typeof inf.no === 'string' && C.no === noWas) { C.no = noWas = inf.no; if (noIn) noIn.value = C.no; } paint();
    })();
    if (noIn) {
      noIn.oninput = () => { C.no = noIn.value.trim(); clearTimeout(noT); noT = setTimeout(paint, 350); };
      noIn.onchange = async () => { if (C.no === noWas) return; try { await api.setCardNo(cid, C.no); noWas = C.no; if (!C.no) { const i = await api.shareCard(code); C.no = noWas = (i && i.no) || ''; noIn.value = C.no; } paint(); toast('✓ Номер договора сохранён'); } catch (e) { toast('Не сохранилось: ' + e.message); } };
    }
    box.querySelector('#shCov').onclick = async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(await coverBlob()); a.download = fileName(name) + ' — обложка.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('✓ Обложка сохранена'); };
    shareTimer(box.querySelector('#shTm'), src ? { id: src.id, code: src.code } : { id: model.supaId, code: model.supaShare });
    box.querySelectorAll('.sw button').forEach(b => { b.onclick = () => { client = b.dataset.k === 'c'; draw(box); }; });
    box.querySelector('#shLink').onclick = e => e.target.select();
    box.querySelector('#shCopy').onclick = async () => { toast(await copyText(named(client)) ? '✓ Ссылка скопирована' : 'Не удалось скопировать'); };
    box.querySelector('#shPng').onclick = async () => {
      // #16: чистый QR без 3D-картинки — только название, код и ссылка.
      const base = pinfo(client) || { name: model.name, order: C.no };
      const blob = await sharePng(link(client), { name: base.name, order: base.order, shot: null });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName(name) + ' — QR.png';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('✓ Картинка с QR сохранена');
    };
    box.querySelector('#shSend').onclick = async () => {
      const url = named(client), text = (C.no ? C.no + ' · ' : '') + name + ' — 3D-модель';
      if (navigator.share) {
        try {
          const blob = await coverBlob(), file = new File([blob], fileName(name) + '.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ title: text, text: text + '\n' + url, files: [file] });
          else await navigator.share({ title: text, text, url });
        } catch { /* отменили */ }
      } else { await copyText(text + '\n' + url); toast('✓ Текст со ссылкой скопирован — вставьте в мессенджер'); }
    };
  });
}

// Действия на карточке модели в списке (поделиться / удалить). true — если обработал.
// after(ch) — что изменилось: { id, set: {поля} | del: true, redraw }. Список правится на месте, без новой загрузки.
const patchModels = (list, ch) => {
  const i = list.findIndex(m => m.id === ch.id); if (i < 0) return null;
  const m = list[i]; if (ch.del) list.splice(i, 1); else Object.assign(m, ch.set);
  return m;
};
async function modelCardAction(e, after) {
  const btn = e.target.closest('button[data-act]'); if (!btn) return false;
  const act = btn.dataset.act;
  if (act !== 'share' && act !== 'del' && act !== 'b3d' && act !== 'pub' && act !== 'bfile') return false;
  const card = btn.closest('.mcard'); if (!card) return false;
  const { id, code, name, ord } = card.dataset;
  if (act === 'b3d') { toB3d(id, name); return true; }
  if (act === 'bfile') { bfileDialog(id, async () => { const r = await api.bfileInfo(id).catch(() => null); if (r && after) after({ id, set: { bfile_name: r.bfile_name, bfile_size: r.bfile_size }, redraw: true }); }); return true; }
  if (act === 'pub') {   // показать/убрать модель в ленте «Работы пользователей» на главной
    const on = card.dataset.pub !== '1';
    if (on && !confirm(`Показать «${name}» всем в ленте «Работы пользователей» на главной? Любой посетитель сможет открыть модель (как по ссылке для клиента). Убрать можно в любой момент.`)) return true;
    btn.disabled = true;
    try { await api.setPublished(id, on); card.dataset.pub = on ? '1' : ''; btn.classList.toggle('on', on); btn.querySelector('span').textContent = on ? 'В ленте ✓' : 'В ленту'; toast(on ? '✓ Модель в ленте на главной' : 'Модель убрана из ленты'); if (after) after({ id, set: { published: on } }); }
    catch (x) { toast('Ошибка: ' + (x.message || x)); }
    btn.disabled = false; return true;
  }
  if (act === 'share') { if (!code) { toast('У модели пока нет ссылки — откройте её один раз'); return true; } shareDialog({ name, ord, code }); return true; }
  if (!confirm(`Удалить модель «${name}»? Отменить нельзя.`)) return true;
  btn.disabled = true;
  try { await api.deleteModel(id); toast('✓ Модель удалена'); if (after) after({ id, del: true, redraw: true }); }
  catch (x) { toast('Ошибка: ' + (x.message || x)); btn.disabled = false; }
  return true;
}

// Вес файла: 1 234 567 → «1,2 МБ».
const fmtBytes = n => { n = Number(n) || 0; return n < 1024 ? n + ' Б' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0).replace('.', ',') + ' КБ' : (n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace('.', ',') + ' МБ'; };
// Маленькая столбчатая диаграмма (SVG). vals — числа; labels — подписи (каждая every-я под осью); tip(v, label, i) — подсказка.
function miniBars(vals, { labels = [], color = 'var(--neon)', h = 64, every = 7, tip = (v, l) => l + ': ' + v } = {}) {
  const n = vals.length || 1, W = n * 10, max = Math.max(...vals, 0) || 1;
  const bars = vals.map((v, i) => { const bh = v > 0 ? Math.max(2, v / max * (h - 2)) : 0;
    return `<g><rect x="${i * 10}" y="0" width="10" height="${h}" fill="transparent"/><rect x="${i * 10 + 1.5}" y="${(h - bh).toFixed(1)}" width="7" height="${bh.toFixed(1)}" fill="${color}"/><title>${esc(tip(v, labels[i] || '', i))}</title></g>`; }).join('');
  const ax = labels.map((l, i) => (n - 1 - i) % every === 0 ? `<span style="left:${((i + .5) / n * 100).toFixed(2)}%">${esc(l)}</span>` : '').join('');
  return `<div class="minibars"><svg viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" style="height:${h}px">${bars}</svg><div class="mbax">${ax}</div></div>`;
}
function saveUrl(url, name) { const a = document.createElement('a'); a.href = url; if (name) a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }

// Файл Базиса (.b3d) у модели: владелец прикладывает/заменяет/удаляет, владелец и админ скачивают.
// Скачать могут ещё только те, кому прислали ссылку «Для конструктора» (кнопка в 3D, см. setupBfile).
// По ссылке для клиента и в ленте «Работы пользователей» кнопки нет.
async function bfileDialog(id, after) {
  let row = null;
  try { row = await api.bfileInfo(id); } catch (x) { toast('Ошибка: ' + esc(x.message || x)); return; }
  if (!row) { toast('Файлы Базиса ещё не включены на сервере'); return; }
  const own = me && row.owner === me.id;
  dialog(`<h2>Файл Базиса</h2><p class="muted">${esc(row.name || '')}</p>
    ${row.bfile_name ? `<p class="bfrow">📄 <b>${esc(row.bfile_name)}</b> <span class="muted">· ${fmtBytes(row.bfile_size)}</span></p>
      <div class="sharebtns"><button class="btn grad big" data-a="get">${ICON.down}<span>Скачать .b3d</span></button></div>`
      : `<p class="muted">${own ? 'Файл Базиса к этой модели ещё не приложен. Скрипт KONTUR 4.21 и новее прикладывает его сам, когда вы выгружаете сохранённую модель из Базиса.' : 'Владелец ещё не приложил файл Базиса к этой модели.'}</p>`}
    ${own ? `<form class="form" id="bfForm"><label>${row.bfile_name ? 'Заменить файл' : 'Приложить файл модели из Базиса'} (.b3d, до 50 МБ)<input type="file" name="f" accept=".b3d" required></label>
      <div class="err"></div><div class="sharebtns"><button class="btn${row.bfile_name ? '' : ' grad'} big" type="submit"><span>${row.bfile_name ? 'Заменить' : 'Приложить'}</span></button>
      ${row.bfile_name ? '<button class="btn ghost big" type="button" data-a="del">Удалить файл</button>' : ''}</div></form>
      <p class="muted">Скачать файл сможете вы и тот, кому вы отправите ссылку <b>«Для конструктора»</b>. По ссылке для клиента и в ленте «Работы пользователей» скачать нельзя.</p>` : ''}`, box => {
    const get = box.querySelector('[data-a=get]');
    if (get) get.onclick = async () => { get.disabled = true; try { saveUrl(await api.bfileUrl(row), row.bfile_name); } catch (x) { toast('Ошибка: ' + esc(x.message || x)); } get.disabled = false; };
    const form = box.querySelector('#bfForm'); if (!form) return;
    const err = form.querySelector('.err');
    form.onsubmit = async e => {
      e.preventDefault(); const f = form.f.files[0]; if (!f) return;
      const btn = form.querySelector('[type=submit]'); btn.disabled = true; err.textContent = ''; btn.querySelector('span').textContent = 'Загружаю…';
      try { await api.uploadBfile(row, f); closeDialog(); toast('✓ Файл Базиса приложен'); if (after) after(); }
      catch (x) { err.textContent = x.message || String(x); btn.disabled = false; btn.querySelector('span').textContent = row.bfile_name ? 'Заменить' : 'Приложить'; }
    };
    const del = box.querySelector('[data-a=del]');
    if (del) del.onclick = async () => {
      if (!confirm(`Удалить файл «${row.bfile_name}»? Модель на сайте останется.`)) return;
      del.disabled = true;
      try { await api.removeBfile(row); closeDialog(); toast('Файл Базиса удалён'); if (after) after(); } catch (x) { err.textContent = x.message || String(x); del.disabled = false; }
    };
  });
}
// Кнопка «Базис» в 3D: своя модель (или админ) — окно файла; ссылка «Для конструктора» — скачать, если файл приложен.
async function setupBfile(opts) {
  const b = $('#bfBtn'); if (!b) return;
  b.hidden = true; b.onclick = null;
  if (CLIENT) return;
  if (opts.supaId && me) {
    let row = null; try { row = await api.bfileInfo(opts.supaId); } catch { /* */ }
    if (!row || !(row.owner === me.id || me.role === 'admin')) return;
    if (!row.bfile_name && row.owner !== me.id) return;
    b.hidden = false; b.classList.toggle('on', !!row.bfile_name);
    b.title = row.bfile_name ? 'Файл Базиса: ' + row.bfile_name + ' (' + fmtBytes(row.bfile_size) + ')' : 'Приложить файл Базиса (.b3d) к модели';
    b.onclick = () => bfileDialog(opts.supaId, () => setupBfile(opts));
  } else if (opts.share) {
    let f = null; try { f = await api.bfileByShare(opts.share, 'info'); } catch { return; }
    if (!f) return;
    b.hidden = false; b.classList.add('on'); b.title = 'Скачать файл Базиса: ' + f.name + ' (' + fmtBytes(f.size) + ')';
    b.onclick = async () => {
      b.disabled = true;
      try { const r = await api.bfileByShare(opts.share, 'url'); if (r && r.url) saveUrl(r.url, r.name); else toast('Файл не найден'); }
      catch (x) { toast(esc(x.message || x)); }
      b.disabled = false;
    };
  }
}

// «Скачать b3d» (модели из PRO100 и SketchUp): файл .b3d создаёт сам Базис скриптом KONTUR (с 4.9).
// Сайт кладёт в буфер обмена «PROFI3D:b3d:<id>»; KONTUR, запущенный в новой модели Базиса, видит это,
// скачивает модель из аккаунта, строит её и сохраняет готовый .b3d в «Документы → KONTUR».
async function toB3d(id, name) {
  const tag = 'PROFI3D:b3d:' + id + ':' + Date.now();   // время — чтобы скрипт не брал старый выбор
  const ok = await copyText(tag);
  dialog(`<h2>Скачать b3d</h2><p class="muted">${esc(name || '')}</p>
    <p>${ok ? '✓ Модель выбрана для Базиса (скопирована в буфер обмена).' : (/^skp-/.test(String(model && model.id || '')) ? 'Не удалось записать в буфер обмена — скопируйте ссылку на модель и попробуйте ещё раз.' : 'Не удалось записать в буфер обмена — в Базисе KONTUR покажет список ваших моделей PRO100.')}</p>
    <ol class="steps"><li>Откройте Базис-Мебельщик и создайте <b>новую модель</b> («Файл → Создать → Модель»).</li>
      <li>Запустите скрипт <b>KONTUR</b> из меню «Скрипты» — тот же, которым выгружаете модели на сайт. В списке будет выделена «${esc(name || '')}» — нажмите «Построить».</li>
      <li>Выберите материалы и нажмите «Построить и сохранить .b3d». Готовый файл <b>.b3d</b> появится в папке «Документы → KONTUR» — папка откроется сама.</li></ol>
    <p class="muted">Скачивать для этого ничего не нужно. Нужен скрипт KONTUR версии 4.9 или новее: старый скрипт сам предложит обновиться. Ещё нет скрипта — скачайте его:</p>
    <div class="sharebtns"><a class="btn big" href="script/KONTUR_Выгрузка.js" download="KONTUR_Выгрузка.js">${ICON.down}<span>Скрипт KONTUR</span></a>
      <button class="btn grad big" data-ok>Понятно</button></div>`, box => { box.querySelector('[data-ok]').onclick = closeDialog; });
}

// Сайт обновился, а вкладка открыта давно — предлагаем перезагрузить (иначе работает старый код).
const SITE_VER = (import.meta.url.match(/[?&]v=(\d+)/) || [])[1] || '';
let verAsked = 0;
async function checkSiteVer() {
  if (!SITE_VER || Date.now() - verAsked < 10 * 60000) return;
  let v = '';
  try { v = ((await (await fetch('index.html?t=' + Date.now(), { cache: 'no-store' })).text()).match(/app\.js\?v=(\d+)/) || [])[1] || ''; } catch {}
  if (!v || v === SITE_VER) return;
  verAsked = Date.now();
  toast('Сайт обновился — <u id="verReload">обновить страницу</u>', 15000);
  const a = document.getElementById('verReload'); if (a) a.onclick = e => { e.preventDefault(); location.reload(); };
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkSiteVer(); });
setInterval(checkSiteVer, 30 * 60000);

// Технические работы: окно «На сервере ведутся технические работы…» у всех, кто сейчас на сайте.
// Включает админ: «Управление → Сообщения» (site_settings, ключ 'maint') — или по-старому флаг в status.json
// (python tools/maint.py on|off). Проверяем при открытии, каждые 30 с и при возврате на вкладку.
// Когда работы закончились — предлагаем обновить страницу (сайт мог обновиться).
const MAINT_TEXT = 'На сервере ведутся технические работы.\nПриносим свои извинения за предоставленные неудобства.';
let maintHidden = 0, maintWas = false;
// Окно поверх сайта (своё, не общий диалог — чтобы не закрывать открытое у пользователя окно).
function popWin(id, cls, html, onClose) {
  let el = document.getElementById(id);
  if (!el) { el = document.createElement('div'); el.id = id; el.className = 'kpop'; document.body.appendChild(el); }
  el.innerHTML = `<div class="kpop-card ${cls}" role="alertdialog" aria-modal="true">${html}</div>`;
  el.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => { el.remove(); if (onClose) onClose(); }; });
  return el;
}
function showMaint(text, preview) {
  return popWin('maintPop', 'maint', `<div class="kpop-ic">⚙</div>
    <div class="kpop-tx">${esc(text || MAINT_TEXT).split(/\n|\|/).join('<br>')}</div>
    <button class="btn grad" data-close>${preview ? 'Закрыть предпросмотр' : 'Понятно'}</button>`,
    () => { if (!preview) maintHidden = Date.now() + 10 * 60000; });
}
async function checkMaint() {
  const [st, set] = await Promise.all([
    fetch('status.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.json()).catch(() => null),
    api.getSetting('maint').catch(() => null)]);
  const on = !!(set && set.on) || !!(st && st.maint);
  const text = (set && set.on && set.text) || (st && st.maint && st.text) || '';
  const el = document.getElementById('maintPop');
  if (!on) {
    if (el) el.remove();
    if (maintWas) { maintWas = false; maintHidden = 0; verAsked = 0; checkSiteVer(); }
    return;
  }
  maintWas = true;
  if (Date.now() < maintHidden) return;
  if (!el || el.dataset.t !== text) showMaint(text).dataset.t = text;
}
// Сообщения администраторов всем пользователям (таблица broadcasts, schema10.sql) — окно в красной рамке,
// при включённом неоне — с красной неоновой подсветкой. Каждое показывается один раз (номер прочитанного — в браузере).
// Новому посетителю — только сообщения за последние 7 дней. Клиенту по ссылке «только 3D» не показываем.
const isClientLink = () => !!(params.get('s') && params.get('f') !== '1');
function msgHTML(m, preview) {
  const when = m.created_at ? new Date(m.created_at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '';
  return `<div class="kmsg-h"><span class="kmsg-ic">!</span><b>Сообщение от администрации</b>${when ? `<small>${esc(when)}</small>` : ''}</div>
    ${m.title ? `<h3>${esc(m.title)}</h3>` : ''}<div class="kmsg-b">${esc(m.body || '')}</div>
    ${m.only_to ? '<p class="kmsg-n">Это проверка — сообщение видите только вы.</p>' : ''}
    <button class="btn grad" data-close>${preview ? 'Закрыть предпросмотр' : 'Понятно'}</button>`;
}
let msgBusy = false;
async function checkMsgs() {
  if (msgBusy || isClientLink() || document.getElementById('msgPop')) return;
  msgBusy = true;
  try {
    const seen = +LS.get('kontur-msg-seen') || 0;
    const list = await api.newBroadcasts(seen, me && me.id, seen ? '' : new Date(Date.now() - 7 * 864e5).toISOString());
    if (!list.length) { if (!seen) LS.set('kontur-msg-seen', '0'); return; }
    const show = i => {
      const m = list[i]; if (!m) return;
      popWin('msgPop', 'kmsg', msgHTML(m), () => { LS.set('kontur-msg-seen', String(m.id)); show(i + 1); });
    };
    show(0);
  } catch { /* таблицы ещё нет или нет связи — попробуем позже */ } finally { msgBusy = false; }
}
// Сообщения агента, который проверяет модели на сервере (js/agent.js).
function checkAgent() { if (me && !params.get('s') && !params.get('skp') && !params.get('agent') && !params.get('fixanim')) import('./agent.js').then(A => A.checkNotice({ api, me, esc, popWin })).catch(() => {}); }
function siteNews() { if (!document.hidden) { checkMaint(); checkMsgs(); checkAgent(); } }
setInterval(siteNews, 30000);
document.addEventListener('visibilitychange', siteNews);

// ------------------------------------------------------------ главная
const mcard = (w, m, i) => `<a class="mcard" style="animation-delay:${Math.min(i, 20) * 40}ms" href="?${w ? 'w=' + w + '&' : ''}m=${encodeURIComponent(m.id)}">
  <span class="mi">${ICON.cab}</span><b>${esc(m.name)}</b><span class="mo">${esc(m.order || '')}</span>
  <small>${m.parts} дет. · ${new Date(m.date).toLocaleDateString('ru-RU')}</small></a>`;
// Карточка модели из Supabase (ссылка ?id=<uuid>).
// Откуда модель (видят только админы): из PRO100 — импорт сайта (slug «pro100-…»), остальное — скрипт Базиса.
const isP100 = m => /^pro100-/.test(m.slug || '');
const srcTag = m => me && me.role === 'admin' ? (isP100(m) ? '<span class="srctag p100" title="Загружено из PRO100">PRO100</span>' : /^skp-/.test(m.slug || '') ? '<span class="srctag p100" title="Загружено из SketchUp">SketchUp</span>' :'<span class="srctag bz" title="Загружено скриптом из Базиса">Базис</span>') : '';
const srcSum = list => {
  if (!me || me.role !== 'admin' || !list.length) return '';
  const p = list.filter(isP100).length, b = list.length - p;
  return (b ? `<span class="srctag bz" title="Моделей из Базиса">Базис ${b}</span>` : '') + (p ? `<span class="srctag p100" title="Моделей из PRO100">PRO100 ${p}</span>` : '');
};
const smcard = (m, i, owner) => `<div class="mcard" style="animation-delay:${Math.min(i, 20) * 40}ms" data-id="${esc(m.id)}" data-code="${esc(m.share_code || '')}" data-name="${esc(m.name)}" data-ord="${esc(m.ord || '')}" data-pub="${m.published ? '1' : ''}">
  <a class="mcard-link" href="?id=${encodeURIComponent(m.id)}">
    <span class="mth" ${thumbAttr(m)}></span><b>${esc(m.name)}${srcTag(m)}</b><span class="mo">${esc(m.ord || '')}</span>
    <small>${owner ? '👤 ' + esc(owner) + ' · ' : ''}${m.parts ? m.parts + ' дет. · ' : ''}${m.size ? `<span title="${esc(m.sizeTip || '')}">📦 ${fmtBytes(m.size)}</span> · ` : ''}${m.views ? m.views + ' просм. · ' : ''}${new Date(m.updated_at).toLocaleDateString('ru-RU')}</small>
  </a>
  <div class="mcard-acts">
    ${isP100(m) ? `<button class="mbtn mb3d" data-act="b3d" title="Скачать b3d: Базис построит эту модель скриптом KONTUR и сохранит файлом .b3d">${ICON.down}<span>Скачать b3d</span></button>` : ''}
    ${m.bfile_name !== undefined && (m.bfile_name || !m.owner || (me && m.owner === me.id)) ? `<button class="mbtn bfb${m.bfile_name ? ' on' : ''}" data-act="bfile" title="${m.bfile_name ? 'Файл Базиса: ' + esc(m.bfile_name) + ' · ' + fmtBytes(m.bfile_size) : 'Приложить файл Базиса (.b3d)'}">${ICON.down}<span>${m.bfile_name ? 'Базис ✓' : 'Базис'}</span></button>` : ''}
    ${m.published !== undefined ? `<button class="mbtn pub${m.published ? ' on' : ''}" data-act="pub" title="Показывать модель всем в ленте «Работы пользователей» на главной">${ICON.feed}<span>${m.published ? 'В ленте ✓' : 'В ленту'}</span></button>` : ''}
    ${m.id ? `<a class="mbtn" href="?id=${encodeURIComponent(m.id)}&cover=1" title="Выбрать вид на обложку для лент «Работы» и «Работы пользователей»">${ICON.cover}<span>Обложка</span></a>` : ''}
    <button class="mbtn share" data-act="share" title="Ссылка и QR для клиента или цеха">${ICON.share}<span>Поделиться</span></button>
    <button class="mbtn del" data-act="del" title="Удалить модель">${ICON.trash}<span>Удалить</span></button>
  </div>
</div>`;

// ---------------------------------------------------------------- «Сотрудничество» внизу главной (текст и контакты меняют админы, schema7.sql)
const COOP_DEF = { title: 'Сотрудничество', text: 'Хотите работать с нами, разместить свои программы или заказать доработку? Напишите — ответим.', button: 'Обратиться', name: '', email: '', phone: '' };
let coopVal = null;
const COOP_HTML = `<div class="coop glass" id="coopBox"><div><b id="coopT">${COOP_DEF.title}</b><span id="coopX">${COOP_DEF.text}</span></div><button class="btn grad big" id="coopBtn">${COOP_DEF.button}</button></div>`;
async function coopInit() {
  const box = $('#coopBox'); if (!box) return;
  $('#coopBtn').onclick = () => coopDialog();
  try { coopVal = { ...COOP_DEF, ...(await api.getSetting('coop') || {}) }; } catch { coopVal = { ...COOP_DEF }; }
  $('#coopT').textContent = coopVal.title || COOP_DEF.title;
  $('#coopX').textContent = coopVal.text || '';
  $('#coopBtn').textContent = coopVal.button || COOP_DEF.button;
}
function coopDialog() {
  const v = coopVal || COOP_DEF, admin = me && me.role === 'admin';
  const tel = String(v.phone || '').replace(/[^\d+]/g, '');
  const row = (k, val, href) => val ? `<div class="crow"><span>${k}</span>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(val)}</a>` : `<b>${esc(val)}</b>`}</div>` : '';
  const none = !v.name && !v.email && !v.phone;
  dialog(`<h2>${esc(v.title || COOP_DEF.title)}</h2><p>${esc(v.text || '').replace(/\n/g, '<br>')}</p>
    <div class="coopcard">${row('Контакт', v.name)}${row('Почта', v.email, v.email ? 'mailto:' + v.email : '')}${row('Телефон', v.phone, tel ? 'tel:' + tel : '')}
      ${tel ? row('WhatsApp', 'Написать в WhatsApp', 'https://wa.me/' + tel.replace(/^\+/, '')) : ''}
      ${none ? `<p class="muted">${admin ? 'Контакты ещё не заполнены — нажмите «Изменить».' : 'Контакты скоро появятся.'}</p>` : ''}</div>
    ${v.email ? `<p><a class="btn grad big" href="mailto:${esc(v.email)}?subject=${encodeURIComponent('KONTUR: сотрудничество')}">${ICON.share}<span>Написать письмо</span></a></p>` : ''}
    ${admin ? '<p><button class="btn ghost" id="coopEd">✎ Изменить (видят только админы)</button></p>' : ''}`, box => {
    const ed = box.querySelector('#coopEd'); if (ed) ed.onclick = () => coopEdit();
  });
}
function coopEdit() {
  const v = coopVal || COOP_DEF;
  dialog(`<h2>Сотрудничество — изменить</h2><form class="form" id="coForm">
    <label>Заголовок<input name="title" value="${esc(v.title || '')}" maxlength="80"></label>
    <label>Текст<textarea name="text" rows="4" maxlength="1000">${esc(v.text || '')}</textarea></label>
    <label>Надпись на кнопке<input name="button" value="${esc(v.button || '')}" maxlength="40"></label>
    <div class="frow2"><label>Имя<input name="name" value="${esc(v.name || '')}" maxlength="80"></label><label>Почта<input name="email" type="email" value="${esc(v.email || '')}" maxlength="120"></label></div>
    <label>Телефон / WhatsApp <span class="muted">(по желанию)</span><input name="phone" value="${esc(v.phone || '')}" maxlength="40"></label>
    <div class="err"></div><button class="btn grad big" type="submit"><span class="btxt">Сохранить</span></button></form>`, box => {
    const f = box.querySelector('#coForm'), err = f.querySelector('.err');
    f.onsubmit = async e => {
      e.preventDefault(); const btn = f.querySelector('[type=submit]'); btn.disabled = true; err.textContent = '';
      const nv = Object.fromEntries(['title', 'text', 'button', 'name', 'email', 'phone'].map(k => [k, f[k].value.trim()]));
      try { await api.setSetting('coop', nv); coopVal = { ...COOP_DEF, ...nv }; closeDialog(); toast('✓ Сохранено'); coopInit(); }
      catch (x) { err.textContent = dbErr(x) || String(x.message || x); btn.disabled = false; }
    };
  });
}

// ---------------------------------------------------------------- «Скачать программы»: добавляют админы, скачивают все (schema7.sql)
const fmtSize = n => !n ? '' : n > 1048576 ? (n / 1048576).toFixed(1).replace('.0', '') + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ';
// Приложение для Android (исходник — «Desktop\\Клод\\Проекты\\KONTUR Android», файл кладёт его build.py).
const ANDROID_CARD = `<div class="scard"><div class="sch"><b>KONTUR для Android</b><span class="muted">v1.0.7</span><span class="sp"></span></div>
  <p>Приложение для телефона: «Мои работы», 3D, смета и детали в мобильном виде; загрузка файлов моделей прямо с телефона (.json KONTUR, .dae, .obj, .glb), «Открыть с помощью» из Telegram и WhatsApp, сохранение PDF в «Загрузки». После скачивания откройте файл и разрешите установку из этого источника.</p>
  <div class="sacts"><a class="btn sm grad" href="script/android/KONTUR.apk" download="KONTUR.apk">${ICON.down}<span>Скачать .apk</span></a><span class="sp"></span></div></div>`;
// Новогоднее оформление: кнопка на главной и выключатель в «Оформлении» — одна настройка (bqr-ny); вне сезона кнопки нет
const nyBtn = () => NY.nySeason() ? `<button type="button" class="sw nybtn${NY.nyOn() ? ' on' : ''}" aria-pressed="${NY.nyOn()}" title="Снежинки на страницах"><span>❄ Новогоднее оформление</span><i></i></button>` : '';
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.nybtn')) { NY.setNy(!NY.nyOn()); syncStylePop(); } });
async function programsPage() {
  $('#home').hidden = false;
  const admin = me && me.role === 'admin';
  $('#home').innerHTML = `<div class="doc"><div class="loading" style="position:static;padding:80px">${DOTS}</div></div>`;
  let list = [], fail = '';
  try { list = await api.listPrograms(); } catch (x) { fail = dbErr(x) || String(x.message || x); }
  if (fail) { $('#home').innerHTML = `<div class="doc"><h1>Скачать программы</h1><p class="muted">${admin ? 'Раздел ещё не включён на сервере: нужно выполнить backend/schema7.sql в Supabase → SQL Editor.' : 'Раздел скоро откроется.'}</p><p><a href="./">← На главную</a></p></div>`; return; }
  const card = x => `<div class="scard" data-id="${x.id}">
      <div class="sch"><b>${esc(x.title)}</b>${x.version ? `<span class="muted">v${esc(x.version)}</span>` : ''}<span class="sp"></span>
        ${admin ? `<span class="srctag ${x.visible ? 'p100' : 'bz'}">${x.visible ? 'видна всем' : 'скрыта'}</span>` : ''}</div>
      <p>${esc(x.descr || '').replace(/\n/g, '<br>')}</p>
      <div class="sacts">${x.file_path ? `<button class="btn sm grad" data-dl="${x.id}">${ICON.down}<span>Скачать${x.file_size ? ' · ' + fmtSize(x.file_size) : ''}</span></button>` : ''}
        ${safeUrl(x.url) ? `<a class="btn sm ${x.file_path ? 'ghost' : 'grad'}" href="${esc(safeUrl(x.url))}" data-dlk="p${x.id}" target="_blank" rel="noopener">${ICON.down}<span>${x.file_path ? 'Другая ссылка' : 'Скачать'}</span></a>` : ''}<span class="sp"></span>
        ${admin ? `<button class="btn sm ghost" data-ed="${x.id}">Изменить</button><button class="btn sm ghost" data-rm="${x.id}">Удалить</button>` : ''}</div></div>`;
  $('#home').innerHTML = `<div class="doc"><div class="homehead"><div><small>${admin ? 'Добавляют и меняют только администраторы' : 'KONTUR'}</small><h1>Скачать программы</h1></div><span class="sp"></span>
      ${admin ? `<button class="btn grad sm" id="prAdd">＋ <span>Добавить программу</span></button>` : ''}</div>
    <div class="slist">${ANDROID_CARD}${list.map(card).join('')}</div></div>`;
  seenNow('programs');
  if (admin) $('#prAdd').onclick = () => programEdit({ visible: true });
  $('#home').querySelector('.slist').onclick = async e => {
    const t = e.target.closest('[data-dl],[data-ed],[data-rm]'); if (!t) return;
    const byId = id => list.find(x => x.id === +id);
    try {
      if (t.dataset.dl) { location.href = await api.programFileUrl(byId(t.dataset.dl)); serviceUsed('dl-p' + t.dataset.dl, api.rpcRaw); }
      if (t.dataset.ed) programEdit(byId(t.dataset.ed));
      if (t.dataset.rm && confirm('Удалить «' + byId(t.dataset.rm).title + '» вместе с файлом?')) { await api.deleteProgram(byId(t.dataset.rm)); toast('✓ Удалено'); programsPage(); }
    } catch (x) { toast('Ошибка: ' + (dbErr(x) || x.message || x)); }
  };
}
function programEdit(x) {
  dialog(`<h2>${x.id ? 'Изменить программу' : 'Новая программа'}</h2><form class="form" id="prForm">
    <label>Название<input name="title" value="${esc(x.title || '')}" maxlength="120" required></label>
    <label>Описание<textarea name="descr" rows="5" maxlength="4000">${esc(x.descr || '')}</textarea></label>
    <label>Версия<input name="version" value="${esc(x.version || '')}" maxlength="30"></label>
    <label>Файл <span class="muted">(до 50 МБ${x.file_name ? '; сейчас: ' + esc(x.file_name) : ''})</span><input name="file" type="file"></label>
    <label>Или ссылка на скачивание <span class="muted">(для больших файлов: Яндекс Диск, Google Drive…)</span><input name="url" value="${esc(x.url || '')}" maxlength="400" placeholder="https://…"></label>
    <label class="chk"><input name="visible" type="checkbox"${x.visible ? ' checked' : ''}> Показывать пользователям</label>
    <div class="err"></div><button class="btn grad big" type="submit"><span class="btxt">Сохранить</span></button></form>`, box => {
    const f = box.querySelector('#prForm'), err = f.querySelector('.err');
    f.onsubmit = async e => {
      e.preventDefault(); err.textContent = '';
      const file = f.file.files[0], url = f.url.value.trim();
      if (file && file.size > 50 * 1024 * 1024) { err.textContent = 'Файл больше 50 МБ — загрузите его на Яндекс Диск или Google Drive и вставьте ссылку.'; return; }
      if (url && !/^https?:\/\//i.test(url)) { err.textContent = 'Ссылка должна начинаться с https://'; return; }
      if (!file && !x.file_path && !url) { err.textContent = 'Выберите файл или вставьте ссылку'; return; }
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try {
        await api.saveProgram({ id: x.id, title: f.title.value.trim(), descr: f.descr.value.trim() || null, version: f.version.value.trim() || null,
          url: url || null, visible: f.visible.checked, file_path: x.file_path || null, file_name: x.file_name || null, file_size: x.file_size || null }, file,
          () => { f.querySelector('.btxt').textContent = 'Загружаю файл…'; });
        closeDialog(); toast('✓ Сохранено'); programsPage();
      } catch (x2) { err.textContent = dbErr(x2) || String(x2.message || x2); btn.disabled = false; f.querySelector('.btxt').textContent = 'Сохранить'; }
    };
  });
}

// ---------------------------------------------------------------- лента «Работы пользователей» справа на главной (schema-feed.sql)
// Только модели, которые владельцы сами отметили «В ленту». Карточка открывает модель по ссылке клиента (?s=).
const withFeed = html => `<div class="homegrid"><div class="homemain">${html}</div>
  <aside class="feed glass" id="feed"><div class="feedh">${ICON.feed}<div><b>Работы пользователей</b><small>Модели, которые авторы открыли для всех</small></div></div>
  <div class="feedl" id="feedL"><div class="feedmore">${DOTS}</div></div></aside></div>`;
async function feedInit() {
  const box = $('#feed'), list = $('#feedL'); if (!box) return;
  let last = null, busy = false, done = false;
  const card = (w, i) => `<a class="wbc fcard" style="animation-delay:${Math.min(i, 10) * 50}ms" href="?s=${encodeURIComponent(w.code)}" title="${esc(w.name)}">
      <span class="wbp">${w.thumb ? `<img src="${esc(w.thumb)}" alt="" loading="lazy">` : ICON.cab}</span>
      <b>${esc(w.name)}</b><small>👤 ${esc(w.author || '—')}${w.parts ? ' · ' + w.parts + ' дет.' : ''}</small></a>`;
  const more = async () => {
    if (busy || done) return; busy = true;
    let rows;
    try { rows = await api.publicWorks(12, last); }
    catch {
      busy = false; if (last) return;
      if (me && me.role === 'admin') list.innerHTML = '<p class="feedmsg">Лента ещё не включена на сервере: выполните backend/schema-feed.sql в Supabase → SQL Editor (видно только админам).</p>';
      else { box.remove(); document.querySelector('.homegrid')?.classList.add('nofeed'); }
      return;
    }
    list.querySelector('.feedmore')?.remove();
    if (!last && !rows.length) list.innerHTML = `<p class="feedmsg">Пока здесь пусто.${me ? ' Откройте свою модель для всех: «Мои работы» → «В ленту».' : ''}</p>`;
    const n = list.querySelectorAll('.fcard').length;
    list.insertAdjacentHTML('beforeend', rows.map((w, i) => card(w, n + i)).join(''));
    if (rows.length) last = rows[rows.length - 1].at;
    if (rows.length < 12) done = true; else list.insertAdjacentHTML('beforeend', `<div class="feedmore">${DOTS}</div>`);
    busy = false;
    if (!done && list.scrollHeight <= list.clientHeight + 40) more();   // лента короче окна — догружаем сразу
  };
  list.onscroll = () => { if (list.scrollTop + list.clientHeight > list.scrollHeight - 300) more(); };
  more();
}

// «Полезное»: инструменты, которым модель не нужна
const LDSP_IC = '<svg viewBox="0 0 24 24"><path d="M3 5h18v14H3zM3 12h11M14 5v14M8 12v7M14 9.5h7"/></svg>';
const VIT_IC = '<svg viewBox="0 0 24 24"><path d="M5 3h14v18H5zM12 3v18M7.5 9l2-2M14.5 9l2-2M10 13v2M14 13v2"/></svg>', HINGE_IC = '<svg viewBox="0 0 24 24"><path d="M5 3h6v18H5zM11 7h5a3 3 0 0 1 0 6h-5M8 7v.01M8 17v.01"/></svg>', PDF_IC = '<svg viewBox="0 0 24 24"><path d="M8 3h8l4 4v10H8zM16 3v4h4M4 7v14h12"/></svg>';
const RUN_IC = '<svg viewBox="0 0 24 24"><path d="M3 4v16h18V4M6.5 6v9h11V6M6.5 12.5h11M3 17.5h6M15 17.5h6"/></svg>';
const usefulHtml = admin => {
  const tile = (id, ic, t, s, href) => `<a class="stile" href="${href}" id="${id}">${ic}<b>${t}</b><span>${s}</span></a>`;
  return `<section class="usec"><h2>Полезное</h2><div class="stiles">
      ${tile('stHinge', HINGE_IC, 'Расчёт количества петель', 'Сколько петель нужно фасаду и где сверлить чашки', './?hinge=1')}
      ${tile('stRunners', RUN_IC, 'Скрытые направляющие', 'Размеры ящика, отверстия и крепёж: Blum, Hettich, Grass, GTV и другие', './?runners=1')}
      ${tile('stLdsp', LDSP_IC, 'Калькулятор ЛДСП', 'Сколько листов, кромки и распила нужно, цена и вес', './?ldsp=1')}
      ${tile('stVitrina', VIT_IC, 'Калькулятор стоимости витрины', 'Профиль, стекло, навесы и наценка по вашим размерам и ценам', './?vitrina=1')}
      ${tile('stPdf', PDF_IC, 'Объединить PDF', 'Несколько PDF и картинок — в один файл', './?pdf=1')}
      ${tile('stCut', ICON.cut, 'Раскрой листового материала', 'Список деталей или Excel — карты раскроя, программы для ЧПУ', './?cut=1')}
      ${tile('stProg', ICON.down, 'Скачать программы', 'Программы и дополнения для работы — скачать бесплатно', './?programs=1')}
      ${tile('stScr', ICON.cube, 'Заказать скрипт', 'Опишите задачу для Базиса — ответим стоимостью и сроком', './?scripts=1')}
      ${tile('stRoom', ICON.room, 'Замеры помещения', 'План комнаты руками или из DXF Leica DISTO, проёмы, развёртки стен', './?room=1')}
      ${tile('stKromka', ICON.cab, 'Калькулятор кромки', 'Сколько метров кромки осталось в бухте и хватит ли на заказ', 'kromka.html')}
    </div></section>`;
};
// «+N» на плитке: файлы, добавленные после последнего захода в раздел; зашли — счётчик гаснет
const seenNow = k => LS.set('bqr-seen-' + k, new Date().toISOString());
function plusBadges(admin) {
  const put = (id, k, list) => {
    const t = $('#' + id), s = LS.get('bqr-seen-' + k) || '', n = (list || []).filter(x => x.visible !== false && (!s || new Date(x.updated_at || x.created_at) > new Date(s))).length;
    if (!t || !n) return; t.classList.add('plus'); t.insertAdjacentHTML('beforeend', `<i class="pbdg" title="Новых файлов: ${n}">+${n}</i>`);
  };
  api.listPrograms().then(l => put('stProg', 'programs', l)).catch(() => {});
  api.listScripts().then(l => put('stScr', 'scripts', l)).catch(() => {});
}
function landing() {
  applyStyle();
  $('#home').innerHTML = withFeed(`<div class="hero">
    ${heroLogo()}
    <h1>Мебель из Базиса<br>в <b>3D</b> — за один клик</h1>
    <p class="lead">Выгрузите модель скриптом KONTUR — и она на сайте: 3D для клиента, детали, чертежи с присадкой, бирки с QR и чек-лист для цеха.</p>
    ${nyBtn()}
    <p><a class="btn ghost big" href="script/KONTUR_Выгрузка.js" download="KONTUR_Выгрузка.js">${ICON.down}<span>Скачать скрипт для Базиса</span></a></p>
    <p class="hint"><a href="prosmotr-bazis.html">Онлайн-просмотрщик для Базис-Мебельщика: как это работает</a></p>
    <div class="loginbox glass"><h3 class="authttl" data-in="Вход в аккаунт" data-up="Новый аккаунт">Вход в аккаунт</h3>${authForm()}
      <p class="hint">Нет аккаунта? Нажмите «Регистрация». Аккаунт также создаёт скрипт KONTUR в Базисе после выгрузки.</p></div>
    <div class="appcard glass"><img src="icons/icon-192.png" alt="" width="64" height="64">
      <div><b>Приложение KONTUR для телефона</b>
        <p>Модели в 3D, чертежи, детали и сканер QR — в кармане.</p>
        <p class="acb"><a class="btn grad" href="script/android/KONTUR.apk" download="KONTUR.apk">${ICON.down}<span>Скачать для Android</span></a></p>
        <small><b>Android:</b> откройте скачанный файл и разрешите установку. <b>iPhone:</b> откройте этот сайт в Safari → «Поделиться» → «На экран „Домой“».</small></div></div>
    <div class="feats">
      <div class="feat" style="animation-delay:.2s"><span class="ic">${ICON.cube}</span><b>3D как в Базисе</b><span>Текстуры и цвета материалов, выборки на фасадах, зеркала, режим «Рентген».</span></div>
      <div class="feat" style="animation-delay:.28s"><span class="ic">${ICON.share}</span><b>Ссылка для клиента</b><span>QR-картинка и ссылка: клиент крутит модель на телефоне без лишних деталей.</span></div>
      <div class="feat" style="animation-delay:.36s"><span class="ic">${ICON.qr}</span><b>Бирки и чек-лист</b><span>QR на каждую деталь, чертёж с присадкой, сборка по сканеру.</span></div>
    </div>${usefulHtml(false)}${COOP_HTML}</div>`);
  plusBadges(false);
  bindAuth($('#home'), () => { location.href = './'; });
  mountOrbs($('#home')); coopInit(); feedInit();
  setTimeout(() => { if (!$('#home').hidden) startTour(HOME_STEPS, { key: 'kontur-tour-home' }); }, 1200);
}

// Стартовая страница (для вошедших): приветствие и входы во все разделы. Логотип и «Домой» ведут сюда.
function startPage() {
  applyStyle();
  const admin = me.role === 'admin';
  const tile = (id, ic, t, s, href) => href
    ? `<a class="stile" href="${href}" id="${id}">${ic}<b>${t}</b><span>${s}</span></a>`
    : `<button class="stile" id="${id}">${ic}<b>${t}</b><span>${s}</span></button>`;
  $('#home').innerHTML = withFeed(`<div class="hero start">
    ${heroLogo()}
    <h1>Здравствуйте, <b>${esc(me.first_name || me.display_name || me.login)}</b></h1>
    <p class="lead">Мебель из Базис мебельщика, PRO100, SketchUp в 3D: ссылки и QR для клиентов, детали, чертежи, бирки и сборка для цеха</p>
    ${nyBtn()}
    <div class="stiles">
      ${tile('stWorks', ICON.list, 'Мои работы', 'Все ваши модели: открыть, поделиться, удалить', './?my=1')}
      ${tile('stBazis', ICON.down, 'Загрузить из Базиса', 'Скачать скрипт KONTUR и выгрузить модель одним запуском', '')}
      ${tile('stP100', ICON.cube, 'Загрузить из PRO100', 'Кнопкой прямо в PRO100 (плагин) или перетащите экспорт OBJ', '')}
      ${tile('stFile', ICON.down, 'Загрузить файл', 'Модель с компьютера: файл KONTUR (.json), .dae, .obj, .glb — перетащите на сайт', '')}
      ${tile('stSkp', ICON.cube, 'Загрузить из SketchUp', 'Экспортируйте модель в COLLADA (.dae) и перетащите файл на сайт', '')}
      ${tile('stOpen', ICON.qr, 'Открыть по ссылке', 'Вставьте ссылку на модель или код из QR', '')}
      ${tile('stBrand', ICON.user, 'Профиль и бренд', 'Логотип и название — в ссылках для клиентов', '')}
      ${tile('stHelp', ICON.cube, 'Справка', 'Как пользоваться 3D-просмотрщиком', '')}
      ${admin ? tile('stAdm', ICON.list, 'Управление', 'Пользователи, модели, поддержка (админ)', './?admin=1') : ''}
    </div>${usefulHtml(admin)}${COOP_HTML}</div>`);
  mountOrbs($('#home')); coopInit(); feedInit(); plusBadges(admin);
  $('#stBazis').onclick = () => dialog(`<h2>Загрузка из Базиса</h2>
    <ol class="steps"><li>Скачайте скрипт и положите его в папку скриптов Базиса.</li><li>Откройте модель в Базисе и запустите скрипт «KONTUR_Выгрузка».</li><li>Войдите в аккаунт — модель появится в «Мои работы». Новые версии скрипт ставит сам.</li></ol>
    <p><a class="btn grad big" href="script/KONTUR_Выгрузка.js" download="KONTUR_Выгрузка.js">${ICON.down}<span>Скачать скрипт</span></a></p>`);
  $('#stP100').onclick = pro100Dialog;
  $('#stSkp').onclick = sketchupDialog;
  $('#stFile').onclick = fileDialog;
  $('#stBrand').onclick = () => brandDialog();
  $('#stHelp').onclick = () => helpDialog();
  setTimeout(() => { if (!$('#home').hidden) startTour(HOME_STEPS, { key: 'kontur-tour-home' }); }, 1200);
  $('#stOpen').onclick = () => dialog(`<h2>Открыть модель</h2><p class="muted">Ссылка на модель KONTUR (…?id=… или …?s=…) или код из QR.</p>
    <div class="frow"><input id="opL" type="search" placeholder="Вставьте ссылку" style="flex:1"><button class="btn grad" id="opGo">Открыть</button></div><p id="opMsg" class="muted"></p>`, box => {
    const inp = box.querySelector('#opL'); setTimeout(() => inp.focus(), 30);
    const go = () => {
      const v = inp.value.trim(); if (!v) return;
      const m = v.match(/[?&](id|s)=([\w-]+)/) || (/^[0-9a-f-]{36}$/i.test(v) ? [0, 'id', v] : /^[0-9a-f]{12,20}$/i.test(v) ? [0, 's', v] : null);
      if (!m) { box.querySelector('#opMsg').textContent = 'Не похоже на ссылку KONTUR.'; return; }
      location.href = './?' + m[1] + '=' + encodeURIComponent(m[2]);
    };
    box.querySelector('#opGo').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
  });
}

// «Скрипты»: каталог (бесплатные / платные) и «Заказать скрипт». Открыт всем: гость и пользователь — publicScripts, у администратора — управление.
let scriptsTab = ['free', 'paid', 'orders'].includes(params.get('t')) ? params.get('t') : 'free';
const ORDER_ST = { new: 'новый', quoted: 'ответ отправлен', accepted: 'клиент согласен', done: 'выполнен', declined: 'отказ' };
async function publicScripts() {
  applyStyle();
  const H = $('#home');
  H.innerHTML = `<div class="doc"><div class="loading" style="position:static;padding:80px">${DOTS}</div></div>`;
  const [list, orders] = await Promise.all([api.listScripts().catch(() => []), me ? api.listOrders().catch(() => null) : []]);
  seenNow('scripts');
  const card = x => `<div class="scard"><div class="sch"><b>${esc(x.title)}</b>${x.version ? `<span class="muted">v${esc(x.version)}</span>` : ''}</div>
      <div class="sprice">${x.kind === 'paid' ? esc(x.price || 'цена по запросу') : 'Бесплатно'}</div><p>${esc(x.descr || '').replace(/\n/g, '<br>')}</p>
      <div class="sacts">${x.kind === 'free' && x.file_path ? `<button class="btn sm grad" data-dl="${x.id}">${ICON.down}<span>${esc(x.file_name || 'Скачать')}</span></button>` : ''}
        ${x.kind === 'paid' ? `<button class="btn sm grad" data-buy="${x.id}"><span>Заказать</span></button>` : ''}
        ${safeUrl(x.video_url) ? `<a class="btn sm ghost" href="${esc(safeUrl(x.video_url))}" target="_blank" rel="noopener">▶ Видео</a>` : ''}</div></div>`;
  const ST = { new: 'ждёт ответа', quoted: 'есть ответ', accepted: 'вы согласились', done: 'выполнен', declined: 'отменён' };
  const ocard = o => `<div class="scard"><div class="sch"><b>${esc(o.title)}</b><span class="muted">${new Date(o.created_at).toLocaleString('ru-RU')}</span><span class="sp"></span><span class="ost">${ST[o.status] || esc(o.status)}</span></div>
      <p>${esc(o.body).replace(/\n/g, '<br>')}</p>${(o.files || []).length ? `<p class="muted">📎 ${o.files.map(f => esc(f.name)).join(', ')}</p>` : ''}
      ${o.price || o.term || o.reply ? `<p>${[o.price && 'Стоимость: <b>' + esc(o.price) + '</b>', o.term && 'Срок: <b>' + esc(o.term) + '</b>'].filter(Boolean).join(' · ')}${o.reply ? '<br>' + esc(o.reply).replace(/\n/g, '<br>') : ''}</p>` : ''}
      ${o.status === 'quoted' ? `<div class="sacts"><button class="btn sm grad" data-yes="${o.id}">Согласен</button><button class="btn sm ghost" data-no="${o.id}">Отказаться</button></div>` : ''}</div>`;
  H.innerHTML = `<div class="doc"><div class="homehead"><div><h1>Заказать скрипт</h1></div><span class="sp"></span><button class="btn grad" id="scOrder">${ICON.cube}<span>Заказать скрипт</span></button></div>
    <p class="muted">Нужен свой скрипт для Базис-Мебельщика? Опишите задачу, приложите фото или видео. Ответим стоимостью и сроком, а решать вам.${me ? '' : ' Для заказа нужно войти или зарегистрироваться: ответ придёт в уведомления.'}</p>
    ${me ? `<h2>Мои заказы</h2><div class="slist">${orders ? orders.map(ocard).join('') || '<p class="muted">Заказов пока нет.</p>' : '<p class="muted">Не удалось загрузить заказы. Обновите страницу.</p>'}</div>` : ''}
    ${list.length ? `<h2>Готовые скрипты</h2><div class="slist">${list.map(card).join('')}</div>` : ''}<p><a href="./">← На главную</a></p></div>`;
  $('#scOrder').onclick = () => orderDialog();
  H.querySelector('.doc').onclick = async e => {
    const t = e.target.closest('[data-dl],[data-buy],[data-yes],[data-no]'); if (!t) return;
    const by = id => list.find(x => x.id === +id);
    if (t.dataset.buy) { orderDialog(by(t.dataset.buy).title); return; }
    if (t.dataset.no && !confirm('Отказаться от заказа?')) return;
    t.disabled = true;
    try {
      if (t.dataset.dl) { location.href = await api.scriptFileUrl(by(t.dataset.dl).file_path); serviceUsed('dl-s' + t.dataset.dl, api.rpcRaw); }
      else { await api.decideOrder(+(t.dataset.yes || t.dataset.no), !!t.dataset.yes); toast(t.dataset.yes ? '✓ Администратор получит ваше согласие' : 'Заказ отменён'); publicScripts(); }
    } catch (x) { toast('Ошибка: ' + dbErr(x)); }
    t.disabled = false;
  };
}
async function scriptsPage() {
  $('#home').hidden = false;
  if (!me || me.role !== 'admin') return publicScripts();
  $('#home').innerHTML = `<div class="doc"><div class="loading" style="position:static;padding:80px">${DOTS}</div></div>`;
  let list = [], orders = [], users = [], fail = '';
  try { [list, orders, users] = await Promise.all([api.listScripts(), api.listOrders(), api.listUsers().catch(() => [])]); }
  catch (x) { fail = dbErr(x); }
  if (fail) { $('#home').innerHTML = `<div class="doc"><h1>Скрипты</h1><p class="muted">Раздел ещё не включён на сервере: нужно выполнить backend/schema5.sql в Supabase → SQL Editor.</p></div>`; return; }
  seenNow('scripts');
  const who = Object.fromEntries(users.map(u => [u.id, u.first_name ? u.first_name + ' (' + u.login + ')' : u.login]));
  const free = list.filter(x => x.kind === 'free'), paid = list.filter(x => x.kind === 'paid');
  const fresh = orders.filter(o => o.status === 'new').length;
  const card = x => `<div class="scard" data-id="${x.id}">
      <div class="sch"><b>${esc(x.title)}</b>${x.version ? `<span class="muted">v${esc(x.version)}</span>` : ''}<span class="sp"></span>
        <span class="srctag ${x.visible ? 'p100' : 'bz'}" title="${x.visible ? 'Пользователи видят этот скрипт' : 'Пока видят только администраторы'}">${x.visible ? 'виден всем' : 'скрыт'}</span></div>
      ${x.kind === 'paid' ? `<div class="sprice">${esc(x.price || 'цена по запросу')}</div>` : ''}
      <p>${esc(x.descr || '').replace(/\n/g, '<br>')}</p>
      <div class="sacts">${x.file_path ? `<button class="btn sm grad" data-dl="${x.id}">${ICON.down}<span>${esc(x.file_name || 'Скачать')}</span></button>` : ''}
        ${safeUrl(x.video_url) ? `<a class="btn sm ghost" href="${esc(safeUrl(x.video_url))}" target="_blank" rel="noopener">▶ Видео</a>` : ''}<span class="sp"></span>
        <button class="btn sm ghost" data-ed="${x.id}">Изменить</button><button class="btn sm ghost" data-rm="${x.id}">Удалить</button></div></div>`;
  const ocard = o => `<div class="scard ocard st-${o.status}" data-id="${o.id}">
      <div class="sch"><b>${esc(o.title)}</b><span class="muted">${esc(who[o.author] || '—')} · ${new Date(o.created_at).toLocaleString('ru-RU')}</span><span class="sp"></span><span class="ost">${ORDER_ST[o.status] || o.status}</span></div>
      <p>${esc(o.body).replace(/\n/g, '<br>')}</p>${o.contact ? `<p class="muted">Связь: ${esc(o.contact)}</p>` : ''}
      ${(o.files || []).length ? `<div class="ofiles">${o.files.map((f, i) => `<button class="btn sm ghost" data-of="${o.id}:${i}">📎 ${esc(f.name)}</button>`).join('')}</div>` : ''}
      <form class="oform"><input name="price" placeholder="Стоимость" value="${esc(o.price || '')}"><input name="term" placeholder="Срок" value="${esc(o.term || '')}">
        <select name="status">${Object.entries(ORDER_ST).map(([k, v]) => `<option value="${k}"${(o.status === 'new' ? 'quoted' : o.status) === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
        <textarea name="reply" rows="2" placeholder="Комментарий для заказчика">${esc(o.reply || '')}</textarea>
        <div class="sacts"><button class="btn sm grad" type="submit">Отправить ответ</button><span class="sp"></span><button class="btn sm ghost" type="button" data-orm="${o.id}">Удалить</button></div></form></div>`;
  const body = scriptsTab === 'orders' ? (orders.map(ocard).join('') || '<p class="muted">Заказов пока нет.</p>')
    : ((scriptsTab === 'free' ? free : paid).map(card).join('') || '<p class="muted">Пока пусто. Нажмите «Добавить скрипт».</p>');
  $('#home').innerHTML = `<div class="doc"><div class="homehead"><div><small>Администратор · пользователи видят заказ и открытые скрипты</small><h1>Скрипты</h1></div><span class="sp"></span>
      <button class="btn ghost sm" id="scAdd">＋ <span>Добавить скрипт</span></button><button class="btn grad sm" id="scOrder">${ICON.cube}<span>Заказать скрипт</span></button></div>
    <div class="wtabs"><button data-t="free" class="${scriptsTab === 'free' ? 'on' : ''}">Бесплатные <i>${free.length}</i></button><button data-t="paid" class="${scriptsTab === 'paid' ? 'on' : ''}">Платные <i>${paid.length}</i></button><button data-t="orders" class="${scriptsTab === 'orders' ? 'on' : ''}">Заказы <i>${orders.length}${fresh ? ' · новых ' + fresh : ''}</i></button></div>
    <div class="slist">${body}</div></div>`;
  const H = $('#home');
  H.querySelectorAll('.wtabs [data-t]').forEach(b => { b.onclick = () => { scriptsTab = b.dataset.t; scriptsPage(); }; });
  $('#scAdd').onclick = () => scriptEdit({ kind: scriptsTab === 'paid' ? 'paid' : 'free' });
  $('#scOrder').onclick = () => orderDialog();
  H.querySelector('.slist').onclick = async e => {
    const t = e.target.closest('[data-dl],[data-ed],[data-rm],[data-of],[data-orm]'); if (!t) return;
    const byId = id => list.find(x => x.id === +id), oById = id => orders.find(x => x.id === +id);
    try {
      if (t.dataset.dl) { location.href = await api.scriptFileUrl(byId(t.dataset.dl).file_path); serviceUsed('dl-s' + t.dataset.dl, api.rpcRaw); }
      if (t.dataset.ed) scriptEdit(byId(t.dataset.ed));
      if (t.dataset.rm && confirm('Удалить скрипт «' + byId(t.dataset.rm).title + '»?')) { await api.deleteScript(byId(t.dataset.rm)); toast('✓ Удалено'); scriptsPage(); }
      if (t.dataset.of) { const [id, i] = t.dataset.of.split(':'); window.open(await api.orderFileUrl(oById(id).files[+i].path), '_blank', 'noopener'); }
      if (t.dataset.orm && confirm('Удалить заказ вместе с файлами?')) { await api.deleteOrder(oById(t.dataset.orm)); toast('✓ Удалено'); scriptsPage(); }
    } catch (x) { toast('Ошибка: ' + dbErr(x)); }
  };
  H.querySelectorAll('.oform').forEach(f => {
    f.onsubmit = async e => {
      e.preventDefault(); const id = +f.closest('.ocard').dataset.id;
      try { await api.answerOrder(id, f.price.value, f.term.value, f.reply.value, f.status.value); toast('✓ Ответ отправлен — заказчик получит уведомление'); scriptsPage(); }
      catch (x) { toast('Ошибка: ' + dbErr(x)); }
    };
  });
}
function scriptEdit(x) {
  dialog(`<h2>${x.id ? 'Изменить скрипт' : 'Новый скрипт'}</h2><form class="form" id="scForm">
    <div class="sw" id="scKind"><button type="button" data-k="free" class="${x.kind !== 'paid' ? 'on' : ''}">Бесплатный</button><button type="button" data-k="paid" class="${x.kind === 'paid' ? 'on' : ''}">Платный</button></div>
    <label>Название<input name="title" value="${esc(x.title || '')}" maxlength="120" required></label>
    <label>Описание<textarea name="descr" rows="5" maxlength="4000">${esc(x.descr || '')}</textarea></label>
    <div class="frow2"><label>Версия<input name="version" value="${esc(x.version || '')}" maxlength="20"></label><label class="pOnly">Цена<input name="price" value="${esc(x.price || '')}" maxlength="60" placeholder="например 5 000 ₸"></label></div>
    <label>Видео (ссылка)<input name="video_url" value="${esc(x.video_url || '')}" maxlength="300" placeholder="https://youtube.com/…"></label>
    <label>Файл скрипта ${x.file_name ? `<span class="muted">(сейчас: ${esc(x.file_name)})</span>` : ''}<input name="file" type="file"></label>
    <label class="chk"><input name="visible" type="checkbox"${x.visible ? ' checked' : ''}> Показывать пользователям</label>
    <div class="err"></div><button class="btn grad big" type="submit"><span class="btxt">Сохранить</span></button></form>`, box => {
    const f = box.querySelector('#scForm'), err = f.querySelector('.err'); let kind = x.kind === 'paid' ? 'paid' : 'free';
    const sk = () => { box.querySelectorAll('#scKind button').forEach(b => b.classList.toggle('on', b.dataset.k === kind)); box.querySelector('.pOnly').hidden = kind !== 'paid'; };
    box.querySelectorAll('#scKind button').forEach(b => { b.onclick = () => { kind = b.dataset.k; sk(); }; }); sk();
    f.onsubmit = async e => {
      e.preventDefault(); const btn = f.querySelector('[type=submit]'); btn.disabled = true; err.textContent = '';
      try {
        const v = /^https?:\/\//i.test(f.video_url.value.trim()) ? f.video_url.value.trim() : null;
        await api.saveScript({ id: x.id, kind, title: f.title.value.trim(), descr: f.descr.value.trim() || null, version: f.version.value.trim() || null,
          price: kind === 'paid' ? f.price.value.trim() || null : null, video_url: v, visible: f.visible.checked, file_path: x.file_path || null, file_name: x.file_name || null }, f.file.files[0]);
        closeDialog(); scriptsTab = kind; toast('✓ Сохранено'); scriptsPage();
      } catch (x2) { err.textContent = dbErr(x2); btn.disabled = false; }
    };
  });
}
function orderDialog(title = '') {
  if (!me) { accDialog(); return; }
  dialog(`<h2>Заказать скрипт</h2><p class="muted">Опишите, что должен делать скрипт. Приложите фото или видео — так быстрее понять задачу. Администраторы ответят стоимостью и сроком (придёт уведомление 🔔).</p>
    <form class="form" id="orForm"><label>Что нужно<input name="title" maxlength="120" placeholder="Например: расстановка полкодержателей" value="${esc(title)}" required></label>
    <label>Описание задачи<textarea name="body" rows="6" maxlength="6000" required></textarea></label>
    <label>Как с вами связаться <span class="muted">(по желанию)</span><input name="contact" maxlength="120" placeholder="телефон, WhatsApp, Telegram"></label>
    <label>Фото и видео <span class="muted">(до 10 файлов, до 50 МБ каждый)</span><input name="files" type="file" multiple accept="image/*,video/*,.pdf,.b3d,.js"></label>
    <div class="err"></div><button class="btn grad big" type="submit"><span class="btxt">Отправить заказ</span></button></form>`, box => {
    const f = box.querySelector('#orForm'), err = f.querySelector('.err');
    f.onsubmit = async e => {
      e.preventDefault(); const btn = f.querySelector('[type=submit]'); err.textContent = '';
      const files = [...f.files.files];
      if (files.length > 10) { err.textContent = 'Не больше 10 файлов'; return; }
      const big = files.find(x => x.size > 50 * 1024 * 1024); if (big) { err.textContent = '«' + big.name + '» больше 50 МБ'; return; }
      btn.disabled = true; f.querySelector('.btxt').textContent = files.length ? 'Загружаю файлы…' : 'Отправляю…';
      try { await api.orderScript({ title: f.title.value.trim(), body: f.body.value.trim(), contact: f.contact.value.trim(), files }); closeDialog(); toast('✓ Заказ отправлен. Ответ придёт в уведомления', 4000); if (params.get('scripts')) { scriptsTab = 'orders'; scriptsPage(); } }
      catch (x) { err.textContent = dbErr(x); btn.disabled = false; f.querySelector('.btxt').textContent = 'Отправить заказ'; }
    };
  });
}

// «Мои работы» — модели владельца из Supabase. У администратора RLS отдаёт ВСЕ модели,
// поэтому свои фильтруем по owner, а чужие показываем отдельной вкладкой «Пользователей».
let worksTab = 'mine';
// keep — уже загруженные списки: вкладки и правки карточек обходятся без новой загрузки.
async function myWorks(keep) {
  window.__pfDecorate = null;
  if (!keep) $('#home').innerHTML = `<div class="doc"><div class="loading" style="position:static;padding:80px">${DOTS}</div></div>`;
  const admin = me.role === 'admin';
  let all = [], users = [];
  if (keep) ({ all, users } = keep);
  else {
    try { all = admin ? await api.listAllModels() : await api.listModels(me.id); } catch { all = []; }
    if (admin) { try { users = await api.listUsers(); } catch { users = []; } }
  }
  const loginOf = Object.fromEntries(users.map(u => [u.id, u.login]));
  const mine = all.filter(m => !m.owner || m.owner === me.id);
  const others = admin ? all.filter(m => m.owner && m.owner !== me.id) : [];
  if (!admin || !others.length) worksTab = 'mine';
  const list = worksTab === 'others' ? others : mine;
  let fdx = null;
  const draw = q => {
    const rows = list.filter(m => !q || (m.name + ' ' + (m.ord || '') + ' ' + (loginOf[m.owner] || '')).toLowerCase().includes(q));
    $('#mGrid').innerHTML = rows.map((m, i) => smcard(m, i, worksTab === 'others' ? (loginOf[m.owner] || '—') : '')).join('') || '<p class="muted">Ничего не найдено.</p>';
    if (window.__pfDecorate) window.__pfDecorate(); if (fdx) fdx.decorate();
    scanThumbs($('#mGrid'), ICON.cab);
  };
  const tabs = admin && others.length ? `<div class="wtabs"><button data-w="mine" class="${worksTab === 'mine' ? 'on' : ''}">Мои <i>${mine.length}</i></button><button data-w="others" class="${worksTab === 'others' ? 'on' : ''}">Работы пользователей <i>${others.length}</i></button></div>` : '';
  const empty = worksTab === 'others' ? 'Пользователи пока ничего не выгрузили.' : 'Пока нет моделей.<br>Выгрузите из Базиса скриптом «KONTUR_Выгрузка».';
  $('#home').innerHTML = `<div class="doc wide"><div class="homehead"><div><small>${esc(me.login)}${admin ? ' · админ' : ''}</small><h1>${worksTab === 'others' ? 'Работы пользователей' : 'Мои работы'}</h1></div>
      <span class="muted">${list.length} мод.</span><span class="sp"></span><span class="upbox"><a class="btn sm" href="script/KONTUR_Выгрузка.js" download="KONTUR_Выгрузка.js" title="Скрипт выгрузки для Базиса">${ICON.down}<span>Скрипт для Базиса</span></a></span><span class="upbox"><button class="btn sm" id="fileBtn" title="Загрузить файл модели с компьютера: .json KONTUR, .dae, .obj, .glb">${ICON.down}<span>Загрузить файл</span></button></span><span class="upbox"><button class="btn sm" id="p100Btn" title="Загрузить проект из PRO100 (экспорт OBJ)">${ICON.cube}<span>Из PRO100</span></button></span><span class="upbox"><button class="btn sm" id="skpBtn" title="Загрузить модель из SketchUp (экспорт COLLADA .dae)">${ICON.cube}<span>Из SketchUp</span></button></span>${list.length > 3 ? '<input id="mSearch" type="search" placeholder="Поиск по названию или заказу">' : ''}</div>
    ${tabs}${worksTab === 'mine' && list.length ? '<div class="fdbar" id="fdBar"></div>' : ''}
    ${list.length ? (worksTab === 'mine' ? '<div class="pfwrap"><div class="pfmain"><div class="mlist" id="mGrid"></div></div><aside class="pfcol" id="pfCol"></aside></div>' : '<div class="mlist" id="mGrid"></div>') : `<div class="empty">${LOGO.replace('spinner', 'spinner" style="animation:none')}<p>${empty}</p></div>`}</div>`;
  const pfx = worksTab === 'mine' && list.length ? portfolioCol(mine) : null;
  if ($('#fdBar')) fdx = foldersBar($('#fdBar'), mine, { dialog, closeDialog, toast, copyText, qrSvg, base: BASE });
  if (list.length) {
    draw('');
    $('#mGrid').onclick = e => { if (fdx && fdx.click(e)) return; if (pfx && pfx.click(e)) return; modelCardAction(e, ch => { patchModels(all, ch); if (ch.redraw) myWorks({ all, users }); }); };
  }
  if ($('#mSearch')) $('#mSearch').oninput = e => { draw(e.target.value.trim().toLowerCase()); if (pfx) pfx.decorate(); };
  if (params.get('q') && list.length) { const q = params.get('q').slice(0, 80), i = $('#mSearch'); if (i) i.value = q; draw(q.toLowerCase()); if (pfx) pfx.decorate(); }   // «Найди кухню» голосом
  document.querySelectorAll('.wtabs button').forEach(b => { b.onclick = () => { worksTab = b.dataset.w; myWorks({ all, users }); }; });
  $('#p100Btn').onclick = pro100Dialog;
  $('#skpBtn').onclick = sketchupDialog;
  $('#fileBtn').onclick = fileDialog;
}

// п.28 «Портфолио» справа в «Мои работы»: перетащите модели (или «В портфолио» на карточке),
// упорядочьте и отправьте одну ссылку ./?pf=<код> — по ней видно список, каждая модель открывается как у клиента (только 3D).
function portfolioCol(mine) {
  const col = $('#pfCol'); if (!col) return null;
  const byId = new Map(mine.map(m => [m.id, m]));
  let pf = null, items = [], title = '', timer = 0, saving = false, dragId = null;
  const url = () => pf && pf.code ? BASE + '?pf=' + pf.code : '';
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      saving = true; const st = col.querySelector('.pfst'); if (st) st.textContent = 'Сохраняю…';
      try { pf = await api.savePortfolio({ title, items }); if (st) st.textContent = '✓ Сохранено'; }
      catch (x) { if (st) st.textContent = 'Не сохранилось: ' + (x.message || x); }
      saving = false; foot();
    }, 450);
  };
  const row = (id, i) => { const m = byId.get(id); return `<div class="pfrow" draggable="true" data-id="${esc(id)}">
      <span class="pfn">${i + 1}</span><span class="pfth" ${thumbAttr(m)}>${ICON.cab}</span>
      <span class="pft"><b>${esc(m.name)}</b>${m.ord ? `<small>${esc(m.ord)}</small>` : ''}</span>
      <span class="pfa"><button type="button" data-pf="up" title="Выше">↑</button><button type="button" data-pf="down" title="Ниже">↓</button><button type="button" data-pf="del" title="Убрать из портфолио">✕</button></span></div>`; };
  const foot = () => {
    const f = col.querySelector('.pffoot'); if (!f) return;
    const ok = !!(url() && items.length);
    f.querySelectorAll('button,a').forEach(b => { b.disabled = !ok; b.classList.toggle('dis', !ok); });
    const a = f.querySelector('[data-pf=open]'); if (a) a.href = ok ? url() : '#';
  };
  const list = () => {
    const l = col.querySelector('.pflist');
    l.innerHTML = items.length ? items.map(row).join('') : '<p class="pfempty">Перетащите сюда модели слева или нажмите «В портфолио» на карточке.</p>';
    col.querySelector('.pfcnt').textContent = items.length; scanThumbs(l, ICON.cab);
    decorate(); foot();
  };
  const put = (id, at) => {
    if (!byId.has(id)) return;
    const was = items.indexOf(id); if (was >= 0) { items.splice(was, 1); if (at > was) at--; }
    items.splice(at == null || at < 0 ? items.length : Math.min(at, items.length), 0, id);
    list(); save();
  };
  const drop = id => { const i = items.indexOf(id); if (i >= 0) { items.splice(i, 1); list(); save(); } };
  // Кнопка на карточках слева + перетаскивание.
  const decorate = () => {
    document.querySelectorAll('#mGrid .mcard[data-id]').forEach(c => {
      c.draggable = true; const a = c.querySelector('.mcard-link'); if (a) a.draggable = false;
      let b = c.querySelector('.pfb');
      if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'mbtn pfb'; b.dataset.act = 'pf'; c.querySelector('.mcard-acts').prepend(b); }
      const on = items.includes(c.dataset.id);
      b.classList.toggle('on', on); b.title = on ? 'Убрать из портфолио' : 'Добавить в портфолио (или перетащите карточку вправо)';
      b.innerHTML = `${ICON.list}<span>${on ? 'В портфолио ✓' : 'В портфолио'}</span>`;
    });
  };
  window.__pfDecorate = () => { if (pf) decorate(); };
  const grid = $('#mGrid');
  grid.addEventListener('dragstart', e => { const c = e.target.closest && e.target.closest('.mcard[data-id]'); if (!c) return; dragId = c.dataset.id; e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'copyMove'; col.classList.add('pfwant'); });
  grid.addEventListener('dragend', () => { dragId = null; col.classList.remove('pfwant', 'pfover'); });
  const posOf = y => { const rows = [...col.querySelectorAll('.pfrow')]; for (let i = 0; i < rows.length; i++) { const r = rows[i].getBoundingClientRect(); if (y < r.top + r.height / 2) return i; } return rows.length; };
  col.addEventListener('dragstart', e => { const r = e.target.closest && e.target.closest('.pfrow'); if (!r) return; dragId = r.dataset.id; e.dataTransfer.setData('text/plain', dragId); e.dataTransfer.effectAllowed = 'move'; r.classList.add('drag'); });
  col.addEventListener('dragend', () => { dragId = null; col.classList.remove('pfwant', 'pfover'); col.querySelectorAll('.drag').forEach(x => x.classList.remove('drag')); });
  col.addEventListener('dragover', e => { if (!dragId && !e.dataTransfer.types.includes('text/plain')) return; e.preventDefault(); col.classList.add('pfover'); });
  col.addEventListener('dragleave', e => { if (!col.contains(e.relatedTarget)) col.classList.remove('pfover'); });
  col.addEventListener('drop', e => { e.preventDefault(); const id = dragId || e.dataTransfer.getData('text/plain'); col.classList.remove('pfwant', 'pfover'); if (id) put(id, posOf(e.clientY)); dragId = null; });
  col.addEventListener('click', async e => {
    const b = e.target.closest('[data-pf]'); if (!b) return;
    const act = b.dataset.pf, r = b.closest('.pfrow'), id = r && r.dataset.id, i = items.indexOf(id);
    if (act === 'del') drop(id);
    else if (act === 'up' && i > 0) { items.splice(i, 1); items.splice(i - 1, 0, id); list(); save(); }
    else if (act === 'down' && i >= 0 && i < items.length - 1) { items.splice(i, 1); items.splice(i + 1, 0, id); list(); save(); }
    else if (act === 'copy') { e.preventDefault(); if (!url() || !items.length) return; await copyText(url()); toast('✓ Ссылка на портфолио скопирована'); }
    else if (act === 'share') {
      e.preventDefault(); if (!url() || !items.length) return;
      const text = (title || 'Моё портфолио') + ' — KONTUR';
      if (navigator.share) { try { await navigator.share({ title: text, text, url: url() }); } catch { /* отменили */ } }
      else { await copyText(text + '\n' + url()); toast('✓ Текст со ссылкой скопирован — вставьте в мессенджер'); }
    } else if (act === 'open' && (!url() || !items.length)) e.preventDefault();
  });
  col.innerHTML = `<div class="pfhead"><b>Портфолио</b><em class="pfcnt">0</em><span class="sp"></span><small class="pfst muted"></small></div>
    <input class="pftitle" maxlength="120" placeholder="Название, например «Кухни и шкафы 2026»">
    <div class="pflist"><p class="pfempty muted">Загружаю…</p></div>
    <div class="pffoot"><button type="button" class="btn sm grad" data-pf="copy">${ICON.share}<span>Скопировать ссылку</span></button>
      <button type="button" class="btn sm" data-pf="share"><span>Поделиться</span></button>
      <a class="btn sm ghost" data-pf="open" target="_blank" rel="noopener" href="#"><span>Открыть</span></a></div>
    <p class="pfhint muted">По ссылке видно этот список; каждая модель открывается в 3D, как по ссылке для клиента.</p>`;
  (async () => {
    pf = await api.myPortfolio().catch(() => null);
    if (!pf) { col.closest('.pfwrap').classList.add('nopf'); col.remove(); window.__pfDecorate = null; return; }
    items = (pf.items || []).filter(id => byId.has(id)); title = pf.title || '';
    const ti = col.querySelector('.pftitle'); ti.value = title;
    ti.oninput = () => { title = ti.value; save(); };
    list();
  })();
  return {
    decorate: () => { if (pf) decorate(); },
    click: e => {
      const b = e.target.closest('[data-act=pf]'); if (!b) return false;
      if (!pf) return true;
      const id = b.closest('.mcard').dataset.id;
      if (items.includes(id)) drop(id); else { put(id); toast('✓ Добавлено в портфолио', 1600); }
      return true;
    },
  };
}

// Страница портфолио по ссылке ./?pf=<код>: список моделей автора, каждая открывается как по ссылке для клиента.
async function portfolioPage(code) {
  $('#home').hidden = false;
  $('#home').innerHTML = `<div class="doc"><div class="loading" style="position:static;padding:80px">${DOTS}</div></div>`;
  let d = null;
  try { d = await api.portfolioByCode(code); } catch { d = null; }
  if (!d) { $('#home').innerHTML = '<div class="doc empty"><h1>Портфолио не найдено</h1><p class="muted">Возможно, ссылка устарела.</p><p><a href="./">← На главную</a></p></div>'; return; }
  const items = d.items || [];
  document.title = (d.title || 'Портфолио') + ' — KONTUR';
  if (d.brand || d.logo) applyBrand({ brand: d.brand, logo: d.logo });
  $('#home').innerHTML = `<div class="doc pfpage"><div class="homehead"><div><small>Портфолио${d.author ? ' · ' + esc(d.author) : ''}</small><h1>${esc(d.title || 'Портфолио')}</h1></div>
      <span class="muted">${items.length} мод.</span></div>
    ${items.length ? `<div class="mlist">${items.map((m, i) => `<div class="mcard" style="animation-delay:${Math.min(i, 20) * 40}ms"><a class="mcard-link" href="?s=${encodeURIComponent(m.code)}">
      ${m.thumb ? `<span class="mth"><img src="${esc(m.thumb)}" alt="" loading="lazy"></span>` : `<span class="mi">${ICON.cab}</span>`}<b>${esc(m.name)}</b>
      <small>${m.parts ? m.parts + ' дет. · ' : ''}открыть в 3D</small></a></div>`).join('')}</div>` : '<p class="muted">В портфолио пока нет моделей.</p>'}</div>`;
}

// Перевести экспорт PRO100 в модель сайта, сохранить в «Мои работы» и открыть.
async function savePro100(files, prog) {
  const { importPro100 } = await import('./pro100.js');
  const r = await importPro100(files, prog);
  prog('Сохраняю на сайт…', 1);
  let h = 0; for (const ch of r.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const row = await api.saveModel({ slug: 'pro100-' + h.toString(36), name: r.name, parts: r.count, data: r.data });
  closeDialog();
  location.href = './?id=' + row.id;
}

// Программа-помощник «KONTUR для PRO100» (script/PROFI3D_PRO100.cmd) находит свежий экспорт OBJ,
// раздаёт его только этой странице на http://localhost:<порт>/<ключ>/ и открывает ./?p100=<порт>&k=<ключ>.
// Сайт сам забирает файлы, переводит и сохраняет модель — как скрипт в Базисе, одним нажатием.
async function pro100Bridge(port, key) {
  history.replaceState(null, '', './');
  if (!/^\d{4,5}$/.test(port) || !/^[a-z0-9]{8,40}$/i.test(key)) return home();
  const base = `http://localhost:${port}/${key}/`;
  if (!me) {
    $('#home').hidden = false; await home();
    dialog(`<h2>Загрузка из PRO100</h2><p class="muted">Войдите в аккаунт — модель сохранится в «Мои работы».</p>${authForm()}`,
      box => bindAuth(box, () => { closeDialog(); pro100Bridge(port, key); }));
    return;
  }
  $('#home').hidden = false; await home();
  dialog(`<div class="help p100"><h2>Загрузка из PRO100</h2>
    <p class="muted" id="p100Msg">Связываюсь с программой-помощником…</p>
    <div class="p100bar"><i></i></div>
    <p class="muted" id="p100Hint" hidden>Если браузер спросит разрешение на доступ к приложениям на этом компьютере — нажмите «Разрешить».</p></div>`, async box => {
    const msg = box.querySelector('#p100Msg'), bar = box.querySelector('.p100bar i');
    const prog = (t, k) => { msg.textContent = t; bar.style.width = Math.round(k * 100) + '%'; };
    const hint = setTimeout(() => { const h = box.querySelector('#p100Hint'); if (h) h.hidden = false; }, 2500);
    try {
      const list = await (await fetch(base + 'list')).json();
      clearTimeout(hint);
      const files = [];
      for (let i = 0; i < list.length; i++) {
        prog(`Получаю файлы: ${list[i].name}`, 0.02 + 0.1 * i / list.length);
        const b = await (await fetch(base + 'f/' + i)).blob();
        files.push(new File([b], list[i].name));
      }
      fetch(base + 'done').catch(() => {});
      await savePro100(files, prog);
    } catch (e) {
      clearTimeout(hint);
      msg.innerHTML = 'Не удалось получить файлы от помощника: ' + esc(e && e.message || String(e)) +
        '.<br>Можно загрузить вручную: «Мои работы» → «Из PRO100» и перетащить папку экспорта (помощник открыл её в Проводнике).';
    }
  });
}

// Импорт из PRO100: пользователь выгружает проект в OBJ (с .mtl и папкой текстур),
// сайт переводит его в свой формат (js/pro100.js) и сохраняет как обычную модель.
function pro100Dialog() {
  dialog(`<div class="help p100">
    <h2>Загрузить из PRO100</h2>
    <p>${ICON.down} <a href="script/pro100/PROFI3D_PRO100_install.cmd" download="KONTUR_PRO100_install.cmd"><b>Установить плагин для PRO100</b></a> — в меню PRO100 появится кнопка <b>«KONTUR ▶ на сайт»</b>: одно нажатие, и открытый проект в «Моих работах». Нужен PRO100 6.x (64 бита).</p>
    <p class="muted">Без плагина — вручную (или после экспорта запустите <a href="script/PROFI3D_PRO100.cmd" download="KONTUR_PRO100.cmd">помощник</a>):</p>
    <ol>
      <li>В PRO100: <b>Файл → Экспорт → OBJ…</b></li>
      <li>Кодировка <b>UTF8</b>, галочку <b>«только выбранное»</b> снимите, <b>«копировать текстуры»</b> оставьте.</li>
      <li>Ниже выберите файлы <b>.obj</b> и <b>.mtl</b>, затем папку текстур (<i>имя_textures</i>) — по желанию, без неё будут просто цвета.</li>
    </ol>
    <div class="p100drop" id="p100Drop">Перетащите сюда папку экспорта PRO100 (или .obj, .mtl и текстуры) — всё подберётся само</div>
    <label class="p100f"><span>…или выберите файлы .obj и .mtl</span><input type="file" id="p100Files" multiple accept=".obj,.mtl"></label>
    <label class="p100f"><span>Папка текстур (необязательно)</span><input type="file" id="p100Tex" webkitdirectory multiple></label>
    <p class="muted" id="p100Msg">Шкафы собираются автоматически по касанию деталей; покупное (ручки, опоры, мойка, техника) — отдельно.</p>
    <div class="p100bar" hidden><i></i></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" id="p100Go" disabled>${ICON.down}<span>Загрузить</span></button></div>
  </div>`, box => {
    const files = box.querySelector('#p100Files'), tex = box.querySelector('#p100Tex'), go = box.querySelector('#p100Go');
    const msg = box.querySelector('#p100Msg'), bar = box.querySelector('.p100bar');
    let dropped = [];
    const ready = () => { go.disabled = ![...files.files, ...dropped].some(f => /\.obj$/i.test(f.name)); };
    files.onchange = ready;
    // Перетаскивание папки: обходим вложенные папки (текстуры лежат в «имя_textures»).
    const drop = box.querySelector('#p100Drop');
    const walk = ent => new Promise(res => {
      if (ent.isFile) return ent.file(f => res([f]), () => res([]));
      const rd = ent.createReader(), acc = [];
      const next = () => rd.readEntries(async es => {
        if (!es.length) return res((await Promise.all(acc.map(walk))).flat());
        acc.push(...es); next();
      }, () => res([]));
      next();
    });
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
    drop.ondragleave = () => drop.classList.remove('on');
    drop.ondrop = async e => {
      e.preventDefault(); drop.classList.remove('on');
      const ents = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
      dropped = ents.length ? (await Promise.all(ents.map(walk))).flat() : [...e.dataTransfer.files];
      const obj = dropped.filter(f => /\.obj$/i.test(f.name));
      drop.textContent = obj.length ? `Найдено: ${obj.map(f => f.name).join(', ')} · текстур: ${dropped.filter(f => /\.(jpe?g|png|bmp|gif|webp)$/i.test(f.name)).length}` : 'В перетащенном нет файла .obj';
      ready();
    };
    go.onclick = async () => {
      go.disabled = true; bar.hidden = false;
      const prog = (t, k) => { msg.textContent = t; bar.firstChild.style.width = Math.round(k * 100) + '%'; };
      try {
        await savePro100([...files.files, ...dropped, ...[...tex.files].filter(f => /\.(jpe?g|png|bmp|gif|webp)$/i.test(f.name))], prog);
      } catch (e) {
        msg.textContent = 'Ошибка: ' + (e && e.message || e); go.disabled = false;
      }
    };
  });
}

// Импорт из SketchUp (js/sketchup.js): экспорт COLLADA .dae (или OBJ, glTF) с папкой текстур → модель сайта.
// Какую модель на сайте обновить: key — ключ от кнопки KONTUR в SketchUp (1.2+): тот же файл .skp — та же модель,
// другой файл или несохранённая модель — новая. Без ключа (файл с компьютера, старая кнопка) — по имени, но
// несохранённая модель («Модель SketchUp») всегда новая, с датой в названии, а не поверх прошлой.
async function saveSketchup(files, prog, key) {
  const { importSketchup } = await import('./sketchup.js');
  const r = await importSketchup(files, prog);
  prog('Сохраняю на сайт…', 1);
  const unnamed = /^Модель SketchUp$/i.test(r.name.trim());
  if (unnamed) {
    const d = new Date(), z = n => String(n).padStart(2, '0');
    r.name = r.data.name = `Модель SketchUp ${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()} ${z(d.getHours())}.${z(d.getMinutes())}`;
  }
  let slug;
  key = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
  if (key) slug = 'skp-' + key;
  else if (unnamed) slug = 'skp-n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  else { let h = 0; for (const ch of r.name) h = (h * 31 + ch.charCodeAt(0)) >>> 0; slug = 'skp-' + h.toString(36); }
  const row = await api.saveModel({ slug, name: r.name, parts: r.count, data: r.data });
  closeDialog();
  location.href = './?id=' + row.id;
}
function sketchupDialog() {
  if (!me) return dialog(`<h2>Загрузка из SketchUp</h2><p class="muted">Войдите в аккаунт — модель сохранится в «Мои работы».</p>${authForm()}`,
    box => bindAuth(box, () => { closeDialog(); sketchupDialog(); }));
  const MAIN = /\.(dae|obj|glb|gltf)$/i, PIC = /\.(jpe?g|png|bmp|gif|webp|tga)$/i;
  dialog(`<div class="help p100">
    <h2>Загрузить из SketchUp</h2>
    <ol class="steps">
      <li>В SketchUp: <b>Файл → Экспорт → 3D-модель…</b>, тип файла <b>COLLADA (*.dae)</b>, сохранить.</li>
      <li>Перетащите сюда файл <b>.dae</b> вместе с папкой текстур (она лежит рядом и называется как файл).</li>
      <li>Модель откроется в 3D и сохранится в «Мои работы».</li>
    </ol>
    <p>${ICON.down} <a href="script/sketchup/KONTUR.rbz" download="KONTUR.rbz"><b>Установить расширение для SketchUp</b></a> — появится кнопка <b>«KONTUR ▶ на сайт»</b>: одно нажатие, и модель в «Моих работах». В SketchUp: <b>Расширения → Менеджер расширений → Установить расширение</b> и выбрать скачанный KONTUR.rbz.</p>
    <p class="muted">Без расширения — вручную:</p>
    <p class="muted">Каждая деталь в SketchUp должна быть отдельной группой или компонентом с понятным названием («Боковина», «Полка»). Группы верхнего уровня («Тумба», «Шкаф 1») станут шкафами. Подходят и OBJ (.obj + .mtl), и glTF (.glb).</p>
    <div class="p100drop" id="skpDrop">Перетащите сюда .dae и папку текстур</div>
    <label class="p100f"><span>…или выберите файлы (.dae, .obj + .mtl, .glb и картинки текстур)</span><input type="file" id="skpFiles" multiple accept=".dae,.obj,.mtl,.glb,.gltf,.bin,.jpg,.jpeg,.png,.bmp,.webp,.tga"></label>
    <p class="muted" id="skpMsg"></p>
    <div class="p100bar" hidden><i></i></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" id="skpGo" disabled>${ICON.down}<span>Загрузить</span></button></div>
  </div>`, box => {
    const files = box.querySelector('#skpFiles'), go = box.querySelector('#skpGo');
    const msg = box.querySelector('#skpMsg'), bar = box.querySelector('.p100bar'), drop = box.querySelector('#skpDrop');
    let dropped = [];
    const all = () => [...files.files, ...dropped];
    const ready = () => {
      const a = all(), m = a.filter(f => MAIN.test(f.name));
      go.disabled = !m.length;
      msg.textContent = m.length ? `Найдено: ${m.map(f => f.name).join(', ')} · текстур: ${a.filter(f => PIC.test(f.name)).length}`
        : a.some(f => /\.skp$/i.test(f.name)) ? 'Файл .skp сайт не читает — экспортируйте модель в COLLADA (.dae), см. шаг 1.' : a.length ? 'Нет файла .dae, .obj или .glb' : '';
    };
    files.onchange = ready;
    const walk = ent => new Promise(res => {
      if (ent.isFile) return ent.file(f => res([f]), () => res([]));
      const rd = ent.createReader(), acc = [];
      const next = () => rd.readEntries(async es => {
        if (!es.length) return res((await Promise.all(acc.map(walk))).flat());
        acc.push(...es); next();
      }, () => res([]));
      next();
    });
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
    drop.ondragleave = () => drop.classList.remove('on');
    drop.ondrop = async e => {
      e.preventDefault(); drop.classList.remove('on');
      const ents = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
      dropped = [...dropped, ...(ents.length ? (await Promise.all(ents.map(walk))).flat() : [...e.dataTransfer.files])];
      drop.textContent = 'Добавлено файлов: ' + dropped.length + ' (можно добавить ещё)';
      ready();
    };
    go.onclick = async () => {
      go.disabled = true; bar.hidden = false;
      const prog = (t, k) => { msg.textContent = t; bar.firstChild.style.width = Math.round(k * 100) + '%'; };
      try { await saveSketchup(all(), prog); }
      catch (e) { msg.textContent = 'Ошибка: ' + (e && e.message || e); go.disabled = false; }
    };
  });
}

// «Загрузить файл» — модель с компьютера без программ-помощников. По файлу выбирается разбор:
// .json KONTUR (копия, которую скрипт Базиса кладёт в %APPDATA%\BazisQR\models) — как есть;
// .dae/.glb/.gltf и OBJ из SketchUp («# File units») — js/sketchup.js; остальной OBJ (PRO100 и др.) — js/pro100.js.
async function saveKonturJson(file, prog) {
  prog('Читаю файл…', .2);
  let d; try { d = JSON.parse(await file.text()); } catch { throw new Error('Файл .json повреждён или это не модель KONTUR.'); }
  if (!d || d.format !== 'bazisqr' || !Array.isArray(d.parts) || !d.parts.length) throw new Error('В этом .json нет модели KONTUR (его делает скрипт выгрузки из Базиса).');
  const name = String(d.name || file.name.replace(/\.json$/i, '')).slice(0, 200);
  let slug = String(d.id || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  if (!slug) { let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0; slug = 'file-' + h.toString(36); }
  prog('Сохраняю на сайт…', .7);
  const row = await api.saveModel({ slug, name, ord: d.order || null, parts: d.parts.filter(p => !p.buy).length || d.parts.length, data: d });
  closeDialog();
  location.href = './?id=' + row.id;
}
// Файл Базиса .b3d: сайт сам читает его и строит 3D-модель (js/b3dread.js). Код модели — от имени файла: тот же файл обновляет
// свою модель, а модели, отправленные скриптом KONTUR, не затрагиваются.
async function saveB3d(file, prog) {
  if (file.size > 80 * 1048576) throw new Error('Файл больше 80 МБ — такой сайт не откроет.');
  prog('Читаю файл Базиса…', .1);
  const { b3dToModel } = await import('./b3dread.js'), name = file.name.replace(/\.b3d$/i, '').replace(/^AutoSave\d+_/i, '').replace(/[.\s]+$/, '').slice(0, 200) || 'Модель';
  const d = await b3dToModel(new Uint8Array(await file.arrayBuffer()), name, (n, k) => prog('Строю 3D-модель… деталей: ' + n, .15 + (k || 0) * .5));
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0; d.id = 'b3d-' + h.toString(36);
  prog('Сохраняю на сайт…', .7);
  const row = await api.saveModel({ slug: d.id, name, ord: d.order || null, parts: d.parts.filter(p => !p.buy).length || d.parts.length, data: d });
  closeDialog();
  location.href = './?id=' + row.id;
}
async function saveAnyFile(list, prog) {
  if (me && me.paused && me.role !== 'admin') throw new Error('Загрузка моделей приостановлена администратором. Уже загруженные модели доступны.');
  const has = re => list.find(f => re.test(f.name));
  const js = has(/\.json$/i);
  if (js) return saveKonturJson(js, prog);
  if (has(/\.(dae|glb|gltf)$/i)) return saveSketchup(list, prog);
  const obj = has(/\.obj$/i);
  if (obj) return /#\s*File units\s*=/i.test(await obj.slice(0, 4000).text()) ? saveSketchup(list, prog) : savePro100(list, prog);
  const b = list[0] ? list[0].name : '';
  const b3 = has(/\.b3d$/i);
  if (b3) return saveB3d(b3, prog);
  if (/\.skp$/i.test(b)) throw new Error('Файл .skp сайт не читает. В SketchUp: Файл → Экспорт → 3D-модель → COLLADA (.dae), и загрузите .dae.');
  if (/\.(sto|pro|p100)$/i.test(b)) throw new Error('Проект PRO100 сайт не читает. В PRO100: Файл → Экспорт → OBJ…, и загрузите .obj и .mtl.');
  throw new Error('Этот формат не поддерживается. Подходят: .b3d (Базис), .json (KONTUR), .dae, .obj (+ .mtl), .glb.');
}
function fileDialog() {
  if (!me) return dialog(`<h2>Загрузить файл модели</h2><p class="muted">Войдите в аккаунт — модель сохранится в «Мои работы».</p>${authForm()}`,
    box => bindAuth(box, () => { closeDialog(); fileDialog(); }));
  const MAIN = /\.(json|b3d|dae|obj|glb|gltf)$/i, PIC = /\.(jpe?g|png|bmp|gif|webp|tga)$/i;
  dialog(`<div class="help p100">
    <h2>Загрузить файл модели</h2>
    <p class="muted">Если программа-помощник не подходит — загрузите файл модели сами. Подходят:</p>
    <ul>
      <li><b>.b3d</b> — модель Базис-Мебельщика: детали, кромка, пазы, отверстия, фурнитура и открывание читаются прямо из файла. Цветов материалов в нём нет — сайт подберёт их по названию, точные цвета отправляет скрипт KONTUR.</li>
      <li><b>.json</b> — файл KONTUR из Базиса. Скрипт выгрузки сохраняет копию каждой модели в папке <b>%APPDATA%\\BazisQR\\models</b> — пригодится, если отправка не прошла.</li>
      <li><b>.dae</b> (COLLADA), <b>.glb</b> / <b>.gltf</b> — из SketchUp и других 3D-программ.</li>
      <li><b>.obj</b> + <b>.mtl</b> — из PRO100 (Файл → Экспорт → OBJ) или SketchUp.</li>
    </ul>
    <p class="muted">Текстуры (картинки .jpg, .png) добавьте вместе с файлом или перетащите всю папку экспорта. Файлы <b>.skp</b> и проекты PRO100 сайт не читает — их нужно экспортировать.</p>
    <div class="p100drop" id="anyDrop">Перетащите сюда файл модели (или папку экспорта)</div>
    <label class="p100f"><span>…или выберите файлы</span><input type="file" id="anyFiles" multiple accept=".json,.dae,.obj,.mtl,.glb,.gltf,.bin,.jpg,.jpeg,.png,.bmp,.webp,.tga,.b3d,.skp"></label>
    <p class="muted" id="anyMsg"></p>
    <div class="p100bar" hidden><i></i></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap"><button class="btn ghost" id="anyAtt" hidden>${ICON.down}<span>Приложить к файлу</span></button><button class="btn" id="anyGo" disabled>${ICON.down}<span>Загрузить</span></button></div>
  </div>`, box => {
    const files = box.querySelector('#anyFiles'), go = box.querySelector('#anyGo'), att = box.querySelector('#anyAtt');
    const msg = box.querySelector('#anyMsg'), bar = box.querySelector('.p100bar'), drop = box.querySelector('#anyDrop');
    let dropped = [];
    const all = () => [...files.files, ...dropped];
    const ready = () => {
      const a = all(), m = a.filter(f => MAIN.test(f.name));
      go.disabled = !a.length;
      const b3 = m.length === 1 && /\.b3d$/i.test(m[0].name);       // файл Базиса: построить модель или приложить к готовой
      att.hidden = !(KAPP && b3); go.lastElementChild.textContent = b3 ? 'Создать 3D-модель' : 'Загрузить';
      msg.textContent = m.length ? `Найдено: ${m.map(f => f.name).join(', ')}${a.some(f => PIC.test(f.name)) ? ' · текстур: ' + a.filter(f => PIC.test(f.name)).length : ''}`
        : a.length ? 'Нет файла модели (.b3d, .json, .dae, .obj, .glb) — нажмите «Загрузить», чтобы узнать, что делать с этим файлом.' : '';
    };
    files.onchange = ready;
    att.onclick = () => { const f = all().find(x => /\.b3d$/i.test(x.name)); if (f) { closeDialog(); import('./kapp.js').then(m => m.attachB3d(f)); } };
    const walk = ent => new Promise(res => {
      if (ent.isFile) return ent.file(f => res([f]), () => res([]));
      const rd = ent.createReader(), acc = [];
      const next = () => rd.readEntries(async es => {
        if (!es.length) return res((await Promise.all(acc.map(walk))).flat());
        acc.push(...es); next();
      }, () => res([]));
      next();
    });
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
    drop.ondragleave = () => drop.classList.remove('on');
    drop.ondrop = async e => {
      e.preventDefault(); drop.classList.remove('on');
      const ents = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
      dropped = [...dropped, ...(ents.length ? (await Promise.all(ents.map(walk))).flat() : [...e.dataTransfer.files])];
      drop.textContent = 'Добавлено файлов: ' + dropped.length + ' (можно добавить ещё)';
      ready();
    };
    go.onclick = async () => {
      go.disabled = true; bar.hidden = false;
      const prog = (t, k) => { msg.textContent = t; bar.firstChild.style.width = Math.round(k * 100) + '%'; };
      try { await saveAnyFile(all(), prog); }
      catch (e) { msg.textContent = 'Ошибка: ' + (e && e.message || e); go.disabled = false; bar.hidden = true; }
    };
  });
}

// Кнопка «KONTUR ▶ на сайт» в SketchUp (script/sketchup/KONTUR.rbz) открывает эту страницу (?skp=1) в своём окне.
// Страница зовёт sketchup.ready(), расширение выгружает .dae с текстурами и шлёт файлы кусками base64
// в window.konturSkp.put(); по done() — тот же разбор, что «Из SketchUp», сохранение и показ модели.
// Окно SketchUp забывает вход при закрытии программы (хранилище браузера внутри него не сохраняется),
// поэтому расширение (1.1+) держит refresh-токен в файле: отдаёт его странице (session) и
// записывает новый после каждого входа и обновления токена (save_session).
let skpTried = false;
function skpKeepSession(su) {
  if (typeof su.save_session !== 'function') return;
  const put = s => { if (s && s.refresh_token) su.save_session(JSON.stringify({ refresh: s.refresh_token })); };
  api.session().then(put).catch(() => {});
  api.onAuth(put);
}
function sketchupBridge() {
  const su = window.sketchup;
  if (!su) { home(); return; }
  if (!me && !skpTried && typeof su.session === 'function') {
    skpTried = true;
    window.konturSkp = { async session(raw) {
      let t = '';
      try { t = JSON.parse(raw || '{}').refresh || ''; } catch { t = ''; }
      if (t) { try { await api.sb.auth.refreshSession({ refresh_token: t }); } catch { /* токен устарел — войдут заново */ } await refreshMe(); }
      sketchupBridge();
    } };
    su.session();
    return;
  }
  if (!me) {
    $('#home').hidden = false;
    dialog(`<h2>KONTUR для SketchUp</h2><p class="muted">Войдите в аккаунт KONTUR один раз — дальше модели будут сохраняться в «Мои работы» одной кнопкой.</p>${authForm()}`,
      box => bindAuth(box, () => { closeDialog(); location.reload(); }));
    return;
  }
  skpKeepSession(su);
  $('#home').hidden = false; home();
  dialog(`<div class="help p100"><h2>Отправка из SketchUp</h2>
    <p class="muted" id="skpMsg">Выгружаю модель из SketchUp…</p>
    <div class="p100bar"><i></i></div></div>`, box => {
    const msg = box.querySelector('#skpMsg'), bar = box.querySelector('.p100bar i');
    const prog = (t, k) => { msg.textContent = t; bar.style.width = Math.round(k * 100) + '%'; };
    const parts = new Map(), files = [];
    window.konturSkp = {
      put(name, b64, last) {
        const a = parts.get(name) || []; a.push(b64); parts.set(name, a);
        if (!last) return;
        const bin = atob(a.join('')), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        files.push(new File([u], name)); parts.delete(name);
        prog('Получено файлов: ' + files.length, 0.05);
      },
      async done(total, key) {
        try { await saveSketchup(files, prog, key); }
        catch (e) { prog('Ошибка: ' + (e && e.message || e), 0); }
      },
      fail(t) { prog('Ошибка в SketchUp: ' + t, 0); }
    };
    su.ready();
  });
}

async function home() {
  $('#home').hidden = false;
  if (!W) {
    if (me) return params.get('my') ? myWorks() : startPage();
    landing(); return;
  }
  $('#home').innerHTML = `<div class="doc"><div class="loading" style="position:static;padding:80px">${DOTS}</div></div>`;
  let list = [];
  try { list = await (await fetch(`models/${W}/index.json`, { cache: 'no-cache' })).json(); } catch { list = []; }
  list.sort((x, y) => +new Date(y.date) - +new Date(x.date));
  const draw = q => {
    const rows = list.filter(m => !q || (m.name + ' ' + (m.order || '')).toLowerCase().includes(q));
    $('#mGrid').innerHTML = rows.map((m, i) => mcard(W, m, i)).join('') || '<p class="muted">Ничего не найдено.</p>';
  };
  $('#home').innerHTML = `<div class="doc"><div class="homehead"><div><small>Папка ${esc(W.replace(/-[a-z0-9]{8}$/, '').toUpperCase())}</small><h1>Работы</h1></div>
      <span class="muted">${list.length} мод.</span><span class="sp"></span><a class="btn ghost sm" href="script/KONTUR_Выгрузка.js" download="KONTUR_Выгрузка.js" title="Скрипт выгрузки для Базиса">${ICON.down}<span>Скрипт для Базиса</span></a>${list.length > 3 ? '<input id="mSearch" type="search" placeholder="Поиск по названию или заказу">' : ''}</div>
    ${list.length ? '<div class="mlist" id="mGrid"></div>' : `<div class="empty">${LOGO.replace('spinner', 'spinner" style="animation:none')}<p>Пока нет моделей.<br>Запустите в Базисе скрипт «KONTUR_Выгрузка».</p></div>`}</div>`;
  if (list.length) draw('');
  if ($('#mSearch')) $('#mSearch').oninput = e => draw(e.target.value.trim().toLowerCase());
}


// ------------------------------------------------------------ тема
function effectiveTheme() {
  const t = document.documentElement.dataset.theme;
  if (t === 'light' || t === 'dark') return t;
  return 'dark';                                       // основная тема — тёмная
}
// Оформление хранится в атрибутах <html>: data-theme (light|dark), data-neon (on|off — свой для каждой темы),
// data-ui (icons — значки, text — надписи, both — оба). Начальные значения ставит скрипт в <head> index.html.
const LS = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* приватный режим */ } }, del: k => { try { localStorage.removeItem(k); } catch { /* ok */ } } };
const neonOn = t => LS.get('bqr-neon-' + t) !== '0';   // по умолчанию неон включён
const HEX = /^#[0-9a-f]{6}$/i;
function applyStyle() {
  const d = document.documentElement, t = effectiveTheme();
  d.dataset.neon = neonOn(t) ? 'on' : 'off';
  const pg = LS.get('bqr-bgpage-' + t), sc = LS.get('bqr-scroll');   // свой фон страниц (у каждой темы свой) и цвет прокрутки
  if (HEX.test(pg || '')) { d.dataset.pg = '1'; d.style.setProperty('--pg', pg); }
  else { delete d.dataset.pg; d.style.removeProperty('--pg'); }
  if (HEX.test(sc || '')) d.style.setProperty('--scroll', sc); else d.style.removeProperty('--scroll');
  const bg = LS.get('bqr-bg3d');                         // свой фон 3D (и рендера); нет — как в теме
  if (bg && /^#[0-9a-f]{6}$/i.test(bg)) { d.style.setProperty('--bg3d', bg); d.style.setProperty('--bg3d-base', bg); }
  else { d.style.removeProperty('--bg3d'); d.style.removeProperty('--bg3d-base'); }
  const ui = LS.get('bqr-ui'); d.dataset.ui = ui === 'text' || ui === 'icons' ? ui : 'both';   // по умолчанию значки и надписи
  if (viewer) viewer.updateTheme();
  requestAnimationFrame(() => { moveTabInd(); moveSegInd(); });
  syncStylePop();
}
function setTheme(next, save = true) {
  document.documentElement.dataset.theme = next;
  if (save) LS.set('bqr-theme', next);
  themeLabel(); applyStyle();
}
function themeLabel() {
  document.querySelectorAll('#themeSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === effectiveTheme()));
}
function syncStylePop() {
  document.querySelectorAll('.nybtn').forEach(b => { b.classList.toggle('on', NY.nyOn()); b.setAttribute('aria-pressed', NY.nyOn()); });
  const pop = $('#stylePop'); if (!pop) return;
  const t = effectiveTheme(), d = document.documentElement;
  pop.querySelectorAll('#stTheme button').forEach(b => b.classList.toggle('on', b.dataset.v === t));
  pop.querySelectorAll('#stUi button').forEach(b => b.classList.toggle('on', b.dataset.v === d.dataset.ui));
  $('#stNeon').classList.toggle('on', d.dataset.neon === 'on');
  $('#stNyRow').hidden = !NY.nySeason(); $('#stNy').classList.toggle('on', NY.nyOn());
  $('#stMeb').classList.toggle('on', MEB.mebelOn()); $('#stMebP').value = MEB.mebelPow(); $('#stMebR').hidden = !MEB.mebelOn();
  $('#stNeon span').textContent = t === 'dark' ? 'В тёмной теме' : 'В светлой теме';
  const cur = getComputedStyle(d).getPropertyValue('--neon').trim().toLowerCase();
  pop.querySelectorAll('#stPal button').forEach(b => b.classList.toggle('on', b.dataset.c === cur));
  const cc = $('#stPal input'); if (cc && NEON_RE.test(cur)) cc.value = cur;
  const bg = LS.get('bqr-bg3d') || '';
  pop.querySelectorAll('#stBg button').forEach(b => b.classList.toggle('on', b.dataset.c === bg));
  const bi = $('#stBg input'); if (bi && bg) bi.value = bg;
  for (const [sel, key] of [['#stPg', 'bqr-bgpage-' + t], ['#stSc', 'bqr-scroll']]) {
    const cur = LS.get(key) || '', inp = $(sel + ' input');
    pop.querySelectorAll(sel + ' button').forEach(b => b.classList.toggle('on', b.dataset.c === cur));
    if (inp && cur) inp.value = cur;
  }
}
const BG3D = ['', '#ffffff', '#eef0f3', '#e4dccf', '#9aa3ad', '#2b2f36', '#000000'];
const BGPAGE = ['', '#000000', '#0d0716', '#0c1220', '#1b1d22', '#ffffff', '#f3eefb', '#efe9e1'];
// Размер нижней панели 3D (.dock) в процентах; у телефона и у широкого экрана — свой.
const dockKey = () => innerWidth > 760 ? 'w' : 'n';
const dockMax = () => innerWidth > 760 ? 180 : 130;
const dockSize = () => { const v = +(store.get('bqr-dock-size', {}) || {})[dockKey()]; return v >= 60 ? Math.min(v, dockMax()) : 100; };
function applyDock() {
  const v = dockSize();
  document.documentElement.style.setProperty('--dz', v / 100);
  document.querySelectorAll('.dkv, #stDkV').forEach(b => { b.textContent = v + '%'; });
  const r = $('#stDk'); if (r) { r.max = dockMax(); r.value = v; }
  applyLayout();
}
function setDock(v) { store.set('bqr-dock-size', { ...store.get('bqr-dock-size', {}), [dockKey()]: Math.max(60, Math.min(dockMax(), v)) }); applyDock(); }
document.addEventListener('click', e => { const b = e.target.closest('.dksz [data-dz]'); if (b) setDock(+b.dataset.dz ? dockSize() + 10 * b.dataset.dz : 100); });
addEventListener('resize', applyDock);
// Меню «три полоски» в шапке: уведомления, поддержка, справка, язык, оформление, темы.
function topMenu(on) {
  const m = $('#topMenu'), b = $('#menuBtn'); if (!m || !b) return;
  m.hidden = !on; b.classList.toggle('on', on); b.setAttribute('aria-expanded', on ? 'true' : 'false');
  if (!on) return;
  const r = b.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(r.right, innerWidth - 8) - m.offsetWidth) + 'px'; m.style.top = r.bottom + 8 + 'px';
}
function initTopMenu() {
  const m = $('#topMenu'), b = $('#menuBtn'); if (!m || !b) return;
  b.onclick = () => topMenu(m.hidden);
  m.addEventListener('click', e => { if (e.target.closest('#topMenu > button')) topMenu(false); }, true);   // язык и тема меню не закрывают
  document.addEventListener('pointerdown', e => { if (!m.hidden && !e.target.closest('#topMenu, #menuBtn')) topMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') topMenu(false); });
  addEventListener('resize', () => topMenu(false));
}
function initTheme() {
  themeLabel(); initTopMenu(); applyDock();
  $('#themeSeg').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) setTheme(b.dataset.v); };
  // Панель «Оформление»: тема, неон вкл/выкл (отдельно для светлой и тёмной), цвет неона, значки/надписи.
  const pop = $('#stylePop'), sb = $('#styleBtn');
  if (pop && sb) {
    $('#stPal').innerHTML = NEONS.map(c => `<button type="button" data-c="${c}" style="--c:${c}" title="Неон ${c}"></button>`).join('') +
      '<input type="color" title="Свой цвет неона">';
    sb.onclick = e => { e.stopPropagation(); pop.hidden = !pop.hidden; sb.classList.toggle('on', !pop.hidden); syncStylePop(); };
    document.addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !sb.contains(e.target)) { pop.hidden = true; sb.classList.remove('on'); } });
    $('#stDk').oninput = e => setDock(+e.target.value);
    $('#stTheme').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) setTheme(b.dataset.v); };
    $('#stUi').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) { LS.set('bqr-ui', b.dataset.v); applyStyle(); } };
    $('#stNy').onclick = () => { NY.setNy(!NY.nyOn()); syncStylePop(); };
    $('#stMeb').onclick = () => { MEB.setMebel(!MEB.mebelOn()); syncStylePop(); };
    $('#stMebP').oninput = e => MEB.setMebelPow(+e.target.value);
    $('#stNeon').onclick = () => { const t = effectiveTheme(); LS.set('bqr-neon-' + t, neonOn(t) ? '0' : '1'); applyStyle(); };
    // Свой выбор цвета — главный: запоминаем на устройстве и (если вошли) в аккаунте, чтобы на всех страницах был один стиль.
    let saveT = 0;
    const pickNeon = c => { setNeon(c, true); syncStylePop(); clearTimeout(saveT); if (me) saveT = setTimeout(() => api.setMyNeon(c).then(() => { me.brand_neon = c; }).catch(() => {}), 600); };
    $('#stPal').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) pickNeon(b.dataset.c); };
    $('#stPal input').oninput = e => pickNeon(e.target.value);
    $('#stBg').innerHTML = BG3D.map(c => `<button type="button" data-c="${c}" class="${c ? '' : 'auto'}" style="--c:${c || 'transparent'}" title="${c ? 'Фон ' + c : 'Как в теме'}"></button>`).join('') +
      '<input type="color" title="Свой цвет фона">';
    const pickBg = c => { if (c) LS.set('bqr-bg3d', c); else LS.del('bqr-bg3d'); applyStyle(); };
    $('#stBg').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) pickBg(b.dataset.c); };
    $('#stBg input').oninput = e => pickBg(e.target.value);
    // Фон страниц. Светлый цвет включает светлую тему, тёмный — тёмную: иначе текст не прочитать.
    $('#stPg').innerHTML = BGPAGE.map(c => `<button type="button" data-c="${c}" class="${c ? '' : 'auto'}" style="--c:${c || 'transparent'}" title="${c ? 'Фон ' + c : 'Как в теме'}"></button>`).join('') +
      '<input type="color" title="Свой цвет фона">';
    const pickPg = c => {
      if (!c) { LS.del('bqr-bgpage-' + effectiveTheme()); return applyStyle(); }
      const n = parseInt(c.slice(1), 16), lum = ((n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114) / 255;
      const t = lum < .5 ? 'dark' : 'light';
      LS.set('bqr-bgpage-' + t, c);
      if (t !== effectiveTheme()) setTheme(t); else applyStyle();
    };
    $('#stPg').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) pickPg(b.dataset.c); };
    $('#stPg input').oninput = e => pickPg(e.target.value);
    // Полоса прокрутки: по умолчанию — цвет неона.
    $('#stSc').innerHTML = ['', ...NEONS.slice(1), '#8a8a8a'].map(c => `<button type="button" data-c="${c}" style="--c:${c || 'var(--neon)'}" title="${c ? 'Цвет ' + c : 'Как неон'}"></button>`).join('') +
      '<input type="color" title="Свой цвет прокрутки">';
    const pickSc = c => { if (c) LS.set('bqr-scroll', c); else LS.del('bqr-scroll'); applyStyle(); };
    $('#stSc').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) pickSc(b.dataset.c); };
    $('#stSc input').oninput = e => pickSc(e.target.value);
  }
  applyStyle();
  initTips();
}

// Подсказки при наведении: текст из title, показываем сразу и красиво (вместо медленной системной).
// На время показа title переносится в data-tip, потом возвращается (переводчик i18n работает с title).
function initTips() {
  const tip = $('#tip'); if (!tip || !matchMedia('(hover: hover)').matches) return;
  let cur = null, timer = 0;
  const hide = () => {
    clearTimeout(timer); tip.hidden = true; tip.classList.remove('show');
    if (cur && cur.dataset.tip != null) { cur.setAttribute('title', cur.dataset.tip); delete cur.dataset.tip; }
    cur = null;
  };
  const show = el => {
    const text = el.dataset.tip; if (!text) return;
    tip.textContent = text; tip.hidden = false; tip.style.left = '0'; tip.style.maxWidth = innerWidth > 900 && el.closest('#tabMenu') ? '250px' : '';
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 10;
    if (y + h > innerHeight - 8) y = r.top - h - 10;
    const menu = el.closest('#tabMenu');               // открытый список документов: подсказка справа от него, строки не закрывает
    if (menu) {
      const m = menu.getBoundingClientRect();
      x = m.right + 10 + w <= innerWidth - 8 ? m.right + 10 : m.left - w - 10;
      y = Math.max(8, Math.min(innerHeight - h - 8, r.top + r.height / 2 - h / 2));
    }
    x = Math.max(8, Math.min(innerWidth - w - 8, x));
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    requestAnimationFrame(() => tip.classList.add('show'));
  };
  document.addEventListener('pointerover', e => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest && e.target.closest('[title]:not(canvas):not(.lbl), [data-tip]');
    if (el === cur) return;
    hide();
    if (!el || el.closest('#tip')) return;
    cur = el;
    if (el.hasAttribute('title')) { el.dataset.tip = el.getAttribute('title'); el.removeAttribute('title'); }
    timer = setTimeout(() => show(el), 280);
  });
  document.addEventListener('pointerdown', hide, true);
  addEventListener('scroll', hide, true);
  addEventListener('blur', hide);
}

// ------------------------------------------------------------ вкладки
// Ползунок под активной кнопкой (вкладки, «Цвет/Рентген»).
function moveInd(wrap, ind, pad = 0) {
  const b = wrap && wrap.querySelector('button.on');
  if (!b || !ind) return;
  ind.style.width = b.offsetWidth + 'px';
  ind.style.transform = `translateX(${b.offsetLeft - pad}px)`;
}
const moveTabInd = () => moveInd($('#tabs'), $('#tabInd'));
const moveSegInd = () => moveInd($('#modeSeg'), $('#modeSeg .segind'), 3);
addEventListener('resize', () => { moveTabInd(); moveSegInd(); });
if (document.fonts) document.fonts.ready.then(() => { moveTabInd(); moveSegInd(); });

// «Смета» — для вошедших в своих моделях (админ — в любой); клиентам по ссылке её нет.
function isAdmin() { return !!(me && me.role === 'admin'); }
const canSmeta = () => !!(me && !CLIENT && !params.get('s') && (isAdmin() || (model && model.ownerId === me.id)));
// «Чертёж», «Бланк малярки» и «ТЗ на шпонирование» — тоже только владельцу и админу, по ссылкам их нет
const OWN_TABS = ['draw', 'paint', 'veneer'];
function smetaVisible() {
  document.querySelectorAll('#tabMenu [data-own]').forEach(x => { x.hidden = !canSmeta(); });
  const b = document.querySelector('#tabs [data-tab=smeta]'); if (b) b.hidden = !canSmeta();
  if (model && !canSmeta() && (current === 'smeta' || OWN_TABS.includes(current))) showTab('3d');
  moveTabInd();
}
const TAB_BTNS = '#tabs [data-tab], #tabMenu [data-tab]';
// Вкладки с документами спрятаны за «⋮»; список открывается под кнопкой.
function tabMenu(on) {
  const m = $('#tabMenu'), b = $('#tabMore');
  m.hidden = !on; b.setAttribute('aria-expanded', on ? 'true' : 'false');
  if (!on) return;
  const r = b.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight, side = innerWidth > 900 && matchMedia('(hover: hover)').matches ? 270 : 8;   // справа — место под подсказку
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - w - side)) + 'px';
  m.style.top = (r.bottom + 8 + h > innerHeight && r.top > h + 16 ? r.top - h - 8 : r.bottom + 8) + 'px';
}
// Учёт в документах, раскрое, ЧПУ и смете — по галочкам в свойствах объектов Базиса (js/useflags.js)
const docM = () => useModel(model, USE.doc);
const USE_TAB = { parts: 1, spec: 1, assembly: 1, check: 1, labels: 1, detail: 1, glass: 1, mirror: 1, cut: 2, smeta: 8, draw: 1, paint: 1, veneer: 1 };
function syncUse(t) {
  if (viewer) { const m = docM(); viewer.docModel = m === model ? null : m; viewer.docSkip = m === model ? null : new Set((model.parts || []).filter(p => p.no & USE.doc)); }
  let el = $('#useNote'); if (el) el.remove();
  const h = USE_TAB[t] ? useNote(model, USE_TAB[t], esc) : ''; if (!h) return;
  el = document.createElement('div'); el.id = 'useNote'; el.className = 'usenote noprint'; el.innerHTML = h; $('#tab-' + t).before(el);
  el.onclick = e => { const b = e.target.closest('[data-useall]'); if (b) { setUseAll(model, b.dataset.useall === '1'); showTab(current); } };
}
// Модуль редкой вкладки грузится при первом открытии
// Для «Печати»: есть ли в модели что писать в бланк (строки, добавленные вручную, тоже считаются)
const blankHas = k => { try { return Object.entries(blankCtx().get() || {}).some(([n, b]) => (n === k || n.startsWith(k + '@')) && b && ((b.add || []).length || (b.on || []).length)); } catch { return false; } };
const noBlank = k => !blankHas(k) && !docM().parts.some(p => kindOf(model, p) === k);
const noFinish = k => { try { return !blankHas(k) && !FIN.finishParts(docM(), k, blankCtx().get()).length; } catch { return false; } };
let FIN = null;
async function lazyTab(t, file, fn) {
  const el = $('#tab-' + t), M0 = model; if (!el.innerHTML) el.innerHTML = '<p class="muted">Готовлю…</p>';
  try { const m = await import(file); if (t === 'print' && !FIN) FIN = await import('./finishblank.js'); await new Promise(r => setTimeout(r, 30)); if (current === t && model === M0) fn(m, el); }
  catch (e) { console.warn(t, e); el.innerHTML = '<p class="muted">Не получилось открыть вкладку. Обновите страницу.</p>'; }
}
function showTab(t) {
  if (CLIENT) t = '3d';
  if ((t === 'smeta' || OWN_TABS.includes(t)) && !canSmeta()) t = '3d';
  const changed = current !== t;
  current = t; docFull(true);
  document.querySelectorAll(TAB_BTNS).forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  { const inMenu = document.querySelector(`#tabMenu [data-tab="${t}"]`), more = $('#tabMore');
    more.classList.toggle('on', !!inMenu); more.querySelector('.tx').textContent = inMenu ? inMenu.textContent.trim() : ''; tabMenu(false); }
  moveTabInd();
  document.querySelectorAll('.page').forEach(s => {
    s.hidden = s.id !== 'tab-' + t;
    if (!s.hidden && changed) { s.classList.remove('enter'); void s.offsetWidth; s.classList.add('enter'); }
  });
  if (t === '3d' && viewer) viewer.resize();
  syncUse(t);
  if (t === 'parts') renderParts();
  if (t === 'spec') renderSpec();
  if (t === 'smeta') renderSmeta($('#tab-smeta'), useModel(model, USE.est), { toast, dialog, brand: (MB && MB.name) || (me && me.brand_name) || '' });
  if (t === 'assembly') renderAssembly($('#tab-assembly'), docM(), viewer, { author: (me && me.login) || model.ownerName || 'KONTUR',
    logo: drawLogo(), partUrl, url: modelUrl(false), build: b => modelUrl(false) + '&build=' + encodeURIComponent(b), block: b => modelUrl(false) + '&block=' + encodeURIComponent(b), inblock: b => modelUrl(false) + '&inblock=' + encodeURIComponent(b), tab: x => showTab(x),
    render: getRender, renderUrl: modelUrl(false) + '&render=1', photo: () => openPhotoRender() });
  if (t === 'check') renderCheck();
  if (t === 'labels') renderLabels();
  if (t === 'detail') renderDetail($('#tab-detail'), docM(), { logo: drawLogo() || 'base', partUrl, detUrl: CLIENT ? '' : modelUrl(false) + '&tab=detail', check: {
    get: () => store.get(ckKey(), {}),
    toggle: (ns, on) => { const c = store.get(ckKey(), {}); for (const n of ns) { if (on) c[n] = Date.now(); else delete c[n]; } store.set(ckKey(), c); if (current === 'check') refreshCheck(); },
  } });
  if (t === 'glass') renderGlass($('#tab-glass'), docM(), blankCtx());
  if (t === 'mirror') renderMirror($('#tab-mirror'), docM(), blankCtx());
  if (t === 'cut') renderCut();
  if (t === 'draw') lazyTab(t, './drawsheet.js', (m, el) => m.renderDrawing(el, docM(), viewer, { url: modelUrl(false), render: getRender, putRender, toast, author: (BRAND && BRAND.author) || '', firm: MB && MB.name || '', logo: drawLogo() || 'base', photo: () => openPhotoRender() }));
  if (t === 'paint') lazyTab(t, './finishblank.js', (m, el) => m.renderFinish(el, docM(), 'paint', { ...blankCtx(), toast }));
  if (t === 'print') lazyTab(t, './docprint.js', (m, el) => m.renderPrint(el, { name: [model.name, model.order].filter(Boolean).join(' · '), toast, native: !!(window.KonturAndroid && window.KonturAndroid.print), show: showTab, active: k => current === k,
    tabs: () => [...document.querySelectorAll(TAB_BTNS)].filter(b => !b.hidden && !['3d', 'parts', 'print'].includes(b.dataset.tab)).map(b => b.dataset.tab),
    empty: k => k === 'glass' || k === 'mirror' ? noBlank(k) : k === 'paint' || k === 'veneer' ? noFinish(k) : false }));
  if (t === 'veneer') lazyTab(t, './finishblank.js', (m, el) => m.renderFinish(el, docM(), 'veneer', { ...blankCtx(), toast }));
  const u = new URL(location.href);
  if (t === '3d') u.searchParams.delete('tab'); else u.searchParams.set('tab', t);
  history.replaceState(null, '', u);
  if (window.__seUpd) { window.__seUpd(); setTimeout(window.__seUpd, 300); }
}

function blockOptions(sel, val) {
  const n = new Map();
  for (const p of model.own) n.set(p.block, (n.get(p.block) || 0) + 1);
  sel.innerHTML = `<option value="">Все блоки</option>` + model.blocks.map(b =>
    `<option value="${esc(b)}"${b === val ? ' selected' : ''}>${esc(b)} · ${n.get(b) || 0} дет.</option>`).join('');
}

// ------------------------------------------------------------ карточка детали
function partCard(p) {
  const card = $('#card');
  if (!p) { card.hidden = true; return; }
  if (TEX) { card.hidden = true; TEX.pick(p); return; }       // открыты «Материалы» — нажатие на деталь выбирает её там
  const ed = edgesOf(p);
  const emat = [...new Set(ed.map(e => e.mat + (e.t ? ' ' + fmt(e.t) : '')))].join(', ');
  const chk = store.get('bqr-check-' + wq + model.id, {});
  const sw = m => { const i = (model.mats || {})[m]; return i ? `<i style="background:${i.tex ? `url(${i.tex})` : i.c || '#ccc'};background-size:cover"></i>` : '<i></i>'; };
  if (CLIENT && !p.buy) {
    card.innerHTML = `<div class="ch"><b>${esc(p.name || p.label)}</b><button class="x" data-act="close">✕</button></div>
      <div class="cd">${fmtL(p.L)} × ${fmtL(p.W)} × ${fmtL(p.t)}${uSfx()}</div>
      <div><span class="chip">${sw(p.mat)}${esc(p.mat)}</span></div>
      <div class="cb"><button data-act="ghost">${viewer.ghost ? 'Показать все' : 'Только она'}</button>${moverBtn(p)}<button data-act="hide">Скрыть</button>${noteSrc() ? '<button data-act="note">Заметка</button>' : ''}</div>${manualBox(p)}${opBox(p)}`;
  } else if (p.buy) {
    const f = model.furn[p.fi] || {};
    card.innerHTML = `<div class="ch"><b>Фурнитура</b><button class="x" data-act="close">✕</button></div><div class="cn">${f.kit && f.kit.length ? kitOpen([f]).map(x => esc(x.name) + (x.q > 1 ? ` — ${x.q} шт.` : '')).join('<br>') : esc(f.name || p.name)}</div>${kitText({ el: f.el }) ? `<div class="cm">${esc(kitText({ el: f.el }))}</div>` : ''}<div class="cm">${esc(p.mat)}</div><div class="cb">${moverBtn(p)}<button data-act="hide">Скрыть</button></div>${opBox(p)}`;
  } else {
    card.innerHTML = `<div class="ch"><span class="num">${p.n}</span><b>${esc(p.label)}</b>${chk[p.n] ? '<span class="ok">✓ есть</span>' : ''}<button class="x" data-act="close">✕</button></div>
      ${p.des && p.name && p.des !== p.name ? `<div class="cm">${esc(p.name)}</div>` : ''}
      <div class="cd">${fmtL(p.L)} × ${fmtL(p.W)} × ${fmtL(p.t)}${uSfx()}</div>
      <div><span class="chip">${sw(p.mat)}${esc(p.mat)}</span></div>${viewer.matName(p) ? `<div class="cm">На 3D: ${esc(viewer.matName(p))}</div>` : ''}
      <div class="cm">Кромка: ${esc(emat || 'нет')}</div>
      <div class="cm">Блок: ${esc(p.block)}${p.group && p.group !== p.block ? ' / ' + esc(p.group) : ''} · отверстий: ${p.holes.length}${p.cuts ? ' · пазов: ' + p.cuts.length : ''}</div>${p.no ? `<div class="cm">⚙ ${esc(offText(p))}</div>` : ''}
      <div class="cb">${hasDrill(p) ? '<button data-act="drill" class="drillbtn">Показать присадку</button>' : ''}<button data-act="draw">Чертёж</button><button data-act="tex">Материал</button><button data-act="ghost">${viewer.ghost ? 'Показать все' : 'Только она'}</button>${moverBtn(p)}<button data-act="hide">Скрыть</button>${!chk[p.n] ? '<button data-act="mark">Отметить ✓</button>' : ''}${noteSrc() ? '<button data-act="note">Заметка</button>' : ''}</div>${manualBox(p)}${opBox(p)}`;
  }
  if (card.hidden) { card.hidden = false; } else card.animate([{ opacity: .4, transform: 'scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 250, easing: 'ease-out' });
  card.onclick = e => {
    const a = e.target.dataset.act; if (!a) return;
    if (a === 'close') { viewer.select(null); partCard(null); }
    if (a === 'draw') openDrawing(p);
    if (a === 'tex') openTex(p);
    if (a === 'drill') openDrill(p);
    if (a === 'note') notesDialog(p);
    if (a === 'ghost') { viewer.select(p, { ghost: !viewer.ghost }); partCard(p); }
    if (a === 'mark') { markScanned(p.n); partCard(p); }
    if (a === 'hide') { viewer.select(null); partCard(null); viewer.setHidden([p], true); refreshTree(); toast(`Скрыто: ${esc(p.label || p.name)} · <u data-undo>вернуть</u>`, 4000); lastHidden = [p]; }
    if (a === 'mover') {
      const mi = viewer.manualInfo(p);
      if (mi) { viewer.setManual(p, { open: !mi.open }); animChanged(); partCard(p); }
      else { viewer.toggleMover(viewer.moverOf(p)); setTimeout(() => partCard(p), 50); }
    }
    if (a === 'mside') { viewer.setManual(p, { side: e.target.dataset.v }); animChanged(); partCard(p); }
    if (a === 'msign') { viewer.setManual(p, { deg: Math.abs(viewer.manualInfo(p).deg) * +e.target.dataset.v, open: true }); animChanged(); partCard(p); }
    if (a === 'mdeg') { viewer.setManual(p, { deg: +e.target.dataset.v * (viewer.manualInfo(p).deg < 0 ? -1 : 1), open: true }); animChanged(); partCard(p); }
    if (a === 'mreset') { viewer.clearManual(p); animChanged(); partCard(p); }
    if (a === 'dpct') { viewer.setDrawer(p, { pct: +e.target.dataset.v, play: true }); animChanged(); partCard(p); }
    if (a === 'dspd') { viewer.setDrawer(p, { spd: +e.target.dataset.v, play: true }); animChanged(); partCard(p); }
    if (a === 'dplay') viewer.setDrawer(p, { play: true });
    if (a === 'dflip') { if (!!viewer.drawerInfo(p).rev !== (e.target.dataset.v === '1')) viewer.setDrawer(p, { flip: true }); viewer.setDrawer(p, { play: true }); animChanged(); partCard(p); }
    if (a === 'dreset') { viewer.setDrawer(p, { reset: true }); animChanged(); partCard(p); }
  };
  const md = card.querySelector('[data-mdeg]');
  if (md) md.onchange = () => { const d = Math.max(-180, Math.min(180, Math.round(+md.value) || 0)); if (d) { viewer.setManual(p, { deg: d, open: true }); animChanged(); partCard(p); } };
  const op = card.querySelector('[data-op]');
  if (op) op.oninput = () => { viewer.setSee(p, op.value / 100); op.nextElementSibling.textContent = op.value + '%'; seeChanged(); };
}
function moverBtn(p) {
  const m = viewer && viewer.moverOf ? viewer.moverOf(p) : null;
  if (!m || m.manual) {
    const mi = viewer.manualInfo(p);
    if (mi && !mi.front && !mi.moved && CLIENT) return '';
    if (mi) return `<button data-act="mover">${mi.open ? 'Закрыть фасад' : mi.front ? 'Открыть фасад' : 'Открыть вручную'}</button>`;
  }
  if (!m) return '';
  const open = viewer.moverOpen(m);
  return `<button data-act="mover">${m.type === 'door' ? (open ? 'Закрыть дверь' : 'Открыть дверь') : (open ? 'Задвинуть ящик' : 'Выдвинуть ящик')}</button>`;
}

// Ручное открывание фасада без анимации из Базиса: сторона петель и угол.
const M_SIDES = [['left', 'Слева'], ['right', 'Справа'], ['top', 'Сверху'], ['bottom', 'Снизу']], M_DEG = [50, 60, 65, 83, 86, 90, 92, 94, 95, 100, 107, 110, 125, 155, 165, 170];
function manualBox(p) {
  const di = viewer.drawerInfo ? viewer.drawerInfo(p) : null;
  if (di) {                                                   // п.3 настройка выдвижения ящика
    const b = (act, v, t, on) => `<button data-act="${act}" data-v="${v}"${on ? ' class="on" aria-pressed="true"' : ''}>${t}</button>`;
    return `<div class="mo"><span>Выдвиж.</span><div class="seg2">${[40, 60, 80, 100, 120].map(v => b('dpct', v, v + '%', di.pct === v)).join('')}</div>
      <span>Скорость</span><div class="seg2">${[[0.5, 'медл.'], [1, 'обычн.'], [2, 'быстр.']].map(([v, t]) => b('dspd', v, t, di.spd === v)).join('')}</div>
      <span>Куда</span><div class="seg2">${b('dflip', 0, 'Вперёд', !di.rev)}${b('dflip', 1, 'Назад', di.rev)}</div>
      <span></span><div class="seg2">${b('dplay', 1, '▶ Показать')}${di.pct !== 100 || di.spd !== 1 ? b('dreset', 1, 'Сбросить') : ''}</div></div>`;
  }
  const mi = viewer.manualInfo(p);
  if (!mi || !(mi.front || mi.moved)) return '';
  const b = (act, v, t, on) => `<button data-act="${act}" data-v="${v}"${on ? ' class="on" aria-pressed="true"' : ''}>${t}</button>`;
  return `<div class="mo"><span>Петли</span><div class="seg2">${M_SIDES.map(([v, t]) => b('mside', v, t, mi.side === v)).join('')}</div>
    <span>Угол</span><div class="seg2 mdeg">${M_DEG.map(v => b('mdeg', v, v + '°', mi.moved && Math.abs(mi.deg) === v)).join('')}</div>
    <span>Куда</span><div class="seg2">${b('msign', 1, 'Наружу (+)', !mi.moved || mi.deg > 0)}${b('msign', -1, 'Внутрь (−)', mi.moved && mi.deg < 0)}</div>
    <span>Свой угол</span><label class="mownd"><input type="number" min="-180" max="180" step="1" value="${mi.moved ? mi.deg : ''}" placeholder="−90" data-mdeg>°</label>
    ${mi.saved ? `<span></span><div class="seg2">${b('mreset', 1, 'Сбросить')}</div>` : ''}</div>`;
}
// Прозрачность выбранной детали (у фасада и ящика — вместе со всем, что едет с ним).
function opBox(p) {
  const v = viewer.seeOf ? Math.round(viewer.seeOf(p) * 100) : 0;
  return `<label class="spdrow oprow" title="Прозрачность выбранной детали"><span>Прозрачность</span><input type="range" min="0" max="95" step="5" value="${v}" data-op><b>${v}%</b></label>`;
}

// ------------------------------------------------------------ скрыть объекты (дерево по пути из Базиса)
let lastHidden = null, objTree = null;
$('#toast').addEventListener('click', e => { if (e.target.dataset.undo !== undefined && lastHidden) { viewer.setHidden(lastHidden, false); lastHidden = null; refreshTree(); $('#toast').classList.remove('show'); } });
const EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function buildTree() {
  const real = treeRoot(model);                             // скрипт 4.32+: дерево Базиса как есть
  if (real) { let top = real; while (top.kids.size === 1 && !top.parts.length && !top.fast.size) top = [...top.kids.values()][0]; return top; }
  const root = { name: '', path: '', kids: new Map(), parts: [], all: [] };
  for (const p of model.parts) {
    let node = root; root.all.push(p);                       // п.2 все детали, как в структуре Базиса
    for (const seg of (p.path || '').split(' / ').map(x => x.trim()).filter(Boolean)) {
      if (!node.kids.has(seg)) node.kids.set(seg, { name: seg, path: node.path ? node.path + ' / ' + seg : seg, kids: new Map(), parts: [], all: [] });
      node = node.kids.get(seg); node.all.push(p);
    }
    node.parts.push(p);
  }
  // Один общий корень («Мебель») — сразу раскрываем.
  let top = root;
  while (top.kids.size === 1 && !top.parts.length) top = [...top.kids.values()][0];
  return top;
}
function nodeHtml(node, depth) {
  const rows = [], put = (o, h) => rows.push({ o: o ?? 0, h });      // у дерева Базиса строки стоят в его порядке
  [...node.kids.values()].forEach((k, i) => put(k.at, `<div class="onode" data-id="${depth}-${i}"><div class="orow" data-k="${i}"><button class="car${k.kids.size || k.parts.length ? '' : ' none'}">▶</button><span class="nm" title="${esc(k.name)}">${esc(k.name)}</span>${k.u ? '<em class="ounit" title="Сборочная единица Базиса">СЕ</em>' : ''}<small>${k.all.length}</small>${drawersIn(k.all).length || drawerLike(k) ? `<button class="odr-b" title="Выдвижение ящика: насколько и как быстро">⇥</button>` : ''}<button class="eye"></button></div><div class="odr" hidden></div><div class="okids" hidden></div></div>`));
  node.parts.forEach((p, i) => put(p._i, `<div class="onode"><div class="orow part" data-p="${i}"><button class="car none">▶</button><span class="nm" title="${esc(p.name)}">${p.n ? '№' + p.n + ' · ' : ''}${esc(p.name || p.label)}</span><button class="eye"></button></div></div>`));
  if (node.fast) [...node.fast].forEach(([n, q]) => put(1e9, `<div class="onode ofast"><span class="nm" title="${esc(n)}">⌀ ${esc(n)}</span><small>${q > 1 ? '× ' + q : ''}</small></div>`));
  return (node.fast ? rows.sort((a, b) => a.o - b.o) : rows).map(r => r.h).join('');
}
function bindTree(el, node) {
  el.querySelectorAll(':scope > .onode > .orow').forEach(row => {
    const target = row.dataset.k !== undefined ? [...node.kids.values()][+row.dataset.k] : node.parts[+row.dataset.p];
    row._t = target;
    const list = () => target.all || [target];
    row.querySelector('.eye').onclick = () => { const anyShown = list().some(p => !viewer.hidden.has(p)); viewer.setHidden(list(), anyShown); refreshTree(); };
    const dr = row.querySelector('.odr-b'), drBox = target.all ? row.parentElement.querySelector(':scope > .odr') : null;
    if (dr) dr.onclick = () => drawerPanel(drBox, target, drBox.hidden);
    row.querySelector('.nm').onclick = () => {
      if (target.all) {
        const kids = row.parentElement.querySelector(':scope > .okids'); toggleKids(row, kids, target);
        if (dr) drawerPanel(drBox, target, !kids.hidden);           // блок с ящиками — сразу настройка выдвижения
      }
      else { pick(target, { focus: true }); }
    };
    const car = row.querySelector('.car');
    if (target.all) car.onclick = () => toggleKids(row, row.parentElement.querySelector(':scope > .okids'), target);
  });
}
// п.3 Ящики блока в «Объектах»: по одной детали на каждый выдвижной ящик (купе тоже едет по прямой).
function drawersIn(list) {
  if (!viewer || !viewer.drawerInfo) return [];
  const seen = new Map();
  for (const p of list) {
    const m = viewer.moverOf(p);
    if (m && !seen.has(m) && (m.type === 'drawer' || m.type === 'slide') && !p.buy) seen.set(m, p);
  }
  return [...seen.values()];
}
// Блок похож на ящик, но в Базисе у него нет анимации — его можно сделать выдвижным вручную.
function drawerLike(node) {
  return !!node.path && DR_NAME.test(node.name) && node.all.some(p => !p.buy && p.m) && !node.all.some(p => { const m = viewer.moverOf && viewer.moverOf(p); return m && !m.manual; });
}
// Панель под строкой блока: выдвижение и скорость — сразу для всех ящиков блока; хранится как у детали (models.review.anim).
function drawerPanel(box, node, show) {
  if (!box) return;
  box.hidden = !show; if (!show) return;
  const ps = drawersIn(node.all);
  if (!ps.length) {
    if (!drawerLike(node)) { box.hidden = true; return; }
    box.innerHTML = `<p>В Базисе у этого ящика не задана анимация, поэтому он не выдвигается.</p><div class="mo"><span></span><div class="seg2"><button data-act="dmake">⇥ Сделать выдвижным</button></div></div>`;
    box.onclick = e => {
      if (!e.target.closest('[data-act=dmake]')) return;
      const ms = viewer.makeDrawers(node.all, node.path);
      if (!ms.length) { toast('Не нашёл в блоке фасад ящика'); return; }
      animChanged(); drawerPanel(box, node, true);
      for (const p of drawersIn(node.all)) viewer.setDrawer(p, { play: true });
    };
    return;
  }
  const inf = ps.map(p => viewer.drawerInfo(p)).filter(Boolean), same = k => inf.every(x => x[k] === inf[0][k]) ? inf[0][k] : null;
  const pct = same('pct'), spd = same('spd');
  const b = (act, v, t, on) => `<button data-act="${act}" data-v="${v}"${on ? ' class="on" aria-pressed="true"' : ''}>${t}</button>`;
  box.innerHTML = `<p>${ps.length > 1 ? `Ящиков в блоке: ${ps.length} — настройка для всех` : `Ящик · ход ${inf[0].mm} мм`}</p>
    <div class="mo"><span>Выдвиж.</span><div class="seg2">${[40, 60, 80, 100, 120].map(v => b('dpct', v, v + '%', pct === v)).join('')}</div>
    <span>Скорость</span><div class="seg2">${[[0.5, 'медл.'], [1, 'обычн.'], [2, 'быстр.']].map(([v, t]) => b('dspd', v, t, spd === v)).join('')}</div>
    <span>Куда</span><div class="seg2">${b('dfwd', 0, 'Вперёд', inf.every(x => !x.rev))}${b('dback', 0, 'Назад', inf.every(x => x.rev))}</div>
    <span></span><div class="seg2">${b('dplay', 1, '▶ Показать')}${inf.some(x => x.pct !== 100 || x.spd !== 1) ? b('dreset', 1, 'Сбросить') : ''}${ps.some(p => viewer.moverOf(p).manual) ? b('dclear', 1, 'Не выдвигать') : ''}</div></div>`;
  box.onclick = e => {
    const a = e.target.closest('[data-act]'); if (!a) return;
    if (a.dataset.act === 'dfwd' || a.dataset.act === 'dback') {
      const want = a.dataset.act === 'dback';
      for (const p of ps) { if (!!viewer.drawerInfo(p).rev !== want) viewer.setDrawer(p, { flip: true }); viewer.setDrawer(p, { play: true }); }
      animChanged(); drawerPanel(box, node, true); return;
    }
    if (a.dataset.act === 'dclear') { for (const p of ps) if (viewer.moverOf(p)?.manual) viewer.clearManual(p); animChanged(); drawerPanel(box, node, true); return; }
    const v = +a.dataset.v, opt = { dpct: { pct: v, play: true }, dspd: { spd: v, play: true }, dplay: { play: true }, dreset: { reset: true } }[a.dataset.act];
    for (const p of ps) viewer.setDrawer(p, opt);
    if (a.dataset.act !== 'dplay') { animChanged(); drawerPanel(box, node, true); }
  };
}
function toggleKids(row, kids, node) {
  const open = kids.hidden;
  if (open && !kids.dataset.built) { kids.innerHTML = nodeHtml(node, 0); bindTree(kids, node); kids.dataset.built = 1; }
  kids.hidden = !open; row.querySelector('.car').classList.toggle('open', open);
  refreshTree();
}
function refreshTree() {
  if (!objTree || $('#objPanel').hidden) return;
  $('#objTree').querySelectorAll('.orow').forEach(row => {
    const list = row._t ? (row._t.all || [row._t]) : [];
    const hid = list.filter(p => viewer.hidden.has(p)).length;
    row.classList.toggle('off', hid === list.length && hid > 0);
    row.classList.toggle('mixed', hid > 0 && hid < list.length);
    row.querySelector('.eye').innerHTML = hid === list.length && hid > 0 ? EYE_OFF : EYE;
    row.querySelector('.eye').title = hid === list.length && hid > 0 ? 'Показать' : 'Скрыть';
  });
  $('#objShow').hidden = !viewer.hidden.size;
}
function openTree(on) {
  $('#objPanel').hidden = !on; $('#bObj').classList.toggle('on', on);
  if (on && !objTree) { objTree = buildTree(); $('#objTree').innerHTML = nodeHtml(objTree, 0); bindTree($('#objTree'), objTree); }
  refreshTree();
}

function pick(p, opts) {
  viewer.select(p, opts);
  partCard(p);
}

// ------------------------------------------------------------ чертёж
// Печать окна чертежа или присадки: A4 альбомный, на бумаге только само окно (правила print-modal в app.css).
// Метку снимаем не сразу: на телефоне печать готовит страницу уже после возврата из print().
function printModal() {
  const st = document.createElement('style'); st.textContent = '@page { size: A4 landscape; margin: 8mm; }';
  document.head.appendChild(st); document.body.classList.add('print-modal');
  let done = false; const off = () => { if (done) return; done = true; st.remove(); document.body.classList.remove('print-modal'); };
  addEventListener('afterprint', () => setTimeout(off, 300), { once: true }); setTimeout(off, 60000);
  print();
}
function openDrawing(p, mirror = false) {
  $('#mTitle').textContent = `№${p.n} · ${p.label} · ${fmtL(p.L)}×${fmtL(p.W)}×${fmtL(p.t)}`;
  $('#mTools').innerHTML = `<button id="mZo" title="Мельче">－</button><button id="mZi" title="Крупнее">＋</button><button id="mMir">${mirror ? 'Сторона A' : 'Сторона B'}</button>${hasDrill(p) ? '<button id="mDrill">Присадка</button>' : ''}<button id="mPrint">Печать</button>`;
  $('#mBody').innerHTML = partSheet(p, mirror);
  $('#modal').hidden = false;
  // масштаб чертежа: 100–400 %, запоминается; двойной щелчок по чертежу — крупнее/обратно
  const ZS = [1, 1.5, 2, 3, 4], dw = $('#mBody .dwrap');
  const zoom = i => { i = Math.max(0, Math.min(ZS.length - 1, i)); store.set('bqr-dz', i); dw.style.setProperty('--dz', ZS[i]); dw.classList.toggle('zm', i > 0); return i; };
  let zi = zoom(store.get('bqr-dz', 0));
  $('#mZi').onclick = () => { zi = zoom(zi + 1); };
  $('#mZo').onclick = () => { zi = zoom(zi - 1); };
  dw.ondblclick = e => { const r = dw.getBoundingClientRect(), fx = (e.clientX - r.left + dw.scrollLeft) / dw.scrollWidth, fy = (e.clientY - r.top + dw.scrollTop) / dw.scrollHeight;
    zi = zoom(zi ? 0 : 2); dw.scrollLeft = fx * dw.scrollWidth - r.width / 2; dw.scrollTop = fy * dw.scrollHeight - r.height / 2; };
  $('#mMir').onclick = () => openDrawing(p, !mirror);
  if ($('#mDrill')) $('#mDrill').onclick = () => openDrill(p);
  $('#mPrint').onclick = printModal;
}
// «Показать присадку»: деталь в режиме чертежа — пласти, торцы, обозначения крепежа, ординаты всех отверстий.
function openDrill(p) {
  $('#mTitle').textContent = `Присадка · №${p.n} · ${p.label} · ${fmtL(p.L)}×${fmtL(p.W)}×${fmtL(p.t)}`;
  $('#mTools').innerHTML = `<button id="mZo" title="Мельче">－</button><button id="mZi" title="Крупнее">＋</button><button id="mDraw">Чертёж детали</button><button id="mPrint">Печать</button>`;
  $('#mBody').innerHTML = `<div class="dhead"><div class="dhq">${qrSVG(partUrl(p))}</div><div class="dht">
      <div class="dhn">№${p.n} · ${esc(p.label)} · присадка</div>
      <div class="dhd">${fmtL(p.L)} × ${fmtL(p.W)} × ${fmtL(p.t)}${uSfx()}</div>
      <div>${esc(p.mat)}</div>
      <div class="muted">${esc(model.name || '')}${p.block && p.block !== '—' ? ' · ' + esc(p.block) : ''} · отверстий: ${p.holes.length}</div></div>${dhLogo()}</div>${drillSheet(p)}`;
  $('#modal').hidden = false;
  $('#mBody').scrollTop = 0;
  const ZS = [1, 1.5, 2, 3, 4], dws = [...document.querySelectorAll('#mBody .drv')];
  const zoom = i => { i = Math.max(0, Math.min(ZS.length - 1, i)); store.set('bqr-dz', i); for (const dw of dws) { dw.style.setProperty('--dz', ZS[i]); dw.classList.toggle('zm', i > 0); } return i; };
  let zi = zoom(store.get('bqr-dz', 0));
  $('#mZi').onclick = () => { zi = zoom(zi + 1); };
  $('#mZo').onclick = () => { zi = zoom(zi - 1); };
  $('#mDraw').onclick = () => openDrawing(p);
  $('#mPrint').onclick = printModal;
}
// Лист чертежа детали: шапка с индивидуальным QR, чертёж, для фигурных — контур, радиусы, углы, вырезы.
function partSheet(p, mirror = false) {
  const cur = isCurved(p);
  return `<div class="dhead"><div class="dhq">${qrSVG(partUrl(p))}</div><div class="dht">
      <div class="dhn">№${p.n} · ${esc(p.label)}${cur ? ' <span class="crv">фигурная</span>' : ''}</div>
      <div class="dhd">${fmtL(p.L)} × ${fmtL(p.W)} × ${fmtL(p.t)}${uSfx()}</div>
      <div>${esc(p.mat)}</div>
      <div class="muted">${esc(model.name || '')}${p.block && p.block !== '—' ? ' · ' + esc(p.block) : ''}</div>
      <div class="muted small">QR открывает эту деталь в 3D-модели</div></div>${dhLogo()}</div>
    <div class="dwrap">${drawingSVG(p, { mirror })}</div>
    <div class="dinfo">${edgeTable(p)}
    ${p.plast && p.plast.length ? `<p>Облицовка пласти: ${p.plast.map(esc).join(', ')}</p>` : ''}
    ${p.cuts ? `<p>Пазы: ${p.cuts.map(esc).join(', ')}</p>` : ''}
    ${cur ? `<h3>Контур</h3>${contourTable(p, mirror)}${cutoutTable(p, mirror)}` : ''}
    <h3>Отверстия</h3>${holeTable(p, mirror)}
    <p class="muted">X, Y — от левого нижнего угла на виде. Сплошные — на видимой пласти, пунктир — на обратной, жёлтые — в торец.${cur ? ' Синим — элементы контура (номера как в таблице «Контур»), радиусы R, диаметры Ø, углы скосов ∠ и ординаты вершин контура (сверху — X, справа — Y).' : ''}</p></div>`;
}
$('#mClose').onclick = () => { $('#modal').hidden = true; };
$('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').hidden = true; };

// ------------------------------------------------------------ список деталей
// Кромка детали одной строкой (для карточек деталей в приложении).
const pEdge = p => { const es = edgesOf(p); if (!es.length) return ''; const m = [...new Set(es.map(e => e.mat + (e.t ? ' ' + fmt(e.t) + ' мм' : '')))];
  return `<small class="pedge">${/^кромк/i.test(m[0]) ? '' : 'Кромка: '}${esc(m.join(', '))} · ${es.length === 4 ? 'по контуру' : es.length + ' стор.'}</small>`; };
function renderParts() {
  const model = docM();
  const q = ($('#pSearch').value || '').toLowerCase(), b = $('#pBlock').value;
  const chk = store.get('bqr-check-' + wq + model.id, {});
  const rows = model.own.filter(p => (!b || p.block === b || (b === '\u0001curved' && isCurved(p))) &&
    (!q || String(p.n) === q || (p.label + ' ' + p.name + ' ' + p.mat).toLowerCase().includes(q)));
  $('#pList').innerHTML = rows.map(p => `<div class="prow" data-n="${p.n}">
      <span class="num">${p.n}</span>
      <button class="pchk${chk[p.n] ? ' on' : ''}" data-act="chk" title="Отметить деталь">✓</button>
      <div class="pm"><b>${esc(p.label)}${isCurved(p) ? ' <span class="crv" title="Фигурная деталь: полный чертёж контура">⌒</span>' : ''}</b><small>${esc(p.mat)}${p.block !== '—' ? ' · ' + esc(p.block) : ''}</small>${KAPP ? pEdge(p) : ''}</div>
      <div class="pd">${fmtL(p.L)} × ${fmtL(p.W)} × ${fmtL(p.t)}<small>${p.holes.length ? 'отв. ' + p.holes.length : ''}${chk[p.n] ? ' <span class="ok">✓</span>' : ''}</small></div>
      <button data-act="draw" title="Чертёж">📐</button><button data-act="3d" title="Показать в 3D">3D</button></div>`).join('') || '<p class="muted">Ничего не найдено.</p>';
}
$('#pSearch').oninput = renderParts;
$('#pBlock').onchange = renderParts;
$('#pList').onclick = e => {
  const row = e.target.closest('.prow'); if (!row) return;
  const p = model.byN.get(+row.dataset.n);
  if (e.target.dataset.act === 'chk') { const c = store.get(ckKey(), {}); if (c[p.n]) delete c[p.n]; else c[p.n] = Date.now(); store.set(ckKey(), c); e.target.classList.toggle('on', !!c[p.n]); return; }
  if (e.target.dataset.act === '3d') { showTab('3d'); pick(p, { ghost: true, focus: true }); }
  else openDrawing(p);
};

// ------------------------------------------------------------ спецификация
function renderSpec() {
  const model = docM();
  const groups = new Map();
  for (const p of model.own) {
    const g = groups.get(p.mat) || { mat: p.mat, rows: new Map(), area: 0, n: 0 };
    const key = [p.des, p.name, fmtL(p.L), fmtL(p.W), fmtL(p.t), edgesOf(p).map(e => e.side + e.mat).sort().join()].join('|');
    const r = g.rows.get(key) || { p, ns: [], q: 0 };
    r.ns.push(p.n); r.q++; g.rows.set(key, r);
    g.area += Math.abs(p.outer.length ? polyArea2(p.outer) : p.L * p.W) / 1e6; g.n++;
    groups.set(p.mat, g);
  }
  const edgeSum = new Map();
  for (const p of model.own) for (const e of edgesOf(p)) {
    const k = e.mat + (e.t ? ' ' + fmt(e.t) + ' мм' : '');
    edgeSum.set(k, (edgeSum.get(k) || 0) + e.len / 1000);
  }
  const hw2 = ['b', 'f'].map(k => [HW_TITLES[k], hwTotals(model, k)]).filter(x => x[1].length), one = LS.get('bqr-hwone') === '1';
  const joined = () => { const m = new Map(); for (const o of hw2.flatMap(x => x[1])) { const r = m.get(o.name); if (r) { r.q += o.q; r.note = [...new Set([...r.note, ...o.note])]; } else m.set(o.name, { ...o }); } return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru')); };
  const hw = one && hw2.length ? [['Покупные изделия и фурнитура', joined()]] : hw2;   // покупные изделия и фурнитура — подсчёт общий со сборкой (js/hwset.js)
  const pcs = l => l.reduce((a, o) => a + o.q, 0);

  // данные для выгрузки в Excel
  const num = v => Math.round((+v || 0) * 10) / 10;
  const xParts = [['Материал', '№№', 'Обозначение', 'Наименование', 'Длина, мм', 'Ширина, мм', 'Толщина, мм', 'Кол-во', 'Кромка, сторон', 'Кромка, материал']];
  for (const g of [...groups.values()].sort((a, b) => b.area - a.area)) for (const r of g.rows.values()) {
    const ed = edgesOf(r.p);
    xParts.push([g.mat, r.ns.join(', '), r.p.des || '', r.p.name || '', num(r.p.L), num(r.p.W), num(r.p.t), r.q, ed.length, [...new Set(ed.map(e => e.mat))].join(', ')]);
  }
  const xMats = [['Материал', 'Деталей, шт', 'Площадь, м²'], ...[...groups.values()].sort((a, b) => b.area - a.area).map(g => [g.mat, g.n, Math.round(g.area * 1000) / 1000])];
  specXlsx = {
    name: model.name || 'Спецификация',
    sheets: [
      ['Детали', xParts], ['Материалы', xMats],
      ...(edgeSum.size ? [['Кромка', [['Материал', 'Длина, м'], ...[...edgeSum].map(([k, v]) => [k, Math.round(v * 100) / 100])]]] : []),
      ...hw.map(([t, l]) => [t, [['Наименование', 'Кол-во', 'Состав и размер'], ...l.map(o => [o.name, o.q, o.note.join('; ')]), ['Итого', pcs(l), '']]]),
    ],
  };
  let h = `<div class="dochead"><h1>Спецификация</h1><button id="specXls" title="Скачать спецификацию в Excel (.xlsx)">⬇ Excel</button><button onclick="print()">Печать</button></div>
    <p class="muted">${esc(model.name)}${model.order ? ' · ' + esc(model.order) : ''} · ${model.own.length} деталей</p>${hw.length ? `<div class="hwrow noprint">${hwBar(model)}<button type="button" id="hwOne" class="btn${one ? ' on' : ''}" aria-pressed="${one}" title="Покупные изделия и фурнитура — одним списком по алфавиту">${one ? '✓ Список объединён' : 'Объединить список'}</button></div>` : ''}`;
  for (const g of [...groups.values()].sort((a, b) => b.area - a.area)) {
    h += `<h2>${esc(g.mat)} <small>${g.n} шт · ${fmt(g.area)} м²</small></h2><table class="tbl"><thead><tr><th>№№</th><th>Обозначение</th><th>Наименование</th><th>Длина</th><th>Ширина</th><th>Толщ.</th><th>Кол.</th><th>Кромка</th></tr></thead><tbody>`;
    for (const r of g.rows.values()) {
      const em = [...new Set(edgesOf(r.p).map(e => e.mat))].join(', ');
      const sides = edgesOf(r.p).length;
      h += `<tr><td>${r.ns.join(', ')}</td><td>${esc(r.p.des)}</td><td>${esc(r.p.name)}</td><td>${fmtL(r.p.L)}</td><td>${fmtL(r.p.W)}</td><td>${fmtL(r.p.t)}</td><td>${r.q}</td><td>${sides ? sides + ' ст. · ' + esc(em) : '—'}</td></tr>`;
    }
    h += '</tbody></table>';
  }
  if (edgeSum.size) h += `<h2>Кромка</h2><table class="tbl"><thead><tr><th>Материал</th><th>Длина, м</th></tr></thead><tbody>${[...edgeSum].map(([k, v]) => `<tr><td>${esc(k)}</td><td>${fmt(v)}</td></tr>`).join('')}</tbody></table>`;
  for (const [t, l] of hw) h += `<h2${l === hw[0][1] ? ' id="hwList"' : ''}>${t} <small>${pcs(l)} шт</small></h2><table class="tbl"><thead><tr><th>Наименование</th><th>Кол.</th></tr></thead><tbody>${l.map(o => `<tr><td>${esc(o.name)}${o.note.slice(0, 8).map(x => `<div class="cm">${esc(x)}</div>`).join('')}</td><td>${o.q}</td></tr>`).join('')}</tbody></table>`;
  $('#tab-spec').innerHTML = h; hwBind($('#tab-spec'), renderSpec);
  $('#specXls').onclick = exportSpecXlsx;
  if ($('#hwOne')) $('#hwOne').onclick = () => { LS.set('bqr-hwone', one ? '' : '1'); renderSpec(); if (!one) $('#hwList').scrollIntoView({ block: 'center', behavior: 'smooth' }); };
}
let specXlsx = null;
async function exportSpecXlsx() {
  if (!specXlsx) return;
  const b = $('#specXls'); b.disabled = true; const t = b.textContent; b.textContent = 'Готовим…';
  try {
    const X = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
    const wb = X.utils.book_new();
    for (const [name, rows] of specXlsx.sheets) {
      const ws = X.utils.aoa_to_sheet(rows);
      ws['!cols'] = rows[0].map((_, c) => ({ wch: Math.min(60, Math.max(8, ...rows.map(r => String(r[c] ?? '').length + 2))) }));
      ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) };
      X.utils.book_append_sheet(wb, ws, name);
    }
    X.writeFile(wb, specXlsx.name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) + ' — спецификация.xlsx');
  } catch (x) { toast('Не удалось сделать Excel: ' + esc(x.message)); }
  b.disabled = false; b.textContent = t;
}
function polyArea2(p) { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; }

// ------------------------------------------------------------ чек-лист
const ckKey = () => 'bqr-check-' + wq + model.id;
const modeKey = () => 'bqr-checkmode-' + wq + model.id;
function markScanned(n) {
  const p = model.byN.get(n);
  if (!p) { toast(`Детали №${esc(n)} нет в этой модели`); return false; }
  const total = docM().own.length;
  const c = store.get(ckKey(), {}); const was = c[n]; c[n] = Date.now(); store.set(ckKey(), c);
  const done = Object.keys(c).length;
  toast(`${was ? 'Уже отмечена' : '✓ Отмечена'}: №${n} ${esc(p.label)} <b>${done}/${total}</b>`);
  if (navigator.vibrate) navigator.vibrate(was ? [40, 60, 40] : 60);
  if (current === 'check') refreshCheck();
  return true;
}
function parseScan(text) {
  text = String(text).trim();
  try { const u = new URL(text); const d = +u.searchParams.get('d'); const m = u.searchParams.get('m'); if (m && m !== model.id) return { other: m }; if (d) return { n: d }; } catch { /* не ссылка */ }
  if (/^\d+$/.test(text)) return { n: +text };
  return null;
}
function handleScan(text) {
  const r = parseScan(text);
  if (!r) { toast('Не понял код: ' + esc(text.slice(0, 40))); return; }
  if (r.other) { toast('Это бирка другой модели'); return; }
  markScanned(r.n);
}

// Обновляет только прогресс и список — камера и поле ввода не пересоздаются.
function refreshCheck() {
  const model = docM();
  if (!$('#ckList')) return renderCheck();
  const c = store.get(ckKey(), {}), onlyMissing = store.get('bqr-onlymiss', false);
  const b = $('#ckBlock').value;
  const list = model.own.filter(p => !b || p.block === b);
  const done = list.filter(p => c[p.n]).length;
  const pct = list.length ? Math.round(done / list.length * 100) : 0;
  $('#ckProg').innerHTML = `<div style="width:${pct}%"></div><span>${done} / ${list.length} деталей${done === list.length && list.length ? ' — всё на месте ✓' : ''}</span>`;
  $('#ckList').innerHTML = list.filter(p => !onlyMissing || !c[p.n]).map(p => `<div class="ckrow${c[p.n] ? ' done' : ''}" data-n="${p.n}"><span class="num">${p.n}</span><div class="pm"><b>${esc(p.label)}</b><small>${fmtL(p.L)}×${fmtL(p.W)}×${fmtL(p.t)} · ${esc(p.mat)}</small></div><span class="st">${c[p.n] ? '✓' : ''}</span></div>`).join('');
}

function renderCheck() {
  const model = docM();
  const mode = store.get(modeKey(), false), onlyMissing = store.get('bqr-onlymiss', false);
  $('#tab-check').innerHTML = `<div class="dochead"><h1>Чек-лист</h1></div>
    <div class="progress" id="ckProg"></div>
    <div class="ckbar">
      <button id="ckScan" class="primary">📷 Сканировать</button>
      <input id="ckIn" placeholder="№ детали или сканер" inputmode="numeric">
      <select id="ckBlock"><option value="">Все блоки</option>${model.blocks.map(x => `<option>${esc(x)}</option>`).join('')}</select>
      <label><input type="checkbox" id="ckMode"${mode ? ' checked' : ''}> Отмечать при открытии по QR камерой телефона</label>
      <label><input type="checkbox" id="ckMiss"${onlyMissing ? ' checked' : ''}> Только недостающие</label>
      <button id="ckReset">Сбросить</button>
    </div>
    <div id="scanBox" hidden><video id="scanVid" playsinline muted></video><div id="scanAlt"></div><button id="scanStop">Остановить</button></div>
    <div class="cklist" id="ckList"></div>`;
  $('#ckIn').onkeydown = e => { if (e.key === 'Enter') { handleScan(e.target.value); e.target.value = ''; } };
  $('#ckBlock').onchange = refreshCheck;
  $('#ckMode').onchange = e => store.set(modeKey(), e.target.checked);
  $('#ckMiss').onchange = e => { store.set('bqr-onlymiss', e.target.checked); refreshCheck(); };
  $('#ckReset').onclick = () => { if (confirm('Сбросить все отметки этой модели?')) { store.set(ckKey(), {}); refreshCheck(); } };
  $('#ckScan').onclick = startScan;
  $('#ckList').onclick = e => {
    const row = e.target.closest('.ckrow'); if (!row) return;
    const n = +row.dataset.n, cc = store.get(ckKey(), {});
    if (cc[n]) { delete cc[n]; store.set(ckKey(), cc); refreshCheck(); } else markScanned(n);
  };
  refreshCheck();
  if (matchMedia('(pointer:fine)').matches) $('#ckIn').focus();
}

let scanStream = null, scanLib = null;
async function startScan() {
  const box = $('#scanBox'); box.hidden = false;
  $('#scanStop').onclick = stopScan;
  let last = '', lastT = 0;
  const hit = txt => { const now = Date.now(); if (txt === last && now - lastT < 2500) return; last = txt; lastT = now; handleScan(txt); };
  if ('BarcodeDetector' in window) {
    try {
      const det = new window.BarcodeDetector({ formats: ['qr_code'] });
      scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const v = $('#scanVid'); v.srcObject = scanStream; await v.play();
      const loop = async () => {
        if (!scanStream) return;
        try { const r = await det.detect(v); if (r[0]) hit(r[0].rawValue); } catch { /* кадр не готов */ }
        setTimeout(loop, 180);
      };
      loop(); return;
    } catch (e) { stopScan(); box.hidden = false; }
  }
  // Запасной вариант (iPhone): библиотека html5-qrcode
  $('#scanVid').hidden = true;
  if (!window.Html5Qrcode) await new Promise((ok, err) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js'; s.onload = ok; s.onerror = err; document.head.appendChild(s); });
  scanLib = new window.Html5Qrcode('scanAlt');
  try { await scanLib.start({ facingMode: 'environment' }, { fps: 8, qrbox: 240 }, hit); }
  catch (e) { toast('Камера недоступна: ' + esc(e.message || e)); }
}
function stopScan() {
  if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; }
  if (scanLib) { scanLib.stop().catch(() => {}); scanLib = null; }
  const box = $('#scanBox'); if (box) box.hidden = true;
}

// ------------------------------------------------------------ бирки
function renderLabels() {
  const model = docM();
  const size = store.get('bqr-lsize', '58x40'), b = $('#lBlock') ? $('#lBlock').value : '';
  const drw = size === 'draw', S = drw ? SIZES.a4 : (SIZES[size] || SIZES['58x40']);
  const list = model.own.filter(p => (!b || p.block === b) && (!drw || isCurved(p)));
  $('#tab-labels').innerHTML = `<div class="dochead noprint"><h1>Бирки</h1>
      <select id="lSize">${Object.entries(SIZES).map(([k, v]) => `<option value="${k}"${k === size ? ' selected' : ''}>${v.name}</option>`).join('')}<option value="draw"${drw ? ' selected' : ''}>Чертежи фигурных деталей с QR (A4)</option></select>
      <select id="lBlock"><option value="">Все блоки</option>${model.blocks.map(x => `<option${x === b ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>
      <button class="primary" onclick="print()">🖨 Печать (${list.length})</button></div>
    <p class="muted noprint">${drw ? 'Каждая фигурная деталь (дуги, скосы, вырезы, не прямоугольный контур) — на отдельном листе A4: чертёж с радиусами, углами, размерами и привязками вырезов, таблица контура и свой QR.' : 'QR открывает деталь в 3D. В печати выберите масштаб 100% и без полей.'}</p>
    ${drw ? `<div class="dsheets">${list.map(p => `<div class="dsheet">${partSheet(p)}</div>`).join('') || '<p class="muted">Фигурных деталей нет.</p>'}</div>`
    : `<div class="labels ${S.sheet ? 'sheet' : 'roll'}">${list.map(p => labelHTML(model, p, partUrl(p), S)).join('')}</div>`}`;
  let st = document.getElementById('pageSize');
  if (!st) { st = document.createElement('style'); st.id = 'pageSize'; document.head.appendChild(st); }
  st.textContent = drw ? '@page { size: A4; margin: 10mm; }' : S.sheet ? '@page { size: A4; margin: 8mm 0 0 0; }' : `@page { size: ${S.w}mm ${S.h}mm; margin: 0; }`;
  $('#lSize').onchange = e => { store.set('bqr-lsize', e.target.value); renderLabels(); };
  $('#lBlock').onchange = renderLabels;
}

// ------------------------------------------------------------ запуск
// Сразу после выгрузки GitHub Pages ещё 1-2 минуты отдаёт старую версию.
// Поэтому по ссылке из скрипта (с параметром v) модель берём прямо из репозитория.
function repoApiUrl(id) {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  const repo = location.pathname.split('/').filter(Boolean)[0];
  if (!m || !repo) return '';
  return `https://api.github.com/repos/${m[1]}/${repo}/contents/${modelPath(id)}?ref=main&t=${Date.now()}`;
}
async function fetchJson(url, headers) {
  try {
    const r = await fetch(url, { cache: 'no-store', headers });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
async function loadModel(id) {
  const pages = modelPath(id);
  const api = repoApiUrl(id);
  const raw = { Accept: 'application/vnd.github.raw+json' };
  const fresh = params.get('v');
  let data = null;
  if (fresh && api) data = await fetchJson(api, raw);
  if (!data) data = await fetchJson(pages);
  if (!data && api) data = await fetchJson(api, raw);
  return data;
}

// Логотип мастера: на экране загрузки и на чертежах. Каждое место включается отдельно («Профиль и бренд»).
const BRAND = { logo: '', name: '', load: true, draw: true };
const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const brandKey = 'bqr-brand-' + (params.get('s') || params.get('id') || '');
const brandOpts = o => ({ load: !o || o.load !== false, draw: !o || o.draw !== false });
let ACC = null, MB = null;                                 // бренд из профиля владельца и свой у этой модели (js/modelbrand.js)
function rememberBrand(b) {
  if (!b) return;
  ACC = b;
  if (MB) { Object.assign(BRAND, { logo: MB.logo, name: MB.name, load: true, draw: true }); if (params.get('s') || params.get('id')) store.set(brandKey, { ...BRAND }); paintLoading(); return; }
  // Пока на сервере нет brand_opts, владелец видит выбор, сохранённый на своём устройстве.
  const mine = me && b.logo && b.logo === me.brand_logo;
  const opts = brandOpts(b.opts || (mine ? (me.brand_opts || store.get('bqr-brand-opts', null)) : null));
  Object.assign(BRAND, { logo: LOGO_RE.test(b.logo || '') ? b.logo : '', name: b.brand || '' }, opts);
  if (params.get('s') || params.get('id')) store.set(brandKey, BRAND.logo ? BRAND : null);
  paintLoading();
}
const baseDraw = () => MB ? MB.doc : (BRAND.draw ? BRAND.logo : '');
const drawLogo = () => localLogo() || baseDraw();
// На чертеже детали: свой логотип, иначе — знак KONTUR
const dhLogo = () => { const o = localLogo(), l = o || (MB ? MB.logo : drawLogo()), n = !o && MB && MB.text ? MB.name : ''; return `<span class="dhbr">${l || !n ? logoHtml(l || 'base').replace('class="sc-logo', 'class="dhlogo sc-logo') : ''}${n ? `<b>${esc(n)}</b>` : ''}</span>`; };
// Окно «Логотип на чертежах» — нажатие на логотип на любом листе (js/logopick.js)
function pickLogo() {
  if (!model || CLIENT) return; const R0 = REV, own = !!(REV.edit && REV.id), part = !$('#dlg').hidden;
  openLogo({
    id: params.get('id') || params.get('s') || '', own, logo: drawLogo, back: () => own ? (BRAND.draw || MB ? LOGO_RE.test((ACC || {}).logo || '') && brandOpts((ACC || {}).opts).draw ? ACC.logo : '' : '') : baseDraw(), shrink: shrinkLogo, all: me ? () => brandDialog() : null,
    save: async ({ logo, pl }) => {
      const b = { ...((R0.data || {}).brand || {}) }; if (logo !== undefined) { if (logo) b.logo = logo; else delete b.logo; } if (pl) b.pl = pl; else delete b.pl;
      const v = b.logo || b.name || b.pl ? b : null; await saveRev({ brand: v }, R0); if (R0 !== REV) return;
      MB = await readBrand({ brand: v }); rememberBrand(ACC || {}); applyBrand(ACC || {});
    },
    done: ch => { if (ch && !part && current !== '3d') showTab(current); toast('✓ Логотип на чертежах сохранён'); },
  });
}
initLogoPick(pickLogo);
// Логотип дорисовывается в уже открытый экран загрузки, как только становится известен.
// Экран загрузки модели: шар (или логотип владельца), полоса и этапы с процентами.
// Внутри этапа процент плавно подползает к его концу, переход — когда этап правда закончен.
const LOAD = { el: null, orb: null, p: 0, to: 0, t: 0 };
function paintLoading() {
  const box = LOAD.el && LOAD.el.querySelector('.lsmark'); if (!box) return;
  const src = BRAND.load ? BRAND.logo : '', old = box.querySelector('.ldlogo');
  if (src ? old && old.getAttribute('src') === src : LOAD.orb && LOAD.orb.parentNode === box) return;
  box.textContent = ''; LOAD.orb = null;
  if (src) box.innerHTML = `<img class="ldlogo" src="${esc(src)}" alt="${esc(BRAND.name)}">`;
  else box.append(LOAD.orb = makeOrb({ size: 190, progress: 0 }));
  drawLoad();
}
function drawLoad() {
  if (!LOAD.el) return;
  LOAD.el.querySelector('.lsbar i').style.transform = `scaleX(${(LOAD.p / 100).toFixed(3)})`;
  LOAD.el.querySelector('.lspct').textContent = Math.round(LOAD.p) + '%';
  if (LOAD.orb) LOAD.orb.setProgress(LOAD.p / 100);
}
function loadStep(p, to, text) {
  if (LOAD.el) {
    LOAD.p = Math.max(LOAD.p, p); LOAD.to = to;
    LOAD.el.querySelector('.lstext').textContent = text;
    drawLoad();
  }
  return new Promise(r => setTimeout(r, 30));           // дать экрану обновиться перед тяжёлой работой
}
function hideLoading(delay = 0) {
  const el = LOAD.el; if (!el) return;
  LOAD.el = LOAD.orb = null; clearInterval(LOAD.t);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, delay);
}
function showLoading() {
  loadViewerMod().catch(() => {});                        // 3D-модуль качается, пока идёт запрос модели
  document.body.classList.add('has-model');
  if (CLIENT) document.body.classList.add('client');
  $('#tab-3d').hidden = false;
  if (!LOAD.el) {
    const el = document.createElement('div'); el.className = 'loadscr'; el.setAttribute('role', 'status');
    el.innerHTML = '<div class="lsmark"></div><div class="lsbar"><i></i></div><div class="lsline"><span class="lstext"></span> <span class="lspct"></span></div>';
    document.body.append(el);
    Object.assign(LOAD, { el, orb: null, p: 0, to: 0 });
    clearInterval(LOAD.t);
    LOAD.t = setInterval(() => { if (LOAD.p < LOAD.to - .3) { LOAD.p += (LOAD.to - LOAD.p) * .05; drawLoad(); } }, 120);
    loadStep(2, 26, 'Чтение файла модели…');
    if (!showLoading.on) { showLoading.on = true; window.addEventListener('unhandledrejection', () => hideLoading()); }
  }
  paintLoading();
}
// До ответа сервера берём логотип из прошлого открытия этой же ссылки.
function earlyBrand() { const c = store.get(brandKey, null); if (c && LOGO_RE.test(c.logo || '')) Object.assign(BRAND, c); }

// Окошко с пунктами над кнопкой нижней панели: items() → [[ключ, надпись, включён, сколько]…], act(ключ).
function popMenu(btn, title, items, act) {
  if (!btn) return;
  let pop = document.querySelector(`.bnpop[data-for="${btn.id}"]`); if (pop) pop.remove();
  pop = document.createElement('div'); pop.className = 'bnpop pmenu glass'; pop.dataset.for = btn.id; pop.hidden = true; pop.setAttribute('role', 'menu'); document.body.appendChild(pop);
  const close = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true); };
  const out = e => { if (!pop.contains(e.target) && !btn.contains(e.target) && !e.target.closest(`[data-for="${btn.id}"]`)) close(); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); btn.focus(); } };
  const draw = () => { pop.innerHTML = `<b>${title}</b>` + items().filter(Boolean).map(([k, t, on, n]) => `<button type="button" role="menuitemcheckbox" aria-checked="${!!on}" data-k="${k}" class="${on ? 'on' : ''}${k ? '' : ' back'}"${n ? '' : ' disabled title="В этой модели таких нет"'}><span>${t}</span>${on ? '<i>✓</i>' : ''}</button>`).join(''); };
  btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
  btn.onclick = () => {
    if (!pop.hidden) return close();
    draw(); pop.hidden = false; btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect(), w = pop.offsetWidth; pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; pop.style.bottom = (innerHeight - r.top + 10) + 'px';
    document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key, true);
  };
  pop.onclick = e => { const b = e.target.closest('button[data-k]'); if (!b || b.disabled) return; act(b.dataset.k); draw(); setTimeout(close, 160); };
}
// «Сетка»: нажатие включает и открывает выбор шага, повторное — выключает
function gridButton() {
  const btn = $('#bGrid'); { const old = document.querySelector('.bnpop[data-for="bGrid"]'); if (old) old.remove(); }
  const pop = document.createElement('div'); pop.className = 'bnpop glass'; pop.dataset.for = 'bGrid'; pop.hidden = true; document.body.appendChild(pop);
  const out = e => { if (!pop.contains(e.target) && !btn.contains(e.target)) close(); };
  const close = () => { pop.hidden = true; document.removeEventListener('pointerdown', out, true); };
  const set = v => { viewer.setGridStep(saveGridStep(v)); draw(); };
  const draw = () => { const s = gridStep(); pop.innerHTML = `<b>Размер клетки, мм</b><div class="gr-s">${GRID_STEPS.map(x => `<button type="button" class="btn sm${x === s ? ' grad' : ''}" data-s="${x}">${x}</button>`).join('')}</div><label><span>Свой</span><input type="number" inputmode="numeric" min="10" max="10000" step="10" value="${s}" aria-label="Свой размер клетки, мм"></label>`; };
  pop.onclick = e => { const b = e.target.closest('[data-s]'); if (b) set(b.dataset.s); };
  pop.onchange = e => { if (e.target.type === 'number') set(e.target.value); };
  { const on = gridOn(); btn.classList.toggle('on', on); if (viewer.setGrid) viewer.setGrid(on); }
  btn.onclick = () => {
    const on = btn.classList.toggle('on'); saveGridOn(on); viewer.setGrid(on); if (!on) return close();
    draw(); pop.hidden = false; const r = btn.getBoundingClientRect(), w = pop.offsetWidth;
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; pop.style.bottom = Math.max(8, Math.min(innerHeight - pop.offsetHeight - 8, innerHeight - r.top + 10)) + 'px';
    document.addEventListener('pointerdown', out, true);
  };
}
let facSet = () => {};                                      // «Скрыть фасады» для голосовых команд
// Кнопка «Открыть»: анимация из Базиса и заданная вручную на сайте.
function openBtn() {
  const b = $('#bOpen'), n = v => (v && v.length) || 0;
  b.hidden = !(viewer && n(viewer.movers) + n(viewer.manual));
  const on = !!(viewer && viewer.opened);
  b.classList.toggle('on', on);
}
// 3D-модуль и шрифт ГОСТ грузим сразу, параллельно с файлом модели (раньше — только после него).
let viewerMod = null;
const loadViewerMod = () => viewerMod || (viewerMod = import('./viewer.js').catch(e => { viewerMod = null; throw e; }));
const gostFont = () => document.fonts ? Promise.all([document.fonts.load("700 40px 'GOST A'"), document.fonts.load("600 25px 'GOST A'")]).catch(() => {}) : Promise.resolve();
async function openModel(id, opts = {}) {
  showLoading();
  loadViewerMod().catch(() => {}); const fontP = gostFont();
  const data = opts.data || await loadModel(id);
  if (data) api.logVisit(opts.supaId || null, CLIENT);
  if (!data) {
    hideLoading();
    $('#tab-3d').hidden = true;
    $('#home').hidden = false;
    $('#home').innerHTML = `<div class="doc empty"><h1>Модель не найдена</h1><p class="muted">${esc(id)}</p><p><a href="./${W ? '?w=' + W : ''}">← Все модели</a></p></div>`;
    return;
  }
  await loadStep(28, 54, 'Построение деталей…');
  applyTree(data); model = prepare(data);
  await subtractBodies(model);
  model.supaShare = opts.share || null;   // код ссылки для клиента/цеха (?s=)
  model.supaId = opts.supaId || null;
  if (!CLIENT) $('#tabs').hidden = false;
  $('#shareBtn').hidden = false;
  $('#shareBtn').onclick = () => shareDialog();
  // «b3d» рядом с «Поделиться» — у моделей из PRO100 и SketchUp (для владельца и админов, не для клиента по ссылке).
  // Скрипт KONTUR строит в Базисе панели (k:'p') по габаритам — откуда модель, ему не важно.
  model.p100 = /^pro100-/.test(String(id));
  model.skp = /^skp-/.test(String(id));
  { const b = $('#b3dBtn'), p = opts.supaId && !CLIENT && me && (model.p100 || model.skp);
    b.hidden = !p; if (p) b.onclick = () => toB3d(opts.supaId, model.name); }
  setupBfile(opts);
  if (CLIENT) $('#bHoles').hidden = true;
  updateReg();
  document.title = model.name + ' — KONTUR';
  $('#title').textContent = model.name + (model.order ? ' · ' + model.order : '');
  blockOptions($('#blockSel')); blockOptions($('#pBlock'));
  { const nc = model.own.filter(isCurved).length; if (nc) $('#pBlock').insertAdjacentHTML('beforeend', `<option value="\u0001curved">⌒ Фигурные детали · ${nc} дет.</option>`); }

  try {
    await loadStep(56, 82, 'Текстуры и материалы…');
    const { Viewer } = await loadViewerMod();
    // надписи в 3D рисуются на canvas — ждём шрифт ГОСТ (не дольше 1,5 с), иначе подписи будут запасным шрифтом
    await Promise.race([fontP, new Promise(r => setTimeout(r, 1500))]);
    if (viewer && viewer.dispose) { try { viewer.dispose(); } catch { /* ok */ } }
    $('#canvas').innerHTML = '';
    await loadStep(84, 96, 'Фурнитура и крепёж…');
    viewer = new Viewer($('#canvas'), model, p => pick(p));
    openHook.fn = p => {                          // открывание фасадов на эскизах: галочки — в «Вид чертежей» сборочного
      let c = {}; try { c = JSON.parse(localStorage.getItem('bqr-asm')) || {}; } catch { /* по умолчанию включено */ }
      const op = c.opn !== false, tip = c.tip !== false; if (!op && !tip) return null;
      const o = viewer.partOpen(p); if (!o || !((op && o.type) || (tip && o.tip))) return null;
      return { ...o, ...(op ? {} : { l: [], ring: null }), tip: tip && o.tip };
    };
    window.profi3d = viewer; // для отладки в консоли
    // Дверь открыли двойным щелчком в 3D — обновить надпись кнопки в открытой карточке.
    viewer.onMover = m => {
      const s = viewer.selected, b = $('#card [data-act="mover"]');
      if (s && b && viewer.moverOf(s.part) === m) b.outerHTML = moverBtn(s.part);
    };
    matLegend(viewer);
    // шейдеры и текстуры — до показа, чтобы модель появилась сразу целиком и без подёргиваний
    if (viewer.warmup) { await loadStep(97, 99, 'Подготовка 3D…'); await viewer.warmup(2500); }
    loadStep(100, 100, 'Модель готова'); hideLoading(150);
    requestAnimationFrame(applyLayout);   // свои места панелей (легенда и куб появляются вместе с 3D)
  } catch (e) {
    hideLoading();
    $('#canvas').innerHTML = `<div class="loading">3D не загрузилось (нет интернета?). Детали, чертежи и бирки работают.<br><small>${esc(e.message)}</small></div>`;
    viewer = { select() {}, spin() {}, setSee() {}, seeOf() { return 0; }, applySee() {}, applyAnim() {}, setManual() {}, resize() {}, setBlock() {}, setExplode() {}, toggleHoles() {}, toggleFurn() {}, fit() {}, setMode() {}, setShadows() {}, setGrid() {}, setGlow() {}, setDims() {}, setHideFacades() {}, setFit2() { return 0; }, setPosCalls() { return 0; }, setAutoRoom() {}, shot4K() { return null; }, showAll() {}, setHidden() {}, moverOf() { return null; }, manualInfo() { return null; }, updateTheme() {}, presentMats() { return new Set(); }, setDimOpts() {}, setMeasure() {}, clearMeasures() {}, cancelMeasure() {}, measureCount() { return 0; }, dimOpts: {}, ghost: false };
  }
  // Верхняя панель 3D «Блоки» свёрнута в иконку (виды — на крестике видов).
  const tlToggle = (box, on) => { const x = box.querySelector('.tlx'); x.hidden = on === undefined ? !x.hidden : !on; box.classList.toggle('open', !x.hidden); };
  $('#bBlocks').onclick = e => { e.stopPropagation(); tlToggle($('#tlBox')); if (!$('#tlBox .tlx').hidden) $('#blockSel').focus(); };
  if (!window.__tlOut) { window.__tlOut = true; document.addEventListener('pointerdown', e => { for (const id of ['#tlBox']) { const b = $(id); if (b && !b.contains(e.target) && b.classList.contains('open')) tlToggle(b, false); } }); }
  const blkMark = () => { const v = $('#blockSel').value; $('#bBlocksN').textContent = v ? ($('#blockSel').selectedOptions[0] || {}).textContent || '' : ''; $('#bBlocks').classList.toggle('on', !!v); };
  $('#blockSel').addEventListener('change', blkMark);
  $('#bAll').addEventListener('click', () => setTimeout(blkMark, 0));
  // «3D-сборка»: кнопка и ссылка ...&build=<блок> (QR на листе сборочного чертежа); клиенту — нет
  { const bb = $('#bBuild'); bb.hidden = CLIENT;
    const go = blk => import('./build3d.js').then(m => m.openBuild3D(viewer, model, { block: blk, toast, order: buildOrder() }));
    bb.onclick = () => { const pop = bb.closest('.pop'); if (pop) pop.classList.remove('open'); go($('#blockSel').value || ''); };
    if (params.has('build') && !CLIENT) setTimeout(() => go(params.get('build') || ''), 900);
  }
  // «Рендер» — для всех
  { const br = $('#bRender');
    br.hidden = !viewer.setStudio;
    br.classList.remove('on');
    br.onclick = () => openPhotoRender();
  }
  $('#blockSel').onchange = e => viewer.setBlock(e.target.value);
  const chip = (t, set) => {
    viewer.mark = set; viewer.applyVisibility();
    const b = document.createElement('button'); b.className = 'markchip'; b.innerHTML = '<i></i><b></b> <span>✕</span>'; b.querySelector('b').textContent = t; b.title = 'Убрать подсветку';
    b.onclick = () => { viewer.mark = null; viewer.applyVisibility(); b.remove(); }; $('#tab-3d').appendChild(b);
  };
  // ссылка ...&inblock=<блок> (QR на листе взрыв-схемы): всё изделие, блок подсвечен
  if (params.get('inblock')) { const k = params.get('inblock'), set = new Set(model.parts.filter(p => p.block === k)); if (set.size) chip('Блок: ' + k, set); }
  // ссылка ...&mark=glass|mirror|paint|veneer (QR на бланках): детали бланка оранжевые, остальное полупрозрачное
  const mkFin = /^(paint|veneer)$/.test(params.get('mark') || '');
  if (mkFin || /^(glass|mirror)$/.test(params.get('mark') || '')) import(mkFin ? './finishblank.js' : './sheets.js').then(m => {
    const k = params.get('mark'), set = new Set(mkFin ? m.finishParts(model, k, blankCtx().get()) : model.parts.filter(p => m.kindOf(model, p) === k)); if (!set.size) return;
    viewer.mark = set; viewer.applyVisibility();
    const b = document.createElement('button'); b.className = 'markchip'; b.innerHTML = `<i></i>${{ glass: 'Стекло', mirror: 'Зеркала', paint: 'Под покраску', veneer: 'Под шпон' }[k]}: ${set.size} шт. <span>✕</span>`; b.title = 'Убрать подсветку';
    b.onclick = () => { viewer.mark = null; viewer.applyVisibility(); b.remove(); }; $('#tab-3d').appendChild(b);
  });
  // ссылка ...&block=<блок> (QR на листе сборочного чертежа): в 3D сразу один этот блок
  if (params.get('block') && !params.has('build')) setTimeout(() => { const s = $('#blockSel'), o = [...s.options].find(x => x.value === params.get('block')); if (o && o.value) { s.value = o.value; s.dispatchEvent(new Event('change')); } }, 900);
  $('#bAll').onclick = () => { $('#blockSel').value = ''; viewer.select(null); partCard(null); viewer.setExplode(0, true); $('#explode').value = 0; viewer.setBlock(''); };
  $('#bHoles').onclick = e => { e.target.classList.toggle('on'); viewer.toggleHoles(e.target.classList.contains('on')); };
  $('#bFurn').onclick = e => { e.target.classList.toggle('on'); viewer.toggleFurn(e.target.classList.contains('on')); };
  $('#explode').oninput = e => viewer.setExplode(e.target.value / 100 * 0.8);
  openBtn();
  // «Открыть»: всё, дверцы, ящики. Тот же пункт ещё раз — закрыть.
  popMenu($('#bOpen'), 'Открыть', () => {
    const c = viewer.openCount ? viewer.openCount() : { door: 0, drawer: 0 }, k = viewer.openKind, any = viewer.opened || [...viewer.movers || [], ...viewer.manual || []].some(m => viewer.moverOpen(m));
    return [['all', 'Открыть всё', k === 'all', c.door + c.drawer], ['door', 'Открыть дверцы', k === 'door', c.door], ['drawer', 'Открыть ящики', k === 'drawer', c.drawer], any && ['', 'Закрыть всё', false, 1]];
  }, k => { const on = !!k && viewer.openKind !== k; viewer.setOpen(on, k || 'all'); openBtn(); });
  { const bn = $('#bNotes'); if (bn) { bn.hidden = !noteSrc(); bn.onclick = () => notesDialog(); } }
  // «Выноска»: подписи с линией к детали, сохраняются в модели (callouts.js, schema-callouts.sql).
  { const bc = $('#bCallout');
    if (callouts) { try { callouts.destroy(); } catch { /* ok */ } callouts = null; }
    const src = noteSrc(), ok = !!(src && viewer.items && viewer.renderer);
    bc.hidden = !ok; bc.classList.remove('on');
    if (ok) import('./callouts.js').then(m => {
      callouts = m.initCallouts(viewer, { src, toast, who: () => me ? (me.display_name || me.login) : (myName() || 'Гость') });
      callouts.onMode = on => bc.classList.toggle('on', on);
    }).catch(e => console.warn('callouts', e));
    bc.onclick = () => {
      if (!callouts) return;
      if (!callouts.placing && viewer.measuring && viewer.setMeasure) $('#bRuler').click();   // линейка и выноска — по очереди
      callouts.setPlacing(!callouts.placing);
    };
  }
  $('#bObj').onclick = () => openTree($('#objPanel').hidden);
  $('#objClose').onclick = () => openTree(false);
  $('#objShow').onclick = () => { viewer.showAll(); refreshTree(); };
  const markX = v => document.querySelectorAll('#navPad [data-x]').forEach(x => x.classList.toggle('on', x.dataset.x === v));
  document.querySelectorAll('[data-view]').forEach(b => { b.onclick = () => { viewer.fit(b.dataset.view); markX(b.dataset.view); }; });
  viewer.controls.addEventListener('start', () => markX(''));   // повернули мышью — ни один вид не выбран
  // Скорость открывания дверей и ящиков (запоминается).
  { const sl = $('#openSpd'), v0 = +LS.get('bqr-openspd') || 1;
    const set = v => { viewer.openSpeed = v; $('#openSpdV').textContent = (Math.round(v * 10) / 10) + '×'; };
    sl.value = v0; set(v0);
    sl.oninput = () => { set(+sl.value); LS.set('bqr-openspd', sl.value); };
  }
  // Вид: аксонометрия / перспектива (выбор запоминаем).
  { const setProj = axo => {
      $('#bAxo').classList.toggle('on', axo); $('#bPersp').classList.toggle('on', !axo);
      if (viewer.setProjection) viewer.setProjection(axo); LS.set('bqr-proj', axo ? 'axo' : 'persp');
    };
    $('#bAxo').onclick = () => setProj(true); $('#bPersp').onclick = () => setProj(false);
    if (LS.get('bqr-proj') === 'axo') setProj(true);
    // «Центровать»: перспектива, модель в центре экрана, медленный поворот вокруг своей оси (до первого касания).
    $('#bAR').onclick = () => showAR();
    if (CLIENT && !$('#arCta')) { const b = document.createElement('button'); b.id = 'arCta'; b.type = 'button'; b.className = 'btn grad noprint'; b.textContent = 'Примерить в комнате'; b.onclick = () => showAR(); $('#tab-3d').append(b); }
    $('#bCenter').onclick = () => { if (innerWidth <= 520 && $('#tab-3d .dock').classList.contains('open')) $('#bMore').click(); setProj(false); viewer.fit('iso'); clearTimeout(viewer._spinT); viewer._spinT = setTimeout(() => viewer.spin(true), 760); };
  }
  // Кнопки навигации 3D (повернуть / приблизить / сдвинуть). Удержание — повтор.
  { const pad = $('#navPad'), bn = $('#bNav');
    // На телефоне крестик и куб видов при открытии скрыты: место нужно модели. Включаются этой же кнопкой.
    // Мобильная версия: телефон, а также сенсорный экран без мыши (планшет, телефон в режиме «для ПК»).
    const phone = matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px), (hover: none) and (pointer: coarse)').matches;
    const tg = $('#navTg');
    const show = on => { pad.hidden = !on; bn.classList.toggle('on', on); if (tg) { tg.classList.toggle('on', on); tg.setAttribute('aria-pressed', on); } document.body.classList.toggle('nocube', phone && !on); };
    show(phone ? false : LS.get('bqr-navpad') !== '0');
    bn.onclick = () => { show(pad.hidden); if (!phone) LS.set('bqr-navpad', pad.hidden ? '0' : '1'); };
    // На телефоне — отдельная кнопка прямо на 3D-окне: включить / выключить крестик и куб видов.
    if (tg) { tg.hidden = !phone; tg.onclick = () => show(pad.hidden); }
    pad.querySelectorAll('[data-nav]').forEach(b => {   // ＋/－ (удержание — повтор)
      let t = null;
      const act = () => { const k = b.dataset.nav; if (k === 'fit') viewer.fit('keep'); else if (viewer.nudge) viewer.nudge(k); };
      const stop = () => { clearInterval(t); t = null; };
      b.onpointerdown = e => { e.preventDefault(); act(); if (b.dataset.nav !== 'fit') { stop(); t = setInterval(act, 280); } };
      b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
    });
  }
  // «Экскурсия»: вид от первого лица, рост 150–190 см (запоминается).
  { const HT = [150, 160, 170, 180, 190], bar = $('#tourBar');
    const drawH = () => { const h = +LS.get('bqr-tourh') || 170; $('#tourH').innerHTML = HT.map(x => `<button data-h="${x}" class="${x === h ? 'on' : ''}">${x}</button>`).join(''); };
    // На телефоне: панель экскурсии поверх всего (кнопка «Выйти» не перекрыта кнопкой крестика видов и панелью «Работы»),
    // а системная кнопка / жест «Назад» выходит из экскурсии, а не уходит со страницы.
    const view = $('#tab-3d');
    const pad = $('#tourPad'), shown = on => { bar.hidden = !on; pad.hidden = !on; view.classList.toggle('touring', on); };
    // кнопки «идти» и «повернуться» — для телефона: пока держите, движение идёт; можно держать две сразу
    pad.oncontextmenu = e => e.preventDefault();
    pad.querySelectorAll('button').forEach(b => {
      const off = () => { b.classList.remove('on'); viewer.tourKey(b.dataset.tk, +b.dataset.te || 0, false); };
      b.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* ok */ } b.classList.add('on'); viewer.tourKey(b.dataset.tk, +b.dataset.te || 0, true); };
      b.onpointerup = b.onpointercancel = b.onlostpointercapture = off;
    });
    const start = h => {
      LS.set('bqr-tourh', String(h)); drawH();
      const was = viewer.touring; viewer.tour(h * 10); shown(true);
      if (!was && !(history.state && history.state.kTour)) { try { history.pushState({ ...(history.state || {}), kTour: 1 }, ''); } catch { /* ok */ } }
    };
    const exit = () => {
      if (viewer.touring) viewer.tour(0);
      shown(false);
      if (history.state && history.state.kTour) history.back();
    };
    viewer.onTourEnd = () => { shown(false); if (history.state && history.state.kTour) history.back(); };
    addEventListener('popstate', () => { if (viewer.touring) { viewer.tour(0); shown(false); } });
    $('#bTour').onclick = () => dialog(`<h2>Экскурсия</h2><p class="muted">Прогулка по модели от первого лица. Выберите рост — камера встанет на высоту глаз.</p>
      <div class="frow tourpick">${HT.map(x => `<button class="btn${x === (+LS.get('bqr-tourh') || 170) ? ' grad' : ''}" data-h="${x}">${x} см</button>`).join('')}</div>
      <p class="hint">Мышь или палец — осмотреться, W A S D или стрелки — идти, колесо — шаг вперёд/назад. На телефоне внизу слева — кнопки «идти», справа — «повернуться»: держите их нажатыми.</p>`, box => {
      box.querySelectorAll('[data-h]').forEach(b => { b.onclick = () => { closeDialog(); start(+b.dataset.h); }; });
    });
    $('#tourH').onclick = e => { const b = e.target.closest('[data-h]'); if (b) start(+b.dataset.h); };
    $('#tourExit').onclick = exit;
  }
  // Восстановить скрытые элементы: кнопка видна, пока что-то скрыто.
  viewer.onVis = n => { const b = $('#bUnhide'); if (!b) return; b.hidden = !n; $('#bUnhideN').textContent = n ? String(n) : ''; };
  $('#bUnhide').onclick = () => { viewer.showAll(); refreshTree(); toast('Скрытые элементы снова показаны', 2200); };
  // Найти деталь по номеру позиции (номер на бирке / в списке деталей), также по обозначению.
  { const b = $('#bTex'), old = $('#texPanel'); if (old) old.remove(); TEX = null; b.hidden = CLIENT; b.classList.remove('on'); b.onclick = () => openTex();
    for (const s of ['#bObj', '#bDimPanel', '#bCheck']) $(s).addEventListener('click', () => { if (TEX) TEX.close(); }); }
  { const b = $('#bCheck'), old = $('#chkPanel'); if (old) old.remove(); b.hidden = CLIENT; b.classList.remove('on'); let chk = null, opening = false;
    b.onclick = async () => {
      if (chk) { chk.close(); return; } if (opening) return; opening = true;
      try {
        const M = await import('./check.js'), v = viewer; openTree(false); if ($('#dimPanel') && !$('#dimPanel').hidden) $('#dimClose').click();
        chk = M.openCheck({ host: $('#tab-3d'), model, viewer: v, esc, toast: t => toast(t, 4000), card: p => { pick(p); }, onClose: () => { chk = null; b.classList.remove('on'); } }); b.classList.add('on');
      } catch (e) { toast('Анализ не открылся: ' + (e.message || e), 4000); } finally { opening = false; }
    };
    for (const s of ['#bObj', '#bDimPanel']) $(s).addEventListener('click', () => { if (chk) chk.close(); });
  }
  // «Сечение»: меню из трёх команд, само окно — js/secui.js
  { const b = $('#bSec'); if (SEC) { try { SEC.close(); } catch { /* ok */ } SEC = null; } b.classList.remove('on');
    popMenu(b, 'Сечение', () => [['all', 'На всю модель', SEC && SEC.kind === 'all', 1], ['block', 'На каждый блок', SEC && SEC.kind === 'block', 1], ['set', 'Настроить по X, Y, Z', SEC && SEC.kind === 'set', 1], SEC && ['', 'Убрать сечение', false, 1]], k => openSec(k));
    for (const s of ['#bObj', '#bDimPanel', '#bCheck', '#bTex']) $(s).addEventListener('click', () => { if (SEC) SEC.close(); }); }
  $('#bFind').onclick = () => {
    dialog(`<h3>Найти деталь</h3><p class="muted">Номер позиции детали (как на бирке), или обозначение.</p>
      <div class="frow"><input id="fdN" type="search" inputmode="numeric" placeholder="Например: 12" autocomplete="off" style="flex:1"><button class="btn grad" id="fdGo">Найти</button></div>
      <p id="fdMsg" class="muted"></p>`, box => {
      const inp = box.querySelector('#fdN'); setTimeout(() => inp.focus(), 30);
      const go = () => {
        const q = inp.value.trim(); if (!q) return;
        const own = model.own || [], low = q.toLowerCase();
        const p = (model.byN && model.byN.get(+q)) || own.find(x => String(x.pos || '').trim().toLowerCase() === low)
          || own.find(x => String(x.des || '').trim().toLowerCase() === low) || own.find(x => String(x.des || '').toLowerCase().includes(low));
        if (!p) { box.querySelector('#fdMsg').textContent = 'Деталь «' + q + '» не найдена. Всего деталей: ' + own.length + '.'; return; }
        closeDialog();
        if (viewer.hidden && viewer.hidden.has(p)) viewer.setHidden([p], false);
        if (viewer.block && p.block !== viewer.block) { $('#blockSel').value = ''; viewer.setBlock(''); }
        pick(p); if (viewer.focusPart) viewer.focusPart(p);
      };
      box.querySelector('#fdGo').onclick = go;
      inp.onkeydown = e => { if (e.key === 'Enter') go(); };
    });
  };
  const setMode = m => {
    document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
    viewer.setMode(m); store.set('bqr-mode', m); moveSegInd();
  };
  document.querySelectorAll('#modeSeg button').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  const savedMode = store.get('bqr-mode', 'color');
  setMode(savedMode === 'mats' ? 'xray' : ['edges', 'wire', 'half', 'xray'].includes(savedMode) ? savedMode : 'color');
  $('#bShadow').onclick = e => { e.currentTarget.classList.toggle('on'); viewer.setShadows(e.currentTarget.classList.contains('on')); };
  { const r = $('#bRaw'); if (r) { r.classList.toggle('on', LS.get('bqr-raw') === '1'); r.onclick = () => { LS.set('bqr-raw', LS.get('bqr-raw') === '1' ? '0' : '1'); location.reload(); }; } }
  gridButton();
  // Подиум по умолчанию выключен; выбор пользователя запоминаем на этом устройстве.
  { const bp = $('#bPodium'); if (bp) {
    const on = LS.get('bqr-podium') === '1';
    bp.classList.toggle('on', on); viewer.setPodium(on);
    bp.onclick = e => { const v = e.currentTarget.classList.toggle('on'); LS.set('bqr-podium', v ? '1' : '0'); viewer.setPodium(v); };
  } }
  // Плавающие инструменты 3D: открыт один; модель сменилась — закрываем
  { for (const x of ['#selPanel', '#ledPanel', '#shotPanel']) { const o = $(x); if (o) o.remove(); }
    const tool = { cur: null };
    const run = (btn, open) => { if (tool.cur) { const same = tool.cur.btn === btn; tool.cur.t.close(); if (same) return; } btn.classList.add('on'); tool.cur = { btn, t: open(() => { btn.classList.remove('on'); tool.cur = null; }) }; };
    const host = $('#tab-3d'), bSel = $('#bSel'), bLed = $('#bLed'), bShot = $('#bShot');
    const plain = () => { if (TEX) TEX.close(); partCard(null); bSel.closest('.dock').querySelectorAll('.grp.open').forEach(g => g.classList.remove('open')); };
    bSel.classList.remove('on'); bLed.classList.remove('on');
    bSel.onclick = () => run(bSel, onClose => { plain(); if (viewer.measuring) $('#bRuler').click(); return openSelect({ host, viewer, plural: (n, a, b, c) => { const m = n % 10, h = n % 100; return n + ' ' + (m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 10 || h >= 20) ? b : c); }, onVis: refreshTree, onClose }); });
    // «Студия»: вид как на фото; у каждой открытой модели включают заново
    const bSt = $('#bStudio'); bSt.hidden = !viewer.setStudio; bSt.classList.remove('on');
    bSt.onclick = async () => {
      const v = viewer, on = !v.studio; if (bSt.disabled) return; bSt.disabled = true;
      try {
        if (on && document.querySelector('#modeSeg button.on')?.dataset.mode !== 'color') setMode('color');
        if (on && !v.glow && v.hasLed()) { const l = ledSaved((model && (model.supaId || model.id)) || ''); v.setGlowLook(l.b / 100, l.t); }
        const now = await v.setStudio(on); if (v === viewer) bSt.classList.toggle('on', now);
      } catch (e) { toast('«Студия» не включилась: ' + (e.message || e), 4000); } finally { bSt.disabled = false; }
    };
    bLed.hidden = !(viewer.hasLed && viewer.hasLed());
    bLed.onclick = () => run(bLed, onClose => { plain(); return openLed({ host, viewer, id: (model && (model.supaId || model.id)) || '', onClose }); });
    bShot.onclick = () => { if (viewer.shotArea) run(bShot, onClose => { plain(); return openShot({ host, viewer, name: (model && model.name) || 'model', toast, onClose }); }); };
  }
  $('#bDims').onclick = e => { e.currentTarget.classList.toggle('on'); viewer.setDims(e.currentTarget.classList.contains('on')); };
  const bFacade = $('#bFacade');
  // «Скрыть фасады»: все, только дверей, только ящиков. Тот же пункт ещё раз — вернуть. Галочка в «Размерах» — все сразу.
  const setFac = k => { viewer.setHideFacades(k); for (const b of [bFacade, $('#bFacadeTop')]) if (b) b.classList.toggle('on', !!k); };
  facSet = setFac;
  if (bFacade) bFacade.onclick = () => setFac(!viewer.hideFacades);
  popMenu($('#bFacadeTop'), 'Скрыть фасады', () => {
    const c = viewer.facadeCount ? viewer.facadeCount() : { all: 0, door: 0, drawer: 0 }, h = viewer.hideFacades;
    return [['all', 'Скрыть все фасады', h === true, c.all], ['door', 'Скрыть фасады дверей', h === 'door', c.door], ['drawer', 'Скрыть фасады ящиков', h === 'drawer', c.drawer], h && ['', 'Показать фасады', false, 1]];
  }, k => { const v = k === 'all' ? true : k || false; setFac(viewer.hideFacades === v ? false : v); if (bFacade) bFacade.dispatchEvent(new Event('facsync')); });
  // Выноски с номерами позиций: кружок на кнопке — размер, цвет, «одинаковые — один раз»
  const bPos = $('#bPos');
  if (bPos) {
    const o = { size: 1, color: '#22c55e', once: false, ...store.get('bqr-poscall', {}) }, dot = bPos.querySelector('.ncol');
    let pop = document.querySelector('.bnpop[data-for="bPos"]'); if (pop) pop.remove();
    pop = document.createElement('div'); pop.className = 'bnpop glass'; pop.dataset.for = 'bPos'; pop.hidden = true;
    pop.innerHTML = `<b>Номера позиций</b><label class="ps-on"><span>Показывать</span><input type="checkbox" class="ps-sw"></label><label><span>Цвет</span><input type="color" class="ps-c"></label>
      <label><span>Размер</span><input type="range" class="ps-s" min="0.7" max="2.2" step="0.1"><i class="bn-sv"></i></label><label title="В одном блоке одинаковый номер подписывается один раз"><span>Одинаковые — один раз</span><input type="checkbox" class="ps-o"></label>`;
    document.body.appendChild(pop);
    const c = pop.querySelector('.ps-c'), z = pop.querySelector('.ps-s'), q = pop.querySelector('.ps-o'), sw = pop.querySelector('.ps-sw'), on = () => bPos.classList.contains('on');
    const paint = () => { c.value = o.color; z.value = o.size; q.checked = !!o.once; sw.checked = on(); pop.querySelector('.bn-sv').textContent = Math.round(o.size * 100) + '%'; dot.style.background = o.color; };
    const set = v => {
      bPos.classList.toggle('on', v); viewer.setPosCalls(v, o); paint();
      const np = v ? model.own.filter(p => hierPos(p)).length : 0;
      if (v && !np) toast('В этой модели нет позиций из Базиса — показаны номера по порядку, как в «Деталировке».', 4200);
      else if (v && np < model.own.length) toast(`Позиции в Базисе проставлены у ${np} деталей из ${model.own.length} — подписаны только они.`, 4200);
    };
    const save = () => { store.set('bqr-poscall', o); paint(); if (on()) viewer.setPosCalls(true, o); };
    const close = e => { if (!pop.contains(e.target) && e.target !== dot) { pop.hidden = true; document.removeEventListener('pointerdown', close, true); } };
    bPos.onclick = e => {
      if (e.target !== dot) return set(!on());
      e.stopPropagation(); pop.hidden = !pop.hidden; if (pop.hidden) return; paint();
      const r = bPos.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(innerWidth - 248, r.right - 240)) + 'px'; pop.style.bottom = (innerHeight - r.top + 10) + 'px'; document.addEventListener('pointerdown', close, true);
    };
    sw.onchange = () => set(sw.checked); c.oninput = () => { o.color = c.value; save(); }; z.oninput = () => { o.size = +z.value; save(); }; q.onchange = () => { o.once = q.checked; save(); };
    paint();
  }
  // Наименование блоков (п.34, 38): подписи блоков шрифтом ГОСТ А на лицевых панелях; кружок на кнопке —
  // настройки: цвет и размер надписей (запоминаются).
  const bNames = $('#bNames');
  if (bNames) {
    const dot = bNames.querySelector('.ncol');
    let col = LS.get('bqr-bname-col') || '#1e1e1e', size = Math.min(3, Math.max(0.4, +LS.get('bqr-bname-size') || 1));
    // п.1 по умолчанию — выноски, привязанные к блоку; «на фасадах» — прежние надписи на лицевой стороне
    const bo = { mode: LS.get('bqr-bname-mode') === 'face' ? 'face' : 'call', stroke: LS.get('bqr-bname-stroke') || '#a855f7', text: LS.get('bqr-bname-text') || '#ffffff' };
    const pop = document.createElement('div'); pop.className = 'bnpop glass'; pop.hidden = true;
    pop.innerHTML = `<b>Надписи блоков</b>
      <div class="bn-row"><button type="button" class="btn sm bn-m" data-m="call">Выноски</button><button type="button" class="btn sm bn-m" data-m="face">На фасадах</button></div>
      <label class="bn-c"><span>Цвет обводки</span><input type="color" class="bn-st"></label>
      <label class="bn-c"><span>Цвет текста</span><input type="color" class="bn-tx"></label>
      <label class="bn-f"><span>Цвет</span><input type="color" class="bn-col"></label>
      <label><span>Размер</span><input type="range" class="bn-size" min="0.4" max="3" step="0.1"><i class="bn-sv"></i></label>`;
    document.body.appendChild(pop);
    const pick = pop.querySelector('.bn-col'), rng = pop.querySelector('.bn-size'), sv = pop.querySelector('.bn-sv');
    pick.value = col; rng.value = size; sv.textContent = Math.round(size * 100) + '%';
    const st = pop.querySelector('.bn-st'), tx = pop.querySelector('.bn-tx');
    st.value = bo.stroke; tx.value = bo.text;
    const modeUi = () => { pop.querySelectorAll('.bn-m').forEach(b => b.classList.toggle('grad', b.dataset.m === bo.mode)); pop.querySelectorAll('.bn-c').forEach(x => { x.hidden = bo.mode !== 'call'; }); pop.querySelector('.bn-f').hidden = bo.mode === 'call'; };
    modeUi();
    const reapply = () => { if (bNames.classList.contains('on')) viewer.setBlockNames(true, col, size, { ...bo, mode: bo.mode === 'face' ? 'face' : 'call' }); };
    pop.querySelectorAll('.bn-m').forEach(b => { b.onclick = () => { bo.mode = b.dataset.m; LS.set('bqr-bname-mode', bo.mode); modeUi(); reapply(); }; });
    st.oninput = () => { bo.stroke = st.value; LS.set('bqr-bname-stroke', bo.stroke); reapply(); };
    tx.oninput = () => { bo.text = tx.value; LS.set('bqr-bname-text', bo.text); reapply(); };
    const paint = () => { if (dot) dot.style.background = col; };
    paint();
    const on = () => bNames.classList.contains('on');
    const set = v => {
      bNames.classList.toggle('on', v);
      viewer.setBlockNames(v, col, size, { ...bo, mode: bo.mode === 'face' ? 'face' : 'call' });
      if (v && !(viewer.nameGroup && viewer.nameGroup.children.length) && !(viewer.nameCalls && viewer.nameCalls.length)) toast('В модели не нашлось блоков с именами (ШК-1, ШК-2…). Имена берутся из групп модели в Базисе.', 4600);
    };
    const place = () => { const r = bNames.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(innerWidth - 248, r.right - 240)) + 'px'; pop.style.bottom = (innerHeight - r.top + 10) + 'px'; };
    const closePop = e => { if (!pop.contains(e.target) && e.target !== dot) { pop.hidden = true; document.removeEventListener('pointerdown', closePop, true); } };
    bNames.onclick = e => {
      if (e.target === dot) {
        e.stopPropagation(); pop.hidden = !pop.hidden;
        if (!pop.hidden) { place(); if (!on()) set(true); document.addEventListener('pointerdown', closePop, true); }
        return;
      }
      set(!on());
    };
    pick.oninput = () => { col = pick.value; LS.set('bqr-bname-col', col); paint(); if (on()) reapply(); };
    let t = 0;
    rng.oninput = () => { size = +rng.value; sv.textContent = Math.round(size * 100) + '%'; LS.set('bqr-bname-size', String(size)); clearTimeout(t); t = setTimeout(() => { if (on()) reapply(); }, 60); };
  }
  const bFit = $('#bFit');
  if (bFit) bFit.onclick = e => {
    const on = !e.currentTarget.classList.contains('on');
    e.currentTarget.classList.toggle('on', on);
    const n = viewer.setFit2(on);
    if (on && !n) toast('Не удалось определить стены/пол/потолок в этой модели для посадки на замер.', 4600);
  };
  // ---- Панель «Размеры»: общие / по шкафам, размер цифр, цвет, линейка
  {
    const panel = $('#dimPanel'), bPanel = $('#bDimPanel');
    const PAL = [null, 0xd81e2c, 0x1e5fd6, 0x1f9d55, 0xe8590c, 0x8b5cf6, 0xdb2777, 0x0891b2, 0x111827];
    const saved = store.get('bqr-dimopts', {});
    const opts = { overall: saved.overall !== false, blocks: saved.blocks !== false, seq: !!saved.seq, facades: !!saved.facades, face: saved.face !== false, facColor: saved.facColor ?? null, seqAxis: { h: true, w: true, d: true, ...(saved.seqAxis || {}) }, scale: +saved.scale || 1, color: saved.color ?? null, innerColor: saved.innerColor ?? null, fitColor: saved.fitColor ?? null, rulerColor: saved.rulerColor ?? null, ...dimStyle(saved) };
    if (viewer.setDimOpts) viewer.setDimOpts(opts);
    const save = () => store.set('bqr-dimopts', viewer.dimOpts || opts);
    const sync = () => {
      const dimsOn = $('#bDims').classList.contains('on');
      $('#dOverall').classList.toggle('on', opts.overall); $('#dBlocks').classList.toggle('on', opts.blocks);
      $('#dOverall').classList.toggle('off-parent', !dimsOn); $('#dBlocks').classList.toggle('off-parent', !dimsOn);
      $('#dSeq').classList.toggle('on', opts.seq); $('#dSeq').classList.toggle('off-parent', !dimsOn); $('#dSeqAx').hidden = !opts.seq;
      $('#dSeqAx').querySelectorAll('button').forEach(b => { const on = opts.seqAxis[b.dataset.ax] !== false; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      $('#dFac').classList.toggle('on', opts.facades); $('#dFace').classList.toggle('on', opts.face);
      const any = dimsOn || opts.facades || $('#bFacade').classList.contains('on') || $('#bFit').classList.contains('on') || (viewer.measureCount && viewer.measureCount() > 0);
      bPanel.classList.toggle('has-on', !!any);
      bPanel.classList.toggle('on', !panel.hidden);
    };
    const setRuler = on => {
      if (!viewer.setMeasure) return;
      viewer.setMeasure(on); $('#bRuler').classList.toggle('on', on);
      $('#bRuler').querySelector('span').textContent = on ? 'Линейка вкл.' : 'Линейка';
    };
    const openPanel = on => {
      panel.hidden = !on;
      if (on && !$('#objPanel').hidden) openTree(false);
      if (!on) setRuler(false);
      sync();
    };
    bPanel.onclick = () => openPanel(panel.hidden);
    $('#dimClose').onclick = () => openPanel(false);
    $('#bObj').addEventListener('click', () => { if (!panel.hidden) openPanel(false); });
    const turnDimsOn = () => { if (!$('#bDims').classList.contains('on')) $('#bDims').click(); };
    $('#dOverall').onclick = () => { opts.overall = !opts.overall; viewer.setDimOpts({ overall: opts.overall }); if (opts.overall) turnDimsOn(); save(); sync(); };
    $('#dBlocks').onclick = () => { opts.blocks = !opts.blocks; viewer.setDimOpts({ blocks: opts.blocks }); if (opts.blocks) turnDimsOn(); save(); sync(); };
    $('#dSeq').onclick = () => { opts.seq = !opts.seq; if (opts.seq && !Object.values(opts.seqAxis).some(Boolean)) opts.seqAxis = { h: true, w: true, d: true }; viewer.setDimOpts({ seq: opts.seq, seqAxis: opts.seqAxis }); if (opts.seq) turnDimsOn(); save(); sync(); };
    $('#dFac').onclick = () => { opts.facades = !opts.facades; if (opts.facades && viewer.hideFacades) $('#bFacade').click(); viewer.setDimOpts({ facades: opts.facades }); save(); sync(); };
    $('#dFace').onclick = () => { opts.face = !opts.face; viewer.setDimOpts({ face: opts.face }); save(); sync(); };
    $('#dSeqAx').onclick = e => { const b = e.target.closest('button[data-ax]'); if (!b) return; const k = b.dataset.ax; opts.seqAxis = { ...opts.seqAxis, [k]: opts.seqAxis[k] === false }; viewer.setDimOpts({ seqAxis: opts.seqAxis }); turnDimsOn(); save(); sync(); };
    for (const id of ['#bDims', '#bFacade', '#bFit']) $(id).addEventListener('click', () => setTimeout(sync, 0));
    $('#bFacade').addEventListener('facsync', sync);
    dimStyleUi($('#dStyle'), () => opts, x => { Object.assign(opts, x); viewer.setDimOpts(x); save(); });
    // мм ↔ дюймы (1/16): размеры в 3D, карточка, списки, бирки, чертежи
    const drawUnit = () => $('#dUnit').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.u === getUnit()));
    drawUnit();
    $('#dUnit').onclick = e => {
      const b = e.target.closest('button[data-u]'); if (!b || b.dataset.u === getUnit()) return;
      setUnit(b.dataset.u); drawUnit(); viewer.setDimOpts({});
      if (viewer.selected && !$('#card').hidden) partCard(viewer.selected.part);
      toast(getUnit() === 'in' ? 'Размеры в дюймах (точность 1/16)' : 'Размеры в миллиметрах');
    };
    const sc = $('#dScale');
    sc.value = Math.round(opts.scale * 100); $('#dScaleV').textContent = sc.value + '%';
    sc.oninput = () => { $('#dScaleV').textContent = sc.value + '%'; };
    sc.onchange = () => { opts.scale = sc.value / 100; viewer.setDimOpts({ scale: opts.scale }); save(); };
    const hex = c => '#' + c.toString(16).padStart(6, '0');
    // Цвет выбирается для каждого вида размеров отдельно: габариты, между полками, посадка, линейка.
    const DEF = { color: 0xd81e2c, innerColor: 0x1e5fd6, fitColor: 0x1f9d55, rulerColor: 0xe8590c, facColor: 0x6d28d9 };
    let kind = 'color';
    const drawPal = () => {
      const cur = opts[kind] ?? null;
      $('#dPal').innerHTML = PAL.map(c => `<button data-c="${c ?? ''}" class="${c === null ? 'auto' : ''}${(c ?? null) === cur ? ' on' : ''}" title="${c === null ? 'Как обычно (по умолчанию)' : hex(c)}" style="background:${c === null ? `radial-gradient(circle, #fff 0 34%, ${hex(DEF[kind])} 37%)` : hex(c)}"></button>`).join('');
      $('#dKind').querySelectorAll('button').forEach(x => {
        x.classList.toggle('on', x.dataset.k === kind);
        x.style.setProperty('--kc', hex(opts[x.dataset.k] ?? DEF[x.dataset.k]));
      });
    };
    $('#dKind').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; kind = b.dataset.k; drawPal(); };
    $('#dPal').onclick = e => {
      const b = e.target.closest('button[data-c]'); if (!b) return;
      opts[kind] = b.dataset.c === '' ? null : +b.dataset.c;
      viewer.setDimOpts({ [kind]: opts[kind] }); save(); drawPal();
    };
    drawPal();
    $('#bRuler').onclick = () => setRuler(!viewer.measuring);
    $('#bRulerClr').onclick = () => { if (viewer.clearMeasures) viewer.clearMeasures(); sync(); };
    viewer.onMeasure = () => sync();
    $('#dPosClr').onclick = () => { if (!viewer.setDimPos) return; viewer.setDimPos({}); dimsMoved(); toast('Размеры вернулись на свои места'); };
    viewer.onDimMove = () => dimsMoved();
    if (viewer.setDimPos) { viewer.setDimPos(store.get(dimPosKey(), {})); dimPosBtn(); }
    if (!window.__rulEsc) { window.__rulEsc = true; document.addEventListener('keydown', e => { if (e.key === 'Escape' && window.profi3d && window.profi3d.cancelMeasure) window.profi3d.cancelMeasure(); }); }
    sync();
  }
  const bRoom = $('#bRoom');
  if (bRoom) bRoom.onclick = e => { e.currentTarget.classList.toggle('on'); viewer.setAutoRoom(e.currentTarget.classList.contains('on')); };
  const bLayout = $('#bLayout');
  if (bLayout) bLayout.onclick = () => { bLayout.closest('.grp')?.classList.remove('open'); startLayoutEdit(); };
  const bTools = $('#bTools');
  if (bTools) bTools.onclick = () => { bTools.closest('.grp')?.classList.remove('open'); openTools({ dialog, closeDialog }); };
  const bMore = $('#bMore');
  if (bMore) {
    // «⋮» раскрывает инструменты; состояние запоминаем (на компьютере удобно оставить открытым)
    const dock = document.querySelector('.dock');
    const setOpen = open => { dock.classList.toggle('open', open); bMore.classList.toggle('on', open); };
    setOpen(store.get('bqr-dock-open', false) && innerWidth > 760);
    bMore.onclick = () => { const open = !dock.classList.contains('open'); setOpen(open); store.set('bqr-dock-open', open); };
  }
  // группы нижней панели («Вид», «Размеры», «Ещё») — выпадающие меню
  const grps = [...document.querySelectorAll('.dock .grp')];
  const closeGrps = except => grps.forEach(g => { if (g !== except) g.classList.remove('open'); });
  grps.forEach(g => {
    g.querySelector('.gbtn').onclick = e => { e.stopPropagation(); closeGrps(g); g.classList.toggle('open'); };
    // переключатели (галочки) оставляют меню открытым, действия — закрывают
    g.querySelectorAll('.pop > :not(.tg):not(.spdrow)').forEach(b => b.addEventListener('click', () => g.classList.remove('open')));
    g.querySelector('#bNotes')?.addEventListener('click', () => g.classList.remove('open'));
  });
  if (!window.__grpDoc) {
    window.__grpDoc = true;
    document.addEventListener('pointerdown', e => { if (!e.target.closest('.dock .grp')) document.querySelectorAll('.dock .grp.open').forEach(g => g.classList.remove('open')); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.dock .grp.open').forEach(g => g.classList.remove('open')); });
  }
  document.querySelectorAll(TAB_BTNS).forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
  $('#tabMore').onclick = () => tabMenu($('#tabMenu').hidden);
  scrollEnds();
  if (!window.__tabOut) { window.__tabOut = true;
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#tabMenu, #tabMore')) tabMenu(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') tabMenu(false); });
    addEventListener('resize', () => tabMenu(false));
  }

  const d = +params.get('d');
  current = '';
  showTab(params.get('tab') || '3d');
  if (params.get('render')) setTimeout(showRenderLink, 1200);
  if (params.get('ar')) setTimeout(showAR, 900);       // ссылка и QR «Примерить в комнате»
  if (!(d && model.byN.get(d)) && viewer.intro) { viewer.intro(220); if (CLIENT) setTimeout(() => viewer.spin(true), 1700); }
  // подсказки по экрану — один раз, при первом открытии модели на этом устройстве
  setTimeout(() => { if (current === '3d' && $('#dlg').hidden) startTour(MODEL_STEPS, { key: 'kontur-tour-model' }); }, 2200);
  if (d && model.byN.get(d)) {
    const p = model.byN.get(d);
    pick(p, { ghost: true, focus: true });
    if (store.get(modeKey(), false)) markScanned(d);
  }
  // USB-сканер в 3D-режиме: цифры + Enter
  let buf = '', bt = 0;
  addEventListener('keydown', e => {
    if (current === 'check' || e.target.tagName === 'INPUT') return;
    const now = Date.now(); if (now - bt > 120) buf = ''; bt = now;
    if (e.key === 'Enter') { const r = buf; buf = ''; if (r.length > 1) { const x = parseScan(r); if (x && x.n) { pick(model.byN.get(x.n), { ghost: true, focus: true }); if (store.get(modeKey(), false)) markScanned(x.n); } } }
    else if (e.key.length === 1) buf += e.key;
  });
}

// Кабинет администратора: пользователи (блокировка, роли, их модели) и счётчик посещений.
// «Управление → Сообщения и техработы»: окно техработ у всех (вкл/выкл) и сообщения администрации всем пользователям.
async function drawMsg(box) {
  box.innerHTML = `<div class="loading" style="position:static;padding:40px">${DOTS}</div>`;
  let mt = null, list = [], err = '';
  let tk = null;
  try { [mt, list, tk] = await Promise.all([api.getSetting('maint').catch(() => null), api.listBroadcasts(), api.getSetting('ticker').catch(() => null)]); } catch (x) { err = x.message || String(x); }
  mt = { on: false, text: '', ...(mt || {}) };
  tk = TK.tickerNorm(tk);
  const dl = v => { const d = v ? new Date(v) : null; return d && isFinite(d) ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''; };
  const who = id => id ? (id === me.id ? 'только вам (проверка)' : 'одному пользователю') : 'всем';
  box.innerHTML = `<div class="admmsg">
    <section class="folder" id="tkBox"><h2>Бегущая строка</h2>
      <p class="muted">Строка бежит в шапке всех страниц сайта, по центру, шрифтом ГОСТ А. Появляется у пользователей в течение 2 минут.</p>
      <p class="mtstate ${TK.tickerActive(tk) ? 'on' : ''}">${TK.tickerActive(tk) ? '● Сейчас показывается у всех' : tk.on ? '○ Включена, но сейчас вне времени показа' : '○ Выключена'}</p>
      <textarea id="tkText" rows="2" maxlength="600" placeholder="Текст бегущей строки">${esc(tk.text)}</textarea>
      <div class="tkprev ticker${tk.color === 'auto' ? ' auto' : ''}" id="tkLook" style="${tk.color === 'auto' ? '' : '--tk:' + tk.color}"><span class="ticker-t"></span></div>
      <div class="tkrow"><label class="chk"><input type="checkbox" id="tkAuto"${tk.color === 'auto' ? ' checked' : ''}> Цвет под фон (белый на тёмном, чёрный на светлом)</label>
        <label>Цвет всей строки <input type="color" id="tkColor" value="${tk.color === 'auto' ? '#a855f7' : tk.color}"${tk.color === 'auto' ? ' disabled' : ''}></label></div>
      <div class="tkrow"><label>Цвет выделенного <input type="color" id="tkSelC" value="#ff3b3b"></label>
        <button class="btn sm" id="tkPaint" type="button">Покрасить выделенные буквы</button><button class="btn sm" id="tkUnpaint" type="button">Убрать цвета букв</button>
        <span class="muted">Выделите буквы в тексте выше мышкой. После правки текста цвета букв лучше покрасить заново.</span></div>
      <div class="tkrow">
        <label>Скорость <input type="range" id="tkSpeed" min="10" max="300" step="5" value="${tk.speed}"> <span id="tkSpv">${tk.speed}</span> пикс/с</label></div>
      <div class="tkrow"><label>Показывать с <input type="datetime-local" id="tkFrom" value="${dl(tk.from)}"></label>
        <label>по <input type="datetime-local" id="tkTo" value="${dl(tk.to)}"></label><span class="muted">Пусто — без ограничения.</span></div>
      <div class="frow"><button class="btn" id="tkPrev" type="button">Предпросмотр (только у вас)</button><span class="sp"></span>
        ${tk.on ? '<button class="btn" id="tkSave" type="button">Сохранить</button><button class="btn grad" id="tkOff" type="button">Выключить</button>' : '<button class="btn grad" id="tkOn" type="button">Включить у всех</button>'}</div>
    </section>
    <section class="folder"><h2>Технические работы</h2>
      <p class="muted">Пока включено, у всех, кто сейчас на сайте, всплывает окно с этим текстом (появляется в течение 30 секунд). Закрыть его можно — через 10 минут покажется снова. Выключите, когда закончите: у пользователей окно пропадёт, а если сайт обновился, им предложат обновить страницу.</p>
      <p class="mtstate ${mt.on ? 'on' : ''}">${mt.on ? '● Окно техработ сейчас ВКЛЮЧЕНО у всех' : '○ Выключено'}</p>
      <textarea id="mtText" rows="3" maxlength="400" placeholder="${esc(MAINT_TEXT)}">${esc(mt.text || '')}</textarea>
      <p class="hint">Пусто — стандартный текст: «${esc(MAINT_TEXT.replace('\n', ' '))}»</p>
      <div class="frow"><button class="btn" id="mtPrev" type="button">Предпросмотр (только у вас)</button><span class="sp"></span>
        ${mt.on ? '<button class="btn" id="mtSave" type="button">Сохранить текст</button><button class="btn grad" id="mtOff" type="button">Выключить</button>' : '<button class="btn grad" id="mtOn" type="button">Включить у всех</button>'}</div>
    </section>
    <section class="folder"><h2>Сообщение всем пользователям</h2>
      <p class="muted">Всплывает у всех, кто на сайте (в течение 30 секунд), и у тех, кто зайдёт позже в течение 7 дней, — один раз, в окне с красной рамкой (при включённой неоновой подсветке — с красным неоном). Клиентам по ссылке «только 3D» не показывается.</p>
      <input id="bcTitle" maxlength="120" placeholder="Заголовок (необязательно)">
      <textarea id="bcBody" rows="4" maxlength="2000" placeholder="Текст сообщения"></textarea>
      <label class="chk"><input type="checkbox" id="bcMe" checked> Только мне — проверить, как выглядит у пользователей</label>
      <p class="err" id="bcErr"></p>
      <div class="frow"><button class="btn" id="bcPrev" type="button">Предпросмотр</button><span class="sp"></span><button class="btn grad" id="bcSend" type="button">Отправить</button></div>
    </section>
    <section class="folder"><h2>Отправленные</h2>
      ${err ? `<p class="err">${esc(err)}</p>` : list.length ? `<div class="bclist">${list.map(m => `<div class="bcrow${m.active ? '' : ' off'}">
        <div><small>${new Date(m.created_at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })} · ${who(m.only_to)}${m.active ? '' : ' · убрано'}</small>
          ${m.title ? `<b>${esc(m.title)}</b>` : ''}<span>${esc(m.body)}</span></div>
        <button class="btn sm" data-bc="${m.id}" data-v="${m.active ? 0 : 1}" type="button">${m.active ? 'Убрать' : 'Вернуть'}</button></div>`).join('')}</div>`
      : '<p class="muted">Сообщений пока не было.</p>'}
    </section></div>`;
  const q = s => box.querySelector(s);
  let tkSpans = (tk.spans || []).slice();
  const tkLook = () => { const v = TK.tickerNorm(tkVal(true)), el = q('#tkLook'); el.classList.toggle('auto', v.color === 'auto'); if (v.color === 'auto') el.style.removeProperty('--tk'); else el.style.setProperty('--tk', v.color); el.firstElementChild.replaceChildren(...TK.tickerNodes(v)); };
  const tkVal = on => ({ on, text: q('#tkText').value.trim(), color: q('#tkAuto').checked ? 'auto' : q('#tkColor').value, speed: +q('#tkSpeed').value, spans: tkSpans,
    from: q('#tkFrom').value ? new Date(q('#tkFrom').value).toISOString() : '', to: q('#tkTo').value ? new Date(q('#tkTo').value).toISOString() : '' });
  q('#tkSpeed').oninput = e => { q('#tkSpv').textContent = e.target.value; };
  q('#tkAuto').onchange = () => { q('#tkColor').disabled = q('#tkAuto').checked; tkLook(); };
  q('#tkColor').oninput = tkLook; q('#tkText').oninput = tkLook;
  q('#tkPaint').onclick = () => {
    const ta = q('#tkText'), lead = ta.value.length - ta.value.trimStart().length;   // в строку уходит текст без пробелов в начале
    const a = ta.selectionStart - lead, b = ta.selectionEnd - lead;
    if (!(b > a)) { toast('Сначала выделите буквы в тексте строки'); return; }
    tkSpans = tkSpans.filter(x => x.e <= a || x.s >= b); tkSpans.push({ s: Math.max(0, a), e: b, c: q('#tkSelC').value }); tkLook();
    toast('Покрашено. Нажмите «Сохранить» или «Включить у всех».', 2500);
  };
  q('#tkUnpaint').onclick = () => { tkSpans = []; tkLook(); };
  tkLook();
  q('#tkPrev').onclick = () => { if (!q('#tkText').value.trim()) { toast('Напишите текст строки'); return; } TK.showTicker(tkVal(true), true); toast('Предпросмотр в шапке — только у вас', 2500); };
  const setTk = async (on, msg) => {
    const v = tkVal(on); if (on && !v.text) { toast('Напишите текст строки'); return; }
    try { await api.setSetting('ticker', v); TK.showTicker(v); toast(msg); drawMsg(box); } catch (x) { toast('Ошибка: ' + (x.message || x)); }
  };
  if (q('#tkOn')) q('#tkOn').onclick = () => setTk(true, '✓ Бегущая строка включена');
  if (q('#tkOff')) q('#tkOff').onclick = () => setTk(false, '✓ Бегущая строка выключена');
  if (q('#tkSave')) q('#tkSave').onclick = () => setTk(true, '✓ Бегущая строка сохранена');
  const mtText = () => q('#mtText').value.trim();
  q('#mtPrev').onclick = () => showMaint(mtText(), true);
  const setMt = async (on, msg) => {
    try { await api.setSetting('maint', { on, text: mtText() }); toast(msg); drawMsg(box); } catch (x) { toast('Ошибка: ' + (x.message || x)); }
  };
  if (q('#mtOn')) q('#mtOn').onclick = () => { if (confirm('Включить окно «технические работы» у всех пользователей, кто сейчас на сайте?')) setMt(true, '✓ Окно техработ включено'); };
  if (q('#mtOff')) q('#mtOff').onclick = () => setMt(false, '✓ Окно техработ выключено');
  if (q('#mtSave')) q('#mtSave').onclick = () => setMt(true, '✓ Текст сохранён');
  const draft = () => ({ title: q('#bcTitle').value.trim(), body: q('#bcBody').value.trim(), only_to: q('#bcMe').checked ? me.id : null, created_at: new Date().toISOString() });
  q('#bcPrev').onclick = () => { const m = draft(); if (!m.body) { q('#bcErr').textContent = 'Напишите текст сообщения.'; return; } popWin('msgPop', 'kmsg', msgHTML(m, true)); };
  q('#bcSend').onclick = async () => {
    const m = draft(); q('#bcErr').textContent = '';
    if (!m.body) { q('#bcErr').textContent = 'Напишите текст сообщения.'; return; }
    if (!m.only_to && !confirm('Отправить сообщение ВСЕМ пользователям? Оно всплывёт у всех, кто сейчас на сайте.')) return;
    const b = q('#bcSend'); b.disabled = true;
    try { await api.sendBroadcast({ title: m.title, body: m.body, onlyTo: m.only_to }); toast(m.only_to ? '✓ Отправлено только вам — окно появится в течение 30 секунд' : '✓ Сообщение отправлено всем'); drawMsg(box); setTimeout(checkMsgs, 800); }
    catch (x) { q('#bcErr').textContent = x.message || String(x); b.disabled = false; }
  };
  box.querySelectorAll('[data-bc]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { await api.setBroadcastActive(+b.dataset.bc, b.dataset.v === '1'); drawMsg(box); } catch (x) { toast('Ошибка: ' + (x.message || x)); b.disabled = false; }
  });
}
// view — какую вкладку открыть после кнопки «Обновить». Данные загружаются здесь один раз, правки меняют их на месте.
async function adminPage(view) {
  $('#home').hidden = false;
  if (!me || me.role !== 'admin') {
    $('#home').innerHTML = '<div class="doc"><h1>Нет доступа</h1><p class="muted">Нужны права администратора.</p><p><a href="./">← На главную</a></p></div>';
    return;
  }
  $('#home').innerHTML = `<div class="doc"><div class="loading" style="position:static;padding:80px">${DOTS}</div></div>`;
  let users = [], models = [], stats = [], sizes = null, times = null;
  const almDay = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Asia/Almaty' });   // YYYY-MM-DD по Алматы
  const today0 = almDay(Date.now());
  const dayShift = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  try {
    [users, models, stats, sizes, times] = await Promise.all([
      api.listUsers(), api.listAllModels(), api.visitStats().catch(() => []),
      api.modelSizes().catch(() => null), api.userTime(dayShift(today0, -89)).catch(() => null)
    ]);
  } catch (e) {
    $('#home').innerHTML = `<div class="doc"><h1>Управление</h1><p class="muted">Не удалось загрузить: ${esc(e.message || e)}</p><p><a href="./">← Назад</a></p></div>`;
    return;
  }
  const num = x => Number(x || 0);
  // Новое с прошлого захода в «Управление»: +N зелёным у счётчиков, новые пользователи и модели подсвечены.
  // Время прошлого захода держим на всю вкладку (sessionStorage) — перезагрузка не сбрасывает подсветку.
  let since = sessionStorage.getItem('bqr-adm-since');
  if (since == null) { since = admSeen(); sessionStorage.setItem('bqr-adm-since', since); }
  LS.set('bqr-adm-seen', new Date().toISOString()); admNewsCache = null; refreshAdmBadge();
  const isNew = t => !!since && !!t && t > since;
  // Просмотренное (кликнули по пользователю/модели или «Всё просмотрено») больше не зелёное — и после перезагрузки.
  let viewed; try { viewed = new Set(JSON.parse(sessionStorage.getItem('bqr-adm-viewed') || '[]')); } catch { viewed = new Set(); }
  const newU = new Set(users.filter(u => isNew(u.created_at) && !viewed.has(u.id)).map(u => u.id));
  const newM = new Set(models.filter(m => isNew(m.created_at) && !viewed.has(m.id)).map(m => m.id));
  const plus = (n, k) => ` <em class="plusn" data-plus="${k}" title="Новых с прошлого захода">${n ? '+' + n : ''}</em>`;
  const byOwner = {};
  for (const m of models) (byOwner[m.owner] = byOwner[m.owner] || []).push(m);
  // п.24 Вес файлов: данные модели (как выгружены) + обложка + файл Базиса; итог на пользователя.
  const sizeOf = {}, ownBytes = {};
  if (sizes) for (const r of sizes) {
    const t = num(r.data_bytes) + num(r.thumb_bytes) + num(r.bfile_bytes);
    sizeOf[r.id] = { t, d: num(r.data_bytes), th: num(r.thumb_bytes), b: num(r.bfile_bytes) };
    ownBytes[r.owner] = (ownBytes[r.owner] || 0) + t;
  }
  for (const m of models) if (sizeOf[m.id]) { m.size = sizeOf[m.id].t; m.sizeTip = `Модель ${fmtBytes(sizeOf[m.id].d)} · обложка ${fmtBytes(sizeOf[m.id].th)}${sizeOf[m.id].b ? ' · файл Базиса ' + fmtBytes(sizeOf[m.id].b) : ''}`; }
  const allBytes = Object.values(ownBytes).reduce((a, b) => a + b, 0);
  // п.23 Время на сайте: секунды по дням и часам (по Алматы), на пользователя и всего.
  const tUser = {}, tDay = {}, tDayUsers = {};
  for (const r of times || []) {
    const u = tUser[r.uid] = tUser[r.uid] || { total: 0, day: {}, hour: new Array(24).fill(0) };
    u.total += r.sec; u.day[r.day] = (u.day[r.day] || 0) + r.sec; u.hour[r.hour] += r.sec;
    tDay[r.day] = (tDay[r.day] || 0) + r.sec; (tDayUsers[r.day] = tDayUsers[r.day] || new Set()).add(r.uid);
  }
  const fmtDur = sec => { const m = Math.round((sec || 0) / 60); return m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч ' + (m % 60 ? (m % 60) + ' мин' : '').trim(); };
  const sumDays = (u, n) => { let a = 0; for (let i = 0; i < n; i++) a += (u.day[dayShift(today0, -i)] || 0); return a; };
  const totalVisits = stats.reduce((a, s) => a + num(s.total), 0);
  const today = new Date().toISOString().slice(0, 10);
  const todayRow = stats.find(s => String(s.day).slice(0, 10) === today);
  const days = [...stats].sort((a, b) => String(b.day).localeCompare(String(a.day))).slice(0, 14);

  const badge = u => `${u.role === 'admin' ? '<span class="badge adm">админ</span>' : ''}${u.blocked ? '<span class="badge blk">заблокирован</span>' : ''}${u.paused ? '<span class="badge psd">приостановлен</span>' : ''}${u.tester ? '<span class="badge tst">тестировщик</span>' : ''}`;
  // Активный: за 7 дней был на сайте от 5 минут или загрузил модель.
  const active = u => !u.blocked && ((times && tUser[u.id] ? sumDays(tUser[u.id], 7) : 0) >= 300 || (byOwner[u.id] || []).some(m => Date.now() - new Date(m.updated_at || m.created_at || 0) < 7 * 864e5));
  // Свёрнутые карточки пользователей (по клику на шапку раскрываются модели) и сортировка — запоминаем.
  const uopt = store.get('bqr-admusers', {});
  let collapsedAll = !!uopt.collapsed, sortBy = uopt.sort || 'date';
  const openSet = new Set(), closedSet = new Set();
  let online = new Set();
  const isOpen = id => collapsedAll ? openSet.has(id) : !closedSet.has(id);
  // Анкета пользователя (видят только админы — страница «Управление» открыта лишь им)
  const uinfo = u => [
    ['Имя', u.first_name], ['Пол', u.gender === 'm' ? 'Мужской' : u.gender === 'f' ? 'Женский' : ''],
    ['Страна', u.country], ['Город', u.city], ['Почта', u.email], ['Подпись для клиентов', u.display_name],
    ['Роль', u.role === 'admin' ? 'Администратор' : u.tester ? 'Тестировщик' : 'Пользователь'],
    ['Зарегистрирован', u.created_at ? new Date(u.created_at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : ''],
    ['Моделей', String((byOwner[u.id] || []).length)],
    ['Вес файлов', sizes ? fmtBytes(ownBytes[u.id] || 0) : ''],
    ['На сайте сегодня', times && tUser[u.id] ? fmtDur(tUser[u.id].day[today0] || 0) : ''],
    ['За 7 дней', times && tUser[u.id] ? fmtDur(sumDays(tUser[u.id], 7)) : ''],
    ['За 90 дней', times && tUser[u.id] ? fmtDur(tUser[u.id].total) : ''],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v ? esc(v) : '<span class="muted">—</span>'}</dd></div>`).join('');
  // Время пользователя: по дням (14 дней) и по часам суток (за 30 дней).
  const utime = u => {
    if (!times) return '';
    const t = tUser[u.id];
    if (!t) return '<p class="muted utnone">Время на сайте: пока нет данных (считается с 20.12.2026, когда человек заходит под своим логином).</p>';
    const d14 = []; for (let i = 13; i >= 0; i--) d14.push(dayShift(today0, -i));
    const h30 = new Array(24).fill(0);
    for (const r of times) if (r.uid === u.id && r.day >= dayShift(today0, -29)) h30[r.hour] += r.sec;
    return `<div class="utime">
      <div><small>По дням (14 дн.)</small>${miniBars(d14.map(d => (t.day[d] || 0) / 60), { labels: d14.map(d => d.slice(8, 10) + '.' + d.slice(5, 7)), tip: (v, l) => l + ': ' + fmtDur(v * 60), every: 7 })}</div>
      <div><small>По часам суток (30 дн., время Алматы)</small>${miniBars(h30.map(x => x / 60), { labels: h30.map((_, i) => String(i).padStart(2, '0') + ':00'), tip: (v, l) => l + ': ' + fmtDur(v * 60), every: 6, color: '#0aa6c2' })}</div>
    </div>`;
  };
  const userSection = u => {
    const mine = byOwner[u.id] || [];
    const self = u.id === me.id, on = online.has(u.id);
    return `<section class="folder ucard${isOpen(u.id) ? '' : ' shut'}${newU.has(u.id) ? ' isnew' : ''}" data-uid="${u.id}">${active(u) ? '<i class="uact" title="Активный пользователь: заходил или загружал модели за последние 7 дней">🔥</i>' : ''}
      <h2 class="uhead" data-toggle="${u.id}" title="Показать или скрыть модели"><span class="chev">▾</span><i class="odot${on ? ' on' : ''}" title="${on ? 'В сети' : 'Не в сети'}"></i><b>${esc(u.login)}</b>${u.first_name ? ` <span class="uname">${esc(u.first_name)}</span>` : ''} ${badge(u)}${on ? '<span class="badge onl">в сети</span>' : ''}
        ${newU.has(u.id) ? '<em class="plusn">новый</em>' : ''}${mine.some(m => newM.has(m.id)) ? `<em class="plusn">+${mine.filter(m => newM.has(m.id)).length} мод.</em>` : ''}${srcSum(mine)}<small>${mine.length} мод.${sizes ? ' · ' + fmtBytes(ownBytes[u.id] || 0) : ''}${times && tUser[u.id] ? ' · ⏱ ' + fmtDur(sumDays(tUser[u.id], 7)) + ' за 7 дн.' : ''}${u.email ? ' · ' + esc(u.email) : ''} · ${new Date(u.created_at).toLocaleDateString('ru-RU')}</small></h2>
      <dl class="uinfo">${uinfo(u)}</dl>${utime(u)}
      <div class="uacts">${self ? '<span class="muted">это вы</span>' : `
        <button class="btn sm b-red" data-act="block" data-id="${u.id}" data-v="${u.blocked ? 0 : 1}">${u.blocked ? 'Разблокировать' : 'Заблокировать'}</button>
        <button class="btn sm b-blue" data-act="pause" data-id="${u.id}" data-v="${u.paused ? 0 : 1}" title="Не сможет загружать модели; уже загруженными пользуется">${u.paused ? 'Возобновить' : 'Приостановить'}</button>
        <button class="btn sm b-orange${u.tester ? ' on' : ''}" data-act="tester" data-id="${u.id}" data-v="${u.tester ? 0 : 1}" aria-pressed="${!!u.tester}" title="Тестировщик раньше других видит новые функции. Прав админа не даёт">${u.tester ? 'Снять тестировщика' : 'Тестировщик'}</button>
        <button class="btn sm b-green" data-act="role" data-id="${u.id}" data-v="${u.role === 'admin' ? 'user' : 'admin'}">${u.role === 'admin' ? 'Снять админа' : 'Сделать админом'}</button>`}</div>
      ${mine.length ? '<div class="mlist">' + mine.map((m, i) => smcard(m, i)).join('') + '</div>' : '<p class="muted">Нет моделей</p>'}
    </section>`;
  };

  $('#home').innerHTML = `<div class="doc admdoc">
    <div class="homehead"><div><small>Администратор</small><h1>Управление</h1></div><span class="sp"></span><span class="upbox"><button class="btn sm" id="admReload" type="button" title="Загрузить списки заново"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6"/></svg><span>Обновить</span></button></span><a class="btn" href="./?my=1" style="text-decoration:none">${ICON.list}<span>Мои работы</span></a></div>
    <div class="statrow">
      <div class="stat"><b>${totalVisits}</b><span>всего заходов</span></div>
      <div class="stat"><b>${todayRow ? num(todayRow.total) : 0}</b><span>сегодня</span></div>
      <div class="stat"><b>${users.length}${plus(newU.size, 'u')}</b><span>пользователей</span></div>
      <div class="stat"><b><i class="cnt" data-cnt="m">${models.length}</i>${plus(newM.size, 'm')}</b><span>моделей</span></div>
      <div class="stat"><b data-cnt="src">${models.length - models.filter(isP100).length} / ${models.filter(isP100).length}</b><span>Базис / PRO100</span></div>
      ${sizes ? `<div class="stat"><b data-cnt="size">${fmtBytes(allBytes)}</b><span>вес всех файлов</span></div>` : ''}
    </div>
    <div id="admSupa" class="supa" hidden></div>
    <p class="admnew"${newU.size + newM.size ? '' : ' hidden'}><span>Новое с прошлого захода подсвечено зелёным — исчезает, когда откроете.</span> <button class="btn sm" id="admSeenAll" type="button">Всё просмотрено</button></p>
    ${days.length ? `<details class="vdays"><summary>Заходы по дням</summary><div class="vtable">${days.map(s => `<div><span>${new Date(s.day).toLocaleDateString('ru-RU')}</span><b>${num(s.total)}</b><small>${num(s.uniq)} уник.</small></div>`).join('')}</div></details>` : '<p class="muted">Посещений пока нет.</p>'}
    <div class="sw admsw"><button data-view="users" class="on">Пользователи (${users.length})${plus(newU.size, 'u')}</button><button data-view="models">Все модели (<span class="cnt" data-cnt="m">${models.length}</span>)${plus(newM.size, 'm')}</button><button data-view="black">Чёрный список (<span class="cnt" data-cnt="blk">${users.filter(u => u.blocked).length}</span>)</button><button data-view="support">Поддержка</button><button data-view="upd">История обновлений</button><button data-view="msg">Сообщения и техработы</button><button data-view="err">Анализ ошибок<em class="plusn bad" id="anCnt"></em></button><button data-view="att">Посещаемость</button><button data-view="svc">Сервисы</button></div>
    <div id="admUsers" class="admgrid"><div class="admmain">
      <div class="utools">
        <input id="uSearch" type="search" placeholder="Поиск: логин, почта, имя, страна, город">
        <select id="uSort" title="Порядок">
          <option value="date">Новые сверху</option>
          <option value="name">По имени (А–Я)</option>
          <option value="online">Сначала в сети</option>
          <option value="tester">Только тестировщики</option>
          <option value="models">По числу моделей</option>
          <option value="size">По весу файлов</option>
          <option value="time">По времени на сайте (7 дн.)</option>
        </select>
        <button class="btn sm" id="uFold" type="button"></button>
        <span class="muted" id="uOnline"></span>
      </div>
      <div id="uList"></div>
    </div><aside class="admchart" id="admChart"></aside></div>
    <div id="admModels" hidden>
      <input id="mSearchAll" type="search" placeholder="Поиск по названию, заказу или логину" style="margin:14px 0">
      <div class="mlist" id="allGrid"></div>
    </div>
    <div id="admSupport" hidden></div>
    <div id="admBlack" hidden></div>
    <div id="admUpd" hidden></div>
    <div id="admMsg" hidden></div>
    <div id="admErr" hidden></div>
    <div id="admAtt" hidden></div><div id="admSvc" hidden></div>
  </div>`;

  const loginOf = id => (users.find(u => u.id === id) || {}).login || '—';
  const allSorted = [...models].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const drawAll = q => {
    const rows = allSorted.filter(m => !q || (m.name + ' ' + (m.ord || '') + ' ' + loginOf(m.owner)).toLowerCase().includes(q));
    $('#allGrid').innerHTML = rows.map((m, i) => smcard(m, i, loginOf(m.owner))).join('') || '<p class="muted">Ничего не найдено.</p>';
    scanThumbs($('#allGrid'), ICON.cab);
  };
  drawAll('');
  // Изменили модель или пользователя — правим загруженные списки и перерисовываем, заново не качаем.
  const redraw = () => {
    const cnt = (k, v) => document.querySelectorAll(`#home [data-cnt=${k}]`).forEach(e => { e.textContent = v; });
    const p = models.filter(isP100).length;
    cnt('m', models.length); cnt('src', models.length - p + ' / ' + p); cnt('blk', users.filter(u => u.blocked).length);
    cnt('size', fmtBytes(Object.values(ownBytes).reduce((a, b) => a + b, 0)));
    drawUsers(); drawAll($('#mSearchAll').value.trim().toLowerCase()); if (!$('#admBlack').hidden) drawBlack();
  };
  const onModel = ch => {
    const m = patchModels(models, ch); if (!m) return;
    if (ch.del) {
      patchModels(allSorted, ch); patchModels(byOwner[m.owner] || [], ch); ownBytes[m.owner] = (ownBytes[m.owner] || 0) - (m.size || 0);
      seen(newM, [m.id]); drawChart();
    }
    if (ch.redraw) redraw();
  };
  $('#allGrid').onclick = e => modelCardAction(e, onModel);
  import('./supausage.js').then(S => S.drawSupa($('#admSupa'), api)).catch(() => { /* расход не обязателен */ });
  $('#admReload').onclick = () => { const b = document.querySelector('.admsw .on'); adminPage(b ? b.dataset.view : 'users'); };
  const markNew = () => params.get('admin') === '1' && document.querySelectorAll('#home .mcard[data-id]').forEach(c => c.classList.toggle('isnew', newM.has(c.dataset.id)));
  new MutationObserver(markNew).observe($('#home'), { childList: true, subtree: true }); markNew();
  // Отметить просмотренным: убрать подсветку и уменьшить +N.
  const seen = (set, ids) => {
    let ch = false;
    for (const id of ids) if (set.has(id)) { set.delete(id); viewed.add(id); ch = true; }
    if (!ch) return;
    sessionStorage.setItem('bqr-adm-viewed', JSON.stringify([...viewed]));
    document.querySelectorAll('[data-plus=u]').forEach(e => { e.textContent = newU.size ? '+' + newU.size : ''; });
    document.querySelectorAll('[data-plus=m]').forEach(e => { e.textContent = newM.size ? '+' + newM.size : ''; });
    const bar = document.querySelector('.admnew'); if (bar) bar.hidden = !(newU.size + newM.size);
    markNew(); setTimeout(drawUsers, 0);    // после штатной обработки клика (раскрытие карточки)
  };
  $('#home').addEventListener('click', e => {
    if (e.target.closest('#admSeenAll')) { seen(newM, [...newM]); seen(newU, [...newU]); return; }
    const mc = e.target.closest('.mcard[data-id]'); if (mc) { seen(newM, [mc.dataset.id]); return; }
    const uh = e.target.closest('.ucard [data-toggle]'); if (uh) seen(newU, [uh.dataset.toggle]);
  }, true);
  $('#mSearchAll').oninput = e => drawAll(e.target.value.trim().toLowerCase());
  document.querySelectorAll('.admsw button').forEach(b => b.onclick = () => {
    document.querySelectorAll('.admsw button').forEach(x => x.classList.toggle('on', x === b));
    $('#admUsers').hidden = b.dataset.view !== 'users';
    $('#admModels').hidden = b.dataset.view !== 'models';
    $('#admSupport').hidden = b.dataset.view !== 'support';
    $('#admBlack').hidden = b.dataset.view !== 'black';
    if (b.dataset.view === 'support') supportAdminList($('#admSupport'));
    $('#admUpd').hidden = b.dataset.view !== 'upd';
    if (b.dataset.view === 'black') drawBlack();
    if (b.dataset.view === 'upd') drawUpd();
    $('#admMsg').hidden = b.dataset.view !== 'msg';
    if (b.dataset.view === 'msg') drawMsg($('#admMsg'));
    $('#admAtt').hidden = b.dataset.view !== 'att'; if (b.dataset.view === 'att') import('./attend.js').then(A => A.drawAttend($('#admAtt'), { api, users, models, esc })).catch(x => toast('Ошибка: ' + (x.message || x)));
    $('#admSvc').hidden = b.dataset.view !== 'svc'; if (b.dataset.view === 'svc') drawServices($('#admSvc'), { api, users, esc, toast });
    $('#admErr').hidden = b.dataset.view !== 'err'; scrollEnds(); if (window.__seUpd) window.__seUpd();
    if (b.dataset.view === 'err') anMod().then(A => A.drawAnalysis($('#admErr'), { api, users, models, me, esc, toast, popWin })).catch(x => toast('Ошибка: ' + (x.message || x)));
  });
  // Анализ ошибок: проверяет агент на сервере, здесь — его отчёты; на вкладке — число моделей с ошибками.
  const anMod = () => import('./analysisadmin.js');
  anMod().then(A => A.analysisCount(api, models)).then(n => { const e = $('#anCnt'); if (e) e.textContent = n ? ' ' + n : ''; }).catch(() => {});
  if (params.get('err')) document.querySelector('.admsw [data-view=err]').click();
  if (params.get('att')) document.querySelector('.admsw [data-view=att]').click();
  if (params.get('svc')) document.querySelector('.admsw [data-view=svc]').click();
  if (params.get('support')) document.querySelector('.admsw [data-view=support]').click();
  if (params.get('msg')) document.querySelector('.admsw [data-view=msg]').click();
  // Чёрный список: кто заблокирован — логин, почта, когда зарегистрирован, сколько моделей; разблокировать одной кнопкой.
  const drawBlack = () => {
    const bl = users.filter(u => u.blocked).sort((a, b) => String(a.login).localeCompare(String(b.login), 'ru'));
    $('#admBlack').innerHTML = bl.length ? `<table class="tbl blist"><thead><tr><th>Логин</th><th>Почта</th><th>Зарегистрирован</th><th>Моделей</th><th></th></tr></thead><tbody>
      ${bl.map(u => `<tr><td><b>${esc(u.login)}</b></td><td>${esc(u.email || '—')}</td><td>${new Date(u.created_at).toLocaleDateString('ru-RU')}</td><td>${(byOwner[u.id] || []).length}</td>
        <td><button class="btn sm b-red" data-act="block" data-id="${u.id}" data-v="0">Разблокировать</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="muted" style="margin:18px 0">Никто не заблокирован.</p>';
  };
  $('#admBlack').onclick = e => list.onclick(e);
  if (params.get('black')) document.querySelector('.admsw [data-view=black]').click();
  // История обновлений: все записи updates.json (новые сверху), по дням, с поиском.
  const drawUpd = async () => {
    const box = $('#admUpd');
    box.innerHTML = '<p class="muted" style="margin:18px 0">Загрузка…</p>';
    let ups = [];
    try { ups = await (await fetch('updates.json?t=' + Date.now(), { cache: 'no-store' })).json(); } catch {}
    if (!Array.isArray(ups) || !ups.length) { box.innerHTML = '<p class="muted" style="margin:18px 0">История пуста.</p>'; return; }
    const ver = (document.querySelector('script[src*="app.js"]')?.src.match(/v=(\d+)/) || [])[1] || '';
    const n = ups.reduce((a, u) => a + (u.items || []).length, 0);
    box.innerHTML = `<div class="updhead"><input id="updQ" type="search" placeholder="Поиск по изменениям">
      <span class="muted">${ups.length} обновл. · ${n} изменений${ver ? ' · версия сайта ' + esc(ver) : ''}</span></div><div id="updList" class="updlist"></div>`;
    const draw = q => {
      const rows = ups.map(u => ({ u, items: (u.items || []).filter(t => !q || (t + ' ' + (u.title || '')).toLowerCase().includes(q)) })).filter(r => r.items.length);
      let day = '';
      $('#updList').innerHTML = rows.map(({ u, items }) => {
        const h = u.date !== day ? `<h3 class="updday">${esc(u.date || '')}</h3>` : ''; day = u.date;
        return h + `<div class="upditem"><b>${esc(u.title || 'Обновление')}</b><ul>${items.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
      }).join('') || '<p class="muted">Ничего не найдено.</p>';
    };
    draw('');
    $('#updQ').oninput = e => draw(e.target.value.trim().toLowerCase());
  };
  if (params.get('upd')) document.querySelector('.admsw [data-view=upd]').click();
  const list = $('#uList');
  const grpShut = new Set(uopt.shut || []), UP_DAYS = 14;
  const saveOpt = () => store.set('bqr-admusers', { collapsed: collapsedAll, sort: sortBy, shut: [...grpShut], chartN: uopt.chartN });
  const drawUsers = () => {
    const q = $('#uSearch').value.trim().toLowerCase();
    const cmpName = (a, b) => String(a.login || '').localeCompare(String(b.login || ''), 'ru', { sensitivity: 'base', numeric: true });
    const cmp = {
      date: (a, b) => String(b.created_at).localeCompare(String(a.created_at)),
      name: cmpName,
      online: (a, b) => (online.has(b.id) - online.has(a.id)) || cmpName(a, b),
      models: (a, b) => ((byOwner[b.id] || []).length - (byOwner[a.id] || []).length) || cmpName(a, b),
      size: (a, b) => ((ownBytes[b.id] || 0) - (ownBytes[a.id] || 0)) || cmpName(a, b),
      time: (a, b) => ((tUser[b.id] ? sumDays(tUser[b.id], 7) : 0) - (tUser[a.id] ? sumDays(tUser[a.id], 7) : 0)) || cmpName(a, b),
    }[sortBy] || cmpName;
    let rows = users.filter(u => (sortBy !== 'tester' || u.tester) && (!q || [u.login, u.email, u.first_name, u.country, u.city].join(' ').toLowerCase().includes(q))).sort(cmp);
    // п.26 Три списка: администраторы, новые (зарегистрированы за последние 30 дней), старые.
    const newSince = new Date(Date.now() - 61 * 864e5).toISOString();
    // Загрузившие новую модель — выше всех, в сети они или нет; последний загрузивший первый.
    const upAt = {}, upSince = new Date(Date.now() - UP_DAYS * 864e5).toISOString();
    for (const id in byOwner) upAt[id] = byOwner[id].reduce((x, m) => String(m.created_at || '') > x ? String(m.created_at) : x, '');
    const isUp = u => u.role !== 'admin' && (upAt[u.id] || '') >= upSince;
    const fresh = rows.filter(isUp).sort((a, b) => upAt[b.id].localeCompare(upAt[a.id]));
    if (fresh.length) rows = rows.filter(u => !isUp(u));
    const groups = [
      ...(fresh.length ? [['up', 'Загрузили новые модели', fresh, `за последние ${UP_DAYS} дней, последний загрузивший — первый`]] : []),
      ['adm', 'Администраторы', rows.filter(u => u.role === 'admin')],
      ['new', 'Новые пользователи', rows.filter(u => u.role !== 'admin' && String(u.created_at) >= newSince), 'зарегистрированы за последние 2 месяца'],
      ['old', 'Старые пользователи', rows.filter(u => u.role !== 'admin' && !(String(u.created_at) >= newSince)), 'зарегистрированы больше 2 месяцев назад'],
    ];
    list.innerHTML = rows.length || fresh.length ? groups.map(([k, title, g, hint]) => `<div class="ugrp${grpShut.has(k) ? ' shut' : ''}" data-grp="${k}">
      <h3 class="ugrph" data-gt="${k}"><span class="chev">▾</span>${title} <em>${g.length}</em>${hint ? `<small>${hint}</small>` : ''}</h3>
      <div class="ugrpl">${g.map(userSection).join('') || '<p class="muted">Нет.</p>'}</div></div>`).join('')
      : `<p class="muted">${users.length ? 'Никого не найдено.' : 'Пользователей пока нет.'}</p>`;
    scanThumbs(list, ICON.cab);
    $('#uFold').textContent = collapsedAll ? 'Развернуть всех' : 'Свернуть всех';
    const n = users.filter(u => online.has(u.id)).length;
    $('#uOnline').innerHTML = `<i class="odot${n ? ' on' : ''}"></i> в сети: ${n}`;
  };
  $('#uSort').value = sortBy;
  $('#uSort').onchange = e => { sortBy = e.target.value; saveOpt(); drawUsers(); };
  $('#uFold').onclick = () => { collapsedAll = !collapsedAll; openSet.clear(); closedSet.clear(); saveOpt(); drawUsers(); };
  $('#uSearch').oninput = drawUsers;
  drawUsers();
  // п.25 Диаграммы справа от списка: активность, загрузки моделей, регистрации — по дням (Алматы).
  let chartN = uopt.chartN || 30;
  const drawChart = () => {
    const ds = []; for (let i = chartN - 1; i >= 0; i--) ds.push(dayShift(today0, -i));
    const cnt = (arr, key) => { const c = {}; for (const x of arr) { const d = x[key] ? almDay(x[key]) : ''; c[d] = (c[d] || 0) + 1; } return ds.map(d => c[d] || 0); };
    const up = cnt(models, 'created_at'), rg = cnt(users, 'created_at');
    const act = ds.map(d => (tDay[d] || 0) / 3600), au = ds.map(d => tDayUsers[d] ? tDayUsers[d].size : 0);
    const lab = ds.map(d => d.slice(8, 10) + '.' + d.slice(5, 7));
    const sum = a => a.reduce((x, y) => x + y, 0);
    const every = chartN <= 14 ? 2 : chartN <= 30 ? 7 : 15;
    $('#admChart').innerHTML = `<div class="achead"><b>Статистика</b><div class="seg2">${[7, 30, 90].map(n => `<button type="button" data-cn="${n}" class="${n === chartN ? 'on' : ''}">${n} дн.</button>`).join('')}</div></div>
      <div class="acbox"><div class="actitle"><span>Активность пользователей</span><b>${times ? fmtDur(sum(act) * 3600) : '—'}</b></div>
        ${times ? miniBars(act, { labels: lab, every, h: 90, tip: (v, l, i) => `${l}: ${fmtDur(v * 3600)} на сайте, активных ${au[i]}` }) + `<small class="muted">Время на сайте по дням; в подсказке — сколько человек были активны. Считается с 20.12.2026.</small>` : '<p class="muted">Учёт времени ещё не включён на сервере.</p>'}</div>
      <div class="acbox"><div class="actitle"><span>Загрузки моделей</span><b>${sum(up)}</b></div>${miniBars(up, { labels: lab, every, h: 90, color: '#7c4ddb', tip: (v, l) => `${l}: моделей ${v}` })}<small class="muted">По дате первой выгрузки; удалённые модели не считаются.</small></div>
      <div class="acbox"><div class="actitle"><span>Регистрации</span><b>${sum(rg)}</b></div>${miniBars(rg, { labels: lab, every, h: 90, color: '#e8399f', tip: (v, l) => `${l}: новых ${v}` })}</div>`;
    $('#admChart').querySelectorAll('[data-cn]').forEach(b => b.onclick = () => { chartN = +b.dataset.cn; uopt.chartN = chartN; saveOpt(); drawChart(); });
  };
  drawChart();
  // Кто в сети — обновляется сам, пока открыта страница.
  if (window.__presOff) window.__presOff();
  window.__presOff = api.watchPresence(ids => {
    const nx = new Set(ids);
    if (nx.size === online.size && [...nx].every(x => online.has(x))) return;
    online = nx; if (document.body.contains(list)) drawUsers();
  });
  list.onclick = async e => {
    const gh = e.target.closest('[data-gt]');
    if (gh) { const k = gh.dataset.gt; if (grpShut.has(k)) grpShut.delete(k); else grpShut.add(k); gh.parentElement.classList.toggle('shut', grpShut.has(k)); saveOpt(); return; }
    const head = e.target.closest('[data-toggle]');
    if (head && !e.target.closest('button, a')) {
      const id = head.dataset.toggle, open = !isOpen(id);
      if (collapsedAll) { if (open) openSet.add(id); else openSet.delete(id); } else { if (open) closedSet.delete(id); else closedSet.add(id); }
      head.closest('.ucard').classList.toggle('shut', !open);
      return;
    }
    if (await modelCardAction(e, onModel)) return;
    const btn = e.target.closest('button[data-act]'); if (!btn) return;
    const id = btn.dataset.id, act = btn.dataset.act, u = users.find(x => x.id === id);
    if (act === 'block') {
      const v = btn.dataset.v === '1';
      if (!confirm(v ? `Заблокировать «${u.login}»? Он не сможет входить и менять свои модели.` : `Разблокировать «${u.login}»?`)) return;
      btn.disabled = true;
      try { await api.setBlocked(id, v); toast('✓ Готово'); u.blocked = v; redraw(); } catch (x) { toast('Ошибка: ' + esc(x.message || x)); btn.disabled = false; }
    } else if (act === 'pause') {
      const v = btn.dataset.v === '1';
      if (!confirm(v ? `Приостановить «${u.login}»? Новые модели загружать не сможет, уже загруженными будет пользоваться.` : `Разрешить «${u.login}» снова загружать модели?`)) return;
      btn.disabled = true;
      try { await api.setPaused(id, v); toast('✓ Готово'); u.paused = v; redraw(); } catch (x) { toast('Ошибка: ' + esc(x.message || x)); btn.disabled = false; }
    } else if (act === 'tester') {
      const v = btn.dataset.v === '1'; btn.disabled = true;
      try { await api.setTester(id, v); toast(v ? `✓ «${esc(u.login)}» — тестировщик` : '✓ Метка снята'); u.tester = v; redraw(); } catch (x) { toast('Ошибка: ' + esc(x.message || x)); btn.disabled = false; }
    } else if (act === 'role') {
      const v = btn.dataset.v;
      if (!confirm(v === 'admin' ? `Сделать «${u.login}» администратором? Он получит полный доступ.` : `Снять права администратора с «${u.login}»?`)) return;
      btn.disabled = true;
      try { await api.setRole(id, v); toast('✓ Готово'); u.role = v; redraw(); } catch (x) { toast('Ошибка: ' + esc(x.message || x)); btn.disabled = false; }
    }
  };
  if (view) document.querySelector(`.admsw [data-view=${view}]`)?.click();
}

// «Модели папки»: слева в 3D — все модели владельца с картинками; щелчок — открыть. Сворачивается.
async function worksBar(cur, min = 2) {
  const bar = $('#worksBar'), btn = $('#wbShow'); if (!bar) return;
  let list = [];
  try { list = await api.listModels(cur.owner); } catch { return; }
  if (list.length < min) return;
  let owner = me.id === cur.owner ? (me.first_name || me.display_name || me.login) : '';
  if (!owner) { try { owner = await api.userName(cur.owner); } catch { /* ниже */ } owner = owner || 'Пользователь'; }
  $('#wbOwner').textContent = owner; $('#wbCount').textContent = 'Моделей: ' + list.length;
  $('#wbList').innerHTML = list.map(x => `<a class="wbc${x.id === cur.id ? ' on' : ''}" href="?id=${encodeURIComponent(x.id)}" title="${esc(x.name)}">
      <span class="wbp" ${thumbAttr(x)}>${ICON.cab}</span>
      <b>${esc(x.name)}</b><small>${x.ord ? esc(x.ord) + ' · ' : ''}${new Date(x.updated_at).toLocaleDateString('ru-RU')}</small></a>`).join('');
  const show = on => { bar.hidden = !on; btn.hidden = on; LS.set('bqr-works', on ? '1' : '0'); document.body.classList.toggle('works-open', on); if (viewer) setTimeout(() => viewer.resize(), 0); };
  const saved = LS.get('bqr-works');
  if (min < 2) show(false); else show(saved ? saved === '1' : innerWidth > 1100);
  $('#wbHide').onclick = () => show(false); btn.onclick = () => show(true);
  const on = $('#wbList .on'); if (on) on.scrollIntoView({ block: 'nearest' });
  scanThumbs($('#wbList'), ICON.cab);
}
// Обложка для лент «Работы» и «Работы пользователей»: хозяин выбирает вид, картинка кладётся в models.thumb.
const COVERS = [['cam', 'Как на экране'], ['iso', '3D справа'], ['isoL', '3D слева'], ['front', 'Спереди'], ['right', 'Справа'], ['left', 'Слева'], ['back', 'Сзади'], ['top', 'Сверху']];
let coverSet = false;                       // обложку выбрали вручную — автоснимок её не трогает
function coverUrl(canvas) {                 // JPEG до 110 000 символов (ограничение колонки — 120 000)
  for (const w of [640, 560, 480, 360]) {
    const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * 0.75);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height);
    for (const q of [0.86, 0.76, 0.66]) { const u = c.toDataURL('image/jpeg', q); if (u.length < 110000) return u; }
  }
  return '';
}
function coverDialog(m) {
  if (!viewer || !viewer.shotCover) return;
  const hasRoom = viewer.items.some(it => it.cat === 'room');
  let cur = 'iso', shots = {};
  dialog(`<h2>Обложка для ленты</h2>
    <p class="muted">Эту картинку видят в лентах «Работы» и «Работы пользователей». Чтобы снять свой ракурс, закройте окно, поверните модель и выберите «Как на экране».</p>
    <div class="cvbig"><img id="cvBig" alt="Обложка"></div>
    <div class="cvlist">${COVERS.map(([v, t]) => `<button type="button" data-v="${v}"><img alt=""><span>${t}</span></button>`).join('')}</div>
    ${hasRoom ? '<label class="chk"><input type="checkbox" id="cvRoom"> Показать помещение</label>' : ''}
    <div class="err"></div>
    <button class="btn grad big" id="cvSave"><span class="btxt">Сохранить обложку</span></button>`, box => {
    const big = box.querySelector('#cvBig'), err = box.querySelector('.err'), save = box.querySelector('#cvSave');
    const pick = v => {
      cur = v; big.src = coverUrl(shots[v]);
      box.querySelectorAll('.cvlist button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    };
    const shoot = room => {
      for (const s of viewer.shotCover(COVERS.map(c => c[0]), room)) shots[s.view] = s.canvas;
      box.querySelectorAll('.cvlist button').forEach(b => {
        const c = document.createElement('canvas'); c.width = 200; c.height = 150;
        c.getContext('2d').drawImage(shots[b.dataset.v], 0, 0, 200, 150); b.querySelector('img').src = c.toDataURL('image/jpeg', 0.8);
      });
      pick(cur);
    };
    shoot(false);
    box.querySelector('.cvlist').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) pick(b.dataset.v); };
    const r = box.querySelector('#cvRoom'); if (r) r.onchange = () => shoot(r.checked);
    save.onclick = async () => {
      const url = coverUrl(shots[cur]); if (!url) { err.textContent = 'Не удалось сделать снимок.'; return; }
      save.disabled = true; err.textContent = '';
      let ok = false; try { ok = await api.setThumb(m.id, url); } catch { /* нет сети */ }
      save.disabled = false;
      if (!ok) { err.textContent = 'Не удалось сохранить. Проверьте интернет и попробуйте ещё раз.'; return; }
      coverSet = true; m.thumb = url; dropThumb(m.id); closeDialog(); toast('✓ Обложка сохранена');
    };
  });
}
function setupCover(m) {
  const b = $('#bCover'); if (!b) return;
  b.hidden = false;
  b.onclick = () => { b.closest('.grp')?.classList.remove('open'); coverDialog(m); };
  if (params.get('cover')) setTimeout(() => coverDialog(m), 1500);   // с карточки «Мои работы»: даём догрузиться текстурам
}

// Превью модели: снимок текущего 3D-вида (JPEG ~360 px), сохраняется в базу, если его ещё нет.
function autoThumb(m) {
  if (m.thumb || !viewer || !viewer.renderer) return;
  setTimeout(async () => {
    try {
      if (coverSet) return;
      viewer.render();
      const src = viewer.renderer.domElement, w = 360, h = Math.round(w * 0.75);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, w, h);
      const k = Math.max(w / src.width, h / src.height), dw = src.width * k, dh = src.height * k;
      g.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
      const url = c.toDataURL('image/jpeg', 0.72);
      if (url.length < 110000) { await api.setThumb(m.id, url); dropThumb(m.id); }
    } catch { /* нет превью — не страшно */ }
  }, 4500);
}

// Отчёт агента у владельца и админа: кнопка рядом с «Анализ», если есть ошибки; ?agent=1 — открыть сразу, ?fixanim=1 — сделать анимацию.
async function agentButton(m) {
  const old = $('#bAgent'); if (old) old.remove();
  const mod = () => import('./agent.js'), M0 = model;
  const pick1 = n => { const p = model.parts.find(x => x.n === n); if (p) pick(p); };
  const open = () => mod().then(A => A.openReport({ api, id: m.id, name: m.name, esc, toast, popWin, pick: pick1 })).catch(e => toast('Отчёт не открылся: ' + (e.message || e)));
  if (params.get('agent')) open();
  if (params.get('fixanim') && REV.edit && viewer && viewer.setManual) mod().then(A => A.fixAnim({ model, viewer, api, toast, save: animChanged })).catch(e => toast('Не получилось: ' + (e.message || e)));
  const { data } = await api.sb.from('model_checks').select('errs').eq('model_id', m.id).maybeSingle().then(x => x, () => ({}));
  const b = $('#bCheck'); if (!data || !data.errs || !b || model !== M0) return;
  b.insertAdjacentHTML('afterend', '<button id="bAgent" class="tg" title="Проверка на сервере нашла ошибки в этой модели: какие детали и как исправить"><i class="ic"><svg viewBox="0 0 24 24"><path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.3v.2"/></svg></i><span class="tx">Ошибки</span></button>');
  $('#bAgent').onclick = open;
}

// Модель из Supabase по id (владелец/админ).
async function openSupaModel(uuid) {
  let m = null;
  earlyBrand(); showLoading();
  const brand = api.brandOfModel(uuid).then(b => { rememberBrand(b); return b; }).catch(() => null);
  try { m = await api.getModel(uuid); } catch { /* нет доступа / нет сети */ }
  if (!m) {
    hideLoading(); document.body.classList.add('has-model'); $('#tab-3d').hidden = true; $('#home').hidden = false;
    $('#home').innerHTML = `<div class="doc empty"><h1>Модель не найдена</h1><p class="muted">Возможно, нужно войти.</p><p><a href="./?my=1">← Мои работы</a></p></div>`;
    return;
  }
  MB = await readBrand(m.review); if (MB) rememberBrand(ACC || {}); loadLogo(uuid, m.review);
  await openModel(m.slug || uuid, { data: m.data, supaId: uuid, share: m.share_code });
  model.ownerId = m.owner; setTimeout(smetaVisible);
  setupReview(m.review, !!(me && (m.owner === me.id || me.role === 'admin')), uuid);
  brand.then(b => applyBrand(b || {}));
  if (me && (m.owner === me.id || me.role === 'admin')) { worksBar(m); autoThumb(m); setupCover(m); setupModelBrand(); agentButton(m); }
  if (params.get('notes')) notesDialog();
}

// Модель по секретному коду ссылки (клиент/цех, без входа). ?s=<code>, ?f=1 — полный вид.
// «Обзор» (js/review.js): кнопка видна, если обзор настроен; владельцу/админу — всегда (чтобы настроить).
// В models.review лежат и «Обзор» (intro, steps), и заданная на сайте анимация фасадов (anim).
let REV = { id: null, edit: false, data: null, t: {} };
// Там же прозрачность деталей (see) и правки бланков стекла и зеркал (blank). Записи идут по очереди, чтобы не затереть друг друга.
function saveRev(patch, R0 = REV) {
  const run = async () => {
    const d = { ...(R0.data || {}), ...patch };
    if (!d.steps || !d.steps.length) { d.steps = []; d.intro = ''; }
    for (const k of ['anim', 'see']) if (!d[k] || !d[k].length) delete d[k];
    if (!d.blank || !Object.keys(d.blank).length) delete d.blank;
    if (!d.render) delete d.render;
    if (!d.dims || !Object.keys(d.dims).length) delete d.dims;
    if (!d.mat) delete d.mat;
    if (!d.cut) delete d.cut;
    if (!d.brand) delete d.brand;
    const val = d.steps.length || d.mat || d.cut || d.brand || d.anim || d.see || d.blank || d.render || d.dims || (d.build && Object.keys(d.build).length) ? d : null;
    await api.setReview(R0.id, val);
    R0.data = val;
  };
  return (R0.q = (R0.q || Promise.resolve()).catch(() => {}).then(run));
}
// Вкладка «Раскрой»: раскладка руками у владельца и админа хранится в модели (review.cut) — её и открывает QR-код с листа
let cutLink;                                             // раскладка из самой ссылки (#k=…) — один раз
async function renderCut() {
  const cutM = useModel(model, USE.cut), base = modelUrl(false) + (useAll(model) && (offList(model, USE.cut).parts.length || offList(model, USE.cnc).parts.length) ? '&uall=1' : '');
  const box = $('#tab-cut'), R0 = REV, own = !!(me && model.ownerId && me.id === model.ownerId);
  const meta = { logo: drawLogo(), partUrl, toast, noCnc: useAll(model) ? 0 : USE.cnc, url: base, model3d: modelUrl(false), sheet: +params.get('sheet') || 0, state: R0.data && R0.data.cut, server: R0.data && R0.data.cut };
  if (R0.edit && R0.id) { meta.owner = own; meta.save = st => { meta.server = st; clearTimeout(R0.t.cut); R0.t.cut = setTimeout(() => { if (R0 === REV) saveRev({ cut: st }, R0).catch(e => toast('Раскладка не сохранилась в модели: ' + e.message)); }, 1200); }; }
  if (cutLink === undefined) { cutLink = null; if (/[#&]k=/.test(location.hash)) try { cutLink = await openPacked(location.hash); } catch (e) { console.warn('ссылка раскроя', e); toast('Ссылка на карты кроя повреждена'); } }
  if (cutLink) {
    const p = planOf(cutLink, cutM), o = cutLink; meta.state = p; delete meta.save;
    if (o.t === 's') { meta.only = { n: +o.n || 1, N: +o.N || 1, i: +o.i || 0, B: +o.B || 1 }; meta.all = base + '&tab=cut'; return renderCutting(box, { ...model, supaId: null, supaShare: null, id: 'link', own: p.own }, meta); }
  }
  if (meta.sheet) params.delete('sheet');
  renderCutting(box, cutM, meta);
}
// Отложенное сохранение одного раздела: key — раздел, get — что записать, ok — что сказать.
function saveLater(key, get, ok) {
  const R0 = REV; if (!R0.edit || !R0.id) return;
  clearTimeout(R0.t[key]);
  R0.t[key] = setTimeout(async () => {
    if (R0 !== REV) return;
    try { await saveRev({ [key]: get() }, R0); toast(ok); }
    catch (e) { toast('Не сохранилось: ' + e.message); }
  }, 900);
}
// Рендер для листа «Рендер» сборочного чертежа: владелец и админ — в модель (виден по QR), остальные — в браузер.
const renderKey = () => 'bqr-render:' + (model.id || model.name || '');
function getRender() {
  const inM = REV.data && REV.data.render;
  if (REV.edit && REV.id) return { url: inM || '', shared: !!inM };
  const loc = store.get(renderKey(), '');
  return loc ? { url: loc, shared: false } : { url: inM || '', shared: !!inM };
}
function shrinkJpeg(src, max = 1600) {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      let w = im.naturalWidth, h = im.naturalHeight; const k = Math.min(1, max / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
      res(cv.toDataURL('image/jpeg', 0.82));
    };
    im.onerror = () => rej(new Error('картинка не открылась')); im.src = src;
  });
}
async function putRender(src) {
  const url = await shrinkJpeg(src);
  if (REV.edit && REV.id) { await saveRev({ render: url }); toast('✓ Рендер добавлен в сборочный чертёж и в модель', 3000); }
  else { store.set(renderKey(), url); toast('✓ Рендер добавлен в сборочный чертёж (в этом браузере)', 3000); }
}
// Ссылка из QR листа «Рендер»: показать картинку на весь экран.
function showRenderLink() {
  const r = getRender();
  if (!r.url) { toast('Рендер для этой модели ещё не сделан', 3000); return; }
  const lb = document.createElement('div'); lb.className = 'ph-lb';
  lb.innerHTML = '<img alt="Рендер"><button class="ph-lbx" title="Закрыть">✕</button>';
  lb.querySelector('img').src = r.url;
  lb.onclick = () => lb.remove();
  document.body.appendChild(lb);
}
// Свой порядок этапов 3D-сборки: владелец и админ — в модель (виден и по QR), остальные — в свой браузер.
function buildOrder() {
  const R0 = REV, own = R0.edit && R0.id, key = 'bqr-b3d-order:' + (model.id || model.name || ''), inM = () => R0.build || (R0.data && R0.data.build) || {};
  return { get: () => own ? inM() : store.get(key, null) || inM(),
    set: v => { if (own) { R0.build = v; saveLater('build', () => R0.build, '✓ Порядок сборки сохранён в модели'); } else store.set(key, v); } };
}
// Правки бланков: владелец и админ пишут в модель, остальные — только в свой браузер.
function blankCtx() {
  const own = REV.edit && REV.id, R0 = REV, key = 'bqr-blank:' + (model.id || model.name || '');
  if (own && !R0.blank) R0.blank = (R0.data && R0.data.blank) || {};
  return { logo: drawLogo(), partUrl, markUrl: k => modelUrl(false) + '&mark=' + k,
    brand: () => own ? modelBrand() : me ? brandDialog() : toast('Свой логотип — после входа в аккаунт'),
    editNote: own ? 'Правки сохраняются в модели.' : 'Правки сохраняются только в этом браузере.',
    get: () => own ? R0.blank : store.get(key, null) || (R0.data && R0.data.blank) || {},
    save: v => { if (own) { R0.blank = v; saveLater('blank', () => R0.blank, '✓ Бланк сохранён в модели'); } else store.set(key, v); } };
}
// Места размеров, которые сдвинули в 3D: владелец и админ — в модель (видны всем по ссылке), остальные — в свой браузер.
const dimPosKey = () => 'bqr-dimpos:' + (model.id || model.name || '');
const dimPosBtn = () => { const b = $('#dPosClr'); if (b) b.hidden = !viewer.dimPos || !Object.keys(viewer.dimPos).length; };
function dimsMoved() {
  dimPosBtn(); if (!viewer.dimPosState) return;
  if (REV.edit && REV.id) saveLater('dims', () => viewer.dimPosState(), '✓ Места размеров сохранены в модели');
  else store.set(dimPosKey(), viewer.dimPosState());
}
// Картинки и направление материалов («Материалы», js/textures.js): владелец и админ — в модель, остальные — в свой браузер.
let TEX = null;
const texKey = () => 'bqr-tex:' + (model.id || model.name || '');
const texState = () => { const inM = (REV.data && REV.data.mat) || null; if (REV.edit && REV.id) return REV.mat !== undefined ? REV.mat : inM; if (REV.matL) return REV.matL; try { return JSON.parse(localStorage.getItem(texKey())) || inM; } catch { return inM; } };
function applyTex() { const s = viewer && viewer.applyMats && texState(); if (s && s.r) { try { viewer.applyMats(s); } catch (e) { console.warn('mats', e); } } }
function texChanged(S, M) {
  const R0 = REV, own = R0.edit && R0.id, key = texKey(), v = { t: { ...S.t }, r: JSON.parse(JSON.stringify(S.r)) }; if (own) R0.mat = v; else R0.matL = v;
  clearTimeout(R0.t.mat);
  R0.t.mat = setTimeout(async () => {
    try {
      const full = await M.pack(v, null);
      if (!own) {
        try { if (full) localStorage.setItem(key, JSON.stringify(full)); else if (REV.data && REV.data.mat) localStorage.setItem(key, '{"t":{},"r":{}}'); else localStorage.removeItem(key); }
        catch { localStorage.setItem(key, JSON.stringify(await M.pack(v, 300000))); }
        return;
      }
      try { await saveRev({ mat: full }, R0); toast('✓ Материалы сохранены в модели'); }
      catch (e) {
        if (!/models_review_size/.test(e.message)) throw e;    // в базе мало места под картинки — уменьшаем их
        const rest = JSON.stringify({ ...(R0.data || {}), mat: null }).length;
        await saveRev({ mat: await M.pack(v, 1900000 - rest) }, R0); toast('✓ Сохранено. Картинки уменьшены, чтобы поместились в модель', 4000);
      }
    } catch (e) { toast('Не сохранилось: ' + (e.message || e), 4000); }
  }, 900);
}
let SEC = null;
async function openSec(kind) {
  if (SEC) { const k = SEC.kind; SEC.close(); if (!kind || k === kind) return; } if (!kind || openSec.busy) return; openSec.busy = true;
  try {
    const M = await import('./secui.js'), v = viewer, name = model.name || ''; openTree(false); if ($('#dimPanel') && !$('#dimPanel').hidden) $('#dimClose').click();
    for (const s of ['#chkPanel', '#texPanel']) { const c = $(s + ' [data-a="x"]'); if (c) c.click(); } if (v.selected) v.select(null); $('#card').hidden = true;
    if (kind !== 'set') { let o = {}; try { o = JSON.parse(localStorage.getItem('bqr-sec:' + name)) || {}; } catch { /* ok */ } localStorage.setItem('bqr-sec:' + name, JSON.stringify({ ...o, s: { x: { on: true, t: 0.5, f: 1 } } })); }
    SEC = M.openSection({ host: $('#tab-3d'), viewer: v, model, mode: kind === 'block' ? 'block' : 'all', toast: t => toast(t, 3500), meta: { logo: drawLogo(), url: modelUrl(false) },
      showAsm: async id => { const A = await import('./assembly.js'); A.scrollToSheet('s:' + id); showTab('assembly'); }, onClose: () => { SEC = null; $('#bSec').classList.remove('on'); } });
    SEC.kind = kind; $('#bSec').classList.add('on');
  } catch (e) { toast('Сечение не открылось: ' + (e.message || e), 4000); } finally { openSec.busy = false; }
}
async function openTex(part) {
  if (TEX) { if (part) TEX.pick(part); else TEX.close(); return; } if (openTex.busy) return; openTex.busy = true;
  try {
    const M = await import('./textures.js'); openTree(false); if ($('#dimPanel') && !$('#dimPanel').hidden) $('#dimClose').click();
    const c = $('#chkPanel [data-a="x"]'); if (c) c.click(); if (SEC) SEC.close(); if (viewer.selected) viewer.select(null); $('#card').hidden = true;
    TEX = M.openTextures({ host: $('#tab-3d'), model, viewer, esc, toast: t => toast(t, 4000), state: texState(), own: !!(REV.edit && REV.id), part, onChange: S => texChanged(S, M), onClose: () => { TEX = null; $('#bTex').classList.remove('on'); viewer.select(null); } });
    $('#bTex').classList.add('on');
  } catch (e) { toast('Материалы не открылись: ' + (e.message || e), 4000); } finally { openTex.busy = false; }
}
function applyDimPos() {
  if (!viewer || !viewer.setDimPos) return;
  const own = REV.edit && REV.id, inM = (REV.data && REV.data.dims) || {};
  viewer.setDimPos(own ? inM : store.get(dimPosKey(), null) || inM); dimPosBtn();
}
const seeChanged = () => { if (viewer.seeState) saveLater('see', () => viewer.seeState(), '✓ Прозрачность сохранена в модели'); };
// Открывание поменяли в карточке: владелец и админ — сразу сохраняем в модель, остальные меняют только у себя.
function animChanged() {
  openBtn();
  if (viewer.animState) saveLater('anim', () => viewer.animState(), '✓ Анимация сохранена в модели');
}
function setupReview(review, canEdit, id) {
  REV = { id, edit: !!canEdit && !!id, data: review || null, t: {} };
  if (viewer && viewer.applySee && review && review.see) viewer.applySee(review.see);
  if (viewer && viewer.applyAnim && review && review.anim) { try { viewer.applyAnim(review.anim); } catch (e) { console.warn('anim', e); } openBtn(); }
  applyDimPos(); applyTex();
  if (current === 'cut') renderCut();
  const b = $('#bReview'); if (!b || !viewer || !viewer.blockBoxOf) return;
  let cur = review && review.steps && review.steps.length ? review : null;
  // Обзор не настроен — гостю показываем простой: шкафы по очереди, с открытыми дверями.
  const auto = () => ({ intro: '', steps: model.blocks.filter(Boolean).map(x => ({ block: x, title: x, store: '', use: '', open: true, sec: 6 })) });
  b.hidden = !cur && !canEdit && !model.blocks.filter(Boolean).length;
  b.classList.toggle('empty', !cur && !!canEdit);
  const R = () => import('./review.js');
  const edit = (draft) => R().then(m => m.editReview(model, draft || cur, {
    dialog, closeDialog, toast,
    save: async v => { await saveRev({ intro: (v && v.intro) || '', steps: (v && v.steps) || [] }); cur = v; b.classList.toggle('empty', !v); },
    preview: v => m.playReview(viewer, model, v, { canEdit: true, onEdit: () => edit(v) }),
  }));
  b.onclick = () => {
    if (cur && cur.steps.length) R().then(m => m.playReview(viewer, model, cur, { canEdit, onEdit: () => edit() }));
    else if (canEdit) edit();
    else R().then(m => m.playReview(viewer, model, auto(), { canEdit: false }));
  };
  if (params.get('review') && cur && cur.steps.length) setTimeout(() => b.click(), 1200);
}

async function openShared(code, full) {
  CLIENT = !full;
  let sh = null;
  earlyBrand(); showLoading();
  api.brandByShare(code).then(b => { if (b && !sh) rememberBrand(b); }).catch(() => {});
  const cached = await getShared(code);
  try { sh = await api.modelByShare(code, cached && cached.ver); } catch { /* нет */ }
  if (sh && sh.same && cached) { sh.data = cached.data; touchShared(cached); }
  else if (sh && sh.same) { try { sh = await api.modelByShare(code); } catch { sh = null; } }
  else if (sh && sh.data && sh.ver) putShared(code, sh.ver, sh.data);
  if (!sh) {
    hideLoading(); document.body.classList.add('has-model'); $('#tab-3d').hidden = true; $('#home').hidden = false;
    $('#home').innerHTML = `<div class="doc empty"><h1>Ссылка недействительна</h1><p><a href="./">← На главную</a></p></div>`;
    return;
  }
  if (sh.expired) {
    hideLoading(); document.body.classList.add('has-model'); $('#tab-3d').hidden = true; $('#home').hidden = false;
    $('#home').innerHTML = `<div class="doc empty"><h1>Срок ссылки закончился</h1><p>Модель была открыта до ${fmtWhen(sh.until)}. Попросите новую ссылку у того, кто её прислал.</p><p><a href="./">← На главную</a></p></div>`;
    return;
  }
  MB = await readBrand(sh.review); rememberBrand(sh); loadLogo(code, sh.review);
  await openModel(code, { data: sh.data, share: code });
  if (me) api.watchModel(code);        // вошедший узнает о правках этой модели
  setupReview(sh.review, false, null);
  applyBrand(sh);
  // Клиент по ссылке видит цвет неона мастера, если сам свой не выбирал.
  if (sh.neon && !LS.get('bqr-neon')) setNeon(sh.neon, false);
}

// ============================================================ заметки, уведомления, поддержка, бренд
const fmtWhen = d => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const myName = () => { try { return localStorage.getItem('profi3d-name') || ''; } catch { return ''; } };
const saveName = n => { try { localStorage.setItem('profi3d-name', n); } catch { /* ok */ } };
const br = s => esc(s).replace(/\n/g, '<br>');
// Таблицы заметок/поддержки ещё не созданы в базе — понятное сообщение вместо технической ошибки.
const dbErr = x => /does not exist|schema cache|Could not find the function|relation .* does not/i.test(String((x && x.message) || x))
  ? 'Функция ещё не включена на сервере (нужно выполнить backend/schema2.sql в Supabase).' : (x && x.message) || String(x);

// --- #4 Заметки к модели. Видны всем, у кого есть ссылка; владелец получает уведомление.
let callouts = null;   // выноски текущей модели
function noteSrc() {
  if (!model) return null;
  if (model.supaId) return { model: model.supaId, own: true };
  if (model.supaShare) return { code: model.supaShare };
  return null;
}
function notesDialog(part) {
  const src = noteSrc();
  if (!src) { toast('Заметки доступны для моделей, сохранённых в аккаунте'); return; }
  const sel = part || (viewer && viewer.selected && viewer.selected.part) || null;
  const selName = sel ? (sel.label || sel.name || '') : '';
  dialog(`<h2>Заметки к модели</h2>
    <div id="nList" class="notes"><div class="muted">Загружаем…</div></div>
    <form class="form" id="nForm">
      ${sel && sel.n ? `<label class="chk"><input type="checkbox" name="topart" checked><span>К детали №${sel.n} «${esc(selName)}»</span></label>` : ''}
      <label>Ваше имя<input name="who" value="${esc(me ? (me.display_name || me.login) : myName())}" maxlength="60" required></label>
      <label>Заметка<textarea name="body" rows="3" maxlength="2000" required placeholder="Например: эту полку сделать на 50 мм ниже"></textarea></label>
      <div class="err"></div>
      <button class="btn grad big" type="submit"><span class="btxt">Оставить заметку</span></button>
    </form>`, async box => {
    const list = box.querySelector('#nList');
    const draw = async () => {
      let rows = [];
      try { rows = await api.listNotes(src); } catch (x) { list.innerHTML = `<p class="muted">${esc(dbErr(x))}</p>`; return; }
      list.innerHTML = rows.length ? rows.map(n => `<div class="note">
          <div class="nh"><b>${esc(n.name)}</b><small>${fmtWhen(n.created_at)}</small>${src.own ? `<button type="button" class="x" data-del="${n.id}" title="Удалить">✕</button>` : ''}</div>
          ${n.part_n ? `<button type="button" class="npart" data-n="${n.part_n}">Деталь №${n.part_n}${n.part_name ? ' «' + esc(n.part_name) + '»' : ''}</button>` : ''}
          <div class="nb">${br(n.body)}</div></div>`).join('')
        : '<p class="muted">Заметок пока нет. Напишите первую — владелец модели увидит её в уведомлениях.</p>';
      list.scrollTop = list.scrollHeight;
    };
    list.onclick = async e => {
      const pn = e.target.closest('[data-n]'), del = e.target.closest('[data-del]');
      if (pn) { const p = model.parts.find(x => x.n === +pn.dataset.n); if (p) { closeDialog(); showTab('3d'); pick(p); } }
      if (del && confirm('Удалить заметку?')) { try { await api.deleteNote(+del.dataset.del); draw(); } catch (x) { toast(esc(dbErr(x))); } }
    };
    const f = box.querySelector('#nForm');
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('button[type=submit]'), err = f.querySelector('.err');
      btn.disabled = true; err.textContent = '';
      const toPart = !!(sel && f.topart && f.topart.checked);
      try {
        saveName(f.who.value.trim());
        await api.addNote({ ...src, name: f.who.value, body: f.body.value,
          partN: toPart ? sel.n : null, partName: toPart ? selName : null });
        f.body.value = ''; toast('✓ Заметка сохранена'); await draw();
      } catch (x) { err.textContent = dbErr(x); } finally { btn.disabled = false; }
    };
    await draw();
  });
}

// --- Уведомления (колокольчик в шапке; только для вошедших).
let notifs = [];
async function refreshBell() {
  const b = $('#bellBtn'); if (!b) return;
  if (!me) { notifs = []; refreshBellCount(); return; }
  try { notifs = await api.listNotifications(); } catch { notifs = []; }
  refreshBellCount();
}
function refreshBellCount() {
  const n = notifs.filter(x => !x.read).length, t = n > 9 ? '9+' : String(n);
  for (const c of [$('#bellCnt'), $('#menuCnt')]) if (c) { c.hidden = !n; c.textContent = t; }
}
// На какие уведомления можно ответить прямо из колокольчика.
function canReply(x) {
  if (x.kind === 'note') return !!x.model;
  if (x.kind === 'support') return !!(me && me.role === 'admin' && x.ref);
  return x.kind === 'reply';
}
async function sendReply(x, txt) {
  const who = me ? (me.display_name || me.login) : '';
  if (x.kind === 'note') return api.addNote({ model: x.model, name: who, body: txt });
  if (x.kind === 'support') return api.answerSupport(+x.ref, txt);
  return api.sendSupport({ name: who, contact: '', body: 'Ответ на сообщение поддержки «' + String(x.body || '').slice(0, 120) + '»: ' + txt, page: location.href });
}
function bellDialog() {
  const icon = k => k === 'note' ? '💬' : k === 'edit' ? '✏️' : k === 'support' ? '🛟' : /^order/.test(k) ? '🧩' : /^coins/.test(k) ? '🪙' : '✉️';
  const adm = me && me.role === 'admin';
  const del = x => adm ? `<button type="button" class="nfdel" data-del="${x.id}" title="${x.kind === 'note' && x.ref ? 'Удалить комментарий (и из модели)' : 'Удалить уведомление'}">🗑</button>` : '';
  const list = () => notifs.length ? `<div class="notifs">${notifs.map(x => `<div role="button" tabindex="0" class="nf${x.read ? '' : ' new'}" data-id="${x.id}">
      <span class="ni">${icon(x.kind)}</span><span class="nt"><b>${esc(x.title)}</b>${x.body ? `<small>${esc(x.body)}</small>` : ''}<i>${fmtWhen(x.created_at)}</i>${canReply(x) ? `<button type="button" class="nfre" data-re="${x.id}">↩ Ответить</button>` : ''}</span>${del(x)}</div>`).join('')}</div>
      ${adm && notifs.length > 1 ? '<p style="text-align:right;margin:8px 0 0"><button type="button" class="btn ghost" id="nfClear">Удалить все уведомления</button></p>' : ''}`
    : '<p class="muted">Пока ничего нет. Здесь появятся правки и заметки к моделям и ответы поддержки.</p>';
  dialog(`<h2>Уведомления</h2><div id="nfList">${list()}</div>`, box => {
    const redraw = () => { box.querySelector('#nfList').innerHTML = list(); refreshBellCount(); };
    box.onclick = async e => {
      // Ответ прямо из уведомления: на заметку — заметкой в той же модели (её видят и по ссылке клиента),
      // на обращение в поддержку (админ) — ответом поддержки, на ответ поддержки — новым сообщением.
      const re = e.target.closest('[data-re]');
      if (re) {
        e.stopPropagation();
        const card = re.closest('.nf');
        if (card.nextElementSibling && card.nextElementSibling.classList.contains('nfform')) { card.nextElementSibling.querySelector('textarea').focus(); return; }
        const fm = document.createElement('form'); fm.className = 'nfform';
        fm.innerHTML = '<textarea rows="3" maxlength="2000" placeholder="Ваш ответ…"></textarea><div class="err"></div><div class="nfbtns"><button type="button" class="btn ghost sm" data-cancel>Отмена</button><button class="btn sm" type="submit">Отправить</button></div>';
        card.after(fm); fm.querySelector('textarea').focus();
        fm.querySelector('[data-cancel]').onclick = ev => { ev.stopPropagation(); fm.remove(); };
        fm.onclick = ev => ev.stopPropagation();
        fm.onsubmit = async ev => {
          ev.preventDefault();
          const x = notifs.find(n => String(n.id) === re.dataset.re), txt = fm.querySelector('textarea').value.trim();
          if (!x || !txt) return;
          const btn = fm.querySelector('[type=submit]'); btn.disabled = true;
          try {
            await sendReply(x, txt);
            fm.innerHTML = '<p class="muted">✓ Ответ отправлен</p>'; setTimeout(() => fm.remove(), 1800);
          } catch (err) { fm.querySelector('.err').textContent = err.message || String(err); btn.disabled = false; }
        };
        return;
      }
      const d = e.target.closest('[data-del]');
      if (d) {
        e.stopPropagation();
        const x = notifs.find(n => String(n.id) === d.dataset.del); if (!x) return;
        const isNote = x.kind === 'note' && x.ref;
        if (!confirm(isNote ? 'Удалить этот комментарий? Он исчезнет и из заметок модели.' : 'Удалить уведомление?')) return;
        try {
          if (isNote) await api.deleteNote(x.ref).catch(() => {});
          await api.deleteNotifications([x.id]);
          notifs = notifs.filter(n => n !== x); redraw();
        } catch (err) { alert('Не удалось удалить: ' + err.message); }
        return;
      }
      if (e.target.closest('#nfClear')) {
        if (!confirm(`Удалить все уведомления (${notifs.length})? Сами комментарии в моделях останутся.`)) return;
        try { await api.deleteNotifications(notifs.map(n => n.id)); notifs = []; redraw(); }
        catch (err) { alert('Не удалось удалить: ' + err.message); }
        return;
      }
      const it = e.target.closest('.nf'); if (!it) return;
      const x = notifs.find(n => String(n.id) === it.dataset.id); if (!x) return;
      if (x.kind === 'note' && x.model) location.href = './?id=' + x.model + '&notes=1';
      else if (x.kind === 'edit' && /^\?(id|s)=/.test(x.url || '')) location.href = './' + x.url;
      else if (x.kind === 'support') location.href = './?admin=1&support=1';
      else if (x.kind === 'order' && adm) location.href = './?scripts=1&t=orders';
      else if (x.kind === 'order-reply') location.href = './?scripts=1';
      else if (/^coins/.test(x.kind)) location.href = './?coins=1';
    };
  });
  const unread = notifs.filter(x => !x.read).map(x => x.id);
  if (unread.length) api.markNotificationsRead(unread).then(() => { notifs.forEach(x => { x.read = true; }); refreshBell(); }).catch(() => {});
}

// --- #6 Поддержка: написать может любой посетитель; админы получают уведомление.
const MIC_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3M9 21h6"/></svg>';
function supportDialog() {
  dialog(`<h2>Поддержка</h2><p class="muted">Вопрос, ошибка или пожелание — напишите, администратор ответит.</p>
    <form class="form" id="spForm">
      <label>Имя<input name="who" value="${esc(me ? (me.display_name || me.login) : myName())}" maxlength="60"></label>
      <label><span>Как с вами связаться <span class="muted">(телефон, Telegram или почта — по желанию)</span></span><input name="contact" maxlength="120"></label>
      <label>Сообщение<textarea name="body" rows="5" maxlength="4000"></textarea></label>
      ${canVoice() ? `<button type="button" class="btn spmic">${MIC_IC}<span>Продиктовать сообщение</span></button>` : ''}
      <label class="spfiles"><span>Файлы <span class="muted">(PDF, картинки, документы — до 5 шт., до 10 МБ каждый)</span></span>
        <input type="file" name="files" multiple accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt,.zip,.rar,.7z,.b3d,.dxf,.dwg"></label>
      <div class="spflist"></div>
      <div class="err"></div>
      <button class="btn grad big" type="submit"><span class="btxt">Отправить</span></button>
    </form>`, box => {
    const f = box.querySelector('#spForm');
    // недописанное сообщение не теряется, если окно закрыли или голосом ушли на другую страницу
    try { const d = JSON.parse(sessionStorage.getItem('bqr-sup-draft')); if (d) { f.body.value = d.b || ''; f.contact.value = d.c || ''; } } catch { /* ok */ }
    f.addEventListener('input', () => { try { sessionStorage.setItem('bqr-sup-draft', JSON.stringify({ b: f.body.value, c: f.contact.value })); } catch { /* ok */ } });
    { const m = f.querySelector('.spmic'); if (m) m.onclick = () => dispatchEvent(new Event('kontur-dictate')); }
    f.body.focus();
    let picked = [];
    const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ';
    const drawFiles = () => {
      f.querySelector('.spflist').innerHTML = picked.map((x, i) => `<span class="chip">📎 ${esc(x.name)} <small>${kb(x.size)}</small><button type="button" data-rm="${i}" title="Убрать">×</button></span>`).join('');
    };
    f.files.onchange = () => {
      const err = f.querySelector('.err'); err.textContent = '';
      for (const x of f.files.files) {
        if (x.size > 10 * 1048576) { err.textContent = `«${x.name}» больше 10 МБ`; continue; }
        if (picked.length >= 5) { err.textContent = 'Не больше 5 файлов'; break; }
        picked.push(x);
      }
      f.files.value = ''; drawFiles();
    };
    f.querySelector('.spflist').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { picked.splice(+b.dataset.rm, 1); drawFiles(); } };
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('button[type=submit]'), err = f.querySelector('.err');
      if (f.body.value.trim().length < 3 && !picked.length) { err.textContent = 'Напишите сообщение или прикрепите файл'; return; }
      btn.disabled = true; err.textContent = '';
      try {
        if (f.who.value.trim()) saveName(f.who.value.trim());
        if (picked.length) btn.querySelector('.btxt').textContent = 'Загружаем файлы…';
        // логин добавляем к имени: он попадёт и в уведомление администраторам
        const nm = f.who.value.trim(), name = me && nm !== me.login ? (nm ? nm.slice(0, 60 - 11 - me.login.length) + ' (логин: ' + me.login + ')' : me.login) : nm;
        await api.sendSupport({ name, contact: f.contact.value, body: f.body.value, page: location.href, files: picked });
        try { sessionStorage.removeItem('bqr-sup-draft'); } catch { /* ok */ }
        closeDialog(); toast('✓ Сообщение отправлено. ' + (me ? 'Ответ придёт в уведомления (колокольчик).' : 'Мы свяжемся с вами.'), 5000);
      } catch (x) { err.textContent = dbErr(x); btn.disabled = false; btn.querySelector('.btxt').textContent = 'Отправить'; }
    };
  });
}
async function supportAdminList(root) {
  root.innerHTML = '<p class="muted">Загружаем…</p>';
  let rows = [];
  try { rows = await api.listSupport(); } catch (x) { root.innerHTML = `<p class="muted">${esc(dbErr(x))}</p>`; return; }
  // Кто написал: логин при регистрации (по аккаунту), рядом — имя, которое человек указал сам
  const who = {}; try { for (const u of await api.listUsers()) who[u.id] = u; } catch { /* останется имя из обращения */ }
  const whoOf = r => {
    const u = r.author && who[r.author], nm = String(r.name || '').replace(/ \(логин: .*\)$/, '');
    if (!u) return `<b>${esc(r.name || 'Гость')}</b>`;
    const extra = [...new Set([u.first_name, nm])].filter(x => x && x !== u.login).join(' · ');
    return `<b title="Логин, указанный при регистрации">${esc(u.login)}</b>${extra ? ` <span class="uname">${esc(extra)}</span>` : ''}`;
  };
  root.innerHTML = rows.length ? rows.map(r => `<section class="folder sup" data-id="${r.id}">
      <h2>${whoOf(r)}${r.reply ? '<span class="badge adm">отвечено</span>' : '<span class="badge blk">новое</span>'}
        <small>${fmtWhen(r.created_at)}${r.contact ? ' · ' + esc(r.contact) : ''}</small>
        <button type="button" class="supdel" data-del="${r.id}" title="Удалить обращение">🗑</button></h2>
      <div class="nb">${br(r.body)}</div>
      ${(r.files || []).length ? `<div class="supfiles">${r.files.map(x => `<button type="button" class="chip" data-path="${esc(x.path)}" data-name="${esc(x.name)}" data-img="${/^image\//.test(x.type || '') ? 1 : ''}">${/^image\//.test(x.type || '') ? '<img alt="">' : '📎'} ${esc(x.name)}</button>`).join('')}</div>` : ''}
      ${r.page ? `<p class="muted"><small>Страница: ${safeUrl(r.page).startsWith(location.origin + '/') ? `<a href="${esc(safeUrl(r.page))}" target="_blank" rel="noopener">${esc(r.page)}</a>` : esc(r.page)}</small></p>` : ''}
      ${r.reply ? `<div class="reply"><b>Ответ:</b> ${br(r.reply)}</div>` : ''}
      ${r.author ? `<form class="rform"><textarea rows="2" maxlength="4000" placeholder="${r.reply ? 'Ответить ещё раз' : 'Ответ — придёт пользователю в уведомления'}"></textarea><button class="btn sm grad" type="submit">Ответить</button></form>`
        : '<p class="muted"><small>Гость без аккаунта — ответьте по контакту выше.</small></p>'}
    </section>`).join('') : '<p class="muted">Обращений пока нет.</p>';
  // превью картинок-вложений (ссылки временные, хранилище закрытое)
  root.querySelectorAll('.supfiles [data-img="1"]').forEach(b => api.supportFileUrl(b.dataset.path).then(u => { b.querySelector('img').src = u; }).catch(() => {}));
  root.onclick = async e => {
    const fb = e.target.closest('.supfiles [data-path]');
    if (fb) {
      const w = window.open('', '_blank');
      try { const u = await api.supportFileUrl(fb.dataset.path); if (w) w.location = u; else location.href = u; }
      catch (x) { if (w) w.close(); toast(esc(dbErr(x))); }
      return;
    }
    const d = e.target.closest('[data-del]'); if (!d) return;
    if (!confirm('Удалить это обращение вместе с файлами? Отменить нельзя.')) return;
    try { await api.deleteSupport(+d.dataset.del); toast('✓ Обращение удалено'); supportAdminList(root); }
    catch (x) { toast(esc(dbErr(x))); }
  };
  root.onsubmit = async e => {
    e.preventDefault();
    const sec = e.target.closest('.sup'), ta = e.target.querySelector('textarea');
    if (!ta.value.trim()) return;
    try { await api.answerSupport(+sec.dataset.id, ta.value.trim()); toast('✓ Ответ отправлен'); supportAdminList(root); }
    catch (x) { toast(esc(dbErr(x))); }
  };
}

// --- #7 Свой бренд: название и логотип вместо «KONTUR» (клиент видит их по ссылке).
// Цвет неона для тёмной темы: из бренда владельца модели (клиент видит его по ссылке) или свой.
const NEON_RE = /^#[0-9a-f]{6}$/i;
const NEONS = ['#a855f7', '#ff9a20', '#ffd21f', '#ff3b3b', '#ff3dcf', '#3d6bff', '#27c4ff', '#2bff88'];
// #ff9a1f был цветом по умолчанию и сохранялся сам — считаем, что цвет не выбирали.
const ownNeon = c => NEON_RE.test(c || '') && c.toLowerCase() !== '#ff9a1f' ? c : '';
function setNeon(c, persist) {
  if (!ownNeon(c)) return;
  document.documentElement.style.setProperty('--neon', c);
  if (persist) { try { localStorage.setItem('bqr-neon', c); } catch { /* приватный режим */ } }
  if (viewer) viewer.updateTheme();
}
// Знак на главной: логотип пользователя или неоновые слои KONTUR.
function heroLogo() {
  const l = me && me.brand_logo;
  return l && LOGO_RE.test(l) ? `<img class="herologo" src="${esc(l)}" alt="">` : '<div class="heroorb" data-orb="130"></div>';
}
function applyBrand(b) {
  if (MB) b = { brand: MB.name, logo: MB.logo };
  const el = document.querySelector('.brand'); if (!el || !b) return;
  if (!applyBrand.base) applyBrand.base = el.innerHTML;
  if (!b.brand && !b.logo) { if (el.classList.contains('custom')) { el.innerHTML = applyBrand.base; el.classList.remove('custom'); el.title = 'KONTUR'; mountOrbs(el); } return; }
  const name = b.brand || '';
  const logo = b.logo ? `<img class="logo" src="${esc(b.logo)}" alt="">` : '<span class="logo" data-orb="28" data-small="1"></span>';
  el.innerHTML = logo + (name ? `<span class="bname">${esc(name)}</span>` : '<span class="bt kt" data-type>KONTUR</span>');
  mountOrbs(el);
  el.title = name || 'KONTUR';
  el.classList.add('custom');
  if (model && model.name) document.title = model.name + (name ? ' — ' + name : '');
}
// Свой логотип и название у открытой модели: кнопка «Логотип модели» у владельца и админа.
function modelBrand() {
  const R0 = REV, a = ACC || {};
  modelBrandDialog({ cur: MB, base: { logo: LOGO_RE.test(a.logo || '') ? a.logo : '', name: a.brand || '' }, dialog, closeDialog, shrink: shrinkLogo, esc, profile: () => brandDialog(),
    save: async v => {
      const pl = ((R0.data || {}).brand || {}).pl; if (pl) v = { ...(v || {}), pl };   // место и размер логотипа остаются
      await saveRev({ brand: v }, R0); if (R0 !== REV) return;
      MB = await readBrand({ brand: v }); rememberBrand(ACC || {}); applyBrand(ACC || {});
      if (current !== '3d') showTab(current);
      toast(v && (v.logo || v.name) ? '✓ Логотип и название сохранены для этой модели' : '✓ Снова логотип и название из профиля');
    } });
}
function setupModelBrand() { const b = $('#bMBrand'); if (!b) return; b.hidden = false; b.onclick = () => { b.closest('.grp')?.classList.remove('open'); modelBrand(); }; }
// Уменьшить картинку до 320 px по большей стороне и отдать PNG data-URL (хранится в профиле).
function shrinkLogo(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error('Не удалось прочитать файл'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => rej(new Error('Это не картинка'));
      img.onload = () => {
        const k = Math.min(1, 320 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/png'));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function brandDialog() {
  let logo = me.brand_logo || '';
  const lo = brandOpts(me.brand_opts || store.get('bqr-brand-opts', null));
  const neon0 = getComputedStyle(document.documentElement).getPropertyValue('--neon').trim() || NEONS[0];
  let neon = ownNeon(me.brand_neon) || neon0;
  dialog(`<h2>Профиль и бренд</h2>
    <p class="muted">Название и логотип показываются в шапке вместо «KONTUR» и вместо шара на главной и на экране загрузки — у вас и у клиентов по вашим ссылкам.</p>
    <form class="form" id="brForm">
      ${infoReady() ? infoFields(me) : ''}
      <label>Подпись для клиентов<input name="display" value="${esc(me.display_name || '')}" maxlength="60" placeholder="${esc(me.first_name || me.login)}"></label>
      <label>Название компании (бренд)<input name="brand" value="${esc(me.brand_name || '')}" maxlength="40" placeholder="Например: Мебель на заказ"></label>
      <div class="logorow"><span class="lprev" id="lPrev">${logo ? `<img src="${esc(logo)}" alt="">` : '<i>нет логотипа</i>'}</span>
        <label class="btn sm">Загрузить логотип<input type="file" accept="image/*" id="lFile" hidden></label>
        <button type="button" class="btn sm ghost" id="lDel">Убрать</button></div>
      <label class="chk"><input type="checkbox" name="lLoad"${lo.load ? ' checked' : ''}> Показывать логотип при загрузке модели</label>
      <label class="chk"><input type="checkbox" name="lDraw"${lo.draw ? ' checked' : ''}> Показывать логотип на листах чертежей</label>
      <label>Цвет неона</label>
      <div class="neonpal" id="nPal">${NEONS.map(c => `<button type="button" data-c="${c}" style="--c:${c}" title="${c}"></button>`).join('')}
        <input type="color" id="nCustom" title="Свой цвет" value="${esc(neon)}"></div>
      <div class="neonprev" id="nPrev">${esc(me.brand_name || 'KONTUR')}</div>
      <label class="chk"><input type="checkbox" id="brMeb"${MEB.mebelOn() ? ' checked' : ''}> Фон с мебелью на страницах</label>
      <div class="err"></div>
      <button class="btn grad big" type="submit"><span class="btxt">Сохранить</span></button>
    </form>`, box => {
    const prev = box.querySelector('#lPrev'), f = box.querySelector('#brForm'), err = f.querySelector('.err');
    box.querySelector('#lFile').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try { logo = await shrinkLogo(file); prev.innerHTML = `<img src="${logo}" alt="">`; } catch (x) { err.textContent = x.message; }
    };
    box.querySelector('#lDel').onclick = () => { logo = ''; prev.innerHTML = '<i>нет логотипа</i>'; };
    box.querySelector('#brMeb').onchange = e => { MEB.setMebel(e.target.checked); syncStylePop(); };      // действует сразу, без «Сохранить»
    const pal = box.querySelector('#nPal'), nPrev = box.querySelector('#nPrev'), nCustom = box.querySelector('#nCustom');
    const pick = c => {
      neon = c; nPrev.style.setProperty('--neon', c); nCustom.value = c;
      pal.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === c.toLowerCase()));
    };
    pal.onclick = e => { const b = e.target.closest('button[data-c]'); if (b) pick(b.dataset.c); };
    nCustom.oninput = () => pick(nCustom.value);
    f.brand.oninput = () => { nPrev.textContent = f.brand.value.trim() || 'KONTUR'; };
    pick(neon);
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true; err.textContent = '';
      try {
        if (infoReady()) { const v = readInfo(f); await api.setMyInfo(v); Object.assign(me, v); }
        await api.setMyBrand(f.display.value, f.brand.value, logo);
        setNeon(neon, true);
        let saved = true; try { await api.setMyNeon(neon); } catch { saved = false; }
        const opts = { load: f.lLoad.checked, draw: f.lDraw.checked };
        store.set('bqr-brand-opts', opts);
        let optsOk = true; try { await api.setMyBrandOpts(opts); } catch { optsOk = false; }
        closeDialog();
        if (saved && !optsOk) {
          toast('✓ Сохранено. Где показывать логотип, пока запомнено только на этом устройстве — для клиентов нужно обновить базу (schema8.sql)', 4500);
          setTimeout(() => location.reload(), 3500); return;
        }
        toast(saved ? '✓ Сохранено' : '✓ Сохранено. Цвет неона пока только на этом устройстве — клиенты увидят его после обновления базы (schema4.sql)', saved ? 2600 : 4500);
        setTimeout(() => location.reload(), saved ? 600 : 3500);
      }
      catch (x) { err.textContent = dbErr(x); btn.disabled = false; }
    };
  });
}
function passwordDialog() {
  dialog(`<h2>Сменить пароль</h2>
    <form class="form" id="pwForm">
      <label>Новый пароль<input name="p1" type="password" autocomplete="new-password" minlength="6" required></label>
      <label>Повторите пароль<input name="p2" type="password" autocomplete="new-password" minlength="6" required></label>
      <div class="err"></div>
      <button class="btn grad big" type="submit"><span class="btxt">Сменить пароль</span></button>
    </form>`, box => {
    const f = box.querySelector('#pwForm'), err = f.querySelector('.err');
    f.p1.focus();
    f.onsubmit = async e => {
      e.preventDefault();
      if (f.p1.value !== f.p2.value) { err.textContent = 'Пароли не совпадают'; return; }
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true; err.textContent = '';
      try { await api.applyNewPassword(f.p1.value); closeDialog(); toast('✓ Пароль изменён'); }
      catch (x) { err.textContent = x.message || String(x); btn.disabled = false; }
    };
  });
}

const mid = params.get('m');
mountOrbs();
initTheme();
initI18n();
{ const hb = $('#helpBtn'); if (hb) hb.onclick = helpDialog; }
{ const sp = $('#supBtn'); if (sp) sp.onclick = supportDialog; }
{ const bb = $('#bellBtn'); if (bb) bb.onclick = () => { if (me) bellDialog(); else { toast('Войдите, чтобы видеть уведомления'); $('#accBtn').click(); } }; }
// «Что нового»: после каждого обновления сайта — окно со списком изменений (один раз).
// Список — updates.json (новые сверху). Клиенту по ссылке «только 3D» не показываем.
async function whatsNew(force) {
  let list = [];
  try { list = await (await fetch('updates.json?t=' + Date.now(), { cache: 'no-store' })).json(); } catch { return; }
  if (!Array.isArray(list) || !list.length) return;
  const seen = LS.get('bqr-upd-seen');
  let fresh = force ? list.slice(0, 5) : seen ? list.slice(0, Math.max(0, list.findIndex(u => u.id === seen))) : list.slice(0, 1);
  if (!force && seen && list.findIndex(u => u.id === seen) < 0) fresh = list.slice(0, 3);
  LS.set('bqr-upd-seen', list[0].id);
  if (!fresh.length) return;
  dialog(`<div class="help upd"><h2>Что нового</h2>${fresh.map(u => `<h3>${esc(u.date || '')}${u.title ? ' · ' + esc(u.title) : ''}</h3>
    <ul>${(u.items || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>`).join('')}
    <p><button class="primary" data-ok>Понятно</button></p></div>`, box => { box.querySelector('[data-ok]').onclick = closeDialog; });
}
// Время на сайте (для «Управления»): у вошедших считаем секунды, пока вкладка открыта и человек что-то делал
// за последние 3 минуты; раз в минуту отправляем (схема schema11.sql, по часам и дням).
function timeTrack() {
  let acc = 0, last = Date.now(), act = Date.now();
  const mark = () => { act = Date.now(); };
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'pointermove'].forEach(e => addEventListener(e, mark, { passive: true }));
  const tick = () => {
    const now = Date.now(), dt = (now - last) / 1000; last = now;
    if (me && !document.hidden && now - act < 180000 && dt > 0 && dt < 120) acc += dt;
  };
  const flush = () => { tick(); if (me && acc >= 5) { const s = Math.min(120, acc); acc = 0; api.timePing(s); } };
  setInterval(tick, 5000);
  setInterval(flush, 60000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else { last = Date.now(); mark(); } });
}
window.profi3dWhatsNew = () => whatsNew(true);
// Android-приложение KONTUR (в его WebView строка браузера содержит «KONTURApp») или ?kapp=1 в браузере (не ?app=1: с ним запускается приложение сайта на компьютере, manifest start_url):
// мобильный вид по эскизам — js/kapp.js. На обычный сайт не влияет.
const KAPP = /KONTURApp/.test(navigator.userAgent) || params.get('kapp') === '1' || (() => { try { return sessionStorage.getItem('bqr-app') === '1'; } catch { return false; } })();
if (KAPP) {
  try { sessionStorage.setItem('bqr-app', '1'); } catch { /* без памяти */ }
  document.documentElement.classList.add('kapp');
  import('./kapp.js').then(m => m.start({
    get model() { return model; }, get viewer() { return viewer; }, get me() { return me; }, get tab() { return current; }, get client() { return CLIENT; },
    showTab, loadWorks: async () => { if (!me) return false; await worksBar({ owner: me.id, id: params.get('id') || '' }, 1); return !!$('#wbList').children.length; }, saveAnyFile, fileDialog, devicesDialog, toast, store, dialog, closeDialog, isAdmin, canSmeta, edgesOf, fmtL, esc, ckKey: () => ckKey(), renderParts: () => renderParts(),
  })).catch(e => console.warn('kapp', e));
}
initVoice({ app: KAPP, pager, support: () => supportDialog(), update: () => import('./kapp.js').then(m => m.checkUpdate(true)), get viewer() { return model && viewer; }, get tab() { return current; }, get me() { return me; }, get client() { return CLIENT; }, canSmeta, showTab, setFull, isFull, setTheme, setFac: k => facSet(k), openBtn, dialog, closeDialog, toast });
{ const h = document.querySelector('header.top'); if (h && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', Math.round(h.offsetHeight) + 'px')).observe(h); }   // шапка бывает в два ряда — кнопки листов ниже неё
(async function init() {
  await refreshMe();
  siteNews();
  timeTrack();
  const recov = params.get('reset') || api.recovery.link || api.recovery.error;
  if (!(params.get('s') && params.get('f') !== '1') && !recov && !params.get('pf') && !params.get('fd') && !params.get('skp')) setTimeout(() => whatsNew(false), 1200);
  if (infoMissing() && !params.get('s') && !recov && !params.get('pf') && !params.get('fd')) setTimeout(infoDialog, 1800);
  // нажали уведомление на телефоне: оно прочитано; ?bell=1 — сразу открыть список
  { const nf = params.get('nf'), bell = params.get('bell') === '1';
    if (me && /^\d+$/.test(nf || '')) api.markNotificationsRead([+nf]).then(refreshBell).catch(() => {});
    if (me && bell) refreshBell().then(bellDialog);
    if (nf || bell) { const u = new URL(location.href); u.searchParams.delete('nf'); u.searchParams.delete('bell'); history.replaceState(history.state, '', u); } }
  refreshBell(); refreshAdmBadge(); setInterval(() => { if (!document.hidden) refreshBell(); }, 60000);
  // Цвет из аккаунта — только если на этом устройстве свой ещё не выбран (иначе он перекрашивал выбор из «Оформление»).
  if (me && ownNeon(me.brand_neon) && !LS.get('bqr-neon')) setNeon(me.brand_neon, true);
  if (KAPP) { const l = (me && me.brand_logo) || ''; if (LOGO_RE.test(l)) LS.set('bqr-app-logo', l); else LS.del('bqr-app-logo'); }   // логотип для заставки приложения
  if (me && !params.get('s') && !params.get('id')) rememberBrand({ brand: me.brand_name, logo: me.brand_logo });
  if (me && !params.get('s') && !params.get('id')) applyBrand({ brand: me.brand_name, logo: me.brand_logo });
  if (W) { const br = document.querySelector('.brand'); if (br) br.href = './?w=' + W; }
  // Навигация по сайту: «Назад» и «Домой» — везде, кроме стартовой страницы.
  { const nav = $('#siteNav'), sp = new URLSearchParams(location.search);
    const onStart = !['id', 's', 'my', 'scripts', 'admin', 'all', 'p100', 'skp', 'reset', 'm', 'pf', 'fd', 'cut', 'room', 'pdf', 'hinge', 'runners', 'vitrina', 'ldsp', 'programs'].some(k => sp.has(k));
    if (nav && !onStart) {
      nav.hidden = false;
      if (W) $('#navHome').href = './?w=' + W;
      $('#navBack').onclick = () => {
        const same = document.referrer && new URL(document.referrer).origin === location.origin;
        if (same && history.length > 1) history.back();
        else location.href = me ? './?my=1' : './';
      };
    }
  }
  if (params.get('reset') || api.recovery.link || api.recovery.error) return resetPasswordPage();
  // ссылка из письма открыла главную без ?reset=1 — событие от Supabase приходит чуть позже
  addEventListener('kontur-recovery', () => resetPasswordPage(), { once: true });
  if (params.get('s')) return openShared(params.get('s'), params.get('f') === '1');
  if (params.get('pf')) return portfolioPage(params.get('pf'));
  if (params.get('fd')) { document.body.classList.toggle('fd-client', params.get('f') !== '1'); return folderPage($('#home'), params.get('fd'), params.get('f') === '1', { icon: ICON.cab, applyBrand, dots: DOTS }); }
  if (params.get('admin') === '1') return adminPage();
  if (params.get('scripts')) return scriptsPage();
  if (params.get('programs')) return programsPage();
  // посещаемость: заход не на модель (их считает openModel) — раз в 10 минут, свой компьютер не в счёт
  if (!['id', 's', 'm', 'p100', 'skp'].some(k => params.get(k)) && !/^(localhost|127\.|\[::1)/.test(location.hostname)) try { if (Date.now() - (+sessionStorage.getItem('bqr-vis') || 0) > 600000) { sessionStorage.setItem('bqr-vis', Date.now()); api.logVisit(null, false); } } catch { /* приватный режим */ }
  for (const k of ['room', 'vitrina', 'ldsp', 'hinge', 'runners', 'cut']) if (params.get(k)) { serviceUsed(k, api.rpcRaw); break; }      // отчёт «Сервисы»
  if (['room', 'vitrina', 'cut'].some(k => params.get(k))) docFull(true);
  if (params.get('room')) { applyStyle(); $('#home').hidden = false; roomPage($('#home'), { logo: drawLogo(), toast }); return; }
  if (params.get('ldsp')) { applyStyle(); $('#home').hidden = false; ldspPage($('#home'), { toast }); return; }
  if (params.get('vitrina')) { applyStyle(); $('#home').hidden = false; vitrinaPage($('#home')); return; }
  if (params.get('coins')) { applyStyle(); $('#home').hidden = false; coinsPage($('#home'), { me, api, toast, authForm, bindAuth, errText: dbErr }); return; }
  if (params.get('runners')) { applyStyle(); $('#home').hidden = false; runnersPage($('#home')); return; }
  if (params.get('hinge')) { applyStyle(); $('#home').hidden = false; hingePage($('#home')); return; }
  if (params.get('pdf')) { applyStyle(); $('#home').hidden = false; pdfPage($('#home'), { toast }); return; }
  if (params.get('cut')) { applyStyle(); $('#home').hidden = false; cutListPage($('#home'), { logo: drawLogo(), toast, base: BASE }); return; }
  if (params.get('skp')) return sketchupBridge();
  if (params.get('p100')) return pro100Bridge(params.get('p100'), params.get('k') || '');
  if (params.get('id')) return openSupaModel(params.get('id'));
  if (mid) return openModel(mid).then(applyTex);
  return home();
})();

// ---------------------------------------------------------------- «Рендер»: фото текущего вида
// Не перекрашивает живой 3D: считает отдельный кадр (трассировка лучей) и даёт сохранить картинку.
const PHOTO_Q = {
  draft: { name: 'Черновик', w: 1280, s: 40, hint: 'быстро, с лёгким шумом' },
  good: { name: 'Хорошо', w: 1920, s: 100, hint: 'Full HD, чисто' },
  best: { name: 'Максимум', w: 2560, s: 300, hint: 'долго, лучшее качество' },
  uhd: { name: '4K', w: 3840, s: 200, hint: 'Ultra HD, очень долго' },
};
const PHOTO_SC = () => [{ view: 'cur', light: 'studio', k: 5000 }, { view: 'front', light: 'studio', k: 5000 }, { view: 'iso2', light: 'left', k: 5000 }, { view: 'iso', light: 'evening', k: 3500 }];
const photoState = new WeakMap();   // двери и спрятанные стены каждого окна рендера: { ks: [Map], hide: [Set] }
const photoPoses = new WeakMap();   // запомненные «виды с экрана» для четырёх сцен (пока модель открыта)
async function openPhotoRender() {
  if (!viewer || !viewer.renderer) return;
  const ex = document.querySelector('.photo-dlg');
  if (ex && ex.__v && ex.__v !== viewer) ex.__close();         // свёрнутый рендер другой модели
  else if (ex) { if (ex.__restore) ex.__restore(); return; }   // свёрнутое окно рендера — развернуть
  const v = viewer, m = document.createElement('div');
  m.className = 'modal photo-dlg';
  document.body.appendChild(m);
  let PH, PS;
  try { [PH, PS] = await Promise.all([import('./photo.js'), import('./photoset.js')]); } catch { m.remove(); toast('Рендер не загрузился — проверьте интернет', 3000); return; }
  const { LIGHTS, VIEWS, HDRIS, photoRender, photoPreview, poseOf, okAdj, adjOn, adjTables, adjImage, okHd, photoNormals } = PH;
  const orbitPose = PH.orbitPose;
  let q = store.get('bqr-photo-q', 'good'); if (!PHOTO_Q[q]) q = 'good';
  let dn = store.get('bqr-photo-dn', true) !== false;
  const def = PHOTO_SC(), sv = store.get('bqr-photo-sc', null) || {};
  let four = !!sv.four, cur = 0;
  // п.10 «Спот»: on, x/y — куда светит (доли кадра), a — угол конуса, k — температура, i — сила
  const okSp = p => { p = p && typeof p === 'object' ? p : {}; return { on: !!p.on, x: isFinite(p.x) ? Math.min(1, Math.max(0, +p.x)) : 0.5, y: isFinite(p.y) ? Math.min(1, Math.max(0, +p.y)) : 0.45,
    a: Math.min(80, Math.max(8, +p.a || 30)), k: Math.min(6500, Math.max(2700, +p.k || 3500)), i: Math.min(3, Math.max(0.2, +p.i || 1)) }; };
  const okLp = p => p && isFinite(p.x) && isFinite(p.y) ? { x: Math.min(1, Math.max(0, +p.x)), y: Math.min(1, Math.max(0, +p.y)), i: Math.min(2.5, Math.max(0.3, +p.i || 1)) } : { x: 0.3, y: 0.15, i: 1 };
  const sc = def.map((d, i) => { const s = { ...d, ...((sv.sc || [])[i] || {}) }; if (!VIEWS[s.view]) s.view = d.view; if (!LIGHTS[s.light]) s.light = d.light; s.k = Math.min(6500, Math.max(2700, +s.k || 5000)); s.lp = okLp(s.lp); s.sp = okSp(s.sp); s.adj = okAdj(s.adj); s.hd = okHd(s.hd); s.wl = ['all', 'auto', 'none'].includes(s.wl) ? s.wl : 'all'; if (s.hd.m === 'file' && !PH.hdrReady()) s.hd.m = 'studio'; s.rm = !!s.rm; s.bg = PS.okBg(s.bg); return s; });
  const keep = () => store.set('bqr-photo-sc', { four, sc });
  if (!photoPoses.has(v)) photoPoses.set(v, []);
  const poses = photoPoses.get(v);
  const now = poseOf(v);
  if (!four || !poses[0]) poses[0] = now;                     // одна сцена — всегда вид, который сейчас на экране
  sc.forEach((s, i) => { if (s.view === 'cur' && PS.PRESETS[s.pz] && (!four || !poses[i])) { const d = v.renderer.domElement; poses[i] = PS.presetPose(v, s.pz, d.width / d.height || 1.6); } });   // окно открыли снова — ракурс пресета под эту модель
  const poseFor = i => poses[i] || (poses[i] = now);
  // ---- двери, ящики и стены — свои в каждом окне; 3D-вид и соседние окна не меняются
  if (!photoState.has(v)) photoState.set(v, { ks: [], hide: [] });
  const own = photoState.get(v), mvs = () => [...(v.movers || []), ...(v.manual || [])];
  const doorsNow = () => new Map(mvs().map(x => [x, v.moverOpen(x) ? 1 : 0]));   // как сейчас в 3D
  if (!four || !own.ks[0]) own.ks[0] = doorsNow();
  const ksOf = i => own.ks[i] || (own.ks[i] = doorsNow()), hideOf = i => own.hide[i] || (own.hide[i] = new Set());
  const rooms = v.roomParts();
  const hidden = i => sc[i].wl === 'none' ? new Set(rooms) : hideOf(i);
  const inShot = i => fn => PS.withSet(v, { rm: sc[i].rm && !rooms.length, bg: sc[i].bg }, () => v.withShot({ ks: ksOf(i), hide: hidden(i), auto: sc[i].wl === 'auto' ? () => PH.photoCam(v, sc[i].view, ar(), poseFor(i)) : null }, fn));
  let sig = null, urls = [], got = [];
  const raw = [], nrms = [], posts = [];                       // обработка: исходный рендер, карта поверхностей, настройки
  const opt = o => Object.entries(o).map(([k, x]) => `<option value="${k}">${x.name}</option>`).join('');
  m.innerHTML = `<div class="mbox">
    <div class="mhead"><b>Рендер</b><span class="ph-q">${Object.entries(PHOTO_Q).map(([k, o]) => `<button data-q="${k}" title="${o.w} px — ${o.hint}">${o.name}</button>`).join('')}</span>
      <span class="sp"></span><button class="ph-min" title="Свернуть: рендер продолжится, а вы пользуйтесь 3D просмотром">—</button><button class="ph-full" title="Развернуть во весь экран">⛶</button><button class="ph-x" title="Закрыть">✕</button></div>
    <div class="ph-set">
      <span class="ph-ps" role="group" aria-label="Пресет"><span class="muted">Пресет</span>${Object.entries(PS.PRESETS).map(([k, p]) => `<button type="button" data-pz="${k}" title="${p.hint}. Потом всё можно поменять вручную" aria-pressed="false">${p.name}</button>`).join('')}</span>
      <span class="ph-n"><button data-n="1">1 сцена</button><button data-n="4">4 сцены</button></span>
      <label><span>Свет</span><select class="ph-light">${opt(LIGHTS)}</select></label>
      <label class="ph-lil" hidden><span>Сила</span><input type="range" class="ph-li" min="0.3" max="2.5" step="0.1"><b class="ph-liv"></b></label>
      <label class="ph-kl"><span>Температура</span><input type="range" class="ph-k" min="2700" max="6500" step="100"><b class="ph-kv"></b></label>
      <label class="ph-spl" title="Прожектор: перетащите голубой значок туда, куда он светит"><input type="checkbox" class="ph-sp"><span>Спот</span></label>
      <label class="ph-spo" hidden><span>Угол</span><input type="range" class="ph-sa" min="8" max="80" step="1"><b class="ph-sav"></b></label>
      <label class="ph-spo" hidden><span>Темп. спота</span><input type="range" class="ph-sk" min="2700" max="6500" step="100"><b class="ph-skv"></b></label>
      <label class="ph-spo" hidden><span>Сила спота</span><input type="range" class="ph-si" min="0.2" max="3" step="0.1"><b class="ph-siv"></b></label>
      <label class="ph-hdl" title="Освещение по карте HDRI: свет со всех сторон, как в настоящей студии или комнате"><input type="checkbox" class="ph-hd"><span>HDRI</span></label>
      <label class="ph-hdo" hidden><span>Карта</span><select class="ph-hm">${opt(HDRIS)}</select><input type="file" class="ph-hf" accept=".hdr" hidden></label>
      <label class="ph-hdo" hidden><span>Сила HDRI</span><input type="range" class="ph-hi" min="0.2" max="3" step="0.1"><b class="ph-hiv"></b></label>
      <label class="ph-hdo" hidden><span>Поворот</span><input type="range" class="ph-hr" min="-180" max="180" step="5"><b class="ph-hrv"></b></label>
      <label><span>Вид</span><select class="ph-v">${opt(VIEWS)}</select></label>
      <label class="ph-wl" title="Стены, пол и потолок в кадре выбранной сцены" hidden><span>Стены</span><select class="ph-ws"><option value="all">Показывать</option><option value="auto">Скрывать мешающие</option><option value="none">Скрыть все</option></select></label>
      <label class="ph-rml" title="В модели нет своих стен: поставить изделие в простую комнату с полом и стенами" hidden><input type="checkbox" class="ph-rm"><span>Комната</span></label>
      <label title="Фон картинки там, где нет изделия и комнаты"><span>Фон</span><select class="ph-bg">${opt(PS.BGS)}</select></label>
      <button class="ph-wb" type="button" title="Скрыть или показать каждую стену отдельно. Ещё проще — нажмите на стену на картинке" aria-expanded="false" hidden>Выбрать стены</button>
      <button class="ph-open" title="Открыть все фасады и выдвинуть ящики в выбранном окне. Один фасад или ящик — нажмите на него на картинке" hidden>Открыть фасады и ящики</button>
      <button class="ph-mb" type="button" title="Прозрачность, зеркальность и блеск материалов. Те же настройки, что в «Материалах»" aria-expanded="false">Материалы</button>
      <button class="ph-take" title="Запомнить для выбранной сцены вид, который сейчас на экране">Взять вид с экрана</button>
      <label class="ph-dnl" title="После расчёта картинка автоматически очищается от зерна (шума)"><input type="checkbox" class="ph-dn"><span>Убирать шум</span></label>
    </div>
    <div class="ph-set ph-walls" hidden></div>
    <div class="ph-set ph-mt" hidden></div>
    <div class="ph-set ph-adj" title="Меняет картинку сразу — и до рендера, и после. Считать заново не нужно">
      <label><span>Экспозиция</span><input type="range" class="ph-ae" min="-2" max="2" step="0.1"><b class="ph-aev"></b></label>
      <label><span>Контраст</span><input type="range" class="ph-ac" min="-100" max="100" step="5"><b class="ph-acv"></b></label>
      <label><span>Баланс белого</span><input type="range" class="ph-aw" min="-100" max="100" step="5"><b class="ph-awv"></b></label>
      <button class="ph-a0">Сбросить</button>
    </div>
    <svg class="ph-flt" width="0" height="0" aria-hidden="true"></svg>
    <div class="ph-view"></div>
    <div class="ph-foot"><div class="ph-bar"><i></i></div><span class="ph-st"></span><span class="sp"></span>
      <button class="ph-clip" title="Видео: камера облетает изделие, двери и ящики открываются">▶ 3D клип</button><button class="ph-go primary">Начать</button><button class="ph-stop" hidden>Готово сейчас</button>
      <button class="ph-post primary" hidden title="Свет, лампы, цвет, резкость, свечение, кадр — на готовой картинке, без нового расчёта">✦ Обработка</button><button class="ph-png primary" hidden>Сохранить PNG</button><button class="ph-jpg" hidden>JPG</button><button class="ph-one" hidden>4 файла</button><button class="ph-again" hidden>Ещё раз</button><button class="ph-asm" hidden title="Поставить эту картинку на чертёж">${current === 'draw' ? 'В чертёж' : 'В сборочный чертёж'}</button></div>
  </div>`;
  // у каждого ползунка — своя кнопка «Сбросить»
  const R0 = { 'ph-li': 1, 'ph-k': () => def[cur].k, 'ph-sa': 30, 'ph-sk': 3500, 'ph-si': 1, 'ph-hi': 1, 'ph-hr': 0, 'ph-ae': 0, 'ph-ac': 0, 'ph-aw': 0 };
  const r0def = r => { const d = R0[r.classList[0]]; return typeof d === 'function' ? d() : d; };
  const r0sync = () => m.querySelectorAll('.ph-set .r0').forEach(b => { const r = b.parentNode.querySelector('input[type=range]'); b.disabled = Math.abs(r.value - r0def(r)) < 1e-6; });
  m.querySelectorAll('.ph-set input[type=range]').forEach(r => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'r0'; b.textContent = '↺'; b.title = 'Сбросить'; b.setAttribute('aria-label', 'Сбросить');
    b.onclick = e => { e.preventDefault(); r.value = r0def(r); r.dispatchEvent(new Event('input', { bubbles: true })); r0sync(); };
    r.parentNode.appendChild(b); r.addEventListener('input', () => setTimeout(r0sync));
  });
  const el = s => m.querySelector(s), view = el('.ph-view'), bar = el('.ph-bar i'), st = el('.ph-st');
  const setQ = k => { q = k; store.set('bqr-photo-q', k); m.querySelectorAll('.ph-q button').forEach(b => b.classList.toggle('on', b.dataset.q === k)); };
  setQ(q);
  el('.ph-dn').checked = dn;
  el('.ph-dn').onchange = e => { dn = e.target.checked; store.set('bqr-photo-dn', dn); };
  const show = (...sel) => { for (const b of m.querySelectorAll('.ph-foot button')) b.hidden = !sel.some(s => b.matches(s)); };

  // ---- свернуть / развернуть (п.32): окно прячется, рендер идёт дальше, внизу — значок с прогрессом
  let pill = null, pillT = 0;
  const restore = () => {
    m.classList.remove('mini'); clearInterval(pillT); pillT = 0;
    if (pill) { pill.remove(); pill = null; }
    requestAnimationFrame(() => placeAll());
  };
  const minimize = () => {
    if (m.classList.contains('mini')) return;
    m.classList.add('mini');
    pill = document.createElement('button');
    pill.className = 'ph-pill'; pill.type = 'button'; pill.title = 'Открыть окно рендера';
    pill.innerHTML = '<b>Рендер</b><span class="ph-pst"></span><i class="ph-pbar"><i></i></i>';
    pill.onclick = restore;
    document.body.appendChild(pill);
    const tick = () => {
      if (!pill) return;
      pill.querySelector('.ph-pst').textContent = sig ? st.textContent : (urls.length ? 'готов — открыть' : 'открыть');
      pill.querySelector('.ph-pbar i').style.width = bar.style.width || '0%';
      pill.classList.toggle('done', !sig && !!urls.length);
      // значок — над нижней панелью 3D (она бывает в два ряда), а не поверх кнопок
      const dk = document.querySelector('#tab-3d .dock'), r = dk && dk.getClientRects().length ? dk.getBoundingClientRect() : null;
      pill.style.bottom = r && r.height ? Math.max(86, Math.round(innerHeight - r.top + 10)) + 'px' : '';
    };
    tick(); pillT = setInterval(tick, 400);
  };
  m.__restore = restore; m.__v = v; m.__close = () => close();
  el('.ph-min').onclick = minimize;
  const full = on => { m.classList.toggle('full', on); el('.ph-full').title = on ? 'Обычный размер' : 'Развернуть во весь экран'; store.set('bqr-photo-full', on); requestAnimationFrame(() => placeAll()); };
  full(!!store.get('bqr-photo-full', false));
  el('.ph-full').onclick = () => full(!m.classList.contains('full'));

  const close = () => { if (sig) sig.cancel = true; settle(); lbClose(); restore(); m.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', placeAll); };
  const onKey = e => {
    if (lb) { if (e.key === 'Escape') lbClose(); else if (e.key === 'ArrowRight') lbGo(1); else if (e.key === 'ArrowLeft') lbGo(-1); return; }
    if (m.classList.contains('mini')) return;
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  el('.ph-x').onclick = close;
  m.addEventListener('pointerdown', e => { if (e.target === m && !sig) close(); });
  m.querySelectorAll('.ph-q button').forEach(b => b.onclick = () => { if (!sig) setQ(b.dataset.q); });

  // ---- просмотр готовой картинки во весь экран (п.33)
  let lb = null, lbI = 0;
  const lbList = () => list().filter(i => got[i]);
  const lbShow = () => {
    const ids = lbList(); if (!ids.length) return lbClose();
    const i = ids[Math.max(0, ids.indexOf(lbI))]; lbI = i;
    lb.querySelector('img').src = got[i]; lb.querySelector('img').style.filter = adjOn(sc[i].adj) ? `url(#phadj${i})` : '';
    lb.querySelector('.ph-lbn').textContent = ids.length > 1 ? `Сцена ${i + 1} · ${ids.indexOf(i) + 1} из ${ids.length}` : '';
    lb.querySelectorAll('.ph-lbp,.ph-lbf').forEach(b => b.hidden = ids.length < 2);
  };
  const lbGo = d => { const ids = lbList(); if (ids.length < 2) return; lbI = ids[(ids.indexOf(lbI) + d + ids.length) % ids.length]; lbShow(); };
  const lbOpen = i => {
    if (!got[i]) return;
    lbI = i;
    if (!lb) {
      lb = document.createElement('div'); lb.className = 'ph-lb';
      lb.innerHTML = '<img alt="Рендер"><button class="ph-lbx" title="Закрыть (Esc)">✕</button><button class="ph-lbp" title="Предыдущая">‹</button><button class="ph-lbf" title="Следующая">›</button><span class="ph-lbn"></span>';
      lb.onclick = e => { if (e.target === lb || e.target.tagName === 'IMG') lbClose(); };
      lb.querySelector('.ph-lbx').onclick = lbClose;
      lb.querySelector('.ph-lbp').onclick = e => { e.stopPropagation(); lbGo(-1); };
      lb.querySelector('.ph-lbf').onclick = e => { e.stopPropagation(); lbGo(1); };
      m.appendChild(lb);
      // и во весь экран: держать — исходник
      const im = lb.querySelector('img'); let held = false;
      PH.holdPeek(im, on => { if (on) { held = true; im.style.filter = ''; if (raw[lbI]) im.src = raw[lbI]; } else lbShow(); });
      im.addEventListener('contextmenu', e => e.preventDefault());
      lb.addEventListener('pointerdown', () => { held = false; }, true);
      lb.addEventListener('click', e => { if (held) { held = false; e.stopImmediatePropagation(); } }, true);
    }
    lbShow();
  };
  const lbClose = () => { if (lb) { lb.remove(); lb = null; } };

  const list = () => four ? [0, 1, 2, 3] : [0];
  // Коррекция: на экране — SVG-фильтр с теми же таблицами, что и при сохранении; raw — картинка без коррекции
  const adjShow = () => {
    el('.ph-flt').innerHTML = sc.map((s, i) => { const T = adjTables(s.adj, 65).map(t => t.map(v => v.toFixed(4)).join(' ')); return `<filter id="phadj${i}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%"><feComponentTransfer>${['R', 'G', 'B'].map((c, k) => `<feFunc${c} type="table" tableValues="${T[k]}"/>`).join('')}</feComponentTransfer></filter>`; }).join('');
    list().forEach(i => { const p = view.querySelector(`.ph-cell[data-i="${i}"] .ph-pic`) || view.querySelector('.ph-pic'); if (p) p.querySelectorAll('.ph-img').forEach(x => { x.style.filter = adjOn(sc[i].adj) ? `url(#phadj${i})` : ''; }); });
  };
  const finals = () => Promise.all(list().filter(i => got[i]).map(i => adjImage(got[i], sc[i].adj)));
  const cell = i => view.querySelector(`.ph-cell[data-i="${i}"]`);
  const cap = i => `${four ? `<b>${i + 1}</b> ` : ''}<span>${VIEWS[sc[i].view].name}</span> · <span>${sc[i].hd.on ? 'HDRI: ' + (sc[i].hd.m === 'file' ? 'свой файл' : HDRIS[sc[i].hd.m].name) : sc[i].light === 'custom' ? 'Свой свет' : LIGHTS[sc[i].light].name}</span> · ${sc[i].k} К`;
  const put = (i, node) => { const b = cell(i).querySelector('.ph-pic'); b.innerHTML = ''; b.appendChild(node); placeSun(i); placeSpot(i); adjShow(); };
  const preview = i => {
    try { const c = photoPreview(v, sc[i].view, poseFor(i), four ? 640 : 1100, inShot(i)); c.className = 'ph-img ph-pre'; put(i, c); } catch (x) { console.warn(x); }
    cell(i).querySelector('.ph-cap').innerHTML = cap(i);
  };
  // ---- «солнце» своего света (п.31): точка на кадре — откуда светит; тянется мышкой/пальцем
  const placeSun = i => {
    const c = cell(i); if (!c) return;
    const sun = c.querySelector('.ph-sun'), gl = c.querySelector('.ph-glow'), img = c.querySelector('.ph-pic .ph-img');
    const on = sc[i].light === 'custom' && !sc[i].hd.on && !got[i] && !!img;
    sun.hidden = gl.hidden = !on;
    if (!on) return;
    const r = img.getBoundingClientRect(), cr = c.getBoundingClientRect(), lp = sc[i].lp;
    if (!r.width) return;
    Object.assign(gl.style, { left: (r.left - cr.left) + 'px', top: (r.top - cr.top) + 'px', width: r.width + 'px', height: r.height + 'px',
      background: `radial-gradient(circle at ${lp.x * 100}% ${lp.y * 100}%, rgba(255,236,190,${0.18 + 0.14 * lp.i}) 0, rgba(255,236,190,0) ${38 + 10 * lp.i}%)` });
    sun.style.left = (r.left - cr.left + lp.x * r.width) + 'px'; sun.style.top = (r.top - cr.top + lp.y * r.height) + 'px';
  };
  const placeSpot = i => {
    const c = cell(i); if (!c) return;
    const h = c.querySelector('.ph-spot'), img = c.querySelector('.ph-pic .ph-img'), sp = sc[i].sp;
    const on = !!(sp && sp.on) && !got[i] && !!img;
    h.hidden = !on; if (!on) return;
    const r = img.getBoundingClientRect(), cr = c.getBoundingClientRect(); if (!r.width) return;
    h.style.left = (r.left - cr.left + sp.x * r.width) + 'px'; h.style.top = (r.top - cr.top + sp.y * r.height) + 'px';
    const px = Math.max(24, Math.tan(sp.a * Math.PI / 360) * r.height * 0.5); h.style.setProperty('--spr', px.toFixed(0) + 'px');
  };
  const placeAll = () => { if (view.isConnected) list().forEach(i => { placeSun(i); placeSpot(i); }); };
  window.addEventListener('resize', placeAll);

  const sync = () => {
    const s = sc[cur];
    el('.ph-light').value = s.light; el('.ph-v').value = s.view; el('.ph-k').value = s.k; el('.ph-kv').textContent = s.k + ' К';
    el('.ph-lil').hidden = s.light !== 'custom'; el('.ph-li').value = s.lp.i; el('.ph-liv').textContent = '×' + (+s.lp.i).toFixed(1);
    el('.ph-sp').checked = s.sp.on; m.querySelectorAll('.ph-spo').forEach(x => { x.hidden = !s.sp.on; });
    el('.ph-sa').value = s.sp.a; el('.ph-sav').textContent = s.sp.a + '°'; el('.ph-sk').value = s.sp.k; el('.ph-skv').textContent = s.sp.k + ' К';
    el('.ph-si').value = s.sp.i; el('.ph-siv').textContent = '×' + (+s.sp.i).toFixed(1);
    el('.ph-hd').checked = s.hd.on; m.querySelectorAll('.ph-hdo').forEach(x => { x.hidden = !s.hd.on; });
    el('.ph-hm').value = s.hd.m; el('.ph-hi').value = s.hd.i; el('.ph-hiv').textContent = '×' + s.hd.i.toFixed(1); el('.ph-hr').value = s.hd.r; el('.ph-hrv').textContent = s.hd.r + '°';
    el('.ph-light').disabled = s.hd.on; el('.ph-lil').hidden = s.light !== 'custom' || s.hd.on;
    const sg = (v, d) => (v > 0 ? '+' : '') + (d ? v.toFixed(1) : v);
    el('.ph-ae').value = s.adj.ev; el('.ph-aev').textContent = sg(s.adj.ev, 1); el('.ph-ac').value = s.adj.c; el('.ph-acv').textContent = sg(s.adj.c); el('.ph-aw').value = s.adj.w;
    el('.ph-awv').textContent = s.adj.w ? (s.adj.w > 0 ? 'теплее ' : 'холоднее ') + Math.abs(s.adj.w) : '0';
    m.querySelectorAll('.ph-n button').forEach(b => b.classList.toggle('on', (b.dataset.n === '4') === four));
    view.querySelectorAll('.ph-cell').forEach(c => c.classList.toggle('on', four && +c.dataset.i === cur));
    el('.ph-rml').hidden = !!rooms.length; el('.ph-rm').checked = s.rm; el('.ph-bg').value = s.bg;
    m.querySelectorAll('.ph-ps button').forEach(b => { const on = PS.presetOn(s, b.dataset.pz, !!rooms.length); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    r0sync(); openSync(); wallSync();
  };
  // ---- фасады и ящики прямо в окне рендера: общая кнопка и нажатие на картинку
  const run = [];                                          // идущие открывания окна: Map(движение → { a, b, t0, dur })
  const goal = (i, x) => { const t = run[i] && run[i].get(x); return t ? t.b : ksOf(i).get(x) || 0; };
  const anyOpen = i => { const l = mvs(); return l.filter(x => goal(i, x) > 0.5).length * 2 >= l.length; };   // открыта половина и больше — кнопка закрывает
  const openSync = () => { const b = el('.ph-open'), l = mvs(), on = l.length > 0 && anyOpen(cur); b.hidden = !l.length; b.textContent = on ? 'Закрыть фасады и ящики' : 'Открыть фасады и ящики'; b.classList.toggle('on', on); };
  let mvT = 0;
  const move = (i, x, to, delay = 0) => { const a = ksOf(i).get(x) || 0; if (Math.abs(a - to) < 1e-3 && !(run[i] && run[i].has(x))) return; (run[i] = run[i] || new Map()).set(x, { a, b: to, t0: performance.now() + delay, dur: v.moverDur(x) * Math.min(1, Math.max(0.35, Math.abs(to - a))) }); };
  const step = i => { const t = performance.now(), R = run[i]; for (const [x, q] of R) { const k = Math.min(1, Math.max(0, (t - q.t0) / q.dur)); ksOf(i).set(x, q.a + (q.b - q.a) * (0.5 - 0.5 * Math.cos(Math.PI * k))); if (k >= 1) R.delete(x); } };
  const settle = () => { clearTimeout(mvT); run.forEach((R, i) => { if (R) for (const [x, q] of R) ksOf(i).set(x, q.b); }); run.length = 0; };   // сразу довести до конца
  const follow = () => {                                   // пока двери едут — обновляется картинка только своего окна
    clearTimeout(mvT);
    const tick = () => { if (!m.isConnected || sig) return; const l = list().filter(i => run[i] && run[i].size); if (!l.length) return; l.forEach(i => { step(i); preview(i); }); mvT = setTimeout(tick, l.length > 1 ? 80 : 40); };
    mvT = setTimeout(tick, 16);
  };
  el('.ph-open').onclick = () => { if (sig) return; back(); for (const [x, to, delay] of v.openPlan(!anyOpen(cur))) move(cur, x, to, delay); openSync(); follow(); };
  const openAt = (i, e) => {
    const c = cell(i), img = c.querySelector('.ph-pic .ph-img'); if (!img) return;
    const r = img.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const h = inShot(i)(() => v.shotHit(x, y, PH.photoCam(v, sc[i].view, ar(), poseFor(i)))); if (!h) return;
    if (h.mover) { move(i, h.mover, goal(i, h.mover) > 0.5 ? 0 : 1); openSync(); follow(); return; }
    const b = document.createElement('button'), cr = c.getBoundingClientRect(); b.type = 'button'; b.className = 'ph-wq'; b.textContent = `Скрыть: ${wallName(h.room)}`;   // нажали на стену
    b.onclick = ev => { ev.stopPropagation(); b.remove(); if (sig) return; hideOf(i).add(h.room); wallsDone(i); };
    c.appendChild(b); b.style.left = Math.max(4, Math.min(cr.width - b.offsetWidth - 4, e.clientX - cr.left - b.offsetWidth / 2)) + 'px'; b.style.top = Math.max(4, Math.min(cr.height - b.offsetHeight - 4, e.clientY - cr.top - b.offsetHeight - 8)) + 'px';
  };
  // ---- стены: по умолчанию видны все, прячет только пользователь
  const wallNames = new Map(), nCnt = new Map(), nSeen = new Map(), nameOf = p => String(p.name || p.label || p.mat || 'Стена').split(/\r?\n/)[0].trim().slice(0, 40) || 'Стена';
  for (const p of rooms) nCnt.set(nameOf(p), (nCnt.get(nameOf(p)) || 0) + 1);
  for (const p of rooms) { const n = nameOf(p), k = (nSeen.get(n) || 0) + 1; nSeen.set(n, k); wallNames.set(p, nCnt.get(n) > 1 ? `${n} (${k})` : n); }
  const wallName = p => wallNames.get(p) || nameOf(p);
  const wallsDone = i => { wallSync(); if (got.length || urls.length) { list().forEach(preview); reset(); } else preview(i); };
  const wallSync = () => {
    const W = el('.ph-walls'), b = el('.ph-wb'), H = hidden(cur); el('.ph-wl').hidden = b.hidden = !rooms.length; el('.ph-ws').value = sc[cur].wl; if (!rooms.length) return;
    const n = sc[cur].wl === 'none' ? 0 : H.size; b.textContent = n ? `Выбрать стены · скрыто ${n}` : 'Выбрать стены'; b.setAttribute('aria-expanded', String(!W.hidden)); b.classList.toggle('on', !W.hidden);
    if (!W.hidden) W.innerHTML = `<span class="muted">${four ? `Сцена ${cur + 1}. ` : ''}Нажмите, чтобы скрыть или показать:</span>` + rooms.map((p, k) => `<button type="button" data-w="${k}" aria-pressed="${!H.has(p)}" class="ph-wi${H.has(p) ? ' off' : ''}">${esc(wallName(p))}</button>`).join('');
  };
  el('.ph-ws').onchange = e => { if (sig) return; sc[cur].wl = e.target.value; if (e.target.value === 'all') hideOf(cur).clear(); keep(); wallsDone(cur); };
  el('.ph-wb').onclick = () => { const W = el('.ph-walls'); W.hidden = !W.hidden; wallSync(); requestAnimationFrame(placeAll); };
  el('.ph-walls').onclick = e => {
    const b = e.target.closest('[data-w]'); if (!b || sig) return; const p = rooms[+b.dataset.w], H = hideOf(cur);
    if (sc[cur].wl === 'none') { H.clear(); for (const x of rooms) H.add(x); sc[cur].wl = 'all'; keep(); }   // из «Скрыть все» — вернуть по одной
    if (H.has(p)) H.delete(p); else H.add(p); wallsDone(cur);
  };
  // ---- поверхность материалов: те же настройки, что в «Материалах», на всё изделие
  { const W = el('.ph-mt'), b = el('.ph-mb'), cnt = new Map(); let mat = '', TM = null, FN = null, wait = 0;
    for (const it of v.items) if (!it.part.buy && it.part.mat && it.cat !== 'room') cnt.set(it.part.mat, (cnt.get(it.part.mat) || 0) + 1);
    const names = [...cnt.keys()].sort((x, y) => cnt.get(y) - cnt.get(x)); mat = names[0]; b.hidden = CLIENT || !names.length || v !== viewer;
    const cur = () => FN.okFin((((texState() || {}).r || {})['m:' + mat] || {}).f);
    const draw = () => { W.innerHTML = `<label class="ph-ml"><span>Материал</span><select>${names.map(n => `<option ${n === mat ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label><div class="fin">${FN.finHtml(cur(), v.finNow(mat))}</div>`; };
    const set = (f, done) => {
      if (sig || v !== viewer) return; const s = texState() || {}, S = { t: { ...(s.t || {}) }, r: JSON.parse(JSON.stringify(s.r || {})) }, k = 'm:' + mat, r = S.r[k] || (S.r[k] = {});
      if (f) r.f = f; else delete r.f; if (!Object.keys(r).length) delete S.r[k];
      texChanged(S, TM);
      if (!wait) wait = requestAnimationFrame(() => { wait = 0; v.applyMats(texState()); list().forEach(preview); if (urls.length || got.length) reset(); });
      if (done) draw();
    };
    b.onclick = async () => {
      if (W.hidden) { try { [TM, FN] = await Promise.all([import('./textures.js'), import('./finish.js')]); } catch { toast('Не загрузилось — проверьте интернет', 3000); return; }
        if (!W.dataset.ok) { W.dataset.ok = 1; FN.finBind(W, () => cur() || v.finNow(mat), set); W.addEventListener('change', e => { if (e.target.tagName === 'SELECT') { mat = e.target.value; draw(); } }); }
        if (TEX) TEX.close(); draw(); }
      W.hidden = !W.hidden; b.classList.toggle('on', !W.hidden); b.setAttribute('aria-expanded', String(!W.hidden)); requestAnimationFrame(placeAll);
    };
  }
  // ---- «исходник»: пока держат палец или правую кнопку — картинка без обработки и коррекции
  const rawShow = (i, on) => {
    const c = cell(i), im = c && c.querySelector('.ph-pic .ph-img'); if (!im) return;
    if (on) { im.style.filter = ''; if (raw[i] && got[i] && im.tagName === 'IMG') im.src = raw[i]; if (!c.querySelector('.ph-raw')) c.insertAdjacentHTML('beforeend', '<span class="ph-raw">Исходник</span>'); }
    else { if (got[i] && im.tagName === 'IMG' && im.src !== got[i]) im.src = got[i]; c.querySelectorAll('.ph-raw').forEach(x => x.remove()); adjShow(); }
  };
  const hint = () => (four ? 'Нажмите на сцену, чтобы настроить её. ' : '') + (matchMedia('(pointer: coarse)').matches ? 'Один палец — вращение, два — масштаб, поворот и сдвиг · нажмите на фасад или ящик — откроется' + (rooms.length ? ', на стену — можно скрыть' : '') : 'Вид крутите мышкой или пальцем, колёсико или ± — приближение, правая кнопка мыши, Shift или стрелки — сдвиг · нажмите на фасад или ящик — откроется' + (rooms.length ? ', на стену — можно скрыть' : ''))
    + (list().some(i => sc[i].light === 'custom' && !sc[i].hd.on) ? ', «солнце» — откуда свет' : '');
  const reset = () => { urls = []; got = []; raw.length = nrms.length = posts.length = 0; view.classList.remove('res'); st.textContent = hint(); bar.style.width = '0%'; show('.ph-go', '.ph-clip'); placeAll(); };
  const build = () => {
    if (!four) cur = 0;
    view.classList.toggle('four', four);
    view.innerHTML = list().map(i => `<div class="ph-cell" data-i="${i}"><div class="ph-pic"></div><div class="ph-glow" hidden></div><div class="ph-sun" hidden title="Источник света — перетащите"></div><div class="ph-spot" hidden title="Спот — перетащите туда, куда он светит"></div>
      <span class="ph-zm"><button data-z="0.85" title="Приблизить">+</button><button data-z="1.18" title="Отдалить">−</button><button data-p="-1,0" title="Сдвинуть влево">←</button><button data-p="1,0" title="Сдвинуть вправо">→</button><button data-p="0,1" title="Сдвинуть вверх">↑</button><button data-p="0,-1" title="Сдвинуть вниз">↓</button></span><div class="ph-cap"></div></div>`).join('');
    view.querySelectorAll('.ph-cell').forEach(setupCell);
    list().forEach(preview); sync(); reset();
  };
  const changed = redraw => { keep(); if (urls.length || got.length) { list().forEach(preview); reset(); } else if (redraw) preview(cur); else { cell(cur).querySelector('.ph-cap').innerHTML = cap(cur); placeSun(cur); } sync(); st.textContent = hint(); };

  // ---- свой вид в каждом окне (п.30): тянуть — вращение вокруг изделия, колёсико/± — приближение
  const ar = () => { const s = v.renderer.domElement; return s.width / s.height || 1.6; };
  let raf = 0, pend = null;
  const orbit = (i, dYaw, dPitch, zoom, pan) => {
    poses[i] = inShot(i)(() => orbitPose(v, sc[i].view, poseFor(i), ar(), dYaw, dPitch, zoom, pan));
    if (sc[i].view !== 'cur' || sc[i].pz) { sc[i].view = 'cur'; sc[i].pz = ''; keep(); if (i === cur) sync(); }
    pend = i;
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (pend != null) preview(pend); pend = null; });
  };
  const stale = () => { if (urls.length || got.length) changed(); };   // свет изменили после расчёта — готовая картинка уже не та
  const back = () => { if (urls.length || got.length) { list().forEach(preview); reset(); } };
  function setupCell(c) {
    const i = +c.dataset.i, pic = c.querySelector('.ph-pic'), sun = c.querySelector('.ph-sun');
    let drag = null, moved = false, two = null;
    let was = false;
    const peek = PH.holdPeek(pic, on => { if (on) { if (sig) return false; was = true; if (!peek.mouse) { drag = null; two = null; } } rawShow(i, on); }, () => !got[i]);
    const fing = new Map();                                  // пальцы на экране: один — вращение, два — масштаб, поворот и сдвиг · нажмите на фасад или ящик — откроется
    const pair = () => { const [a, b] = [...fing.values()]; return { d: Math.hypot(b.x - a.x, b.y - a.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    c.addEventListener('pointerdown', e => { if (!e.target.closest('.ph-wq')) view.querySelectorAll('.ph-wq').forEach(x => x.remove()); }, true);
    pic.addEventListener('pointerdown', e => {
      if (sig) return;
      if (four && cur !== i) { cur = i; sync(); }
      if (!fing.size) { moved = false; was = false; }
      if (got[i]) return;                                   // готовая картинка — по клику откроется на весь экран
      // левая кнопка — вращение; правая, средняя или Shift — сдвиг вида в любую сторону
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId, pan: e.button > 0 || e.shiftKey }; pic.setPointerCapture(e.pointerId); pic.classList.add('grab');
      if (e.pointerType !== 'mouse') { fing.set(e.pointerId, { x: e.clientX, y: e.clientY }); two = fing.size === 2 ? pair() : null; if (two) moved = true; }
    });
    pic.addEventListener('pointermove', e => {
      if (fing.has(e.pointerId)) {
        fing.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (fing.size > 1) {
          if (!two || fing.size !== 2) return;
          const n = pair(), h = pic.getBoundingClientRect().height || 300; let t = n.a - two.a; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI;
          orbit(i, -t, 0, Math.min(1.5, Math.max(0.67, two.d / n.d)), [(n.x - two.x) / h, (n.y - two.y) / h]); two = n; return;
        }
      }
      if (!drag || e.pointerId !== drag.id || (peek.on && !peek.mouse)) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true; drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan || e.shiftKey) { const h = pic.getBoundingClientRect().height || 300; orbit(i, 0, 0, 1, [dx / h, dy / h]); }
      else orbit(i, dx * 0.009, dy * 0.009, 1);
    });
    pic.addEventListener('contextmenu', e => e.preventDefault());
    // убрали один палец из двух — второй продолжает вращать с того места, где он сейчас
    const up = e => { fing.delete(e.pointerId); two = null; const f = [...fing][0]; drag = f ? { ...f[1], id: f[0], pan: false } : null; if (!f) pic.classList.remove('grab'); };
    pic.addEventListener('pointerup', up); pic.addEventListener('pointercancel', up);
    pic.addEventListener('click', e => { if (moved || was || sig) return; if (got[i]) lbOpen(i); else openAt(i, e); });
    pic.addEventListener('wheel', e => { if (sig || got[i]) return; e.preventDefault(); orbit(i, 0, 0, e.deltaY > 0 ? 1.1 : 0.91); }, { passive: false });
    c.querySelectorAll('.ph-zm button').forEach(b => b.onclick = e => { e.stopPropagation(); if (sig) return; back();
      if (b.dataset.p) { const [x, y] = b.dataset.p.split(',').map(Number); orbit(i, 0, 0, 1, [x * 0.08, y * 0.08]); } else orbit(i, 0, 0, +b.dataset.z); });
    c.addEventListener('click', () => { if (four && !sig && cur !== i) { cur = i; sync(); } });
    // солнце
    let sd = null;
    sun.addEventListener('pointerdown', e => { if (sig) return; e.stopPropagation(); sd = e.pointerId; sun.setPointerCapture(e.pointerId); if (four && cur !== i) { cur = i; sync(); } });
    sun.addEventListener('pointermove', e => {
      if (sd !== e.pointerId) return;
      const img = c.querySelector('.ph-pic .ph-img'); if (!img) return;
      const r = img.getBoundingClientRect();
      sc[i].lp.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); sc[i].lp.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      placeSun(i);
    });
    const sUp = () => { if (sd == null) return; sd = null; keep(); };
    sun.addEventListener('pointerup', sUp); sun.addEventListener('pointercancel', sUp);
    // спот
    const spH = c.querySelector('.ph-spot'); let pd = null;
    spH.addEventListener('pointerdown', e => { if (sig) return; e.stopPropagation(); pd = e.pointerId; spH.setPointerCapture(e.pointerId); if (four && cur !== i) { cur = i; sync(); } });
    spH.addEventListener('pointermove', e => {
      if (pd !== e.pointerId) return;
      const img = c.querySelector('.ph-pic .ph-img'); if (!img) return;
      const r = img.getBoundingClientRect();
      sc[i].sp.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); sc[i].sp.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      placeSpot(i);
    });
    const pUp = () => { if (pd == null) return; pd = null; keep(); };
    spH.addEventListener('pointerup', pUp); spH.addEventListener('pointercancel', pUp);
  }

  m.querySelectorAll('.ph-n button').forEach(b => b.onclick = () => { if (sig) return; four = b.dataset.n === '4'; keep(); build(); });
  // пресет: свет, фон, ракурс с объективом, стены и коррекция — для выбранной сцены; двери и ящики не трогает
  m.querySelectorAll('.ph-ps button').forEach(b => b.onclick = () => {
    if (sig) return; const s = sc[cur], k = b.dataset.pz, P = PS.presetSet(v, k, !!rooms.length);
    Object.assign(s, P, { hd: okHd(P.hd), adj: okAdj(P.adj), sp: { ...s.sp, on: false }, pz: k }); hideOf(cur).clear();
    poses[cur] = PS.presetPose(v, k, ar()); changed(true); adjShow(); placeAll();
  });
  el('.ph-rm').onchange = e => { sc[cur].rm = e.target.checked; changed(true); };
  el('.ph-bg').onchange = e => { sc[cur].bg = e.target.value; changed(true); };
  el('.ph-light').onchange = e => { sc[cur].light = e.target.value; changed(); };
  el('.ph-li').oninput = e => { sc[cur].lp.i = +e.target.value; el('.ph-liv').textContent = '×' + (+e.target.value).toFixed(1); keep(); stale(); placeSun(cur); };
  el('.ph-k').oninput = e => { sc[cur].k = +e.target.value; changed(); };
  el('.ph-sp').onchange = e => { sc[cur].sp.on = e.target.checked; changed(); sync(); placeAll(); };
  el('.ph-sa').oninput = e => { sc[cur].sp.a = +e.target.value; el('.ph-sav').textContent = e.target.value + '°'; keep(); stale(); placeAll(); };
  el('.ph-sk').oninput = e => { sc[cur].sp.k = +e.target.value; el('.ph-skv').textContent = e.target.value + ' К'; keep(); stale(); };
  el('.ph-si').oninput = e => { sc[cur].sp.i = +e.target.value; el('.ph-siv').textContent = '×' + (+e.target.value).toFixed(1); keep(); stale(); };
  el('.ph-hd').onchange = e => { sc[cur].hd.on = e.target.checked; changed(); sync(); placeAll(); };
  el('.ph-hm').onchange = e => { if (e.target.value === 'file') { el('.ph-hf').value = ''; el('.ph-hf').click(); if (!PH.hdrReady()) { e.target.value = sc[cur].hd.m; return; } } sc[cur].hd.m = e.target.value; changed(); };
  el('.ph-hf').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const i = cur;
    try { await PH.loadHdr(f); sc[i].hd.m = 'file'; changed(); sync(); toast('✓ Карта «' + esc(f.name) + '» загружена', 2600); } catch (x) { toast('Файл не открылся: ' + (x.message || x), 4000); }
  };
  el('.ph-hi').oninput = e => { sc[cur].hd.i = +e.target.value; el('.ph-hiv').textContent = '×' + (+e.target.value).toFixed(1); keep(); stale(); };
  el('.ph-hr').oninput = e => { sc[cur].hd.r = +e.target.value; el('.ph-hrv').textContent = e.target.value + '°'; keep(); stale(); };
  for (const [c, k] of [['.ph-ae', 'ev'], ['.ph-ac', 'c'], ['.ph-aw', 'w']]) el(c).oninput = e => { sc[cur].adj[k] = +e.target.value; keep(); sync(); adjShow(); };
  el('.ph-a0').onclick = () => { sc[cur].adj = okAdj(); keep(); sync(); adjShow(); };
  el('.ph-v').onchange = e => { sc[cur].view = e.target.value; sc[cur].pz = ''; changed(true); };
  el('.ph-take').onclick = () => { poses[cur] = poseOf(v); if (run[cur]) run[cur].clear(); own.ks[cur] = doorsNow(); sc[cur].view = 'cur'; sc[cur].pz = ''; changed(true); };

  const base = ((model && model.name) || 'model').replace(/[^\wа-яёА-ЯЁ .-]+/gi, '_') + ' — рендер';
  const down = (href, name) => { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  const load = async u => { const im = new Image(); im.src = u; await im.decode(); return im; };
  const blobUrl = (c, ext) => new Promise((ok, no) => c.toBlob(b => b ? ok(URL.createObjectURL(b)) : no(new Error('картинка слишком большая')), ext === 'jpg' ? 'image/jpeg' : 'image/png', 0.93));
  // Общая картинка: одна сцена как есть, четыре — сеткой 2×2 (не шире 3840).
  const save = async ext => {
    try {
      const ims = await Promise.all((await finals()).map(load)), n = ims.length > 1 ? 2 : 1, gap = n > 1 ? 12 : 0;
      const w = n > 1 ? Math.min(ims[0].width, (3840 - gap) / 2) : ims[0].width, h = Math.round(w * ims[0].height / ims[0].width);
      const c = document.createElement('canvas'); c.width = w * n + gap; c.height = h * n + gap;
      const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
      ims.forEach((im, i) => g.drawImage(im, (i % 2) * (w + gap), (i >> 1) * (h + gap), w, h));
      const u = await blobUrl(c, ext); down(u, base + '.' + ext); setTimeout(() => URL.revokeObjectURL(u), 60000);
      toast('✓ Рендер сохранён', 2400);
    } catch (x) { toast('Не сохранилось: ' + (x.message || x), 4000); }
  };
  el('.ph-png').onclick = () => save('png');
  el('.ph-jpg').onclick = () => save('jpg');
  el('.ph-one').onclick = async () => { const U = await finals(); for (let i = 0; i < U.length; i++) { down(U[i], `${base} ${i + 1}.png`); await new Promise(r => setTimeout(r, 350)); } toast('✓ Рендер сохранён', 2400); };
  el('.ph-stop').onclick = () => { if (sig && sig.one) { sig.one.stop = sig.stop = true; st.textContent = 'Заканчиваю…'; } };
  const start = async () => {
    settle(); view.querySelectorAll('.ph-wq').forEach(x => x.remove());
    const o = PHOTO_Q[q], ids = list(), all = sig = { }; urls = []; got = [];
    Object.defineProperty(all, 'cancel', { get: () => all._c, set: x => { all._c = x; if (all.one) all.one.cancel = x; } });
    m.classList.add('busy'); show('.ph-stop'); bar.style.width = '0%'; placeAll();
    const t0 = performance.now(), out = []; let tS = 0, n0 = 0;
    try {
      for (const [j, i] of ids.entries()) {
        const pre = four ? `Сцена ${j + 1} из 4 · ` : '', one = all.one = {};
        all.stop = false; tS = 0;
        st.textContent = pre + 'Подготовка сцены…';
        // до первого прохода видеокарта собирает программу расчёта: на слабой — минуты; говорим, что всё идёт
        const tP = performance.now(), wT = setInterval(() => { const w = Math.round((performance.now() - tP) / 1000); if (tS || !sig || all.cancel) return clearInterval(wT); if (w > 5) st.textContent = `${pre}Подготовка: ${w} с. Первый рендер видеокарта готовит до 3 минут, дальше быстрее`; }, 1000);
        if (four) view.querySelectorAll('.ph-cell').forEach(c => c.classList.toggle('now', +c.dataset.i === i));
        const s = sc[i];
        try { nrms[i] = photoNormals(v, s.view, poseFor(i), 1600, inShot(i)); } catch (x) { console.warn('normals', x); }
        let res; try { res = await photoRender(v, { maxW: o.w, samples: o.s, signal: one, bg: s.bg || LS.get('bqr-bg3d') || '#ffffff', light: s.light, lp: s.lp, spot: s.sp, hdri: s.hd, kelvin: s.k, view: s.view, pose: poseFor(i), within: inShot(i), denoise: dn,
          onCanvas: cv => { cv.className = 'ph-img'; put(i, cv); },
          onProgress: (k, n, _pt, phase) => {
            bar.style.width = ((j + k) / ids.length * 100).toFixed(1) + '%';
            if (phase === 'denoise') { st.textContent = pre + (dn ? 'Убираю шум…' : 'Заканчиваю…'); return; }
            if (!n) return;
            if (!tS) { tS = performance.now(); n0 = n; }
            if (one.stop) return;
            if (n - n0 < 2) { st.textContent = `${pre}Проход ${n} из ${o.s}`; return; }
            const left = (performance.now() - tS) / (n - n0) * (o.s - n + o.s * (ids.length - 1 - j)) / 1000;
            st.textContent = `${pre}Проход ${n} из ${o.s} · осталось ≈ ${left > 90 ? Math.ceil(left / 60) + ' мин' : Math.max(1, Math.ceil(left)) + ' с'}`;
          } }); } finally { clearInterval(wT); }
        if (!res || all.cancel) return;
        out.push(res); got[i] = raw[i] = res;
        const im = new Image(); im.src = res; im.className = 'ph-img'; im.alt = 'Рендер'; put(i, im);
      }
      urls = out;
      view.classList.add('res');
      bar.style.width = '100%';
      st.textContent = `Готово за ${Math.round((performance.now() - t0) / 1000)} с · нажмите на картинку — во весь экран, держите палец или правую кнопку мыши — исходник`;
      show('.ph-post', '.ph-png', '.ph-jpg', '.ph-again', '.ph-asm', '.ph-clip', ...(four ? ['.ph-one'] : []));
      if (m.classList.contains('mini')) toast('✓ Рендер готов — нажмите «Рендер» внизу экрана', 4000);
    } catch (x) {
      if (all.cancel) return;
      list().forEach(preview); reset();
      st.textContent = 'Рендер не получился: ' + (x.message || x) + '. Попробуйте «Черновик» или другой браузер.';
    } finally { sig = null; m.classList.remove('busy'); view.querySelectorAll('.now').forEach(c => c.classList.remove('now')); }
  };
  el('.ph-go').onclick = start;
  el('.ph-clip').onclick = async e => {                     // «3D клип»: видео с тем же светом и ракурсом
    if (sig) return; const b = e.currentTarget; b.disabled = true;
    try {
      settle(); const s = sc[cur], A = await import('./clip.js');
      await A.openClip(v, { view: s.view, pose: poseFor(cur), light: s.light, lp: s.lp, kelvin: s.k, hdri: s.hd, adj: s.adj, ks: ksOf(cur), hide: hidden(cur) }, { toast, esc, name: (model && model.name) || 'KONTUR' });
    } catch (x) { console.warn('clip', x); toast('3D клип не открылся: ' + (x.message || x), 5000); } finally { b.disabled = false; }
  };
  el('.ph-asm').onclick = async () => {
    const src = got[cur] || urls[0]; if (!src) return;
    try { await putRender(await adjImage(src, sc[got[cur] ? cur : 0].adj)); if (current === 'assembly' || current === 'draw') showTab(current); } catch (e) { toast('Не сохранилось: ' + (e.message || e), 4000); }
  };
  el('.ph-post').onclick = async () => {
    const i = got[cur] ? cur : list().find(k => got[k]); if (i == null || sig) return;
    try {
      const { openPost } = await import('./post.js');
      await openPost(m, { url: raw[i], nrm: nrms[i], saved: posts[i], filter: adjOn(sc[i].adj) ? `url(#phadj${i})` : '',
        onApply: (u, p) => { posts[i] = p; const j = urls.indexOf(got[i]); if (j >= 0) urls[j] = u; got[i] = u; const im = new Image(); im.src = u; im.className = 'ph-img'; im.alt = 'Рендер'; put(i, im); } });
    } catch (x) { toast('Обработка не открылась: ' + (x.message || x), 4000); }
  };
  el('.ph-again').onclick = () => { list().forEach(preview); reset(); };
  build();
}

// ------------------------------------------------------------ Кнопки мессенджеров (WhatsApp / Telegram / MAX)
(function () {
  const WA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M.057 24l1.687-6.163a11.867 11.867 0 01-1.587-5.945C.16 5.335 5.495 0 12.05 0a11.817 11.817 0 018.413 3.488 11.824 11.824 0 013.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 01-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.82 9.82 0 001.588 5.335l-.999 3.648 3.911-1.026zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/></svg>';
  const TG_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"/></svg>';
  const MAX_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 11.3c0 3.9-3.7 7-8.3 7-.9 0-1.8-.1-2.6-.4L4.5 19.5l1.4-3.6C4.1 14.6 3.2 13 3.2 11.3c0-3.9 3.7-7 8.3-7s9 3.1 9 7z"/><path d="M8.6 11c.8 1.6 1.9 2.5 3.1 2.5s2.3-.9 3.1-2.5"/></svg>';
  const SERVICES = [
    { id: 'wabtn',  name: 'WhatsApp', url: 'https://chat.whatsapp.com/EXs393T14q5G5SvevxKSBh',                        color: '#25d366', shadow: '37,211,102',  icon: WA_ICON,  label: 'Открыть в WhatsApp' },
    { id: 'tgbtn',  name: 'Telegram', url: 'https://t.me/+Eac8U5VH5fwyODQy',                                          color: '#229ED9', shadow: '34,158,217', icon: TG_ICON,  label: 'Открыть в Telegram' },
    { id: 'maxbtn', name: 'MAX',      url: 'https://max.ru/join/NXKFJQioFOgr9Ckryu4g85xihxxUUkNj-lmu1O57MzE',          color: '#2A7CFF', shadow: '42,124,255', icon: MAX_ICON, label: 'Открыть в MAX' },
  ];
  function openDlg(s) {
    dialog(
    `<div class="wa-dlg">
       <div class="wa-ico" style="background:${s.color}">${s.icon}</div>
       <h2>Группа KONTUR в ${s.name}</h2>
       <div class="wa-qr">${qrSvg(s.url)}</div>
       <p>Отсканируйте QR-код камерой телефона или нажмите кнопку ниже, чтобы вступить в группу.</p>
       <a class="wa-join" style="background:${s.color};box-shadow:0 4px 14px rgba(${s.shadow},.4)" href="${s.url}" target="_blank" rel="noopener">${s.icon}<span>${s.label}</span></a>
     </div>`
    );
  }
  function place() {
    const actions = document.querySelector('header.top .actions');
    if (!actions) { setTimeout(place, 120); return; }
    if (document.getElementById('wabtn')) return;
    const bell = document.getElementById('menuBtn');
    SERVICES.forEach(s => {
      const btn = document.createElement('button');
      btn.id = s.id;
      btn.type = 'button';
      btn.className = 'noprint';
      btn.style.background = s.color;
      btn.setAttribute('aria-label', 'Группа KONTUR в ' + s.name);
      btn.title = 'Группа KONTUR в ' + s.name;
      btn.innerHTML = s.icon;
      actions.insertBefore(btn, bell || null);
      btn.onclick = () => openDlg(s);
    });
  }
  place();
})();
