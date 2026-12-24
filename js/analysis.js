// п.8 «Анализ ошибок»: автоматическая проверка загруженных моделей.
// Проверки и их тексты правят админы («Управление → Анализ ошибок», site_settings ключ 'analysis').
// Здесь только правила: по ним считает агент на сервере (backend/functions/agent). Отчёт — таблица model_checks,
// панель админа — analysisadmin.js, окна владельца — agent.js.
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
  facadeSkip: '^ф\\s+п[лн][\\s.-]|фальш|заглушк|декор|цокол|карниз|планк|петл|ручк|профил'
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
  const strip = p => Array.isArray(p.gab) && [0, 1, 2].map(k => Math.abs(p.gab[k + 3] - p.gab[k])).sort((a, b) => a - b)[1] < 60;   // узкие накладки не открываются
  const fronts = own.filter(p => p.k === 'p' && !strip(p) && fRe.test(p.name || '') && !skip.test(p.name || ''));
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

  // 1. Анимация фасадов и ящиков. PRO100 и SketchUp анимацию не передают — сайт открывает по форме, не проверяем.
  if (on('anim') && !pro100 && data.source !== 'sketchup') {
    const { fronts, doors, drawers } = animGaps({ ...data, parts }, cfg, anim);
    const old = data.animV ? {} : { old: 1 }, why = 'модель выгружена старым скриптом, анимации Базиса в ней нет';   // старые модели сайт открывает по догадке
    if (doors.length) out.push({ c: 'anim', ...old, k: doors.length, n: doors.map(p => p.n).filter(Boolean).slice(0, 40), s: sample(doors), t: `Без анимации ${doors.length} из ${fronts.length} фасадов${old.old ? ': ' + why : ''}`, d: det(doors) });
    if (drawers.length) out.push({ c: 'anim', ...old, k: drawers.length, n: drawers.map(b => b.parts[0].n).filter(Boolean).slice(0, 40), s: drawers.slice(0, 6).map(b => b.path.split(' / ').pop().slice(0, 60)), t: `Ящиков без анимации: ${drawers.length}`, d: drawers.slice(0, 60).map(b => ({ n: b.parts[0].n, p: b.path.split(' / ').pop().slice(0, 60), b: b.path.slice(-80) })) });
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
