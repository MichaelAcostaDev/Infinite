#!/usr/bin/env python3
"""
INFINITE - an endless space built with characters.

Escalera ASCII infinita generada matematicamente (ray casting analitico sobre
una escalera periodica) y dibujada solo con caracteres.

    pip install -r requirements.txt
    python main.py

Controles
    Raton X / Y   perspectiva (angulo / inclinacion)      Rueda   zoom
    1 ascendente  2 descendente  3 isometrica               R       nueva composicion
    ESPACIO pausa / reanuda      F pantalla completa        ESC     salir de pantalla completa
    Flechas arriba/abajo: velocidad                         Q       salir
"""
import math
import random
import sys

import numpy as np
import pygame

# --------------------------------------------------------------------------- #
#  Constantes
# --------------------------------------------------------------------------- #
FPS = 60
TARGET_ROWS = 58          # filas de caracteres que intenta mostrar el lienzo
HEADER_H, FOOTER_H = 46, 38
NL = 16                   # niveles de gris (0 = negro absoluto)
LEVELS = [0] + [int(34 + (255 - 34) * i / (NL - 2)) for i in range(NL - 1)]
EYE = 1.15                # altura de los ojos sobre la linea de pendiente

CHARS = " .:-=+*#%@|/\\_!'`,;"
CI = {c: i for i, c in enumerate(CHARS)}


def ramp(s):
    return np.array([CI[c] for c in s], dtype=np.int16)


# superficies
T_NONE, T_FT, T_FR, T_CT, T_CR, T_WL, T_WR, T_POST = range(8)
LIGHT = np.array([0, 1.00, 0.72, 0.34, 0.34, 0.50, 0.38, 1.0], dtype=np.float32)
RAMPS = {
    T_FT: ramp(".:-=+"),       # peldanos (horizontal)
    T_FR: ramp(".:!|#"),       # contrahuellas (vertical)
    T_CT: ramp(".,'`:"),       # techo
    T_CR: ramp(".,'`:"),
    T_WL: ramp(".:;+*"),       # paredes
    T_WR: ramp(".:;+*"),
    T_POST: ramp(":+|#@"),     # barandillas / columnas
}

DEFAULT = dict(W=2.2, H=3.3, d=0.92, rmag=0.42, m=4, fog=15.0, win=1,
               beams=True, roll=1, speed=1.5, cw=0.13)


def make_comp(rng):
    return dict(
        W=rng.uniform(1.7, 3.0), H=rng.uniform(2.9, 4.3), d=rng.uniform(0.75, 1.15),
        rmag=rng.uniform(0.30, 0.50), m=rng.choice([4, 5, 6]),
        fog=rng.uniform(11.0, 19.0), win=rng.choice([0, 1, 1, 2, 3]),
        beams=rng.random() < 0.75, roll=rng.choice([0, 0, 1, 1, 2]),
        speed=rng.uniform(1.1, 2.0), cw=rng.uniform(0.08, 0.2))


# --------------------------------------------------------------------------- #
#  Trazado de rayos: tunel con escalera (perspectiva)
# --------------------------------------------------------------------------- #
def trace_tunnel(o, D, c, r, tmax):
    """Primer impacto de cada rayo con el tunel. Devuelve t, tipo, indice de peldano."""
    ox, oy, oz = o
    dx, dy, dz = D[:, 0], D[:, 1], D[:, 2]
    W, H, d = c["W"], c["H"], c["d"]
    n = dx.shape[0]
    with np.errstate(divide="ignore", invalid="ignore"):
        tw = np.where(np.abs(dx) > 1e-5, (np.sign(dx) * W - ox) / dx, 1e9).astype(np.float32)
        invdy = np.where(np.abs(dy) > 1e-6, 1.0 / dy, 1e9).astype(np.float32)
    t = np.minimum(tw, np.float32(tmax))
    typ = np.where(tw < tmax, np.where(dx > 0, T_WR, T_WL), T_NONE).astype(np.int8)
    kk = np.zeros(n, np.int32)
    invdz = (1.0 / np.maximum(dz, 1e-3)).astype(np.float32)
    k0 = int(math.floor(oz / d))
    for i in range(int(tmax / d) + 4):
        k = k0 + i
        t0 = (k * d - oz) * invdz
        if i and (t0 >= t).all():
            break
        te = np.maximum(t0, 0.0) if i == 0 else t0
        t1 = t0 + d * invdz
        ye = oy + dy * te
        yx = oy + dy * t1
        fk = k * r
        ck = fk + H
        # suelo: contrahuella y huella
        if i:
            m = (ye < fk) & (t0 < t)
            t[m] = t0[m]; typ[m] = T_FR; kk[m] = k
        th = (fk - oy) * invdy
        m = (ye >= fk) & (yx < fk) & (th < t)
        t[m] = th[m]; typ[m] = T_FT; kk[m] = k
        # techo
        if i:
            m = (ye > ck) & (t0 < t)
            t[m] = t0[m]; typ[m] = T_CR; kk[m] = k
        th = (ck - oy) * invdy
        m = (ye <= ck) & (yx > ck) & (th < t)
        t[m] = th[m]; typ[m] = T_CT; kk[m] = k
    return t, typ, kk


