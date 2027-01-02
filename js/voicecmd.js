// Свои голосовые команды: фраза → одно или несколько действий, правка готовых команд, запись нажатиями.
// Хранится в bqr-vcmd (уходит в аккаунт, cloudset.js): [{ id, p: [фразы], a: [шаги], src?: 'Открой фасады' }]. src — правка готовой команды.
// Шаг: строка (обычная команда, разбирает parse) или { s: селектор, n: надпись } — нажатие на кнопку.
import { norm, stem, parse, DENY } from './voice.js';
const KEY = 'bqr-vcmd', DRAFT = 'bqr-vdraft', QUEUE = 'bqr-vqueue', MAX = 60, STEPS = 12;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cut = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const okStep = x => typeof x === 'string' ? !!x.trim() : !!(x && typeof x.s === 'string' && typeof x.n === 'string' && x.n && !DENY.test(x.n));
export function load() {
  try {
    const l = JSON.parse(localStorage.getItem(KEY)); if (!Array.isArray(l)) return [];
    return l.filter(c => c && Array.isArray(c.p) && Array.isArray(c.a)).slice(0, MAX).map(c => ({ id: String(c.id), p: c.p.map(x => cut(x, 80)).filter(Boolean), a: c.a.filter(okStep).slice(0, STEPS), ...(c.src ? { src: String(c.src) } : {}) }));
  } catch { return []; }
}
const save = l => { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch { return false; } };
const keyOf = t => norm(digits(norm(t))).trim().split(/[ -]+/).filter(w => w && !/^(пожалуйста|ну|а|так|слушай|мне)$/.test(w)).map(w => stem(w) || w).join(' ');
const same = (a, b) => !!a && !!b && a.do === b.do && JSON.stringify(a.arg) === JSON.stringify(b.arg);

// «шестьсот» → 600, «две тысячи сто» → 2100. «пять пять» так и останется двумя числами
const NUM = { ноль: 0, один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14, пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19, двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50, шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90, сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900 };
export function digits(t) {
  const out = []; let sum = 0, cur = 0, room = 0, on = false;   // room — до какой величины ещё можно прибавлять
  const flush = () => { if (on) out.push(String(sum + cur)); sum = cur = room = 0; on = false; };
  for (const w of String(t).trim().split(/\s+/)) {
    const v = Object.hasOwn(NUM, w) ? NUM[w] : -1;
    if (/^тысяч[аиу]?$/.test(w) && sum === 0) { sum = (on ? cur : 1) * 1000; cur = 0; room = 1000; on = true; continue; }
    if (v < 0) { flush(); out.push(w); continue; }
    if (on && !(v > 0 && v < room)) flush();
    cur += v; on = true; room = v >= 100 ? 100 : v >= 20 ? 10 : 0;
  }
  flush(); return ' ' + out.join(' ') + ' ';
}

// Своя команда по фразе; null — нет
export function findOwn(text) { const k = keyOf(text); if (!k) return null; return load().find(c => c.a.length && c.p.some(p => keyOf(p) === k)) || null; }
// Готовую команду переделали, а прежнюю фразу убрали — она больше не работает
export const isOff = c => load().some(x => x.src && same(parse(x.src), c));
export const stepName = x => typeof x === 'string' ? x : 'Нажать «' + x.n + '»';

