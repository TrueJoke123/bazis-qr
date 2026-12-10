# Надпись «Ведутся технические работы…» у всех пользователей сайта и 3D-просмотрщика.
#   python tools/maint.py on            — включить (стандартный текст)
#   python tools/maint.py on "Текст|вторая строка"  — свой текст («|» — перенос строки)
#   python tools/maint.py off           — выключить
# Меняет status.json, коммитит и отправляет на GitHub; сайт подхватывает в течение ~1–2 минут.
import json, pathlib, subprocess, sys
root = pathlib.Path(__file__).resolve().parent.parent
mode = (sys.argv[1] if len(sys.argv) > 1 else '').lower()
if mode not in ('on', 'off'):
    sys.exit('использование: python tools/maint.py on|off ["текст"]')
st = {'maint': mode == 'on', 'text': sys.argv[2] if mode == 'on' and len(sys.argv) > 2 else ''}
(root / 'status.json').write_text(json.dumps(st, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
msg = 'Технические работы: ' + ('надпись включена' if st['maint'] else 'надпись выключена')
subprocess.run(['git', 'add', 'status.json'], cwd=root, check=True)
subprocess.run(['git', 'commit', '-q', '-m', msg], cwd=root, check=True)
subprocess.run(['git', 'push', '-q', 'origin', 'main'], cwd=root, check=True)
print(msg)
