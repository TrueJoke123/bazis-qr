// Редактор пометок поверх сборочных чертежей: текст, картинки, выноски, цвета линий и текста.
// Пометки хранятся по модели в localStorage и привязаны к листу по его заголовку, поэтому
// переживают перестройку чертежа и попадают в печать. Весь ввод — только в режиме редактирования.
// Координаты — в процентах листа (.sc-sheet), чтобы совпадать и на экране, и при печати в PDF.

const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PALETTE = ['#111111', '#d81e2c', '#1b6ef3', '#0a8a3a', '#e8731a', '#7a3ff2', '#777777', '#ffffff'];

// Уменьшаем картинку перед сохранением (localStorage ~5 МБ): дольше 1400 px по большей стороне не держим.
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

  const keyOf = (sheet, i) => { const h = sheet.querySelector('.sc-head h1'); return (h && h.textContent.trim()) || ('лист ' + (i + 1)); };
  const listOf = key => (data[key] || (data[key] = []));
  const rectPct = (sheet, clientX, clientY) => {
    const r = sheet.getBoundingClientRect();
    return { x: clamp((clientX - r.left) / r.width * 100, 0, 100), y: clamp((clientY - r.top) / r.height * 100, 0, 100), w: r.width, h: r.height };
  };

  // ---------- панель инструментов ----------
  const bar = document.createElement('div');
  bar.className = 'annbar noprint';
  bar.innerHTML = `
    <button type="button" data-a="edit" class="annedit">✎ Редактировать чертёж</button>
    <div class="anntools" hidden>
      <button type="button" data-a="text">+ Текст</button>
      <button type="button" data-a="img">+ Картинка</button>
      <button type="button" data-a="lead">+ Выноска</button>
      <span class="annpal">${PALETTE.map(c => `<button type="button" class="annc" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</span>
      <label class="annsz">Размер <input type="range" data-a="size" min="9" max="54" value="${size}"></label>
      <button type="button" data-a="del" class="anndel" disabled>🗑 Удалить</button>
      <span class="annhint">Тащите за пометку · двойной клик — правка текста</span>
    </div>
    <input type="file" accept="image/*" class="annfile" hidden>`;
  const dh = root.querySelector('.dochead');
  if (dh && dh.parentNode) dh.insertAdjacentElement('afterend', bar); else root.prepend(bar);
  const tools = bar.querySelector('.anntools'), file = bar.querySelector('.annfile'), delBtn = bar.querySelector('.anndel');
  const paintPalette = () => bar.querySelectorAll('.annc').forEach(b => b.classList.toggle('on', b.dataset.c === color));
  paintPalette();

  const setEditing = on => {
    editing = on;
    tools.hidden = !on;
    bar.querySelector('.annedit').classList.toggle('on', on);
    bar.querySelector('.annedit').textContent = on ? '✓ Готово' : '✎ Редактировать чертёж';
    root.classList.toggle('ann-edit', on);
    if (!on) { select(null); }
  };

  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-a], .annc'); if (!b) return;
    if (b.classList.contains('annc')) { color = b.dataset.c; paintPalette(); if (sel) { setProp(sel, 'c', color); } return; }
    const a = b.dataset.a;
    if (a === 'edit') return setEditing(!editing);
    if (a === 'text') return addText();
    if (a === 'lead') return addLead();
    if (a === 'img') return file.click();
    if (a === 'del') return sel && removeSel();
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
      const sheet = firstSheet();
      const key = keyOf(sheet, sheets.indexOf(sheet));
      listOf(key).push({ id: uid(), t: 'img', x: 40, y: 38, w: 26, ar, src });
      save(); renderSheet(sheet, key);
    } catch (e) { alert('Не удалось загрузить картинку.'); }
  });

  const firstSheet = () => {
    // лист, который сейчас видно (центр вьюпорта), иначе первый
    for (const s of sheets) { const r = s.getBoundingClientRect(); if (r.top < innerHeight * 0.6 && r.bottom > innerHeight * 0.2) return s; }
    return sheets[0];
  };
  function addText() {
    if (!editing) setEditing(true);
    const sheet = firstSheet(), key = keyOf(sheet, sheets.indexOf(sheet));
    const a = { id: uid(), t: 'text', x: 38, y: 40, s: 'Текст', c: color, fs: size };
    listOf(key).push(a); save(); renderSheet(sheet, key);
    const el = sheet.querySelector(`[data-id="${a.id}"]`); if (el) { select({ a, el, key, sheet }); editText(el, a, key); }
  }
  function addLead() {
    if (!editing) setEditing(true);
    const sheet = firstSheet(), key = keyOf(sheet, sheets.indexOf(sheet));
    const a = { id: uid(), t: 'lead', x: 55, y: 55, lx: 30, ly: 35, s: 'Пояснение', c: color, fs: size };
    listOf(key).push(a); save(); renderSheet(sheet, key);
    const lab = sheet.querySelector(`[data-id="${a.id}"] .annlab`); if (lab) select({ a, el: lab.closest('.annobj'), key, sheet });
  }

  // ---------- отрисовка листа ----------
  function renderSheet(sheet, key) {
    let layer = sheet.querySelector('.annl');
    if (!layer) { layer = document.createElement('div'); layer.className = 'annl'; sheet.appendChild(layer); }
    const list = data[key] || [];
    const leads = list.filter(a => a.t === 'lead');
    const svg = leads.map(a => `<line data-ln="${a.id}" x1="${a.lx}" y1="${a.ly}" x2="${a.x}" y2="${a.y}" stroke="${esc(a.c)}" stroke-width="0.22"/>` +
      `<circle data-cr="${a.id}" cx="${a.x}" cy="${a.y}" r="0.5" fill="${esc(a.c)}"/>`).join('');
    let html = `<svg class="annlead" viewBox="0 0 100 100" preserveAspectRatio="none">${svg}</svg>`;
    for (const a of list) {
      if (a.t === 'text') {
        html += `<div class="annobj anntext" data-id="${a.id}" style="left:${a.x}%;top:${a.y}%;color:${esc(a.c)};font-size:${a.fs}px">${esc(a.s)}</div>`;
      } else if (a.t === 'img') {
        html += `<div class="annobj annimg" data-id="${a.id}" style="left:${a.x}%;top:${a.y}%;width:${a.w}%"><img src="${esc(a.src)}" alt=""><span class="annres" data-res="1"></span></div>`;
      } else if (a.t === 'lead') {
        html += `<div class="annobj annlead-o" data-id="${a.id}">` +
          `<div class="annlab" style="left:${a.lx}%;top:${a.ly}%;color:${esc(a.c)};font-size:${a.fs}px">${esc(a.s)}</div>` +
          `<span class="anntip" data-tip="1" style="left:${a.x}%;top:${a.y}%;border-color:${esc(a.c)}"></span></div>`;
      }
    }
    layer.innerHTML = html;
  }
  const renderAll = () => sheets.forEach((s, i) => renderSheet(s, keyOf(s, i)));

  // ---------- выбор / свойства ----------
  const markEl = s => s && s.el && (s.a.t === 'lead' ? (s.el.querySelector('.annlab') || s.el) : s.el);
  function select(s) {
    if (sel) { const m = markEl(sel); if (m) m.classList.remove('annsel'); }
    sel = s;
    delBtn.disabled = !s;
    if (s && s.el) {
      const m = markEl(s); if (m) m.classList.add('annsel');
      color = s.a.c || color; paintPalette();
      if (s.a.fs) { size = s.a.fs; const sz = bar.querySelector('[data-a="size"]'); if (sz) sz.value = size; }
    }
  }
  function setProp(s, k, v) { s.a[k] = v; save(); renderSheet(s.sheet, s.key); reselect(s); }
  function reselect(s) {
    const el = s.sheet.querySelector(`[data-id="${s.a.id}"]`); if (!el) return;
    sel = { ...s, el }; const m = markEl(sel); if (m) m.classList.add('annsel');
  }
  function removeSel() {
    if (!sel) return;
    const list = data[sel.key] || []; const i = list.findIndex(x => x.id === sel.a.id);
    if (i >= 0) list.splice(i, 1); if (!list.length) delete data[sel.key];
    save(); const sheet = sel.sheet, key = sel.key; select(null); renderSheet(sheet, key);
  }

  // ---------- правка текста ----------
  function editText(objEl, a, key) {
    const target = objEl.classList.contains('annlab') ? objEl : (objEl.querySelector('.annlab') || objEl);
    target.setAttribute('contenteditable', 'plaintext-only');
    target.focus();
    const rng = document.createRange(); rng.selectNodeContents(target); const seln = getSelection(); seln.removeAllRanges(); seln.addRange(rng);
    const done = () => {
      target.removeAttribute('contenteditable');
      a.s = target.textContent.trim() || (a.t === 'lead' ? 'Пояснение' : 'Текст');
      save(); target.removeEventListener('blur', done); target.removeEventListener('keydown', key2);
    };
    const key2 = ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); target.blur(); } if (ev.key === 'Escape') target.blur(); };
    target.addEventListener('blur', done); target.addEventListener('keydown', key2);
  }

  // ---------- перетаскивание ----------
  root.addEventListener('pointerdown', e => {
    if (!editing) return;
    const tip = e.target.closest('.anntip'), res = e.target.closest('.annres');
    const obj = e.target.closest('.annobj'); if (!obj && !tip && !res) { if (!e.target.closest('.annbar')) select(null); return; }
    const sheet = e.target.closest('.sc-sheet'); if (!sheet) return;
    const key = keyOf(sheet, sheets.indexOf(sheet));
    const a = (data[key] || []).find(x => x.id === (obj || tip.closest('.annobj') || res.closest('.annobj')).dataset.id);
    if (!a) return;
    if (e.target.getAttribute && e.target.getAttribute('contenteditable')) return;  // идёт правка текста
    e.preventDefault();
    const start = rectPct(sheet, e.clientX, e.clientY);
    const mode = tip ? 'tip' : res ? 'res' : (a.t === 'lead' ? 'lab' : 'move');
    const o = { x: a.x, y: a.y, lx: a.lx, ly: a.ly, w: a.w };
    const objEl = obj || sheet.querySelector(`[data-id="${a.id}"]`);
    select({ a, el: objEl, key, sheet });
    // живые ссылки на DOM — двигаем их напрямую, без перерисовки всего листа (картинка не мерцает)
    const layer = sheet.querySelector('.annl');
    const lab = a.t === 'lead' ? objEl.querySelector('.annlab') : null;
    const tipEl = a.t === 'lead' ? objEl.querySelector('.anntip') : null;
    const ln = layer && layer.querySelector(`[data-ln="${a.id}"]`), cr = layer && layer.querySelector(`[data-cr="${a.id}"]`);
    const move = ev => {
      const p = rectPct(sheet, ev.clientX, ev.clientY), dx = p.x - start.x, dy = p.y - start.y;
      if (mode === 'tip') {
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
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); save(); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
  });
  root.addEventListener('dblclick', e => {
    if (!editing) return;
    const obj = e.target.closest('.annobj'); if (!obj) return;
    const sheet = e.target.closest('.sc-sheet'), key = keyOf(sheet, sheets.indexOf(sheet));
    const a = (data[key] || []).find(x => x.id === obj.dataset.id);
    if (a && (a.t === 'text' || a.t === 'lead')) { editText(a.t === 'lead' ? obj.querySelector('.annlab') : obj, a, key); }
  });

  renderAll();
  return { editing: () => editing };
}
