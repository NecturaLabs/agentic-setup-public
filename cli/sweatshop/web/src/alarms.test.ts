// A note that was put away stays away until all was well in between, also after the page was loaded again.
import { afterEach, expect, spyOn, test } from "bun:test";
import type { Snapshot } from "./state.js";

const kept = new Map<string, string>();
let isBlocked = false;
const storage = {
  getItem: (key: string) => {
    if (isBlocked) {
      throw new Error("no storage here");
    }
    return kept.get(key) ?? null;
  },
  setItem: (key: string, value: string) => {
    if (isBlocked) {
      throw new Error("no storage here");
    }
    kept.set(key, value);
  },
};
/** As little of an element as the notes need. */
function one(): Record<string, unknown> {
  const children: unknown[] = [];
  const heard: ((event: unknown) => void)[] = [];
  const time = { textContent: "" };
  return {
    children,
    dataset: {},
    append: (...more: unknown[]) => void children.push(...more),
    setAttribute: () => undefined,
    insertAdjacentHTML: () => undefined,
    insertBefore: (child: unknown) => void children.push(child),
    querySelector: () => time,
    addEventListener: (_: string, listener: (event: unknown) => void) => void heard.push(listener),
    click: (note: unknown) => {
      for (const listener of heard) {
        listener({ target: { closest: () => ({ parentElement: note }) } });
      }
    },
    get lastElementChild() {
      return { remove: () => children.pop() };
    },
  };
}
Object.assign(globalThis, {
  sessionStorage: storage,
  localStorage: { getItem: () => null },
  document: { createElement: one, querySelector: () => null },
});
const { State } = await import("./state.js");
const { Alarms, alarmsOf } = await import("./alarms.js");

const clock = spyOn(performance, "now");
const at = (seconds: number) => clock.mockReturnValue(seconds * 1000);
afterEach(() => {
  clock.mockReset();
  kept.clear();
  isBlocked = false;
});
const told = (met: boolean, lost = 0): Snapshot =>
  ({
    now: 1,
    agents: [],
    limits: [],
    machines: { attic: { label: "attic-pc", lost, met } },
  }) as unknown as Snapshot;
type Box = HTMLElement & { children: HTMLElement[]; click: (note: unknown) => void };

/** A page that was just opened, and how many notes it shows. */
function open(snapshot: Snapshot) {
  const box = one() as unknown as Box;
  const state = new State(snapshot);
  const alarms = new Alarms(box, () => undefined);
  const shown = () => {
    alarms.write(alarmsOf(state), state.awaited);
    return box.children.length;
  };
  return { box, state, shown };
}

test("what was put away stays away after the page is loaded again", () => {
  at(0);
  const page = open(told(false));
  expect(page.shown()).toBe(0);
  at(21);
  expect(page.shown()).toBe(1);
  page.box.click(page.box.children[0]);
  expect(page.shown()).toBe(0);
  const again = open(told(false));
  expect(again.shown()).toBe(0);
  at(45);
  expect(again.shown()).toBe(0);
  // Once it was reached, a new trouble is told.
  again.state.take(told(true));
  expect(again.shown()).toBe(0);
  again.state.take(told(true, 90));
  expect(again.shown()).toBe(1);
});

test("a server that starts again has time to reach the others", () => {
  at(0);
  const page = open(told(true));
  at(500);
  page.state.take(told(false));
  expect(page.shown()).toBe(0);
  at(515);
  expect(page.shown()).toBe(0);
  at(521);
  expect(page.shown()).toBe(1);
});

test("a browser that keeps nothing shows the notes all the same", () => {
  isBlocked = true;
  at(0);
  const page = open(told(true, 90));
  expect(page.shown()).toBe(1);
  page.box.click(page.box.children[0]);
  expect(page.shown()).toBe(0);
});
