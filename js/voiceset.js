// Настройки голоса (bqr-vset) и окно «Голосовое управление» из профиля. Вызов словом «KONTUR» хранится отдельно: у каждого устройства свой.
const KEY = 'bqr-vset', DEF = { n: 10, hot: 8, gap: 650, talk: 0, tip: 1, send: 1, full: 1, btn: 1 };
let cur = null;
export function vset() {
  if (cur) return cur; let o = null; try { o = JSON.parse(localStorage.getItem(KEY)); } catch { /* ok */ }
  cur = { ...DEF }; if (o && typeof o === 'object') for (const k in DEF) if (Number.isFinite(o[k])) cur[k] = o[k];
  cur.n = Math.min(10, Math.max(1, cur.n)); cur.hot = Math.min(30, Math.max(4, cur.hot)); cur.gap = Math.min(3000, Math.max(300, cur.gap)); return cur;
}
addEventListener('storage', e => { if (e.key === KEY) cur = null; });
function put(k, v) { const o = { ...vset(), [k]: v }; cur = o; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* ok */ } root(); }
export function root() { document.documentElement.classList.toggle('v-nobtn', !vset().btn); document.documentElement.classList.toggle('v-nofull', !vset().full); }
export const canTalk = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
export const talking = () => canTalk() && speechSynthesis.speaking;
export function speak(t) {
  if (!vset().talk || !canTalk()) return; t = String(t).replace(/[^а-яёa-z0-9 .,:!?-]/gi, ' ').trim(); if (!t) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t.slice(0, 160)); u.lang = 'ru-RU'; u.rate = 1.1; speechSynthesis.speak(u); } catch { /* ok */ }
}
// A: { dialog, wake, canWake, setWake, listen(cb), help, own }
export function openSettings(A) {
  const s = vset(), seg = (k, l) => `<div class="vs-seg" data-k="${k}">${l.map(([v, t]) => `<button type="button" data-v="${v}" class="${s[k] === v ? 'on' : ''}" aria-pressed="${s[k] === v}">${t}</button>`).join('')}</div>`;
  const row = (t, d, c) => `<div class="vs-r"><div><b>${t}</b><small>${d}</small></div>${c}</div>`, sw = (k, on) => `<button type="button" class="vs-sw${on ? ' on' : ''}" role="switch" aria-checked="${!!on}" data-sw="${k}"><i></i></button>`;
  A.dialog(`<h2>Голосовое управление</h2><div class="vs">
    ${row('Кнопка микрофона', 'Показывать кнопку на экране', sw('btn', s.btn))}
    ${A.canWake ? row('Вызов словом «KONTUR»', 'Микрофон слушает постоянно, нажимать ничего не нужно. Настройка только этого устройства', sw('wake', A.wake())) : ''}
    ${row('Команд подряд', 'После команды микрофон слушает следующую. Молчание или слово «стоп» заканчивает', seg('n', [[1, '1'], [3, '3'], [5, '5'], [10, '10']]))}
    ${A.canWake ? row('Ждать команду', 'Сколько секунд слушать после слова «KONTUR»', seg('hot', [[5, '5'], [8, '8'], [12, '12'], [20, '20']])) : ''}
    ${row('Скорость шагов', 'Пауза между командами, сказанными одной фразой', seg('gap', [[1500, 'Медленно'], [650, 'Обычно'], [350, 'Быстро']]))}
    ${canTalk() ? row('Отвечать вслух', 'Сайт произносит, что сделал', sw('talk', s.talk)) : ''}
    ${row('Голос в документах на весь экран', 'Листать страницы: «следующая страница», «страница 5»', sw('full', s.full))}
    ${row('Отправка в поддержку голосом', 'По слову «отправь», после вашего «да»', sw('send', s.send))}
    ${row('Подсказки', 'Иногда предлагать новые возможности голоса', sw('tip', s.tip))}
    <div class="vs-b"><button type="button" class="btn" data-a="test">Проверить микрофон</button><button type="button" class="btn" data-a="help">Все команды</button><button type="button" class="btn" data-a="own">Добавить свою команду</button></div><p class="vs-t muted" role="status"></p></div>`, b => {
    b.querySelector('.vs').onclick = e => {
      const g = e.target.closest('.vs-seg button'), w = e.target.closest('[data-sw]'), a = e.target.closest('[data-a]');
      if (g) { put(g.parentElement.dataset.k, +g.dataset.v); g.parentElement.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === g); x.setAttribute('aria-pressed', x === g); }); }
      if (w) { const k = w.dataset.sw, on = !w.classList.contains('on'); if (k === 'wake') A.setWake(on); else put(k, on ? 1 : 0); const now = k === 'wake' ? A.wake() : on; w.classList.toggle('on', now); w.setAttribute('aria-checked', now); if (k === 'talk' && on) speak('Буду отвечать вслух'); }
      if (!a) return; if (a.dataset.a === 'help') return A.help(); if (a.dataset.a === 'own') return A.own();
      const out = b.querySelector('.vs-t'); out.textContent = 'Скажите что-нибудь…'; A.listen(t => { out.textContent = t ? 'Я услышал: «' + t + '»' : 'Ничего не услышал. Проверьте, разрешён ли микрофон'; });
    };
  });
}
