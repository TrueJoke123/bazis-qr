// Лист сборочного чертежа → DXF (AutoCAD R12, миллиметры, 1:1 к листу A4).
// Берёт то, что нарисовано на листе: рамки и линии таблиц, текст, векторные рисунки (выноски, чертежи деталей,
// разрезы, логотип), QR-код квадратами. 3D-вид на листе — картинка, вместо неё — контуры деталей (vec из viewer).
// Кириллица — кодами \U+XXXX, стиль текста — Arial, чтобы AutoCAD показал русские буквы.

const PAL = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 0, 0, 0],
  [8, 128, 128, 128], [9, 192, 192, 192], [30, 255, 127, 0], [150, 0, 127, 255], [250, 51, 51, 51], [252, 130, 130, 130]];
function aci(css) {
  const m = String(css || '').match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/); if (!m) return 7;
  const c = [+m[1], +m[2], +m[3]]; let best = 7, bd = Infinity;
  for (const [i, r, g, b] of PAL) { const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
const enc = s => String(s).replace(/[^\x20-\x7e]/g, ch => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
const n4 = v => (Math.round(v * 1e4) / 1e4).toString();
const visible = el => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity !== 0; };
const none = c => !c || c === 'none' || /rgba\([^)]*,\s*0\)$/.test(c) || c === 'transparent';
const white = c => /rgb\(255, 255, 255\)/.test(c || '');

