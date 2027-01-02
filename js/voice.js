// Голосовое управление: кнопка «Микрофон» → одна фраза → действие. Распознаёт сам браузер (Chrome, Edge, Safari)
// или телефон (мост KonturAndroid.listen в приложении 1.0.2+). Huawei без службы речи Google — строка команды: в неё диктуют микрофоном клавиатуры. Удалять и отправлять голосом намеренно нельзя.
// Вызов словом «KONTUR» (bqr-voice-wake, у каждого устройства свой): микрофон слушает постоянно, услышал имя — кнопка мигает и ждёт команду (HOT мс).
// На весь сайт: страницы PAGES, кнопки меню MENU, любая видимая кнопка по её надписи (press), прокрутка, поля калькуляторов (field).
import * as OWN from './voicecmd.js';
import * as Q from './voiceseq.js';
import { vset, openSettings, speak, talking, root as setRoot } from './voiceset.js';
const $ = s => document.querySelector(s);
const KA = () => window.KonturAndroid;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3M9 21h6"/></svg>';
const inApp = /KONTURApp/.test(navigator.userAgent), native = () => !!(KA() && KA().canListen);
// Huawei: по User-Agent (Build/HUAWEI…) или по марке от приложения 1.0.4+. Только там голос заменяет строка команды
const huawei = () => { if (/huawei/i.test(navigator.userAgent)) return true; try { return /huawei/i.test(KA().brand()); } catch { return false; } };
export const canVoice = () => inApp || (!!SR && isSecureContext);

