# Сброс кэша браузера: ставит новый номер версии (?v=ГГГГММДДЧЧММ) у css/js в index.html.
# Запускать перед каждой публикацией сайта:  python tools/bump_version.py
import datetime, pathlib, re
p = pathlib.Path(__file__).resolve().parent.parent / 'index.html'
v = datetime.datetime.now().strftime('%Y%m%d%H%M')
s = re.sub(r'\?v=\d{12}', '?v=' + v, p.read_text(encoding='utf-8'))
p.write_text(s, encoding='utf-8')
print('version', v)
