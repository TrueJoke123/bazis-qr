// Обработка готового рендера: свет, лампы, цвет, детали, кадр — без нового расчёта. Считает видеокарта (WebGL2),
// поэтому ползунки действуют сразу, а сохраняется картинка в полном размере.
// nrm — карта поверхностей кадра (photoNormals в photo.js): по ней свет ложится на грани, а не пятном на картинку.
import { holdPeek } from './photo.js';
const VS = `#version 300 es
in vec2 p; out vec2 uv; void main() { uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, nrm; uniform vec2 res; uniform float hasN;
uniform float ev, con, hi, sh, warm, tint, sat, vib, sharp, clar, bloom, vig, grain, side, sideA, sideH;
uniform vec4 lp[4]; uniform vec4 lc[4]; uniform int ln;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 srgb(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
vec3 blur(float l) { vec2 t = exp2(l) / res; vec3 s = vec3(0.); float w = 0.;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float k = exp(-float(x * x + y * y) / 2.5); s += k * textureLod(src, uv + vec2(x, y) * t * .8, l).rgb; w += k; } return s / w; }
void main() {
  vec3 s = textureLod(src, uv, 0.).rgb;
  if (sharp > 0.) s += (s - blur(.6)) * sharp * 1.6;
  if (clar != 0.) s += (s - blur(max(3., log2(res.y) - 5.5))) * clar * .55;
  vec3 c = lin(clamp(s, 0., 1.));
  vec4 N = texture(nrm, uv); vec3 n = normalize(N.xyz * 2. - 1. + 1e-4); float on = hasN * N.a, ar = res.x / res.y;
  if (side != 0.) { vec3 d = normalize(vec3(cos(sideA), sin(sideA), sideH));
    float k = mix(dot((uv - .5) * 1.6, d.xy), dot(n, d) - .35, on); c *= max(.05, 1. + side * k * mix(.35, 1.5, on)); }
  for (int i = 0; i < 4; i++) { if (i >= ln) break;
    vec2 q = (lp[i].xy - uv) * vec2(ar, 1.); float f = exp(-dot(q, q) / (2. * lp[i].z * lp[i].z));
    float k = mix(1., .25 + 1.35 * max(0., dot(n, normalize(vec3(q, lp[i].z * .7)))), on);
    c = lp[i].w >= 0. ? c * (1. + lp[i].w * f * k * lc[i].rgb) + lp[i].w * f * .012 * lc[i].rgb : c * mix(1., 1. / (1. - lp[i].w * 1.5), f); }
  c *= exp2(ev) * vec3(1. + .3 * warm, 1. - .16 * tint, 1. - .3 * warm);
  if (hi != 0. || sh != 0.) { float b = lum(blur(max(2., log2(res.y) - 6.)));
    c *= exp2(1.3 * sh * (1. - smoothstep(0., .55, b)) + 1.1 * hi * smoothstep(.45, 1., b)); }
  if (bloom > 0.) { vec3 g = vec3(0.); float L = log2(res.y); for (int i = 0; i < 4; i++) { vec3 b = lin(blur(L - 7.5 + float(i))); g += b * smoothstep(.45, .95, lum(b)); } c += g * bloom * .28; }
  s = srgb(c);
  s = (s - .5) * (con >= 0. ? 1. + con * 1.2 : 1. + con * .7) + .5;
  float l = lum(s), m = max(s.r, max(s.g, s.b)) - min(s.r, min(s.g, s.b));
  s = mix(vec3(l), s, max(0., 1. + sat + vib * (1. - smoothstep(0., .6, m))));
  vec2 v = (uv - .5) * vec2(mix(1., ar, .5), 1.); s *= 1. - vig * smoothstep(.18, .85, length(v) * 1.15);
  if (grain > 0.) { vec2 g = floor(uv * res / max(1., res.y / 1100.)); s += (fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453) - .5) * grain * .16; }
  o = vec4(clamp(s, 0., 1.), 1.);
}`;

