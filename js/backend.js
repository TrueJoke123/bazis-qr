// KONTUR — клиент бэкенда (Supabase).
// Вход по логину (почта по желанию), модели, посещения, админ.
// Этот файл — единственное место, где сайт общается с базой.
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';

// Ссылка из письма «Сброс пароля». Supabase возвращает на сайт с #...type=recovery
// (или с ошибкой, если ссылка устарела/уже использована) — иногда без нашего ?reset=1,
// если адрес не в списке разрешённых. Запоминаем это ДО того, как клиент прочитает и сотрёт адрес.
const _rq = new URLSearchParams((location.hash || '').replace(/^#/, '') + '&' + location.search.replace(/^\?/, ''));
export const recovery = {
  link: _rq.get('type') === 'recovery' || _rq.has('reset'),
  error: (_rq.get('error_code') || _rq.get('error')) && /recover|otp|expired|access_denied|link/i.test(location.href)
    ? (_rq.get('error_code') || _rq.get('error')) : ''
};
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.47.10/+esm';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'profi3d-auth' }
});

// Служебный адрес для аккаунтов без почты: login@users.profi3d.
// Настоящая почта (если её указали) становится адресом входа — тогда работает сброс пароля.
const SYNTH_DOMAIN = 'users.profi3d.app';
const synthEmail = login => login.toLowerCase() + '@' + SYNTH_DOMAIN;
const LOGIN_RE = /^[a-z0-9_-]{3,32}$/;

export const normLogin = l => String(l || '').trim().toLowerCase();
export const validLogin = l => LOGIN_RE.test(normLogin(l));
const isSynth = email => typeof email === 'string' && email.endsWith('@' + SYNTH_DOMAIN);

function authError(e) {
  const m = (e && e.message) || '';
  if (/already registered|already been registered|exists/i.test(m)) return 'Такой логин уже занят';
  if (/invalid login credentials/i.test(m)) return 'Неверный логин или пароль';
  if (/password should be at least/i.test(m)) return 'Пароль слишком короткий';
  if (/email/i.test(m) && /invalid/i.test(m)) return 'Неверный адрес почты';
  if (/rate limit|too many/i.test(m)) return 'Слишком много попыток, подождите минуту';
  return m || 'Ошибка сервера';
}

// ---------------------------------------------------------------- аккаунт
// Регистрация: логин + пароль, почта по желанию (нужна только для восстановления).
export async function signUp(login, password, email, info) {
  login = normLogin(login);
  if (!validLogin(login)) throw new Error('Логин: латинские буквы, цифры, «-» или «_», 3–32 символа');
  if (!password || password.length < 6) throw new Error('Пароль не короче 6 символов');
  email = String(email || '').trim();
  const authEmail = email || synthEmail(login);
  const { data, error } = await sb.auth.signUp({
    email: authEmail,
    password,
    options: { data: { login, real_email: email, ...(info || {}) } }
  });
  if (error) throw new Error(authError(error));
  return data;
}

// Вход по логину: находим адрес аккаунта (служебный или настоящий) и входим по нему.
export async function signIn(login, password) {
  login = normLogin(login);
  if (!login || !password) throw new Error('Введите логин и пароль');
  let email = synthEmail(login);
  const { data: resolved } = await sb.rpc('login_email', { p_login: login });
  if (resolved) email = resolved;
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(authError(error));
  return data;
}

// Выход только на этом устройстве (по умолчанию Supabase выходит сразу везде — и в Базисе, и в телефоне).
export async function signOut() { await sb.auth.signOut({ scope: 'local' }); }

// ---- Устройства, где выполнен вход (schema14.sql)
export async function mySessions() {
  const { data, error } = await sb.rpc('my_sessions');
  if (error) throw new Error(/my_sessions|schema cache/i.test(error.message) ? 'Список устройств ещё не включён на сервере' : error.message);
  return data || [];
}
export async function endSession(id) { const { error } = await sb.rpc('end_session', { p_id: id }); if (error) throw new Error(error.message); }
export async function endOthers() { const { error } = await sb.auth.signOut({ scope: 'others' }); if (error) throw new Error(error.message); }
// Вход на этом устройстве завершили удалённо? Тогда выходим и здесь. Нет сети — считаем, что всё в порядке.
export async function sessionAlive() {
  if (!await session()) return true;
  const { error } = await sb.auth.getUser();
  if (!error || !/session_not_found|user_not_found/.test(error.code || '') && error.name !== 'AuthSessionMissingError') return true;
  try { await signOut(); } catch { /* вход уже удалён */ }
  return false;
}

