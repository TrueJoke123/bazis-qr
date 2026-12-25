// «Библиотека» текстур: каталог textures/library.json, картинки textures/full, миниатюры textures/thumb (сборка — tools/texlib).
// В модели хранится только ссылка { l: id }, сама картинка берётся с сайта.
const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;
export const libUrl = (id, kind = 'full') => ID.test(id || '') ? `textures/${kind}/${id}.webp` : '';
let job = null;
export function loadLib() {
  return job || (job = fetch('textures/library.json').then(r => { if (!r.ok) throw new Error('каталог не открылся'); return r.json(); }).then(d => {
    const groups = d.groups.filter(g => g.id && g.n), items = d.items.filter(x => ID.test(x.id) && groups.some(g => g.id === x.g));
    for (const x of items) x.s = low([x.n, (groups.find(g => g.id === x.g) || {}).n, x.k].join(' '));
    return { groups, items };
  }).catch(e => { job = null; throw e; }));
}
const low = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
// Каждое слово запроса должно найтись; окончание не важно («дубовый» — «дуб», «белая» — «белый»)
const stem = k => { const s = k.replace(/(ый|ий|ой|ая|яя|ое|ее|ые|ие|[аяыиуое])$/, '').replace(/(ов|ев|янн|н)$/, ''); return s.length > 2 ? s : k; };
export const findLib = (L, g, q) => { const w = low(q).split(/\s+/).filter(Boolean); return L.items.filter(x => (w.length || !g || x.g === g) && w.every(k => x.s.includes(k) || x.s.includes(stem(k)))); };
// Миниатюры грузятся только у видимых плиток
export function watchThumbs(root, box) {
  const see = i => { if (i.dataset.th) { i.style.backgroundImage = `url(${libUrl(i.dataset.th, 'thumb')})`; delete i.dataset.th; } };
  if (!window.IntersectionObserver) { box.querySelectorAll('[data-th]').forEach(see); return null; }
  const o = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { see(e.target); o.unobserve(e.target); } }, { root, rootMargin: '80px' });
  box.querySelectorAll('[data-th]').forEach(i => o.observe(i)); return o;
}
