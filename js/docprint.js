// Вкладка «Печать»: все документы модели списком — печать пачкой, одним PDF или каждый отдельно.
// Документы строятся своими же вкладками, затем открываются все сразу под заставкой и уходят в одно окно печати;
// у каждого документа своя бумага (именованные @page). Выбор и порядок — bqr-print.
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'bqr-print', load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, save = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* память браузера */ } };
const wait = ms => new Promise(r => setTimeout(r, ms));
// вкладка, название, что внутри, бумага: L — A4 альбомная, P — A4 книжная
const DOCS = [
  ['draw', 'Чертёж', 'Листы со штампом, бумага своя у каждого листа', 'D'], ['assembly', 'Сборочный чертёж', 'Все листы сборки', 'L'],
  ['detail', 'Деталировка', '', 'L', [['table', 'Таблица'], ['draw', 'Чертежи деталей']]], ['spec', 'Спецификация', 'Материалы, кромка, фурнитура', 'P'], ['cut', 'Раскрой', 'Карты листов', 'L'],
  ['labels', 'Бирки', 'Размер бирки — как выбран на вкладке «Бирки»', 'B'], ['check', 'Чек-лист', 'Список деталей для отметок', 'P'], ['glass', 'Бланк стекла', '', 'L'], ['mirror', 'Бланк зеркал', '', 'L'],
  ['paint', 'Бланк малярки', '', 'L'], ['veneer', 'ТЗ на шпонирование', '', 'L'], ['smeta', 'Смета', '', 'P', [['cli', 'Для клиента'], ['own', 'С закупочными ценами']]],
];
const SETS = [['Цеху', ['assembly', 'detail', 'cut', 'spec', 'glass', 'mirror', 'paint', 'veneer', 'check'], { detail: 'draw' }], ['Клиенту', ['draw', 'smeta'], { smeta: 'cli' }], ['Все', DOCS.map(d => d[0]).filter(k => k !== 'labels'), {}], ['Снять всё', [], {}]];
let clean = null, busy = false;

