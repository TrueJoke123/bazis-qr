// Колонка «Страницы» слева от листов (сборочный, раскрой, бланки стекла и зеркал): миниатюры по порядку,
// своя прокрутка, щелчок — мгновенный переход на лист. На телефоне выдвигается кнопкой у левого края.
// Ширина колонки меняется: потянуть за правый край (двойной щелчок по нему — обычная ширина).
const KEY = 'bqr-snav', KEYW = 'bqr-snav-w', W0 = 176, WMIN = 120;
const get = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
export function initSheetNav(box) {
  if (!box) return;
  const sheets = [...box.querySelectorAll('.sc-sheet')]; if (!sheets.length) return;
  const wrap = document.createElement('div'), nav = document.createElement('nav');
  wrap.className = 'snav-wrap'; nav.className = 'snav noprint'; nav.setAttribute('aria-label', 'Страницы');
  const title = s => { const h = s.querySelector('.sc-head h1'); return h ? h.innerText.trim() : 'Титульный лист'; };
  nav.innerHTML = `<div class="snav-h"><b>Страницы</b><i>${sheets.length}</i><button type="button" class="snav-x" title="Свернуть или показать колонку" aria-label="Свернуть колонку «Страницы»">‹</button></div>
    <div class="snav-l">${sheets.map((s, i) => `<button type="button" data-i="${i}"><span class="snav-p"></span><small><b>${i + 1}</b> <span></span></small></button>`).join('')}</div>`;
  const list = nav.querySelector('.snav-l'), btns = [...list.children];
  btns.forEach((b, i) => { const t = title(sheets[i]); b.querySelector('small span').textContent = t; b.title = t; });
  const grip = document.createElement('div');
  grip.className = 'snav-r'; grip.tabIndex = 0; grip.title = 'Потяните, чтобы изменить ширину колонки. Двойной щелчок — обычная ширина';
  grip.setAttribute('role', 'separator'); grip.setAttribute('aria-orientation', 'vertical'); grip.setAttribute('aria-label', 'Ширина колонки «Страницы»');
  nav.append(grip);
  box.replaceWith(wrap); wrap.append(nav, box);
  const phone = () => matchMedia('(max-width: 900px)').matches || document.documentElement.classList.contains('kapp');
  const shut = v => { wrap.classList.toggle('shut', v); nav.querySelector('.snav-x').textContent = v ? '☰' : '‹'; };
  shut(phone() || !get());
  nav.querySelector('.snav-x').onclick = () => {
    const v = !wrap.classList.contains('shut'); shut(v);
    if (!phone()) try { localStorage.setItem(KEY, v ? '0' : '1'); } catch { /* приватный режим */ }
    if (!v) mark(true);
  };
  // миниатюра — уменьшенная копия листа; рисуется, когда строка колонки показалась
  const draw = b => {
    const p = b.querySelector('.snav-p'), s = sheets[+b.dataset.i]; if (p.firstChild) return;
    const W = s.offsetWidth, H = s.offsetHeight, w = p.clientWidth; if (!W || !w) return;
    const c = s.cloneNode(true); c.removeAttribute('id'); c.style.transform = `scale(${w / W})`; c.style.width = W + 'px';
    c.querySelectorAll('.noprint, .annres, .anntip, script').forEach(x => x.remove());
    c.querySelectorAll('[contenteditable]').forEach(x => x.removeAttribute('contenteditable'));
    c.querySelectorAll('[tabindex], a, input, select, button').forEach(x => x.setAttribute('tabindex', '-1'));
    p.style.height = Math.round(H * w / W) + 'px'; c.inert = true; p.appendChild(c);
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) draw(e.target); }), { root: list, rootMargin: '300px' });
  btns.forEach(b => io.observe(b));
  // лист изменили (передвинули размер) — миниатюру рисуем заново
  box.addEventListener('sheetchange', e => { const b = btns[sheets.indexOf(e.target)], p = b && b.querySelector('.snav-p'); if (p && p.firstChild) { p.firstChild.remove(); draw(b); } });
  let cur = -1, hold = 0;

  // ---------- ширина колонки ----------
  let width = W0; try { width = +localStorage.getItem(KEYW) || W0; } catch { /* приватный режим */ }
  const maxW = () => phone() ? innerWidth - 56 : Math.max(W0, Math.min(560, innerWidth * 0.45));
  const lim = v => Math.round(Math.max(WMIN, Math.min(maxW(), v)));
  const refit = () => btns.forEach(b => {                    // уже нарисованные миниатюры — под новую ширину
    const p = b.querySelector('.snav-p'), c = p.firstChild, s = sheets[+b.dataset.i], W = s.offsetWidth, w = p.clientWidth; if (!c || !W || !w) return;
    c.style.transform = `scale(${w / W})`; p.style.height = Math.round(s.offsetHeight * w / W) + 'px';
  });
  const setW = v => { width = lim(v); wrap.style.setProperty('--snw', width + 'px'); grip.setAttribute('aria-valuenow', width); refit(); };
  const saveW = () => { try { if (width === W0) localStorage.removeItem(KEYW); else localStorage.setItem(KEYW, width); } catch { /* приватный режим */ } };
  // листы меняют размер вместе с колонкой — держим перед глазами то же место того же листа
  const keep = fn => {
    const el = sheets[Math.max(0, cur)].parentElement, r = el.getBoundingClientRect(), y = Math.max(r.top, Math.min(r.bottom, innerHeight / 2)), f = r.height ? (y - r.top) / r.height : 0;
    fn(); if (phone()) return;
    requestAnimationFrame(() => requestAnimationFrame(() => { const q = el.getBoundingClientRect(), d = q.top + q.height * f - y; if (Math.abs(d) > 1) scroller().scrollTop += d; }));
  };
  const scroller = () => { for (let p = wrap.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p; return document.scrollingElement; };
  setW(width);
  grip.addEventListener('pointerdown', e => {
    if (e.button) return; e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, w0 = nav.offsetWidth; let x = x0, raf = 0;
    grip.setPointerCapture(e.pointerId); wrap.classList.add('sizing');
    const mv = ev => { x = ev.clientX; if (!raf) raf = requestAnimationFrame(() => { raf = 0; setW(w0 + x - x0); }); };
    const up = () => {
      cancelAnimationFrame(raf); wrap.classList.remove('sizing');
      grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
      if (x !== x0) { keep(() => setW(w0 + x - x0)); saveW(); }
    };
    grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
  });
  grip.addEventListener('dblclick', () => { keep(() => setW(W0)); saveW(); });
  grip.addEventListener('keydown', e => {
    const d = e.key === 'ArrowRight' ? 16 : e.key === 'ArrowLeft' ? -16 : 0; if (!d) return;
    e.preventDefault(); keep(() => setW(width + d)); saveW();
  });
  function mark(force) {
    if (performance.now() < hold) return;
    let best = 0, v = -1;
    sheets.forEach((s, i) => { const r = s.parentElement.getBoundingClientRect(), x = Math.min(r.bottom, innerHeight) - Math.max(r.top, 60); if (x > v + 1) { v = x; best = i; } });
    set(best, force);
  }
  function set(i, force) {
    if (i === cur && !force) return; if (btns[cur]) btns[cur].classList.remove('on'); cur = i; const b = btns[i]; b.classList.add('on');
    const t = b.offsetTop - list.offsetTop; if (t < list.scrollTop || t + b.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = t - list.clientHeight / 3;
  }
  list.onclick = e => {
    const b = e.target.closest('button[data-i]'); if (!b) return;
    sheets[+b.dataset.i].parentElement.scrollIntoView({ block: 'start', behavior: 'instant' });
    hold = performance.now() + 250; set(+b.dataset.i); if (phone()) shut(true);
  };
  let raf = 0; const onS = () => { if (!nav.isConnected) { removeEventListener('scroll', onS, true); return; } cancelAnimationFrame(raf); raf = requestAnimationFrame(() => mark()); };
  addEventListener('scroll', onS, true);
  requestAnimationFrame(() => mark(true));
}
