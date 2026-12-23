// Новогоднее настроение: узорные снежинки медленно падают позади страниц.
// Само включается 15 декабря и пропадает после 14 января. Отключается в «Оформлении» (localStorage bqr-ny = '0').
// Нет на 3D и в печати; на листах документов снег виден только вокруг листов.
const KEY = 'bqr-ny', SP = 96;           // SP — размер заготовки снежинки, px
const still = matchMedia('(prefers-reduced-motion: reduce)');
let cv = null, raf = 0, flakes = [], last = 0, pages = [], sprites = null, tint = '';

export const nySeason = (d = new Date()) => { const m = d.getMonth(), n = d.getDate(); return (m === 11 && n >= 15) || (m === 0 && n <= 14); };
export function nyOn() { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } }
export function setNy(on) { try { on ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, '0'); } catch { /* без памяти */ } sync(); }

const shown = id => { const e = document.getElementById(id); return !!e && !e.hidden; };

// Четыре узора: веточки луча [где на луче, длина] и середина. Рисуются один раз, дальше только копируются.
const KINDS = [
  { b: [[.45, .24], [.7, .2]], hex: 0 },
  { b: [[.36, .3], [.6, .22], [.82, .12]], hex: .16 },
  { b: [[.62, .32]], hex: .3, dot: 1 },
  { b: [[.5, .16], [.68, .26]], hex: .22, dot: 1 },
];
function makeSprites(color) {
  tint = color;
  sprites = KINDS.map(k => {
    const s = document.createElement('canvas'); s.width = s.height = SP;
    const c = s.getContext('2d'), R = SP / 2 - 5;
    c.translate(SP / 2, SP / 2); c.strokeStyle = c.fillStyle = color; c.lineWidth = 3.6; c.lineCap = c.lineJoin = 'round';
    for (let i = 0; i < 6; i++) {
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -R);
      for (const [at, len] of k.b) for (const q of [-1, 1]) { c.moveTo(0, -R * at); c.lineTo(q * R * len * .87, -R * (at + len * .5)); }
      if (k.hex) { c.moveTo(0, -R * k.hex); c.lineTo(R * k.hex * .866, -R * k.hex * .5); }
      c.stroke();
      if (k.dot) { c.beginPath(); c.arc(0, -R, 3.6, 0, 6.3); c.fill(); }
      c.rotate(Math.PI / 3);
    }
    return s;
  });
}
function sizeSnow() {
  const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, 2);
  cv.width = w * d; cv.height = h * d; cv.getContext('2d').setTransform(d, 0, 0, d, 0, 0);
  const n = Math.max(20, Math.min(95, Math.round(w * h / 15000)));
  flakes = Array.from({ length: n }, (_, i) => {
    const z = Math.random() ** 1.6, s = 12 + z * 24;                 // мелких больше, крупные ближе: быстрее и ярче
    return { x: Math.random() * w, y: Math.random() * h, s, v: 16 + z * 26, a: .3 + z * .4, p: Math.random() * 6.3, w: (Math.random() - .5) * .7, k: i % KINDS.length };
  });
}
function paint(dt, t) {
  const c = cv.getContext('2d'), w = innerWidth, h = innerHeight, col = document.documentElement.dataset.theme === 'dark' ? '#ffffff' : '#7f92cf';
  if (col !== tint) makeSprites(col);
  c.clearRect(0, 0, w, h);
  for (const f of flakes) {
    f.y += f.v * dt; if (f.y > h + f.s) { f.y = -f.s; f.x = Math.random() * w; }
    c.save(); c.globalAlpha = f.a; c.translate(f.x + Math.sin(t / 2300 + f.p) * 16, f.y); c.rotate(f.p + t / 1000 * f.w);
    c.drawImage(sprites[f.k], -f.s / 2, -f.s / 2, f.s, f.s); c.restore();
  }
}
function loop(t) {
  raf = requestAnimationFrame(loop);
  if (t - last < 32) return;              // ~30 кадров в секунду хватает
  paint(Math.min(.1, (t - last) / 1000), t); last = t;
}
function sync() {
  const on = nyOn() && nySeason() && !shown('tab-3d');
  if (on && !cv) {
    cv = document.createElement('canvas'); cv.id = 'nySnow'; cv.setAttribute('aria-hidden', 'true');
    document.body.append(cv); sizeSnow();
  }
  document.documentElement.classList.toggle('ny', on);
  cancelAnimationFrame(raf); raf = 0;
  if (on && !document.hidden) { if (still.matches) paint(0, 0); else raf = requestAnimationFrame(loop); }
}
export function startNy() {
  if (!nySeason()) return;
  pages = [...document.querySelectorAll('#app > .page')];
  const mo = new MutationObserver(sync); for (const p of pages) mo.observe(p, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(() => { if (still.matches) sync(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  document.addEventListener('visibilitychange', sync); still.addEventListener('change', sync);
  let tm = 0; addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(() => { if (cv) { sizeSnow(); sync(); } }, 150); });
  sync();
}