// Отрезок внутри прямоугольника (Лианг — Барски): обрезка по clip-path.
function clipSeg(x1, y1, x2, y2, r) {
  let t0 = 0, t1 = 1; const dx = x2 - x1, dy = y2 - y1;
  for (const [p, q] of [[-dx, x1 - r.x], [dx, r.x + r.w - x1], [-dy, y1 - r.y], [dy, r.y + r.h - y1]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p; if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return [x1 + dx * t0, y1 + dy * t0, x1 + dx * t1, y1 + dy * t1];
}

// sheet — элемент .sc-sheet; opts.vec — Map(img → отрезки 0…100) для 3D-видов.
export function sheetToDxf(sheet, opts = {}) {
  const R = sheet.getBoundingClientRect(), K = 281 / R.width;           // мм на экранный пиксель
  const X = x => (x - R.left) * K, Y = y => (R.bottom - y) * K;
  const ents = [], layers = new Map();
  const lay = (name, color) => { if (!layers.has(name)) layers.set(name, color); return name; };
  const line = (L, x1, y1, x2, y2, c) => { if (Math.hypot(x2 - x1, y2 - y1) < 1e-3) return;
    ents.push(`0\nLINE\n8\n${L}\n${c ? `62\n${c}\n` : ''}10\n${n4(x1)}\n20\n${n4(y1)}\n30\n0\n11\n${n4(x2)}\n21\n${n4(y2)}\n31\n0`); };
  const circle = (L, x, y, r, c) => ents.push(`0\nCIRCLE\n8\n${L}\n${c ? `62\n${c}\n` : ''}10\n${n4(x)}\n20\n${n4(y)}\n30\n0\n40\n${n4(r)}`);
  const text = (L, x, y, h, s, c) => { s = String(s).replace(/\s+/g, ' ').trim(); if (!s || !(h > 0.2)) return;
    ents.push(`0\nTEXT\n8\n${L}\n${c ? `62\n${c}\n` : ''}7\nKONTUR\n10\n${n4(x)}\n20\n${n4(y)}\n30\n0\n40\n${n4(h)}\n1\n${enc(s)}`); };
  const solid = (L, p) => ents.push(`0\nSOLID\n8\n${L}\n10\n${n4(p[0][0])}\n20\n${n4(p[0][1])}\n30\n0\n11\n${n4(p[1][0])}\n21\n${n4(p[1][1])}\n31\n0\n12\n${n4(p[3][0])}\n22\n${n4(p[3][1])}\n32\n0\n13\n${n4(p[2][0])}\n23\n${n4(p[2][1])}\n33\n0`);
  lay('FRAME', 7); lay('TEXT', 7);
  // рамка листа
  line('FRAME', 0, 0, 281, 0); line('FRAME', 281, 0, 281, R.height * K); line('FRAME', 281, R.height * K, 0, R.height * K); line('FRAME', 0, R.height * K, 0, 0);

  const skip = el => el.closest('.noprint') || !visible(el);
  // ---- HTML: границы блоков и ячеек таблиц
  for (const el of sheet.querySelectorAll('*')) {
    if (el.closest('svg') || skip(el)) continue;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(); if (!r.width && !r.height) continue;
    const side = (w, st, col, x1, y1, x2, y2) => { if (parseFloat(w) > 0.3 && st !== 'none' && st !== 'hidden' && !none(col) && !white(col)) line(lay('LINES', 8), X(x1), Y(y1), X(x2), Y(y2), aci(col)); };
    side(cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor, r.left, r.top, r.right, r.top);
    side(cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor, r.left, r.bottom, r.right, r.bottom);
    side(cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor, r.left, r.top, r.left, r.bottom);
    side(cs.borderRightWidth, cs.borderRightStyle, cs.borderRightColor, r.right, r.top, r.right, r.bottom);
  }
  // ---- HTML: текст (по строкам, как он лёг на листе)
  const tw = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    const el = n.parentElement; if (!el || el.closest('svg') || skip(el) || !n.textContent.trim()) continue;
    const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize) || 12, h = fs * K * 0.7, c = aci(cs.color);
    const rg = document.createRange(), words = [], re = /\S+/g; let m;
    while ((m = re.exec(n.textContent))) { rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length); const rr = rg.getBoundingClientRect(); if (rr.width) words.push({ s: m[0], r: rr }); }
    const lines = [];
    for (const w of words) { const L = lines.find(l => Math.abs(l.top - w.r.top) < fs * 0.4); if (L) { L.s.push(w.s); L.right = w.r.right; } else lines.push({ top: w.r.top, left: w.r.left, bottom: w.r.bottom, s: [w.s] }); }
    for (const L of lines) text(lay('TEXT', 7), X(L.left), Y(L.bottom - fs * 0.24), h, L.s.join(' '), c === 7 ? 0 : c);
  }
  // ---- 3D-виды: вместо картинки — контуры деталей
  for (const img of sheet.querySelectorAll('img')) {
    if (skip(img)) continue;
    const r = img.getBoundingClientRect(), segs = opts.vec && opts.vec.get(img);
    if (!segs) continue;
    const L = lay('PARTS', 7);
    for (const s of segs) line(L, X(r.left + s[0] / 100 * r.width), Y(r.top + s[1] / 100 * r.height), X(r.left + s[2] / 100 * r.width), Y(r.top + s[3] / 100 * r.height));
  }
  // ---- SVG: линии, окружности, контуры, текст, QR
  const pt = (el, x, y) => { const m = el.getScreenCTM(); return [X(m.a * x + m.c * y + m.e), Y(m.b * x + m.d * y + m.f)]; };
  const scaleOf = el => { const m = el.getScreenCTM(); return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * K; };
  for (const el of sheet.querySelectorAll('svg *')) {
    if (el.closest('defs, clipPath, pattern, mask, .noprint') || !(el instanceof SVGGraphicsElement) || !visible(el) || !el.getClientRects().length) continue;   // без прямоугольника — внутри спрятанной группы
    const tag = el.tagName.toLowerCase();
    if (tag === 'g' || tag === 'svg') continue;
    const cs = getComputedStyle(el), stroke = cs.stroke, fill = cs.fill;
    const inQR = el.closest('.sc-qr');
    const L = inQR ? lay('QR', 7) : el.closest('svg.co') ? lay('CALLOUTS', 5) : el.closest('svg.cutsec') ? lay('SECTIONS', 7) : el.closest('.sc-logo') ? lay('LOGO', 6) : lay('DRAWING', 7);
    const col = !none(stroke) ? aci(stroke) : aci(fill), cc = col === 7 ? 0 : col;
    if (tag === 'text') { const r = el.getBoundingClientRect(); const fs = (parseFloat(cs.fontSize) || 3) * scaleOf(el) / K; text(lay('TEXT', 7), X(r.left), Y(r.bottom - fs * 0.22), fs * K * 0.7, el.textContent, aci(fill) === 7 ? 0 : aci(fill)); continue; }
    if (none(stroke) && (none(fill) || white(fill)) && !inQR) continue;
    if (inQR && tag === 'path') {                  // QR: квадраты «M x y h1v1h-1z» → залитые SOLID
      const re = /M\s*([\d.]+)[ ,]([\d.]+)h1v1h-1z/g; let m;
      while ((m = re.exec(el.getAttribute('d') || ''))) { const x = +m[1], y = +m[2]; solid(L, [pt(el, x, y), pt(el, x + 1, y), pt(el, x + 1, y + 1), pt(el, x, y + 1)]); }
      continue;
    }
    if (inQR) continue;
    // обрезка по clip-path с прямоугольником (окна разрезов)
    let clip = null; const cp = el.getAttribute('clip-path'), id = cp && (cp.match(/#([^)"']+)/) || [])[1];
    const cr = id && el.ownerSVGElement && el.ownerSVGElement.querySelector(`clipPath[id="${id}"] rect`);
    if (cr) clip = { x: +cr.getAttribute('x'), y: +cr.getAttribute('y'), w: +cr.getAttribute('width'), h: +cr.getAttribute('height') };
    const seg = (x1, y1, x2, y2) => { const s = clip ? clipSeg(x1, y1, x2, y2, clip) : [x1, y1, x2, y2]; if (!s) return; const a = pt(el, s[0], s[1]), b = pt(el, s[2], s[3]); line(L, a[0], a[1], b[0], b[1], cc); };
    const poly = (P, closed) => { for (let i = 0; i + 1 < P.length; i++) seg(P[i][0], P[i][1], P[i + 1][0], P[i + 1][1]); if (closed && P.length > 2) seg(P[P.length - 1][0], P[P.length - 1][1], P[0][0], P[0][1]); };
    const at = k => parseFloat(el.getAttribute(k)) || 0;
    if (tag === 'line') seg(at('x1'), at('y1'), at('x2'), at('y2'));
    else if (tag === 'circle' || tag === 'ellipse') { const c = pt(el, at('cx'), at('cy')); circle(L, c[0], c[1], (tag === 'circle' ? at('r') : (at('rx') + at('ry')) / 2) * scaleOf(el), cc); }
    else if (tag === 'rect') { const x = at('x'), y = at('y'), w = at('width'), h = at('height'); poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true); }
    else if (tag === 'polyline' || tag === 'polygon') { const n = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number); const P = []; for (let i = 0; i + 1 < n.length; i += 2) P.push([n[i], n[i + 1]]); poly(P, tag === 'polygon'); }
    else if (tag === 'path') {
      // кривые — точками; переход «M» между частями пути — разрыв линии
      let len = 0; try { len = el.getTotalLength(); } catch { continue; }
      if (!(len > 0)) continue;
      const step = Math.max(len / 2000, 0.4 / Math.max(scaleOf(el), 1e-6)), N = Math.min(2000, Math.ceil(len / step));
      let prev = null;
      for (let i = 0; i <= N; i++) {
        const q = el.getPointAtLength(len * i / N);
        if (prev && Math.hypot(q.x - prev.x, q.y - prev.y) < step * 1.8) seg(prev.x, prev.y, q.x, q.y);
        prev = q;
      }
    }
  }
  const tbl = (name, rows) => `0\nTABLE\n2\n${name}\n70\n${rows.length}\n${rows.join('\n')}\n0\nENDTAB`;
  return ['0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n9\n$EXTMIN\n10\n0\n20\n0\n9\n$EXTMAX\n10\n281\n20\n' + n4(R.height * K) + '\n0\nENDSEC',
    '0\nSECTION\n2\nTABLES',
    tbl('LTYPE', ['0\nLTYPE\n2\nCONTINUOUS\n70\n0\n3\nSolid line\n72\n65\n73\n0\n40\n0.0']),
    tbl('LAYER', [...layers].map(([n, c]) => `0\nLAYER\n2\n${enc(n)}\n70\n0\n62\n${c}\n6\nCONTINUOUS`)),
    tbl('STYLE', ['0\nSTYLE\n2\nKONTUR\n70\n0\n40\n0.0\n41\n1.0\n50\n0.0\n71\n0\n42\n2.5\n3\narial.ttf\n4\n']),
    '0\nENDSEC', '0\nSECTION\n2\nENTITIES', ...ents, '0\nENDSEC', '0\nEOF', ''].join('\n');
}

export function downloadDxf(name, dxf) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([dxf.replace(/\n/g, '\r\n')], { type: 'application/dxf' }));
  a.download = String(name || 'лист').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) + '.dxf';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
