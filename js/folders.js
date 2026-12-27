// «Папки» (договоры) в «Моих работах»: несколько изделий под одной ссылкой ?fd=<код>.
// Для клиента изделия открываются только в 3D, для цеха (&f=1) — полностью. Таблица folders — backend/schema23.sql.
import { sb, session, getModel, modelByShare } from './backend.js';
import { prepare, esc, fmt } from './model.js';
import { applyTree } from './tree.js';
import { useModel, USE } from './useflags.js';
import { smetaRows } from './smeta.js';
import { thumbAttr, scanThumbs } from './thumbs.js';

const COLS = 'id,code,title,num,client,due,share_until,items,updated_at';
const api = {
  async list() { const { data, error } = await sb.from('folders').select(COLS).order('updated_at', { ascending: false }); if (error) throw new Error(error.message); return data || []; },
  async add(title) { const s = await session(); if (!s) throw new Error('Нужно войти'); const { data, error } = await sb.from('folders').insert({ owner: s.user.id, title }).select(COLS).single(); if (error) throw new Error(error.message); return data; },
  async save(id, ch) { const { error } = await sb.from('folders').update({ ...ch, updated_at: new Date().toISOString() }).eq('id', id); if (error) throw new Error(error.message); },
  async del(id) { const { error } = await sb.from('folders').delete().eq('id', id); if (error) throw new Error(error.message); },
};
const ruDate = d => d ? new Date(d).toLocaleDateString('ru-RU') : '';
const ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.500A1.500 1.500 0 0 1 4.500 5H9l2 2.500h8.500A1.500 1.500 0 0 1 21 9v9a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 18z"/></svg>';

