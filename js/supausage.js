// Расход Supabase вверху «Управления». Цифры приносит расширение Chrome «Монитор Supabase»: оно читает страницу Usage
// и отдаёт их странице usage-sync.html, а та под входом админа пишет в site_settings, ключ 'supa_usage' (читать может любой, писать — админ).
const DAY = 864e5, KINDS = [['eg', 'Трафик за период'], ['st', 'Файлы'], ['db', 'База'], ['ca', 'Трафик из кэша']];
const gb = v => v >= 1 ? (v + 1e-9).toFixed(2).replace('.', ',') + ' ГБ' : Math.round(v * 1000) + ' МБ';
const date = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const pct = x => { const p = x.v / x.max * 100; return p < 100 ? Math.min(99, Math.round(p)) : Math.round(p + 1e-6); };

// Берём только числа: цифры приходят со страницы, лишнего в базу не пишем. Не подходит — null.
export function cleanUsage(u) {
  const n = (x, max) => typeof x === 'number' && isFinite(x) && x >= 0 && x <= max ? x : null, r = {};
  if (!u || typeof u !== 'object') return null;
  for (const [k] of KINDS) { const x = u[k], v = x && n(x.v, 1e7), m = x && n(x.max, 1e7); if (x && v !== null && m) r[k] = { v, max: m }; }
  for (const k of ['at', 'start', 'end', 'grace']) r[k] = n(u[k], 4e12);
  r.perDay = n(u.perDay, 1e7); r.recent = u.recent === true;
  return r.eg && r.st && r.db && r.at && r.start && r.end ? r : null;
}
export function usageHtml(raw, now = Date.now()) {
  const u = cleanUsage(raw);
  if (!u) return '';
  const left = (u.end - now) / DAY, over = u.eg.v >= u.eg.max, l = [];
  if (left <= 0) l.push('Период закончился, ждём новые цифры');
  else {
    l.push('Обнулится ' + date(u.end));
    if (u.perDay !== null) {
      const day = `${u.recent ? 'сейчас' : 'в среднем'} уходит ${gb(u.perDay)} в день`;
      l.push(over ? day : u.eg.v + u.perDay * left <= u.eg.max ? day + ', хватит до конца периода' : `${day}, кончится около ${date(now + (u.eg.max - u.eg.v) / u.perDay * DAY)}`);
    }
  }
  if (u.grace && u.grace + DAY > now) l.push(`отсрочка от Supabase до ${date(u.grace)}`);
  const old = now - u.at > DAY / 2;
  return `<div class="supa-h"><b>Supabase</b><span${old ? ' class="old"' : ''}>${old ? 'цифры устарели, ' : ''}проверено ${new Date(u.at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span></div>
    <div class="supa-g">${KINDS.filter(([k]) => u[k] && (k !== 'ca' || pct(u[k]) >= 50)).map(([k, t]) => { const x = u[k], p = pct(x); return `<div class="${p >= 90 ? 'bad' : p >= 70 ? 'warn' : ''}"><span>${t}<em>${p} %</em></span><b>${x.v <= x.max ? 'осталось ' + gb(x.max - x.v) : 'сверх лимита ' + gb(x.v - x.max)}</b><i><u style="width:${Math.min(100, p)}%"></u></i><small>${gb(x.v)} из ${gb(x.max)}</small></div>`; }).join('')}</div>
    <p>${l.join(' · ')}</p>`;
}
export async function drawSupa(box, api) {
  const h = usageHtml(await api.getSetting('supa_usage'));
  box.innerHTML = h; box.hidden = !h;
}
