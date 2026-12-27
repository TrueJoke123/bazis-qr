// Supabase Edge Function «prices»: поиск товаров и цен на profikz.kz и mebelschik.kz.
// Браузер не может читать эти сайты сам (запрет CORS), поэтому PROFI3D спрашивает цены здесь.
// Вызов: GET /functions/v1/prices?q=ЛДСП+16  →  { items: [{ site, name, price, unit, url }] }
//        &page=N — страница поиска (в ответе last: { сайт: число страниц }); &sites=profikz,mebelschik — какие сайты
// Без входа — только публичный поиск двух магазинов. Свои магазины человека (POST) — ниже, только для вошедших.
// Разворачивается с выключенной проверкой JWT (verify_jwt = false) — см. backend/НАСТРОЙКА.md.

const SITES = {
  profikz: 'https://profikz.kz',
  mebelschik: 'https://mebelschik.kz',
};
const ORIGINS = [/^https:\/\/truejoke123\.github\.io$/, /^https?:\/\/(www\.)?kontur-3d\.asia$/, /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/];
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

async function fetchPage(site, q, page) {
  const url = SITES[site] + '/catalog/?q=' + encodeURIComponent(q) + (page > 1 ? '&PAGEN_2=' + page : '');
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ru' }, signal: ctl.signal });
    if (!r.ok) return { error: 'HTTP ' + r.status, items: [], last: 1 };
    const html = await r.text();
    const last = Math.max(1, ...[...html.matchAll(/PAGEN_2=(\d+)/g)].map((m) => +m[1]));
    return { items: site === 'profikz' ? parseProfikz(html) : parseMebelschik(html), last };
  } catch (e) {
    return { error: String(e && e.message || e), items: [], last: 1 };
  } finally { clearTimeout(t); }
}

// Одна страница поиска на каждом сайте (сайты опрашиваются параллельно). Больше страниц — отдельными
// вызовами с &page=N: так запрос не упирается в лимит времени функции, а паузы держит браузер.
export async function search(q, sites = Object.keys(SITES), page = 1) {
  const list = sites.filter((s) => SITES[s]);
  const res = await Promise.all(list.map((s) => fetchPage(s, q, page)));
  return { q, page, items: res.flatMap((r) => r.items),
    last: Object.fromEntries(list.map((s, i) => [s, res[i].last])),
    errors: res.map((r, i) => r.error ? list[i] + ': ' + r.error : '').filter(Boolean) };
}

// ---------------------------------------------------------------- магазины, которые добавил сам человек
// POST { mode: 'detect', url } — проверить сайт: найти адрес поиска и прочитать цены → { tpl, items, name }
//      { mode: 'search', tpl, q } — поиск товара; в tpl место запроса — {q}
//      { mode: 'item', url } — цена одного товара по ссылке
// Только для вошедших пользователей; только https и публичные адреса; страница целиком наружу не отдаётся.
const OWN_MAX = 3e6, BROWSER_UA = UA;

