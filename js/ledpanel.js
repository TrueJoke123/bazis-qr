// «Подсветка»: ползунки яркости и температуры света. Запоминаются отдельно для каждой модели (bqr-led:<модель>).
const KMIN = 2700, KMAX = 6500;
const word = k => k < 3300 ? 'тёплый' : k < 4600 ? 'нейтральный' : 'холодный';
export function ledSaved(id) {
  let s = {}; try { s = JSON.parse(localStorage.getItem('bqr-led:' + id)) || {}; } catch { /* по умолчанию */ }
  const lim = (v, a, b, d) => (v = +v, v >= a && v <= b ? v : d);
  return { b: lim(s.b, 10, 200, 100), t: lim(s.t, KMIN, KMAX, 3500) };
}
export function openLed({ host, viewer, id, onClose }) {
  const key = 'bqr-led:' + id, v = ledSaved(id);
  const box = document.createElement('div'); box.id = 'ledPanel'; box.className = 'objpanel glass ftool'; host.appendChild(box);
  box.innerHTML = `<div class="oph"><b>Подсветка</b><span class="sp"></span><button class="btn ghost icon" data-a="x" title="Выключить и закрыть" aria-label="Выключить и закрыть">✕</button></div>
    <label class="ft-r"><span>Яркость</span><b data-o="b"></b><input type="range" data-k="b" min="10" max="200" step="5" value="${v.b}"></label>
    <label class="ft-r"><span>Температура</span><b data-o="t"></b><input type="range" class="ft-k" data-k="t" min="${KMIN}" max="${KMAX}" step="100" value="${v.t}"></label>`;
  const show = () => { box.querySelector('[data-o=b]').textContent = v.b + ' %'; box.querySelector('[data-o=t]').textContent = `${v.t} K, ${word(v.t)}`; };
  const put = () => { show(); viewer.setGlowLook(v.b / 100, v.t); };
  box.oninput = e => { const k = e.target.dataset.k; if (!k) return; v[k] = +e.target.value; put(); };
  box.onchange = () => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* приватный режим */ } };
  const close = () => { viewer.setGlow(false); box.remove(); onClose(); };
  box.querySelector('[data-a=x]').onclick = close;
  viewer.setGlow(true); put();
  return { close };
}
