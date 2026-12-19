// Фирменный знак KONTUR — три неоновых ромба-слоя (розовый, сиреневый, голубой).
// Ромбы прорисовываются линией снизу вверх, держатся, затем стираются в обратном порядке.
// Три режима: шапка (значок + надпись печатается по буквам), главная и экран загрузки
// (крупный знак, слои «дышат» — расходятся и сходятся). Анимация — Web Animations API,
// без CSS-вставок, поэтому политика безопасности страницы её не блокирует.

const NS = 'http://www.w3.org/2000/svg';
const CYCLE = 6500;                                     // длина круга, мс (как в присланном видео)
// Знак анимируется всегда, и на телефонах: там часто включено «Убрать анимацию» / энергосбережение
// (prefers-reduced-motion), и логотип стоял неподвижно. Движение мягкое — прорисовка линией.
const still = () => false;
let uid = 0;

// Ромб: левая вершина → нижняя → правая → верхняя. С этого места и начинается линия.
const RH = (cy, w = 38, h = 18) => `M${50 - w} ${cy}L50 ${cy + h}L${50 + w} ${cy}L50 ${cy - h}Z`;

// Доли круга, когда слой рисуется и стирается: [начало, конец рисования, начало, конец стирания].
const T_FULL = [[0, .085, .80, .88], [.085, .17, .72, .80], [.17, .255, .64, .72]];
const T_HEAD = [[0, .08, .80, .88], [.08, .16, .74, .82], [.16, .24, .68, .76]];

function run(el, frames, ms = CYCLE) {
  try { return el.animate(frames, { duration: ms, iterations: Infinity, easing: 'linear' }); } catch { return null; }
}
// L — длина контура ромба. Длины считаем сами, без pathLength: Safari на iPhone pathLength для пунктира
// не учитывал — ромбы стояли пунктиром и не прорисовывались.
const draw = ([a, b, c, d], L) => { const h = L + 1; return [
  { offset: 0, strokeDashoffset: h }, { offset: a, strokeDashoffset: h, easing: 'ease-in-out' },
  { offset: b, strokeDashoffset: 0 }, { offset: c, strokeDashoffset: 0, easing: 'ease-in-out' },
  { offset: d, strokeDashoffset: h }, { offset: 1, strokeDashoffset: h }]; };

// Буквы надписи: появляются по одной снизу, исчезают с конца.
function typeText(tx, from, to) {
  if (!tx.dataset.typed) {
    const s = tx.textContent.trim();
    tx.textContent = '';
    tx.setAttribute('aria-label', s);
    for (const ch of s) { const i = document.createElement('i'); i.textContent = ch; i.setAttribute('aria-hidden', 'true'); tx.append(i); }
    tx.dataset.typed = '1';
  }
  if (still()) return;
  const L = [...tx.children], n = L.length, step = .012;
  L.forEach((el, k) => {
    const a = from + k * step, b = to - (n - 1 - k) * step;
    const off = { opacity: 0, transform: 'translateY(.35em)' }, on = { opacity: 1, transform: 'none' };
    run(el, [{ offset: 0, ...off }, { offset: a, ...off }, { offset: a + .03, ...on },
      { offset: b - .03, ...on }, { offset: b, ...off }, { offset: 1, ...off }]);
  });
}

// size — сторона в px; small — значок для шапки (тоньше прорисован, без «дыхания»);
// type — элемент с надписью, которая печатается вместе со значком. Возвращает <svg>.
export function makeOrb({ size = 120, small = false, type = null, cls = '' } = {}) {
  const id = 'klg' + (++uid);
  const sv = document.createElementNS(NS, 'svg');
  sv.setAttribute('viewBox', '0 0 100 100');
  sv.setAttribute('class', `orb kl ${small ? 'small' : 'full'} ${cls}`.trim());
  sv.setAttribute('aria-hidden', 'true');
  sv.style.setProperty('--kls', small ? 6.5 : Math.max(2.2, 360 / size));
  const blur = small ? 2.2 : 2.6;
  sv.innerHTML = `<defs><filter id="${id}" x="-30%" y="-30%" width="160%" height="160%">`
    + `<feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="b"/>`
    + `<feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
    + `<g class="klg" filter="url(#${id})"></g>`;
  const g = sv.lastChild, calm = still();
  const gap = small ? 21 : 22, H = small ? 17 : 18, W = small ? 40 : 38;
  // Снизу вверх: розовый, сиреневый, голубой.
  [[gap, 'k1'], [0, 'k2'], [-gap, 'k3']].forEach(([dy, c], i) => {
    const lay = document.createElementNS(NS, 'g');
    const p = document.createElementNS(NS, 'path');
    const L = 4 * Math.hypot(W, H);
    p.setAttribute('d', RH(50 + dy, W, H));
    p.setAttribute('class', c);
    p.style.setProperty('--kd', L.toFixed(2));
    p.style.setProperty('--kg', (L + 2).toFixed(2));
    p.style.strokeDashoffset = calm ? '0' : (L + 1).toFixed(2);
    lay.append(p); g.append(lay);
    if (calm) return;
    const t = (small ? T_HEAD : T_FULL)[i];
    run(p, draw(t, L));
    if (!small && i !== 1) {                            // крайние слои расходятся и сходятся
      const s = i ? -1 : 1, mid = .46;
      const z = { transform: 'translateY(0px)' }, far = { transform: `translateY(${s * 7}px)` };
      run(lay, [{ offset: 0, ...z }, { offset: .27, ...z, easing: 'ease-in-out' }, { offset: mid, ...far, easing: 'ease-in-out' },
        { offset: .64, ...z }, { offset: 1, ...z }]);
    }
  });
  if (type) typeText(type, .25, .67);
  // Крупный знак (главная, экран загрузки) ещё и плавно «парит». transform считает видеокарта, поэтому
  // движение не замирает, даже когда телефон занят разбором модели при загрузке.
  if (!small && !calm) {
    sv.style.willChange = 'transform';
    try { sv.animate([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-3%) scale(1.04)' }, { transform: 'translateY(0) scale(1)' }],
      { duration: 3200, iterations: Infinity, easing: 'ease-in-out' }); } catch { /* старый браузер */ }
  }
  sv.setProgress = () => {};                            // раньше шар зависел от процента загрузки; теперь полоса отдельно
  return sv;
}

// Ставит знак во все пустые места [data-orb="размер"] внутри root.
// У значка шапки (data-small="1") надпись рядом с атрибутом data-type печатается вместе с ним.
export function mountOrbs(root = document) {
  for (const el of root.querySelectorAll('[data-orb]')) {
    if (el.firstChild) continue;
    const small = el.dataset.small === '1';
    const type = small && el.parentNode ? el.parentNode.querySelector('[data-type]') : null;
    el.append(makeOrb({ size: +el.dataset.orb || 120, small, type }));
  }
}
