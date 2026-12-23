// «Объединить PDF» (?pdf=1): несколько PDF и картинок — в один файл. Всё считается в браузере, файлы никуда не отправляются.
import { esc } from './model.js';
const LIB = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm';
let lib = null; const load = () => lib || (lib = import(LIB).catch(e => { lib = null; throw e; }));
const A4 = [595.28, 841.89];
const size = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ';

// «1-3, 5, 8-» → номера страниц с нуля; пусто — все. Порядок сохраняется, «5-3» — в обратную сторону.
export function pageList(s, n) {
  const t = String(s || '').replace(/\s/g, ''); if (!t) return [...Array(n).keys()];
  const out = [];
  for (const x of t.split(/[,;]/)) {
    if (!x) continue;
    const m = x.match(/^(\d*)[-–—](\d*)$/) || (/^\d+$/.test(x) ? [0, x, x] : null);
    if (!m || (!m[1] && !m[2])) throw new Error(`не понял страницы «${x}»`);
    const a = +(m[1] || 1), b = +(m[2] || n);
    if (a < 1 || b < 1 || a > n || b > n) throw new Error(`в файле ${n} стр., а указано «${x}»`);
    for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) out.push(i - 1);
  }
  return out;
}
export async function mergePdf(items, opt = {}) {
  const { PDFDocument, degrees } = await load(), out = await PDFDocument.create();
  for (const it of items) {
    if (opt.duplex && out.getPageCount() % 2) out.addPage(out.getPage(out.getPageCount() - 1).getSize() && Object.values(out.getPage(out.getPageCount() - 1).getSize()));
    if (it.img) {
      const im = it.png ? await out.embedPng(it.buf) : await out.embedJpg(it.buf);
      const land = im.width > im.height, [w, h] = land ? [A4[1], A4[0]] : A4, m = 24, k = Math.min((w - 2 * m) / im.width, (h - 2 * m) / im.height);
      const p = out.addPage([w, h]); p.drawImage(im, { x: (w - im.width * k) / 2, y: (h - im.height * k) / 2, width: im.width * k, height: im.height * k });
      if (it.rot) p.setRotation(degrees(it.rot));
    } else {
      const src = await PDFDocument.load(it.buf), pages = await out.copyPages(src, pageList(it.range, src.getPageCount()));
      for (const p of pages) { if (it.rot) p.setRotation(degrees((p.getRotation().angle + it.rot) % 360)); out.addPage(p); }
    }
  }
  return { bytes: await out.save(), pages: out.getPageCount() };
}

