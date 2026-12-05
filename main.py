#!/usr/bin/env python3
"""
INFINITE - an endless journey through the void.

Una pieza de ASCII art generativo: una escalera colosal suspendida en el vacio,
una figura diminuta que la recorre y una puerta de luz al final.
Todo (estrellas, planetas, escalones, figura, puerta) son caracteres.

    pip install -r requirements.txt
    python main.py          (ESC o cerrar la ventana para salir)
"""
import math
import sys

import numpy as np
import pygame

# --------------------------------------------------------------------------- #
#  Parametros
# --------------------------------------------------------------------------- #
FPS = 40
ROWS = 76                     # filas de caracteres objetivo
NL = 26                       # niveles de gris (0 = negro)
LEVELS = [0] + [int(30 + (255 - 30) * (i / (NL - 2)) ** 1.05) for i in range(NL - 1)]
RAMP = " .,:;-=+*xX#%@"       # densidad creciente
CHARS = RAMP + "'`|_/\\!iINFTE"
CI = {c: i for i, c in enumerate(CHARS)}
RAMP_I = np.array([CI[c] for c in RAMP], dtype=np.int16)
NR = len(RAMP)

# escalera (unidades arbitrarias)
S = dict(W=7.0, d=1.30, r=0.55, B=2.6, N=44)
S["nc"] = S["N"] + 5
ZW = (S["N"] + 4) * S["d"]            # plano del monolito
YP = S["N"] * S["r"]                  # altura del rellano
DW, DH = 2.7, 10.5                     # puerta (semi-ancho, alto total)
WM, HM = DW + 1.2, DH + 1.0            # marco de piedra
DOOR = np.array([0.0, YP + DH * 0.45, ZW])
STEPS_FIG = (17.0, 38.0)               # peldanos que recorre la figura
SUN = np.array([-0.35, 0.85, -0.25]); SUN /= np.linalg.norm(SUN)


def ramp_idx(v):
    return RAMP_I[np.clip((v * NR).astype(np.int16), 0, NR - 1)]


# --------------------------------------------------------------------------- #
#  Ruido
# --------------------------------------------------------------------------- #
def hash01(a, b, seed=0):
    a = np.asarray(a, np.int64); b = np.asarray(b, np.int64)
    h = (a * 374761393 + b * 668265263 + seed * 2246822519) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h ^= h >> 16
    return (h & 0xFFFF).astype(np.float32) / 65535.0


def vnoise(x, y, seed=0, period=None):
    x0 = np.floor(x); y0 = np.floor(y)
    fx = (x - x0).astype(np.float32); fy = (y - y0).astype(np.float32)
    ix = x0.astype(np.int64); iy = y0.astype(np.int64)
    jx = ix + 1
    if period:
        ix = ix % period; jx = jx % period
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
    a = hash01(ix, iy, seed); b = hash01(jx, iy, seed)
    c = hash01(ix, iy + 1, seed); d = hash01(jx, iy + 1, seed)
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(x, y, seed=0, octaves=4, period=None):
    tot = 0.0; amp = 0.5; f = 1.0
    for o in range(octaves):
        p = period * int(f) if period else None
        tot = tot + amp * vnoise(x * f, y * f, seed + o * 17, p)
        amp *= 0.5; f *= 2.0
    return tot / (1 - 0.5 ** octaves) * 0.5 * 2 / 1.0 * 0.5 + 0.0


def make_texture(kind, seed):
    th, tw = 96, 192
    lon = np.linspace(0, 8, tw, endpoint=False)[None, :] * np.ones((th, 1))
    lat = np.linspace(-1, 1, th)[:, None] * np.ones((1, tw))
    if kind == "gas":
        w = fbm(lon * 0.7, lat * 2.0, seed, 4, period=6) * 2
        v = 0.5 + 0.5 * np.sin(lat * 11.0 + w * 5.0) * 0.8 + (w - 0.5) * 0.4
    else:
        v = fbm(lon * 1.6, lat * 3.2, seed, 5, period=13) * 2.0
        v = np.clip((v - 0.2) * 1.4, 0, 1)
    return np.clip(v, 0, 1).astype(np.float32)


