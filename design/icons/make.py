"""Paints the app's icons and writes every image of them that the project uses.

    python3 design/icons/make.py

It needs Python 3 with numpy and Pillow, and takes about 15 seconds. brush.py is the brush,
piggies.py the paintings. The list of icons, and which one is the default, is in
app/src/lib/app-icons.json.
"""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from brush import Sheet
from piggies import ALL, status_bar

APP = Path(__file__).resolve().parents[2] / 'app'
LIST = json.loads((APP / 'src/lib/app-icons.json').read_text())
IMAGES = APP / 'assets/images'          # the default icon: app.json points to these
PREVIEWS = APP / 'assets/app-icons'     # small pictures for the settings screen and the README
RES = APP / 'modules/app-icon/android/src/main/res'  # what the launcher shows for the other icons

SCALE = 3                               # pixels per unit while painting
INK = (0x14, 0x11, 0x0B)
# Colors at positions along the visible part of the icon, from top to bottom or from corner to corner.
GROUNDS = {
    'gold_on_black': (270, [(0, (0x1D, 0x1A, 0x15)), (1, (0x05, 0x05, 0x04))]),
    'black_on_gold': (315, [(0, (0xF6, 0xDF, 0x9C)), (.5, (0xE2, 0xB8, 0x4F)), (1, (0xC4, 0x95, 0x3A))]),
}
CORNER = .225                           # of the width, as on an iPhone

ADAPTIVE = 432                          # 108 dp on the sharpest screens (4 pixels per dp)
OLD = 192                               # 48 dp: the size of icons before Android 8


def paint(draw):
    S = Sheet(SCALE)
    draw(S)
    # Colors are multiplied by the coverage, so that edges stay clean when the picture gets smaller.
    a = np.clip(S.a, 0, 1)
    return fit(np.dstack([np.clip(S.rgb, 0, 1) * a[..., None], a]).astype(np.float32), 1620)


def fit(picture, size, visible=False):
    """The painting at another size: the whole sheet, or only the part that the launcher shows."""
    if visible:
        edge = round(len(picture) / 6)
        picture = picture[edge:-edge, edge:-edge]
    layers = [Image.fromarray(np.ascontiguousarray(picture[..., i], np.float32)) for i in range(4)]
    return np.dstack([np.asarray(layer.resize((size, size), Image.LANCZOS)) for layer in layers])


def inked(picture):
    a = picture[..., 3:]
    return np.dstack([np.array(INK) / 255 * a, a])


def ground(colors, size, visible):
    angle, stops = GROUNDS[colors]
    t = (np.arange(size) + .5) / size
    if not visible:
        t = (t - 1 / 6) * 1.5           # the gradient belongs to the visible part and runs on outside of it
    t = np.broadcast_to(t[:, None], (size, size)) if angle == 270 else (t[:, None] + t[None]) / 2
    at, rgb = np.array([p for p, _ in stops]), np.array([c for _, c in stops]) / 255
    i = np.clip(np.searchsorted(at, t, side='right') - 1, 0, len(at) - 2)
    f = ((t - at[i]) / (at[i + 1] - at[i]))[..., None]
    return np.clip(rgb[i] * (1 - f) + rgb[i + 1] * f, 0, 1)


def image(picture):
    a = np.clip(picture[..., 3:], 0, 1)
    rgb = np.where(a > 0, picture[..., :3] / np.maximum(a, 1e-4), 0)
    return Image.fromarray((np.clip(np.dstack([rgb, a]), 0, 1) * 255 + .5).astype('uint8'), 'RGBA')


def on_ground(picture, colors, size):
    """The finished icon: what the launcher shows, as a square."""
    p = fit(picture if colors == 'gold_on_black' else inked(picture), size, visible=True)
    rgb = p[..., :3] + ground(colors, size, visible=True) * (1 - p[..., 3:])
    return Image.fromarray((np.clip(rgb, 0, 1) * 255 + .5).astype('uint8'), 'RGB')


def rounded(square):
    n = square.width
    mask = Image.new('L', (4 * n, 4 * n), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, 4 * n - 1, 4 * n - 1], 4 * n * CORNER, fill=255)
    out = square.convert('RGBA')
    out.putalpha(mask.resize((n, n), Image.LANCZOS))
    return out


