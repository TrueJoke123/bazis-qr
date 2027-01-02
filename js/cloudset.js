// Настройки человека в его аккаунте (таблица user_settings, schema15.sql).
// Всё, что сайт хранит в localStorage под своими ключами, после входа едет за человеком на любое устройство.
// Таблицы ещё нет или сети нет — всё работает как раньше, только на этом устройстве.
const STATE = 'bqr-sync', MAX = 390000;
const YES = /^(bqr-|kontur-kromka$|kontur-co-color$|profi3d-lang$)/;
// Своё у каждого устройства: метки «просмотрено», кэши, тяжёлые картинки, раскладка экрана.
const NO = /^bqr-(sync|works|render:|tex:|logo:|seen-|dw-bg|dw-tpl|adm|app$|app-(upd|last|logo)|voice-|ar$|upd-seen|tourh|layout|dock-open|snav|cbuf-w|lsize|navpad|sheetzoom|smeta-q)/;
export const syncable = k => YES.test(k) && !NO.test(k);
export const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; } return a.toString(36) + b.toString(36) + s.length.toString(36); };
const S = localStorage, rawSet = Storage.prototype.setItem, rawDel = Storage.prototype.removeItem;
const state = () => { try { return JSON.parse(S.getItem(STATE)) || {}; } catch { return {}; } };
const put = s => { try { rawSet.call(S, STATE, JSON.stringify(s)); return true; } catch { return false; } };
let api = null, uid = '', timer = 0, busy = false, ready = false;
const dirty = new Set();

Storage.prototype.setItem = function (k, v) { rawSet.call(this, k, v); if (this === S) touch(String(k)); };
Storage.prototype.removeItem = function (k) { rawDel.call(this, k); if (this === S) touch(String(k)); };
function touch(k) { if (!syncable(k)) return; dirty.add(k); if (ready) plan(2500); }
function plan(ms) { clearTimeout(timer); timer = setTimeout(push, ms); }

async function push() {
  if (!ready || busy || !dirty.size) return; busy = true;
  const keys = [...dirty]; dirty.clear();
  try {
    const ses = await api.session(); if (!ses || ses.user.id !== uid) { ready = false; return; }
    const st = state(), rows = [];
    for (const k of keys) { const v = S.getItem(k), h = v === null ? '' : hash(v); if ((st.h && st.h[k] || '') === h || v !== null && v.length > MAX) continue; rows.push({ k, h, row: { user_id: uid, key: k, value: v } }); }
    for (let i = 0; i < rows.length;) {                 // пачками до ~1 МБ
      const part = []; let n = 0; while (i < rows.length && part.length < 100 && (!part.length || n + (rows[i].row.value || '').length < 1e6)) { n += (rows[i].row.value || '').length; part.push(rows[i++]); }
      const { error } = await api.sb.from('user_settings').upsert(part.map(r => r.row), { onConflict: 'user_id,key' });
      if (error) { for (const r of [...part, ...rows.slice(i)]) dirty.add(r.k); throw error; }
      const s = state(); if (s.u !== uid) return; s.h = s.h || {}; for (const r of part) if (r.h) s.h[r.k] = r.h; else delete s.h[r.k]; put(s);
    }
  } catch (e) { console.warn('settings push', e.message || e); if (ready) plan(60000); } finally { busy = false; }
}

// Забрать из аккаунта. o.apply() — можно ли сейчас менять настройки (страница только открылась); o.done(n) — сколько поменялось.
export async function start(a, id, o = {}) {
  if (uid === id) return; api = a; uid = id; ready = false;
  const st = state(), same = st.u === id, h = same ? { ...(st.h || {}) } : {}, rows = [];
  let at = same && st.at || '';
  try {
    for (let from = 0; ; from += 200) {
      let q = a.sb.from('user_settings').select('key,value,updated_at').eq('user_id', id).order('updated_at').order('key').range(from, from + 199); if (at) q = q.gt('updated_at', at);
      const { data, error } = await q; if (error) throw error; rows.push(...data); if (data.length < 200) break;
    }
  } catch (e) { console.warn('settings', e.message || e); if (uid === id) uid = ''; return; }
  if (uid !== id) return;
  if (o.apply && !o.apply() && rows.some(r => syncable(r.key) && r.value !== S.getItem(r.key))) {   // человек уже работает — заберём при следующем открытии
    if (same) { ready = true; if (dirty.size) plan(1500); } else uid = ''; return;
  }
  let n = 0, seen = at;
  for (const r of rows) {
    if (r.updated_at > seen) seen = r.updated_at; if (!syncable(r.key)) continue;
    const v = S.getItem(r.key), lh = v === null ? '' : hash(v), rh = r.value === null ? '' : hash(r.value);
    if (lh === rh) { if (rh) h[r.key] = rh; else delete h[r.key]; continue; }
    if (same && lh !== (h[r.key] || '')) continue;      // здесь поменяли позже и ещё не отправили — оставляем своё
    try { if (r.value === null) rawDel.call(S, r.key); else rawSet.call(S, r.key, r.value); } catch { continue; }
    if (rh) h[r.key] = rh; else delete h[r.key]; dirty.delete(r.key); n++;
  }
  // На устройстве до этого работал другой человек: его настройки в этот аккаунт не отправляем, пока их не изменят.
  const local = Object.keys(S).filter(syncable); if (!same && st.u) for (const k of local) if (!(k in h)) h[k] = hash(S.getItem(k));
  put({ u: id, h, at: seen });
  for (const k of new Set([...local, ...Object.keys(h)])) { const v = S.getItem(k); if ((v === null ? '' : hash(v)) !== (h[k] || '')) dirty.add(k); }
  ready = true; if (n && o.done) o.done(n); if (dirty.size) plan(1500);
}
export function stop() { uid = ''; ready = false; clearTimeout(timer); }
document.addEventListener('visibilitychange', () => { if (document.hidden && dirty.size) { clearTimeout(timer); push(); } });