# --------------------------------------------------------------------------- #
#  Trazado de la escalera (rayos contra un macizo escalonado)
# --------------------------------------------------------------------------- #
def trace_stair(o, D):
    """Primer impacto de cada rayo con la escalera + rellano. Devuelve t, cara, k.
    caras: 1 huella (superior)  2 contrahuella  3 lateral  4 inferior"""
    ox, oy, oz = o
    W, d, r, B, N, nc = S["W"], S["d"], S["r"], S["B"], S["N"], S["nc"]
    zmax = nc * d
    s = r / d
    dx, dy, dz = D[:, 0], D[:, 1], D[:, 2]
    n = dx.size
    with np.errstate(all="ignore"):
        ix = 1.0 / np.where(np.abs(dx) < 1e-6, 1e-6, dx)
        t1 = (-W - ox) * ix; t2 = (W - ox) * ix
        iz = 1.0 / np.maximum(dz, 1e-4)
        iy = 1.0 / np.where(np.abs(dy) < 1e-6, 1e-6, dy)
    tin = np.maximum(np.maximum(np.minimum(t1, t2), (0 - oz) * iz), 0)
    tout = np.minimum(np.maximum(t1, t2), (zmax - oz) * iz)
    ya = oy + dy * tin - s * (oz + dz * tin)
    yb = oy + dy * tout - s * (oz + dz * tout)
    lo_b, hi_b = -(B + 6 * r), 0.3
    ok = (tin < tout) & ~(((ya > hi_b) & (yb > hi_b)) | ((ya < lo_b) & (yb < lo_b)))
    idx = np.nonzero(ok)[0]
    best = np.full(n, 1e9, np.float32)
    face = np.zeros(n, np.int8)
    kk = np.zeros(n, np.int32)
    a_in, a_out, dya, iza, iya = tin[idx], tout[idx], dy[idx], iz[idx], iy[idx]
    kst = np.clip(np.floor((oz + dz[idx] * a_in) / d), 0, nc - 1).astype(np.int32)
    for i in range(nc + 2):
        if idx.size == 0:
            break
        k = kst + i
        t0 = (k * d - oz) * iza
        t1_ = t0 + d * iza
        ta = np.maximum(t0, a_in); tb = np.minimum(t1_, a_out)
        alive = (ta < tb) & (k < nc)
        hi = np.minimum(k, N) * r; lo = hi - B
        ya = oy + dya * ta; yb = oy + dya * tb
        inside = (ya <= hi) & (ya >= lo)
        top = ~inside & (dya < 0) & (ya > hi) & (yb <= hi)
        bot = ~inside & (dya > 0) & (ya < lo) & (yb >= lo)
        hit = alive & (inside | top | bot)
        if hit.any():
            th = np.where(inside, ta, np.where(top, (hi - oy) * iya, (lo - oy) * iya))
            f = np.where(inside, np.where(ta <= t0 + 1e-5, 2, 3), np.where(top, 1, 4))
            gi = idx[hit]
            best[gi] = th[hit]; face[gi] = f[hit]; kk[gi] = k[hit]
        keep = alive & ~hit
        if not keep.all():
            idx, a_in, a_out, dya, iza, iya, kst = (idx[keep], a_in[keep], a_out[keep],
                                                    dya[keep], iza[keep], iya[keep], kst[keep])
    return best, face, kk


