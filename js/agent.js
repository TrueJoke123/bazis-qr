// Окна серверного агента: сообщение владельцу об ошибках в модели, подробный отчёт по деталям
// и «Сделать анимацию на сайте». Сам агент — backend/functions/agent, отчёты — таблица model_checks (schema20.sql).
import { normCfg, animGaps, exKey } from './analysis.js';
import { LIST } from './check.js';

const HOW = { bend: 1, mill: 1, tex: 1, hw: 1 };
const again = src => src === 'pro100' ? 'Откройте проект в PRO100 и выгрузите его ещё раз через плагин KONTUR.' : src === 'sketchup' ? 'Исправьте модель в SketchUp и загрузите её на сайт ещё раз.' : '';
const WARN = 'Анимация, сделанная на сайте, будет только на сайте: в файле Базиса она не появится, для Базиса её нужно задать в самом Базисе.';
const HAND = 'в «Объектах» нажмите ⇥ у блока с ящиком';
const names = e => { const l = [...new Set((e.d || []).map(d => d.p || 'без названия'))]; return l.slice(0, 5).join('; ') + (l.length > 5 ? ` и ещё ${l.length - 5}` : ''); };

// Ошибки одного вида вместе + как исправить. one — короткий вид для сообщения.
function groupsHTML(e, src, cfg, esc, { one, id, canFix, pick } = {}) {
  const by = new Map(); for (const x of e) (by.get(x.c) || by.set(x.c, []).get(x.c)).push(x);
  return [...by].map(([c, list]) => {
    const k = cfg.checks[c] || { name: c, fix: '' };
    const fix = c === 'anim' && list[0].old
      ? `<p><b>Как исправить.</b> Выгрузите модель заново последней версией скрипта KONTUR: анимация из Базиса перейдёт сама. Если в Базисе её нет: ${esc(k.fix)}</p><p class="muted">До этого сайт открывает двери и ящики по догадке. Движение можно поправить в карточке детали, но только на сайте.</p>`
      : c === 'anim'
      ? `${src ? '' : `<p><b>Как исправить.</b> ${esc(k.fix)}</p>`}
         <p><b>${src ? 'Как исправить.' : 'Или на сайте.'}</b> Сайт сам определит сторону открывания, вам останется проверить и сохранить. <span class="agwarn">${WARN}</span></p>
         ${canFix ? `<a class="btn sm grad" href="./?id=${encodeURIComponent(id)}&fixanim=1" data-go>Сделать анимацию на сайте</a>` : ''}`
      : `<p><b>Как исправить.</b> ${esc(HOW[c] && again(src) || k.fix)}</p>`;
    return `<section class="aggrp"><h4>${esc(k.name)}</h4>${list.map(x => `<p>${esc(x.t)}${one && x.d && x.d.length ? `<br><small class="muted">${esc(names(x))}</small>` : ''}</p>
      ${!one && x.d && x.d.length ? `<ul class="agdet">${x.d.map(d => `<li>${d.n != null ? (pick ? `<button type="button" data-n="${+d.n}" title="Показать на модели">№ ${+d.n}</button>` : `<b>№ ${+d.n}</b>`) : ''} ${esc(d.p || '')}${d.o ? ` <span class="muted">${esc(d.o)}</span>` : ''}${d.b ? ` <small class="muted">${esc(d.b)}</small>` : ''}</li>`).join('')}${x.k > x.d.length ? `<li class="muted">и ещё ${x.k - x.d.length}</li>` : ''}</ul>` : ''}`).join('')}${fix}</section>`;
  }).join('');
}

