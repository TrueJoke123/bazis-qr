// Перемещение размеров на листах (сборочный, разрезы, бланки) — как в 3D: потянуть за цифру или линию.
// Поперёк линии уходит весь размер (выносные линии тянутся за ним), вдоль линии — только цифра.
// Мышь — сразу; палец — на увеличенном листе сразу, на обычном после короткого удержания, чтобы не мешать листать.
// Сдвиг хранится в записи листа: m['S…'] = [dx, dy, tx, ty] в единицах чертежа; tx, ty — сдвиг цифры от declutter.js.
const NS = 'http://www.w3.org/2000/svg';
const num = (el, k) => +el.getAttribute(k) || 0;
const HOLD = 280, NEAR = 10;

export function initSheetDims(root, sheets, { rec, keyOf, save, editing, onChange }) {
  const all = new Map();                                    // g.dmg → описание размера
  sheets.forEach((sheet, si) => {
    const seen = {}, views = {};
    sheet.querySelectorAll('svg:not(.co)').forEach(svg => { if (!svg.querySelector('g.dmg')) return; const c = svg.getAttribute('class') || 'v', vi = svg.dataset.vk || c + (views[c] = (views[c] || 0) + 1); svg.querySelectorAll('g.dmg:not(.otip)').forEach(g => {
      const text = g.querySelector('text'), ln = g.querySelector('line.dl, line:not(.s):not(.ext), path.dml'); if (!text || !ln) return;
      let A, B;
      if (ln.tagName.toLowerCase() === 'line') { A = [num(ln, 'x1'), num(ln, 'y1')]; B = [num(ln, 'x2'), num(ln, 'y2')]; }
      else { const q = ln.getPointAtLength(0), w = ln.getPointAtLength(ln.getTotalLength()); A = [q.x, q.y]; B = [w.x, w.y]; }
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]); if (!L) return;
      const u = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
      const hit = document.createElementNS(NS, 'line');     // широкая невидимая полоса: по тонкой линии не попасть
      hit.setAttribute('class', 'dhit'); [['x1', A[0]], ['y1', A[1]], ['x2', B[0]], ['y2', B[1]]].forEach(([k, v]) => hit.setAttribute(k, v));
      g.prepend(hit);
      const o = g.dataset.o ? g.dataset.o.split(' ').map(Number) : null;
      const ext = o ? [...g.querySelectorAll('line.ext')].map(el => ({ el, x: num(el, 'x2'), y: num(el, 'y2'), k: Math.hypot(num(el, 'x2') - num(el, 'x1'), num(el, 'y2') - num(el, 'y1')), over: (num(el, 'x2') - A[0]) * o[0] + (num(el, 'y2') - A[1]) * o[1] })) : [];
      // у внутренних размеров выносных линий нет: появляются, когда размер отодвинули
      const own = o ? [] : [A, B].map(p => { const el = document.createElementNS(NS, 'line'); el.setAttribute('class', 'ext dext'); el.style.display = 'none'; g.prepend(el); return { el, p }; });
      const id = vi + ':' + (g.dataset.dk || text.textContent.trim()), n = seen[id] = (seen[id] || 0) + 1;
      all.set(g, { g, sheet, key: keyOf(sheet, si), mk: `S${id}:${n}`, text, u, o, ext, own, tf: text.getAttribute('transform') || '',
        rest: [...g.children].filter(el => el !== text && !el.classList.contains('ext')).map(el => [el, el.getAttribute('transform') || '']) });
    }); });
  });

  const put = (D, v) => {
    const [dx, dy, tx = 0, ty = 0] = v || [0, 0], along = dx * D.u[0] + dy * D.u[1];
    const ax = dx - along * D.u[0], ay = dy - along * D.u[1], t = (x, y, tf) => `translate(${x.toFixed(2)} ${y.toFixed(2)}) ${tf}`.trim();
    for (const [el, tf] of D.rest) el.setAttribute('transform', t(ax, ay, tf));
    D.text.setAttribute('transform', t(dx + tx, dy + ty, D.tf));
    for (const e of D.ext) {                                // выносная линия идёт до новой линии размера и чуть дальше неё
      const s = D.o[0] * ax + D.o[1] * ay, over = e.over, base = e.k - over, end = base + s, add = end + (end < 0 ? -over : over) - e.k;
      e.el.setAttribute('x2', (e.x + D.o[0] * add).toFixed(2)); e.el.setAttribute('y2', (e.y + D.o[1] * add).toFixed(2));
    }
    const S = Math.hypot(ax, ay), px = 1 / ((D.g.ownerSVGElement.getScreenCTM() || {}).a || 1);
    for (const { el, p } of D.own) {
      el.style.display = S > 3 * px ? '' : 'none'; const k = 1 + 4 * px / (S || 1);
      [['x1', p[0]], ['y1', p[1]], ['x2', p[0] + ax * k], ['y2', p[1] + ay * k]].forEach(([n, q]) => el.setAttribute(n, q.toFixed(2)));
    }
    if (v) D.g.dataset.um = '1'; else delete D.g.dataset.um;
  };
  const apply = () => { for (const D of all.values()) { const v = rec(D.key).m[D.mk]; if (v) put(D, v); } };
  const count = () => [...all.values()].filter(D => rec(D.key).m[D.mk]).length;
  const reset = () => { const ch = new Set(); for (const D of all.values()) if (rec(D.key).m[D.mk]) { delete rec(D.key).m[D.mk]; put(D, null); ch.add(D.sheet); } save(); ch.forEach(changed); };
  const changed = sheet => { sheet.dispatchEvent(new CustomEvent('sheetchange', { bubbles: true })); onChange(); };

  // ---------- перетаскивание ----------
  let cur = null;
  const begin = (D, x, y) => {
    const svg = D.g.ownerSVGElement, M = svg.getScreenCTM(); if (!M) return null;
    const inv = M.inverse(), pt = (cx, cy) => { const q = new DOMPoint(cx, cy).matrixTransform(inv); return [q.x, q.y]; };
    const old = rec(D.key).m[D.mk], dc = (D.text.dataset.dc || '0 0').split(' ').map(Number);
    return { D, pt, p0: pt(x, y), x, y, old, o: old ? old.slice() : [0, 0, dc[0], dc[1]], v: null };
  };
  const drag = (x, y) => {
    const c = cur; if (!c.v && Math.hypot(x - c.x, y - c.y) < 4) return;
    const p = c.pt(x, y), v = [c.o[0] + p[0] - c.p0[0], c.o[1] + p[1] - c.p0[1], c.o[2] || 0, c.o[3] || 0].map(n => +n.toFixed(2)), was = c.v || c.o;
    put(c.D, v);
    const r = c.D.text.getBoundingClientRect(), s = c.D.sheet.getBoundingClientRect();      // цифра не уходит с листа
    if (r.left < s.left || r.right > s.right || r.top < s.top || r.bottom > s.bottom) { put(c.D, was); return; }
    c.v = v;
  };
  const finish = ok => {
    const c = cur; cur = null; if (!c) return false;
    c.D.g.classList.remove('dgrab');
    if (!c.v) return false;
    if (!ok) { if (c.old) put(c.D, c.old); else { put(c.D, null); if (c.o[2] || c.o[3]) c.D.text.setAttribute('transform', `translate(${c.o[2]} ${c.o[3]}) ${c.D.tf}`.trim()); } return true; }
    rec(c.D.key).m[c.D.mk] = c.v; save(); changed(c.D.sheet);
    return true;
  };
  const noClick = () => { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 0); };
  const typing = t => t.closest && t.closest('.annobj, .annl > *, [contenteditable]');

  root.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || e.button || typing(e.target)) return;
    const g = e.target.closest('g.dmg'), D = g && all.get(g); if (!D) return;
    cur = begin(D, e.clientX, e.clientY); if (!cur) return;
    e.stopPropagation(); e.preventDefault(); D.g.classList.add('dgrab');
    const mv = ev => { if (cur) drag(ev.clientX, ev.clientY); };
    const end = ok => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', no); if (finish(ok)) noClick(); };
    const up = () => end(true), no = () => end(false);
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', no);
  }, true);

  // палец: ближайшая цифра под ним
  const near = t => {
    const sheet = t.target.closest && t.target.closest('.sc-sheet'); if (!sheet) return null;
    let best = null, bd = NEAR;
    for (const D of all.values()) {
      if (D.sheet !== sheet) continue;
      const r = D.text.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - t.clientX, 0, t.clientX - r.right), Math.max(r.top - t.clientY, 0, t.clientY - r.bottom));
      if (d < bd) { bd = d; best = D; }
    }
    return best;
  };
  let wait = null;
  const drop = () => { if (wait) { clearTimeout(wait.t); wait = null; } };
  const grab = (D, x, y) => { cur = begin(D, x, y); if (cur) D.g.classList.add('dgrab'); };
  root.addEventListener('touchstart', e => {
    drop();
    if (cur) { finish(false); return; }                      // второй палец — это масштаб: размер на место
    if (e.touches.length !== 1 || typing(e.target)) return;
    const t = e.touches[0], D = near(t); if (!D) return;
    const zw = D.sheet.closest('.sc-zw');
    if (editing() || (zw && zw.classList.contains('zoomed'))) { grab(D, t.clientX, t.clientY); if (cur) e.stopPropagation(); return; }
    wait = { x: t.clientX, y: t.clientY, t: setTimeout(() => { const w = wait; wait = null; grab(D, w.x, w.y); if (cur && navigator.vibrate) navigator.vibrate(15); }, HOLD) };
  }, { capture: true, passive: true });
  root.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (wait && Math.hypot(t.clientX - wait.x, t.clientY - wait.y) > 8) drop();
    if (!cur) return;
    e.stopPropagation(); if (e.cancelable) e.preventDefault();
    drag(t.clientX, t.clientY);
  }, { capture: true, passive: false });
  root.addEventListener('touchend', e => { drop(); if (cur && finish(true)) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } }, { capture: true, passive: false });
  root.addEventListener('touchcancel', () => { drop(); if (cur) finish(false); }, true);
  root.addEventListener('contextmenu', e => { if (cur) e.preventDefault(); }, true);

  return { has: g => all.has(g), list: () => [...all.values()], apply, reset, count };
}
