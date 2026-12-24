// Вкладка «Посещаемость» в «Управлении»: заходы и посетители по дням и часам, модели, время пользователей, разделы.
// Данные: visits (открытия моделей, а с 24.12.2026 — и остальных страниц), user_time, service_use. Читает их только админ.
import { drawTable } from './usage.js';
const PER = [[1, 'Сегодня'], [7, '7 дней'], [30, '30 дней'], [90, '90 дней'], [365, 'Год']];
let per = 30;
const TZ = 'Asia/Almaty', dayF = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }), hourF = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
const day = (back = 0) => dayF.format(new Date(Date.now() - back * 864e5));
const ru = d => d.split('-').reverse().join('.'), hm = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} ч ${m % 60} мин` : `${m} мин`; };
const delta = (a, b) => !b ? '' : `<em class="${a >= b ? 'up' : 'dn'}">${a >= b ? '+' : '−'}${Math.abs(Math.round((a - b) / b * 100))} %</em>`;

// Сводка из строк базы: visits — [{model, visitor, client, at}]
export function summary(visits, per, today = day()) {
  const back = n => dayF.format(new Date(Date.parse(today + 'T12:00:00+05:00') - n * 864e5)), from = back(per - 1), prev = back(per * 2 - 1);
  const now = [], old = []; for (const v of visits) { const d = dayF.format(new Date(v.at)); if (d > today) continue; if (d >= from) now.push({ ...v, d }); else if (d >= prev) old.push(v); }
  const days = new Map(); for (let i = per - 1; i >= 0; i--) days.set(back(i), { n: 0, u: new Set() });
  const hours = Array(24).fill(0), models = new Map(), was = new Set(old.map(v => v.visitor)), who = new Set(now.map(v => v.visitor));
  for (const v of now) {
    const e = days.get(v.d); if (e) { e.n++; e.u.add(v.visitor); } hours[+hourF.format(new Date(v.at))]++;
    if (v.model) { const m = models.get(v.model) || { n: 0, u: new Set(), c: 0, d: '' }; m.n++; m.u.add(v.visitor); if (v.client) m.c++; if (v.d > m.d) m.d = v.d; models.set(v.model, m); }
  }
  return { n: now.length, uniq: who.size, nOld: old.length, uOld: was.size, fresh: [...who].filter(x => !was.has(x)).length, client: now.filter(v => v.model && v.client).length, model: now.filter(v => v.model).length, days: [...days].map(([d, e]) => ({ d, n: e.n, u: e.u.size })), hours, models: [...models].map(([id, m]) => ({ id, n: m.n, u: m.u.size, c: m.c, d: m.d })).sort((a, b) => b.n - a.n) };
}
const bars = (l, two) => { const max = Math.max(1, ...l.map(x => x.n)); return `<div class="at-ch${l.length > 40 ? ' many' : ''}" role="img" aria-label="${two ? 'Заходы и посетители по дням' : 'Заходы по часам'}"><span class="at-max">${max}</span>${l.map(x => `<div title="${x.t}"><i style="height:${(x.n / max * 100).toFixed(1)}%">${two ? `<u style="height:${x.n ? (x.u / x.n * 100).toFixed(1) : 0}%"></u>` : ''}</i><small>${x.s || ''}</small></div>`).join('')}</div>`; };

export async function drawAttend(box, { api, users, models, esc }) {
  box.innerHTML = '<p class="muted" style="margin:18px 0">Загрузка…</p>';
  const [vis, time] = await Promise.all([api.visitRows(new Date(Date.now() - (per * 2 + 1) * 864e5).toISOString()), api.userTime(day(per - 1))]);
  if (!vis) { box.innerHTML = '<p class="muted" style="margin:18px 0">Не удалось прочитать посещения. Обновите страницу.</p>'; return; }
  const s = summary(vis, per), login = id => (users.find(u => u.id === id) || {}).login || 'удалённый аккаунт', md = id => models.find(m => m.id === id);
  const T = new Map(); for (const r of time || []) { const e = T.get(r.uid) || { sec: 0, days: new Set(), d: '' }; e.sec += r.sec; e.days.add(r.day); if (r.day > e.d) e.d = r.day; T.set(r.uid, e); }
  const tl = [...T].sort((a, b) => b[1].sec - a[1].sec), reg = users.filter(u => u.created_at && dayF.format(new Date(u.created_at)) >= day(per - 1)).length, step = Math.ceil(per / 10);
  const tile = (v, t, d = '') => `<div><b>${v}</b>${d}<span>${t}</span></div>`;
  box.innerHTML = `<div class="utools"><select class="at-p" aria-label="Период">${PER.map(([v, t]) => `<option value="${v}"${v === per ? ' selected' : ''}>${t}</option>`).join('')}</select><button class="btn sm at-x" type="button">Скачать таблицу</button><span class="muted">Время — по Алматы. Проценты — к прошлому такому же сроку.</span></div>
    <div class="htot at-t">${tile(s.n, 'заходов', delta(s.n, s.nOld))}${tile(s.uniq, 'посетителей', delta(s.uniq, s.uOld))}${tile(s.fresh, 'новых: не были в прошлом сроке')}${tile(T.size, 'пользователей работали под своим входом')}${tile(reg, 'регистраций')}${tile(s.model ? Math.round(s.client / s.model * 100) + ' %' : '—', 'моделей открыто по ссылке клиента')}</div>
    ${per > 1 ? `<h3>По дням</h3><p class="at-l"><i></i>заходы <u></u>посетители</p>${bars(s.days.map((x, i) => ({ n: x.n, u: x.u, t: `${ru(x.d)}: заходов ${x.n}, посетителей ${x.u}`, s: (s.days.length - 1 - i) % step ? '' : x.d.slice(8) + '.' + x.d.slice(5, 7) })), true)}` : ''}
    <h3>По часам</h3>${bars(s.hours.map((n, h) => ({ n, t: `${h}:00–${h + 1}:00: заходов ${n}`, s: h % 3 ? '' : h })))}
    <h3>Модели</h3>${s.models.length ? drawTable(['Модель', 'Открытий', 'Посетителей', 'По ссылке клиента', 'Последний раз'], s.models.slice(0, 50).map(m => { const x = md(m.id); return [x ? `<b>${esc(x.name || 'Без названия')}</b> <span class="muted">${esc(login(x.owner))}</span>` : '<span class="muted">удалённая модель</span>', m.n, m.u, m.c, ru(m.d)]; })) : '<p class="muted">За этот срок модели не открывали.</p>'}
    <h3>Время пользователей на сайте</h3>${tl.length ? drawTable(['Пользователь', 'Время', 'Дней', 'Последний раз'], tl.slice(0, 100).map(([id, e]) => [`<b>${esc(login(id))}</b>`, hm(e.sec), e.days.size, ru(e.d)])) : '<p class="muted">За этот срок под своим входом никто не работал.</p>'}
    <p class="muted">Посетитель — это браузер на одном устройстве: телефон и компьютер одного человека считаются отдельно. До 24.12.2026 считались только открытия моделей, теперь — и заходы на остальные страницы. Какие инструменты открывали и что скачивали — во вкладке «Сервисы».</p>`;
  box.querySelector('.at-p').onchange = e => { per = +e.target.value; drawAttend(box, { api, users, models, esc }); };
  box.querySelector('.at-x').onclick = () => {
    const q = v => { let x = String(v); if (/^[=+\-@]/.test(x)) x = "'" + x; return '"' + x.replace(/"/g, '""') + '"'; };
    const rows = [['Раздел', 'Название', 'Заходов', 'Посетителей', 'Время, мин'], ...s.days.map(x => ['День', ru(x.d), x.n, x.u, '']), ...s.hours.map((n, h) => ['Час', h + ':00', n, '', '']), ...s.models.map(m => ['Модель', (md(m.id) || {}).name || 'удалённая', m.n, m.u, '']), ...tl.map(([id, e]) => ['Пользователь', login(id), '', '', Math.round(e.sec / 60)])];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv' })); a.download = `Посещаемость KONTUR ${ru(day())}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
}
