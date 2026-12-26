// Логотип и название организации у отдельной модели (models.review.brand): заменяют логотип из профиля — в шапке,
// на экране загрузки и на всех документах этой модели, в том числе у клиента по ссылке.
const RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const load = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });

// Знак для листа: логотип, под ним название. Листы принимают одну картинку, поэтому название рисуется вместе с ней.
async function docLogo(logo, name) {
  if (!name) return logo;
  const W = 680, img = logo && await load(logo), c = document.createElement('canvas'), x = c.getContext('2d'), font = n => `700 ${n}px "GOST A", "Segoe UI", Arial, sans-serif`;
  try { await document.fonts.load(font(40), name); } catch { /* запасной шрифт */ }
  const TH = img ? 74 : 120; let fs = TH; x.font = font(fs); while (fs > 26 && x.measureText(name).width > W - 8) x.font = font(--fs);
  const tw = Math.min(W - 8, x.measureText(name).width), k = img ? Math.min(W / img.width, 210 / img.height) : 0, iw = img ? img.width * k : 0, ih = img ? img.height * k : 0;
  c.width = Math.ceil(Math.max(iw, tw + 8)); c.height = Math.ceil(ih + (img ? 12 : 0) + fs * 1.15);
  if (img) x.drawImage(img, 0, 0, iw, ih);
  x.font = font(fs); x.fillStyle = '#111'; x.textBaseline = 'middle'; x.fillText(name, 4, c.height - fs * 0.56, W - 8);
  return c.toDataURL('image/png');
}

// → { logo, name, text, doc } или null, если у модели своего нет
export async function readBrand(review) {
  const b = review && review.brand; if (!b) return null;
  const logo = RE.test(b.logo || '') ? b.logo : '', name = String(b.name || '').slice(0, 60);
  if (!logo && !name) return null;
  return { logo, name, text: b.text !== false, doc: await docLogo(logo, b.text !== false || !logo ? name : '') };
}

export function modelBrandDialog({ cur, base, dialog, closeDialog, shrink, esc, save, profile }) {
  const was = cur || base || {}; let logo = was.logo || '';
  dialog(`<h2>Логотип и название для этой модели</h2>
    <p class="muted">Только для этой модели: в шапке, при загрузке, на всех чертежах, бланках и картах раскроя, а также у клиента по ссылке. Остальные модели берут логотип из профиля.</p>
    <form class="form" id="mbForm">
      <label>Название организации<input name="brand" value="${esc(was.name || '')}" maxlength="60" placeholder="Например: Мебель на заказ"></label>
      <div class="logorow"><span class="lprev" id="mbPrev"></span>
        <label class="btn sm">Загрузить логотип<input type="file" accept="image/*" id="mbFile" hidden></label>
        <button type="button" class="btn sm ghost" id="mbDel">Убрать</button></div>
      <label class="chk"><input type="checkbox" name="text"${cur && cur.text === false ? '' : ' checked'}> Писать название под логотипом на листах</label>
      <div class="err" role="alert"></div>
      <button class="btn grad big" type="submit"><span class="btxt">Сохранить для этой модели</span></button>
      ${cur ? '<button class="btn ghost" type="button" id="mbOff">Вернуть как в профиле</button>' : ''}
      <button class="btn ghost" type="button" id="mbProf">Изменить логотип для всех моделей</button>
    </form>`, box => {
    const f = box.querySelector('#mbForm'), err = f.querySelector('.err'), prev = box.querySelector('#mbPrev');
    const show = () => { prev.innerHTML = logo ? `<img src="${esc(logo)}" alt="">` : '<i>нет логотипа</i>'; }; show();
    box.querySelector('#mbFile').onchange = async e => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; err.textContent = ''; try { logo = await shrink(file); show(); } catch (x) { err.textContent = x.message; } };
    box.querySelector('#mbDel').onclick = () => { logo = ''; show(); };
    box.querySelector('#mbProf').onclick = () => { closeDialog(); profile(); };
    const go = async v => { const bs = f.querySelectorAll('button'); bs.forEach(b => { b.disabled = true; }); err.textContent = ''; try { await save(v); closeDialog(); } catch (x) { err.textContent = 'Не сохранилось: ' + (x.message || x); bs.forEach(b => { b.disabled = false; }); } };
    const off = box.querySelector('#mbOff'); if (off) off.onclick = () => go(null);
    f.onsubmit = e => { e.preventDefault(); const name = f.brand.value.trim(); if (!logo && !name) { err.textContent = 'Добавьте логотип или название'; return; } go({ logo, name, text: f.text.checked }); };
  });
}
