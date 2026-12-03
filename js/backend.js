// PROFI3D — клиент бэкенда (Supabase).
// Вход по логину (почта по желанию), модели, посещения, админ.
// Этот файл — единственное место, где сайт общается с базой.
import { SUPABASE_URL, SUPABASE_KEY } from './supabase-config.js';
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
export async function signUp(login, password, email) {
  login = normLogin(login);
  if (!validLogin(login)) throw new Error('Логин: латинские буквы, цифры, «-» или «_», 3–32 символа');
  if (!password || password.length < 6) throw new Error('Пароль не короче 6 символов');
  email = String(email || '').trim();
  const authEmail = email || synthEmail(login);
  const { data, error } = await sb.auth.signUp({
    email: authEmail,
    password,
    options: { data: { login, real_email: email } }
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

export async function signOut() { await sb.auth.signOut(); }

export async function session() {
  const { data } = await sb.auth.getSession();
  return data.session || null;
}
export function onAuth(cb) { return sb.auth.onAuthStateChange((_e, s) => cb(s)); }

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
  const redirectTo = location.origin + location.pathname + '?reset=1';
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
export async function listModels(ownerId) {
  let q = sb.from('models').select('id,slug,name,ord,parts,share_code,views,updated_at').order('updated_at', { ascending: false });
  if (ownerId) q = q.eq('owner', ownerId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data || [];
}

// Все модели (для админа; RLS отдаёт их только администратору).
export async function listAllModels() {
  const { data, error } = await sb.from('models')
    .select('id,owner,slug,name,ord,parts,share_code,views,updated_at')
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

// Полная модель по id (владелец или админ).
export async function getModel(id) {
  const { data, error } = await sb.from('models').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

// Модель по коду ссылки (для клиента/цеха, без входа).
export async function modelByShare(code) {
  const { data, error } = await sb.rpc('model_by_share', { p_code: code });
  if (error) throw new Error(error.message);
  return data; // { name, ord, data } или null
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
  const { error } = await sb.from('models').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- посещения
export async function logVisit(modelId, client) {
  let v = '';
  try {
    v = localStorage.getItem('profi3d-vid') || (Math.random().toString(36).slice(2) + Date.now().toString(36));
    localStorage.setItem('profi3d-vid', v);
  } catch { v = ''; }
  try { await sb.rpc('log_visit', { p_model: modelId || null, p_visitor: v, p_client: !!client }); } catch { /* не критично */ }
}

// ---------------------------------------------------------------- админ
export async function visitStats() {
  const { data, error } = await sb.rpc('visit_stats');
  if (error) throw new Error(error.message);
  return data || [];
}

export async function listUsers() {
  const { data, error } = await sb.from('profiles').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function setBlocked(userId, blocked) {
  const { error } = await sb.from('profiles').update({ blocked }).eq('id', userId);
  if (error) throw new Error(error.message);
}

export async function setRole(userId, role) {
  const { error } = await sb.from('profiles').update({ role }).eq('id', userId);
  if (error) throw new Error(error.message);
}
