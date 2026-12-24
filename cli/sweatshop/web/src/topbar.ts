// The top bar: the title, how it goes in one sentence, how far it is, the time left, and which projects are shown.

import { writeOverview } from "./limits.js";
import { colourOf } from "./room.js";
import { type Agent, ago, isResting, type State, same } from "./state.js";
import { tintOf } from "./tints.js";
import { find, put } from "./words.js";

const MEASURED = 2; // steps that must have been seen done before a pace means anything

export type Told = Agent & { quest: NonNullable<Agent["quest"]> };

/**
 * The time left, from the steps finished over working time, as two figures: were the rest shared out evenly, and until
 * the robot with the most left is done. None before a pace was measured.
 */
export function timeLeft(
  agents: readonly Told[],
): { low: number; high: number; basis: string } | null {
  let [steps, seconds] = [0, 0];
  for (const { pace } of agents) {
    if (pace && pace.seconds > 0) {
      steps += pace.steps;
      seconds += pace.seconds;
    }
  }
  if (steps < MEASURED) {
    return null;
  }
  const busy = agents
    .map(({ quest, pace }) => ({
      rest: quest.of - quest.done,
      rate: pace?.steps ? pace.steps / Math.max(60, pace.seconds) : steps / seconds,
    }))
    .filter(({ rest }) => rest > 0);
  const rest = busy.reduce((sum, job) => sum + job.rest, 0);
  const rate = busy.reduce((sum, job) => sum + job.rate, 0);
  return {
    low: rest / rate,
    high: Math.max(...busy.map((job) => job.rest / job.rate)),
    basis: `From ${steps} steps in ${ago(seconds)} of work`,
  };
}

export function span(low: number, high: number): string {
  const isShort = high < 5400;
  const round = (value: number): number => {
    if (isShort) {
      return Math.max(5, Math.round(value / 300) * 5);
    }
    return value < 7200 ? Math.max(0.5, Math.round(value / 1800) / 2) : Math.round(value / 3600);
  };
  const [from, to] = [round(low), round(high)];
  const unit = isShort ? "minutes" : to === 1 && from === to ? "hour" : "hours";
  return from === to ? `about ${to} ${unit}` : `${from} to ${to} ${unit}`;
}

/** The same with a capital first. */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Whether the address asks for the board instead of the rooms. */
export const hasBoard = (): boolean => new URLSearchParams(location.search).has("board");

/** The projects asked for in the address, else the usual ones; none means all. */
export function chosen({ now }: State): string[] {
  const asked = new URLSearchParams(location.search);
  if (asked.has("all")) {
    return [];
  }
  const names = asked.getAll("project").filter(Boolean);
  return names.length > 0 ? names : now.home;
}

function summary(agents: readonly Agent[], state: State): { call: string; line: string } {
  const kinds = agents.map((agent) => state.seen(agent));
  const total = agents.length;
  const asks = kinds.filter((kind) => kind === "ask").length;
  const busy = kinds.filter((kind) => !isResting(kind) && kind !== "ask").length;
  const parts: string[] = [];
  if (state.isCut) {
    parts.push("The server does not answer. This is how it was last seen");
  } else if (!total) {
    parts.push("Nobody is at work. A clanker comes in when an agent starts");
  } else if (busy) {
    parts.push(
      `${busy === total ? total : `${busy} of ${total}`} ${total === 1 ? "clanker" : "clankers"} at work`,
    );
  } else if (!asks) {
    parts.push(total === 1 ? "The only clanker is resting" : `All ${total} clankers are resting`);
  }
  if (!state.isCut) {
    for (const { lost, label } of Object.values(state.now.machines)) {
      if (lost) {
        parts.push(`no word from ${label} for ${ago(lost)}`);
      }
    }
  }
  return {
    call: asks ? `${asks} ${asks === 1 ? "needs" : "need"} you` : "",
    line: parts.join(", "),
  };
}

export class TopBar {
  readonly #changed: () => void;
  readonly #state: State;

  constructor(state: State, changed: () => void) {
    this.#state = state;
    this.#changed = changed;
    find("plans").addEventListener("click", () => {
      const asked = location.search
        .slice(1)
        .split("&")
        .filter((part) => part && !/^board(?:=|$)/u.test(part));
      const query = hasBoard() ? asked : [...asked, "board"];
      history.pushState(null, "", query.length > 0 ? `?${query.join("&")}` : location.pathname);
      this.#changed();
    });
  }

