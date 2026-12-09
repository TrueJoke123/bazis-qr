// PROFI3D — «Обзор»: видео-обзор модели. Камера сама облетает изделие от блока к блоку,
// у каждого блока — пометка: что в нём хранить и как он применяется. Тексты, порядок блоков,
// время показа и «открыть двери/ящики» настраивает конструктор (владелец модели или админ).
// Данные: models.review = { intro, steps: [{ block, title, store, use, open, sec }] } (schema7.sql).

import * as THREE from 'three';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SEC = 7;          // секунд на блок по умолчанию

export const hasReview = r => !!(r && Array.isArray(r.steps) && r.steps.length);

// ------------------------------------------------------------------ плеер
let P = null;           // текущий показ

export function playReview(viewer, model, review, { canEdit, onEdit } = {}) {
  stopReview();
  const steps = [{ block: '', title: model.name, store: '', use: review.intro || '', sec: 4, intro: true },
    ...review.steps.filter(s => !s.block || viewer.blockBoxOf(s.block))];
  const host = document.querySelector('#tab-3d');
  const ui = document.createElement('div'); ui.className = 'rvw';
  ui.innerHTML = `
    <div class="rvw-bar">${steps.map(() => '<i><b></b></i>').join('')}</div>
    <div class="rvw-pin" hidden><span></span></div>
    <div class="rvw-card glass">
      <small class="rvw-n"></small><h3 class="rvw-t"></h3>
      <div class="rvw-sec rvw-store"><em>Хранение</em><p></p></div>
      <div class="rvw-sec rvw-use"><em>Применение</em><p></p></div>
      <div class="rvw-ctl">
        <button data-a="prev" title="Предыдущий блок (←)">⏮</button><button data-a="play" class="go" title="Пауза / продолжить (пробел)">❚❚</button><button data-a="next" title="Следующий блок (→)">⏭</button>
        <span class="sp"></span>${canEdit ? '<button data-a="edit" title="Настроить обзор: блоки, тексты, порядок">✎</button>' : ''}<button data-a="close" title="Закрыть обзор (Esc)">✕</button>
      </div>
    </div>`;
  host.appendChild(ui); host.classList.add('rvw-on');
  const $ = s => ui.querySelector(s);
  const st = { i: -1, t0: 0, left: 0, paused: false, raf: 0, pinAt: null };
  P = { ui, viewer, st, stop: null };

  const sideOf = box => { const c = box.getCenter(new THREE.Vector3()), m = viewer.bbox.getCenter(new THREE.Vector3()); return c.x < m.x - 50 ? -1 : 1; };
  const show = i => {
    if (i < 0) i = 0;
    if (i >= steps.length) { finish(); return; }
    const prev = steps[st.i];
    if (prev && prev.open && prev.block) viewer.openBlock(prev.block, false);
    st.i = i; const s = steps[i], dur = Math.max(2, +s.sec || SEC) * 1000;
    st.left = dur; st.dur = dur; st.t0 = performance.now();
    const box = viewer.blockBoxOf(s.block) || viewer.blockBoxOf('');
    viewer.reviewShot(box, dur + 400, s.intro ? 1 : sideOf(box));
    if (s.open && s.block) setTimeout(() => { if (P && P.st === st && st.i === i) viewer.openBlock(s.block, true); }, 900);
    const c = box.getCenter(new THREE.Vector3());
    st.pinAt = s.intro ? null : new THREE.Vector3(c.x, box.max.y, c.z);
    $('.rvw-n').textContent = s.intro ? 'Обзор модели' : `Блок ${i} из ${steps.length - 1}`;
    $('.rvw-t').textContent = s.title || s.block || '';
    $('.rvw-store').hidden = !s.store; $('.rvw-store p').innerHTML = esc(s.store).replace(/\n/g, '<br>');
    $('.rvw-use').hidden = !s.use; $('.rvw-use p').innerHTML = esc(s.use).replace(/\n/g, '<br>');
    $('.rvw-use em').textContent = s.intro ? 'О модели' : 'Применение';
    $('.rvw-pin span').textContent = s.intro ? '' : i;
    ui.querySelectorAll('.rvw-bar i').forEach((x, k) => { x.classList.toggle('done', k < i); x.firstChild.style.width = k < i ? '100%' : '0'; });
    const card = $('.rvw-card'); card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
  };
  const finish = () => { viewer.openBlock('', false); viewer.fit('iso'); stopReview(); };
  const setPaused = v => {
    if (v === st.paused) return;
    st.paused = v; $('[data-a=play]').textContent = v ? '▶' : '❚❚';
    if (v) { st.left = Math.max(0, st.left - (performance.now() - st.t0)); viewer.tweens = viewer.tweens.filter(t => t.key !== 'cam'); }
    else { st.t0 = performance.now(); const s = steps[st.i], box = viewer.blockBoxOf(s.block) || viewer.blockBoxOf(''); viewer.reviewShot(box, st.left + 400, s.intro ? 1 : sideOf(box)); }
  };
  const loop = now => {
    if (!P || P.st !== st) return;
    if (!st.paused) {
      const k = Math.min(1, 1 - (st.left - (now - st.t0)) / st.dur);
      const bar = ui.querySelectorAll('.rvw-bar i')[st.i]; if (bar) bar.firstChild.style.width = (k * 100).toFixed(1) + '%';
      if (now - st.t0 >= st.left) show(st.i + 1);
    }
    const pin = $('.rvw-pin');
    const sp = st.pinAt && viewer.toScreen(st.pinAt);
    if (sp && sp.x > 20 && sp.y > 110 && sp.x < innerWidth - 20 && sp.y < innerHeight) {
      const r = host.getBoundingClientRect();
      pin.hidden = false; pin.style.transform = `translate(${sp.x - r.left}px, ${sp.y - r.top}px)`;
    } else pin.hidden = true;
    st.raf = requestAnimationFrame(loop);
  };
  ui.onclick = e => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const k = a.dataset.a;
    if (k === 'prev') { setPaused(false); show(st.i - 1); }
    else if (k === 'next') { setPaused(false); show(st.i + 1); }
    else if (k === 'play') setPaused(!st.paused);
    else if (k === 'close') finish();
    else if (k === 'edit') { finish(); if (onEdit) onEdit(); }
  };
  const key = e => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName || '')) return;
    if (e.key === 'Escape') finish();
    else if (e.key === ' ') { e.preventDefault(); setPaused(!st.paused); }
    else if (e.key === 'ArrowRight') { setPaused(false); show(st.i + 1); }
    else if (e.key === 'ArrowLeft') { setPaused(false); show(st.i - 1); }
  };
  const grab = () => setPaused(true);                 // покрутили модель мышью — пауза
  addEventListener('keydown', key);
  viewer.controls.addEventListener('start', grab);
  P.stop = () => { removeEventListener('keydown', key); viewer.controls.removeEventListener('start', grab); cancelAnimationFrame(st.raf); };
  show(0); st.raf = requestAnimationFrame(loop);
}

