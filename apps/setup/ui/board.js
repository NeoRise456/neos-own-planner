/**
 * The board: a black window made of square cells, with the logo's P lit on it. Installing
 * switches it off and lights it again dot by dot, each in one of the app's tones; when it's
 * done, all of them turn white.
 */
const CELL = 30;
const DOT = 24;
const LOGO = { col: 3, row: 4 };
/** The P in the order a pen would draw it: up the stem, then around the bowl. */
const STROKE = [
  [0, 6], [0, 5], [0, 4], [0, 3], [0, 2], [0, 1], [0, 0], [1, 0], [2, 0], [3, 0], [4, 1], [4, 2], [3, 3], [2, 3], [1, 3],
];
const TONES = [
  "#A8CC8C", "#7EC8C8", "#E59AC2", "#8EC8F8", "#E6CF8F", "#B9A6F0", "#F4B48E", "#F09C9C",
  "#EDE08C", "#96DCC0", "#A6B6F6", "#D8A4E8", "#CBE39A", "#B7DFA0", "#A4B6C4",
];
const OFF = [20, 20, 20];
const WHITE = [245, 245, 245];
const MISSED = [58, 58, 58];

export const DOTS = STROKE.length;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c) => `rgb(${c.map(Math.round).join(" ")})`;
const easeOut = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 4;

export function createBoard(canvas) {
  const ctx = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cols = Math.ceil(innerWidth / CELL);
  const rows = Math.ceil(innerHeight / CELL);
  const pointer = { x: -999, y: -999, on: 0 };
  const dots = STROKE.map(([x, y]) => ({ x: x + LOGO.col, y: y + LOGO.row, from: WHITE, to: WHITE, at: 0, pop: false }));
  const isLogo = new Set(dots.map((d) => `${d.x},${d.y}`));
  let wave = -Infinity;
  let frame = 0;

  const dpr = devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  ctx.scale(dpr, dpr);

  const colour = (dot, now) => mix(dot.from, dot.to, still ? 1 : easeOut((now - dot.at) / 420));

  function square(x, y, size, fill) {
    const gap = (CELL - size) / 2;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x * CELL + gap, y * CELL + gap, size, size, 2);
    ctx.fill();
  }

  function draw(now) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const ring = (now - wave) / 55;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (isLogo.has(`${x},${y}`)) continue;
        // Near the pointer, and where the wave passes, a cell steps up the greys.
        const near = Math.max(0, 1 - Math.hypot((x + 0.5) * CELL - pointer.x, (y + 0.5) * CELL - pointer.y) / 110) * pointer.on;
        const away = Math.abs(Math.hypot(x - LOGO.col - 2, y - LOGO.row - 3) - ring);
        const passing = Math.max(0, 1 - away / 2.2) * Math.max(0, 1 - ring / 26);
        square(x, y, DOT, css(mix([8, 8, 8], [38, 38, 38], Math.max(near * 0.7, passing))));
      }
    }
    for (const dot of dots) {
      const t = dot.pop && !still ? easeOut((now - dot.at) / 420) : 1;
      square(dot.x, dot.y, DOT * (0.45 + 0.55 * t), css(colour(dot, now)));
    }
    const moving = dots.some((d) => now - d.at < 450) || ring < 30;
    frame = moving ? requestAnimationFrame(draw) : 0;
  }
  const redraw = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  function turn(dot, to, delay = 0, pop = false) {
    const change = () => {
      const now = performance.now();
      dot.from = pop ? to : colour(dot, now);
      dot.to = to;
      dot.at = now;
      dot.pop = pop;
      redraw();
    };
    if (delay && !still) setTimeout(change, delay);
    else change();
  }

  if (!still) {
    addEventListener("pointermove", (e) => {
      Object.assign(pointer, { x: e.clientX, y: e.clientY, on: 1 });
      redraw();
    });
    document.documentElement.addEventListener("pointerleave", () => {
      pointer.on = 0;
      redraw();
    });
  }
  redraw();

  return {
    off: () => dots.forEach((d) => turn(d, OFF)),
    light: (i) => turn(dots[i], rgb(TONES[i]), 0, true),
    finish() {
      dots.forEach((d, i) => turn(d, WHITE, i * 35));
      if (!still) wave = performance.now();
      redraw();
    },
    /** What was lit stays, in the grey the app uses for something missed. */
    fail: (lit) => dots.forEach((d, i) => turn(d, i < lit ? MISSED : OFF)),
  };
}
