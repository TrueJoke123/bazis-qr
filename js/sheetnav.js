// Колонка «Страницы» слева от листов (сборочный, раскрой, бланки стекла и зеркал): миниатюры по порядку,
// своя прокрутка, щелчок — мгновенный переход на лист. На телефоне выдвигается кнопкой у левого края.
const KEY = 'bqr-snav';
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
  let cur = -1, hold = 0;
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