def shade_tunnel(o, D, t, typ, kk, c, r):
    """Textura (modulacion de luz), identificador de superficie y huecos."""
    ox, oy, oz = o
    W, H, d, m_ = c["W"], c["H"], c["d"], c["m"]
    L = d * m_
    half = L / 2.0
    s = r / d
    y = oy + D[:, 1] * t
    z = oz + D[:, 2] * t
    x = ox + D[:, 0] * t
    tex = np.ones(t.shape, np.float32)
    ids = typ.astype(np.int32) * 1_000_000 + kk
    void = np.zeros(t.shape, bool)

    # peldanos: carriles que convergen al punto de fuga
    ft = typ == T_FT
    if ft.any():
        lane = np.floor((x[ft] + W) / (2 * W) * 5).astype(np.int32)
        tex[ft] = np.where(lane % 2 == 0, 1.0, 0.72)

    # techo: vigas cada media periodo
    if c["beams"]:
        ce = (typ == T_CT) | (typ == T_CR)
        if ce.any():
            # las contrahuellas caen justo en z = k*d: se desplaza un pelo para que el
            # redondeo no alterne la viga (evita parpadeo)
            u = ((z[ce] + 2e-3 * d) % half) / half
            beam = u < c["cw"]
            tex[ce] = np.where(beam, 2.2, 1.0)
            ids[ce] += beam.astype(np.int32) * 500_000

    # paredes: columnas, huecos, zocalo y cornisa
    wall = (typ == T_WL) | (typ == T_WR)
    if wall.any():
        zw, yw = z[wall], y[wall]
        u = (zw % half) / half
        hp = np.floor(zw / half).astype(np.int32)
        v = yw - s * zw + r / 2.0
        cwid = c["cw"]
        col = u < cwid
        cls = np.zeros(zw.shape, np.int32)
        tw_ = np.ones(zw.shape, np.float32)
        base = (v < 0.38) | (v > H - 0.38)
        cls[base] = 3; tw_[base] = 1.5
        win = c["win"]
        if win:
            wf, vlo, vhi = {1: (0.62, 0.6, H - 0.75), 2: (0.16, 0.45, H - 0.45),
                            3: (0.42, 1.0, H - 1.15)}[win]
            ctr = (cwid + 1.0) / 2.0
            op = (np.abs(u - ctr) < (1.0 - cwid) / 2.0 * wf) & (v > vlo) & (v < vhi)
        else:
            op = np.zeros(zw.shape, bool)
        cls[col] = 1; tw_[col] = 1.9
        cls[op & ~col] = 2
        tex[wall] = tw_
        ids[wall] = typ[wall].astype(np.int32) * 1_000_000 + hp * 8 + cls
        vw = np.zeros(zw.shape, bool); vw[op & ~col] = True
        void[wall] = vw
    return tex, ids, void


