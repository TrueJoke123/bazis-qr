// Фирменный логотип PROFI.3D — шар из светящихся дисков, который вращается
// вокруг вертикальной оси. Цвет берётся из --neon, поэтому шар всегда в тон
// интерфейсу. Один модуль на три места: шапка, главная, экран загрузки модели.

const TAU = Math.PI * 2;

// Диски на сфере рядами по широте: у полюсов меньше, у экватора больше.
function ring(rows) {
  const out = [];
  for (const [lat, n, r, shift] of rows) {
    const a = lat * Math.PI / 180;
    for (let i = 0; i < n; i++) out.push({ y: Math.sin(a), c: Math.cos(a), a: (i + shift) / n * TAU, r });
  }
  return out;
}
const FULL = ring([[78, 5, .13, 0], [52, 10, .165, .5], [26, 14, .185, 0], [0, 15, .19, .5], [-26, 14, .185, 0], [-52, 10, .165, .5], [-78, 5, .13, 0]]);
const SMALL = ring([[62, 5, .25, 0], [21, 8, .29, .5], [-21, 8, .29, 0], [-62, 5, .25, .5]]);

// Порядок появления дисков при загрузке — вразброс, но всегда одинаковый.
const order = list => list.map((d, i) => [((i * 7919 + 13) % 101) / 101, i]).sort((a, b) => a[0] - b[0])
  .reduce((m, [, i], k) => { m[i] = (k + 1) / list.length; return m; }, []);
const ORD = order(FULL);

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function neon() {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--neon').trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : '#a855f7';
}

function draw(cv, o, t) {
  const px = cv.width, g = cv.getContext('2d'), c = px / 2, R = px * (o.small ? .46 : .36);
  g.clearRect(0, 0, px, px);
  const base = rgb(neon()), top = mix(base, [255, 255, 255], .34), low = mix(base, [0, 0, 0], .38), edge = mix(base, [255, 255, 255], .66);
  if (!o.small) {
    const glow = g.createRadialGradient(c, c, R * .2, c, c, px / 2);
    glow.addColorStop(0, css(base, .30 * (.35 + .65 * o.shown)));
    glow.addColorStop(.6, css(base, .12 * (.35 + .65 * o.shown)));
    glow.addColorStop(1, css(base, 0));
    g.fillStyle = glow; g.fillRect(0, 0, px, px);
  }
  const tilt = o.small ? 0 : .12, ct = Math.cos(tilt), st = Math.sin(tilt), spin = t * (o.small ? .9 : .55);
  const list = o.small ? SMALL : FULL, vis = [];
  list.forEach((d, i) => {
    const pop = o.small ? 1 : Math.min(1, Math.max(0, (o.shown * 1.12 - ORD[i]) * 9 + .02));
    if (pop <= .02) return;
    const a = d.a + spin, x = Math.sin(a) * d.c, z0 = Math.cos(a) * d.c;
    const y = d.y * ct - z0 * st, z = d.y * st + z0 * ct;
    if (z > .03) vis.push({ x, y, z, r: d.r * pop, pop });
  });
  vis.sort((a, b) => a.z - b.z);
  for (const d of vis) {
    const X = c + d.x * R, Y = c - d.y * R, r = d.r * R;
    g.save();
    g.translate(X, Y);
    g.rotate(Math.atan2(-d.y, d.x));
    g.scale(Math.max(.06, d.z), 1);                 // диск лежит на сфере: к краю сжимается
    g.globalAlpha = Math.min(1, .35 + d.z) * d.pop;
    const k = (1 - d.y) / 2;                        // сверху светлее, снизу темнее
    g.fillStyle = css(mix(top, low, k));
    if (!o.small) { g.shadowColor = css(base, .9); g.shadowBlur = r * .9; }
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
    g.shadowBlur = 0;
    g.lineWidth = Math.max(px / 260, r * .09); g.strokeStyle = css(edge, .85); g.stroke();
    g.restore();
  }
}

const live = new Set();
let raf = 0, last = 0;
function tick(now) {
  raf = 0;
  for (const o of live) if (o.was && !o.cv.isConnected) live.delete(o);
  if (!live.size) return;
  raf = requestAnimationFrame(tick);
  if (now - last < 30) return;                      // 30 кадров хватает, телефон не греется
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  const calm = still();
  for (const o of live) {
    if (!o.cv.isConnected) continue;
    o.was = true;
    const moving = Math.abs(o.want - o.shown) > .001;
    o.shown += (o.want - o.shown) * Math.min(1, dt * 7);
    const col = neon();
    if (calm && !moving && o.col === col) continue;
    if (!calm) o.t += dt;
    o.col = col;
    draw(o.cv, o, o.t);
  }
}

// size — сторона в px; small — упрощённый шар для шапки; progress — начальная
// доля видимых дисков. Возвращает canvas, у него есть setProgress(0..1).
export function makeOrb({ size = 120, small = false, progress = 1, cls = '' } = {}) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
  cv.className = 'orb ' + cls;
  cv.setAttribute('aria-hidden', 'true');
  const o = { cv, small, t: 0, shown: progress, want: progress, was: false, col: '' };
  cv.setProgress = p => { o.want = Math.max(0, Math.min(1, p)); };
  draw(cv, o, 0);
  live.add(o);
  if (!raf) raf = requestAnimationFrame(tick);
  return cv;
}

// Ставит шар во все пустые места [data-orb="размер"] внутри root.
export function mountOrbs(root = document) {
  for (const el of root.querySelectorAll('[data-orb]')) {
    if (!el.firstChild) el.append(makeOrb({ size: +el.dataset.orb || 120, small: el.dataset.small === '1' }));
  }
}
