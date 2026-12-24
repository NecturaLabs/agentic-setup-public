// What the bar says: who is at work, what is wrong, and how long it takes yet.
import { afterEach, expect, spyOn, test } from "bun:test";
import type { Agent, Kind, Snapshot } from "./state.js";

// The little of a page that the modules touch when they load.
Object.assign(globalThis, {
  localStorage: { getItem: () => null },
  document: { createElement: () => ({}), querySelector: () => null },
});
const { State } = await import("./state.js");
const { summary } = await import("./topbar.js");
const { alarmsOf } = await import("./alarms.js");

const agent = (kind: Kind, machine = "here"): Agent => ({ id: kind, kind, machine }) as Agent;
const machines = {
  here: { label: "This computer", lost: 0, met: true },
  studio: { label: "studio-pc", lost: 0, met: true },
};
const told = (over: Partial<Snapshot> = {}): Snapshot =>
  ({ now: 1000, home: [], agents: [], limits: [], machines, ...over }) as Snapshot;
const alarms = (state: InstanceType<typeof State>) =>
  alarmsOf(state).map(({ sign, text, time }) => `${sign} ${text}${time}`);
const clock = spyOn(performance, "now");
const at = (seconds: number) => clock.mockReturnValue(seconds * 1000);
afterEach(() => clock.mockReset());

test("it counts who is at work, who rests and who asks", () => {
  at(0);
  const state = new State(told());
  const line = (...kinds: Kind[]) =>
    summary(
      kinds.map((kind) => agent(kind)),
      state,
    );
  expect(line().line).toStartWith("Nobody is at work");
  expect(line("write").line).toBe("1 clanker at work");
  expect(line("write", "rest", "ask")).toEqual({
    call: "1 needs you",
    line: "1 of 3 clankers at work",
  });
  expect(line("rest", "done").line).toBe("All 2 clankers are resting");
});

test("a server that fell silent is told, and that it speaks again", () => {
  at(0);
  const state = new State(told());
  at(11);
  expect(state.watch()).toBe(false);
  at(13);
  expect(state.watch()).toBe(true);
  expect(state.seen(agent("write"))).toBe("lost");
  expect(alarms(state)[0]).toStartWith("! The server does not answer");
  state.take(told());
  expect(state.seen(agent("write"))).toBe("write");
  expect(alarms(state)).toEqual([]);
});

test("another computer that is lost or was never reached is named", () => {
  at(0);
  const lost = { ...machines, studio: { label: "studio-pc", lost: 200, met: true } };
  const state = new State(told({ machines: lost }));
  expect(state.seen(agent("write", "studio"))).toBe("lost");
  expect(state.seen(agent("write"))).toBe("write");
  expect(alarms(state)).toEqual(["! No word from studio-pc for 3 minutes"]);
  const unmet = { ...machines, attic: { label: "attic-pc", lost: 0, met: false } };
  state.take(told({ machines: unmet }));
  expect(alarms(state)).toEqual([]); // it may still be connecting
  at(21);
  state.take(told({ machines: unmet }));
  expect(state.watch()).toBe(true);
  expect(state.watch()).toBe(false);
  expect(alarms(state)).toEqual(["? attic-pc was not reached yet"]);
});
