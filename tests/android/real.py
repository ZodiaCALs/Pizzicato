"""The real release on GitHub: installed by hand over the version before it, and from inside a copy of the app that
calls itself older. Only for my temporary branch."""
import hashlib, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run
from run import check, first_page, install, note, others, step
from phone import APP

NEW, OLD, COPY = os.environ['NEW'], os.environ['OLD'], os.environ['COPY']  # published, published before, and the copy
VERSION = '1.0.2'
INTRO = 'Sign in with the account you were given.'


def sha(path):
    with open(path, 'rb') as file:
        return hashlib.sha256(file.read()).hexdigest()


def on_the_phone(p):
    path = p.sh(f'pm path {APP}').strip().splitlines()[0].replace('package:', '')
    return p.sh(f'su 0 sha256sum {path}').split()[0]


def code(p):
    return p.sh(f"dumpsys package {APP} | grep -o 'versionCode=[0-9]*' | head -n 1").strip()


def by_hand(p):
    with step(p, 'the published 1.0.1 is on the phone, and opens', needed=True):
        p.adb('uninstall', APP)
        said = p.adb('install', OLD, timeout=300)
        check('Success' in said, f'Android installs it: {said.strip()[-200:]}')
        note(f'Published before: {p.version()} {code(p)}')
        p.launch(unlock=False)
        p.see(INTRO, 120)
        p.home()

    with step(p, 'the published 1.0.2 goes over it, and opens', needed=True):
        said = p.adb('install', '-r', NEW, timeout=300)
        check('Success' in said, f'Android installs it: {said.strip()[-200:]}')
        check(p.version() == VERSION, f'the phone says {p.version()}')
        check(on_the_phone(p) == sha(NEW), 'it is the file on GitHub')
        p.launch(unlock=False)
        p.see(INTRO, 120)
        time.sleep(3)
        p.shot('by-hand')
        note(f'Installed by hand over it: {p.version()} {code(p)}')

    with step(p, 'a wrong password gets an answer from the real server'):
        p.fill('Username', 'nobody')
        p.fill('Password', 'not-a-password')
        p.tap('Sign In', last=True)
        p.see('Wrong username or password.', 60)
        p.shot('wrong-password')
        note('The real server answers: "Wrong username or password."')


def from_inside(p):
    p.adb('uninstall', APP)
    said = p.adb('install', COPY, timeout=300)
    check('Success' in said, f'the older copy is installed: {said.strip()[-200:]}')
    before = p.version()
    note(f'The copy calls itself {before} {code(p)}')
    others('member', 'pat', 'Pat')
    there = f'Version {VERSION} is available.'
    title = f'Pizzicato {VERSION} is available'
    with step(p, 'Pat signs in, and the app finds the real release by itself', needed=True):
        p.launch()
        p.sign_in('pat')
        p.answer('Allow')
        p.see('Rooms', 30)
        time.sleep(4)
        p.shot('found')
        p.tap('Settings')
        p.tap('Software Update')
        p.see(f'Pizzicato {before}')
        note(f'It is there without a tap on "Check Now": {"yes" if p.until(lambda: p.sees(there), 10) else "no"}')
        for _ in range(3):  # GitHub answers only so many questions from one address
            if p.sees(there):
                break
            p.tap('Check Now')
            p.until(lambda: p.sees(there) or p.sees('GitHub did not answer.'), 40)
            time.sleep(20)
        p.see(there, 10)
        p.shot('real-update')
        p.see('If a time does not suit you, suggest another one.')

    with step(p, 'half a day later, a notification says so, and leads to the page'):
        check(not any(n['title'] == title for n in p.notifications()), 'none so far: Pat could not allow notifications before the first look')
        p.home()
        p.move_clock(12 * 60 + 5)
        p.launch()
        check(p.until(lambda: any(n['title'] == title for n in p.notifications()), 60), 'the notification comes')
        p.shot('real-news')
        p.home()
        p.ui.click(*p.open_notifications(title).middle)
        p.unlock()
        p.see(there, 30)
        note(f'The notification "{title}" comes at the next look, and leads to the page')

    if not p.sees(there):  # the step before may have ended somewhere else
        p.launch()
        first_page(p)
        p.tap('Settings')
        p.tap('Software Update')
        p.see(there, 30)

    with step(p, 'the app loads the real file from GitHub, and Android installs it', needed=True):
        p.tap_part('Download and Install')
        began = time.time()
        check(p.until(lambda: not p.front().startswith(APP + '/'), 300), 'Android takes over')
        note(f'{os.path.getsize(NEW)} bytes came from GitHub within {time.time() - began:.0f} s')
        time.sleep(1.5)
        p.shot('android-takes-over')
        install(p, VERSION)
        check(on_the_phone(p) == sha(NEW), 'it is exactly the file on GitHub')
        note(f'Installed from inside the app: {before} -> {p.version()} {code(p)}, exactly the file on GitHub')
        p.shot('installed')

    with step(p, 'the published version opens'):
        p.home()
        p.sh(f'pm clear {APP}')  # Pat only has an account on the server of this test
        time.sleep(3)
        p.launch(unlock=False)
        p.see(INTRO, 120)
        time.sleep(3)
        p.shot('published-opens')


run.PARTS.update(by_hand=by_hand, from_inside=from_inside)
run.main()
