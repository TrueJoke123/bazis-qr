// «Мои кнопки»: каждый сам решает, какие кнопки инструментов на экране и в каком порядке.
// На компьютере — панель «Все инструменты» и кнопки «всегда на виду», в приложении — ещё левая колонка, нижняя панель
// и верхний ряд полного экрана (их места объявляет kapp.js через addZone). Хранится в bqr-tools и едет в аккаунт (cloudset.js).
const KEY = 'bqr-tools';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = v => { try { if (Object.keys(v).length) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch { /* память браузера закрыта */ } };
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const app = () => document.documentElement.classList.contains('kapp');
const arr = v => (Array.isArray(v) ? v : []);

// Место для кнопок: { key, title, note, def: ключи сразу, all(): [{ k, name, icon }], max, lock: [ключи, что нельзя убрать], draw() }
const zones = [];
export function addZone(z) { zones.push(z); z.draw(listOf(z.key)); }
const zone = k => zones.find(z => z.key === k);
// Что лежит в месте: сначала свой порядок, потом новые кнопки сайта, которых человек ещё не видел
export function listOf(key) {
  const z = zone(key), s = load()[key]; if (!z) return []; if (!s) return z.def.slice();
  const off = arr(s.off), has = [...z.def.filter(k => !off.includes(k)), ...arr(s.add).filter(k => !z.def.includes(k))], ord = arr(s.ord).filter(k => has.includes(k));
  const r = [...new Set([...ord, ...has.filter(k => !ord.includes(k))])]; return z.max ? r.slice(0, z.max) : r;
}
export const isOwn = key => !!load()[key];
export function setList(key, list) { put(key, list); }
function put(key, list) {
  const z = zone(key), v = load();
  if (!list || list.join() === z.def.join()) delete v[key]; else v[key] = { ord: list, off: z.def.filter(k => !list.includes(k)), add: list.filter(k => !z.def.includes(k)) };
  save(v); z.draw(listOf(key)); if (z.after) z.after(list);
}

// ---------------------------------------------------------------- панель «Все инструменты»
let dock = null, items = null;                                // ключ → { el, name, icon, home: откуда взята кнопка меню }
const PLAIN = '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12h7"/></svg>';
const kids = () => [...dock.children].filter(e => e.id !== 'bMore' && e.id !== 'bAgent');
function scan() {
  items = new Map();
  const add = (k, el, name, icon, home) => items.set(k, { el, name, icon, home });
  for (const el of kids()) {
    const g = el.matches('.grp'), t = el.id === 'modeSeg' ? 'Вид изделия: текстуры, рёбра, каркас…' : (el.querySelector('.tx') || el).textContent.trim(), ic = el.id === 'modeSeg' ? null : el.querySelector('.ic svg');
    add(el.id || (g ? 'g:' + t : el.matches('.dl') ? 'script' : 'explode'), el, g ? `Меню «${t}»` : t, ic ? ic.outerHTML : PLAIN, null);
    if (g) el.querySelectorAll('.pop > button[id]').forEach(b => add(b.id, b, b.textContent.replace('…', '').trim(), PLAIN, { pop: b.parentElement, next: b.nextElementSibling }));
  }
}
let moved = false;
function drawDock() {
  const list = listOf('dock'), pin = listOf('pin'), own = isOwn('dock') || isOwn('pin'); if (!own && !moved) return; moved = own;
  // кнопки меню — на свои места, потом вынести выбранные
  for (const [, it] of [...items].reverse()) if (it.home && it.el.parentElement !== it.home.pop) { it.home.pop.insertBefore(it.el, it.home.next && it.home.next.parentElement === it.home.pop ? it.home.next : null); it.el.classList.remove('tl-out'); }
  for (const [k, it] of items) { it.el.classList.toggle('tl-off', !it.home && !list.includes(k) && !pin.includes(k)); it.el.classList.toggle('tl-pin', pin.includes(k)); it.el.classList.toggle('tl-only', pin.includes(k) && !list.includes(k)); }
  const more = document.querySelector('#bMore'), first = ['modeSeg', 'script'].filter(k => list.includes(k) || pin.includes(k));
  const put1 = k => { const it = items.get(k); if (!it) return; if (it.home) it.el.classList.add('tl-out'); dock.append(it.el); };
  first.forEach(put1); pin.filter(k => !first.includes(k)).forEach(put1); dock.append(more); list.filter(k => !first.includes(k) && !pin.includes(k)).forEach(put1);
  const ag = document.querySelector('#bAgent'), ch = document.querySelector('#bCheck'); if (ag && ch) ch.after(ag);
}
function initDock() {
  dock = document.querySelector('#tab-3d .dock'); if (!dock) return; scan();
  const all = () => [...items].map(([k, it]) => ({ k, name: it.name, icon: it.icon, hid: it.el.hidden }));
  const def = [...items].filter(([, it]) => !it.home).map(x => x[0]);
  zones.push({ key: 'dock', title: 'Все инструменты', note: app() ? 'Кнопки, которые открывает «Ещё» внизу.' : 'Кнопки, которые открывает «⋮» внизу экрана.', def, all, lock: ['g:Ещё'], draw: drawDock });
  if (!app()) zones.push({ key: 'pin', title: 'Всегда на виду', note: 'Эти кнопки видны внизу и тогда, когда «Все инструменты» свёрнуты.', def: [], all: () => all().filter(x => !/^(modeSeg|script|explode)$/.test(x.k)), draw: drawDock });
  drawDock();
}

// ---------------------------------------------------------------- окно
let cur = '';
export function openTools({ dialog, closeDialog }, start) {
  cur = zone(start) ? start : zone(cur) ? cur : zones.some(z => z.key === 'side') ? 'side' : 'dock';
  zones.forEach(z => z.before && z.before());
  dialog('<div class="mytools"></div>', box => {
    const w = box.querySelector('.mytools');
    const draw = () => {
      const z = zone(cur), list = listOf(cur), all = z.all(), by = k => all.find(x => x.k === k), rest = all.filter(x => !list.includes(x.k) && !x.hid), full = z.max && list.length >= z.max, lock = z.lock || [];
      const row = (k, i, l) => { const x = by(k); if (!x || x.hid) return ''; return `<div class="mt-r" data-k="${esc(k)}"><i>${x.icon}</i><b>${esc(x.name)}</b><button type="button" data-a="up"${i ? '' : ' disabled'} aria-label="Выше" title="Выше">↑</button><button type="button" data-a="dn"${i < l.length - 1 ? '' : ' disabled'} aria-label="Ниже" title="Ниже">↓</button><button type="button" data-a="off"${lock.includes(k) ? ' disabled title="Эту кнопку убрать нельзя: в ней настройки"' : ' title="Убрать"'} aria-label="Убрать">✕</button></div>`; };
      w.innerHTML = `<h2>Мои кнопки</h2><p class="muted">Уберите лишние кнопки, добавьте нужные и расставьте по порядку. Набор хранится в вашем аккаунте и других людей не касается.</p>
        <div class="seg2 mt-z">${zones.map(q => `<button type="button" data-z="${q.key}" class="${q.key === cur ? 'on' : ''}">${esc(q.title)}</button>`).join('')}</div>
        <p class="muted mt-n">${esc(z.note)}</p><div class="mt-l">${list.map(row).join('') || '<p class="muted">Здесь пока нет кнопок.</p>'}</div>
        <h3>Добавить</h3>${full ? `<p class="muted">Здесь помещается ${z.max}. Сначала уберите одну кнопку.</p>` : `<div class="mt-a">${rest.map(x => `<button type="button" data-add="${esc(x.k)}"><i>${x.icon}</i>${esc(x.name)}</button>`).join('') || '<span class="muted">Все кнопки уже добавлены.</span>'}</div>`}
        <div class="row mt-b"><button type="button" class="btn ghost" data-a="def"${isOwn(cur) ? '' : ' disabled'}>Вернуть как было</button><button type="button" class="btn grad" data-a="ok">Готово</button></div>`;
    };
    w.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.z) { cur = b.dataset.z; return draw(); }
      const list = listOf(cur);
      if (b.dataset.add) { const at = list.indexOf((zone(cur).lock || [])[0]); list.splice(at < 0 ? list.length : at, 0, b.dataset.add); put(cur, list); return draw(); }
      const a = b.dataset.a, r = b.closest('.mt-r'), i = r ? list.indexOf(r.dataset.k) : -1;
      if (a === 'ok') return closeDialog();
      if (a === 'def') put(cur, null);
      if (a === 'off') { list.splice(i, 1); put(cur, list); }
      if (a === 'up' || a === 'dn') {                         // спрятанные сайтом кнопки в списке не видны — перешагиваем их
        const all = zone(cur).all(), seen = k => { const x = all.find(q => q.k === k); return x && !x.hid; }, d = a === 'up' ? -1 : 1; let j = i + d;
        while (list[j] && !seen(list[j])) j += d; if (!list[j]) return; const [k] = list.splice(i, 1); list.splice(j, 0, k); put(cur, list);
      }
      const y = w.parentElement.scrollTop; draw(); w.parentElement.scrollTop = y;
      if (r && (a === 'up' || a === 'dn')) { const n = w.querySelector(`.mt-r[data-k="${CSS.escape(r.dataset.k)}"] [data-a="${a}"]`); if (n) n.focus(); }
    };
    draw();
  });
}
initDock();
