// п.14–16 сборочного: надписи размеров не налезают друг на друга, на номера выносок и на точки фурнитуры.
// Работает по готовому листу (нужна раскладка браузера): каждую надпись, которая пересекается с уже
// поставленной надписью или с препятствием, сдвигаем на ближайшее свободное место (вверх/вниз/вбок).
// Сдвиг — transform="translate(...)" у надписи (или у группы размера g.dmg вместе с линией).

const GAP = 1.5; let PAD = GAP;   // отступы — в размерах самого листа: на экране лист растянут, а печать от этого меняться не должна
const hit = (a, b) => a.left < b.right + PAD && a.right > b.left - PAD && a.top < b.bottom + PAD && a.bottom > b.top - PAD;
const moveR = (r, dx, dy) => ({ left: r.left + dx, right: r.right + dx, top: r.top + dy, bottom: r.bottom + dy });

function unitsPerPx(svg) {
  const vb = svg.viewBox && svg.viewBox.baseVal, r = svg.getBoundingClientRect();
  if (!vb || !vb.width || !r.width || !r.height) return 0;
  const none = svg.getAttribute('preserveAspectRatio') === 'none';
  return none ? vb.width / r.width : Math.max(vb.width / r.width, vb.height / r.height);
}
function shift(el, dx, dy) {
  const cur = el.getAttribute('transform') || '';
  const base = el.dataset.tf0 != null ? el.dataset.tf0 : cur;
  const user = el.dataset.tf0 != null ? cur.slice(0, Math.max(0, cur.length - base.length)) : '';
  const nb = `translate(${dx.toFixed(2)} ${dy.toFixed(2)}) ${base}`.trim();
  if (el.dataset.tf0 != null) el.dataset.tf0 = nb;
  el.setAttribute('transform', (user + nb).trim());
  el.dataset.dc = `${dx.toFixed(2)} ${dy.toFixed(2)}`;        // sheetdims.js: с этого места размер потянут рукой
}

export function declutter(sheet) {
  if (!sheet || sheet.dataset.dcl) return;
  const sr = sheet.getBoundingClientRect(); if (!sr.width) return;
  sheet.dataset.dcl = '1';
  const q = sheet.offsetWidth ? sr.width / sheet.offsetWidth : 1; PAD = GAP * q;
  const obst = [];
  // вся выноска: номер, полка и надписи (спрятанные не в счёт)
  sheet.querySelectorAll('svg.co g').forEach(g => { const r = g.getBoundingClientRect(); if (r.width) obst.push(r); });
  sheet.querySelectorAll('svg.co circle.fdot').forEach(c => { const r = c.getBoundingClientRect(), k = 3 * q; obst.push({ left: r.left - k, right: r.right + k, top: r.top - k, bottom: r.bottom + k }); });
  // надписи по одной: группа размера — целиком (подпись едет вместе с линией), иначе — сам текст
  const items = [];
  for (const t of sheet.querySelectorAll('svg:not(.co) text')) {
    if (!t.textContent.trim()) continue;
    const r = t.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const g = t.closest('g.dmg');
    items.push({ el: g || t, t, r, svg: t.ownerSVGElement });
  }
  const placed = items.filter(it => it.el.dataset.um).map(it => it.r);   // размер поставлен рукой — не трогаем, остальные обходят его
  let moved = 0;
  for (const it of items) {
    if (it.el.dataset.um) continue;
    const busy = r => placed.some(p => hit(r, p)) || obst.some(o => hit(r, o));
    if (!busy(it.r)) { placed.push(it.r); continue; }
    const w = it.r.right - it.r.left, h = it.r.bottom - it.r.top, vert = h > w * 1.3;   // повёрнутая надпись — двигаем поперёк неё
    const a = vert ? [w + 2 * q, 0] : [0, h + 2 * q], b = vert ? [0, h * 0.6] : [w * 0.6, 0];
    let best = null;
    for (let s = 1; s <= 6 && !best; s++)
      for (const [dx, dy] of [[-a[0] * s, -a[1] * s], [a[0] * s, a[1] * s], [b[0] * s, b[1] * s], [-b[0] * s, -b[1] * s]]) {
        const r2 = moveR(it.r, dx, dy);
        if (r2.left < sr.left || r2.right > sr.right || r2.top < sr.top || r2.bottom > sr.bottom) continue;
        if (!busy(r2)) { best = [dx, dy, r2]; break; }
      }
    if (!best) { placed.push(it.r); continue; }
    const k = unitsPerPx(it.svg); if (!k) { placed.push(it.r); continue; }
    // группа g.dmg двигается целиком, только если её надпись повёрнута поперёк сдвига; иначе — один текст
    const el = it.el.tagName.toLowerCase() === 'g' && it.el.querySelectorAll('text').length === 1 ? it.t : it.el;
    shift(el, best[0] * k, best[1] * k);
    if (el === it.t && it.el.classList.contains('otip')) { const l = it.el.querySelector('line'); l.setAttribute('x1', (+l.getAttribute('x1') + best[0] * k).toFixed(2)); l.setAttribute('y1', (+l.getAttribute('y1') + best[1] * k).toFixed(2)); }   // выноска — за надписью
    placed.push(best[2]); moved++;
  }
  return moved;
}

// Разобрать листы по мере появления на экране (у скрытых листов нет раскладки)
export function declutterSheets(root) {
  const sheets = [...root.querySelectorAll('.sc-sheet')];
  if (!('IntersectionObserver' in window)) { sheets.forEach(declutter); return; }
  const io = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); try { declutter(e.target); } catch (x) { console.warn('declutter', x); } }
  }, { rootMargin: '200px' });
  sheets.forEach(s => io.observe(s));
  // перед печатью — все листы, даже не пролистанные
  addEventListener('beforeprint', () => sheets.forEach(s => { if (s.isConnected) try { declutter(s); } catch { /* лист без раскладки */ } }));
}
