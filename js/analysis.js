// п.8 «Анализ ошибок»: автоматическая проверка загруженных моделей.
// Проверки и их тексты правят админы («Управление → Анализ ошибок», site_settings ключ 'analysis').
// Результаты — site_settings ключ 'analysis_report' (его читают все, поэтому там только id моделей,
// коды ошибок, число и номера деталей — без логинов и названий: их админ видит из своих списков).
import { buildLoops, bendStrip } from './model.js';
import { DR_NAME } from './names.js';

export const CHECKS = {
  anim: { name: 'Нет анимации у фасадов и ящиков', fix: 'В Базисе: выделите блок двери или ящика в «Структуре модели», откройте «Свойства» и в списке «Тип элемента (салон)» выберите «Дверь левая», «Дверь правая», «Дверь откидная», «Дверь подъёмная», «Дверь купе» или «Ящик» (или задайте движение в списке «Анимация»). Проверить можно щелчком средней кнопки мыши по двери. Затем выгрузите модель заново.' },
  hw: { name: 'Не прорисовалась фурнитура или профиль', fix: 'Выгрузите модель заново последней версией скрипта KONTUR. Если не поможет — проверьте, что у фурнитуры и профиля есть 3D-форма в Базисе.' },
  bend: { name: 'Не прорисовалась гнутая деталь', fix: 'Выгрузите модель заново последней версией скрипта KONTUR: гнутые детали теперь передаются целиком.' },
  mill: { name: 'Не прорисовалась фрезеровка или паз', fix: 'Выгрузите модель заново последней версией скрипта KONTUR. Если не поможет — откройте деталь в Базисе и проверьте, видны ли на ней пазы и фрезеровка: сайт показывает ту форму, которую отдаёт Базис.' },
  tex: { name: 'Не загрузилась текстура', fix: 'Картинки текстур не нашлись на компьютере при выгрузке. Откройте модель в Базисе на компьютере, где есть папка текстур, и выгрузите заново.' }
};
export const DEFAULT_CFG = {
  checks: Object.fromEntries(Object.entries(CHECKS).map(([k, v]) => [k, { on: true, name: v.name, fix: v.fix }])),
  facade: '^ф[\\s.-]|фасад|двер|створк',      // что считать фасадом (по названию детали)
  facadeSkip: 'фальш|заглушк|декор|цокол|карниз|планк|петл|ручк|профил'
};
export function normCfg(c) {
  const d = DEFAULT_CFG, o = { ...d, ...(c || {}) }, ch = {};
  for (const k of Object.keys(CHECKS)) ch[k] = { ...d.checks[k], ...((c && c.checks && c.checks[k]) || {}) };
  for (const [k, v] of Object.entries((c && c.checks) || {})) if (!ch[k]) ch[k] = v;   // свои пункты админа (без автопроверки)
  o.checks = ch;
  return o;
}
const re = (s, def) => { try { return new RegExp(s || def, 'i'); } catch { return new RegExp(def, 'i'); } };
const LEG = /нож|опор|колес|колёс|подпят|ролик/i;
const nameOf = p => String(p.name || p.des || '').replace(/\r?\n|\r/g, ' ').trim().slice(0, 60);
const sample = list => [...new Set(list.map(nameOf).filter(Boolean))].slice(0, 6);

