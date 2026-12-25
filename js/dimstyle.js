// Оформление размеров в 3D: концы линии, сама линия, надпись и её место. Готовые виды и своя настройка.
// Значения живут в dimOpts (localStorage bqr-dimopts); без них размеры выглядят как раньше.
import * as THREE from 'three';

export const DIM_DEF = { ends: 'tick', line: 'dash', lbl: 'edge', pos: 'over' };
export const DIM_PRESETS = [
  ['Обычный', { ends: 'tick', line: 'dash', lbl: 'edge', pos: 'over' }],
  ['ГОСТ', { ends: 'arrow', line: 'solid', lbl: 'edge', pos: 'over' }],
  ['Строительный', { ends: 'tick', line: 'solid', lbl: 'edge', pos: 'over' }],
  ['Точки', { ends: 'dot', line: 'solid', lbl: 'plate', pos: 'mid' }],
  ['Рамка', { ends: 'arrow', line: 'solid', lbl: 'frame', pos: 'mid' }],
  ['Яркий', { ends: 'dot', line: 'bold', lbl: 'fill', pos: 'mid' }],
];
export const DIM_FIELDS = [
  ['ends', 'Концы линии', [['tick', 'Засечки'], ['arrow', 'Стрелки'], ['dot', 'Точки'], ['none', 'Без знаков']]],
  ['line', 'Линия', [['dash', 'Пунктир'], ['solid', 'Сплошная'], ['bold', 'Жирная']]],
  ['lbl', 'Цифры', [['edge', 'С обводкой'], ['plate', 'На плашке'], ['frame', 'В рамке'], ['fill', 'На цвете'], ['plain', 'Чистые']]],
  ['pos', 'Место цифр', [['over', 'Над линией'], ['mid', 'В линии']]],
];
export const dimStyle = o => { const r = {}; for (const [k, , l] of DIM_FIELDS) r[k] = l.some(x => x[0] === (o || {})[k]) ? o[k] : DIM_DEF[k]; return r; };
export const samePreset = o => { const s = dimStyle(o); return DIM_PRESETS.findIndex(([, p]) => Object.keys(p).every(k => p[k] === s[k])); };

const matOf = (c, o = {}) => new THREE.MeshBasicMaterial({ color: c, transparent: true, side: THREE.DoubleSide, ...o });
// Знак на конце линии: at — конец, inw — внутрь размера, side — поперёк в той же плоскости, s — размер знака.
export function endMark(kind, at, inw, side, s, color, mat) {
  if (kind === 'none') return null;
  const P = (a, b) => at.clone().addScaledVector(inw, a).addScaledVector(side, b), g = new THREE.BufferGeometry();
  if (kind === 'arrow') g.setFromPoints([at, P(s, s * 0.24), P(s, -s * 0.24)]);
  else {
    const r = s * 0.2, n = 18, pt = []; for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI; pt.push(at, P(Math.cos(a) * r, Math.sin(a) * r), P(Math.cos(b) * r, Math.sin(b) * r)); }
    g.setFromPoints(pt);
  }
  const m = new THREE.Mesh(g, matOf(color, mat)); m.renderOrder = 998; return m;
}
// Жирная линия — полоска в плоскости размера
export function ribbon(a, b, side, w, color, mat) {
  const d = side.clone().normalize().multiplyScalar(w / 2), p = [a.clone().add(d), b.clone().add(d), b.clone().sub(d), a.clone().sub(d)];
  const m = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([p[0], p[1], p[2], p[0], p[2], p[3]]), matOf(color, mat)); m.renderOrder = 998; return m;
}
// Подложка цифры на холсте: возвращает цвет текста; '' — подложки нет
export function plate(ctx, w, h, lbl, color, dark) {
  if (lbl !== 'plate' && lbl !== 'frame' && lbl !== 'fill') return '';
  const b = lbl === 'frame' ? 5 : 0, r = lbl === 'frame' ? 6 : 16, k = 2 + b / 2;
  ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(k, k, w - 2 * k, h - 2 * k, r); else ctx.rect(k, k, w - 2 * k, h - 2 * k);
  ctx.fillStyle = lbl === 'fill' ? color : dark ? 'rgba(20,22,28,.94)' : 'rgba(255,255,255,.95)'; ctx.fill();
  if (b) { ctx.lineWidth = b; ctx.strokeStyle = color; ctx.stroke(); }
  if (lbl !== 'fill') return color;
  const n = parseInt(color.slice(1), 16), L = 0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255); return L > 160 ? '#111111' : '#ffffff';
}

