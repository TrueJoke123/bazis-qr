// Полная проверка модели — без DOM и без 3D: одна и та же в браузере и у серверного агента
// (backend/functions/agent берёт этот файл прямо из репозитория). Второй копии правил нет.
import { analyze, normCfg, exKey } from './analysis.js';
import { runCheck, LIST } from './check.js';
import { prepare } from './model.js';
import { RULES } from './rulesver.js';
export { RULES, normCfg };

const MAX = 25;                                             // примеров на пункт, чтобы отчёт не разрастался
// data — models.data, anim — models.review.anim. → { src, e: [главные ошибки], k: { ключ: { n, i: [{ t, p: [№] }] } | { no } } }
export async function checkModel(data, cfg, anim) {
  cfg = normCfg(cfg);
  const src = (data && data.source) || '', e = await analyze(data, cfg, anim), k = {};
  if (data && Array.isArray(data.parts) && data.parts.length) {
    const res = runCheck(prepare(data), {});                // prepare меняет данные — поэтому после analyze
    for (const [key] of LIST) {
      const r = res[key]; if (!r) continue;
      if (r.no) k[key] = { n: 0, no: r.no };
      else k[key] = { n: r.items.length, i: r.items.slice(0, MAX).map(x => ({ t: String(x.t || '').slice(0, 200), p: (x.parts || []).slice(0, 6).map(p => p.n).filter(n => n != null) })) };
    }
  }
  return { src, e, k };
}
// Ошибки, о которых говорим владельцу: проверка включена и админ не исключил её.
export const liveErrors = (id, e, cfg, ex) => (e || []).filter(x => cfg.checks[x.c] && cfg.checks[x.c].on !== false && !(ex || {})[exKey(id, x)]);
// Ключи «об этом уже писали»: вид ошибки + название детали (номера после перевыгрузки меняются).
export const toldKeys = e => [...new Set(e.flatMap(x => (x.d || []).length ? x.d.map(d => x.c + '|' + (d.p || d.s || '')) : [x.c + '|' + String(x.t || '').replace(/\d+/g, '#')]))].slice(0, 400);