def save(img, path, quality=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.suffix == '.webp':
        img.save(path, quality=quality or 88, alpha_quality=92, method=6)
    else:
        img.save(path, optimize=True)


def write(text, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(f'<?xml version="1.0" encoding="utf-8"?>\n<!-- Made by design/icons/make.py -->\n{text}')


def ground_xml(colors):
    angle, _ = GROUNDS[colors]
    # The colors at both ends and in the middle of the whole layer, of which the launcher shows two thirds.
    layer = (ground(colors, 1081, visible=False) * 255 + .5).astype(int)
    pick = [layer[i, i] for i in (0, 540, 1080)]
    start, center, end = ('#%02X%02X%02X' % tuple(c) for c in pick)
    return (f'<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">\n'
            f'  <gradient android:angle="{angle}" android:startColor="{start}" android:centerColor="{center}" android:endColor="{end}" />\n'
            f'</shape>\n')


def icon_xml(design, colors):
    front = 'gold' if colors == 'gold_on_black' else 'ink'
    return (f'<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
            f'  <background android:drawable="@drawable/app_icon_ground_{colors}" />\n'
            f'  <foreground android:drawable="@drawable/app_icon_{design}_{front}" />\n'
            f'  <monochrome android:drawable="@drawable/app_icon_{design}_ink" />\n'
            f'</adaptive-icon>\n')


def one(design):
    """An icon that can be chosen in Settings, in all its colors."""
    p = paint(ALL[design])
    small = fit(p, ADAPTIVE)
    save(image(small), RES / f'drawable-xxxhdpi/app_icon_{design}_gold.webp')
    save(image(inked(small)), RES / f'drawable-xxxhdpi/app_icon_{design}_ink.webp')
    for colors in LIST['colors']:
        name = f'{design}_{colors}'
        write(icon_xml(design, colors), RES / f'mipmap-anydpi-v26/app_icon_{name}.xml')
        save(rounded(on_ground(p, colors, OLD)), RES / f'mipmap-xxxhdpi/app_icon_{name}.webp')
        save(rounded(on_ground(p, colors, 288)), PREVIEWS / f'{name}.webp')
    if design == LIST['default']['design']:
        default(p, LIST['default']['colors'])


def default(p, colors):
    """The app's own icon, in the forms that Expo asks for."""
    save(on_ground(p, colors, 1024), IMAGES / 'icon.png')
    save(rounded(on_ground(p, colors, 512)), IMAGES / 'icon-rounded.png')
    save(rounded(on_ground(p, colors, 48)), IMAGES / 'favicon.png')
    front = fit(p, ADAPTIVE)
    save(image(front if colors == 'gold_on_black' else inked(front)), IMAGES / 'android-icon-foreground.png')
    save(image(inked(front)), IMAGES / 'android-icon-monochrome.png')
    back = ground(colors, ADAPTIVE, visible=False)
    save(Image.fromarray((back * 255 + .5).astype('uint8'), 'RGB'), IMAGES / 'android-icon-background.png')


def notification(_):
    """White on nothing, cut to the drawing, with the small margin Android asks for."""
    size, room = 96, 88
    a = Image.fromarray((paint(status_bar)[..., 3] * 255).clip(0, 255).astype('uint8'), 'L')
    a = a.crop(a.point(lambda v: 255 if v > 40 else 0).getbbox())
    k = room / max(a.size)
    a = a.resize((round(a.width * k), round(a.height * k)), Image.LANCZOS)
    alpha = Image.new('L', (size, size), 0)
    alpha.paste(a, ((size - a.width) // 2, (size - a.height) // 2))
    white = Image.new('RGBA', (size, size), (255, 255, 255, 0))
    white.putalpha(alpha)
    save(white, IMAGES / 'notification-icon.png')


def main():
    for colors in LIST['colors']:
        write(ground_xml(colors), RES / f'drawable/app_icon_ground_{colors}.xml')
    with ProcessPoolExecutor() as pool:
        # The slowest painting first.
        work = [pool.submit(one, design) for design in sorted(LIST['designs'], key=lambda d: d != 'pattern')]
        for job in work + [pool.submit(notification, None)]:
            job.result()


if __name__ == '__main__':
    main()