export async function session() {
  const { data } = await sb.auth.getSession();
  return data.session || null;
}
export function onAuth(cb) { return sb.auth.onAuthStateChange((_e, s) => cb(s)); }
// Вход по ссылке для смены пароля (событие приходит, даже если ?reset=1 потерялся).
sb.auth.onAuthStateChange(e => {
  if (e === 'PASSWORD_RECOVERY' && !recovery.link) { recovery.link = true; dispatchEvent(new Event('kontur-recovery')); }
});
// Есть ли сессия (после перехода по ссылке из письма — временная, для смены пароля).
export async function hasSession() { const { data } = await sb.auth.getSession(); return !!data.session; }

// Профиль текущего пользователя (логин, роль, блокировка, почта).
export async function myProfile() {
  const s = await session();
  if (!s) return null;
  const { data, error } = await sb.from('profiles').select('*').eq('id', s.user.id).maybeSingle();
  if (error) throw new Error(error.message);
  if (data) data.hasRealEmail = !isSynth(s.user.email);
  return data;
}

// Привязать/сменить почту для восстановления пароля.
// Почта всегда сохраняется в профиль. Дополнительно пробуем сделать её адресом входа
// (нужно для сброса пароля письмом) — это может требовать подтверждения и настроенного SMTP.
// Возвращаем пометку: '' — адрес входа сменён сразу, 'pending_confirm' — ждёт подтверждения,
// 'needs_setup' — пока работает только как контакт (нужны SMTP/серверная функция).
export async function setRecoveryEmail(email) {
  email = String(email || '').trim();
  if (!email) throw new Error('Введите почту');
  const s = await session();
  if (!s) throw new Error('Нужно войти');
  const { error: e2 } = await sb.from('profiles').update({ email }).eq('id', s.user.id);
  if (e2) throw new Error(e2.message);
  const { data, error: e1 } = await sb.auth.updateUser({ email });
  if (e1) return 'needs_setup';
  if (data && data.user && data.user.new_email) return 'pending_confirm';
  return '';
}

// Письмо для сброса пароля (только если у аккаунта указана настоящая почта).
export async function sendReset(login) {
  login = normLogin(login);
  const { data: email } = await sb.rpc('login_email', { p_login: login });
  if (!email || isSynth(email)) throw new Error('У этого аккаунта не указана почта — сбросить пароль письмом нельзя. Обратитесь к администратору.');
  const redirectTo = location.origin + location.pathname.replace(/[^/]*$/, '') + '?reset=1';
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw new Error(authError(error));
  return email;
}

// Применить новый пароль (на странице, открытой по ссылке из письма).
export async function applyNewPassword(password) {
  if (!password || password.length < 6) throw new Error('Пароль не короче 6 символов');
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(authError(error));
}

// ---------------------------------------------------------------- модели
// Список своих моделей (или, у админа, можно передать ownerId).
// Картинки (thumb) в списках не запрашиваем: они тяжёлые, их по видимым карточкам берёт thumbs.js через getThumbs.
let hasThumb = true, hasPub = true, hasBf = true;   // published — schema-feed.sql, bfile_* — schema11.sql
export async function listModels(ownerId) {
  const run = cols => { let q = sb.from('models').select(cols).order('updated_at', { ascending: false }); if (ownerId) q = q.eq('owner', ownerId); return q; };
  const base = 'id,owner,slug,name,ord,parts,share_code,views,updated_at';
  const cols = () => base + (hasPub ? ',published' : '') + (hasBf ? ',bfile_name,bfile_size' : '');
  let { data, error } = await run(cols());
  if (error && /bfile/.test(error.message)) { hasBf = false; ({ data, error } = await run(cols())); }
  if (error && /published/.test(error.message)) { hasPub = false; ({ data, error } = await run(cols())); }
  if (error) throw new Error(error.message);
  return data || [];
}
// Картинки нескольких моделей: [{ id, thumb }].
export async function getThumbs(ids) {
  const { data, error } = await sb.from('models').select('id,thumb').in('id', ids);
  if (error) throw new Error(error.message);
  return data || [];
}
// Сохранить превью модели (владелец или админ).
export async function setThumb(id, thumb) {
  if (!hasThumb) return false;
  const { error } = await sb.from('models').update({ thumb }).eq('id', id);
  if (error) { if (/thumb/.test(error.message)) hasThumb = false; return false; }
  return true;
}

// Картинка для ссылки (schema26.sql, sharecard.js)
export async function setCard(id, card) {
  const { error } = await sb.from('models').update({ card }).eq('id', id);
  return !error;
}

// Название и номер договора для обложки (share_card, schema27.sql); номер, исправленный вручную; миниатюра одной модели
export async function shareCard(code) { const { data, error } = await sb.rpc('share_card', { p_code: code }); return error ? null : data; }
export async function setCardNo(id, no) { const { error } = await sb.from('models').update({ card_no: no || null }).eq('id', id); if (error) throw new Error(error.message); }
export async function oneThumb(id) { const { data } = await sb.from('models').select('thumb').eq('id', id).maybeSingle(); return (data && data.thumb) || ''; }