export function stopReview() {
  if (!P) return;
  P.stop && P.stop(); P.ui.remove();
  document.querySelector('#tab-3d')?.classList.remove('rvw-on');
  P = null;
}

// ------------------------------------------------------------------ редактор (конструктор)
// dialog(html, init) и closeDialog — из app.js. save(review) — сохранить в базу.
export function editReview(model, review, { dialog, closeDialog, save, toast, preview }) {
  const r = review && review.steps ? review : { intro: '', steps: [] };
  const used = new Set(r.steps.map(s => s.block));
  // Сначала блоки обзора в его порядке, ниже — остальные блоки модели (выключены).
  let rows = [...r.steps.map(s => ({ ...s, on: true })),
    ...model.blocks.filter(b => !used.has(b)).map(b => ({ block: b, title: '', store: '', use: '', open: false, sec: SEC, on: !r.steps.length }))];
  const rowHtml = (s, i) => `<div class="rve-row${s.on ? '' : ' off'}" data-i="${i}">
      <div class="rve-h"><label class="chk"><input type="checkbox" data-f="on"${s.on ? ' checked' : ''}> <b>${esc(s.block)}</b></label><span class="sp"></span>
        <button type="button" class="btn sm ghost" data-mv="-1" title="Выше">↑</button><button type="button" class="btn sm ghost" data-mv="1" title="Ниже">↓</button></div>
      <div class="rve-b">
        <label>Заголовок<input data-f="title" value="${esc(s.title)}" maxlength="80" placeholder="${esc(s.block)}"></label>
        <label>Хранение <span class="muted">— что здесь хранить</span><textarea data-f="store" rows="2" maxlength="600" placeholder="Например: посуда и крупы; верхняя полка — редко используемое">${esc(s.store)}</textarea></label>
        <label>Применение <span class="muted">— как пользоваться блоком</span><textarea data-f="use" rows="2" maxlength="600" placeholder="Например: доводчики, ящики на полном выдвижении, нагрузка до 25 кг">${esc(s.use)}</textarea></label>
        <div class="frow2"><label class="chk"><input type="checkbox" data-f="open"${s.open ? ' checked' : ''}> Открыть двери и ящики блока</label>
          <label>Секунд на блок<input data-f="sec" type="number" min="3" max="30" value="${+s.sec || SEC}"></label></div>
      </div></div>`;
  dialog(`<h2>Настроить обзор</h2>
    <p class="muted">Камера по очереди облетит включённые блоки и покажет пометки. Клиент по ссылке увидит обзор кнопкой «Обзор».</p>
    <form class="form rve" id="rvForm">
      <label>О модели <span class="muted">(вступление, по желанию)</span><textarea name="intro" rows="2" maxlength="800">${esc(r.intro || '')}</textarea></label>
      <div class="rve-list"></div>
      <div class="err"></div>
      <div class="rve-acts"><button type="button" class="btn ghost" data-pv>▶ Посмотреть</button><span class="sp"></span><button class="btn grad big" type="submit"><span class="btxt">Сохранить</span></button></div>
    </form>`, box => {
    const f = box.querySelector('#rvForm'), list = box.querySelector('.rve-list'), err = f.querySelector('.err');
    const draw = () => { list.innerHTML = rows.map(rowHtml).join('') || '<p class="muted">В модели нет блоков.</p>'; };
    const read = () => list.querySelectorAll('.rve-row').forEach(el => {
      const s = rows[+el.dataset.i];
      el.querySelectorAll('[data-f]').forEach(x => { s[x.dataset.f] = x.type === 'checkbox' ? x.checked : x.type === 'number' ? Math.max(3, Math.min(30, +x.value || SEC)) : x.value.trim(); });
    });
    const collect = () => { read(); return { intro: f.intro.value.trim(), steps: rows.filter(s => s.on).map(({ block, title, store, use, open, sec }) => ({ block, title, store, use, open: !!open, sec })) }; };
    draw();
    list.onchange = e => { if (e.target.dataset.f === 'on') e.target.closest('.rve-row').classList.toggle('off', !e.target.checked); };
    list.onclick = e => {
      const b = e.target.closest('[data-mv]'); if (!b) return;
      read(); const i = +b.closest('.rve-row').dataset.i, j = i + +b.dataset.mv;
      if (j < 0 || j >= rows.length) return;
      [rows[i], rows[j]] = [rows[j], rows[i]]; draw();
    };
    f.querySelector('[data-pv]').onclick = () => { const v = collect(); if (!v.steps.length) { err.textContent = 'Включите хотя бы один блок'; return; } closeDialog(); preview(v); };
    f.onsubmit = async e => {
      e.preventDefault(); err.textContent = '';
      const v = collect(), btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try { await save(v.steps.length ? v : null); closeDialog(); toast(v.steps.length ? '✓ Обзор сохранён' : '✓ Обзор выключен'); }
      catch (x) { err.textContent = String(x.message || x); btn.disabled = false; }
    };
  });
}