const F = {   // поле: [название, мин, макс]
  ev: ['Яркость', -100, 100], con: ['Контраст', -100, 100], hi: ['Светлые места', -100, 100], sh: ['Тени', -100, 100],
  side: ['Боковой свет', 0, 100], sideA: ['Откуда светит', 0, 360], sideH: ['Спереди', 0, 100],
  warm: ['Теплее / холоднее', -100, 100], tint: ['Оттенок', -100, 100], sat: ['Насыщенность', -100, 100], vib: ['Сочность', -100, 100],
  sharp: ['Резкость', 0, 100], clar: ['Чёткость', -100, 100], bloom: ['Свечение', 0, 100], vig: ['Затемнить края', 0, 100], grain: ['Плёночное зерно', 0, 100],
};
const GROUPS = [['Свет', ['ev', 'con', 'hi', 'sh', 'side', 'sideA', 'sideH']], ['Цвет', ['warm', 'tint', 'sat', 'vib']], ['Детали', ['sharp', 'clar', 'bloom', 'vig', 'grain']]];
const LAMP = { s: ['Сила', -100, 300], r: ['Размер', 5, 80], w: ['Теплота', -100, 100] };
const ZERO = () => ({ ...Object.fromEntries(Object.keys(F).map(k => [k, 0])), sideA: 150, sideH: 40, lamps: [], ar: '' });
const PRESETS = { 'Как есть': {}, 'Каталог': { ev: 12, con: 14, sh: 22, sharp: 35, clar: 15, vib: 15 }, 'Дневной': { ev: 14, warm: -10, sh: 30, hi: -12, vib: 12 }, 'Тёплый вечер': { ev: -8, warm: 38, con: 12, bloom: 40, vig: 35 },
  'Контрастный свет': { side: 60, con: 14, clar: 20, vig: 15 }, 'Кино': { con: 20, sat: -18, warm: 10, sh: -12, vig: 45, grain: 25 }, 'Чёрно-белый': { sat: -100, con: 22, clar: 20, grain: 15 } };
const RATIO = { '': 'Весь кадр', '1:1': '1:1', '4:5': '4:5', '3:2': '3:2', '16:9': '16:9', '9:16': '9:16' };

function engine(img, nrm) {
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth || img.width; cv.height = img.naturalHeight || img.height;
  const gl = cv.getContext('webgl2', { preserveDrawingBuffer: true, alpha: false, antialias: false }); if (!gl) throw new Error('нужен браузер с WebGL2');
  const pr = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(pr, sh); }
  gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  const tex = (u, im, mip) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    if (im) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
  tex(0, img, true); tex(1, nrm, false);
  const U = n => gl.getUniformLocation(pr, n);
  gl.uniform1i(U('src'), 0); gl.uniform1i(U('nrm'), 1); gl.uniform2f(U('res'), cv.width, cv.height); gl.uniform1f(U('hasN'), nrm ? 1 : 0);
  gl.viewport(0, 0, cv.width, cv.height);
  return { cv, draw(p) {
    for (const k of Object.keys(F)) gl.uniform1f(U(k), k === 'sideA' ? p[k] * Math.PI / 180 : k === 'ev' ? p[k] / 50 : k === 'con' ? p[k] / 100 * 0.8 : p[k] / 100);
    const L = p.lamps.slice(0, 4), P = new Float32Array(16), C = new Float32Array(16);
    L.forEach((l, i) => { P.set([l.x, 1 - l.y, l.r / 100, l.s / 100], i * 4); C.set([1 + 0.45 * l.w / 100, 1, 1 - 0.55 * l.w / 100, 1], i * 4); });
    gl.uniform4fv(U('lp'), P); gl.uniform4fv(U('lc'), C); gl.uniform1i(U('ln'), L.length);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }, free() { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } };
}
// Кадр по соотношению сторон: доли, которые срезаются с каждой стороны
const cropOf = (w, h, r) => { if (!r) return [0, 0]; const [a, b] = r.split(':').map(Number), k = a / b, c = w / h; return c > k ? [(1 - k / c) / 2, 0] : [0, (1 - c / k) / 2]; };

