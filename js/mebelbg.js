// Узор «мебель» — слой между фоном страницы и содержимым (снежинки newyear.js — над ним).
// Рисунок icons/mebel.svg работает как маска, цвет линий считается от фона, в том числе своего (bqr-bgpage-*).
// Нет на 3D и в печати. Настройка bqr-mebel: 1…100 — заметность (по умолчанию DEF), с минусом — выключен.
// Выключатель — в «Оформлении» и в «Профиль и бренд».
const KEY = 'bqr-mebel', DEF = 35;
let el = null;
const get = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const put = v => { try { localStorage.setItem(KEY, v); } catch { /* без памяти */ } paintMebel(); };

export const mebelOn = () => !(parseInt(get(), 10) <= 0);
export const mebelPow = () => { const n = Math.abs(parseInt(get(), 10)); return n >= 1 && n <= 100 ? n : DEF; };
export const setMebel = on => put(String(on ? mebelPow() : -mebelPow()));
export const setMebelPow = n => put(String(Math.max(1, Math.min(100, Math.round(n)))));

// Цвет контуров — оттенок самого фона, светлее (фон тёмный) или темнее (фон светлый) на заданную видимую разницу.
const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), y = r * .2126 + g * .7152 + b * .0722; return y > .008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
export function lineColor(bg, pow) {                       // светлота по глазу 0…100: на чёрном разница нужна больше
  const L = lum(bg), up = L < 50, end = up ? 255 : 0, need = up ? L + pow * .8 * (1 - L / 70) : L - pow * .45;
  let lo = 0, hi = 1;
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2, l = lum(bg.map(v => v + (end - v) * m)); (up ? l < need : l > need) ? lo = m : hi = m; }
  return bg.map(v => Math.round(v + (end - v) * hi));
}
function bgColor() {                                       // не из body: там бывает градиент и плавная смена цвета
  el.style.backgroundColor = 'var(--bg)';
  return (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
}
export function paintMebel() {
  const p = document.getElementById('tab-3d'), on = mebelOn() && !(p && !p.hidden);
  if (on && !el) { el = document.createElement('div'); el.id = 'mebelBg'; el.setAttribute('aria-hidden', 'true'); document.body.prepend(el); }
  if (!el) return;
  el.hidden = !on; if (!on) return;
  el.style.backgroundColor = `rgb(${lineColor(bgColor(), mebelPow()).join()})`;
}
export function startMebel() {
  const p = document.getElementById('tab-3d'); if (p) new MutationObserver(paintMebel).observe(p, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(paintMebel).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-pg', 'style'] });
  paintMebel();
}