// Картинка цела? Смотрим начало и конец файла, без показа: так проверка одинакова в браузере и на сервере.
function texBroken(src) {
  const m = /^data:image\/[a-z0-9.+-]+;base64,/i.exec(src); if (!m) return false;
  if (src.length < 200) return true;
  const b = src.slice(m[0].length).replace(/\s+/g, ''), dec = t => { try { return atob(t); } catch { return ''; } };
  const a = dec(b.slice(0, 32)), z = dec(b.slice(Math.floor(Math.max(0, b.length - 90) / 4) * 4)), len = Math.floor(b.replace(/=+$/, '').length * 3 / 4);
  if (a.startsWith('\xFF\xD8')) return !z.includes('\xFF\xD9');
  if (a.startsWith('\x89PNG')) return !z.includes('IEND');
  if (a.startsWith('RIFF')) return a.slice(8, 12) !== 'WEBP' || a.charCodeAt(4) + a.charCodeAt(5) * 256 + a.charCodeAt(6) * 65536 + 8 > len + 1;
  return !(a.startsWith('GIF8') || a.startsWith('BM'));
}
const block = p => String(p.path || '').split(' / ').map(s => s.trim()).filter(Boolean).slice(-2).join(' / ').slice(0, 80);
// Список деталей для подробного отчёта: номер, название, обозначение, блок.
const det = list => list.slice(0, 60).map(p => ({ n: p.n, p: nameOf(p), o: String(p.pos || p.des || '').slice(0, 30), b: block(p) }));

// Фасады и блоки ящиков, которым не задано движение. anim — сделанное на сайте (models.review.anim).
export function animGaps(data, cfg, anim) {
  const fRe = re(cfg.facade, DEFAULT_CFG.facade), skip = re(cfg.facadeSkip, DEFAULT_CFG.facadeSkip), A = data.anims || [];
  const moves = p => p.an != null && !!A[p.an], own = data.parts.filter(p => !p.buy), site = Array.isArray(anim) ? anim : [];
  // ящики: самый глубокий блок с именем ящика, в котором есть свои детали
  const boxes = new Map();
  for (const p of own) {
    const s = String(p.path || '').split(' / '); let i = s.length - 1; while (i >= 0 && !DR_NAME.test(s[i].trim())) i--;
    if (i < 0 || !p.m) continue;
    const key = s.slice(0, i + 1).join(' / '); if (!boxes.has(key)) boxes.set(key, []); boxes.get(key).push(p);
  }
  const drawers = [...boxes].map(([path, parts]) => ({ path, parts })).filter(b => !b.parts.some(moves) && !site.some(s => s.mk === b.path));
  const inBox = new Set([...boxes.values()].flat());
  const fronts = own.filter(p => p.k === 'p' && fRe.test(p.name || '') && !skip.test(p.name || ''));
  const left = new Map(); for (const s of site) if (s && s.side) left.set(s.k, (left.get(s.k) || 0) + 1);   // двери, сделанные на сайте
  const doors = fronts.filter(p => {
    if (moves(p) || inBox.has(p)) return false;
    const n = left.get(p.name || '') || 0; if (n) left.set(p.name || '', n - 1);
    return !n;
  });
  return { fronts, doors, drawers };
}

