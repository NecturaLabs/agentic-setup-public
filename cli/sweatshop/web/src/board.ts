// The board with everybody's plan. A lane for each project and a row for each clanker, read from left to right: how much
// is done, what is on, what comes next. A row opens the whole plan, and the head of a lane shows that project alone.
import { element, faceOf, settle, track } from "./bits.js";
import { ICONS } from "./icons.js";
import { COLOURS, modelOf } from "./model.js";
import { colourOf } from "./room.js";
import { type Agent, ago, isResting, type Seen, type State } from "./state.js";
import { tintOf } from "./tints.js";
import { capital, span, type Told, timeLeft } from "./topbar.js";
import { calledOf, find, fitText, put, sentenceOf } from "./words.js";

const LEAST = 13; // the smallest letters, in pixels
const [HEADS, STRIP, ROW] = [1.9, 2.75, 2.2]; // how tall each is at least, in letters
const [NAME, DONE, STEP] = [11, 9.4, 11]; // how wide

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Lane {
  project: string;
  agents: Agent[];
  element: HTMLElement;
}

/** How much of a plan has room in a row: lines of text in a cell, and steps ahead. */
interface Room {
  lines: number;
  /** Steps side by side, and in all. */
  many: number;
  ahead: number;
}

/** How far a project is, and how long it takes yet. */
function standing(agents: readonly Agent[]): { of: number; share: number; time: string } {
  const told = agents.filter((agent): agent is Told => agent.quest !== null);
  const done = told.reduce((sum, { quest }) => sum + quest.done, 0);
  const of = told.reduce((sum, { quest }) => sum + quest.of, 0);
  const time = done < of ? timeLeft(told) : null;
  return {
    of,
    time: of && done === of ? "All done" : time ? `${capital(span(time.low, time.high))} left` : "",
    share: of ? done / of : 0,
  };
}

export class Board {
  /** The projects in the order of their lanes. */
  lanes: Lane[] = [];
  /** Tells that the lane at this place is pointed at. */
  onPoint: (at: number) => void = () => undefined;
  readonly #board = find("board");
  readonly #tells = find("tells");
  readonly #rows = new Map<string, { element: HTMLElement; key: string; done: number }>();
  #layout = "";
  #news: { project: string; text: string; until: number } | null = null;
  #hovered = "";
  #isPointed = false;

