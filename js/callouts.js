// KONTUR — «Выноски»: текстовая подпись с линией к точке на детали.
// Точка хранится в координатах самой детали, поэтому выноска едет вместе с дверью, ящиком
// и при разнесении. Подпись — HTML поверх 3D, стоит со сдвигом от точки (сдвиг можно перетащить).
// Сохраняются на сервере (таблица callouts) — видны всем, кто открыл модель. Поставить выноску может любой,
// а править и удалять — владелец модели, админ и вошедший автор (c.can; проверяет и сервер, schema9.sql).

import * as THREE from 'three';
import * as api from './backend.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SVGNS = 'http://www.w3.org/2000/svg';
// Цвет контура выноски (рамка, линия, точка). Хранится третьим элементом сдвига off: [dx, dy, '#rrggbb'],
// поэтому сервер менять не нужно; старые выноски без цвета — оранжевые, как раньше.
const DEF_COL = '#e8590c', HEX = /^#[0-9a-f]{6}$/i;
const CO_PAL = ['#e8590c', '#d81e2c', '#1b6ef3', '#0a8a3a', '#7a3ff2', '#f5b300', '#111111', '#8a8f98'];
const colOf = c => (c.off && HEX.test(c.off[2] || '') ? c.off[2] : null);
const lastCol = () => { try { const v = localStorage.getItem('kontur-co-color'); return HEX.test(v || '') ? v : DEF_COL; } catch { return DEF_COL; } };