// host — окно рендера; url — готовая картинка; saved — прежние настройки; filter — коррекция поверх (как в окне рендера)
// onApply(url, настройки) — новая картинка
export async function openPost(host, { url, nrm, saved, filter, onApply }) {
  const img = new Image(); img.src = url; await img.decode();
  const p = { ...ZERO(), ...(saved || {}) }; p.lamps = (p.lamps || []).map(l => ({ ...l }));
  const g = engine(img, nrm);
  const el = document.createElement('div'); el.className = 'pp';
  const sl = (k, d, v, attr) => `<label><span>${d[0]}</span><input type="range" min="${d[1]}" max="${d[2]}" value="${v}" ${attr}="${k}"><b>${v}</b><button type="button" class="r0" data-r0="${k}" title="Сбросить" aria-label="Сбросить">↺</button></label>`;
  const LD = { s: 60, r: 22, w: 30 }, Z0 = ZERO();        // значения «по умолчанию» для кнопок сброса
  const r0sync = () => el.querySelectorAll('.r0').forEach(b => { const i = b.parentNode.querySelector('input'); b.disabled = +i.value === (i.dataset.lf ? LD[i.dataset.lf] : Z0[i.dataset.f]); });
  el.innerHTML = `<div class="pp-v"><div class="pp-c"></div><div class="pp-z"><button data-z="-" title="Отдалить">−</button><b>100%</b><button data-z="+" title="Приблизить">+</button><button data-z="0" title="Вся картинка">⤢</button></div></div>
    <div class="pp-p"><div class="pp-h"><b>Обработка рендера</b><button class="pp-x" title="Закрыть без сохранения">✕</button></div>
      <div class="pp-s">
        <div class="pp-pre">${Object.keys(PRESETS).map(k => `<button data-pre="${k}">${k}</button>`).join('')}</div>
        <details open><summary>Лампы</summary><div class="pp-l"></div></details>
        ${GROUPS.map(([n, ks], i) => `<details${i ? '' : ' open'}><summary>${n}</summary>${ks.map(k => sl(k, F[k], p[k], 'data-f')).join('')}</details>`).join('')}
        <details><summary>Кадр</summary><div class="pp-pre">${Object.entries(RATIO).map(([k, n]) => `<button data-ar="${k}">${n}</button>`).join('')}</div></details>
      </div>
      <div class="pp-b"><button class="pp-was" title="Держите, чтобы увидеть картинку без обработки">Было</button><button class="pp-0">Сбросить</button><button class="pp-ok primary">Применить</button></div></div>`;
  const $ = s => el.querySelector(s), box = $('.pp-c'); box.appendChild(g.cv); g.cv.style.filter = filter || '';
  let sel = p.lamps.length ? 0 : -1, raf = 0, was = false;
  const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; g.draw(was ? ZERO() : p); }); };
  // «Было» и удержание: совсем исходная картинка — и без коррекции цвета
  const peekShow = on => { was = on; g.cv.style.filter = on ? '' : filter || ''; el.querySelectorAll('.ph-raw').forEach(x => x.remove()); if (on) pv.insertAdjacentHTML('beforeend', '<span class="ph-raw">Исходник</span>'); draw(); };
  // ---- масштаб и перемещение: колёсико, щипок, кнопки; тянуть — сдвиг
  const pv = $('.pp-v'), T = { z: 1, x: 0, y: 0 };
  const place = () => {
    const r = pv.getBoundingClientRect(), w = box.offsetWidth * T.z, h = box.offsetHeight * T.z, mx = Math.max(0, (w - r.width) / 2) + r.width * 0.3, my = Math.max(0, (h - r.height) / 2) + r.height * 0.3;
    T.x = Math.min(mx, Math.max(-mx, T.x)); T.y = Math.min(my, Math.max(-my, T.y));
    box.style.transform = `translate(${T.x}px, ${T.y}px) scale(${T.z})`; box.style.setProperty('--z', T.z); $('.pp-z b').textContent = Math.round(T.z * 100) + '%';
  };
  const zoomAt = (k, cx, cy) => {                          // точка под курсором остаётся на месте
    const r = pv.getBoundingClientRect(), z = Math.min(10, Math.max(1, T.z * k)), q = z / T.z, X = (cx ?? r.left + r.width / 2) - r.left - r.width / 2, Y = (cy ?? r.top + r.height / 2) - r.top - r.height / 2;
    T.x = X - (X - T.x) * q; T.y = Y - (Y - T.y) * q; T.z = z; if (z === 1 && k < 1) T.x = T.y = 0; place();
  };
  // холст вписываем сами: точки ламп считаются от его рамки
  const fit = () => { const r = $('.pp-v').getBoundingClientRect(), k = Math.min((r.width - 16) / g.cv.width, (r.height - 16) / g.cv.height); if (k > 0) { box.style.width = g.cv.width * k + 'px'; box.style.height = g.cv.height * k + 'px'; place(); } };
  const crop = () => { const [x, y] = cropOf(g.cv.width, g.cv.height, p.ar); g.cv.style.clipPath = p.ar ? `inset(${y * 100}% ${x * 100}%)` : ''; el.querySelectorAll('[data-ar]').forEach(b => b.classList.toggle('on', b.dataset.ar === p.ar)); };
  const lamps = () => {
    box.querySelectorAll('.pp-lamp').forEach(x => x.remove());
    p.lamps.forEach((l, i) => { const h = document.createElement('div'); h.className = 'pp-lamp' + (i === sel ? ' on' : ''); h.textContent = i + 1; h.dataset.i = i; h.style.left = l.x * 100 + '%'; h.style.top = l.y * 100 + '%'; box.appendChild(h); });
    const l = p.lamps[sel];
    $('.pp-l').innerHTML = `<div class="pp-pre">${p.lamps.map((_, i) => `<button data-li="${i}"${i === sel ? ' class="on"' : ''}>Лампа ${i + 1}</button>`).join('')}${p.lamps.length < 4 ? '<button data-add>＋ Лампа</button>' : ''}${l ? '<button data-del title="Убрать лампу">🗑</button>' : ''}</div>`
      + (l ? '<small>Перетащите кружок на картинке туда, где нужен свет. Сила меньше нуля — затемнение.</small>' + Object.entries(LAMP).map(([k, d]) => sl(k, d, l[k], 'data-lf')).join('') : '<small>Добавьте лампу и осветите нужное место.</small>');
    r0sync();
  };
  const all = () => { el.querySelectorAll('[data-f]').forEach(i => { i.value = p[i.dataset.f]; i.nextElementSibling.textContent = i.value; }); lamps(); crop(); draw(); r0sync(); };
  el.addEventListener('input', e => {
    const t = e.target, v = +t.value; if (t.nextElementSibling) t.nextElementSibling.textContent = v;
    if (t.dataset.f) p[t.dataset.f] = v; else if (t.dataset.lf && p.lamps[sel]) p.lamps[sel][t.dataset.lf] = v;
    draw(); r0sync();
  });
  const close = () => { removeEventListener('resize', fit); document.removeEventListener('keydown', key, true); g.free(); el.remove(); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  el.addEventListener('click', async e => {
    e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.r0) { e.preventDefault(); const i = b.parentNode.querySelector('input'); i.value = i.dataset.lf ? LD[d.r0] : Z0[d.r0]; i.dispatchEvent(new Event('input', { bubbles: true })); }
    else if (d.z) { if (d.z === '0') { T.z = 1; T.x = T.y = 0; place(); } else zoomAt(d.z === '+' ? 1.4 : 1 / 1.4); }
    else if (d.pre) { Object.assign(p, ZERO(), PRESETS[d.pre], { lamps: p.lamps, ar: p.ar }); all(); }
    else if (d.ar != null) { p.ar = d.ar; crop(); }
    else if (d.li) { sel = +d.li; lamps(); }
    else if ('add' in d) { p.lamps.push({ x: 0.5, y: 0.4, s: 60, r: 22, w: 30 }); sel = p.lamps.length - 1; lamps(); draw(); }
    else if ('del' in d) { p.lamps.splice(sel, 1); sel = p.lamps.length - 1; lamps(); draw(); }
    else if (b.matches('.pp-0')) { Object.assign(p, ZERO()); sel = -1; all(); }
    else if (b.matches('.pp-x')) close();
    else if (b.matches('.pp-ok')) {
      b.disabled = true; g.draw(p);
      const [cx, cy] = cropOf(g.cv.width, g.cv.height, p.ar), c = document.createElement('canvas');
      c.width = Math.round(g.cv.width * (1 - 2 * cx)); c.height = Math.round(g.cv.height * (1 - 2 * cy));
      c.getContext('2d').drawImage(g.cv, -Math.round(g.cv.width * cx), -Math.round(g.cv.height * cy));
      const out = c.toDataURL('image/png'); close(); onApply(out, p);
    }
  });
  const wb = $('.pp-was'); wb.onpointerdown = () => peekShow(true); wb.onpointerup = wb.onpointerleave = wb.onpointercancel = () => { if (was) peekShow(false); };
  // картинка: держать палец или правую кнопку — исходник; тянуть — сдвиг; два пальца — масштаб
  const hold = holdPeek(pv, on => { if (on && (lampDrag || F2.size > 1)) return false; if (on) drag = null; peekShow(on); });
  const F2 = new Map(); let drag = null, moved = false, lampDrag = false, pin = null;
  const pair = () => { const [a, b] = [...F2.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  pv.addEventListener('contextmenu', e => e.preventDefault());
  pv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0022), e.clientX, e.clientY); }, { passive: false });
  pv.addEventListener('dblclick', e => { if (e.target.closest('.pp-lamp, .pp-z')) return; if (T.z > 1) { T.z = 1; T.x = T.y = 0; place(); } else zoomAt(2.5, e.clientX, e.clientY); });
  pv.addEventListener('pointerdown', e => {
    if (e.target.closest('.pp-lamp, .pp-z')) return;
    F2.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (F2.size === 1) moved = false;
    if (F2.size === 2) { pin = pair(); drag = null; moved = true; return; }
    if (e.button === 2) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; pv.setPointerCapture(e.pointerId);
  });
  pv.addEventListener('pointermove', e => {
    if (!F2.has(e.pointerId)) return; F2.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (F2.size === 2 && pin) { const q = pair(); T.x += q.x - pin.x; T.y += q.y - pin.y; zoomAt(q.d / pin.d, q.x, q.y); pin = q; return; }
    if (!drag || e.pointerId !== drag.id || hold.on) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true; pv.classList.add('grab'); T.x += dx; T.y += dy; drag.x = e.clientX; drag.y = e.clientY; place();
  });
  const pUp = e => { F2.delete(e.pointerId); pin = null; const f = [...F2][0]; drag = f ? { ...f[1], id: f[0] } : null; if (!f) pv.classList.remove('grab'); };
  pv.addEventListener('pointerup', pUp); pv.addEventListener('pointercancel', pUp);
  box.addEventListener('pointerdown', e => {
    const h = e.target.closest('.pp-lamp'); if (!h) return; e.preventDefault(); lampDrag = true;
    const i = +h.dataset.i, l = p.lamps[i]; if (sel !== i) { sel = i; lamps(); }
    const move = m => { const r = g.cv.getBoundingClientRect(); l.x = Math.min(1, Math.max(0, (m.clientX - r.left) / r.width)); l.y = Math.min(1, Math.max(0, (m.clientY - r.top) / r.height));
      const q = box.querySelector(`.pp-lamp[data-i="${i}"]`); q.style.left = l.x * 100 + '%'; q.style.top = l.y * 100 + '%'; draw(); };
    const up = () => { lampDrag = false; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  document.addEventListener('keydown', key, true); addEventListener('resize', fit);
  host.appendChild(el); fit(); all();
}
