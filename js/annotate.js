// Редактор сборочных чертежей: текст, картинки, выноски, и перекраска самого чертежа (линии/номера/текст).
// Пометки и цвета хранятся по модели в localStorage, привязаны к листу по его заголовку, поэтому
// переживают перестройку чертежа и попадают в печать. Ввод — только в режиме редактирования.
// Координаты — в процентах листа (.sc-sheet), чтобы совпадать на экране и в печати (PDF).

import { initSheetDims } from './sheetdims.js';
import { startMeasure } from './annmeas.js';
import { DIM_PRESETS, dimStyle, dimStyleUi } from './dimstyle.js';

const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PALETTE = ['#111111', '#d81e2c', '#1b6ef3', '#0a8a3a', '#e8731a', '#7a3ff2', '#777777', '#ffffff'];

// Уменьшаем картинку перед сохранением (localStorage ~5 МБ): больше 1400 px по большей стороне не держим.
function downscale(file, max = 1400) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error('read'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => rej(new Error('img'));
      img.onload = () => {
        let { width: w, height: h } = img;
        if (Math.max(w, h) > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        let out; try { out = cv.toDataURL('image/jpeg', 0.85); } catch (e) { out = fr.result; }
        res({ src: out, ar: h / w });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// root — контейнер вкладки (#tab-assembly); store — { get(): obj, set(obj) }.
export function initAnnotations(root, store) {
  let data = {};
  try { data = store.get() || {}; } catch { data = {}; }
  if (!data || typeof data !== 'object') data = {};
  const save = () => { try { store.set(data); } catch (e) { /* приватный режим / переполнение */ } };

  let editing = false, color = PALETTE[0], size = 16, sel = null;
  const sheets = [...root.querySelectorAll('.sc-sheet')];
  if (!sheets.length) return;

  const keyOf = (sheet, i) => { if (sheet.dataset.ak) return sheet.dataset.ak; const h = sheet.querySelector('.sc-head h1'); return (sheet.dataset.ak = (h && h.textContent.trim()) || ('лист ' + (i + 1))); };
  // запись листа: { a:[пометки], c:{перекраски} }; старый формат (массив) превращаем в новый
  const rec = key => {
    let r = data[key];
    if (Array.isArray(r)) r = data[key] = { a: r, c: {} };
    if (!r || typeof r !== 'object') r = data[key] = { a: [], c: {} };
    if (!Array.isArray(r.a)) r.a = []; if (!r.c || typeof r.c !== 'object') r.c = {}; if (!r.t || typeof r.t !== 'object') r.t = {}; if (!r.m || typeof r.m !== 'object') r.m = {};
    return r;
  };
  const rectPct = (sheet, clientX, clientY) => {
    const r = sheet.getBoundingClientRect();
    return { x: clamp((clientX - r.left) / r.width * 100, 0, 100), y: clamp((clientY - r.top) / r.height * 100, 0, 100) };
  };
  // лист с наибольшей видимой частью во вьюпорте (чтобы добавлять на тот лист, что сейчас смотрят)
  const firstSheet = () => {
    let best = sheets[0], bestVis = -1, vh = innerHeight;
    for (const s of sheets) { const r = s.getBoundingClientRect(); const vis = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)); if (vis > bestVis) { bestVis = vis; best = s; } }
    return best;
  };
  // стартовая точка новой пометки — по центру видимой части листа
  const addAt = sheet => {
    const r = sheet.getBoundingClientRect(), vh = innerHeight;
    const midY = (Math.max(r.top, 0) + Math.min(r.bottom, vh)) / 2;
    return { x: 42, y: clamp((midY - r.top) / r.height * 100, 8, 88) };
  };

  // ---------- плавающая панель (fixed — не исчезает при прокрутке, работает на всех листах) ----------
  const bar = document.createElement('div');
  bar.className = 'annbar noprint';
  bar.innerHTML = `
    <button type="button" data-a="edit" class="annedit">✎ Редактировать</button>
    <button type="button" data-a="dims0" class="anndim0" title="Вернуть на место все передвинутые размеры" hidden>↺ Размеры на место</button>
    <div class="anntools" hidden>
      <button type="button" data-a="text">＋ Текст</button>
      <button type="button" data-a="img">＋ Картинка</button>
      <button type="button" data-a="lead">＋ Выноска</button>
      <button type="button" data-a="dim" class="annruler" title="Как линейка в 3D: нажмите две точки и отведите линию — число поставится само">＋ Размер</button>
      <button type="button" data-a="dstyle" class="anndsb" aria-expanded="false" title="Концы линии, сама линия и цифры — как в 3D">Вид размеров ▾</button>
      <div class="anndst" hidden><label class="anndall"><input type="checkbox" data-all> Для всех размеров</label><div class="anndsu"></div></div>
      <div class="annpal">${PALETTE.map(c => `<button type="button" class="annc" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>
      <label class="annsz">Размер<input type="range" data-a="size" min="9" max="54" value="${size}"></label>
      <button type="button" data-a="del" class="anndel" disabled>🗑 Удалить</button>
      <button type="button" data-a="undo" title="Вернуть исходные надписи и положение выносок на листе, который сейчас на экране">↺ Исходный текст листа</button>
      <p class="annhint">Выбрав цвет, кликните номер, линию или текст чертежа — перекрасит. Текст/выноску тащите мышкой. «Размер» — как линейка в 3D: две точки, затем место линии; число ставится само, двойной щелчок по нему — исправить. Номера выносок и их точки на деталях можно перетаскивать мышкой. Двойной клик по любой надписи листа — заголовку, ячейке таблицы, номеру выноски или размеру на картинке — правка; пустой номер выноски убирает её.</p>
    </div>
    <input type="file" accept="image/*" class="annfile" hidden>`;
  root.prepend(bar);
  const tools = bar.querySelector('.anntools'), file = bar.querySelector('.annfile'), delBtn = bar.querySelector('.anndel');
  const editBtn = bar.querySelector('.annedit');
  const paintPalette = () => bar.querySelectorAll('.annc').forEach(b => b.classList.toggle('on', b.dataset.c === color));
  paintPalette();

  // панель сужает листы, и страница «уезжает»: держим на месте тот лист, на который смотрят
  const hold = f => {
    const s = firstSheet(), r = s.getBoundingClientRect(), k = (Math.max(r.top, 90) - r.top) / r.height, y = Math.max(r.top, 90); f();
    if (r.bottom < 90 || r.top > innerHeight) return;
    let n = 0, live = true; const off = () => { live = false; }; for (const ev of ['wheel', 'touchmove', 'pointerdown', 'keydown']) addEventListener(ev, off, { once: true, passive: true, capture: true });
    const go = () => { if (!live || !s.isConnected) return; const q = s.getBoundingClientRect(), d = q.top + k * q.height - y; if (Math.abs(d) > 1) { let e = s.parentElement; while (e && !(e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; (e || window).scrollBy({ top: d, behavior: 'instant' }); } if (++n < 10) setTimeout(go, 50); }; go(); requestAnimationFrame(go);
  };
  let ruler = null;
  // Вид размеров: выбранному размеру или сразу всем; для новых запоминается последний. Старые размеры без вида — «Строительный».
  const DST = DIM_PRESETS[2][1], dstBox = bar.querySelector('.anndst'), dstAll = bar.querySelector('[data-all]');
  let dst = DST; try { dst = dimStyle({ ...DST, ...JSON.parse(localStorage.getItem('bqr-annst')) }); } catch { /* по умолчанию */ }
  const selDim = () => sel && sel.a.t === 'dim' ? sel.a : null;
  const dstDraw = () => dimStyleUi(bar.querySelector('.anndsu'), () => (selDim() || {}).st || (selDim() ? DST : dst), o => {
    const d = selDim(), st = dimStyle({ ...((d && d.st) || (d ? DST : dst)), ...o }); dst = st; try { localStorage.setItem('bqr-annst', JSON.stringify(st)); } catch { /* ok */ }
    if (dstAll.checked) { sheets.forEach((s, i) => { const k = keyOf(s, i), l = ((data[k] || {}).a || []).filter(a => a.t === 'dim'); if (!l.length) return; for (const a of l) a.st = st; renderSheet(s, k); }); save(); if (sel) reselect(sel); }
    else if (d) setProp(sel, 'st', st);
  });
  const setEditing = on => { if (on !== editing) hold(() => setEdit(on)); };
  const setEdit = on => {
    if (!on && ruler) ruler.stop();
    editing = on;
    tools.hidden = !on;
    editBtn.classList.toggle('on', on);
    editBtn.textContent = on ? '✓ Готово' : '✎ Редактировать';
    root.classList.toggle('ann-edit', on);
    if (!on) select(null);
  };

  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-a], .annc'); if (!b) return;
    if (b.classList.contains('annc')) {
      color = b.dataset.c; paintPalette();
      if (sel) setProp(sel, 'c', color);          // есть выбранная пометка — красим её
      return;
    }
    const a = b.dataset.a;
    if (a === 'edit') return setEditing(!editing);
    if (a === 'dims0') return dims.reset();
    if (a === 'text') return addText();
    if (a === 'lead') return addLead();
    if (a === 'dim') return addDim();
    if (a === 'dstyle') { dstBox.hidden = !dstBox.hidden; b.setAttribute('aria-expanded', !dstBox.hidden); if (!dstBox.hidden) dstDraw(); return; }
    if (a === 'img') return file.click();
    if (a === 'del') return sel && removeSel();
    if (a === 'undo') { const sh = firstSheet(); if (sh && confirm('Вернуть исходные надписи на этом листе? Ваши пометки останутся.')) { resetTexts(sh, keyOf(sh, sheets.indexOf(sh))); if (store.redraw) store.redraw(); else location.reload(); } return; }
  });
  bar.addEventListener('input', e => {
    if (e.target.dataset.a === 'size') { size = +e.target.value; if (sel && sel.a.t !== 'img') setProp(sel, 'fs', size); }
  });
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0]; file.value = '';
    if (!f) return;
    if (f.size > 12 * 1024 * 1024) { alert('Картинка больше 12 МБ — уменьшите её.'); return; }
    try {
      const { src, ar } = await downscale(f);
      const sheet = firstSheet(), key = keyOf(sheet, sheets.indexOf(sheet)), p = addAt(sheet);
      rec(key).a.push({ id: uid(), t: 'img', x: p.x, y: p.y, w: 26, ar, src });
      save(); renderSheet(sheet, key);
    } catch (e) { alert('Не удалось загрузить картинку.'); }
  });

  function addText() {
    if (!editing) setEditing(true);
    const sheet = firstSheet(), key = keyOf(sheet, sheets.indexOf(sheet)), p = addAt(sheet);
    const a = { id: uid(), t: 'text', x: p.x, y: p.y, s: 'Текст', c: color, fs: size };
    rec(key).a.push(a); save(); renderSheet(sheet, key);
    const el = sheet.querySelector(`[data-id="${a.id}"]`); if (el) { select({ a, el, key, sheet }); editText(el, a); }
  }
  function addLead() {
    if (!editing) setEditing(true);
    const sheet = firstSheet(), key = keyOf(sheet, sheets.indexOf(sheet)), p = addAt(sheet);
    const a = { id: uid(), t: 'lead', x: clamp(p.x + 16, 0, 96), y: clamp(p.y + 10, 0, 96), lx: p.x, ly: p.y, s: 'Пояснение', c: color, fs: size };
    rec(key).a.push(a); save(); renderSheet(sheet, key);
    const o = sheet.querySelector(`[data-id="${a.id}"]`); if (o) { select({ a, el: o, key, sheet }); editText(o.querySelector('.annlab')); }
  }

  function addDim() {
    if (!editing) setEditing(true);
    if (ruler) { ruler.stop(); return; }
    const btn = bar.querySelector('.annruler'); btn.classList.add('on'); select(null);
    ruler = startMeasure({ root, sheets, vec: store.vec, end: () => { ruler = null; btn.classList.remove('on'); }, add: (sheet, d) => {
      const key = keyOf(sheet, sheets.indexOf(sheet)), r = v => +v.toFixed(3);
      const a = { id: uid(), t: 'dim', x: r(d.x), y: r(d.y), x2: r(d.x2), y2: r(d.y2), p: d.p.map(r), s: d.s == null ? '000' : d.s, c: color, fs: size, st: dst };
      rec(key).a.push(a); save(); renderSheet(sheet, key);
      const o = sheet.querySelector(`[data-id="${a.id}"]`); if (o) { select({ a, el: o, key, sheet }); if (d.s == null) editText(o.querySelector('.annlab')); }
    } });
  }
  // выносные линии от точек изделия до размерной
  const extOf = (sheet, a) => { const W = sheet.clientWidth || 1000, H = sheet.clientHeight || 700; return [[a.p[0], a.p[1], a.x, a.y], [a.p[2], a.p[3], a.x2, a.y2]].map(q => { const L = Math.hypot((q[2] - q[0]) * W, (q[3] - q[1]) * H), k = L ? 1 + 6 / L : 1; return [q[0], q[1], q[0] + (q[2] - q[0]) * k, q[1] + (q[3] - q[1]) * k]; }); };
  // Размерная линия: линия, знаки на концах (засечки, стрелки, точки), число вдоль линии
  function dimGeo(sheet, a) {
    const W = sheet.clientWidth || 1000, H = sheet.clientHeight || 700, st = a.st || DST;
    const dx = (a.x2 - a.x) * W, dy = (a.y2 - a.y) * H, L = Math.hypot(dx, dy) || 1;
    let ang = Math.atan2(dy, dx) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180;
    const ux = dx / L, uy = dy / L, at = (x, y, p, q) => [x + (ux * p - uy * q) / W * 100, y + (uy * p + ux * q) / H * 100];   // p — вдоль, q — поперёк, px
    // число — чуть выше линии (по нормали) или прямо в ней
    const nx = uy, ny = -ux, sg = ny > 0 || (ny === 0 && nx > 0) ? -1 : 1, off = st.pos === 'mid' ? 0 : (a.fs || 14) * (st.lbl === 'plain' || st.lbl === 'edge' ? 0.75 : 0.95);
    return { st, at, ang, lx: (a.x + a.x2) / 2 + sg * nx * off / W * 100, ly: (a.y + a.y2) / 2 + sg * ny * off / H * 100 };
  }
  function dimIn(sheet, a) {
    const { st, at } = dimGeo(sheet, a), c = esc(a.c), f = v => v.map(x => +x.toFixed(3));
    const L = (q, w, x = '') => { q = f(q); return `<line x1="${q[0]}" y1="${q[1]}" x2="${q[2]}" y2="${q[3]}" stroke="${c}" stroke-width="${w}" vector-effect="non-scaling-stroke"${x}/>`; };
    const poly = p => `<polygon points="${p.map(q => f(q).join(',')).join(' ')}" fill="${c}"/>`;
    const end = (x, y, s) => st.ends === 'tick' ? L([...at(x, y, -5, -5), ...at(x, y, 5, 5)], 1.3) : st.ends === 'arrow' ? poly([[x, y], at(x, y, 10 * s, 2.6), at(x, y, 10 * s, -2.6)])
      : st.ends === 'dot' ? poly(Array.from({ length: 14 }, (_, i) => at(x, y, 3 * Math.cos(i / 7 * Math.PI), 3 * Math.sin(i / 7 * Math.PI)))) : '';
    return L([a.x, a.y, a.x2, a.y2], st.line === 'bold' ? 2.8 : 1.3, st.line === 'dash' ? ' stroke-dasharray="6 4"' : '') + end(a.x, a.y, 1) + end(a.x2, a.y2, -1) + (a.p ? extOf(sheet, a).map(q => L(q, 0.7)).join('') : '');
  }
  const dimSvg = (sheet, a) => `<g data-dg="${a.id}">${dimIn(sheet, a)}</g>`;
  // светлый цвет — тёмные цифры на заливке
  const inkOn = c => { const n = parseInt(String(c).slice(1), 16); return 0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255) > 160 ? '#111' : '#fff'; };
  function dimUpdate(sheet, a, objEl) {
    const layer = sheet.querySelector('.annl'); if (!layer) return;
    const g = dimGeo(sheet, a), box = layer.querySelector(`[data-dg="${a.id}"]`); if (box) box.innerHTML = dimIn(sheet, a);
    if (objEl) {
      const lab = objEl.querySelector('.annlab'); if (lab) { lab.style.left = g.lx + '%'; lab.style.top = g.ly + '%'; lab.style.transform = `translate(-50%, -50%) rotate(${g.ang}deg)`; }
      const [e1, e2] = objEl.querySelectorAll('.anntip');
      if (e1) { e1.style.left = a.x + '%'; e1.style.top = a.y + '%'; } if (e2) { e2.style.left = a.x2 + '%'; e2.style.top = a.y2 + '%'; }
    }
  }

  // ---------- отрисовка листа ----------
  function renderSheet(sheet, key) {
    let layer = sheet.querySelector('.annl');
    if (!layer) { layer = document.createElement('div'); layer.className = 'annl'; sheet.appendChild(layer); }
    const list = rec(key).a;
    const leads = list.filter(a => a.t === 'lead');
    const svg = leads.map(a => `<line data-ln="${a.id}" x1="${a.lx}" y1="${a.ly}" x2="${a.x}" y2="${a.y}" stroke="${esc(a.c)}" stroke-width="0.24"/>` +
      `<circle data-cr="${a.id}" cx="${a.x}" cy="${a.y}" r="0.55" fill="${esc(a.c)}"/>`).join('');
    const dsvg = list.filter(a => a.t === 'dim').map(a => dimSvg(sheet, a)).join('');
    let html = `<svg class="annlead" viewBox="0 0 100 100" preserveAspectRatio="none">${svg}${dsvg}</svg>`;
    for (const a of list) {
      if (a.t === 'text') {
        html += `<div class="annobj anntext" data-id="${a.id}" style="left:${a.x}%;top:${a.y}%;color:${esc(a.c)};font-size:${a.fs}px">${esc(a.s)}</div>`;
      } else if (a.t === 'img') {
        html += `<div class="annobj annimg" data-id="${a.id}" style="left:${a.x}%;top:${a.y}%;width:${a.w}%"><img src="${esc(a.src)}" alt=""><span class="annres" data-res="1"></span></div>`;
      } else if (a.t === 'dim') {
        const g = dimGeo(sheet, a);
        html += `<div class="annobj annlead-o anndim" data-id="${a.id}">` +
          `<div class="annlab dl-${g.st.lbl}${g.st.pos === 'mid' ? ' dl-mid' : ''}" style="--dc:${esc(a.c)};left:${g.lx}%;top:${g.ly}%;transform:translate(-50%, -50%) rotate(${g.ang}deg);color:${g.st.lbl === 'fill' ? inkOn(a.c) : esc(a.c)};font-size:${a.fs}px">${esc(a.s)}</div>` +
          (a.p ? '' : `<span class="anntip" data-tip="1" style="left:${a.x}%;top:${a.y}%;border-color:${esc(a.c)}"></span>` +
          `<span class="anntip" data-tip="2" style="left:${a.x2}%;top:${a.y2}%;border-color:${esc(a.c)}"></span>`) + '</div>';
      } else if (a.t === 'lead') {
        html += `<div class="annobj annlead-o" data-id="${a.id}">` +
          `<div class="annlab" style="left:${a.lx}%;top:${a.ly}%;color:${esc(a.c)};font-size:${a.fs}px">${esc(a.s)}</div>` +
          `<span class="anntip" data-tip="1" style="left:${a.x}%;top:${a.y}%;border-color:${esc(a.c)}"></span></div>`;
      }
    }
    layer.innerHTML = html;
    applyColors(sheet, key);
  }

  // ---------- перекраска самого чертежа (23 линии/номера, 24 текст) ----------
  // Пары выноски: в callouts() <line> и <g> с номером идут в одном порядке, поэтому line[i] ↔ group[i].
  const calloutEls = sheet => {
    // все картинки листа с выносками подряд (на листе их может быть несколько)
    const S = [...sheet.querySelectorAll('svg.co')], all = q => S.flatMap(v => [...v.querySelectorAll(q)]);
    const lines = all('line');
    // точка выноски — кружок сразу после её линии (отдельные точки крепежа без выносок не считаем)
    const dots = lines.map(l => { const n = l.nextElementSibling; return n && n.tagName.toLowerCase() === 'circle' ? n : null; });
    return { lines, groups: all('g'), dots };
  };
  // ячейки бланков стекла и зеркал правятся сами по себе (сохраняются в модели) — пометки их не трогают
  const textEls = sheet => [...sheet.querySelectorAll('.sc-head h1, .sc-meta, .sc-sub, .sct td, .sct th, .sc-foot')].filter(e => !e.closest('.bt tbody'));
  function applyColors(sheet, key) {
    const c = rec(key).c; if (!c) return;
    const { lines, groups } = calloutEls(sheet);
    const n = Math.max(lines.length, groups.length);
    for (let i = 0; i < n; i++) {
      const col = c['C' + i]; if (!col) continue;
      if (lines[i]) lines[i].style.stroke = col;
      const g = groups[i]; if (g) { g.querySelectorAll('text').forEach(t => { t.style.fill = col; }); g.querySelectorAll('circle:not(.nb), rect, path').forEach(x => { x.style.stroke = col; }); }
    }
    const txt = textEls(sheet);
    for (let i = 0; i < txt.length; i++) { const col = c['T' + i]; if (col) txt[i].style.color = col; }
  }
  // Правка любого текста листа (п. «весь лист редактируемый»): заголовок, шапка, таблицы, подписи,
  // номера выносок и размеры на картинках. Хранится по листу: r.t = { 'E<i>': текст, 'S<i>': текст SVG }.
  // Пустой текст у номера выноски — выноска убирается.
  const editEls = sheet => [...textEls(sheet), ...sheet.querySelectorAll('.sc-tabs h3, .sc-tabs p, .cut-n, .sc-rnote')];
  // .x2 — вторые надписи выносок с полкой (номер в кругу, размер): в конце счёта, чтобы прежние правки не сдвинулись
  const svgTexts = sheet => { const l = [...sheet.querySelectorAll('svg text')], x = t => t.classList.contains('x2'); return [...l.filter(t => !x(t)), ...l.filter(x)]; };
  function applyTexts(sheet, key) {
    const t = rec(key).t; if (!t || !Object.keys(t).length) return;
    const he = editEls(sheet), st = svgTexts(sheet);
    for (const [k, v] of Object.entries(t)) {
      const i = +k.slice(1);
      if (k[0] === 'E' && he[i]) { he[i].innerText = v; he[i].classList.add('annchg'); }
      if (k[0] === 'S' && st[i]) {
        const el = st[i], g = el.closest('svg.co g');
        if (!String(v).trim() && g && !el.classList.contains('x2')) { g.style.display = 'none'; const L = calloutEls(sheet), j = L.groups.indexOf(g); if (L.lines[j]) L.lines[j].style.display = 'none'; continue; }
        el.textContent = v;
      }
    }
  }
  function editSheetText(sheet, el, key) {
    const he = editEls(sheet), i = he.indexOf(el);
    if (i >= 0) {
      el.setAttribute('contenteditable', 'plaintext-only'); el.classList.add('annedit-on'); el.focus();
      const rng = document.createRange(); rng.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(rng);
      const put = () => { rec(key).t['E' + i] = el.innerText.replace(/\n+$/, ''); el.classList.add('annchg'); save(); };
      const done = () => {
        el.removeAttribute('contenteditable'); el.classList.remove('annedit-on'); put();
        el.removeEventListener('blur', done); el.removeEventListener('keydown', kd); el.removeEventListener('input', put);
      };
      el.addEventListener('input', put);
      const kd = ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); el.blur(); } if (ev.key === 'Escape') el.blur(); };
      el.addEventListener('blur', done); el.addEventListener('keydown', kd);
      return true;
    }
    const st = svgTexts(sheet), j = st.indexOf(el);
    if (j < 0) return false;
    const co = !!el.closest('svg.co'), sub = el.classList.contains('x2');
    const v = prompt(sub ? 'Надпись выноски (пусто — убрать надпись)' : co ? 'Номер выноски (пусто — убрать выноску)' : 'Текст на чертеже', el.textContent);
    if (v == null) return true;
    rec(key).t['S' + j] = v.trim(); save();
    if (!v.trim() && !co && !sub) rec(key).t['S' + j] = el.textContent;     // подпись размера пустой не оставляем
    sheet.querySelectorAll('.annchg').forEach(x => x.classList.remove('annchg'));
    applyTexts(sheet, key); save();
    return true;
  }
  // Перемещение номера выноски: r.m = { 'C<i>': [dx, dy] } в единицах SVG картинки; линия тянется за номером
  // Номер (C<i>) и точка на детали (D<i>) двигаются отдельно; линия пересчитывается от края кружка до точки
  // Номер, который тащат рукой, останавливается у рамки вида
  function inFrame(g, [dx, dy]) {
    if (!dx && !dy) return [0, 0];
    const vb = g.ownerSVGElement.viewBox.baseVal; let b; try { b = g.getBBox(); } catch { return [dx, dy]; }
    if (!vb || !vb.width || !b.width) return [dx, dy];
    const c = (d, a, w, A, W) => { const lo = A + 0.3 - a, hi = A + W - 0.3 - a - w; return lo > hi ? d : +Math.min(hi, Math.max(lo, d)).toFixed(2); };
    return [c(dx, b.x, b.width, vb.x, vb.width), c(dy, b.y, b.height, vb.y, vb.height)];
  }
  function moveCallout(sheet, i, key) {
    const { lines, groups, dots } = calloutEls(sheet), g = groups[i], ln = lines[i], dt = dots[i]; if (!g) return;
    const m = rec(key).m, [cx, cy] = inFrame(g, m['C' + i] || [0, 0]); const [px, py] = m['D' + i] || [0, 0];
    g.setAttribute('transform', `translate(${cx} ${cy})`);
    if (!ln) return;
    if (ln.dataset.x2 == null) { ln.dataset.x2 = ln.getAttribute('x2'); ln.dataset.y2 = ln.getAttribute('y2'); }
    const vb = m['D' + i] && ln.ownerSVGElement.viewBox.baseVal; let x2 = +ln.dataset.x2 + px, y2 = +ln.dataset.y2 + py;
    if (vb && vb.width) { x2 = Math.min(vb.x + vb.width - 0.5, Math.max(vb.x + 0.5, x2)); y2 = Math.min(vb.y + vb.height - 0.5, Math.max(vb.y + 0.5, y2)); }
    ln.setAttribute('x2', x2.toFixed(2)); ln.setAttribute('y2', y2.toFixed(2));
    if (dt) { dt.setAttribute('cx', x2.toFixed(2)); dt.setAttribute('cy', y2.toFixed(2)); }
    if (g.dataset.sh) {                                        // выноска с полкой: линия — от ближнего конца полки
      const [a, b, y] = g.dataset.sh.split(' ').map(Number);
      ln.setAttribute('x1', ((x2 < (a + b) / 2 + cx ? a : b) + cx).toFixed(2)); ln.setAttribute('y1', (y + cy).toFixed(2)); return;
    }
    const c = g.querySelector('circle'); if (!c) return;
    const bx = +c.getAttribute('cx') + cx, by = +c.getAttribute('cy') + cy, rr = +c.getAttribute('r') || 0, L = Math.hypot(x2 - bx, y2 - by) || 1;
    ln.setAttribute('x1', (bx + (x2 - bx) / L * rr).toFixed(2)); ln.setAttribute('y1', (by + (y2 - by) / L * rr).toFixed(2));
  }
  function applyMoves(sheet, key) {
    // точки крепежа без выносок не мешают хватать точки выносок под ними
    const own = new Set(calloutEls(sheet).dots);
    sheet.querySelectorAll('svg.co circle.dot, svg.co circle.fdot').forEach(c => { if (!own.has(c)) c.style.pointerEvents = 'none'; });
    const m = rec(key).m; if (!m) return;
    const done = new Set(); for (const k of Object.keys(m)) { if (!/^[CD]/.test(k)) continue; const i = +k.slice(1); if (!done.has(i)) { done.add(i); moveCallout(sheet, i, key); } }
    const mv = movables(sheet);
    for (const D of dims.list()) {                             // раньше размеры хранились по порядковому номеру
      if (D.sheet !== sheet) continue; const g = 'G' + mv.indexOf(D.g); if (!m[g]) continue; if (!m[D.mk]) m[D.mk] = m[g]; delete m[g];
    }
    for (const k of Object.keys(m)) { if (!/^G/.test(k)) continue; const el = mv[+k.slice(1)]; if (el) shiftEl(el, m[k]); }
  }
  // п.17 размеры на листе тоже двигаются: группа размера (g.dmg) или отдельная надпись в SVG (кроме выносок)
  const movables = sheet => [...sheet.querySelectorAll('svg:not(.co) g.dmg, svg:not(.co) text')].filter(el => el.tagName.toLowerCase() === 'g' || !el.closest('g.dmg'));
  function shiftEl(el, [dx, dy]) {
    if (el.dataset.tf0 == null) el.dataset.tf0 = el.getAttribute('transform') || '';
    el.setAttribute('transform', `translate(${dx} ${dy}) ${el.dataset.tf0}`.trim());
  }
  // Вернуть исходный текст листа (и положение выносок)
  function resetTexts(sheet, key) { rec(key).t = {}; rec(key).m = {}; save(); }
  function recolorCallout(sheet, el, key) {
    const { lines, groups } = calloutEls(sheet);
    let i = groups.indexOf(el.closest('g')); if (i < 0) i = lines.indexOf(el);
    if (i < 0) return;
    rec(key).c['C' + i] = color; save(); applyColors(sheet, key);
  }
  function recolorText(sheet, el, key) {
    const i = textEls(sheet).indexOf(el); if (i < 0) return;
    rec(key).c['T' + i] = color; save(); applyColors(sheet, key);
  }

  const bar0 = bar.querySelector('.anndim0');
  const dims = initSheetDims(root, sheets, { rec, keyOf, save, editing: () => editing, onChange: () => { bar0.hidden = !dims.count(); } });
  const renderAll = () => { sheets.forEach((s, i) => { const k = keyOf(s, i); renderSheet(s, k); try { applyTexts(s, k); applyMoves(s, k); } catch (e) { console.warn('ann texts', e); } }); dims.apply(); bar0.hidden = !dims.count(); };

  // ---------- выбор / свойства пометок ----------
  const markEl = s => s && s.el && (s.a.t === 'lead' || s.a.t === 'dim' ? (s.el.querySelector('.annlab') || s.el) : s.el);
  function select(s) {
    if (sel) { const m = markEl(sel); if (m) m.classList.remove('annsel'); }
    sel = s;
    delBtn.disabled = !s; if (!dstBox.hidden && s && s.a.t === 'dim') dstDraw();
    if (s && s.el) {
      const m = markEl(s); if (m) m.classList.add('annsel');
      color = s.a.c || color; paintPalette();
      if (s.a.fs) { size = s.a.fs; const sz = bar.querySelector('[data-a="size"]'); if (sz) sz.value = size; }
    }
  }
  function setProp(s, k, v) { s.a[k] = v; save(); renderSheet(s.sheet, s.key); reselect(s); }
  function reselect(s) { const el = s.sheet.querySelector(`[data-id="${s.a.id}"]`); if (!el) return; sel = { ...s, el }; const m = markEl(sel); if (m) m.classList.add('annsel'); }
  function removeSel() {
    if (!sel) return;
    const r = rec(sel.key), i = r.a.findIndex(x => x.id === sel.a.id);
    if (i >= 0) r.a.splice(i, 1);
    if (!r.a.length && !Object.keys(r.c).length && !Object.keys(r.t || {}).length) delete data[sel.key];
    save(); const sheet = sel.sheet, key = sel.key; select(null); renderSheet(sheet, key);
  }

  // ---------- правка текста ----------
  function editText(target) {
    if (!target) return;
    const a = sel && sel.a;
    target.setAttribute('contenteditable', 'plaintext-only');
    target.classList.add('annedit-on');
    target.focus();
    const rng = document.createRange(); rng.selectNodeContents(target); const s = getSelection(); s.removeAllRanges(); s.addRange(rng);
    const done = () => {
      target.removeAttribute('contenteditable'); target.classList.remove('annedit-on');
      if (a) a.s = target.textContent.trim() || (a.t === 'lead' ? 'Пояснение' : a.t === 'dim' ? '000' : 'Текст');
      save(); target.removeEventListener('blur', done); target.removeEventListener('keydown', kd); target.removeEventListener('input', inp);
    };
    const inp = () => { if (a && target.textContent.trim()) { a.s = target.textContent.trim(); save(); } };   // blur бывает не всегда
    const kd = ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); target.blur(); } if (ev.key === 'Escape') target.blur(); };
    target.addEventListener('blur', done); target.addEventListener('keydown', kd); target.addEventListener('input', inp);
  }

  // ---------- перетаскивание пометок ----------
  root.addEventListener('pointerdown', e => {
    if (!editing) return;
    const tip = e.target.closest('.anntip'), res = e.target.closest('.annres'), obj = e.target.closest('.annobj');
    const cg = !obj && !tip && !res && (e.target.closest('svg.co g') || e.target.closest('svg.co circle.dot, svg.co circle.fdot'));
    if (cg) {                                                   // тащим номер выноски (C) или её точку на детали (D)
      const sheet = cg.closest('.sc-sheet'), key = keyOf(sheet, sheets.indexOf(sheet)), svg = cg.ownerSVGElement;
      const E = calloutEls(sheet), isDot = cg.tagName.toLowerCase() === 'circle';
      const i = isDot ? E.dots.indexOf(cg) : E.groups.indexOf(cg); if (i < 0) return;
      const mk = (isDot ? 'D' : 'C') + i;
      e.preventDefault();
      const M = svg.getScreenCTM(); if (!M) return;
      const inv = M.inverse(), pt = (x, y) => { const q = new DOMPoint(x, y).matrixTransform(inv); return [q.x, q.y]; };
      const p0 = pt(e.clientX, e.clientY), o = (rec(key).m[mk] || [0, 0]).slice();
      let moved = false;
      const move = ev => {
        const p = pt(ev.clientX, ev.clientY), dx = o[0] + p[0] - p0[0], dy = o[1] + p[1] - p0[1];
        if (Math.abs(p[0] - p0[0]) + Math.abs(p[1] - p0[1]) > 0.3) moved = true;
        if (moved) { rec(key).m[mk] = [+dx.toFixed(2), +dy.toFixed(2)]; moveCallout(sheet, i, key); }
      };
      const up = () => {
        document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
        if (moved) { save(); skipClick = true; setTimeout(() => { skipClick = false; }, 0); }
      };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
      return;
    }
    const mvEl = !obj && !tip && !res && (e.target.closest('svg:not(.co) g.dmg') || e.target.closest('svg:not(.co) text'));
    if (mvEl && mvEl.ownerSVGElement && !dims.has(mvEl)) {                        // тащим размер (или надпись) чертежа
      const sheet = mvEl.closest('.sc-sheet'); if (!sheet) return;
      const key = keyOf(sheet, sheets.indexOf(sheet)), svg = mvEl.ownerSVGElement, j = movables(sheet).indexOf(mvEl); if (j < 0) return;
      const M = svg.getScreenCTM(); if (!M) return;
      const inv = M.inverse(), pt = (x, y) => { const q = new DOMPoint(x, y).matrixTransform(inv); return [q.x, q.y]; };
      const p0 = pt(e.clientX, e.clientY), o = (rec(key).m['G' + j] || [0, 0]).slice(), tol = 3 / (M.a || 1);
      let moved = false;
      const move = ev => {
        const p = pt(ev.clientX, ev.clientY);
        if (Math.abs(p[0] - p0[0]) + Math.abs(p[1] - p0[1]) > tol) moved = true;
        if (moved) { const v = [+(o[0] + p[0] - p0[0]).toFixed(2), +(o[1] + p[1] - p0[1]).toFixed(2)]; rec(key).m['G' + j] = v; shiftEl(mvEl, v); }
      };
      const up = () => {
        document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
        if (moved) { save(); skipClick = true; setTimeout(() => { skipClick = false; }, 0); }
      };
      document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
      return;
    }
    if (!obj && !tip && !res) return;                       // не пометка — обрабатывает click (перекраска/сброс)
    const sheet = e.target.closest('.sc-sheet'); if (!sheet) return;
    const key = keyOf(sheet, sheets.indexOf(sheet));
    const host = obj || tip.closest('.annobj') || res.closest('.annobj');
    const a = rec(key).a.find(x => x.id === host.dataset.id); if (!a) return;
    if (e.target.getAttribute && e.target.getAttribute('contenteditable')) return;   // идёт правка текста
    e.preventDefault();
    const start = rectPct(sheet, e.clientX, e.clientY);
    const mode = tip ? (tip.dataset.tip === '2' ? 'tip2' : 'tip') : res ? 'res' : (a.t === 'lead' ? 'lab' : 'move');
    const o = { x: a.x, y: a.y, lx: a.lx, ly: a.ly, w: a.w, x2: a.x2, y2: a.y2 };
    const objEl = host;
    select({ a, el: objEl, key, sheet });
    const layer = sheet.querySelector('.annl');
    const lab = a.t === 'lead' ? objEl.querySelector('.annlab') : null;
    const tipEl = a.t === 'lead' ? objEl.querySelector('.anntip') : null;
    const ln = layer && layer.querySelector(`[data-ln="${a.id}"]`), cr = layer && layer.querySelector(`[data-cr="${a.id}"]`);
    let moved = false;
    const move = ev => {
      const p = rectPct(sheet, ev.clientX, ev.clientY), dx = p.x - start.x, dy = p.y - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 0.3) moved = true;
      if (a.t === 'dim') {
        // концы тянутся по одному; за число — вся линия. Shift — строго по горизонтали/вертикали
        if (a.p) {                                           // размер по точкам: линия ходит только поперёк себя, выносные тянутся за ней
          const W = sheet.clientWidth, H = sheet.clientHeight, ux = (o.x2 - o.x) * W, uy = (o.y2 - o.y) * H, L = Math.hypot(ux, uy) || 1, s = (-dx * W * uy + dy * H * ux) / L, mx = -uy / L * s / W, my = ux / L * s / H;
          a.x = o.x + mx; a.y = o.y + my; a.x2 = o.x2 + mx; a.y2 = o.y2 + my;
        } else if (mode === 'tip' || mode === 'move') { a.x = clamp(o.x + dx, 0, 100); a.y = clamp(o.y + dy, 0, 100); }
        if (!a.p && (mode === 'tip2' || mode === 'move')) { a.x2 = clamp(o.x2 + dx, 0, 100); a.y2 = clamp(o.y2 + dy, 0, 100); }
        if (ev.shiftKey && mode !== 'move') {
          const W = sheet.clientWidth, H = sheet.clientHeight;
          if (Math.abs(a.x2 - a.x) * W >= Math.abs(a.y2 - a.y) * H) { if (mode === 'tip') a.y = a.y2; else a.y2 = a.y; }
          else { if (mode === 'tip') a.x = a.x2; else a.x2 = a.x; }
        }
        dimUpdate(sheet, a, objEl);
      } else if (mode === 'tip') {
        a.x = clamp(o.x + dx, 0, 100); a.y = clamp(o.y + dy, 0, 100);
        if (tipEl) { tipEl.style.left = a.x + '%'; tipEl.style.top = a.y + '%'; }
        if (ln) { ln.setAttribute('x2', a.x); ln.setAttribute('y2', a.y); } if (cr) { cr.setAttribute('cx', a.x); cr.setAttribute('cy', a.y); }
      } else if (mode === 'res') {
        a.w = clamp(o.w + dx, 4, 100); objEl.style.width = a.w + '%';
      } else if (mode === 'lab') {
        a.lx = clamp(o.lx + dx, 0, 100); a.ly = clamp(o.ly + dy, 0, 100);
        if (lab) { lab.style.left = a.lx + '%'; lab.style.top = a.ly + '%'; }
        if (ln) { ln.setAttribute('x1', a.lx); ln.setAttribute('y1', a.ly); }
      } else {
        a.x = clamp(o.x + dx, 0, 100); a.y = clamp(o.y + dy, 0, 100);
        objEl.style.left = a.x + '%'; objEl.style.top = a.y + '%';
      }
    };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); if (moved) save(); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
  });

  // клик по чертежу: перекраска его линий/номеров/текста, либо сброс выбора
  let skipClick = false;
  root.addEventListener('click', e => {
    if (!editing || skipClick) return;
    if (e.target.closest('.annbar') || e.target.closest('.annl')) return;
    const sheet = e.target.closest('.sc-sheet'); if (!sheet) { select(null); return; }
    const key = keyOf(sheet, sheets.indexOf(sheet));
    const co = e.target.closest('.sc-view svg.co g, .sc-view svg.co line');
    if (co) return recolorCallout(sheet, co, key);
    const tx = e.target.closest('.sc-head h1, .sc-meta, .sc-sub, .sct td, .sct th, .sc-foot');
    if (tx) return recolorText(sheet, tx, key);
    select(null);
  });

  // двойной клик — правка текста пометки
  root.addEventListener('dblclick', e => {
    if (!editing) return;
    const obj = e.target.closest('.annobj');
    if (!obj) {
      const sh = e.target.closest('.sc-sheet'); if (!sh) return;
      const k = keyOf(sh, sheets.indexOf(sh));
      const t = e.target.closest('svg text') || e.target.closest('.sc-head h1, .sc-meta, .sc-sub, .sct td, .sct th, .sc-foot, .sc-tabs h3, .sc-tabs p, .cut-n, .sc-rnote');
      if (t) { e.preventDefault(); editSheetText(sh, t, k); }
      return;
    }
    const sheet = e.target.closest('.sc-sheet'), key = keyOf(sheet, sheets.indexOf(sheet));
    const a = rec(key).a.find(x => x.id === obj.dataset.id);
    if (a && (a.t === 'text' || a.t === 'lead' || a.t === 'dim')) { select({ a, el: obj, key, sheet }); editText(a.t === 'lead' || a.t === 'dim' ? obj.querySelector('.annlab') : obj); }
  });

  renderAll();
  if (store.editing) setEdit(true);
  return { editing: () => editing };
}