export const norm = t => ' ' + String(t || '').toLowerCase().replace(/ё/g, 'е').replace(/три\s*(дэ|де|д)(?![а-я])|3\s*(д|d)(?![а-яa-z])/g, '3d').replace(/[^а-яa-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
// «кухню» → «кухн»: поиск на сайте идёт по части слова, а в речи слово стоит в другом падеже
export const stem = w => w.length > 4 ? w.replace(/(ами|ями|ого|ему|ому|ыми|ими|ую|юю|ая|яя|ой|ей|ою|ые|ие|ых|их|ым|им|ом|ем|ам|ям|ах|ях|а|я|у|ю|ы|и|е|о|ь)$/, '') : w.replace(/[аяуюыиеоь]$/, '');
const OFF = /( )(скро|скры|убер|убра|выключ|спря|отключ|закр|сними|не показ)/, CLOSE = / (закр|задвин)/;
const TABS = [['cut', /раскро|карт[аыу] кроя/, 'Раскрой'], ['spec', /спецификац/, 'Спецификация'], ['detail', /деталировк|чертеж\S* детал/, 'Деталировка'], ['parts', /(список|все|открой|покажи|раздел|вкладк[ауи]) детал[еи]/, 'Детали'],
  ['check', /чек.?лист/, 'Чек-лист'], ['labels', /бирк/, 'Бирки'], ['glass', /стекл/, 'Бланк стекла'], ['mirror', /зеркал/, 'Бланк зеркал'], ['smeta', /смет/, 'Смета'],
  ['draw', /^(?!.*сборочн).*чертеж/, 'Чертёж'], ['paint', /маляр|покраск/, 'Бланк малярки'], ['veneer', /шпон/, 'ТЗ на шпонирование'], ['print', / печат|распечат/, 'Печать'],
  ['assembly', /сборк|сборочн/, 'Сборка'], ['3d', / 3d |модель $|на модель/, '3D']];
const VIEWS = [['top', /сверху/, 'Вид сверху'], ['left', /слева/, 'Вид слева'], ['side', /справа/, 'Вид справа'], ['front', /спереди|фронт/, 'Вид спереди'], ['back', /сзади/, 'Вид сзади'], ['bottom', /снизу/, 'Вид снизу']];
const MODES = [['xray', /рентген/, 'Рентген'], ['wire', /каркас/, 'Каркас'], ['half', /полупрозрач|прозрачн/, 'Полупрозрачно'], ['edges', /ребра/, 'Рёбра'], ['color', /текстур|в цвете|обычн/, 'Текстуры']];
const SWITCH = [['#bDims', / размер/, 'Размеры'], ['#bHoles', /отверсти/, 'Отверстия'], ['#bFurn', /фурнитур/, 'Фурнитура'], ['#bPos', /позици/, 'Номера позиций'], ['#bShadow', / тен[иью]/, 'Тени'], ['#bGrid', / сетк/, 'Сетка'],
  ['#bPodium', /подиум/, 'Подиум'], ['#bLed', /подсветк/, 'Подсветка'], ['#bRuler', /линейк/, 'Линейка']];
const PRESS = [['#bAR', /в комнат|в квартир|дополненн|примерь|примерк|примерить/, 'Примерить в комнате'], ['#bBuild', /3d[ -]сборк|сборк[аиу] по шаг|пошагов/, '3D-сборка'], ['#bRender', /рендер/, 'Рендер'], ['#bStudio', /студи/, 'Студия'], ['#bSec', /сечени/, 'Сечение'], ['#bCheck', /анализ/, 'Анализ модели'], ['#bTour', /экскурси|прогулк/, 'Экскурсия'], ['#bObj', /объект|дерево/, 'Объекты'], ['#bShot', /скриншот|снимок экрана/, 'Скриншот']];

// Страницы сайта: работают с любого места. «Раскрой» у открытой модели — вкладка, поэтому здесь его нет (см. case 'tab')
const PAGES = [['kromka.html', /(калькулятор|расчет|остат\S*) кромк|кромк\S* (калькулятор|в бухте)|бухт/, 'Калькулятор кромки'], ['./?ldsp=1', /лдсп|л д с п/, 'Калькулятор ЛДСП'], ['./?vitrina=1', /витрин/, 'Калькулятор витрины'],
  ['./?hinge=1', /петл|петел/, 'Количество петель'], ['./?runners=1', /направляющ/, 'Скрытые направляющие'], ['./?room=1', /замер/, 'Замеры помещения'], ['./?pdf=1', /(объедин|соедин|склей)\S* (pdf|пдф|п д ф)|(pdf|пдф)/, 'Объединить PDF'],
  ['./?cut=1', /раскро\S* (листов|материал|списк|по списку)|список раскро/, 'Раскрой листового материала'], ['./?programs=1', /программ/, 'Скачать программы'], ['./?scripts=1', /скрипт/, 'Заказать скрипт'],
  ['prosmotr-bazis.html', /просмотр\S* базис/, 'Просмотр моделей Базиса']];
const MENU = [['#bellBtn', /уведомлен/, 'Уведомления'], ['#supBtn', /поддержк/, 'Поддержка'], ['#styleBtn', /оформлен/, 'Оформление'], ['#accBtn', /профил|аккаунт|личн\S* кабинет/, 'Аккаунт'], ['#helpBtn', / справк/, 'Справка'], ['#menuBtn', / меню/, 'Меню']];
// Эти кнопки голосом не нажимаются никогда
export const DENY = /удал|стере|стира|очист|сброс|отправ|опублик|оплат|купи|покуп|заказать|оформить|поделит|выйти|выход|заверш|заблок|разблок|приостан|связат|исправит|скачать|принять|соглас|разреш|сохранить|войти|зарегистр|создать аккаунт|delete|remove|send|✕|🗑/i;
const WAKE = /(?:^| )(?:контур[а-я]{0,2}|кантур[а-я]?|кондур|контора|контору|кон тур|kontur|contour|kantur|contur)(?= |$)/g;
// Текст после имени: null — имени не было, '' — только имя
export function wakeTail(text) { const t = norm(text); let m, at = -1; WAKE.lastIndex = 0; while ((m = WAKE.exec(t))) at = m.index + m[0].length; return at < 0 ? null : t.slice(at).trim(); }

// Фраза → { do, arg, say }. Без обращения к странице, чтобы проверять отдельно.
export function parse(text) {
  let t = norm(text).replace(/^ (пожалуйста|слушай|так|ну|а) /, ' '); if (!/^ (найди|найти|поищи|ищи|поиск) /.test(t)) t = OWN.digits(t);   // «шестьсот» → 600
  const off = OFF.test(t), cmd = (d, arg, say) => ({ do: d, arg, say });
  if (!t.trim()) return null;
  if (/ (удали|сотри|отправ|поделись|поделить|оплат|купи)/.test(t)) return cmd('no', null, 'Удалять, отправлять и покупать голосом нельзя — сделайте это кнопкой');
  if (/ (не слушай|перестань слушать|выключи\S* (микрофон|вызов|прослуш))/.test(t)) return cmd('wake', false, 'Вызов по слову «KONTUR» выключен');
  if (/ (включи\S* вызов|слушай (меня|всегда|постоянно))/.test(t)) return cmd('wake', true, 'Вызов по слову «KONTUR» включён');
  if (/^ (стоп|отмена|отбой|хватит|ничего) $/.test(t)) return cmd('cancel', null, 'Отменено');
  if (/ (помощь|команды|что ты умеешь|что сказать|подсказк)/.test(t)) return cmd('help');
  let m = /(?: )(?:найди|найти|поищи|ищи|поиск) (?:мне )?(?:(деталь|детали|модель|модели|изделие|работу|проект) )?(.+)/.exec(t);
  if (m) return cmd('find', { where: !m[1] ? '' : /^детал/.test(m[1]) ? 'part' : 'work', q: m[2].trim().split(' ').map(stem).filter(Boolean).join(' '), raw: m[2].trim() });
  { const p = /^ (?:нажми|нажать|кликни|выбери|нажмите) (?:на )?(?:кнопку )?(.+?) $/.exec(t); if (p) return cmd('press1', p[1], 'Нажимаю: ' + p[1]); }
  { const p = /^ (?:введи |поставь |укажи |впиши |напиши )?(?:в )?(?:поле )?([а-яa-z][а-яa-z -]*?) (?:равно |на )?(\d+(?: ?\d{3})*)(?: (?:и|точка|запятая|целых) (\d+))?(?: (?:мм|миллиметр\S*|м|метр\S*|штук\S*|процент\S*|тенге|рубл\S*|градус\S*))? $/.exec(t);
    if (p && !/лист|страниц|блок|этап/.test(p[1]) && !/^(найди|открой|покажи|вид)/.test(p[1])) return cmd('field', { name: p[1], val: p[2].replace(/ /g, '') + (p[3] ? '.' + p[3] : ''), raw: t.trim() }, p[1] + ': ' + p[2].replace(/ /g, '') + (p[3] ? ',' + p[3] : '')); }
  if (/^ (листай|полистай|перелистни|переверни)\S*( лист| страниц\S*| дальше| вперед)? $/.test(t)) return cmd('sheet', '+', 'Следующий лист');
  if (/^ (листай|перелистни|переверни)\S* (назад|обратно)|^ (лист|страниц\S*) назад $|^ предыдущ\S* $/.test(t)) return cmd('sheet', '-', 'Предыдущий лист');
  if (/ последн\S* (лист|страниц)/.test(t)) return cmd('sheet', 'end', 'Последний лист');
  m = / (перв|втор|трет|четверт|пят|шест|седьм|восьм|девят|десят)[а-я]{1,3} (лист|страниц)/.exec(t); if (m) { const n = ['перв', 'втор', 'трет', 'четверт', 'пят', 'шест', 'седьм', 'восьм', 'девят', 'десят'].indexOf(m[1]) + 1; return cmd('sheet', n, 'Лист ' + n); }
  if (/(настро\S* (голос|микрофон)|голосов\S* (управлен|настро))/.test(t)) return cmd('vset', null, 'Настройки голоса');
  m = /(?:лист|страниц[ауы])(?: номер)? (\d+)/.exec(t); if (m) return cmd('sheet', +m[1], 'Лист ' + m[1]);
  if (/(следующ|дальше|вперед)\S*( лист| страниц|$| $)/.test(t)) return cmd('sheet', '+', 'Следующий лист');
  if (/(предыдущ|прошл)\S* (лист|страниц)/.test(t)) return cmd('sheet', '-', 'Предыдущий лист');
  if (/(в (самый )?(низ|конец)|самый низ)/.test(t)) return cmd('scroll', 'end', 'В конец');
  if (/(в (самый |самое )?(верх|начало)|самый верх|наверх)/.test(t)) return cmd('scroll', 'top', 'В начало');
  if (/ (вниз|ниже|листай|прокрути) /.test(t) && !/вверх|выше/.test(t)) return cmd('scroll', 'down', 'Вниз');
  if (/ (вверх|выше) /.test(t)) return cmd('scroll', 'up', 'Вверх');
  if (/^ (закрой|закрыть)( окно| это| все| меню| панель)? $/.test(t)) return cmd('close', null, 'Закрываю');
  if (/ (обнови|перезагрузи)( страниц\S*| сайт| все)? $/.test(t)) return cmd('reload', null, 'Обновляю страницу');
  if (/казахск/.test(t)) return cmd('lang', 'kk', 'Қазақ тілі');
  if (/английск/.test(t)) return cmd('lang', 'en', 'English');
  if (/русск/.test(t)) return cmd('lang', 'ru', 'Русский язык');
  if (/снежинк|новогодн/.test(t)) return cmd('sw', ['.nybtn', !off, 1], off ? 'Снежинки выключены' : 'Снежинки включены');
  m = /^ (?:открой|покажи|запусти) (перв|втор|трет|четверт|пят|последн)\S* (?:модель|работу|проект|изделие)/.exec(t); if (m) return cmd('open1', { n: { перв: 0, втор: 1, трет: 2, четверт: 3, пят: 4, последн: 0 }[m[1]] }, 'Открываю модель');
  m = /^ (?:открой|покажи|запусти) (?:модель|работу|проект|изделие|заказ) (.+?) $/.exec(t); if (m) return cmd('open1', { q: m[1].split(' ').map(stem).filter(Boolean).join(' '), raw: m[1] }, 'Открываю: ' + m[1]);
  if (/весь экран|полн[а-я]* экран|полноэкран/.test(t)) return cmd('full', !(off || / (выйди|выход)/.test(t)), off || / (выйди|выход)/.test(t) ? 'Обычный вид' : 'На весь экран');
  if (/мои работы|моим работам|мои модели/.test(t)) return cmd('go', './?my=1', 'Мои работы');
  if (/ (главная|главную|домой|на главн)/.test(t)) return cmd('go', './', 'Главная');
  if (/ (назад|вернись)/.test(t)) return cmd('back', null, 'Назад');
  if (/ (админк|управлени)/.test(t) && !/голос/.test(t)) return cmd('admin', null, 'Управление');
  for (const [u, re, say] of PAGES) if (re.test(t) && !(u.includes('hinge') && off)) return cmd('go', u, say);
  if (/темн\S* (тем|режим|оформл)/.test(t)) return cmd('theme', 'dark', 'Тёмная тема');
  if (/светл\S* (тем|режим|оформл)/.test(t)) return cmd('theme', 'light', 'Светлая тема');
  for (const [s, re, say] of MENU) if (re.test(t)) return cmd('menu', s, say);
  if (/приблиз|крупнее|увелич/.test(t)) return cmd('nav', 'in', 'Приближаю');
  if (/отдал|мельче|уменьш/.test(t)) return cmd('nav', 'out', 'Отдаляю');
  // фасады: «открой/закрой» двигает двери и ящики, «скрой/покажи» прячет и возвращает сами фасады
  if (/фасад|двер|створк|ящик/.test(t)) {
    if (/размер/.test(t)) return cmd('sw', ['#dFac', !off], 'Размеры фасадов');
    const kind = /ящик/.test(t) ? 'drawer' : /двер|створк/.test(t) ? 'door' : 'all', w = { drawer: 'ящики', door: 'двери', all: 'фасады' }[kind];
    if (CLOSE.test(t)) return cmd('open', null, 'Закрываю ' + w);
    if (off) return cmd('fac', kind === 'all' ? true : kind, 'Скрыл ' + w);
    if (/ (откр|раскр|выдвин|распахн)/.test(t)) return cmd('open', kind, 'Открываю ' + w);
    return cmd('fac', false, 'Фасады показаны');
  }
  if (!/размер/.test(t)) for (const [k, re, say] of VIEWS) if (re.test(t)) return cmd('view', k, say);
  if (/покажи все|показать все|верни все/.test(t) && !/размер|детал/.test(t)) return cmd('press', '#bAll', 'Показаны все детали');
  for (const [s, re, say] of PRESS) if (re.test(t)) return cmd('press', s, say);
  for (const [s, re, say] of SWITCH) if (re.test(t)) return cmd('sw', [s, !off], say + (off ? ': выключено' : ': включено'));
  for (const [k, re, say] of MODES) if (re.test(t)) return cmd('mode', k, say);
  if (/3d вид|вид 3d|общий вид|изометри|центр/.test(t)) return cmd('view', 'iso', '3D-вид');
  for (const [k, re, say] of TABS) if (re.test(t)) return cmd('tab', k, say);
  m = /^ (?:открой|открыть|покажи|перейди|зайди|запусти)(?: в| на| к)? (.+?) $/.exec(t); if (m) return cmd('press1', m[1], 'Открываю: ' + m[1]);
  return null;
}

const HELP = [['3D', ['Открой фасады', 'Закрой двери', 'Выдвини ящики', 'Скрой фасады', 'Вид спереди', 'Приблизь', 'Покажи размеры', 'Убери размеры', 'Рентген', 'Покажи отверстия']],
  ['Разделы', ['Открой раскрой', 'Спецификация', 'Открой сборку', 'Бланк стекла', 'Бланк малярки', 'Открой чертёж', 'Открой смету', 'Следующий лист', 'Предыдущий лист', 'Страница 3', 'Последняя страница', 'На весь экран', 'Назад']],
  ['Весь сайт', ['Мои работы', 'Главная', 'Калькулятор ЛДСП', 'Калькулятор кромки', 'Витрина', 'Петли', 'Направляющие', 'Замеры помещения', 'Объединить PDF', 'Программы', 'Уведомления', 'Оформление', 'Вниз', 'В начало', 'Закрой окно']],
  ['Поиск', ['Найди кухню', 'Найди деталь полка', 'Открой первую модель']], ['Поддержка', ['Напиши в поддержку', 'Отправь сообщение']], ['Несколько команд одной фразой', ['Открой раскрой, лист 2, на весь экран', 'Открой фасады, вид спереди, приблизь']], ['Ещё', ['Настройки голоса', 'Тёмная тема', 'Светлая тема', 'Рендер', 'Анализ модели']]];

// Выключатель вызова словом: в меню, в окне «Команды» и в профиле приложения; нажатия ловит initVoice
const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* приватный режим */ } return null; };
const WK = 'bqr-voice-wake', LAST = 'bqr-voice-last', SER = 'bqr-vser';
export const wakeOn = () => LS(WK) === '1';
export const wakeBtn = () => canVoice() ? `<button type="button" class="sw nybtn wkbtn${wakeOn() ? ' on' : ''}" data-wake aria-pressed="${wakeOn()}" title="Скажите «KONTUR» и команду — кнопку нажимать не нужно"><span>Вызов голосом: слово «KONTUR»</span><i></i></button>` : '';

