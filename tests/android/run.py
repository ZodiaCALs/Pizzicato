"""Goes through the app on a real Android system, with a real server.

  python3 tests/android/run.py <part> [<part> ...]

Needs a phone or emulator with the app installed, the local server (npm run db:start) with an
empty database, and the packages in requirements.txt. .github/workflows/android-test.yml sets all
of that up on GitHub. Pictures and logs go to $OUT."""
import hashlib
import itertools
import json
import os
import random
import re
import subprocess
import sys
import tempfile
import time
import traceback
import urllib.request
from contextlib import contextmanager
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from phone import APP, ENGLISH, OUT, Missing, Phone, named
from releases import Releases

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
results = []
failed = []


class Stop(Exception):
    """The rest of this part makes no sense any more."""


@contextmanager
def step(p, name, needed=False):
    """One thing to do. When it fails, the next one is tried all the same, unless this one is needed for it."""
    print(f'\n== {name}', flush=True)
    try:
        yield
    except Exception as problem:
        traceback.print_exc()
        failed.append(name)
        picture = p.shot('FAILED')
        results.append(f'- **FAILED: {name}** (picture {picture}): {type(problem).__name__}: {str(problem)[:1200]}')
        if 'On the screen:' not in str(problem):
            note(f'On the screen: {p.words()[:900]}')
        if needed:
            raise Stop(name) from problem
        p.recover()


def note(text):
    """Something worth knowing in the summary."""
    print(f'   {text}', flush=True)
    results.append(f'- {text}')


def check(value, what):
    if not value:
        raise AssertionError(what)
    print(f'   ok: {what}', flush=True)


def others(what, *details):
    """Lets another person do something, through the server."""
    done = subprocess.run(['node', '--experimental-strip-types', '--no-warnings', f'{HERE}/others.ts', what, *details],
                          capture_output=True, text=True, timeout=120, cwd=ROOT)
    if done.returncode:
        raise RuntimeError(f'others {what}: {done.stderr[-1500:]}')
    return json.loads(done.stdout.strip().splitlines()[-1])


def falls_silent(seconds):
    """The server takes requests but does not answer, for some time."""
    server = 'supabase_kong_pizzicato'
    subprocess.run(['docker', 'pause', server], check=True, capture_output=True, timeout=60)
    subprocess.Popen(['sh', '-c', f'sleep {seconds}; docker unpause {server}'], stdout=subprocess.DEVNULL)


# --- The parts. Each works on its own, on a fresh app.


def lock(p):
    """The question who it is, at every start. The phone has no screen lock at first."""
    others('member', 'ida', 'Ida')
    with step(p, 'a password opens the app, also on a phone without a screen lock', needed=True):
        p.launch()
        p.sign_in('ida')
        p.answer('Allow')
        p.see('Rooms', 30)
        check(p.at_home(), 'the app is open')

    with step(p, 'at the next start, the app wants a screen lock, and leads to where one is set up', needed=True):
        p.home()
        p.end()
        p.launch(unlock=False)
        p.see(p.lock['noScreenLock'], 60)
        p.shot('no-screen-lock')
        p.tap('Open Settings')
        check(p.until(lambda: p.front().startswith('com.android.settings/'), 15), f'it leads to the settings: {p.front()}')
        p.choose_pin()
        p.shot('after-the-settings')

    with step(p, 'she comes back with a PIN, and Android asks for it without a tap'):
        if not p.until(lambda: p.asks() or p.in_front(timeout=0), 3):
            p.launch(unlock=False)
        check(p.until(p.asks, 20), 'Android asks')
        p.shot('question')
        p.confirm()
        check(p.until(p.at_home, 20), 'the PIN opens the app')

    with step(p, 'she does not answer: the app stays locked, and does not ask again by itself'):
        p.home()
        p.end()
        p.launch(unlock=False)
        check(p.until(p.asks, 60), 'Android asks at the start')
        no_answer(p)
        p.see(p.lock['title'])
        check(not p.until(p.asks, 6), 'there is no other question')
        check(not p.at_home(), 'nothing else can be reached')
        p.shot('locked')
        p.tap('Unlock')
        check(p.until(p.asks, 10), 'the button asks again')
        p.type_pin('9999')
        time.sleep(1.5)
        p.shot('wrong-pin')
        check(not p.at_home(), 'a wrong PIN opens nothing')
        p.confirm()
        check(p.until(p.at_home, 20), 'the right one does')

    with step(p, 'away for a moment, the app stays open; for more than a minute, it is locked again'):
        p.tab('Rooms')
        p.home()
        time.sleep(15)
        p.launch(unlock=False)
        time.sleep(2)
        check(p.at_home() and not p.asks(), 'nobody asks after 15 seconds')
        p.home()
        time.sleep(65)
        p.launch(unlock=False)
        check(p.until(p.asks, 20), 'Android asks after 65 seconds')
        no_answer(p)
        p.see(p.lock['title'])
        p.key(4)
        check(p.until(lambda: not p.front().startswith(APP + '/'), 10), 'Back leaves the app')
        time.sleep(4)
        p.launch(unlock=False)
        check(p.until(p.asks, 20), 'and Android asks when she comes back')
        p.confirm()
        check(p.until(p.at_home, 20), 'the app is where she left it')

    with step(p, 'she leaves while Android asks, and comes back'):
        p.home()
        p.end()
        p.launch(unlock=False)
        check(p.until(p.asks, 60), 'Android asks')
        p.home()
        time.sleep(5)
        p.launch(unlock=False)
        if p.api < 30:  # Android has a page of its own for the question there, and leaving it counts as an answer
            p.tap('Unlock')
        check(p.until(p.asks, 20), 'it asks again')
        p.confirm()
        check(p.until(p.at_home, 20), 'the PIN opens the app')

    with step(p, 'Android builds the window of the app anew while it asks'):
        p.home()
        p.end()
        p.launch(unlock=False)
        check(p.until(p.asks, 60), 'Android asks')
        p.sh('settings put system font_scale 1.15')
        time.sleep(3)
        p.confirm()
        check(p.until(p.at_home, 20), 'the PIN opens the app')
        time.sleep(4)
        check(p.at_home() and not p.asks(), 'nobody asks twice')
        p.sh('settings put system font_scale 1.0')
        check(p.until(p.asks, 20), 'a new window later on is a new start, and Android asks')
        p.confirm()
        check(p.until(p.at_home, 20), 'the PIN opens it, too')

    with step(p, 'a fingerprint opens the app'):
        try:
            p.add_fingerprint()
        except Missing as problem:
            note(f'No fingerprint could be set up: {str(problem)[:600]}')
        else:
            p.home()
            p.end()
            p.launch(unlock=False)
            check(p.until(p.asks, 60), 'Android asks')
            p.shot('fingerprint')
            p.touch(finger=7)
            time.sleep(1)
            check(not p.at_home(), 'the finger of somebody else does nothing')
            p.touch()
            check(p.until(p.at_home, 20), 'her finger opens the app')

    with step(p, 'the owner turns the lock off for her account, and on again'):
        others('needsLock', 'ida', 'no')
        time.sleep(5)
        p.home()
        p.end()
        p.launch(unlock=False)
        p.until(p.asks, 10)  # this start may still have the old answer
        if p.asks():
            p.confirm()
        p.see('Rooms', 30)
        time.sleep(3)
        p.home()
        p.end()
        p.launch(unlock=False)
        check(p.until(p.at_home, 45) and not p.until(p.asks, 5), 'nobody asks at the next start')
        p.tap('Settings')
        p.see('Fingerprint, Face or PIN')
        p.shot('without-the-lock')
        p.key(4)
        others('needsLock', 'ida', 'yes')
        check(p.until(p.asks, 90), 'it is on again: Android asks at once')
        p.confirm()
        check(p.until(p.at_home, 20), 'the PIN opens the app')

    with step(p, 'she signs out while the app is locked'):
        p.home()
        p.end()
        p.launch(unlock=False)
        check(p.until(p.asks, 60), 'Android asks')
        no_answer(p)
        p.tap('Sign Out')
        p.see('Sign in with the account you were given.', 20)
        p.shot('signed-out')


def no_answer(p):
    """Closes Android's question. The first Back may only close the keyboard."""
    for _ in range(4):
        p.key(4)
        if p.until(lambda: p.question() == 'gone', 5):
            return
    raise Missing('the question does not go away')


