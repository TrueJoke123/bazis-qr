// Supabase Edge Function «agent»: проверяет модели из очереди model_checks (backend/schema20.sql).
// Правила — те же файлы, что у сайта (js/agentrules.js и дальше), взяты из репозитория по номеру коммита:
// поменялись правила — подставить новый коммит в строке import и развернуть функцию заново.
// Вызывает её база (триггер и расписание). Вход ничего не принимает и наружу ничего не отдаёт: за один вызов
// проверяется одна модель из очереди, пустая очередь — пустой ответ. Поэтому verify_jwt = false безопасен.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkModel, liveErrors, normCfg, RULES, toldKeys } from 'https://cdn.jsdelivr.net/gh/truejoke123/bazis-qr@1bf01a59d17f28f5ffe1dd7093f01ec0966a18b3/js/agentrules.js';

Deno.serve(async () => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: rows, error } = await sb.rpc('agent_claim');
  if (error) { console.error('claim', error.message); return new Response('error', { status: 500 }); }
  const j = rows && rows[0]; if (!j) return new Response('empty');
  const done = { p_id: j.id, p_seq: j.seq, p_rules: RULES, p_src: '', p_report: null as unknown, p_errs: 0, p_told: null as unknown, p_notice: false, p_fail: null as string | null };
  try {
    const cfg = normCfg(j.cfg), r = await checkModel(j.data, cfg, j.anim), live = liveErrors(j.id, r.e, cfg, j.ex);
    done.p_src = r.src; done.p_report = { e: r.e, k: r.k }; done.p_errs = live.length;
    // Пишем владельцу, только если появилось то, о чём ещё не писали.
    const told: string[] = j.told || [], fresh = toldKeys(live).filter((k: string) => !told.includes(k));
    if (fresh.length && !j.quiet && (j.notify === 'all' || (j.notify === 'admins' && j.role === 'admin'))) {
      done.p_notice = true; done.p_told = [...told, ...fresh].slice(-1500);
    }
  } catch (x) { done.p_fail = String((x as Error)?.message || x); console.error(j.id, x); }
  const { error: e2 } = await sb.rpc('agent_done', done);
  if (e2) { console.error('done', e2.message); return new Response('error', { status: 500 }); }
  return new Response('ok');
});