// Проверить данные модели (как в models.data). Возвращает [{c, k: число, n: [номера деталей], s: [примеры], t: текст, d: [детали]}].
export async function analyze(data, cfg, anim) {
  cfg = normCfg(cfg);
  const on = k => cfg.checks[k] && cfg.checks[k].on !== false;
  const out = [];
  if (!data || !Array.isArray(data.parts)) return [{ c: 'hw', k: 1, n: [], s: [], t: 'В модели нет деталей' }];
  const parts = data.parts.filter(p => !/^~\$\$\$/.test(p.mat || '') && !/^Габаритная рамка$/i.test(p.name || ''));
  const meshes = Array.isArray(data.meshes) ? data.meshes : [];
  const pro100 = data.source === 'pro100';
  const meshOf = p => p.mesh || (p.mi != null ? meshes[p.mi] : null);
  // Сжатая сетка (qv/qf) не распаковываем: достаточно, что в ней есть вершины и грани.
  const goodMesh = m => !!m && (m.qv != null ? String(m.qv).length >= 3 && String(m.qf || '').length >= 3 : !!(m.v && m.v.length >= 9 && m.f && m.f.length >= 3));
  const hasC = p => Array.isArray(p.c) && p.c.length > 0;

  // 1. Анимация фасадов и ящиков. PRO100 анимацию не передаёт — сайт открывает по форме, не проверяем.
  if (on('anim') && !pro100) {
    const { fronts, doors, drawers } = animGaps({ ...data, parts }, cfg, anim);
    const old = !data.animV, why = data.source === 'sketchup' ? 'SketchUp не передаёт анимацию' : 'модель выгружена старым скриптом, анимации Базиса в ней нет';
    if (doors.length) out.push({ c: 'anim', k: doors.length, n: doors.map(p => p.n).filter(Boolean).slice(0, 40), s: sample(doors), t: `Без анимации ${doors.length} из ${fronts.length} фасадов${old ? ': ' + why : ''}`, d: det(doors) });
    if (drawers.length) out.push({ c: 'anim', k: drawers.length, n: drawers.map(b => b.parts[0].n).filter(Boolean).slice(0, 40), s: drawers.slice(0, 6).map(b => b.path.split(' / ').pop().slice(0, 60)), t: `Ящиков без анимации: ${drawers.length}`, d: drawers.slice(0, 60).map(b => ({ n: b.parts[0].n, p: b.path.split(' / ').pop().slice(0, 60), b: b.path.slice(-80) })) });
  }
  // 2. Фурнитура и профиль: деталь без контура и без формы сайт не рисует; формы с пустой сеткой;
  //    фурнитура без своей детали показывается серым полупрозрачным габаритом.
  if (on('hw')) {
    const bad = [], prof = [];
    for (const p of parts) {
      if (!(p.buy || p.k === 'x' || p.k === 'm')) { if (!hasC(p) && !p.mesh && p.mi == null) bad.push(p); continue; }
      const m = meshOf(p);
      const ok = goodMesh(m) || (hasC(p) && buildLoops(p.c).length > 0);
      if (!ok) (/профил/i.test(p.name || '') ? prof : bad).push(p);
    }
    const withGeo = new Set(parts.filter(p => p.buy).map(p => p.fi));
    const boxes = (data.furn || []).filter((f, i) => !withGeo.has(i) && f.gab && !LEG.test(f.name || ''));
    const all = [...bad, ...prof];
    if (all.length) out.push({ c: 'hw', k: all.length, n: all.map(p => p.n).filter(Boolean).slice(0, 40), s: sample(all), t: (prof.length ? `профилей: ${prof.length}` : '') + (prof.length && bad.length ? ', ' : '') + (bad.length ? `фурнитуры и деталей: ${bad.length}` : '') + ' — не нарисованы', d: det(all) });
    if (boxes.length) out.push({ c: 'hw', k: boxes.length, n: [], s: sample(boxes), t: `Фурнитура без 3D-формы (показана серым габаритом): ${boxes.length}`, d: det(boxes) });
  }
  // 3. Гнутые: габарит детали толще самой детали, своей формы нет и полосу согнуть не удалось — лежит плоской.
  if (on('bend')) {
    const bad = [];
    for (const p of parts) {
      if (p.buy || p.k !== 'p' || !p.gab || !Array.isArray(p.m)) continue;
      if (goodMesh(meshOf(p))) continue;
      const t = Math.abs(p.t || 0); if (!(t > 0)) continue;
      const m = p.m, aligned = [3, 4, 5, 6, 7, 8, 9, 10, 11].every(k => Math.abs(m[k]) < 1e-3 || Math.abs(m[k]) > 0.999);
      const named = /гнут|радиус|изогн|r=?\d/i.test(p.name || '');
      if (!aligned && !named) continue;
      // Толщина габарита по нормали детали (ось Z ЛСК).
      const nz = [m[9], m[10], m[11]], g = p.gab, ext = Math.abs(nz[0]) * (g[3] - g[0]) + Math.abs(nz[1]) * (g[4] - g[1]) + Math.abs(nz[2]) * (g[5] - g[2]);
      if (!(named || ext > t + 3)) continue;
      // Пробуем согнуть так же, как сайт (bendStrip) — получилось, значит нарисуется.
      const q = { ...p, c: p.c || [] }; q.loops = buildLoops(q.c);
      const outer = q.loops.find(l => !l.circle) || q.loops[0]; q.outer = outer ? outer.pts : [];
      const bb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const l of q.loops) for (const v of l.pts) { bb.x0 = Math.min(bb.x0, v[0]); bb.y0 = Math.min(bb.y0, v[1]); bb.x1 = Math.max(bb.x1, v[0]); bb.y1 = Math.max(bb.y1, v[1]); }
      q.dw = bb.x1 - bb.x0; q.dh = bb.y1 - bb.y0;
      let okBend = false; try { okBend = !!(isFinite(bb.x0) && bendStrip(q, bb)); } catch { /* нет */ }
      if (!okBend && ext > t + 3) bad.push(p);
    }
    if (bad.length) out.push({ c: 'bend', k: bad.length, n: bad.map(p => p.n).filter(Boolean).slice(0, 40), s: sample(bad), t: `Гнутых деталей показано плоскими: ${bad.length}`, d: det(bad) });
  }
  // Фрезеровки и пазы: в Базисе они есть, а форма детали не пришла — сайт рисует её гладкой.
  if (on('mill')) {
    const bad = parts.filter(p => !p.buy && Array.isArray(p.cuts) && p.cuts.length && !goodMesh(meshOf(p)));
    if (bad.length) out.push({ c: 'mill', k: bad.length, n: bad.map(p => p.n).filter(Boolean).slice(0, 40), s: sample(bad), t: `Деталей без фрезеровки и пазов: ${bad.length}`, d: det(bad) });
  }
  // 4. Текстуры: у материала была картинка, но её не нашли при выгрузке (скрипт убирает и цвет), или картинка битая.
  if (on('tex')) {
    // Только материалы своих деталей: покупное сайт рисует цветом металла, стекло и зеркало — своим видом.
    const used = new Set(parts.filter(p => !p.buy && p.k !== 'x').map(p => p.mat).filter(Boolean)), lost = [], broken = [];
    const mats = nm => { const l = parts.filter(p => p.mat === nm && !p.buy); return { n: l[0] && l[0].n, p: nm.slice(0, 80), b: `деталей из него: ${l.length}` }; };
    for (const [nm, info] of Object.entries(data.mats || {})) {
      if (!used.has(nm) || !info || /^noname$|стекл|зеркал|glass|mirror/i.test(nm) || info.tr > 0 || info.mir >= 0.3) continue;
      if (info.tex) { if (texBroken(String(info.tex))) broken.push(nm); }
      else if (!info.c && info.cu !== 1) lost.push(nm);
    }
    if (lost.length) out.push({ c: 'tex', k: lost.length, n: [], s: lost.slice(0, 6).map(s => s.slice(0, 60)), t: `Нет картинки у материалов: ${lost.length}`, d: lost.slice(0, 60).map(mats) });
    if (broken.length) out.push({ c: 'tex', k: broken.length, n: [], s: broken.slice(0, 6).map(s => s.slice(0, 60)), t: `Картинка текстуры повреждена: ${broken.length}`, d: broken.slice(0, 60).map(mats) });
  }
  return out;
}