export function pdfPage(root, { toast }) {
  const items = []; let name = 'Объединённый', duplex = false, busy = false;
  root.innerHTML = `<div class="doc util"><div class="homehead"><div><small>Файлы не покидают ваше устройство</small><h1>Объединить PDF</h1></div></div>
    <label class="udrop"><input type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp,.pdf" hidden><b>＋ Добавить файлы</b><span>PDF, JPG, PNG — нажмите или перетащите сюда</span></label>
    <div class="ulist"></div>
    <div class="uopts" hidden><label>Имя файла <input type="text" data-o="name" value="${name}"></label>
      <label class="chk"><input type="checkbox" data-o="duplex"> Каждый файл с нового листа (для двусторонней печати)</label>
      <span class="sp"></span><button class="btn ghost" data-o="clear">Очистить</button><button class="btn grad big" data-o="go">Объединить и скачать</button></div>
    <p class="muted umsg"></p></div>`;
  const $ = s => root.querySelector(s), list = $('.ulist'), msg = $('.umsg'), drop = $('.udrop');
  const cnt = it => { if (it.img) return 1; try { return pageList(it.range, it.n).length; } catch { return 0; } };
  const sum = () => { msg.textContent = items.length ? `Файлов: ${items.length}, страниц получится: ${items.reduce((a, x) => a + cnt(x), 0)}` : ''; };
  const draw = () => {
    $('.uopts').hidden = !items.length;
    list.innerHTML = items.map((it, i) => `<div class="urow" draggable="true" data-i="${i}"><i class="ugrip" title="Перетащите, чтобы поменять порядок">⠿</i><b class="un">${i + 1}</b>
      <div class="ut"><b>${esc(it.name)}</b><small>${it.img ? 'картинка' : it.n + ' стр.'} · ${size(it.size)}${it.rot ? ` · поворот ${it.rot}°` : ''}</small></div>
      ${it.img ? '' : `<label>Страницы <input type="text" data-r value="${esc(it.range)}" placeholder="все" title="Например: 1-3, 5"></label>`}
      <span class="ub"><button data-a="rot" title="Повернуть на 90°" aria-label="Повернуть">⟳</button><button data-a="up" title="Выше" aria-label="Выше"${i ? '' : ' disabled'}>↑</button><button data-a="dn" title="Ниже" aria-label="Ниже"${i < items.length - 1 ? '' : ' disabled'}>↓</button><button data-a="rm" title="Убрать" aria-label="Убрать">✕</button></span></div>`).join('');
    sum();
  };
  async function add(files) {
    msg.textContent = 'Читаю файлы…'; let L; try { L = await load(); } catch { msg.textContent = 'Не загрузилась программа объединения — проверьте интернет.'; return; }
    for (const f of files) {
      const pdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf', img = /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
      try {
        if (pdf) { const buf = await f.arrayBuffer(), d = await L.PDFDocument.load(buf); items.push({ name: f.name, size: f.size, buf, n: d.getPageCount(), range: '', rot: 0 }); }
        else if (img) {                               // через холст: любой формат и поворот из телефона
          const b = await createImageBitmap(f), k = Math.min(1, 3000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
          const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
          const o = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9)); items.push({ name: f.name, size: f.size, buf: await o.arrayBuffer(), img: true, rot: 0 });
        } else toast(`«${esc(f.name)}» — не PDF и не картинка`);
      } catch (e) { toast(/encrypt/i.test(e.message || '') ? `«${esc(f.name)}» защищён паролем — объединить нельзя` : `Не удалось прочитать «${esc(f.name)}»`, 5000); }
    }
    draw();
  }
  drop.querySelector('input').onchange = e => { add([...e.target.files]); e.target.value = ''; };
  const over = e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.stopPropagation(); drop.classList.add('on'); } };
  root.ondragover = over; root.ondragleave = () => drop.classList.remove('on');
  root.ondrop = e => { drop.classList.remove('on'); if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); add([...e.dataTransfer.files]); } };
  let from = -1;
  list.ondragstart = e => { const r = e.target.closest('.urow'); if (!r) return; from = +r.dataset.i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); };
  list.addEventListener('dragover', e => { if (from >= 0) e.preventDefault(); });
  list.addEventListener('drop', e => { const r = e.target.closest('.urow'); if (from < 0 || !r) return; e.preventDefault(); const [x] = items.splice(from, 1); items.splice(+r.dataset.i, 0, x); from = -1; draw(); });
  list.ondragend = () => { from = -1; };
  list.oninput = e => { if (e.target.matches('[data-r]')) { const it = items[+e.target.closest('.urow').dataset.i]; it.range = e.target.value; e.target.classList.toggle('bad', !cnt(it)); sum(); } };
  list.onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const i = +b.closest('.urow').dataset.i, a = b.dataset.a;
    if (a === 'rm') items.splice(i, 1); else if (a === 'rot') items[i].rot = (items[i].rot + 90) % 360;
    else { const j = i + (a === 'up' ? -1 : 1); [items[i], items[j]] = [items[j], items[i]]; } draw();
  };
  $('.uopts').onclick = async e => {
    const o = e.target.closest('button[data-o]'); if (!o) return;
    if (o.dataset.o === 'clear') { items.length = 0; draw(); return; }
    if (busy) return; busy = true; o.disabled = true; msg.textContent = 'Собираю файл…';
    try {
      duplex = $('[data-o="duplex"]').checked; name = $('[data-o="name"]').value.trim().replace(/[\\/:*?"<>|]/g, ' ').replace(/\.pdf$/i, '') || 'Объединённый';
      const r = await mergePdf(items, { duplex }), a = document.createElement('a'), u = URL.createObjectURL(new Blob([r.bytes], { type: 'application/pdf' }));
      a.href = u; a.download = name + '.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
      msg.textContent = `✓ Готово: ${name}.pdf, ${r.pages} стр., ${size(r.bytes.length)}`;
    } catch (x) { msg.textContent = 'Не получилось: ' + (x.message || x); }
    busy = false; o.disabled = false;
  };
}
