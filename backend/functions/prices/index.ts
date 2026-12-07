// Supabase Edge Function «prices»: поиск товаров и цен на profikz.kz и mebelschik.kz.
// Браузер не может читать эти сайты сам (запрет CORS), поэтому PROFI3D спрашивает цены здесь.
// Вызов: GET /functions/v1/prices?q=ЛДСП+16  →  { items: [{ site, name, price, unit, url }] }
// Только чтение публичного поиска двух магазинов; никаких ключей и данных пользователей.
// Разворачивается с выключенной проверкой JWT (verify_jwt = false) — см. backend/НАСТРОЙКА.md.

const SITES = {
  profikz: 'https://profikz.kz',
  mebelschik: 'https://mebelschik.kz',
};
const ORIGINS = [/^https:\/\/truejoke123\.github\.io$/, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/];
const UA = 'Mozilla/5.0 (compatible; PROFI3D-smeta/1.0)';

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const strip = (s) => unesc(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

// profikz.kz (Аспро): карточка = блок «item-title» с названием и ссылкой, дальше — data-value цены.
export function parseProfikz(html) {
  const out = [];
  const parts = html.split('class="item-title"').slice(1);
  for (const ch of parts) {
    const a = ch.match(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!a) continue;
    const p = ch.match(/data-currency="KZT" data-value="([\d.]+)"/);
    const me = ch.match(/price_measure">\s*\/?\s*([^<]*)</);
    const name = strip(a[2]);
    if (!name) continue;
    out.push({ site: 'profikz', name, price: p ? +p[1] : 0, unit: me ? strip(me[1]) : '', url: SITES.profikz + a[1] });
  }
  return out;
}

// mebelschik.kz (Интек): у каждой карточки JSON в data-data (название, цена, единица), ссылка рядом.
export function parseMebelschik(html) {
  const out = [];
  const re = /data-id="(\d+)"[^>]*data-data="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) {
    let o;
    try { o = JSON.parse(unesc(m[2])); } catch { continue; }
    if (!o || !o.name) continue;
    const pr = o.prices && o.prices[0];
    const price = pr ? +((pr.discount && pr.discount.use ? pr.discount.value : pr.base && pr.base.value) || 0) : 0;
    const href = html.slice(m.index, m.index + 20000).match(new RegExp('href="(/catalog/[^"]*/' + m[1] + '/)"'));
    out.push({ site: 'mebelschik', name: unesc(o.name).replace(/\s+/g, ' ').trim(), price,
      unit: (o.quantity && o.quantity.measure) || '', url: href ? SITES.mebelschik + href[1] : SITES.mebelschik + '/catalog/?q=' + encodeURIComponent(o.name) });
  }
  return out;
}

async function searchSite(site, q) {
  const url = SITES[site] + '/catalog/?q=' + encodeURIComponent(q);
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru' }, signal: ctl.signal });
    if (!r.ok) return { site, error: 'HTTP ' + r.status, items: [] };
    const html = await r.text();
    return { site, items: site === 'profikz' ? parseProfikz(html) : parseMebelschik(html) };
  } catch (e) {
    return { site, error: String(e && e.message || e), items: [] };
  } finally { clearTimeout(t); }
}

export async function search(q, sites = Object.keys(SITES)) {
  const res = await Promise.all(sites.filter((s) => SITES[s]).map((s) => searchSite(s, q)));
  return { q, items: res.flatMap((r) => r.items), errors: res.filter((r) => r.error).map((r) => r.site + ': ' + r.error) };
}

export async function handler(req) {
  const origin = req.headers.get('origin') || '';
  const cors = {
    'Access-Control-Allow-Origin': ORIGINS.some((r) => r.test(origin)) ? origin : 'https://truejoke123.github.io',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin',
  };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const u = new URL(req.url);
  const q = (u.searchParams.get('q') || '').trim().slice(0, 120);
  if (!q) return new Response(JSON.stringify({ error: 'нужен q' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
  const sites = (u.searchParams.get('sites') || '').split(',').filter(Boolean);
  const data = await search(q, sites.length ? sites : undefined);
  return new Response(JSON.stringify(data), {
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}

// @ts-ignore: Deno есть только на сервере Supabase
if (typeof Deno !== 'undefined') Deno.serve(handler);
