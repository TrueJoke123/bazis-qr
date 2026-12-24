// «Управление → Анализ ошибок»: отчёты агента, исключения, настройки проверок и сообщений.
import { DEFAULT_CFG, normCfg, exKey } from './analysis.js';
import { RULES } from './rulesver.js';

// ---------------------------------------------------------------- вкладка «Управление → Анализ ошибок»
const REP = 'analysis_report', CFG = 'analysis', AGENT = 'agent', DAY = 864e5;
const SRC = { pro100: 'PRO100', sketchup: 'SketchUp' };
// site_settings 'analysis_report' читают все: там только исключения (x) и даты просьб (asked). Сами ошибки — в закрытой model_checks.
const normRep = r => ({ x: { ...((r && r.x) || {}) }, asked: { ...((r && r.asked) || {}) } });
// Отчёты агента: { id: { t, src, e, k, fail, st, notice, seen, rules } }.
async function loadChecks(api) {
  const { data, error } = await api.sb.from('model_checks').select('model_id,state,checked_at,rules,src,fail,notice_at,seen_at,e:report->e').limit(5000);
  if (error) throw new Error(error.message);
  return Object.fromEntries(data.map(r => [r.model_id, { t: r.checked_at, src: r.src || '', e: r.e || [], fail: r.fail, st: r.state, notice: r.notice_at, seen: r.seen_at, rules: r.rules }]));
}
const loadRep = async api => { const [r, m] = await Promise.all([api.getSetting(REP).catch(() => null), loadChecks(api)]); return { ...normRep(r), m }; };
// Сколько моделей с неисключёнными ошибками (значок на вкладке).
export async function analysisCount(api, models) {
  const rep = await loadRep(api), ids = new Set(models.map(m => m.id));
  return Object.entries(rep.m).filter(([id, r]) => ids.has(id) && r.e.some(e => !rep.x[exKey(id, e)])).length;
}