export function initCallouts(viewer, { src, who, toast, onChange } = {}) {
  const cv = viewer.renderer.domElement, host = cv.parentElement;
  const parts = viewer.model.allParts || viewer.model.parts;
  const layer = document.createElement('div'); layer.className = 'co-layer';
  const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('class', 'co-svg');
  layer.appendChild(svg); host.appendChild(layer);
  let list = [], placing = false, editor = null, alive = true;
  const V = new THREE.Vector3();

  const itemOf = c => {
    let p = parts[c.part_idx];
    if (!p || (c.part_n != null && p.n !== c.part_n)) p = parts.find(x => x.n === c.part_n) || p;
    return p ? viewer.items.find(it => it.part === p) : null;
  };
  const visible = it => { for (let o = it.mesh; o; o = o.parent) if (!o.visible) return false; return true; };

  // ---------------------------------------------------------------- рисование
  function make(c) {
    c.el = document.createElement('div'); c.el.className = 'co-lbl';
    c.line = document.createElementNS(SVGNS, 'line'); c.dot = document.createElementNS(SVGNS, 'circle');
    c.dot.setAttribute('r', '4'); svg.append(c.line, c.dot); layer.appendChild(c.el);
    fill(c); paint(c); bindDrag(c);
  }
  function paint(c) {
    const col = c.col || DEF_COL;
    c.el.style.setProperty('--co', col); c.line.style.stroke = col; c.dot.style.fill = col;
  }
  function fill(c) { c.el.textContent = c.body; c.el.title = (c.name ? c.name + ' · ' : '') + (c.can ? 'щёлкните, чтобы изменить или удалить; перетащите, чтобы сдвинуть' : 'щёлкните, чтобы прочитать'); }
  function drop(c) { c.el && c.el.remove(); c.line && c.line.remove(); c.dot && c.dot.remove(); }

  function place() {
    if (!alive) return;
    const w = cv.clientWidth, h = cv.clientHeight;
    for (const c of list) {
      const it = c.it || (c.it = itemOf(c));
      let show = !!(it && visible(it) && !viewer._tour);
      if (show) {
        V.fromArray(c.pt); it.mesh.localToWorld(V); V.project(viewer.camera);
        show = V.z < 1 && V.z > -1;
      }
      c.el.hidden = !show; c.line.style.display = c.dot.style.display = show ? '' : 'none';
      if (!show) continue;
      const x = (V.x + 1) / 2 * w, y = (1 - V.y) / 2 * h;
      const [dx, dy] = c.off || [60, -50];
      const lx = x + dx, ly = y + dy;
      c.el.style.transform = `translate(${lx}px, ${ly}px) translate(${dx < 0 ? '-100%' : '0'}, -50%)`;
      c.dot.setAttribute('cx', x); c.dot.setAttribute('cy', y);
      c.line.setAttribute('x1', x); c.line.setAttribute('y1', y); c.line.setAttribute('x2', lx); c.line.setAttribute('y2', ly);
    }
    if (editor) editor.pos();
  }
  // Перерисовываем подписи после каждого кадра 3D (вращение, приближение, открывание дверей).
  const render0 = viewer.render;
  viewer.render = function () { render0.call(this); place(); };
  const ro = new ResizeObserver(() => place()); ro.observe(host);

  // ---------------------------------------------------------------- перетаскивание подписи
  function bindDrag(c) {
    c.el.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.stopPropagation(); e.preventDefault();
      if (!c.can) { openEditor(c); return; }
      const x0 = e.clientX, y0 = e.clientY, o0 = (c.off || [60, -50]).slice();
      let moved = false;
      c.el.setPointerCapture(e.pointerId);
      const mv = ev => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        moved = true; c.off = [Math.round(o0[0] + dx), Math.round(o0[1] + dy)]; place();
      };
      const up = async () => {
        c.el.removeEventListener('pointermove', mv); c.el.removeEventListener('pointerup', up); c.el.removeEventListener('pointercancel', up);
        if (!moved) { openEditor(c); return; }
        try { await save(c); } catch (x) { c.off = o0; place(); toast && toast(esc(x.message)); }
      };
      c.el.addEventListener('pointermove', mv); c.el.addEventListener('pointerup', up); c.el.addEventListener('pointercancel', up);
    });
  }

  // ---------------------------------------------------------------- сервер
  async function save(c) {
    const o = c.off || [60, -50], off = c.col && c.col !== DEF_COL ? [o[0], o[1], c.col] : [o[0], o[1]];
    const row = { id: c.id, part_idx: c.part_idx, part_n: c.part_n, pt: c.pt, off, body: c.body, name: who ? who() : '' };
    const id = await api.saveCallout(src, row);
    const fresh = !c.id;
    c.id = id || c.id; if (fresh) c.name = row.name;
    if (fresh) { c.can = canEdit(await api.myCallouts(src), c.id); fill(c); }
  }
  const canEdit = (mine, id) => mine ? mine.includes(Number(id)) : !!src.model;
  async function load() {
    const [rows, mine] = await Promise.all([api.listCallouts(src), api.myCallouts(src)]);
    if (!alive) return;
    list.forEach(drop);
    list = rows.map(r => ({ ...r, col: colOf(r), can: canEdit(mine, r.id) }));
    list.forEach(make); place(); onChange && onChange(list.length);
  }

  // ---------------------------------------------------------------- редактор
  function closeEditor() { if (editor) { editor.el.remove(); const ec = editor.c;
    if (ec && ec.id && ec.col !== editor.col0) { ec.col = editor.col0; paint(ec); }   // цвет не сохранили — вернуть прежний
    if (editor.c && !editor.c.id) { drop(editor.c); list = list.filter(x => x !== editor.c); } editor = null; place(); } }
  function openEditor(c) {
    if (editor) closeEditor();
    const el = document.createElement('div'); el.className = 'co-ed glass';
    const col0 = c.col;
    el.innerHTML = `<textarea maxlength="500" rows="3" placeholder="Текст выноски"${c.can ? '' : ' readonly'}></textarea>
      ${c.can ? `<div class="co-pal" title="Цвет контура выноски">${CO_PAL.map(x => `<button type="button" class="co-sw" data-col="${x}" style="background:${x}" title="${x}"></button>`).join('')}<label class="co-sw co-any" title="Свой цвет"><input type="color" value="${c.col || DEF_COL}"></label></div>` : ''}
      ${c.id && c.name ? `<small class="muted">${esc(c.name)}${c.updated_at ? ' · ' + new Date(c.updated_at).toLocaleDateString('ru-RU') : ''}</small>` : ''}
      <div class="co-btns">${c.can ? `<button class="btn grad" data-a="ok">Сохранить</button>${c.id ? '<button class="btn ghost" data-a="del">Удалить</button>' : ''}<button class="btn ghost" data-a="no">Отмена</button>` : '<button class="btn ghost" data-a="no">Закрыть</button>'}</div>`;
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') closeEditor();
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && c.can) el.querySelector('[data-a=ok]').click();
    });
    layer.appendChild(el);
    const ta = el.querySelector('textarea'); ta.value = c.id ? c.body : '';
    const mark = () => el.querySelectorAll('.co-sw[data-col]').forEach(b => b.classList.toggle('on', b.dataset.col === (c.col || DEF_COL)));
    const pick = v => { if (!HEX.test(v)) return; c.col = v.toLowerCase(); paint(c); mark(); };
    mark();
    const ci = el.querySelector('.co-any input'); if (ci) ci.oninput = () => pick(ci.value);
    if (!c.id) ta.oninput = () => { c.body = ta.value.trim() || '…'; fill(c); place(); };
    editor = { el, c, col0, pos() {
      const r = c.el.hidden ? null : c.el.getBoundingClientRect(), hr = host.getBoundingClientRect();
      let x = r ? r.left - hr.left : hr.width / 2 - 130, y = r ? r.bottom - hr.top + 8 : hr.height / 2;
      x = Math.max(8, Math.min(x, hr.width - el.offsetWidth - 8)); y = Math.max(8, Math.min(y, hr.height - el.offsetHeight - 8));
      el.style.transform = `translate(${x}px, ${y}px)`;
    } };
    editor.pos(); setTimeout(() => ta.focus(), 0);
    el.onclick = async e => {
      const sw = e.target.closest('[data-col]'); if (sw) { pick(sw.dataset.col); return; }
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'no') return closeEditor();
      el.querySelectorAll('button').forEach(b => b.disabled = true);
      try {
        if (a.dataset.a === 'del') {
          if (!confirm('Удалить выноску?')) return;
          await api.deleteCallout(src, c.id);
          drop(c); list = list.filter(x => x !== c); editor.c = null; closeEditor(); toast && toast('Выноска удалена');
        } else {
          const t = ta.value.trim(); if (!t) { ta.focus(); return; }
          const old = c.body; c.body = t; fill(c);
          try { await save(c); } catch (x) { c.body = old; fill(c); throw x; }
          if (c.col) try { localStorage.setItem('kontur-co-color', c.col); } catch { /* ok */ }
          editor.c = null; closeEditor(); toast && toast('✓ Выноска сохранена');
        }
        onChange && onChange(list.length);
      } catch (x) { toast && toast(esc(x.message)); }
      finally { el.querySelectorAll('button').forEach(b => b.disabled = false); }
    };
  }

  // ---------------------------------------------------------------- постановка
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  let down = null;
  const onDown = e => { if (placing && e.target === cv) down = [e.clientX, e.clientY]; };
  const onUp = e => {
    if (!placing || e.target !== cv || !down) return;
    const far = Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6; down = null;
    if (far) return;                               // вращали камеру
    e.stopPropagation();                           // не выбирать деталь
    const r = cv.getBoundingClientRect();
    v2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(v2, viewer.camera);
    const hit = ray.intersectObjects(viewer.items.filter(it => it.obj.visible && !it.dim).map(it => it.mesh), false)[0];
    if (!hit) { toast && toast('Щёлкните по детали'); return; }
    const it = hit.object.userData.item;
    const loc = it.mesh.worldToLocal(hit.point.clone());
    const c = { id: null, can: true, part_idx: parts.indexOf(it.part), part_n: it.part.n ?? null, pt: loc.toArray().map(n => Math.round(n * 10) / 10),
      off: [e.clientX - r.left > r.width * 0.6 ? -70 : 70, -50], body: '…', it, col: lastCol() };
    list.push(c); make(c); place(); setPlacing(false); openEditor(c);
  };
  host.addEventListener('pointerdown', onDown, true);
  host.addEventListener('pointerup', onUp, true);
  const onKey = e => { if (e.key === 'Escape' && placing) setPlacing(false); };
  document.addEventListener('keydown', onKey);

  let onMode = null;
  function setPlacing(on) {
    placing = !!on; cv.style.cursor = placing ? 'crosshair' : '';
    layer.classList.toggle('placing', placing);
    if (placing && toast) toast('Щёлкните по детали — там появится выноска. Esc — отмена.');
    onMode && onMode(placing);
  }

  // Пока на сервере нет таблицы выносок — молчим при открытии (сообщение будет только при сохранении).
  const ready = load().catch(x => { if (!/не включены/.test(x.message)) toast && toast(esc(x.message), 5000); });
  return {
    ready,
    get placing() { return placing; },
    setPlacing, set onMode(f) { onMode = f; },
    reload: load,
    destroy() {
      alive = false; viewer.render = render0; ro.disconnect();
      host.removeEventListener('pointerdown', onDown, true); host.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('keydown', onKey); layer.remove();
    }
  };
}
