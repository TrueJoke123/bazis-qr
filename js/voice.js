// Голосовое управление: кнопка «Микрофон» → одна фраза → действие. Распознаёт сам браузер (Chrome, Edge, Safari)
// или телефон (мост KonturAndroid.listen в приложении 1.0.2+). Huawei без службы речи Google — строка команды: в неё диктуют микрофоном клавиатуры. Удалять и отправлять голосом намеренно нельзя.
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
const TABS = [['cut', /раскро|карт[аыу] кроя/, 'Раскрой'], ['spec', /спецификац/, 'Спецификация'], ['detail', /деталировк/, 'Деталировка'], ['parts', /(список|все|открой|покажи|раздел|вкладк[ауи]) детал[еи]/, 'Детали'],
  ['check', /чек.?лист/, 'Чек-лист'], ['labels', /бирк/, 'Бирки'], ['glass', /стекл/, 'Бланк стекла'], ['mirror', /зеркал/, 'Бланк зеркал'], ['smeta', /смет/, 'Смета'],
  ['assembly', /сборк|сборочн/, 'Сборка'], ['3d', / 3d |модель$|на модель/, '3D']];
const VIEWS = [['top', /сверху/, 'Вид сверху'], ['left', /слева/, 'Вид слева'], ['side', /справа/, 'Вид справа'], ['front', /спереди|фронт/, 'Вид спереди'], ['back', /сзади/, 'Вид сзади'], ['bottom', /снизу/, 'Вид снизу']];
const MODES = [['xray', /рентген/, 'Рентген'], ['wire', /каркас/, 'Каркас'], ['half', /полупрозрач|прозрачн/, 'Полупрозрачно'], ['edges', /ребра/, 'Рёбра'], ['color', /текстур|в цвете|обычн/, 'Текстуры']];
const SWITCH = [['#bDims', / размер/, 'Размеры'], ['#bHoles', /отверсти/, 'Отверстия'], ['#bFurn', /фурнитур/, 'Фурнитура'], ['#bPos', /позици/, 'Номера позиций'], ['#bShadow', / тен[иью]/, 'Тени'], ['#bGrid', / сетк/, 'Сетка'],
  ['#bPodium', /подиум/, 'Подиум'], ['#bLed', /подсветк/, 'Подсветка'], ['#bRuler', /линейк/, 'Линейка']];
const PRESS = [['#bBuild', /3d[ -]сборк|сборк[аиу] по шаг|пошагов/, '3D-сборка'], ['#bRender', /рендер/, 'Рендер'], ['#bStudio', /студи/, 'Студия'], ['#bSec', /сечени/, 'Сечение'], ['#bCheck', /анализ/, 'Анализ модели'], ['#bTour', /экскурси|прогулк/, 'Экскурсия'], ['#bObj', /объект|дерево/, 'Объекты'], ['#bShot', /скриншот|снимок экрана/, 'Скриншот']];

// Фраза → { do, arg, say }. Без обращения к странице, чтобы проверять отдельно.
export function parse(text) {
  const t = norm(text), off = OFF.test(t), cmd = (d, arg, say) => ({ do: d, arg, say });
  if (!t.trim()) return null;
  if (/ (удали|сотри|отправ|поделись|поделить|оплат|купи)/.test(t)) return cmd('no', null, 'Удалять, отправлять и покупать голосом нельзя — сделайте это кнопкой');
  if (/ (помощь|команды|что ты умеешь|что сказать|подсказк)/.test(t)) return cmd('help');
  let m = /(?: )(?:найди|найти|поищи|ищи|поиск) (?:мне )?(?:(деталь|детали|модель|модели|изделие|работу|проект) )?(.+)/.exec(t);
  if (m) return cmd('find', { where: !m[1] ? '' : /^детал/.test(m[1]) ? 'part' : 'work', q: m[2].trim().split(' ').map(stem).filter(Boolean).join(' '), raw: m[2].trim() });
  if (/весь экран|полн[а-я]* экран|полноэкран/.test(t)) return cmd('full', !(off || / (выйди|выход)/.test(t)), off || / (выйди|выход)/.test(t) ? 'Обычный вид' : 'На весь экран');
  if (/мои работы|моим работам|мои модели/.test(t)) return cmd('go', './?my=1', 'Мои работы');
  if (/ (главная|главную|домой|на главн)/.test(t)) return cmd('go', './', 'Главная');
  if (/ (назад|вернись)/.test(t)) return cmd('back', null, 'Назад');
  if (/темн\S* (тем|режим|оформл)/.test(t)) return cmd('theme', 'dark', 'Тёмная тема');
  if (/светл\S* (тем|режим|оформл)/.test(t)) return cmd('theme', 'light', 'Светлая тема');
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
  return null;
}