  /** `only` shows one project alone, or all of them again when it is alone already; `open` shows a whole plan. */
  constructor(only: (project: string) => void, open: (id: string) => void) {
    this.#board.addEventListener("click", ({ target }) => {
      const at = target as Element;
      const id = at.closest<HTMLElement>("li[data-id]")?.dataset["id"];
      const strip = at.closest(".strip");
      if (id) {
        open(id);
      } else if (strip) {
        only(this.lanes.find((lane) => lane.element === strip.parentElement)?.project ?? "");
      }
    });
    const point = ({ target }: Event) => {
      const at = target as Element;
      this.#hovered = at.closest<HTMLElement>("li[data-id]")?.dataset["id"] ?? "";
      this.#isPointed = true;
      const lane = this.lanes.findIndex(({ element: one }) => one.contains(at));
      if (lane >= 0) {
        this.onPoint(lane);
      }
    };
    this.#board.addEventListener("pointerover", point);
    this.#board.addEventListener("focusin", point);
    this.#board.addEventListener("pointerleave", () => {
      this.#hovered = "";
      this.#isPointed = false;
    });
  }

  /**
   * Writes what is new; `isAlone` when only some projects are shown. The number of the lane where a step was just
   * finished, or somebody asks; else null.
   */
  write(
    agents: readonly Agent[],
    state: State,
    suit: (agent: Agent) => number,
    box: Box,
    isAlone: boolean,
  ): number | null {
    const projects = [...new Set(agents.map(({ project }) => project))];
    const isPlain = agents.length === 0;
    this.#board.classList.toggle("bare", isPlain);
    // As large as all lanes have room for.
    const units = HEADS + agents.length * ROW + projects.length * STRIP;
    const f = Math.max(LEAST, Math.min(box.h / units, box.w / 62, 28));
    const each = (box.h / f - HEADS - projects.length * STRIP) / Math.max(1, agents.length) - 0.2;
    const tall = Math.max(ROW - 0.2, Math.min(3.1, each));
    const wide = box.w / f - NAME - DONE - 5.6;
    const on = Math.min(24, wide * 0.54);
    const many = Math.max(1, Math.min(4, Math.floor((wide - on - 5) / STEP)));
    const room: Room = {
      lines: tall >= 2.7 ? 2 : 1,
      many,
      ahead: many * Math.max(1, Math.min(4, Math.floor((each + 0.3) / (tall + 0.3)))),
    };
    const layout = [box.x, box.y, box.w, box.h, f, tall, room.ahead]
      .map((n) => n.toFixed(1))
      .join("|");
    const isNew = layout !== this.#layout;
    this.#layout = layout;
    Object.assign(this.#board.style, {
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.w}px`,
      height: `${box.h}px`,
      fontSize: `${f}px`,
    });
    this.#board.style.setProperty("--row", `${tall.toFixed(2)}em`);
    this.#board.style.setProperty(
      "--cells",
      `${NAME}em ${DONE}em ${on.toFixed(1)}em minmax(0, 1fr)`,
    );
    this.#board.style.setProperty("--many", String(many));
    let news: number | null = null;
    const known = new Map(this.lanes.map((lane) => [lane.project, lane]));
    this.lanes = projects.map((project, i): Lane => {
      const crew = agents.filter((agent) => agent.project === project);
      const lane = known.get(project)?.element ?? this.#lane(project);
      this.#head(lane, crew, isAlone && projects.length === 1);
      const list = lane.lastElementChild as HTMLElement;
      const rows = crew.map((agent) => {
        const row = this.#row(agent, crew, state, suit(agent), room, isNew);
        news = row.isNews ? i : news;
        return row.element;
      });
      settle(list, rows);
      return { project, agents: crew, element: lane };
    });
    const present = new Set(agents.map(({ id }) => id));
    for (const id of this.#rows.keys()) {
      if (!present.has(id)) {
        this.#rows.delete(id);
      }
    }
    const heads = element("p", "heads cells", ...["", "Done", "Now", "Next"].map(headOf));
    const first = this.#board.firstElementChild ?? heads;
    settle(
      this.#board,
      isPlain
        ? [element("p", "none", "Nothing is planned. A lane comes up here when an agent starts.")]
        : [
            first.classList.contains("heads") ? (first as HTMLElement) : heads,
            ...this.lanes.map((lane) => lane.element),
          ],
    );
    if (isNew || news !== null) {
      this.#fit();
    }
    return news;
  }

  /** The words that wait to be fitted, which takes that they are on the page. */
  readonly #unfit: { one: HTMLElement; text: string; lines: number; end?: string }[] = [];

  #fit(): void {
    for (const { one, text, lines, end } of this.#unfit.splice(0)) {
      fitText(one, text, lines, 0.88, end ? { end } : {});
      one.title = text;
    }
  }

  #lane(project: string): HTMLElement {
    const name = element("b", "", project);
    const meter = element("span", "meter", element("i", ""), element("b", "share"));
    const strip = element("button", "strip cells", name, meter);
    strip.setAttribute("type", "button");
    strip.append(element("span", "time"), element("span", "go"));
    const lane = element("article", "lane", strip, element("ul", ""));
    lane.style.setProperty("--room", colourOf(tintOf(project)));
    this.#unfit.push({ one: name, text: project, lines: 1 });
    return lane;
  }

  #head(lane: HTMLElement, crew: readonly Agent[], isAlone: boolean): void {
    const { of, time, share } = standing(crew);
    put(lane.querySelector(".strip .share"), of ? `${Math.floor(share * 100)}%` : "");
    put(lane.querySelector(".strip .time"), time);
    put(lane.querySelector(".strip .go"), isAlone ? "Show all projects" : "Show only this");
    lane.style.setProperty("--share", share.toFixed(3));
    lane.classList.toggle("untold", of === 0);
  }

  #row(
    agent: Agent,
    crew: readonly Agent[],
    state: State,
    suit: number,
    room: Room,
    isNew: boolean,
  ): { element: HTMLElement; isNews: boolean } {
    const kind = state.seen(agent);
    const { quest } = agent;
    const live =
      kind === "rest" || kind === "done"
        ? `Resting for ${ago(state.time - agent.since)}`
        : sentenceOf(agent, kind, state);
    const known = this.#rows.get(agent.id);
    const key = JSON.stringify([agent.name, agent.model, kind, live, quest, crew.length, suit]);
    if (known && known.key === key && !isNew) {
      return { element: known.element, isNews: false };
    }
    const hasStep = known !== undefined && (quest?.done ?? 0) > known.done;
    if (hasStep) {
      const last = quest?.did.at(-1);
      const text = last ? `Just done: ${last}` : "One more step is done";
      this.#news = { project: agent.project, text, until: performance.now() + 9000 };
    }
    // A row keeps its element, so that nobody loses the one that is pointed at or has the focus.
    const row = known?.element ?? element("li", "");
    const name = calledOf(agent, true, crew);
    row.dataset["id"] = agent.id;
    row.dataset["kind"] = kind;
    const who = (row.firstElementChild as HTMLElement | null) ?? element("button", "one cell");
    this.#who(who, agent, name, suit, kind);
    const cells = [who, done(agent), this.#now(agent, kind, live, room), this.#next(agent, room)];
    settle(row, cells);
    row.classList.remove("lit");
    if (hasStep) {
      row.classList.add("lit");
    }
    this.#rows.set(agent.id, { element: row, key, done: quest?.done ?? 0 });
    queueMicrotask(() => this.#fit());
    const isAsking = kind === "ask" && known !== undefined && !known.key.includes('"ask"');
    return { element: row, isNews: hasStep || isAsking };
  }

  #who(who: HTMLElement, agent: Agent, name: string, suit: number, kind: Seen): void {
    const model = modelOf(agent.model);
    const key = JSON.stringify([name, suit, model, isResting(kind)]);
    if (who.dataset["key"] !== key) {
      who.dataset["key"] = key;
      who.setAttribute("type", "button");
      who.setAttribute("aria-haspopup", "dialog");
      who.innerHTML = faceOf(suit, isResting(kind));
      who.append(element("b", ""));
      if (model && model.maker !== "other") {
        who.style.setProperty("--maker", COLOURS[model.maker]);
        who.insertAdjacentHTML(
          "beforeend",
          `<svg class="mark" viewBox="0 0 24 24" role="img" aria-label="${model.brand}"><path d="${ICONS[model.maker]}"/></svg>`,
        );
      }
    }
    this.#unfit.push({ one: who.querySelector("b") as HTMLElement, text: name, lines: 1 });
  }

  /** The note with the step that is on, with what is done about it at this moment where that has room. */
  #now({ quest }: Agent, kind: Seen, live: string, room: Room): HTMLElement {
    const [main, small] = [element("b", ""), element("small", "")];
    const isFinished = quest !== null && quest.done >= quest.of;
    // Who asks or rests says so first: that is what counts then.
    const isPlain = kind === "ask" || isResting(kind);
    const step = isFinished ? "All done" : isPlain ? live : quest?.now || live;
    const more = isFinished ? live : isPlain ? (kind === "ask" ? "" : (quest?.now ?? "")) : live;
    const isBoth = room.lines > 1 && more !== "" && more !== step;
    // Of a question it has to be seen that it goes on.
    const end = kind === "ask" ? "\u2026" : "";
    this.#unfit.push({ one: main, text: step, lines: isBoth ? 1 : room.lines, end });
    if (isBoth) {
      this.#unfit.push({ one: small, text: more, lines: 1 });
    }
    return element("div", isFinished ? "on won" : "on", main, small);
  }

  #next({ quest }: Agent, { lines, many, ahead }: Room): HTMLElement {
    const plan = element("ol", "to");
    if (!quest) {
      plan.append(element("li", "more", "No plan told yet"));
      return plan;
    }
    const rest = quest.of - quest.done - (quest.now ? 1 : 0);
    const shown = quest.next.slice(0, ahead);
    for (const [i, text] of shown.entries()) {
      const step = element("span", "");
      const place = element("li", "", step);
      place.style.gridColumn = String((i % many) + 1);
      plan.append(place);
      this.#unfit.push({ one: step, text, lines });
    }
    const left = rest - shown.length;
    if (left > 0) {
      const word = shown.length > 0 ? "more" : left === 1 ? "more step" : "more steps";
      plan.append(element("li", "more", `${left} ${word}`));
    } else if (rest <= 0 && quest.done < quest.of) {
      plan.append(element("li", "more", "This is the last step"));
    }
    return plan;
  }

  /** Marks the lane that is spoken of, and says a word about it. */
  tell(at: number, place: { x: number; y: number; w: number; f: number }, state: State): void {
    for (const [i, lane] of this.lanes.entries()) {
      lane.element.classList.toggle("told", i === at && this.lanes.length > 1);
    }
    const lane = this.lanes[at];
    const one = lane?.agents.find(({ id }) => id === this.#hovered);
    const says = lane
      ? one
        ? this.#wordOn(one, state)
        : this.#speech(lane, state)
      : "Nobody has a plan yet.";
    Object.assign(this.#tells.style, {
      left: `${place.x}px`,
      top: `${place.y}px`,
      maxWidth: `${place.w}px`,
      fontSize: `${place.f}px`,
    });
    const [title, text] = lane
      ? [one ? calledOf(one, true, lane.agents) : lane.project, says]
      : ["", says];
    if (this.#tells.textContent !== title + text) {
      this.#tells.replaceChildren(...(title ? [element("b", "", title)] : []), text);
    }
  }

  #wordOn(agent: Agent, state: State): string {
    const kind = state.seen(agent);
    if (kind === "ask") {
      return "Needs your answer";
    }
    if (isResting(kind)) {
      return `Resting for ${ago(state.time - agent.since)}`;
    }
    const { time } = standing([agent]);
    return time || sentenceOf(agent, kind, state);
  }

  #speech({ project, agents }: Lane, state: State): string {
    const asks = agents.filter((agent) => state.seen(agent) === "ask");
    if (asks.length > 0) {
      const [one] = asks;
      return asks.length === 1 && one
        ? `${calledOf(one, true, agents)} needs your answer`
        : `${asks.length} need your answer`;
    }
    const news = this.#news;
    if (news && news.project === project && news.until > performance.now()) {
      return news.text;
    }
    const busy = agents.filter((agent) => !isResting(state.seen(agent))).length;
    const { of, time } = standing(agents);
    if (busy === 0) {
      const last = Math.max(...agents.map(({ since }) => since));
      return time === "All done" ? "All steps are done" : `Resting for ${ago(state.time - last)}`;
    }
    if (time || of === 0) {
      return time || "No plan told yet";
    }
    return busy === 1 ? "One clanker is on it" : `${busy} clankers are on it`;
  }

  show(isOn: boolean): void {
    this.#board.hidden = !isOn;
    this.#tells.hidden = !isOn;
    document.body.classList.toggle("boarded", isOn);
    if (!isOn) {
      this.#rows.clear();
      this.lanes = [];
      this.#layout = "";
      this.#board.replaceChildren();
    }
  }

  /** Where the middle of each lane is, in pixels from the top of the board. */
  middles(): number[] {
    return this.lanes.map(
      ({ element: lane }) => lane.offsetTop + lane.offsetHeight / 2 - this.#board.scrollTop,
    );
  }

  /** Brings a lane into sight where they do not all fit. */
  reveal(at: number): void {
    const lane = this.lanes[at]?.element;
    if (lane && !this.#isPointed && this.#board.scrollHeight > this.#board.clientHeight + 2) {
      this.#board.scrollTo({
        top: lane.offsetTop - this.#board.clientHeight / 2 + lane.offsetHeight / 2,
        behavior: document.body.classList.contains("still") ? "auto" : "smooth",
      });
    }
  }
}

const headOf = (word: string): HTMLElement => element("span", "", word);

function done({ quest }: Agent): HTMLElement {
  const told = element("span", "", element("b", "", String(quest?.done ?? 0)));
  told.append(` of ${quest?.of ?? "?"}`);
  return element("div", "did", told, track(quest));
}
