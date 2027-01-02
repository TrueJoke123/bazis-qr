// Логотип на чертежах: нажали на него на листе — заменили картинку, поменяли размер и место.
// Владелец сохраняет для модели (review.brand, место — brand.pl {z, x, y}), остальные — только у себя (bqr-logo:<модель>, не синхронизируется).
// Размер и место — переменные --lgz, --lgx, --lgy: вёрстка листа от них не меняется, в печать попадают как на экране.
import { logoHtml } from './sheets.js';
const RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, MARK = '.sheet .sc-logo, .sc-sheet .sc-logo, .det-head .sc-logo, .dhlogo, .dw-lg .sc-logo';
const num = (v, a, b, d) => Number.isFinite(+v) && v !== null && v !== '' ? Math.min(b, Math.max(a, +v)) : d;
const cleanPl = p => p && typeof p === 'object' ? { z: num(p.z, 40, 250, 100), x: num(p.x, -400, 400, 0), y: num(p.y, -200, 200, 0) } : null;
let loc = null, pl = null, box = null, ctx = null, drag = null;
const key = id => 'bqr-logo:' + id;
function paint() { const r = document.documentElement.style, p = pl || { z: 100, x: 0, y: 0 }; r.setProperty('--lgz', p.z / 100); r.setProperty('--lgx', p.x + 'px'); r.setProperty('--lgy', p.y + 'px'); }
// При открытии модели: review — её общие настройки
export function loadLogo(id, review) {
  loc = null; try { const o = JSON.parse(localStorage.getItem(key(id))); if (o) loc = { logo: RE.test(o.logo || '') ? o.logo : '', pl: cleanPl(o.pl) }; } catch { /* ok */ }
  pl = (loc && loc.pl) || cleanPl(review && review.brand && review.brand.pl); paint();
}
export const localLogo = () => (loc && loc.logo) || '';
// Показать новый знак на уже нарисованных листах
function swap(src) {
  for (const e of document.querySelectorAll(MARK)) { const t = document.createElement('template'); t.innerHTML = logoHtml(src || 'base'); const n = t.content.firstElementChild; if (e.classList.contains('dhlogo')) n.classList.add('dhlogo'); n.classList.toggle('lg-on', !!box); e.replaceWith(n); }
}
const marks = on => document.querySelectorAll(MARK).forEach(e => e.classList.toggle('lg-on', on));
export function closeLogo() { if (!box) return; box.remove(); box = null; marks(false); }
// c: { id, own, logo() — какой знак сейчас, back() — какой без своей замены, shrink(file), save({ logo?, pl }) для владельца, done(), all() — для всех моделей или null }
export function openLogo(c) {
  closeLogo(); ctx = c; const was = { logo: c.logo(), pl: pl ? { ...pl } : null }; let src = was.logo, changed = false;
  const p = pl = pl ? { ...pl } : { z: 100, x: 0, y: 0 };
  box = document.createElement('div'); box.id = 'lgPop'; box.className = 'glass noprint'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Логотип на чертежах');
  box.innerHTML = `<div class="lg-h"><b>Логотип на чертежах</b><button type="button" data-l="x" aria-label="Закрыть">✕</button></div>
    <label class="btn grad">Заменить картинку<input type="file" accept="image/*" hidden></label>
    <label class="lg-z"><span>Размер</span><input type="range" min="40" max="250" step="5" value="${p.z}" aria-label="Размер логотипа"><output>${p.z}%</output></label>
    <small>Потяните логотип на листе, чтобы сдвинуть его.</small>
    <div class="lg-b"><button type="button" class="btn sm" data-l="home">На место</button><button type="button" class="btn sm" data-l="back">Прежний логотип</button>${c.all ? '<button type="button" class="btn sm" data-l="all">Для всех моделей</button>' : ''}</div>
    <div class="err" role="alert"></div><div class="lg-b"><button type="button" class="btn" data-l="x">Отмена</button><button type="button" class="btn grad" data-l="ok">Готово</button></div>
    <small>${c.own ? 'Сохранится для этой модели, увидят все, у кого есть ссылка.' : 'Сохранится только у вас, в этом браузере.'}</small>`;
  document.body.append(box); marks(true);
  const err = box.querySelector('.err'), rng = box.querySelector('[type=range]'), out = box.querySelector('output');
  rng.oninput = () => { p.z = +rng.value; out.textContent = p.z + '%'; paint(); };
  box.querySelector('[type=file]').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; err.textContent = ''; try { src = await c.shrink(f); changed = true; swap(src); } catch (x) { err.textContent = x.message; } };
  box.onclick = async e => {
    const b = e.target.closest('[data-l]'); if (!b) return; const k = b.dataset.l;
    if (k === 'x') { pl = was.pl; paint(); if (changed) swap(was.logo); return closeLogo(); }
    if (k === 'home') { Object.assign(p, { z: 100, x: 0, y: 0 }); rng.value = 100; out.textContent = '100%'; return paint(); }
    if (k === 'back') { src = c.back(); changed = true; return swap(src); }
    if (k === 'all') { pl = was.pl; paint(); closeLogo(); return c.all(); }
    b.disabled = true; err.textContent = ''; const flat = p.z === 100 && !p.x && !p.y ? null : { ...p }, own = src === c.back() ? '' : src;
    try {
      if (c.own) { await c.save({ logo: changed ? own : undefined, pl: flat }); loc = null; localStorage.removeItem(key(c.id)); }
      else { const logo = changed ? own : localLogo(); loc = logo || flat ? { logo, pl: flat } : null; if (loc) localStorage.setItem(key(c.id), JSON.stringify(loc)); else localStorage.removeItem(key(c.id)); }
      pl = flat; paint(); closeLogo(); c.done(changed);
    } catch (x) { err.textContent = 'Не сохранилось: ' + (x.message || x); b.disabled = false; }
  };
}
// open() — открыть окно для текущей модели (или ничего не делать)
export function initLogoPick(open) {
  document.addEventListener('click', e => {
    const t = e.target; if (!t.closest) return;
    if (t.closest('[data-lgpick]')) { e.preventDefault(); return open(); }
    const m = t.closest(MARK); if (!m || box || m.closest('.ann-edit, .shp, .dw-v, .snav, #tab-print') || document.body.classList.contains('ann-edit')) return; open();
  });
  document.addEventListener('pointerdown', e => {
    const m = box && !e.button && e.target.closest && e.target.closest(MARK); if (!m || m.closest('.dw-v')) return;
    e.preventDefault(); e.stopPropagation(); const r = m.getBoundingClientRect(), par = m.closest('.sheet, .sc-sheet') || m.parentElement, q = par.getBoundingClientRect();
    drag = { px: e.clientX, py: e.clientY, x: pl.x, y: pl.y, k: q.width / (par.offsetWidth || q.width) || 1, id: e.pointerId, r };
  }, true);
  addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; e.preventDefault(); pl.x = num(Math.round(drag.x + (e.clientX - drag.px) / drag.k), -400, 400, 0); pl.y = num(Math.round(drag.y + (e.clientY - drag.py) / drag.k), -200, 200, 0); paint(); }, { passive: false });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { drag = null; });
  addEventListener('keydown', e => { if (e.key === 'Escape' && box) { e.stopPropagation(); box.querySelector('[data-l=x]').click(); } }, true);
}
