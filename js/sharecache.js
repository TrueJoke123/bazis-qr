// Кеш моделей, открытых по ссылке (IndexedDB kontur-shares): при повторном открытии сервер отдаёт только
// «версия та же», без данных модели, — меньше трафика Supabase. Хранится до 12 моделей, старые убираются.
const MAX = 12;
let dbp = null;
const db = () => dbp || (dbp = new Promise((ok, no) => {
  const q = indexedDB.open('kontur-shares', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('s', { keyPath: 'code' });
  q.onsuccess = () => ok(q.result);
  q.onerror = () => no(q.error);
}));
const req = q => new Promise(ok => { q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); });

// { code, ver, data, at } или null
export async function getShared(code) {
  try { return await req((await db()).transaction('s').objectStore('s').get(code)); } catch { return null; }
}
export async function putShared(code, ver, data) {
  if (!code || !ver || !data) return;
  try {
    const d = await db();
    await new Promise(ok => { const t = d.transaction('s', 'readwrite'); t.objectStore('s').put({ code, ver, data, at: Date.now() }); t.oncomplete = t.onerror = t.onabort = () => ok(); });
    const all = (await req(d.transaction('s').objectStore('s').getAll())) || [];
    if (all.length > MAX) {
      const t = d.transaction('s', 'readwrite'), s = t.objectStore('s');
      all.sort((a, b) => b.at - a.at).slice(MAX).forEach(r => s.delete(r.code));
    }
  } catch { /* приватное окно или нет места — просто без кеша */ }
}
export async function touchShared(r) { if (r) await putShared(r.code, r.ver, r.data); }
