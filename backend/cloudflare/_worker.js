// Посредник для ссылок (Cloudflare Pages): мессенджеру отдаёт название и миниатюру модели, человека сразу отправляет на сайт.
// /?s=КОД&f=1&n=… — страница, /p/КОД.jpg — картинка. Ключ ниже — публичный, тот же, что на сайте (js/supabase-config.js).
const SITE = 'https://kontur-3d.asia/', API = 'https://bdrgkzucrqnrpjsettpb.supabase.co/rest/v1/rpc/share_card', KEY = 'sb_publishable_ztqG6WteHFWmZXOAb6o8NQ_kv_dwPvX';
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const CODE = /^[A-Za-z0-9_-]{4,64}$/;
async function card(code, pic) {
  try {
    const r = await fetch(API, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify({ p_code: code, p_pic: pic }), signal: AbortSignal.timeout(6000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
async function answer(req) {
  const u = new URL(req.url), m = /^\/p\/([A-Za-z0-9_-]{4,64})\.jpg$/.exec(u.pathname);
  if (m) {
    const c = await card(m[1], true), d = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(c && c.pic || '');
    if (!d) return Response.redirect(SITE + 'icons/share.png', 302);
    return new Response(Uint8Array.from(atob(d[2]), x => x.charCodeAt(0)), { headers: { 'content-type': d[1], 'cache-control': 'public, max-age=86400' } });
  }
  const code = u.searchParams.get('s') || '', to = SITE + u.search;
  if (u.pathname !== '/' || !CODE.test(code)) return Response.redirect(SITE, 302);
  const c = await card(code, false), no = c && c.no ? String(c.no).slice(0, 60) : '', name = c && c.name ? (no ? (/^(договор|заказ|№)/i.test(no) ? no : 'Договор № ' + no) + ' · ' : '') + String(c.name).slice(0, 120) : 'KONTUR', pic = c ? `${u.origin}/p/${code}.jpg` : SITE + 'icons/share.png';
  const text = u.searchParams.get('f') === '1' ? '3D-модель, чертежи и бирки' : '3D-модель: вращайте и приближайте';
  return new Response(`<!doctype html><html lang="ru" style="background:#000"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(name)}</title><meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:site_name" content="KONTUR"><meta property="og:title" content="${esc(name)}"><meta property="og:description" content="${esc(text)}"><meta property="og:image" content="${esc(pic)}"><meta property="og:url" content="${esc(u.origin + '/?s=' + code)}"><meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${esc(to)}"></head><body style="color:#fff;font:18px sans-serif;text-align:center;padding-top:30vh"><a style="color:#a855f7" href="${esc(to)}">Открыть «${esc(name)}»</a></body></html>`,
  { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', 'referrer-policy': 'no-referrer' } });
}
export default { fetch: answer };
