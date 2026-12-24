// The whole plan of one clanker: what it is, how far it is, and every step that it told, in order.
import { element, faceOf, track } from "./bits.js";
import { ICONS } from "./icons.js";
import { COLOURS, effortOf, modelOf } from "./model.js";
import { type Agent, ago, isResting, type State } from "./state.js";
import { capital, span, timeLeft } from "./topbar.js";
import { calledOf, find, sentenceOf } from "./words.js";

const TICK =
  '<svg class="tick" viewBox="0 0 24 24" role="img" aria-label="Done"><path d="M5 12.5l4.6 4.6L19 7.5"/></svg>';

const more = (count: number, word: string): HTMLElement[] =>
  count > 0 ? [element("li", "more", `${count} ${word} ${count === 1 ? "step" : "steps"}`)] : [];

export class Sheet {
  readonly #sheet = find("plan");
  #id = "";
  #key = "";
  #write: () => void = () => undefined;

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
    const time = quest && quest.done < quest.of ? timeLeft([{ ...agent, quest }]) : null;
    const key = JSON.stringify([agent.name, agent.model, agent.effort, job, quest, live, pace]);
    if (key === this.#key) {
      return;
    }
    this.#key = key;
    const head = element("header", "");
    head.innerHTML = faceOf(suit, isResting(kind));
    const crew = agents.filter((one) => one.project === project);
    head.append(element("h2", "", calledOf(agent, true, crew)), this.#facts(agent, state, machine));
    const steps = element("ol", "steps");
    if (quest) {
      const isOn = quest.now !== "" && quest.done < quest.of;
      steps.append(
        ...more(quest.done - quest.did.length, "earlier"),
        ...quest.did.map((text) => {
          const step = element("li", "did");
          step.innerHTML = TICK;
          step.append(text);
          return step;
        }),
        ...(isOn
          ? [element("li", "on", element("b", "", quest.now), element("small", "", live))]
          : []),
        ...quest.next.map((text) => element("li", "", text)),
        ...more(quest.of - quest.done - (isOn ? 1 : 0) - quest.next.length, "more"),
      );
    } else {
      steps.append(element("li", "on", element("b", "", live)));
    }
    const count = element(
      "p",
      "how",
      element("b", "", `${quest?.done ?? 0} of ${quest?.of ?? "?"}`),
    );
    count.append(
      quest
        ? quest.done === quest.of
          ? "All done"
          : time
            ? `${capital(span(time.low, time.high))} left`
            : ""
        : "It has not told its plan yet",
    );
    const from = this.#sheet.querySelector(".steps")?.scrollTop ?? 0;
    this.#sheet.replaceChildren(
      head,
      ...(job && !/through its list$/u.test(job) ? [element("p", "job", job)] : []),
      count,
      track(quest),
      steps,
    );
    steps.scrollTop = from;
  }

  #facts({ model, effort, project }: Agent, state: State, machine: string): HTMLElement {
    const facts = element("div", "facts");
    const on = element("p", "");
    const told = modelOf(model);
    if (told) {
      if (told.maker !== "other") {
        facts.style.setProperty("--maker", COLOURS[told.maker]);
        on.innerHTML = `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[told.maker]}"/></svg>`;
      }
      on.append(element("span", "", `${told.brand} ${told.name} ${effortOf(effort)}`.trim()));
      facts.append(on);
    }
    const place = machine === "here" ? "" : (state.now.machines[machine]?.label ?? "");
    facts.append(element("p", "", place ? `${project} on ${place}` : project));
    return facts;
  }
}
