// Ручная раскладка в «Раскрое»: что пользователь передвинул, отложил в буфер, какие листы добавил, удалил или
// повернул, каким деталям поменял размер. Живёт рядом с моделью: localStorage bqr-cut-plan:<модель>, у владельца —
// ещё и models.review.cut (тогда по QR-коду с листа на телефоне открывается та же раскладка).
// План: { ts, m: { материал: { b: [{ L, W, d, u: [[id, x, y, r]] }], f: [id в буфере] } }, size: { id: [L, W] }, flip: { 'материал|лист': 1 },
// grain: { id: 'L' | 'W' } — текстура вдоль длины или ширины детали, c: настройки }
const CORE = ['L', 'W', 'kerf', 'trim', 'rot', 'off', 'size', 'mrot', 'prot', 'dir', 'sdir'];
export const coreOf = c => Object.fromEntries(CORE.map(k => [k, c[k]]));
export const empty = () => ({ ts: 0, m: {}, size: {}, flip: {}, grain: {} });
const norm = p => ({ ...empty(), ...(p || {}), m: { ...((p || {}).m || {}) }, size: { ...((p || {}).size || {}) }, flip: { ...((p || {}).flip || {}) }, grain: { ...((p || {}).grain || {}) } });
export function loadPlan(key, server) {
  let own = null; try { own = JSON.parse(localStorage.getItem(key)); } catch { /* приватный режим */ }
  const s = server && typeof server === 'object' && server.m ? server : null;
  return norm(own && (!s || (own.ts || 0) >= (s.ts || 0)) ? own : s);
}
export function storePlan(key, plan) {
  try { localStorage.setItem(key, JSON.stringify(plan)); } catch { /* полно */ }
}
export const isPlain = p => !Object.keys(p.m).length && !Object.keys(p.size).length && !Object.keys(p.flip).length && !Object.keys(p.grain || {}).length;

/* ---------- деталь другого размера: контур, вырезы, отверстия и пазы сдвигаются вместе с краем, а не растягиваются ---------- */
export function resized(p, L, W) {
  if (Math.abs(p.L - L) < 0.05 && Math.abs(p.W - W) < 0.05) return p;
  const q = Object.create(p); q.L = L; q.W = W; q._was = [p.L, p.W];
  if (!p.bb || !p.outer || p.outer.length < 3) return q;
  const bb = p.bb, lx = bb.x1 - bb.x0, ly = bb.y1 - bb.y0, longX = lx >= ly, nx = longX ? L : W, ny = longX ? W : L;
  const all = p.loops.flatMap(l => l.pts);
  const axis = (i, lo, s, ns) => {
    const d = ns - s; if (Math.abs(d) < 0.01) return v => v;
    const v = [...all.map(a => a[i]), ...(p.holes || []).flatMap(h => { const c = i ? h.ly : h.lx, r = (h.dia || 0) / 2; return isFinite(c) ? [c - r, c + r] : []; })].filter(x => x >= lo - 1 && x <= lo + s + 1).sort((a, b) => a - b);
    let gap = 0, at = lo + s / 2;                                          // шов — в самом широком месте без точек контура и отверстий
    for (let j = 1; j < v.length; j++) if (v[j] - v[j - 1] > gap + 0.01) { gap = v[j] - v[j - 1]; at = (v[j] + v[j - 1]) / 2; }
    return d > 0 || -d < gap - 1 ? x => x > at ? x + d : x : x => lo + (x - lo) * ns / s;
  };
  const fx = axis(0, bb.x0, lx, nx), fy = axis(1, bb.y0, ly, ny), pt = a => [fx(a[0]), fy(a[1])];
  const round = l => { if (!l.circle) return l.pts.map(pt); const n = l.pts.length, c = [0, 1].map(i => l.pts.reduce((s, a) => s + a[i], 0) / n), t = pt(c); return l.pts.map(a => [a[0] - c[0] + t[0], a[1] - c[1] + t[1]]); };
  q.loops = p.loops.map(l => ({ ...l, pts: round(l) }));
  q.outer = q.loops[Math.max(0, p.loops.findIndex(l => l.pts === p.outer))].pts;
  q.bb = { x0: fx(bb.x0), y0: fy(bb.y0), x1: fx(bb.x1), y1: fy(bb.y1) }; q._lx = longX;
  q.dw = nx; q.dh = ny;
  q.c = (p.c || []).map(e => e[0] === 'L' ? ['L', ...pt([e[1], e[2]]), ...pt([e[3], e[4]])] : e[0] === 'A' ? ['A', ...pt([e[1], e[2]]), ...pt([e[3], e[4]]), ...pt([e[5], e[6]]), ...e.slice(7)] : e[0] === 'C' ? ['C', ...pt([e[1], e[2]]), ...e.slice(3)] : e);
  q.holes = (p.holes || []).map(h => ({ ...h, lx: fx(h.lx), ly: fy(h.ly) }));
  if (p.mesh && p.mesh.v) { const v = Array.from(p.mesh.v); for (let i = 0; i < v.length; i += 3) { v[i] = fx(v[i]); v[i + 1] = fy(v[i + 1]); } q.mesh = { ...p.mesh, v }; }
  return q;
}