# --------------------------------------------------------------------------- #
#  Trazado de rayos: escalera flotante (isometrica, proyeccion ortografica)
# --------------------------------------------------------------------------- #
def trace_iso(O, fwd, c, r, tmax):
    ox, oy, oz = O[:, 0], O[:, 1], O[:, 2]
    dx, dy, dz = fwd
    W, d = c["W"], c["d"]
    s = r / d
    T = abs(r) + 0.22
    n = ox.shape[0]
    inv = [1.0 / v if abs(v) > 1e-6 else 1e9 for v in (dx, dy, dz)]
    cc = r / 2.0 + T / 2.0
    ts = (s * oz - cc - oy) / (dy - s * dz)
    kc = np.floor((oz + dz * ts) / d).astype(np.int32)
    best = np.full(n, 1e9, np.float32)
    face = np.zeros(n, np.int8)       # 1=x 2=y 3=z
    kind = np.zeros(n, np.int8)
    kid = np.zeros(n, np.int32)

    def axis(lo, hi, o, iv):
        a = (lo - o) * iv
        b = (hi - o) * iv
        return np.minimum(a, b), np.maximum(a, b)

    for j in range(-5, 6):
        k = kc + j
        kz = k * d
        yb = k * r
        boxes = (
            (0, -W, W, yb - T, yb, kz, kz + d),
            (1, W - 0.10, W, yb + 0.80, yb + 0.93, kz, kz + d),
            (1, -W, -W + 0.10, yb + 0.80, yb + 0.93, kz, kz + d),
            (2, W - 0.14, W, yb, yb + 0.9, kz, kz + 0.14),
            (2, -W, -W + 0.14, yb, yb + 0.9, kz, kz + 0.14),
        )
        for kd, lx, hx, ly, hy, lz, hz in boxes:
            tnx, tfx = axis(lx, hx, ox, inv[0])
            tny, tfy = axis(ly, hy, oy, inv[1])
            tnz, tfz = axis(lz, hz, oz, inv[2])
            tn = np.maximum(np.maximum(tnx, tny), tnz)
            tf = np.minimum(np.minimum(tfx, tfy), tfz)
            m = (tn < tf) & (tn < best)
            if not m.any():
                continue
            best[m] = tn[m]
            fx = (tnx >= tny) & (tnx >= tnz)
            fy = ~fx & (tny >= tnz)
            f = np.where(fx, 1, np.where(fy, 2, 3)).astype(np.int8)
            face[m] = f[m]; kind[m] = kd; kid[m] = k[m]
    return best, face, kind, kid


def shade_iso(best, face, kind, kid, fwd):
    dx, dy, dz = fwd
    tx = T_WR if dx < 0 else T_WL
    ty = T_FT if dy < 0 else T_CT
    tz = T_FR
    lut = np.array([T_NONE, tx, ty, tz], dtype=np.int8)
    typ = lut[face]
    typ = np.where((kind > 0) & (face > 0), T_POST, typ).astype(np.int8)
    ids = (face.astype(np.int32) * 10_000_000 + kind.astype(np.int32) * 1_000_000
           + (kid + 2000))
    ids[face == 0] = 0
    tex = np.ones(best.shape, np.float32)
    tex[kind > 0] = 0.9
    return typ, ids, tex


# --------------------------------------------------------------------------- #
#  Composicion de caracteres
# --------------------------------------------------------------------------- #
def pick(rmp, val):
    i = np.clip((val * len(rmp)).astype(np.int16), 0, len(rmp) - 1)
    return rmp[i]


def compose(typ, t, ids, tex, void, fog_len, shape, fade, t_off=0.0):
    R, C = shape
    fog = np.exp(-np.clip(t - t_off, 0, None) / fog_len).astype(np.float32)
    solid = (typ != T_NONE)
    val = LIGHT[typ] * tex * fog
    ch = np.zeros(typ.shape, np.int16)
    for T, rmp in RAMPS.items():
        m = typ == T
        if m.any():
            ch[m] = pick(rmp, np.clip(val[m] * 0.85, 0, 0.999))
    ch[val < 0.045] = 0
    ch[void] = 0
    bright = np.clip(val * 1.25, 0, 1) ** 0.75

    # bordes: caracteres de linea donde cambia la superficie
    I = ids.reshape(R, C)
    E = np.zeros((R, C), bool); S = np.zeros((R, C), bool)
    SE = np.zeros((R, C), bool); SW = np.zeros((R, C), bool)
    E[:, :-1] = I[:, :-1] != I[:, 1:]
    S[:-1, :] = I[:-1, :] != I[1:, :]
    SE[:-1, :-1] = I[:-1, :-1] != I[1:, 1:]
    SW[:-1, 1:] = I[:-1, 1:] != I[1:, :-1]
    ech = np.zeros((R, C), np.int16)
    ech[SW] = CI["/"]
    ech[SE] = CI["\\"]
    ech[S] = CI["_"]
    ech[E] = CI["|"]
    ech[E & S] = CI["+"]
    ech[E & ~S & SW & ~SE] = CI["/"]
    ech[E & ~S & SE & ~SW] = CI["\\"]
    ech = ech.reshape(-1)
    edge = (ech > 0) & solid & (fog > 0.11)
    ch[edge] = ech[edge]
    bright = np.where(edge, 0.55 + 0.45 * np.clip(fog * 1.3, 0, 1), bright)
    far = solid & (ch == 0) & (fog > 0.06)
    ch[far] = CI["."]
    lv = np.clip((bright * fade * (NL - 1) + 0.5).astype(np.int16), 0, NL - 1)
    lv[(ch > 0) & (lv < 1)] = 1
    lv[ch == 0] = 0
    return ch.reshape(R, C), lv.reshape(R, C)


