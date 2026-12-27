"""Which keyboard comes for which kind of field, in an app with another language, and what comes of the letters of "nobody"."""
import os, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tests', 'android'))
from phone import OUT, Phone
APP = 'com.example.keys'
NAMES = ['now', 'email', 'rn-visible', 'rn-visible-2', 'visible', 'no-class', 'uri', 'plain', 'password']
p = Phone()
print(p.adb('install', '-r', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'keys.apk')), flush=True)
rows = [f'Android {p.sh("getprop ro.build.version.release")}, {p.sh("settings get secure default_input_method")}, '
        + p.sh('dumpsys package com.google.android.inputmethod.latin | grep versionName | head -n 1').strip()]
for language in ('en', 'ja', 'ko', 'zh-Hans', 'ru'):
    p.sh(f'am force-stop {APP}')
    p.sh(f'cmd locale set-app-locales {APP} --locales {language}')
    p.sh(f'am start -W -n {APP}/.Main')
    time.sleep(3)
    row = []
    for name in NAMES:
        look = lambda: next((n for n in p.nodes(APP) if n.desc == name), None)
        field = p.until(look, 10)
        p.ui.click(*field.middle)
        time.sleep(1.6)
        p.shot(f'{language}-{name}')
        p.sh('input text nobody')
        time.sleep(0.8)
        row.append(f'{name}: {look().text}')
    rows.append(f'{language} | ' + ' | '.join(row))
    print(rows[-1], flush=True)
open(f'{OUT}/summary.md', 'w').write('\n'.join(rows))