# --------------------------------------------------------------------------- #
#  Aplicacion
# --------------------------------------------------------------------------- #
class App:
    def __init__(self, size=None):
        try:                                   # nitidez en Windows con escalado
            import ctypes
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass
        pygame.init()
        pygame.display.set_caption("INFINITE")
        if size is None:
            self.screen = pygame.display.set_mode((0, 0), pygame.FULLSCREEN)
            pygame.mouse.set_visible(False)
        else:
            self.screen = pygame.display.set_mode(size)
        self.clock = pygame.time.Clock()
        self.time = 0.0
        self.rows = ROWS
        self.ms = 20.0
        self.layout()

    # ----- rejilla de caracteres
    def layout(self):
        sw, sh = self.screen.get_size()
        names = "consolas,dejavusansmono,menlo,couriernew,liberationmono,monospace"
        size = max(7, int(round(sh / self.rows / 1.17)))
        self.font = pygame.font.SysFont(names, size)
        self.cw, self.chh = self.font.size("M")[0], self.font.get_height()
        self.C, self.R = sw // self.cw, sh // self.chh
        self.ox = (sw - self.C * self.cw) // 2
        self.oy = (sh - self.R * self.chh) // 2
        self.build_atlas()
        self.surf8 = pygame.Surface((self.C * self.cw, self.R * self.chh), 0, 8)
        self.surf8.set_palette([(i, i, i) for i in range(256)])
        self.H = self.R * self.chh
        self.Wp = self.C * self.cw
        cols = (np.arange(self.C) + 0.5) * self.cw
        rows = (np.arange(self.R) + 0.5) * self.chh
        X, Y = np.meshgrid(cols, rows)
        self.X, self.Y = X.astype(np.float32), Y.astype(np.float32)
        self.U = (self.X - self.Wp / 2) / self.H
        self.V = (self.H / 2 - self.Y) / self.H
        self.UV = (self.U.reshape(-1), self.V.reshape(-1))
        self.f = 0.95 * min(self.H, self.Wp / 1.55)
        self.build_world()

    def build_atlas(self):
        cw, ch = self.cw, self.chh
        atlas = np.zeros((len(CHARS), NL, ch, cw), np.uint8)
        for i, c in enumerate(CHARS):
            if c == " ":
                continue
            surf = self.font.render(c, True, (255, 255, 255), (0, 0, 0))
            a = pygame.surfarray.array3d(surf)[:, :, 0].T.astype(np.float32) / 255.0
            a = a[:ch, :cw]
            h, w = a.shape
            for lv in range(1, NL):
                atlas[i, lv, :h, :w] = (a * LEVELS[lv]).astype(np.uint8)
        self.atlas = atlas

    # ----- elementos fijos del mundo (estrellas, polvo, planetas)
    def build_world(self):
        R, C = self.R, self.C
        rng = np.random.RandomState(11)
        # polvo galactico: banda diagonal con estructura
        cc, rr = np.meshgrid(np.arange(C), np.arange(R))
        ax = (cc / C - 0.5) * (C * self.cw) / self.H
        ay = (0.5 - rr / R)
        dist = (ay + 0.55 * ax - 0.12)            # distancia a una diagonal suave
        band = np.exp(-(dist / 0.20) ** 2)
        nz = fbm(cc * 0.05, rr * 0.10, 3, 5)
        dens = np.clip(band * (nz * 2.2 - 0.35), 0, 1)
        self.dust_p = (dens * 0.11).astype(np.float32).reshape(-1)
        self.dust_h = hash01(cc.reshape(-1), rr.reshape(-1), 5)
        # estrellas
        n = int(R * C * 0.11)
        cand = rng.rand(n * 3, 2) * [C, R]
        dn = fbm(cand[:, 0] * 0.03, cand[:, 1] * 0.06, 9, 3)
        pick = rng.rand(n * 3) < (0.35 + 1.4 * dn)
        pts = cand[pick][:n]
        m = len(pts)
        self.st_pos = pts.astype(np.float32)
        self.st_b = np.clip(rng.lognormal(-1.55, 0.7, m), 0.10, 1.0).astype(np.float32)
        self.st_ph = rng.rand(m).astype(np.float32) * 6.28
        self.st_sp = (0.15 + rng.rand(m) * 0.5).astype(np.float32)
        self.st_depth = (0.2 + 0.8 * self.st_b).astype(np.float32)
        # planetas: (u, v, radio, tipo, albedo, tilt, anillo, lz)
        a = self.Wp / self.H / 1.78
        self.planets = [
            dict(u=-0.74 * a, v=0.24, R=0.36, kind="gas", seed=2, alb=1.0, tilt=0.35, ring=False, lz=0.10, rot=0.018, par=0.3),
            dict(u=0.62 * a, v=-0.22, R=0.115, kind="rock", seed=5, alb=0.9, tilt=-0.2, ring=False, lz=0.35, rot=0.03, par=0.5),
            dict(u=-0.12 * a, v=0.40, R=0.045, kind="rock", seed=8, alb=0.85, tilt=0.5, ring=False, lz=-0.05, rot=0.05, par=0.4),
            dict(u=0.80 * a, v=0.33, R=0.060, kind="gas", seed=4, alb=0.95, tilt=-0.5, ring=True, lz=0.25, rot=0.02, par=0.6),
            dict(u=-0.42 * a, v=-0.34, R=0.026, kind="rock", seed=12, alb=0.8, tilt=0.0, ring=False, lz=0.20, rot=0.06, par=0.5),
            dict(u=0.20 * a, v=-0.40, R=0.014, kind="rock", seed=15, alb=0.8, tilt=0.0, ring=False, lz=0.0, rot=0.06, par=0.7),
        ]
        for p in self.planets:
            p["tex"] = make_texture(p["kind"], p["seed"])
        self.title = "I N F I N I T E"

    # ----- camara
    def camera(self, t):
        # plano alto y lateral: la escalera cruza el cuadro en diagonal hacia la puerta
        tgt = np.array([0.0, 12 * S["r"], 14 * S["d"]])
        base = np.array([19.3, 29.8, 8.1])
        self.dolly = math.sin(2 * math.pi * t / 140.0)
        cam = tgt + (base - tgt) * (0.64 + 0.03 * self.dolly)
        cam = cam + np.array([0.25 * math.sin(t * 0.07), 0.15 * math.sin(t * 0.05 + 1), 0.0])
        yaw = -0.44 + 0.010 * math.sin(t * 0.11)
        pitch = -0.08 + 0.007 * math.sin(t * 0.083 + 1.0)
        cp, sp, cy, sy = math.cos(pitch), math.sin(pitch), math.cos(yaw), math.sin(yaw)
        fwd = np.array([sy * cp, sp, cy * cp])
        right = np.array([cy, 0.0, -sy])
        up = np.cross(fwd, right)
        return cam, fwd, right, up

    def project(self, P, cam, fwd, right, up):
        rel = P - cam
        zc = rel @ fwd
        return (self.f * (rel @ right) / zc / self.H, self.f * (rel @ up) / zc / self.H, zc)

    # ----- composicion
    def render(self, t, fade):
        R, C = self.R, self.C
        n = R * C
        ch = np.zeros(n, np.int16)
        val = np.zeros(n, np.float32)
        cam, fwd, right, up = self.camera(t)
        du, dv, _ = self.project(DOOR, cam, fwd, right, up)
        sway = (self.dolly * 0.012, self.dolly * 0.004)

        # 1) polvo estelar
        dm = self.dust_h < self.dust_p
        ch[dm] = CI["."]; val[dm] = 0.12 + 0.10 * self.dust_h[dm] / np.maximum(self.dust_p[dm], 1e-3)

        # 2) estrellas (deriva casi imperceptible + parpadeo suave)
        px = (self.st_pos[:, 0] + t * 0.012 * self.st_depth + sway[0] * self.st_depth * 40) % C
        py = (self.st_pos[:, 1] + sway[1] * self.st_depth * 20) % R
        si = (py.astype(np.int32) * C + px.astype(np.int32))
        tw = 1.0 + 0.28 * np.sin(t * self.st_sp + self.st_ph)
        sv = np.clip(self.st_b * tw, 0, 1)
        sch = np.where(sv > 0.78, CI["*"], np.where(sv > 0.55, CI["+"],
              np.where(sv > 0.34, CI[":"], CI["."])))
        ch[si] = sch; val[si] = sv

        # 3) planetas
        for p in self.planets:
            self.draw_planet(p, t, ch, val, du, dv, sway)

        # 4) resplandor de la puerta (sobre el vacio)
        flick = 0.93 + 0.045 * math.sin(t * 1.7) + 0.025 * math.sin(t * 4.3 + 1.0)
        U, V = self.UV
        rx, ry = U - du, V - dv
        rd = np.sqrt(rx * rx + ry * ry)
        ang = np.arctan2(ry, rx)
        rays = 1.0 + 0.30 * np.sin(ang * 9 + 0.6 * np.sin(t * 0.05) + t * 0.01) * np.exp(-rd * 2.5)
        halo = (0.95 * np.exp(-rd / 0.07) + 0.55 * np.exp(-rd / 0.22) + 0.10 * np.exp(-rd / 0.45)) * rays * flick
        jit = (hash01(np.arange(n) % C, np.arange(n) // C, 21) - 0.5) * 0.10
        hv = np.clip(halo + jit * (halo > 0.03), 0, 1)
        m = (hv > 0.045) & (hv > val * 0.9)
        ch[m] = ramp_idx(np.clip(hv[m], 0, 0.999)); val[m] = hv[m]

        # 5) escalera + monolito + puerta
        self.draw_stair(t, cam, fwd, right, up, ch, val, halo, flick)

        # 6) figura humana
        self.draw_figure(t, cam, fwd, right, up, ch, val)

        # 7) titulo discretisimo (solo al inicio)
        ta = min(1.0, max(0.0, (t - 1.2) / 1.5)) * min(1.0, max(0.0, (8.5 - t) / 2.0))
        if ta > 0 and self.R > 12:
            r0 = self.R - 3
            c0 = (self.C - len(self.title)) // 2
            for i, chr_ in enumerate(self.title):
                if chr_ != " ":
                    j = r0 * C + c0 + i
                    ch[j] = CI[chr_]; val[j] = 0.30 * ta

        lv = np.clip((np.clip(val * fade, 0, 1) ** 0.85 * (NL - 1) + 0.5).astype(np.int16), 0, NL - 1)
        lv[(ch > 0) & (lv < 1) & (val > 0.02)] = 1
        lv[ch == 0] = 0
        return ch.reshape(R, C), lv.reshape(R, C)

    def draw_planet(self, p, t, ch, val, du, dv, sway):
        R, C, H, Wp = self.R, self.C, self.H, self.Wp
        cu = p["u"] + sway[0] * p["par"] * 3 + 0.004 * math.sin(t * 0.03 + p["seed"])
        cv = p["v"] + sway[1] * p["par"] * 3 + 0.003 * math.cos(t * 0.027 + p["seed"])
        Rr = p["R"]
        ext = Rr * (2.4 if p["ring"] else 1.12)
        c0 = max(0, int(((cu - ext) * H + Wp / 2) / self.cw)); c1 = min(C, int(((cu + ext) * H + Wp / 2) / self.cw) + 2)
        r0 = max(0, int((H / 2 - (cv + ext) * H) / self.chh)); r1 = min(R, int((H / 2 - (cv - ext) * H) / self.chh) + 2)
        if c0 >= c1 or r0 >= r1:
            return
        sl = (slice(r0, r1), slice(c0, c1))
        u = self.U[sl]; v = self.V[sl]
        dxn = (u - cu) / Rr; dyn = (v - cv) / Rr
        rho2 = dxn * dxn + dyn * dyn
        # luz: procede de la direccion de la puerta
        ldx, ldy = du - cu, dv - cv
        ln = math.hypot(ldx, ldy) + 1e-6
        lz = p["lz"]; k = math.sqrt(max(0.0, 1 - lz * lz))
        L = (ldx / ln * k, ldy / ln * k, lz)
        out_ch = np.zeros(rho2.shape, np.int16); out_v = np.zeros(rho2.shape, np.float32)
        inside = rho2 < 1.0
        nz = np.sqrt(np.clip(1 - rho2, 0, 1))
        I = np.clip((dxn * L[0] + dyn * L[1] + nz * L[2] + 0.08) / 1.08, 0, 1)
        ca, sa = math.cos(p["tilt"]), math.sin(p["tilt"])
        nxr = dxn * ca + dyn * sa; nyr = -dxn * sa + dyn * ca
        lon = np.arctan2(nxr, nz) + t * p["rot"]
        lat = np.arcsin(np.clip(nyr, -1, 1))
        tex = p["tex"]; th, tw = tex.shape
        ti = ((lat / math.pi + 0.5) * (th - 1)).astype(np.int32).clip(0, th - 1)
        tj = ((lon / (2 * math.pi)) * tw).astype(np.int32) % tw
        tv = tex[ti, tj]
        b = p["alb"] * (I ** 0.85) * (0.50 + 0.85 * tv) + 0.022
        b += (1 - nz) ** 3 * I * 0.28
        b = np.clip(b, 0, 1)
        out_v[inside] = b[inside]
        # atmosfera: borde fino y brillante en el lado iluminado
        rho = np.sqrt(rho2)
        rim = (rho >= 1.0) & (rho < 1.07)
        lit_edge = np.clip((dxn * L[0] + dyn * L[1]) / np.maximum(rho, 1e-3), 0, 1) ** 1.5
        rv = 0.55 * lit_edge * (1 - (rho - 1.0) / 0.07)
        rm = rim & (rv > 0.12)
        out_v[rm] = rv[rm]
        solid = inside | rm
        if p["ring"]:
            q = 0.30
            cr, sr = math.cos(-0.42), math.sin(-0.42)
            xr = dxn * cr + dyn * sr; yr = -dxn * sr + dyn * cr
            e = np.sqrt(xr * xr + (yr / q) ** 2)
            rg = (e > 1.35) & (e < 2.15) & ~((e > 1.78) & (e < 1.86))
            band = 0.45 + 0.35 * np.sin(e * 41.0) * 0.5 + 0.25 * np.sin(e * 17.0 + 1.0)
            rvv = np.clip(band * (0.55 + 0.5 * np.clip(xr * L[0] * 0.3 + 0.7, 0, 1)), 0, 1) * 0.95
            front = rg & (yr < 0)
            back = rg & (yr >= 0) & ~inside
            m = back
            out_v[m] = rvv[m]
            m = front
            out_v[m] = rvv[m]
            solid = solid | rg
        out_ch[solid] = ramp_idx(np.clip(out_v[solid], 0, 0.999))
        # la parte oscura del planeta oculta las estrellas pero deja un tenue grano
        dark = inside & (out_v < 0.045)
        grain = hash01(np.arange(rho2.size).reshape(rho2.shape) % 97, r0 + np.arange(rho2.size).reshape(rho2.shape) // 97, 33)
        out_ch[dark & (grain < 0.12)] = CI["."]; out_v[dark & (grain < 0.12)] = 0.10
        ch_s = ch.reshape(R, C)[sl]; val_s = val.reshape(R, C)[sl]
        ch_s[solid] = out_ch[solid]; val_s[solid] = out_v[solid]
        ch_s[dark] = np.where(grain[dark] < 0.12, CI["."], 0); val_s[dark] = np.where(grain[dark] < 0.12, 0.10, 0)

    def draw_stair(self, t, cam, fwd, right, up, ch, val, halo, flick):
        f = self.f
        U, V = self.UV
        Dc = np.stack([U * self.H / f, V * self.H / f, np.ones_like(U)], 1)
        D = (Dc[:, 0:1] * right[None, :] + Dc[:, 1:2] * up[None, :] + Dc[:, 2:3] * fwd[None, :]).astype(np.float32)
        D /= np.linalg.norm(D, axis=1, keepdims=True)
        o = (float(cam[0]), float(cam[1]), float(cam[2]))
        best, face, kk = trace_stair(o, D)
        d, r, N = S["d"], S["r"], S["N"]
        # monolito con la puerta
        with np.errstate(all="ignore"):
            tw_ = (ZW - o[2]) / np.maximum(D[:, 2], 1e-4)
        xw = o[0] + D[:, 0] * tw_; yw = o[1] + D[:, 1] * tw_
        wall = (tw_ < best) & (np.abs(xw) < WM) & (yw > YP) & (yw < YP + HM) & (D[:, 2] > 1e-4)
        face = np.where(wall, 5, face).astype(np.int8)
        best = np.where(wall, tw_, best)
        hit = face > 0
        if not hit.any():
            return
        t_ = best
        x = o[0] + D[:, 0] * t_; y = o[1] + D[:, 1] * t_; z = o[2] + D[:, 2] * t_
        gx, gy, gz = np.floor(x * 3.0), np.floor(y * 3.0), np.floor(z * 3.0)
        grain = 0.94 + 0.12 * hash01(gx * 7 + gz, gy * 5 + gz * 3, 77)
        fog = np.exp(-t_ / 120.0)
        base = np.array([0, 0.58, 0.17, 0.10, 0.02, 0.0], np.float32)[face]
        u = (z % d) / d
        cell = np.clip(base * grain, 0, 1)
        # huellas: degradado y filo luminoso en el borde delantero (nosing)
        top = face == 1
        cell = np.where(top, cell * (1.05 - 0.35 * u) + np.where(u < 0.10, 0.38, 0.0), cell)
        # laterales: estratos horizontales
        side = face == 3
        strata = (np.mod(y, r) < 0.07)
        cell = np.where(side & strata, cell + 0.07, cell)
        hi_k = np.minimum(kk, N) * r
        rimtop = side & ((hi_k - y) < 0.13) & ((hi_k - y) > -0.05)
        cell = np.where(rimtop, cell + 0.55, cell)
        # iluminacion de la puerta sobre la arquitectura
        dd = np.sqrt((x - DOOR[0]) ** 2 + (y - DOOR[1]) ** 2 + (z - DOOR[2]) ** 2)
        facing = np.array([0, 0.95, 0.0, 0.16, 0.0, 0.10], np.float32)[face]
        cell = cell + 1.45 * flick * facing / (1.0 + (dd / 17.0) ** 2)
        # filtro de distancia: evita el moire de los escalones lejanos
        a = np.clip((t_ - 38.0) / 45.0, 0, 1)
        cell = cell * (1 - a) + a * np.where((face == 1) | (face == 2), 0.5 * (cell + 0.12), cell)
        v = np.clip(cell * (0.35 + 0.65 * fog) + halo * 0.12 * ((face == 1) | (face == 3)), 0, 1)
        c = ramp_idx(np.clip(v, 0, 0.999))
        # contrahuellas: trazo vertical
        riser = face == 2
        c = np.where(riser & (v > 0.05) & (v < 0.55), CI["|"], c)
        c = np.where(riser & (v <= 0.05), 0, c)
        c = np.where(side & ~strata & ~rimtop & (v < 0.04), 0, c)
        c = np.where(side & strata & (v > 0.04), CI["-"], c)
        c = np.where(rimtop, CI["_"], c)
        # monolito: grietas verticales tenues y borde iluminado
        wl = face == 5
        if wl.any():
            rim = np.minimum(np.minimum(WM - np.abs(xw), np.abs(xw) * 0 + 99), np.minimum(YP + HM - yw, yw - YP))
            edge = wl & (rim < 0.45)
            vw = 0.035 + 0.10 * (hash01(np.floor(xw * 1.5), np.zeros_like(xw), 4) > 0.8) + np.where(edge, 0.28 * halo * 2, 0)
            v = np.where(wl, np.clip(vw + halo * 0.25, 0, 1), v)
            c = np.where(wl, ramp_idx(np.clip(v, 0, 0.999)), c)
            # puerta: arco luminoso
            ax = np.abs(xw)
            ycen = YP + (DH - DW)
            inside = (ax < DW) & (yw > YP) & ((yw < ycen) | (ax ** 2 + (yw - ycen) ** 2 < DW ** 2))
            out_d = np.maximum(ax - DW, np.maximum(YP - yw, 0)) + 0 * ax
            ring = wl & ~inside & (np.sqrt(np.maximum(ax - DW, 0) ** 2 + np.maximum(yw - ycen, 0) ** 2) < 0.55) & (yw > YP) & (ax < DW + 0.55) & ((yw < ycen) | (ax ** 2 + (yw - ycen) ** 2 < (DW + 0.55) ** 2))
            dm = wl & inside
            core = 1.0 - 0.14 * np.clip(np.sqrt(np.maximum(0, (ax / DW) ** 2)), 0, 1) ** 3
            vdoor = np.clip(core * flick, 0, 1)
            v = np.where(dm, vdoor, np.where(ring, 0.85 * flick, v))
            c = np.where(dm, np.where(vdoor > 0.80, CI["@"], CI["%"]), np.where(ring, CI["#"], c))
        m = hit
        ch[m] = c[m]; val[m] = v[m]

    def draw_figure(self, t, cam, fwd, right, up, ch, val):
        d, r = S["d"], S["r"]
        T = 52.0                              # duracion del ciclo
        p = t % T
        z0, z1 = STEPS_FIG[0] * d, STEPS_FIG[1] * d
        walk = 33.0
        zf = z0 + (z1 - z0) * min(1.0, p / walk)
        alpha = min(1.0, p / 2.5) * min(1.0, max(0.0, (walk + 3.0 - p) / 4.0))
        if alpha <= 0:
            return
        q = zf / d; k = math.floor(q); w = 0.6
        uu = min(1.0, (q - k) / w); sm = uu ** 3 * (uu * (uu * 6 - 15) + 10)
        yb = r * (k - 1 + sm)
        xf = -0.8
        foot = np.array([xf, yb, zf]); head = np.array([xf, yb + 1.9, zf])
        u0, v0, zc = self.project(foot, cam, fwd, right, up)
        u1, v1, _ = self.project(head, cam, fwd, right, up)
        X0 = u0 * self.H + self.Wp / 2; Y0 = self.H / 2 - v0 * self.H
        h = (Y0 - (self.H / 2 - v1 * self.H))
        if h < 8:
            return
        phi = math.pi * q                      # un paso por peldano
        bob = 0.012 * abs(math.sin(phi))
        parts = []

        def cap(a, b_, rad):
            parts.append((a, b_, rad))
        cap((0.0, 0.915 + bob), (0.0, 0.915 + bob), 0.058)                   # cabeza
        cap((0.0, 0.835 + bob), (0.0, 0.565 + bob), 0.072)                   # torso
        for sgn in (-1, 1):
            ps = phi + (0 if sgn > 0 else math.pi)
            lift = max(0.0, math.sin(ps + 1.2))
            fx = sgn * 0.045 + 0.045 * math.sin(ps)
            fy = 0.02 + 0.11 * lift
            hip = (sgn * 0.035, 0.55 + bob)
            knee = ((hip[0] + fx) / 2 + sgn * 0.01, (hip[1] + fy) / 2 + 0.03 * lift)
            cap(hip, knee, 0.042); cap(knee, (fx, fy), 0.036)                # pierna
            hand = (sgn * 0.105 - 0.035 * math.sin(ps) * 0.6, 0.56 + 0.03 * math.cos(ps))
            cap((sgn * 0.085, 0.80 + bob), hand, 0.030)                      # brazo
        half = 0.32 * h
        c0 = max(0, int((X0 - half) / self.cw)); c1 = min(self.C, int((X0 + half) / self.cw) + 2)
        r0 = max(0, int((Y0 - h * 1.08) / self.chh)); r1 = min(self.R, int((Y0 + h * 0.08) / self.chh) + 2)
        if c0 >= c1 or r0 >= r1:
            return
        sl = (slice(r0, r1), slice(c0, c1))
        px = (self.X[sl] - X0) / h; py = (Y0 - self.Y[sl]) / h
        sd = np.full(px.shape, 9.0, np.float32)
        for a, b_, rad in parts:
            ax_, ay_ = a; bx_, by_ = b_
            pax, pay = px - ax_, py - ay_
            bax, bay = bx_ - ax_, by_ - ay_
            hh = np.clip((pax * bax + pay * bay) / max(bax * bax + bay * bay, 1e-6), 0, 1)
            dist = np.hypot(pax - bax * hh, pay - bay * hh) - rad
            sd = np.minimum(sd, dist)
        sdp = sd * h
        unit = self.chh * 0.62
        cov = np.clip(0.5 - sdp / unit, 0, 1)
        ch_s = ch.reshape(self.R, self.C)[sl]; val_s = val.reshape(self.R, self.C)[sl]
        clear = sdp < 1.1 * self.chh
        val_s[clear] *= (1 - alpha * 0.85)
        ch_s[clear & (val_s < 0.04)] = 0
        body = cov > 0.12
        fc = np.where(cov > 0.75, CI["@"], np.where(cov > 0.55, CI["#"], np.where(cov > 0.35, CI["*"],
             np.where(cov > 0.2, CI["+"], CI[":"]))))
        ch_s[body] = fc[body]; val_s[body] = (0.55 + 0.45 * cov[body]) * alpha

    # ----- bucle
    def draw(self, t, fade):
        ch, lv = self.render(t, fade)
        g = self.atlas[ch, lv]
        img = g.transpose(0, 2, 1, 3).reshape(self.R * self.chh, self.C * self.cw)
        pygame.surfarray.blit_array(self.surf8, np.ascontiguousarray(img.T))
        self.screen.fill((0, 0, 0))
        self.screen.blit(self.surf8, (self.ox, self.oy))
        pygame.display.flip()

    def run(self):
        running = True
        while running:
            dt = self.clock.tick(FPS) / 1000.0
            for e in pygame.event.get():
                if e.type == pygame.QUIT or (e.type == pygame.KEYDOWN and e.key == pygame.K_ESCAPE):
                    running = False
            self.time += min(dt, 0.1)
            fade = min(1.0, self.time / 3.0)
            t0 = pygame.time.get_ticks()
            self.draw(self.time, fade)
            ms = pygame.time.get_ticks() - t0
            self.ms += (ms - self.ms) * 0.05
            if self.ms > 42 and self.rows > 44:      # equipo justo: menos caracteres
                self.rows -= 6
                self.ms = 20.0
                self.layout()
        pygame.quit()


def main():
    App().run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
