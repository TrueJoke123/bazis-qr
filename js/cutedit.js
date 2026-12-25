// Раскладка руками в «Раскрое»: детали двигаются по листу, между листами одного материала и в «Буфер» справа.
// Мышь — потянуть; палец — подержать 0,35 с и потянуть. R во время переноса — поворот. Щелчок — поворот на месте,
// правая кнопка или долгое нажатие (на карте, в буфере и в списке деталей) — меню: размер, текстура, поворот, в буфер. Сами изменения делает cutting.js (ops).
import { esc, fmtL } from './model.js';
import { spot } from './cutplan.js';

const KEY = 'bqr-cbuf', KEYW = 'bqr-cbuf-w', W0 = 176, WMIN = 120;
const phone = () => matchMedia('(max-width: 900px)').matches || document.documentElement.classList.contains('kapp');
let shutPhone = true, bufY = 0;                          // на телефоне буфер открывается кнопкой и между перерисовками помнит себя
let live = null;                                        // обработчики клавиш — только у последней отрисовки
export function initCutEdit(wrap, { res, ops, say }) {
  const { cfg, byId } = ops, sc = wrap.querySelector('.sc.cut'); if (!sc) return;
  if (live) live.abort(); live = new AbortController(); const sig = { signal: live.signal };
  const edit = () => wrap.classList.contains('ann-edit') || !!wrap.closest('.ann-edit');

  // ---------- буфер ----------
  const all = res.flatMap(r => r.buf.map(it => ({ r, it }))), box = document.createElement('aside'), host = document.createElement('div');
  box.className = 'cbuf noprint'; box.setAttribute('aria-label', 'Буфер');
  const max = Math.max(1, ...all.map(x => Math.max(x.it.L, x.it.W)));
  let width = W0; try { width = +localStorage.getItem(KEYW) || W0; } catch { /* приватный режим */ }
  const mini = it => { const k = Math.max(60, width - 58) / max; return { w: Math.max(16, it.L * k), h: Math.max(10, it.W * k) }; };
  const card = ({ r, it }) => { const { w, h } = mini(it); return `<button type="button" class="cbuf-i" data-pid="${esc(it.id)}" title="Потяните на лист. Щелчок — действия"><i style="width:${w.toFixed(0)}px;height:${h.toFixed(0)}px;background:${r.color}"></i><small><b>№${esc(it.p.n ?? '')}</b> ${fmtL(it.L)}×${fmtL(it.W)}${it.gr ? ` <i class="cut-gr">${it.gr === 'L' ? '⇔' : '⇕'}</i>` : ''}${it.p.name ? `<br>${esc(String(it.p.name).split(/\r?\n/)[0].slice(0, 40))}` : ''}</small></button>`; };
  box.innerHTML = `<div class="cbuf-h"><button type="button" class="snav-x" aria-label="Свернуть или показать буфер"></button><b>Буфер</b><i>${all.length || ''}</i></div>
    <div class="cbuf-l">${all.length ? `<button type="button" class="cbuf-all">Разложить на свободные места</button>${res.filter(r => r.buf.length).map(r => `<div class="cbuf-g">${esc(r.k)}</div>${r.buf.map(it => card({ r, it })).join('')}`).join('')}` : '<p>Перетащите сюда деталь с карты, чтобы отложить её, а потом положить куда нужно.</p>'}</div>`;
  host.className = 'cbuf-wrap';
  const inner = wrap.querySelector('.snav-wrap') || sc; inner.replaceWith(host); host.append(inner, box);
  const isShut = () => host.classList.contains('shut'), shut = v => { host.classList.toggle('shut', v); box.querySelector('.snav-x').textContent = v ? (all.length ? `📥${all.length}` : '📥') : '›'; box.querySelector('.snav-x').title = v ? 'Показать буфер' : 'Свернуть буфер'; };
  let saved = '1'; try { saved = localStorage.getItem(KEY) ?? '1'; } catch { /* приватный режим */ }
  shut(phone() ? shutPhone : saved === '0');
  const list = box.querySelector('.cbuf-l'); list.scrollTop = bufY; list.onscroll = () => { bufY = list.scrollTop; };
  box.querySelector('.snav-x').onclick = () => { const v = !isShut(); shut(v); if (phone()) shutPhone = v; else try { localStorage.setItem(KEY, v ? '0' : '1'); } catch { /* приватный режим */ } };
  const allB = box.querySelector('.cbuf-all'); if (allB) allB.onclick = () => ops.put(all.map(x => x.it.id));

  // ---------- ширина колонки: тянется за левый край, как «Страницы» — за правый ----------
  const grip = document.createElement('div'); grip.className = 'cbuf-r'; grip.tabIndex = 0; grip.title = 'Потяните, чтобы изменить ширину колонки. Двойной щелчок — обычная ширина';
  grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'vertical'); grip.setAttribute('aria-label', 'Ширина колонки «Буфер»'); box.append(grip);
  const lim = v => Math.round(Math.max(WMIN, Math.min(phone() ? innerWidth - 56 : Math.max(W0, Math.min(560, innerWidth * 0.45)), v)));
  const setW = v => { width = lim(v); host.style.setProperty('--cbw', width + 'px'); grip.setAttribute('aria-valuenow', width); box.querySelectorAll('.cbuf-i').forEach(b => { const it = byId.get(b.dataset.pid), i = b.querySelector('i'), z = it && mini(it); if (z) { i.style.width = z.w.toFixed(0) + 'px'; i.style.height = z.h.toFixed(0) + 'px'; } }); };
  const saveW = () => { try { if (width === W0) localStorage.removeItem(KEYW); else localStorage.setItem(KEYW, width); } catch { /* приватный режим */ } };
  const keepAt = fn => {                                   // карты меняют размер вместе с колонкой — то же место остаётся перед глазами
    const el = [...sc.querySelectorAll('.sc-sheet')].find(s => s.getBoundingClientRect().bottom > innerHeight / 2); if (!el || phone()) return fn();
    const a = el.getBoundingClientRect(), y = Math.max(a.top, innerHeight / 2), f = a.height ? (y - a.top) / a.height : 0; fn();
    requestAnimationFrame(() => requestAnimationFrame(() => { const q = el.getBoundingClientRect(), d = q.top + q.height * f - y; if (Math.abs(d) > 1) scroller().scrollTop += d; }));
  };
  setW(width);
  grip.addEventListener('pointerdown', e => {
    if (e.button) return; e.preventDefault(); e.stopPropagation(); const x0 = e.clientX, w0 = box.offsetWidth; let x = x0, raf = 0;
    grip.setPointerCapture(e.pointerId); host.classList.add('sizing');
    const mv = ev => { x = ev.clientX; if (!raf) raf = requestAnimationFrame(() => { raf = 0; setW(w0 - x + x0); }); };
    const up = () => { cancelAnimationFrame(raf); host.classList.remove('sizing'); grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); if (x !== x0) { keepAt(() => setW(w0 - x + x0)); saveW(); } };
    grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
  });
  grip.addEventListener('dblclick', () => { keepAt(() => setW(W0)); saveW(); });
  grip.addEventListener('keydown', e => { const d = e.key === 'ArrowLeft' ? 16 : e.key === 'ArrowRight' ? -16 : 0; if (!d) return; e.preventDefault(); keepAt(() => setW(width + d)); saveW(); });

  // ---------- меню детали ----------
  let menu = null, menuId = ''; const closeMenu = () => { if (menu) menu.remove(); menu = null; };
  function openMenu(id, x, y) {
    if (menu && menuId === id) return;                    // долгое нажатие и contextmenu на телефоне приходят парой
    closeMenu(); const it = byId.get(id); if (!it) return; menuId = id; const inBuf = all.some(a => a.it.id === id), twins = [...byId.values()].filter(x => x.k === it.k && x.L === it.L && x.W === it.W && (x.p.name || '') === (it.p.name || '')).map(x => x.id);
    menu = document.createElement('div'); menu.className = 'cut-menu noprint'; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Действия с деталью');
    menu.innerHTML = `<b>№${esc(it.p.n ?? '')} ${esc(String(it.p.name || '').split(/\r?\n/)[0].slice(0, 60))}</b>
      <form><label>Длина <input name="L" type="number" min="10" max="6000" step="0.1" value="${+it.L.toFixed(2)}"></label><label>Ширина <input name="W" type="number" min="10" max="6000" step="0.1" value="${+it.W.toFixed(2)}"></label><button class="primary">Изменить размер</button></form>
      ${it.p._was ? `<button type="button" data-a="was">Вернуть ${fmtL(it.p0.L)}×${fmtL(it.p0.W)}</button>` : ''}
      <div class="cut-gm" role="group" aria-label="Направление текстуры"><span>Текстура</span>
        <button type="button" data-g="L" aria-pressed="${it.g === 'L'}" title="Текстура вдоль длины ${fmtL(it.L)}">⇔ вдоль длины</button><button type="button" data-g="W" aria-pressed="${it.g === 'W'}" title="Текстура вдоль ширины ${fmtL(it.W)}">⇕ вдоль ширины</button>
        ${twins.length > 1 ? `<label><input type="checkbox" name="all"> для всех одинаковых (${twins.length})</label>` : ''}${it.gr ? '<button type="button" data-g="">Вернуть как в модели</button>' : ''}</div>
      ${inBuf ? '<button type="button" data-a="put">Положить на свободное место</button>' : (it.gr ? '' : '<button type="button" data-a="turn">Повернуть на 90°</button>') + '<button type="button" data-a="buf">Отложить в буфер</button>'}`;
    document.body.append(menu);
    const r = menu.getBoundingClientRect(); menu.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x)) + 'px'; menu.style.top = Math.max(8, Math.min(innerHeight - r.height - 8, y)) + 'px';
    menu.querySelector('form').onsubmit = e => {
      e.preventDefault(); const L = +e.target.L.value, W = +e.target.W.value;
      if (!(L >= 10 && W >= 10 && L <= 6000 && W <= 6000)) return say('Размер — от 10 до 6000 мм');
      if (Math.abs(L - it.L) < 0.05 && Math.abs(W - it.W) < 0.05) return closeMenu();
      closeMenu(); ops.size(id, L, W);
    };
    menu.querySelector('.cut-gm').onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; const ch = menu.querySelector('[name=all]'), ids = ch && ch.checked ? twins : [id]; closeMenu(); ops.grain(ids, b.dataset.g); };
    menu.onclick = e => { const a = e.target.dataset.a; if (!a) return; closeMenu(); if (a === 'was') ops.size(id, it.p0.L, it.p0.W); else if (a === 'put') ops.put([id]); else if (a === 'turn') ops.turn(id); else ops.toBuf(id); };
    if (!phone()) menu.querySelector('input').select();
  }
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) closeMenu(); }, { capture: true, ...sig });

  // ---------- перенос ----------
  let D = null, skip = 0;                                // skip — после переноса браузер ещё пришлёт щелчок
  const partAt = t => { const g = t.closest && t.closest('.sc.cut .cut-svg g[data-pid], .cbuf-i[data-pid]'); return g && host.contains(g) && !g.closest('.snav') ? g : null; };
  const rowAt = t => { const r = t.closest && t.closest('.sc.cut .cut-list tr[data-row]'); return r && host.contains(r) && !r.closest('.snav') ? r : null; };   // строка списка справа от карты
  const scroller = () => { for (let p = host.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p; return document.scrollingElement; };
  const mm = (svg, x, y) => { const m = svg.getScreenCTM(); if (!m) return null; const p = new DOMPoint(x, y).matrixTransform(m.inverse()); return { x: p.x - cfg.trim, y: p.y - cfg.trim, k: Math.hypot(m.a, m.b) }; };
  const dims = () => D.r ? [D.it.W, D.it.L] : [D.it.L, D.it.W];
  function begin() {
    const { g, it } = D, svg = g.closest('.cut-svg'); D.on = true; closeMenu(); D.scr = scroller();
    if (svg) { const q = mm(svg, D.x0, D.y0), u = ops.listOf(svg.dataset.k, +svg.dataset.i).find(v => v.id === it.id); D.r = u.r; D.gx = (q.x - u.x) / u.w; D.gy = (q.y - u.y) / u.h; D.k = q.k; }
    else { D.r = false; D.gx = D.gy = 0.5; const s = sc.querySelector('.cut-svg'); D.k = s ? (mm(s, 0, 0) || {}).k || 0.2 : 0.2; }
    g.classList.add('lift'); host.classList.add('moving'); document.documentElement.classList.add('cut-moving');
    if (isShut() && !phone()) { shut(false); D.wasShut = true; }
    D.el = document.createElement('div'); D.el.className = 'cut-drag noprint'; D.el.innerHTML = `№${esc(it.p.n ?? '')}`; document.body.append(D.el);
    if (D.touch && navigator.vibrate) navigator.vibrate(15);
    tick();
  }
  function show() {
    const [w, h] = dims(), s = D.el.style; s.width = w * D.k + 'px'; s.height = h * D.k + 'px'; s.transform = `translate(${D.x - w * D.k * D.gx}px, ${D.y - h * D.k * D.gy}px)`;
    const t = document.elementFromPoint(D.x, D.y), svg = t && t.closest('.sc.cut .cut-svg'), inBuf = !!(t && t.closest('.cbuf'));
    box.classList.toggle('drop', inBuf); D.to = inBuf ? { buf: true } : null; if (D.pv) { D.pv.remove(); D.pv = null; } D.el.classList.remove('no', 'hide');
    if (!svg || svg.closest('.snav')) return;
    if (svg.dataset.k !== D.it.k) { D.el.classList.add('no'); D.to = { other: true }; return; }
    const nr = ops.need(D.it.id, svg.dataset.k, +svg.dataset.i); if (nr !== null && nr !== D.r) { D.r = nr; [D.gx, D.gy] = [D.gy, D.gx]; return show(); }   // текстура задана — деталь ложится только так
    const q = mm(svg, D.x, D.y); if (!q) return; D.k = q.k;
    const r = res.find(z => z.k === D.it.k), b = r.bins[+svg.dataset.i], [uw, uh] = ops.area(b), l = ops.listOf(D.it.k, +svg.dataset.i, D.it.id);
    const p = spot(l, q.x - w * D.gx, q.y - h * D.gy, w, h, uw, uh, cfg.kerf, 12 / q.k);
    if (!p) { D.el.classList.add('no'); D.to = { full: true }; return; }
    D.to = { k: D.it.k, i: +svg.dataset.i, ...p }; D.el.classList.add('hide');
    const R = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); R.setAttribute('class', 'cut-ghost');
    for (const [a, v] of [['x', cfg.trim + p.x], ['y', cfg.trim + p.y], ['width', w], ['height', h]]) R.setAttribute(a, v);
    svg.append(R); D.pv = R;
  }
  function tick() {                                      // у верхнего и нижнего края страница едет сама
    if (!D || !D.on) return;
    const top = 90, bot = innerHeight - 70, d = D.y < top ? D.y - top : D.y > bot ? D.y - bot : 0;
    if (d) D.scr.scrollTop += Math.max(-22, Math.min(22, d / 3));
    if (d || D.dirty) { D.dirty = false; show(); }
    D.raf = requestAnimationFrame(tick);
  }
  function end(drop) {
    const d = D; D = null; if (!d) return; clearTimeout(d.t); if (!d.on) return;
    cancelAnimationFrame(d.raf); skip = performance.now() + 400;
    d.g.classList.remove('lift'); host.classList.remove('moving'); document.documentElement.classList.remove('cut-moving'); d.el.remove(); if (d.pv) d.pv.remove(); box.classList.remove('drop'); if (d.wasShut && !(d.to && d.to.buf)) shut(true);
    if (!drop) return;
    const t = d.to, wasBuf = all.some(a => a.it.id === d.it.id);
    if (!t) return;
    if (t.buf) { if (!wasBuf) { if (d.wasShut) try { localStorage.setItem(KEY, '1'); } catch { /* приватный режим */ } ops.toBuf(d.it.id); } return; }
    if (t.other) return say('Это лист другого материала');
    if (t.full) return say('На этом листе нет места для детали');
    ops.move(d.it.id, t.k, t.i, t.x, t.y, d.r);
  }
  host.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary || edit()) return; const g = partAt(e.target), it = g && byId.get(g.dataset.pid); if (!it) return;
    const touch = e.pointerType !== 'mouse'; D = { g, it, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch, id: e.pointerId, on: false };
    if (touch) { const d = D; D.t = setTimeout(() => { if (D === d) { d.held = true; begin(); } }, 350); }
  });
  // список деталей: долгое нажатие пальцем
  let R = null; const rowOff = () => { if (R) clearTimeout(R.t); R = null; };
  host.addEventListener('pointerdown', e => { rowOff(); const r = !edit() && e.pointerType !== 'mouse' && e.isPrimary && rowAt(e.target); if (!r) return; const x = e.clientX, y = e.clientY; R = { x, y, t: setTimeout(() => { R = null; skip = performance.now() + 1500; openMenu(r.dataset.row, x - 120, y + 12); }, 450) }; });
  document.addEventListener('pointermove', e => { if (R && Math.hypot(e.clientX - R.x, e.clientY - R.y) > 9) rowOff(); }, sig);
  for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, rowOff, sig);
  document.addEventListener('pointermove', e => {
    if (!D || e.pointerId !== D.id) return; const far = Math.hypot(e.clientX - D.x0, e.clientY - D.y0); D.x = e.clientX; D.y = e.clientY;
    if (D.on) { if (far > 6) D.far = true; D.dirty = true; return; }
    if (D.touch) { if (far > 9) { clearTimeout(D.t); D = null; } } else if (far > 5) { D.far = true; begin(); }
  }, sig);
  document.addEventListener('pointerup', e => {
    if (!D || e.pointerId !== D.id) return;
    if (D.on && D.touch && !D.far) { const { it, x, y } = D; end(false); openMenu(it.id, x + 8, y + 8); return; }
    if (D.on) { D.x = e.clientX; D.y = e.clientY; show(); } end(true);
  }, sig);
  document.addEventListener('pointercancel', e => { if (D && e.pointerId === D.id) end(false); }, sig);
  document.addEventListener('touchmove', e => { if (D && D.on && e.cancelable) e.preventDefault(); }, { passive: false, ...sig });
  document.addEventListener('keydown', e => {
    if (!document.contains(host)) return live && live.abort();
    if (e.key === 'Escape' && (menu || D)) { closeMenu(); end(false); e.stopPropagation(); return; }
    if (D && D.on && /^[rкRК]$/.test(e.key)) { e.preventDefault(); if (D.it.gr) return say('У детали задано направление текстуры'); D.r = !D.r; [D.gx, D.gy] = [D.gy, D.gx]; show(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.code === 'KeyZ') && !edit() && host.offsetParent && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); ops.undo(); }
  }, { capture: true, ...sig });
  host.addEventListener('contextmenu', e => { if (edit()) return; const row = rowAt(e.target); if (row) { e.preventDefault(); rowOff(); if (e.pointerType === 'touch') skip = performance.now() + 1500; return openMenu(row.dataset.row, e.clientX - 120, e.clientY + 8); } const g = partAt(e.target); if (!g) return; e.preventDefault(); if (D && D.touch) return; openMenu(g.dataset.pid, e.clientX + 4, e.clientY + 4); });
  host.addEventListener('click', e => {
    if (edit()) return;
    if (performance.now() < skip) { if (partAt(e.target) || rowAt(e.target)) { skip = 0; e.preventDefault(); e.stopPropagation(); } return; }
    const z = e.target.closest('.sc.cut .cut-sz'); if (z && !z.closest('.snav')) return openMenu(z.dataset.id, e.clientX - 120, e.clientY + 12);
    const g = partAt(e.target); if (!g) return;
    if (g.classList.contains('cbuf-i')) openMenu(g.dataset.pid, e.clientX - 200, e.clientY + 8); else ops.turn(g.dataset.pid);
  });
}