# --------------------------------------------------------------------------- #
#  Aplicacion
# --------------------------------------------------------------------------- #
class App:
    MODE_NAMES = {1: "ASCENDENTE", 2: "DESCENDENTE", 3: "ISOMETRICA"}

    def __init__(self):
        pygame.init()
        pygame.display.set_caption("INFINITE")
        self.win_size = (1280, 800)
        self.fullscreen = False
        self.screen = pygame.display.set_mode(self.win_size, pygame.RESIZABLE)
        self.clock = pygame.time.Clock()
        self.rng = random.Random(7)
        self.comp = dict(DEFAULT)
        self.comp_n = 1
        self.mode = 1
        self.sgn = 1.0
        self.r = self.sgn * self.comp["rmag"]
        self.zs = 0.0
        self.time = 0.0
        self.paused = False
        self.speed_mul = 1.0
        self.yaw = self.pitch = 0.0
        self.cam_x = 0.0
        self.zoom = 1.0
        self.zoom_t = 1.0
        self.fade = 0.0
        self.fade_dir = 1
        self.pending = None
        self.ms = 20.0
        self.rows_target = TARGET_ROWS
        self.mouse = (0.0, 0.0)
        self.layout()

    # ----- distribucion / fuente
    def layout(self):
        self.screen = pygame.display.get_surface()
        sw, sh = self.screen.get_size()
        ch_px = (sh - HEADER_H - FOOTER_H) / self.rows_target
        names = "consolas,dejavusansmono,menlo,couriernew,liberationmono,monospace"
        size = max(8, int(round(ch_px / 1.17)))
        self.font = pygame.font.SysFont(names, size)
        self.cw, self.chh = self.font.size("M")[0], self.font.get_height()
        self.C = max(20, sw // self.cw)
        self.R = max(10, (sh - HEADER_H - FOOTER_H) // self.chh)
        self.ox_px = (sw - self.C * self.cw) // 2
        self.oy_px = HEADER_H + (sh - HEADER_H - FOOTER_H - self.R * self.chh) // 2
        self.build_atlas()
        self.surf8 = pygame.Surface((self.C * self.cw, self.R * self.chh), 0, 8)
        self.surf8.set_palette([(i, i, i) for i in range(256)])
        cols = (np.arange(self.C) + 0.5 - self.C / 2.0) * self.cw
        rows = (self.R / 2.0 - (np.arange(self.R) + 0.5)) * self.chh
        px, py = np.meshgrid(cols, rows)
        self.px = px.reshape(-1).astype(np.float32)
        self.py = py.reshape(-1).astype(np.float32)
        self.hc = self.R * self.chh
        self.ui_small = pygame.font.SysFont(names, 13)
        self.ui_title = pygame.font.SysFont(names, 22, bold=True)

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

    # ----- estado
    def request(self, fn):
        if self.pending is None:
            self.pending = fn
            self.fade_dir = -1

    def set_mode(self, m):
        def go():
            self.mode = m
            self.sgn = -1.0 if m == 2 else 1.0
            self.r = self.sgn * self.comp["rmag"]
        if m == self.mode:
            return
        if m != 3 and self.mode != 3:
            self.mode = m
            self.sgn = 1.0 if m == 1 else -1.0   # la escalera se transforma suavemente
        else:
            self.request(go)

    def new_comp(self):
        def go():
            self.comp = make_comp(self.rng)
            self.comp_n += 1
            self.zs = 0.0
            self.r = self.sgn * self.comp["rmag"]
        self.request(go)

    def toggle_fullscreen(self):
        if not self.fullscreen:
            self.win_size = self.screen.get_size()
            size = pygame.display.get_desktop_sizes()[0]
            pygame.display.set_mode(size, pygame.FULLSCREEN)
            self.fullscreen = True
        else:
            pygame.display.set_mode(self.win_size, pygame.RESIZABLE)
            self.fullscreen = False
        self.rows_target = TARGET_ROWS
        self.layout()

    def events(self):
        for e in pygame.event.get():
            if e.type == pygame.QUIT:
                return False
            if e.type == pygame.VIDEORESIZE and not self.fullscreen:
                self.layout()
            elif e.type == pygame.MOUSEWHEEL:
                self.zoom_t = min(3.0, max(0.5, self.zoom_t * (1.1 ** e.y)))
            elif e.type == pygame.KEYDOWN:
                k = e.key
                if k == pygame.K_q:
                    return False
                elif k == pygame.K_SPACE:
                    self.paused = not self.paused
                elif k == pygame.K_r:
                    self.new_comp()
                elif k == pygame.K_1:
                    self.set_mode(1)
                elif k == pygame.K_2:
                    self.set_mode(2)
                elif k == pygame.K_3:
                    self.set_mode(3)
                elif k == pygame.K_f:
                    self.toggle_fullscreen()
                elif k == pygame.K_ESCAPE and self.fullscreen:
                    self.toggle_fullscreen()
                elif k == pygame.K_UP:
                    self.speed_mul = min(4.0, self.speed_mul * 1.25)
                elif k == pygame.K_DOWN:
                    self.speed_mul = max(0.2, self.speed_mul / 1.25)
        return True

    def update(self, dt):
        dt = min(dt, 0.05)
        sw, sh = self.screen.get_size()
        if pygame.mouse.get_focused():
            mx, my = pygame.mouse.get_pos()
            self.mouse = ((mx / sw - 0.5) * 2, (my / sh - 0.5) * 2)
        else:
            self.mouse = (0.0, 0.0)
        self.time += dt
        a = 1 - math.exp(-dt * 5.0)
        c = self.comp
        iso = self.mode == 3
        mx, my = self.mouse
        sway_x = 0.05 * math.sin(self.time * 0.31)
        sway_y = 0.03 * math.sin(self.time * 0.23 + 1.0)
        if iso:
            ty, tp = mx * 0.6 + sway_x, my * 0.28 + sway_y
        else:
            ty, tp = mx * 0.5 + sway_x, -my * 0.32 + sway_y
        self.yaw += (ty - self.yaw) * a
        self.pitch += (tp - self.pitch) * a
        self.cam_x += (mx * c["W"] * 0.22 - self.cam_x) * a
        self.zoom += (self.zoom_t - self.zoom) * (1 - math.exp(-dt * 8))
        self.r += (self.sgn * c["rmag"] - self.r) * (1 - math.exp(-dt * 3.0))
        if not self.paused:
            L = c["d"] * c["m"]
            self.zs = (self.zs + c["speed"] * self.speed_mul * c["d"] * dt) % L
        # fundido entre composiciones
        if self.fade_dir < 0:
            self.fade -= dt / 0.22
            if self.fade <= 0:
                self.fade = 0.0
                if self.pending:
                    self.pending()
                    self.pending = None
                self.fade_dir = 1
        elif self.fade < 1.0:
            self.fade = min(1.0, self.fade + dt / 0.35)

    # ----- dibujo
    def rays_persp(self):
        c = self.comp
        f = self.zoom * 0.8 * self.hc
        d = np.stack([self.px / f, self.py / f, np.ones_like(self.px)], 1)
        s = self.r / c["d"]
        roll = {0: 0.0, 1: 0.09 * math.sin(self.time * 0.27), 2: self.time * 0.12}[c["roll"]]
        pitch = math.atan(s) * 0.9 + self.pitch
        cr, sr = math.cos(roll), math.sin(roll)
        cp, sp = math.cos(pitch), math.sin(pitch)
        cy, sy = math.cos(self.yaw), math.sin(self.yaw)
        Rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
        Rx = np.array([[1, 0, 0], [0, cp, sp], [0, -sp, cp]])
        Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
        M = Ry @ Rx @ Rz
        D = (d @ M.T).astype(np.float32)
        D /= np.linalg.norm(D, axis=1, keepdims=True)
        return D

    def climb(self):
        """Altura de la camara en peldanos: sube suavemente al pasar cada contrahuella
        (periodica: al dar la vuelta de L a 0 la imagen es identica -> bucle sin costura)."""
        q = self.zs / self.comp["d"]
        k = math.floor(q)
        u = min(1.0, (q - k) / 0.85)
        return k - 1 + u * u * u * (u * (u * 6 - 15) + 10)

    def render(self):
        c, R_, C_ = self.comp, self.R, self.C
        iso = self.mode == 3
        r = self.r
        d = c["d"]
        if not iso:
            D = self.rays_persp()
            o = (self.cam_x, EYE + r * self.climb(), self.zs)
            tmax = c["fog"] * 4.0
            t, typ, kk = trace_tunnel(o, D, c, r, tmax)
            tex, ids, void = shade_tunnel(o, D, t, typ, kk, c, r)
            return compose(typ, t, ids, tex, void, c["fog"], (R_, C_), self.fade)
        # isometrica
        az = math.radians(42) + self.yaw
        el = max(0.2, min(1.3, math.radians(33) + self.pitch))
        fwd = np.array([-math.cos(el) * math.sin(az), -math.sin(el), math.cos(el) * math.cos(az)])
        right = np.cross([0, 1, 0], fwd); right /= np.linalg.norm(right)
        up = np.cross(fwd, right)
        scale = (13.0 / self.zoom) / self.hc
        s = r / d
        Cc = np.array([0.0, s * self.zs - r / 2.0, self.zs])
        O = (Cc + right[None, :] * (self.px * scale)[:, None]
             + up[None, :] * (self.py * scale)[:, None]).astype(np.float32)
        best, face, kind, kid = trace_iso(O, tuple(fwd), c, r, 0)
        typ, ids, tex = shade_iso(best, face, kind, kid, tuple(fwd))
        void = np.zeros(best.shape, bool)
        return compose(typ, best, ids, tex, void, c["fog"] * 0.7, (R_, C_), self.fade, t_off=-2.0)

    def draw(self):
        ch, lv = self.render()
        g = self.atlas[ch, lv]
        img = g.transpose(0, 2, 1, 3).reshape(self.R * self.chh, self.C * self.cw)
        pygame.surfarray.blit_array(self.surf8, np.ascontiguousarray(img.T))
        self.screen.fill((0, 0, 0))
        self.screen.blit(self.surf8, (self.ox_px, self.oy_px))
        self.draw_ui()
        pygame.display.flip()

    def draw_ui(self):
        sw, sh = self.screen.get_size()
        title = self.ui_title.render("I N F I N I T E", True, (255, 255, 255))
        self.screen.blit(title, ((sw - title.get_width()) // 2, 10))
        left = self.ui_small.render(f"{self.MODE_NAMES[self.mode]}  /  COMP {self.comp_n:02d}",
                                    True, (110, 110, 110))
        self.screen.blit(left, (16, 16))
        state = "PAUSA" if self.paused else f"x{self.speed_mul:.2f}"
        right = self.ui_small.render(state, True, (110, 110, 110))
        self.screen.blit(right, (sw - right.get_width() - 16, 16))
        full = ("1 ASC   2 DESC   3 ISO   R NUEVA   ESPACIO PAUSA   F PANTALLA COMPLETA   "
                "FLECHAS VELOCIDAD   RATON PERSPECTIVA   RUEDA ZOOM")
        short = "1 ASC  2 DESC  3 ISO  R NUEVA  ESPACIO PAUSA  F PANTALLA  RATON + RUEDA"
        txt = full if self.ui_small.size(full)[0] < sw - 32 else short
        foot = self.ui_small.render(txt, True, (96, 96, 96))
        self.screen.blit(foot, ((sw - foot.get_width()) // 2, sh - FOOTER_H + 10))

    def govern(self, ms):
        """Si el equipo va justo, reduce la resolucion de caracteres automaticamente."""
        self.ms += (ms - self.ms) * 0.05
        if self.ms > 40 and self.rows_target > 30:
            self.rows_target -= 4
            self.ms = 20.0
            self.layout()

    def run(self):
        running = True
        while running:
            dt = self.clock.tick(FPS) / 1000.0
            running = self.events()
            self.update(dt)
            t0 = pygame.time.get_ticks()
            self.draw()
            self.govern(pygame.time.get_ticks() - t0)
        pygame.quit()


def main():
    App().run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
