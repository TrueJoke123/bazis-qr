// Бегущая строка в шапке всех страниц (п.6). Текст, цвет, скорость и время показа задают администраторы:
// «Управление → Сообщения». Хранится в site_settings, ключ 'ticker' (читать может любой, писать — админ).
// Модуль самостоятельный (без supabase-js): его же подключает kromka.html.
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';

export const TICKER_DEF = { on: false, text: '', color: '#a855f7', speed: 60, from: '', to: '' };
const HEX = /^#[0-9a-f]{6}$/i;

export function tickerNorm(t) {
  const o = { ...TICKER_DEF, ...(t && typeof t === 'object' ? t : {}) };
  o.text = String(o.text || '').slice(0, 600);
  if (!HEX.test(o.color)) o.color = TICKER_DEF.color;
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
  const top = document.querySelector('header.top'); if (!top) return;
  let el = top.querySelector('.ticker');
  t = tickerNorm(t);
  if (!preview && !tickerActive(t)) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.className = 'ticker'; el.setAttribute('role', 'marquee'); el.setAttribute('aria-live', 'off');
    el.innerHTML = '<span class="ticker-t"></span>';
    const after = top.querySelector('.title');
    if (after) after.after(el); else top.insertBefore(el, top.querySelector('.actions'));
  }
  const s = el.firstElementChild;
  if (s.textContent !== t.text || el.dataset.sp !== String(t.speed)) {
    s.textContent = t.text.replace(/\s*\n+\s*/g, '   •   ');
    el.dataset.sp = String(t.speed);
  }
  el.style.setProperty('--tk', t.color);
  el.title = t.text;
  // длительность — по ширине строки и окна: скорость в пикселях в секунду
  setTimeout(() => {
    const w = s.scrollWidth;                      // отступ слева = ширина окна, так что это путь строки целиком
    el.style.setProperty('--tw', el.clientWidth + 'px');
    s.style.animationDuration = Math.max(4, w / t.speed).toFixed(1) + 's';
  }, 30);
}

let last = null;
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
