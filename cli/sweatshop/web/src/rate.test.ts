// Never more pictures than were asked for, on whatever screen.
import { expect, test } from "bun:test";
import { EARLY, nextDue } from "./rate.js";

/** Pictures a second on a screen with so many beats a second, which come up to `off` milliseconds early or late. */
function drawn(beats: number, rate: number, off = 0): number {
  let [due, count] = [0, 0];
  const SECONDS = 20;
  for (let i = 0; i < beats * SECONDS; i++) {
    const at = 1000 + (i * 1000) / beats + (((i * 7) % 5) / 2 - 1) * off;
    if (at >= due - EARLY) {
      count += 1;
      due = nextDue(due, at, 1000 / rate);
    }
  }
  return count / SECONDS;
}

test("a screen draws as many pictures as are asked for, and no more", () => {
  for (const beats of [59.94, 60, 75, 120, 144, 165, 240]) {
    for (const rate of [15, 30, 60]) {
      for (const off of [0, 0.8]) {
        const what = `${rate} of ${beats}, ${off} off`;
        expect(drawn(beats, rate, off), what).toBeLessThanOrEqual(rate * 1.02);
        expect(drawn(beats, rate, off), what).toBeGreaterThan(rate * 0.95);
      }
    }
  }
  expect(drawn(60, Number.POSITIVE_INFINITY)).toBe(60);
});
