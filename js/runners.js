// «Скрытые направляющие» (?runners=1): размеры ящика и крепёж по сериям, чертежи, сравнение, расчёт ящика.
// Числа — технические данные производителей; st: ok — сверено с документом производителя, part — сверена часть, no — документ найти не удалось.
import { esc } from './model.js';
const KEY = 'bqr-runners';
const R = (from, to, step = 50) => { const o = []; for (let i = from; i <= to; i += step) o.push(i); return o; };
const W16 = [{ t: [0, 16], d: 42, s: 21, tol: '+0 / −1,5' }], W19 = [{ t: [17, 19], d: 49, s: 24.5, tol: '+0 / −1,5' }];
const HOOK = 'Ø6, глубина 10: 11 мм от низа, 7 мм от боковины';
// t — толщина боковины; w — ширина внутри ящика = просвет − d; b — от низа боковины до дна; l — длина ящика = NL − l; dep/ins — глубина шкафа сверх NL (накладной / вкладной, у вкладного ещё + толщина фасада)
// h — первый ряд отверстий от низа проёма; und — от низа проёма до дна ящика; top — зазор сверху; ho — [длины, основные отверстия, дополнительные] от передней кромки
export const SERIES = [
  { id: 'movento', br: 'Blum', n: 'MOVENTO 760H / 766H', t: [12, 16], w: W16, b: '12–15', l: 10, dep: 3, ins: 3, kg: '40 (760H), 60 и 70 (766H)', nl: [250, 270, 300, 320, 350, 380, 400, 420, 450, 480, 500, 520, 550, 580, 600, 650, 700, 750], h: '38', und: '', top: 7, hook: 'Ø6, по шаблону T65.1000.02', lock: 'Замок под дном, у переднего угла', scr: 'Ø4×15 или евровинт',
    ho: [['250–270', [19, 37, 69, 197]], ['300–350', [19, 37, 69, 261]], ['380–600', [19, 37, 69, 261, 293], [243]], ['766H 450', [19, 37, 69, 261, 293], [28, 243]], ['766H 500–600', [19, 37, 69, 261, 293, 357], [28, 243]], ['650–750', [19, 37, 69, 261, 293, 357, 453], [28, 243]]],
    st: 'part', ck: 'Формулы, длины и нагрузки есть в каталоге Blum. Отверстия по длинам и высоту 38 мм подтвердить не удалось.', src: [['Каталог Blum 2024, MOVENTO', 'https://publications.blum.com/2024/catalogue/en/413/']], note: 'Со стабилизатором высоты больше — смотрите каталог Blum.' },
  { id: 't560h', br: 'Blum', n: 'TANDEM 560H', t: [11, 16], w: W16, b: '12–15', l: 10, dep: 3, ins: 3, kg: '30', nl: [250, 270, 300, 320, 350, 380, 400, 420, 450, 480, 500, 520, 550, 600], h: '37', und: 27.5, top: 7, hook: HOOK + ' (шаблон T65.1000.02)', lock: 'Замок T51.1700.04 под дном', scr: 'Ø4×15 или евровинт 661.1450',
    ho: [['250–270', [37, 69, 133], [19]], ['300–380', [37, 69, 261], [19, 165]], ['400–420', [37, 69, 229], [19, 165]], ['450–480', [37, 69, 261], [19, 165]], ['500–550', [37, 69, 261], [19, 243, 284]], ['600', [37, 69, 261, 325], [19, 243]]],
    st: 'ok', ck: 'Все размеры и отверстия.', src: [['Инструкция Blum TANDEM (PDF)', 'https://d2.blum.com/services/BEC003/me16460573_ep_dok_bau_$sen_$aof_$v4.pdf'], ['Каталог Blum 2024', 'https://publications.blum.com/2024/catalogue/en/435/']], note: 'Со стабилизатором или TIP-ON: 38 мм до отверстий, 28,5 мм под дном. Дополнительные отверстия — только под шуруп.' },
  { id: 't550h', br: 'Blum', n: 'TANDEM 550H (неполное выдвижение)', t: [11, 16], w: W16, b: 'до 13', l: 10, dep: 3, ins: 3, kg: '30', nl: [270, 300, 350, 400, 450, 500, 550, 600, 650], h: '34', und: 24.5, top: 7, hook: HOOK, lock: 'Замок T51.1700.04 под дном', scr: 'Ø4×15 или евровинт 661.1450',
    ho: [['270', [19, 37, 133]], ['300–450', [19, 37, 165], [147]], ['500–550', [19, 37, 261], [284]], ['600', [19, 37, 261, 325], [284]], ['650', [19, 37, 261, 389], [284]]],
    st: 'ok', ck: 'Все размеры и отверстия.', src: [['Инструкция Blum TANDEM (PDF)', 'https://d2.blum.com/services/BEC003/me16460573_ep_dok_bau_$sen_$aof_$v4.pdf'], ['Каталог Blum 2024', 'https://publications.blum.com/2024/catalogue/en/436/']] },
  { id: 't561h', br: 'Blum', n: 'TANDEM 561H (на крючок и штифт)', t: [11, 16], w: W16, b: '11–13', l: 10, dep: 3, ins: 3, kg: '30', nl: [260, 285, 310, 335, 360, 385, 410, 435, 460, 485, 510, 535, 560], h: '37', und: 27.5, top: 7, hook: HOOK, lock: 'Без замка: штифт в отверстие дна у фасада', scr: 'Ø4×15 или евровинт 661.1450',
    ho: [['260', [37, 69, 133], [19]], ['285', [37, 69, 133, 261], [19]], ['310–335', [37, 69, 165], [19]], ['360–385', [37, 69, 165, 261], [19]], ['410', [37, 69, 229], [19, 165]], ['435–485', [37, 69, 261], [19, 165]], ['510–535', [37, 69, 261], [19, 243, 284]], ['560', [37, 69, 261, 325], [19, 243, 284]]],
    st: 'ok', ck: 'Все размеры и отверстия.', src: [['Инструкция Blum TANDEM (PDF)', 'https://d2.blum.com/services/BEC003/me16460573_ep_dok_bau_$sen_$aof_$v4.pdf']] },
  { id: 't551h', br: 'Blum', n: 'TANDEM 551H (неполное, крючок и штифт)', t: [11, 16], w: W16, b: '11–13', l: 10, dep: 3, ins: 3, kg: '30', nl: [260, 285, 310, 335, 360, 385, 410, 435, 460, 485, 510, 535, 560], h: '34', und: 24.5, top: 7, hook: HOOK, lock: 'Без замка: штифт в отверстие дна у фасада', scr: 'Ø4×15 или евровинт 661.1450',
    ho: [['260–285', [19, 37, 133]], ['310–435', [19, 37, 165], [147]], ['460–485', [19, 37, 261]], ['510–535', [19, 37, 261], [284]], ['560', [19, 37, 261], [284, 325]]],
    st: 'ok', ck: 'Все размеры и отверстия.', src: [['Инструкция Blum TANDEM (PDF)', 'https://d2.blum.com/services/BEC003/me16460573_ep_dok_bau_$sen_$aof_$v4.pdf']] },
  { id: 't560f', br: 'Blum', n: 'TANDEM 560F / 550F (боковина 19)', t: [17, 19], w: W19, b: '12–15', l: 10, dep: 3, ins: 3, kg: '30', nl: [250, 270, 300, 350, 400, 450, 500, 550, 600], h: '37', und: '', top: 7, hook: 'Ø6, по шаблону T65.1000.02', lock: 'Замок под дном', scr: 'Ø4×15 или евровинт', ho: [],
    st: 'part', ck: 'Формулы, длины и нагрузка для 560F. Схемы отверстий по длинам в источниках нет.', src: [['Каталог Blum 2024, 560F', 'https://publications.blum.com/2024/catalogue/en/443/']] },
  { id: 'actro', br: 'Hettich', n: 'Actro 5D', t: [0, 16], w: W16, b: '12–15', l: 10, dep: 3, kg: '40 (L), 70 (XL)', nl: [270, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750], h: '38', und: '', top: 7, hook: HOOK, lock: 'Замок под дном, место от 75 мм; шуруп Ø3,5×16', scr: 'Ø4×16 или евровинт Ø6×14',
    ho: [['270–300', [37, 69, 197, 229]], ['350–400', [37, 69, 261, 293]], ['450', [37, 69, 293, 325]], ['500–600', [37, 69, 293, 325], [357]], ['650–750', [37, 69, 293, 325], [453]]],
    st: 'ok', ck: 'Все размеры и отверстия.', src: [['Каталог Hettich 2026 (PDF), стр. 9', 'https://www.hettich.com/fileadmin/Media_Center/Catalogue/Timber_Drawer_Systems_2026.pdf']], note: 'Дополнительное отверстие — для усиленной XL (70 кг).' },
  { id: 'quadro', br: 'Hettich', n: 'Quadro V6 5D', t: [0, 16], w: W16, b: '12–13', l: 10, dep: 3, kg: '10 (XS), 30 (M)', nl: R(250, 600), h: '38', und: '', top: 7, hook: HOOK, lock: 'Замок: 20 и 27,5 мм от боковины, 8 мм от фасада', scr: 'Ø4×16 или евровинт Ø6,3×14',
    ho: [['250–300', [37, 69, 197, 229]], ['350–400', [37, 69, 261, 293]], ['450–600', [37, 69, 293, 325]]],
    st: 'ok', ck: 'Все размеры и отверстия.', src: [['Каталог Hettich 2026 (PDF), стр. 25', 'https://www.hettich.com/fileadmin/Media_Center/Catalogue/Timber_Drawer_Systems_2026.pdf']] },
  { id: 'dynapro', br: 'Grass', n: 'Dynapro', t: [0, 16], w: W16, b: '10–13', l: 10, dep: 3, ins: 21, insAll: true, kg: '40, 50, 70', nl: [250, 270, 300, 320, 350, 380, 400, 420, 450, 480, 500, 520, 550, 580, 600, 650, 700, 750], h: '38', und: '', top: 7, hook: 'Держатель сзади на шурупах Ø3,5×16, стенка от 12 мм', lock: 'Замок 2D, 3D или 4D под дном, место от 69 мм', scr: 'Ø4×16 или евровинт Ø6,3×14',
    ho: [['250–320', [37, 69, 165, 197]], ['350–450', [37, 69, 229, 261]], ['480–520', [37, 69, 293, 325]], ['550', [37, 69, 261, 325, 389]], ['600', [37, 69, 261, 389, 421]]],
    st: 'ok', ck: 'Все размеры и отверстия на 40 кг.', src: [['Инструкция Grass Dynapro 12/2021 (PDF)', 'https://web.ostermann.eu/mamdata/PDF_Daten/777_Grass/777-3_Fuehrungssysteme/777-3-1_Dynapro/Dynapro_Soft-close_MA.pdf'], ['Каталог Grass', 'https://mediacenter.grass.eu/Produktkataloge/Dynapro/EN/15/']], note: 'Схема отверстий — для 40 кг, у направляющих на 50 и 70 кг она своя. У вкладного ящика в 21 мм уже входит фасад до 16 мм.' },
  { id: 'salice', br: 'Salice', n: 'Progressa / Progressa+', t: [13, 19], w: [{ t: [13, 16], d: 42, s: 21, tol: '+0 / −1,5' }, { t: [18, 19], d: 48, s: 24, tol: '' }], b: 'до 13', l: 10, dep: 10, kg: '45 (Progressa), 70 (Progressa+)', nl: R(250, 750), h: '38', und: 28.5, top: 6, hook: HOOK, cut: 'от 50 мм по ширине (с Push — 76), до 13 мм по высоте', lock: 'Клипсы спереди', scr: 'не меньше 4 шурупов',
    ho: [['250', [10, 37, 133, 165, 197, 229]], ['300', [10, 37, 165, 197, 229]], ['350–450', [10, 37, 165, 261, 293]], ['500–550', [10, 37, 165, 261, 293, 325, 357]], ['600', [10, 37, 165, 261, 293, 325, 357, 421]], ['650–750', [10, 37, 165, 261, 293, 357, 453]]],
    st: 'part', ck: 'Progressa+ с боковиной 13–16 мм: ширина, высоты, глубина шкафа, 70 кг, длины 350–750. Боковина 18–19 мм, нагрузка 45 кг и отверстия не подтверждены.', src: [['Salice Progressa+ Smove (PDF)', 'https://www.salice.com/downloads/4514/5796/Salice-Progressa-Plus-Smove-ENG.pdf']] },
  { id: 'samet-s', br: 'Samet', n: 'Smart Slide Single', t: [0, 19], w: [{ t: [0, 18], d: 45, s: 22.5, tol: '±0,5' }, { t: [19, 19], d: 46, s: 23, tol: '±0,5' }], b: '10–12', l: 10, dep: 3, kg: '', nl: R(250, 600), h: '34', und: '', top: 7, hook: HOOK, lock: 'Lock-Fix: Ø2, 8 / 32 / 36 мм; или штифт Pin-Fix Ø6×12', scr: 'Ø3,5×16 или евровинт Ø6,1×11,5',
    ho: [['250–300', [37, 69, 165]], ['350–400', [37, 69, 165, 261]], ['450–600', [37, 69, 165, 261, 293]]],
    st: 'ok', ck: 'Все размеры и отверстия.', src: [['Каталог Samet (PDF)', 'https://www.samet.com.tr/uploads/products/files/16627285729fe2.pdf']], note: 'Последнее отверстие — 293 мм; в интернете встречается 300, в каталоге шаг 32 мм.' },
  { id: 'samet-f', br: 'Samet', n: 'Smart Slide Full Power', t: [0, 18], w: [{ t: [0, 18], d: 45, s: 22.5, tol: '±0,5' }], b: '10–12', l: 10, dep: 3, kg: '', nl: R(250, 600), h: '41', und: '', top: '', hook: HOOK, lock: 'Lock-Fix: Ø2, 8 мм от края, 32 / 36 мм', scr: 'Ø3,5×16 или евровинт Ø6,1×11,5',
    ho: [['250–300', [37, 69, 165]], ['350–400', [37, 69, 165, 261]], ['450–600', [37, 69, 165, 261, 293]]],
    st: 'part', ck: 'Длины, отверстия и крепёж. Формула ширины не перепроверена.', src: [['Каталог Samet (PDF)', 'https://www.samet.com.tr/uploads/products/files/159984448068fe.pdf']] },
  { id: 'samet-u', br: 'Samet', n: 'Smart Slide Full Fit (дюймовая)', t: [0, 16], w: [{ t: [0, 16], d: 42, s: 21, tol: '±0,5' }], b: '10–13', l: 0, dep: 23, kg: '', nl: [305, 381, 457, 533], h: '40', und: '', top: 7, hook: 'Ø6, глубина 10: на 11 мм выше паза дна, 7 мм от боковины', cut: 'от 35 мм по ширине', lock: 'Уголки Full Fit Lock', scr: 'не меньше 3 шурупов', ho: [],
    st: 'part', ck: 'Ширина, высоты и отверстие под крючок. Длины и глубина шкафа не перепроверены.', src: [['Каталог Samet Full Fit (PDF)', 'https://sma.samet.com.tr/storage/uploads/product-files/e1d1e6619fcc223d1c08f828a556ec2326521c1e.pdf']], note: 'Глубина шкафа: 305 → 328–368, 381 → 404–444, 457 → 480–520, 533 → 557–597 мм. Есть ещё 9″ (229 мм): шкаф 270–310 мм.' },
  { id: 'dtc-df10', br: 'DTC', n: 'DF10', t: [0, 16], w: [{ t: [0, 16], d: 42, s: 21, tol: '' }], b: 'до 13', l: 10, dep: 3, ins: 3, kg: '40', nl: [250, 270, 300, 350, 400, 450, 500, 550, 600], h: '37', und: 26.5, top: 6, hook: HOOK, lock: 'Замок 2D или 3D под дном, место от 55 мм', scr: 'группы отверстий с шагом 9 мм',
    ho: [['250', [37, 69, 133, 197]], ['270–300', [37, 69, 165, 197]], ['350–400', [37, 69, 165, 229]], ['450', [37, 69, 165, 261]], ['500', [37, 69, 165, 261, 284]], ['550–600', [37, 69, 165, 261, 284, 339]]],
    st: 'ok', ck: 'Все размеры и отверстия — по листу поставщика DTC (Marathon Hardware).', src: [['DTC DF10, лист Marathon Hardware', 'https://www.marathonhardware.com/pd/dtc-df10-push-open-undermount-slides/pr-552426']] },
  { id: 'dtc-g80', br: 'DTC', n: 'G80C / GG80C', t: [0, 19], w: [{ t: [17, 19], d: 49, s: 24.5, tol: '' }], b: '9–11', l: 10, dep: 3, ins: 21, insAll: true, kg: '', nl: [250, 270, 300, 350, 400, 450, 500, 550, 600], h: '32', und: '', top: '', hook: HOOK, cut: '21 мм по ширине, 9–11 мм по высоте', lock: 'Замок под дном, место от 55 мм', scr: '',
    ho: [['250–270', [37, 133, 165]], ['300', [37, 165, 197]], ['350', [37, 165, 229]], ['400–450', [37, 165, 261]], ['500', [37, 133, 261, 275]], ['550', [37, 133, 261, 275, 325]], ['600', [37, 133, 261, 275, 325, 339]]],
    st: 'no', ck: 'Документ производителя найти не удалось.', src: [] },
  { id: 'gtv-3d', br: 'GTV', n: 'Modern Slide 3D', t: [16, 19], w: [{ t: [16, 16], d: 42, s: 21, tol: '' }], b: '11', l: 10, dep: 5, ins: 5, kg: '30', nl: R(250, 600), h: '34', und: '', top: '', hook: HOOK, cut: 'от 21 мм по ширине', lock: 'Замок 3D: высота 0–2,5 мм, вбок ±1,5 мм', scr: 'группы отверстий с шагом 9 мм',
    ho: [['250', [37, 69, 165, 229]], ['300–500', [37, 69, 165, 229, 261]], ['550–600', [37, 69, 165, 229, 261, 357]]],
    st: 'part', ck: 'Нагрузка, толщина до 19 мм и отверстия для 300–550. Размеры ящика не подтверждены.', src: [['Каталог GTV 2024 (PDF), стр. 27', 'https://gtv.com.pl/wp-content/uploads/2024/07/GTV-направляющие.pdf']] },
  { id: 'gtv-g10', br: 'GTV', n: 'G10 (неполное выдвижение)', t: [0, 16], w: [{ t: [0, 16], d: 42, s: 21, tol: '' }], b: '11', l: 10, dep: 5, ins: 5, kg: '25', nl: R(300, 550), h: '34', und: '', top: '', hook: HOOK, cut: 'от 21 мм по ширине', lock: 'Штифт в дно: Ø6×15 или Ø8×9', scr: 'группы отверстий с шагом 9 мм',
    ho: [['300', [37, 165, 229]], ['350–400', [37, 165, 229, 261]], ['450–550', [37, 165, 229, 261, 284]]],
    st: 'part', ck: 'Размеры ящика — по карте G10HX, отверстия — по каталогу 2024. Эти два документа GTV расходятся.', src: [['Карта GTV G10HX (PDF)', 'https://gtv-rus.com.ru/images/products/files/439311_Karta%20techniczna.pdf'], ['Каталог GTV 2024 (PDF), стр. 33', 'https://gtv.com.pl/wp-content/uploads/2024/07/GTV-направляющие.pdf']], note: 'Есть две версии. Каталог 2024: длины 300–550, ящик не выходит на 83 или 111 мм. Карта G10HX: длины 250–600, не выходит на 86,5 или 106,5 мм, отверстия другие. Перед сверлением сверьте со своей партией.' },
  { id: 'gtv-gc', br: 'GTV', n: 'GCHX (неполное выдвижение)', t: [16, 19], w: [], b: '', l: null, dep: null, kg: '25', nl: R(300, 550), h: '', und: '', top: '', hook: '', lock: 'Замок, высота 0–3 мм', scr: 'группы отверстий с шагом 9 мм',
    ho: [['300–350', [37, 165, 229]], ['400', [37, 165, 229, 261]], ['450–550', [37, 165, 229, 261, 284]]],
    st: 'part', ck: 'Нагрузка, толщина, длины и отверстия. Размеров ящика в каталоге нет.', src: [['Каталог GTV 2024 (PDF), стр. 31', 'https://gtv.com.pl/wp-content/uploads/2024/07/GTV-направляющие.pdf']], note: 'Ящик не выходит на 88,5 мм (300–350), 118,5 мм (400–500), 138,5 мм (550).' },
  { id: 'gtv-qs', br: 'GTV', n: 'QSHX (неполное выдвижение)', t: [0, 16], w: [], b: '', l: null, dep: null, kg: '20', nl: R(250, 500), h: '', und: '', top: '', hook: '', lock: 'Высота 0–3 мм', scr: 'отверстия Ø6,4',
    ho: [['250–300', [37, 69, 165, 197]], ['350', [37, 69, 197, 229]], ['400', [37, 69, 229, 261]], ['450', [37, 69, 261, 293]], ['500', [37, 69, 293, 325]]],
    st: 'no', ck: 'Документ производителя найти не удалось.', src: [], note: 'Ящик не выходит на 70–110 мм.' },
  { id: 'gtv-pro', br: 'GTV', n: 'Modern Slide PRO', t: [16, 19], w: [{ t: [16, 19], d: 49, s: 24.5, tol: '' }], b: '10–13', l: 10, dep: 10, ins: 10, kg: '35', nl: R(300, 550), h: '37', und: '', top: '', hook: HOOK, cut: 'от 33 мм спереди, от 80 мм сзади', lock: 'Замок 3D', scr: 'группы отверстий с шагом 9 мм',
    ho: [['300–550', [37, 69, 165, 261]]],
    st: 'part', ck: 'Нагрузка, толщина, длины и отверстия. Размеры ящика не подтверждены.', src: [['Каталог GTV 2024 (PDF), стр. 25', 'https://gtv.com.pl/wp-content/uploads/2024/07/GTV-направляющие.pdf']] },
  { id: 'gtv-prop', br: 'GTV', n: 'Modern Slide PRO push to open', t: [16, 19], w: [{ t: [16, 16], d: 42, s: 21, tol: '' }, { t: [17, 19], d: 49, s: 24.5, tol: '' }], b: '', l: 10, dep: null, kg: '35', nl: R(250, 600), h: '', und: '', top: '', hook: HOOK, lock: 'Замок: высота 0–3 мм, вбок ±1,5 мм', scr: 'группы отверстий с шагом 9 мм',
    ho: [['250', [37, 69, 133, 197]], ['300', [37, 69, 165, 197]], ['350–400', [37, 69, 165, 229]], ['450', [37, 69, 165, 261]], ['500', [37, 69, 165, 261, 284]], ['550–600', [37, 69, 165, 261, 284, 339]]],
    st: 'part', ck: 'Толщина, длины и отверстия. Нагрузка и размеры ящика не подтверждены.', src: [['Каталог GTV 2024 (PDF), стр. 35', 'https://gtv.com.pl/wp-content/uploads/2024/07/GTV-направляющие.pdf']] },
  { id: 'gtv-fpo', br: 'GTV', n: '0FPO18 push to open', t: [16, 19], w: [], b: '', l: null, dep: null, kg: '25', nl: R(250, 600), h: '', und: '', top: '', hook: '', lock: 'Замок, высота 0–3 мм', scr: 'группы отверстий с шагом 9 мм',
    ho: [['250', [37, 69, 133, 197]], ['300', [37, 69, 165]], ['350–400', [37, 69, 165, 229]], ['450', [37, 69, 165, 261]], ['500', [37, 69, 165, 261, 284]], ['550–600', [37, 69, 165, 261, 284, 339]]],
    st: 'part', ck: 'Нагрузка, толщина, длины и отверстия. Размеров ящика в каталоге нет.', src: [['Каталог GTV 2024 (PDF), стр. 37', 'https://gtv.com.pl/wp-content/uploads/2024/07/GTV-направляющие.pdf']], note: 'Ящик не выходит на 26 мм.' },
  { id: 'higold', br: 'Higold', n: 'M3.0', t: [16, 19], w: [{ t: [16, 16], d: 42, s: 21, tol: '+0 / −1' }, { t: [19, 19], d: 49, s: 24.5, tol: '' }], b: 'до 11', l: 10, dep: 10, ins: 10, kg: '45', nl: R(250, 500), h: '37', und: 27.5, top: '', hook: HOOK, cut: 'от 33 мм по ширине, 9–12 мм по высоте', lock: 'Замок 3D', scr: '',
    ho: [['250–270', [37, 69, 165, 229]], ['300–350', [37, 69, 165, 229, 261]], ['400–500', [37, 69, 165, 229, 261, 293]]], st: 'no', ck: 'Документ производителя найти не удалось.', src: [] },
  { id: 'boyard', br: 'Boyard', n: 'Бислайд DB8881 / DB8882', t: [0, 16], w: [{ t: [0, 16], d: 42, s: 21, tol: '' }], b: '10–11', l: 10, dep: null, kg: '15–30, зависит от длины', nl: [250, 270, 300, 350, 400, 450, 500, 550], h: '39', und: '', top: '', hook: HOOK, lock: 'Фиксаторы под дном', scr: 'два ряда через 12 мм',
    ho: [['400', [37, 69, 165, 197, 229, 261]], ['450', [37, 69, 165, 261, 293]], ['500', [37, 69, 261, 325]]],
    st: 'part', ck: 'Нагрузка, длины 270–550 и 39 мм до отверстия (для длины до 350). Остальное не подтверждено.', src: [['Boyard DB8881', 'https://www.boyard.biz/catalog/slide_systems/db8881zn_300.html']], note: 'Схема отверстий — от родственной модели DB8981, только для ориентира.' },
  { id: 'vektor', br: 'Vektor', n: 'VEKTOR.PRO LS', t: [0, 16], w: [{ t: [0, 16], d: 42, s: 21, tol: '' }], b: 'до 11', l: 10, dep: 7, kg: '', nl: R(300, 550), h: '37', und: 27, top: 10, hook: HOOK, cut: '31 мм по ширине, до 11 мм по высоте', lock: 'Замок под дном', scr: 'Ø3,5×13 или евровинт Ø6×11,5',
    ho: [['300–350', [37, 165, 229]], ['400–450', [37, 165, 261]], ['500–550', [37, 165, 261, 325]]], st: 'no', ck: 'Документ производителя найти не удалось.', src: [] },
  { id: 'firmax', br: 'Firmax', n: 'Ecomotion (неполное выдвижение)', t: [0, 16], w: [{ t: [0, 16], d: 40, s: 20, tol: '+1 / −0,5' }], b: 'до 10', l: 0, dep: 8, kg: '25', nl: R(250, 550), h: '36', und: '', top: 7, hook: 'Ø6: 11 мм от низа, 7 мм от боковины', lock: 'В дно: 73 / 25,5 и 79 / 9,5 мм', scr: '',
    ho: [['250–300', [37, 69, 165, 197], [28]], ['350', [37, 69, 197, 229], [28]], ['400', [37, 69, 229, 261], [28]], ['450', [37, 69, 261, 293], [28]], ['500', [37, 69, 293, 325], [28]], ['550', [37, 69, 325, 357], [28]]], st: 'no', ck: 'Документ производителя найти не удалось.', src: [], note: 'Отличается от остальных: вычет 40 мм, а длина ящика равна длине направляющей.' },
  { id: 'unihopper', br: 'Unihopper', n: 'CL12E1.3 / CL14E1.3', t: [16, 18], w: [{ t: [0, 16], d: 42, s: 21, tol: '+0 / −1,5' }, { t: [17, 18], d: 46, s: 23, tol: '+0 / −1,5' }], b: 'до 13', l: 10, dep: 5, ins: 5, kg: '30', nl: [250, 270, 300, 350, 400, 450, 500, 550], h: '37', und: '', top: 7, hook: HOOK, lock: 'Clip-On под дном, место от 55 мм', scr: '',
    ho: [['270–400', [37, 69, 165, 229]], ['450', [37, 69, 165, 261]], ['500–550', [37, 69, 165, 261], [275]]], st: 'no', ck: 'Документ производителя найти не удалось.', src: [] },
];
const ST = { ok: ['Сверено с документом', 'ok'], part: ['Сверено частично', 'part'], no: ['Не подтверждено', 'no'] };
const num = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const f1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
const range = s => { const m = String(s).match(/(\d{3})(?:–(\d{3}))?$/); return m ? [+m[1], +(m[2] || m[1])] : [0, 0]; };
export const holesFor = (s, nl) => s.ho.find(h => { const [a, b] = range(h[0]); return nl >= a && nl <= b; }) || null;
export const wFor = (s, t) => s.w.find(w => t >= w.t[0] && t <= w.t[1]) || null;
const thick = s => s.t[0] ? (s.t[0] === s.t[1] ? `${s.t[0]}` : `${s.t[0]}–${s.t[1]}`) : `до ${s.t[1]}`;
const nls = s => `${s.nl[0]}–${s.nl[s.nl.length - 1]}`;

