/* INFINITE — configuración compartida (constantes de la composición). */
(function (INF) {
  'use strict';

  const RAMP = ' .,:;-=+*xX#%@';              // densidad creciente
  const CHARS = RAMP + "|_/\\'`";
  const CI = {};
  for (let i = 0; i < CHARS.length; i++) CI[CHARS[i]] = i;

  const NL = 28;                               // niveles de gris (0 = negro)
  const LEVELS = new Uint8Array(NL);
  for (let i = 1; i < NL; i++) LEVELS[i] = Math.round(30 + 225 * Math.pow((i - 1) / (NL - 2), 1.05));

  // Escalera suspendida (unidades de mundo arbitrarias)
  const ST = { W: 7.0, d: 1.30, r: 0.55, B: 2.6, N: 44 };
  ST.nc = ST.N + 5;
  const DOORDIM = { DW: 2.7, DH: 10.5 };
  const FRAME = { WM: DOORDIM.DW + 1.2, HM: DOORDIM.DH + 1.0 };
  const ZW = (ST.N + 4) * ST.d;                // plano del marco de la puerta
  const YP = ST.N * ST.r;                      // altura del rellano
  const DOOR = [0, YP + DOORDIM.DH * 0.45, ZW];

  // Cámara: plano alto y lateral, la escalera cruza el cuadro hacia la puerta
  const CAM = {
    tgt: [0, 12 * ST.r, 14 * ST.d],
    base: [19.3, 29.8, 8.1],
    k: 0.64, yaw: -0.44, pitch: -0.08, lens: 0.95,
  };

  // calidad adaptativa: reduce composición y rejilla gradualmente en equipos lentos
  INF.quality = {
    level: 0, bloom: true, fieldStep: 1, rows: 74,
    set(l) {
      this.level = l;
      this.bloom = l < 1;
      this.fieldStep = l >= 4 ? 2.2 : l >= 2 ? 1.6 : 1;
      this.rows = l >= 5 ? 36 : l >= 4 ? 44 : l >= 3 ? 56 : 74;
    },
  };

  INF.CFG = {
    RAMP, CHARS, CI, NL, LEVELS, ST, DOORDIM, FRAME, ZW, YP, DOOR, CAM,
    FONT: 'ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace',
    TILES: [12, 7],                            // regiones para el stagger de revelado
    FIG_STEPS: [17, 38],                       // peldaños que recorre la figura
    FIG_HEIGHT: 1.9,
  };
})(window.INF = window.INF || {});
