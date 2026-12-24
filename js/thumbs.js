// Миниатюры моделей: списки приходят без картинок, картинка запрашивается, только когда карточка видна на экране,
// и хранится в браузере (IndexedDB kontur-thumbs). Повторно качается, если модель обновили или прошли сутки:
// обложка меняется без смены updated_at.
import * as api from './backend.js';
import { esc } from './model.js';

const DAY = 864e5, NONE = 10 * 60000, OLD = 30 * DAY, PACK = 24;
const mem = new Map();                       // id → { v, at, url }; url '' — обложки нет
const fresh = (r, v) => !!r && r.v === v && Date.now() - r.at < (r.url ? DAY : NONE);

let dbp = null;
const db = () => dbp || (dbp = new Promise((ok, no) => {
  const q = indexedDB.open('kontur-thumbs', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('t', { keyPath: 'id' });
  q.onsuccess = () => { ok(q.result); prune(q.result); };
  q.onerror = () => no(q.error);
}));
function prune(d) {
  const c = d.transaction('t', 'readwrite').objectStore('t').openCursor();
  c.onsuccess = () => { const r = c.result; if (!r) return; if (Date.now() - r.value.at > OLD) r.delete(); r.continue(); };
}
async function read(ids) {
  try {
    const s = (await db()).transaction('t').objectStore('t');
    return await Promise.all(ids.map(id => new Promise(ok => { const q = s.get(id); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); })));
  } catch { return ids.map(() => null); }    // приватное окно: остаётся память вкладки
}
async function write(fn) { try { fn((await db()).transaction('t', 'readwrite').objectStore('t')); } catch { /* без кэша */ } }

// Разметка места под картинку: вставить в тег и потом вызвать scanThumbs(контейнер).
export const thumbAttr = m => `data-thid="${esc(m.id)}" data-thv="${esc(m.updated_at || '')}"`;

function show(el, url, icon) {
  el.removeAttribute('data-thid');
  if (url) el.innerHTML = `<img src="${esc(url)}" alt="">`;
  else if (el.classList.contains('mth')) { el.className = 'mi'; el.innerHTML = icon; }
}

let queue = new Map(), timer = 0, iconHtml = '';
const io = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) {
    io.unobserve(e.target);
    const id = e.target.dataset.thid; if (!id) continue;
    if (!queue.has(id)) queue.set(id, []);
    queue.get(id).push(e.target);
  }
  if (queue.size && !timer) timer = setTimeout(run, 80);
}, { rootMargin: '150px' });

async function run() {
  timer = 0;
  const q = queue; queue = new Map();
  const put = (id, r) => { for (const el of q.get(id)) show(el, r.url, iconHtml); };
  const ver = id => q.get(id)[0].dataset.thv || '';
  const ids = [...q.keys()], need = [];
  const saved = await read(ids);
  ids.forEach((id, i) => {
    const v = ver(id), r = fresh(mem.get(id), v) ? mem.get(id) : saved[i];
    if (fresh(r, v)) { mem.set(id, r); put(id, r); } else need.push(id);
  });
  for (let i = 0; i < need.length; i += PACK) {
    const part = need.slice(i, i + PACK);
    let got; try { got = await api.getThumbs(part); } catch { continue; }   // нет сети: останется пустое место до следующей отрисовки
    const by = new Map(got.map(x => [x.id, x.thumb || '']));
    const rows = part.map(id => ({ id, v: ver(id), at: Date.now(), url: by.get(id) || '' }));
    for (const r of rows) { mem.set(r.id, r); put(r.id, r); }
    write(s => rows.forEach(r => s.put(r)));
  }
}

// Найти новые места под картинки: известные показать сразу, остальные — когда попадут на экран.
export function scanThumbs(root, icon) {
  if (!root) return;
  iconHtml = icon || iconHtml;
  root.querySelectorAll('[data-thid]').forEach(el => {
    const r = mem.get(el.dataset.thid);
    if (fresh(r, el.dataset.thv || '')) show(el, r.url, iconHtml); else io.observe(el);
  });
}
// Обложку сменили в этом браузере.
export function dropThumb(id) { mem.delete(id); return write(s => s.delete(id)); }
// Выход из аккаунта: на общем компьютере чужие картинки не оставляем.
export function clearThumbs() { mem.clear(); return write(s => s.clear()); }