export function publicUrl(raw) {
  let u; try { u = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { throw new Error('Это не похоже на адрес сайта'); }
  if (u.protocol === 'http:') u.protocol = 'https:';
  const h = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || !/^[a-z0-9.-]+\.[a-z][a-z0-9-]+$/.test(h) || /(^|\.)(localhost|local|internal|lan|home|corp|test|supabase\.co|supabase\.in|supabase\.com)$/.test(h)) throw new Error('Такой адрес не подходит');
  u.hash = ''; return u;
}
const privateIp = (ip) => {
  const m = ip.match(/^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/i);
  if (m) { const [a, b] = [+m[1], +m[2]]; return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b > 15 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 100 && b > 63 && b < 128) || (a === 198 && (b === 18 || b === 19)); }
  return !/^[23]/.test(ip);                              // IPv6: наружу смотрят только 2000::/3
};
async function safeHost(h) {
  // @ts-ignore: Deno есть только на сервере
  if (typeof Deno === 'undefined' || !Deno.resolveDns) return;
  const get = async (t) => { try { return await Deno.resolveDns(h, t); } catch { return []; } };
  const ips = (await Promise.all([get('A'), get('AAAA')])).flat();
  if (ips.some(privateIp)) throw new Error('Такой адрес не подходит');
}
async function page(raw, ms = 9000) {
  let u = publicUrl(raw);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    for (let i = 0; i < 5; i++) {                          // переадресации проверяем так же, как сам адрес
      await safeHost(u.hostname);
      const r = await fetch(u, { redirect: 'manual', signal: ctl.signal, headers: { 'User-Agent': BROWSER_UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'ru,kk;q=0.8,en;q=0.5' } });
      const loc = r.headers.get('location');
      if (r.status >= 300 && r.status < 400 && loc) { if (r.body) await r.body.cancel(); u = publicUrl(new URL(loc, u).href); continue; }
      if (!r.ok) { if (r.body) await r.body.cancel(); throw new Error(r.status === 403 || r.status === 429 || r.status === 503 || r.status === 401 ? 'Магазин закрыт от автоматического чтения (' + r.status + ')' : 'Магазин ответил ошибкой ' + r.status); }
      if (!/html|xml|json|text/i.test(r.headers.get('content-type') || 'html')) { if (r.body) await r.body.cancel(); throw new Error('По этому адресу не страница магазина'); }
      const rd = r.body.getReader(), parts = []; let n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; if (n > OWN_MAX) { await rd.cancel(); break; } }
      const buf = new Uint8Array(n); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
      const head = new TextDecoder('latin1').decode(buf.subarray(0, 3000));
      const cs = ((r.headers.get('content-type') || '').match(/charset=["']?([\w-]+)/i) || head.match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
      let html; try { html = new TextDecoder(cs).decode(buf); } catch { html = new TextDecoder().decode(buf); }
      return { html, url: u.href };
    }
    throw new Error('Слишком много переадресаций');
  } catch (e) { throw e && e.name === 'AbortError' ? new Error('Магазин не ответил вовремя') : e instanceof TypeError ? new Error('Сайт не открылся. Проверьте адрес') : e; } finally { clearTimeout(t); }
}
const entity = (s) => unesc(String(s)).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n > 0x10ffff ? 32 : +n)).replace(/&(laquo|raquo);/g, '"').replace(/&[a-z]+;/gi, ' ');
const plain = (s) => entity(String(s).replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/[\s\u00a0\u202f\u2009]+/g, ' ').trim();
const num = (s) => { let t = String(s ?? '').replace(/[\s\u00a0\u202f\u2009']/g, ''); if (/,\d{3}(\D|$)/.test(t) && !/\.\d{3}/.test(t)) t = t.replace(/,/g, ''); const m = t.replace(',', '.').match(/\d+(\.\d+)?/); return m ? +m[0] : 0; };
const CUR = [[/₸|тенге|(^|[^а-я])тг(?![а-я])|kzt/i, 'KZT'], [/₽|руб|(^|[^а-я])р\.|rub/i, 'RUB'], [/сўм|сум|uzs/i, 'UZS'], [/kgs|(^|[^а-я])сом(?![а-я])/i, 'KGS'], [/byn/i, 'BYN'], [/₴|грн|uah/i, 'UAH'], [/\$|usd/i, 'USD'], [/€|eur/i, 'EUR']];
const curOf = (s) => (CUR.find(([r]) => r.test(s || '')) || [])[1] || '';
const PRICE = /(?<![\d.,])((?:\d{1,3}(?:[ \u00a0\u202f\u2009]\d{3})+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\.\d{3})+|\d{2,8})(?:[.,]\d{1,2})?)\s*(₸|тенге|тг(?![а-я])|kzt|₽|руб|р\.|сўм|сум(?![а-я])|сом(?![а-я])|₴|грн|byn|\$|€)/i;
const absUrl = (h, base) => { try { const u = new URL(entity(h), base); return /^https?:$/.test(u.protocol) ? u.href : ''; } catch { return ''; } };

export function parseAny(html, base) {
  const host = new URL(base).hostname.replace(/^www\./, ''), sets = [];
  const push = (l, name, price, url, cur, unit) => { name = plain(name || '').slice(0, 200); if (name.length > 3 && price > 0 && price < 1e9) l.push({ name, price, url: url || base, cur: cur || '', unit: unit || '' }); };
  // 1. Описание товаров для поисковиков (JSON-LD)
  { const l = [];
    const walk = (o, d) => {
      if (!o || typeof o !== 'object' || d > 8) return; if (Array.isArray(o)) { for (const x of o.slice(0, 200)) walk(x, d + 1); return; }
      const t = [].concat(o['@type'] || []).join();
      if (/Product/i.test(t) && o.name) { const f = [].concat(o.offers || [])[0] || {}; const pr = f.price ?? f.lowPrice ?? (f.priceSpecification && [].concat(f.priceSpecification)[0].price); push(l, o.name, num(pr), absUrl(o.url || f.url || base, base), f.priceCurrency, ''); }
      for (const k in o) if (k !== 'offers') walk(o[k], d + 1);
    };
    for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) { try { walk(JSON.parse(m[1].trim()), 0); } catch { /* бывает с ошибками */ } }
    sets.push(l); }
  // 2. Разметка itemprop
  { const l = [], P = html.split(/itemtype=["']https?:\/\/schema\.org\/Product["']/i).slice(1);
    const prop = (s, n) => { const m = s.match(new RegExp('<([a-z0-9]+)([^>]*\\bitemprop=["\']' + n + '["\'][^>]*)>([\\s\\S]{0,600}?)<', 'i')); if (!m) return ''; const c = m[2].match(/\bcontent=["']([^"']*)["']/i); return c ? c[1] : m[3]; };
    for (const s0 of P) { const s = s0.slice(0, 30000), a = s.match(/<a\b[^>]*\bhref=["']([^"'#]+)["']/i); let nm = prop(s, 'name'); if (!plain(nm)) { const m = s.match(/itemprop=["']name["'][^>]*>([\s\S]{0,400}?)<\/(?:a|h\d|div|span)>/i); nm = m ? m[1] : ''; } push(l, nm, num(prop(s, 'price')), a ? absUrl(a[1], base) : base, prop(s, 'priceCurrency')); }
    sets.push(l); }
  // 3. Обычная вёрстка: ссылка на товар с названием, после неё (до следующего товара) — цена с валютой
  { const l = [], body = html.replace(/<(script|style|noscript|svg|header|footer|nav)\b[\s\S]*?<\/\1>/gi, ' '), A = [];
    for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const h = m[1].match(/\bhref=["']([^"']+)["']/i); if (!h || /^(#|tel:|mailto:|javascript:)/i.test(h[1])) continue;
      const u = absUrl(h[1], base); if (!u || new URL(u).hostname.replace(/^www\./, '') !== host) continue;
      let t = plain(m[2]); if (t.length < 6 || PRICE.test(t)) { const q = m[1].match(/\btitle=["']([^"']{6,})["']/i) || m[2].match(/\balt=["']([^"']{6,})["']/i); const im = !t || PRICE.test(t); t = q && im ? plain(q[1]) : t; }
      t = t.replace(PRICE, '').trim();
      if (t.length < 6 || !/[a-zа-яё]{3}/i.test(t) || /^(подробнее|в корзину|купить|сравнить|смотреть|показать|главная|каталог|добав|быстрый|в корзин|корзина|избранн|заказать|запросить)/i.test(t) || /\/(cart|basket|compare|wishlist|favorites|login|auth|personal)(\/|$|\?)/i.test(u)) continue;
      t = t.replace(/\s*[-–—]\s*фото\s.*$/i, '');
      A.push({ u: u.split('#')[0], t, i: m.index, e: m.index + m[0].length });
    }
    const got = new Map();
    for (let k = 0; k < A.length; k++) {
      const a = A[k]; let end = Math.min(body.length, a.e + 9000); for (let j = k + 1; j < A.length; j++) if (A[j].u !== a.u) { end = Math.min(end, A[j].i); break; }
      const seg = plain(body.slice(a.i, end)).split(a.t).join(' | '), m = seg.match(PRICE); let pr = m ? num(m[1]) : 0, cur = m ? curOf(m[2]) : '';
      if (!pr) { const d = body.slice(a.e, end).match(/data-(?:price|value)=["']([\d., ]+)["']/i); if (d) { pr = num(d[1]); cur = curOf(seg); } }
      if (!pr) continue; const o = got.get(a.u); if (!o || (!o.x && a.t.length > o.t.length)) got.set(a.u, { t: a.t, pr: o ? o.pr : pr, cur: o ? o.cur : cur });
    }
    for (const [u, o] of got) push(l, o.t, o.pr, u, o.cur);
    sets.push(l); }
  const best = sets.reduce((a, b) => b.length > a.length ? b : a, []);
  const page = curOf((html.match(/priceCurrency["'\s:]+(?:content=)?["']?([A-Z]{3})/) || [])[1]) || '';
  return [...new Map(best.map((x) => [x.url + '|' + (x.url === base ? x.name : ''), { ...x, cur: x.cur || page }])).values()].slice(0, 50);
}
const Q = '{q}', fill = (tpl, q) => tpl.split(Q).join(encodeURIComponent(q));
const hits = (items, word) => { const w = word.toLowerCase().slice(0, 4); return items.filter((x) => x.name.toLowerCase().includes(w)).length; };
const title = (html, u) => { const m = html.match(/property=["']og:site_name["'][^>]*content=["']([^"']+)/i); return (m ? plain(m[1]) : new URL(u).hostname.replace(/^www\./, '')).slice(0, 60); };

export async function detect(raw) {
  const t0 = Date.now(), u = publicUrl(raw), tried = new Set(), tpls = []; let name = u.hostname.replace(/^www\./, ''), last = '';
  const put = (t) => { if (t && !tried.has(t)) { tried.add(t); tpls.push(t); } };
  for (const [k, v] of u.searchParams) if (/^(q|query|search|s|text|term|keyword|searchtext|search_query|find|w)$/i.test(k) && v) { const c = new URL(u); c.searchParams.set(k, 'QQQQ'); put(c.href.replace('QQQQ', Q)); }
  try {
    const home = await page(u.origin + '/', 18000); name = title(home.html, home.url);
    for (const f of home.html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
      if (/method=["']?post/i.test(f[1])) continue;
      const inp = [...f[2].matchAll(/<input\b[^>]*>/gi)].map((m) => m[0]), at = (s, n) => { const m = s.match(new RegExp('\\b' + n + '=["\']([^"\']*)["\']', 'i')); return m ? entity(m[1]) : ''; };
      const main = inp.find((i) => /type=["']?search/i.test(i) || /^(q|query|search|s|text|term|keyword|filter_name|search_query)$/i.test(at(i, 'name'))); if (!main || !at(main, 'name')) continue;
      const a = new URL(at('<f ' + f[1] + '>', 'action') || '/', home.url); if (a.hostname !== new URL(home.url).hostname) continue;
      for (const i of inp) if (/type=["']?hidden/i.test(i) && at(i, 'name')) a.searchParams.set(at(i, 'name'), at(i, 'value')); a.searchParams.set(at(main, 'name'), 'QQQQ'); put(a.href.replace('QQQQ', Q));
    }
    const o = new URL(home.url).origin; for (const p of ['/search?q=', '/catalog/?q=', '/search/?q=', '/?s=', '/index.php?route=product/search&search=', '/search?search=', '/product_list?search_term=']) put(o + p + Q);
  } catch (e) { last = String(e && e.message || e); if (!tpls.length) throw e; }
  let best = null;
  for (const tpl of tpls.slice(0, 9)) {
    if (Date.now() - t0 > 42000) break;
    for (const w of ['петля', 'ЛДСП']) {
      try {
        const p = await page(fill(tpl, w), 12000), items = parseAny(p.html, p.url), h = hits(items, w);
        if (h >= 2 && h >= items.length * 0.3) { if (!best || h > best.h) best = { h, tpl, items }; if (h >= 5) return { ok: true, name, tpl, items: best.items.slice(0, 12), n: items.length }; }
      } catch (e) { last = String(e && e.message || e); if (/закрыт/.test(last)) break; }
    }
  }
  if (best) return { ok: true, name, tpl: best.tpl, items: best.items.slice(0, 12), n: best.items.length };
  return { ok: false, name, error: /закрыт|вовремя/.test(last) ? last : 'Цены на этом сайте прочитать не получилось' };
}
export async function ownSearch(tpl, q) {
  if (!String(tpl).includes(Q)) throw new Error('нет места для запроса'); const p = await page(fill(String(tpl).slice(0, 600), q), 15000);
  return { items: parseAny(p.html, p.url) };
}
export async function ownItem(raw) {
  const p = await page(raw, 15000), l = parseAny(p.html, p.url), h1 = plain((p.html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ''), og = (p.html.match(/property=["']og:title["'][^>]*content=["']([^"']+)/i) || [])[1] || '';
  const name = (h1 || plain(og)).slice(0, 200), low = name.toLowerCase(), S = l.filter((x) => x.name.toLowerCase() === low || x.url.split('?')[0] === p.url.split('?')[0]);
  const m = p.html.match(/property=["'](?:product|og):price:amount["'][^>]*content=["']([^"']+)/i) || p.html.match(/itemprop=["']price["'][^>]*content=["']([^"']+)/i);
  if (m && num(m[1])) S.push({ price: num(m[1]), cur: curOf((p.html.match(/price:currency["'][^>]*content=["']([^"']+)/i) || p.html.match(/priceCurrency["'][^>]*content=["']([^"']+)/i) || [])[1]) });
  // цена, которую человек видит под названием, важнее описания для поисковиков (там бывает оптовая)
  const i = p.html.search(/<h1\b/i), seg = i < 0 ? '' : plain(p.html.slice(i, i + 60000)).split(name).join(' | '), t = seg.match(PRICE), tp = t ? num(t[1]) : 0;
  const hit = S.find((x) => Math.abs(x.price - tp) < 1) || (S[0] && tp && tp / S[0].price > .5 && tp / S[0].price < 2 && (!S[0].cur || curOf(t[2]) === S[0].cur) ? { price: tp, cur: S[0].cur } : S[0]), pr = hit ? hit.price : tp, cur = hit ? hit.cur || curOf(t && t[2]) : curOf(t && t[2]);
  if (!pr || !name) throw new Error('Цену на этой странице найти не получилось');
  return { item: { name, price: pr, cur, url: p.url, unit: '' } };
}
const calls = new Map();
async function whoIs(req) {                                // чужими руками по сайтам не ходим: только вошедший пользователь
  // @ts-ignore: Deno есть только на сервере
  const E = (k) => Deno.env.get(k) || '', r = await fetch(E('SUPABASE_URL') + '/auth/v1/user', { headers: { apikey: E('SUPABASE_ANON_KEY') || req.headers.get('apikey') || '', Authorization: req.headers.get('authorization') || '' } });
  if (!r.ok) return ''; return ((await r.json()) || {}).id || '';
}
async function ownShops(req, cors) {
  const out = (d, st = 200) => new Response(JSON.stringify(d), { status: st, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  const id = await whoIs(req); if (!id) return out({ error: 'Нужно войти в аккаунт' }, 401);
  let b; try { const t = await req.text(); if (t.length > 4000) throw 0; b = JSON.parse(t); } catch { return out({ error: 'плохой запрос' }, 400); }
  const now = Date.now(), l = (calls.get(id) || []).filter((t) => now - t < 60000), cost = b.mode === 'detect' ? 8 : 1;
  if (l.length + cost > 120) return out({ error: 'Слишком часто. Подождите минуту' }, 429); for (let i = 0; i < cost; i++) l.push(now); calls.set(id, l); if (calls.size > 2000) calls.clear();
  try {
    if (b.mode === 'detect') return out(await detect(String(b.url || '').trim().slice(0, 600)));
    if (b.mode === 'search') return out(await ownSearch(String(b.tpl || ''), String(b.q || '').trim().slice(0, 120)));
    if (b.mode === 'item') return out(await ownItem(String(b.url || '').trim().slice(0, 900)));
    return out({ error: 'плохой запрос' }, 400);
  } catch (e) { return out({ error: String(e && e.message || e).slice(0, 200) }); }
}

export async function handler(req) {
  const origin = req.headers.get('origin') || '';
  const cors = {
    'Access-Control-Allow-Origin': ORIGINS.some((r) => r.test(origin)) ? origin : 'https://truejoke123.github.io',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Vary': 'Origin',
  };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method === 'POST') return await ownShops(req, cors);
  const u = new URL(req.url);
  const q = (u.searchParams.get('q') || '').trim().slice(0, 120);
  if (!q) return new Response(JSON.stringify({ error: 'нужен q' }), { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } });
  const sites = (u.searchParams.get('sites') || '').split(',').filter(Boolean);
  const page = Math.min(50, Math.max(1, parseInt(u.searchParams.get('page') || '1', 10) || 1));
  const data = await search(q, sites.length ? sites : undefined, page);
  return new Response(JSON.stringify(data), {
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}

// @ts-ignore: Deno есть только на сервере Supabase
if (typeof Deno !== 'undefined') Deno.serve(handler);
