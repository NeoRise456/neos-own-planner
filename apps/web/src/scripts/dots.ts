/** The cover's board of dots: a few are lit, and the ones near the pointer light up. */
import { TONES } from "../day";
import { clamp, moves, prepare } from "./motion";

const GAP = 20;
const REACH = 4;

const canvas = document.querySelector<HTMLCanvasElement>("#dots")!;
const hero = canvas.parentElement!;
/** How lit each dot near the pointer still is, by "x,y". */
const heat = new Map<string, number>();
let cooling = false;

/** The same number for the same dot every time. */
function chance(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.545;
  return s - Math.floor(s);
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, height: number) {
  const low = (y * GAP) / height;
  const fade = 1 - clamp((low - 0.72) / 0.26);
  const r = chance(x, y);
  const hot = heat.get(`${x},${y}`) ?? 0;
  const lit = low > 0.42 && r > 0.965;
  g.globalAlpha = (lit ? 0.85 : Math.max(hot, 0.5 + low * 0.5)) * fade;
  g.fillStyle = lit || hot > 0.05 ? TONES[Math.floor(r * 9973) % TONES.length]! : "#222";
  g.fillRect(x * GAP + 8, y * GAP + 8, 4, 4);
}

function draw() {
  const width = hero.clientWidth;
  const height = hero.offsetHeight;
  const g = prepare(canvas, width, height);
  for (let y = 0; y * GAP < height; y++) for (let x = 0; x * GAP < width; x++) dot(g, x, y, height);
}

/** Only the dots that are still lit are drawn again: the whole board every frame is slow. */
function cool() {
  const g = canvas.getContext("2d")!;
  const height = hero.offsetHeight;
  for (const [key, hot] of [...heat]) {
    if (hot < 0.06) heat.delete(key);
    else heat.set(key, hot * 0.93);
    const [x, y] = key.split(",").map(Number) as [number, number];
    g.clearRect(x * GAP + 7, y * GAP + 7, 6, 6);
    dot(g, x, y, height);
  }
  cooling = heat.size > 0;
  if (cooling) requestAnimationFrame(cool);
}

new ResizeObserver(draw).observe(hero);

if (moves) {
  hero.addEventListener("pointermove", (e) => {
    const box = canvas.getBoundingClientRect();
    const px = (e.clientX - box.left) / GAP;
    const py = (e.clientY - box.top) / GAP;
    for (let y = Math.floor(py - REACH); y < py + REACH; y++) {
      for (let x = Math.floor(px - REACH); x < px + REACH; x++) {
        const near = 1 - Math.hypot(x + 0.5 - px, y + 0.5 - py) / REACH;
        if (near <= 0 || chance(x, y) < 0.35) continue;
        const key = `${x},${y}`;
        heat.set(key, Math.max(heat.get(key) ?? 0, near));
      }
    }
    if (cooling || heat.size === 0) return;
    cooling = true;
    requestAnimationFrame(cool);
  });
}
