// «Материалы»: замена картинки материала и направления рисунка прямо в 3D.
// Состояние: { t: { id: { u — data URL (или l — номер в «Библиотеке», js/texlib.js: картинка в модель не пишется), n — имя, a — высота/ширина, c — средний цвет } }, r: { ключ: { t, g, q, w } } }
// Ключи: m:<материал> — всё изделие, b:<блок>|<материал> — один шкаф, p:<номер> — одна деталь (k — её имя).
// t: id картинки, '@материал' — как у другого материала модели, '' — как в Базисе; g: 1 — горизонтально, 2 — вертикально, 0 — как в Базисе;
// f: { o, m, s, b } — прозрачность, зеркальность, резкость и яркость блика (js/finish.js), null — как в Базисе;
// q: 1 — повернуть ещё на 90°; w — ширина картинки в мм. Чего нет у детали, берётся у блока, потом у материала.
import { libUrl, loadLib, findLib, watchThumbs } from './texlib.js';
import { finHtml, finBind, okFin } from './finish.js';
const load = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('картинка не открылась')); im.src = src; });
const enc = (cv, q) => { const u = cv.toDataURL('image/webp', q); return u.startsWith('data:image/webp') ? u : cv.toDataURL('image/jpeg', q); };
export async function shrink(src, max, q) {
  const im = await load(src), k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
  const one = document.createElement('canvas'); one.width = one.height = 1; const o = one.getContext('2d'); o.imageSmoothingQuality = 'high'; o.drawImage(cv, 0, 0, 1, 1);
  const d = o.getImageData(0, 0, 1, 1).data;
  return { u: enc(cv, q), a: +(im.naturalHeight / im.naturalWidth).toFixed(4), c: '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''), px: Math.max(im.naturalWidth, im.naturalHeight) };
}
// Для сохранения: только используемые картинки; limit — сколько знаков можно занять (null — не ужимать).
export async function pack(state, limit) {
  const r = Object.fromEntries(Object.entries(state.r || {}).filter(([, v]) => v && Object.keys(v).some(k => k !== 'k')));
  const ids = [...new Set(Object.values(r).map(v => v.t).filter(x => x && x[0] !== '@' && state.t[x]))];
  if (!Object.keys(r).length) return null;
  const out = { t: Object.fromEntries(ids.map(id => [id, state.t[id]])), r };
  if (limit == null || JSON.stringify(out).length <= limit) return out;
  for (const [m, q] of [[768, 0.7], [512, 0.65], [384, 0.6], [256, 0.55], [192, 0.5], [128, 0.45]]) {
    const t = {}; for (const id of ids) t[id] = state.t[id].l ? state.t[id] : { ...state.t[id], u: (await shrink(state.t[id].u, m, q)).u };
    const s = { t, r }; if (JSON.stringify(s).length <= limit) return s;
  }
  throw new Error('слишком много картинок для одной модели');
}
// Свои картинки — в этом браузере, доступны для всех моделей
const db = () => new Promise((ok, no) => { const q = indexedDB.open('kontur-textures', 1); q.onupgradeneeded = () => q.result.createObjectStore('i', { keyPath: 'id' }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
const lib = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const x = d.transaction('i', mode), q = f(x.objectStore('i')); x.oncomplete = () => ok(q && q.result); x.onerror = x.onabort = () => no(x.error); }); } finally { d.close(); } };

