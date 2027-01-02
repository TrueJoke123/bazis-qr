// Несколько голосовых команд одной фразой («открой раскрой лист 3 на весь экран») и текст под диктовку.
// Без обращения к странице, чтобы проверять отдельно. ok(фраза) — сайт такую команду знает.
export const MAXCMD = 10;
// С этих слов начинается новая команда. Список нарочно короткий: лишнее слово здесь порежет обычную фразу
const VERB = /^(откро(й|йте)|закро(й|йте)|покажи(те)?|скро(й|йте)|убери(те)?|включи(те)?|выключи(те)?|спрячь|найди(те)?|нажми(те)?|приблизь|отдали|увеличь|уменьши|выдвини|задвинь|перейди|зайди|запусти|поставь|введи|укажи|верни|вернись|обнови|листай|перелистни|следующ\S*|предыдущ\S*|выйди|прокрути|домой|рентген|каркас|спецификация|спецификацию|смета|смету|деталировка|деталировку|калькулятор)$/;
const DEED = /^(откро|закро|покаж|скро|убер|включ|выключ|спряч|выдвин|задвин)/, NUMW = /^(\d|ноль|один|одна|дв|три|четыр|пят|шест|сем|восем|девя|деся)/;
const JOIN = /\s+(?:(?:а|и)\s+)?(?:потом|затем|после этого|после чего|далее)\s+/i;
// «напиши …» забирает всё до конца: внутри текста могут быть любые слова
const TEXT = /(?:^|\s)((?:напиши|запиши|пиши|сообщение)(?:те)?\s+.*)$/is;
const low = w => w.toLowerCase().replace(/ё/g, 'е').replace(/[.,!?;:]+$/, '');

function cutOne(part, ok) {
  const w = part.split(/\s+/).filter(Boolean), n = w.length, l = w.map(low); if (n < 2) return [part];
  const starts = i => VERB.test(l[i]) || (l[i] === 'вид' && /^(сверху|снизу|слева|справа|спереди|сзади)/.test(l[i + 1] || '')) || (/^(лист|страниц)/.test(l[i]) && NUMW.test(l[i + 1] || '')) || (l[i] === 'на' && /^(весь|главную)$/.test(l[i + 1] || ''))
    || (l[i] === 'мои' && l[i + 1] === 'работы') || (/^(темная|светлая)$/.test(l[i]) && l[i + 1] === 'тема') || (/^(вниз|вверх|наверх)$/.test(l[i]) && !/^(прокрути|листай|еще)/.test(l[i - 1] || ''))
    || (/^(ширин|высот|глубин|длин|толщин|количеств)/.test(l[i]) && NUMW.test(l[i + 1] || '')) || (NUMW.test(l[i - 1] || '') && /^(?!запят|точка|цел|и$)[а-я]/.test(l[i]) && !NUMW.test(l[i]) && /^(\S+ ){1,2}\d/.test(l.slice(i, i + 3).join(' ')));
  // best[i] — самая подробная разбивка слов с i до конца, где понятна каждая часть
  const best = Array(n + 1).fill(null); best[n] = [];
  for (let i = n - 1; i >= 0; i--) {
    if (i && !starts(i) && l[i - 1] !== 'и') continue;
    for (let j = i + 1; j <= n; j++) {
      let to = j; if (j < n) { if (l[j] === 'и') { if (NUMW.test(l[j + 1] || '')) continue; to = j; } else if (!starts(j)) continue; }
      const next = j < n && l[j] === 'и' ? j + 1 : j, tail = best[next]; if (!tail) continue;
      let s = w.slice(i, to).join(' ');
      if (i && l[i - 1] === 'и' && !starts(i)) {           // «убери размеры и отверстия»: действие — от первой части
        const v = l.slice(0, i).findLast(x => DEED.test(x)); if (!v) continue; s = v + ' ' + s;
      }
      if (ok(s) && (!best[i] || tail.length + 1 > best[i].length)) best[i] = [s, ...tail];
    }
  }
  return best[0] || [part];
}
export function split(text, ok) {
  let t = String(text || '').replace(/\s+/g, ' ').trim(), last = ''; if (!t) return [];
  const m = TEXT.exec(t); if (m && !/\d\s*$/.test(t)) { last = m[1].trim(); t = t.slice(0, m.index).trim().replace(/\s+(и|а|потом|затем)$/i, ''); }
  const a = t ? t.split(JOIN).filter(Boolean).flatMap(x => cutOne(x, ok)) : []; if (last) a.push(last);
  return a.slice(0, MAXCMD);
}

