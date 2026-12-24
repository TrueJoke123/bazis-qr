// Симуляция раскроя на ЧПУ. Движется по тому же тексту программы (G-код), что уходит на станок: программа
// разбирается построчно, фреза идёт по её координатам, материал снимается на глубину Z. Отдельной «картинки» нет.
import { esc, fmtL, fmt } from './model.js';

const RAPID = 25000;                                          // холостой ход, мм/мин (в программе его нет — станок берёт свой)
const CHANGE = 8;                                             // смена инструмента, с (как в оценке времени листа)

// Программа → отрезки движения в координатах листа: X, Y от левого нижнего угла, z — глубина (0 — верх листа, минус — над ним).
export function readProgram(files, c, J) {
  const w = c.swap ? J.SW : J.SL, h = c.swap ? J.SL : J.SW, dx = /r/.test(c.org) ? w : 0, dy = /t/.test(c.org) ? h : 0;
  const XY = (X, Y) => { const a = X + dx, b = Y + dy; return c.swap ? [b, J.SW - a] : [a, b]; };
  const segs = [], lines = [], odd = new Set(); let tool = null, time = 0;
  for (const f of files) {
    let g = 0, F = 0, X = null, Y = null, Z = null, stop = false;
    if (files.length > 1) lines.push(`; ${f.name}`);
    for (const raw of f.text.split(/\r?\n/)) {
      if (!raw.trim()) continue;
      const line = lines.push(raw) - 1, tl = raw.match(/\(TOOL T(\d+) D([\d.]+)\)/);
      if (tl) { tool = { t: +tl[1], d: +tl[2], title: (J.tools.find(x => x.t === +tl[1] && Math.abs(x.d - tl[2]) < 0.01) || {}).title || `инструмент ${tl[2]} мм` }; segs.push({ change: true, tool, line, t0: time, t1: time += CHANGE }); continue; }
      if (stop) continue;
      const W = {}, G = []; for (const m of raw.toUpperCase().replace(/\([^)]*\)|;.*/g, '').matchAll(/([A-Z])\s*(-?(?:\d+\.?\d*|\.\d+))/g)) if (m[1] === 'G') G.push(+m[2]); else W[m[1]] = +m[2];
      if (W.F) F = W.F;
      if (W.M === 30 || W.M === 2) stop = true;
      if (G.some(x => [4, 10, 28, 30, 53, 92].includes(x))) continue;
      for (const x of G) if (x === 0 || x === 1) g = x; else if ([2, 3, 73, 81, 82, 83].includes(x)) odd.add('G' + x);
      if (W.X == null && W.Y == null && W.Z == null) continue;
      const X1 = W.X ?? X, Y1 = W.Y ?? Y, Z1 = W.Z ?? Z, zd = z => z == null ? -c.safe : c.zero === 'top' ? -z : J.T - z;
      if (X1 != null && Y1 != null) {
        const a = XY(X ?? X1, Y ?? Y1), b = XY(X1, Y1), z0 = zd(Z), z1 = zd(Z1), len = Math.hypot(b[0] - a[0], b[1] - a[1], z1 - z0);
        if (len > 1e-6) segs.push({ a, b, z0, z1, rapid: !g, f: g ? F : 0, tool, line, len, t0: time, t1: time += len / (g ? F || 1000 : RAPID) * 60 });
      }
      X = X1; Y = Y1; Z = Z1;
    }
  }
  return { segs, lines, time, odd: [...odd] };
}
// Что видно по самой программе: холостой ход в материале, выход за лист, глубина ниже листа.
export function checkProgram(P, c, J) {
  const w = []; let hit = 0, low = 0, out = 0, blind = 0;
  for (const s of P.segs) {
    if (s.change) continue;
    const xy = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 1e-3, z = Math.max(s.z0, s.z1), r = s.tool ? s.tool.d / 2 : 0;
    if (s.rapid && z > 1e-3 && (xy || s.z1 > s.z0)) hit++;
    if (!s.rapid) { low = Math.max(low, z - J.T); if (!s.f) blind++; if (z > 0 && [s.a, s.b].some(p => p[0] < -r - 0.01 || p[1] < -r - 0.01 || p[0] > J.SL + r + 0.01 || p[1] > J.SW + r + 0.01)) out++; }
  }
  if (hit) w.push(`Холостой ход внутри материала: ${hit}`);
  if (low > c.over + 0.05) w.push(`Инструмент уходит ниже листа на ${fmtL(low)} мм`);
  if (out) w.push(`Резов за краем листа: ${out}`);
  if (blind) w.push(`Рабочих ходов без подачи: ${blind}`);
  if (P.odd.length) w.push(`Команды ${P.odd.join(', ')} симуляция не показывает`);
  return w;
}