// ctx: { api, users, models, me, esc, toast, popWin }
export async function drawAnalysis(box, ctx) {
  const { api, users, models, esc, toast } = ctx;
  box.innerHTML = '<p class="muted" style="margin:18px 0">Загрузка…</p>';
  let cfg = normCfg(await api.getSetting(CFG).catch(() => null));
  let rep, ag = { on: true, notify: 'off', ...(await api.getSetting(AGENT).catch(() => null) || {}) };
  try { rep = await loadRep(api); } catch (x) { box.innerHTML = `<p class="err">Отчёты агента не открылись: ${esc(x.message || x)}</p>`; return; }
  const login = id => (users.find(u => u.id === id) || {}).login || '—';
  const byId = new Map(models.map(m => [m.id, m]));
  const fmt = t => t ? new Date(t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '—';
  const cname = c => (cfg.checks[c] && cfg.checks[c].name) || c;
  let showEx = false;
  const rowsOf = (pred = () => true) => {
    const out = [];
    for (const [id, r] of Object.entries(rep.m)) {
      const m = byId.get(id); if (!m || !pred(m, r)) continue;
      const e = (r.e || []).filter(x => cfg.checks[x.c] && cfg.checks[x.c].on !== false).map(x => ({ ...x, ex: !!rep.x[exKey(id, x)] }));
      const live = e.filter(x => !x.ex);
      if (live.length || (showEx && e.length) || r.fail) out.push({ id, m, r, e: showEx ? e : live, live });
    }
    return out.sort((a, b) => String(b.m.updated_at).localeCompare(String(a.m.updated_at)));
  };
  const errHTML = (id, x) => `<li class="${x.ex ? 'ex' : ''}"><b>${esc(cname(x.c))}</b> — ${esc(x.t || '')}${x.n && x.n.length ? ` <span class="muted">· детали № ${esc(x.n.slice(0, 15).join(', '))}${x.n.length > 15 ? '…' : ''}</span>` : ''}${x.s && x.s.length ? ` <span class="muted">· ${esc(x.s.join('; '))}</span>` : ''}
    <button class="btn sm ghost" data-ex="${esc(exKey(id, x))}" data-v="${x.ex ? 0 : 1}" type="button" title="${x.ex ? 'Снова считать ошибкой' : 'Не ошибка — больше не показывать'}">${x.ex ? 'Вернуть' : 'Исключить'}</button></li>`;
  const table = rows => rows.length ? `<table class="tbl anlist"><thead><tr><th>Пользователь</th><th>Модель</th><th>Найденные ошибки</th><th></th></tr></thead><tbody>
    ${rows.map(({ id, m, r, e, live }) => `<tr><td><b>${esc(login(m.owner))}</b></td>
      <td><a href="./?id=${esc(id)}" target="_blank" rel="noopener">${esc(m.name || 'Без названия')}</a>${m.ord ? `<br><small class="muted">${esc(m.ord)}</small>` : ''}
        <br><small class="muted">выгружена ${fmt(m.updated_at)}${r.src ? ' · ' + esc(SRC[r.src] || r.src) : ''}${rep.asked[id] ? ' · просили исправить ' + fmt(rep.asked[id]) : ''}${r.notice ? ' · агент написал ' + fmt(r.notice) + (r.seen ? ', прочитано' : ', не прочитано') : ''}</small></td>
      <td>${r.fail ? `<p class="err">Не удалось проверить: ${esc(r.fail)}</p>` : ''}<ul class="anerr">${e.map(x => errHTML(id, x)).join('')}</ul></td>
      <td class="anbtn"><button class="btn sm" data-rep="${esc(id)}" type="button">Отчёт по деталям</button>
        <button class="btn sm" data-talk="${esc(id)}" type="button">Связаться с пользователем</button>
        ${live.length ? `<button class="btn sm grad" data-fix="${esc(id)}" type="button">Исправить ошибки</button>` : ''}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">Ошибок не найдено.</p>';
  const waiting = () => models.filter(m => !rep.m[m.id] || ['queued', 'run'].includes(rep.m[m.id].st)).length;
  // Пока очередь не пуста — обновлять счётчик; таблицу перерисовать в конце.
  let timer = 0;
  const watch = () => { clearTimeout(timer); timer = setTimeout(async () => {
    if (!box.isConnected || !ag.on) return;
    try { rep = await loadRep(api); } catch { return; }
    const n = waiting(), p = box.querySelector('#anProg'); if (n) { if (p) p.textContent = 'Осталось проверить: ' + n; watch(); } else draw();
  }, 5000); };
  const draw = () => {
    const checked = models.filter(m => rep.m[m.id] && rep.m[m.id].t).length, stale = waiting();
    const last = Object.values(rep.m).filter(r => r.t).sort((a, b) => b.t.localeCompare(a.t))[0], oldRules = last && last.rules && last.rules !== RULES;
    const day = rowsOf(m => Date.now() - new Date(m.updated_at).getTime() < DAY);
    const all = rowsOf();
    box.innerHTML = `<div class="admmsg anbox">
      <section class="folder"><h2>Анализ ошибок</h2>
        <p class="muted">Агент на сервере сам проверяет каждую новую и перевыгруженную модель — сайт открывать не нужно. Ищет: ${Object.values(cfg.checks).filter(c => c.on !== false).map(c => '«' + esc(c.name) + '»').join(', ')} и считает пункты «Анализа модели».</p>
        <p class="mtstate">${ag.on ? 'Агент работает' : '<b>Агент выключен</b>'} · проверено ${checked} из ${models.length} моделей${stale ? ` · в очереди: ${stale}` : ''} · последняя проверка: ${fmt(last && last.t)}</p>
        ${oldRules ? '<p class="muted">Правила на сайте новее, чем у агента: функцию agent нужно обновить в Supabase.</p>' : ''}
        <div class="frow"><button class="btn" id="anAll" type="button">Проверить все заново</button><span class="sp"></span><span class="muted" id="anProg"></span></div>
        <label class="chk"><input type="checkbox" id="agOn"${ag.on ? ' checked' : ''}> Агент включён</label>
        <label class="agsel">Кому агент пишет об ошибках <select id="agNt">${[['off', 'Никому'], ['admins', 'Только админам (проба)'], ['all', 'Всем владельцам моделей']].map(([v, t]) => `<option value="${v}"${ag.notify === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <p class="hint">Сообщение приходит один раз после новой выгрузки и только о том, о чём ещё не писали. Кнопка «Проверить» сообщений не шлёт. <button class="btn sm" id="agEx" type="button">Пример сообщения</button></p>
      </section>
      <section class="folder"><h2>Отчёт за сутки <small class="muted">${day.length ? 'моделей с ошибками: ' + day.length : ''}</small></h2>
        <p class="muted">Модели, выгруженные за последние 24 часа. «Исправить всё» отправит каждому их владельцу сообщение со списком ошибок и тем, как перевыгрузить модель.</p>
        ${day.length ? `<div class="frow"><span class="sp"></span><button class="btn grad" id="anFixAll" type="button">Исправить всё (${day.length})</button></div>` : ''}
        ${table(day)}
      </section>
      <section class="folder"><h2>Все модели с ошибками <small class="muted">${all.length}</small></h2>
        <label class="chk"><input type="checkbox" id="anEx"${showEx ? ' checked' : ''}> Показать исключённые</label>
        ${table(all)}
      </section>
      <section class="folder"><h2>Настройка проверок</h2>
        <p class="muted">Выключенная проверка не показывается в отчёте. «Как исправить» уходит пользователю по кнопке «Исправить ошибки».</p>
        ${Object.entries(cfg.checks).map(([k, c]) => `<div class="ancfg" data-k="${esc(k)}">
          <label class="chk"><input type="checkbox" data-f="on"${c.on !== false ? ' checked' : ''}> <input data-f="name" value="${esc(c.name || '')}" maxlength="120"></label>
          <textarea data-f="fix" rows="2" maxlength="600" placeholder="Как исправить">${esc(c.fix || '')}</textarea></div>`).join('')}
        <details><summary>Какие детали считать фасадами</summary>
          <label>Фасад, если в названии есть <input id="anFac" value="${esc(cfg.facade)}"></label>
          <label>Но не считать, если есть <input id="anSkip" value="${esc(cfg.facadeSkip)}"></label>
          <p class="hint">Через «|» — любое из слов. Например: фасад|двер|створк.</p></details>
        <div class="frow"><button class="btn" id="anReset" type="button">Как было</button><span class="sp"></span><button class="btn grad" id="anSave" type="button">Сохранить</button></div>
      </section></div>`;
    const q = s => box.querySelector(s);
    q('#anEx').onchange = e => { showEx = e.target.checked; draw(); };
    const setAg = async p => { const v = { ...ag, ...p }; try { await api.setSetting(AGENT, v); ag = v; toast('✓ Сохранено'); } catch (x) { toast('Ошибка: ' + (x.message || x)); } draw(); };
    q('#agOn').onchange = e => setAg({ on: e.target.checked });
    q('#agNt').onchange = e => { if (e.target.value === 'all' && !confirm('Агент начнёт сам писать всем владельцам о моделях, которые они выгрузят с этого момента. Включить?')) { e.target.value = ag.notify; return; } setAg({ notify: e.target.value }); };
    q('#agEx').onclick = async () => {
      const r = all.find(x => new Set(x.live.map(e => e.c)).size > 1) || all[0]; if (!r) { toast('Моделей с ошибками нет'); return; }
      const A = await import('./agent.js'); A.showNotice({ row: { model_id: r.id, src: r.r.src, e: r.live, name: r.m.name }, cfg, esc, popWin: ctx.popWin, preview: true });
    };
    q('#anAll').onclick = async () => {
      if (!confirm('Проверить все модели заново? Владельцам ничего не придёт.')) return;
      const { error } = await api.sb.rpc('agent_recheck', { p_model: null });
      if (error) { toast('Ошибка: ' + error.message); return; }
      rep = await loadRep(api); draw(); watch();
    };
    box.querySelectorAll('[data-rep]').forEach(b => b.onclick = async () => { const A = await import('./agent.js'), m = byId.get(b.dataset.rep); A.openReport({ api, id: m.id, name: m.name, esc, toast, popWin: ctx.popWin }); });
    box.querySelectorAll('[data-ex]').forEach(b => b.onclick = async () => {
      if (b.dataset.v === '1') rep.x[b.dataset.ex] = 1; else delete rep.x[b.dataset.ex];
      try { const cur = normRep(await api.getSetting(REP)); cur.x = rep.x; await api.setSetting(REP, cur); rep = { ...cur, m: rep.m }; draw(); } catch (x) { toast('Ошибка: ' + (x.message || x)); }
    });
    box.querySelectorAll('[data-talk]').forEach(b => b.onclick = () => talk(b.dataset.talk));
    box.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => fix([b.dataset.fix]));
    if (q('#anFixAll')) q('#anFixAll').onclick = () => fix(day.map(r => r.id));
    q('#anSave').onclick = async () => {
      const c = { checks: {}, facade: q('#anFac').value.trim() || DEFAULT_CFG.facade, facadeSkip: q('#anSkip').value.trim() };
      box.querySelectorAll('.ancfg').forEach(d => { c.checks[d.dataset.k] = { on: d.querySelector('[data-f=on]').checked, name: d.querySelector('[data-f=name]').value.trim() || cname(d.dataset.k), fix: d.querySelector('[data-f=fix]').value.trim() }; });
      try { await api.setSetting(CFG, c); cfg = normCfg(c); toast('✓ Настройки проверок сохранены'); draw(); } catch (x) { toast('Ошибка: ' + (x.message || x)); }
    };
    q('#anReset').onclick = () => { if (confirm('Вернуть стандартные названия, тексты и слова для фасадов?')) { cfg = normCfg(null); draw(); toast('Нажмите «Сохранить», чтобы оставить так'); } };
  };
  // Окно сообщения пользователю (уходит через «Сообщения администрации» только ему).
  const dialog = (title, owner, text, after) => {
    const el = ctx.popWin('anPop', 'kmsg anpop', `<h3>${esc(title)}</h3>
      <p class="muted">Получатель: <b>${esc(login(owner))}</b>. Сообщение всплывёт у него на сайте (сразу, если он сейчас на сайте, иначе — при входе в течение 7 дней).</p>
      <input id="anT" maxlength="120" value="Сообщение от администрации KONTUR">
      <textarea id="anB" rows="9" maxlength="2000">${esc(text.slice(0, 2000))}</textarea>
      <div class="frow"><button class="btn" data-close type="button">Отмена</button><span class="sp"></span><button class="btn grad" id="anSend" type="button">Отправить</button></div>`);
    el.querySelector('#anSend').onclick = async () => {
      const body = el.querySelector('#anB').value.trim(); if (!body) return;
      el.querySelector('#anSend').disabled = true;
      try { await api.sendBroadcast({ title: el.querySelector('#anT').value.trim(), body, onlyTo: owner }); el.remove(); toast('✓ Сообщение отправлено'); if (after) await after(); }
      catch (x) { toast('Ошибка: ' + (x.message || x)); el.querySelector('#anSend').disabled = false; }
    };
  };
  const errText = id => {
    const r = rep.m[id], seen = new Set();
    const live = (r.e || []).filter(x => cfg.checks[x.c] && cfg.checks[x.c].on !== false && !rep.x[exKey(id, x)]);
    const lines = live.map(x => '• ' + cname(x.c) + (x.t ? ': ' + x.t : '') + (x.n && x.n.length ? ' (детали № ' + x.n.slice(0, 10).join(', ') + ')' : ''));
    const fixes = live.filter(x => !seen.has(x.c) && seen.add(x.c)).map(x => cfg.checks[x.c].fix).filter(Boolean);
    return { lines, fixes, src: r.src };
  };
  const howTo = src => src === 'pro100' ? 'Откройте проект в PRO100 и выгрузите его ещё раз через плагин KONTUR — модель обновится по той же ссылке.'
    : src === 'sketchup' ? 'Откройте модель в SketchUp и загрузите её на сайт ещё раз.'
    : 'Откройте модель в Базисе и запустите скрипт KONTUR_Выгрузка ещё раз — модель обновится по той же ссылке, QR-коды останутся прежними.';
  const talk = id => {
    const m = byId.get(id), { lines } = errText(id);
    dialog('Связаться с пользователем', m.owner, `Здравствуйте! Пишем по вашей модели «${m.name}»${lines.length ? ' на сайте KONTUR. Мы заметили:\n' + lines.join('\n') : '.'}\n\n`);
  };
  const markAsked = async ids => {
    const cur = normRep(await api.getSetting(REP)), t = new Date().toISOString();
    for (const id of ids) cur.asked[id] = t;
    await api.setSetting(REP, cur); rep = { ...cur, m: rep.m }; draw();
  };
  const fix = ids => {
    // По одному сообщению на владельца: все его модели с ошибками сразу.
    const own = new Map();
    for (const id of ids) { const m = byId.get(id); if (m) (own.get(m.owner) || own.set(m.owner, []).get(m.owner)).push(id); }
    const textOf = list => {
      const parts = list.map(id => { const m = byId.get(id), t = errText(id); return { m, ...t }; }).filter(x => x.lines.length);
      const fixes = [...new Set(parts.flatMap(x => x.fixes))], srcs = [...new Set(parts.map(x => x.src || ''))];
      return `Здравствуйте! На сайте KONTUR в ${parts.length > 1 ? 'ваших моделях' : 'вашей модели'} найдены ошибки:\n\n` +
        parts.map(x => `«${x.m.name}»${x.m.ord ? ' (' + x.m.ord + ')' : ''}:\n${x.lines.join('\n')}`).join('\n\n') +
        `\n\nКак исправить:\n${fixes.map(f => '— ' + f).join('\n')}\n— ${srcs.map(howTo).join('\n— ')}`;
    };
    if (own.size === 1) { const [[owner, list]] = [...own]; dialog('Исправить ошибки', owner, textOf(list), () => markAsked(list)); return; }
    if (!confirm(`Отправить сообщения ${own.size} пользователям (каждому — про его модели)?`)) return;
    (async () => {
      let ok = 0;
      for (const [owner, list] of own) {
        try { await api.sendBroadcast({ title: 'Ошибки в моделях — KONTUR', body: textOf(list).slice(0, 2000), onlyTo: owner }); ok++; } catch { /* дальше */ }
      }
      toast(`✓ Отправлено сообщений: ${ok} из ${own.size}`);
      await markAsked(ids).catch(() => {});
    })();
  };
  draw();
  if (waiting()) watch();
}