// Все модели (для админа; RLS отдаёт их только администратору).
export async function listAllModels() {
  const run = cols => sb.from('models').select(cols).order('updated_at', { ascending: false });
  const base = 'id,owner,slug,name,ord,parts,share_code,views,updated_at,created_at';
  const cols = () => base + (hasPub ? ',published' : '') + (hasBf ? ',bfile_name,bfile_size' : '');
  let { data, error } = await run(cols());
  if (error && /bfile/.test(error.message)) { hasBf = false; ({ data, error } = await run(cols())); }
  if (error && /published/.test(error.message)) { hasPub = false; ({ data, error } = await run(cols())); }
  if (error) throw new Error(error.message);
  return data || [];
}

// ---------------------------------------------------------------- лента «Работы пользователей» (schema-feed.sql)
// Есть ли на сервере лента (выполнен ли schema-feed.sql): после первой ошибки «нет функции» — false.
export const feedReady = () => hasPub;
// Опубликованные владельцами модели, новые сверху; before — дата «at» последней карточки (для подгрузки).
export async function publicWorks(limit = 20, before = null) {
  const { data, error } = await sb.rpc('public_works', { p_limit: limit, p_before: before });
  if (error) { if (/public_works|function/i.test(error.message)) hasPub = false; throw new Error(error.message); }
  return Array.isArray(data) ? data : [];
}
// Показать/убрать свою модель в ленте (владелец или админ).
export async function setPublished(id, on) {
  const { error } = await sb.rpc('set_published', { p_model: id, p_on: !!on });
  if (error) throw new Error(/set_published|function/i.test(error.message) ? 'Лента ещё не включена на сервере: нужно выполнить backend/schema-feed.sql в Supabase.' : error.message);
}

// Полная модель по id (владелец или админ).
export async function getModel(id) {
  const { data, error } = await sb.from('models').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

// Модель по коду ссылки (для клиента/цеха, без входа).
// ver — версия из кеша браузера (sharecache.js): если модель не менялась, data не приходит, а приходит same: true.
let hasShareVer = true;   // model_by_share_v — backend/schema21.sql
export async function modelByShare(code, ver = null) {
  if (hasShareVer) {
    const { data, error } = await sb.rpc('model_by_share_v', { p_code: code, p_ver: ver });
    if (!error) return data; // { name, ord, data | same, ver } или null
    if (!/model_by_share_v|function|schema cache/i.test(error.message)) throw new Error(error.message);
    hasShareVer = false;
  }
  const { data, error } = await sb.rpc('model_by_share', { p_code: code });
  if (error) throw new Error(error.message);
  return data; // { name, ord, data } или null
}

// «Таймер» ссылки (backend/schema13.sql): до какого времени модель открывается по ссылке; null — без срока.
// Возвращает undefined, если колонки ещё нет на сервере или нет прав, — тогда таймер не показываем.
export async function getShareUntil(ref) {
  const q = sb.from('models').select('id,share_until');
  const { data, error } = await (ref.id ? q.eq('id', ref.id) : q.eq('share_code', ref.code)).maybeSingle();
  return error || !data ? undefined : { id: data.id, until: data.share_until };
}
export async function setShareUntil(id, until) {
  const { data, error } = await sb.from('models').update({ share_until: until }).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || !data.length) throw new Error('нет прав на эту модель');
}

