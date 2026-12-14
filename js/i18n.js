// PROFI3D — языки интерфейса: русский (исходный), қазақша, English.
// Переводятся только надписи интерфейса (кнопки, заголовки, подсказки) по точному совпадению
// с исходным русским текстом; названия деталей, материалов и моделей из Базиса не трогаем.
// Язык хранится в localStorage ('profi3d-lang').

const D = {
  // шапка, вкладки
  'Войти': ['Кіру', 'Sign in'],
  'Поделиться': ['Бөлісу', 'Share'],
  'Аккаунт': ['Аккаунт', 'Account'],
  'Уведомления': ['Хабарландырулар', 'Notifications'],
  'Поддержка — написать нам': ['Қолдау — бізге жазыңыз', 'Support — write to us'],
  'Справка — как пользоваться просмотрщиком': ['Анықтама — қалай пайдалану керек', 'Help — how to use the viewer'],
  'Светлая / тёмная тема': ['Ашық / күңгірт тақырып', 'Light / dark theme'],
  'Язык интерфейса': ['Интерфейс тілі', 'Interface language'],
  'Детали': ['Бөлшектер', 'Parts'],
  'Спецификация': ['Спецификация', 'Specification'],
  'Смета': ['Смета', 'Estimate'],
  'Сборка': ['Құрастыру', 'Assembly'],
  'Чек-лист': ['Чек-парақ', 'Checklist'],
  'Бирки': ['Белгілер', 'Labels'],
  // 3D-панель
  'Все': ['Барлығы', 'All'],
  'Все блоки': ['Барлық блоктар', 'All blocks'],
  'Блок': ['Блок', 'Block'],
  'Показать все детали, сбросить вид': ['Барлық бөлшекті көрсету, көріністі қалпына келтіру', 'Show all parts, reset view'],
  'Спереди': ['Алдынан', 'Front'],
  'Сбоку': ['Бүйірінен', 'Side'],
  'Сверху': ['Жоғарыдан', 'Top'],
  'Цвет': ['Түс', 'Color'],
  'Рентген': ['Рентген', 'X-ray'],
  'Обычный вид в цвете': ['Түсті қалыпты көрініс', 'Normal color view'],
  'Ещё инструменты': ['Басқа құралдар', 'More tools'],
  'Вид': ['Көрініс', 'View'],
  'Ещё': ['Тағы', 'More'],
  'Что показывать: присадка, фурнитура, тени, сетка, подсветка, стены': ['Не көрсету: тесіктер, фурнитура, көлеңке, тор, жарық, қабырғалар', 'What to show: holes, hardware, shadows, grid, lighting, walls'],
  'Размеры: авторазмеры, внутренние размеры без фасадов, посадка на замер': ['Өлшемдер: автоөлшемдер, қасбетсіз ішкі өлшемдер, өлшеу бойынша орнату', 'Dimensions: auto dimensions, inner dimensions without fronts, fit to site measurements'],
  'Заметки, скриншот': ['Жазбалар, скриншот', 'Notes, screenshot'],
  'Скрипт': ['Скрипт', 'Script'],
  'Скачать скрипт выгрузки моделей из Базиса на сайт': ['Базистен сайтқа модельдерді жүктеу скриптін жүктеп алу', 'Download the script that uploads models from Bazis to the site'],
  'Открыть': ['Ашу', 'Open'],
  'Закрыть': ['Жабу', 'Close'],
  'Объекты': ['Нысандар', 'Objects'],
  'Заметки': ['Ескертпелер', 'Notes'],
  'Присадка': ['Тесіктер', 'Drilling'],
  'Фурнитура': ['Фурнитура', 'Hardware'],
  'Тени': ['Көлеңке', 'Shadows'],
  'Сетка': ['Тор', 'Grid'],
  'Подиум': ['Подиум', 'Podium'],
  'Цвет неона (тёмная тема)': ['Неон түсі (қараңғы тақырып)', 'Neon colour (dark theme)'],
  'Подсветка': ['Жарық', 'Lighting'],
  'Авторазмеры': ['Автоөлшемдер', 'Auto dims'],
  'Скрыть фасады': ['Қасбеттерді жасыру', 'Hide fronts'],
  'Посадка на замер': ['Өлшем бойынша орнату', 'Fit to room'],
  'Прятать стены': ['Қабырғаны жасыру', 'Hide walls'],
  'Скриншот': ['Скриншот', 'Screenshot'],
  'Разнести': ['Ажырату', 'Explode'],
  'Разнести детали': ['Бөлшектерді ажырату', 'Explode parts'],
  'Показать отверстия': ['Тесіктерді көрсету', 'Show holes'],
  'Показать фурнитуру': ['Фурнитураны көрсету', 'Show hardware'],
  'Тени от направленного света': ['Бағытталған жарықтан көлеңке', 'Shadows from directional light'],
  'Сетка-плоскость (пол)': ['Тор-жазықтық (еден)', 'Grid plane (floor)'],
  'Скрыть или показать блоки и детали': ['Блоктар мен бөлшектерді жасыру/көрсету', 'Hide or show blocks and parts'],
  'Показать всё': ['Барлығын көрсету', 'Show all'],
  'Чтение файла модели…': ['Модель файлын оқу…', 'Reading the model file…'],
  'Построение деталей…': ['Бөлшектерді құру…', 'Building parts…'],
  'Текстуры и материалы…': ['Текстуралар мен материалдар…', 'Textures and materials…'],
  'Фурнитура и крепёж…': ['Фурнитура мен бекіткіштер…', 'Hardware and fasteners…'],
  'Модель готова': ['Модель дайын', 'Model is ready'],
  'Фон страниц': ['Беттердің фоны', 'Page background'],
  'Полоса прокрутки': ['Айналдыру жолағы', 'Scrollbar'],
  'Цвет неона': ['Неон түсі', 'Neon colour'],
  'Загружаем…': ['Жүктелуде…', 'Loading…'],
  'Загрузка…': ['Жүктелуде…', 'Loading…'],
  'Заметки к модели: оставить замечание к модели или к выбранной детали — владелец увидит его в уведомлениях':
    ['Модельге ескертпе: модельге немесе таңдалған бөлшекке ескертпе қалдыру — иесі оны хабарландырудан көреді', 'Model notes: leave a remark on the model or the selected part — the owner will see it in notifications'],
  'Скриншот текущего вида в высоком разрешении (4K, только модель — без интерфейса)':
    ['Ағымдағы көріністің 4K скриншоты (тек модель, интерфейссіз)', 'High-resolution screenshot of the current view (4K, model only — no UI)'],
  // карточка детали
  'Чертёж': ['Сызба', 'Drawing'],
  'Скрыть': ['Жасыру', 'Hide'],
  'Отметить ✓': ['Белгілеу ✓', 'Mark ✓'],
  '✓ есть': ['✓ бар', '✓ done'],
  'Заметка': ['Ескертпе', 'Note'],
  'Показать все': ['Барлығын көрсету', 'Show all'],
  'Только она': ['Тек осы', 'Only this'],
  'Открыть дверь': ['Есікті ашу', 'Open door'],
  'Открыть фасад': ['Фасадты ашу', 'Open front'],
  'Закрыть фасад': ['Фасадты жабу', 'Close front'],
  'Открыть вручную': ['Қолмен ашу', 'Open manually'],
  'Петли': ['Топса', 'Hinges'],
  'Слева': ['Сол жақ', 'Left'],
  'Справа': ['Оң жақ', 'Right'],
  'Снизу': ['Төменнен', 'Bottom'],
  'Угол': ['Бұрыш', 'Angle'],
  'Прозрачный': ['Мөлдір', 'Transparent'],
  'Закрыть дверь': ['Есікті жабу', 'Close door'],
  'Выдвинуть ящик': ['Тартпаны шығару', 'Pull out drawer'],
  'Задвинуть ящик': ['Тартпаны жабу', 'Push in drawer'],
  'Печать': ['Басып шығару', 'Print'],
  'вернуть': ['қайтару', 'undo'],
  // таблицы
  'Имя': ['Аты', 'Name'],
  'Кол.': ['Саны', 'Qty'],
  'Длина': ['Ұзындығы', 'Length'],
  'Ширина': ['Ені', 'Width'],
  'Толщ.': ['Қалың.', 'Thick.'],
  'Материал': ['Материал', 'Material'],
  'Кромка': ['Жиек', 'Edge'],
  'Крепёж': ['Бекіткіш', 'Fasteners'],
  'Обозначение': ['Белгіленуі', 'Code'],
  'Наименование': ['Атауы', 'Name'],
  'Длина, м': ['Ұзындығы, м', 'Length, m'],
  'Размеры': ['Өлшемдер', 'Dimensions'],
  'Отверстия': ['Тесіктер', 'Holes'],
  'Поиск: номер, название, материал': ['Іздеу: нөмір, атау, материал', 'Search: number, name, material'],
  '№ детали или сканер': ['Бөлшек № немесе сканер', 'Part № or scanner'],
  '📷 Сканировать': ['📷 Сканерлеу', '📷 Scan'],
  'Только недостающие': ['Тек жетіспейтіндер', 'Missing only'],
  'Сбросить': ['Қалпына келтіру', 'Reset'],
  'Показать в 3D': ['3D-да көрсету', 'Show in 3D'],
  'Скачать QR': ['QR жүктеу', 'Download QR'],
  'Копировать': ['Көшіру', 'Copy'],
  'Ссылка для клиента': ['Клиентке сілтеме', 'Client link'],
  'Для клиента': ['Клиентке', 'For client'],
  'Для цеха': ['Цехқа', 'For workshop'],
  // главная и списки
  'Мои работы': ['Менің жұмыстарым', 'My projects'],
  'Мои': ['Менікі', 'Mine'],
  'Авторазмеры': ['Автоөлшемдер', 'Auto dimensions'],
  'Общие габариты': ['Жалпы габариттер', 'Overall dimensions'],
  'По шкафам': ['Шкафтар бойынша', 'Per cabinet'],
  'Размер цифр': ['Сандар өлшемі', 'Text size'],
  'Цвет размеров': ['Өлшемдер түсі', 'Dimension color'],
  'Линейка': ['Сызғыш', 'Ruler'],
  'Рендер': ['Рендер', 'Render'],
  'Габариты': ['Габариттер', 'Overall'],
  'Между полками': ['Сөрелер арасы', 'Between shelves'],
  'Посадка': ['Орнату', 'Fit'],
  'Удалить все уведомления': ['Барлық хабарландыруларды жою', 'Delete all notifications'],
  'Линейка вкл.': ['Сызғыш қосулы', 'Ruler on'],
  'Очистить': ['Тазалау', 'Clear'],
  'Щёлкните две точки на модели — появится размер между ними. Точка прилипает к углам деталей. Esc — отменить.': ['Модельдегі екі нүктені басыңыз — арасындағы өлшем шығады. Нүкте бөлшек бұрыштарына жабысады. Esc — болдырмау.', 'Click two points on the model to see the distance between them. Points snap to part corners. Esc cancels.'],
  'Размеры: общие и по шкафам, внутренние, посадка на замер, линейка, размер и цвет цифр': ['Өлшемдер: жалпы және шкафтар бойынша, ішкі, өлшеу бойынша орнату, сызғыш, сандар өлшемі мен түсі', 'Dimensions: overall and per cabinet, inner, site fit, ruler, text size and color'],
  'Замер мышью: щёлкните две точки на модели': ['Тінтуірмен өлшеу: модельдегі екі нүктені басыңыз', 'Measure with the mouse: click two points on the model'],
  'Удалить все замеры': ['Барлық өлшемдерді жою', 'Remove all measurements'],
  'Общие габариты всего изделия': ['Бүкіл бұйымның жалпы габариттері', 'Overall dimensions of the whole product'],
  'Габариты каждого шкафа на его лицевой стороне': ['Әр шкафтың габариттері оның алдыңғы жағында', 'Each cabinet’s dimensions on its front'],
  'Размер цифр и линий': ['Сандар мен сызықтар өлшемі', 'Text and line size'],
  'Как обычно: красные, синие, зелёные': ['Әдеттегідей: қызыл, көк, жасыл', 'Default: red, blue, green'],
  'Работы пользователей': ['Пайдаланушылардың жұмыстары', 'Users’ projects'],
  'Пользователи пока ничего не выгрузили.': ['Пайдаланушылар әлі ештеңе жүктемеді.', 'Users have not uploaded anything yet.'],
  'Работы': ['Жұмыстар', 'Projects'],
  'Все папки': ['Барлық қалталар', 'All folders'],
  'открыть папку': ['қалтаны ашу', 'open folder'],
  'Пока нет моделей.': ['Әзірге модельдер жоқ.', 'No models yet.'],
  'Нет моделей': ['Модельдер жоқ', 'No models'],
  'Пусто': ['Бос', 'Empty'],
  'Ничего не найдено.': ['Ештеңе табылмады.', 'Nothing found.'],
  'Поиск по названию или заказу': ['Атау немесе тапсырыс бойынша іздеу', 'Search by name or order'],
  'Скачать скрипт для Базиса': ['Базис үшін скриптті жүктеу', 'Download the Bazis script'],
  'Скрипт для Базиса': ['Базис скрипті', 'Bazis script'],
  'Скрипт выгрузки для Базиса': ['Базистен экспорттау скрипті', 'Bazis export script'],
  'Мебель из Базиса': ['Базистен жиһаз', 'Furniture from Bazis'],
  'Просмотр модели': ['Модельді қарау', 'Model view'],
  'Модель не найдена': ['Модель табылмады', 'Model not found'],
  'Ссылка недействительна': ['Сілтеме жарамсыз', 'Link is invalid'],
  'Возможно, нужно войти.': ['Мүмкін, кіру қажет.', 'You may need to sign in.'],
  '← Мои работы': ['← Менің жұмыстарым', '← My projects'],
  '← Все модели': ['← Барлық модельдер', '← All models'],
  '← На главную': ['← Басты бетке', '← Home'],
  '← Назад': ['← Артқа', '← Back'],
  'Выгрузите модель скриптом PROFI3D — и она на сайте: 3D для клиента, детали, чертежи с присадкой, бирки с QR и чек-лист для цеха.':
    ['Модельді PROFI3D скриптімен экспорттаңыз — ол сайтта: клиентке 3D, бөлшектер, тесік сызбалары, QR белгілері және цехқа чек-парақ.', 'Export the model with the PROFI3D script and it is online: 3D for the client, parts, drilling drawings, QR labels and a workshop checklist.'],
  // аккаунт
  'Вход': ['Кіру', 'Sign in'],
  'Регистрация': ['Тіркелу', 'Sign up'],
  'Логин': ['Логин', 'Login'],
  'Пароль': ['Құпиясөз', 'Password'],
  'Почта': ['Пошта', 'Email'],
  '(по желанию, для сброса пароля)': ['(қалауыңызша, құпиясөзді қалпына келтіру үшін)', '(optional, for password reset)'],
  'Забыли пароль?': ['Құпиясөзді ұмыттыңыз ба?', 'Forgot password?'],
  'Создать аккаунт': ['Аккаунт ашу', 'Create account'],
  'Вход в PROFI3D': ['PROFI3D-ге кіру', 'Sign in to PROFI3D'],
  'Регистрация в PROFI3D': ['PROFI3D-де тіркелу', 'Sign up for PROFI3D'],
  'Вход в аккаунт': ['Аккаунтқа кіру', 'Sign in'],
  'Выйти': ['Шығу', 'Sign out'],
  'Управление': ['Басқару', 'Admin'],
  'Профиль и бренд': ['Профиль және бренд', 'Profile and brand'],
  'Сменить пароль': ['Құпиясөзді ауыстыру', 'Change password'],
  'Новый пароль': ['Жаңа құпиясөз', 'New password'],
  'Повторите пароль': ['Құпиясөзді қайталаңыз', 'Repeat password'],
  'Сброс пароля': ['Құпиясөзді қалпына келтіру', 'Password reset'],
  'Почта для восстановления': ['Қалпына келтіру поштасы', 'Recovery email'],
  'Добавить почту для сброса': ['Қалпына келтіру поштасын қосу', 'Add recovery email'],
  'Сохранить': ['Сақтау', 'Save'],
  'Убрать': ['Алып тастау', 'Remove'],
  'Загрузить логотип': ['Логотип жүктеу', 'Upload logo'],
  'нет логотипа': ['логотип жоқ', 'no logo'],
  'Ваше имя': ['Сіздің атыңыз', 'Your name'],
  'Название компании (бренд)': ['Компания атауы (бренд)', 'Company name (brand)'],
  'Пароли не совпадают': ['Құпиясөздер сәйкес емес', 'Passwords do not match'],
  'Аккаунт также создаёт скрипт PROFI3D в Базисе после выгрузки.': ['Аккаунтты экспорттан кейін Базистегі PROFI3D скрипті де жасайды.', 'The PROFI3D script in Bazis can also create an account after export.'],
  // заметки, уведомления, поддержка
  'Заметки к модели': ['Модельге ескертпелер', 'Model notes'],
  'Оставить заметку': ['Ескертпе қалдыру', 'Leave a note'],
  'Например: эту полку сделать на 50 мм ниже': ['Мысалы: бұл сөрені 50 мм төмен жасау', 'E.g.: make this shelf 50 mm lower'],
  'Заметок пока нет. Напишите первую — владелец модели увидит её в уведомлениях.': ['Әзірге ескертпелер жоқ. Біріншісін жазыңыз — модель иесі оны хабарландырудан көреді.', 'No notes yet. Write the first one — the model owner will see it in notifications.'],
  'Пока ничего нет. Здесь появятся заметки к вашим моделям и ответы поддержки.': ['Әзірге ештеңе жоқ. Мұнда модельдеріңізге ескертпелер мен қолдау жауаптары шығады.', 'Nothing yet. Notes on your models and support replies will appear here.'],
  'Поддержка': ['Қолдау', 'Support'],
  'Вопрос, ошибка или пожелание — напишите, администратор ответит.': ['Сұрақ, қате немесе тілек — жазыңыз, әкімші жауап береді.', 'A question, a bug or a wish — write to us and an admin will reply.'],
  'Как с вами связаться': ['Сізбен қалай байланысуға болады', 'How to contact you'],
  '(телефон, Telegram или почта — по желанию)': ['(телефон, Telegram немесе пошта — қалауыңызша)', '(phone, Telegram or email — optional)'],
  'Сообщение': ['Хабарлама', 'Message'],
  'Отправить': ['Жіберу', 'Send'],
  'Ответить': ['Жауап беру', 'Reply'],
  'Ответ:': ['Жауап:', 'Reply:'],
  'Удалить': ['Жою', 'Delete'],
  'Обращений пока нет.': ['Әзірге өтініштер жоқ.', 'No requests yet.'],
  'новое': ['жаңа', 'new'],
  'отвечено': ['жауап берілді', 'answered'],
  // админ
  'Администратор': ['Әкімші', 'Administrator'],
  'всего заходов': ['барлық кіру', 'total visits'],
  'сегодня': ['бүгін', 'today'],
  'пользователей': ['пайдаланушы', 'users'],
  'моделей': ['модель', 'models'],
  'Заходы по дням': ['Күндер бойынша кіру', 'Visits by day'],
  'Поиск по логину или почте': ['Логин немесе пошта бойынша іздеу', 'Search by login or email'],
  'Поиск по названию, заказу или логину': ['Атау, тапсырыс немесе логин бойынша іздеу', 'Search by name, order or login'],
  'это вы': ['бұл сіз', 'this is you'],
  'админ': ['әкімші', 'admin'],
  'заблокирован': ['бұғатталған', 'blocked'],
  'Заблокировать': ['Бұғаттау', 'Block'],
  'Разблокировать': ['Бұғаттан шығару', 'Unblock'],
  'Сделать админом': ['Әкімші ету', 'Make admin'],
  'Снять админа': ['Әкімшіліктен алу', 'Remove admin'],
  'Нет доступа': ['Рұқсат жоқ', 'No access'],
  'Нужны права администратора.': ['Әкімші құқығы қажет.', 'Administrator rights required.'],
  'Как пользоваться': ['Қалай пайдалану керек', 'How to use'],
};
const LANGS = ['ru', 'kk', 'en'];
const LABEL = { ru: 'RU', kk: 'KZ', en: 'EN' };
let lang = 'ru';
try { lang = localStorage.getItem('profi3d-lang') || 'ru'; } catch { /* ok */ }
if (!LANGS.includes(lang)) lang = 'ru';