def languages(p):
    """The app in other languages than English."""
    others('member', 'kim', 'Kim')
    others('room', 'Studio K')
    others('asks', 'kim', 'Studio K', 'Recording')
    with step(p, 'Kim tries languages before she signs in; the app starts again, and Android clears away its old fields while she types'):
        p.time_zone('Asia/Tokyo')
        p.launch()
        p.see('Sign in with the account you were given.', 60)
        now = speaks(p, 'en')
        for language, name, after in (('es', 'Español', 0.5), ('ko', '한국어', 0.8), ('ru', 'Русский', 1.1), ('en', '', 1.4)):
            p.tap(now['language']['title'])
            p.tap(name or now['language']['likePhone'])
            now = speaks(p, language)
            p.see(now['signIn']['intro'], 45)
            p.fill(now['signIn']['username'], 'kim')
            p.shot(f'sign-in-{language}')
            p.fill_while_clearing(now['signIn']['password'], after)

    with step(p, 'Kim chooses Japanese; the app starts again in it, and does not ask who it is', needed=True):
        p.launch()
        p.sign_in('kim')
        p.answer('Allow')
        p.see('Studio K', 30)
        p.tap('Settings')
        p.tap('Language')
        p.see('Same as This Phone')
        p.shot('language')
        p.tap('日本語')
        ja = speaks(p, 'ja')
        p.find(named(ja['tabs']['rooms']), 'the tab with the rooms', 45)
        check(not p.asks(), 'nobody asks')
        p.shot('japanese')

    with step(p, "times, places and the rest are Japanese too, in Android's own words"):
        p.see(ja['status']['waiting'])
        p.tap(ja['settings']['title'])
        p.see('東京')
        p.shot('japanese-settings')
        p.key(4)

    with step(p, 'the app is closed, and the answer to her request comes in Japanese'):
        p.home()
        p.end()
        others('approves', 'kim', 'Come in by the side door.')
        news = background_check(p, ja['news']['roomApproved'], seconds=40)
        check(news, 'the notification has a Japanese title')
        note(f'Notification: "{news[0]["title"]}" / "{news[0]["text"]}"')
        check('月' in news[0]['text'] and 'Come in by the side door.' in news[0]['text'], 'and a Japanese date, with the words of the owner as they are')

    with step(p, 'the next start is Japanese, and so is the question'):
        p.end()
        p.launch(unlock=False)
        check(p.until(p.asks, 60), 'Android asks in Japanese')
        p.shot('japanese-question')
        p.confirm()
        p.find(named(ja['tabs']['rooms']), 'the tab with the rooms', 30)

    if p.api >= 33:
        with step(p, "Android's settings know the language, and can change it"):
            told = p.sh(f'cmd locale get-app-locales {APP}')
            check('ja' in told, f'Android knows: {told}')
            p.home()
            p.sh(f'cmd locale set-app-locales {APP} --locales ru')
            ru = speaks(p, 'ru')
            p.launch()
            p.find(named(ru['tabs']['rooms']), 'the tab with the rooms', 45)
            p.shot('russian')
            p.home()
            p.sh(f'cmd locale set-app-locales {APP} --locales ja')
            speaks(p, 'ja')
            p.launch()
            p.find(named(ja['tabs']['rooms']), 'the tab with the rooms', 45)

    with step(p, 'she goes through the other languages, and back to the one of the phone'):
        now = ja
        for language, name in (('zh', '简体中文'), ('ko', '한국어'), ('es', 'Español'), ('ru', 'Русский')):
            p.tap(now['settings']['title'])
            p.tap(now['language']['title'])
            p.tap(name)
            now = speaks(p, language)
            p.find(named(now['tabs']['rooms']), 'the tab with the rooms', 45)
            p.shot(f'home-{language}')
        p.tap(now['settings']['title'])
        p.tap(now['language']['title'])
        p.tap(now['language']['likePhone'])
        speaks(p, 'en')
        p.see('Studio K', 45)
        check(p.at_home(), 'the app is in English again, as the phone')


def speaks(p, language):
    """What the app says in this language. From now on, it is expected to ask who it is in it."""
    texts = others('texts', language)
    p.lock = texts['lock']
    return texts


def first_day(p):
    with step(p, 'the app opens from the home screen', needed=True):
        times = p.launch()
        p.see('Sign in with the account you were given.', 60)
        p.shot('sign-in')
        note(f'First start: {times.get("TotalTime", "?")} ms until Android showed the first picture')

    with step(p, 'the owner signs in, and Android asks about notifications', needed=True):
        p.sign_in('owner')
        asked = p.answer('Allow', timeout=20 if p.api >= 33 else 3)
        check(bool(asked) == (p.api >= 33), 'Android asks from version 13 on')
        check(not asked or p.may('POST_NOTIFICATIONS'), 'it has understood the answer')
        p.see('Nothing to Decide', 30)
        p.shot('owner-requests')
        contrast = buttons_contrast(p)
        check(contrast is None or contrast > 60, f"Android's own buttons can be seen ({contrast})")

    with step(p, 'the owner creates an account', needed=True):
        p.tab('Accounts')
        p.tap('New account')
        p.fill('Username', 'alice')
        p.fill('Password', 'alice-password-1')
        p.fill('Name shown in the app', 'Alice')
        p.shot('new-account')
        p.tap('Create account')
        p.see('alice-password-1', 40)
        p.shot('account-created')
        p.tap('Done')
        p.see('@alice')
        p.back()
        p.see('Alice')
        p.shot('accounts')

    with step(p, 'the owner adds a room', needed=True):
        p.tab('Rooms')
        p.tap('Add room')
        p.fill('Name', 'Studio A')
        p.fill('Capacity, people (optional)', '6')
        p.tap('Save')
        p.see('Studio A')
        p.shot('owner-rooms')

    with step(p, 'a fast double tap opens Settings once'):
        p.tap_twice('Settings')
        p.see('Time Zone')
        p.key(4)
        time.sleep(1.5)
        check(p.sees('Studio A') and not p.sees('Time Zone'), 'one Back leads home again')

    with step(p, 'the owner signs out, Alice signs in', needed=True):
        p.sign_out()
        others('room', 'The Attic')
        p.sign_in('alice')
        p.see('Rooms', 30)
        p.shot('member-home')

    with step(p, 'Alice asks to enter the room', needed=True):
        p.tab('Rooms')
        p.tap('Request to Enter')
        p.see('Number of visitors')
        minute_wheel(p, 'Starts')
        p.fill('What is the visit for?', 'Band rehearsal')
        p.tap('2 h')
        p.see('Duration: 2 h')  # the first tap counts, although the field still has the focus
        p.fill('Names of visitors (optional)', 'Bea, Cal')
        p.tap('Add Item')
        p.fill('Item', 'Amplifier')
        p.shot('room-request')
        p.tap('Send request')
        p.see('Waiting', 30)
        p.shot('request-sent')

    with step(p, 'she leaves the app, Android ends it, and the owner approves'):
        p.home()
        p.end()
        others('approves', 'alice', 'The key is in the box by the door.')
        news = background_check(p, 'Room request approved')
        check(news, 'a notification arrives while the app is closed')
        note(f'Notification: "{news[0]["title"]}" / "{news[0]["text"]}", color {news[0]["color"]}')
        check(news[0]['color'].lower() == '0xff8a6a1f', 'the notification is dark gold')
        check(len(p.notifications()) == 1, 'there is one notification, not several')

    with step(p, 'she taps the notification, and the closed app opens with the answer'):
        time.sleep(3)
        p.end()  # what was started for the check
        node = p.open_notifications('Room request approved')
        p.shot('notification')
        p.ui.click(*node.middle)
        p.unlock()
        p.see('The key is in the box by the door.', 45)
        p.shot('approved')
        p.key(4)
        time.sleep(1)
        check(p.in_front() and p.at_home(), 'Back leads to her home screen, not out of the app')

    with step(p, 'she asks for the other room and leaves the app on that page, where the answer is to be'):
        p.tab('Rooms')
        p.to_end()
        p.tap('Request to Enter', last=True)
        p.fill('What is the visit for?', 'One more song')
        p.tap('Send request')
        p.see('Waiting', 30)
        p.home()
        time.sleep(2)
        others('declines', 'alice', 'The attic is being painted.')
        check(p.until(lambda: any(n['title'] == 'Room request declined' for n in p.notifications()), 90), 'a notification arrives')
        p.ui.click(*p.open_notifications('Room request declined').middle)
        p.unlock()
        p.see('The attic is being painted.', 30)
        p.shot('declined-notification')
        p.key(4)
        time.sleep(1)
        check(p.in_front() and p.at_home(), 'the page is there once: Back leads to her home screen')


def minute_wheel(p, row):
    """By a tap on a number, then by turning it."""
    def chip():
        button = p.find(named(f'{row} time'), f'the {row} time')
        return next(n.text for n in p.nodes() if re.fullmatch(r'\d\d:\d\d', n.text) and button.holds(*n.middle))

    p.tap(f'{row} time')
    wheel = p.find(named(f'{row} minute'), f'the {row} minute wheel')
    number = p.until(lambda: next((n for n in p.nodes() if n.text == '02' and wheel.holds(*n.middle)), None), 5)
    check(number, 'the wheel shows its numbers')
    p.ui.click(*number.middle)
    check(p.until(lambda: chip().endswith(':02'), 6), 'a tap on 02 sets the minute')
    time.sleep(0.8)
    x, y = wheel.middle
    p.ui.swipe(x, y + int(20 * p.dp), x, y - int(70 * p.dp), duration=0.6)
    time.sleep(1.5)
    now = chip()
    check(int(now[-2:]) > 2, f'turning the wheel changes it further ({now})')
    label = p.find(named(f'{row} minute'), 'the wheel').desc
    check(label.endswith(now[-2:]) or label == f'{row} minute', f'the wheel and the time agree ({label})')
    p.shot('time-wheel')
    p.tap(f'{row} time')


def planned(p):
    """The checks that Android has on its list: whose, their numbers, and what Android writes about them."""
    lines, found = p.sh('dumpsys jobscheduler').splitlines(), []
    for i, line in enumerate(lines):
        head = re.match(rf'( *)JOB (\S*)/(-?\d+): .*{re.escape(APP)}', line)
        if head:
            about = itertools.takewhile(lambda l: l.startswith(head.group(1) + ' '), lines[i + 1:])
            found.append((head.group(2), head.group(3), '\n'.join(about)))
    return found


def background_check(p, title, seconds=25, silent=0):
    """Starts the check that Android would start by itself after 15 minutes or so, and waits for its news.
    The server may be silent at first, for some seconds."""
    checks = {number for _, number, _ in planned(p)}
    check(len(checks) == 1, f'Android has the check on its list, once ({checks})')
    if silent:
        falls_silent(silent)
    print('   ' + p.sh(f'cmd jobscheduler run -f {APP} {checks.pop()}'), flush=True)
    return p.until(lambda: [n for n in p.notifications() if n['title'] == title], seconds)