// размеры ящика по просвету шкафа; NL — самая длинная, что входит по глубине
export function drawer(s, f) {
  const lw = num(f.lw), t = num(f.t), D = num(f.dep), X = f.ins ? num(f.x) : 0, warn = [], w = wFor(s, t);
  if (!(lw > 0 && t > 0)) return null;
  if (t < s.t[0] || t > s.t[1]) warn.push(`Для этой серии боковина ящика — ${thick(s)} мм`);
  else if (!w) warn.push(s.w.length ? `Для боковины ${f1(t)} мм вычет в источниках не указан` : 'Производитель не указал вычет по ширине — нужен чертёж из каталога');
  if (f.ins && s.ins == null) warn.push('Для вкладного ящика данных нет — глубина посчитана как у накладного, плюс толщина фасада');
  const need = n => s.dep == null ? null : f.ins ? (s.insAll ? n + s.ins : n + X + (s.ins ?? s.dep)) : n + s.dep;
  if (f.ins && s.insAll && X > 16) warn.push('Запас по глубине в каталоге дан для фасада до 16 мм');
  let nl = 0;
  if (s.dep != null && D > 0) { nl = [...s.nl].reverse().find(n => need(n) <= D) || 0; if (!nl) warn.push(`Глубины мало: самой короткой направляющей нужно ${need(s.nl[0])} мм`); }
  if (s.dep == null) warn.push('Запас по глубине шкафа не указан — длину направляющей проверьте по каталогу');
  const iw = w ? lw - w.d : 0; if (w && iw < 100) warn.push('Ящик получается слишком узким');
  return { w, iw, ow: iw + 2 * t, nl, len: nl && s.l != null ? nl - s.l : 0, need: nl ? need(nl) : 0, warn };
}