/* ---------- место на листе ---------- */
const E = 0.05;
export function fits(list, x, y, w, h, uw, uh, k) {
  if (x < -E || y < -E || x + w > uw + E || y + h > uh + E) return false;
  for (const u of list) if (x < u.x + u.w + k - E && u.x < x + w + k - E && y < u.y + u.h + k - E && u.y < y + h + k - E) return false;
  return true;
}
// Ближайшее к (x, y) свободное место; snap — на сколько мм «прилипать» к краям и соседям.
export function spot(list, x, y, w, h, uw, uh, k, snap = 0) {
  if (w > uw + E || h > uh + E) return null;
  const xs = [0, uw - w], ys = [0, uh - h];
  for (const u of list) { xs.push(u.x, u.x + u.w + k, u.x - w - k, u.x + u.w - w); ys.push(u.y, u.y + u.h + k, u.y - h - k, u.y + u.h - h); }
  const near = (v, l) => l.reduce((b, a) => Math.abs(a - v) < Math.abs(b - v) ? a : b, Infinity);
  const X = near(x, xs), Y = near(y, ys), sx = Math.abs(X - x) <= snap ? X : x, sy = Math.abs(Y - y) <= snap ? Y : y;
  for (const [a, b] of [[sx, sy], [sx, y], [x, sy], [x, y]]) if (fits(list, a, b, w, h, uw, uh, k)) return { x: a, y: b };
  const cx = Math.max(0, Math.min(uw - w, x)), cy = Math.max(0, Math.min(uh - h, y));
  const dedup = l => [...new Set(l.map(v => Math.round(v * 100) / 100))].filter(v => v >= -E);
  let best = null;
  for (const a of dedup([...xs, cx])) for (const b of dedup([...ys, cy])) {
    const d = (a - x) ** 2 + (b - y) ** 2; if (best && d >= best.d) continue;
    if (fits(list, a, b, w, h, uw, uh, k)) best = { x: a, y: b, d };
  }
  return best && { x: best.x, y: best.y };
}
// Детали, которые после смены настроек вышли за лист или ближе к соседям, чем пропил.
export const clash = (b, uw, uh, k) => b.used.filter((u, i) => !fits(b.used.filter((_, j) => j !== i), u.x, u.y, u.w, u.h, uw, uh, k));

/* ---------- короткая запись для QR ---------- */
const b64 = u8 => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const pipe = async (u8, S) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(S)).arrayBuffer());
export async function pack(o) { return b64(await pipe(new TextEncoder().encode(JSON.stringify(o)), new CompressionStream('deflate-raw'))); }
export async function unpack(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); if (b.length > 20000) throw new Error('слишком длинная ссылка');
  return JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(b, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw'))));
}
