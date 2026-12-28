// «На весь экран» на телефоне и в приложении: документ (или 3D) занимает весь экран, шапка и панели сайта прячутся.
// Выход — крестик, «Назад» телефона или Esc. Где браузер не умеет убирать свою строку (iPhone) — занимаем всё остальное место.
// Документ из листов в этом режиме листается по одному листу, экран альбомный (js/sheetpager.js).
import { openPager, closePager, pagerLive, pagerStage, pagerTab } from './sheetpager.js';
const H = document.documentElement, KA = () => window.KonturAndroid;
const phone = matchMedia('(max-width: 900px), (pointer: coarse) and (hover: none)');
const IN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>', OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
let btn = null, on = false, shown = false, native = false, timer = 0, land = false;

// Поворот экрана: приложение — своим мостом (с 1.0.3), браузер — сам, если умеет; иначе лист поворачивает sheetpager.js
function turn(v) {
  if (land === v) return; land = v;
  const A = KA(); if (A) { try { if (A.landscape) A.landscape(v); } catch { /* старая версия приложения */ } return; }
  try { const o = screen.orientation; if (!o) return; if (v) { if (o.lock) o.lock('landscape').catch(() => {}); } else if (o.unlock) o.unlock(); } catch { /* iPhone */ }
}
// Кнопка: в листах — на самом листе, в документах приложения — справа от «Итого», иначе — поверх страницы
function place() {
  const st = on && pagerStage(), foot = !on && H.classList.contains('k-docs') && document.querySelector('#kFoot'), mic = document.querySelector('#micBtn');
  const to = st || foot || document.body;
  if (btn.parentElement !== to) { if (foot) foot.insertBefore(btn, foot.querySelector('#kOpen3d')); else to.append(btn); }
  if (mic && H.classList.contains('kapp') && mic.parentElement !== (st || document.body)) (st || document.body).append(mic);
}
function pages() {                                        // какой документ открыт сейчас: листы могут перерисоваться или смениться
  if (!on) { closePager(); turn(false); place(); return; }
  const tab = [...document.querySelectorAll('.page')].find(t => !t.hidden && t.offsetParent !== null && t.querySelector('.sc-sheet'));
  if (pagerLive() && pagerTab() === tab) return;
  document.body.append(btn); const mic = document.querySelector('#micBtn'); if (mic && H.classList.contains('kapp')) document.body.append(mic);
  closePager();
  const ok = !!tab && phone.matches && openPager(tab); turn(ok); place();
}

function sys(v) {                                         // строка браузера и телефона
  const A = KA(); if (A && A.fullscreen) { try { A.fullscreen(v); } catch { /* старая версия приложения */ } return; }
  try {
    if (v && H.requestFullscreen) { const p = H.requestFullscreen({ navigationUI: 'hide' }); native = true; if (p && p.then) p.then(() => { if (land) { land = false; turn(true); } }, () => { native = false; }); }
    else if (!v && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch { native = false; }
}
function paint() {
  if (!btn) return;
  btn.hidden = !(on || (shown && phone.matches));
  btn.innerHTML = on ? OUT : IN + '<span>На весь экран</span>';
  btn.title = on ? 'Выйти из полноэкранного вида' : 'Развернуть на весь экран'; btn.setAttribute('aria-label', btn.title); place();
}
function set(v, back) {
  if (on === v) return; on = v;
  H.classList.toggle('docfull', v); paint(); sys(v);
  clearInterval(timer); if (v) timer = setInterval(pages, 400); pages();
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
    document.body.append(btn); phone.addEventListener('change', paint); addEventListener('kontur-screen', () => { if (!on) place(); });
    addEventListener('popstate', () => { if (on) set(false, true); });
    document.addEventListener('fullscreenchange', () => { if (native && !document.fullscreenElement && on) { native = false; set(false); } });
    addEventListener('keydown', e => { if (e.key === 'Escape' && on && !document.fullscreenElement) set(false); });
  }
  if (!shown && on) set(false); else paint();
}