// Ключ исключения: модель + код ошибки + текст (одна и та же ошибка после перевыгрузки остаётся исключённой).
export const exKey = (id, e) => id + ':' + e.c + ':' + (e.t || '').replace(/\d+/g, '#');

// ---------------------------------------------------------------- вкладка «Управление → Анализ ошибок»
const REP = 'analysis_report', CFG = 'analysis', DAY = 864e5;
const SRC = { pro100: 'PRO100', sketchup: 'SketchUp' };
// Что храним в общем отчёте: без названий деталей (site_settings читают все) — только номера.
const slim = e => ({ c: e.c, k: e.k, t: e.t, n: (e.n || []).slice(0, 40), ...(e.c === 'hw' || e.c === 'tex' ? { s: e.s || [] } : {}) });
const emptyRep = () => ({ at: '', m: {}, x: {}, asked: {} });
const normRep = r => ({ ...emptyRep(), ...(r || {}), m: { ...((r && r.m) || {}) }, x: { ...((r && r.x) || {}) }, asked: { ...((r && r.asked) || {}) } });

// Проверить модели, которых ещё нет в отчёте или которые перевыгрузили после проверки.
// all — заново все. onStep(i, n, name). Отчёт сохраняется каждые несколько моделей: прерванная проверка не пропадает.
let running = null, progress = null;   // progress(i, n, name) — кто сейчас показывает ход проверки
export function analysisRunning() { return !!running; }
export async function runAnalysis(api, models, { all = false, onStep } = {}) {
  if (running) return running;
  running = (async () => {
    const cfg = normCfg(await api.getSetting(CFG).catch(() => null));
    let rep = normRep(await api.getSetting(REP).catch(() => null));
    const todo = models.filter(m => all || !rep.m[m.id] || rep.m[m.id].u !== m.updated_at);
    const fresh = {};
    const save = async () => {
      const cur = normRep(await api.getSetting(REP).catch(() => null));     // другой админ мог проверить параллельно
      Object.assign(cur.m, fresh);
      const ids = new Set(models.map(m => m.id));
      for (const id of Object.keys(cur.m)) if (!ids.has(id)) delete cur.m[id];   // удалённые модели
      cur.at = new Date().toISOString();
      await api.setSetting(REP, cur); rep = cur;
    };
    let i = 0, done = 0;
    for (const m of todo) {
      i++; if (onStep) onStep(i, todo.length, m.name); if (progress) progress(i, todo.length, m.name);
      try {
        const { data, error } = await api.sb.from('models').select('data').eq('id', m.id).maybeSingle();
        if (error) throw new Error(error.message);
        const errs = await analyze(data && data.data, cfg);
        fresh[m.id] = { u: m.updated_at, t: new Date().toISOString(), src: (data && data.data && data.data.source) || '', e: errs.map(slim) };
      } catch (x) { fresh[m.id] = { u: m.updated_at, t: new Date().toISOString(), fail: String(x.message || x).slice(0, 200), e: [] }; }
      if (++done % 5 === 0) await save().catch(() => {});
    }
    await save();
    return { checked: todo.length, rep };
  })();
  try { return await running; } finally { running = null; }
}
// При заходе админа в «Управление» — тихо проверить новые и перевыгруженные модели (и недопроверенные,
// если прошлую проверку прервали). Уже проверенные заново не скачиваются.
export async function dailyAnalysis(api, models, onStart) {
  const rep = normRep(await api.getSetting(REP).catch(() => null));
  if (!models.some(m => !rep.m[m.id] || rep.m[m.id].u !== m.updated_at)) return null;
  const r = runAnalysis(api, models).catch(() => null);
  if (onStart) onStart();
  return r;
}
// Сколько неисключённых ошибок в отчёте (для значка на вкладке) — без загрузки моделей.
export async function analysisCount(api, models) {
  const rep = normRep(await api.getSetting(REP).catch(() => null)), ids = new Set(models.map(m => m.id));
  let n = 0;
  for (const [id, r] of Object.entries(rep.m)) if (ids.has(id)) n += (r.e || []).filter(e => !rep.x[exKey(id, e)]).length ? 1 : 0;
  return n;
}

