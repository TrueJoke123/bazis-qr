// Окна «Сечения»: панель X / Y / Z в 3D, ручки разреза на самой модели, лист с сечением и окно «Сделать сечение»
// в сборочном чертеже. Сам разрез — section.js.
import { AXES, freshSec, cleanSec, anyOn, flatSvg } from './section.js';
import { logoHtml, qrSvg, printSheets } from './sheets.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const load = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ok */ } };
const SIDES = { x: ['правая часть убрана', 'левая часть убрана'], y: ['верх убран', 'низ убран'], z: ['перёд убран', 'зад убран'] };
const WHERE = { x: 'от левого края', y: 'от низа', z: 'от задней стороны' };
const SWAP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h15l-4-4M20 15H5l4 4"/></svg>';
const mm = v => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ' ');

// ---------------------------------------------------------------- строки X, Y, Z
// host — куда; get() → разрез; size() → габарит {x,y,z} мм или null (тогда проценты); set(s, axis) — изменили; draw(axis) — «Чертёж»
function rows(host, { get, size, set, draw }) {
  host.innerHTML = AXES.map(a => `<div class="secrow" data-ax="${a}"><label class="chk" title="Включить разрез по оси ${a.toUpperCase()}"><input type="checkbox" data-r="on" aria-label="Разрез по ${a.toUpperCase()}"><b>${a.toUpperCase()}</b></label>
    <input type="range" min="0" max="1000" step="1" data-r="t" aria-label="Место разреза по ${a.toUpperCase()}"><label class="secmm"><input type="number" inputmode="numeric" data-r="n" aria-label="Место разреза, число"><i></i></label>
    <button type="button" class="btn sfl" data-r="f" aria-label="Другая сторона по ${a.toUpperCase()}">${SWAP}</button>${draw ? `<button type="button" class="btn" data-r="d" title="Лист с сечением по оси ${a.toUpperCase()}">Чертёж</button>` : ''}</div>`).join('');
  const sync = () => {
    const s = get(), z = size();
    for (const r of host.children) {
      const a = r.dataset.ax, o = s[a], q = k => r.querySelector(`[data-r="${k}"]`), L = z ? z[a] : 100;
      r.classList.toggle('on', o.on); q('on').checked = o.on; if (document.activeElement !== q('t')) q('t').value = Math.round(o.t * 1000);
      q('n').max = Math.round(L); if (document.activeElement !== q('n')) q('n').value = Math.round(o.t * L); r.querySelector('.secmm i').textContent = z ? 'мм' : '%'; r.querySelector('.secmm').title = z ? `Расстояние ${WHERE[a]}, мм` : 'Доля габарита блока';
      q('f').classList.toggle('on', o.f === 1); q('f').title = `Сейчас ${SIDES[a][o.f === 1 ? 0 : 1]}. Нажмите — убрать другую сторону`;
    }
  };
  const upd = (a, d) => { const s = cleanSec(get()); Object.assign(s[a], d); set(s, a); sync(); };
  host.oninput = e => {
    const r = e.target.closest('.secrow'), k = e.target.dataset.r; if (!r || !k) return; const a = r.dataset.ax, z = size();
    if (k === 'on') upd(a, { on: e.target.checked });
    if (k === 't') upd(a, { t: e.target.value / 1000, on: true });
    if (k === 'n' && e.target.value !== '') upd(a, { t: Math.min(1, Math.max(0, e.target.value / (z ? z[a] : 100))), on: true });
  };
  host.onchange = () => sync();
  host.onclick = e => { const b = e.target.closest('button[data-r]'); if (!b) return; const a = b.closest('.secrow').dataset.ax; if (b.dataset.r === 'f') upd(a, { f: -get()[a].f, on: true }); else draw(a); };
  sync(); return sync;
}

