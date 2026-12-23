// Новогоднее настроение: гирлянда из цветных лампочек под шапкой и мелкий снег позади страниц.
// Само включается 15 декабря и пропадает после 14 января. Отключается в «Оформлении» (localStorage bqr-ny = '0').
// Нет на 3D и в печати; на листах документов гирлянды нет, снег виден только вокруг листов.
const KEY = 'bqr-ny', COL = ['#ef4444', '#f59e0b', '#22c55e', '#38bdf8', '#a855f7'];
const W = 136, SAG = 22, STEP = 24;      // длина и провис одной дуги, шаг лампочек, px
const still = matchMedia('(prefers-reduced-motion: reduce)');
let box = null, cv = null, raf = 0, flakes = [], last = 0, pages = [];

export const nySeason = (d = new Date()) => { const m = d.getMonth(), n = d.getDate(); return (m === 11 && n >= 15) || (m === 0 && n <= 14); };
export function nyOn() { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } }
export function setNy(on) { try { on ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, '0'); } catch { /* без памяти */ } sync(); }

const kapp = () => document.documentElement.classList.contains('kapp');
const topBar = () => (kapp() && document.querySelector('#kTop')) || document.querySelector('header.top');
const shown = id => { const e = document.getElementById(id); return !!e && !e.hidden; };

function drawGarland() {
  const w = document.documentElement.clientWidth, n = Math.ceil(w / W), y = x => { const t = (x % W) / W; return 1 + 4 * SAG * t * (1 - t); };
  let p = 'M0 1'; for (let i = 0; i < n; i++) p += ` Q${(i + .5) * W} ${1 + 2 * SAG} ${(i + 1) * W} 1`;
  const g = COL.map(() => ''); let caps = '';
  for (let i = 0, x = STEP / 2; x < w; x += STEP, i++) {
    const c = i % COL.length, v = +y(x).toFixed(1);
    caps += `<rect x="${x - 2}" y="${v - 1}" width="4" height="5"/>`;
    g[c] += `<circle cx="${x}" cy="${v + 9}" r="11" opacity=".13"/><circle cx="${x}" cy="${v + 9}" r="8" opacity=".2"/><ellipse cx="${x}" cy="${v + 9}" rx="4" ry="6"/><ellipse cx="${x - 1.2}" cy="${v + 7}" rx="1" ry="1.8" fill="#fff" opacity=".6"/>`;
  }
  // каждый цвет — отдельный слой: мигает прозрачность пяти слоёв, а не сотни лампочек
  const svg = (s, a = '') => `<svg width="${w}" height="46" ${a}>${s}</svg>`;
  box.innerHTML = svg(`<path d="${p}" class="nyw"/><g class="nyc">${caps}</g>`) + g.map((s, i) => svg(s, `class="nyl" fill="${COL[i]}" style="animation-delay:-${(i * .56).toFixed(2)}s"`)).join('');
}
function place() {
  if (!box) return;
  const t = topBar(); if (t) box.style.top = Math.round(t.getBoundingClientRect().bottom) + 'px';
}
function sizeSnow() {
  const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, 2);
  cv.width = w * d; cv.height = h * d; cv.getContext('2d').setTransform(d, 0, 0, d, 0, 0);
  const n = Math.min(110, Math.round(w * h / 13000));
  flakes = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, r: .9 + Math.random() * 1.7, v: 14 + Math.random() * 22, a: .3 + Math.random() * .45, p: Math.random() * 6.3 }));
}
function paint(dt, t) {
  const c = cv.getContext('2d'), w = innerWidth, h = innerHeight;
  c.clearRect(0, 0, w, h); c.fillStyle = document.documentElement.dataset.theme === 'dark' ? '#fff' : '#8f9fd0';
  for (const f of flakes) {
    f.y += f.v * dt; if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
    c.globalAlpha = f.a; c.beginPath(); c.arc(f.x + Math.sin(t / 1900 + f.p) * 9, f.y, f.r, 0, 6.3); c.fill();
  }
}
function loop(t) {
  raf = requestAnimationFrame(loop);
  if (t - last < 32) return;              // ~30 кадров в секунду хватает
  paint(Math.min(.1, (t - last) / 1000), t); last = t;
}
function sync() {
  const on = nyOn() && nySeason() && !shown('tab-3d'), root = document.documentElement;
  if (on && !box) {
    box = document.createElement('div'); box.id = 'nyGar'; box.setAttribute('aria-hidden', 'true');
    cv = document.createElement('canvas'); cv.id = 'nySnow'; cv.setAttribute('aria-hidden', 'true');
    document.body.append(cv, box); drawGarland(); sizeSnow();
  }
  root.classList.toggle('ny', on);
  const doc = pages.some(p => !p.hidden && p.classList.contains('doc')), gar = on && !doc && (!kapp() || shown('home'));
  root.classList.toggle('nyg', gar);
  if (gar) place();
  cancelAnimationFrame(raf); raf = 0;
  if (on && !document.hidden) { if (still.matches) paint(0, 0); else raf = requestAnimationFrame(loop); }
}
export function startNy() {
  if (!nySeason()) return;
  pages = [...document.querySelectorAll('#app > .page')];
  const mo = new MutationObserver(sync); for (const p of pages) mo.observe(p, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', sync); still.addEventListener('change', sync);
  let tm = 0, lw = 0; addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(() => { if (!box) return; if (lw !== innerWidth) { lw = innerWidth; drawGarland(); } sizeSnow(); sync(); }, 150); });
  if (window.ResizeObserver) { const h = document.querySelector('header.top'); if (h) new ResizeObserver(place).observe(h); }
  sync(); setTimeout(sync, 1200);          // шапка приложения появляется чуть позже
}