  write(agents: readonly Agent[]): void {
    const state = this.#state;
    const names = chosen(state);
    const known = new Map<string, number>();
    for (const { project } of state.now.agents) {
      known.set(project, (known.get(project) ?? 0) + 1);
    }
    for (const name of names) {
      if (![...known.keys()].some((project) => same(project, name))) {
        known.set(name, 0);
      }
    }
    const [only] = names.length === 1 ? names : [];
    const title =
      state.now.title ||
      (only && [...known.keys()].find((project) => same(project, only))) ||
      "The sweatshop";
    put(find("title"), title);
    const { call, line } = summary(agents, state);
    put(find("call"), call);
    // Where the projects leave little room, its last parts go first, and never half a word.
    const parts = line.split(", ");
    const box = find("summary");
    for (let left = parts.length; left >= 0; left--) {
      put(find("line"), parts.slice(0, left).join(", "));
      if (box.scrollWidth <= box.clientWidth + 1) {
        break;
      }
    }
    find("summary").title = line;
    const tab = call ? `(${call.split(" ")[0]}) ${title}` : title;
    if (document.title !== tab) {
      document.title = tab;
    }
    find("plans").setAttribute("aria-pressed", String(hasBoard()));
    this.#progress(
      agents.filter((agent): agent is Told => agent.quest !== null),
      agents.length,
    );
    writeOverview(find("quotas"), find("gauge"), agents, state);
    this.#projects(known, names);
  }

  /** The steps of those that are shown; `total` is how many robots that are, with a list of steps or without. */
  #progress(agents: readonly Told[], total: number): void {
    const done = agents.reduce((sum, { quest }) => sum + quest.done, 0);
    const of = agents.reduce((sum, { quest }) => sum + quest.of, 0);
    const share = of ? done / of : 0;
    find("progress").hidden = !total;
    put(find("percent"), `${Math.floor(share * 100)}%`);
    const time = done < of ? timeLeft(agents) : null;
    const bar = find("bar");
    bar.style.setProperty("--share", share.toFixed(4));
    bar.setAttribute("aria-valuemax", String(of));
    bar.setAttribute("aria-valuenow", String(done));
    bar.title = of ? `${done} of ${of} steps are done` : "";
    const left = of === 0 ? "" : done === of ? "All done" : time ? span(time.low, time.high) : "";
    put(find("left"), left && done < of ? `${capital(left)} left` : left);
    find("left").title = time?.basis ?? "";
  }

  #projects(known: Map<string, number>, names: string[]): void {
    const projects = [...known].sort(([a], [b]) => a.localeCompare(b));
    const isShown = projects.length > 1 || names.length > 0;
    const buttons = isShown
      ? [
          {
            label: "All",
            project: "",
            size: this.#state.now.agents.length,
            isOn: names.length === 0,
          },
          ...projects.map(([project, size]) => ({
            label: project,
            project,
            size,
            isOn: names.some((name) => same(name, project)),
          })),
        ]
      : [];
    const nav = find("projects");
    while (nav.children.length > buttons.length) {
      nav.lastElementChild?.remove();
    }
    for (const [i, { label, project, size, isOn }] of buttons.entries()) {
      const button = (nav.children[i] as HTMLButtonElement | undefined) ?? this.#button(nav);
      button.dataset["project"] = project;
      button.style.setProperty("--room", project ? colourOf(tintOf(project)) : "");
      put(button.firstElementChild, label);
      put(button.lastElementChild, String(size));
      button.setAttribute("aria-pressed", String(isOn));
    }
  }

  #button(nav: HTMLElement): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.append(document.createElement("b"), document.createElement("span"));
    button.addEventListener("click", () => this.#pick(button.dataset["project"] ?? ""));
    nav.append(button);
    return button;
  }

  /** Shows this project alone, or all of them again when it is alone already. */
  only(project: string): void {
    const names = chosen(this.#state);
    const isAlone = names.length === 1 && same(names[0] ?? "", project);
    this.#show(isAlone ? [] : [project]);
  }

  /** One click shows one project; a click on another adds it; a click on a shown one takes it away. */
  #pick(project: string): void {
    const names = chosen(this.#state);
    const isOn = names.some((name) => same(name, project));
    const next = project
      ? isOn
        ? names.filter((name) => !same(name, project))
        : [...names, project]
      : [];
    this.#show(next);
  }

  #show(next: readonly string[]): void {
    const query = next.map((name) => `project=${encodeURIComponent(name)}`);
    if (next.length === 0 && this.#state.now.home.length > 0) {
      query.push("all");
    }
    if (hasBoard()) {
      query.push("board");
    }
    history.replaceState(null, "", query.length > 0 ? `?${query.join("&")}` : location.pathname);
    this.#changed();
  }
}
