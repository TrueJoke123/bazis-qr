// «Монеты для игры» (?coins=1): игрок оставляет заявку и переводит деньги, админ подтверждает. База: backend/schema18.sql
import { esc } from './model.js';
const n = v => Number(v).toLocaleString('ru-RU'), ST = { new: 'ждёт проверки', paid: 'начислено', declined: 'отклонена' };
export async function coinsPage(H, { me, api, toast, authForm, bindAuth, errText }) {
  const draw = () => coinsPage(H, { me, api, toast, authForm, bindAuth, errText }), wrap = h => { H.innerHTML = `<div class="doc">${h}<p><a href="./">← На главную</a></p></div>`; };
  const head = '<div class="homehead"><div><small>Игра «Сдача объекта»</small><h1>Монеты для игры</h1></div></div>';
  if (!me) { wrap(`${head}<p class="muted">Войдите в тот же аккаунт KONTUR, что и в игре: монеты придут на него.</p><div class="loginbox glass"><h3 class="authttl" data-in="Вход в аккаунт" data-up="Новый аккаунт">Вход в аккаунт</h3>${authForm()}</div>`); bindAuth(H, () => location.reload()); return; }
  let shop, list;
  try { [shop, list] = await Promise.all([api.gameShop(), api.listCoins()]); }
  catch (x) { console.warn(x); wrap(`${head}<p class="muted">Раздел сейчас недоступен. Обновите страницу или зайдите позже.</p>`); return; }
  shop = shop || { pay: '', packs: [] }; const adm = me.role === 'admin', mine = list.filter(o => o.usr === me.id), wait = list.filter(o => o.status === 'new');
  const row = (o, a) => `<div class="scard"><div class="sch"><b>${n(o.coins)} монет за ${n(o.price)} ₸</b><span class="muted">${a ? esc(o.login) + ' · ' : ''}${new Date(o.created_at).toLocaleString('ru-RU')}</span><span class="sp"></span><span class="ost">${ST[o.status] || ''}</span></div>
      <p>Заявка № ${o.id}. Перевод от: ${esc(o.note)}${o.reply ? '<br>Ответ: ' + esc(o.reply) : ''}</p>${a && o.status === 'new' ? `<div class="sacts"><button class="btn sm grad" data-yes="${o.id}">Деньги пришли, начислить</button><button class="btn sm ghost" data-no="${o.id}">Отклонить</button></div>` : ''}</div>`;
  const packs = shop.packs || [], done = list.filter(o => o.status !== 'new').slice(0, 50);
  wrap(`${head}
    ${adm ? `<h2>Ждут проверки: ${wait.length}</h2><div class="slist">${wait.map(o => row(o, 1)).join('') || '<p class="muted">Новых заявок нет.</p>'}</div>
      <details${shop.pay ? '' : ' open'}><summary>Цены и реквизиты</summary><form class="form" id="cnSet"><label>Куда переводить деньги${shop.pay ? '' : ' (пока пусто, продажа выключена)'}<textarea name="pay" rows="3" maxlength="500" placeholder="Например: Kaspi, номер телефона, имя получателя">${esc(shop.pay || '')}</textarea></label>
      ${[0, 1, 2, 3, 4, 5].map(i => `<div class="frow2"><label>Монет<input name="c${i}" inputmode="numeric" value="${packs[i]?.coins ?? ''}"></label><label>Цена, ₸<input name="p${i}" inputmode="numeric" value="${packs[i]?.price ?? ''}"></label></div>`).join('')}
      <label class="ck"><input type="checkbox" name="open"${shop.open ? ' checked' : ''}> <span>Открыть продажу для всех (сейчас раздел ${shop.open ? 'видят все' : 'видят только админы'})</span></label>
      <div class="err"></div><button class="btn grad" type="submit">Сохранить</button></form></details>
      <details><summary>Решённые заявки (${done.length})</summary><div class="slist">${done.map(o => row(o, 1)).join('')}</div></details>` : ''}
    <h2>Купить монеты</h2>${shop.pay ? `<p class="muted">Монеты придут на аккаунт <b>${esc(me.login)}</b>. В игре должен быть вход в него же.</p>
    <form class="form" id="cnBuy"><div>${packs.map((q, i) => `<label class="ck"><input type="radio" name="pack" value="${i}"${i ? '' : ' checked'}> <span><b>${n(q.coins)} монет</b> за ${n(q.price)} ₸</span></label>`).join('')}</div>
      <p><b>1. Переведите деньги:</b><br>${esc(shop.pay).replace(/\n/g, '<br>')}</p>
      <label>2. Напишите, от кого перевод<input name="note" maxlength="120" required placeholder="Имя отправителя и время перевода"></label>
      <div class="err"></div><button class="btn grad" type="submit">Я перевёл деньги, отправить заявку</button></form>
    <p class="muted">Мы проверим перевод вручную и начислим монеты. Ответ придёт в уведомления на сайте.</p>` : '<p class="muted">Продажа монет пока не открыта.</p>'}
    <h2>Мои заявки</h2><div class="slist">${mine.map(o => row(o)).join('') || '<p class="muted">Заявок пока нет.</p>'}</div>`);
  const send = (f, go) => { if (f) f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector('[type=submit]'), er = f.querySelector('.err'); er.textContent = ''; b.disabled = true; try { await go(); draw(); } catch (x) { er.textContent = errText(x); b.disabled = false; } }; };
  const buy = H.querySelector('#cnBuy'), set = H.querySelector('#cnSet');
  send(buy, async () => { const q = packs[+buy.pack.value]; await api.orderCoins(q.coins, q.price, buy.note.value.trim()); toast('✓ Заявка отправлена', 4000); });
  send(set, async () => {
    const a = []; for (let i = 0; i < 6; i++) { const c = set['c' + i].value.replace(/\s/g, ''), p = set['p' + i].value.replace(/\s/g, ''); if (!c && !p) continue; if (!/^[1-9]\d{0,5}$/.test(c) || !/^[1-9]\d{0,6}$/.test(p)) throw new Error('Монеты и цена — целые числа больше нуля.'); a.push({ coins: +c, price: +p }); }
    if (!a.length) throw new Error('Нужен хотя бы один набор.'); await api.setGameShop(set.pay.value, a, set.open.checked); toast('✓ Сохранено');
  });
  H.querySelectorAll('[data-yes],[data-no]').forEach(b => { b.onclick = async () => {
    const yes = !!b.dataset.yes, o = list.find(x => x.id === +(b.dataset.yes || b.dataset.no)); let why = '';
    if (yes) { if (!confirm(`Начислить ${n(o.coins)} монет игроку ${o.login}? Проверьте, что пришло ${n(o.price)} ₸. Отменить нельзя.`)) return; }
    else { why = prompt('Почему отклоняем? Игрок увидит этот ответ.', 'Перевод не найден'); if (why === null) return; }
    b.disabled = true; try { await api.decideCoins(o.id, yes, why); toast(yes ? '✓ Монеты начислены' : 'Заявка отклонена'); draw(); } catch (x) { toast('Ошибка: ' + errText(x)); b.disabled = false; }
  }; });
}