// ctx: { host, model, viewer, esc, toast, state, own, part, onChange(state), onClose() }
export function openTextures({ host, model, viewer, esc, toast, state, own, part, onChange, onClose }) {
  const S = { t: { ...((state || {}).t || {}) }, r: JSON.parse(JSON.stringify((state || {}).r || {})) };
  for (const id in S.t) if (!Object.values(S.r).some(r => r.t === id)) delete S.t[id];   // не используется — в списке не нужна
  const parts = viewer.items.map((it, i) => ({ p: it.part, i })).filter(x => !x.p.buy && x.p.mat), byMat = new Map();
  for (const x of parts) { if (!byMat.has(x.p.mat)) byMat.set(x.p.mat, []); byMat.get(x.p.mat).push(x); }
  const names = [...byMat.keys()].sort((a, b) => byMat.get(b).length - byMat.get(a).length);
  // Кромка: меняется целиком по материалу, отдельных деталей и блоков у неё нет
  const edges = viewer.edgeList().filter(x => !byMat.has(x.m)), edgeOf = m => edges.find(x => x.m === m), mm = v => String(Math.round(v * 10) / 10).replace('.', ',');
  const edgeSize = x => mm(x.t) + (x.w > 0 ? ' × ' + mm(x.w) : '') + ' мм';
  let mat = null, scope = '', sel = null, mine = [], multi = null, src = 'loc', LIB = null, libErr = false, grp = '', find = '', eye = null;   // multi — выбранные детали (Set) в режиме «Выбрать несколько»
  const box = document.createElement('div'); box.id = 'texPanel'; box.className = 'objpanel glass tex'; document.body.appendChild(box);   // поверх всех окон и кнопок
  box.innerHTML = '<div class="oph"><button class="btn ghost icon" data-a="back" title="Все материалы" hidden>‹</button><b>Материалы</b><span class="sp"></span><button class="btn ghost icon" data-a="x" title="Закрыть">✕</button></div><div class="tex-b"></div><input type="file" accept="image/*" multiple hidden>';
  const body = box.querySelector('.tex-b'), file = box.querySelector('input[type=file]'), back = box.querySelector('[data-a=back]');
  const info = m => (model.mats || {})[m] || {};
  const bg = (t, m) => { const x = t && t[0] !== '@' ? S.t[t] || mine.find(y => y.id === t) : null; if (x) return `background-image:url(${x.l ? libUrl(x.l, 'thumb') : x.u})`; const i = info(t ? t.slice(1) : m); return i.tex ? `background-image:url(${esc(i.tex)})` : `background-color:${esc(i.c || viewer.flatOf(t ? t.slice(1) : m) || '#ccc')}`; };
  const effOf = ({ p, i }) => ({ ...S.r['m:' + p.mat], ...S.r[`b:${p.block || ''}|${p.mat}`], ...S.r['p:' + i] });
  // У выбранных деталей всё может быть разным: t = null, g = -1 — ничего не отмечено
  const effMulti = () => { const a = [...multi].map(effOf), all = f => a.every(r => f(r) === f(a[0])), t = r => r.t || '', g = r => r.g || 0;
    return { f: a[0].f || null, t: all(t) ? t(a[0]) : null, g: all(g) ? g(a[0]) : -1, q: a.every(r => r.q) ? 1 : 0, w: a[0].w }; };
  const eff = () => { if (multi) return effMulti(); const [k, v] = [scope[0], S.r]; return { ...(v['m:' + mat] || {}), ...(k === 'b' ? v[scope] : k === 'p' ? { ...(sel && v[`b:${sel.p.block || ''}|${mat}`]), ...v[scope] } : {}) }; };
  const finCur = () => viewer.finNow(mat, multi ? [...multi][0].p : sel && scope[0] === 'p' ? sel.p : null);
  const tname = t => !t ? 'как в Базисе' : t[0] === '@' ? t.slice(1) : (S.t[t] || {}).n || 'картинка';
  const commit = () => { for (const k in S.r) if (!Object.keys(S.r[k]).some(x => x !== 'k')) delete S.r[k]; viewer.applyMats(S); onChange(S); };
  const put = o => {
    if (multi) { for (const x of multi) Object.assign(S.r['p:' + x.i] || (S.r['p:' + x.i] = {}), o, { k: x.p.name || '' }); commit(); return; }
    const r = S.r[scope] || (S.r[scope] = {}); Object.assign(r, o);
    if (scope[0] === 'm') for (const k of ['t', 'g', 'q', 'f']) if (!r[k]) delete r[k];
    if (!r.t && scope[0] === 'm') delete r.w; if (scope[0] === 'p') r.k = sel.p.name || '';
    commit();
  };
  const paint = () => { viewer.picked = multi && multi.size ? new Set([...multi].map(x => x.p)) : null; viewer.applyVisibility(); viewer.render(); };
  const manyBtn = '<button class="btn ghost tex-many" data-a="many">☑ Выбрать несколько деталей</button>';
  const many = () => { multi = new Set(sel ? [sel] : []); sel = null; if (viewer.selected) viewer.select(null); paint(); body.scrollTop = 0; edit(); };
  const endMany = () => { if (multi) { multi = null; paint(); } };
  const list = () => {
    endMany(); sel = null; mat = null; back.hidden = true;
    const n = Object.keys(S.r).length;
    body.innerHTML = '<p class="hint">Выберите материал или нажмите на деталь в 3D.</p>' + manyBtn
      + names.map((m, i) => { const r = S.r['m:' + m] || {}, more = Object.keys(S.r).some(k => k[0] === 'b' ? k.endsWith('|' + m) : k[0] === 'p' && (byMat.get(m) || []).some(x => 'p:' + x.i === k));
        return `<button class="tex-m" data-m="${i}"><i style="${bg(r.t, m)}"></i><span><b>${esc(m)}</b><small>${byMat.get(m).length} дет.${r.t ? ' · ' + esc(tname(r.t)) : ''}${r.f ? ' · свой блеск' : ''}${more ? ' · есть отдельные детали' : ''}</small></span></button>`; }).join('')
      + (edges.length ? '<h4>Кромка</h4>' + edges.map((x, i) => { const r = S.r['m:' + x.m] || {}; return `<button class="tex-m" data-edge="${i}"><i style="${bg(r.t, x.m)}"></i><span><b>${esc(x.m)}</b><small>${edgeSize(x)} · ${x.n} дет.${r.t ? ' · ' + esc(tname(r.t)) : ''}${r.f ? ' · свой блеск' : ''}</small></span></button>`; }).join('') : '')
      + (n ? '<button class="btn ghost" data-a="clear">Вернуть всё как в Базисе</button>' : '');
  };
  const edit = () => {
    back.hidden = false; const keep = body.scrollTop;
    const chosen = multi ? `<h4>Выбрано деталей: ${multi.size}</h4><p class="hint">Нажимайте на детали в 3D: первое нажатие выбирает, второе снимает выбор.</p>
      ${multi.size ? `<div class="tex-c">${[...multi].map(x => `<button data-off="${x.i}" title="Убрать из выбора">${esc(x.p.label || x.p.name || '№ ' + x.p.n)} ✕</button>`).join('')}</div>` : ''}
      <div class="tex-d">${multi.size ? '<button data-a="none">Снять выбор</button>' : ''}<button data-a="back">Закончить выбор</button></div>` : '';
    if (multi && !multi.size) { body.innerHTML = chosen; return; }
    if (multi) mat = [...multi][0].p.mat;
    const ed = !multi && edgeOf(mat), L = ed ? [] : byMat.get(mat), R = eff(), own1 = multi ? [...multi].some(x => S.r['p:' + x.i]) : S.r[scope];
    const bl = [...new Set(L.map(x => x.p.block || ''))].filter(Boolean);
    const opt = (v, t) => `<option value="${esc(v)}" ${v === scope ? 'selected' : ''}>${esc(t)}</option>`;
    const own2 = Object.entries(S.t).filter(([, x]) => !x.l).map(([id, x]) => ({ id, ...x })), pics = [...mine, ...own2.filter(x => !mine.some(y => y.id === x.id))];
    const mapOf = (t, m) => !!((t && t[0] !== '@') || info(t ? t.slice(1) : m).tex), hasMap = multi ? [...multi].some(x => mapOf(effOf(x).t, x.p.mat)) : mapOf(R.t, mat), pic = R.t && R.t[0] !== '@' && S.t[R.t];
    const tile = (t, n, del) => `<div class="tex-t ${(R.t === null ? null : R.t || '') === t ? 'on' : ''}"><button data-t="${esc(t)}" title="${esc(n)}"><i style="${bg(t, mat)}"></i><span>${esc(n)}</span></button>${del ? `<button class="del" data-del="${esc(t)}" title="Удалить картинку" aria-label="Удалить картинку">✕</button>` : ''}</div>`;
    const dir = (g, t) => `<button data-g="${g}" class="${(R.g || 0) === g ? 'on' : ''}" ${hasMap ? '' : 'disabled'}>${t}</button>`;
    body.innerHTML = `${multi ? chosen : `<h4>${esc(mat)}</h4>
      ${ed ? `<p class="hint">Кромка ${edgeSize(ed)}, деталей: ${ed.n}. Меняется сразу на всех.</p>` : `<label class="tex-f"><span>Где менять</span><select data-s>${opt('m:' + mat, `Всё изделие (${L.length} дет.)`)}${sel ? opt('p:' + sel.i, 'Только деталь: ' + (sel.p.label || sel.p.name || '№ ' + sel.p.n)) : ''}${bl.map(b => opt(`b:${b}|${mat}`, 'Блок: ' + b)).join('')}</select></label>
      ${sel ? '' : '<p class="hint">Чтобы поменять одну деталь, нажмите на неё в 3D.</p>'}
      ${manyBtn}`}`}
      <h4>Картинка</h4><div class="tex-s" role="group" aria-label="Откуда взять картинку"><button data-src="loc" class="${src === 'loc' ? 'on' : ''}" aria-pressed="${src === 'loc'}">Локально</button><button data-src="lib" class="${src === 'lib' ? 'on' : ''}" aria-pressed="${src === 'lib'}">Библиотека</button></div>
      ${src === 'lib' ? libHtml(tile, pic) : `<div class="tex-g">${tile('', 'Как в Базисе')}<div class="tex-t add"><button data-a="add"><i>＋</i><span>Загрузить с компьютера</span></button></div>${pics.map(x => tile(x.id, x.n, true)).join('')}</div>`}
      ${names.length > 1 || multi || ed ? `<details ${R.t && R.t[0] === '@' ? 'open' : ''}><summary>Материалы этой модели</summary><div class="tex-g">${names.filter(m => multi || m !== mat).map(m => tile('@' + m, m)).join('')}</div></details>` : ''}
      <h4>Направление рисунка</h4><div class="tex-d">${ed ? '' : `${dir(2, '↕ Вертикально')}${dir(1, '↔ Горизонтально')}${dir(0, 'Как в Базисе')}`}<button data-a="rot" class="${R.q ? 'on' : ''}" ${hasMap ? '' : 'disabled'}>⟳ ${ed ? 'Поперёк кромки' : 'Повернуть на 90°'}</button></div>
      ${hasMap ? '' : '<p class="hint">У этого материала нет картинки, только цвет. Добавьте картинку, тогда заработает и направление.</p>'}
      ${pic ? `<label class="tex-f"><span>Ширина картинки, мм</span><input type="number" min="20" max="10000" step="10" data-w value="${Math.round(R.w || 1000)}"></label><input type="range" min="50" max="4000" step="10" data-w value="${Math.round(R.w || 1000)}"><p class="hint tex-sz">Меньше число — мельче рисунок.</p>` : ''}
      <h4>Поверхность</h4><div class="fin">${finHtml(R.f, finCur())}</div>
      ${own1 ? '<button class="btn ghost" data-a="undo">Вернуть как было</button>' : ''}
      <p class="hint">${own ? 'Сохраняется в модели: клиент увидит это по ссылке.' : 'Сохраняется только в этом браузере.'} В спецификации, смете и раскрое остаётся материал из Базиса.</p>`;
    if (src === 'lib') libDraw();
    body.scrollTop = keep;
  };
  // ---- «Библиотека»: группы, поиск, плитки; картинка берётся с сайта, в модель пишется только её номер
  const libHtml = (tile, pic) => libErr ? '<p class="hint">Библиотека не открылась. Проверьте интернет.</p><button class="btn ghost" data-a="lib">Повторить</button>' : !LIB ? '<p class="hint">Открываю библиотеку…</p>'
    : `<input type="search" class="tex-q" placeholder="Найти: дуб, мрамор, серый…" aria-label="Поиск в библиотеке" value="${esc(find)}"><div class="tex-gr">${[{ id: '', n: 'Все' }, ...LIB.groups].map(g => `<button data-gr="${g.id}">${esc(g.n)}</button>`).join('')}</div>
      <div class="tex-g">${tile('', 'Как в Базисе')}${pic && pic.l ? tile(eff().t, pic.n) : ''}</div><div class="tex-g tex-l"></div>`;
  const libDraw = () => {
    const el = body.querySelector('.tex-l'); if (!el) { if (!LIB && !libErr) libGet(); return; }
    const l = findLib(LIB, grp, find), on = eff().t; if (eye) eye.disconnect();
    body.querySelectorAll('[data-gr]').forEach(b => { const x = !find.trim() && b.dataset.gr === grp; b.classList.toggle('on', x); b.setAttribute('aria-pressed', String(x)); });
    el.innerHTML = l.map(x => `<div class="tex-t ${on === 'l:' + x.id ? 'on' : ''}"><button data-lib="${x.id}" title="${esc(x.n)}"><i data-th="${x.id}" style="background-color:${esc(x.c)}"></i><span>${esc(x.n)}</span></button></div>`).join('') || '<p class="hint">Ничего не найдено.</p>';
    eye = watchThumbs(body, el);
  };
  const libGet = () => { libErr = false; loadLib().then(L => { LIB = L; }, () => { libErr = true; }).then(() => { if (box.isConnected && src === 'lib' && mat && (!multi || multi.size)) edit(); }); };
  const useLib = id => { const x = LIB && LIB.items.find(y => y.id === id); if (!x) return; S.t['l:' + id] = { l: id, n: x.n, a: x.a || 1, c: x.c }; put({ t: 'l:' + id, w: x.w || 1000 }); edit(); };
  const open = (m, p) => { endMany(); mat = m; sel = p || null; scope = p ? 'p:' + p.i : 'm:' + m; body.scrollTop = 0; edit(); };
  const addFiles = async fs => {
    const im = [...fs].filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|bmp|gif)$/i.test(f.name)); if (!im.length) { toast('Нужна картинка: JPG, PNG или WEBP'); return; }
    let last = null;
    for (const f of im) {
      const url = URL.createObjectURL(f);
      try {
        const x = await shrink(url, 1024, 0.82), long = x.px >= 1500 ? 2800 : 1000;
        const same = mine.find(y => y.u === x.u) || Object.entries(S.t).map(([id, y]) => ({ id, ...y })).find(y => y.u === x.u);
        if (same) { last = same; toast('Такая картинка уже есть, второй раз не добавляю'); continue; }
        const it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n: f.name.replace(/\.[^.]+$/, '').slice(0, 60), u: x.u, a: x.a, c: x.c, w: Math.round(x.a >= 1 ? long / x.a : long) };
        mine.unshift(it); last = it; await lib('readwrite', s => s.put(it)).catch(() => {});
      } catch (e) { toast(f.name + ': ' + (e.message || e)); } finally { URL.revokeObjectURL(url); }
    }
    src = 'loc'; if (last && mat && box.isConnected) use(last.id);
  };
  const use = t => {
    const x = t && t[0] !== '@' && mine.find(y => y.id === t); if (x) S.t[t] = { u: x.u, n: x.n, a: x.a, c: x.c };
    put({ t, ...(x ? { w: x.w } : {}) }); edit();
  };
  // Удалить картинку совсем: из моих и из этой модели. В других моделях лежат свои копии, их не трогаем.
  const drop = id => {
    const used = Object.keys(S.r).filter(k => S.r[k].t === id);
    if (used.length && !confirm('Эта картинка стоит на модели. Удалить её? Там, где она стояла, вернётся прежний вид.')) return;
    mine = mine.filter(x => x.id !== id); delete S.t[id];
    lib('readwrite', s => s.delete(id)).catch(() => toast('Картинка не удалилась из браузера, попробуйте ещё раз'));
    if (used.length) { for (const k of used) { delete S.r[k].t; delete S.r[k].w; } commit(); }
    edit();
  };
  const close = () => { ro.disconnect(); endMany(); box.remove(); onClose(); };
  const ro = new ResizeObserver(() => { if (!host.clientWidth) close(); else box.style.setProperty('--ct', Math.max(8, Math.round(host.getBoundingClientRect().top) + 14) + 'px'); }); ro.observe(host);   // ушли из 3D — окно закрывается
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.a === 'x') close(); else if (d.a === 'back') list(); else if (d.m) open(names[+d.m]); else if (d.edge) open(edges[+d.edge].m);
    else if (d.a === 'add') file.click(); else if (d.t != null) use(d.t);
    else if (d.src) { src = d.src; edit(); } else if (d.lib) useLib(d.lib); else if (d.gr != null) { grp = d.gr; find = ''; const q = body.querySelector('.tex-q'); if (q) q.value = ''; libDraw(); } else if (d.a === 'lib') { libErr = false; edit(); }
    else if (d.del) drop(d.del);
    else if (d.g) { put({ g: +d.g }); edit(); } else if (d.a === 'rot') { put({ q: eff().q ? 0 : 1 }); edit(); }
    else if (d.a === 'many') many();
    else if (d.a === 'none') { multi.clear(); paint(); edit(); }
    else if (d.off) { for (const x of multi) if (x.i === +d.off) multi.delete(x); paint(); edit(); }
    else if (d.a === 'undo') { if (multi) for (const x of multi) delete S.r['p:' + x.i]; else delete S.r[scope]; commit(); edit(); }
    else if (d.a === 'clear') { S.r = {}; commit(); list(); }
  });
  box.addEventListener('input', e => {
    if (e.target.classList.contains('tex-q')) { find = e.target.value; libDraw(); return; }
    if (e.target === file || e.target.dataset.w == null) return; const v = +e.target.value; if (!(v >= 20 && v <= 10000)) return;
    body.querySelectorAll('[data-w]').forEach(x => { if (x !== e.target) x.value = v; }); put({ w: v });
    const x = mine.find(y => y.id === eff().t); if (x) { x.w = v; lib('readwrite', s => s.put(x)).catch(() => {}); }
  });
  box.addEventListener('change', e => { if (e.target === file) { addFiles(file.files).finally(() => { file.value = ''; }); } else if (e.target.dataset.s != null) { scope = e.target.value; edit(); } });
  finBind(body, () => okFin(eff().f) || finCur(), (f, done) => { put({ f }); if (done) edit(); });
  box.addEventListener('dragover', e => e.preventDefault());
  box.addEventListener('drop', e => { e.preventDefault(); if (!mat || (multi && !multi.size)) { toast(multi ? 'Сначала выберите детали' : 'Сначала выберите материал'); return; } addFiles(e.dataTransfer.files); });
  const pick = p => { const x = parts.find(y => y.p === p); if (x && multi) { if (viewer.selected) viewer.select(null); if (!multi.delete(x)) multi.add(x); paint(); edit(); } else if (x) open(p.mat, x); else toast('У фурнитуры материал не меняется'); };
  if (part) pick(part); if (!mat) list();
  lib('readonly', s => s.getAll()).then(a => { mine = (a || []).sort((x, y) => (x.id < y.id ? 1 : -1)); if (box.isConnected && mat) edit(); }).catch(() => {});
  return { close, pick };
}
