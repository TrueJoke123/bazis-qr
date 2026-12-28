// «＋ Размер» на листах: как линейка в 3D. Первая точка → вторая точка → отвести линию на нужное место и нажать.
// Точки липнут к углам и линиям чертежа; на 3D-видах длина берётся из самой модели, на плоских — из масштаба чертежа.
const num = v => { const t = String(v).trim().replace(/[\s\u00a0]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? +t : 0; };
const NOT = 'g.dmg, defs, clipPath, pattern, mask, .annl, .noprint, .co, .cd, .ca, .ch, .ext, .fvo, text';

// Концы отрезков контура: из «d» пути (дуги и кривые — по конечным точкам)
function pathPts(d) {
  const out = [], T = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || []; let i = 0, c = '', x = 0, y = 0, sx = 0, sy = 0; const n = () => +T[i++], N = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7 };
  while (i < T.length) {
    if (/[a-zA-Z]/.test(T[i])) { c = T[i++]; if (/z/i.test(c)) { out.push([x, y, sx, sy]); x = sx; y = sy; continue; } }
    const l = c.toLowerCase(), r = c === l, k = N[l]; if (!k || i + k > T.length) break;
    const a = []; for (let j = 0; j < k; j++) a.push(n());
    let X = x, Y = y; if (l === 'h') X = a[0] + (r ? x : 0); else if (l === 'v') Y = a[0] + (r ? y : 0); else { X = a[k - 2] + (r ? x : 0); Y = a[k - 1] + (r ? y : 0); }
    if (l === 'm') { sx = X; sy = Y; c = r ? 'l' : 'L'; } else out.push([x, y, X, Y, /[csqta]/.test(l)]);
    x = X; y = Y;
  }
  return out;
}
function segsOf(el) {
  const g = k => +el.getAttribute(k) || 0;
  switch (el.tagName.toLowerCase()) {
    case 'line': return [[g('x1'), g('y1'), g('x2'), g('y2')]];
    case 'rect': { const x = g('x'), y = g('y'), X = x + g('width'), Y = y + g('height'); return [[x, y, X, y], [X, y, X, Y], [X, Y, x, Y], [x, Y, x, y]]; }
    case 'circle': { const x = g('cx'), y = g('cy'); return [[x, y, x, y]]; }
    case 'polyline': case 'polygon': { const p = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number), o = []; for (let i = 0; i + 3 < p.length; i += 2) o.push([p[i], p[i + 1], p[i + 2], p[i + 3]]); if (el.tagName.toLowerCase() === 'polygon' && p.length > 5) o.push([p[p.length - 2], p[p.length - 1], p[0], p[1]]); return o; }
    default: return pathPts(el.getAttribute('d') || '');
  }
}
// Миллиметров в единице чертежа: указано на чертеже или по готовым размерам (число / длина линии)
function scaleOf(svg) {
  if (svg.dataset.mm) return +svg.dataset.mm;
  if (svg.matches('.fv, .drw, .cut-svg')) return 1;                // эти чертежи — в миллиметрах
  const r = [];
  for (const g of svg.querySelectorAll('g.dmg')) {
    const t = g.querySelector('text'), ln = g.querySelector('line.dl, line:not(.s):not(.ext):not(.dhit), path.dml'), v = t && num(t.textContent); if (!v || !ln) continue;
    const s = segsOf(ln)[0], L = s && Math.hypot(s[2] - s[0], s[3] - s[1]); if (L > 0.5) r.push(v / L);
  }
  r.sort((a, b) => a - b); return r.length ? r[r.length >> 1] : 0;
}

