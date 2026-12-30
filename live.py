"""The APK that people get: opens it, gets an answer from the real server, and goes through its languages.
Nobody signs in: the server is in use."""
import os, re, sys, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tests', 'android'))
import run
from phone import APP
from run import check, note, step

# What the sign-in page says at the top, its button, its fields, the answer to a wrong password, and the buttons that show and hide it.
LANGUAGES = {
    "es": [
        "Inicia sesión con la cuenta que te dieron.",
        "Iniciar sesión",
        "Usuario",
        "Contraseña",
        "Usuario o contraseña incorrectos.",
        "Mostrar contraseña",
        "Ocultar contraseña"
    ],
    "ja": [
        "受け取ったアカウントでログインしてください。",
        "ログイン",
        "ユーザー名",
        "パスワード",
        "ユーザー名またはパスワードが正しくありません。",
        "パスワードを表示",
        "パスワードを隠す"
    ],
    "zh-Hans": [
        "请使用分配给你的账号登录。",
        "登录",
        "用户名",
        "密码",
        "用户名或密码不正确。",
        "显示密码",
        "隐藏密码"
    ],
    "ko": [
        "받은 계정으로 로그인하세요.",
        "로그인",
        "사용자 이름",
        "비밀번호",
        "사용자 이름 또는 비밀번호가 올바르지 않습니다.",
        "비밀번호 표시",
        "비밀번호 숨기기"
    ],
    "ru": [
        "Войдите в аккаунт, который вам дали.",
        "Войти",
        "Логин",
        "Пароль",
        "Неверный логин или пароль.",
        "Показать пароль",
        "Скрыть пароль"
    ]
}


def kind(p):
    """The kind of keyboard that the field with the focus asks for."""
    return p.sh("dumpsys input_method | grep -o 'inputType=0x[0-9a-f]*' | head -n 1").replace('inputType=', '')


LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789' * 3


def typing_through_a_clean_up(p):
    """The app starts again in another language, and Android clears away the old text fields just while she types in the new ones."""
    crashes = []
    rounds = (list(LANGUAGES.items()) * 3)[:int(os.environ.get('ROUNDS', 14))]
    for number, (language, (intro, button, username, password, wrong, show, hide)) in enumerate(rounds, 1):
        label = password if number % 2 else username
        with step(p, f'{number} ({language}): she types in "{label}" while Android clears away the old fields'):
            if not p.running():
                p.launch(unlock=False)
                time.sleep(3)
            before = p.running()
            p.sh(f'cmd locale set-app-locales {APP} --locales {language}')
            p.launch(unlock=False)
            p.see(intro, 45)
            check(p.running() == before, 'it is still the same run of the app')
            if label == password:
                p.fill(username, 'nobody', hide=False)
            p.ui.click(*p.field(label).middle)
            p.until(p.keyboard, 5)
            began = time.time()
            wait = 0.4 + 0.1 * (number % 5)
            p.sh(f"input text '{LETTERS}' & sleep {wait}; for i in 1 2 3 4 5 6; do su 0 kill -10 {before}; sleep 0.15; done; wait")
            took = time.time() - began
            time.sleep(1.5)
            now = p.running()
            if now != before:
                crashes.append(number)
            check(now == before, f'the app has not crashed ({before}, now {now or "gone"}; typing took {took:.1f} s)')
            shows = p.field(label).text
            check(len(shows) == len(LETTERS), f'all {len(LETTERS)} letters are there ({len(shows)})')
    note(f'Typing while Android clears away the old fields: {len(crashes)} of {len(rounds)} rounds crashed {crashes or ""}')


def live(p):
    run.as_released(p)
    if os.environ.get('ONLY') == 'crash':
        return typing_through_a_clean_up(p)
    with step(p, 'a wrong password gets an answer from the real server', needed=True):
        p.fill('Username', 'nobody')
        p.fill('Password', 'not-a-password')
        p.tap('Sign In', last=True)
        p.see('Wrong username or password.', 40)
        p.shot('wrong-password')
        note('The real server answers: "Wrong username or password."')
    for language, (intro, button, username, password, wrong, show, hide) in LANGUAGES.items():
        with step(p, f'the phone is told to show the app in {language}, and the answer comes in it too'):
            p.sh(f'cmd locale set-app-locales {APP} --locales {language}')
            p.launch(unlock=False)
            p.see(intro, 45)
            p.fill(username, 'nobody', hide=False)
            kinds = [kind(p)]
            p.shot(f'username-{language}')
            p.fill(password, 'not-a-password', hide=False)
            kinds.append(kind(p))
            p.shot(f'password-{language}')
            p.hide_keyboard()
            p.tap(button, last=True)
            p.see(wrong, 40)
            p.shot(f'sign-in-{language}')
            p.tap(show, scroll=False)
            p.fill(password, 'readable letters 5', hide=False)
            kinds.append(kind(p))
            p.shot(f'shown-{language}')
            p.tap(hide, scroll=False)
            check(p.until(lambda: re.fullmatch('[•●]+', p.field(password).text), 5), 'the password is hidden again')
            kinds.append(kind(p))
            p.shot(f'hidden-{language}')
            p.hide_keyboard()
            note(f'{language}: username, password, shown password, hidden password have the kinds {kinds}')
    typing_through_a_clean_up(p)
    with step(p, 'and in English again'):
        p.sh(f'cmd locale set-app-locales {APP} --locales en')
        p.launch(unlock=False)
        p.see('Sign in with the account you were given.', 45)


run.PARTS['live'] = live
sys.argv = ['run.py', 'live']
run.main()
