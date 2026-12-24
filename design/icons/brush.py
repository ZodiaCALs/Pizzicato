"""A small brush simulator: a stroke is a path, a pressure profile and a dryness profile.
The brush is a row of bristles; each leaves its own streak, and dry bristles break up over the paper grain."""
import math, re
import numpy as np


class Noise:
    """Smooth random values between 0 and 1 on a wrapped grid."""
    def __init__(self, seed):
        self.g = np.random.default_rng(seed).random((256, 256)).astype(np.float32)

    def __call__(self, x, y=0.0):
        x, y = np.broadcast_arrays(np.asarray(x, np.float32), np.asarray(y, np.float32))
        xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
        fx, fy = x - xi, y - yi
        fx, fy = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fy * fy * fy * (fy * (fy * 6 - 15) + 10)
        x0, x1, y0, y1 = xi & 255, (xi + 1) & 255, yi & 255, (yi + 1) & 255
        g = self.g
        a = g[y0, x0] * (1 - fx) + g[y0, x1] * fx
        b = g[y1, x0] * (1 - fx) + g[y1, x1] * fx
        return a * (1 - fy) + b * fy


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def path(d, n=60):
    """Points along an SVG path made of absolute M, C, Q, L, H and V."""
    out, pos = [], None
    for cmd, args in re.findall(r'([MCQLHV])([^MCQLHV]*)', d):
        v = [float(x) for x in re.findall(r'-?\d+\.?\d*', args)]
        if cmd == 'M':
            pos = np.array(v[:2]); out.append(pos[None])
        elif cmd == 'H':
            q = np.array([v[0], pos[1]]); out.append(np.linspace(pos, q, n)[1:]); pos = q
        elif cmd == 'V':
            q = np.array([pos[0], v[0]]); out.append(np.linspace(pos, q, n)[1:]); pos = q
        elif cmd == 'L':
            for i in range(0, len(v), 2):
                q = np.array(v[i:i + 2]); out.append(np.linspace(pos, q, n)[1:]); pos = q
        else:
            k = 6 if cmd == 'C' else 4
            for i in range(0, len(v), k):
                p = [pos] + [np.array(v[i + j:i + j + 2]) for j in range(0, k, 2)]
                t = np.linspace(0, 1, n)[1:, None]
                if cmd == 'C':
                    c = (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t ** 2 * p[2] + t ** 3 * p[3]
                else:
                    c = (1 - t) ** 2 * p[0] + 2 * (1 - t) * t * p[1] + t ** 2 * p[2]
                out.append(c); pos = p[-1]
    return np.concatenate(out)


def oval(cx, cy, rx, ry, start=-130, sweep=385, grow=0.03, tilt=0, n=400):
    """One round movement of the hand: it starts at `start` degrees and ends a little outside its own beginning."""
    a = np.radians(np.linspace(start, start + sweep, n))
    r = 1 + grow * np.linspace(-0.5, 0.5, n)
    x, y = rx * r * np.cos(a), ry * r * np.sin(a)
    t = math.radians(tilt)
    return np.stack([cx + x * math.cos(t) - y * math.sin(t), cy + x * math.sin(t) + y * math.cos(t)], 1)


def evenly(pts, step):
    seg = np.hypot(*np.diff(pts, axis=0).T)
    s = np.concatenate([[0], np.cumsum(seg)])
    n = max(3, int(s[-1] / step) + 1)
    q = np.linspace(0, s[-1], n)
    return np.stack([np.interp(q, s, pts[:, 0]), np.interp(q, s, pts[:, 1])], 1), q


def keys(k, t):
    """Smooth curve through (position, value) pairs."""
    k = np.array(k, float)
    i = np.clip(np.searchsorted(k[:, 0], t, side='right') - 1, 0, len(k) - 2)
    f = np.clip((t - k[i, 0]) / (k[i + 1, 0] - k[i, 0]), 0, 1)
    f = f * f * (3 - 2 * f)
    return k[i, 1] * (1 - f) + k[i + 1, 1] * f


# From the shadow between two bristles to the glint on a ridge of paint.
GOLD = np.array([[0x4E, 0x33, 0x0E], [0x9C, 0x6F, 0x24], [0xD2, 0xA2, 0x43], [0xEE, 0xCD, 0x76], [0xFF, 0xF4, 0xD0]], np.float32) / 255


def gold(v):
    v = np.clip(v, 0, 1) * (len(GOLD) - 1)
    i = np.minimum(v.astype(int), len(GOLD) - 2)
    f = (v - i)[..., None]
    return GOLD[i] * (1 - f) + GOLD[i + 1] * f


class Sheet:
    def __init__(self, k=2.0, units=1080):
        self.k, self.n = k, int(units * k)
        self.rgb = np.zeros((self.n, self.n, 3), np.float32)
        self.a = np.zeros((self.n, self.n), np.float32)
        self.grain = Noise(7)

    def stroke(self, pts, w, dry=((0, 0), (1, 0)), seed=1, wobble=1.6, bristle=1.35, light=1.0, entry=1.0):
        """pts: path in units; w: (position, width) pairs; dry: (position, 0..1) pairs."""
        k = self.k
        ns = Noise(seed)
        pts, _ = evenly(np.asarray(pts, float), 1.0)
        n = len(pts)
        # The hand is never perfectly steady: a slow drift and a small tremor.
        s = np.arange(n, dtype=np.float32)
        t = s / (n - 1)
        tan = np.gradient(pts, axis=0); tan /= np.maximum(np.hypot(*tan.T), 1e-6)[:, None]
        nor = np.stack([-tan[:, 1], tan[:, 0]], 1)
        calm = np.clip(np.minimum(s, n - 1 - s) / 30, 0, 1)
        drift = (ns(s / 130, 3.3) - 0.5) * 2 * wobble * 1.5 + (ns(s / 40, 9.1) - 0.5) * 2 * wobble * 0.18
        pts = pts + nor * (drift * calm)[:, None]
        pts, s = evenly(pts, 0.5 / k * 1.2)
        n = len(pts); L = s[-1]; t = s / L
        lead = 0
        if entry:
            # The tip of the brush touches down first, up and to the left of the line, and then the belly is pressed on.
            w0 = float(keys(w, np.array([0.0]))[0])
            d0 = pts[min(8, n - 1)] - pts[0]; d0 = d0 / max(np.hypot(*d0), 1e-6)
            n0 = np.array([-d0[1], d0[0]]); n0 = n0 * (1 if n0 @ np.array([-.75, -1.0]) > 0 else -1)
            a, b = pts[0] - d0 * w0 * .75 * entry + n0 * w0 * .42 * entry, pts[0] + n0 * w0 * .10
            q = np.linspace(0, 1, 40)[:, None]
            pre, _ = evenly((1 - q) ** 2 * a + 2 * (1 - q) * q * b + q ** 2 * pts[0], 0.5 / k * 1.2)
            lead = len(pre) - 1
            pts = np.concatenate([pre[:-1], pts]); n = len(pts)
            t = np.concatenate([np.zeros(lead), t]); s = np.arange(n) * (0.5 / k * 1.2)
        tan = np.gradient(pts, axis=0)
        tan = np.stack([np.convolve(np.pad(tan[:, i], 6, mode='edge'), np.ones(13) / 13, 'valid') for i in (0, 1)], 1)
        tan /= np.maximum(np.hypot(*tan.T), 1e-6)[:, None]
        nor = np.stack([-tan[:, 1], tan[:, 0]], 1)
        width = keys(w, t) * (1 + 0.22 * (ns(s / 95, 21.7) - 0.5) + 0.08 * (ns(s / 30, 33.1) - 0.5))
        if lead:
            width[:lead] *= 0.12 + 0.88 * np.linspace(0, 1, lead) ** 0.7
        half = np.maximum(width / 2, 0.25)
        dryness = keys(dry, t)
        size = max(1, int(26 / (0.5 / k * 1.2)))
        for c in range(0, n - 1, size):
            i0, i1 = max(0, c - 2), min(n, c + size + 2)
            self._part(pts[i0:i1], tan[i0:i1], nor[i0:i1], s[i0:i1], half[i0:i1], dryness[i0:i1], ns, bristle, light, i0 == 0, i1 == n)

    def _part(self, P, T, N, s, h, dry, ns, bristle, light, first, last):
        k = self.k
        m = h.max() * 1.35 + 2 / k
        x0, y0 = np.floor((P.min(0) - m) * k).astype(int); x1, y1 = np.ceil((P.max(0) + m) * k).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, self.n), min(y1, self.n)
        if x0 >= x1 or y0 >= y1:
            return
        gx, gy = np.meshgrid((np.arange(x0, x1) + 0.5) / k, (np.arange(y0, y1) + 0.5) / k)
        dx = gx[..., None] - P[:, 0].astype(np.float32); dy = gy[..., None] - P[:, 1].astype(np.float32)
        far = np.sqrt(dx * dx + dy * dy)
        i = (far - h.astype(np.float32)).argmin(-1)
        d = np.take_along_axis(far, i[..., None], -1)[..., 0]
        ex, ey = gx - P[i, 0], gy - P[i, 1]
        along = ex * T[i, 0] + ey * T[i, 1]
        across = ex * N[i, 0] + ey * N[i, 1]
        side = np.sign(across)
        step = 1.0 / k
        keep = np.ones_like(d, bool)
        if not first: keep &= ~((i <= 0) & (along < -step))
        if not last: keep &= ~((i >= len(P) - 1) & (along > step))
        si, hi, dr = s[i], h[i], dry[i]
        u = side * d / hi                                   # -1 … 1 across the brush
        # Ragged edges, different on each side, rougher where the brush is dry.
        slow = (ns(si / 38, 40 + side * 3) - 0.5) * 1.6 + (ns(si / 13, 50 + side * 3) - 0.5) * 0.35     # units, always there
        fast = (ns(si / 6, 60 + side * 3) - 0.5) * 1.3 + (ns(si / 2.4, 70 + side * 3) - 0.5) * 0.7     # units, only when dry
        edge = np.maximum(1 + (slow + fast * dr) / np.maximum(hi, 1.6), 0.2)
        aa = 0.75 / (k * hi)
        core = smooth(1 + aa, 1 - aa, np.abs(u) / edge)
        # A few hairs of the brush stray outside the line where it is dry.
        hair = smooth(1.42 + aa, 1.36 - aa, np.abs(u)) * smooth(0.74, 0.80, ns(si / 45, u * np.maximum(hi, 3.0) / 0.8 + 210)) * smooth(0.22, 0.5, dr)
        core = np.maximum(core, hair)
        # Bristles: long streaks along the stroke, fine across it.
        sb = si + np.clip(along, -hi, hi)                    # streaks keep running straight past both ends
        b = across / hi * np.maximum(hi, 3.0) / bristle
        streak = 0.58 * ns(sb / 85, b + 90) + 0.42 * ns(sb / 26, b * 1.8 + 150)
        grain = 0.6 * self.grain(gx / 1.7, gy / 1.7) + 0.4 * self.grain(gx / 0.8 + 50, gy / 0.8)
        q = np.clip((0.78 * streak + 0.22 * grain - 0.5) * 2.0 + 0.5, 0, 1)
        dd = np.clip(dr + 0.45 * dr * smooth(0.4, 1.0, np.abs(u)), 0, 1.1)
        th = -0.2 + 0.98 * dd
        alpha = core * smooth(th - 0.1, th + 0.1, q) * keep
        # Relief: light from the upper left falls on the ridges of paint.
        lit = -(N[i, 0] * 0.6 + N[i, 1] * 0.8)
        ridge = 0.6 * (ns(sb / 85, b + 90) - ns(sb / 85, b + 90.45)) + 0.4 * (ns(sb / 26, b * 1.8 + 150) - ns(sb / 26, b * 1.8 + 150.5))
        v = 0.64 + 0.75 * ridge * np.where(np.abs(lit) < 0.25, 0.25 * np.sign(lit + 1e-6), lit) + 0.16 * (streak - 0.5)
        v += 0.14 * (ns(si / 150, 200) - 0.5)
        v += 0.17 * (1 - (gx + gy) / 1080) * light          # a little brighter towards the upper left
        v -= 0.10 * np.abs(u) ** 3
        col = gold(v)
        A, C = self.a[y0:y1, x0:x1], self.rgb[y0:y1, x0:x1]
        on = alpha > A * 0.999                               # the newest paint lies on top
        C[:] = np.where(on[..., None], col, C)
        self.a[y0:y1, x0:x1] = np.maximum(A, alpha)
