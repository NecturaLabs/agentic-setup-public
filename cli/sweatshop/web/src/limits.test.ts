// When the gauge warns of a usage limit.
import { beforeAll, expect, test } from "bun:test";
import { warningsOf, whenOf } from "./limits.js";
import type { Agent, Limit, Snapshot, State } from "./state.js";

beforeAll(() => {
  process.env["TZ"] = "UTC";
});

const NOW = Date.UTC(2026, 0, 31, 12) / 1000; // a Saturday
const agent = (harness: string, kind = "write", rest: Partial<Agent> = {}): Agent =>
  ({ id: harness, harness, kind, model: "claude-opus-5-6", machine: "here", ...rest }) as Agent;
const limit = (harness: string, used: number, rest: Partial<Limit> = {}): Limit =>
  ({
    harness,
    used,
    window: 10080,
    model: "",
    resets: NOW + 86_400,
    told: NOW,
    machine: "here",
    ...rest,
  }) as Limit;
const state = (limits: Limit[]): State =>
  ({
    time: NOW,
    now: {
      limits,
      machines: {
        here: { label: "This computer", lost: 0, met: true },
        there: { label: "studio-pc", lost: 0, met: true },
      },
    } as Partial<Snapshot>,
    seen: ({ kind }: Agent) => kind,
  }) as unknown as State;
const told = (agents: Agent[], ...limits: Limit[]) =>
  warningsOf(agents, state(limits)).map(({ harness, level, text }) => [harness, level, text]);

test("it is quiet while there is enough left, and of what nobody works with", () => {
  expect(told([agent("claude")], limit("claude", 0.79), limit("codex", 1))).toEqual([]);
  expect(told([agent("claude")])).toEqual([]);
});

test("the limit nearest to its end is the one that is told", () => {
  const session = limit("claude", 0.92, { window: 300, resets: NOW + 3600 });
  expect(warningsOf([agent("claude")], state([limit("claude", 0.83), session]))).toEqual([
    {
      harness: "claude",
      level: "near",
      text: "Claude 8% left",
      more: "Claude's limit for 5 hours is full again 13:00",
    },
  ]);
});

test("it warns while somebody is at work with it, and not for those who rest", () => {
  const near = limit("codex", 0.849);
  expect(told([agent("codex")], near)).toEqual([["codex", "near", "Codex 16% left"]]);
  expect(told([agent("codex", "rest")], near)).toEqual([]);
  expect(told([agent("codex", "rest")], limit("codex", 1))).toEqual([
    ["codex", "out", "Codex is used up"],
  ]);
});

test("a limit for one model, or on another computer, counts for those it concerns", () => {
  const small = limit("claude", 0.9, { model: "Haiku" });
  expect(told([agent("claude")], small)).toEqual([]);
  expect(told([agent("claude", "read", { model: "claude-haiku-5-5" })], small)).toEqual([
    ["claude", "near", "Claude 10% left"],
  ]);
  const there = limit("claude", 0.9, { machine: "there" });
  expect(told([agent("claude")], limit("claude", 0.1), there)).toEqual([]);
});

test("a time is told as short as it can be", () => {
  expect(whenOf(NOW + 2 * 3600, NOW)).toBe("14:00");
  expect(whenOf(NOW + 3 * 86_400, NOW)).toBe("Tue");
  expect(whenOf(NOW + 7 * 86_400, NOW)).toBe("7 Feb");
});
