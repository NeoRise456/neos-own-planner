/**
 * The foot's NEO PLANNER, drawn with the logo's squares: scattered until you get there, and near
 * the pointer they take a task's color.
 */
import { TONES } from "../day";
import { clamp, ease, moves, onceSeen, play, prepare } from "./motion";

/** Each letter is 5 squares wide and 7 tall, like the logo's P. */
const LETTERS: Record<string, string> = {
  N: "10001 11001 10101 10011 10001 10001 10001",
  E: "11111 10000 10000 11110 10000 10000 11111",
  O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000",
  L: "10000 10000 10000 10000 10000 10000 11111",
  A: "01110 10001 10001 11111 10001 10001 10001",
  R: "11110 10001 10001 11110 10100 10010 10001",
};
/** Squares across PLANNER, less the last gap. The CSS lines the links up with the same number. */
const ACROSS = 40.8;
const LINE = 8.2;

interface Square {
  x: number;
  y: number;
  /** Where it starts, how it's turned, and how late it leaves. */
  fromX: number;
  fromY: number;
  turn: number;
  late: number;
  tone: string;
  heat: number;
}

const squares: Square[] = [];
const scatter = (seed: number) => {
  const v = Math.sin(squares.length * seed) * 43758.545;
  return v - Math.floor(v);
};
["NEO", "PLANNER"].forEach((word, line) =>
  [...word].forEach((letter, n) =>
    LETTERS[letter]!.split(" ").forEach((row, y) =>
      [...row].forEach((on, x) => {
        if (on === "0") return;
        squares.push({
          x: n * 6 + x,
          y: line * LINE + y,
          fromX: scatter(12.99) * 40,
          fromY: scatter(78.23) * 14.4,
          turn: (scatter(37.7) - 0.5) * 2.4,
          late: scatter(4.14),
          tone: TONES[Math.floor(scatter(9.7) * TONES.length)]!,
          heat: 0,
        });
      }),
    ),
  ),
);

const canvas = document.querySelector<HTMLCanvasElement>("#name")!;
let settled = moves ? 0 : 1;
const pointer = { x: -99, y: -99 };
let warming = false;

function paint() {
  const width = canvas.clientWidth;
  if (!width) return;
  const g = prepare(canvas, width, canvas.clientHeight);
  const unit = width / ACROSS;
  const size = unit * 0.8;
  for (const s of squares) {
    const there = ease(clamp(settled * 1.7 - s.late * 0.7));
    g.save();
    g.translate((s.fromX + (s.x - s.fromX) * there) * unit + size / 2, (s.fromY + (s.y - s.fromY) * there) * unit + size / 2);
    g.rotate(s.turn * (1 - there));
    g.globalAlpha = 0.3 + 0.7 * there;
    g.fillStyle = "#f5f5f5";
    g.fillRect(-size / 2, -size / 2, size, size);
    if (s.heat > 0) {
      g.globalAlpha = s.heat;
      g.fillStyle = s.tone;
      g.fillRect(-size / 2, -size / 2, size, size);
    }
    g.restore();
  }
}

function warm() {
  warming = false;
  for (const s of squares) {
    const near = clamp(1.6 - Math.hypot(s.x + 0.4 - pointer.x, s.y + 0.4 - pointer.y) / 2.6);
    const heat = Math.max(near, s.heat * 0.95);
    if (Math.abs(heat - s.heat) > 0.001) warming = true;
    s.heat = heat > 0.02 ? heat : 0;
  }
  paint();
  if (warming) requestAnimationFrame(warm);
}

new ResizeObserver(paint).observe(canvas);

if (moves) {
  onceSeen(canvas, 0.45, () =>
    play(1700, (t) => {
      settled = t;
      if (!warming) paint();
    }),
  );
  const follow = (x: number, y: number) => {
    pointer.x = x;
    pointer.y = y;
    if (warming) return;
    warming = true;
    requestAnimationFrame(warm);
  };
  canvas.addEventListener("pointermove", (e) => {
    const box = canvas.getBoundingClientRect();
    const unit = box.width / ACROSS;
    follow((e.clientX - box.left) / unit, (e.clientY - box.top) / unit);
  });
  canvas.addEventListener("pointerleave", () => follow(-99, -99));
}
