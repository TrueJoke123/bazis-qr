// Нажатие видно: кнопка вспыхивает цветом неона сайта. Рисует сам браузер (Web Animations) — стили и размеры кнопок не трогаем.
const SEL = 'button, .btn, summary, [role="button"], [role="tab"], label.chk, a.tile, .stile';
let last = null;
function flash(el) {
  if (!el.animate) return;
  const cs = getComputedStyle(el), neon = cs.getPropertyValue('--neon').trim() || cs.getPropertyValue('--accent').trim() || '#a855f7', was = cs.boxShadow && cs.boxShadow !== 'none' ? ', ' + cs.boxShadow : '';
  const at = (a, r, s) => `0 0 0 ${s}px color-mix(in srgb, ${neon} ${a}%, transparent), 0 0 ${r}px ${Math.round(r / 4)}px color-mix(in srgb, ${neon} ${Math.round(a * .8)}%, transparent), inset 0 0 ${r}px color-mix(in srgb, ${neon} ${Math.round(a * .7)}%, transparent)${was}`;
  if (last && last.el === el) last.a.cancel();
  const a = el.animate([{ boxShadow: at(90, 20, 2), filter: 'brightness(1.25)' }, { boxShadow: at(75, 24, 2), filter: 'brightness(1.18)', offset: .35 }, { boxShadow: at(0, 30, 6), filter: 'brightness(1)' }], { duration: 460, easing: 'ease-out' });
  last = { el, a };
}
export function startTapFx() {
  const hit = t => { const el = t && t.closest && t.closest(SEL); return el && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !document.body.classList.contains('layedit') ? el : null; };
  addEventListener('pointerdown', e => { if (e.button > 0) return; const el = hit(e.target); if (el) flash(el); }, { capture: true, passive: true });
  addEventListener('keydown', e => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { const el = hit(e.target); if (el) flash(el); } }, { capture: true, passive: true });
}
