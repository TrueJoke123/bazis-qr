// Бланки стекла и зеркал: «Криволинейка» (показывать ли листы криволинейных деталей) и «Удалить страницу».
// Сам бланк рисует renderBlank (sheets.js, входит в правила агента — его не трогаем); здесь правим уже готовые листы.
// Хранится вместе с правками бланка под ключом pg:<бланк> — { c: 1 (листы криволинейных скрыты), d: [удалённые страницы] }.
import { initSheetNav } from './sheetnav.js';

export function blankTools(box, ctx, idOf) {
  const load = () => { const v = (ctx.get() || {})['pg:' + idOf()] || {}; return { c: v.c ? 1 : 0, d: Array.isArray(v.d) ? v.d : [] }; };
  const again = () => { const f = box._blank; if (f) f(); };
  const save = v => { const a = { ...(ctx.get() || {}) }, k = 'pg:' + idOf(); if (v.c || v.d.length) a[k] = v; else delete a[k]; ctx.save(a); again(); };
  const fix = () => {
    const wrap = box.firstElementChild, sc = wrap && wrap.querySelector('.sc'), set = wrap && wrap.querySelector('.sh-set'); if (!sc || !set || box.dataset.print) return;
    const st = load(), seen = new Map(), all = [...sc.querySelectorAll('.sc-sheet')].map(s => {
      const h = s.querySelector('.sc-head h1'), t = s.classList.contains('sc-blank') ? 'blank' : ((h && h.textContent) || '').trim(), n = (seen.get(t) || 0) + 1; seen.set(t, n);
      return { s, id: n > 1 ? t + '#' + n : t, curv: t !== 'blank' && !s.querySelector('.sk4') };
    });
    const live = all.filter(x => !(st.c && x.curv)), show = live.filter(x => !st.d.includes(x.id)), gone = live.length - show.length;
    if (all.some(x => x.curv) || st.c) {
      const l = document.createElement('button'), n = all.filter(x => x.curv).length; l.type = 'button'; l.className = 'pg-curv' + (st.c ? '' : ' on'); l.setAttribute('aria-pressed', String(!st.c));
      l.title = st.c ? 'Листы криволинейных деталей убраны. Нажмите, чтобы вернуть' : 'Листы криволинейных и гнутых деталей показаны. Нажмите, чтобы убрать; в таблице бланка сами детали останутся';
      l.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V9a5 5 0 0 1 5-5h2c5 0 9 4 9 9v7z"/></svg><span>Криволинейка${n ? ' · ' + n : ''}</span><i></i>`;
      l.onclick = () => save({ ...load(), c: st.c ? 0 : 1 }); set.append(l);
    }
    if (gone) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pg-back'; b.textContent = `↺ Вернуть удалённые страницы (${gone})`; b.onclick = () => save({ ...load(), d: [] }); set.append(b); }
    if (show.length < all.length) {
      for (const x of all) if (!show.includes(x)) (x.s.closest('.sc-zw') || x.s).remove();
      show.forEach((x, i) => {                              // нумерация — по оставшимся
        const m = x.s.querySelector('.sc-meta'), f = x.s.querySelector('.sc-foot');
        if (m) for (const n of m.childNodes) if (n.nodeType === 3) n.nodeValue = n.nodeValue.replace(/лист \d+ из \d+/, `лист ${i + 1} из ${show.length}`);
        if (f) { const w = document.createTreeWalker(f, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) n.nodeValue = n.nodeValue.replace(/\d+ \/ \d+/, `${i + 1} / ${show.length}`); }
      });
      if (st.c) for (const c of sc.querySelectorAll('[data-c="note"]')) if (c.textContent.includes('криволинейное, см. эскиз')) c.textContent = c.textContent.replace(', см. эскиз', '');
      const nav = sc.closest('.snav-wrap'); if (nav) { nav.replaceWith(sc); initSheetNav(sc); }
    }
    for (const x of show) {
      const d = document.createElement('div'); d.className = 'sc-tools noprint';
      d.innerHTML = '<button type="button" class="danger" title="Убрать страницу из бланка и печати. Вернуть можно кнопкой вверху">🗑 Удалить страницу</button>';
      d.firstElementChild.onclick = () => { const v = load(); save({ ...v, d: [...new Set([...v.d, x.id])] }); };
      (x.s.closest('.sc-zw') || x.s).before(d);
    }
    if (!show.length) { const p = document.createElement('p'); p.className = 'muted noprint'; p.textContent = 'Все страницы удалены.'; sc.append(p); }
  };
  new MutationObserver(fix).observe(box, { childList: true });   // бланк перерисовывает себя сам (новая строка, сброс) — кнопки ставим заново
}
