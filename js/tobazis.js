// «Конвертировать в b3d»: модель из PRO100 → скрипт для Базиса-Мебельщика.
// Скрипт строит панели (вертикальные / горизонтальные / фронтальные) по габаритам деталей,
// раскладывает их по блокам-шкафам, материалы пользователь выбирает в окне скрипта
// (по одному полю на каждый материал PRO100). Потом в Базисе: «Файл → Сохранить как» → .b3d.
// Оси сайта совпадают с Базисом: X — ширина, Y — высота, Z — глубина (к зрителю), мм.

const R = v => Math.round(v * 10) / 10;
const js = v => JSON.stringify(v);

export function bazisScript(data, title) {
  const parts = (data.parts || []).filter(p => p.gab && p.gab.length === 6);
  // Сдвиг: левый нижний задний угол изделия — в начало координат Базиса.
  const panels = [], skipped = [];
  let mn = [Infinity, Infinity, Infinity];
  for (const p of parts) for (let i = 0; i < 3; i++) mn[i] = Math.min(mn[i], p.gab[i]);
  if (!isFinite(mn[0])) mn = [0, 0, 0];
  const mats = [];
  for (const p of parts) {
    if (p.buy || p.k !== 'p') { skipped.push(p.name || 'Фурнитура'); continue; }
    const g = p.gab.map((v, i) => R(v - mn[i % 3]));
    const s = [g[3] - g[0], g[4] - g[1], g[5] - g[2]];
    const t = Math.min(...s), ax = s.indexOf(t);
    let mi = mats.indexOf(p.mat || 'Материал'); if (mi < 0) { mi = mats.length; mats.push(p.mat || 'Материал'); }
    const blk = (p.path || '').split(' / ').slice(1).join(' / ') || 'Изделие';
    panels.push([ax, ...g, mi, blk, p.name || 'Деталь']);
  }
  const blocks = [...new Set(panels.map(x => x[8]))].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
  const P = panels.map(x => [x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7], blocks.indexOf(x[8]), x[9]]);
  const name = (title || data.name || 'Модель PRO100').replace(/[\r\n]/g, ' ');
  return '﻿' + `// PROFI3D: «${name}» из PRO100 → Базис-Мебельщик. Создан на сайте ${new Date().toLocaleDateString('ru-RU')}.
// Запуск: Базис → новая (пустая) модель → «Выполнить скрипт» → выберите материалы → «Построить».
// Затем скрипт сам сохранит модель файлом .b3d в «Документы → PROFI3D» (иначе — «Файл → Сохранить как…»).
// Детали строятся прямоугольными панелями по габаритам из PRO100. Фурнитура и фигурные детали
// (ручки, опоры, мойки, техника, скосы) не переносятся — их список покажется после построения.
var NAME = ${js(name)};
var MATS = ${js(mats)};
var BLOCKS = ${js(blocks)};
// [ось толщины 0=X 1=Y 2=Z, x1,y1,z1, x2,y2,z2, материал, блок, имя]
var PANELS = ${js(P)};
var SKIPPED = ${js(skipped.length)};
var SKIPNAMES = ${js([...new Set(skipped)].slice(0, 30))};

var Pr = Action.Properties;
var MP = [];
for (var i = 0; i < MATS.length; i++) MP.push(Pr.NewMaterial(MATS[i]));
var btn = Pr.NewButton('Построить');
var log = [];

function arr(o, k) { var v = o[k]; return [v.x, v.y, v.z]; }
function make(r) {
  var ax = r[0], x1 = r[1], y1 = r[2], z1 = r[3], x2 = r[4], y2 = r[5], z2 = r[6], p, t;
  if (ax === 0) { p = AddVertPanel(z1, y1, z2, y2, x1); t = x2 - x1; }
  else if (ax === 1) { p = AddHorizPanel(x1, z1, x2, z2, y1); t = y2 - y1; }
  else { p = AddFrontPanel(x1, y1, x2, y2, z1); t = z2 - z1; }
  try { p.Thickness = t; } catch (e) {}
  p.Name = r[9];
  // волокно — вдоль длинной стороны
  try {
    var a = ax === 0 ? [z2 - z1, y2 - y1] : ax === 1 ? [x2 - x1, z2 - z1] : [x2 - x1, y2 - y1];
    p.TextureOrientation = ax === 1 ? ftoHorizontal : (a[1] >= a[0] ? ftoVertical : ftoHorizontal);
  } catch (e) {}
  p.Build();
  var g = arr(p, 'GabMin');
  p.TranslateGCS(NewVector(x1 - g[0], y1 - g[1], z1 - g[2]));
  return p;
}
function build() {
  var asm = BeginBlock(NAME); asm.Name = NAME;
  var n = 0, bad = 0;
  for (var b = 0; b < BLOCKS.length; b++) {
    var single = BLOCKS.length === 1;
    var blk = single ? null : BeginBlock(BLOCKS[b]);
    if (blk) blk.Name = BLOCKS[b];
    for (var i = 0; i < PANELS.length; i++) {
      var r = PANELS[i]; if (r[8] !== b) continue;
      try { MP[r[7]].SetActive(); } catch (e) {}
      try { make(r); n++; } catch (e) { bad++; if (bad < 6) log.push('Не построена «' + r[9] + '»: ' + e); }
    }
    if (blk) EndBlock();
  }
  EndBlock();
  log.unshift('Построено панелей: ' + n + ' из ' + PANELS.length + (bad ? ' (ошибок: ' + bad + ')' : ''));
  if (SKIPPED) log.push('Не перенесено (фурнитура, техника, фигурные детали): ' + SKIPPED + ' шт.' + (SKIPNAMES.length ? '\\n  ' + SKIPNAMES.join(', ') : ''));
}
// Сохранить построенную модель файлом .b3d: Документы\\PROFI3D\\<имя>.b3d
function saveB3d() {
  var fs = null, os = null, home = '';
  try { fs = require('fs'); } catch (e) {}
  try { os = require('os'); } catch (e) {}
  try { home = String(process.env.USERPROFILE || ''); } catch (e) {}
  if (!home) try { home = String(os.homedir()); } catch (e) {}
  if (!home || typeof Action.SaveModel !== 'function') { log.push('', 'Сохраните модель: «Файл → Сохранить как…» → .b3d'); return; }
  var dir = home + '\\\\Documents\\\\PROFI3D';
  try { if (fs && !fs.existsSync(dir)) fs.mkdirSync(dir); } catch (e) {}
  var fn = dir + '\\\\' + (NAME.replace(/[\\\\/:*?"<>|]+/g, ' ').replace(/\\s+/g, ' ').trim() || 'Модель PRO100') + '.b3d';
  try {
    Action.SaveModel(fn);
    var ok = true; try { if (fs) ok = fs.existsSync(fn); } catch (e) {}
    log.push('', ok ? 'Модель сохранена файлом .b3d:\\n  ' + fn : 'Сохраните модель: «Файл → Сохранить как…» → .b3d');
  } catch (e) { log.push('', 'Не удалось сохранить .b3d (' + e + '). Сохраните: «Файл → Сохранить как…» → .b3d'); }
}
btn.OnClick = function () {
  var busy = Model.Count > 1 || (Model.Count === 1 && Model.Objects[0].Count > 0);
  if (busy && !confirm('В модели уже есть объекты. Строить рядом с ними?')) return;
  try { build(); } catch (e) { log.push('ОШИБКА: ' + e); }
  try { Action.Commit(); } catch (e) { log.push('Commit: ' + e); }
  saveB3d();
  alert(log.join('\\n'));
  try { Action.Finish(); } catch (e) {}
};
Action.Continue();
`;
}
