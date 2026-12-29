// Настройки поверхности материала: прозрачность, зеркальность, резкость и яркость блика.
// Хранятся рядом с картинкой в «Материалах» (mat.r[ключ].f) и общие для 3D, «Студии» и «Рендера».
// f = { o, m, s, b } — всё 0…100; b = 50 — обычная яркость блика. null — как в Базисе.
export const FIN = [['o', 'Прозрачность'], ['m', 'Зеркальность'], ['s', 'Резкость блика'], ['b', 'Яркость блика']];
export const PRESETS = { matt: ['Матовый', { o: 0, m: 0, s: 12, b: 25 }], gloss: ['Глянец', { o: 0, m: 0, s: 94, b: 80 }], glass: ['Стекло', { o: 82, m: 0, s: 98, b: 60 }], mirror: ['Зеркало', { o: 0, m: 100, s: 99, b: 50 }] };
const lim = (v, d) => (isFinite(+v) && v !== null ? Math.min(100, Math.max(0, Math.round(+v))) : d);
export const okFin = f => f && typeof f === 'object' ? { o: lim(f.o, 0), m: lim(f.m, 0), s: lim(f.s, 16), b: lim(f.b, 50) } : null;
// Что стоит сейчас — в тех же четырёх числах, чтобы ползунки начинали с настоящего вида
export const finOf = l => ({ o: lim((1 - l.op) * 100, 0), m: lim(l.m * 100, 0), s: lim((0.95 - l.r) / 0.93 * 100, 16), b: 50 });
// Числа для материала three.js. look — вид без настроек { r, m, op }. noMap — картинку убрать (зеркало и стекло без рисунка), tint — чем красить вместо неё.
export function finLook(f, look) {
  f = okFin(f); if (!f) return null;
  const F0 = f.b > 50 ? 0.04 + (f.b - 50) / 50 * 0.2 : 0.04, q = Math.sqrt(F0), mir = f.m >= 90 && look.m < 0.6, gl = f.o >= 70 && look.op > 0.98;
  return { op: f.o > 0 ? Math.max(0.06, 1 - f.o / 100) : 1, m: f.m / 100, r: Math.max(0.02, 0.95 - 0.93 * f.s / 100), spec: Math.min(1, f.b / 50), ior: (1 + q) / (1 - q), noMap: mir || gl, tint: mir ? 'mirror' : gl ? 'glass' : '', b: f.b };
}
const same = (a, b) => !!a && !!b && FIN.every(([k]) => a[k] === b[k]);
// f — настройки или null, cur — что показывать на ползунках, пока настроек нет
export const finHtml = (f, cur) => { f = okFin(f); const v = f || cur;
  return `<div class="fin-p">${Object.entries(PRESETS).map(([k, [n, p]]) => `<button type="button" data-fp="${k}" class="${same(f, p) ? 'on' : ''}" aria-pressed="${same(f, p)}">${n}</button>`).join('')}<button type="button" data-fp="" class="${f ? '' : 'on'}" aria-pressed="${!f}">Как было</button></div>
    <div class="fin-r">${FIN.map(([k, n]) => `<label><span>${n}</span><b>${v[k]}</b><input type="range" min="0" max="100" step="1" data-f="${k}" value="${v[k]}"></label>`).join('')}</div>`; };
// Слушает нажатия и ползунки внутри host; set(f | null, готово) — готово: отпустили ползунок или нажали набор
export function finBind(host, get, set) {
  host.addEventListener('click', e => { const b = e.target.closest('[data-fp]'); if (b) set(b.dataset.fp ? { ...PRESETS[b.dataset.fp][1] } : null, true); });
  const move = done => e => { const k = e.target.dataset && e.target.dataset.f; if (!k) return; e.target.parentNode.querySelector('b').textContent = e.target.value; set({ ...get(), [k]: +e.target.value }, done); };
  host.addEventListener('input', move(false)); host.addEventListener('change', move(true));
}