// ---- настройка в панели «Размеры»
const pic = s => {
  const e = (x, d) => s.ends === 'tick' ? `<path d="M${x - 3} 24l6-6"/>` : s.ends === 'arrow' ? `<path d="M${x} 21l${7 * d} -2.6v5.2z" fill="currentColor" stroke="none"/>` : s.ends === 'dot' ? `<circle cx="${x}" cy="21" r="2.6" fill="currentColor" stroke="none"/>` : '';
  const mid = s.pos === 'mid', y = mid ? 21 : 12, box = s.lbl === 'plate' || s.lbl === 'frame' || s.lbl === 'fill';
  const ln = `<path d="${mid ? 'M8 21h14M50 21h14' : 'M8 21h56'}" stroke-width="${s.line === 'bold' ? 3 : 1.3}"${s.line === 'dash' ? ' stroke-dasharray="4 3"' : ''}/>`;
  return `<svg viewBox="0 0 72 30" fill="none" stroke="currentColor" stroke-width="1.3">${ln}<path d="M8 14v12M64 14v12" stroke-width=".8" opacity=".6"/>${e(8, 1)}${e(64, -1)}${box ? `<rect x="23" y="${y - 7}" width="26" height="14" rx="${s.lbl === 'frame' ? 1 : 4}" fill="${s.lbl === 'fill' ? 'currentColor' : 'none'}" ${s.lbl === 'plate' ? 'opacity=".45"' : s.lbl === 'fill' ? 'stroke="none"' : ''}/>` : ''}<text x="36" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="700" stroke="none" class="${s.lbl === 'fill' ? 'inv' : ''}" fill="currentColor">600</text></svg>`;
};
// box — место в панели; get() — текущие настройки, set(изменения) — применить и запомнить
export function dimStyleUi(box, get, set) {
  let own = false;
  const draw = () => {
    const s = dimStyle(get()), n = samePreset(s);
    box.innerHTML = `<div class="dstl">${DIM_PRESETS.map(([t, p], i) => `<button type="button" data-ps="${i}" class="${i === n ? 'on' : ''}" aria-pressed="${i === n}" title="Вид размеров: ${t}">${pic(p)}<span>${t}</span></button>`).join('')}</div>
      <button type="button" class="btn ghost sm dstm" data-own aria-expanded="${own || n < 0}">${own || n < 0 ? 'Свернуть настройку' : 'Настроить свой вид'}</button>
      ${own || n < 0 ? `<div class="dsto">${DIM_FIELDS.map(([k, t, l]) => `<label><span>${t}</span><select data-f="${k}">${l.map(([v, x]) => `<option value="${v}"${s[k] === v ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`).join('')}</div>` : ''}`;
  };
  box.onclick = e => {
    const p = e.target.closest('[data-ps]'); if (p) { set({ ...DIM_PRESETS[+p.dataset.ps][1] }); draw(); return; }
    if (e.target.closest('[data-own]')) { own = !(own || samePreset(get()) < 0); if (!own && samePreset(get()) < 0) own = true; draw(); }
  };
  box.onchange = e => { const f = e.target.dataset.f; if (f) { own = true; set({ [f]: e.target.value }); draw(); } };
  draw();
}