// o: tabs() — доступные вкладки, empty(k) — в модели для документа ничего нет, show(k) — открыть вкладку, name, toast, native, active()
export function renderPrint(root, o) {
  if (clean && !busy) clean();
  const S = load(), can = new Set(o.tabs()), ord = [...(S.ord || []), ...DOCS.map(d => d[0])].filter((k, i, a) => a.indexOf(k) === i), list = ord.map(k => DOCS.find(d => d[0] === k)).filter(d => d && can.has(d[0])), on = new Set((S.on || ['assembly', 'spec']).filter(k => can.has(k))), empty = new Set(list.map(d => d[0]).filter(k => o.empty(k)));
  const mode = d => (S.mode || {})[d[0]] || (d[4] ? d[4][0][0] : ''), chosen = () => list.filter(d => on.has(d[0]) && !empty.has(d[0])), put = () => { save({ ...S, on: [...on] }); renderPrint(root, o); };
  const n = chosen().length;
  root.innerHTML = `<div class="dochead"><h1>Печать</h1><span class="muted">${esc(o.name)}</span></div>
    <p class="muted">Отметьте документы. Их можно напечатать сразу все, сохранить одним PDF или каждый отдельно. В открывшемся окне выберите принтер или «Сохранить как PDF».</p>
    <div class="pr-sets">${SETS.map(([t], i) => `<button type="button" data-set="${i}">${t}</button>`).join('')}</div>
    <ol class="pr-list">${list.map((d, i) => { const [k, t, h, , m] = d, no = empty.has(k); return `<li class="${no ? 'no' : on.has(k) ? 'on' : ''}"><label><input type="checkbox" data-k="${k}"${on.has(k) && !no ? ' checked' : ''}${no ? ' disabled' : ''}><span><b>${t}</b><small>${no ? 'В этой модели нет таких деталей' : h}</small></span></label>
      ${m && !no ? `<select data-m="${k}" aria-label="${t}: что печатать">${m.map(([v, x]) => `<option value="${v}"${v === mode(d) ? ' selected' : ''}>${x}</option>`).join('')}</select>` : ''}
      <span class="pr-b"><button type="button" data-up="${i}" title="Выше" aria-label="${t}: выше"${i ? '' : ' disabled'}>↑</button><button type="button" data-dn="${i}" title="Ниже" aria-label="${t}: ниже"${i < list.length - 1 ? '' : ' disabled'}>↓</button><button type="button" data-see="${k}" title="Открыть документ">Открыть</button><button type="button" data-one="${k}" title="Напечатать или сохранить только этот документ"${no ? ' disabled' : ''}>🖨 Печать</button></span></li>`; }).join('')}</ol>
    <div class="pr-go"><button type="button" class="primary" data-go="all"${n ? '' : ' disabled'}>🖨 Одним PDF или пачкой (${n})</button><button type="button" data-go="each"${n > 1 ? '' : ' disabled'}>Каждый отдельным файлом</button><a class="btn" href="?pdf=1" target="_blank" rel="noopener">Объединить с другими PDF</a></div>
    <p class="muted">Документы идут в том порядке, в котором стоят в списке. Правки и настройки берутся с их вкладок.</p>`;
  const all = (q, ev, fn) => root.querySelectorAll(q).forEach(el => { el[ev] = () => fn(el); });
  all('[data-k]', 'onchange', el => { el.checked ? on.add(el.dataset.k) : on.delete(el.dataset.k); put(); });
  all('[data-m]', 'onchange', el => { S.mode = { ...(S.mode || {}), [el.dataset.m]: el.value }; put(); });
  all('[data-set]', 'onclick', el => { const [, l, m] = SETS[el.dataset.set]; on.clear(); l.forEach(k => can.has(k) && on.add(k)); S.mode = { ...(S.mode || {}), ...m }; put(); });
  const mv = (i, d) => { const l = list.map(x => x[0]); [l[i], l[i + d]] = [l[i + d], l[i]]; S.ord = [...l, ...ord.filter(k => !l.includes(k))]; put(); };
  all('[data-up]', 'onclick', el => mv(+el.dataset.up, -1)); all('[data-dn]', 'onclick', el => mv(+el.dataset.dn, 1));
  all('[data-see]', 'onclick', el => o.show(el.dataset.see)); all('[data-one]', 'onclick', el => run([list.find(d => d[0] === el.dataset.one)], false));
  all('[data-go]', 'onclick', el => run(chosen(), el.dataset.go === 'each'));

  async function run(docs, each) { if (busy) return; busy = true; try { await go(docs, each); } finally { busy = false; } }
  async function go(docs, each) {
    const ov = document.createElement('div'); ov.className = 'pr-ov noprint'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Подготовка документов'); ov.innerHTML = '<div class="pr-box"><b></b><progress max="1" value="0"></progress><div class="pr-ob"><button type="button">Отмена</button></div></div>'; document.body.appendChild(ov);
    let stop = false; const say = (t, v) => { ov.querySelector('b').textContent = t; ov.querySelector('progress').value = v; }, btn = ov.querySelector('button'); btn.onclick = () => { stop = true; ov.remove(); if (clean) clean(); };
    const ok = [], bad = [];
    try {
      for (const [i, d] of docs.entries()) {
        if (stop) break; say(`Готовлю: ${d[1]} (${i + 1} из ${docs.length})`, i / docs.length); await wait(30); o.show(d[0]); await wait(60); if (!o.active(d[0])) { bad.push(d[1]); continue; }
        const el = document.getElementById('tab-' + d[0]), m = mode(d); if (d[0] === 'smeta') say('Смета: ищу цены в магазинах…', i / docs.length); if (d[4]) await ready(el, () => stop);
        if (d[0] === 'detail') { const b = el.querySelector(`[data-p="${m === 'draw' ? 'vd' : 'vt'}"]`); if (b) b.click(); } if (d[0] === 'smeta' && m === 'cli') { const b = el.querySelector('#smCli'); if (b) b.click(); }
        (await ready(el, () => stop)) ? ok.push(d) : bad.push(d[1]);
      }
    } catch (e) { console.warn('печать', e); bad.push('ошибка'); }
    o.show('print'); if (stop) return;
    if (bad.length) o.toast('Не подготовились: ' + bad.join(', '), 5000); if (!ok.length) return ov.remove();
    if (!each) { await out(ok, `${o.name} — ${ok.length > 1 ? 'документы' : ok[0][1]}`, ov, say); return ov.remove(); }
    for (const [i, d] of ok.entries()) {
      if (stop) return; await out([d], `${o.name} — ${d[1]}`, ov, say); if (i === ok.length - 1) break;
      // следующий документ — по нажатию: иначе браузер может не показать второе окно печати
      const nx = document.createElement('button'); nx.type = 'button'; nx.className = 'primary'; nx.textContent = 'Дальше: ' + ok[i + 1][1]; say(`Готово ${i + 1} из ${ok.length}`, (i + 1) / ok.length); ov.querySelector('.pr-ob').prepend(nx); nx.focus();
      await new Promise(r => { nx.onclick = r; const t = setInterval(() => { if (stop) { clearInterval(t); r(); } }, 300); }); nx.remove();
    }
    ov.remove();
  }
  // документ построен: содержимое не меняется, картинки загружены
  async function ready(el, stop) {
    const t0 = Date.now(); let last = -1, same = 0;
    while (Date.now() - t0 < 60000 && !stop()) { await wait(140); const n1 = el.innerHTML.length, busy = /Готовлю…|Ищу цены…|Считаю…/.test(el.textContent) || [...el.querySelectorAll('img')].some(i => i.src && !i.complete && i.loading !== 'lazy'); same = !busy && n1 === last && n1 > 60 ? same + 1 : 0; last = n1; if (same >= 3) return true; }
    return el.innerHTML.length > 400;          // цены не дождались — печатаем, что есть
  }
  // открыть выбранные вкладки разом и напечатать
  async function out(docs, title, ov, say) {
    say('Открываю окно печати…', 1); if (clean) clean();
    const st = document.createElement('style'), main = document.querySelector('main'), secs = docs.map(d => document.getElementById('tab-' + d[0])), marks = secs.map(s => { const c = document.createComment(''); s.before(c); return c; }), t0 = document.title, sz = document.getElementById('pageSize'), szt = sz && sz.textContent;
    const lab = (szt || '').match(/@page\s*\{([^}]*)\}/), page = d => d[3] === 'D' ? 'dw0' : 'pr' + d[3]; if (sz) sz.textContent = '';
    st.textContent = `@page prL { size: A4 landscape; margin: 7mm; } @page prP { size: A4; margin: 10mm; } @page prB { ${lab ? lab[1] : 'size: A4; margin: 8mm;'} } @media print { html, body { page: ${page(docs[0])} !important; } ${docs.map(d => `#tab-${d[0]}, #tab-${d[0]} :is(.sc-sheet, .sc-zw):not(.dw-sheet, :has(> .dw-sheet)) { page: ${page(d)} !important; }`).join(' ')} }`;
    if (docs.some(d => d[0] === 'draw')) { const m = await import('./drawsheet.js'); st.textContent += ' ' + m.drawPages(document.getElementById('tab-draw'), docs[0][0] === 'draw'); }
    if (docs[0][3] !== 'D') st.textContent = `@page { ${{ L: 'size: A4 landscape; margin: 7mm;', P: 'size: A4; margin: 10mm;', B: lab ? lab[1] : '' }[docs[0][3]]} } ` + st.textContent;
    secs.forEach(s => { s.classList.add('prn'); s.classList.remove('enter'); main.appendChild(s); }); document.head.appendChild(st); document.body.classList.add('prnall'); document.title = title.replace(/[\\/:*?"<>|]+/g, ' ').trim();
    let done = false; const off = () => { if (done) return; done = true; clean = null; secs.forEach((s, i) => { s.classList.remove('prn'); marks[i].replaceWith(s); }); st.remove(); document.body.classList.remove('prnall'); document.title = t0; if (sz && !sz.textContent) sz.textContent = szt; }; clean = off;
    await wait(350); if (document.fonts) await document.fonts.ready;
    await new Promise(r => { let f = false; const fin = () => { if (f) return; f = true; setTimeout(() => { off(); r(); }, 300); }; addEventListener('afterprint', fin, { once: true });
      // в приложении телефона о конце печати не сообщают, а страницы готовятся уже после print(): ждём нажатия
      if (o.native) { say('Когда печать или сохранение закончится, нажмите «Готово»', 1); const g = document.createElement('button'); g.type = 'button'; g.className = 'primary'; g.textContent = 'Готово'; ov.querySelector('.pr-ob').prepend(g); g.onclick = () => { g.remove(); fin(); }; } else setTimeout(fin, 60000);
      print(); });
  }
}