// ---- выполнение: шаги по очереди; если шаг открыл другую страницу, остальные выполнятся на ней
let leaving = false, runId = 0;
addEventListener('beforeunload', () => { leaving = true; setTimeout(() => { leaving = false; }, 4000); });
const keep = (a, name) => { try { if (a && a.length) sessionStorage.setItem(QUEUE, JSON.stringify({ t: Date.now(), a, name })); else sessionStorage.removeItem(QUEUE); } catch { /* ok */ } };
const nap = ms => new Promise(r => setTimeout(r, ms));
// one(шаг) → '' или причина. wait — сколько ждать, пока страница будет готова к шагу
export async function runSteps(a, name, one, show, wait = 0, gap = 650) {
  const my = ++runId; let first = true;
  for (let i = 0; i < a.length; i++) {
    if (!first) await nap(gap); first = false;
    if (my !== runId) return false; if (leaving) return true;
    keep(a.slice(i + 1), name);
    const till = Date.now() + (i ? 2500 : wait); let bad = one(a[i]);
    while (bad && Date.now() < till) { await nap(400); if (my !== runId || leaving) return false; bad = one(a[i]); }
    if (bad) { keep(null); show(bad, stepName(a[i]), 6000); return false; }
  }
  await nap(350); if (!leaving) keep(null);
  return true;
}
// Уйти на другую страницу и там выполнить сначала steps, потом то, что оставалось в очереди
export function goTo(url, steps = [], name = '') {
  let q = null; try { q = JSON.parse(sessionStorage.getItem(QUEUE)); } catch { /* ok */ }
  const a = [...steps, ...(q && Date.now() - q.t < 40000 && Array.isArray(q.a) ? q.a : [])]; keep(a, (q && q.name) || name || steps[0] || ''); leaving = true; location.href = url;
}
export const stopSteps = () => { runId++; keep(null); };
export function resume(one, show, gap) {
  let q = null; try { q = JSON.parse(sessionStorage.getItem(QUEUE)); } catch { /* ok */ } keep(null);
  const a = q && Array.isArray(q.a) && Date.now() - q.t < 40000 ? q.a.filter(okStep) : [];
  return a.length ? nap(900).then(() => runSteps(a, q.name, one, show, 20000, gap)).then(ok => { if (ok) show('✓ ' + q.name, '', 2600); }) : Promise.resolve();
}

// ---- запись нажатиями
const NAMES = ['data-tab', 'data-mode', 'data-view', 'data-nav', 'data-go'];
export const labelOf = e => cut((e.innerText || '').split('\n').map(x => x.trim()).find(x => /[а-яёa-z0-9]/i.test(x)) || e.getAttribute('aria-label') || e.title || '', 50).split(/: | — /)[0];
export function stepOf(e) {
  const n = labelOf(e); if (!n || DENY.test([n, e.title, e.getAttribute('aria-label')].join(' '))) return null;
  let s = ''; if (e.id && !/\d{3,}|[0-9a-f]{8}-/.test(e.id)) s = '#' + CSS.escape(e.id);
  else for (const k of NAMES) if (e.hasAttribute(k)) { const q = `[${k}="${CSS.escape(e.getAttribute(k))}"]`; if (document.querySelectorAll(q).length === 1) { s = q; break; } }
  return { s, n };
}

// ---- окно редактора. T: { dialog, close, list: [[раздел, команды]], listen(cb), play(шаги, имя), box(html), say }
const getDraft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; } };
const putDraft = d => { try { if (d) sessionStorage.setItem(DRAFT, JSON.stringify(d)); else sessionStorage.removeItem(DRAFT); } catch { /* ok */ } };
export const countOwn = () => load().length;
export const ownHtml = () => { const l = load().filter(c => !c.src); return `<h3>Мои команды</h3>${l.length ? `<div class="vown">${l.map(c => `<div><button type="button" class="vgo" data-own="${esc(c.id)}" title="Выполнить"><b>${esc(c.p.join(' / '))}</b><small>${esc(c.a.map(stepName).join(' → '))}</small></button><button type="button" data-oed="${esc(c.id)}" aria-label="Изменить" title="Изменить">✎</button></div>`).join('')}</div>` : '<p class="muted small">Здесь появятся ваши фразы. Одна фраза может выполнять несколько действий подряд.</p>'}<button type="button" class="btn sm vadd" data-onew>＋ Своя команда</button>`; };
export const edited = src => load().some(c => c.src === src);
export const draftFor = (src, id) => { const l = load(), c = id ? l.find(x => x.id === id) : l.find(x => x.src === src); return c ? { ...c } : src ? { id: '', p: [src], a: [src], src } : { id: '', p: [], a: [] }; };