// ---------------------------------------------------------------- лист
export const secName = s => AXES.filter(a => s[a].on).map(a => a.toUpperCase()).join(', ');
// Вид сечения: в цвете, полупрозрачный, прозрачный, чёрно-белый; '' — как стиль чертежей
export const SEC_MODES = [['color', 'В цвете'], ['half', 'Полупрозрачный'], ['xray', 'Прозрачный'], ['line', 'Чёрно-белый']];
export const secMode = (own, mode) => SEC_MODES.some(m => m[0] === own) ? own : ['line', 'xline'].includes(mode) ? 'line' : 'color';
export function secShot(viewer, key, s, { ratio = 0.95, z = 1, px = 1400, opts = {}, vec = false, still = false, m = '' } = {}) {
  const S = cleanSec(s), list = viewer.shotIso([key], px, ratio, { ...opts, mode: secMode(m, opts.mode), open: false, tip: false, dims: false, tight: [0.88 * z, 0.86 * z], fitHw: true, fitCut: !still, sec: () => S, vec });
  return list && list[0] && list[0].url ? list[0] : null;
}
const viewOf = shot => `<div class="sc-view full cut" style="aspect-ratio:${(1 / shot.ratio).toFixed(4)}"><img src="${shot.url}" alt="Сечение"></div>`;
const capOf = f => `Разрез по ${f.a.toUpperCase()}: ${mm(f.at)} мм ${WHERE[f.a]}`;
export const boxH = n => n === 3 ? 66 : 138;                    // место 3D-вида на листе, мм
export const secRatio = s => { const n = AXES.filter(a => s[a].on).length; return boxH(n) / 128; };
// Тело листа: слева модель с разрезом, справа плоские разрезы с размерами
// fr — своя рамка вида, мм { w, h }
export function secBody(shot, z = 1, fr = null) {
  if (!shot || !shot.cut) return '<p class="muted">Нет вида</p>';
  const F = Object.values(shot.cut.flat).filter(Boolean), n = F.length, h = n === 1 ? 132 : n === 2 ? 62 : 60, k = Math.min(1, z), fw = fr ? 256 - fr.w : 128;
  return `<div class="secgrid n${n}"${fr ? ` style="grid-template-columns:${fr.w.toFixed(1)}mm ${fw.toFixed(1)}mm"` : ''}><figure>${viewOf(shot)}</figure>${F.map(f => `<figure>${flatSvg(f, fw * k, h * k, F.length === 1)}<figcaption>${capOf(f)}</figcaption></figure>`).join('')}</div>`;
}
// Врезка на лист с чертежом
export function secInset(shot, id, pos) {
  if (!shot || !shot.cut) return '';
  const F = Object.values(shot.cut.flat).filter(Boolean);
  return `<div class="secin" data-sid="${esc(id)}" style="${pos ? `left:${pos[0]}%;top:${pos[1]}%;width:${pos[2]}%` : ''}"${pos ? '' : ' data-auto'}><div class="secin-v">${viewOf(shot)}</div><small>${esc(F.map(capOf).join(' · ') || 'Сечение')}</small>
    <span class="noprint secin-t"><button type="button" data-si="ed" title="Изменить сечение">✎</button><button type="button" data-si="del" title="Убрать сечение с листа">✕</button></span><i class="noprint secin-r" title="Потяните — размер"></i></div>`;
}

// ---------------------------------------------------------------- лист отдельно: печать, PDF, в сборочный
function sheetDialog({ viewer, model, s, keys, meta, opts, toAsm }) {
  const old = document.getElementById('secDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'secDlg'; d.className = 'secdlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Чертёж с сечением'); document.body.appendChild(d);
  const acfg = load('bqr-asm'), logo = acfg.logo === false ? '' : meta.logo || 'base';
  const list = keys.map(k => [k, secShot(viewer, k, s, { ratio: secRatio(s), opts })]).filter(x => x[1]), date = new Date().toLocaleDateString('ru-RU');
  d.innerHTML = `<div class="secdlg-h noprint"><b>Чертёж с сечением</b><span class="sp"></span><button type="button" class="btn primary" data-a="asm">В сборочный чертёж</button><button type="button" class="btn" data-a="pr">Печать / PDF</button><button type="button" class="btn" data-a="x" aria-label="Закрыть">×</button></div>
    <div class="secdlg-b">${list.length ? list.map(([k, shot], i) => { const kn = k === '—' ? 'Детали вне блоков' : k, t = `${kn || model.name || 'Модель'} — сечение ${secName(s)}`, S = shot.size.map(v => mm(v)).join(' × '), url = meta.url || '';
      return `<section class="sheet sc-sheet"><div class="sc-head">${logoHtml(logo)}<h1>${esc(t)}</h1><div class="sc-meta">лист ${i + 1} из ${list.length} · ${date}<br>Сечение</div>${url ? `<div class="sc-qr">${qrSvg(url)}<small>3D-модель</small></div>` : ''}</div>
        <div class="sc-sub">${kn && k !== '—' ? `Блок: ${esc(kn)} · ` : ''}Габарит (Ш x В x Г): ${S}</div><div class="sc-body solo">${secBody(shot)}</div><div class="sc-foot">${i + 1} / ${list.length}</div></section>`; }).join('') : '<p>Разрез не проходит через детали.</p>'}</div>`;
  const fit = () => { const w = d.clientWidth - 28; for (const q of d.querySelectorAll('.sc-sheet')) { q.style.zoom = ''; const k = w / q.offsetWidth; if (k < 1) q.style.zoom = k.toFixed(4); } }; fit(); addEventListener('resize', fit);
  const close = () => { removeEventListener('resize', fit); d.remove(); document.body.classList.remove('secprint'); document.removeEventListener('keydown', esc1, true); };
  const esc1 = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esc1, true);
  d.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'x') close();
    if (b.dataset.a === 'pr') { for (const q of d.querySelectorAll('.sc-sheet')) q.style.zoom = ''; document.body.classList.add('secprint'); printSheets(); setTimeout(() => { document.body.classList.remove('secprint'); fit(); }, 1200); }
    if (b.dataset.a === 'asm') { close(); toAsm(); } };
}

