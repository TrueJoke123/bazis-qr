"""Собирает «Библиотеку» текстур: python tools/texlib/build.py  (нужны node и Pillow).
gen.mjs рисует картинки, здесь они сжимаются в textures/full и textures/thumb, список — textures/library.json.
Своя готовая картинка: положить в textures/full и thumb и дописать строку в extra.json (как в library.json)."""
import json, os, subprocess, tempfile
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, '..', '..', 'textures')
for d in ('full', 'thumb'): os.makedirs(os.path.join(root, d), exist_ok=True)
with tempfile.TemporaryDirectory() as t:
    subprocess.run(['node', os.path.join(here, 'gen.mjs'), t], check=True)
    d = json.load(open(os.path.join(t, 'list.json'), encoding='utf-8'))
    for x in d['items']:
        w, h = x.pop('px'); im = Image.frombytes('RGB', (w, h), open(os.path.join(t, x['id'] + '.rgb'), 'rb').read())
        im.save(os.path.join(root, 'full', x['id'] + '.webp'), quality=76, method=6)
        s = min(w, h); im.crop((0, 0, s, s)).resize((144, 144), Image.LANCZOS).save(os.path.join(root, 'thumb', x['id'] + '.webp'), quality=70, method=6)
p = os.path.join(here, 'extra.json')
if os.path.exists(p): d['items'] += json.load(open(p, encoding='utf-8'))
with open(os.path.join(root, 'library.json'), 'w', encoding='utf-8', newline='\n') as f:
    f.write('{"groups":' + json.dumps(d['groups'], ensure_ascii=False) + ',\n"items":[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in d['items']) + '\n]}\n')
print(len(d['items']), 'textures')
