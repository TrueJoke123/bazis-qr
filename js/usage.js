// Отчёт «Сервисы» (Управление): какие инструменты сайта открывают. База — backend/schema19.sql.
// Модуль самостоятельный (без supabase-js): его же подключает kromka.html.
// НОВЫЙ СЕРВИС: добавить строку сюда и вызвать serviceUsed('ключ') при открытии его страницы.
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';

export const SERVICES = [
  ['hinge', 'Расчёт количества петель', '?hinge=1'],
  ['vitrina', 'Калькулятор стоимости витрин', '?vitrina=1'],
  ['cut', 'Раскрой листового материала', '?cut=1'],
  ['room', 'Замеры помещения', '?room=1'],
  ['kromka', 'Калькулятор кромки', 'kromka.html'],
];

const visitor = () => {
  try { let v = localStorage.getItem('profi3d-vid'); if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('profi3d-vid', v); } return v; } catch { return ''; }
};
// Отметить открытие. rpc(имя, данные) — вызов под входом (app.js); без него запрос идёт сам.
export async function serviceUsed(key, rpc) {
  try {
    if (/^(localhost|127\.|\[::1)/.test(location.hostname)) return;                     // проверка на своём компьютере — не в счёт
    const k = 'bqr-svc:' + key, t = +sessionStorage.getItem(k) || 0;
    if (Date.now() - t < 600000) return;                                                // обновление страницы — не новое открытие
    sessionStorage.setItem(k, Date.now());
    const body = { p_service: key, p_visitor: visitor() };
    if (rpc) { await rpc('service_ping', body); return; }
    let tok = SUPABASE_KEY;
    try { const s = JSON.parse(localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`)); if (s && s.access_token && s.expires_at * 1000 > Date.now() + 5000) tok = s.access_token; } catch { /* гость */ }
    await fetch(SUPABASE_URL + '/rest/v1/rpc/service_ping', { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { /* отчёт не должен мешать работе */ }
}

// ---- вкладка «Сервисы». ctx: { api, users, esc, toast }
const PER = [[1, 'Сегодня'], [7, '7 дней'], [30, '30 дней'], [90, '90 дней'], [0, 'За всё время']];
let per = 30;
const day = (back = 0) => new Date(Date.now() - back * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' });
const ru = d => d.split('-').reverse().join('.');
export async function drawServices(box, { api, users, esc, toast }) {
  box.innerHTML = '<p class="muted" style="margin:18px 0">Загрузка…</p>';
  const rows = await api.serviceUse(per ? day(per * 2 - 1) : '2000-01-01');
  if (!rows) { box.innerHTML = '<p class="muted" style="margin:18px 0">Отчёт заработает, когда в базе будет выполнен файл backend/schema19.sql.</p>'; return; }
  const from = per ? day(per - 1) : '', now = rows.filter(r => r.day >= from), old = per ? rows.filter(r => r.day < from) : [];
  const login = id => (users.find(u => u.id === id) || {}).login || 'удалённый аккаунт', sum = l => l.reduce((a, r) => a + r.n, 0);
  const L = SERVICES.map(([k, name, url]) => {
    const l = now.filter(r => r.service === k), who = new Map();
    for (const r of l) { const w = r.uid ? login(r.uid) : 'Гости', o = who.get(w) || { n: 0, d: '', g: new Set() }; o.n += r.n; o.g.add(r.who); if (r.day > o.d) o.d = r.day; who.set(w, o); }
    return { name, url, n: sum(l), was: sum(old.filter(r => r.service === k)), acc: new Set(l.filter(r => r.uid).map(r => r.uid)).size, gst: new Set(l.filter(r => !r.uid).map(r => r.who)).size, last: l.reduce((a, r) => r.day > a ? r.day : a, ''), who: [...who].sort((a, b) => b[1].n - a[1].n) };
  }).sort((a, b) => b.n - a.n), max = Math.max(1, ...L.map(x => x.n)), tot = sum(L.map(x => ({ n: x.n })));
  box.innerHTML = `<div class="utools"><select class="sv-p" aria-label="Период">${PER.map(([v, t]) => `<option value="${v}"${v === per ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn sm sv-x" type="button">Скачать таблицу</button><span class="muted">Всего открытий: ${tot}</span></div>
    <div class="sv-w"><table class="tbl sv-t"><thead><tr><th>Сервис</th><th>Открытий</th>${per ? '<th>За прошлый такой же срок</th>' : ''}<th>Пользователей</th><th>Гостей</th><th>Последний раз</th></tr></thead><tbody>
    ${L.map(x => `<tr><td><details><summary><b>${esc(x.name)}</b></summary><div class="sv-u">${x.who.length ? x.who.map(([w, o]) => `<div>${esc(w)}${w === 'Гости' ? ` (${o.g.size})` : ''} — <b>${o.n}</b> <span class="muted">${ru(o.d)}</span></div>`).join('') : '<span class="muted">За этот срок никто не открывал.</span>'}<a href="${x.url}">Открыть сервис</a></div></details></td>
      <td class="sv-n"><i style="width:${(x.n / max * 100).toFixed(1)}%"></i><b>${x.n}</b></td>${per ? `<td>${x.was}</td>` : ''}<td>${x.acc}</td><td>${x.gst}</td><td>${x.last ? ru(x.last) : '—'}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">Нажмите на название сервиса — покажет, кто им пользовался. Повторное открытие в течение 10 минут не считается.</p>`;
  box.querySelector('.sv-p').onchange = e => { per = +e.target.value; drawServices(box, { api, users, esc, toast }); };
  box.querySelector('.sv-x').onclick = () => {
    const q = v => { let s = String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const t = [['Сервис', 'Кто', 'Открытий', 'Последний раз'], ...L.flatMap(x => [[x.name, 'Всего', x.n, x.last ? ru(x.last) : ''], ...x.who.map(([w, o]) => [x.name, w, o.n, ru(o.d)])])].map(r => r.map(q).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + t], { type: 'text/csv' })); a.download = `Сервисы KONTUR ${ru(day())}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
}
