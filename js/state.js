/* INFINITE — estado compartido de la animación.
 * Anime.js anima estos valores numéricos (intro, ondas, eventos); el renderizador los lee cada frame.
 * Así existe un único bucle de dibujo y ninguna manipulación del DOM durante la animación.
 */
(function (INF) {
  'use strict';
  const { CFG } = INF;

  INF.createState = function () {
    const [TX, TY] = CFG.TILES;
    const tiles = [];
    for (let i = 0; i < TX * TY; i++) tiles.push({ p: 0 });
    const planets = [];
    for (let i = 0; i < 6; i++) planets.push({ p: 0 });
    return {
      time: 0,
      reduced: false,
      master: { fade: 0, rebuild: 1 },           // brillo global / fundido tras redimensionar
      sky: { stars: 0, field: 0, dust: 0 },      // capas de partículas
      tiles,                                      // revelado por regiones (stagger)
      planets,                                    // aparición de cada planeta
      door: { glow: 0, flare: 0 },                // luz de la puerta
      fig: { prog: 0, alpha: 0 },                 // figura humana
      wave: { amp: 0, phase: 0 },                 // ondas convergentes hacia la puerta
      pulse: { r: 0, amp: 0 },                    // anillo de luz que sale de la puerta
      glitch: { amt: 0, y: 0.5, h: 0.08, dir: 1 },// distorsión digital puntual
      title: { a: 1, shimmer: 0 },                // título formado por caracteres (intro)
      cam: { breath: 0 },                         // respiración lenta de la cámara
      ptr: { x: 0, y: 0, nx: 0, ny: 0, strength: 0 },
      flares: [{ i: 0, v: 0 }, { i: 0, v: 0 }, { i: 0, v: 0 }, { i: 0, v: 0 }, { i: 0, v: 0 }, { i: 0, v: 0 }],
      introDone: false,
    };
  };

  /** Estado final (sin intro) para prefers-reduced-motion. */
  INF.finalState = function (S) {
    S.master.fade = 1; S.master.rebuild = 1;
    S.sky.stars = 1; S.sky.field = 1; S.sky.dust = 1;
    for (const t of S.tiles) t.p = 1;
    for (const p of S.planets) p.p = 1;
    S.door.glow = 1; S.door.flare = 0;
    S.fig.prog = 0.45; S.fig.alpha = 1;
    S.wave.amp = 0; S.title.a = 0; S.introDone = true;
  };
})(window.INF = window.INF || {});
