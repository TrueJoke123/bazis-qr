// Листы сборочного чертежа: рамка вида тянется за угол, лишний размер удаляется нажатием.
const SHEET = 281;                                          // ширина листа на экране, мм
const quiet = () => { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 0); };

// list: [{ el — лист, f — рамка { w, h, W0, H0, MW, MH }, beside — вид справа от таблицы, set([ширина %, высота %]) }]
export function bindFrames(list) {
  for (const { el, f, beside, set } of list) {
    const box = el.querySelector('.sc-front, .sc-rnd, .pd-draw, .sc-view') || el.querySelector('.tt-pic'); if (!box) continue;
    if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
    const h = document.createElement('i'); h.className = 'frh noprint' + (beside ? ' l' : ''); h.title = 'Потяните за угол, чтобы изменить размер рамки'; box.append(h);
    h.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    h.addEventListener('dblclick', e => e.stopPropagation());
    h.addEventListener('pointerdown', e => {
      if (e.button) return; e.preventDefault(); e.stopPropagation();
      const k = el.getBoundingClientRect().width / SHEET, r = box.getBoundingClientRect(), o = document.createElement('div'); let v = null;
      o.className = 'frdrag'; document.body.append(o); try { h.setPointerCapture(e.pointerId); } catch { /* палец уже поднят */ }
      const show = (w, q) => { Object.assign(o.style, { left: (beside ? r.right - w * k : r.left) + 'px', top: r.top + 'px', width: w * k + 'px', height: q * k + 'px' }); o.textContent = `${Math.round(w)} × ${Math.round(q)} мм`; };
      show(f.w, f.h);
      const mv = ev => {
        const dx = (ev.clientX - e.clientX) / k * (beside ? -1 : 1), dy = (ev.clientY - e.clientY) / k; if (!v && Math.hypot(dx, dy) < 1) return;
        const w = Math.min(f.MW, Math.max(40, f.w + dx)), q = Math.min(f.MH, Math.max(35, f.h + dy)); v = [Math.round(w / f.W0 * 100), Math.round(q / f.H0 * 100)]; show(w, q);
      };
      const end = ok => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', no); removeEventListener('keydown', esc, true); o.remove(); if (ok && v) { quiet(); set(v); } };
      const up = () => end(true), no = () => end(false), esc = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); end(false); } };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', no); addEventListener('keydown', esc, true);
    });
  }
}

// Удаление размера на виде спереди: нажать на размер — появится «Удалить». list: [{ el, k }]; del(k, id размера)
let pop = null;
const shut = () => { if (pop) { pop.remove(); pop = null; removeEventListener('pointerdown', away, true); removeEventListener('scroll', shut, true); removeEventListener('keydown', key, true); } };
const away = e => { if (pop && !pop.contains(e.target)) shut(); }, key = e => { if (e.key === 'Escape' && pop) { e.stopPropagation(); shut(); } };
export function bindDimDel(list, del) {
  shut();
  for (const { el, k } of list) {
    const all = [...el.querySelectorAll('g.dmg[data-dk]')].filter(g => g.style.display !== 'none'); if (!all.length) continue;
    el.addEventListener('click', e => {
      if (e.target.closest('[contenteditable="true"], .annobj, button')) return;
      let g = e.target.closest('g.dmg[data-dk]'), bd = 12;
      if (!g) for (const x of all) { const r = x.querySelector('text').getBoundingClientRect(), d = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)); if (d < bd) { bd = d; g = x; } }
      shut(); if (!g || !all.includes(g)) return;
      pop = document.createElement('div'); pop.className = 'dimdel noprint'; const b = document.createElement('button'); b.type = 'button'; b.textContent = `✕ Удалить размер ${g.querySelector('text').textContent.trim()}`; pop.append(b); document.body.append(pop);
      const w = pop.offsetWidth; pop.style.left = Math.max(6, Math.min(innerWidth - w - 6, e.clientX - w / 2)) + 'px'; pop.style.top = (e.clientY > 70 ? e.clientY - 52 : e.clientY + 16) + 'px';
      b.onclick = () => { shut(); del(k, g.dataset.v + g.dataset.dk); };
      addEventListener('pointerdown', away, true); addEventListener('scroll', shut, true); addEventListener('keydown', key, true);
    });
  }
}
