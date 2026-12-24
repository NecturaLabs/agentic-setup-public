// How far the work is and how long it takes yet.
import { expect, test } from "bun:test";
import { outlookOf, percent, span, timeLeft } from "./outlook.js";
import type { Agent, Estimate, Snapshot } from "./state.js";

const HOUR = 3600;
const NOW = 1_000_000;

test("the time left comes from the steps that were seen done", () => {
  const plan = (done: number, of: number, steps: number, seconds: number) =>
    ({
      quest: { done, of, now: "", did: [], next: [] },
      pace: { steps, seconds },
    }) as unknown as Parameters<typeof timeLeft>[0][number];
  expect(timeLeft([plan(1, 9, 1, 600)])).toBeNull();
  expect(timeLeft([])).toBeNull();
  expect(timeLeft([plan(4, 10, 4, 2400)])?.left).toBeCloseTo(3600);
  // Two at once: the one that ends last decides, and who is done takes no more time.
  expect(timeLeft([plan(4, 10, 4, 2400), plan(8, 10, 8, 4800)])?.left).toBeCloseTo(3600);
  expect(timeLeft([plan(10, 10, 4, 2400), plan(4, 10, 4, 2400)])?.left).toBeCloseTo(3600);
  // One slow step is no pace yet: seven more like it would be seven hours.
  const slow = timeLeft([plan(20, 24, 20, 6000), plan(1, 8, 1, 3600)]);
  expect(slow?.left).toBeGreaterThan(7 * 300);
  expect(slow?.left).toBeLessThan(3 * 3600);
});

test("a time is told as roughly as it is known", () => {
  expect(span(20, 100)).toBe("about 5 minutes");
  expect(span(900, 1500)).toBe("15 to 25 minutes");
  expect(span(3600, 5400)).toBe("1 to 1.5 hours");
  expect(span(10_800, 10_900)).toBe("about 3 hours");
});

const works = (project: string, done = 4, of = 10): Agent =>
  ({
    project,
    quest: { done, of, now: "", did: [], next: [] },
    pace: { steps: 4, seconds: 2400 },
  }) as unknown as Agent;
const estimate = (
  project: string,
  done: number,
  hours: [number, number],
  age = 1200,
): Estimate => ({
  project,
  done,
  of: 100,
  low: hours[0] * HOUR,
  high: hours[1] * HOUR,
  basis: "5 issues an hour",
  told: NOW - age,
});
const look = (agents: Agent[], ...estimates: Estimate[]) =>
  outlookOf(agents, { now: { estimates } as Snapshot, time: NOW });

test("an estimate of the whole project comes before the steps on the page", () => {
  const { share, left, basis, isWhole } = look([works("Atlas")], estimate("atlas", 28, [6, 9]));
  expect(isWhole).toBe(true);
  expect(share).toBeCloseTo(0.28);
  expect(left).toBe("6 to 9 hours left");
  expect(basis).toBe("Atlas: 6 to 9 hours left, estimated 20 minutes ago. 5 issues an hour");
});

test("without one it says that only the steps are meant", () => {
  const { share, left, isWhole } = look([works("Atlas")], estimate("Comet", 28, [6, 9]));
  expect(isWhole).toBe(false);
  expect(share).toBeCloseTo(0.4);
  expect(left).toBe("About 60 minutes left for these tasks");
  expect(look([works("Atlas", 10)]).left).toBe("These tasks are done");
  expect(look([{ project: "Atlas", quest: null } as Agent])).toMatchObject({
    share: null,
    left: "",
  });
});

test("no project borrows the pace of another", () => {
  const slow = { ...works("Comet", 1, 90), pace: { steps: 0, seconds: 60 } } as Agent;
  const { left, basis } = look([works("Atlas"), slow]);
  expect(left).toBe("About 60 minutes left for tasks of Atlas");
  expect(basis).toContain("No pace measured yet: Comet");
});

test("several projects end with the one that has the most left, and a missing one is named", () => {
  const crew = [works("Atlas"), works("Comet"), works("Comet")];
  const [atlas, comet] = [estimate("Atlas", 20, [6, 9]), estimate("Comet", 60, [8, 12])];
  expect(look(crew, atlas, comet)).toMatchObject({ share: 0.4, left: "8 to 12 hours left" });
  // The time and its age are those of the project that ends last.
  const early = estimate("Atlas", 20, [6, 9], 5 * HOUR);
  expect(look(crew, early, comet).left).toBe("8 to 12 hours left");
  const one = look(crew, atlas);
  expect(one.left).toBe("6 to 9 hours left for Atlas");
  expect(one.basis).toEndWith("Not estimated: Comet");
  expect(look([...crew, works("Orchard")], atlas, comet).left).toBe(
    "8 to 12 hours left for 2 of 3 projects",
  );
});

test("the newest one counts, an old one says so, and a finished project is done", () => {
  const crew = [works("Atlas")];
  const old = estimate("Atlas", 10, [20, 30], 5 * HOUR);
  expect(look(crew, estimate("Atlas", 28, [6, 9]), old).left).toBe("6 to 9 hours left");
  expect(look(crew, old).left).toBe("20 to 30 hours left, told 5 hours ago");
  expect(look(crew, estimate("Atlas", 100, [0, 0])).left).toBe("All done");
  const short = (age: number) => look(crew, estimate("Atlas", 50, [0.5, 1], age)).left;
  expect(short(1800)).toBe("30 to 60 minutes left");
  expect(short(5400)).toBe("30 to 60 minutes left, told 2 hours ago");
  expect(look(crew, estimate("Atlas", 50, [6, 9], 25 * HOUR)).isWhole).toBe(false);
});

test("one agent goes by its project's common pace too", () => {
  const plan = (done: number, of: number, steps: number, seconds: number) =>
    ({ quest: { done, of }, pace: { steps, seconds } }) as unknown as Parameters<
      typeof timeLeft
    >[0][number];
  const crew = [plan(2, 5, 2, 7200), plan(20, 21, 20, 6000)];
  expect(timeLeft(crew.slice(0, 1), crew)?.left).toBe(timeLeft(crew)?.left);
});

test("the older of two that end together tells the age", () => {
  const [a, b] = [estimate("Atlas", 100, [0, 0], 0), estimate("Comet", 100, [0, 0], 20 * HOUR)];
  expect(look([works("Atlas"), works("Comet")], a, b).left).toBe("All done, told 20 hours ago");
});

test("tasks without a pace say what their share is of", () => {
  const { left } = look([{ ...works("Atlas", 1, 3), pace: null }]);
  expect(left).toBe("1 of 3 tasks done");
  expect([0.29, 0.999, 1].map(percent)).toEqual([29, 99, 100]);
});