// ---------------------------------------------------------------- панель в 3D
export function openSection({ host, viewer, model, mode, meta, toast, showAsm, onClose }) {
  const key = 'bqr-sec:' + (model.name || ''), st = load(key);
  let s = cleanSec(st.s), md = mode === 'block' ? 'block' : 'all';
  if (!anyOn(s)) { s = freshSec(); s.x.t = 0.5; }
  const old = document.getElementById('secPanel'); if (old) old.remove();
  const box = document.createElement('div'); box.id = 'secPanel'; box.className = 'objpanel glass sec'; host.appendChild(box);
  const knobs = document.createElement('div'); knobs.className = 'secknobs'; viewer.renderer.domElement.parentElement.appendChild(knobs);
  knobs.innerHTML = AXES.map(a => `<button type="button" class="secknob" data-ax="${a}" aria-label="Двигать разрез ${a.toUpperCase()}" hidden>${a.toUpperCase()}</button>`).join('');
  box.innerHTML = `<div class="oph"><b>Сечение</b><span class="sp"></span><button class="btn" data-a="min" title="Свернуть окно, разрез останется" aria-label="Свернуть">–</button><button class="btn" data-a="x" title="Закрыть и вернуть целую модель" aria-label="Закрыть">×</button></div>
    <div class="secb"><div class="secseg" role="group"><button type="button" data-m="all">Вся модель</button><button type="button" data-m="block">Каждый блок</button></div><div class="secrows"></div>
    <div class="secft"><button type="button" class="btn" data-a="all">Чертёж по включённым осям</button><button type="button" class="btn" data-a="mid" title="Все плоскости — в середину">По центру</button></div>
    <small class="muted">Двигайте ползунок или кружок с буквой прямо на модели.</small></div>`;
  const B = () => viewer.section.box || viewer.section.furn(viewer.block), size = () => { if (md === 'block') return null; const b = B(); return { x: b.max.x - b.min.x, y: b.max.y - b.min.y, z: b.max.z - b.min.z }; };
  let raf = 0; const apply = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (!box.isConnected) return; viewer.section.set(s, md); viewer.render(); place(); }); };
  let tm = 0; const put = () => { clearTimeout(tm); tm = setTimeout(() => save(key, { s, md }), 250); };
  const set = v => { s = v; apply(); put(); };
  const keysOf = () => viewer.block ? [viewer.block] : md === 'block' ? [...new Set(viewer.items.filter(it => !it.part.buy && it.cat !== 'room').map(it => it.part.block || '—'))].sort((a, b) => (a === '—') - (b === '—') || a.localeCompare(b, 'ru', { numeric: true })) : [''];
  const draw = a => {
    const S = cleanSec(s); if (a) for (const x of AXES) S[x].on = x === a; if (!anyOn(S)) { toast('Сначала включите хотя бы одну ось'); return; }
    if (md === 'block' && !viewer.block) toast('Готовлю сечения блоков…');
    setTimeout(() => sheetDialog({ viewer, model, s: S, keys: keysOf(), meta, opts: { noFac: viewer.hideFacades === true }, toAsm: () => {
      const mk = 'bqr-asm:' + (model.name || ''), per = load(mk), id = Date.now().toString(36); if (!Array.isArray(per.secs)) per.secs = [];
      per.secs.push({ id, s: S, at: 'new', ...(md === 'block' && !viewer.block ? { all: true } : { key: viewer.block || '' }) }); save(mk, per);
      toast('✓ Сечение добавлено в сборочный чертёж'); showAsm(id);
    } }), 30);
  };
  const sync = rows(box.querySelector('.secrows'), { get: () => s, size, set, draw });
  const seg = () => { for (const b of box.querySelectorAll('[data-m]')) { b.classList.toggle('on', b.dataset.m === md); b.setAttribute('aria-pressed', b.dataset.m === md); } };
  // ручки: на ребре габарита со стороны зрителя
  const pt = a => { const b = B(), c = viewer.camera.position, p = { x: c.x > (b.min.x + b.max.x) / 2 ? b.max.x : b.min.x, y: b.max.y, z: c.z > (b.min.z + b.max.z) / 2 ? b.max.z : b.min.z }; p[a] = b.min[a] + (b.max[a] - b.min[a]) * s[a].t; return p; };
  const scr = p => { const v = viewer.camera.position.clone().set(p.x, p.y, p.z).project(viewer.camera), r = viewer.renderer.domElement.getBoundingClientRect(); return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height, v.z]; };
  const place = () => { for (const k of knobs.children) { const a = k.dataset.ax, on = s[a].on && !!viewer.section.sec; k.hidden = !on; if (!on) continue; const [x, y, z] = scr(pt(a)); k.hidden = z > 1; k.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; } };
  viewer.section.onTick = place;
  let lift = null;
  const up = () => { const c = viewer.renderer.domElement.getBoundingClientRect(), r = box.getBoundingClientRect(); if (r.width < c.width * 0.8 || r.height > c.height * 0.8) return;
    const cam = viewer.camera, t = viewer.controls.target, dy = (c.bottom - r.top) / 2 / c.height * 2 * cam.position.distanceTo(t) * Math.tan(cam.fov * Math.PI / 360); lift = cam.up.clone().set(0, 1, 0).applyQuaternion(cam.quaternion).multiplyScalar(-dy); cam.position.add(lift); t.add(lift); viewer.controls.update(); };
  let drag = null;
  knobs.onpointerdown = e => { const k = e.target.closest('.secknob'); if (!k) return; e.preventDefault(); e.stopPropagation(); k.setPointerCapture(e.pointerId);
    const a = k.dataset.ax, b = B(), p = pt(a), q = { ...p }, w = { ...p }; q[a] = b.min[a]; w[a] = b.max[a]; const A = scr(q), E = scr(w), d = [E[0] - A[0], E[1] - A[1]], l = d[0] ** 2 + d[1] ** 2; drag = { a, d, l: Math.max(l, 400), x: e.clientX, y: e.clientY, t: s[a].t }; k.classList.add('go'); };
  knobs.onpointermove = e => { if (!drag) return; const t = drag.t + ((e.clientX - drag.x) * drag.d[0] + (e.clientY - drag.y) * drag.d[1]) / drag.l, v = cleanSec(s); v[drag.a].t = Math.min(1, Math.max(0, t)); set(v); sync(); };
  knobs.onpointerup = knobs.onpointercancel = () => { drag = null; for (const k of knobs.children) k.classList.remove('go'); };
  const close = () => { clearTimeout(tm); save(key, { s, md }); cancelAnimationFrame(raf); viewer.section.onTick = null; if (lift) { viewer.camera.position.sub(lift); viewer.controls.target.sub(lift); viewer.controls.update(); } viewer.section.set(null); viewer.render(); box.remove(); knobs.remove(); onClose && onClose(); };
  box.onclick = e => {
    const m = e.target.closest('[data-m]'), a = e.target.closest('[data-a]');
    if (m) { md = m.dataset.m; seg(); apply(); requestAnimationFrame(sync); put(); }
    if (!a) return;
    if (a.dataset.a === 'x') close();
    if (a.dataset.a === 'min') { const c = box.classList.toggle('min'); a.textContent = c ? '□' : '–'; a.title = c ? 'Развернуть' : 'Свернуть окно, разрез останется'; }
    if (a.dataset.a === 'mid') { const v = cleanSec(s); for (const x of AXES) v[x].t = 0.5; set(v); sync(); }
    if (a.dataset.a === 'all') draw('');
  };
  seg(); viewer.section.set(s, md); up(); viewer.render(); place(); sync();
  return { close, mode: m => { md = m; seg(); apply(); requestAnimationFrame(sync); put(); }, get md() { return md; } };
}

