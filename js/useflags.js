// Галочки «Учитывать в документации / БАЗИС-Раскрое / БАЗИС-ЧПУ / БАЗИС-Смете» из свойств объекта в Базисе (скрипт 4.35+).
// В модели лежат только снятые: no = 1 документация + 2 раскрой + 4 ЧПУ + 8 смета. Старые модели без no — как раньше.
export const USE = { doc: 1, cut: 2, cnc: 4, est: 8 };
const NAMES = [[1, 'документы'], [2, 'раскрой'], [4, 'ЧПУ'], [8, 'смету']];
const okey = m => 'bqr-useall:' + (m.supaId || m.supaShare || m.id || m.name || '');
// «Учитывать всё» — выбор человека на этой странице или из ссылки раскроя (&uall=1)
export const useAll = m => { try { return new URLSearchParams(location.search).get('uall') === '1' || localStorage.getItem(okey(m)) === '1'; } catch { return false; } };
export function setUseAll(m, on) {
  try { if (on) localStorage.setItem(okey(m), '1'); else localStorage.removeItem(okey(m)); } catch { /* без хранилища */ }
  const u = new URL(location.href); if (u.searchParams.has('uall')) { u.searchParams.delete('uall'); history.replaceState(null, '', u); }
}
const off = (x, bit) => !!(x && x.no & bit);
export const hasFlags = m => [m.parts, m.furn, m.fasteners].some(l => (l || []).some(x => x && x.no));
// Что не учитывается: { parts: [детали], hw: сколько изделий и крепежа }
export function offList(m, bit) {
  const parts = (m.own || []).filter(p => off(p, bit));
  return { parts, hw: (m.furn || []).filter(f => off(f, bit)).length + (m.fasteners || []).filter(f => off(f, bit) && !f.buy).length };
}
// Модель «как для этого документа»: снятых деталей и фурнитуры в ней нет. Сама модель не меняется;
// у фурнитуры остаются прежние номера (на них ссылаются отверстия и детали), снятые места — пустые.
export function useModel(m, bit) {
  if (!m || !hasFlags(m) || useAll(m)) return m;
  const o = offList(m, bit), buy = (m.parts || []).some(p => p.buy && off(p, bit));
  if (!o.parts.length && !o.hw && !buy) return m;
  const v = Object.create(m), set = (k, x) => Object.defineProperty(v, k, { value: x, writable: true, enumerable: true, configurable: true });
  const holes = l => { const a = new Array((l || []).length); (l || []).forEach((x, i) => { if (!off(x, bit)) a[i] = x; }); return a; };
  const own = m.own.filter(p => !off(p, bit)), has = new Set(own.map(p => p.block));
  set('own', own); set('parts', m.parts.filter(p => !off(p, bit))); set('furn', holes(m.furn)); set('fasteners', holes(m.fasteners));
  set('blocks', (m.blocks || []).filter(b => has.has(b))); set('byN', new Map(own.map(p => [p.n, p]))); set('_hwl', null); set('_hw', null);
  return v;
}
export const offText = p => { const l = NAMES.filter(([b]) => p.no & b).map(x => x[1]); return l.length ? 'По свойствам в Базисе не входит в ' + l.join(', ') : ''; };
const pl = (n, a, b, c) => { const d = n % 10, h = n % 100; return n + ' ' + (d === 1 && h !== 11 ? a : d > 1 && d < 5 && (h < 12 || h > 14) ? b : c); };
// Строка над документом: сколько не учтено и кнопка «Учитывать всё». '' — нечего показывать.
export function useNote(m, bit, esc) {
  if (!m || !hasFlags(m)) return '';
  const all = useAll(m), o = offList(m, bit), c = bit === USE.cut ? offList(m, USE.cnc).parts : [];
  if (!o.parts.length && !o.hw && !c.length) return '';
  const names = l => l.slice(0, 12).map(p => `№${esc(p.n)} ${esc(p.label || p.name || '')}`).join(', ') + (l.length > 12 ? ` и ещё ${l.length - 12}` : '');
  const w = bit === USE.cut ? 'раскрое' : bit === USE.est ? 'смете' : 'документах', t = [];
  if (o.parts.length || o.hw) t.push(`${all ? 'Сняты галочки учёта' : 'Не учтены'} в ${w}: ${[o.parts.length && pl(o.parts.length, 'деталь', 'детали', 'деталей'), o.hw && 'фурнитура — ' + o.hw + ' шт.'].filter(Boolean).join(', ')}`);
  if (c.length) t.push(`${all ? 'снята галочка' : 'не входят'} в ЧПУ: ${pl(c.length, 'деталь', 'детали', 'деталей')}`);
  return `<span title="${names([...new Set([...o.parts, ...c])])}">⚙ По свойствам из Базиса. ${t.join('; ').replace(/\.$/, '')}.</span> <button type="button" class="btn sm" data-useall="${all ? 0 : 1}">${all ? 'Как в Базисе' : 'Учитывать всё'}</button>`;
}
