// «На весь экран» на телефоне и в приложении: документ (или 3D) занимает весь экран, шапка и панели сайта прячутся.
// Выход — крестик, «Назад» телефона или Esc. Где браузер не умеет убирать свою строку (iPhone) — занимаем всё остальное место.
const H = document.documentElement, KA = () => window.KonturAndroid;
const phone = matchMedia('(max-width: 900px), (pointer: coarse) and (hover: none)');
const IN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>', OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
let btn = null, on = false, shown = false, native = false;

function sys(v) {                                         // строка браузера и телефона
  const A = KA(); if (A && A.fullscreen) { try { A.fullscreen(v); } catch { /* старая версия приложения */ } return; }
  try {
    if (v && H.requestFullscreen) { const p = H.requestFullscreen({ navigationUI: 'hide' }); native = true; if (p && p.catch) p.catch(() => { native = false; }); }
    else if (!v && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch { native = false; }
}
function paint() {
  if (!btn) return;
  btn.hidden = !(on || (shown && phone.matches));
  btn.innerHTML = on ? OUT : IN + '<span>На весь экран</span>';
  btn.title = on ? 'Выйти из полноэкранного вида' : 'Развернуть на весь экран'; btn.setAttribute('aria-label', btn.title);
}
function set(v, back) {
  if (on === v) return; on = v;
  H.classList.toggle('docfull', v); paint(); sys(v);
  if (v) history.pushState({ ...(history.state || {}), kFull: 1 }, '');
  else if (!back && history.state && history.state.kFull) history.back();
  const re = () => dispatchEvent(new Event('resize')); requestAnimationFrame(re); setTimeout(re, 350);
}
export const isFull = () => on;
export const setFull = v => set(!!v);
// show — на этой странице есть что разворачивать
export function docFull(show) {
  shown = !!show;
  if (!btn) {
    btn = document.createElement('button'); btn.type = 'button'; btn.id = 'docFull'; btn.className = 'noprint'; btn.onclick = () => set(!on);
    document.body.append(btn); phone.addEventListener('change', paint);
    addEventListener('popstate', () => { if (on) set(false, true); });
    document.addEventListener('fullscreenchange', () => { if (native && !document.fullscreenElement && on) { native = false; set(false); } });
    addEventListener('keydown', e => { if (e.key === 'Escape' && on && !document.fullscreenElement) set(false); });
  }
  if (!shown && on) set(false); else paint();
}
