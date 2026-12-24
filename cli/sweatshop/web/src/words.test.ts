// What a robot is called where its project's name hangs over it already.
import { expect, test } from "bun:test";
import type { Agent } from "./state.js";
import { calledOf } from "./words.js";

const agent = (name: string, id = "a", parent: string | null = null): Agent =>
  ({ id, name, project: "weather-station", parent }) as Agent;

test("a name does not repeat its project", () => {
  const lead = agent("weather-station");
  expect(calledOf(lead, true, [lead, agent("Docs", "b", "a")])).toBe("Lead");
  expect(calledOf(lead, true, [lead])).toBe("Agent");
  expect(calledOf(agent("Weather Station agent"), true, [])).toBe("Agent");
  expect(calledOf(agent("weather-station UI"), true, [])).toBe("UI");
});

test("any other name stays as it is", () => {
  expect(calledOf(agent("weather-stations"), true, [])).toBe("weather-stations");
  expect(calledOf(agent("Docs"), true, [])).toBe("Docs");
  expect(calledOf(agent("weather-station"), false, [])).toBe("weather-station");
});
