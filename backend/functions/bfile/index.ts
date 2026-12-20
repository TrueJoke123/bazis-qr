// Supabase Edge Function «bfile»: файл Базиса (.b3d) модели по ссылке «Для конструктора».
// Хранилище «bfiles» приватное; владелец и админ скачивают сами (своими правами), а тот, кому прислали
// ссылку ?s=<код>&f=1, получает здесь временную ссылку (10 минут) — только если код ссылки верный.
// Вызов: POST { code, mode: 'info' | 'url' } → info: { file: { name, size } | null }; url: { url, name }.
// Разворачивается с выключенной проверкой JWT (verify_jwt = false): открывают и без входа.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGINS = [/^https:\/\/truejoke123\.github\.io$/, /^https?:\/\/(www\.)?kontur-3d\.asia$/, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/];

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') || '';
  const cors = {
    'Access-Control-Allow-Origin': ORIGINS.some((r) => r.test(origin)) ? origin : 'https://kontur-3d.asia',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let code = '', mode = 'info';
  try { const b = await req.json(); code = String(b.code || ''); mode = b.mode === 'url' ? 'url' : 'info'; } catch { /* пусто */ }
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(code)) return json({ file: null });

  // Таблицы закрыты и для service_role, поэтому модель ищем функцией bfile_by_share (schema11.sql),
  // а временную ссылку на файл подписывает хранилище с полными правами.
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: rows, error: e1 } = await sb.rpc('bfile_by_share', { p_code: code });
  if (e1) console.error('bfile_by_share', e1.message);
  const m = Array.isArray(rows) ? rows[0] : rows;
  if (!m || !m.bfile_name) return json({ file: null });
  if (mode === 'info') return json({ file: { name: m.bfile_name, size: m.bfile_size } });

  const name = String(m.bfile_name || (m.name + '.b3d')).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'model.b3d';
  const { data, error } = await sb.storage.from('bfiles').createSignedUrl(`${m.owner}/${m.id}.b3d`, 600, { download: name });
  if (error || !data) return json({ error: 'Файл не найден' }, 404);
  return json({ url: data.signedUrl, name });
});