// ctx: { api, users, models, me, esc, toast, popWin }
export async function drawAnalysis(box, ctx) {
  const { api, users, models, esc, toast } = ctx;
  box.innerHTML = '<p class="muted" style="margin:18px 0">Загрузка…</p>';
  let cfg = normCfg(await api.getSetting(CFG).catch(() => null));
  let rep = normRep(await api.getSetting(REP).catch(() => null));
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
        <br><small class="muted">выгружена ${fmt(m.updated_at)}${r.src ? ' · ' + esc(SRC[r.src] || r.src) : ''}${rep.asked[id] ? ' · просили исправить ' + fmt(rep.asked[id]) : ''}</small></td>
      <td>${r.fail ? `<p class="err">Не удалось проверить: ${esc(r.fail)}</p>` : ''}<ul class="anerr">${e.map(x => errHTML(id, x)).join('')}</ul></td>
      <td class="anbtn"><button class="btn sm" data-talk="${esc(id)}" type="button">Связаться с пользователем</button>
        ${live.length ? `<button class="btn sm grad" data-fix="${esc(id)}" type="button">Исправить ошибки</button>` : ''}</td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">Ошибок не найдено.</p>';
  const draw = () => {
    const checked = models.filter(m => rep.m[m.id]).length, stale = models.filter(m => !rep.m[m.id] || rep.m[m.id].u !== m.updated_at).length;
    const day = rowsOf(m => Date.now() - new Date(m.updated_at).getTime() < DAY);
    const all = rowsOf();
    box.innerHTML = `<div class="admmsg anbox">
      <section class="folder"><h2>Анализ ошибок</h2>
        <p class="muted">Сайт сам открывает данные каждой модели и ищет: ${Object.values(cfg.checks).filter(c => c.on !== false).map(c => '«' + esc(c.name) + '»').join(', ')}. Новые и перевыгруженные модели проверяются сами, когда админ заходит в «Управление», и по кнопке.</p>
        <p class="mtstate">Проверено ${checked} из ${models.length} моделей${stale ? ` · ждут проверки: ${stale}` : ''} · последняя проверка: ${fmt(rep.at)}</p>
        <div class="frow"><button class="btn grad" id="anRun" type="button">Проверить новые и изменённые${stale ? ' (' + stale + ')' : ''}</button><button class="btn" id="anAll" type="button">Проверить все заново</button><span class="sp"></span><span class="muted" id="anProg"></span></div>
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
    const run = all => async () => {
      if (all && !confirm('Проверить все модели заново? Это может занять несколько минут — вкладку не закрывайте.')) return;
      q('#anRun').disabled = q('#anAll').disabled = true;
      try {
        const r = await runAnalysis(api, models, { all, onStep: (i, n, nm) => { const p = box.querySelector('#anProg'); if (p) p.textContent = `Проверяю ${i} из ${n}: ${nm || ''}`; } });
        rep = normRep(r && r.rep); toast(`✓ Проверено моделей: ${r ? r.checked : 0}`);
      } catch (x) { toast('Ошибка: ' + (x.message || x)); }
      draw();
    };
    q('#anRun').onclick = run(false); q('#anAll').onclick = run(true);
    if (running) {
      q('#anRun').disabled = q('#anAll').disabled = true; q('#anProg').textContent = 'Идёт проверка…';
      progress = (i, n, nm) => { const p = box.querySelector('#anProg'); if (p) p.textContent = `Проверяю ${i} из ${n}: ${nm || ''}`; };
      running.then(() => { progress = null; if (box.isConnected) drawAnalysis(box, ctx); });
    }
    box.querySelectorAll('[data-ex]').forEach(b => b.onclick = async () => {
      if (b.dataset.v === '1') rep.x[b.dataset.ex] = 1; else delete rep.x[b.dataset.ex];
      try { const cur = normRep(await api.getSetting(REP)); cur.x = rep.x; await api.setSetting(REP, cur); rep = cur; draw(); } catch (x) { toast('Ошибка: ' + (x.message || x)); }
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
    const cur = normRep(await api.getSetting(REP)); const t = new Date().toISOString();
    for (const id of ids) cur.asked[id] = t;
    await api.setSetting(REP, cur); rep = cur; draw();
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
}
