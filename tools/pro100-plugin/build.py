"""Сборка плагина PROFI3D для PRO100 (64 бита).

    python tools/pro100-plugin/build.py                  — собрать script/pro100/profi3d.plg
    python tools/pro100-plugin/build.py --install DIR    — ещё и положить в DIR\\plugins (папка PRO100)

Нужен zig: pip install ziglang (компилятор C под Windows, без Visual Studio).
Рядом с плагином кладётся помощник profi3d.cmd (копия script/PROFI3D_PRO100.cmd).
"""
import os, shutil, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
repo = os.path.dirname(os.path.dirname(here))
out_dir = os.path.join(repo, 'script', 'pro100')
os.makedirs(out_dir, exist_ok=True)
plg = os.path.join(out_dir, 'profi3d.plg')
helper = os.path.join(out_dir, 'profi3d.cmd')

cmd = [sys.executable, '-m', 'ziglang', 'cc', '-target', 'x86_64-windows-gnu', '-shared', '-O2', '-s',
       '-municode', '-o', plg, os.path.join(here, 'profi3d.c'), '-luser32', '-lkernel32', '-loleaut32']
print(' '.join(cmd))
subprocess.check_call(cmd)
for junk in ('profi3d.lib', 'profi3d.pdb', 'profi3d.plg.lib'):
    p = os.path.join(out_dir, junk)
    if os.path.exists(p): os.remove(p)
shutil.copyfile(os.path.join(repo, 'script', 'PROFI3D_PRO100.cmd'), helper)
print('готово:', plg, os.path.getsize(plg), 'байт')

if '--install' in sys.argv:
    dst = os.path.join(sys.argv[sys.argv.index('--install') + 1], 'plugins')
    for f in (plg, helper):
        shutil.copy2(f, dst)
        print('установлено:', os.path.join(dst, os.path.basename(f)))
