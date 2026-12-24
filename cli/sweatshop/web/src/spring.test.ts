// What hangs on springs comes to rest, however seldom a picture is drawn.
import { expect, test } from "bun:test";
import { Spring } from "./spring.js";

for (const rate of [240, 60, 30, 15, 10]) {
  test(`a spring comes to rest at ${rate} pictures a second`, () => {
    for (const [stiff, damp] of [
      [300, 0.95],
      [190, 0.62],
      [260, 1],
    ] as const) {
      for (const quick of [0, 1]) {
        const spring = new Spring([0], stiff, damp);
        for (let i = 0; i < rate * 3; i++) {
          spring.to([1], 1 / rate, quick);
          expect(Math.abs(spring.p(0))).toBeLessThan(2);
        }
        expect(spring.p(0)).toBeCloseTo(1, 2);
      }
    }
  });
}