// ---------------------------------------------------------------- «Сделать сечение» на листе сборочного чертежа
// shoot(s, px) → снимок; onSave(s, 'in' | 'new')
export function sheetSection({ title, init, at, mode, shoot, onSave }) {
  const old = document.getElementById('secDlg'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'secDlg'; d.className = 'secdlg ed'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Сделать сечение'); document.body.appendChild(d);
  let s = init ? cleanSec(init) : freshSec(), shot = null, size = null, md = mode || 'color';
  d.innerHTML = `<div class="secwin"><div class="oph"><b>Сечение</b><small class="muted">${esc(title)}</small><span class="sp"></span><button type="button" class="btn" data-a="x" aria-label="Закрыть">×</button></div>
    <div class="secprev" title="Проведите мышью или пальцем — разрез поедет следом"><img alt="Предпросмотр сечения" draggable="false"><span>Проведите по картинке — разрез поедет за пальцем</span></div><div class="secrows"></div>
    <div class="secseg secmd" role="group" aria-label="Вид сечения">${SEC_MODES.map(([k, t]) => `<button type="button" data-md="${k}">${t}</button>`).join('')}</div>
    <div class="secft"><button type="button" class="btn primary" data-a="in">${at === 'in' ? '✓ ' : ''}На этот лист</button><button type="button" class="btn primary" data-a="new">${at === 'new' ? '✓ ' : ''}На отдельный лист</button></div></div>`;
  const img = d.querySelector('.secprev img'), pv = d.querySelector('.secprev');
  let raf = 0; const go = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (!d.isConnected) return; const q = shoot(anyOn(s) ? s : { x: { on: true, t: 1, f: 1 } }, 760, md); if (!q) { pv.classList.add('no'); return; } shot = q; img.src = q.url; const f = !size; if (q.cut) size = q.cut.size; if (f) sync(); }); };
  const set = v => { s = v; go(); };
  const sync = rows(d.querySelector('.secrows'), { get: () => s, size: () => size || { x: 1000, y: 1000, z: 1000 }, set });
  const seg = () => { for (const b of d.querySelectorAll('[data-md]')) { b.classList.toggle('on', b.dataset.md === md); b.setAttribute('aria-pressed', b.dataset.md === md); } }; seg();
  let g = null;
  pv.onpointerdown = e => { if (!shot || !shot.cut) return; e.preventDefault(); pv.setPointerCapture(e.pointerId); g = { x: e.clientX, y: e.clientY, a: null }; pv.classList.add('go'); };
  pv.onpointermove = e => {
    if (!g) return; const w = 100 / img.clientWidth, dx = (e.clientX - g.x) * w, dy = (e.clientY - g.y) * w;
    if (!g.a) {                                          // какую плоскость двигать — по направлению движения
      if (Math.hypot(dx, dy) < 0.8) return; let best = -1;
      for (const a of AXES) { const v = shot.cut.axes[a], l = Math.hypot(...v); if (!s[a].on || l < 1) continue; const c = Math.abs(dx * v[0] + dy * v[1]) / l / Math.hypot(dx, dy); if (c > best) { best = c; g.a = a; } }
      if (!g.a) { g.a = 'x'; } g.v = shot.cut.axes[g.a].slice(); g.t = s[g.a].t;
    }
    const v = cleanSec(s); v[g.a].on = true; v[g.a].t = Math.min(1, Math.max(0, g.t + (dx * g.v[0] + dy * g.v[1]) / Math.max(25, g.v[0] ** 2 + g.v[1] ** 2))); set(v); sync();
  };
  pv.onpointerup = pv.onpointercancel = () => { g = null; pv.classList.remove('go'); };
  const close = () => { cancelAnimationFrame(raf); d.remove(); document.removeEventListener('keydown', key, true); };
  const key = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  d.onclick = e => { if (e.target === d) return close(); const q = e.target.closest('[data-md]'); if (q) { md = q.dataset.md; seg(); go(); return; } const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'x') return close(); if (!anyOn(s)) { b.closest('.secwin').querySelector('.secrows').classList.add('ask'); return; } close(); onSave(s, b.dataset.a, md); };
  go();
}