// Речь → текст: «запятая», «точка», «новая строка» словами, заглавные буквы в начале предложений. prev — что уже написано
const SIGN = [[/точка с запятой/, ';'], [/запятая/, ','], [/вопросительный знак|знак вопроса/, '?'], [/восклицательный знак/, '!'], [/двоеточие/, ':'], [/точка/, '.']];
export function prose(text, prev = '') {
  let t = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
  for (const [re, s] of SIGN) t = t.replace(new RegExp('\\s+(?:' + re.source + ')(?=\\s)', 'gi'), s);
  t = t.replace(/\s+тире(?=\s)/gi, ' —').replace(/\s+(?:(?:с )?нов(?:ая|ой) строк[аи]|абзац)(?=\s)/gi, '\n').replace(/ *\n */g, '\n').replace(/^ +| +$/g, '');
  const up = s => s.replace(/(^|[.!?]\s+|\n)([а-яёa-z])/g, (x, a, b) => a + b.toUpperCase());
  if (!prev.trim() || /[.!?\n]\s*$/.test(prev)) return (prev && !/\s$/.test(prev) ? prev + ' ' : prev) + up(t);
  const rest = up('я' + t).slice(1);
  return prev.replace(/ +$/, '') + (/^[,.;:!?\n]/.test(t) || /\n$/.test(prev) ? '' : ' ') + rest;
}

// Что сказали, пока открыто окно поддержки: { k: 'text'|'on'|'undo'|'clear'|'send'|'name'|'contact', v }
export function support(text, open) {
  const t = String(text || '').replace(/\s+/g, ' ').trim(), l = low(t); let m;
  m = /^(?:напиши|запиши|пиши|введи|добавь)(?:те)?\s+(?:сообщение\s+)?(?:в\s+(?:тех\S*\s+)?поддержк\S*|в\s+сообщени\S*)[\s:,]*(.*)$/i.exec(t); if (m) return m[1] ? { k: 'text', v: m[1] } : { k: 'on' };
  if (!open) return null;
  if (/^((начни|начать|включи) диктовк|диктую|диктовка|диктовать|продиктую|продолж(и|ай) диктовк)/.test(l)) { const v = t.replace(/^диктую[\s:,]*/i, ''); return /^диктую\s/i.test(t) && v ? { k: 'text', v } : { k: 'on' }; }
  m = /^(?:напиши|запиши|пиши|введи|добавь)(?:те)?\s+(?:(?:текст|сообщение)\s+)?(.+)$/i.exec(t); if (m) return { k: 'text', v: m[1] };
  m = /^(?:мо[её] имя|меня зовут|имя)\s+(.+)$/i.exec(t); if (m) return { k: 'name', v: m[1] };
  m = /^(?:мой\s+)?(?:контакт|телефон|номер(?: телефона)?|почта|телеграм)\s+(.+)$/i.exec(t); if (m) return { k: 'contact', v: m[1] };
  if (/^(сотри|удали|убери|очисти) (все|весь текст|текст|сообщение)$/.test(l)) return { k: 'clear' };
  if (/^(сотри|удали|убери)( последн\S*.*)?$/.test(l)) return { k: 'undo' };
  if (/^(отправь|отправить|отправляй|отправляем)(те)?( это)?( сообщение| обращение| в поддержку)?$/.test(l)) return { k: 'send' };
  return null;
}
export const isStop = t => /^(стоп|готово|хватит|закончи(ть)?|конец|конец диктовки|закончить диктовку|стоп диктовка|выключи диктовку)$/.test(low(String(t || '').trim()));
export const isYes = t => /^(да|ага|угу|конечно|подтвержд\S*|отправ\S*|да отправ\S*|верно|хорошо)$/.test(low(String(t || '').trim()).replace(/,/g, ''));
export const isNo = t => /^(нет|не надо|не отправ\S*|отмена|стоп|подожди|отбой)$/.test(low(String(t || '').trim()));
