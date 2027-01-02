/** The routine's days fill in one by one, and the last two buttons fall into place. */
import { moves, onceSeen, play } from "./motion";

if (moves) {
  const days = [...document.querySelectorAll<HTMLElement>("#rows i")].map((el) => ({ el, done: el.classList.contains("y") }));
  const percent = document.querySelector("#percent")!;
  const count = document.querySelector("#days-done")!;
  let shown = -1;

  const fill = (upTo: number) => {
    if (upTo === shown) return;
    shown = upTo;
    let done = 0;
    days.forEach((day, i) => {
      const counted = i < upTo;
      day.el.className = counted ? (day.done ? "y" : "x") : "";
      if (counted && day.done) done++;
    });
    percent.textContent = `${Math.round((done / days.length) * 100)}%`;
    count.textContent = `${done} of ${days.length} done`;
  };
  fill(0);
  onceSeen(document.querySelector("#rows")!, 0.35, () => play(2600, (t) => fill(Math.round(t * days.length))));

  const pair = document.querySelector("#pair")!;
  onceSeen(pair, 0.5, () => setTimeout(() => pair.classList.add("set"), 450));
}

// The cover's buttons start the download, and go to what to expect when installing it.
for (const button of document.querySelectorAll(".hero .get")) {
  button.addEventListener("click", () => document.querySelector("#download")!.scrollIntoView());
}
