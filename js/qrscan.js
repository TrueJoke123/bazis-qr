// Сканер QR в мобильном приложении: камера + распознавание (BarcodeDetector браузера, если нет — jsQR с CDN).
// Камера недоступна (нет разрешения, старая версия приложения) — можно выбрать фото с QR.
let det = null, jsqr = null;
async function engine() {
  if (det || jsqr) return;
  try {
    if ('BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats()).includes('qr_code')) { det = new window.BarcodeDetector({ formats: ['qr_code'] }); return; }
  } catch { /* нет распознавателя */ }
  jsqr = (await import('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/+esm')).default;
}
const cv = document.createElement('canvas');
// src — video или картинка; возвращает текст QR или ''
export async function readQr(src, w, h, max = 900) {
  await engine();
  const k = Math.min(1, max / Math.max(w, h)); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k));
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, cv.width, cv.height);
  if (det) { try { const r = await det.detect(cv); return r[0] ? r[0].rawValue : ''; } catch { det = null; jsqr = (await import('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/+esm')).default; } }
  const d = g.getImageData(0, 0, cv.width, cv.height), r = jsqr(d.data, d.width, d.height);
  return r ? r.data : '';
}
// Ссылка на наш сайт (новый или старый адрес) → адрес внутри текущего сайта; иначе null
export function ownLink(t) {
  let u; try { u = new URL(String(t).trim()); } catch { return null; }
  const own = /^(www\.)?kontur-3d\.asia$/i.test(u.hostname) || (/^truejoke123\.github\.io$/i.test(u.hostname) && u.pathname.startsWith('/bazis-qr')) || u.origin === location.origin;
  if (!own) return null;
  const page = u.pathname.split('/').pop();
  return './' + (/^[\w-]+\.html$/.test(page) && page !== 'index.html' ? page : '') + u.search + u.hash;
}
export function openScanner({ toast, dialog, esc }) {
  const w = document.createElement('div'); w.id = 'kScan'; w.className = 'kscan';
  w.innerHTML = `<video playsinline muted></video><i class="kfr"></i><p>Наведите камеру на QR-код бирки или ссылки</p>
    <div class="kscb"><button data-s="pic">Выбрать фото</button><button data-s="x">Закрыть</button></div><input type="file" accept="image/*" hidden>`;
  document.body.appendChild(w);
  const v = w.querySelector('video'), p = w.querySelector('p'), inp = w.querySelector('input');
  let stream = null, done = false;
  const close = () => { done = true; if (stream) stream.getTracks().forEach(t => t.stop()); w.remove(); removeEventListener('pagehide', close); };
  addEventListener('pagehide', close);
  const found = t => {
    close(); if (navigator.vibrate) navigator.vibrate(60);
    const to = ownLink(t);
    if (to) { location.href = to; return; }
    const web = /^https?:\/\//i.test(t);
    dialog(`<h2>QR-код</h2><p style="word-break:break-all">${esc(t)}</p><p class="muted">Это не ссылка KONTUR.</p>${web ? `<p><a class="btn" href="${esc(t)}" target="_blank" rel="noopener noreferrer">Открыть в браузере</a></p>` : ''}`);
  };
  w.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; if (b.dataset.s === 'x') close(); else inp.click(); };
  inp.onchange = async () => {
    const f = inp.files[0]; inp.value = ''; if (!f) return;
    try {
      const im = await createImageBitmap(f); let t = '';
      for (const m of [900, 1800, 500]) { t = await readQr(im, im.width, im.height, m); if (t) break; }
      if (t) found(t); else toast('На фото не нашёлся QR-код', 4000);
    } catch { toast('Не удалось прочитать фото', 4000); }
  };
  (async () => {
    try {
      if (!navigator.mediaDevices) throw new Error('no camera');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
      if (done) { stream.getTracks().forEach(t => t.stop()); return; }
      v.srcObject = stream; await v.play();
    } catch { w.classList.add('nocam'); p.textContent = 'Камера недоступна: разрешите её приложению в настройках телефона или обновите приложение («Профиль → Проверить обновление»). Пока можно выбрать фото с QR-кодом.'; return; }
    while (!done) {
      if (v.videoWidth) { let t = ''; try { t = await readQr(v, v.videoWidth, v.videoHeight, 800); } catch { p.textContent = 'Нет связи: распознаватель QR не загрузился'; return; } if (t && !done) return found(t); }
      await new Promise(r => setTimeout(r, 180));
    }
  })();
}
