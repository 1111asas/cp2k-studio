"""Assemble both Windows distributions in a unique WSL build directory."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import os
import re
import subprocess
import sys

studio = Path(__file__).resolve().parent.parent
pkg = studio / "packaging"
art = studio / ".build"
id_ = sys.argv[1]
if not re.fullmatch('pack-[0-9a-f]{12}', id_):
    raise ValueError('Invalid build identifier')
base = art / id_
payload = base / 'payload'
manifest = json.loads((base / 'manifest.json').read_text())
out = base / 'CP2K-Studio-Portable.zip'
exe = base / 'CP2K-Studio-Setup.exe'

def installer():
    env = os.environ.copy()
    env['NSISDIR'] = str(art / 'nsis/usr/share/nsis')
    subprocess.run([str(art / 'nsis/usr/bin/makensis'), '-V2', '-INPUTCHARSET', 'UTF8',
                    '-DWORK=' + str(base), '-DVERSION=' + manifest['version'],
                    '-DDISPLAYVERSION=' + manifest['displayVersion'],
                    '-DICON=' + str(studio/'assets/mark.ico'), str(pkg/'installer.nsi')],
                    check=True, env=env, cwd=studio)
    assert exe.stat().st_size > 100_000_000
    print('Installer:', exe.stat().st_size, 'bytes', flush=True)

def portable():
    expected=[]
    with ZipFile(out, 'w', compression=ZIP_DEFLATED, compresslevel=2) as z:
        for name in manifest['files']:
            rel = name.replace('\\','/')
            archive_name = 'CP2K Studio/' + rel
            expected.append(archive_name)
            z.write(payload / rel, archive_name)
    with ZipFile(out, 'r') as z:
        assert z.namelist() == expected
        assert z.read('CP2K Studio/CP2K Studio.exe')[:2] == b'MZ'
        assert not z.testzip()
    print('Portable:', out.stat().st_size, 'bytes', flush=True)

with ThreadPoolExecutor(max_workers=2) as t:
    futures=[t.submit(task) for task in (installer, portable)]
    for future in futures:
        future.result()

