// The words of one floor never reach into the next, however many robots there are and however small the page is.
import { expect, test } from "bun:test";
import { plan } from "./plan.js";
import type { Agent } from "./state.js";

const crew = (count: number, projects: number): Agent[] =>
  Array.from(
    { length: count },
    (_, i) => ({ id: `a${i}`, project: `p${Math.floor((i * projects) / count)}` }) as Agent,
  );

for (const [width, height] of [
  [1164, 595],
  [1707, 860],
  [2560, 1330],
] as const) {
  test(`every robot has its room at ${width} by ${height}`, () => {
    for (let count = 1; count <= 25; count++) {
      for (const [projects, zoom] of [
        [1, 1],
        [2, 1],
        [4, 1],
        [4, 0.86],
        [4, 1.2],
      ] as const) {
        const view = plan(crew(count, Math.min(projects, count)), width, height, zoom, 40);
        const { u, f, isTight, lines, said, called, head, deep } = view;
        const what = `${count} robots, ${projects} projects, words by ${zoom}`;
        expect(view.cells.size, what).toBe(count);
        for (const { y0, y1, floor } of view.rows) {
          // The bubble and the sign above the robot, by the least they take.
          const bubble = f * (isTight ? 0.3 + 1.24 * (said + 1) : 1 + 1.24 * said);
          const sign = view.hasManyProjects ? f * 1.9 : 0;
          expect((floor - y0 - head) * u, what).toBeGreaterThanOrEqual(bubble + sign - 1);
          const plate = f * (isTight ? 1.35 + 1.16 * called : 4.2 + 1.28 * lines);
          expect((y1 - floor - deep) * u, what).toBeGreaterThanOrEqual(plate - 1);
        }
        for (const { row } of view.rooms) {
          const places = view.rooms
            .filter((room) => room.row === row)
            .reduce((sum, room) => sum + room.w, 0);
          const robots = [...view.cells.values()].filter((cell) => cell.row === row).length;
          expect((places * u) / robots, what).toBeGreaterThanOrEqual(118);
        }
      }
    }
  });
}

test("larger words are larger wherever there is room", () => {
  for (const count of [1, 3, 6, 11]) {
    const sizes = [0.86, 1, 1.2].map((zoom) => plan(crew(count, 1), 1164, 595, zoom, 40).f);
    expect(sizes[0], `${count} robots`).toBeLessThan(sizes[1] as number);
    expect(sizes[2], `${count} robots`).toBeGreaterThan(sizes[1] as number);
  }
});

test("a few robots share their floors evenly", () => {
  for (const count of [2, 3, 4]) {
    const { cells, rows } = plan(crew(count, 1), 1707, 860, 1, 20);
    const each = rows.map((_, r) => [...cells.values()].filter(({ row }) => row === r).length);
    expect(new Set(each).size, `${count} robots`).toBe(1);
  }
});

test("the floors stay while they do nearly as well, and change where they do not", () => {
  const floors = (count: number, now: number) =>
    plan(crew(count, 2), 1164, 595, 1, 20, now).rows.length;
  let changes = 0;
  let now = floors(1, 0);
  for (let count = 2; count <= 25; count++) {
    const next = floors(count, now);
    changes += Number(next !== now);
    now = next;
    // One who leaves and one who comes again change nothing.
    expect(floors(count, floors(count - 1, now)), `${count} robots`).toBe(now);
  }
  expect(changes).toBeGreaterThan(0);
});
