// Взрыв-схема сборочного чертежа: на сколько отодвинуть детали, чтобы между соседними был просвет, и сам лист.
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const GAP = 100, GAPS = [20, 500];
export const gapOf = v => Math.min(GAPS[1], Math.max(GAPS[0], Math.round(+v) || GAP));

// boxes — [[x0, y0, z0, x1, y1, z1], …] → сдвиги [[dx, dy, dz], …].
// Соседи — те, что загораживают друг друга вдоль оси, по которой они разделены. По каждой оси решается цепочка
// «следующая деталь не ближе gap» слева направо и справа налево, берётся середина: схема расходится от центра.
export function explodeOffsets(boxes, gap = GAP) {
  const n = boxes.length, off = boxes.map(() => [0, 0, 0]), E = [[], [], []], seen = new Set();
  const sepOf = (a, b, k) => Math.max(b[k] - a[k + 3], a[k] - b[k + 3]);
  const add = (i, j, k) => {
    const key = i * n + j + ':' + k; if (seen.has(key)) return false; seen.add(key);
    const a = boxes[i], b = boxes[j], ci = a[k] + a[k + 3], cj = b[k] + b[k + 3], fwd = ci < cj || (ci === cj && i < j), [p, q] = fwd ? [i, j] : [j, i];
    E[k].push([p, q, gap - (boxes[q][k] - boxes[p][k + 3])]); return true;
  };
  const axisOf = (a, b) => { let k = 0, s = -Infinity; for (let i = 0; i < 3; i++) { const v = sepOf(a, b, i); if (v > s + 0.01) { s = v; k = i; } } return k; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const k = axisOf(boxes[i], boxes[j]), o = [0, 1, 2].filter(x => x !== k);
    if (o.every(x => sepOf(boxes[i], boxes[j], x) < -1)) add(i, j, k);
  }
  const solve = k => {
    const mid = i => boxes[i][k] + boxes[i][k + 3], ord = boxes.map((_, i) => i).sort((a, b) => mid(a) - mid(b) || a - b), out = boxes.map(() => []), inn = boxes.map(() => []);
    for (const [p, q, w] of E[k]) { out[p].push([q, w]); inn[q].push([p, w]); }
    const L = new Array(n).fill(0), R = new Array(n).fill(0);
    for (const q of ord) for (const [p, w] of inn[q]) L[q] = Math.max(L[q], L[p] + w);
    for (let t = n - 1; t >= 0; t--) { const p = ord[t]; for (const [q, w] of out[p]) R[p] = Math.min(R[p], R[q] - w); }
    for (let i = 0; i < n; i++) off[i][k] = (L[i] + R[i]) / 2;
  };
  for (let it = 0; it < 16; it++) {
    for (let k = 0; k < 3; k++) solve(k);
    // после сдвига кто-то мог оказаться вплотную к соседу или заехать на него — добавляем и эту пару
    const B = boxes.map((b, i) => b.map((v, x) => v + off[i][x % 3])); let more = false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if ([0, 1, 2].every(k => sepOf(B[i], B[j], k) < gap * 0.6)) more = add(i, j, axisOf(boxes[i], boxes[j])) || more;
    if (!more) break;
  }
  return off;
}

// Врезка на листе с основным видом: перетаскивание и размер — как у сечений (secui.js bindInsets)
export const expInset = (view, id, pos, gap) => `<div class="secin expin" data-sid="${esc(id)}" style="${pos ? `left:${pos[0]}%;top:${pos[1]}%;width:${pos[2]}%` : ''}"${pos ? '' : ' data-auto'}><div class="secin-v">${view}</div><small>Взрыв-схема, разнос ${gap} мм</small>
  <span class="noprint secin-t"><button type="button" data-si="new" title="Вынести на отдельный лист">⧉</button><button type="button" data-si="del" title="Убрать взрыв-схему с листа">✕</button></span><i class="noprint secin-r" title="Потяните — размер"></i></div>`;

// Содержание листа: взрыв-схема с выносками, под ней три вида с габаритами; справа — изделие с подсвеченным блоком и таблицы
export const expBody = ({ main, views, thumb, thumbCap, table }) => `<div class="sc-body xpl"><div class="xp-l"><div class="xp-m">${main}</div><div class="xp-r">${views.map(([t, h]) => `<figure>${h}<figcaption>${esc(t)}</figcaption></figure>`).join('')}</div></div>
  <div class="xp-s">${thumb ? `<figure class="xp-t">${thumb}<figcaption>${esc(thumbCap)}</figcaption></figure>` : ''}<div class="sc-tabs">${table}</div></div></div>`;