def files_and_photos(p):
    others('member', 'bea', 'Bea')
    # The list of files of Android 7 has no pages that came from a computer, but it has photos.
    name = 'setlist.html' if p.api >= 26 else 'cello.jpg'
    path = f'{OUT}/{name}'
    with step(p, 'the owner picks a file on the phone and uploads it'):
        # Large enough to be sent in two parts, with few words to see: Android cannot tell what a long text on the screen says.
        unseen = ''.join(random.Random(7).choices('abcdefghijklmnopqrstuvwxyz', k=600_000))
        with open(f'{OUT}/setlist.html', 'w') as file:
            file.write(f'<!doctype html><title>Setlist</title><h1>Opening song: Pizzicato Polka</h1><!-- {unseen} -->')
        p.adb('push', f'{OUT}/setlist.html', '/sdcard/Download/setlist.html')
        picture(p)
        p.launch()
        p.sign_in('owner')
        p.answer('Allow')
        p.tab('Files')
        p.tap('Add')
        p.tap('Upload a file (up to 25 MB)')
        p.shot('file-picker')
        pick_file(p, name)
        p.unlock()
        p.see(name, 90)
        p.shot('owner-files')
        stored = others('stored', path)
        check(stored['same'], f'the server has the same {stored["bytes"]} bytes, as {stored["type"]}')

    with step(p, 'the owner shares it with Bea'):
        p.tap(f'More for {name}')
        p.tap('Share with members')
        p.tap('Bea')
        p.shot('share')
        p.tap('Share', last=True)
        p.see('Stop sharing with Bea', 20)
        p.back()

    with step(p, 'the owner adds an item with a photo from the phone'):
        p.tab('Items')
        p.tap('Add item')
        p.tap('Add Photo')
        pick_photo(p)
        p.unlock()
        p.see('Change Photo', 45)
        p.fill('Name', 'Cello')
        p.fill('Category (optional)', 'Instruments')
        p.fill('How many you have', '2')
        p.fill('Rules members must agree to (optional)', 'Return it in its case.')
        p.shot('item-edit')
        p.tap('Save')
        p.see('Cello', 30)
        p.shot('owner-items')
        item = others('photo', 'Cello')
        check(item['quantity'] == 2 and item['photo'].get('data_base64', 0) > 5000 and item['photo'].get('thumb_base64', 0) > 500,
              f'the item is saved with a photo and its small version: {item}')

    with step(p, 'Bea opens the file'):
        p.sign_out()
        p.sign_in('bea')
        p.see('Rooms', 30)
        p.tab('Files')
        p.tap(name, timeout=30)
        left = p.until(lambda: not p.front().startswith(APP + '/'), 30)
        time.sleep(2)
        p.shot('file-opened')
        check(left, f'another app opens: {p.front()}')
        if p.sees('Open with', None):
            p.tap('HTML Viewer' if p.api >= 26 else 'Gallery', package=None, scroll=False)
            p.tap(re.compile('^just once$', re.IGNORECASE), package=None, scroll=False)
        shown = p.until(lambda: file_shows(p), 30)
        p.shot('file-read')
        check(shown, f'and can read the file: {p.front()}')
        for _ in range(3):
            if p.front().startswith(APP + '/'):
                break
            p.key(4)
            time.sleep(1.5)
        check(p.in_front(), 'Back leads to Pizzicato again')
        p.unlock()
        loaded = others('downloads', 'bea')
        check(len(loaded) == 1 and loaded[0]['file_name'] == name and loaded[0]['device_name'] and loaded[0]['finished_at'],
              f'the server knows of it: {loaded}')

    with step(p, 'Bea sends a file on that no app of the phone can open'):
        score = f'{OUT}/sonata.sib'
        with open(score, 'wb') as file:
            file.write(bytes(range(256)) * 40)
        others('shares', score, 'application/x-sibelius-score', 'bea')
        p.tab('Files')
        p.tap('sonata.sib', timeout=60)
        p.see('No App Can Open This File', 30)
        p.shot('no-app-for-file')
        p.tap('Send to…')
        left = p.until(lambda: not p.front().startswith(APP + '/'), 20)
        time.sleep(2)
        p.shot('send-to')
        check(left, f'Android asks where to: {p.front()}')
        p.key(4)
        check(p.in_front(), 'Back leads to Pizzicato again')
        p.unlock()

    with step(p, 'Bea applies to borrow the cello'):
        p.tab('Rent')
        p.shot('rent')
        p.tap('Cello')
        p.see('Return it in its case.')
        p.fill('What do you need it for?', 'Concert on Friday')
        p.tap('I agree to the rules above')
        p.shot('rent-form')
        p.tap('Send Application')
        p.see('Waiting', 30)
        p.shot('rent-sent')
        p.back()

    with step(p, 'the owner sees who has downloaded what, and on which phone'):
        p.sign_out()
        p.sign_in('owner')
        p.tab('Files')
        p.tap('Downloads', timeout=30)
        p.see('sonata.sib', 30)
        p.see(f'{loaded[0]["device_name"]}')
        p.see('Signed in on it since')
        p.shot('downloads')
        p.back()

    with step(p, 'a file for Bea alone in a folder that others see, too'):
        p.tap('Add')
        p.tap('New folder')
        p.fill('Folder name', 'Scores')
        p.tap('Create')
        p.tap('Scores', timeout=20)
        p.tap('Add')
        p.tap('Upload a file for chosen people only')
        pick_file(p, name)
        p.unlock()
        p.see('only people you share it with directly can see it', 60)
        p.tap('Bea')
        p.shot('hidden-file')
        p.tap('Share', last=True)
        p.see('Stop sharing with Bea', 20)
        p.back()
        p.see('Hidden', 20)
        p.shot('folder-with-hidden-file')


