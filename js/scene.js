/* INFINITE — escena ASCII generativa.
 *
 * Construye (una vez por tamaño de ventana) las capas estáticas de la composición:
 *   - escalera suspendida + marco/puerta, trazadas con rayos analíticos
 *   - resplandor de la puerta sobre el vacío
 *   - polvo estelar
 * y expone generadores dinámicos baratos: planetas (rotación lenta) y figura humana.
 * Todo son datos por celda; el renderizador los dibuja como caracteres.
 */
(function (INF) {
  'use strict';
  const { CFG, noise } = INF;
  const { ST, DOORDIM, FRAME, ZW, YP, DOOR, CAM, CI } = CFG;
  const { hash2, fbm } = noise;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const figureCaps = new Float64Array(40);

  // tipos de celda de la capa de arquitectura
  const K = { RAMP: 0, RISER: 1, SIDE: 2, STRATA: 3, RIM: 4, CORE: 5, RING: 6, WALL: 7 };

  // --------------------------------------------------------------------------
  //  Trazado analítico: macizo escalonado con rellano  (cara: 1 huella, 2 contrahuella,
  //  3 lateral, 4 inferior)
  // --------------------------------------------------------------------------
  const hit = { t: 0, face: 0, k: 0 };
  function traceStair(ox, oy, oz, dx, dy, dz) {
    const W = ST.W, d = ST.d, r = ST.r, B = ST.B, N = ST.N, nc = ST.nc;
    const s = r / d, zmax = nc * d;
    const ix = 1 / (Math.abs(dx) < 1e-6 ? (dx < 0 ? -1e-6 : 1e-6) : dx);
    const t1 = (-W - ox) * ix, t2 = (W - ox) * ix;
    const iz = 1 / Math.max(dz, 1e-4);
    const tin = Math.max(Math.min(t1, t2), (0 - oz) * iz, 0);
    const tout = Math.min(Math.max(t1, t2), (zmax - oz) * iz);
    if (!(tin < tout)) return 0;
    const ya = oy + dy * tin - s * (oz + dz * tin);
    const yb = oy + dy * tout - s * (oz + dz * tout);
    const loB = -(B + 6 * r), hiB = 0.3;
    if ((ya > hiB && yb > hiB) || (ya < loB && yb < loB)) return 0;
    const iy = 1 / (Math.abs(dy) < 1e-6 ? (dy < 0 ? -1e-6 : 1e-6) : dy);
    let k = Math.floor((oz + dz * tin) / d);
    k = k < 0 ? 0 : k > nc - 1 ? nc - 1 : k;
    for (; k < nc; k++) {
      const t0 = (k * d - oz) * iz, t1c = t0 + d * iz;
      const ta = Math.max(t0, tin), tb = Math.min(t1c, tout);
      if (!(ta < tb)) { if (t1c >= tout) break; continue; }
      const hi = Math.min(k, N) * r, lo = hi - B;
      const yA = oy + dy * ta, yB = oy + dy * tb;
      let face = 0, th = 0;
      if (yA <= hi && yA >= lo) { face = ta <= t0 + 1e-5 ? 2 : 3; th = ta; }
      else if (dy < 0 && yA > hi && yB <= hi) { face = 1; th = (hi - oy) * iy; }
      else if (dy > 0 && yA < lo && yB >= lo) { face = 4; th = (lo - oy) * iy; }
      if (face) { hit.t = th; hit.face = face; hit.k = k; return face; }
    }
    return 0;
  }

  // --------------------------------------------------------------------------
  //  Construcción de la escena
  // --------------------------------------------------------------------------
  function build(W, H, dpr, measureFn) {
    const chh = clamp(Math.round(H / INF.quality.rows), 9, 28);
    const cw = measureFn(chh);
    const C = Math.max(20, Math.floor(W / cw)), R = Math.max(12, Math.floor(H / chh));
    const Wp = C * cw, Hp = R * chh;
    const ox = (W - Wp) / 2, oy = (H - Hp) / 2;
    const N = C * R;
    const lens = CAM.lens * Math.min(Hp, Wp / 1.55);

    // cámara
    const cam = [0, 0, 0];
    for (let i = 0; i < 3; i++) cam[i] = CAM.tgt[i] + (CAM.base[i] - CAM.tgt[i]) * CAM.k;
    const cp = Math.cos(CAM.pitch), sp = Math.sin(CAM.pitch), cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw);
    const fwd = [sy * cp, sp, cy * cp], right = [cy, 0, -sy], up = cross(fwd, right);

    function project(P) {
      const rel = [P[0] - cam[0], P[1] - cam[1], P[2] - cam[2]];
      const zc = rel[0] * fwd[0] + rel[1] * fwd[1] + rel[2] * fwd[2];
      const xc = rel[0] * right[0] + rel[1] * right[1] + rel[2] * right[2];
      const yc = rel[0] * up[0] + rel[1] * up[1] + rel[2] * up[2];
      return { u: (lens * xc / zc) / Hp, v: (lens * yc / zc) / Hp, z: zc };
    }
    const door = project(DOOR);
    const cellU = (c) => ((c + 0.5) * cw - Wp / 2) / Hp;
    const cellV = (r) => (Hp / 2 - (r + 0.5) * chh) / Hp;

    // ---- planetas (definición; el sombreado es dinámico) ----------------------
    const a = Wp / Hp / 1.78;
    const defs = [
      { u: -0.74 * a, v: 0.24, R: 0.36, kind: 'gas', seed: 2, alb: 1.0, tilt: 0.35, ring: false, lz: 0.10, rot: 0.018, par: 0.3 },
      { u: 0.62 * a, v: -0.22, R: 0.115, kind: 'rock', seed: 5, alb: 0.9, tilt: -0.2, ring: false, lz: 0.35, rot: 0.03, par: 0.5 },
      { u: -0.12 * a, v: 0.40, R: 0.045, kind: 'rock', seed: 8, alb: 0.85, tilt: 0.5, ring: false, lz: -0.05, rot: 0.05, par: 0.4 },
      { u: 0.80 * a, v: 0.33, R: 0.060, kind: 'gas', seed: 4, alb: 0.95, tilt: -0.5, ring: true, lz: 0.25, rot: 0.02, par: 0.6 },
      { u: -0.42 * a, v: -0.34, R: 0.026, kind: 'rock', seed: 12, alb: 0.8, tilt: 0.0, ring: false, lz: 0.20, rot: 0.06, par: 0.5 },
      { u: 0.20 * a, v: -0.40, R: 0.014, kind: 'rock', seed: 15, alb: 0.8, tilt: 0.0, ring: false, lz: 0.0, rot: 0.06, par: 0.7 },
    ];
    const planets = defs.map((p, i) => {
      const ext = p.R * (p.ring ? 2.4 : 1.12);
      const c0 = Math.max(0, Math.floor((p.u - ext) * Hp / cw + C / 2)), c1 = Math.min(C, Math.ceil((p.u + ext) * Hp / cw + C / 2) + 1);
      const r0 = Math.max(0, Math.floor(R / 2 - (p.v + ext) * Hp / chh)), r1 = Math.min(R, Math.ceil(R / 2 - (p.v - ext) * Hp / chh) + 1);
      p.tex = noise.makeTexture(p.kind, p.seed);
      p.box = { c0, c1, r0, r1, w: Math.max(0, c1 - c0), h: Math.max(0, r1 - r0) };
      p.val = new Float32Array(p.box.w * p.box.h);
      p.grain = new Float32Array(p.box.w * p.box.h);
      p.radial = new Float64Array(p.box.w * p.box.h);
      for (let j = 0; j < p.grain.length; j++) p.grain[j] = hash2(j % 97, i * 31 + ((j / 97) | 0), 33);
      for (let j = 0; j < p.box.h; j++) for (let c = 0; c < p.box.w; c++) {
        const x = (c0 + c) * cw - (p.u * Hp + Wp / 2);
        const y = (r0 + j) * chh - (Hp / 2 - p.v * Hp);
        p.radial[j * p.box.w + c] = Math.hypot(x, y) / (p.R * Hp * 1.15);
      }
      p.index = i;
      return p;
    });
    const occupied = new Uint8Array(N);            // celdas ocupadas por planetas (disco)
    for (const p of planets) {
      const { c0, c1, r0, r1 } = p.box;
      for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
        const du = cellU(c) - p.u, dv = cellV(r) - p.v, e = p.ring ? 2.3 : 1.1;
        if (du * du + dv * dv < p.R * p.R * e * e) occupied[r * C + c] = 1;
      }
    }

    // ---- arquitectura: escalera + marco + puerta --------------------------------
    const sIdx = [], sKind = [], sFix = [], sV0 = [], sVd = [], sHc = [], sDd = [], sRnd = [], sRnd2 = [], sTile = [], sFace = [], sRd = [];
    const stairMask = new Uint8Array(N);
    const [TX, TY] = CFG.TILES;
    const d = ST.d, rr = ST.r, Nst = ST.N;
    const ycen = YP + (DOORDIM.DH - DOORDIM.DW);
    const DW = DOORDIM.DW;
    const Du = door.u, Dv = door.v;

    for (let r = 0; r < R; r++) {
      const v = cellV(r);
      for (let c = 0; c < C; c++) {
        const u = cellU(c);
        let dx = u * Hp / lens, dy = v * Hp / lens;
        let Dx = dx * right[0] + dy * up[0] + fwd[0], Dy = dx * right[1] + dy * up[1] + fwd[1], Dz = dx * right[2] + dy * up[2] + fwd[2];
        const nrm = Math.hypot(Dx, Dy, Dz); Dx /= nrm; Dy /= nrm; Dz /= nrm;
        let face = traceStair(cam[0], cam[1], cam[2], Dx, Dy, Dz);
        let t = face ? hit.t : 1e9, kk = hit.k;
        // marco de la puerta (plano vertical al final del rellano)
        const tw = (ZW - cam[2]) / Math.max(Dz, 1e-4);
        let wallHit = false, xw = 0, yw = 0;
        if (Dz > 1e-4 && tw < t) {
          xw = cam[0] + Dx * tw; yw = cam[1] + Dy * tw;
          if (Math.abs(xw) < FRAME.WM && yw > YP && yw < YP + FRAME.HM) { wallHit = true; face = 5; t = tw; }
        }
        if (!face) continue;
        const idx = r * C + c;
        const x = cam[0] + Dx * t, y = cam[1] + Dy * t, z = cam[2] + Dz * t;
        const fog = Math.exp(-t / 120);
        const fm = 0.35 + 0.65 * fog;
        const ddn = Math.hypot(u - Du, v - Dv);
        const rnd = hash2(c, r, 91), rnd2 = hash2(c, r, 17);
        const tile = Math.min(TY - 1, Math.floor(r / R * TY)) * TX + Math.min(TX - 1, Math.floor(c / C * TX));
        let kind = K.RAMP, fix = 0, v0 = 0, vd = 0, hc = 0, rdv = 0;

        if (!wallHit) {
          const grain = 0.94 + 0.12 * hash2(Math.floor(x * 3) * 7 + Math.floor(z * 3), Math.floor(y * 3) * 5 + Math.floor(z * 3) * 3, 77);
          const base = [0, 0.58, 0.17, 0.10, 0.02][face];
          const uu = (z % d) / d;
          let cell = clamp(base * grain, 0, 1);
          let rim = false, strata = false;
          if (face === 1) cell = cell * (1.05 - 0.35 * uu) + (uu < 0.10 ? 0.38 : 0);
          if (face === 3) {
            strata = (y % rr) < 0.07;
            if (strata) cell += 0.07;
            const hiK = Math.min(kk, Nst) * rr;
            rim = (hiK - y) < 0.13 && (hiK - y) > -0.05;
            if (rim) cell += 0.55;
          }
          const dd = Math.hypot(x - DOOR[0], y - DOOR[1], z - DOOR[2]);
          const facing = [0, 0.95, 0.0, 0.16, 0.0][face];
          const dterm = 1.45 * facing / (1 + (dd / 17) * (dd / 17));
          const a = clamp((t - 38) / 45, 0, 1);
          const lod = (face === 1 || face === 2);
          cell = cell * (1 - a) + a * (lod ? 0.5 * (cell + 0.12) : cell);
          v0 = clamp(cell * fm, 0, 1.2); vd = dterm * fm;
          if (face === 2) kind = K.RISER;
          else if (face === 3) kind = rim ? K.RIM : strata ? K.STRATA : K.SIDE;
          if (kind === K.RIM) fix = CI['_'];
        } else {
          // monolito: marco con grietas, arco luminoso y borde iluminado
          const ax = Math.abs(xw);
          const rimd = Math.min(FRAME.WM - ax, FRAME.HM + YP - yw, yw - YP);
          const edge = rimd < 0.45;
          const inside = ax < DW && yw > YP && (yw < ycen || ax * ax + (yw - ycen) * (yw - ycen) < DW * DW);
          const rdx = Math.max(ax - DW, 0), rdy = Math.max(yw - ycen, 0);
          const ring = !inside && Math.hypot(rdx, rdy) < 0.55 && yw > YP && ax < DW + 0.55 &&
            (yw < ycen || ax * ax + (yw - ycen) * (yw - ycen) < (DW + 0.55) * (DW + 0.55));
          if (inside) { kind = K.CORE; rdv = 1 - 0.14 * Math.pow(Math.min(ax / DW, 1), 3); v0 = rdv; }
          else if (ring) { kind = K.RING; fix = CI['#']; v0 = 0.85; }
          else {
            kind = K.WALL;
            v0 = 0.035 + (hash2(Math.floor(xw * 1.5), 0, 4) > 0.8 ? 0.10 : 0);
            hc = 0.25 + (edge ? 0.56 : 0);
          }
        }
        sIdx.push(idx); sKind.push(kind); sFix.push(fix); sV0.push(v0); sVd.push(vd); sHc.push(hc);
        sDd.push(ddn); sRnd.push(rnd); sRnd2.push(rnd2); sTile.push(tile); sFace.push(face); sRd.push(rdv);
        stairMask[idx] = 1;
      }
    }
    const stair = {
      n: sIdx.length,
      idx: Uint32Array.from(sIdx), kind: Uint8Array.from(sKind), fix: Uint8Array.from(sFix),
      v0: Float32Array.from(sV0), vd: Float32Array.from(sVd), hc: Float32Array.from(sHc),
      dd: Float32Array.from(sDd), rnd: Float32Array.from(sRnd), rnd2: Float32Array.from(sRnd2),
      tile: Uint16Array.from(sTile), face: Uint8Array.from(sFace), rd: Float32Array.from(sRd),
    };

    // ---- resplandor de la puerta sobre el vacío ---------------------------------
    const hIdx = [], hHr = [], hAng = [], hRd = [], hJit = [], hRnd = [], hTile = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const idx = r * C + c;
      if (stairMask[idx] || occupied[idx]) continue;
      const rx = cellU(c) - Du, ry = cellV(r) - Dv, rd = Math.hypot(rx, ry);
      const hr = 0.95 * Math.exp(-rd / 0.07) + 0.55 * Math.exp(-rd / 0.22) + 0.10 * Math.exp(-rd / 0.45);
      if (hr < 0.03) continue;
      hIdx.push(idx); hHr.push(hr); hAng.push(Math.atan2(ry, rx)); hRd.push(rd);
      hJit.push((hash2(c, r, 21) - 0.5) * 0.10); hRnd.push(hash2(c, r, 5));
      hTile.push(Math.min(TY - 1, Math.floor(r / R * TY)) * TX + Math.min(TX - 1, Math.floor(c / C * TX)));
    }
    const halo = {
      n: hIdx.length, idx: Uint32Array.from(hIdx), hr: Float32Array.from(hHr), ang: Float32Array.from(hAng),
      rd: Float32Array.from(hRd), jit: Float32Array.from(hJit), rnd: Float32Array.from(hRnd), tile: Uint16Array.from(hTile),
    };

    // ---- polvo estelar (banda diagonal con estructura) -------------------------
    const dIdx = [], dVal = [], dRnd = [], dTile = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const idx = r * C + c;
      if (stairMask[idx] || occupied[idx]) continue;
      const ax = (c / C - 0.5) * Wp / Hp, ay = 0.5 - r / R;
      const dist = ay + 0.55 * ax - 0.12;
      const band = Math.exp(-(dist / 0.20) * (dist / 0.20));
      const nz = fbm(c * 0.05, r * 0.10, 3, 5) * 0.5;
      const dens = clamp(band * (nz * 2.2 - 0.35), 0, 1);
      const p = dens * 0.16;
      const h = hash2(c, r, 5);
      if (h < p) {
        dIdx.push(idx); dVal.push(0.12 + 0.10 * h / Math.max(p, 1e-3)); dRnd.push(hash2(c, r, 61));
        dTile.push(Math.min(TY - 1, Math.floor(r / R * TY)) * TX + Math.min(TX - 1, Math.floor(c / C * TX)));
      }
    }
    const dust = { n: dIdx.length, idx: Uint32Array.from(dIdx), val: Float32Array.from(dVal), rnd: Float32Array.from(dRnd), tile: Uint16Array.from(dTile) };

    return {
      W, H, dpr, C, R, N, cw, ch: chh, Wp, Hp, ox, oy, lens, cam, fwd, right, up, door,
      stair, halo, dust, planets, stairMask, occupied, project,
      cellU, cellV,
    };
  }

  // --------------------------------------------------------------------------
  //  Planetas: sombreado esférico con rotación lenta, luz procedente de la puerta
  // --------------------------------------------------------------------------
  function shadePlanet(sc, p, t) {
    const { C, cw, ch, Wp, Hp } = sc;
    const { c0, r0, w, h } = p.box;
    const out = p.val;
    const Rr = p.R;
    const ldx = sc.door.u - p.u, ldy = sc.door.v - p.v;
    const ln = Math.hypot(ldx, ldy) + 1e-6;
    const k = Math.sqrt(Math.max(0, 1 - p.lz * p.lz));
    const Lx = ldx / ln * k, Ly = ldy / ln * k, Lz = p.lz;
    const ca = Math.cos(p.tilt), sa = Math.sin(p.tilt);
    const tex = p.tex.data, th = p.tex.th, tw = p.tex.tw;
    const cr = Math.cos(-0.42), sr = Math.sin(-0.42);
    for (let j = 0; j < h; j++) {
      const v = (Hp / 2 - (r0 + j + 0.5) * ch) / Hp;
      for (let i = 0; i < w; i++) {
        const u = ((c0 + i + 0.5) * cw - Wp / 2) / Hp;
        const o = j * w + i;
        const dxn = (u - p.u) / Rr, dyn = (v - p.v) / Rr;
        const rho2 = dxn * dxn + dyn * dyn;
        let val = 0;
        if (rho2 < 1) {
          const nz = Math.sqrt(1 - rho2);
          const I = clamp((dxn * Lx + dyn * Ly + nz * Lz + 0.08) / 1.08, 0, 1);
          const nxr = dxn * ca + dyn * sa, nyr = -dxn * sa + dyn * ca;
          const lon = Math.atan2(nxr, nz) + t * p.rot;
          const lat = Math.asin(clamp(nyr, -1, 1));
          const ti = clamp(Math.floor((lat / Math.PI + 0.5) * (th - 1)), 0, th - 1);
          let tj = Math.floor((lon / (2 * Math.PI)) * tw) % tw; if (tj < 0) tj += tw;
          const tv = tex[ti * tw + tj];
          val = clamp(p.alb * Math.pow(I, 0.85) * (0.50 + 0.85 * tv) + 0.022 + Math.pow(1 - nz, 3) * I * 0.28, 0, 1);
          if (val < 0.045) val = p.grain[o] < 0.12 ? 0.10 : 0;         // lado oscuro: tenue grano
        } else {
          const rho = Math.sqrt(rho2);
          if (rho < 1.07) {                                               // atmósfera: borde fino
            const le = Math.pow(clamp((dxn * Lx + dyn * Ly) / rho, 0, 1), 1.5);
            const rv = 0.55 * le * (1 - (rho - 1) / 0.07);
            if (rv > 0.12) val = rv;
          }
        }
        if (p.ring) {                                                     // anillos con huecos
          const xr = dxn * cr + dyn * sr, yr = -dxn * sr + dyn * cr;
          const e = Math.sqrt(xr * xr + (yr / 0.30) * (yr / 0.30));
          if (e > 1.35 && e < 2.15 && !(e > 1.78 && e < 1.86)) {
            const front = yr < 0, back = yr >= 0 && rho2 >= 1;
            if (front || back) {
              const band = 0.45 + 0.35 * Math.sin(e * 41.0) * 0.5 + 0.25 * Math.sin(e * 17.0 + 1.0);
              val = clamp(band * (0.55 + 0.5 * clamp(xr * Lx * 0.3 + 0.7, 0, 1)), 0, 1) * 0.95;
            }
          }
        }
        out[o] = val;
      }
    }
  }

  // --------------------------------------------------------------------------
  //  Figura humana: capsulas con distancia con signo, caminata sincronizada a los peldaños
  // --------------------------------------------------------------------------
  function figure(sc, prog, out) {
    // prog 0..1 a lo largo de los peldaños; out: {cells:[], clear:[]} reutilizado
    out.n = 0; out.cn = 0;
    const { cw, ch, Wp, Hp, C, R } = sc;
    const d = ST.d, r = ST.r;
    const zf = (CFG.FIG_STEPS[0] + (CFG.FIG_STEPS[1] - CFG.FIG_STEPS[0]) * prog) * d;
    const q = zf / d, k = Math.floor(q), w = 0.6;
    const uu = Math.min(1, (q - k) / w);
    const sm = uu * uu * uu * (uu * (uu * 6 - 15) + 10);
    const yb = r * (k - 1 + sm);
    const xf = -0.8;
    const p0 = sc.project([xf, yb, zf]), p1 = sc.project([xf, yb + CFG.FIG_HEIGHT, zf]);
    const X0 = p0.u * Hp + Wp / 2, Y0 = Hp / 2 - p0.v * Hp;
    const h = Y0 - (Hp / 2 - p1.v * Hp);
    out.h = h; out.X0 = X0; out.Y0 = Y0;
    if (h < 8) return;
    const phi = Math.PI * q;
    const bob = 0.012 * Math.abs(Math.sin(phi));
    figureCaps[0] = 0; figureCaps[1] = 0.915 + bob; figureCaps[2] = 0; figureCaps[3] = 0.915 + bob; figureCaps[4] = 0.058;
    figureCaps[5] = 0; figureCaps[6] = 0.835 + bob; figureCaps[7] = 0; figureCaps[8] = 0.565 + bob; figureCaps[9] = 0.072;
    let capCount = 2;
    for (const sgn of [-1, 1]) {
      const ps = phi + (sgn > 0 ? 0 : Math.PI);
      const lift = Math.max(0, Math.sin(ps + 1.2));
      const fx = sgn * 0.045 + 0.045 * Math.sin(ps), fy = 0.02 + 0.11 * lift;
      const hx = sgn * 0.035, hy = 0.55 + bob;
      const kx = (hx + fx) / 2 + sgn * 0.01, ky = (hy + fy) / 2 + 0.03 * lift;
      let o = capCount++ * 5;
      figureCaps[o] = hx; figureCaps[o + 1] = hy; figureCaps[o + 2] = kx; figureCaps[o + 3] = ky; figureCaps[o + 4] = 0.042;
      o = capCount++ * 5;
      figureCaps[o] = kx; figureCaps[o + 1] = ky; figureCaps[o + 2] = fx; figureCaps[o + 3] = fy; figureCaps[o + 4] = 0.036;
      o = capCount++ * 5;
      figureCaps[o] = sgn * 0.085; figureCaps[o + 1] = 0.80 + bob;
      figureCaps[o + 2] = sgn * 0.105 - 0.035 * Math.sin(ps) * 0.6;
      figureCaps[o + 3] = 0.56 + 0.03 * Math.cos(ps); figureCaps[o + 4] = 0.030;
    }
    const half = 0.32 * h;
    const c0 = Math.max(0, Math.floor((X0 - half) / cw)), c1 = Math.min(C, Math.floor((X0 + half) / cw) + 2);
    const r0 = Math.max(0, Math.floor((Y0 - h * 1.08) / ch)), r1 = Math.min(R, Math.floor((Y0 + h * 0.08) / ch) + 2);
    const unit = ch * 0.62;
    for (let rr = r0; rr < r1; rr++) for (let cc = c0; cc < c1; cc++) {
      const px = ((cc + 0.5) * cw - X0) / h, py = (Y0 - (rr + 0.5) * ch) / h;
      let sd = 9;
      for (let i = 0; i < capCount; i++) {
        const o = i * 5;
        const pax = px - figureCaps[o], pay = py - figureCaps[o + 1];
        const bax = figureCaps[o + 2] - figureCaps[o], bay = figureCaps[o + 3] - figureCaps[o + 1];
        const hh = clamp((pax * bax + pay * bay) / Math.max(bax * bax + bay * bay, 1e-6), 0, 1);
        const dist = Math.hypot(pax - bax * hh, pay - bay * hh) - figureCaps[o + 4];
        if (dist < sd) sd = dist;
      }
      const sdp = sd * h;
      const idx = rr * C + cc;
      if (sdp < 1.1 * ch) { out.clearIdx[out.cn] = idx; out.cn++; }
      const cov = clamp(0.5 - sdp / unit, 0, 1);
      if (cov > 0.12) {
        const chr = cov > 0.75 ? CI['@'] : cov > 0.55 ? CI['#'] : cov > 0.35 ? CI['*'] : cov > 0.2 ? CI['+'] : CI[':'];
        out.idx[out.n] = idx; out.chr[out.n] = chr; out.val[out.n] = 0.55 + 0.45 * cov; out.n++;
      }
    }
  }

  INF.scene = { build, shadePlanet, figure, K };
})(window.INF = window.INF || {});