export function edit(d, T, back) {
  T.dialog(`<h2>${d.src ? 'Изменить команду' : d.id ? 'Моя команда' : 'Своя команда'}</h2>${d.src ? `<p class="muted small">Готовая команда «${esc(d.src)}»</p>` : ''}
    <form class="vced"><label>Что вы говорите<span class="vcp"><input name="p" maxlength="240" autocomplete="off" placeholder="Например: покажи клиенту" value="${esc(d.p.join(', '))}"><button type="button" data-k="mic" title="Сказать голосом" aria-label="Сказать голосом"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg></button></span></label>
    <p class="muted small">Несколько вариантов фразы — через запятую. Без слова «KONTUR».</p>
    <b class="vct">Что делает сайт</b><ol class="vcs"></ol>
    <div class="vca"><select name="c" aria-label="Готовое действие"><option value="">Добавить действие…</option>${T.list.map(([h, l]) => `<optgroup label="${esc(h)}">${l.map(x => `<option>${esc(x)}</option>`).join('')}</optgroup>`).join('')}<option value="*">Написать своими словами…</option></select><button type="button" class="btn sm" data-k="rec">Показать нажатиями</button></div>
    <div class="vcw" hidden><input name="w" maxlength="80" autocomplete="off" placeholder="Например: ширина 600"><button type="button" class="btn sm" data-k="word">Добавить</button></div>
    <div class="err" role="alert"></div>
    <div class="vcb"><button type="submit" class="btn grad">Сохранить</button><button type="button" class="btn sm" data-k="try">Проверить</button>${d.id ? `<button type="button" class="btn sm ghost" data-k="del">${d.src ? 'Вернуть как было' : 'Удалить'}</button>` : ''}<button type="button" class="btn sm ghost" data-k="back">Назад</button></div></form>`, b => {
    const f = b.querySelector('form'), err = f.querySelector('.err'), ol = f.querySelector('.vcs'), sel = f.c, W = f.querySelector('.vcw');
    const read = () => { d.p = f.p.value.split(/[,;\n]/).map(x => cut(x, 80)).filter(Boolean).slice(0, 8); return d; };
    const bad = t => { err.textContent = t; return false; };
    const draw = () => { ol.innerHTML = d.a.map((x, i) => `<li><span>${esc(stepName(x))}</span>${i ? `<button type="button" data-up="${i}" aria-label="Выше" title="Выше">↑</button>` : ''}<button type="button" data-rm="${i}" aria-label="Убрать" title="Убрать">✕</button></li>`).join('') || '<li class="muted">Пока ничего. Выберите действие ниже или покажите нажатиями.</li>'; };
    const add = t => { err.textContent = ''; if (d.a.length >= STEPS) return bad('Не больше ' + STEPS + ' действий'); const c = parse(t); if (!c) return bad('Такой команды сайт не знает: «' + t + '»'); if (/^(no|help|cancel|wake)$/.test(c.do)) return bad(c.do === 'no' ? c.say : 'Это действие в свою команду не добавить'); d.a.push(t); draw(); return true; };
    draw();
    sel.onchange = () => { const v = sel.value; sel.value = ''; if (v === '*') { W.hidden = false; f.w.focus(); } else if (v) add(v); };
    const word = () => { const t = cut(f.w.value, 80); if (t && add(t)) { f.w.value = ''; W.hidden = true; } };
    f.w.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); word(); } };
    const check = () => {
      read(); err.textContent = ''; if (!d.p.length) return bad('Напишите фразу'); if (!d.a.length) return bad('Добавьте хотя бы одно действие');
      const l = load().filter(c => c.id !== d.id); if (l.length >= MAX) return bad('Не больше ' + MAX + ' своих команд');
      for (const p of d.p) {
        const k = keyOf(p); if (k.length < 2) return bad('Слишком короткая фраза: «' + p + '»');
        if (/^(стоп|отмена|отбой|хватит|ничего|контур|kontur|команды|помощь)$/.test(norm(p).trim())) return bad('Слово «' + p + '» занято, выберите другую фразу');
        if (l.some(c => c.p.some(x => keyOf(x) === k))) return bad('Фраза «' + p + '» уже есть в другой вашей команде');
      }
      return true;
    };
    f.onsubmit = e => {
      e.preventDefault(); if (!check()) return;
      const l = load(), x = { id: d.id || 'c' + Date.now().toString(36), p: d.p, a: d.a, ...(d.src ? { src: d.src } : {}) }, i = l.findIndex(c => c.id === x.id);
      if (i < 0) l.unshift(x); else l[i] = x;
      if (!save(l)) return bad('Не сохранилось: в браузере нет места'); putDraft(null); back();
    };
    f.onclick = e => {
      const q = e.target.closest('button'); if (!q) return;
      if (q.dataset.rm) { d.a.splice(+q.dataset.rm, 1); return draw(); }
      if (q.dataset.up) { const i = +q.dataset.up; [d.a[i - 1], d.a[i]] = [d.a[i], d.a[i - 1]]; return draw(); }
      const k = q.dataset.k; if (!k) return;
      if (k === 'word') word();
      if (k === 'back') { putDraft(null); back(); }
      if (k === 'mic') { q.classList.add('on'); T.listen(t => { q.classList.remove('on'); if (t && f.isConnected) f.p.value = [f.p.value.trim().replace(/,$/, ''), t.toLowerCase()].filter(Boolean).join(', '); }); }
      if (k === 'try') { read(); if (!d.a.length) return bad('Добавьте хотя бы одно действие'); T.close(); T.play(d.a, d.p[0] || 'Проверка'); }
      if (k === 'rec') { read(); putDraft({ ...d, rec: 1 }); T.close(); record(T, back); }
      if (k === 'del') { save(load().filter(c => c.id !== d.id)); putDraft(null); back(); }
    };
  });
}