const SKIP = 'script,style,textarea,#canvas,#title,.plist .nm,.otree,.cm,.cn,.chip,.mname';
const tr = ru => {
  const k = ru.trim(); if (!k) return null;
  const row = D[k]; if (!row) return null;
  const t = row[lang === 'kk' ? 0 : 1];
  return ru.replace(k, t);
};
// Текстовый узел: помним исходный русский текст, чтобы переключать язык туда-обратно.
function doText(n) {
  if (n.__tr !== undefined && n.nodeValue === n.__tr) { /* наш перевод — исходник в __ru */ }
  else n.__ru = n.nodeValue;
  const src = n.__ru;
  const t = lang === 'ru' ? src : (tr(src) || src);
  if (n.nodeValue !== t) n.nodeValue = t;
  n.__tr = t;
}
function doAttr(el, a) {
  const key = '__ru_' + a, keyT = '__tr_' + a, v = el.getAttribute(a);
  if (v == null) return;
  if (!(el[keyT] !== undefined && v === el[keyT])) el[key] = v;
  const t = lang === 'ru' ? el[key] : (tr(el[key]) || el[key]);
  if (v !== t) el.setAttribute(a, t);
  el[keyT] = t;
}
function walk(root) {
  if (root.nodeType === 3) { if (!(root.parentElement && root.parentElement.closest(SKIP))) doText(root); return; }
  if (root.nodeType !== 1 || root.closest(SKIP)) return;
  for (const a of ['title', 'placeholder', 'data-in', 'data-up']) if (root.hasAttribute(a)) doAttr(root, a);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: n => n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  let n = tw.nextNode();
  while (n) {
    if (n.nodeType === 3) doText(n);
    else for (const a of ['title', 'placeholder', 'data-in', 'data-up']) if (n.hasAttribute(a)) doAttr(n, a);
    n = tw.nextNode();
  }
}
let busy = false;
const mo = new MutationObserver(recs => {
  if (busy || lang === 'ru') return;
  busy = true;
  try {
    for (const r of recs) {
      if (r.type === 'childList') r.addedNodes.forEach(walk);
      else if (r.type === 'characterData') walk(r.target);
      else if (r.type === 'attributes') walk(r.target);
    }
  } finally { busy = false; }
});

export function setLang(l) {
  lang = LANGS.includes(l) ? l : 'ru';
  try { localStorage.setItem('profi3d-lang', lang); } catch { /* ok */ }
  document.documentElement.lang = lang;
  busy = true; try { walk(document.body); } finally { busy = false; }
  const b = document.getElementById('langBtn'); if (b) b.textContent = LABEL[lang];
}
export function initI18n() {
  const b = document.getElementById('langBtn');
  if (b) {
    b.textContent = LABEL[lang];
    b.onclick = () => setLang(LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length]);
  }
  mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
  if (lang !== 'ru') setLang(lang);
}
export const getLang = () => lang;
