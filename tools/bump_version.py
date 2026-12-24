# Сброс кэша браузера: ставит новый номер версии (?v=ГГГГММДДЧЧММ) у css/js в index.html.
# Запускать перед каждой публикацией сайта:  python tools/bump_version.py
import datetime, pathlib, re
p = pathlib.Path(__file__).resolve().parent.parent / 'index.html'
v = datetime.datetime.now().strftime('%Y%m%d%H%M')
s = re.sub(r'\?v=\d{12}', '?v=' + v, p.read_text(encoding='utf-8'))
p.write_text(s, encoding='utf-8')
print('version', v)
# Номер правил проверки моделей: по нему «Управление → Анализ ошибок» видит, что агент в Supabase отстал от сайта.
import hashlib
js = p.parent / 'js'
files = ['agentrules', 'analysis', 'check', 'names', 'model', 'geom', 'sections', 'sheets']
h = hashlib.sha1(b''.join((js / (f + '.js')).read_bytes().replace(b'\r\n', b'\n') for f in files)).hexdigest()[:8]
t = "// Пишет tools/bump_version.py. Изменился — заново развернуть backend/functions/agent (см. CLAUDE.md).\nexport const RULES = '%s';\n" % h
r = js / 'rulesver.js'
if not r.exists() or r.read_text(encoding='utf-8') != t:
    r.write_text(t, encoding='utf-8', newline='\n')
print('rules', h)
