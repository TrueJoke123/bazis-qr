// «Скриншот»: какая часть экрана, размер, формат (PNG, JPG, WebP, PDF), прозрачный фон. Сам кадр рисует viewer.shotArea().
const KEY = 'bqr-shot', MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', pdf: 'image/jpeg' };
const bytes = url => { const b = atob(url.split(',')[1]), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

// PDF из одной картинки JPEG: лист A4 по форме кадра, картинка по центру с полем 10 мм
export function imgPdf(jpg, w, h) {
  const land = w >= h, PW = land ? 841.89 : 595.28, PH = land ? 595.28 : 841.89, m = 28.35, k = Math.min((PW - 2 * m) / w, (PH - 2 * m) / h), iw = w * k, ih = h * k;
  const enc = new TextEncoder(), out = [], off = []; let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; out.push(b); len += b.length; };
  const obj = (n, f) => { off[n] = len; put(`${n} 0 obj\n`); f(); put('\nendobj\n'); };
  const draw = `q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${((PW - iw) / 2).toFixed(2)} ${((PH - ih) / 2).toFixed(2)} cm /I Do Q`;
  put('%PDF-1.4\n');
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`));
  obj(4, () => { put(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); put(jpg); put('\nendstream'); });
  obj(5, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
  const x = len; put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map(n => String(off[n]).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`);
  return new Blob(out, { type: 'application/pdf' });
}

export function openShot({ host, viewer, name, toast, onClose = () => {} }) {
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* по умолчанию */ }
  const o = { q: ['1920', '3840', '7680'].includes(s.q) ? s.q : '3840', f: MIME[s.f] ? s.f : 'png', a: !!s.a }; let area = null;
  const box = document.createElement('div'); box.id = 'shotPanel'; box.className = 'objpanel glass ftool'; host.appendChild(box);
  const opt = (l, v) => l.map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('');
  box.innerHTML = `<div class="oph"><b>Скриншот</b><span class="sp"></span><button class="btn ghost icon" data-a="x" title="Закрыть" aria-label="Закрыть">✕</button></div>
    <div class="sw"><button data-m="all">Весь вид</button><button data-m="area">Область</button></div>
    <label class="ft-r"><span>Качество</span><select data-k="q">${opt([['1920', 'Обычное (Full HD)'], ['3840', 'Высокое (4K)'], ['7680', 'Максимальное (8K)']], o.q)}</select></label>
    <label class="ft-r"><span>Формат</span><select data-k="f">${opt([['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP'], ['pdf', 'PDF, лист A4']], o.f)}</select></label>
    <label class="chk ft-t"><input type="checkbox" data-k="a"${o.a ? ' checked' : ''}> Прозрачный фон</label>
    <div class="ft-b"><button class="btn grad" data-a="save">Сохранить</button><button class="btn ghost" data-a="share" hidden>Поделиться</button></div>`;
  const cv = viewer.renderer.domElement, lay = document.createElement('div'); lay.className = 'shotlay'; lay.innerHTML = '<i hidden></i><span>Обведите нужную область</span>'; const rc = lay.firstChild;
  const canShare = (() => { try { return !!navigator.canShare && navigator.canShare({ files: [new File(['1'], 'a.png', { type: 'image/png' })] }); } catch { return false; } })();
  box.querySelector('[data-a=share]').hidden = !canShare;
  const paint = () => {
    box.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', (b.dataset.m === 'area') === lay.isConnected));
    box.querySelector('.ft-t').hidden = o.f !== 'png' && o.f !== 'webp'; box.querySelector('[data-a=save]').disabled = lay.isConnected && !area;
  };
  const areaOn = on => { area = null; rc.hidden = true; lay.classList.remove('has'); if (on) cv.parentElement.append(lay); else lay.remove(); paint(); };
  lay.addEventListener('pointerdown', e => {
    if (e.button > 0) return; e.preventDefault(); const r = lay.getBoundingClientRect(), at = v => [Math.max(0, Math.min(1, (v.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (v.clientY - r.top) / r.height))], p = at(e);
    lay.setPointerCapture(e.pointerId);
    const mv = v => { const q = at(v), x = Math.min(p[0], q[0]), y = Math.min(p[1], q[1]), w = Math.abs(p[0] - q[0]), h = Math.abs(p[1] - q[1]);
      area = w * r.width > 12 && h * r.height > 12 ? { x, y, w, h } : null; rc.hidden = !area; lay.classList.toggle('has', !!area);
      if (area) Object.assign(rc.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' }); paint(); };
    const up = () => { lay.removeEventListener('pointermove', mv); lay.removeEventListener('pointerup', up); lay.removeEventListener('pointercancel', up); };
    lay.addEventListener('pointermove', mv); lay.addEventListener('pointerup', up); lay.addEventListener('pointercancel', up);
  });
  const make = () => {
    const r = viewer.shotArea(area, +o.q, { clear: o.a && (o.f === 'png' || o.f === 'webp'), type: MIME[o.f] }); if (!r || !r.url || r.url.length < 100) throw new Error('пустой снимок');
    const b = bytes(r.url), ext = r.url.startsWith(`data:${MIME[o.f]}`) ? o.f : 'png';           // браузер не умеет WebP — отдаёт PNG
    return new File([o.f === 'pdf' ? imgPdf(b, r.w, r.h) : b], name.replace(/[^\wа-яёА-ЯЁ .-]+/gi, '_') + '.' + ext, { type: o.f === 'pdf' ? 'application/pdf' : MIME[ext] });
  };
  const close = () => { lay.remove(); box.remove(); onClose(); };
  box.onchange = e => { const k = e.target.dataset.k; if (!k) return; o[k] = k === 'a' ? e.target.checked : e.target.value; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* ok */ } paint(); };
  box.onclick = async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.m) return areaOn(b.dataset.m === 'area');
    if (b.dataset.a === 'x') return close();
    let f; try { f = make(); } catch (x) { console.warn('shot', x); toast('Не удалось сделать снимок. Попробуйте качество пониже.', 4000); return; }
    if (b.dataset.a === 'share') { try { await navigator.share({ files: [f] }); } catch { /* отменили */ } return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('Снимок сохранён', 2600);
  };
  paint();
  return { close };
}
