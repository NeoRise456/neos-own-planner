/** Base.astro sets the class before the first paint, unless the visitor asked for less motion. */
export const moves = document.documentElement.classList.contains("motion");

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));

/** Starts fast, lands softly. */
export const ease = (t: number) => 1 - (1 - t) ** 3;

/** Runs `go` the first time that `part` of `el` is on screen. */
export function onceSeen(el: Element, part: number, go: () => void) {
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      go();
    },
    { threshold: part },
  );
  seen.observe(el);
}

/** Calls `step` every frame with how far along it is, 0 to 1. */
export function play(ms: number, step: (t: number) => void) {
  const from = performance.now();
  const frame = (now: number) => {
    const t = clamp((now - from) / ms);
    step(t);
    if (t < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Sizes a canvas to its box for sharp squares, and gives its context in CSS pixels. */
export function prepare(canvas: HTMLCanvasElement, width: number, height: number) {
  const density = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(width * density);
  const h = Math.round(height * density);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const context = canvas.getContext("2d")!;
  context.setTransform(density, 0, 0, density, 0, 0);
  context.clearRect(0, 0, width, height);
  return context;
}
