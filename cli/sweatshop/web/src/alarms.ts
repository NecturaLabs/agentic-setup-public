// What is wrong with the connections: a small note for each, with a sign, which can be put away.
import { element, keep, recall, settle } from "./bits.js";
import { ago, type State } from "./state.js";

export interface Alarm {
  /** What it is about, which stays the same while its words change. */
  key: string;
  /** "!" for what was lost, "?" for what was never heard. */
  sign: "!" | "?";
  text: string;
  /** How long it has been so. */
  time: string;
}

export function alarmsOf(state: State): Alarm[] {
  if (state.isCut) {
    const text = "The server does not answer. This is how it was last seen";
    return [{ key: "server", sign: "!", text, time: "" }];
  }
  return [
    ...Object.entries(state.now.machines)
      .filter(([, { lost }]) => lost > 0)
      .map(
        ([name, { lost, label }]): Alarm => ({
          key: name,
          sign: "!",
          text: `No word from ${label}`,
          time: ` for ${ago(lost)}`,
        }),
      ),
    ...state.unmet.map(
      ([name, label]): Alarm => ({
        key: name,
        sign: "?",
        text: `${label} was not reached yet`,
        time: "",
      }),
    ),
  ];
}

const SIGNS = {
  "!": '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="plate" d="M10.3 3.6a2 2 0 013.4 0l8.4 14.3a2 2 0 01-1.7 3.1H3.6a2 2 0 01-1.7-3.1z"/><path d="M12 9v4.8M12 17.4v.1"/></svg>',
  "?": '<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="plate" cx="12" cy="12" r="10.4"/><path d="M8.9 9.3a3.2 3.2 0 116 1.5c-.6 1.2-2.7 1.6-2.7 3.4M12.1 17.6v.1"/></svg>',
} as const;

const KEY = "put-away";

/** Keeps one note for each alarm. One that was put away comes back only after all was well in between. */
export class Alarms {
  readonly #box: HTMLElement;
  readonly #notes = new Map<string, HTMLElement>();
  #away: Set<string>;
  #newest: Alarm[] = [];
  #awaited: readonly string[] = [];

  constructor(box: HTMLElement, changed: () => void) {
    this.#box = box;
    this.#away = new Set(JSON.parse(recall(KEY) ?? "[]") as string[]);
    box.addEventListener("click", ({ target }) => {
      const note = (target as Element).closest("button")?.parentElement;
      const [key] = [...this.#notes].find(([, one]) => one === note) ?? [];
      if (key) {
        this.#keep(new Set([...this.#away, key]));
        this.write(this.#newest, this.#awaited);
        changed();
      }
    });
  }

  #keep(away: Set<string>): void {
    this.#away = away;
    keep(KEY, JSON.stringify([...away]));
  }

  /** `awaited` are the computers that were not reached, also those that have some time left for it. */
  write(alarms: Alarm[], awaited: readonly string[]): void {
    this.#newest = alarms;
    this.#awaited = awaited;
    const known = new Set([...alarms.map(nameOf), ...awaited.map((key) => `${key}?`)]);
    // While the server is silent nobody knows how the other computers are.
    if (!known.has("server!") && [...this.#away].some((key) => !known.has(key))) {
      this.#keep(new Set([...this.#away].filter((key) => known.has(key))));
    }
    const shown = alarms.filter((alarm) => !this.#away.has(nameOf(alarm)));
    settle(
      this.#box,
      shown.map((alarm) => this.#note(alarm)),
    );
    const names = new Set(shown.map(nameOf));
    for (const key of this.#notes.keys()) {
      if (!names.has(key)) {
        this.#notes.delete(key);
      }
    }
  }

  #note(alarm: Alarm): HTMLElement {
    const known = this.#notes.get(nameOf(alarm)) ?? this.#create(alarm);
    this.#notes.set(nameOf(alarm), known);
    const time = known.querySelector(".time") as HTMLElement;
    if (time.textContent !== alarm.time) {
      time.textContent = alarm.time;
    }
    return known;
  }

  #create({ sign, text }: Alarm): HTMLElement {
    const time = element("span", "time");
    time.setAttribute("aria-hidden", "true"); // or it would be read out again each minute
    const close = element("button", "");
    close.setAttribute("type", "button");
    close.setAttribute("aria-label", `Put away: ${text}`);
    close.title = "Put away";
    close.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    const note = element("p", "", element("span", "", text), time, close);
    note.insertAdjacentHTML("afterbegin", SIGNS[sign]);
    note.dataset["sign"] = sign;
    return note;
  }
}

const nameOf = ({ key, sign }: Alarm): string => key + sign;