// Врезки на листах: тянуть за картинку, размер — за угол. save(id, [x, y, ширина] в %)
export function bindInsets(root, { save: put, act }) {
  for (const el of root.querySelectorAll('.secin')) {
    const sh = el.closest('.sc-sheet'), id = el.dataset.sid;
    if (el.hasAttribute('data-auto')) auto(el, sh);
    el.addEventListener('tight', () => act(id, 'tight', el));
    let g = null;
    el.onpointerdown = e => { if (e.target.closest('button')) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); const r = sh.getBoundingClientRect(), b = el.getBoundingClientRect(); g = { x: e.clientX, y: e.clientY, r, l: b.left - r.left, t: b.top - r.top, w: b.width, h: b.height, sz: !!e.target.closest('.secin-r') }; };
    el.onpointermove = e => { if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y, pc = (v, n) => +(v / n * 100).toFixed(2);
      if (g.sz) el.style.width = pc(Math.min(g.r.width - g.l, Math.max(g.r.width * 0.12, g.w + dx)), g.r.width) + '%'; else { el.style.left = pc(Math.min(g.r.width - g.w, Math.max(0, g.l + dx)), g.r.width) + '%'; el.style.top = pc(Math.min(g.r.height - g.h, Math.max(0, g.t + dy)), g.r.height) + '%'; } g.m = true; };
    el.onpointerup = el.onpointercancel = () => { if (g && g.m) put(id, [el.style.left, el.style.top, el.style.width].map(parseFloat)); g = null; };
    el.onclick = e => { const b = e.target.closest('[data-si]'); if (b) { e.stopPropagation(); act(id, b.dataset.si); } };
  }
}
// Место врезки: где на листе свободнее — под таблицами или в углу
function auto(el, sh) {
  const S = sh.getBoundingClientRect(); if (!S.width) return;
  const R = [...sh.querySelectorAll('.sc-head, .sc-sub, .sc-tabs tr, .sc-tabs h2, .sc-tabs h3, .sc-tabs h4, .sc-tabs p, .sc-view:not(.secin *), .sc-front > *, .cutcard, .pd-draw, .sc-view svg g, .sc-foot, .secin:not([data-auto])')].filter(x => x !== el && !el.contains(x)).map(x => ({ r: x.getBoundingClientRect(), w: x.matches('.sc-view') ? 0.7 : x.matches('tr') ? 3 : 1 }));
  const r0 = el.querySelector('.sc-view'); let best = null;
  for (const wp of el.classList.contains('expin') ? [38, 34, 30, 26] : [34, 29, 25, 21, 18, 16]) { const hp = (S.width * wp / 100 * (r0 ? r0.offsetHeight / Math.max(1, r0.offsetWidth) : 0.75) + 16) / S.height * 100, S0 = S.width * wp * S.height * hp / 1e4;
  for (let y = 18; y + hp <= 98; y += 2) for (let x = 2; x + wp <= 98.1; x += 4) {
    const a = S.left + S.width * x / 100, b = S.top + S.height * y / 100, c = a + S.width * wp / 100, d = b + S.height * hp / 100; let v = 0;
    for (const { r, w } of R) v += w * Math.max(0, Math.min(c, r.right) - Math.max(a, r.left)) * Math.max(0, Math.min(d, r.bottom) - Math.max(b, r.top));
    v = v / S0 + (34 - wp) * 0.006 - (x + y) * 1e-4; if (!best || v < best.v) best = { v, x, y, wp };
  } }
  if (best && el.classList.contains('expin') && best.v > 0.4) setTimeout(() => el.dispatchEvent(new CustomEvent('tight')));   // свободного места нет — спросим про отдельный лист
  if (best) { el.style.left = best.x + '%'; el.style.top = best.y + '%'; el.style.width = best.wp + '%'; }
}