// Плашка записи: нажатия работают как обычно и складываются в шаги. Переживает переход на другую страницу
export function record(T, back) {
  const d = getDraft(); if (!d || !d.rec || !Array.isArray(d.p) || !Array.isArray(d.a) || document.querySelector('#voiceRec')) return;
  d.a = d.a.filter(okStep); let bar = document.createElement('div'); bar.id = 'voiceRec'; bar.className = 'glass noprint';
  const draw = note => { bar.innerHTML = `<i></i><span><b>Запись: нажимайте кнопки сайта</b><small>${esc(note || (d.a.length ? d.a.slice(-3).map(stepName).join(' → ') : 'Каждое нажатие станет действием команды'))}</small></span><button type="button" data-r="ok">Готово</button>`; };
  const tap = e => {
    if (bar.contains(e.target)) return;
    const q = e.target.closest && e.target.closest('button, a[href], summary, [role="button"], [role="tab"], label.chk'); if (!q || !e.isTrusted && !window.__vrec) return;
    if (q.matches('.dx, [data-x]:not([data-view])')) return;             // крестик окна — не действие
    const s = stepOf(q);
    if (!s) { e.preventDefault(); e.stopPropagation(); return draw('Эту кнопку в команду добавить нельзя'); }
    if (d.a.length >= STEPS) { e.preventDefault(); e.stopPropagation(); return draw('Не больше ' + STEPS + ' действий. Нажмите «Готово»'); }
    d.a.push(s); putDraft(d); draw();
  };
  draw(); document.body.append(bar); document.addEventListener('click', tap, true);
  bar.onclick = e => { if (!e.target.closest('[data-r]')) return; document.removeEventListener('click', tap, true); bar.remove(); const { rec, ...x } = d; putDraft(null); edit(x, T, back); };
}