def file_shows(p):
    """Whether the words of the page are on the screen, or the disc in the middle of the photo."""
    if p.api >= 26:
        return p.sees('Pizzicato Polka', None)
    middle = p.ui.screenshot().convert('RGB').getpixel((p.width // 2, p.height // 2))
    return sum(abs(a - b) for a, b in zip(middle, (0xE0, 0xB4, 0x5A))) < 60


def picture(p):
    """A photo on the phone, as a camera makes them."""
    from PIL import Image, ImageDraw
    photo = Image.linear_gradient('L').resize((2400, 1800))
    photo = Image.merge('RGB', (photo, photo.rotate(180), photo.rotate(90, expand=True).resize((2400, 1800))))
    ImageDraw.Draw(photo).ellipse((700, 400, 1700, 1400), fill='#E0B45A')
    photo.save(f'{OUT}/cello.jpg', quality=92)
    p.sh('mkdir -p /sdcard/Pictures')
    p.adb('push', f'{OUT}/cello.jpg', '/sdcard/Pictures/cello.jpg')
    p.sh('am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/cello.jpg')
    p.sh('content call --method scan_volume --uri content://media --arg external_primary')
    time.sleep(2)
    if p.api < 30:
        # Android keeps the list of places for files, and does not notice when a phone gets its first photo.
        media = 'com.android.providers.media'
        p.sh(f'su 0 am broadcast -a android.intent.action.PACKAGE_CHANGED -d package:{media} --ei android.intent.extra.user_handle 0'
             f' --esa android.intent.extra.changed_component_name_list {media} --ez android.intent.extra.DONT_KILL_APP true')
        for package in ('com.android.documentsui', 'com.google.android.documentsui'):
            p.sh(f'am force-stop {package}')


def pick_file(p, name):
    """Android's own list of files."""
    def there():  # in some lists only the description has the name, and so does the button for a preview
        found = [n for n in p.nodes(None) if 'documentsui' in n.package and name in f'{n.text} {n.desc}'
                 and not n.desc.startswith('Preview')]
        return next((n for n in found if n.text == name), found[0] if found else None)
    file = p.still(there, 12)
    if not file:
        photo = name.endswith('.jpg')
        p.tap('Show roots', package='documentsui', scroll=False)
        time.sleep(1)
        p.shot('file-places')
        p.tap('Images' if photo else 'Downloads', package='documentsui', scroll=False, last=True)
        if photo and not p.until(there, 3):
            p.tap('Pictures', package='documentsui', scroll=False)
        file = p.still(there, 12)
    if not file:
        p.shot('no-file')
        raise Missing(f'{name} is not in the list of files')
    for _ in range(3):
        p.ui.click(*file.middle)
        time.sleep(1.5)
        for n in p.nodes(None):  # newer versions only mark it, and want to hear that this is all
            if 'documentsui' in n.package and re.fullmatch(r'(?i)select|open', n.text or n.desc) and n.flags['enabled']:
                p.ui.click(*n.middle)
                break
        if p.until(lambda: 'documentsui' not in p.front(), 6):
            return
        p.shot('files-still-open')
        file = p.still(there, 5) or file
    raise Missing(f'the list of files stays open after a tap on {name}')


def pick_photo(p):
    """Android's own photo picker, and then the app's window for cutting the photo."""
    def photo():
        return next((n for n in p.nodes(None) if APP not in n.package and 'systemui' not in n.package
                     and re.match(r'(Photo|Image|Media item|cello)', n.desc) and n.size[0] > 60 * p.dp), None)

    def files():  # older versions have no photo picker, only their list of files
        return any('documentsui' in n.package for n in p.nodes(None))
    p.until(lambda: files() or photo(), 20)
    if files():
        p.shot('photo-picker')
        pick_file(p, 'cello.jpg')
    else:
        found = p.still(photo, 20)
        p.shot('photo-picker')
        if not found:
            raise Missing('no photo to pick: ' + ' | '.join(str(n) for n in p.nodes(None) if n.desc or n.text)[:1500])
        p.ui.click(*found.middle)
        time.sleep(2)
        for n in p.nodes(None):
            if APP not in n.package and re.fullmatch(r'(Done|Add.*|Select)', n.text or n.desc) and n.flags['enabled']:
                p.ui.click(*n.middle)
                time.sleep(1.5)
                break
    crop = p.until(lambda: next((n for n in p.nodes() if re.fullmatch(r'(?i)crop|done', n.text or n.desc)), None), 15)
    p.shot('photo-crop')
    if crop:
        check(crop.middle[1] > 24 * p.dp, 'the button for cutting is below the status bar')
        p.ui.click(*crop.middle)
    else:
        note('No window for cutting the photo')


def big_file(p):
    """A file of almost the size that the app allows, up and down again."""
    others('member', 'gil', 'Gil')
    folder = tempfile.mkdtemp()  # not with the pictures: it is too large to keep
    path = f'{folder}/programme.pdf'
    content = b'%PDF-1.4\n' + random.Random(24).randbytes(24_000_000)
    with open(path, 'wb') as file:
        file.write(content)
    p.adb('push', path, '/sdcard/Download/programme.pdf')
    cache = f'/data/data/{APP}/cache'

    with step(p, 'the owner uploads a file of 24 MB'):
        p.launch()
        p.sign_in('owner')
        p.answer('Allow')
        p.tab('Files')
        p.tap('Add')
        p.tap('Upload a file (up to 25 MB)')
        pick_file(p, 'programme.pdf')
        started = time.time()
        p.unlock()
        p.see('programme.pdf uploaded', 300)
        note(f'Sending 24 MB took {time.time() - started:.0f} s')
        p.shot('big-file')
        stored = others('stored', path)
        check(stored['same'], f'the server has the same {stored["bytes"]} bytes, as {stored["type"]}')
        left = p.sh(f'su 0 find {cache} -type f -size +1000k')
        check(not left, f'no copy of it stays on the phone {left}')

    with step(p, 'Gil opens it on his phone'):
        p.sign_out()
        others('shares', path, 'application/pdf', 'gil')
        p.sign_in('gil')
        p.see('Rooms', 30)
        p.tab('Files')
        p.tap('programme.pdf', timeout=30)
        started = time.time()
        copy = f"su 0 sh -c 'sha256sum {cache}/shared-files/*/programme.pdf'"
        check(p.until(lambda: p.sh(copy).startswith(hashlib.sha256(content).hexdigest()), 300, every=1), 'his phone has the same file')
        note(f'Getting 24 MB took {time.time() - started:.0f} s')
        time.sleep(3)
        p.shot('big-file-opened')


def accounts(p):
    """The owner's own account, and the password of another one."""
    others('member', 'joy', 'Joy')
    try:
        with step(p, 'the owner takes another username and another password', needed=True):
            p.launch()
            p.sign_in('owner')
            p.answer('Allow')
            p.see('Nothing to Decide', 30)
            p.tap('Settings')
            p.tap('Your Account')
            p.fill('Username', 'the.boss')
            p.shot('own-account')
            p.tap('Save Changes')
            p.see('@the.boss', 30)
            p.tap('Change Password')
            p.fill('Current password', 'owner-password-1')
            p.fill('New password', 'the.boss-password-1')
            p.shot('own-password')
            p.tap('Set')
            p.see('Password changed', 30)
            p.back()
            p.back()

        with step(p, 'they open the account'):
            p.sign_out()
            p.sign_in('the.boss')
            p.see('Nothing to Decide', 30)
            check(not others('canSignIn', 'owner', 'owner-password-1'), 'the old ones do not')

        with step(p, 'the owner chooses a nickname'):
            p.tap('Settings')
            p.tap('Nickname')
            p.fill('Olivia', 'The Boss')
            p.shot('nickname')
            p.tap('Save')
            p.see('Nickname saved', 20)
            p.see('The Boss')
            p.back()

        with step(p, 'the owner chooses a new password for Joy'):
            p.tab('Accounts')
            p.see('Olivia · @the.boss', 30)
            p.see(f'version {p.version()}')
            p.shot('accounts')
            p.tap('Joy')
            p.tap('Set a New Password')
            p.fill('New password', 'joy-password-2')
            p.tap('Set')
            p.see('joy-password-2', 30)
            p.shot('new-password')
            p.tap('Done')
            check(others('canSignIn', 'joy', 'joy-password-2'), 'it opens her account')
            check(not others('canSignIn', 'joy', 'joy-password-1'), 'the old one does not')
    finally:
        others('ownerAsBefore')


def messages(p):
    """What the owner writes covers the app until it is confirmed."""
    others('member', 'noa', 'Noa')
    with step(p, 'a message arrives while the app is closed', needed=True):
        p.launch()
        p.sign_in('noa')
        p.answer('Allow')
        p.see('Rooms', 30)
        check(p.until(lambda: planned(p), 30), 'Android has the check on its list')
        p.home()
        p.end()
        others('writes', 'noa', 'The studio is closed on Friday.')
        news = background_check(p, 'New message', seconds=60)
        check(news and 'closed on Friday' in news[0]['text'], f'the notification says what it is about: {news}')
        p.open_notifications('New message')
        p.shot('message-notification')
        p.home()

    with step(p, 'she opens the app without a connection: the message covers all of it'):
        p.end()
        p.connection(False)
        time.sleep(3)
        p.launch()
        p.see('Message from Olivia', 45)
        time.sleep(20)  # by now, the app knows that nobody answers
        p.see('Message from Olivia', 45)
        p.see('The studio is closed on Friday.')
        p.shot('message')
        check(not p.at_home(), 'nothing else can be reached')
        p.key(4)
        check(p.until(lambda: not p.front().startswith(APP + '/'), 10), 'Back leaves the app')
        p.launch()
        p.see('Message from Olivia', 20)

    with step(p, 'she confirms it: the app is free, now and at the next start'):
        p.tap('I Have Read This')
        check(p.until(p.at_home, 10), 'the app is free')
        p.home()
        p.end()
        p.launch()
        check(p.until(p.at_home, 45) and not p.sees('Message from Olivia'), 'it is still free after a new start')
        check(others('confirmed', 'noa') == 0, 'the server cannot know yet')

    p.connection(True)
    with step(p, 'the connection is back, and the server hears of it'):
        check(p.until(lambda: others('confirmed', 'noa') == 1, 90, every=3), 'the server knows')

    with step(p, 'two more come while she is using the app'):
        p.tab('Rooms')
        others('writes', 'noa', 'Bring your key.')
        p.see('Bring your key.', 90)
        others('writes', 'noa', 'And a warm coat.')
        p.see('1 more message after this one', 90)
        p.shot('two-messages')
        p.tap('I Have Read This')
        p.see('And a warm coat.')
        p.tap('I Have Read This')
        check(p.until(p.at_home, 10), 'both are confirmed')
        check(p.until(lambda: others('confirmed', 'noa') == 3, 60, every=3), 'the server knows')

    with step(p, 'she taps the notification of the next one, which goes away with it'):
        p.home()
        time.sleep(2)
        others('writes', 'noa', 'Come at three.')
        check(p.until(lambda: any(n['title'] == 'New message' for n in p.notifications()), 90), 'the notification arrives')
        p.ui.click(*p.open_notifications('New message').middle)
        p.unlock()
        p.see('Come at three.', 30)
        p.tap('I Have Read This')
        check(p.until(lambda: not any(n['title'] == 'New message' for n in p.notifications()), 15), 'the notification is gone')
        p.shot('after-the-message')

    with step(p, 'the owner takes one back before she has confirmed it'):
        wrong = others('writes', 'noa', 'This was meant for somebody else.')
        p.see('This was meant for somebody else.', 90)
        others('deletesMessage', wrong)
        check(p.until(p.at_home, 90), 'it goes away by itself')


def location(p):
    """Both ways: what the owner shares, and what a member shares. The map and the search are public servers."""
    name, note_field, search = 'Name, e.g. Home or Studio', 'Note (optional)', 'Search for a place or an address'
    others('member', 'cal', 'Cal')
    with step(p, 'the owner uses the position of the phone'):
        p.launch()
        p.sign_in('owner')
        p.answer('Allow')
        p.tab('Location')
        p.tap('Set Location')
        where_i_am(p, name)
        p.fill(note_field, 'Ring the bell twice')
        p.tap('Share this location')
        p.see('Ring the bell twice', 30)
        map_shows(p, 'Show the large map', 'owner-location')
        place = others('place')
        check(round(place['latitude'], 2) == 51.5 and round(place['longitude'], 2) == -0.12, f'the server has the place: {place}')

    with step(p, 'the owner moves the map to another place'):
        p.tap('Set Location')
        p.tap('Choose on the Map or Search')
        p.see('Choose This Place')
        map_shows(p, None, 'map')
        x, y = p.width // 2, int(p.height * 0.4)
        p.ui.swipe(x, y, x - int(60 * p.dp), y - int(110 * p.dp), duration=0.6)
        time.sleep(1)
        p.until(lambda: not p.sees('Finding the address'), 15)
        p.shot('map-moved')
        p.tap('Choose This Place')
        now = p.field(name).text
        p.shot('place-from-the-map')
        p.tap('Share this location')
        moved = p.until(lambda: (others('place') or place)['latitude'] != place['latitude'] and others('place'), 20, every=2)
        check(moved, 'the server has another place')
        north, east = moved['latitude'] - place['latitude'], moved['longitude'] - place['longitude']
        # The finger went up and to the left, so the middle of the map is now further south and east.
        check(-0.01 < north < -0.0003 and 0.0002 < east < 0.01, f'it is where the pin was: "{now}", {north:.5f} north, {east:.5f} east')

    with step(p, 'the owner searches for a place'):
        p.tap('Set Location')
        p.tap('Choose on the Map or Search')
        p.see('Choose This Place')
        p.fill(search, 'Tower Bridge')
        row = lambda n: 'EditText' not in n.kind and (n.text or n.desc).startswith('Tower Bridge')
        found = p.until(lambda: next(filter(row, p.nodes()), None) or p.sees('Could not load this'), 25)
        p.shot('place-search')
        if not found or found is True:
            note(f'Nobody could be asked for a place: {p.words()[:300]}')
        else:
            # Android lists the map behind the results after them, as if it lay on top.
            p.ui.click(*p.still(lambda: next(filter(row, p.nodes()), None)).middle)
            p.see('Choose This Place')
            time.sleep(2.5)
            p.shot('place-found')
            p.tap('Choose This Place')
            p.tap('Share this location')
            bridge = p.until(lambda: round(others('place')['longitude'], 2) == -0.08 and others('place'), 20, every=2)
            check(bridge and round(bridge['latitude'], 1) == 51.5, f'the server has the bridge: {others("place")}')

    with step(p, 'Cal asks, the owner approves on the phone'):
        if not p.at_home():
            p.recover()
        others('wantsLocation', 'cal', 'Dropping off the amplifier')
        p.tab('Requests')
        p.tap_part('Location for', timeout=75)
        p.see('Dropping off the amplifier')
        p.to_end()
        p.tap('Approve', last=True)
        p.see('Approved. The member has been notified.', 20)
        p.shot('location-approved')
        p.back()

    with step(p, 'Cal sees the place, on a map as well, and opens it in a maps app'):
        p.sign_out()
        p.sign_in('cal')
        p.see('Rooms', 30)
        p.tab('Location')
        p.see('Open in Maps', 30)
        map_shows(p, 'Show the large map', 'member-location')
        p.tap('Show the large map')
        p.see('Olivia')
        map_shows(p, None, 'large-map')
        p.back()
        p.tap('Open in Maps')
        left = p.until(lambda: not p.front().startswith(APP + '/'), 10)
        time.sleep(2)
        p.shot('maps')
        note(f'Open in Maps leads to {p.front()}' if left else 'This Android has no maps app')
        for _ in range(4):
            if p.front().startswith(APP + '/'):
                break
            p.key(4)
            time.sleep(1.5)
        p.launch()
        check(p.in_front(), 'the app is there again')

    with step(p, 'Cal shares his own place with the owner'):
        p.tap('My Location')
        p.tap('Share My Location')
        where_i_am(p, name)
        p.fill(name, 'The bench by the bridge')
        p.tap('Share this location')
        p.see('Olivia can see this until', 30)
        p.shot('member-shares')
        shared = others('placeOf', 'cal')['place']
        check(shared and round(shared['latitude'], 2) == 51.5 and 'by the bridge' in shared['label'], f'the server has it: {shared}')
        p.tap('Stop Sharing')
        p.see('will no longer see your location')
        p.tap('Stop', last=True)
        check(p.until(lambda: others('placeOf', 'cal')['place'] is None, 20, every=2), 'and has it no longer when he stops')

    with step(p, 'the owner asks where he is while the app is closed, and he would rather not say'):
        p.home()
        p.end()
        others('asksWhere', 'cal', 'Are you close?')
        news = background_check(p, 'Where are you?', seconds=60)
        check(news and 'Are you close?' in news[0]['text'], f'the question arrives: {news}')
        p.ui.click(*p.open_notifications('Where are you?').middle)
        p.unlock()
        p.see('OLIVIA ASKS WHERE YOU ARE', 45)
        p.shot('asked')
        p.tap('Do Not Share')
        p.fill('Reason (optional)', 'I am at the doctor')
        p.tap('Do Not Share', last=True)
        p.see('The owner has been told.', 20)
        check(not others('placeOf', 'cal')['asked'], 'the question is answered')


def where_i_am(p, name):
    """Fills in the position of the phone, which is on Westminster Bridge."""
    here = ('emu', 'geo', 'fix', '-0.1219', '51.5009')
    p.adb(*here)
    first = not p.may('ACCESS_FINE_LOCATION')
    p.tap('Use Where I Am Now')
    if first:
        asked = p.answer('While using the app', 'Allow only while using the app', 'Allow', timeout=15)
        check(asked and p.may('ACCESS_FINE_LOCATION'), f'Android asks first, and has understood the answer ({asked})')
    for _ in range(15):  # the position comes with the next fix
        p.adb(*here)
        if p.until(lambda: p.field(name).text not in ('', name), 3):
            break
    p.shot('position')
    check(p.field(name).text not in ('', name), f'the place has a name: "{p.field(name).text}"')


def map_shows(p, name, picture):
    """Waits until a map is drawn: the one with this name, or the large one that fills the page."""
    def colors():
        """How many there are, without those of single points. The pin on an empty map has three."""
        node = p.find(named(name), f'"{name}"', scroll=False) if name else None
        box = node.box if node else (0, int(p.height * 0.12), p.width, int(p.height * 0.6))
        part = p.ui.screenshot().convert('RGB').crop(box).resize((100, 100), 0)
        return sum(count >= 25 for count, _ in part.getcolors(10_000))

    if name:
        p.find(named(name), f'"{name}"')
    time.sleep(2)
    drawn = p.until(lambda: colors() >= 6, 40, every=1)
    p.shot(picture)
    if not drawn:
        try:
            request = urllib.request.Request('https://tiles.openfreemap.org/planet', headers={'User-Agent': 'Mozilla/5.0'})
            urllib.request.urlopen(request, timeout=20).close()
        except OSError as problem:
            return note(f'No map, because its server does not answer: {problem}')
    check(drawn, f'the map is drawn, in {colors()} colors')


def moved(moment, minutes):
    return (datetime.fromisoformat(moment) + timedelta(minutes=minutes)).isoformat()


def same(moment, other):
    return datetime.fromisoformat(moment) == datetime.fromisoformat(other)


def shown(moment, zone, form='%a %-d %b{year}, %H:%M'):
    """A moment as the app writes it, on the clock of a time zone."""
    there = datetime.fromisoformat(moment).astimezone(ZoneInfo(zone))
    return there.strftime(form.format(year='' if there.year == datetime.now(ZoneInfo(zone)).year else ' %Y'))


def meetings(p):
    """The owner has time in New York, a member books in Tokyo, and then the phone travels."""
    new_york, tokyo = 'America/New_York', 'Asia/Tokyo'
    others('member', 'mei', 'Mei')
    with step(p, 'the owner sets the meeting hours in New York', needed=True):
        p.time_zone(new_york)
        p.launch()
        p.sign_in('owner')
        p.answer('Allow')
        p.see('Set your hours, and members can book a time', 30)
        p.tap('Meetings')
        p.tap('Set Meeting Hours')
        p.tap('Sat')
        p.tap('Sun')
        p.shot('meeting-hours')
        p.tap('Save')
        p.see('Every day', 30)
        p.see('09:00–17:00')
        p.shot('owner-meetings')
        p.back()
        p.sign_out()

    with step(p, 'the phone is in Tokyo now, and Mei books a time that suits both clocks', needed=True):
        p.home()
        p.end()
        p.time_zone(tokyo)
        p.launch()
        p.sign_in('mei')
        p.see('Rooms', 30)
        p.tab('Meetings')
        p.see('in New York, 1', 30)  # 14 hours behind her, or 13 in summer
        p.shot('free-times')
        p.tap('Book a Meeting')
        p.see('45 min')
        free = p.find(lambda n: re.fullmatch(r'\d\d:\d\d, (\w+ )?\d\d:\d\d in New York', n.desc), 'a free time', last=True)
        p.ui.click(*free.middle)
        p.fill('What is the meeting about?', 'My thesis')
        p.shot('meeting-request')
        p.tap('Send Request')
        p.see('Waiting for approval', 30)
        p.shot('meeting-sent')
        start = others('meeting', 'mei')['starts_at']
        check(free.desc.startswith(shown(start, tokyo, '%H:%M, ')) and free.desc.endswith(shown(start, new_york, '%H:%M in New York')),
              f'the server has the time she tapped: {free.desc}')
        p.see(shown(start, tokyo))
        p.see(shown(start, new_york))

    with step(p, 'she lands in New York with the app still in memory, and finds the meeting on the new clock before there is a connection'):
        p.home()
        process = p.running()
        p.time_zone(new_york)
        falls_silent(25)
        p.launch()
        check(p.until(lambda: p.sees('All times are now in New York time.'), 20), 'the app says that the time zone has changed')
        p.shot('landed')
        p.see(shown(start, new_york), 10)
        p.gone('All times are now')
        check(not p.sees('in New York') and not p.sees(shown(start, tokyo)), 'she has the same clock as the owner now, so there is only one time')
        check(p.running() == process, 'the app was in memory all the time')
        check(p.until(lambda: others('zone', 'mei') == new_york, 60), 'the server knows where she is')

    with step(p, 'she flies back with the app closed, which reports it when it looks for news'):
        p.home()
        p.end()
        p.time_zone(tokyo)
        others('suggests', 'mei', '60', 'I teach until then.')
        check(background_check(p, 'Another meeting time', seconds=40), 'the suggestion arrives')
        later = others('meeting', 'mei')['starts_at']
        check(later == start, 'the meeting is not moved before both agree')
        check(p.until(lambda: others('zone', 'mei') == tokyo, 20), 'the server knows that the phone is in Tokyo')
        # From now on, the server also writes on the right clock.
        others('suggests', 'mei', '120', 'I teach until then. Join here: https://meet.example.com/mei')
        suggested = moved(start, 120)
        background_check(p, 'Another meeting time')  # the first one is still there
        text = p.until(lambda: next((n['text'] for n in p.notifications() if shown(suggested, tokyo) in n['text']), None), 40)
        check(text and 'Tokyo time' in text and 'Join here' in text, f'the next one is written on her clock: "{text or p.notifications()}"')

    with step(p, 'she opens the suggestion and confirms it, and only now the meeting is booked'):
        p.ui.click(*p.open_notifications('Another meeting time').middle)
        p.unlock()
        p.see('OLIVIA SUGGESTS', 45)
        p.see(shown(suggested, tokyo))
        p.see(shown(suggested, new_york))
        p.shot('meeting-suggestion')
        p.tap('Confirm This Time')
        p.see('Approved · upcoming', 30)
        check(same(others('meeting', 'mei')['starts_at'], suggested), 'the server has the new time')
        p.shot('meeting-confirmed')
        start = suggested

    with step(p, 'she suggests another time herself'):
        p.tap('Change Time')
        p.see('Olivia has to confirm the new time', 30)
        p.see('30 min')
        free = p.find(lambda n: re.fullmatch(r'\d\d:\d\d, (\w+ )?\d\d:\d\d in New York', n.desc), 'a free time', last=True)
        p.ui.click(*free.middle)
        p.fill('Message (optional)', 'I have a class')
        p.shot('another-time')
        p.tap('Suggest This Time')
        p.see('Waiting for Olivia to confirm this time', 30)
        p.shot('waiting-for-the-owner')
        check(same(others('meeting', 'mei')['starts_at'], start), 'the meeting stays where it is')
        p.tap('Withdraw Suggestion', timeout=30)
        p.see('Withdrawn', 15, scroll=False)
        p.see('Approved · upcoming', 40)

    with step(p, 'she opens the link to the call'):
        p.see('Join here', 40)
        p.tap('Open Link', timeout=30)
        left = p.until(lambda: not p.front().startswith(APP + '/'), 15)
        time.sleep(2)
        p.shot('link-opened')
        check(left or p.sees('No app on this phone can open this.'), f'another app opens the link: {p.front()}')

    with step(p, 'the phone moves on while the app only runs in the background, and then she taps the notification'):
        p.home()
        p.end()
        others('moves', 'mei', '60')
        start = others('meeting', 'mei')['starts_at']
        check(background_check(p, 'Meeting moved', seconds=40), 'Android has started the app, without showing it')
        process = p.running()
        p.time_zone(new_york)
        p.ui.click(*p.open_notifications('Meeting moved').middle)
        p.unlock()
        check(p.until(lambda: p.sees('All times are now in New York time.'), 45), 'the app says that the time zone has changed')
        p.see('Join here', 30)
        p.see(shown(start, new_york))
        p.gone('All times are now')
        p.shot('opened-elsewhere')
        check(not p.sees('in New York') and not p.sees(shown(start, tokyo)), 'the meeting she tapped is open, on the new clock')
        check(p.running() == process, 'it is the same process, which began on the old clock')
        p.back()
        p.tap('Notifications')
        p.see(f'With Olivia: {shown(start, new_york)}', 30)
        check(not p.sees('Tokyo time'), 'the texts from before are on the new clock as well')


def reminders(p):
    """The phone reminds of a meeting by itself, on the minute, also while the app is closed."""
    zone = 'Asia/Tokyo'
    others('member', 'ned', 'Ned')
    p.time_zone(zone)
    begins = others('booked', 'ned', '10')['starts_at']
    before = lambda minutes: int(datetime.fromisoformat(begins).timestamp()) - minutes * 60
    with step(p, 'Ned has a meeting in ten minutes, and chooses when his phone reminds him', needed=True):
        p.launch()
        p.sign_in('ned')
        p.answer('Allow')
        p.tap('Meeting in Person', timeout=30)
        p.see('Studio A')
        p.tap('5 min before')
        p.tap('At the start')
        p.shot('reminders')
        # A phone that was just switched on takes its time for this.
        check(p.until(lambda: p.alarms() == [before(5), before(0)], 90), f'Android wakes the app at both times: {p.alarms()}, not {[before(5), before(0)]}')

    with step(p, 'he adds it to his calendar'):
        p.tap('Add to Calendar')
        left = p.until(lambda: not p.front().startswith(APP + '/'), 8)
        time.sleep(4)
        p.shot('calendar')
        if left:
            note(f'The calendar: {p.front()}, which says: {p.words()[:400]}')
        else:
            p.see('There is no calendar app on this phone.', scroll=False)
            note('This emulator has no calendar')
        p.launch()
        p.see('Studio A', 30)

    with step(p, 'Android closes the app and the phone sleeps; the reminder comes on the minute'):
        p.home()
        p.end()
        p.key(223)
        title = 'Meeting in 5 min'
        came = p.until(lambda: next((n for n in p.notifications() if n['title'] == title), None), before(5) - p.clock() + 90, every=1)
        seen_at = p.clock()
        p.wake()
        check(came, f'"{title}" comes. The phone still has planned {p.alarms()}, and it is {seen_at}')
        late = (came['at'] or seen_at) - before(5)  # the test itself may hear of it later
        note(f'Reminder: "{came["title"]}" / "{came["text"]}", {late} s after its minute began')
        check(-2 <= late <= 30, 'it comes on time')
        check(f'With Olivia: {shown(begins, zone)}' in came['text'], 'it says with whom and when')

    with step(p, 'the meeting is moved while the app is closed, and so are its reminders'):
        others('moves', 'ned', '30')
        begins = others('meeting', 'ned')['starts_at']
        check(background_check(p, 'Meeting moved', seconds=40), 'the app looks for news')
        wanted = [before(15), before(5), before(0)]  # there is time for the usual one now
        check(p.until(lambda: p.alarms() == wanted, 20), f'the phone has planned them anew: {p.alarms()}, not {wanted}')

    with step(p, 'he taps the reminder, and the meeting opens'):
        p.ui.click(*p.open_notifications(title).middle)
        p.unlock()
        p.see(shown(begins, zone), 45)
        p.shot('reminder-opened')

    with step(p, 'he stops the app in the settings of Android, which forgets its alarms; they are back once he has opened it'):
        p.home()
        p.sh(f'am force-stop {APP}')
        check(p.until(lambda: p.alarms() == [], 10), f'Android has forgotten them: {p.alarms()}')
        p.launch()
        check(p.until(lambda: p.alarms() == wanted, 30), f'the phone has planned them again: {p.alarms()}, not {wanted}')
        p.tap('Meeting in Person', timeout=30)
        p.see('Studio A')

    with step(p, 'he takes one of them back, and then signs out'):
        p.tap('5 min before')
        check(p.until(lambda: p.alarms() == [before(15), before(0)], 15), 'the others are left')
        p.back()
        p.tap('Settings')
        p.tap('Meeting Reminders')
        p.shot('usual-reminders')
        p.back()
        p.back()
        p.sign_out()
        check(p.until(lambda: p.alarms() == [], 15), 'none is left')


def ends_early(p):
    """A visit goes on for longer, and then ends before its time."""
    zone = 'Asia/Tokyo'
    others('member', 'uma', 'Uma')
    others('room', 'Studio U')
    others('visits', 'uma', 'Studio U')
    p.time_zone(zone)
    with step(p, 'Uma is in the room and asks for more time', needed=True):
        p.launch()
        p.sign_in('uma')
        p.answer('Allow')
        p.tap('Studio U', timeout=30)
        p.see('Unlocked now', 30)
        p.tap('Ask for More Time')
        p.tap('2 h')
        p.fill('Reason (optional)', 'The last song takes longer')
        p.shot('more-time')
        p.tap('Send Request')
        p.see('You will be notified when the owner answers.', 30)
        p.shot('more-time-asked')

    with step(p, 'the owner gives it while the app is closed'):
        p.home()
        p.end()
        others('givesMoreTime', 'uma', 'Then the choir comes.')
        news = background_check(p, 'More time approved', seconds=40)
        until = others('visit', 'uma')['unlock_until']
        check(news and f'Studio U: until {shown(until, zone)}' in news[0]['text'], f'the answer arrives: {news}')
        p.ui.click(*p.open_notifications('More time approved').middle)
        p.unlock()
        p.see('Complete Visit', 45)

    with step(p, 'she is done early'):
        p.tap('Complete Visit')
        p.fill('Note (optional)', 'The window is closed')
        p.shot('complete')
        p.tap('Complete')
        p.see('Completed. The owner has been notified.', 30)
        p.see('Booked until')
        p.shot('completed')
        visit = others('visit', 'uma')
        check(visit['completed_by'] == 'member' and same(visit['booked_until'], until), f'the server knows: {visit}')


def update(p):
    """A new version, from inside the app. $NEXT is the path of its APK, and $OTHER of the same with another key. It has
    to be the last part, but for as_released."""
    following, other = os.environ.get('NEXT'), os.environ.get('OTHER')
    if not following or not other:
        return note('There is no other version to install')
    others('member', 'pat', 'Pat')
    now, version = p.version(), '9.9.9'
    with step(p, 'Pat signs in; nobody answers the question for a new version', needed=True):
        p.launch()
        p.sign_in('pat')
        p.answer('Allow')
        p.see('Rooms', 30)
        p.tap('Settings')
        p.tap('Software Update')
        p.see(f'Pizzicato {now}')
        p.tap('Check Now')
        p.see('GitHub did not answer.', 40)
        p.shot('no-answer')

    releases = Releases(following, version)
    try:
        with step(p, 'a new version is published, but its APK is still being built'):
            releases.is_building = True
            p.tap('Check Now')
            p.see(f'Version {version} is almost ready.', 40)
            check(not p.sees('Download and Install') and not p.sees('GitHub did not answer.'), 'there is nothing to load yet')
            p.shot('almost-ready')
            releases.is_building = False

        with step(p, 'the app looks for it again when Pat comes back an hour later, finds it, and says so', needed=True):
            p.back()
            p.back()
            p.home()
            time.sleep(2)
            p.launch()
            time.sleep(4)
            check(releases.asked == 1, f'the app does not ask all the time ({releases.asked})')
            p.home()
            p.move_clock(65)
            p.launch()
            title = f'Pizzicato {version} is available'
            check(p.until(lambda: any(n['title'] == title for n in p.notifications()), 40), 'a notification comes')
            p.shot('update-mark')
            p.ui.click(*p.open_notifications(title).middle)
            p.unlock()
            p.see(f'Version {version} is available.', 30)
            p.see('Colors: the app has more of them.')
            p.shot('update')
            check(releases.asked == 2, f'the app has asked once more ({releases.asked})')

        with step(p, 'the download is damaged on its way, which the app notices'):
            releases.damaged = True
            p.tap_part('Download and Install')
            p.see('The download was damaged. Please try again.', 180)
            p.shot('damaged')
            check(p.version() == now, 'nothing is installed')
            releases.damaged = False

        with step(p, 'a version with another key, and one that is not what it says, are not even handed to Android'):
            for path, says, why, picture_of in (
                (other, version, 'This version is signed with another key', 'other-key'),
                (following, '9.9.8', 'The file of this version cannot be installed on this phone.', 'not-what-it-says'),
            ):
                releases.offer(path, says)
                p.tap('Check Now')
                p.see(f'Version {says} is available.', 30)
                p.gone('The download was damaged.')
                p.tap_part('Download and Install')
                p.see(why, 180)
                p.shot(picture_of)
                check(p.front().startswith(APP + '/') and p.version() == now, 'nothing is installed')
                check(not p.sees('Install'), 'the app does not offer that again')
            releases.offer(following, version)
            p.tap('Check Now')
            p.see(f'Version {version} is available.', 30)
            p.gone('The file of this version')

        with step(p, 'Pat stops the next one and goes on; the connection breaks off, and nothing is loaded twice', needed=True):
            size = len(releases.apk)
            releases.sent, releases.takes = 0, 1.5
            p.tap_part('Download and Install')
            time.sleep(4)
            p.tap('Stop', timeout=30)
            p.see('Continue Download', 15)
            p.shot('stopped')
            check(0 < releases.sent < size, f'{releases.sent} of {size} bytes are here')
            releases.takes, releases.breaks_off = 0, 2
            p.tap('Continue Download')
            check(p.until(lambda: not p.front().startswith(APP + '/'), 240), 'Android takes over')
            check(size <= releases.sent <= size + 4 * 1024 * 1024, f'{releases.sent} bytes were sent for {size}: at most the part that was stopped is lost')
            time.sleep(1.5)
            p.shot('android-takes-over')

        with step(p, 'Android wants to know whether Pizzicato may install apps, and installs it', needed=True):
            install(p, version)
            note(f'Installed: {now} -> {p.version()}')

        with step(p, 'the new version opens, with Pat still signed in'):
            p.shot('installed')
            p.home()  # not with the button of the installer: it does not matter how
            p.launch()
            first_page(p)
            p.tap('Settings')
            p.tap('Software Update')
            p.see(f'Pizzicato {version}', 30)
            p.tap('Check Now')
            p.see('This is the newest version.', 30)
            p.shot('updated')
            left = p.sh(f'su 0 ls /data/data/{APP}/cache/updates')
            check('.apk' not in left, f'the APK does not stay on the phone ({left})')
    finally:
        releases.close()


def install(p, version):
    """Goes through Android's own pages, as people do, until the new version is there."""
    allowed = False
    for _ in range(15):
        if p.version() == version:
            # Android then still works for some seconds, and stops the app once more at the end.
            p.until(lambda: not re.search(r'(?i)\b(installing|updating)\b', p.words()), 60)
            return
        nodes = [n for n in p.nodes(None) if APP not in n.package and 'systemui' not in n.package]
        button = next((n for n in nodes if re.fullmatch(r'(?i)install|update|settings', n.text.strip()) and n.flags['enabled']), None)
        switch = next((n for n in nodes if re.search(r'(?i)allow from this source|unknown sources', n.text)), None)
        if button:  # it can lie on top of the page with the switch
            p.shot('android-installer')
            p.ui.click(*button.middle)
        elif switch and not allowed:
            p.ui.click(*switch.middle)
            allowed = True
            time.sleep(1)
            p.shot('android-allows')
        elif switch:
            p.key(4)  # some versions stay on this page
        p.until(lambda: p.version() == version, 5)
    p.shot('not-installed')
    raise Missing(f'the new version is not installed. In front: {p.front()}, which says: {p.words()[:900]}')


def icons(p):
    others('member', 'dan', 'Dan')
    with step(p, 'Dan chooses another icon', needed=True):
        p.launch()
        p.sign_in('dan')
        p.answer('Allow')
        p.see('Rooms', 30)
        check(p.entries() == [f'{APP}/.icon.main'], 'the app starts with one entry, its own icon')
        on_home = put_on_home_screen(p)
        p.tap('Settings')
        p.tap('App Icon')
        p.see('a few seconds after you leave')
        p.shot('app-icon')
        p.tap('Face')
        time.sleep(3)
        check(p.front().startswith(APP + '/') and p.entry().endswith('.icon.main'), 'nothing happens while he is in the app')
        pid = p.running()

    with step(p, 'the app is not closed behind a screen of its own, or in the dark'):
        p.back()
        p.tap('Check Notifications')
        p.key(223)
        time.sleep(2)
        p.wake()
        check(p.in_front() and p.entry().endswith('.icon.main'), 'the phone went dark and back: still in the app, same icon')

    with step(p, 'he leaves the app'):
        p.home()
        changed = p.until(lambda: p.entries() == [f'{APP}/.icon.face_gold_on_black'], 12)
        check(changed, f'the home screen has one entry, the Face: {p.entries()}')
        time.sleep(3)
        note(f'After the change: the app is {"still running" if p.running() == pid else "closed"}, cards among the recent apps: {p.cards()}')
        p.shot('home-after')
        if on_home:
            time.sleep(8)
            here = [n for n in p.nodes(None) if n.text == 'Pizzicato' or n.desc == 'Pizzicato']
            note(f'The icon that was on the home screen is {"still there" if here else "gone"}')
            p.shot('home-later')

    with step(p, 'he opens the app from the list of all apps'):
        open_from_all_apps(p)
        first_page(p)
        p.tap('Settings')
        p.see('Face')
        p.shot('settings-face')

    with step(p, 'every other icon works too, and the first one again'):
        names = [f'{design}_{colors}' for design in ('line', 'snout', 'note', 'string', 'pattern', 'face')
                 for colors in ('gold_on_black', 'black_on_gold')]
        labels = {'line': 'One Line', 'snout': 'Snout', 'note': 'Note', 'string': 'String', 'pattern': 'Pattern', 'face': 'Face'}
        for name in random.Random(p.api).sample(names, 3) + ['note_gold_on_black']:
            design, colors = name.split('_', 1)
            if not p.sees('a few seconds after you leave'):
                p.sees('App Icon') or p.tap('Settings')
                p.tap('App Icon')
            p.tap(labels[design])
            p.tap('Gold on Black' if colors == 'gold_on_black' else 'Black on Gold')
            p.home()
            entry = '.icon.main' if name == 'note_gold_on_black' else f'.icon.{name}'
            check(p.until(lambda: p.entries() == [APP + '/' + entry], 12), f'the home screen has {entry}')
            time.sleep(2)
            p.launch()
            first_page(p)
            p.tap('Settings')
        check(len(p.entries()) == 1, 'one entry at the end')


def first_page(p):
    """Waits for the app, and goes back to its first page where it was left on another one. Before
    Android 10, the app is not closed for a new icon."""
    p.unlock()
    if not p.until(lambda: p.at_home() or p.sees('Back'), 45):
        raise Missing('the app shows none of its pages')
    for _ in range(4):
        if p.until(p.at_home, 2):
            return
        p.key(4)
    raise Missing('the app does not go back to its first page')


def put_on_home_screen(p):
    """Drags the app from the list of all apps to the home screen, as people do."""
    try:
        p.home()
        app = all_apps(p)
        x, y = app.middle
        p.sh(f'input draganddrop {x} {y} {p.width // 2} {int(p.height * 0.45)} 3000')
        time.sleep(2)
        p.home()
        found = any((n.text or n.desc) == 'Pizzicato' for n in p.nodes(None))
        p.shot('home-before')
        note(f'The app is {"now" if found else "not"} on the home screen')
        p.launch()
        return found
    except Exception as problem:
        note(f'Could not put the app on the home screen: {str(problem)[:200]}')
        p.home()
        p.launch()
        return False


def all_apps(p):
    p.home()
    for n in p.nodes(None):  # the first start of Android 7 explains the home screen
        if n.text.lower() == 'got it':
            p.ui.click(*n.middle)
            time.sleep(1)
    button = p.api < 26 and next((n for n in p.nodes(None) if n.desc in ('Apps', 'Apps list')), None)
    if button:  # Android 7
        p.ui.click(*button.middle)
    else:
        p.ui.swipe(p.width // 2, int(p.height * 0.8), p.width // 2, int(p.height * 0.15), duration=0.25)
    time.sleep(1.5)
    for _ in range(4):
        # Not where Android's own buttons lie on top of it.
        app = p.until(lambda: next((n for n in p.nodes(None) if 'Pizzicato' in (n.text, n.desc) and n.middle[1] < p.floor), None), 3)
        if app:
            return app
        p.ui.swipe(p.width // 2, int(p.height * 0.75), p.width // 2, int(p.height * 0.35), duration=0.3)
        time.sleep(1)
    p.shot('all-apps')
    raise Missing('Pizzicato is not in the list of all apps')


def open_from_all_apps(p):
    for _ in range(3):  # before Android 10, the list can show the old icon for some seconds, which does nothing
        app = all_apps(p)
        p.shot('all-apps')
        p.ui.click(*app.middle)
        if p.in_front(timeout=20 if p.api >= 29 else 6):
            break
    check(p.in_front(), 'it opens')


def bad_days(p):
    others('member', 'eve', 'Eve')
    for room in ('Studio E', 'Studio B'):  # both now: asking from elsewhere later would sign this phone out
        others('room', room)
        others('asks', 'eve', room, 'Recording')
    with step(p, 'Eve sees her requests', needed=True):
        p.launch()
        p.sign_in('eve')
        p.answer('Allow')
        p.see('Studio B', 30)
        p.home()
        time.sleep(2)

    with step(p, 'without a connection the app opens with what it showed last'):
        p.sh('am force-stop ' + APP)
        p.connection(False)
        time.sleep(3)
        p.launch()
        p.see('Studio B', 60)
        p.see('This may be out of date', 40)
        p.shot('offline')
        others('declines', 'eve', 'The room is being painted that day.')

    with step(p, 'the connection is back, and with it the answer'):
        p.connection(True)
        p.gone('This may be out of date', 90)
        p.tap('Past')
        p.tap('Studio B', timeout=20)
        p.see('The room is being painted that day.', 60)
        p.shot('declined')
        p.back()

    with step(p, 'the server is silent when Android looks for news, and the app asks it again'):
        p.home()
        p.end()
        others('approves', 'eve', 'Come in by the side door.')
        # The app waits 15 seconds for an answer.
        check(background_check(p, 'Room request approved', seconds=60, silent=22), 'the notification arrives all the same')
        p.launch()
        first_page(p)

    if p.api >= 29:
        colors_and_text(p)
    else:
        note('This Android has no dark mode')

    with step(p, 'she signs in on another phone; this one is signed out'):
        others('signsIn', 'eve')
        p.see('signed in on another phone', 90)
        p.shot('replaced')


def colors_and_text(p):
    with step(p, 'dark mode, and the largest text'):
        p.dark(True)
        check(p.until(lambda: brightness(p) < 90, 8), 'the app is dark')
        check(p.in_front(), 'it stays open')
        p.shot('dark-home')
        p.tab('Rooms')
        p.shot('dark-rooms')
        p.tap('Settings')
        p.shot('dark-settings')
        p.sh('settings put system font_scale 1.3')
        time.sleep(3)
        p.unlock()  # Android has built the app's window anew, and the app asks again
        p.shot('large-text')
        p.dark(False)
        check(p.until(lambda: brightness(p) > 170, 8), 'the app is light again')

    with step(p, 'the app follows dark mode and the size of the text, and three buttons at the bottom stand out'):
        def settings(mode, size):
            p.dark(mode == 'dark')
            p.sh(f'settings put system font_scale {size}')

        def before_her_eyes(mode, size):
            settings(mode, size)
            time.sleep(2)
            p.unlock()

        def follows(mode, when):
            right = p.until(lambda: brightness(p) < 90 if mode == 'dark' else brightness(p) > 170, 8)
            time.sleep(0.5)
            p.shot(f'three-buttons-{mode}')
            check(right, f'the app is {mode} {when}')
            # The app asks for the color. Android may take its time after so many changes.
            wanted = 'white' if mode == 'dark' else 'dark'
            check(p.until(lambda: buttons_wanted(p) == wanted, 5), f'and asks for {wanted} buttons')
            if not p.until(lambda: (buttons_contrast(p) or 0) > 60, 6):
                note(f'Android has not drawn the {wanted} buttons yet {when}')

        before_her_eyes('light', 1.0)
        p.home()
        p.sh('cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton')
        time.sleep(5)
        p.launch()
        follows('light', 'at first')
        before_her_eyes('dark', 1.0)
        follows('dark', 'after the change')
        # Android builds the app's window anew for another size of the text.
        for mode, size in (('light', 1.15), ('dark', 1.0), ('light', 1.0), ('dark', 1.3)):
            p.home()
            time.sleep(1)
            settings(mode, size)
            time.sleep(2)
            p.launch()
            follows(mode, f'after a change in the settings (text {size})')
        before_her_eyes('dark', 1.15)
        follows('dark', 'after another size of the text')
        before_her_eyes('light', 1.0)
        follows('light', 'after a change of both before her eyes')
        before_her_eyes('dark', 1.0)
        follows('dark', 'after one more change')
        settings('light', 1.0)
        p.sh('cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.gestural')
        time.sleep(3)
        p.unlock()


def on_its_own(p):
    """Waits for the check that Android starts by itself. That can take an hour, so this part only runs when it is named."""
    others('member', 'fay', 'Fay')
    for room in ('Studio C', 'Studio D'):
        others('room', room)
        others('asks', 'fay', room, 'Recording')
    with step(p, 'Fay signs in', needed=True):
        p.launch()
        p.sign_in('fay')
        p.answer('Allow')
        p.see('Studio C', 30)
        check(p.until(lambda: planned(p), 30), 'Android has the check on its list')

    with step(p, 'Android closes the app after she left it, and the answer arrives all the same'):
        p.home()
        p.end()
        others('approves', 'fay', 'Come in by the side door.')
        arrives(p, 'Room request approved')

    with step(p, 'she swipes the app away, and the next answer arrives all the same'):
        p.launch()
        first_page(p)
        time.sleep(3)
        p.swipe_away()
        others('declines', 'fay', 'The room is being painted that day.')
        arrives(p, 'Room request declined')


def arrives(p, title, minutes=40):
    """Leaves the phone alone, with its screen off, until a notification comes. The check is due every 15 minutes,
    and Android may take 20 more until it wakes a phone on which nothing else happens."""
    def look():
        words = r'Minimum latency|(?:Uns|S)atisfied constraints|Earliest run time|Ready|Standby bucket'
        jobs = ['; '.join(re.findall(rf'(?:{words})[^\n]*', job)) for _, _, job in planned(p)]
        return f'{(time.time() - started) / 60:4.1f} min | running: {p.running() or "no"} | {" || ".join(jobs) or "no check planned"}'

    p.key(223)
    started, came, states = time.time(), None, []
    while not came and time.time() - started < minutes * 60:
        states.append(look())
        print(f'   {states[-1]}', flush=True)
        came = p.until(lambda: any(n['title'] == title for n in p.notifications()), 120, every=10)
    after = (time.time() - started) / 60
    p.wake()
    check(came, f'"{title}" arrives within {minutes} minutes. ' + ' / '.join(states[:1] + states[7:9] + [look()]))
    note(f'"{title}" arrived {after:.0f} minutes later')


def as_released(p):
    """The APK that people get, in place of the copy for this test. $RELEASED is its path."""
    if not os.environ.get('RELEASED'):
        return note('There is no released APK yet')
    with step(p, 'the released APK installs and opens', needed=True):
        p.adb('uninstall', APP)  # Android takes no older version in place of a newer one
        said = p.adb('install', '-r', os.environ['RELEASED'], timeout=300)
        if 'NO_MATCHING_ABIS' in said:
            return note('This emulator cannot run an APK made for phones')
        check('Success' in said, f'Android installs it: {said.strip()[-200:]}')
        times = p.launch()
        p.find(named(re.compile('Is Not Set Up Yet|Sign in with the account')), 'its first page', 90)
        time.sleep(3)  # Android may still be fading its start picture out
        p.shot('as-released')
        note(f'The released APK opens, {times.get("TotalTime", "?")} ms until the first picture')


def buttons_contrast(p):
    """How much Android's own three buttons differ from what is around them, from 0 to 255. None if the
    phone has none, because it uses gestures."""
    if p.api >= 29 and p.sh('settings get secure navigation_mode') == '2':
        return None
    screen = p.ui.screenshot().convert('L')
    low, high = screen.crop((0, p.height - int(36 * p.dp), p.width, p.height - int(12 * p.dp))).getextrema()
    return high - low


def buttons_wanted(p):
    """The color that the app has asked Android for, to tell its mistakes from Android's."""
    windows = re.split(r'(?=Window #\d+ Window\{)', p.sh('dumpsys window windows'))
    mine = next((w for w in windows if re.match(rf'Window #\d+ Window\{{\w+ \w+ {re.escape(APP)}/', w)), '')
    return 'dark' if 'LIGHT_NAVIGATION_BAR' in mine else 'white'


def brightness(p):
    """Of the edges of the page, where nothing but its background is, from 0 to 255."""
    from PIL import ImageStat
    screen = p.ui.screenshot().convert('L')
    top, bottom = int(p.height * 0.3), int(p.height * 0.8)
    edges = [screen.crop((x, top, x + 6, bottom)) for x in (3, p.width - 9)]
    return max(ImageStat.Stat(edge).median[0] for edge in edges)


PARTS = {part.__name__: part for part in (lock, languages, first_day, accounts, messages, meetings, reminders, ends_early, files_and_photos,
                                          big_file, location, icons, bad_days, update, as_released, on_its_own)}


def trouble(p):
    """Crashes and errors of the app that Android has written down."""
    log = p.adb('logcat', '-d', '-v', 'time')
    with open(f'{OUT}/logcat.txt', 'a') as file:
        file.write(log)
    p.adb('logcat', '-c')
    lines = log.splitlines()
    found = []
    for i, line in enumerate(lines):
        if f'ANR in {APP}' in line or (re.search(r'FATAL EXCEPTION|Fatal signal', line)
                                       and any(re.search(rf'(Process: |>>> ){re.escape(APP)}', l) for l in lines[i:i + 80])):
            found.append('\n'.join(lines[i:i + 25]))
        elif re.search(r'[EW]/ReactNativeJS', line):
            found.append(line)
        elif 'PizzicatoAppIcon' in line:
            found.append(line)
    return found


def main():
    parts = sys.argv[1:] or [name for name in PARTS if name != 'on_its_own']
    p = Phone()
    note(f'Android {p.sh("getprop ro.build.version.release")} (API {p.api}), {p.width} x {p.height} pixels')
    for name in parts:
        print(f'\n######## {name}', flush=True)
        started = time.time()
        p.connection(True)  # the part before may have ended without one
        p.screen_lock(name != 'lock')
        p.lock = dict(ENGLISH)
        p.sh(f'pm clear {APP}')
        time.sleep(3)  # Android goes on clearing up after the app, and would end a new start with it
        p.adb('logcat', '-c')
        before = len(failed)
        try:
            PARTS[name](p)
        except Stop as last:
            results.append(f'- The rest of {name} was not tried, because it needs "{last}"')
        except Exception as problem:  # while the others got things ready
            traceback.print_exc()
            failed.append(name)
            results.append(f'- **FAILED: {name}**: {type(problem).__name__}: {str(problem)[:1200]}')
        wrong = len(failed) - before
        results.append(f'- **{name}: {f"{wrong} failed" if wrong else "passed"}** after {time.time() - started:.0f} s')
        try:
            bad = trouble(p)
        except subprocess.TimeoutExpired:
            failed.append(name)
            results.append('- The phone itself has stopped answering, so this was the last part')
            break
        if bad:
            results.append(f'- {name}: Android wrote down {len(bad)} problem(s):\n```\n' + '\n'.join(bad)[:3000] + '\n```')
            if any('FATAL' in b or 'Fatal' in b or 'ANR' in b for b in bad) and name not in failed:
                failed.append(name)
    with open(f'{OUT}/summary.md', 'w') as file:
        file.write('\n'.join(results) + '\n')
    print('\n' + '\n'.join(results))
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
