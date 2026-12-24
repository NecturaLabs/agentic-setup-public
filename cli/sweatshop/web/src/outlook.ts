// How far the work is and how long it takes yet: of whole projects, where an agent worked that out, else of the steps on the page.

import { type Agent, ago, type Estimate, type State, same } from "./state.js";

const [HALF, FRESH] = [1800, 3 * 3600]; // seconds; an estimate says how old it is once its own time has passed, within these
const STALE = 24 * 3600; // the server drops older ones, but it may be out of reach
const MEASURED = 2; // steps that must have been seen done before a pace means anything

export type Told = Agent & { quest: NonNullable<Agent["quest"]> };

/**
 * The seconds until the last of these agents has done its steps, from the pace of those that were finished. None before
 * a pace was measured. An agent that finished only a few steps has hardly a pace of its own, so it counts as if it had
 * also done two at the common one: a single slow task does not turn an afternoon into a week. The common pace is that of `crew`, the whole project's agents.
 */
export function timeLeft(
  agents: readonly Told[],
  crew: readonly Agent[] = agents,
): { left: number; basis: string } | null {
  let [steps, seconds] = [0, 0];
  for (const { pace } of crew) {
    if (pace && pace.seconds > 0) {
      steps += pace.steps;
      seconds += pace.seconds;
    }
  }
  if (steps < MEASURED) {
    return null;
  }
  const each = seconds / steps;
  const left = agents.map(({ quest, pace }) => {
    const own = pace && pace.seconds > 0 ? pace : { steps: 0, seconds: 0 };
    return ((quest.of - quest.done) * (own.seconds + MEASURED * each)) / (own.steps + MEASURED);
  });
  return {
    left: Math.max(0, ...left),
    basis: `From ${steps} tasks in ${ago(seconds)} of work`,
  };
}

export function span(low: number, high: number): string {
  const isShort = high < 5400; // from there on it is more than one hour
  const round = (value: number): number => {
    if (isShort) {
      return Math.max(5, Math.round(value / 300) * 5);
    }
    return value < 7200 ? Math.max(0.5, Math.round(value / 1800) / 2) : Math.round(value / 3600);
  };
  const [from, to] = [round(low), round(high)];
  const unit = isShort ? "minutes" : "hours";
  return from === to ? `about ${to} ${unit}` : `${from} to ${to} ${unit}`;
}

/** The same with a capital first. */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export interface Outlook {
  /** The part that is done; null when nobody told. */
  share: number | null;
  /** The time left, or that all is done, and of what; empty when it is not known. */
  left: string;
  /** What that comes from. */
  basis: string;
  /** What was counted. */
  count: string;
  /** Whether `left` tells a time or an end, and not only a count. */
  isTimed: boolean;
  /** Whether it is about whole projects. */
  isWhole: boolean;
}

/** In whole percent, and never rounded up to all of it. */
export const percent = (share: number): number => Math.floor(share * 100 + 1e-6);

/** The newest estimate of a project, whichever computer told it. */
function newest(project: string, all: readonly Estimate[]): Estimate | null {
  const own = all.filter((one) => same(one.project, project));
  return own.reduce<Estimate | null>((a, b) => (a && a.told >= b.told ? a : b), null);
}

/** Of the projects that these agents work on. A project without an estimate is named, never guessed at. */
export function outlookOf(
  agents: readonly Agent[],
  { now: { estimates = [] }, time }: Pick<State, "now" | "time">,
): Outlook {
  const projects = [...new Set(agents.map(({ project }) => project))];
  const recent = estimates.filter(({ told }) => time - told < STALE);
  const known = projects.flatMap((project) => {
    const estimate = newest(project, recent);
    return estimate ? [{ ...estimate, project }] : [];
  });
  return known.length > 0 ? wholeOf(projects, known, time) : stepsOf(agents);
}

function wholeOf(projects: readonly string[], known: readonly Estimate[], now: number): Outlook {
  const open = known.filter(({ done, of }) => done < of);
  const scope =
    known.length === projects.length
      ? ""
      : known.length === 1
        ? ` for ${known[0]?.project}`
        : ` for ${known.length} of ${projects.length} projects`;
  // Projects go on side by side, so the one with the most left ends last: its time counts, and how old that is.
  const last = known.reduce((a, b) =>
    b.high > a.high || (b.high === a.high && b.told < a.told) ? b : a,
  );
  const age = Math.max(0, now - last.told);
  const isOld = age > Math.min(FRESH, Math.max(HALF, last.high));
  const old = isOld ? `, told ${ago(age)} ago` : "";
  const time = span(last.low, last.high);
  const lines = known.map(({ project, done, of, low, high, told, basis }) => {
    const left = done < of ? `${span(low, high)} left` : "all done";
    const words = `${project}: ${left}, estimated ${ago(Math.max(0, now - told))} ago.`;
    return basis ? `${words} ${basis}` : words;
  });
  const missing = projects.filter((name) => !known.some(({ project }) => project === name));
  if (missing.length > 0) {
    lines.push(`Not estimated: ${missing.join(", ")}`);
  }
  return {
    // One project may count issues and the next one files, so each has the same weight.
    share: known.reduce((sum, { done, of }) => sum + done / of, 0) / known.length,
    left: `${open.length > 0 ? `${capital(time)} left` : "All done"}${scope}${old}`,
    basis: lines.join("\n"),
    count: known.map(({ project, done, of }) => `${project}: ${done} of ${of} done`).join("\n"),
    isTimed: true,
    isWhole: true,
  };
}

/** Of the steps that these agents told, whatever else their projects have to do. */
export function stepsOf(agents: readonly Agent[]): Outlook {
  const told = agents.filter((agent): agent is Told => agent.quest !== null);
  const done = told.reduce((sum, { quest }) => sum + quest.done, 0);
  const of = told.reduce((sum, { quest }) => sum + quest.of, 0);
  // One project's steps say nothing about how long those of another take.
  const crews = [...Map.groupBy(told, ({ project }) => project)].filter(([, crew]) =>
    crew.some(({ quest }) => quest.done < quest.of),
  );
  const times = crews.map(([project, crew]) => ({ project, time: timeLeft(crew) }));
  const known = times.flatMap(({ project, time }) => (time ? [{ project, ...time }] : []));
  const last = Math.max(0, ...known.map(({ left }) => left));
  const lines = known.map(
    ({ project, left, basis }) => `${project}: ${span(left, left)}. ${basis}`,
  );
  const missing = times.filter(({ time }) => !time).map(({ project }) => project);
  if (missing.length > 0) {
    lines.push(`No pace measured yet: ${missing.join(", ")}`);
  }
  const scope =
    missing.length === 0
      ? "these tasks"
      : known.length === 1
        ? `tasks of ${known[0]?.project}`
        : `tasks of ${known.length} of ${times.length} projects`;
  return {
    share: of ? done / of : null,
    left:
      of > 0 && done === of
        ? "These tasks are done"
        : known.length > 0
          ? `${capital(span(last, last))} left for ${scope}`
          : of > 0
            ? `${done} of ${of} tasks done`
            : "",
    basis:
      known.length > 0
        ? [...lines, "Nobody has estimated the whole project in the last day"].join("\n")
        : lines.join("\n"),
    count: of ? `${done} of ${of} tasks are done` : "",
    isTimed: known.length > 0 || (of > 0 && done === of),
    isWhole: false,
  };
}