// Сообщение владельцу. preview — пример для админа.
export function showNotice({ row, cfg, esc, popWin, preview, onSeen }) {
  cfg = normCfg(cfg); const id = row.model_id;
  const el = popWin('agentPop', 'kmsg agmsg', `<div class="kmsg-h"><span class="kmsg-ic">!</span><b>Проверка модели</b></div>
    <h3>${esc(row.name || 'Модель')}</h3>
    <p>Сайт проверил вашу модель и нашёл то, что стоит исправить:</p>
    ${groupsHTML(row.e, row.src, cfg, esc, { one: true, id, canFix: true })}
    <div class="frow"><a class="btn" href="./?id=${encodeURIComponent(id)}&agent=1" data-go>Отчёт по деталям</a><span class="sp"></span><button class="btn grad" data-close>${preview ? 'Закрыть пример' : 'Понятно'}</button></div>`, onSeen);
  el.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', async ev => {
    if (preview) { a.target = '_blank'; return; }
    ev.preventDefault(); if (onSeen) await Promise.race([onSeen(), new Promise(r => setTimeout(r, 1500))]); location.href = a.href;
  }));
  return el;
}

let asked = 0, busy = false;
// Есть ли непрочитанное сообщение агента (не чаще раза в две минуты).
export async function checkNotice({ api, me, esc, popWin }) {
  if (busy || !me || Date.now() - asked < 110000 || document.querySelector('.kpop')) return;
  busy = true; asked = Date.now();
  try {
    const { data } = await api.sb.from('model_checks').select('model_id,src,e:report->e,models!inner(name,owner)').eq('models.owner', me.id)
      .not('notice_at', 'is', null).is('seen_at', null).order('notice_at').limit(1);
    const r = data && data[0]; if (!r) return;
    const [cfg, rep] = await Promise.all([api.getSetting('analysis').catch(() => null), api.getSetting('analysis_report').catch(() => null)]);
    const seen = () => api.sb.rpc('agent_seen', { p_model: r.model_id }).then(() => { asked = 0; });
    const e = live(r.model_id, r.e, cfg, rep); if (!e.length) { await seen(); return; }
    if (document.querySelector('.kpop')) { asked = 0; return; }
    showNotice({ row: { model_id: r.model_id, src: r.src, e, name: r.models.name }, cfg, esc, popWin, onSeen: seen });
  } catch { /* нет связи — в следующий раз */ } finally { busy = false; }
}
const live = (id, e, cfg, rep) => { const c = normCfg(cfg).checks, x = (rep && rep.x) || {}; return (e || []).filter(i => c[i.c] && c[i.c].on !== false && !x[exKey(id, i)]); };

// Отчёт по деталям. pick(n) — показать деталь на модели (если открыта она же).
export async function openReport({ api, id, name, esc, toast, popWin, pick }) {
  const load = async () => { const { data, error } = await api.sb.from('model_checks').select('state,checked_at,src,fail,report').eq('model_id', id).maybeSingle(); if (error) throw new Error(error.message); return data; };
  let r, cfg, rep;
  try { [r, cfg, rep] = await Promise.all([load(), api.getSetting('analysis').catch(() => null), api.getSetting('analysis_report').catch(() => null)]); }
  catch (x) { toast('Отчёт не открылся: ' + (x.message || x)); return; }
  cfg = normCfg(cfg);
  const e = live(id, r && r.report && r.report.e, cfg, rep), k = (r && r.report && r.report.k) || {}, wait = !r || r.state === 'queued' || r.state === 'run';
  const btn = n => pick ? `<button type="button" data-n="${+n}">№ ${+n}</button>` : `№ ${+n}`;
  const el = popWin('agentRep', 'anpop agrep', `<h3>Проверка модели «${esc(name || '')}»</h3>
    <p class="muted">${wait ? 'Модель ждёт проверки, обычно это занимает до минуты.' : 'Проверено ' + new Date(r.checked_at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</p>
    ${r && r.fail ? `<p class="err">${esc(r.fail)}</p>` : ''}
    ${e.length ? groupsHTML(e, r.src, cfg, esc, { id, canFix: true, pick }) : !wait && !(r && r.fail) ? '<p>✓ Анимация, профиль, фурнитура, гнутые детали, фрезеровки и текстуры в порядке.</p>' : ''}
    ${Object.keys(k).length ? `<details><summary>Пункты «Анализа модели»</summary><p class="muted">Подсказки по конструкции. Часть может быть сделана так намеренно.</p>${LIST.filter(l => k[l[0]] && k[l[0]].n).map(([key, nm, tip]) => `<details><summary>${esc(nm)}: ${k[key].n}</summary><p class="muted">${esc(tip)}</p><ul class="agdet">${k[key].i.map(x => `<li>${x.p.map(btn).join(' ')} ${esc(x.t)}</li>`).join('')}${k[key].n > k[key].i.length ? `<li class="muted">и ещё ${k[key].n - k[key].i.length}</li>` : ''}</ul></details>`).join('') || '<p>Замечаний нет.</p>'}</details>` : ''}
    <div class="frow"><button class="btn" id="agRe" type="button">Проверить заново</button><span class="sp"></span><button class="btn grad" data-close type="button">Закрыть</button></div>`);
  el.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { el.remove(); pick(+b.dataset.n); });
  el.querySelector('#agRe').onclick = async ev => {
    ev.target.disabled = true; ev.target.textContent = 'Проверяю…';
    const { error } = await api.sb.rpc('agent_recheck', { p_model: id });
    if (error) { toast('Ошибка: ' + error.message); ev.target.disabled = false; return; }
    for (let i = 0; i < 12 && el.isConnected; i++) {
      await new Promise(s => setTimeout(s, 2500));
      const n = await load().catch(() => null); if (n && (n.state === 'done' || n.state === 'fail')) { if (el.isConnected) openReport({ api, id, name, esc, toast, popWin, pick }); return; }
    }
    if (el.isConnected) toast('Модель в очереди, загляните через несколько минут');
  };
}

