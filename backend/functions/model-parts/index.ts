// Supabase Edge Function «model-parts»: собирает модель, присланную частями (schema22.sql, скрипт KONTUR 4.36+),
// распаковывает и записывает в models. Всё — с токеном самого пользователя: права проверяет база (RLS).
// Вызов: POST { up, len } → ответ как у POST /rest/v1/models (id, share_code). Части удаляет скрипт (part_drop).
// Разворачивается с verify_jwt = false: токен проверяет база при первом же запросе.
const MAX = 60 * 1024 * 1024;

Deno.serve(async (req) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return json({ message: 'POST only' }, 405);
  const auth = req.headers.get('authorization') || '', key = req.headers.get('apikey') || '';
  if (!/^Bearer .+/.test(auth) || !key) return json({ message: 'Нужен вход' }, 401);
  let up = '', len = 0;
  try { const b = await req.json(); up = String(b.up || ''); len = Number(b.len) || 0; } catch { /* пусто */ }
  if (!/^[0-9a-f-]{36}$/i.test(up) || len < 1) return json({ message: 'Неверный запрос' }, 400);

  const base = Deno.env.get('SUPABASE_URL')! + '/rest/v1/';
  const head = { apikey: key, Authorization: auth, 'Content-Type': 'application/json' };
  const g = await fetch(base + 'rpc/part_get', { method: 'POST', headers: head, body: JSON.stringify({ p_up: up, p_len: len }) });
  if (!g.ok) return new Response(await g.text(), { status: g.status, headers: { 'Content-Type': 'application/json' } });
  const text = await g.json();
  if (typeof text !== 'string') return json({ message: 'Пришли не все части модели' }, 409);

  let body: Uint8Array;
  try {
    const bin = atob(text), z = new Uint8Array(bin.length);
    for (let i = 0; i < z.length; i++) z[i] = bin.charCodeAt(i);
    const rd = new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const list: Uint8Array[] = []; let n = 0;
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      n += value.length; if (n > MAX) { await rd.cancel(); return json({ message: 'Модель слишком большая' }, 413); }
      list.push(value);
    }
    body = new Uint8Array(n); let k = 0; for (const c of list) { body.set(c, k); k += c.length; }
  } catch { return json({ message: 'Модель повреждена при передаче' }, 422); }

  const r = await fetch(base + 'models?on_conflict=owner%2Cslug&select=id,share_code', {
    method: 'POST', headers: { ...head, Prefer: 'resolution=merge-duplicates,return=representation' }, body,
  });
  return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json' } });
});