const HELP = [['3D', ['Открой фасады', 'Закрой двери', 'Выдвини ящики', 'Скрой фасады', 'Вид спереди', 'Приблизь', 'Покажи размеры', 'Убери размеры', 'Рентген', 'Покажи отверстия']],
  ['Разделы', ['Открой раскрой', 'Спецификация', 'Открой сборку', 'Бланк стекла', 'Открой смету', 'На весь экран', 'Назад']],
  ['Поиск', ['Найди кухню', 'Найди деталь полка', 'Мои работы', 'Главная']], ['Ещё', ['Тёмная тема', 'Светлая тема', 'Рендер', 'Анализ модели']]];

export function initVoice(H) {
  if (!canVoice() || $('#micBtn')) return;
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'micBtn'; btn.className = 'btn ghost icon noprint'; btn.innerHTML = MIC; btn.title = 'Голосовое управление: нажмите и скажите команду'; btn.setAttribute('aria-label', btn.title);
  // на сайте — в шапке рядом с меню, в приложении — над нижней панелью справа (в его шапке места нет)
  if (H.app) { btn.className = 'noprint'; document.body.append(btn); } else $('#menuBtn').before(btn);
  const box = document.createElement('div'); box.id = 'voiceBox'; box.className = 'glass noprint'; box.hidden = true; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box);
  let rec = null, live = false, timer = 0, done = false, mute = 0, asked = false;
  const NOSR = 'bqr-voice-ok', mem = v => { try { if (v === undefined) return localStorage.getItem(NOSR) === '1'; if (v) localStorage.setItem(NOSR, '1'); else localStorage.removeItem(NOSR); } catch { /* ok */ } return false; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const show = (big, small = '', ms = 0) => { clearTimeout(timer); box.innerHTML = `<span class="vb-m">${MIC}</span><span class="vb-t"><b>${esc(big)}</b><small>${esc(small)}</small></span><button type="button" data-v="help">Команды</button><button type="button" data-v="x" aria-label="Закрыть">✕</button>`; box.classList.toggle('live', live); box.hidden = false; if (ms) timer = setTimeout(() => { box.hidden = true; }, ms); };
  // Строка команды: продиктовать микрофоном на клавиатуре или напечатать
  const type = why => {
    clearTimeout(timer); box.classList.remove('live');
    box.innerHTML = `<form class="vb-f"><small>${esc(why)}</small><input type="text" enterkeyhint="go" autocomplete="off" maxlength="120" placeholder="Например: открой фасады" aria-label="Команда"><div><button type="submit" class="go">Выполнить</button><button type="button" data-v="help">Команды</button><button type="button" data-v="mic">${MIC}Голосом</button><button type="button" data-v="x" aria-label="Закрыть">✕</button></div></form>`;
    box.hidden = false; const f = box.firstChild, i = f.querySelector('input'); i.focus();
    f.onsubmit = e => { e.preventDefault(); const t = i.value.trim(); if (!t) return i.focus(); i.blur(); run(t); };
  };
  const SAY = 'Нажмите микрофон на клавиатуре и скажите команду. Можно и напечатать.';
  const help = () => { box.hidden = true; H.dialog(`<h2>Голосовые команды</h2><p class="muted">Нажмите на микрофон и скажите одну команду обычными словами. Нажать на команду ниже — выполнить её.</p>${HELP.map(([h, l]) => `<h3>${h}</h3><div class="vh">${l.map(x => `<button type="button" class="btn sm ghost">${x}</button>`).join('')}</div>`).join('')}<p class="muted small">Удалять и отправлять голосом нельзя. Речь распознаёт браузер или телефон (обычно через интернет), сайт её не записывает.</p>`, b => b.querySelectorAll('.vh button').forEach(x => x.onclick = () => { H.closeDialog(); run(x.textContent); })); };
  const ready = s => { const b = $(s); return b && !b.hidden && !b.disabled ? b : null; };
  function act(c) {                                        // '' — получилось, иначе причина
    const v = H.viewer, need = 'Сначала откройте модель', to3d = () => { if (!v) return false; if (H.tab !== '3d') H.showTab('3d'); return true; };
    switch (c.do) {
      case 'go': location.href = c.arg; return '';
      case 'back': if (H.isFull()) H.setFull(false); else history.back(); return '';
      case 'full': H.setFull(c.arg); return '';
      case 'theme': H.setTheme(c.arg); return '';
      case 'find': {
        const { where, q } = c.arg;
        if (where !== 'work' && v && !H.client && $('#pSearch')) { H.showTab('parts'); const i = $('#pSearch'); i.value = q; i.dispatchEvent(new Event('input')); return ''; }
        if (where === 'part') return need;
        const i = $('#mSearch'); if (i) { i.value = q; i.dispatchEvent(new Event('input')); i.scrollIntoView({ block: 'center' }); return ''; }
        if (!H.me) return 'Сначала войдите в аккаунт'; location.href = './?my=1&q=' + encodeURIComponent(q); return '';
      }
      case 'tab': if (!v) return c.arg === 'cut' ? (location.href = './?cut=1', '') : need; if (H.client && c.arg !== '3d') return 'По этой ссылке открыт только 3D'; if (c.arg === 'smeta' && !H.canSmeta()) return 'Смета доступна в своих моделях'; H.showTab(c.arg); return '';
    }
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
  function run(text) {
    const c = parse(text);
    if (!c) return show('Не понял: «' + text + '»', 'Скажите, например: «открой фасады», «вид спереди», «открой раскрой»', 6000);
    if (c.do === 'help') return help();
    if (c.do === 'no') return show(c.say, '', 5000);
    const say = c.do === 'find' ? 'Ищу: ' + c.arg.raw : c.say; let bad = ''; try { bad = act(c); } catch (e) { console.warn('voice', e); bad = 'Не получилось'; }
    show(bad || '✓ ' + say, '«' + text + '»', bad ? 5000 : 2600);
  }
  const ERR = { mic: 'Разрешите микрофон: настройки телефона → Приложения → KONTUR → Разрешения', 'not-allowed': 'Разрешите микрофон для сайта в настройках браузера', 'service-not-allowed': 'Распознавание речи выключено в этом браузере', 'audio-capture': 'Микрофон не найден', network: 'Для распознавания нужен интернет', 'no-speech': 'Ничего не услышал. Нажмите микрофон ещё раз', app: 'На телефоне нет распознавания речи. Установите или включите приложение Google', lang: 'Служба речи телефона не знает русский язык', busy: 'Микрофон занят другим приложением' };
  const end = () => { clearTimeout(mute); live = false; rec = null; btn.classList.remove('on'); box.classList.remove('live'); };
  const heard = (text, final) => { if (done) return; clearTimeout(mute); if (final) { done = true; end(); if (inApp) mem(true); run(text); } else show(text || 'Слушаю…', 'Говорите команду'); };
  const fail = k => { if (done) return; done = true; end(); if (k === 'aborted') { box.hidden = true; return; } if (inApp && huawei()) { mem(false); return type((k === 'no-speech' ? 'Ничего не услышал' : ERR[k] && k !== 'app' ? ERR[k] : 'Телефон не распознал речь') + '. ' + SAY); } show(ERR[k] || 'Не получилось распознать речь', '', 6000); };
  window.konturVoice = (type, text) => { if (!live) return; if (type === 'part') heard(text, false); else if (type === 'final') heard(text, true); else fail(text); };
  function stop() { if (!live) return; if (native()) { try { KA().stopListen(); } catch { /* */ } fail('aborted'); } else if (rec) { const r = rec; fail('aborted'); try { r.abort(); } catch { /* */ } } }
  function start(again) {
    if (inApp && !native()) { if (!huawei()) return H.toast('Голосовое управление есть в новой версии приложения: «Профиль → Проверить обновление»', 5000); if (asked || !H.update) return type('В вашей версии приложения голоса нет, обновите её: «Профиль → Проверить обновление». ' + SAY); asked = true; return H.update(); }
    if (inApp && huawei() && !again && !mem()) return type(SAY);   // Huawei: строка сразу, пока голос хоть раз не сработал
    done = false; live = true; btn.classList.add('on'); show('Слушаю…', 'Например: «открой фасады», «вид спереди», «найди кухню»');
    if (native()) { mute = setTimeout(() => { if (!live || document.hidden) return; try { KA().stopListen(); } catch { /* */ } fail('other'); }, 20000); try { KA().listen(); } catch { fail('app'); } return; }
    const r = rec = new SR(); r.lang = 'ru-RU'; r.interimResults = true; r.maxAlternatives = 3; r.continuous = false; let last = '';
    r.onresult = e => { if (rec !== r) return; const x = e.results[e.results.length - 1], alt = [...x].map(a => a.transcript.trim()); last = alt[0] || last; heard(x.isFinal ? alt.find(a => parse(a)) || alt[0] : alt[0], x.isFinal); };
    r.onerror = e => { if (rec === r) fail(e.error); }; r.onend = () => { if (rec === r) { if (last) heard(last, true); else fail('no-speech'); } };
    try { r.start(); } catch { fail('service-not-allowed'); }
  }
  btn.onclick = () => live ? stop() : start();
  box.onclick = e => { const k = e.target.closest('[data-v]'); if (!k) return; stop(); box.hidden = true; if (k.dataset.v === 'mic') return start(true); if (k.dataset.v === 'help') help(); };
  addEventListener('keydown', e => { if (e.key === 'Escape' && live) { e.stopPropagation(); stop(); } }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && !native()) stop(); });
}
