// Обложка ссылки: чёрный фон, миниатюра изделия, номер договора и название. Её видно в окне «Поделиться», она уходит вместе со ссылкой,
// а когда включён посредник (backend/cloudflare/_worker.js) — мессенджер показывает её прямо у ссылки.
// Пока SHARE_HOST пуст, картинка у ссылки не появляется. Включение: поднять страницу, вписать адрес сюда. SQL — schema26, schema27.
export const SHARE_HOST = '';
const done = new Map();
// …/?s=код&f=1&n=Имя → тот же запрос на адресе посредника. В QR остаётся прямая ссылка
export const prettyLink = url => { if (!SHARE_HOST) return url; const i = url.indexOf('?'); return /^\?s=/.test(url.slice(i)) ? SHARE_HOST + '/' + url.slice(i) : url; };
// Сохранить обложку в базе: только когда её есть кому показать, и только если она изменилась
export async function makeCard(id, cv, tag, api) {
  if (!SHARE_HOST || !id || !cv || done.get(id) === tag) return false;
  done.set(id, tag);
  for (const q of [.86, .74, .6, .45]) { const u = cv.toDataURL('image/jpeg', q); if (u.length < 155000) return api.setCard(id, u).catch(() => false); }
  return false;
}
// Снимок изделия для обложки: из 3D — на чёрном, иначе готовая миниатюра
export const cardShot = (viewer, w = 1600) => { try { const s = viewer.shotCover(['iso'], false, w, 0.525, '#000000')[0]; return s ? s.canvas : null; } catch { return null; } };
export const loadPic = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const F = '"GOST A", "Arial Narrow", Arial, sans-serif';
// { shot, dark — снимок уже на чёрном, name, no, qr: {n, dark(y, x)} | null, w } → canvas 800×420 (или крупнее)
export async function drawCard({ shot, dark, name, no, qr, w = 800 }) {
  try { await document.fonts.load('700 40px "GOST A"', 'Договор №'); } catch { /* запасной шрифт */ }
  const k = w / 800, c = document.createElement('canvas'), W = 800, H = 420; c.width = w; c.height = Math.round(H * k);
  const g = c.getContext('2d'); g.scale(k, k); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high';
  const fit = (t, max, size, weight = 700) => { let s = size; do { g.font = `${weight} ${s}px ${F}`; if (g.measureText(t).width <= max) return t; s -= 2; } while (s > size * 0.62); while (t.length > 3 && g.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; };
  const R = qr ? 590 : W - 36, sw = shot && (shot.naturalWidth || shot.width), sh = shot && (shot.naturalHeight || shot.height), top = 14, bh = 288;
  if (sw) {
    const aw = qr ? 540 : W - 60, s = Math.min(aw / sw, bh / sh), dw = sw * s, dh = sh * s, x = 30 + (aw - dw) / 2, y = top + (bh - dh) / 2;
    g.save(); if (!dark) { g.beginPath(); g.roundRect(x, y, dw, dh, 16); g.clip(); } g.drawImage(shot, x, y, dw, dh); g.restore();
  }
  g.fillStyle = '#a855f7'; g.fillRect(36, 318, 56, 4);
  g.textBaseline = 'alphabetic';
  if (no) { g.fillStyle = '#c9a6ff'; g.fillText(fit(/^(договор|заказ|№)/i.test(no) ? no : 'Договор № ' + no, R - 36, 26), 36, 352); }
  g.fillStyle = '#fff'; g.fillText(fit(name || 'Изделие', R - 36, 40), 36, no ? 396 : 374);
  if (qr) {
    const s = 168, x = W - s - 30, y = 205, m = 10, q = (s - m * 2) / qr.n; g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x, y, s, s, 12); g.fill(); g.fillStyle = '#000';
    for (let a = 0; a < qr.n; a++) for (let b = 0; b < qr.n; b++) if (qr.dark(a, b)) g.fillRect(x + m + b * q, y + m + a * q, q + .12, q + .12);
    g.fillStyle = '#9a96a3'; g.font = `600 17px ${F}`; g.textAlign = 'center'; g.fillText('Открыть в 3D', x + s / 2, y + s + 22);
  }
  return c;
}
