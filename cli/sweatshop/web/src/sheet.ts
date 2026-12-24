// The whole plan of one clanker: what it is, how far it is, and every step that it told, in order.
import { element, faceOf, settle, track } from "./bits.js";
import { ICONS } from "./icons.js";
import { COLOURS, effortOf, modelOf } from "./model.js";
import { capital, span, timeLeft } from "./outlook.js";
import { type Agent, ago, isResting, type State } from "./state.js";
import { calledOf, find, put, sentenceOf } from "./words.js";

const TICK =
  '<svg class="tick" viewBox="0 0 24 24" role="img" aria-label="Done"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>';

const more = (count: number, word: string): HTMLElement[] =>
  count > 0 ? [element("li", "more", `${count} ${word} ${count === 1 ? "task" : "tasks"}`)] : [];

/** Writes markup of this page's own making, when it is another than before. */
function fill(one: HTMLElement, inner: string): void {
  if (one.dataset["was"] !== inner) {
    one.dataset["was"] = inner;
    one.innerHTML = inner;
  }
}

export class Sheet {
  readonly #sheet = find("plan");
  /** Its parts stay in place and only what is in them changes, so that nobody loses the focus or a selection. */
  readonly #face = element("div", "");
  readonly #name = element("h2", "");
  readonly #facts = element("div", "facts");
  readonly #job = element("p", "job");
  readonly #asks = element("p", "asks");
  readonly #count = element("p", "how");
  readonly #bar = element("div", "");
  readonly #steps = element("ol", "steps");
  #id = "";
  #key = "";
  #write: () => void = () => undefined;

  constructor() {
    this.#name.id = "planned";
    const close = element("button", "close");
    close.setAttribute("type", "button");
    close.setAttribute("aria-label", "Close");
    close.setAttribute("autofocus", "");
    close.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
    close.addEventListener("click", () => this.close());
    this.#face.style.display = "contents";
    const head = element("header", "", this.#face, this.#name, close, this.#facts);
    this.#sheet.append(head, this.#job, this.#asks, this.#count, this.#bar, this.#steps);
  }

  open(id: string): void {
    this.#id = id;
    this.#key = "";
    this.#write();
    this.#sheet.showPopover();
    this.#sheet.querySelector(".steps .on")?.scrollIntoView({ block: "center" });
  }

  close(): void {
    this.#id = "";
    this.#sheet.hidePopover();
  }

  /** Writes what is new about the one that is shown, and closes when it has left. */
  write(agents: readonly Agent[], state: State, suit: (agent: Agent) => number): void {
    this.#write = () => {
      const agent = agents.find(({ id }) => id === this.#id);
      if (agent) {
        this.#tell(agent, agents, state, suit(agent));
      } else if (this.#id) {
        this.close();
      }
    };
    this.#write();
  }

  #tell(agent: Agent, agents: readonly Agent[], state: State, suit: number): void {
    const { quest, machine, project, job, pace } = agent;
    const kind = state.seen(agent);
    const live = isResting(kind)
      ? `Resting for ${ago(state.time - agent.since)}`
      : sentenceOf(agent, kind, state);
    const crew = agents.filter((one) => one.project === project);
    const time = quest && quest.done < quest.of ? timeLeft([{ ...agent, quest }], crew) : null;
    const key = JSON.stringify([
      agent.name,
      agent.model,
      agent.effort,
      job,
      quest,
      kind,
      live,
      pace,
      time ? span(time.left, time.left) : "",
    ]);
    if (key === this.#key) {
      return;
    }
    this.#key = key;
    fill(this.#face, faceOf(suit, isResting(kind)));
    put(this.#name, calledOf(agent, true, crew));
    this.#tellFacts(agent, state, machine);
    put(this.#job, /through its list$/u.test(job) ? "" : job);
    const isAsking = kind === "ask";
    put(this.#asks, isAsking ? live : "");
    const steps: HTMLElement[] = [];
    if (quest) {
      const isOn = quest.now !== "" && quest.done < quest.of;
      steps.push(
        ...more(quest.done - quest.did.length, "earlier"),
        ...quest.did.map((text) => {
          const step = element("li", "did");
          step.innerHTML = TICK;
          step.append(text);
          return step;
        }),
        ...(isOn
          ? [
              element(
                "li",
                "on",
                element("b", "", quest.now),
                ...(isAsking ? [] : [element("small", "", live)]),
              ),
            ]
          : []),
        ...quest.next.map((text) => element("li", "", text)),
        ...more(quest.of - quest.done - (isOn ? 1 : 0) - quest.next.length, "more"),
      );
    } else if (!isAsking) {
      steps.push(element("li", "on", element("b", "", live)));
    }
    const left = quest
      ? quest.done === quest.of
        ? "All done"
        : time
          ? `${capital(span(time.left, time.left))} left`
          : ""
      : "It has not told its plan yet";
    const told = element("b", "", `${quest?.done ?? 0} of ${quest?.of ?? "?"}`);
    fill(this.#count, told.outerHTML + element("span", "", left).outerHTML);
    this.#bar.replaceChildren(track(quest)); // markup may not carry its own style here
    settle(
      this.#steps,
      steps.map((step, i) => {
        const old = this.#steps.children[i] as HTMLElement | undefined;
        return old?.outerHTML === step.outerHTML ? old : step;
      }),
    );
  }

  #tellFacts({ model, effort, project }: Agent, state: State, machine: string): void {
    const facts = element("div", "");
    const on = element("p", "");
    const told = modelOf(model);
    if (told) {
      if (told.maker !== "other") {
        this.#facts.style.setProperty("--maker", COLOURS[told.maker]);
        on.innerHTML = `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[told.maker]}"/></svg>`;
      }
      on.append(element("span", "", `${told.brand} ${told.name} ${effortOf(effort)}`.trim()));
      facts.append(on);
    }
    const place = machine === "here" ? "" : (state.now.machines[machine]?.label ?? "");
    facts.append(element("p", "", place ? `${project} on ${place}` : project));
    fill(this.#facts, facts.innerHTML);
  }
}
