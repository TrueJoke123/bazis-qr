// Ссылки с названием и миниатюрой: мессенджер читает их со страницы-посредника (backend/cloudflare/_worker.js), человек сразу попадает на сайт.
// Пока SHARE_HOST пуст, всё по-старому. Включение: выполнить backend/schema26.sql, поднять страницу, вписать адрес сюда.
export const SHARE_HOST = '';
const done = new Set();
// …/?s=код&f=1&n=Имя → тот же запрос на адресе посредника. В QR остаётся прямая ссылка
export const prettyLink = url => { if (!SHARE_HOST) return url; const i = url.indexOf('?'); return /^\?s=/.test(url.slice(i)) ? SHARE_HOST + '/' + url.slice(i) : url; };
// Картинка на чёрном фоне для ссылки: рисует браузер владельца, один раз за открытие модели
export async function makeCard(viewer, id, api) {
  if (!SHARE_HOST || !id || done.has(id) || !viewer || !viewer.shotCover) return false;
  const url = cardUrl(viewer); if (!url) return false;
  done.add(id); return api.setCard(id, url).catch(() => false);
}
export function cardUrl(viewer, w = 800) {
  const s = viewer.shotCover(['iso'], false, w, 0.525, '#000000')[0]; if (!s) return '';
  for (const q of [.84, .7, .55]) { const u = s.canvas.toDataURL('image/jpeg', q); if (u.length < 150000) return u; }
  return '';
}
