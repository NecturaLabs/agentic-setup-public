// The top bar: the title, how it goes in one sentence, how far it is, the time left, and which projects are shown.

import { Alarms, alarmsOf } from "./alarms.js";
import { writeOverview } from "./limits.js";
import { type Outlook, outlookOf, percent } from "./outlook.js";
import type { Paging } from "./pages.js";
import { colourOf } from "./room.js";
import { type Agent, isResting, type State, same } from "./state.js";
import { tintOf } from "./tints.js";
import { find, put } from "./words.js";

/** Whether the address asks for the board instead of the rooms. */
export const hasBoard = (): boolean => new URLSearchParams(location.search).has("board");

/** The page asked for in the address, from nought. */
export const pageAsked = (): number =>
  Math.max(1, Math.floor(Number(new URLSearchParams(location.search).get("page")) || 1)) - 1;

/** The projects asked for in the address, else the usual ones; none means all. */
export function chosen({ now }: State): string[] {
  const asked = new URLSearchParams(location.search);
  if (asked.has("all")) {
    return [];
  }
  const names = asked.getAll("project").filter(Boolean);
  return names.length > 0 ? names : now.home;
}

/** What the bar says: how many need their person, and how many are at work. */
export function summary(agents: readonly Agent[], state: State): { call: string; line: string } {
  const kinds = agents.map((agent) => state.seen(agent));
  const total = agents.length;
  const asks = kinds.filter((kind) => kind === "ask").length;
  const busy = kinds.filter((kind) => !isResting(kind) && kind !== "ask").length;
  const parts: string[] = [];
  if (state.isCut) {
    parts.push("");
  } else if (!total) {
    parts.push("Nobody is at work. A clanker comes in when an agent starts");
  } else if (busy) {
    parts.push(
      `${busy === total ? total : `${busy} of ${total}`} ${total === 1 ? "clanker" : "clankers"} at work`,
    );
  } else if (!asks) {
    parts.push(total === 1 ? "The only clanker is resting" : `All ${total} clankers are resting`);
  }
  return {
    call: asks ? `${asks} ${asks === 1 ? "needs" : "need"} you` : "",
    line: parts.filter(Boolean).join(", "),
  };
}

export class TopBar {
  readonly #changed: (isAnew: boolean) => void;
  readonly #state: State;
  readonly #alarms: Alarms;

  #paging: Paging | null = null;

  /** `changed` is told whether it is another page, where nobody comes in one by one; `call` that whoever needs somebody is to be seen. */
  constructor(state: State, changed: (isAnew: boolean) => void, call: () => void) {
    this.#state = state;
    this.#changed = changed;
    this.#alarms = new Alarms(find("alarms"), () => changed(false));
    find("call").addEventListener("click", call);
    for (const [name, by] of [
      ["before", -1],
      ["after", 1],
    ] as const) {
      find(name).addEventListener("click", () => this.turn((this.#paging?.at ?? 0) + by));
    }
    find("plans").addEventListener("click", () => {
      const asked = location.search
        .slice(1)
        .split("&")
        .filter((part) => part && !/^board(?:=|$)/u.test(part));
      const query = hasBoard() ? asked : [...asked, "board"];
      history.pushState(null, "", query.length > 0 ? `?${query.join("&")}` : location.pathname);
      this.#changed(true);
    });
  }

  #fitted = "";

  /** `agents` are all that were chosen, on whatever page. */
  write(agents: readonly Agent[], paging: Paging): void {
    const state = this.#state;
    this.#paging = paging;
    const title = state.now.title || "The sweatshop";
    put(find("title"), title);
    const { call, line } = summary(agents, state);
    put(find("call"), call);
    this.#alarms.write(alarmsOf(state), state.awaited);
    const tab = call ? `(${call.split(" ")[0]}) ${title}` : title;
    if (document.title !== tab) {
      document.title = tab;
    }
    find("plans").setAttribute("aria-pressed", String(hasBoard()));
    this.#progress(outlookOf(agents, state), agents.length);
    writeOverview(find("quotas"), find("gauge"), agents, state);
    this.#projects(paging, chosen(state));
    this.#pager(paging);
    this.#fit(line);
  }

  /** Once all else in the bar is written: its last parts go first, and never half a word. The projects get a line of their own where even who needs somebody would not fit beside them. */
  #fit(line: string): void {
    const header = document.querySelector("header") as HTMLElement;
    const [box, words, nav] = [find("summary"), find("line"), find("projects")];
    const key = [innerWidth, line, find("title"), find("call"), nav, find("gauge")]
      .map((one) => (one instanceof HTMLElement ? one.textContent : one))
      .join("|");
    if (key === this.#fitted) {
      return;
    }
    this.#fitted = key;
    box.title = line;
    const parts = line.split(", ");
    const hasRoom = () => {
      for (let left = parts.length; left >= 0; left--) {
        words.textContent = parts.slice(0, left).join(", ");
        if (box.scrollWidth <= box.clientWidth + 1 && header.scrollWidth <= header.clientWidth) {
          return true;
        }
      }
      return false;
    };
    header.classList.remove("crowded");
    if (!hasRoom() && nav.textContent !== "") {
      header.classList.add("crowded");
      hasRoom();
    }
  }

  /** How far it is with what is shown; `total` is how many robots that are, with a list of steps or without. */
  #progress({ share, left, basis, isWhole, count }: Outlook, total: number): void {
    find("progress").hidden = !total;
    put(find("percent"), share === null ? "" : `${percent(share)}%`);
    const bar = find("bar");
    bar.style.setProperty("--share", (share ?? 0).toFixed(4));
    bar.setAttribute("aria-label", isWhole ? "Work done" : "Tasks done");
    // Where nobody told a plan it is not known how far they are, which is not nothing.
    if (share === null) {
      bar.removeAttribute("aria-valuenow");
    } else {
      bar.setAttribute("aria-valuenow", String(percent(share)));
    }
    bar.title = count;
    put(find("left"), left || (share === null ? "No plan told yet" : ""));
    find("left").title = basis;
  }

  /** Goes to a page, of the chosen projects where those have more than one, else of all. */
  turn(page: number): void {
    if (page < 0 || page >= (this.#paging?.pages.length ?? 1)) {
      return;
    }
    this.#show(this.#paging?.isOwn ? chosen(this.#state) : [], page);
  }

  #pager({ at, pages }: Paging): void {
    find("pager").hidden = pages.length < 2;
    put(find("page"), `${at + 1} of ${pages.length}`);
    for (const [name, isEnd] of [
      ["before", at === 0],
      ["after", at === pages.length - 1],
    ] as const) {
      // It keeps the focus of whoever has pressed it up to the end.
      find(name).setAttribute("aria-disabled", String(isEnd));
    }
  }

  #projects(paging: Paging, names: string[]): void {
    const projects = [...paging.projects].sort(([a], [b]) => a.localeCompare(b));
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
    const nav = find("tabs");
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

  #show(next: readonly string[], page = 0): void {
    const query = next.map((name) => `project=${encodeURIComponent(name)}`);
    if (next.length === 0 && this.#state.now.home.length > 0) {
      query.push("all");
    }
    if (page > 0) {
      query.push(`page=${page + 1}`);
    }
    if (hasBoard()) {
      query.push("board");
    }
    history.replaceState(null, "", query.length > 0 ? `?${query.join("&")}` : location.pathname);
    this.#changed(page !== (this.#paging?.at ?? 0));
  }
}
