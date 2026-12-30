"""Drives an Android phone or emulator like a person would: finds things by the
words on them, taps only what is really on top, and waits for text to show."""
import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field

import uiautomator2
from adbutils.errors import AdbError

APP = 'com.pizzicato.app'
PIN = '1234'
# What the app says about its lock. Another language has other words for it.
ENGLISH = {'question': 'Unlock Pizzicato', 'title': 'Pizzicato Is Locked', 'noScreenLock': 'This Phone Has No Screen Lock'}
OUT = os.environ.get('OUT', 'phone-test')
os.makedirs(f'{OUT}/screens', exist_ok=True)


class Missing(Exception):
    pass


@dataclass
class Node:
    text: str
    desc: str
    kind: str
    package: str
    box: tuple  # left, top, right, bottom
    order: int
    end: int  # the order of the last thing inside it
    flags: dict = field(default_factory=dict)
    id: str = ''

    @property
    def middle(self):
        return (self.box[0] + self.box[2]) // 2, (self.box[1] + self.box[3]) // 2

    @property
    def size(self):
        return self.box[2] - self.box[0], self.box[3] - self.box[1]

    def holds(self, x, y):
        return self.box[0] <= x < self.box[2] and self.box[1] <= y < self.box[3]

    def __str__(self):
        return f'{self.kind.split(".")[-1]} "{self.text or self.desc}" {self.box}'


def named(name):
    """Matches a text, or a label. A screen reader hears more after a label, as in "Requests, 2 new"."""
    if isinstance(name, re.Pattern):
        return lambda n: bool(name.search(n.text) or name.search(n.desc))
    return lambda n: name in (n.text, n.desc) or n.desc.startswith(f'{name}, ')


def containing(words):
    return lambda n: words in n.text or words in n.desc