// Сохранить/обновить модель владельца (upsert по slug).
export async function saveModel(m) {
  const s = await session();
  if (!s) throw new Error('Нужно войти');
  const row = {
    owner: s.user.id, slug: m.slug, name: m.name, ord: m.ord || null,
    parts: m.parts || null, data: m.data, updated_at: new Date().toISOString()
  };
  const { data, error } = await sb.from('models').upsert(row, { onConflict: 'owner,slug' }).select('id,slug,share_code').single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteModel(id) {
  // файл Базиса модели тоже убираем (если был)
  try { const r = await bfileInfo(id); if (r && r.bfile_name) await sb.storage.from('bfiles').remove([bfPath(r.owner, r.id)]); } catch { /* не критично */ }
  const { error } = await sb.from('models').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- файл Базиса (.b3d) у модели (schema11.sql)
// Лежит в приватном хранилище «bfiles»: <владелец>/<id модели>.b3d. Владелец прикладывает и удаляет,
// владелец и админ скачивают напрямую, по ссылке «Для конструктора» — через функцию bfile (проверяет код ссылки).
const bfPath = (owner, id) => owner + '/' + id + '.b3d';
export async function bfileInfo(id) {
  const { data, error } = await sb.from('models').select('id,owner,name,bfile_name,bfile_size').eq('id', id).maybeSingle();
  if (error) { if (/bfile/.test(error.message)) return null; throw new Error(error.message); }
  return data;
}
export async function uploadBfile(row, file) {
  if (!/\.b3d$/i.test(file.name)) throw new Error('Нужен файл Базиса с расширением .b3d');
  if (file.size > 50 * 1048576) throw new Error('Файл больше 50 МБ');
  const { error } = await sb.storage.from('bfiles').upload(bfPath(row.owner, row.id), file, { contentType: 'application/octet-stream', upsert: true });
  if (error) throw new Error(/bucket|not found/i.test(error.message) ? 'Хранилище файлов Базиса ещё не включено на сервере.' : error.message);
  const { error: e2 } = await sb.from('models').update({ bfile_name: file.name, bfile_size: file.size }).eq('id', row.id);
  if (e2) throw new Error(e2.message);
}
export async function removeBfile(row) {
  await sb.storage.from('bfiles').remove([bfPath(row.owner, row.id)]).catch(() => {});
  const { error } = await sb.from('models').update({ bfile_name: null, bfile_size: null }).eq('id', row.id);
  if (error) throw new Error(error.message);
}
const dlName = n => String(n || 'model').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'model';
// Ссылка на скачивание (10 минут): своя модель/админ — по id; по ссылке «Для конструктора» — по коду.
export async function bfileUrl(row) {
  const { data, error } = await sb.storage.from('bfiles').createSignedUrl(bfPath(row.owner, row.id), 600, { download: dlName(row.bfile_name || row.name + '.b3d') });
  if (error) throw new Error(error.message);
  return data.signedUrl;
}
// mode 'info' → { name, size } или null; 'url' → { url }.
export async function bfileByShare(code, mode = 'info') {
  const { data, error } = await sb.functions.invoke('bfile', { body: { code, mode } });
  if (error) throw new Error(mode === 'info' ? 'nofn' : 'Не удалось получить файл. Попробуйте позже.');
  return data && (mode === 'info' ? data.file : data) || null;
}

// ---------------------------------------------------------------- портфолио (schema12.sql)
// Одно портфолио на пользователя: заголовок + упорядоченный список своих моделей; ссылка ./?pf=<code>.
let hasPf = true;
export const pfReady = () => hasPf;
export async function myPortfolio() {
  const s = await session(); if (!s) return null;
  const { data, error } = await sb.from('portfolios').select('owner,code,title,items,updated_at').eq('owner', s.user.id).maybeSingle();
  if (error) { if (/portfolios|relation|schema cache/i.test(error.message)) hasPf = false; return null; }
  return data || { owner: s.user.id, code: null, title: '', items: [] };
}
export async function savePortfolio({ title, items }) {
  const s = await session(); if (!s) throw new Error('Нужно войти');
  const row = { owner: s.user.id, title: String(title || '').slice(0, 120), items: (items || []).slice(0, 200), updated_at: new Date().toISOString() };
  const { data, error } = await sb.from('portfolios').upsert(row, { onConflict: 'owner' }).select('owner,code,title,items,updated_at').single();
  if (error) throw new Error(error.message);
  return data;
}
export async function portfolioByCode(code) {
  const { data, error } = await sb.rpc('portfolio_by_code', { p_code: code });
  if (error) throw new Error(error.message);
  return data;
}

// ---------------------------------------------------------------- время на сайте и вес файлов (schema11.sql)
let hasTime = true;
export async function timePing(sec) {
  if (!hasTime) return;
  const { error } = await sb.rpc('time_ping', { p_sec: Math.round(sec) });
  if (error && /time_ping|function/i.test(error.message)) hasTime = false;
}
// Секунды по часам для всех (только админ). since — 'YYYY-MM-DD'.
export async function userTime(since) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('user_time').select('uid,day,hour,sec').gte('day', since).range(from, from + 999);
    if (error) return null;
    out.push(...(data || [])); if (!data || data.length < 1000) break;
  }
  return out;
}
// Отчёт «Сервисы» (schema19.sql): отметка об открытии и строки отчёта (только админ; null — в базе ещё нет таблицы)
export const rpcRaw = (name, args) => sb.rpc(name, args);
export async function serviceUse(since) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('service_use').select('service,day,who,uid,n').gte('day', since).order('day').order('service').order('who').range(from, from + 999);
    if (error) return null;
    out.push(...(data || [])); if (!data || data.length < 1000) break;
  }
  return out;
}
export async function modelSizes() {
  const { data, error } = await sb.rpc('model_sizes');
  if (error) return null;
  return data || [];
}

// ---------------------------------------------------------------- посещения
// Постоянный id устройства гостя (без входа). По нему гость опознаётся как автор своих выносок.
function visitorId() {
  try {
    let v = localStorage.getItem('profi3d-vid');
    if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('profi3d-vid', v); }
    return v;
  } catch { return ''; }
}