// ---------------------------------------------------------------- общая спецификация по всем изделиям папки
// load — функции, отдающие { name, data }; модели тянем по одной, чтобы не перегружать связь
export async function commonSpec(items, prog, alive = () => true) {
  const all = new Map(), bad = [];
  for (let i = 0; i < items.length && alive(); i++) {
    prog(`Читаю изделие ${i + 1} из ${items.length}: ${items[i].name}`);
    try {
      const row = await items[i].load(); if (!row || !row.data) throw 0;
      const data = structuredClone(row.data); applyTree(data);
      for (const r of smetaRows(useModel(prepare(data), USE.doc))) {
        const g = r.kind === 'sheet' ? 'Листовые материалы' : r.kind === 'edge' ? 'Кромка' : r.group, k = g + '|' + r.key, a = all.get(k) || { g, name: r.name, art: r.art || '', unit: r.kind === 'sheet' ? 'м²' : r.kind === 'edge' ? 'м' : r.unit, q: 0, n: 0, in: [] };
        const q = r.kind === 'sheet' ? r.area : r.kind === 'edge' ? r.len : r.qty; a.q += q; if (r.kind === 'sheet') a.n += r.n; a.in.push([items[i].name, q]); all.set(k, a);
      }
    } catch { bad.push(items[i].name); }
    await new Promise(r => setTimeout(r));
  }
  return { rows: [...all.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru')), bad };
}
const ORDER = ['Листовые материалы', 'Кромка', 'Прочие материалы'];
export function specHtml({ rows, bad }) {
  const gs = [...new Set(rows.map(r => r.g))].sort((a, b) => (ORDER.indexOf(a) + 1 || 9) - (ORDER.indexOf(b) + 1 || 9));
  return gs.map(g => `<h3>${esc(g)}</h3><table class="tbl"><thead><tr><th>Наименование</th><th>Всего</th><th>По изделиям</th></tr></thead><tbody>${rows.filter(r => r.g === g).map(r =>
    `<tr><td>${esc(r.name)}${r.art ? `<br><small class="muted">арт. ${esc(r.art)}</small>` : ''}</td><td class="fd-q">${fmt(Math.round(r.q * 100) / 100)} ${esc(r.unit)}${r.n ? `<br><small class="muted">${r.n} дет.</small>` : ''}</td><td><small>${r.in.map(([n, q]) => `${esc(n)} — ${fmt(Math.round(q * 100) / 100)}`).join('<br>')}</small></td></tr>`).join('')}</tbody></table>`).join('')
    + (bad.length ? `<p class="warn">Не прочитались: ${bad.map(esc).join(', ')}</p>` : '') || '<p class="muted">Пусто.</p>';
}

// ---------------------------------------------------------------- «Мои работы»: полоса папок и кнопка «В папку» на карточках
export function foldersBar(host, mine, { dialog, closeDialog, toast, copyText, qrSvg, base }) {
  const byId = new Map(mine.map(m => [m.id, m])); let list = null;
  const link = (f, full) => `${base}?fd=${f.code}${full ? '&f=1' : ''}`, has = f => f.items.filter(id => byId.has(id));
  const fail = e => toast('Не сохранилось: ' + esc(e.message || e), 4000);
  const bar = () => {
    if (!list || !host.isConnected) return;
    host.innerHTML = `<b class="fd-h">Папки</b>${list.map(f => `<button type="button" class="fd-c" data-f="${f.id}">${ICO}<span>${esc(f.title || 'Без названия')}</span><em>${has(f).length}</em></button>`).join('')}<button type="button" class="fd-c new" data-new>＋ Новая папка</button>${list.length ? '' : '<small class="muted">Соберите изделия одного договора в папку и отправьте одной ссылкой.</small>'}`;
    decorate();
  };
  const decorate = () => { if (!list) return; document.querySelectorAll('#mGrid .mcard[data-id]').forEach(c => {
    let b = c.querySelector('.fdb'); if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'mbtn fdb'; b.dataset.act = 'fd'; c.querySelector('.mcard-acts').prepend(b); }
    const n = list.filter(f => f.items.includes(c.dataset.id)).length; b.classList.toggle('on', !!n); b.title = 'Положить в папку (договор)'; b.innerHTML = `${ICO}<span>В папку${n ? ' · ' + n : ''}</span>`;
  }); };
  const create = async (title, ids = []) => { const f = await api.add(title.slice(0, 120)); if (ids.length) { f.items = ids; await api.save(f.id, { items: ids }); } list.unshift(f); bar(); return f; };
  const ask = ids => dialog(`<h2>Новая папка</h2><p class="muted">Название напишите сами, например «Договор 125 · Кухня и прихожая».</p><div class="sh-add"><input id="fdN" maxlength="120" placeholder="Название папки"><button class="btn" id="fdGo">Создать</button></div>`, box => {
    const i = box.querySelector('#fdN'), go = box.querySelector('#fdGo'); i.focus(); i.onkeydown = e => { if (e.key === 'Enter') go.click(); };
    go.onclick = async () => { const t = i.value.trim(); if (!t) { i.focus(); return; } go.disabled = true; try { open(await create(t, ids)); } catch (e) { go.disabled = false; fail(e); } };
  });
  // выбор папок для одного изделия
  const pick = id => { if (!list.length) return ask([id]); dialog(`<h2>В какую папку?</h2><p class="muted">${esc(byId.get(id).name)}</p><div class="fd-pick">${list.map(f => `<label><input type="checkbox" data-f="${f.id}"${f.items.includes(id) ? ' checked' : ''}> ${esc(f.title || 'Без названия')}</label>`).join('')}</div><button class="btn ghost" id="fdNew">＋ Новая папка с этим изделием</button>`, box => {
    box.querySelector('#fdNew').onclick = () => ask([id]);
    box.querySelectorAll('[data-f]').forEach(c => c.onchange = async () => { const f = list.find(x => x.id === c.dataset.f), was = f.items; f.items = c.checked ? [...was.filter(x => x !== id), id] : was.filter(x => x !== id); try { await api.save(f.id, { items: f.items }); bar(); toast(c.checked ? '✓ Добавлено в папку' : 'Убрано из папки', 1500); } catch (e) { f.items = was; c.checked = !c.checked; fail(e); } });
  }); };
  // окно папки
  const open = f => dialog('<div class="fdlg" id="fdBox"></div>', box => {
    const el = box.querySelector('#fdBox'); let add = false, find = '', timer = 0, pend = {}, qr = null;
    const flush = async () => { clearTimeout(timer); const p = pend; pend = {}; if (!Object.keys(p).length) return; const st = el.querySelector('.fd-st'); try { await api.save(f.id, p); if (st) st.textContent = '✓ Сохранено'; bar(); } catch (e) { pend = { ...p, ...pend }; if (st) st.textContent = 'Не сохранилось: ' + (e.message || e); } };
    const save = ch => { Object.assign(f, ch); Object.assign(pend, ch); clearTimeout(timer); timer = setTimeout(flush, 500); };
    const items = () => { const l = has(f); el.querySelector('.fd-l').innerHTML = l.map((id, i) => { const m = byId.get(id); return `<div class="pfrow" data-id="${id}"><span class="pfn">${i + 1}</span><span class="pfth" ${thumbAttr(m)}></span><span class="pft"><b>${esc(m.name)}</b>${m.ord ? `<small>${esc(m.ord)}</small>` : ''}</span><span class="pfa"><button data-a="up" title="Выше">↑</button><button data-a="down" title="Ниже">↓</button><button data-a="del" title="Убрать из папки">✕</button></span></div>`; }).join('') || '<p class="muted">Пока пусто. Нажмите «Добавить изделия».</p>'; scanThumbs(el.querySelector('.fd-l'), ''); };
    const picks = () => { const q = find.trim().toLowerCase(); el.querySelector('.fd-pick').innerHTML = mine.filter(m => !q || (m.name + ' ' + (m.ord || '')).toLowerCase().includes(q)).slice(0, 200).map(m => `<label><input type="checkbox" data-m="${m.id}"${f.items.includes(m.id) ? ' checked' : ''}> ${esc(m.name)}${m.ord ? ` <small class="muted">${esc(m.ord)}</small>` : ''}</label>`).join('') || '<p class="muted">Ничего не найдено.</p>'; };
    const day = f.share_until ? new Date(new Date(f.share_until).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '';
    el.innerHTML = `<input class="fd-t" data-k="title" maxlength="120" value="${esc(f.title)}" placeholder="Название папки"><small class="fd-st muted"></small>
      <div class="fd-f"><label>Номер договора<input data-k="num" maxlength="60" value="${esc(f.num)}"></label><label>Клиент<input data-k="client" maxlength="120" value="${esc(f.client)}"></label><label>Срок сдачи<input type="date" data-k="due" value="${f.due || ''}"></label><label>Ссылка работает до<input type="date" data-k="share_until" value="${day}"></label></div>
      <p class="muted small">Всё это видно по ссылке. Срок ссылки пустой — работает всегда.</p>
      <div class="fd-l pflist"></div><button class="btn sm ghost" data-a="add">＋ Добавить изделия</button><div class="fd-ad" hidden><input class="fd-s" placeholder="Поиск по названию"><div class="fd-pick"></div></div>
      <h3>Одна ссылка на всю папку</h3><div class="fd-b"><button class="btn sm grad" data-a="c">Ссылка клиенту</button><button class="btn sm" data-a="w">Ссылка цеху</button><button class="btn sm ghost" data-a="qr">QR-код</button><a class="btn sm ghost" target="_blank" rel="noopener" href="${link(f)}">Открыть</a></div>
      <p class="muted small">Клиент увидит изделия только в 3D, цех — с чертежами и документами. Сметы по ссылке не видно.</p><div class="fd-qr" hidden></div>
      <h3>По всем изделиям</h3><button class="btn sm" data-a="spec">Общая спецификация</button><div class="fd-sp"></div>
      <p class="fd-del"><button class="btn sm ghost" data-a="rm">Удалить папку</button> <small class="muted">изделия останутся в «Моих работах»</small></p>`;
    items();
    el.querySelectorAll('[data-k]').forEach(i => i.oninput = () => { const k = i.dataset.k, v = i.value; save({ [k]: k === 'due' ? v || null : k === 'share_until' ? (v ? new Date(v + 'T23:59:59').toISOString() : null) : v }); });
    el.querySelector('.fd-s').oninput = e => { find = e.target.value; picks(); };
    el.addEventListener('change', e => { const m = e.target.dataset && e.target.dataset.m; if (!m) return; save({ items: e.target.checked ? [...f.items.filter(x => x !== m), m] : f.items.filter(x => x !== m) }); items(); });
    el.addEventListener('click', async e => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, r = b.closest('.pfrow');
      if (r) { const l = has(f), i = l.indexOf(r.dataset.id); l.splice(i, 1); if (a === 'up') l.splice(Math.max(0, i - 1), 0, r.dataset.id); if (a === 'down') l.splice(i + 1, 0, r.dataset.id); save({ items: l }); items(); if (add) picks(); return; }
      if (a === 'add') { add = !add; el.querySelector('.fd-ad').hidden = !add; if (add) picks(); }
      if (a === 'c' || a === 'w') { await flush(); await copyText(link(f, a === 'w')); toast(a === 'w' ? '✓ Ссылка для цеха скопирована' : '✓ Ссылка для клиента скопирована'); }
      if (a === 'qr') { const q = el.querySelector('.fd-qr'); qr = qr === 'c' ? 'w' : qr === 'w' ? null : 'c'; q.hidden = !qr; if (qr) q.innerHTML = `${qrSvg(link(f, qr === 'w'))}<span>${qr === 'w' ? 'Для цеха' : 'Для клиента'}<br><small class="muted">Нажмите «QR-код» ещё раз — ${qr === 'w' ? 'скрыть' : 'код для цеха'}</small></span>`; }
      if (a === 'spec') { b.disabled = true; const sp = el.querySelector('.fd-sp'); const res = await commonSpec(has(f).map(id => ({ name: byId.get(id).name, load: () => getModel(id) })), t => { sp.innerHTML = `<p class="muted">${esc(t)}</p>`; }, () => el.isConnected); sp.innerHTML = specHtml(res); b.disabled = false; }
      if (a === 'rm') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Точно удалить папку?'; return; } try { clearTimeout(timer); pend = {}; await api.del(f.id); list = list.filter(x => x !== f); bar(); closeDialog(); toast('Папка удалена'); } catch (x) { fail(x); } }
    });
  });
  host.onclick = e => { const n = e.target.closest('[data-new]'), c = e.target.closest('[data-f]'); if (n) ask([]); else if (c) open(list.find(f => f.id === c.dataset.f)); };
  api.list().then(l => { list = l; bar(); }).catch(() => { host.hidden = true; });
  return { decorate, click: e => { const b = e.target.closest('[data-act=fd]'); if (!b) return false; pick(b.closest('.mcard').dataset.id); return true; } };
}

// ---------------------------------------------------------------- страница по ссылке ?fd=<код>
export async function folderPage(root, code, full, { icon, applyBrand, dots }) {
  root.hidden = false; root.innerHTML = `<div class="doc"><div class="loading" style="position:static;padding:80px">${dots}</div></div>`;
  let d = null, net = false; try { const r = await sb.rpc('folder_by_code', { p_code: code }); if (r.error) net = true; d = r.data; } catch { net = true; }
  if (!d || d.expired) { root.innerHTML = `<div class="doc empty"><h1>${net ? 'Папка не открылась' : d ? 'Срок ссылки закончился' : 'Папка не найдена'}</h1><p class="muted">${net ? 'Проверьте интернет и обновите страницу.' : 'Попросите у отправителя новую ссылку.'}</p><p><a href="./">← На главную</a></p></div>`; return; }
  const items = d.items || []; document.title = (d.title || 'Папка') + ' — KONTUR'; if (d.brand || d.logo) applyBrand({ brand: d.brand, logo: d.logo });
  const live = items.filter(m => m.code), info = [d.num && 'Договор № ' + d.num.replace(/^\s*№\s*/, ''), d.client && 'Клиент: ' + d.client, d.due && 'Срок сдачи: ' + ruDate(d.due + 'T12:00')].filter(Boolean);
  root.innerHTML = `<div class="doc pfpage fdpage"><div class="homehead"><div><small>${esc(d.author || '')}</small><h1>${esc(d.title || 'Папка')}</h1>${info.length ? `<p class="fd-i">${info.map(esc).join(' · ')}</p>` : ''}</div><span class="muted">${items.length} изд.</span>${full && live.length ? '<span class="sp"></span><button class="btn sm noprint" id="fdSpec">Общая спецификация</button>' : ''}</div>
    ${items.length ? `<div class="mlist">${items.map(m => `<div class="mcard"><${m.code ? `a href="?s=${encodeURIComponent(m.code)}${full ? '&f=1' : ''}"` : 'div'} class="mcard-link">${m.thumb ? `<span class="mth"><img src="${esc(m.thumb)}" alt="" loading="lazy"></span>` : `<span class="mi">${icon}</span>`}<b>${esc(m.name)}</b><small>${m.ord ? esc(m.ord) + ' · ' : ''}${m.parts ? m.parts + ' дет. · ' : ''}${m.code ? (full ? 'открыть' : 'открыть в 3D') : 'срок ссылки закончился'}</small></${m.code ? 'a' : 'div'}></div>`).join('')}</div>` : '<p class="muted">В папке пока нет изделий.</p>'}<div class="fd-sp" id="fdSp"></div></div>`;
  const b = root.querySelector('#fdSpec'), sp = root.querySelector('#fdSp');
  if (b) b.onclick = async () => { b.disabled = true; sp.scrollIntoView({ behavior: 'smooth' }); const r = await commonSpec(live.map(m => ({ name: m.name, load: () => modelByShare(m.code) })), t => { sp.innerHTML = `<p class="muted">${esc(t)}</p>`; }); sp.innerHTML = `<div class="dochead"><h2>Общая спецификация</h2><button onclick="print()">Печать</button></div>` + specHtml(r); b.disabled = false; };
}