// opts: { root, sheets, vec(sheet) → Map(img → отрезки с точками модели), add(sheet, { x, y, x2, y2, p, s | null }), end() } → { stop }
export function startMeasure({ root, sheets, vec, add, end }) {
  const cache = new Map(), tip = document.createElement('div'); tip.className = 'annmeas-h noprint'; tip.innerHTML = '<span></span><button type="button">Готово</button>'; document.body.append(tip);
  const say = t => { tip.firstChild.textContent = t; };
  let A = null, B = null, cur = null, ov = null, live = true, down = null;
  const STEP = ['Нажмите первую точку размера', 'Нажмите вторую точку', 'Отведите линию на место и нажмите'];
  say(STEP[0]); root.classList.add('ann-meas');

  const read = sheet => {                                   // всё, к чему можно привязаться на листе, в процентах листа
    let c = cache.get(sheet); if (c) return c;
    const R = sheet.getBoundingClientRect(), px = (x, y) => [(x - R.left) / R.width * 100, (y - R.top) / R.height * 100], segs = [], areas = [];
    for (const svg of sheet.querySelectorAll('svg:not(.co):not(.annlead)')) {
      if (svg.closest('.sc-qr, .tt-qr, .secqr, .sc-head, .sc-view, .noprint, .annl') || svg.parentElement.closest('svg')) continue;
      const M = svg.getScreenCTM(), k = scaleOf(svg); if (!M) continue; const inv = M.inverse(), src = { svg, k };
      const r = svg.getBoundingClientRect(); areas.push({ src, r: [...px(r.left, r.top), ...px(r.right, r.bottom)], to: (x, y) => { const q = new DOMPoint(R.left + x / 100 * R.width, R.top + y / 100 * R.height).matrixTransform(inv); return [q.x, q.y]; } });
      for (const el of svg.querySelectorAll('line, rect, path, polygon, polyline, circle')) {
        if (el.closest(NOT) || segs.length > 20000) continue; const m = el.getScreenCTM(); if (!m || !el.getClientRects().length) continue;
        for (const s of segsOf(el)) { const p = new DOMPoint(s[0], s[1]).matrixTransform(m), q = new DOMPoint(s[2], s[3]).matrixTransform(m), u = p.matrixTransform(inv), v = q.matrixTransform(inv); segs.push({ a: px(p.x, p.y), b: px(q.x, q.y), src, P: [u.x, u.y], Q: [v.x, v.y], w1: 1, w2: 1, arc: s[4] }); }
      }
    }
    let V = null; try { V = vec && vec(sheet); } catch (e) { console.warn('measure', e); }
    if (V) for (const [img, L] of V) {
      const r = img.getBoundingClientRect(), f = img.closest('.sc-view, .secin') || img, fr = f.getBoundingClientRect(), src = { img }; areas.push({ src, r: [...px(fr.left, fr.top), ...px(fr.right, fr.bottom)] });
      const at = (x, y) => px(r.left + x / 100 * r.width, r.top + y / 100 * r.height), seen = (q, z = 0.3) => { const b = areas[areas.length - 1].r; return q[0] > b[0] - z && q[0] < b[2] + z && q[1] > b[1] - z && q[1] < b[3] + z; };
      for (const e of L) { if (e.length < 16) continue; const a = at(e[0], e[1]), b = at(e[2], e[3]); if (seen(a) || seen(b)) segs.push({ a, b, src, P: e.slice(4, 7), w1: e[7], Q: e.slice(8, 11), w2: e[11], full: [at(e[12], e[13]), at(e[14], e[15])] }); }
    }
    cache.set(sheet, c = { segs, areas }); return c;
  };
  const world = (g, s) => { const t = g.w1 === g.w2 ? s : s * g.w1 / (g.w2 + s * (g.w1 - g.w2)); return g.P.map((v, i) => v + (g.Q[i] - v) * t); };   // доля на экране → точка модели (с перспективой)
  const pick = (sheet, x, y, R0) => {
    const { segs, areas } = read(sheet), R = sheet.getBoundingClientRect(), W = R.width / 100, H = R.height / 100, cx = (x - R.left) / W, cy = (y - R.top) / H;
    const area = areas.filter(o => cx >= o.r[0] && cx <= o.r[2] && cy >= o.r[1] && cy <= o.r[3]).sort((p, q) => (p.r[2] - p.r[0]) - (q.r[2] - q.r[0]))[0];
    let best = null, bd = R0, ed = null, eb = R0 * 0.75;
    for (const g of segs) {
      if (area && g.src !== area.src && g.src.img) continue;
      const [ax, ay] = g.a, [bx, by] = g.b, F = g.full || [g.a, g.b], fl = Math.hypot((F[1][0] - F[0][0]) * W, (F[1][1] - F[0][1]) * H) || 1;
      const par = q => Math.min(1, Math.max(0, (((q[0] - F[0][0]) * W) * ((F[1][0] - F[0][0]) * W) + ((q[1] - F[0][1]) * H) * ((F[1][1] - F[0][1]) * H)) / fl / fl));
      for (const q of [g.a, g.b]) {
        // угол — настоящий конец ребра; место, где ребро закрыто другой деталью, углом не считается
        if (g.full && Math.min(...F.map(f => Math.hypot((f[0] - q[0]) * W, (f[1] - q[1]) * H))) > 3) continue;
        const d = Math.hypot((q[0] - cx) * W, (q[1] - cy) * H); if (d >= R0) continue;
        const s = g.full ? Math.round(par(q)) : 0, w = s ? g.w2 : g.w1, z = d + (best && Math.abs(best.d - d) < 3 ? (w < best.w - 1 ? -3 : 3) : 0);
        if (z < bd || (best && z < best.d && w < best.w - 1)) { bd = d; best = { x: q[0], y: q[1], src: g.src, P: g.full ? (s ? g.Q : g.P) : q === g.a ? g.P : g.Q, snap: 'v', d, w }; }
      }
      if (g.arc) continue;
      const dx = (bx - ax) * W, dy = (by - ay) * H, L = dx * dx + dy * dy; if (L < 4) continue;
      const t = Math.min(1, Math.max(0, ((cx - ax) * W * dx + (cy - ay) * H * dy) / L)), q = [ax + (bx - ax) * t, ay + (by - ay) * t], d = Math.hypot((q[0] - cx) * W, (q[1] - cy) * H);
      if (d < eb) { eb = d; ed = { g, q, t, par }; }
    }
    if (best) return best;
    if (ed) return { x: ed.q[0], y: ed.q[1], src: ed.g.src, P: world(ed.g, ed.g.full ? ed.par(ed.q) : ed.t), snap: 'e' };
    return { x: Math.min(100, Math.max(0, cx)), y: Math.min(100, Math.max(0, cy)), src: area && area.to ? area.src : null, P: area && area.to ? area.to(cx, cy) : null, snap: '' };
  };
  const val = (a, b, mode) => {
    if (!a.P || !b.P || a.src !== b.src) return null; const d = a.P.map((v, i) => b.P[i] - v);
    if (a.src.img) return Math.round(Math.hypot(...d));
    if (!a.src.k) return null; const L = (mode === 'h' ? Math.abs(d[0]) : mode === 'v' ? Math.abs(d[1]) : Math.hypot(...d)) * a.src.k; return Math.round(L * 10) / 10;
  };
  // линия размера: вдоль точек или, если увели вбок, строго по горизонтали / вертикали (на плоских чертежах)
  const place = (sheet, x, y) => {
    const R = sheet.getBoundingClientRect(), W = R.width / 100, H = R.height / 100, q = [(x - R.left) / W, (y - R.top) / H];
    const dx = (B.x - A.x) * W, dy = (B.y - A.y) * H, inX = q[0] > Math.min(A.x, B.x) && q[0] < Math.max(A.x, B.x), inY = q[1] > Math.min(A.y, B.y) && q[1] < Math.max(A.y, B.y);
    const flat = !(A.src && A.src.img), mode = !flat ? 'a' : Math.abs(dy) < 2 ? 'h' : Math.abs(dx) < 2 ? 'v' : inX && !inY ? 'h' : inY && !inX ? 'v' : 'a';
    let e;
    if (mode === 'h') e = [A.x, q[1], B.x, q[1]]; else if (mode === 'v') e = [q[0], A.y, q[0], B.y];
    else { const L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, o = (q[0] - A.x) * W * nx + (q[1] - A.y) * H * ny; e = [A.x + o * nx / W, A.y + o * ny / H, B.x + o * nx / W, B.y + o * ny / H]; }
    return { x: e[0], y: e[1], x2: e[2], y2: e[3], p: [A.x, A.y, B.x, B.y], v: val(A, B, mode) };
  };
  const layer = sheet => {
    if (ov && ov.parentNode === sheet) return ov; if (ov) ov.remove();
    ov = document.createElement('div'); ov.className = 'annmeas noprint'; ov.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"></svg><i hidden></i><b hidden></b>'; sheet.append(ov); return ov;
  };
  const show = (sheet, x, y, R0) => {
    const o = layer(sheet), svg = o.firstChild, dot = o.children[1], lab = o.children[2], ln = (a, b, c, d, k = '') => `<line${k} x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`;
    if (B) { const g = place(sheet, x, y); svg.innerHTML = ln(g.x, g.y, g.x2, g.y2) + ln(g.p[0], g.p[1], g.x, g.y, ' class="e"') + ln(g.p[2], g.p[3], g.x2, g.y2, ' class="e"'); dot.hidden = true; lab.hidden = false; lab.textContent = g.v == null ? 'число введёте сами' : String(g.v).replace('.', ','); lab.style.left = (g.x + g.x2) / 2 + '%'; lab.style.top = (g.y + g.y2) / 2 + '%'; return; }
    cur = pick(sheet, x, y, R0); dot.hidden = false; dot.className = cur.snap; dot.style.left = cur.x + '%'; dot.style.top = cur.y + '%';
    if (A) { svg.innerHTML = ln(A.x, A.y, cur.x, cur.y); const v = val(A, cur, 'a'); lab.hidden = v == null; lab.textContent = String(v).replace('.', ','); lab.style.left = cur.x + '%'; lab.style.top = cur.y + '%'; } else { svg.innerHTML = ''; lab.hidden = true; }
  };
  // Лупа: круглое окно над курсором (или пальцем) — тот же лист крупнее, в середине точка, куда встанет размер
  const D = 164, Z = 4, lp = document.createElement('div'); lp.className = 'annloupe noprint'; lp.hidden = true; root.append(lp); let ls = null;
  const loupe = (sheet, x, y, touch) => {
    if (B || !sheet || !cur) { lp.hidden = true; return; }
    const R = sheet.getBoundingClientRect();
    if (ls !== sheet || lp.dataset.w !== String(Math.round(R.width))) {
      ls = sheet; lp.dataset.w = Math.round(R.width); const c = sheet.cloneNode(true); c.querySelectorAll('.annmeas').forEach(n => n.remove()); c.setAttribute('aria-hidden', 'true');
      const w = sheet.offsetWidth || R.width; c.style.cssText = `position:absolute;left:0;top:0;margin:0;width:${w}px;height:${sheet.offsetHeight}px;max-width:none;transform-origin:0 0;animation:none`; c.dataset.k = R.width / w;
      lp.innerHTML = '<svg viewBox="0 0 100 100"><path d="M50 30V44M50 56V70M30 50H44M56 50H70"/><circle cx="50" cy="50" r="6"/></svg>'; lp.prepend(c);
    }
    const c = lp.firstChild, s = Z * +c.dataset.k, up = y - 26 - D >= 4 || touch;
    c.style.transform = `translate(${(D / 2 - 3 - cur.x / 100 * R.width * Z).toFixed(1)}px, ${(D / 2 - 3 - cur.y / 100 * R.height * Z).toFixed(1)}px) scale(${s})`;
    lp.style.transform = `translate(${Math.min(Math.max(x - D / 2, 4), innerWidth - D - 4).toFixed(1)}px, ${Math.max(4, up ? y - (touch ? 46 : 26) - D : y + 26).toFixed(1)}px)`;
    lp.classList.toggle('snap', !!cur.snap); lp.hidden = false;
  };
  const back = () => { if (B) B = null; else if (A) A = null; else return stop(); lp.hidden = true; say(STEP[A ? 1 : 0]); if (ov) { ov.remove(); ov = null; } };
  const own = e => { const t = e.target.closest ? e.target : null, s = t && t.closest('.sc-sheet'); return s && sheets.includes(s) && !t.closest('[contenteditable], button, a, input, select') ? s : null; };
  const click = (s, x, y, R0) => {
    if (A && s !== A.s) { A = B = null; }                   // другой лист — начинаем заново
    show(s, x, y, R0); lp.hidden = true;
    if (!A) A = { ...cur, s }; else if (!B) { if (Math.hypot(cur.x - A.x, cur.y - A.y) < 0.15) return; B = { ...cur, s }; }
    else { const g = place(s, x, y); A = B = null; if (ov) { ov.remove(); ov = null; } say(STEP[0]); if (g.v == null) stop(); add(s, { ...g, v: undefined, s: g.v == null ? null : String(g.v).replace('.', ',') }); return; }
    say(STEP[B ? 2 : 1]);
  };
  let hold = 0, aim = null, skip = 0;
  const H = {
    pointermove: e => {
      const s = own(e); if (hold && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 10) { clearTimeout(hold); hold = 0; }
      if (aim) { if (!A || aim === A.s) { show(aim, e.clientX, e.clientY, 16); loupe(aim, e.clientX, e.clientY, true); } return; }
      if (e.pointerType !== 'touch' && !s) lp.hidden = true;
      if (!s || e.pointerType === 'touch') { if (ov && !A) { ov.remove(); ov = null; } return; } if (A && s !== A.s) { lp.hidden = true; return; } show(s, e.clientX, e.clientY, 14); loupe(s, e.clientX, e.clientY); },
    pointerdown: e => { const s = own(e); if (!s || e.button) return; down = [e.clientX, e.clientY, e.pointerType]; e.stopPropagation(); if (e.pointerType === 'mouse') e.preventDefault();
      // палец: задержали — появляется лупа, ведём, отпустили — точка поставлена. Короткое нажатие ставит точку сразу.
      else { clearTimeout(hold); const x = e.clientX, y = e.clientY; hold = setTimeout(() => { hold = 0; if (!live || A && s !== A.s) return; aim = s; if (navigator.vibrate) navigator.vibrate(12); show(s, x, y, 16); loupe(s, x, y, true); }, 260); } },
    pointerup: e => { clearTimeout(hold); hold = 0; if (!aim) return; const s = aim; aim = null; lp.hidden = true; e.stopPropagation(); skip = Date.now(); click(s, e.clientX, e.clientY, 16); },
    pointercancel: () => { clearTimeout(hold); hold = 0; aim = null; lp.hidden = true; },
    touchmove: e => { if (aim && e.cancelable) { e.preventDefault(); e.stopPropagation(); } },
    contextmenu: e => { if (aim || own(e) && down && down[2] === 'touch') e.preventDefault(); },
    click: e => { const s = own(e); if (!s) return; e.stopPropagation(); e.preventDefault(); if (Date.now() - skip < 500) return; if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 12) return; click(s, e.clientX, e.clientY, down && down[2] === 'touch' ? 26 : 14); },
    dblclick: e => { if (own(e)) { e.stopPropagation(); e.preventDefault(); } },
    touchstart: e => { if (own(e) && e.touches.length === 1) e.stopPropagation(); },
    keydown: e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); back(); } },
    resize: () => { cache.clear(); ls = null; }, scroll: () => { if (!aim) lp.hidden = true; }
  };
  for (const k in H) addEventListener(k, H[k], { capture: true, passive: k === 'touchstart' });
  const ro = window.ResizeObserver && new ResizeObserver(() => { if (!root.isConnected) stop(); }); if (ro) ro.observe(root);
  function stop() { if (!live) return; live = false; for (const k in H) removeEventListener(k, H[k], true); if (ro) ro.disconnect(); if (ov) ov.remove(); clearTimeout(hold); lp.remove(); tip.remove(); root.classList.remove('ann-meas'); end(); }
  tip.querySelector('button').onclick = stop;
  return { stop };
}
