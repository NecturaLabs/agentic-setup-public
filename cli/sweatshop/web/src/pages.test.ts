// Which projects share a page, and which have a button in the bar.
import { expect, test } from "bun:test";
import { keepPlaces, pagesOf, paging, roomFor } from "./pages.js";
import type { Agent } from "./state.js";

const ROOM = { robots: 25, projects: 4 };
/** So many robots for each project, which are called a, b, c and so on. */
const crews = (...sizes: number[]): Agent[] =>
  sizes.flatMap((size, p) => {
    const project = String.fromCodePoint(97 + p);
    return Array.from({ length: size }, (_, i) => ({ id: `${project}${i}`, project }) as Agent);
  });
const told = (pages: Agent[][]) =>
  pages.map((page) =>
    [...Map.groupBy(page, ({ project }) => project)]
      .map(([project, crew]) => `${project}${crew.length}`)
      .join(" "),
  );

test("a page holds whole projects, and one that is too large goes on on the next", () => {
  expect(told(pagesOf([], ROOM))).toEqual([""]);
  expect(told(pagesOf(crews(3, 4, 5), ROOM))).toEqual(["a3 b4 c5"]);
  expect(told(pagesOf(crews(20, 6, 4), ROOM))).toEqual(["a20", "b6 c4"]);
  expect(told(pagesOf(crews(1, 1, 1, 1, 1, 1), ROOM))).toEqual(["a1 b1 c1 d1", "e1 f1"]);
  expect(told(pagesOf(crews(2, 60, 3), ROOM))).toEqual(["a2", "b25", "b25", "b10 c3"]);
});

test("nobody is left out, whatever the crews", () => {
  for (let i = 0; i < 200; i++) {
    const all = crews(...Array.from({ length: i % 23 }, (_, p) => 1 + ((i * 7 + p * 5) % 31)));
    const pages = pagesOf(all, ROOM);
    expect(pages.flat()).toEqual(all);
    for (const page of pages) {
      expect(page.length).toBeLessThanOrEqual(ROOM.robots);
      expect(new Set(page.map(({ project }) => project)).size).toBeLessThanOrEqual(ROOM.projects);
    }
  }
});

test("the bar has the projects of this page, and those that were chosen", () => {
  const all = crews(1, 1, 1, 1, 1, 1);
  const on = (names: string[], page = 0) => {
    const { agents, projects, at } = paging(all, names, page, ROOM);
    return [agents.map(({ project }) => project).join(""), [...projects.keys()].join(""), at];
  };
  expect(on([])).toEqual(["abcd", "abcd", 0]);
  expect(on([], 1)).toEqual(["ef", "ef", 1]);
  expect(on([], 9)).toEqual(["ef", "ef", 1]);
  expect(on(["F"])).toEqual(["f", "ef", 1]);
  expect(on(["a", "f"])).toEqual(["af", "abcdf", 0]);
  expect(on(["gone"])).toEqual(["", "abcdgone", 0]);
});

test("few projects all keep their buttons, however many robots they have", () => {
  const { agents, projects, pages } = paging(crews(20, 20), [], 1, ROOM);
  expect(told([agents])).toEqual(["b20"]);
  expect([...projects]).toEqual([
    ["a", 20],
    ["b", 20],
  ]);
  expect(pages.length).toBe(2);
});

test("a chosen project that is larger than a page has pages of its own", () => {
  const large = paging(crews(2, 60, 3), ["b"], 2, ROOM);
  expect([told([large.agents]), large.at, large.pages.length, large.isOwn]).toEqual([
    ["b10"],
    2,
    3,
    true,
  ]);
  expect(paging(crews(2, 6, 3), ["b"], 2, ROOM).isOwn).toBe(false);
});

test("a page of any size has room for a crew of 25", () => {
  expect(roomFor(800, 500)).toEqual({ robots: 25, projects: 4 });
  expect(roomFor(1164, 595).projects).toBe(6);
  expect(roomFor(2560, 1330)).toEqual({ robots: 40, projects: 10 });
});

test("whoever leaves keeps its place until it has gone", () => {
  const all = crews(3, 1, 2);
  const before = all.map(({ id }) => id);
  for (const drop of [
    ["a0"],
    ["a1"],
    ["a2"],
    ["b0"],
    ["c1"],
    ["a0", "a1"],
    ["a1", "b0", "c0"],
    before,
  ]) {
    const page = all.filter(({ id }) => !drop.includes(id));
    const gone = all.filter(({ id }) => drop.includes(id)).toReversed();
    expect(keepPlaces(page, before, gone).map(({ id }) => id)).toEqual(before);
  }
  // Somebody new comes behind those who were there.
  const [first, second, third] = crews(3) as [Agent, Agent, Agent];
  expect(keepPlaces([first, third], ["a0", "a1"], [second])).toEqual([first, second, third]);
});