export async function logVisit(modelId, client) {
  const v = visitorId();
  try { await sb.rpc('log_visit', { p_model: modelId || null, p_visitor: v, p_client: !!client }); } catch { /* не критично */ }
}

// ---------------------------------------------------------------- админ
// Посещения с даты (только админ); null — не прочитались. Читаем по 1000 строк, по четыре запроса сразу.
export async function visitRows(since) {
  const out = [], get = from => sb.from('visits').select('model,visitor,client,at').gte('at', since).order('id').range(from, from + 999);
  for (let from = 0; from < 200000; from += 4000) {
    const r = await Promise.all([0, 1000, 2000, 3000].map(k => get(from + k))); if (r.some(x => x.error)) return null;
    for (const x of r) out.push(...(x.data || [])); if ((r[3].data || []).length < 1000) break;
  }
  return out;
}
export async function visitStats() {
  const { data, error } = await sb.rpc('visit_stats');
  if (error) throw new Error(error.message);
  return data || [];
}

export async function listUsers() {
  // без brand_logo: это картинка на сотни килобайт, в списках она не нужна
  const { data, error } = await sb.from('profiles').select('id,login,email,role,blocked,paused,tester,created_at,display_name,first_name,gender,country,city').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}
// Имя одного пользователя (админу — подпись над чужими моделями).
export async function userName(id) {
  const { data } = await sb.from('profiles').select('login,first_name,display_name').eq('id', id).maybeSingle();
  return data ? (data.first_name || data.display_name || data.login) : '';
}
// Сколько пользователей и моделей появилось после since: база отдаёт только числа.
export async function newCounts(since) {
  const one = async t => {
    const { count, error } = await sb.from(t).select('id', { count: 'exact', head: true }).gt('created_at', since);
    if (error) throw new Error(error.message || 'нет ответа'); return count || 0;
  };
  const [u, m] = await Promise.all([one('profiles'), one('models')]);
  return { u, m };
}

// ---------------------------------------------------------------- кто в сети (Realtime Presence)
// Каждый вошедший отмечается в канале «online» (без записи в базу); админ видит список id.
let presCh = null, presTracked = null;
const presSubs = new Set();
const presIds = () => {
  if (!presCh) return [];
  const s = new Set();
  for (const metas of Object.values(presCh.presenceState())) for (const m of metas || []) if (m && m.id) s.add(m.id);
  return [...s];
};
function presChannel(key) {
  if (presCh) return presCh;
  presCh = sb.channel('profi3d-online', { config: { presence: { key: key || 'anon-' + Math.random().toString(36).slice(2) } } });
  presCh.on('presence', { event: 'sync' }, () => { const ids = presIds(); presSubs.forEach(cb => { try { cb(ids); } catch { /* */ } }); });
  presCh.subscribe(st => { if (st === 'SUBSCRIBED' && presTracked) presCh.track(presTracked); });
  return presCh;
}
export function joinPresence(user) {
  if (!user || !user.id) return;
  presTracked = { id: user.id, login: user.login || '', at: new Date().toISOString() };
  const ch = presChannel(user.id);
  try { ch.track(presTracked); } catch { /* ещё не подключён — отметимся при SUBSCRIBED */ }
}
export function watchPresence(cb) {
  presSubs.add(cb); presChannel(); cb(presIds());
  return () => presSubs.delete(cb);
}

export async function setBlocked(userId, blocked) {
  const { error } = await sb.from('profiles').update({ blocked }).eq('id', userId);
  if (error) throw new Error(error.message);
}

// Приостановить: загрузка новых моделей закрыта, остальное работает (schema15.sql)
export async function setPaused(userId, paused) {
  const { error } = await sb.from('profiles').update({ paused }).eq('id', userId);
  if (error) throw new Error(/paused/.test(error.message) ? 'в базе ещё не включена эта функция (schema15.sql)' : error.message);
}

// Тестировщик: метка и ранний доступ (schema25.sql, early.js)
export async function setTester(userId, tester) {
  const { error } = await sb.from('profiles').update({ tester }).eq('id', userId);
  if (error) throw new Error(error.message);
}

