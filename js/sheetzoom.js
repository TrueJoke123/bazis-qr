// Увеличение листов сборочного и раскроя (п.24): Ctrl + колесо над листом или кнопки «＋ / －»
// меняют масштаб только листов, общий масштаб страницы браузера не трогается.
const KEY = 'bqr-sheetzoom';
export function initSheetZoom(root, box) {
  if (!root || !box) return;
  let z = +(sessionStorage.getItem(KEY + ':' + root.id) || 1) || 1;
  const bar = document.createElement('div');
  bar.className = 'szoom noprint';
  bar.innerHTML = '<button type="button" data-z="-" title="Уменьшить листы">－</button><span></span><button type="button" data-z="+" title="Увеличить листы (или Ctrl + колесо мыши над листом)">＋</button><button type="button" data-z="1" title="Обычный размер">1:1</button>';
  root.prepend(bar);
  const lab = bar.querySelector('span');
  const apply = (nz, cx, cy) => {
    nz = Math.min(4, Math.max(0.5, Math.round(nz * 100) / 100));
    // точка под курсором остаётся на месте
    const r = box.getBoundingClientRect(), px = cx == null ? innerWidth / 2 : cx, py = cy == null ? innerHeight / 2 : cy;
    const fx = (px - r.left) / r.width, fy = (py - r.top) / r.height;
    z = nz; box.style.zoom = z === 1 ? '' : z; lab.textContent = Math.round(z * 100) + ' %';
    sessionStorage.setItem(KEY + ':' + root.id, z);
    const r2 = box.getBoundingClientRect();
    scrollBy(r2.left + fx * r2.width - px, r2.top + fy * r2.height - py);
    const sc = box.parentElement; if (sc && sc.scrollWidth > sc.clientWidth) sc.scrollLeft += 0;
  };
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-z]'); if (!b) return;
    const v = b.dataset.z; apply(v === '1' ? 1 : z * (v === '+' ? 1.2 : 1 / 1.2));
  });
  box.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey) || !e.target.closest('.sc-sheet')) return;
    e.preventDefault();                          // не даём браузеру менять масштаб всей страницы
    apply(z * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX, e.clientY);
  }, { passive: false });
  apply(z);
}