const mix = (a, b, k) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`;
const TOP = [234, 214, 178], DEEP = [150, 108, 62], THRU = 'rgb(38,30,24)';      // чем глубже, тем темнее: по этому и накладывается
const clock = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const keep = { v: 'iso', sp: 0, fol: false };                // вид, скорость (0 — лист примерно за минуту), слежение

export function cncSim(box, { files, J, c }) {
  const P = readProgram(files, c, J), S = P.segs, bad = checkProgram(P, c, J), M = Math.min(1, 2800 / Math.max(J.SL, J.SW));
  if (!S.length) { box.innerHTML = '<p class="muted">В программе листа нет движений.</p>'; return; }
  const auto = Math.max(1, Math.round(P.time / 60)), SP = [[0, `Авто (×${auto})`], [1, '×1 — как на станке'], [5, '×5'], [20, '×20'], [60, '×60'], [200, '×200']];
  box.innerHTML = `<div class="sim"><div class="row simr"><button class="primary" data-s="play">▶ Пуск</button><button data-s="zero" title="В начало" aria-label="В начало">⏮</button><button data-s="end" title="Готовый лист" aria-label="В конец">⏭</button>
      <input type="range" min="0" max="1000" step="1" value="0" data-s="pos" aria-label="Время программы"><span class="simt"></span></div>
    <div class="row"><label>Скорость <select data-s="sp">${SP.map(([v, t]) => `<option value="${v}"${v === keep.sp ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <span class="cseg"><button data-s="iso">Под углом</button><button data-s="top">Сверху</button></span><label class="chk"><input type="checkbox" data-s="fol"${keep.fol ? ' checked' : ''}> Крупно, за фрезой</label></div>
    <canvas class="simc"></canvas><div class="simi"></div><pre class="siml"></pre>
    <p class="muted">Симуляция идёт по самой программе для станка. Светлое — лист, темнее — глубже, чёрное — прорезано насквозь. Голубой пунктир — холостой ход. Время примерное: скорость холостого хода у каждого станка своя.</p>
    ${bad.length ? `<p class="warn">${bad.map(esc).join('<br>')}</p>` : '<p class="simok">✓ В программе нет холостых ходов в материале, выхода за лист и лишней глубины.</p>'}</div>`;
  const q = s => box.querySelector(s), cv = q('.simc'), g = cv.getContext('2d'), root = q('.sim'), pos = q('[data-s=pos]'), play = q('[data-s=play]');
  // материал: точка = 1/M мм, снятие накладывается «темнее побеждает» — мелкий проход не закрашивает глубокий
  const mat = document.createElement('canvas'); mat.width = Math.ceil(J.SL * M); mat.height = Math.ceil(J.SW * M); const m = mat.getContext('2d');
  let t = 0, i = 0, part = 0, run = false, last = 0, raf = 0;
  const reset = () => { m.setTransform(1, 0, 0, 1, 0, 0); m.globalCompositeOperation = 'source-over'; m.fillStyle = mix(TOP, TOP, 0); m.fillRect(0, 0, mat.width, mat.height); m.setTransform(M, 0, 0, -M, 0, J.SW * M); m.globalCompositeOperation = 'darken'; m.lineCap = 'round'; i = 0; part = 0; };
  const at = (s, k) => [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k, s.z0 + (s.z1 - s.z0) * k];
  function cut(s, k0, k1) {                                   // снять материал на участке отрезка
    if (s.change || s.rapid || k1 <= k0) return;
    const A = at(s, k0), B = at(s, k1), z = Math.min(Math.max(A[2], B[2]), (A[2] + B[2]) / 2 + 1.5); if (z <= 0.01) return;
    const col = z >= J.T - 0.01 ? THRU : mix(TOP, DEEP, 0.3 + 0.7 * z / J.T), r = s.tool ? s.tool.d / 2 : 1;
    if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 0.01) { m.fillStyle = col; m.beginPath(); m.arc(A[0], A[1], r, 0, 7); m.fill(); return; }
    m.strokeStyle = col; m.lineWidth = 2 * r; m.beginPath(); m.moveTo(A[0], A[1]); m.lineTo(B[0], B[1]); m.stroke();
  }
  function seek(to) {
    to = Math.min(Math.max(to, 0), P.time); if (to < t) reset(); t = to;
    while (i < S.length && S[i].t1 <= t) { cut(S[i], part, 1); i++; part = 0; }
    if (i < S.length) { const s = S[i], k = Math.max(0, (t - s.t0) / (s.t1 - s.t0)); cut(s, part, k); part = Math.max(part, k); }
  }
  function here() { let j = Math.min(i, S.length - 1); const s = S[j]; if (!s.change) return { s, p: at(s, i >= S.length ? 1 : part) }; while (j > 0 && S[j].change) j--; const b = S[j]; return { s, p: b.change ? [0, 0, -c.safe] : [...b.b, -c.safe] }; }
  function paint() {
    const W = box.clientWidth || 600, iso = keep.v === 'iso', d = Math.min(2, devicePixelRatio || 1), { s, p } = here();
    // плоскость листа → экран: x' = a·x + c·y, y' = b·x + d·y (Y листа вверх); высота — вертикально вверх
    const A = iso ? [0.97, 0.1, 0.3, -0.55] : [1, 0, 0, -1], cr = [[0, 0], [J.SL, 0], [0, J.SW], [J.SL, J.SW]].map(([x, y]) => [A[0] * x + A[2] * y, A[1] * x + A[3] * y]);
    const bx = Math.min(...cr.map(v => v[0])), by = Math.min(...cr.map(v => v[1])), bw = Math.max(...cr.map(v => v[0])) - bx, bh = Math.max(...cr.map(v => v[1])) - by, up = iso ? 60 : 12, k0 = (W - 24) / bw, H = Math.min(Math.round(bh * k0) + up + 24, 620, Math.max(260, innerHeight * 0.68));
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); cv.style.height = H + 'px'; }
    let k = Math.min(k0, (H - up - 24) / bh), ox = (W - bw * k) / 2 - bx * k, oy = up + 6 - by * k;
    const flat = [A[0] * p[0] + A[2] * p[1], A[1] * p[0] + A[3] * p[1]];
    if (keep.fol) { k = Math.max(k * 5, 0.9); ox = W / 2 - flat[0] * k; oy = H * 0.6 - flat[1] * k; }
    const zk = iso ? 0.85 * k : 0, pr = (x, y, z = 0) => [ox + (A[0] * x + A[2] * y) * k, oy + (A[1] * x + A[3] * y) * k + z * zk];
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, H);
    if (iso) for (const [a, b, f] of [[[0, 0], [J.SL, 0], '#b08d5c'], [[J.SL, 0], [J.SL, J.SW], '#8f7046']]) { const q0 = pr(...a), q1 = pr(...b), h = Math.max(3, J.T * zk); g.fillStyle = f; g.beginPath(); g.moveTo(...q0); g.lineTo(...q1); g.lineTo(q1[0], q1[1] + h); g.lineTo(q0[0], q0[1] + h); g.fill(); }
    g.save(); g.transform(A[0] * k / M, A[1] * k / M, -A[2] * k / M, -A[3] * k / M, ...pr(0, J.SW)); g.imageSmoothingQuality = 'high'; g.drawImage(mat, 0, 0); g.restore();
    g.strokeStyle = 'rgba(70,45,20,.35)'; g.lineWidth = 1; g.setLineDash([4, 3]);
    for (const o of J.parts) { g.beginPath(); o.outer.forEach((v, n) => g[n ? 'lineTo' : 'moveTo'](...pr(v[0], v[1]))); g.closePath(); g.stroke(); }
    if (!s.change && s.rapid && t < P.time) { g.strokeStyle = '#0ea5e9'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(...pr(s.a[0], s.a[1], s.z0)); g.lineTo(...pr(s.b[0], s.b[1], s.z1)); g.stroke(); }
    g.setLineDash([]); g.fillStyle = 'rgba(50,30,10,.75)'; g.textAlign = 'center'; g.font = `${Math.max(9, Math.min(15, 60 * k))}px "GOST A", Arial, sans-serif`;
    for (const o of J.parts) { const X = o.outer.map(v => v[0]), Y = o.outer.map(v => v[1]), b = [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2]; g.fillText('№' + (o.p.n ?? ''), ...pr(...b)); }
    if (t >= P.time) return info(s, p);
    // инструмент
    const [x, y] = pr(p[0], p[1], p[2]), r = Math.max(3, (s.tool ? s.tool.d / 2 : 3) * k), inM = p[2] > 0 && !s.rapid && !s.change;
    if (iso) {
      const e = r * 0.5, [sx, sy] = pr(p[0], p[1], 0), h = Math.max(38, 60 * zk); g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(sx, sy, r * 1.3, e * 1.3, 0, 0, 7); g.fill();
      const G = g.createLinearGradient(x - r, 0, x + r, 0); G.addColorStop(0, '#7b8694'); G.addColorStop(0.4, '#f4f7fa'); G.addColorStop(1, '#5b6470'); g.fillStyle = G;
      g.beginPath(); g.ellipse(x, y, r, e, 0, 0, Math.PI); g.lineTo(x - r, y - h); g.lineTo(x + r, y - h); g.closePath(); g.fill();
      g.fillStyle = '#39414d'; g.fillRect(x - r * 1.5 - 4, y - h - 16, r * 3 + 8, 17);
    } else { g.fillStyle = 'rgba(230,240,250,.8)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.strokeStyle = inM ? '#ef4444' : '#0ea5e9'; g.lineWidth = 2; g.beginPath(); g.ellipse(x, y, r + 3, iso ? r * 0.5 + 2 : r + 3, 0, 0, 7); g.stroke();
    info(s, p);
  }
  function info(s, p) {
    const z = p[2], end = t >= P.time;
    q('.simt').textContent = `${clock(t)} из ${clock(P.time)}`; if (document.activeElement !== pos || run) pos.value = Math.round(t / P.time * 1000);
    q('.simi').textContent = end ? `Готово: лист раскроен, деталей ${J.parts.length}` : [s.tool ? `T${s.tool.t} — ${s.tool.title}` : 'Старт', s.change ? 'смена инструмента' : s.rapid ? 'холостой ход' : `подача ${fmt(s.f)} мм/мин`, z > 0 ? `глубина ${fmtL(z)} из ${fmtL(J.T)} мм` : 'над листом', `X ${fmtL(Math.round(p[0] * 10) / 10)}  Y ${fmtL(Math.round(p[1] * 10) / 10)}`].join(' · ');
    const L = s.line, f = Math.max(0, Math.min(L - 2, P.lines.length - 5));
    q('.siml').innerHTML = P.lines.slice(f, f + 5).map((l, n) => `<span${f + n === L ? ' class="on"' : ''}>${String(f + n + 1).padStart(5)}  ${esc(l)}</span>`).join('\n');
  }
  const btn = () => { play.textContent = run ? '⏸ Пауза' : t >= P.time ? '↻ Сначала' : '▶ Пуск'; for (const v of ['iso', 'top']) q(`[data-s=${v}]`).classList.toggle('on', keep.v === v); };
  function tick(now) {
    raf = 0; if (!cv.isConnected || !run) return;
    seek(t + Math.min(0.1, (now - last) / 1000) * (keep.sp || auto)); last = now; paint();
    if (t >= P.time) { run = false; btn(); return; }
    raf = requestAnimationFrame(tick);
  }
  const go = on => { run = on; if (on) { if (t >= P.time) { reset(); t = 0; } last = performance.now(); if (!raf) raf = requestAnimationFrame(tick); } btn(); };
  root.onclick = e => {
    const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); const s = b.dataset.s;
    if (s === 'play') return go(!run);
    if (s === 'zero') { run = false; seek(0); } else if (s === 'end') { run = false; seek(P.time); } else keep.v = s;
    btn(); paint();
  };
  root.onchange = e => { e.stopPropagation(); const x = e.target.dataset.s; if (x === 'sp') keep.sp = +e.target.value; if (x === 'fol') { keep.fol = e.target.checked; paint(); } };
  pos.oninput = () => { if (run) go(false); seek(pos.value / 1000 * P.time); btn(); paint(); };
  if (window.ResizeObserver) { let w0 = 0; const ro = new ResizeObserver(() => { if (!cv.isConnected) return ro.disconnect(); if (Math.abs(box.clientWidth - w0) > 1) { w0 = box.clientWidth; paint(); } }); ro.observe(box); }
  reset(); btn(); paint();
}