export async function setRole(userId, role) {
  const { error } = await sb.from('profiles').update({ role }).eq('id', userId);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- свой бренд (#7)
export async function setMyBrand(display, brand, logo) {
  const { error } = await sb.rpc('set_my_brand', { p_display: display || '', p_brand: brand || '', p_logo: logo || '' });
  if (error) throw new Error(error.message);
}
// Цвет неона для тёмной темы (настройки бренда). Нужен backend/schema4.sql; без него — ошибка.
export async function setMyNeon(color) {
  const { error } = await sb.rpc('set_my_neon', { p_color: color || '' });
  if (error) throw new Error(error.message);
}
// Где показывать логотип: { load, draw }. Нужен backend/schema8.sql; без него — ошибка.
export async function setMyBrandOpts(opts) {
  const { error } = await sb.rpc('set_my_brand_opts', { p_opts: opts });
  if (error) throw new Error(error.message);
}
// Только бренд по ссылке — приходит раньше самой модели (schema8.sql; без него — null).
export async function brandByShare(code) {
  const { data, error } = await sb.rpc('brand_by_share', { p_code: code });
  return error ? null : data;
}
export async function brandOfModel(id) {
  const { data, error } = await sb.rpc('brand_of_model', { p_model: id });
  if (error) return null;
  return data;
}

// ---------------------------------------------------------------- заметки (#4)
export async function addNote({ code, model, name, partN, partName, body }) {
  const { data, error } = await sb.rpc('add_note', { p_code: code || null, p_model: model || null, p_name: name || '',
    p_part_n: partN == null ? null : partN, p_part_name: partName || null, p_body: body });
  if (error) throw new Error(error.message);
  return data;
}
export async function listNotes({ code, model }) {
  if (code) {
    const { data, error } = await sb.rpc('notes_by_share', { p_code: code });
    if (error) throw new Error(error.message);
    return data || [];
  }
  const { data, error } = await sb.from('notes').select('id,name,part_n,part_name,body,created_at').eq('model', model).order('created_at');
  if (error) throw new Error(error.message);
  return data || [];
}
export async function deleteNote(id) {
  const { error } = await sb.from('notes').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- уведомления
export async function listNotifications() {
  const { data, error } = await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return data || [];
}
export async function deleteNotifications(ids) {
  if (!ids || !ids.length) return;
  const { error } = await sb.from('notifications').delete().in('id', ids);
  if (error) throw new Error(error.message);
}
// Уведомления на телефон (backend/schema24.sql): ключ телефона и «кто следит за моделью по ссылке»
export async function pushRegister() { const { data, error } = await sb.rpc('push_register'); if (error) throw new Error(error.message); return data; }
export async function pushForget(key) { try { await sb.rpc('push_forget', { p_key: key }); } catch { /* ключ забудется сам */ } }
export async function watchModel(code) { try { await sb.rpc('watch_model', { p_code: code }); } catch { /* не критично */ } }
export async function markNotificationsRead(ids) {
  if (!ids || !ids.length) return;
  const { error } = await sb.from('notifications').update({ read: true }).in('id', ids);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- поддержка (#6)
export async function sendSupport({ name, contact, body, page, files }) {
  // Файлы сначала кладём в закрытое хранилище «support» (папка in/<uuid>/), затем отправляем обращение.
  const list = [];
  if (files && files.length) {
    const dir = 'in/' + crypto.randomUUID() + '/';
    let i = 0;
    for (const f of files) {
      const ext = ((f.name.match(/\.([a-z0-9]{1,8})$/i) || [])[1] || 'bin').toLowerCase();
      const path = dir + (++i) + '.' + ext;
      const { error } = await sb.storage.from('support').upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
      if (error) throw new Error('Файл «' + f.name + '» не загрузился: ' + error.message);
      list.push({ path, name: f.name.slice(0, 120), size: f.size, type: f.type || '' });
    }
  }
  const args = { p_name: name || '', p_contact: contact || '', p_body: body, p_page: page || '' };
  if (list.length) args.p_files = list;
  const { data, error } = await sb.rpc('send_support', args);
  if (error) throw new Error(error.message);
  return data;
}
export async function deleteSupport(id) {
  const { data, error } = await sb.rpc('delete_support', { p_id: id });
  if (error) throw new Error(error.message);
  const paths = (data || []).map(f => f.path).filter(Boolean);
  if (paths.length) await sb.storage.from('support').remove(paths).catch(() => {});
}
export async function supportFileUrl(path, download) {
  const { data, error } = await sb.storage.from('support').createSignedUrl(path, 600, download ? { download } : undefined);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}
export async function listSupport() {
  const { data, error } = await sb.from('support').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return data || [];
}
export async function answerSupport(id, reply) {
  const { error } = await sb.rpc('answer_support', { p_id: id, p_reply: reply });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- анкета профиля (schema5.sql)
export async function setMyInfo({ first_name, gender, country, city }) {
  const { error } = await sb.rpc('set_my_info', { p_name: first_name || '', p_gender: gender || '', p_country: country || '', p_city: city || '' });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- каталог «Скрипты» и заказы (schema5.sql)
export async function listScripts() {
  const { data, error } = await sb.from('scripts').select('*').order('sort').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}
export async function saveScript(row, file) {
  row = { ...row, updated_at: new Date().toISOString() };
  if (file) {
    const ext = ((file.name.match(/\.([a-z0-9]{1,8})$/i) || [])[1] || 'bin').toLowerCase();
    const path = 'files/' + crypto.randomUUID() + '.' + ext;
    const { error } = await sb.storage.from('scripts').upload(path, file, { contentType: file.type || 'application/octet-stream' });
    if (error) throw new Error('Файл не загрузился: ' + error.message);
    if (row.file_path) await sb.storage.from('scripts').remove([row.file_path]);
    row.file_path = path; row.file_name = file.name.slice(0, 120);
  }
  const id = row.id; delete row.id; delete row.created_at;
  const q = id ? sb.from('scripts').update(row).eq('id', id) : sb.from('scripts').insert(row);
  const { error } = await q;
  if (error) throw new Error(error.message);
}
export async function deleteScript(row) {
  if (row.file_path) await sb.storage.from('scripts').remove([row.file_path]);
  const { error } = await sb.from('scripts').delete().eq('id', row.id);
  if (error) throw new Error(error.message);
}
export async function scriptFileUrl(path) {
  const { data, error } = await sb.storage.from('scripts').createSignedUrl(path, 600);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}
export async function orderScript({ title, body, contact, files }) {
  const list = [];
  if (files && files.length) {
    const dir = 'in/' + crypto.randomUUID() + '/';
    let i = 0;
    for (const f of files) {
      const ext = ((f.name.match(/\.([a-z0-9]{1,8})$/i) || [])[1] || 'bin').toLowerCase();
      const path = dir + (++i) + '.' + ext;
      const { error } = await sb.storage.from('orders').upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
      if (error) throw new Error('Файл «' + f.name + '» не загрузился: ' + error.message);
      list.push({ path, name: f.name.slice(0, 120), size: f.size, type: f.type || '' });
    }
  }
  const { data, error } = await sb.rpc('order_script', { p_title: title, p_body: body, p_contact: contact || '', p_files: list });
  if (error) throw new Error(error.message);
  return data;
}
export async function listOrders() {
  const { data, error } = await sb.from('script_orders').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}
export async function answerOrder(id, price, term, reply, status) {
  const { error } = await sb.rpc('answer_order', { p_id: id, p_price: price || '', p_term: term || '', p_reply: reply || '', p_status: status || 'quoted' });
  if (error) throw new Error(error.message);
}
export async function decideOrder(id, accept) {
  const { error } = await sb.rpc('decide_order', { p_id: id, p_accept: !!accept });
  if (error) throw new Error(error.message);
}
export async function deleteOrder(row) {
  const paths = (row.files || []).map(f => f.path).filter(Boolean);
  if (paths.length) await sb.storage.from('orders').remove(paths);
  const { error } = await sb.rpc('delete_order', { p_id: row.id });
  if (error) throw new Error(error.message);
}
// Монеты для игры «Сдача объекта» (backend/schema18.sql)
export async function gameShop() {
  const { data, error } = await sb.from('game_shop').select('pay,packs,open').eq('id', 1).maybeSingle();   // null — раздел пока только для админов
  if (error) throw new Error(error.message);
  return data;
}
export async function listCoins() {
  const { data, error } = await sb.from('coin_orders').select('id,usr,login,coins,price,note,status,reply,created_at').order('id', { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  return data || [];
}
const coinRpc = async (fn, args) => { const { error } = await sb.rpc(fn, args); if (error) throw new Error(error.message); };
export const orderCoins = (coins, price, note) => coinRpc('order_coins', { p_coins: coins, p_price: price, p_note: note });
export const decideCoins = (id, paid, reply) => coinRpc('decide_coins', { p_id: id, p_paid: !!paid, p_reply: reply || '' });
export const setGameShop = (pay, packs, open) => coinRpc('set_game_shop', { p_pay: pay, p_packs: packs, p_open: !!open });
export async function orderFileUrl(path) {
  const { data, error } = await sb.storage.from('orders').createSignedUrl(path, 600);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

// ---------------------------------------------------------------- «Скачать программы» и настройки сайта (schema7.sql)
export async function listPrograms() {
  const { data, error } = await sb.from('programs').select('*').order('sort').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}
export async function saveProgram(row, file, onProgress) {
  row = { ...row, updated_at: new Date().toISOString() };
  if (file) {
    const ext = ((file.name.match(/\.([a-z0-9]{1,8})$/i) || [])[1] || 'bin').toLowerCase();
    const path = 'files/' + crypto.randomUUID() + '.' + ext;
    if (onProgress) onProgress();
    const { error } = await sb.storage.from('programs').upload(path, file, { contentType: file.type || 'application/octet-stream' });
    if (error) throw new Error('Файл не загрузился: ' + error.message);
    if (row.file_path) await sb.storage.from('programs').remove([row.file_path]);
    row.file_path = path; row.file_name = file.name.slice(0, 160); row.file_size = file.size;
  }
  const id = row.id; delete row.id; delete row.created_at;
  const q = id ? sb.from('programs').update(row).eq('id', id) : sb.from('programs').insert(row);
  const { error } = await q;
  if (error) throw new Error(error.message);
}
export async function deleteProgram(row) {
  if (row.file_path) await sb.storage.from('programs').remove([row.file_path]);
  const { error } = await sb.from('programs').delete().eq('id', row.id);
  if (error) throw new Error(error.message);
}
export async function programFileUrl(row) {
  const { data, error } = await sb.storage.from('programs').createSignedUrl(row.file_path, 600, { download: row.file_name || true });
  if (error) throw new Error(error.message);
  return data.signedUrl;
}
export async function getSetting(key) {
  const { data, error } = await sb.from('site_settings').select('value').eq('key', key).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? data.value : null;
}
export async function setSetting(key, value) {
  const { error } = await sb.from('site_settings').upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

// «Обзор» модели (колонка models.review, schema7.sql): владелец или админ.
export async function setReview(id, review) {
  const { error } = await sb.from('models').update({ review }).eq('id', id);
  if (error) throw new Error(/models_review_size/.test(error.message) ? 'не хватает места в модели (models_review_size)' : /review/.test(error.message) ? 'Обзор ещё не включён на сервере: нужно выполнить backend/schema7.sql в Supabase.' : error.message);
}

// «Выноски» в 3D (таблица callouts, backend/schema-callouts.sql): ставят все, кто открыл модель;
// правят и удаляют владелец модели, админ и вошедший автор (schema9.sql).
// src = { code } (по ссылке) или { model } (своя модель / админ).
const coErr = e => new Error(/callout/.test((e && e.message) || '') && /function|schema cache/i.test(e.message)
  ? 'Выноски ещё не включены на сервере: нужно выполнить backend/schema-callouts.sql в Supabase.' : (e && e.message) || 'Ошибка сервера');
export async function listCallouts(src) {
  const { data, error } = await sb.rpc('callouts_list', { p_code: src.code || null, p_model: src.model || null });
  if (error) throw coErr(error);
  return data || [];
}
// Номера выносок, которые вошедший может править. null — сервер ещё без schema9.sql.
export async function myCallouts(src) {
  const { data, error } = await sb.rpc('callouts_mine', { p_code: src.code || null, p_model: src.model || null, p_vid: visitorId() });
  return error ? null : (data || []).map(Number);
}
export async function saveCallout(src, c) {
  const { data, error } = await sb.rpc('callout_save', { p_code: src.code || null, p_model: src.model || null, p_id: c.id || null,
    p_part_idx: c.part_idx ?? null, p_part_n: c.part_n ?? null, p_pt: c.pt, p_off: c.off || null, p_body: c.body, p_name: c.name || '', p_vid: visitorId() });
  if (error) throw coErr(error);
  return data;
}
export async function deleteCallout(src, id) {
  const { error } = await sb.rpc('callout_delete', { p_code: src.code || null, p_model: src.model || null, p_id: id, p_vid: visitorId() });
  if (error) throw coErr(error);
}

// «Сообщения от администрации» (таблица broadcasts, backend/schema10.sql): читают все, пишут только админы.
// only_to — сообщение только этому пользователю (проверка «только мне»); null — всем.
const bcErr = e => new Error(/broadcasts/.test((e && e.message) || '') && /relation|schema cache|does not exist/i.test(e.message)
  ? 'Сообщения ещё не включены на сервере: нужно выполнить backend/schema10.sql в Supabase.' : (e && e.message) || 'Ошибка сервера');
export async function newBroadcasts(afterId, uid, sinceIso) {
  let q = sb.from('broadcasts').select('id,title,body,only_to,created_at').eq('active', true).gt('id', afterId || 0)
    .order('id', { ascending: true }).limit(5);
  if (sinceIso) q = q.gte('created_at', sinceIso);
  q = uid ? q.or('only_to.is.null,only_to.eq.' + uid) : q.is('only_to', null);
  const { data, error } = await q;
  if (error) throw bcErr(error);
  return data || [];
}
export async function listBroadcasts() {
  const { data, error } = await sb.from('broadcasts').select('id,title,body,only_to,active,created_by,created_at').order('id', { ascending: false }).limit(50);
  if (error) throw bcErr(error);
  return data || [];
}
export async function sendBroadcast({ title, body, onlyTo }) {
  const { error } = await sb.from('broadcasts').insert({ title: (title || '').slice(0, 120), body: body.slice(0, 2000), only_to: onlyTo || null });
  if (error) throw bcErr(error);
}
export async function setBroadcastActive(id, active) {
  const { error } = await sb.from('broadcasts').update({ active }).eq('id', id);
  if (error) throw bcErr(error);
}
