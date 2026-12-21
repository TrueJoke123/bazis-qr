# Сборка расширения SketchUp: python tools/sketchup-ext/build.py → script/sketchup/KONTUR.rbz (zip).
import pathlib, zipfile
from PIL import Image, ImageDraw, ImageFont
here = pathlib.Path(__file__).resolve().parent
ic = here / 'kontur_sketchup' / 'icons'; ic.mkdir(exist_ok=True)
for n in (24, 32):
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, n - 1, n - 1], radius=n // 5, fill=(26, 10, 46, 255), outline=(168, 85, 247, 255), width=max(1, n // 12))
    try: f = ImageFont.truetype('arialbd.ttf', int(n * 0.7))
    except OSError: f = ImageFont.load_default()
    d.text((n / 2, n / 2), 'K', font=f, fill=(216, 180, 254, 255), anchor='mm')
    im.save(ic / f'kontur_{n}.png')
out = here.parent.parent / 'script' / 'sketchup' / 'KONTUR.rbz'; out.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(here / 'kontur_sketchup.rb', 'kontur_sketchup.rb')
    for f in sorted((here / 'kontur_sketchup').rglob('*')):
        if f.is_file(): z.write(f, f.relative_to(here).as_posix())
print(out, out.stat().st_size)