class Phone:
    def __init__(self):
        self.shots = 0
        self.api = int(self.until(lambda: self.sh('getprop ro.build.version.sdk'), 60))
        self.ui = uiautomator2.connect()
        self.ui.settings['max_depth'] = 200  # React Native's screens are deeper than the usual limit
        self.width, self.height = self.ui.window_size()
        self.floor = self.height  # where Android's own buttons start, if there are any
        self.banner = []  # what Android shows on top of everything, such as a notification that has just come
        self.banner_says = ''
        self.has_pin = False
        self.lock = dict(ENGLISH)
        self.dp = int(re.findall(r'(\d+)\s*$', self.sh('wm density').strip())[-1]) / 160
        self.wake()

    # --- Android itself

    def adb(self, *args, timeout=120, binary=False, again=True):
        for attempt in range(3):
            try:
                done = subprocess.run(['adb', *args], capture_output=True, timeout=timeout)
                break
            except subprocess.TimeoutExpired:
                if not again or attempt == 2:
                    raise
                self.reconnect()
        out = done.stdout if binary else done.stdout.decode('utf-8', 'replace')
        if done.returncode and not binary:
            out += done.stderr.decode('utf-8', 'replace')
        return out

    def sh(self, command, timeout=60, again=True):
        return self.adb('shell', command, timeout=timeout, again=again).strip()

    def reconnect(self):
        """The connection to an emulator with Android 7 breaks off at times, while the phone itself goes on."""
        print('    (no answer from the phone, connecting again)', flush=True)
        subprocess.run(['adb', 'kill-server'], capture_output=True, timeout=60)
        subprocess.run(['adb', 'wait-for-device'], capture_output=True, timeout=180)

    def key(self, code):
        self.sh(f'input keyevent {code}')

    def home(self):
        self.key(3)
        time.sleep(1)

    def wake(self):
        """Turns the screen on, and lets it stay on."""
        self.sh('svc power stayon true')
        self.key(224)
        self.sh('wm dismiss-keyguard')
        locked = lambda: any(n.id.endswith('/pinEntry') for n in self.nodes(None))
        if self.has_pin and self.until(locked, 5):
            for _ in range(3):
                self.type_pin()
                if self.until(lambda: not locked(), 10):
                    break
            time.sleep(1)  # Android hears no key until its own lock is out of the way

    def screen_lock(self, on):
        """Gives the phone a PIN, or takes it away."""
        if self.api < 26:  # Android 7 has no command for that
            if on and not self.has_pin:
                self.sh('am start -a android.app.action.SET_NEW_PASSWORD')
                self.in_front('com.android.settings')
                self.choose_pin()
            return
        self.sh(f'locksettings clear --old {PIN}')
        said = self.sh(f'locksettings set-pin {PIN}') if on else ''
        if on and 'set to' not in said:
            raise Missing(f'the phone takes no PIN: {said}')
        self.has_pin = on

    def choose_pin(self):
        """Goes through the pages of Android's settings for a new screen lock, as people do."""
        self.press('Continue without .*', r'(.* [+•] )?PIN( [+•] .*)?',  # Android would like a fingerprint and a face as well
                   'No( thanks)?|Not now|Do it later|Skip( anyway)?|Cancel', 'More|Next|Continue|Confirm|OK|Done')
        self.has_pin = True

    def add_fingerprint(self):
        """The same for a fingerprint. The finger is on the sensor whenever there is nothing to press."""
        page = 'android.settings.FINGERPRINT_ENROLL' if self.api >= 28 else '-n com.android.settings/.fingerprint.FingerprintEnrollIntroduction'
        self.sh(f'su 0 am start {"-a " if self.api >= 28 else ""}{page}')
        time.sleep(2)
        self.press('More|I agree|Agree|Next|Start|Continue|Done', otherwise=self.touch)

    def touch(self, finger=1):
        """Puts a finger on the sensor."""
        self.adb('emu', 'finger', 'touch', str(finger))
        time.sleep(0.4)
        self.adb('emu', 'finger', 'remove')

    def press(self, *buttons, otherwise=None, timeout=120):
        """Goes through the pages of Android's settings. On each, it presses the first of these buttons that is there, or
        types the PIN. It ends with the last page, or when the app has a question of its own: that can be such a page too."""
        end = time.time() + timeout
        while self.front().startswith('com.android.settings/'):
            nodes = [n for n in self.nodes(None) if 'settings' in n.package]
            if any(n.text == self.lock['question'] for n in nodes):
                return
            found = (n for text in buttons for n in nodes if re.fullmatch(text, n.text, re.IGNORECASE) and n.flags['enabled'])
            button = next(found, None)
            if any('EditText' in n.kind for n in nodes):
                self.type_pin()
            elif button:
                self.shot('android-page')
                before = self.words()
                self.ui.click(*button.middle)
                self.until(lambda: self.words() != before, 5)  # another tap would hit something on the next page
            elif otherwise:
                otherwise()
            time.sleep(1.2)
            if time.time() > end:
                raise Missing(f'no way on from this page of Android: {self.words()[:900]}')

    def type_pin(self, pin=PIN):
        def ready():
            nodes = self.nodes(None)
            # Android would rather have a fingerprint, or it has chosen the button to cancel, as after keys on Android 7.
            other = next((n for n in nodes if re.fullmatch(r'Use (PIN|password|screen lock)', n.text, re.IGNORECASE)), None)
            field = next((n for n in nodes if 'EditText' in n.kind), None)
            if other or (field and not field.flags['focused']):
                self.ui.click(*(other or field).middle)
                return False
            return field

        self.until(ready, 6)
        time.sleep(0.5)  # Android's page may still be sliding in, and misses the first keys
        self.sh(f'input text {pin}')
        self.key(66)

    def dark(self, on):
        """Switches dark mode. As Android itself, because Android 10 lets nobody else do it."""
        self.sh(f'su 0 cmd uimode night {"yes" if on else "no"}')

    def connection(self, on):
        """Switches the connection on or off. As Android itself too, because Android 8 lets nobody else touch the Wi-Fi."""
        way = 'enable' if on else 'disable'
        self.sh(f'svc wifi {way}; su 0 svc wifi {way}; svc data {way}; cmd connectivity airplane-mode {"disable" if on else "enable"}')

    def time_zone(self, name):
        """Moves the phone to another time zone, as after a flight."""
        self.sh('settings put global auto_time_zone 0')
        for command in (f'cmd alarm set-timezone {name}', f'su 0 service call alarm 3 s16 {name}'):
            self.sh(command)
            if self.until(lambda: self.sh('getprop persist.sys.timezone') == name, 3):
                return time.sleep(1)  # until every app has heard of it
        raise Missing(f'the phone does not move to {name}, it stays in {self.sh("getprop persist.sys.timezone")}')

    def front(self):
        """The app and screen in front, such as com.pizzicato.app/.MainActivity."""
        log = self.sh("dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity|ResumedActivity:' | head -n 1")
        found = re.search(r'(\S+/\S+?)[\s}]', log + ' ')
        return found.group(1) if found else log

    def in_front(self, package=APP, timeout=10):
        return self.until(lambda: self.front().startswith(package + '/'), timeout)

    def until(self, test, timeout=15, every=0.4):
        end = time.time() + timeout
        while True:
            value = test()
            if value:
                return value
            if time.time() > end:
                return None
            time.sleep(every)

    def still(self, look, timeout=15):
        """What look() finds, once it has stopped moving. A tap on the way would hit something else."""
        def twice():
            first = look()
            time.sleep(0.4 if first else 0)
            then = first and look()
            return then if then and then.box == first.box else None
        return self.until(twice, timeout)

    # --- What is on the screen

    def nodes(self, package=APP):
        """Everything on the screen, back to front. Another package, or None for all, when given."""
        found = self.read()
        if any(n.package == 'android' and re.search('(?<!Pizzicato) (has|keeps) stop', n.text) for n in found):
            # Another app has crashed, and older versions of Android insist on saying so.
            for n in found:
                if n.package == 'android' and n.text in ('Close app', 'OK'):
                    self.ui.click(*n.middle)
                    time.sleep(1)
                    found = self.read()
                    break
        # The lock covers the whole app, and so does a message under it. Android lists what is below them all the same.
        cover = next((n for name in ('lock', 'message') for n in found if n.id == name), None)
        return [n for n in found if n.size[0] > 2 and n.size[1] > 2 and (package is None or package in n.package)
                and not (cover and APP in n.package and not cover.order <= n.order <= cover.end)]

    def words(self):
        """All that can be read on the screen, without Android's own bars and the keyboard."""
        shown = (n.text or n.desc for n in self.nodes(None) if not re.search('systemui|inputmethod', n.package))
        return ' | '.join(dict.fromkeys(text for text in shown if re.search(r'\w', text)))  # the app's icons are characters too

    def read(self):
        for attempt in range(3):
            try:
                root = ET.fromstring(self.ui.dump_hierarchy().encode())
                break
            except Exception as problem:  # the screen changed while it was read
                if attempt == 2:
                    raise
                print(f'    (reading the screen again: {type(problem).__name__})', flush=True)
                if isinstance(problem, AdbError):
                    self.reconnect()
                time.sleep(1)
        found = []

        def walk(element, bars=''):
            order = len(found)
            found.append(None)
            package = bars or element.get('package') or ''
            for child in element:
                walk(child, package if 'systemui' in package else '')  # a notification says that it is a part of its app
            numbers = re.findall(r'-?\d+', element.get('bounds', ''))
            box = tuple(map(int, numbers)) if len(numbers) == 4 else (0, 0, 0, 0)
            flags = {k: element.get(k) == 'true' for k in ('clickable', 'checked', 'selected', 'enabled', 'focused', 'scrollable', 'checkable')}
            found[order] = Node(element.get('text') or '', element.get('content-desc') or '', element.get('class') or '',
                                package, box, order, len(found) - 1, flags, element.get('resource-id') or '')

        walk(root)
        for node in found:  # the app keeps some words on one line with characters that nobody sees
            node.text, node.desc = (words.replace('\u00a0', ' ').replace('\u2060', '') for words in (node.text, node.desc))
        buttons = [n.box[1] for n in found if 'systemui' in n.package and n.desc in ('Back', 'Home', 'Overview', 'Recents')]
        self.floor = min((y for y in buttons if y > self.height * 0.85), default=self.height)
        self.banner = [n for n in found if 'systemui' in n.package and n.flags['clickable'] and n.box[3] < self.height * 0.5]
        self.banner_says = ' / '.join(n.text or n.desc for n in found if 'systemui' in n.package and (n.text or n.desc)
                                      and any(b.holds(*n.middle) for b in self.banner))
        return found

    def covered(self, node, nodes):
        """What a tap in the middle would hit instead, such as a bar at the bottom."""
        x, y = node.middle
        if not (0 <= x < self.width and 0 <= y < self.floor):
            return 'the edge of the screen'
        return next((n for n in nodes if n.order > node.end and n.flags['clickable'] and n.holds(x, y)), None)

    def under_banner(self, node):
        return next((f'Android: {self.banner_says or b}' for b in self.banner if b.holds(*node.middle)), None)

    def page(self, nodes):
        """The list that fills the screen, if it can be scrolled."""
        lists = [n for n in nodes if n.flags['scrollable'] and n.size[1] > self.height * 0.3 and n.size[0] > self.width * 0.6]
        return max(lists, key=lambda n: n.size[0] * n.size[1], default=None)

    def scroll(self, down=True, part=0.45, nodes=None):
        page = self.page(nodes or self.nodes())
        if not page:
            return False
        x = page.box[0] + 8 * self.dp  # the edge, away from wheels and fields
        top, bottom = max(page.box[1], 110 * self.dp), min(page.box[3], self.height - 130 * self.dp)
        far = (bottom - top) * part
        start, stop = (bottom - 10, bottom - 10 - far) if down else (top + 10, top + 10 + far)
        self.ui.swipe(int(x), int(start), int(x), int(stop), duration=0.35)
        time.sleep(0.5)
        return True

    def to_end(self):
        """Scrolls to the end of the page."""
        before = None
        for _ in range(12):
            now = [(n.text, n.box) for n in self.nodes() if n.text]
            if now == before or not self.scroll():
                return
            before = now

    def find(self, match, what, timeout=15, last=False, package=APP, scroll=True):
        """The first (or last) match that a person could tap, scrolling to it if needed."""
        end, looks, scrolls, down, before, banner_since = time.time() + timeout, 0, 0, True, None, None
        while True:
            nodes = self.nodes(package)
            hits = [n for n in nodes if match(n)]
            over = [self.covered(n, nodes) or (package and self.under_banner(n)) for n in hits]
            free = [n for n, cover in zip(hits, over) if not cover]
            banner = next((n for n in hits if package and self.under_banner(n)), None)
            banner_since = (banner_since or time.time()) if banner else None
            if free:
                hit = free[-1] if last else free[0]
                again = [n for n in self.nodes(package) if match(n)]
                if any(n.box == hit.box for n in again):  # it has stopped moving
                    return hit
            elif banner and time.time() - banner_since > 6:  # it does not leave by itself: up with it, as people do
                print(f'    (away with a notification: {self.banner_says[:200]})', flush=True)
                x, y = banner.middle
                self.sh(f'input swipe {x} {y} {x} 0 120')
                time.sleep(1)
                banner_since = None
            elif scroll and looks >= 2:
                now = [(n.text, n.box) for n in nodes if n.text]
                if now == before:
                    down = not down
                before = now
                self.scroll(down, nodes=nodes)
                scrolls += 1
                if scrolls <= 8:  # a slow computer needs longer for a long page
                    end = max(end, time.time() + 5)
            looks += 1
            if time.time() > end:
                seen = ' | '.join(dict.fromkeys(n.text or n.desc for n in nodes if n.text or n.desc))
                front = self.front()
                where = '' if front.startswith(APP + '/') else f' ({front} is in front)'
                raise Missing(f'{what} is not there{f" (only under {over[0]})" if hits else ""}{where}. On the screen: {seen[:900]}')
            time.sleep(0.3)

    # --- What a person does

    def tap(self, name, last=False, timeout=15, package=APP, scroll=True, kind=None):
        match = named(name)
        test = (lambda n: match(n) and kind in n.kind) if kind else match
        node = self.find(test, f'"{name}"', timeout, last, package, scroll)
        self.ui.click(*node.middle)
        time.sleep(0.4)
        return node

    def tap_part(self, words, **options):
        node = self.find(containing(words), f'something with "{words}"', **options)
        self.ui.click(*node.middle)
        time.sleep(0.4)
        return node

    def tap_twice(self, name):
        node = self.find(named(name), f'"{name}"')
        self.ui.double_click(*node.middle, duration=0.08)
        time.sleep(0.4)

    def see(self, words, timeout=15, scroll=True, package=APP):
        return self.find(lambda n: containing(words)(n), f'"{words}"', timeout, package=package, scroll=scroll)

    def sees(self, words, package=APP):
        return any(containing(words)(n) for n in self.nodes(package))

    def gone(self, words, timeout=15):
        if not self.until(lambda: not self.sees(words), timeout):
            raise Missing(f'"{words}" is still there')

    def tab(self, name):
        node = self.find(lambda n: re.fullmatch(rf'{re.escape(name)}(, \d+ new)?', n.desc) and n.middle[1] > self.height * 0.85,
                         f'the tab {name}', scroll=False)
        self.ui.click(*node.middle)
        time.sleep(0.6)

    def back(self):
        self.tap('Back', scroll=False)
        time.sleep(0.5)

    def keyboard(self):
        return 'mInputShown=true' in self.sh('dumpsys input_method | grep mInputShown')

    def hide_keyboard(self):
        if self.keyboard():
            self.key(4)
            self.until(lambda: not self.keyboard(), 5)
            time.sleep(0.4)

    def field(self, label, timeout=15):
        return self.find(lambda n: 'EditText' in n.kind and named(label)(n), f'the field "{label}"', timeout)

    def fill(self, label, value, hide=True):
        """Types into a field, on the phone's own keyboard layout, and reads it back."""
        for attempt in range(3):
            node = self.field(label)
            self.ui.click(*node.middle)
            if not self.until(self.keyboard, 5):
                print(f'    (no keyboard for "{label}")', flush=True)
            self.key('KEYCODE_MOVE_END')
            left = len(node.text) if node.text != label or attempt else 0
            if left:
                self.sh('input keyevent ' + ' '.join(['67'] * (left + 2)))
            self.sh("input text '" + value.replace(' ', '%s').replace("'", "'\\''") + "'")
            time.sleep(0.3)
            now = self.field(label).text
            # A password shows as dots, except for the letter typed last.
            if len(now) == len(value) and all(a == b or a in '•●*' for a, b in zip(now, value)):
                break
            print(f'    (typed "{value}" into "{label}", it shows "{now}")', flush=True)
        else:
            raise Missing(f'the field "{label}" shows "{now}" instead of "{value}"')
        if self.under_keyboard(label):  # or only under a tip above the keys, which goes away with them and does not come back
            self.hide_keyboard()
            self.ui.click(*self.field(label).middle)
            self.until(self.keyboard, 5)
            time.sleep(1)
            if self.under_keyboard(label):
                raise Missing(f'the keyboard covers the field "{label}"')
        if hide:
            self.hide_keyboard()

    def under_keyboard(self, label):
        keys = [n.box[1] for n in self.nodes(None) if 'inputmethod' in n.package and n.size[0] > self.width * 0.9]
        return bool(keys) and self.field(label).middle[1] > min(keys)

    def answer(self, *answers, timeout=8, packages=('permissioncontroller', 'packageinstaller')):
        """Answers a question of Android itself, if it asks one."""
        words = [a.lower().replace('’', "'") for a in answers]

        def asked():
            for n in self.nodes(None):
                if any(p in n.package for p in packages) and n.text.lower().replace('’', "'") in words:
                    return n

        button = self.still(asked, timeout)
        if button:
            self.shot('android-asks')
            self.ui.click(*button.middle)
            self.until(lambda: not asked(), 5)
            time.sleep(0.6)
        return button.text if button else None

    def may(self, permission):
        """Whether Android has written down that the app may do this."""
        return f'android.permission.{permission}: granted=true' in self.sh(f'dumpsys package {APP}')

    def at_home(self):
        """Whether one of the app's main screens shows, with the bar of tabs."""
        return any(re.fullmatch(r'(Requests|Rooms|Meetings|Files|Location|Items|Rent|Accounts)(, \d+ new)?', n.desc)
                   and n.middle[1] > self.height * 0.85 for n in self.nodes())

    def recover(self):
        """Back to one of the main screens, after something went wrong."""
        for _ in range(5):
            if self.front().startswith(APP + '/'):
                self.unlock(8)
            else:
                self.launch()
                time.sleep(2)
            if self.at_home() or self.sees('Sign in with the account you were given.'):
                return
            self.key(4)
            time.sleep(1.2)

    # --- The app

    def launch(self, unlock=True):
        """Opens the app through its entry on the home screen."""
        try:
            out = self.sh(f'am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n {self.entry()}', 40, again=False)
        except subprocess.TimeoutExpired:  # Android 8 waits for ever where the app only comes to the front
            out = ''
        if unlock:
            self.unlock()
        return dict(re.findall(r'(\w+): (\S+)', out))

    def question(self):
        """Android's question who it is, for the app: 'open', or 'gone' when the app shows without it. None on the way."""
        nodes = self.nodes(None)
        if any(n.text == self.lock['question'] for n in nodes):
            return 'open'
        return 'gone' if any(APP in n.package and re.search(r'\w', n.text) for n in nodes) else None

    def asks(self):
        return self.question() == 'open'

    def confirm(self):
        """Answers the question with the PIN."""
        for _ in range(4):
            if self.asks():
                self.type_pin()
            if self.until(lambda: self.question() == 'gone', 8):
                return
        raise Missing('the question stays on the screen after the PIN')

    def unlock(self, timeout=60):
        """Types the PIN if the app wants it: at every start, and after more than a minute away. Not if nobody is signed in."""
        looks = 0

        def settled():
            nonlocal looks
            words = [n.text for n in self.nodes() if re.search(r'\w', n.text)]
            open_now = words and self.lock['title'] not in words
            looks = looks + 1 if open_now else 0
            return 'asks' if self.asks() else 'open' if looks > 1 else None

        if self.until(settled, timeout) == 'asks':
            self.confirm()

    def entry(self):
        """The app's entry on the home screen: com.pizzicato.app/.icon.main until another icon is chosen."""
        found = self.sh(f'cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER {APP}')
        entries = [line for line in found.splitlines() if line.startswith(APP + '/')]
        if not entries:
            raise Missing(f'the app has no entry on the home screen: {found}')
        return entries[-1]

    def entries(self):
        """All entries that are switched on. There must always be exactly one."""
        found = self.sh('cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER')
        return [line.strip() for line in found.splitlines() if line.strip().startswith(APP + '/')]

    def running(self):
        return self.sh(f'pidof {APP}')

    def end(self):
        """Ends the app in the background, as Android does when it needs the memory."""
        def ended():
            if self.running():
                self.sh(f'su 0 kill -9 {self.running()}')
                time.sleep(1.5)
            return not self.running()
        if not self.until(ended, 20):
            raise Missing('the app keeps running in the background')

    def fill_while_clearing(self, label, after):
        """Types a long text, and in the middle of it has Android clear away what the app no longer uses, as it does now and then."""
        text = 'abcdefghijklmnopqrstuvwxyz0123456789' * 3
        app = self.running()
        self.ui.click(*self.field(label).middle)
        self.until(self.keyboard, 5)
        self.sh(f"input text '{text}' & sleep {after}; for i in 1 2 3 4 5 6; do su 0 kill -10 {app}; sleep 0.15; done; wait")
        time.sleep(1)
        if self.running() != app:
            raise Missing('the app: it has crashed')
        if len(self.field(label).text) != len(text):
            raise Missing(f'some of the text: the field "{label}" shows "{self.field(label).text}"')
        self.hide_keyboard()

    def alarms(self):
        """When the app has asked Android to wake it, in seconds since 1970."""
        lines = [line for line in self.sh('dumpsys alarm').splitlines() if re.search(rf'RTC_WAKEUP #\d+: Alarm\{{.*{re.escape(APP)}\}}', line)]
        return sorted(int(re.search(r'(?:origW|w)hen (\d{13})', line).group(1)) // 1000 for line in lines)

    def clock(self):
        """What time it is on the phone, in seconds since 1970."""
        return int(self.sh('date +%s'))

    def move_clock(self, minutes):
        """As if so much time had passed. The phone does not set its clock by itself any more."""
        self.sh('settings put global auto_time 0')
        to = time.gmtime(self.clock() + minutes * 60)
        self.sh(time.strftime('su 0 date -u %m%d%H%M%Y.%S', to))
        time.sleep(1)

    def version(self):
        return re.search(r'versionName=(\S+)', self.sh(f'dumpsys package {APP}')).group(1)

    def cards(self):
        """How often the app is among the recent apps."""
        return int(self.sh(f"dumpsys activity recents | grep -c 'Recent #.*{APP}'") or 0)

    def swipe_away(self):
        """Throws the app out of the list of recent apps, as people do."""
        self.home()
        self.key(187)
        time.sleep(2.5)
        self.shot('recent-apps')
        x, y = self.width // 2, int(self.height * 0.55)
        for turn in range(6):  # a swipe may only close a tip that Android shows
            # Before Android 9 the cards lie on top of each other and leave to the side, later upwards.
            # It has to be one quick flick; after a slower swipe the card falls back. How quick depends
            # on the emulator's graphics. A slow computer may never be quick enough, but older cards
            # have a button too.
            button = turn > 2 and next((n for n in self.nodes(None) if n.desc.startswith('Dismiss Pizzicato')), None)
            if button:
                self.ui.click(*button.middle)
            else:
                to = f'{self.width - 5} {y}' if self.api < 28 else f'{x} 10'
                self.sh(f'input swipe {x // 2 if self.api < 28 else x} {y} {to} {200 if turn % 2 else 100}')
            time.sleep(2)
            if not self.cards():
                break
        self.shot('swiped-away')
        cards = self.cards()
        self.home()
        if not self.until(lambda: not self.running(), 30):
            raise Missing(f'the app is still running after it was swiped away (cards left: {cards})')

    def sign_in(self, username):
        self.see('Sign in with the account you were given.', 45)
        if not self.until(lambda: not self.too_low(), 5):  # Android may still be moving it to its place
            raise AssertionError(f'the app stands {self.too_low()} pixels too low after its start')
        self.fill('Username', username)
        self.fill('Password', f'{username}-password-1')
        self.tap('Sign In', last=True)

    def sign_out(self):
        self.tap('Settings')
        self.tap('Sign Out')
        self.see('Sign Out?')
        self.tap('Sign Out', last=True)
        self.see('Sign in with the account you were given.', 20)

    # --- What is kept of a run

    def too_low(self):
        """How far the app's page is from the top of the screen, where it belongs. Android itself may not know."""
        picture = self.ui.screenshot().convert('RGB')
        x = picture.width // 3
        page = picture.getpixel((x, picture.height // 5))
        return next(y for y in range(picture.height)
                    if sum(abs(a - b) for a, b in zip(picture.getpixel((x, y)), page)) < 40)

    def shot(self, label):
        """A picture of the screen, and everything Android says is on it."""
        self.shots += 1
        name = f'{self.shots:02d}-{label}'
        try:
            self.ui.screenshot().convert('RGB').save(f'{OUT}/{name}.jpg', quality=82)
            with open(f'{OUT}/screens/{name}.xml', 'w') as file:
                file.write(self.ui.dump_hierarchy())
        except Exception as problem:
            print(f'    (no picture of {label}: {problem})', flush=True)
        return name

    def open_notifications(self, title):
        """Opens the notification shade and finds a notification in it."""
        if self.api >= 36 and len(self.notifications()) > 1:
            time.sleep(4)  # Android 16 puts them into a bundle after 3 seconds
        for attempt in range(3):
            self.ui.open_notification()
            try:
                # On Android 7 the shade shows it as a part of the app, later as a part of the shade.
                node = self.find(lambda n: n.text == title, f'the notification "{title}"', 8, package=None, scroll=False)
                time.sleep(1)
                if self.open_bundle(title):
                    node = self.find(lambda n: n.text == title, f'the notification "{title}"', 8, package=None, scroll=False)
                return node
            except Missing:  # Android 7 may still describe a shade that is half open
                if attempt == 2:
                    raise
                self.sh('cmd statusbar collapse')
                time.sleep(1.5)

    def open_bundle(self, title):
        """Shows the notifications in a bundle one by one. A tap on the closed bundle only opens the app."""
        nodes = self.nodes(None)
        for bundle in (n for n in nodes if n.id.endswith(':id/notification_children_container')):
            inside = [n for n in nodes if bundle.order < n.order <= bundle.end]
            button = next((n for n in inside if n.id.endswith(':id/expand_button')), None)  # the first is the bundle's own
            if button and button.desc == 'Expand' and any(n.text == title for n in inside):
                self.ui.click(*button.middle)
                time.sleep(1.5)
                return True
        return False

    def notifications(self):
        """What the app has put into the notification shade."""
        found = []
        for record in re.split(r'(?=NotificationRecord\()', self.sh('dumpsys notification --noredact')):
            if not record.startswith('NotificationRecord(') or f'pkg={APP}' not in record.split('\n', 1)[0]:
                continue
            title = re.search(r'android\.title=(?:String|SpannableString) \((.*)\)', record)
            text = re.search(r'android\.text=(?:String|SpannableString) \((.*)\)', record)
            color = re.search(r'color=(0x[0-9a-f]+)', record)
            came = re.search(r'mCreationTimeMs=(\d+)', record)
            if title:
                found.append({'title': title.group(1), 'text': text.group(1) if text else '', 'color': color.group(1) if color else '',
                              'at': int(came.group(1)) // 1000 if came else None})  # in seconds since 1970
        return found