const shown = e => !!e && !e.disabled && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
const isAdmin = () => /[?&]admin=1/.test(location.search);
const topBox = () => [...document.querySelectorAll('#dlg:not([hidden]) #dlgBox, .modal, .ksheet')].filter(shown).pop() || null;
// Насколько надпись подходит к словам: все слова должны начинать слова надписи; лишние слова — хуже. 0 — не подходит
function fit(label, words) {
  const l = norm(label).trim().split(/[ -]+/).filter(Boolean); if (!l.length || !words.length) return 0;
  return words.every(w => l.some(x => x.startsWith(w))) ? 1 / (1 + Math.abs(l.length - words.length)) : 0;
}
const stems = q => norm(q).trim().split(/[ -]+/).filter(w => w && !/^(на|в|к|и|с|по|для|кнопк[ау]|вкладк[ау]|раздел|страниц[ау]|окно|мне)$/.test(w)).map(stem).filter(Boolean);
// Видимая кнопка или ссылка по надписи. Опасные (DENY), чужие сайты и скачивания не нажимаем
function pressByName(q) {
  const words = stems(q), root = topBox() || document; let best = null, sc = 0;
  for (const e of root.querySelectorAll('button, a[href], summary, [role="button"], [role="tab"], label.chk')) {
    if (e.closest('#voiceBox, #voiceRec') || !shown(e)) continue;
    const a = Math.max(fit(e.innerText || '', words), fit((e.querySelector('b, h3') || {}).innerText || '', words), .6 * fit(e.getAttribute('aria-label') || '', words), .6 * fit(e.title || '', words));
    if (a > sc) { sc = a; best = e; }
  }
  if (!best || sc < .12) return 'Не нашёл на экране: «' + q + '»';
  return pressEl(best);
}
function pressEl(best) {
  const full = (best.innerText || '') + ' ' + (best.title || '') + ' ' + (best.getAttribute('aria-label') || '');
  if (DENY.test(full)) return 'Эту кнопку голосом нажимать нельзя — нажмите сами';
  if (best.matches('a[href]') && (best.hasAttribute('download') || new URL(best.href, location.href).origin !== location.origin)) return 'Эту ссылку откройте сами';
  if (isAdmin() && !best.closest('.admsw, header.top, #topMenu, #kTop, .knav') && !best.matches('a[href]')) return 'В «Управлении» голосом только переходы';
  best.click(); return '';
}
function setField(q, val) {
  if (isAdmin()) return 'В «Управлении» голосом только переходы';
  const words = stems(q), root = topBox() || document; let best = null, sc = 0;
  for (const e of root.querySelectorAll('input')) {
    if (!(e.type === 'number' || /numeric|decimal/.test(e.inputMode)) || e.readOnly || e.closest('#voiceBox') || !shown(e)) continue;
    const lb = e.closest('label') || (e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)), prev = e.previousElementSibling;
    const a = Math.max(fit(lb ? lb.textContent : '', words), fit(e.getAttribute('aria-label') || '', words), fit(e.placeholder || '', words), .8 * fit(e.title || '', words), lb ? 0 : .8 * fit(prev ? prev.textContent : '', words));
    if (a > sc) { sc = a; best = e; }
  }
  if (!best) return 'Не нашёл поле: «' + q + '»';
  const n = +val; if ((best.min !== '' && n < +best.min) || (best.max !== '' && n > +best.max)) return 'Такое число сюда не подходит';
  best.scrollIntoView({ block: 'center' }); best.value = val; for (const k of ['input', 'change']) best.dispatchEvent(new Event(k, { bubbles: true })); return '';
}
function scroller() {
  let e = document.elementFromPoint(innerWidth / 2, innerHeight * .55);
  const b = topBox(); if (b) e = b.contains(e) ? e : b;
  for (; e && e !== document.body && e !== document.documentElement; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return document.scrollingElement;
}
function toSheet(k) {
  const l = [...document.querySelectorAll('.page:not([hidden]) .sc-sheet')].filter(shown); if (!l.length) return 'Здесь нет листов';
  const mid = innerHeight * .4, tops = l.map(e => e.getBoundingClientRect()), now = tops.reduce((a, r, i) => Math.abs((r.top + r.bottom) / 2 - mid) < Math.abs((tops[a].top + tops[a].bottom) / 2 - mid) ? i : a, 0);
  const i = k === '+' ? now + 1 : k === '-' ? now - 1 : k === 'end' ? l.length - 1 : k - 1; if (!l[i]) return k === '+' ? 'Это последний лист' : k === '-' ? 'Это первый лист' : 'Всего листов: ' + l.length;
  l[i].style.scrollMarginTop = '130px'; l[i].scrollIntoView({ block: 'start', behavior: 'smooth' }); return '';
}
const NOLIST = 'Сначала скажите «мои работы»';
function openWork({ n, q }, me) {
  const l = [...document.querySelectorAll('.mcard a.mcard-link, a.mcard, a.fcard')].filter(shown);
  if (q === undefined) { const a = l[n]; if (!a) return l.length ? 'Столько моделей здесь нет' : NOLIST; a.click(); return ''; }
  const w = q.split(' '), hit = l.filter(a => { const c = a.closest('.mcard, .fcard'); return fit((c.dataset.name || '') + ' ' + (c.dataset.ord || '') + ' ' + c.innerText, w); });
  if (hit.length === 1) { hit[0].click(); return ''; }
  const i = document.querySelector('#mSearch'); if (i) { i.value = q; i.dispatchEvent(new Event('input')); return hit.length ? 'Нашлось несколько: ' + hit.length + '. Скажите «открой первую модель»' : 'Такой модели нет'; }
  if (!me) return 'Сначала войдите в аккаунт'; if (onMy()) return 'Такой модели нет'; location.href = './?my=1&q=' + encodeURIComponent(q); return '';
}
const onMy = () => /[?&]my=1/.test(location.search);
// Для страниц без app.js (kromka.html, prosmotr-bazis.html)
const PLAIN = {
  app: false, viewer: null, tab: '', me: null, client: false, canSmeta: () => false, isFull: () => false, setFull() {}, showTab() {}, toast: t => alert(t),
  setTheme: v => { const b = $('#theme'); if (b && document.documentElement.dataset.theme !== v) b.click(); },
  dialog(html, fn) { let d = $('#dlg'); if (!d) { d = document.createElement('div'); d.id = 'dlg'; d.className = 'modal dlg'; d.innerHTML = '<div class="mbox" id="dlgBox"></div>'; document.body.append(d); } const b = d.firstElementChild; b.innerHTML = '<button class="dx" data-x title="Закрыть">✕</button>' + html; d.hidden = false; b.querySelector('[data-x]').onclick = () => this.closeDialog(); if (fn) fn(b); },
  closeDialog() { const d = $('#dlg'); if (d) { d.hidden = true; d.firstElementChild.innerHTML = ''; } },
};

export function initVoice(h) {
  const H = Object.create(PLAIN, Object.getOwnPropertyDescriptors(h || {}));
  if (!canVoice() || $('#micBtn')) return;
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'micBtn'; btn.className = 'btn ghost icon noprint'; btn.innerHTML = MIC; btn.title = 'Голосовое управление: нажмите и скажите команду'; btn.setAttribute('aria-label', btn.title);
  // на сайте — в шапке рядом с меню, в приложении — над нижней панелью справа (в его шапке места нет)
  if (H.app) { btn.className = 'noprint'; document.body.append(btn); } else { const at = $('#menuBtn') || $('#theme'); if (!at) return; at.before(btn); }
  const box = document.createElement('div'); box.id = 'voiceBox'; box.className = 'glass noprint'; box.hidden = true; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box);
  setRoot();
  const okCmd = s => { if (OWN.findOwn(s)) return true; const c = parse(s); return !!c && !/^(no|help|cancel|wake)$/.test(c.do) && !OWN.isOff(c); };
  const known = x => { const t = wakeTail(x) || x; return !!(dict || (ask && (Q.isYes(t) || Q.isNo(t))) || OWN.findOwn(t) || Q.support(t, !!supForm()) || Q.split(t, okCmd).every(s => okCmd(s) || parse(s))); };
  // ser — сколько команд ещё слушаем; held — серия по кнопке идёт; dict — пишем под диктовку; ask — ждём «да» или «нет»
  let ser = 0, held = false, dict = false, ask = null, busy = Promise.resolve(), turn = 0, note = '', silent = 0, auto = false, docTab = '', lastUrl = '';
  let catcher = null, hot = 0, rec = null, live = false, timer = 0, done = false, mute = 0, asked = false;
  const NOSR = 'bqr-voice-ok', mem = v => { try { if (v === undefined) return localStorage.getItem(NOSR) === '1'; if (v) localStorage.setItem(NOSR, '1'); else localStorage.removeItem(NOSR); } catch { /* ok */ } return false; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const show = (big, small = '', ms = 0, offer = false) => { clearTimeout(timer); box.innerHTML = `<span class="vb-m">${MIC}</span><span class="vb-t"><b>${esc(big)}</b><small>${esc(small)}</small></span>${offer ? '<button type="button" data-v="wake">Включить</button>' : '<button type="button" data-v="help">Команды</button>'}<button type="button" data-v="x" aria-label="Закрыть">✕</button>`; box.classList.toggle('live', live || !!hot); box.hidden = false; if (/^✓/.test(big) || ms >= 4000) { note = big; speak(big); } if (ms) timer = setTimeout(() => { if (ask) return; box.hidden = true; }, ms); };
  // Строка команды: продиктовать микрофоном на клавиатуре или напечатать
  const type = why => {
    clearTimeout(timer); box.classList.remove('live');
    box.innerHTML = `<form class="vb-f"><small>${esc(why)}</small><input type="text" enterkeyhint="go" autocomplete="off" maxlength="120" placeholder="Например: открой фасады" aria-label="Команда"><div><button type="submit" class="go">Выполнить</button><button type="button" data-v="help">Команды</button><button type="button" data-v="mic">${MIC}Голосом</button><button type="button" data-v="x" aria-label="Закрыть">✕</button></div></form>`;
    box.hidden = false; const f = box.firstChild, i = f.querySelector('input'); i.focus();
    f.onsubmit = e => { e.preventDefault(); const t = i.value.trim(); if (!t) return i.focus(); i.blur(); run(t); };
  };
  const SAY = 'Нажмите микрофон на клавиатуре и скажите команду. Можно и напечатать.';
  const root = document.documentElement;
  // ---- свои команды (voicecmd.js)
  const tool = { list: HELP, dialog: (h, f) => H.dialog(h, f), close: () => H.closeDialog(), play: (a, name) => play(a, name), listen: cb => { catcher = cb; start(); } };
  const settings = () => { box.hidden = true; openSettings({ dialog: (h, f) => H.dialog(h, f), wake: wakeOn, canWake: canWake(), setWake, listen: tool.listen, help, own: () => OWN.edit(OWN.draftFor(), tool, settings) }); };
  const one = x => {                                       // один шаг своей команды
    if (typeof x === 'string') { const s = supDo(x); if (s !== undefined) return s; const c = parse(x); if (!c || /^(no|help|cancel|wake)$/.test(c.do)) return c && c.do === 'no' ? c.say : 'Не понял: «' + x + '»'; try { const bad = act(c); return bad && away(x, c, bad) ? '' : bad; } catch (e) { console.warn('voice', e); return 'Не получилось'; } }
    let e = null; try { e = x.s ? $(x.s) : null; } catch { /* чужой селектор */ }
    if (!e || e.closest('#voiceBox, #voiceRec')) return pressByName(x.n);
    if (e.disabled || e.hidden) return 'Здесь это недоступно';
    if (e.closest('#tab-3d') && H.viewer && H.tab !== '3d') H.showTab('3d');
    return pressEl(e);
  };
  const play = (a, name, wait) => { show(name, a.length > 1 ? 'Выполняю по шагам: ' + a.length : ''); return busy = OWN.runSteps(a, name, one, show, wait, vset().gap).then(ok => { if (ok && !ask && !dict) show('✓ ' + name, '', 2600); }); };
  // ---- команда из другого раздела: открыть нужное место и выполнить её там. true — уходим
  const NEED = 'Сначала откройте модель', NOSH = 'Здесь нет листов', onModel = () => /[?&](id|s|all|m)=/.test(location.search), plain = () => !$('#tab-3d');
  function away(text, c, bad) {
    if (bad === NEED && !onModel()) { let u = ''; try { u = JSON.parse(LS(LAST)).u; } catch { /* ещё ни одной модели */ } if (!/^\?[^#]*$/.test(u || '')) return false; OWN.goTo('./' + u, [text]); return true; }
    if (bad === NOLIST && !onMy()) { OWN.goTo('./?my=1', [text]); return true; }
    if (plain() && /^(menu|admin|open1|find|lang|sw|theme)$/.test(c.do)) { OWN.goTo('./', [text]); return true; }
    return false;
  }
  // ---- поддержка: текст под диктовку, отправка — только после «да»
  const supForm = () => { const f = $('#spForm'); return f && shown(f) ? f : null; }, back = [];
  const openSup = () => { if (supForm()) return true; if (H.support) { H.support(); return !!supForm(); } return false; };
  function write(name, v, whole) {
    const f = supForm(); if (!f) return; const e = f.elements[name]; if (name === 'body') { back.push(e.value); if (back.length > 30) back.shift(); }
    e.value = (whole ? v : Q.prose(v, name === 'body' ? e.value : '')).slice(0, e.maxLength > 0 ? e.maxLength : 4000); e.dispatchEvent(new Event('input', { bubbles: true })); e.scrollTop = e.scrollHeight;
  }
  function dictOn(v) { dict = v; root.classList.toggle('v-dict', v); silent = 0; if (v) { if (!held && !hot) { held = true; ser = Math.max(ser, 3); } show('Диктуйте сообщение', '«Запятая», «точка», «новая строка» — словами. Закончить — «готово»'); } }
  function supDo(text) {                                   // undefined — не про поддержку, '' — сделано, иначе причина
    const s = Q.support(text, !!supForm()); if (!s) return undefined;
    if (!openSup()) { if (plain()) { OWN.goTo('./', [text]); return ''; } return 'Поддержка здесь не открывается'; }
    const f = supForm();
    if (s.k === 'on') dictOn(true);
    if (s.k === 'text') { write('body', s.v); show('✓ Записал', 'Можно продолжать: «напиши …». Отправить — «отправь»', 4000); }
    if (s.k === 'name' || s.k === 'contact') { write(s.k === 'name' ? 'who' : 'contact', s.v, true); show('✓ Записал: ' + s.v, '', 4000); }
    if (s.k === 'clear') write('body', '', true); if (s.k === 'undo') { if (!back.length) return 'Убирать нечего'; f.elements.body.value = back.pop(); f.elements.body.dispatchEvent(new Event('input', { bubbles: true })); }
    if (s.k === 'send') {
      if (!vset().send) return 'Отправка голосом выключена в настройках — нажмите «Отправить»';
      const t = f.elements.body.value.trim(); if (t.length < 3) return 'Сообщение пустое. Скажите «напиши» и текст';
      dictOn(false); ask = { till: Date.now() + 40000, yes: () => { const g = supForm(); if (!g) return; if (g.elements.body.value.trim() !== t) return void show('Текст изменился — скажите «отправь» ещё раз', '', 5000); g.requestSubmit(); show('Отправляю…', '', 2500); }, no: () => show('Не отправлено', 'Сообщение осталось в окне', 4000) };
      clearTimeout(timer); box.innerHTML = `<span class="vb-m">${MIC}</span><span class="vb-t"><b>Отправить в поддержку?</b><small>«${esc(t.length > 140 ? t.slice(0, 140) + '…' : t)}»</small></span><button type="button" data-v="yes">Да, отправить</button><button type="button" data-v="no">Нет</button>`; box.hidden = false; speak('Отправить в поддержку? Скажите да или нет');
      if (!hot) held = true;
    }
    return '';
  }
  function answer(y) { const a = ask; ask = null; if (!a) return; note = y ? '✓ Сообщение ушло' : 'Не отправлено'; if (y) a.yes(); else a.no(); }
  const editOwn = d => OWN.edit(d, tool, help);
  const help = () => { box.hidden = true; H.dialog(`<h2>Голосовые команды</h2><p class="muted">Нажмите на микрофон и скажите одну команду обычными словами. Нажать на команду ниже — выполнить её. Кнопку на экране можно назвать по надписи: «Открой чек-лист», «Нажми общий доступ», а поле калькулятора — «Ширина 600».</p>${canWake() ? wakeBtn() + '<p class="muted small">Скажите «KONTUR» — кнопка микрофона замигает, затем скажите команду. Можно сразу: «KONTUR, открой фасады». Пока вызов включён и сайт на экране, микрофон слушает постоянно: это расходует заряд и интернет.</p>' : ''}${OWN.ownHtml()}<div class="vedh"><h3>Готовые команды</h3><button type="button" class="btn sm" data-ved aria-pressed="false">✎ Изменить</button></div><p class="muted small vedn" hidden>Нажмите на команду, чтобы дать ей свою фразу или другое действие.</p>${HELP.map(([h, l]) => `<h3>${h}</h3><div class="vh">${l.map(x => `<button type="button" class="btn sm ghost${OWN.edited(x) ? ' ved' : ''}" data-cmd>${x}</button>`).join('')}</div>`).join('')}<p class="muted small">Удалять и отправлять голосом нельзя. Речь распознаёт браузер или телефон (обычно через интернет), сайт её не записывает.</p>`, b => {
    let ed = false; const bt = b.querySelector('[data-ved]');
    bt.onclick = () => { ed = !ed; bt.classList.toggle('on', ed); bt.setAttribute('aria-pressed', ed); bt.textContent = ed ? 'Готово' : '✎ Изменить'; b.querySelector('.vedn').hidden = !ed; b.classList.toggle('vedit', ed); };
    b.querySelectorAll('[data-cmd]').forEach(x => x.onclick = () => { const t = x.textContent; if (ed) return editOwn(OWN.draftFor(t)); H.closeDialog(); const m = OWN.load().find(c => c.src === t); if (m) play(m.a, m.p[0]); else run(t); });
    b.querySelector('[data-onew]').onclick = () => editOwn(OWN.draftFor());
    b.querySelectorAll('[data-oed]').forEach(x => x.onclick = () => editOwn(OWN.draftFor('', x.dataset.oed)));
    b.querySelectorAll('[data-own]').forEach(x => x.onclick = () => { const m = OWN.load().find(c => c.id === x.dataset.own); H.closeDialog(); if (m) play(m.a, m.p[0]); });
  }); };
  const ready = s => { const b = $(s); return b && !b.hidden && !b.disabled ? b : null; };
  let again = false;                                       // раздел открыли, но он ещё рисуется — повторить
  function act(c) {                                        // '' — получилось, иначе причина
    const v = H.viewer, need = NEED, to3d = () => { if (!v) return false; if (H.tab !== '3d') H.showTab('3d'); return true; };
    switch (c.do) {
      case 'go': location.href = c.arg; return '';
      case 'wake': setWake(c.arg); return '';
      case 'cancel': return '';
      case 'press1': return pressByName(c.arg);
      case 'field': return setField(c.arg.name, c.arg.val);
      case 'vset': settings(); return '';
      case 'sheet': { if (H.pager && H.pager.live()) return H.pager.go(c.arg); const r = toSheet(c.arg); if (r === NOSH && v && !H.client && docTab && H.tab !== docTab) { H.showTab(docTab); again = true; } return r; }
      case 'scroll': { const e = scroller(), h = e.clientHeight * .8; e.scrollTo({ top: { end: e.scrollHeight, top: 0, down: e.scrollTop + h, up: e.scrollTop - h }[c.arg], behavior: 'smooth' }); return ''; }
      case 'close': { const d = $('#dlg'); const w = $('#kSheet'); if (w) { w.remove(); return ''; } const sp = $('#stylePop'); if (sp && !sp.hidden) { sp.hidden = true; return ''; } if (d && !d.hidden) { H.closeDialog(); return ''; } document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return ''; }
      case 'reload': location.reload(); return '';
      case 'lang': { const b = $(`[data-lang="${c.arg}"]`); if (!b) return 'Здесь язык не меняется'; b.click(); return ''; }
      case 'menu': { const b = c.arg === '#menuBtn' && H.app ? $('#kMenu') : $(c.arg); if (!b || (c.arg === '#accBtn' ? false : b.hidden)) return 'Здесь этого нет'; b.click(); return ''; }
      case 'admin': if (!H.me || H.me.role !== 'admin') return 'Здесь этого нет'; location.href = './?admin=1'; return '';
      case 'open1': return openWork(c.arg, H.me);
      case 'back': if (H.isFull()) H.setFull(false); else history.back(); return '';
      case 'full': H.setFull(c.arg); return '';
      case 'theme': H.setTheme(c.arg); return '';
      case 'find': {
        const { where, q } = c.arg;
        if (where !== 'work' && v && !H.client && $('#pSearch')) { H.showTab('parts'); const i = $('#pSearch'); i.value = q; i.dispatchEvent(new Event('input')); return ''; }
        if (where === 'part') return need;
        const i = $('#mSearch'); if (i) { i.value = q; i.dispatchEvent(new Event('input')); i.scrollIntoView({ block: 'center' }); return ''; }
        const l = [...document.querySelectorAll('.mcard')].filter(shown);   // моделей мало — строки поиска на странице нет
        if (l.length) { const hit = l.find(x => fit(x.innerText, q.split(' '))); if (!hit) return 'Такой модели нет'; hit.scrollIntoView({ block: 'center' }); return ''; }
        if (!H.me) return 'Сначала войдите в аккаунт'; if (onMy()) return 'Такой модели нет'; location.href = './?my=1&q=' + encodeURIComponent(q); return '';
      }
      case 'tab': if (!v) return c.arg === 'cut' ? (location.href = './?cut=1', '') : need; if (H.client && c.arg !== '3d') return 'По этой ссылке открыт только 3D'; if (c.arg === 'smeta' && !H.canSmeta()) return 'Смета доступна в своих моделях'; H.showTab(c.arg); return '';
    }
    if (c.do === 'nav' && !$('#tab-3d:not([hidden])')) { const b = [...document.querySelectorAll(`.page:not([hidden]) .szoom [data-z="${c.arg === 'in' ? '+' : '-'}"]`)][0]; if (b) { b.click(); return ''; } }
    if (c.do === 'sw' && c.arg[2]) { const b = $(c.arg[0] + ':not([data-wake])'); if (!b) return 'Это в «Оформлении»'; if (b.classList.contains('on') !== c.arg[1]) b.click(); return ''; }
    if (!to3d()) return need;
    switch (c.do) {
      case 'view': { const b = $(`#navPad [data-view="${c.arg}"]`); if (b) b.click(); else v.fit(c.arg); return ''; }
      case 'nav': { const b = $(`[data-nav="${c.arg}"]`); if (b) for (let i = 0; i < 2; i++) b.click(); return ''; }
      case 'mode': { const b = $(`[data-mode="${c.arg}"]`); if (!b) return 'Здесь этого нет'; b.click(); return ''; }
      case 'open': if (!ready('#bOpen')) return 'В этой модели нечего открывать'; if (c.arg && v.hideFacades) H.setFac(false); v.setOpen(!!c.arg, c.arg || 'all'); H.openBtn(); return '';
      case 'fac': H.setFac(c.arg); return '';
      case 'press': { const b = ready(c.arg); if (!b) return 'Здесь это недоступно'; b.click(); return ''; }
      case 'sw': { const [s, want] = c.arg, b = ready(s); if (!b) return 'Здесь это недоступно'; const is = b.classList.contains('on') || (s === '#bRuler' && !!v.measuring); if (is !== want) b.click(); return ''; }
    }
    return 'Не понял';
  }
  // true — команда выполнена
  function run(text) {
    const own = wakeTail(text); if (catcher) { const f = catcher; catcher = null; box.hidden = true; f(own || text); return true; }
    const said = own || text;
    if (ask) { if (Q.isYes(said)) answer(true); else if (Q.isNo(said)) answer(false); else { ask.till = Date.now() + 40000; return false; } return true; }
    if (dict) {
      if (!supForm()) dictOn(false);
      else if (Q.isStop(said)) { dictOn(false); show('✓ Диктовка окончена', 'Скажите «отправь» или продолжайте: «напиши …»', 6000); return true; }
      else { const s = Q.support(said, true); if (s && /^(send|undo|clear)$/.test(s.k)) { const r = supDo(said); if (r) show(r, '', 5000); return !r; } write('body', said); show('Диктуйте дальше', '«' + said + '»'); return true; }
    }
    const mine = OWN.findOwn(said); if (mine) { play(mine.a, mine.p[0]); return true; }
    { const s = supDo(said); if (s !== undefined) { if (s) show(s, '', 5000); return !s; } }
    const list = Q.split(said, okCmd); if (list.length > 1) { play(list.flatMap(s => { const o = OWN.findOwn(s); return o ? o.a : [s]; }), 'Команд: ' + list.length); return true; }
    const p0 = parse(said), c = p0 && OWN.isOff(p0) ? null : p0;
    if (c && c.do === 'cancel') { OWN.stopSteps(); ser = 0; box.hidden = true; return true; }
    if (!c) return void show('Не понял: «' + text + '»', 'Скажите, например: «открой фасады», «вид спереди», «открой раскрой»', 6000);
    if (c.do === 'help') { help(); return true; }
    if (c.do === 'no') return void show(c.say, '', 5000);
    const say = c.do === 'find' ? 'Ищу: ' + c.arg.raw : c.say; let bad = ''; again = false; try { bad = act(c); if (bad && again) { play([said], say, 6000); return true; } if (bad && away(said, c, bad)) { show('Открываю нужный раздел', '«' + said + '»'); return true; } } catch (e) { console.warn('voice', e); bad = 'Не получилось'; }
    // пару раз после удачной команды предлагаем вызов словом, дальше — только выключателем
    const k = +LS('bqr-voice-offer') || 0;
    if (!bad && !held && vset().tip && c.do !== 'wake' && c.do !== 'go' && k < 3 && LS(WK) === null && canWake()) { LS('bqr-voice-offer', k + 1); show('✓ ' + say, 'Можно без кнопки: скажите «KONTUR» и команду', 7000, true); } else show(bad || '✓ ' + say, '«' + text + '»', bad ? 5000 : 2600);
    return !bad;
  }
  const ERR = { mic: 'Разрешите микрофон: настройки телефона → Приложения → KONTUR → Разрешения', 'not-allowed': 'Разрешите микрофон для сайта в настройках браузера', 'service-not-allowed': 'Распознавание речи выключено в этом браузере', 'audio-capture': 'Микрофон не найден', network: 'Для распознавания нужен интернет', 'no-speech': 'Ничего не услышал. Нажмите микрофон ещё раз', app: 'На телефоне нет распознавания речи. Установите или включите приложение Google', lang: 'Служба речи телефона не знает русский язык', busy: 'Микрофон занят другим приложением' };
  const end = () => { clearTimeout(mute); live = false; lamp(); nextAt = Date.now() + 500; rec = null; btn.classList.remove('on'); box.classList.remove('live'); };
  const heard = (text, final) => { if (done) return; clearTimeout(mute); if (final) { done = true; end(); if (inApp) mem(true); silent = 0; run(text); cont(); } else if (!ask) show(text || 'Слушаю…', dict ? 'Диктуйте. Закончить — «готово»' : 'Говорите команду'); };
  // серия команд по одному нажатию: выполнили — слушаем следующую
  const over = () => { held = false; ser = 0; if (dict) dictOn(false); };
  function cont() {
    if (!held) return; const my = ++turn;
    const wait = async () => { await busy; do await new Promise(r => setTimeout(r, 350)); while (talking()); if (my !== turn || live || !held) return; if (document.hidden) return over(); if (ask || dict || --ser > 0) start(true, true); else over(); };
    wait();
  }
  const fail = k => { if (done) return; done = true; end(); if (held && !catcher) { if ((ask || dict) && k === 'no-speech' && ++silent < 3) return cont(); if (k !== 'aborted' && (note || auto) && /^(no-speech|not-allowed|network|other)$/.test(k)) { over(); if (!ask) { show(note || 'Готово', 'Микрофон выключен. Нажмите его, чтобы продолжить', 2200); } return; } over(); } if (catcher) { const f = catcher; catcher = null; f(''); } if (k === 'aborted') { box.hidden = true; return; } if (inApp && huawei()) { mem(false); return type((k === 'no-speech' ? 'Ничего не услышал' : ERR[k] && k !== 'app' ? ERR[k] : 'Телефон не распознал речь') + '. ' + SAY); } show(ERR[k] || 'Не получилось распознать речь', '', 6000); };
  window.konturVoice = (type, text) => { if (!live) return wakeApp(type, text); if (type === 'part') heard(text, false); else if (type === 'final') heard(text, true); else fail(text); };
  function stop() { if (!live) return; if (native()) { try { KA().stopListen(); } catch { /* */ } fail('aborted'); } else if (rec) { const r = rec; fail('aborted'); try { r.abort(); } catch { /* */ } } }
  function start(again, next) {
    if (!next) { note = ''; silent = 0; } auto = !!next;
    if (inApp && !native()) { if (!huawei()) return H.toast('Голосовое управление есть в новой версии приложения: «Профиль → Проверить обновление»', 5000); if (asked || !H.update) return type('В вашей версии приложения голоса нет, обновите её: «Профиль → Проверить обновление». ' + SAY); asked = true; return H.update(); }
    if (inApp && huawei() && !again && !mem()) return type(SAY);   // Huawei: строка сразу, пока голос хоть раз не сработал
    quiet(); cool(); done = false; live = true; lamp(); btn.classList.add('on'); if (!ask) { if (dict) show('Диктуйте сообщение', 'Закончить — «готово», отправить — «отправь»'); else if (next) show('Слушаю дальше…', note ? note + ' · осталось команд: ' + ser : 'Осталось команд: ' + ser); else show('Слушаю…', 'Можно несколько команд подряд: «открой раскрой, лист 2, на весь экран»'); } else box.classList.add('live');
    if (native()) { mute = setTimeout(() => { if (!live || document.hidden) return; try { KA().stopListen(); } catch { /* */ } fail('other'); }, 20000); try { KA().listen(); } catch { fail('app'); } return; }
    const r = rec = new SR(); r.lang = 'ru-RU'; r.interimResults = true; r.maxAlternatives = 3; r.continuous = false; let last = '';
    r.onresult = e => { if (rec !== r) return; const x = e.results[e.results.length - 1], alt = [...x].map(a => a.transcript.trim()); last = alt[0] || last; heard(x.isFinal ? alt.find(known) || alt[0] : alt[0], x.isFinal); };
    r.onerror = e => { if (rec === r) fail(e.error); }; r.onend = () => { if (rec === r) { if (last) heard(last, true); else fail('no-speech'); } };
    try { r.start(); } catch { fail('service-not-allowed'); }
  }

  // ---- вызов словом «KONTUR»: короткие сеансы распознавания подряд, пока страница на экране
  let hotN = 0, sess = null, nextAt = 0, fails = 0, okOnce = false, tapped = false;
  const canWake = () => inApp ? native() && !!KA().listenWake : !!SR;
  const quiet = () => { const s = sess; sess = null; if (!s) return; if (s.r) { try { s.r.abort(); } catch { /* */ } } else { try { KA().stopListen(); } catch { /* */ } } };
  const lamp = () => { root.classList.toggle('v-live', live); root.classList.toggle('v-hot', !!hot); };   // кнопка мигает, в приложении открывается язычок
  const cool = () => { if (!hot) return; hot = 0; lamp(); box.classList.remove('live'); };
  const heat = () => { hot = Date.now() + (ask || dict ? 25 : vset().hot) * 1000; lamp(); };
  const paintWake = () => { const on = wakeOn(); root.classList.toggle('v-wake', on); document.querySelectorAll('[data-wake]').forEach(b => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); btn.title = on ? 'Скажите «KONTUR» и команду — или нажмите и скажите команду' : 'Голосовое управление: нажмите и скажите команду'; };
  function setWake(v) {
    if (v && !canWake()) { if (inApp) { H.toast('Вызов словом «KONTUR» есть в новой версии приложения: «Профиль → Проверить обновление»', 6000); if (H.update) H.update(); } return; }
    LS(WK, v ? '1' : '0'); nextAt = 0; fails = 0; tapped = true; if (!v) { quiet(); cool(); } paintWake();
  }
  const wakeOff = why => { setWake(false); show(why, 'Вызов по слову «KONTUR» выключен', 7000); };
  // Услышали кусок речи. Без имени — пропускаем, ничего не показывая
  function hearW(text, final) {
    let tail = wakeTail(text); if (tail === null) { if (!hot) return; tail = text.trim(); if (hotN < vset().n && !known(tail)) return; } else hotN = vset().n;
    heat(); if (!ask) show(tail || 'Слушаю команду…', tail ? 'Говорите команду' : 'Например: «открой фасады», «мои работы»');
    if (!final || !tail) return;
    const ok = run(tail); if (!ok || ask || dict) return heat();   // не понял — мигаем дальше, можно повторить
    if (--hotN > 0) busy.then(heat); else cool();            // следующую команду можно сказать без имени
  }
  function wakeApp(type, text) {
    if (!sess || sess.r) return; okOnce = true;
    if (type === 'part') { sess.t = Date.now(); return hearW(text, false); }
    sess = null; nextAt = Date.now() + 120;
    if (type === 'final') { fails = 0; return hearW(text, true); }
    if (text === 'mic' || text === 'app' || text === 'lang') return wakeOff(ERR[text] || 'Телефон не распознаёт русскую речь');
    if (text === 'no-speech' || text === 'aborted') fails = 0; else nextAt = Date.now() + Math.min(30000, 800 * 2 ** fails++);
  }
  function wakeStart() {
    if (native()) { sess = { t: Date.now() }; try { KA().listenWake(); } catch { sess = null; nextAt = Date.now() + 5000; } return; }
    const r = new SR(), s = sess = { r, t: Date.now() }; let base = 0;
    r.lang = 'ru-RU'; r.interimResults = true; r.maxAlternatives = 3; r.continuous = !/Android/.test(navigator.userAgent);
    r.onstart = () => { okOnce = true; };
    r.onresult = e => {
      if (sess !== s) return; const l = [...e.results].slice(base), fin = l.length > 0 && l[l.length - 1].isFinal;
      const pick = x => { const a = [...x].map(y => y.transcript.trim()); return a.find(y => wakeTail(y) !== null) || (x.isFinal && hot && a.find(known)) || a[0] || ''; };
      if (fin) base = e.results.length; if (l.length) hearW(l.map(pick).join(' '), fin);
    };
    r.onerror = e => {
      if (sess !== s) return; const k = e.error;
      if (k === 'audio-capture') return wakeOff(ERR[k]);
      if (k === 'not-allowed' || k === 'service-not-allowed') { if (okOnce || tapped) return wakeOff(ERR[k]); s.wait = true; return; }   // без нажатия браузер микрофон не дал — начнём после первого касания
      if (k === 'network') s.bad = true;
    };
    r.onend = () => { if (sess !== s) return; sess = null; const short = s.bad || Date.now() - s.t < 1200; fails = short ? fails + 1 : 0; nextAt = s.wait ? Infinity : Date.now() + Math.min(30000, 250 * 2 ** fails); };
    try { r.start(); } catch { sess = null; nextAt = Date.now() + 3000; }
  }
  setInterval(() => {
    const full = root.classList.contains('docfull') && !$('#tab-3d:not([hidden])');
    if (!H.app) { const up = btn.parentElement === document.body; if (full && !up) document.body.append(btn); else if (!full && up) { const at = $('#menuBtn') || $('#theme'); if (at) at.before(btn); } }   // шапки нет — кнопка поверх листа
    if (ask && Date.now() > ask.till) { ask = null; box.hidden = true; }
    if (H.viewer) { const u = location.search; if (u !== lastUrl && onModel()) { lastUrl = u; LS(LAST, JSON.stringify({ u })); } if (H.tab !== docTab && H.tab !== '3d' && $('.page:not([hidden]) .sc-sheet')) docTab = H.tab; }
    const may = wakeOn() && !live && !held && !talking() && !document.hidden && canWake() && !(full && !vset().full);
    if (!may) { quiet(); cool(); return; }
    if (hot && Date.now() > hot) { cool(); if (dict) dictOn(false); if (!ask) box.hidden = true; }
    if (sess && !sess.r && Date.now() - sess.t > 25000) { quiet(); nextAt = 0; }   // служба телефона молчит — начать заново
    if (!sess && Date.now() >= nextAt) wakeStart();
  }, 250);
  document.addEventListener('pointerdown', () => { if (nextAt === Infinity) { tapped = true; nextAt = 0; } }, true);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-vset]')) { e.preventDefault(); return settings(); } const b = e.target.closest && e.target.closest('[data-wake]'); if (!b) return; e.preventDefault(); setWake(!wakeOn()); if (wakeOn()) show('Скажите «KONTUR»', 'Кнопка замигает — и говорите команду', 5000); });
  { const m = $('#styleBtn'); if (m) { const b = document.createElement('button'); b.type = 'button'; b.id = 'wakeRow'; b.dataset.wake = ''; b.className = 'wkrow'; b.title = 'Скажите «KONTUR» и команду — кнопку нажимать не нужно'; b.innerHTML = `<i class="ic">${MIC}</i><span>Вызов голосом «KONTUR»</span><em></em>`; m.before(b); } }
  paintWake(); OWN.record(tool, help);
  // серия не обрывается, если команда открыла другую страницу
  addEventListener('pagehide', () => { try { if (held && ser > 1) sessionStorage.setItem(SER, JSON.stringify({ n: ser - (live ? 0 : 1), t: Date.now() })); } catch { /* ok */ } });
  { let s = null; try { s = JSON.parse(sessionStorage.getItem(SER)); sessionStorage.removeItem(SER); } catch { /* ok */ }
    OWN.resume(one, show, vset().gap).then(() => { if (s && Date.now() - s.t < 45000 && s.n > 0 && !live && !held && !document.hidden) { held = true; ser = s.n; setTimeout(() => { if (held && !live) start(true, true); }, 900); } }); }
  addEventListener('kontur-dictate', () => { if (!supForm()) return; if (dict) { dictOn(false); stop(); over(); box.hidden = true; return; } if (live) stop(); held = true; dictOn(true); start(true, true); });

  btn.onclick = () => { if (live || held) { turn++; const l = live; over(); ask = null; if (l) stop(); else box.hidden = true; return; } held = true; ser = vset().n; start(); };
  box.onclick = e => { const k = e.target.closest('[data-v]'); if (!k) return; const v = k.dataset.v; if (v === 'yes' || v === 'no') { over(); stop(); cool(); box.hidden = true; return answer(v === 'yes'); } ask = null; over(); stop(); cool(); box.hidden = true; if (k.dataset.v === 'wake') { setWake(true); return show('Скажите «KONTUR»', 'Кнопка замигает — и говорите команду', 5000); } if (k.dataset.v === 'mic') { held = true; ser = vset().n; return start(true); } if (k.dataset.v === 'help') help(); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && live) { e.stopPropagation(); stop(); } }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && !native()) stop(); });
}
