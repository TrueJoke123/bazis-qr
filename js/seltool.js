// «Выделить»: щелчки по модели отмечают детали или целые блоки, потом — скрыть их, скрыть всё остальное или вернуть видимость.
// Пока инструмент открыт, карточка детали не открывается: щелчки забирает viewer.pickHook.
export function openSelect({ host, viewer, plural, onVis, onClose }) {
  const sel = new Set(); let mode = 'part';
  const box = document.createElement('div'); box.id = 'selPanel'; box.className = 'objpanel glass ftool'; host.appendChild(box);
  box.innerHTML = `<div class="oph"><b>Выделить</b><span class="sp"></span><button class="btn ghost icon" data-a="x" title="Закрыть" aria-label="Закрыть">✕</button></div>
    <div class="sw"><button data-m="part">Деталь</button><button data-m="block">Блок</button></div>
    <p class="muted ft-n" aria-live="polite"></p>
    <div class="ft-b"><button class="btn ghost" data-a="hide">Скрыть выделенное</button><button class="btn ghost" data-a="only">Скрыть не выделенное</button><button class="btn ghost" data-a="all">Восстановить видимость</button><button class="btn ghost" data-a="clr">Снять выделение</button></div>`;
  const note = box.querySelector('.ft-n'), btn = a => box.querySelector(`[data-a="${a}"]`);
  const area = () => { let s = 0; for (const p of sel) if (!p.buy && p.k !== 'x') s += (p.L || 0) * (p.W || 0) / 1e6; return s; };
  const paint = () => {
    viewer.picked = sel.size ? new Set(sel) : null; viewer.applyVisibility();
    box.querySelectorAll('[data-m]').forEach(b => { b.classList.toggle('on', b.dataset.m === mode); b.setAttribute('aria-pressed', b.dataset.m === mode); });
    const s = area();
    note.textContent = sel.size ? `Выделено: ${plural(sel.size, 'деталь', 'детали', 'деталей')}${s ? ' · ' + s.toFixed(2).replace('.', ',') + ' м²' : ''}`
      : mode === 'part' ? 'Нажимайте на детали. Повторное нажатие снимает выделение' : 'Нажмите на любую деталь блока. Повторное нажатие снимает выделение';
    btn('hide').disabled = btn('only').disabled = btn('clr').disabled = !sel.size; btn('all').disabled = !viewer.hidden.size;
  };
  viewer.select(null);
  viewer.pickHook = p => {
    if (!p) return;
    const list = mode === 'block' && p.block && p.block !== '—' ? viewer.items.map(i => i.part).filter(q => q.block === p.block && !viewer.hidden.has(q)) : [p];
    const add = !sel.has(p); for (const q of list) if (add) sel.add(q); else sel.delete(q); paint();
  };
  const close = () => { viewer.pickHook = null; viewer.picked = null; viewer.applyVisibility(); box.remove(); onClose(); };
  box.onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.m) { mode = b.dataset.m; return paint(); }
    const a = b.dataset.a; if (a === 'x') return close();
    if (a === 'hide') { viewer.setHidden([...sel], true); sel.clear(); }
    else if (a === 'only') { viewer.showOnly([...sel]); sel.clear(); }
    else if (a === 'all') viewer.showAll();
    else if (a === 'clr') sel.clear();
    paint(); onVis();
  };
  paint();
  return { close, paint };
}
