/**
 * The day that falls into order. The page arrives with it in order (that's what you see with no
 * JavaScript, or with less motion); here the scroll decides how far along it is, 0 to 1.
 */
import { DAY } from "../day";
import { clamp, ease, moves } from "./motion";

const find = <T extends HTMLElement = HTMLElement>(id: string) => document.querySelector<T>(`#${id}`)!;

const minutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
};

function run() {
  const section = find("day");
  const stage = find("stage");
  const board = find("board");
  const rows = [...board.children] as HTMLElement[];
  const cards = rows.map((r) => r.querySelector<HTMLElement>(".card")!);
  const notes = cards.map((c) => c.querySelector<HTMLElement>("em"));
  const [before, after, clock, count] = [find("before"), find("after"), find("clock"), find("count")];
  const doneAt = DAY.map((t) => minutes(t.done));

  let box = { width: 0, height: 0, card: 0, left: 0, tops: [0], full: 0, small: 0 };
  const measure = () => {
    const left = cards[0]!.offsetLeft;
    const full = board.clientWidth - left;
    box = {
      width: board.clientWidth,
      height: board.clientHeight,
      card: cards[0]!.offsetHeight,
      left,
      tops: rows.map((r) => r.offsetTop + 5),
      full,
      small: Math.min(full, Math.max(230, board.clientWidth * 0.29)),
    };
  };

  function draw(p: number) {
    DAY.forEach((task, i) => {
      const start = 0.1 + task.order * 0.05;
      const fall = ease(clamp((p - start) / 0.13));
      const tilt = 1 - clamp((p - start - 0.05) / 0.13) ** 2;
      const grown = ease(clamp((p - start - 0.06) / 0.1));
      const card = cards[i]!.style;
      const dx = (task.x * (box.width - box.small) - box.left) * (1 - fall);
      const dy = (task.y * (box.height - box.card) - box.tops[i]!) * (1 - fall);
      card.width = `${box.small + (box.full - box.small) * grown}px`;
      card.transform = fall < 1 || tilt > 0 ? `translate(${dx}px,${dy}px) rotate(${task.turn * tilt}deg)` : "none";
      card.zIndex = fall > 0 && fall < 1 ? "3" : "1";
      const note = notes[i];
      if (note) note.style.opacity = String(clamp(grown * 4 - 3));
    });

    // Once it's in order, the day goes by: 07:30 to 22:00.
    const now = 450 + clamp((p - 0.58) / 0.36) * (1320 - 450);
    let ticked = 0;
    rows.forEach((row, i) => {
      const done = p > 0.58 && now >= doneAt[i]!;
      row.classList.toggle("done", done);
      if (done) ticked++;
    });
    const shown = Math.floor(now / 5) * 5;
    clock.textContent = `${String(Math.floor(shown / 60)).padStart(2, "0")}:${String(shown % 60).padStart(2, "0")}`;
    count.textContent = `${ticked} of ${DAY.length} done`;

    const turn = clamp((p - 0.3) / 0.07);
    before.style.opacity = String(1 - clamp(turn * 2));
    after.style.opacity = String(clamp(turn * 2 - 1));
  }

  let last = -1;
  const update = () => {
    const { top, height } = section.getBoundingClientRect();
    // In a short window there's no room to play it (site.css): it stays in order.
    const room = height - stage.offsetHeight;
    const p = room > 1 ? clamp(-top / room) : 1;
    if (p === last) return;
    last = p;
    draw(p);
  };

  let waiting = false;
  addEventListener(
    "scroll",
    () => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        update();
      });
    },
    { passive: true },
  );
  new ResizeObserver(() => {
    measure();
    last = -1;
    update();
  }).observe(board);
}

if (moves) run();
