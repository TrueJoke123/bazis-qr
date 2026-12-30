// «Чертёж»: кнопки по бокам листа и работа мышью и пальцем. Слева — инструменты (добавить вид, разрез, увеличенное место, лист, отменить),
// справа — настройки. Нажатый вид выбирается, тянется и меняет размер за угол. Данные и перерисовка — api из js/drawsheet.js.
import { ISO } from './planview.js';
import { CT, CTN } from './assembly.js';
import { SCALES, VIEWS, CUTS, LET, COLORS, FMT } from './drawsheet.js';

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), n2 = v => +v.toFixed(2);
const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  undo: ic('<path d="M9 7 4.5 11.5 9 16M5 11.500h9a5 5 0 0 1 0 10h-3"/>'), redo: ic('<path d="M15 7l4.500 4.500L15 16M19 11.500h-9a5 5 0 0 0 0 10h3"/>'),
  view: ic('<rect x="3.500" y="4" width="17" height="16" rx="1"/><path d="M12 4v16M3.500 12h17"/>'), iso: ic('<path d="M12 3 4 7.500v9l8 4.500 8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>'),
  ex: ic('<path d="M9 9h6v6H9zM12 6V2.500M12 21.500V18M6 12H2.500M21.500 12H18M10.500 4 12 2.500 13.500 4M10.500 20l1.500 1.500 1.500-1.500M4 10.500 2.500 12 4 13.500M20 10.500l1.500 1.500-1.500 1.500"/>'),
  cut: ic('<path d="M12 2.500v19" stroke-dasharray="5 2 1 2"/><path d="M4 7h5M4 17h5M15 7h5v10h-5"/>'), zoom: ic('<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5.500 5.500M10.500 7.500v6M7.500 10.500h6"/>'),
  ren: ic('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 5"/>'), sheet: ic('<path d="M6 3h9l4 4v14H6zM12.500 10v7M9 13.500h7"/>'), back: ic('<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z"/>'), del: ic('<path d="M5 7h14M10 7V4h4v3M7 7l1 14h8l1-14M10.500 11v6M13.500 11v6"/>'),
  page: ic('<path d="M6 3h9l4 4v14H6zM15 3v4h4"/>'), sel: ic('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><path d="M9 12h6M12 9v6"/>'), style: ic('<path d="M12 3a9 9 0 1 0 0 18c1.400 0 2-.8 2-1.800 0-1.300-1.200-1.600-1.200-2.700 0-.9.8-1.500 1.800-1.500H17a4 4 0 0 0 4-4c0-4.400-4-8-9-8z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="7.500" r="1"/>'),
  dims: ic('<path d="M3 17h18M3 13v8M21 13v8M6 14.500 3 17l3 2.500M18 14.500l3 2.500-3 2.500M8 4h8v6H8z"/>'), call: ic('<path d="M4 20 11 9h9M4 20h.01"/><circle cx="4.500" cy="19.500" r="1.500"/><path d="M12.500 5.500h6"/>'), open: ic('<rect x="4" y="3" width="16" height="18"/><path d="M4 3l16 9L4 21"/>'),
  col: ic('<path d="M12 3s6.500 7 6.500 11.500a6.500 6.500 0 0 1-13 0C5.500 10 12 3 12 3z"/>'), txt: ic('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
};
const opts = (l, c) => l.map(([v, t]) => `<option value="${v}"${String(v) === String(c ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
const STYLES = [['line', 'Чёрно-белый'], ['color', 'В цвете'], ['half', 'В цвете полупрозрачный'], ['halfc', 'Полупрозрачный (линии как в 3D)']];
const EX = [[0, 'Нет'], [0.25, 'Немного'], [0.5, 'Средне'], [0.8, 'Сильно'], [1.2, 'Очень сильно']];
const ISOS = Object.entries(ISO).map(([k, v]) => [k, v[0]]);

export function drawTools(api) {
  const { root, UI, cfg, A, R, sheets, blocks, rnd, meta, asm, near, sc, again, commit, freeze, resize, setK, uid, nameOf, per } = api, p = A.p, C = A.C, $ = q => root.querySelector(q);
  const it = () => (A.items || []).find(q => q.x.id === UI.v), num = v => v === '' ? '' : isNaN(+v) ? v : +v;
  const LEFT = [['undo', I.undo, 'Отменить', 'Отменить последнее действие (Ctrl+Z)', !UI.undo.length], ['redo', I.redo, 'Вернуть', 'Вернуть отменённое (Ctrl+Y)', !UI.redo.length], ['views', I.view, 'Виды', 'Какие виды стоят на листе'], ['iso', I.iso, '3D-вид', 'Добавить 3D-вид'], ['ex', I.ex, 'Взрыв', 'Добавить взрыв-схему'], ['cut', I.cut, 'Разрезы', 'Добавить и настроить разрезы'],
    ['zoom', I.zoom, 'Увеличить', 'Увеличить место: обведите его на виде'], ['ren', I.ren, 'Рендер', 'Рендер на листе'], ['sheet', I.sheet, 'Лист', 'Добавить лист'], ['back', I.back, 'Расставить', 'Расставить виды заново', !Object.keys(p.pos).length], ['del', I.del, 'Убрать', 'Убрать выбранный вид', !UI.v]];
  const RIGHT = [['sel', I.sel, 'Вид', 'Настройки выбранного вида'], ['page', I.page, 'Лист', 'Бумага, ориентация, масштаб, штамп'], ['style', I.style, 'Стиль', 'Стиль видов, фасады, стены'], ['dims', I.dims, 'Размеры', 'Размеры, внутренние размеры, посадка на замер'], ['call', I.call, 'Выноски', 'Выноски на детали, фурнитуру и блоки'], ['open', I.open, 'Открывание', 'Показать, куда открываются фасады'], ['txt', I.txt, 'Подписи', 'Подписи видов, конструктор и связь'], ['col', I.col, 'Цвета', 'Цвет надписей, разрезов и символов']];
  const tl = $('.dw-tl'), tr = $('.dw-tr'), pn = $('.dw-pn');
  const bars = () => {
    const b = l => ([k, i, t, h, dis]) => `<button type="button" data-t="${k}" title="${h}" aria-label="${h}"${(l ? UI.panel === k || UI.tool === k : UI.panel === k || (k === 'open' && C.opn)) ? ' class="on"' : ''}${(k === 'del' ? !UI.v : dis) ? ' disabled' : ''}>${i}<span>${t}</span></button>`;
    tl.innerHTML = LEFT.map(b(1)).join(''); tr.innerHTML = RIGHT.map(b(0)).join('');
  };
  const chk = (k, t, h = '') => `<label class="chk"${h ? ` title="${h}"` : ''}><input type="checkbox" data-c="${k}"${C[k] ? ' checked' : ''}> ${t}</label>`, selc = (k, t, l) => `<label>${t} <select data-g="${k}">${opts(l, C[k])}</select></label>`;
  const VTX = q => p.cap[q.x.id] || q.x.t || (q.x.who ? 'Конструктор' : ''), vname = q => q.x.zoom ? 'Место ' + q.x.L : VTX(q);

  const PANEL = {
    sel: () => {
      const q = it(); if (!q) return `<h3>Вид</h3><p class="muted">Нажмите на вид на листе — здесь появятся его настройки.</p><div class="dw-l0">${(A.items || []).map(o => `<button type="button" data-pick="${o.x.id}">${esc(vname(o))}</button>`).join('')}</div>`;
      const x = q.x, id = x.id, s = x.s || (x.zoom && x.src.x.s), isIso = !!x.iso;
      return `<h3>${esc(vname(q))}</h3>
        ${x.who ? '' : `<label>Подпись <input type="text" data-cap="${id}" maxlength="80" value="${esc(p.cap[id] || '')}" placeholder="${esc(x.t)}"></label>`}
        <div class="dw-pm"><span>Размер</span><button type="button" data-rs="0.9" aria-label="Меньше">－</button><button type="button" data-rs="1.1" aria-label="Больше">＋</button>${q.k ? `<select data-vs="${id}" aria-label="Масштаб вида">${opts([['', x.zoom ? 'Подобрать' : 'Как у листа'], ...[...new Set([...SCALES, ...(p.vs[id] ? [+p.vs[id]] : [])])].sort((a, b) => a - b).map(N => [N, sc(N)])], p.vs[id] || '')}</select>` : ''}</div>
        ${s && !x.zoom ? `<label>Стиль <select data-st="${id}">${opts([['', 'Как у листа'], ...STYLES], p.st[id] || '')}</select></label>` : ''}
        ${isIso ? `<label>Откуда смотреть <select data-iv="${id}">${opts(ISOS, x.view)}</select></label><label>Взрыв-схема <select data-ie="${id}">${opts([...EX, ...(x.ex && !EX.some(e => e[0] === x.ex) ? [[x.ex, x.ex]] : [])], x.ex || 0)}</select></label>` : ''}
        ${s && !x.zoom && (C.cp || C.ch || C.cb) ? `<label class="chk"><input type="checkbox" data-cl="${id}"${A.hasCall(x) ? ' checked' : ''}> Выноски на этом виде</label>` : ''}
        ${s && !x.zoom && !isIso ? `<label class="chk"><input type="checkbox" data-nd="${id}"${p.nd[id] ? '' : ' checked'}> Размеры на этом виде</label>` : ''}
        ${x.cut ? cutRow(+id.slice(1)) : ''}
        <div class="dw-l0"><button type="button" data-up="1" title="Поверх остальных видов">Поверх других</button><button type="button" data-del="1">Убрать с листа</button></div>`;
    },
    page: () => `<h3>${esc(nameOf(UI.s))}</h3>
      <label>Название листа <input type="text" id="dwName" maxlength="40" value="${esc(p.name || '')}" placeholder="Лист ${UI.s + 1}"></label>
      <label>Бумага <select data-g="fmt">${opts(Object.entries(FMT).reverse().map(([k, v]) => [k, `${k.replace('A', 'А')} (${v[0]} × ${v[1]})`]), C.fmt)}</select></label>
      <label>Ориентация <select data-g="ori">${opts([['', 'Альбомная'], ['p', 'Книжная']], C.ori)}</select></label>
      <label>Масштаб <select data-p="sc">${opts([['', `Подобрать (${+p.sc ? 'авто' : sc(A.N)})`], ...SCALES.map(N => [N, sc(N)])], p.sc)}</select></label>
      <label>Штамп <select data-g="stamp">${opts([['gost', 'ГОСТ 2.104, форма 1'], ['simple', 'Простой'], ['own', 'Свой (картинка)'], ['none', 'Без штампа']], C.stamp)}</select></label>
      ${C.stamp === 'own' ? `<label class="btn dw-up">${cfg.own ? 'Заменить картинку' : 'Загрузить свой штамп'}<input type="file" id="dwOwn" accept="image/*" hidden></label>${cfg.own ? `<label>Ширина, мм <input type="number" data-g="ow" min="40" max="400" value="${cfg.ow || 185}"></label>` : ''}` : ''}
      ${blocks.length > 1 ? `<label>Что чертить <select data-p="what">${opts([['', 'Всё изделие'], ...blocks.map(b => [b, b])], p.what)}</select></label>` : ''}
      <label>Перёд изделия <select data-p="face">${opts([[0, 'Определить самому'], [1, 'Правая сторона'], [2, 'Задняя сторона'], [3, 'Левая сторона']], +p.face || 0)}</select></label>${chk('qr', 'QR на 3D-модель')}`,
    style: () => `<h3>Стиль видов</h3><div class="dw-rad">${STYLES.map(([k, t]) => `<button type="button" data-sty="${k}" class="${C.mode === k ? 'on' : ''}" aria-pressed="${C.mode === k}">${t}</button>`).join('')}</div>${C.mode === 'line' ? chk('isoC', '3D-виды в цвете') : ''}${chk('fac', 'Фасады')}${chk('hw', 'Ручки, ножки, профили')}
      ${selc('walls', 'Стены и пол', [['auto', A.inf && A.inf.walls ? 'Из модели' : 'Условные (в модели стен нет)'], ['line', 'Условные линии'], ['no', 'Не показывать']])}<p class="muted">Свой стиль у отдельного вида: нажмите на него и откройте «Вид».</p>`,
    dims: () => `<h3>Размеры</h3>${selc('dims', 'Снаружи', [['all', 'Габариты и шкафы'], ['gab', 'Только габариты'], ['no', 'Без размеров']])}${chk('inner', 'Внутренние размеры', 'Проёмы между стойками и полками')}${C.inner && C.fac ? '<p class="muted">Внутренние размеры стоят на виде спереди и на разрезах. Спереди их лучше видно без фасадов: «Стиль» → «Фасады».</p>' : ''}
      ${chk('fit', 'Посадка на замер', 'Зазоры до стен, пола и потолка')}${C.fit && !(A.inf && A.inf.walls) ? '<p class="muted">В этой модели нет стен помещения, поэтому зазоры показать не на чем.</p>' : C.fit && C.walls !== 'auto' ? '<p class="muted">Включите «Стиль» → «Стены и пол» → «Из модели».</p>' : ''}
      ${selc('dend', 'Концы линий', [['tick', 'Засечки'], ['arrow', 'Стрелки'], ['dot', 'Точки'], ['none', 'Без знаков']])}${selc('dlin', 'Линии', [['thin', 'Тонкие'], ['bold', 'Жирные'], ['dash', 'Пунктир']])}${selc('dpos', 'Цифры', [['over', 'Над линией'], ['mid', 'В линии']])}${selc('tz', 'Размер надписей', [70, 85, 100, 115, 130, 150].map(v => [v, v + ' %']))}`,
    call: () => `<h3>Выноски</h3>${chk('cp', 'На детали')}${chk('ch', 'На фурнитуру')}${chk('cb', 'На блоки')}${selc('ct', 'У деталей писать', [['n', 'Номер позиции'], ['nt', 'Номер и название'], ['t', 'Название']])}
      ${C.cp || C.ch || C.cb ? `<b>На каких видах</b>${(A.items || []).filter(q => q.x.s && !q.x.zoom).map(q => `<label class="chk"><input type="checkbox" data-cl="${q.x.id}"${A.hasCall(q.x) ? ' checked' : ''}> ${esc(vname(q))}</label>`).join('')}<p class="muted">Одинаковые детали и фурнитура подписаны один раз. Выноски занимают место по бокам вида, поэтому масштаб может стать мельче.</p>` : ''}`,
    txt: () => `<h3>Подписи</h3>${chk('caps', 'Подписи видов')}${(A.items || []).filter(q => !q.x.who).map(q => `<label>${esc(q.x.zoom ? 'Место ' + q.x.L : q.x.t)} <input type="text" data-cap="${q.x.id}" maxlength="80" value="${esc(p.cap[q.x.id] || '')}" placeholder="${esc(q.x.t)}"></label>`).join('')}
      <h3>Конструктор и связь</h3>${chk('wh', 'Показать на листе')}<label>Имя конструктора <input type="text" data-asm="au" maxlength="60" value="${esc(asm.au || '')}"></label>
      ${CTN.map(n => `<div class="dw-ct"><select data-asm="ctk${n}" aria-label="Способ связи">${opts(Object.entries(CT).map(([k, v]) => [k, v[0]]), asm['ctk' + n] || 'tel')}</select><input type="text" data-asm="ctv${n}" maxlength="80" value="${esc(asm['ctv' + n] || '')}" aria-label="Номер или адрес"></div>`).join('')}<p class="muted">Те же имя и связь, что в «Сборочном чертеже».</p>`,
    col: () => `<h3>Цвета</h3>${COLORS.map(([k, t, d]) => `<label class="dw-cl"><input type="color" data-col="${k}" value="${cfg.col[k] || d}"> ${t}${cfg.col[k] ? `<button type="button" data-colx="${k}" title="Вернуть обычный цвет" aria-label="Вернуть обычный цвет">↺</button>` : ''}</label>`).join('')}${Object.keys(cfg.col).length ? '<div class="dw-l0"><button type="button" data-colx="*">Вернуть все цвета</button></div>' : ''}`,
    views: () => `<h3>Виды на листе</h3>${VIEWS.map(([k, t]) => k === 'render' && !rnd.url ? '' : `<label class="chk"><input type="checkbox" data-v0="${k}"${p.off[k] ? '' : ' checked'}> ${t}</label>`).join('')}${p.isos.map((q, i) => `<label class="chk"><input type="checkbox" data-iso="${i}" checked> ${q.ex ? 'Взрыв-схема' : '3D-вид'}: ${esc((ISO[q.v] || ISO.isoR)[0].toLowerCase())}</label>`).join('')}${p.zooms.map((z, i) => `<label class="chk"><input type="checkbox" data-zm="${i}" checked> Увеличенное место ${LET[(p.secs.length + i) % LET.length]}</label>`).join('')}`,
    iso: () => `<h3>Добавить 3D-вид</h3><div class="dw-l0 c1">${ISOS.map(([k, t]) => `<button type="button" data-addiso="${k}">${t}</button>`).join('')}</div>`,
    ex: () => `<h3>Добавить взрыв-схему</h3><p class="muted">Детали раздвинуты в стороны, чтобы было видно, из чего собрано изделие.</p><div class="dw-l0 c1">${EX.slice(1).map(([k, t]) => `<button type="button" data-addex="${k}">${t}</button>`).join('')}</div>`,
    cut: () => `<h3>Разрезы</h3>${p.secs.map((q, i) => cutRow(i)).join('') || '<p class="muted">Разрезов на листе нет.</p>'}${p.secs.length < 8 ? '<div class="dw-l0"><button type="button" id="dwSec">＋ Добавить разрез</button></div>' : ''}`,
    zoom: () => `<h3>Увеличить место</h3><p>${UI.tool === 'zoom' ? 'Обведите нужное место на виде: нажмите и ведите до противоположного угла.' : ''}</p>${selc('zr', 'Рамка', [['circle', 'Круглая'], ['rect', 'Прямоугольная']])}`,
    sheet: () => `<h3>Добавить лист</h3><div class="dw-l0 c1">${[['empty', 'Пустой лист'], ['copy', 'Копия этого листа'], ['inside', 'Внутри: без фасадов, с внутренними размерами'], ['iso', '3D-виды с четырёх сторон'], ['ex', 'Взрыв-схема с выносками'], ['hw', 'Фурнитура: полупрозрачный вид с выносками'], ...(blocks.length > 1 ? [['blocks', `По листу на каждый блок (${blocks.length})`]] : []), ...(rnd.url ? [['render', 'Рендер на весь лист']] : [])].map(([k, t]) => `<button type="button" data-ns="${k}">${t}</button>`).join('')}</div>`,
  };
  function cutRow(i) { const q = p.secs[i]; if (!q) return ''; const c = CUTS.find(o => o[0] === q.v) || CUTS[0], len = Math.round(A.inf[c[2]]), L = LET[i % LET.length]; return `<div class="dw-cr"><b>${L}–${L}</b><button type="button" data-sd="${i}" title="Убрать разрез" aria-label="Убрать разрез">✕</button><select data-sv="${i}" aria-label="Направление">${CUTS.map(o => `<option value="${o[0]}"${o === c ? ' selected' : ''}>${o[1]}</option>`).join('')}</select><input type="range" data-sr="${i}" min="1" max="${len - 1}" value="${Math.round(q.at)}" aria-label="Место разреза"><span><input type="number" data-sa="${i}" min="1" max="${len - 1}" value="${Math.round(q.at)}" aria-label="Место разреза, мм"> мм</span></div>`; }
  const panel = () => {
    const f = PANEL[UI.panel]; pn.hidden = !f; $('.dw-wrap').classList.toggle('pn', !!f); if (!f) return;
    pn.innerHTML = `<button type="button" class="dw-x" aria-label="Закрыть">✕</button>${f()}`; wire();
    // на узком экране панель лежит внизу поверх страницы: поднимаем лист (или выбранный вид) над ней
    if (innerWidth <= 900) setTimeout(() => {
      const s = root.querySelector('.dw-v.sel') || root.querySelector(`.dw-sheet[data-i="${UI.s}"]`); if (!s || pn.hidden) return;
      let box = s.parentElement; while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1)) box = box.parentElement;
      box = box || document.scrollingElement; const r = s.getBoundingClientRect(), end = pn.getBoundingClientRect().top - 8, top = Math.max(0, box.getBoundingClientRect().top, ...[...document.querySelectorAll('header.top, #kTabs')].map(e => e.getBoundingClientRect().bottom)) + 8; if (r.top >= top && r.bottom <= end) return;
      box.scrollBy({ top: r.top - Math.max(top, top + (end - top - r.height) / 2), behavior: 'instant' });
    }, 60);
  };
  const show = k => { UI.panel = k; bars(); panel(); };

  // ---- выбор
  const mark = () => root.querySelectorAll('.dw-v').forEach(el => el.classList.toggle('sel', el.dataset.v === UI.v && +el.closest('.dw-sheet').dataset.i === UI.s));
  const tabs = () => root.querySelectorAll('.dw-tabs [data-sh]').forEach(b => { b.parentElement.classList.toggle('on', +b.dataset.sh === UI.s); b.setAttribute('aria-selected', +b.dataset.sh === UI.s); });
  const pick = (s, v) => { const ch = s !== UI.s; UI.s = s; UI.v = v; if (ch) return api.redraw(); mark(); bars(); if (v) show('sel'); else if (UI.panel === 'sel') show(''); };

  // ---- действия
  const drop = id => {
    if (/^s\d+$/.test(id)) return delCut(+id.slice(1)); if (id === 'who') cfg.wh = false; else if (p.isos.some(q => q.id === id)) { p.isos = p.isos.filter(q => q.id !== id); p.zooms = p.zooms.filter(z => z.of !== id); } else if (p.zooms.some(z => z.id === id)) p.zooms = p.zooms.filter(z => z.id !== id); else { p.off[id] = 1; p.zooms = p.zooms.filter(z => z.of !== id); }
    for (const k of ['pos', 'vs', 'wd', 'cap', 'st', 'call', 'nd']) delete p[k][id]; UI.v = null; if (UI.panel === 'sel') UI.panel = ''; again();
  };
  const delCut = i => { p.secs.splice(i, 1); p.zooms = p.zooms.filter(z => z.of !== 's' + i).map(z => /^s\d+$/.test(z.of) && +z.of.slice(1) > i ? { ...z, of: 's' + (+z.of.slice(1) - 1) } : z); for (const k of ['pos', 'vs', 'cap', 'st', 'call', 'nd']) for (let j = i; j < 9; j++) { if (p[k]['s' + (j + 1)] !== undefined) p[k]['s' + j] = p[k]['s' + (j + 1)]; else delete p[k]['s' + j]; } if (UI.v && /^s\d+$/.test(UI.v)) { UI.v = null; if (UI.panel === 'sel') UI.panel = ''; } again(); };
  const add = o => { if (UI.panel === 'iso' || UI.panel === 'ex') UI.panel = 'sel'; const id = uid('i'); p.isos.push({ id, ...o }); UI.v = id; again(); };
  const newSheet = k => {
    const none = { front: 1, left: 1, top: 1, iso: 1, render: 1 }, id = uid('l'), base = { id, off: none, pos: {}, secs: [], sc: '', what: p.what || '', face: p.face || 0, isos: [], zooms: [], o: { ...(p.o || {}), fmt: C.fmt, ori: C.ori, ...(k === 'blocks' ? {} : { cp: false, ch: false, cb: false }) } }; let l = [base];
    if (k === 'copy') { const { more, f, name, ...q } = JSON.parse(JSON.stringify(p)); l = [{ ...q, id, o: UI.s ? { ...(p.o || {}) } : Object.fromEntries(['fmt', 'ori', 'mode', 'fac', 'dims', 'inner', 'fit', 'opn', 'cp', 'ch', 'cb', 'ct', 'iso', 'isoC', 'walls', 'hw'].map(x => [x, C[x]])) }]; }
    if (k === 'inside') { base.off = { ...none, front: 0 }; base.o = { ...base.o, fac: false, inner: true, opn: false }; base.name = 'Внутри'; base.secs = [{ v: 'left', at: api.mid() }]; }
    if (k === 'iso') { base.isos = ['isoR', 'isoL', 'isoBR', 'isoTR'].map((v, i) => ({ id: id + i, v, ex: 0 })); base.cap = Object.fromEntries(base.isos.map(q => [q.id, ISO[q.v][0]])); base.name = '3D-виды'; }
    if (k === 'ex') { base.isos = [{ id: id + 'x', v: 'isoR', ex: 0.5 }]; base.o = { ...base.o, cp: true, ch: false, cb: false }; base.name = 'Взрыв-схема'; }
    if (k === 'hw') { base.isos = [{ id: id + 'x', v: 'isoR', ex: 0 }]; base.st = { [id + 'x']: 'halfc' }; base.cap = { [id + 'x']: 'Фурнитура' }; base.o = { ...base.o, cp: false, ch: true, cb: false }; base.name = 'Фурнитура'; }
    if (k === 'render') { base.off = { ...none, render: 0 }; base.name = 'Рендер'; }
    if (k === 'blocks') l = blocks.slice(0, 40).map((b, i) => ({ ...JSON.parse(JSON.stringify(base)), id: id + i, what: b, name: b, off: { ...none, front: 0, left: 0, top: 0, iso: 0 } }));
    per.more.push(...l); UI.s = per.more.length - l.length + 1; UI.v = null; UI.panel = ''; again();
    requestAnimationFrame(() => { const s = root.querySelector(`.dw-sheet[data-i="${UI.s}"]`); if (s) s.scrollIntoView({ block: 'center' }); });
  };
  const act = k => {
    if (k === 'undo') return api.undo(); if (k === 'redo') return api.redo();
    if (k === 'back') { p.pos = {}; p.wd = {}; p.sn = 0; return again(); }
    if (k === 'del') return UI.v && drop(UI.v);
    if (k === 'ren') { if (!rnd.url) return api.addRender(); if (p.off.render) { delete p.off.render; UI.v = 'render'; return again(); } return pick(UI.s, 'render'); }
    if (k === 'open') { setK('opn', !C.opn); return again(); }
    if (k === 'zoom') { UI.tool = UI.tool === 'zoom' ? '' : 'zoom'; root.querySelectorAll('.dw-sheet').forEach(s => s.classList.toggle('zmt', !!UI.tool)); return show(UI.tool ? 'zoom' : ''); }
    if (UI.tool) { UI.tool = ''; root.querySelectorAll('.dw-sheet').forEach(s => s.classList.remove('zmt')); }
    show(UI.panel === k ? '' : k);
  };
  for (const n of [tl, tr]) n.onclick = e => { const b = e.target.closest('[data-t]'); if (b) act(b.dataset.t); };
  $('.dw-tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'dwAdd') return act('sheet'); if (b.dataset.shx) { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Удалить?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '✕'; } }, 2500); return; } return api.delSheet(+b.dataset.shx); } UI.s = +b.dataset.sh; UI.v = null; api.redraw(); const s = root.querySelector(`.dw-sheet[data-i="${UI.s}"]`); if (s) s.scrollIntoView({ block: 'center' }); };

  function wire() {
    const on = (q, ev, fn) => pn.querySelectorAll(q).forEach(el => { el[ev] = e => fn(el, e); });
    on('.dw-x', 'onclick', () => { if (UI.tool) act('zoom'); else { if (UI.panel === 'sel') UI.v = null; mark(); show(''); } });
    on('[data-g]', 'onchange', el => { const k = el.dataset.g; setK(k, num(el.value)); if (k === 'fmt' || k === 'ori') { p.pos = {}; p.wd = {}; p.sn = 0; } again(); }); on('[data-c]', 'onchange', el => { setK(el.dataset.c, el.checked); if (el.dataset.c === 'wh') { delete p.pos.who; } again(); });
    on('[data-p]', 'onchange', el => { const k = el.dataset.p; p[k] = k === 'what' ? el.value : num(el.value); p.pos = {}; p.wd = {}; p.sn = 0; if (k !== 'sc') { p.secs = UI.s ? p.secs.map(q => ({ ...q, at: 0 })) : null; p.zooms = []; } again(); });
    on('[data-sty]', 'onclick', el => { setK('mode', el.dataset.sty); again(); });
    on('[data-v0]', 'onchange', el => { p.off[el.dataset.v0] = el.checked ? 0 : 1; again(); }); on('[data-iso]', 'onchange', el => drop(p.isos[el.dataset.iso].id)); on('[data-zm]', 'onchange', el => drop(p.zooms[el.dataset.zm].id));
    on('[data-pick]', 'onclick', el => pick(UI.s, el.dataset.pick)); on('[data-del]', 'onclick', () => drop(UI.v)); on('[data-ns]', 'onclick', el => newSheet(el.dataset.ns));
    on('[data-up]', 'onclick', () => { const l = p.top || []; p.top = [...l.filter(v => v !== UI.v), UI.v]; again(); });
    on('[data-cap]', 'onchange', el => { const v = el.value.trim(); if (v) p.cap[el.dataset.cap] = v; else delete p.cap[el.dataset.cap]; again(); }); on('#dwName', 'onchange', el => { p.name = el.value.trim(); if (!p.name) delete p.name; again(); });
    on('[data-rs]', 'onclick', el => { const q = it(); if (!q) return; const f = +el.dataset.rs; let w = q.w * f; if (q.k) { let k = near(q.k / f); if (k === q.k) { const l = [q.k * 1.12, q.k * 1.3, q.k * 1.6, q.k * 2.1].map(v => near(f > 1 ? q.k * q.k / v : v)).find(v => v !== q.k); if (!l) return; k = l; } w = q.w * q.k / k; } resize(A, q, Math.max(8, w), 'c'); again(); });
    on('[data-vs]', 'onchange', el => { freeze(); if (el.value) p.vs[el.dataset.vs] = +el.value; else delete p.vs[el.dataset.vs]; again(); }); on('[data-st]', 'onchange', el => { if (el.value) p.st[el.dataset.st] = el.value; else delete p.st[el.dataset.st]; again(); });
    on('[data-cl]', 'onchange', el => { p.call[el.dataset.cl] = el.checked ? 1 : 0; again(); }); on('[data-nd]', 'onchange', el => { if (el.checked) delete p.nd[el.dataset.nd]; else p.nd[el.dataset.nd] = 1; again(); });
    on('[data-iv]', 'onchange', el => { if (el.dataset.iv === 'iso') setK('iso', el.value); else p.isos.find(q => q.id === el.dataset.iv).v = el.value; again(); }); on('[data-ie]', 'onchange', el => { if (el.dataset.ie === 'iso') p.isoEx = +el.value; else p.isos.find(q => q.id === el.dataset.ie).ex = +el.value; again(); });
    on('[data-addiso]', 'onclick', el => add({ v: el.dataset.addiso, ex: 0 })); on('[data-addex]', 'onclick', el => add({ v: 'isoR', ex: +el.dataset.addex }));
    on('[data-sv]', 'onchange', el => { const q = p.secs[el.dataset.sv]; q.v = el.value; q.at = Math.round(A.inf[CUTS.find(c => c[0] === q.v)[2]] / 2); again(); }); on('[data-sr]', 'oninput', el => { pn.querySelector(`[data-sa="${el.dataset.sr}"]`).value = el.value; }); on('[data-sr], [data-sa]', 'onchange', el => { p.secs[el.dataset.sr ?? el.dataset.sa].at = Math.min(+el.max, Math.max(1, +el.value || 1)); again(); }); on('[data-sd]', 'onclick', el => delCut(+el.dataset.sd));
    on('#dwSec', 'onclick', () => { const had = p.secs.map(q => q.v), v = !had.includes('left') ? 'left' : !had.includes('top') ? 'top' : 'left'; p.secs.push({ v, at: v === 'left' ? (had.includes('left') ? Math.round(A.inf.w / 3) : api.mid()) : Math.round(A.inf.h / 2) }); again(); });
    on('[data-col]', 'onchange', el => { cfg.col = { ...cfg.col, [el.dataset.col]: el.value }; again(); }); on('[data-col]', 'oninput', el => root.querySelectorAll('.dw-sheet').forEach(s => s.style.setProperty('--c-' + el.dataset.col, el.value)));
    on('[data-colx]', 'onclick', (el, e) => { e.preventDefault(); if (el.dataset.colx === '*') cfg.col = {}; else { cfg.col = { ...cfg.col }; delete cfg.col[el.dataset.colx]; } again(); });
    on('[data-asm]', 'onchange', el => { api.saveAsm({ [el.dataset.asm]: el.value.trim() }); if (!cfg.wh && el.dataset.asm.slice(0, 3) !== 'ctk' && el.value.trim()) cfg.wh = true; commit(); api.redraw(); }); on('#dwOwn', 'onchange', el => el.files[0] && api.ownStamp(el.files[0]));
  }

  // ---- лист: выбрать, перетащить, изменить размер, обвести место
  const cap = (el, e, go, end) => { try { el.setPointerCapture(e.pointerId); } catch { /* имитация касаний */ } const stop = q => { el.removeEventListener('pointermove', go); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop); end(q); }; el.addEventListener('pointermove', go); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop); };
  let moved = 0;
  root.querySelectorAll('.dw-sheet').forEach(sheet => {
    const si = +sheet.dataset.i, r = R[si]; if (UI.tool === 'zoom') sheet.classList.add('zmt');
    // сдвинутые «Поверх других» — выше остальных
    (r.p.top || []).forEach((v, i) => { const el = [...sheet.querySelectorAll('.dw-v')].find(x => x.dataset.v === v); if (el) el.style.zIndex = i + 1; });
    const free = () => !root.classList.contains('ann-edit') && !root.querySelector('.ann-edit');
    sheet.addEventListener('pointerdown', e => {
      moved = 0; if (e.button || !free()) return; const v = e.target.closest('.dw-v'); if (!v || e.target.closest('.dw-st')) return;
      const q = r.items.find(o => o.x.id === v.dataset.v), k = sheet.getBoundingClientRect().width / r.SW, x0 = e.clientX, y0 = e.clientY; if (!q) return;
      if (UI.tool === 'zoom') {
        if (!q.x.s) return; e.preventDefault(); e.stopPropagation(); moved = 1; const b = v.getBoundingClientRect(), z = q.w / q.x.s.w * k, box = document.createElement('i'); box.className = 'dw-rb'; v.appendChild(box);
        const at = o => [Math.min(b.right, Math.max(b.left, o.clientX)) - b.left, Math.min(b.bottom, Math.max(b.top, o.clientY)) - b.top], a = at(e); let c = a; const pc = (u, w) => u / w * 100 + '%';
        return cap(v, e, o => { c = at(o); Object.assign(box.style, { left: pc(Math.min(a[0], c[0]), b.width), top: pc(Math.min(a[1], c[1]), b.height), width: pc(Math.abs(a[0] - c[0]), b.width), height: pc(Math.abs(a[1] - c[1]), b.height) }); }, () => {
          box.remove(); let w = Math.abs(a[0] - c[0]), h = Math.abs(a[1] - c[1]); if (Math.max(w, h) < 8) return; let x = Math.min(a[0], c[0]), y = Math.min(a[1], c[1]);
          if (r.C.zr === 'circle') { const m = Math.max(w, h); x += (w - m) / 2; y += (h - m) / 2; w = h = m; }
          const id = uid('z'); UI.s = si; r.p.zooms.push({ id, of: q.x.id, r: [x / z, y / z, (x + w) / z, (y + h) / z].map(n2) }); UI.tool = ''; UI.v = id; UI.panel = 'sel'; again(); });
      }
      const h = e.target.closest('.dw-h'); if (e.pointerType !== 'mouse' && !v.classList.contains('sel')) return;   // палец: первое касание выбирает, лист листается как обычно
      e.preventDefault(); e.stopPropagation(); const L = parseFloat(v.style.left), T = parseFloat(v.style.top), W = q.w, H = q.h;
      if (h) {
        const d = h.dataset.h; let w = W; return cap(v, e, o => { moved = 1; const dx = (o.clientX - x0) / k * (d.includes('w') ? -1 : 1), dy = (o.clientY - y0) / k * (d.includes('n') ? -1 : 1); w = Math.max(8, W + (Math.abs(dx) > Math.abs(dy) * W / H ? dx : dy * W / H)); if (q.k) w = W * q.k / near(q.k * W / w); const hh = H * w / W; Object.assign(v.style, { width: w + 'mm', height: hh + 'mm', left: (d.includes('w') ? L + W - w : L) + 'mm', top: (d.includes('n') ? T + H - hh : T) + 'mm' }); }, () => { if (!moved || Math.abs(w - W) < 0.05) return; UI.s = si; resize(r, q, w, d); again(); });
      }
      cap(v, e, o => { if (!moved && Math.hypot(o.clientX - x0, o.clientY - y0) < 4) return; moved = 1; v.classList.add('drag'); v.style.left = L + (o.clientX - x0) / k + 'mm'; v.style.top = T + (o.clientY - y0) / k + 'mm'; }, () => {
        v.classList.remove('drag'); if (!moved) return; freeze(r); r.p.pos[q.x.id] = [n2(parseFloat(v.style.left)), n2(parseFloat(v.style.top))]; UI.s = si; UI.v = q.x.id; again(); });
    }, true);
    sheet.addEventListener('click', e => { if (moved || !free() || e.target.closest('.dw-st')) { moved = 0; return; } const v = e.target.closest('.dw-v'); if (UI.tool === 'zoom') return; if (v ? v.dataset.v !== UI.v || si !== UI.s : UI.v || si !== UI.s) pick(si, v ? v.dataset.v : null); });
  });
  root.onkeydown = null;
  if (window.__dwKey) removeEventListener('keydown', window.__dwKey);
  window.__dwKey = e => { if (!root.isConnected || !root.offsetWidth || e.target.closest('input, select, textarea, [contenteditable]') || root.querySelector('.ann-edit') || root.classList.contains('ann-edit')) return; const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
    if (c && (k === 'z' || k === 'я')) { e.preventDefault(); act(e.shiftKey ? 'redo' : 'undo'); } else if (c && (k === 'y' || k === 'н')) { e.preventDefault(); act('redo'); } else if (UI.v && (k === 'delete' || k === 'backspace')) { e.preventDefault(); drop(UI.v); }
    else if (UI.v && /^arrow/.test(k)) { e.preventDefault(); freeze(); const a = p.pos[UI.v], d = e.shiftKey ? 5 : 1; a[0] = n2(a[0] + (k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0)); a[1] = n2(a[1] + (k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0)); again(); } };
  addEventListener('keydown', window.__dwKey);
  mark(); bars(); panel(); tabs();
}