const T = (x, y, s, c = '', a = 'middle') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${a}"${c ? ` class="${c}"` : ''}>${s}</text>`;
const dimH = (x0, x1, y, s, up = 5) => `<path class="rd" d="M${x0} ${y}H${x1}M${x0 - 3} ${y + 3}l6 -6M${x1 - 3} ${y + 3}l6 -6"/>${T((x0 + x1) / 2, y - up, s)}`;
const dimV = (y0, y1, x, s, right) => `<path class="rd" d="M${x} ${y0}V${y1}M${x - 3} ${y0 + 3}l6 -6M${x - 3} ${y1 + 3}l6 -6"/>${T(x + (right ? 7 : -7), (y0 + y1) / 2 + 4, s, '', right ? 'start' : 'end')}`;
// вид спереди: шкаф, ящик и направляющие; посередине — разрыв
function front(s, t0) {
  const t = Math.min(s.t[1], Math.max(s.t[0] || 12, t0 || 16)), w = wFor(s, t) || s.w[0], k = 2.6, LW = 210, side = 16, x0 = 96, fl = 372, per = w ? w.s : 21;
  const xl = x0 + side * k, xr = xl + LW * k, bot = parseFloat(String(s.b).replace(/[^\d].*$/, '') || String(s.b).replace(/\D+/, '')) || 12, und = +s.und || 27.5, yb = fl - und * k, ys = yb + bot * k, yt = 74, top = +s.top || 7, h = parseFloat(s.h) || 37;
  const yc = yt - top * k, a = per - t, L = xl + a * k, RR = xr - a * k, tk = t * k, yh = fl - h * k;
  const run = m => { const X = v => m ? xr - v * k : xl + v * k, q = (v, y) => `${X(v).toFixed(1)} ${(fl - y * k).toFixed(1)}`; return `<path class="rr" d="M${q(0, h + 8)}L${q(1.6, h + 8)}L${q(1.6, 4)}L${q(per + 26, 4)}L${q(per + 26, und - 1)}L${q(per + 3, und - 1)}L${q(per + 3, und - 3)}L${q(per + 24, und - 3)}L${q(per + 24, 6)}L${q(0, 6)}Z"/><path class="rs" d="M${q(-9, h)}L${q(3, h)}M${q(-9, h - 12)}L${q(3, h - 12)}"/>`; };
  return `<svg class="rsk" viewBox="52 24 790 420" role="img" aria-label="Ящик в шкафу, вид спереди">
    <path class="rc" d="M${x0} ${yc - 42}H${xr + side * k}V${fl + side * k}H${x0}ZM${xl} ${yc}V${fl}H${xr}V${yc}Z" fill-rule="evenodd"/>
    <rect class="rb" x="${L}" y="${yt}" width="${tk}" height="${ys - yt}"/><rect class="rb" x="${RR - tk}" y="${yt}" width="${tk}" height="${ys - yt}"/><rect class="rb" x="${L + tk - 6 * k}" y="${yb - 10 * k}" width="${RR - L - 2 * tk + 12 * k}" height="${10 * k}"/>
    ${run(0)}${run(1)}
    ${w ? dimH(L + tk, RR - tk, 190, `ширина внутри ящика = просвет − ${f1(w.d)}`) : T((xl + xr) / 2, 190, 'вычет по ширине не указан')}
    ${dimH(xl, xr, fl + 28, 'просвет шкафа')}
    ${w ? `<path class="rx" d="M${L + tk} ${ys}V${fl + 62}M${xl} ${fl}V${fl + 62}"/>` + dimH(xl, L + tk, fl + 60, f1(w.s)) : ''}
    ${dimH(L, L + tk, 128, '')}${T(L + tk + 10, 132, `боковина ${thick(s)}`, '', 'start')}
    ${s.b ? dimV(yb, ys, RR - tk - 16, s.b) : ''}
    ${s.h ? `<path class="rx" d="M${x0 - 10} ${yh}H${xl}M${x0 - 10} ${fl}H${xl}"/>` + dimV(yh, fl, x0 - 10, f1(h)) : ''}
    ${s.und ? dimV(yb, fl, (xl + xr) / 2 + 40, `от ${f1(+s.und)}`, 1) : ''}
    ${s.top ? dimV(yc, yt, xr + side * k + 16, `зазор от ${s.top}`, 1) + `<path class="rx" d="M${RR} ${yt}H${xr + side * k + 20}M${xr} ${yc}H${xr + side * k + 20}"/>` : ''}
    <path class="rk" d="M${(xl + xr) / 2 - 8} ${yt + 30}l8 14 -12 12 8 14M${(xl + xr) / 2 + 2} ${yt + 30}l8 14 -12 12 8 14"/></svg>`;
}
// вид сбоку: направляющая на боковине шкафа и отверстия; max — сколько мм от кромки показать (увеличенная передняя часть)
function sideView(s, nl, ref, max) {
  const h = holesFor(s, nl); if (!h) return '';
  const len = max || nl, k = (max ? 900 : Math.min(920, nl * 1.7)) / len, x = v => 50 + v * k, y = 96, H = max ? 58 : 34;
  const all = [...h[1].map(v => [v, 0]), ...(h[2] || []).map(v => [v, 1])].filter(v => v[0] <= len).sort((a, b) => a[0] - b[0]);
  let last = -99, lv = 0; const lab = all.map(([v, e]) => { const X = x(v); lv = X - last < 34 ? (lv + 1) % 3 : 0; last = X; const yy = y - 14 - lv * 16, n = ref ? v - 37 : v; return `<path class="rx" d="M${X} ${y + 8}V${yy + 3}"/>${T(X, yy, n < 0 ? '−' + -n : n, e ? 'ex' : '')}`; });
  const c = all.map(([v, e]) => `<circle cx="${x(v)}" cy="${y + H / 2}" r="${max ? 9 : 5}" class="${e ? 'rho' : 'rhm'}"/>`).join(''), yb = y + H + 34, z = ref ? 37 : 0;
  return `<svg class="rsk" viewBox="0 0 1000 ${yb + 14}" role="img" aria-label="Отверстия направляющей ${nl} мм"><path class="rc" d="M${x(0)} 26V${yb + 6}M${x(0)} ${y + H + 8}H${x(len) + 20}"/><rect class="rr" x="${x(0) + 3}" y="${y}" width="${len * k - 3}" height="${H}"/>${lab.join('')}${c}
    <path class="rz" d="M${x(z)} 22V${y - 30}M${x(z)} ${y + H}V${yb + 4}"/>${T(x(0) - 6, y + H / 2 + 4, 'перёд', '', 'end')}${max ? '' : dimH(x(0), x(nl), yb, `NL = ${nl}`)}</svg>`;
}

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export function runnersPage(root) {
  const f = { id: 't560h', nl: 500, ref: 0, lw: '568', t: '16', dep: '510', ins: false, x: '16', q: '', ...load() };
  if (!SERIES.some(s => s.id === f.id)) f.id = 't560h';
  const cur = () => SERIES.find(s => s.id === f.id), save = () => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* память браузера закрыта */ } };
  const badge = s => `<span class="rst ${ST[s.st][1]}">${ST[s.st][0]}</span>`;
  const brands = [...new Set(SERIES.map(s => s.br))];
  const inp = (k, n, u) => `<label>${n}<span><input data-k="${k}" inputmode="decimal" value="${esc(f[k])}"><i>${u}</i></span></label>`;
  const calc = () => {
    const s = cur(), r = drawer(s, f); if (!r) return '<p class="muted">Укажите просвет шкафа и толщину боковины ящика.</p>';
    const t = num(f.t), row = (a, b) => `<tr><td>${a}</td><td><b>${b}</b></td></tr>`;
    return `<table class="htab rleft">${r.w ? row('Ширина внутри ящика', f1(r.iw) + ' мм') + row('Ширина снаружи', f1(r.ow) + ' мм') : ''}${r.nl ? row('Направляющая', 'NL ' + r.nl) : ''}${r.len ? row('Длина ящика', r.len + ' мм') : ''}${r.nl ? row('Глубина шкафа, не меньше', r.need + ' мм') : ''}</table>
      ${r.w && r.len ? `<p><b>Детали короба</b> (передняя и задняя стенки между боковинами, фасад отдельно):<br>боковины — 2 шт. × ${r.len} мм, толщина ${f1(t)} мм; стенки — 2 шт. × ${f1(r.iw)} мм.</p>` : ''}
      ${r.w?.tol ? `<p class="muted">Допуск на ширину: ${r.w.tol} мм.</p>` : ''}${r.warn.map(w => `<p class="hwarn">⚠ ${w}</p>`).join('')}`;
  };
  const card = s => {
    const wt = s.w.map(w => `просвет − ${f1(w.d)}${w.tol ? ` (${w.tol})` : ''}${s.w.length > 1 ? ` — боковина ${w.t[0] && w.t[0] !== w.t[1] ? w.t[0] + '–' : w.t[0] ? '' : 'до '}${w.t[1]}` : ''}`).join('<br>');
    const rows = [['Толщина боковины ящика', thick(s) + ' мм'], ['Ширина внутри ящика', wt], ['От боковины шкафа до внутренней стороны ящика', s.w.map(w => f1(w.s)).join(' / ') + (s.w.length ? ' мм' : '')], ['От низа боковины до дна', s.b && s.b + ' мм'], ['Длина ящика', s.l == null ? '' : s.l ? `NL − ${s.l}` : 'равна NL'],
      ['Глубина шкафа', s.dep == null ? '' : `NL + ${s.dep}`], ['Глубина для вкладного ящика', s.ins == null ? '' : s.insAll ? `NL + ${s.ins}` : `NL + толщина фасада + ${s.ins}`], ['Длины (NL)', s.nl.join(', ')], ['Нагрузка', s.kg && s.kg + ' кг'], ['Первый ряд отверстий от низа проёма', s.h && s.h + ' мм'], ['От низа проёма до дна ящика', s.und && 'от ' + f1(s.und) + ' мм'], ['Зазор над ящиком', s.top && 'от ' + s.top + ' мм'],
      ['Отверстие под крючок сзади', s.hook], ['Вырез в задней стенке', s.cut], ['Крепление спереди', s.lock], ['Крепёж к шкафу', s.scr]];
    return `<table class="htab rleft">${rows.map(([a, b]) => `<tr><td>${a}</td><td>${b ? `<b>${b}</b>` : '<span class="muted">нет данных</span>'}</td></tr>`).join('')}</table>`;
  };
  const holes = s => {
    if (!s.ho.length) return '<p class="muted">Схемы отверстий для этой серии в источниках нет.</p>';
    if (!holesFor(s, f.nl)) f.nl = s.nl.filter(n => holesFor(s, n)).sort((a, b) => Math.abs(a - f.nl) - Math.abs(b - f.nl))[0];
    const v = n => (n = f.ref ? n - 37 : n) < 0 ? '−' + -n : n;
    return `<div class="rbar noprint"><label>Длина <select data-k="nl">${s.nl.filter(n => holesFor(s, n)).map(n => `<option${n === f.nl ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="rseg"><button data-ref="0" class="${f.ref ? '' : 'on'}">От передней кромки</button><button data-ref="1" class="${f.ref ? 'on' : ''}">От отметки 37</button></div></div>
      <div class="rscr">${sideView(s, f.nl, f.ref)}</div><h4>Передняя часть крупно</h4><div class="rscr">${sideView(s, f.nl, f.ref, 230)}</div>
      <p class="muted"><i class="rdot"></i> основные отверстия &nbsp; <i class="rdot o"></i> дополнительные. Размеры в мм ${f.ref ? 'от первого отверстия (37 мм от кромки)' : 'от передней кромки боковины шкафа'}. У вкладного ящика прибавьте толщину фасада.</p>
      <div class="rscr"><table class="htab"><thead><tr><th>Длина NL</th><th>Основные</th><th>Дополнительные</th></tr></thead>${s.ho.map(h => `<tr${h === holesFor(s, f.nl) ? ' class="on"' : ''}><td>${h[0]}</td><td>${h[1].map(v).join(' · ')}</td><td>${(h[2] || []).map(v).join(' · ') || '—'}</td></tr>`).join('')}</table></div>`;
  };
  const table = (h, cell) => `<div class="rscr"><table class="htab rall"><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead>${SERIES.map(s => `<tr data-go="${s.id}" class="${s.id === f.id ? 'on' : ''}"><td>${s.br} ${s.n}</td>${cell(s).map(c => `<td>${c || '—'}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const bars = () => { const L = []; for (const s of SERIES) for (const w of s.w) L.push([`${s.br} ${s.n}${s.w.length > 1 ? `, боковина ${w.t[1]}` : ''}`, w.d]); return L.sort((a, b) => a[1] - b[1]).map(([n, d]) => `<div class="rbr"><span>${n}</span><i style="width:${(d - 30) / 20 * 100}%"></i><b>${d}</b></div>`).join(''); };
  const draw = () => {
    const s = cur();
    root.innerHTML = `<div class="doc wide util run"><div class="homehead"><div><small>Полезное</small><h1>Скрытые направляющие</h1></div><span class="sp"></span><button class="btn ghost noprint" data-a="print">🖨 Печать</button></div>
      <p class="muted">Размеры ящика, отверстия и крепёж для ${SERIES.length} серий. Выберите свою — чертежи и расчёт изменятся.</p>
      <div class="rbar noprint"><label>Серия <select data-k="id">${brands.map(b => `<optgroup label="${b}">${SERIES.filter(x => x.br === b).map(x => `<option value="${x.id}"${x.id === f.id ? ' selected' : ''}>${b} ${x.n}</option>`).join('')}</optgroup>`).join('')}</select></label></div>
      <section class="hcard r1"><h2>${s.br} ${s.n} ${badge(s)}</h2><p class="muted">Что сверено: ${s.ck}</p>${s.note ? `<p>${s.note}</p>` : ''}
        <div class="rtwo"><div class="rscr">${front(s, num(f.t))}</div>${card(s)}</div></section>
      <section class="hcard r1"><h2>Расчёт ящика</h2><div class="rtwo"><div class="hform rf">${inp('lw', 'Просвет шкафа по ширине', 'мм')}${inp('t', 'Толщина боковины ящика', 'мм')}${inp('dep', 'Глубина шкафа внутри', 'мм')}${inp('x', 'Толщина фасада', 'мм')}<label class="rchk"><span><input type="checkbox" data-k="ins"${f.ins ? ' checked' : ''}> Вкладной фасад (внутри шкафа)</span></label></div><div class="hout">${calc()}</div></div></section>
      <section class="hcard r1"><h2>Отверстия в боковине шкафа</h2>${holes(s)}</section>
      <section class="hcard r1"><h2>Что совпадает почти у всех</h2><ul><li>Первое отверстие — 37 мм от передней кромки, дальше обычно кратно 32 мм.</li><li>Боковина до 16 мм: внутри ящик уже просвета на 42 мм, по 21 мм с каждой стороны.</li><li>Ящик на 10 мм короче направляющей.</li><li>Сзади — отверстие Ø6 под крючок: 11 мм от низа и 7 мм от боковины.</li></ul><p><b>Что проверять отдельно:</b> вычет для боковины 18–19 мм, глубину посадки дна, высоту первого ряда и запас глубины шкафа — они у марок разные.</p></section>
      <section class="hcard r1"><h2>Сравнение размеров</h2><p class="muted noprint">Нажмите на строку, чтобы открыть серию.</p>${table(['Серия', 'Боковина', 'Вычет', 'Дно', 'Ящик', 'Шкаф', 'Кг', 'Длины', 'Проверка'], x => [thick(x), x.w.map(w => '−' + f1(w.d)).join(' / '), x.b, x.l == null ? '' : x.l ? 'NL − ' + x.l : 'NL', x.dep == null ? '' : 'NL + ' + x.dep, x.kg, nls(x), badge(x)])}</section>
      <section class="hcard r1"><h2>Высоты, вырезы и крепление</h2>${table(['Серия', 'До отверстий', 'Под дном', 'Сверху', 'Крючок сзади', 'Вырез сзади', 'Спереди'], x => [x.h, x.und && 'от ' + f1(x.und), x.top && 'от ' + x.top, x.hook, x.cut, x.lock])}</section>
      <section class="hcard r1"><h2>Вычет по ширине, мм</h2><p class="muted">На сколько внутренняя ширина ящика меньше просвета шкафа. Шкала начинается с 30 мм.</p><div class="rbars">${bars()}</div></section>
      <section class="hcard r1"><h2>Источники</h2><ul>${[...new Map(SERIES.flatMap(x => x.src).map(x => [x[1], x])).values()].map(x => `<li><a href="${esc(x[1])}" target="_blank" rel="noopener">${esc(x[0])}</a></li>`).join('')}</ul><p>Серии с пометкой «Не подтверждено» и отмеченные пробелы взяты из открытых справочников, а не из документов производителя.</p><p class="hwarn">Перед сверлением партии сверьтесь с инструкцией из коробки: производитель может изменить размеры.</p></section></div>`;
  };
  const pick = id => { f.id = id; save(); draw(); };
  root.oninput = e => {
    const k = e.target.dataset.k; if (!k) return;
    if (k === 'id') return pick(e.target.value);
    if (k === 'nl') { f.nl = +e.target.value; save(); return draw(); }
    f[k] = k === 'ins' ? e.target.checked : e.target.value; save(); root.querySelector('.hout').innerHTML = calc();
  };
  root.onclick = e => {
    const b = e.target.closest('button'), r = e.target.closest('tr[data-go]');
    if (b?.dataset.a === 'print') return print();
    if (b?.dataset.ref) { f.ref = +b.dataset.ref; save(); return draw(); }
    if (r) { pick(r.dataset.go); root.querySelector('.homehead').scrollIntoView({ block: 'start' }); }
  };
  draw();
}