// «Сделать анимацию на сайте»: добавляет движение только там, где его нет, показывает и ждёт «Сохранить».
export async function fixAnim({ model, viewer, api, toast, save }) {
  const old = document.getElementById('agFix'); if (old) old.remove();
  const cfg = normCfg(await api.getSetting('analysis').catch(() => null)), gaps = animGaps(model, cfg, null), added = new Set();
  let doors = 0, boxes = 0, left = 0;
  for (const b of gaps.drawers) {
    if (b.parts.some(p => viewer.moverOf(p))) continue;
    const ms = viewer.makeDrawers(b.parts, b.path); boxes += ms.length; for (const m of ms) added.add(m);
  }
  for (const p of gaps.doors) {
    if (viewer.moverOf(p)) continue;                          // уже едет вместе с другой деталью или сделано раньше
    if (/ящ|drawer/i.test(p.name || '')) { left++; continue; }  // фасад ящика без своего блока: какие детали едут с ним, знает только человек
    const f = viewer.manualInfo(p); if (!f || !f.front) continue;
    viewer.setManual(p, { side: f.side, deg: 90, open: true }); const m = viewer.moverOf(p); if (m) { added.add(m); doors++; }
  }
  if (!added.size) { toast(left ? 'Остались только ящики. Их делают вручную: ' + HAND : 'На сайте все фасады и ящики этой модели уже открываются', 7000); return; }
  for (const m of added) viewer.animMover(m, 1, 0);
  const bar = document.createElement('div'); bar.id = 'agFix'; bar.className = 'agfix';
  bar.innerHTML = `<b>Добавлена анимация: ${[doors ? 'дверей ' + doors : '', boxes ? 'ящиков ' + boxes : ''].filter(Boolean).join(', ')}</b>
    <p>Проверьте, в ту ли сторону открываются двери. Сторону можно поменять в карточке детали.${left ? ` Фасадов ящиков осталось: ${left}, их делают вручную: ${HAND}.` : ''} ${WARN}</p>
    <div class="frow"><button class="btn" data-a="no" type="button">Отменить</button><span class="sp"></span><button class="btn grad" data-a="ok" type="button">Сохранить</button></div>`;
  document.body.appendChild(bar);
  bar.onclick = ev => {
    const a = ev.target.dataset && ev.target.dataset.a; if (!a) return; bar.remove();
    if (a === 'ok') { save(); return; }
    for (const m of added) if (m.items[0]) viewer.clearManual(m.items[0].part);
    toast('Отменено, модель не изменена');
  };
}
