// Бегущая строка в шапке всех страниц (п.6). Текст, цвет, скорость и время показа задают администраторы:
// «Управление → Сообщения». Хранится в site_settings, ключ 'ticker' (читать может любой, писать — админ).
// Модуль самостоятельный (без supabase-js): его же подключает kromka.html.
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';

// color: '#rrggbb' или 'auto' — под фон (белый на тёмном, чёрный на светлом); spans — цвета выделенных символов
export const TICKER_DEF = { on: false, text: '', color: '#a855f7', speed: 60, from: '', to: '', spans: [] };
const HEX = /^#[0-9a-f]{6}$/i;

export function tickerNorm(t) {
  const o = { ...TICKER_DEF, ...(t && typeof t === 'object' ? t : {}) };
  o.text = String(o.text || '').slice(0, 600);
  if (o.color !== 'auto' && !HEX.test(o.color)) o.color = TICKER_DEF.color;
  o.spans = (Array.isArray(o.spans) ? o.spans : []).map(x => ({ s: Math.max(0, x.s | 0), e: x.e | 0, c: String(x.c || '') }))
    .filter(x => x.e > x.s && x.s < o.text.length && HEX.test(x.c)).slice(0, 60);
  o.speed = Math.min(300, Math.max(10, +o.speed || TICKER_DEF.speed));
  return o;
}
// Показывать сейчас? Включена, есть текст и текущее время внутри «с … по …» (пустое — без ограничения).
export function tickerActive(t, now = Date.now()) {
  if (!t || !t.on || !String(t.text || '').trim()) return false;
  const a = t.from ? Date.parse(t.from) : NaN, b = t.to ? Date.parse(t.to) : NaN;
  if (isFinite(a) && now < a) return false;
  if (isFinite(b) && now > b) return false;
  return true;
}

// Нарисовать (или убрать) строку в шапке. preview — показать даже выключенную (для админа).
export function showTicker(t, preview = false) {
  const slot = document.getElementById('kTick');              // приложение: место в шапке между логотипом и кнопками
  const top = slot || document.querySelector('header.top'); if (!top) return;
  let el = top.querySelector('.ticker');
  t = tickerNorm(t);
  if (!preview && !tickerActive(t)) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.className = 'ticker'; el.setAttribute('role', 'marquee'); el.setAttribute('aria-live', 'off');
    el.innerHTML = '<span class="ticker-t"></span>';
    const after = top.querySelector('.title');
    if (slot) slot.append(el); else if (after) after.after(el); else top.insertBefore(el, top.querySelector('.actions'));
  }
  const s = el.firstElementChild;
  const sig = JSON.stringify([t.text, t.spans, t.speed]);
  if (el.dataset.sig !== sig) {
    s.replaceChildren(...tickerNodes(t));
    el.dataset.sig = sig;
  }
  el.classList.toggle('auto', t.color === 'auto');
  if (t.color === 'auto') el.style.removeProperty('--tk'); else el.style.setProperty('--tk', t.color);
  el.title = t.text;
  // длительность — по ширине строки и окна: скорость в пикселях в секунду
  setTimeout(() => {
    const w = s.scrollWidth;                      // отступ слева = ширина окна, так что это путь строки целиком
    el.style.setProperty('--tw', el.clientWidth + 'px');
    s.style.animationDuration = Math.max(4, w / t.speed).toFixed(1) + 's';
  }, 30);
}

// Текст строки кусками: свой цвет у выделенных символов, переносы строк — « • »
export function tickerNodes(t) {
  const txt = t.text || '', col = new Array(txt.length).fill('');
  for (const x of t.spans || []) for (let i = x.s; i < Math.min(x.e, txt.length); i++) col[i] = x.c;
  const out = []; let i = 0;
  while (i < txt.length) {
    let j = i; while (j < txt.length && col[j] === col[i]) j++;
    const piece = txt.slice(i, j).replace(/\s*\n+\s*/g, '   •   ');
    if (col[i]) { const sp = document.createElement('span'); sp.textContent = piece; sp.style.color = col[i]; sp.style.setProperty('--tc', col[i]); sp.className = 'tk-c'; out.push(sp); }
    else out.push(document.createTextNode(piece));
    i = j;
  }
  return out;
}

let last = null;
export const redrawTicker = () => showTicker(last);
async function load() {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/site_settings?key=eq.ticker&select=value`, { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY }, cache: 'no-store' });
    if (!r.ok) return;
    const rows = await r.json();
    last = rows && rows[0] ? rows[0].value : null;
  } catch { /* нет сети — строки просто нет */ }
  showTicker(last);
}
// Проверяем при открытии, раз в 2 минуты и при возврате на вкладку; время «с … по …» — каждые 30 с.
export function startTicker() {
  if (window.__ticker) return; window.__ticker = true;
  load();
  setInterval(load, 120000);
  setInterval(() => showTicker(last), 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  addEventListener('resize', () => { if (last) showTicker(last); });
}
