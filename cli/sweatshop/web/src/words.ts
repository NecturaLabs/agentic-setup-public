// The words in the rooms: what each robot says, its name, its job and how far it is.
import type { Actor, News } from "./actor.js";
import { ICONS } from "./icons.js";
import { COLOURS, effortOf, type Maker, modelOf } from "./model.js";
import type { View } from "./plan.js";
import { suitOf } from "./robot.js";
import { colourOf } from "./room.js";
import { type Agent, ago, isResting, type Seen, type State } from "./state.js";
import { tintOf } from "./tints.js";

const LEAST = 14; // pixels: a smaller name cannot be read from a chair
const READ = 0.5; // seconds that words stay before others take their place

export const find = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.querySelector(`#${id}`) as T;

/** Changes a text only when it is another one, so that nothing flickers. */
export function put(one: Element | null, text: string): void {
  if (one && one.textContent !== text) {
    one.textContent = text;
  }
}

export function sentenceOf(agent: Agent, kind: Seen, state: State): string {
  if (kind === "lost") {
    return `No word for ${ago(state.lostFor(agent))}`;
  }
  return kind === "quiet" ? `Quiet for ${ago(state.time - agent.since)}` : agent.text;
}

const WEAK =
  /^(?:a|an|the|to|of|and|or|with|in|on|for|at|by|from|see|its|is|are|was|be|has|will|can|should|how|which|what|new|that|as|into|per|no|not|but|if|all|vs|via)$/iu;

/** The words that make a whole phrase of `text` cut after `count` words. */
function phrase(words: string[], count: number): string {
  let end = count;
  while (end > 1 && WEAK.test(words[end - 1] ?? "")) {
    end -= 1;
  }
  return words
    .slice(0, end)
    .join(" ")
    .replace(/[,;:(-]+$/u, "");
}

/** How `text` came to fit: its lines, and how much smaller its letters are. */
interface Fit {
  lines: number;
  size: number;
}

/** Shows `text` in at most `most` lines and `tall` pixels; its letters shrink from `from` to `least` before a word goes. `end` marks where some did. */
export function fitText(
  one: HTMLElement,
  plain: string,
  most: number,
  least: number,
  { from = 1, tall = Number.POSITIVE_INFINITY, end = "" } = {},
): Fit {
  // A line may end within a word that has a hyphen only where there are more lines than one.
  const text = most > 1 ? plain : plain.replace(/(\w)-(?=\w)/gu, "$1-\u2060");
  put(one, most < 1 ? "" : text);
  one.style.fontSize = "";
  if (!text || most < 1) {
    return { lines: 0, size: from };
  }
  const usual = Number.parseFloat(getComputedStyle(one).fontSize);
  let high = 0;
  const count = () => {
    high = Number.parseFloat(getComputedStyle(one).lineHeight);
    return Math.round(one.scrollHeight / high);
  };
  const isFull = () =>
    count() > most || one.scrollHeight > tall || one.scrollWidth > one.clientWidth + 1;
  let size = from;
  one.style.fontSize = size === 1 ? "" : `${usual * size}px`;
  while (isFull() && size > least) {
    size = Math.max(least, size - 0.04);
    one.style.fontSize = `${usual * size}px`;
  }
  const words = text.split(" ");
  for (let left = words.length - 1; left > 0 && isFull(); left--) {
    put(one, phrase(words, left) + end);
  }
  return { lines: count(), size };
}

/** What a robot is called where the page tells its project already: "Atlas agent" is "Agent" there. */
export function calledOf(
  { name, project, id }: Agent,
  isTold: boolean,
  agents: readonly Agent[],
): string {
  const words = project.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!isTold || words.length === 0) {
    return name;
  }
  const between = "[^\\p{L}\\p{N}]";
  const start = new RegExp(`^${words.join(`${between}+`)}(?![\\p{L}\\p{N}])${between}*`, "iu");
  const [whole = ""] = start.exec(name) ?? [];
  if (!whole) {
    return name;
  }
  const rest = name.slice(whole.length);
  if (rest && !/^(?:agent|lead)$/iu.test(rest)) {
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return /^lead$/iu.test(rest) || agents.some(({ parent }) => parent === id) ? "Lead" : "Agent";
}

/** What a card's words depend on beside its agent. */
export interface Ground {
  view: View;
  called: string;
}

/**
 * The forms of the line with the model, the fullest first: its letters shrink a little before the maker's name goes,
 * which its mark tells too, then words of the effort, and last the words of its count and the model.
 */
const TAGS = [
  { isSlim: false, cut: (effort: string) => effort },
  { isSlim: true, cut: (effort: string) => effort },
  { isSlim: true, cut: (effort: string) => effort.replace(" Effort", "") },
  { isSlim: true, cut: () => "" },
  { isSlim: true, cut: () => "", isShort: true },
  { isSlim: true, cut: () => "", isShort: true, isNameless: true },
].flatMap((form) =>
  [0.84, 0.8, 0.77, 0.74].map((size) => ({ isShort: false, isNameless: false, ...form, size })),
);

/** One robot's words. */
export class Card {
  readonly element = document.createElement("li");
  /** How much smaller its name has to be, and which of the forms its tag needs. */
  nameSize = 1;
  tag = 0;
  #called = "";
  #shape = "";
  #count = { short: "", full: "" };
  #hasShort = false;
  /** Pixels from its robot to both ends of its bay. */
  #reach = { left: 0, right: 0 };
  #said = "";
  #shownMark = "";
  #offset = 0;
  /** Where its robot's place is on the page, and on which floor. */
  #at = 0;
  #row = 0;
  /** Half as wide as its bubble, how far that is from its place, and what was written of that last. */
  #half = 0;
  #move = 0;
  #put = "";
  #key = "";
  #fitted: string | null = null;
  #saidAt = -9;
  readonly #now: Element;
  readonly #live: Element;
  readonly #says: HTMLElement;
  readonly #name: HTMLElement;
  readonly #maker: HTMLElement;
  readonly #model: HTMLElement;
  readonly #job: HTMLElement;
  readonly #place: HTMLElement;
  readonly #tag: HTMLElement;
  readonly #effort: HTMLElement;
  readonly #away: HTMLElement;
  readonly #track: HTMLElement;
  readonly #bar: HTMLElement;
  /** Beside the name, where there is one line only, and above the bar. */
  readonly #counts: HTMLElement[];

  constructor(suitIndex: number) {
    const pattern = find<HTMLTemplateElement>("card").content.firstElementChild as HTMLElement;
    this.element = pattern.cloneNode(true) as HTMLLIElement;
    const part = (name: string) => this.element.querySelector(`.${name}`) as HTMLElement;
    this.#says = part("says");
    this.#now = part("now");
    this.#live = part("live");
    this.#name = part("name");
    this.#maker = part("maker");
    this.#model = part("model");
    this.#job = part("job");
    this.#place = part("place");
    this.#tag = part("tag");
    this.#effort = part("effort");
    this.#away = part("away");
    this.#track = part("who");
    this.#bar = part("bar");
    this.#counts = [...this.element.querySelectorAll<HTMLElement>(".count")];
    this.element.style.setProperty("--suit", suitOf(suitIndex));
  }

  /** Puts it over its bay. */
  place({ u, f, isTight, rows }: View, { cell }: Actor): void {
    const wide = cell.w * u;
    const axis = (cell.axis - cell.x) * u;
    // Its name and bar are in the middle under it, or a little beside that where the bay has no room.
    const own = isTight ? wide - 20 : Math.min(wide - 1.6 * f, 19 * f);
    const from = Math.max(0.8 * f, Math.min(axis - own / 2, wide - 0.8 * f - own));
    this.element.style.setProperty("--w", `${wide}px`);
    this.element.style.setProperty("--own", `${own}px`);
    this.element.style.setProperty("--from", `${isTight ? 10 : from}px`);
    this.element.style.setProperty("--axis", `${axis}px`);
    this.element.style.transform = `translate(${cell.x * u}px, ${(rows[cell.row]?.floor ?? 0) * u}px)`;
    this.#reach = { left: axis, right: wide - axis };
    this.#at = cell.axis * u;
    this.#row = cell.row;
    this.#fitted = null;
  }

  /** Points the bubble at its robot and goes along with it: the tail moves first, the bubble only as far as it must. */
  follow(offset: number, isVisiting: boolean): void {
    this.element.classList.toggle("visits", isVisiting);
    if (this.#says.textContent !== this.#fitted) {
      this.#fitted = this.#says.textContent;
      this.#half = this.#says.offsetWidth / 2;
    }
    const { left, right } = this.#reach;
    const inBay = Math.max(this.#half + 5 - left, Math.min(right - this.#half - 5, 0));
    this.#offset = offset;
    this.#move = this.#near(inBay);
  }

  /** The nearest place to this one where the bubble still points at its robot. */
  #near(move: number): number {
    const room = Math.max(0, this.#half - 22);
    return Math.max(this.#offset - room, Math.min(this.#offset + room, move));
  }

  /** Makes way for the bubble of a visitor, as far as its own robot allows. */
  yieldTo(visitor: Card): void {
    const [own, other] = [this.#at + this.#move, visitor.#at + visitor.#move];
    const over = this.#half + visitor.#half + 8 - Math.abs(own - other);
    if (visitor.#row === this.#row && over > 0) {
      this.#move = this.#near(this.#move + (own < other ? -over : over));
    }
  }

  /** Puts the bubble where it goes, if that is new. */
  settle(): void {
    const [move, tail] = [this.#move.toFixed(1), (this.#offset - this.#move).toFixed(1)];
    if (`${move}|${tail}` !== this.#put) {
      this.#put = `${move}|${tail}`;
      this.#says.style.setProperty("--tail", `${tail}px`);
      this.#says.style.setProperty("--move", `${move}px`);
    }
  }

  /** Writes what is new; seconds until it wants to be asked again, or 0. */
  write(
    agent: Agent,
    kind: Seen,
    state: State,
    { view, called }: Ground,
    news: News | null,
  ): number {
    const wait = this.#say(agent, kind, state, view.isTight, news);
    if (this.element.dataset["kind"] !== kind) {
      this.element.dataset["kind"] = kind;
    }
    this.#called = called;
    this.#name.title = agent.name;
    const model = modelOf(agent.model);
    this.#mark(model?.maker ?? "other");
    put(this.#maker, model?.brand ?? "");
    put(this.#model, model?.name ?? "");
    this.#effort.title = effortOf(agent.effort);
    // This computer's own go without a label.
    const place = agent.machine === "here" ? "" : (state.now.machines[agent.machine]?.label ?? "");
    this.#place.hidden = this.#away.toggleAttribute("hidden", !place);
    put(this.#place.lastElementChild, place);
    this.#place.title = place && `Runs on ${place}`;
    this.element.style.setProperty("--maker", COLOURS[model?.maker ?? "other"]);
    this.#job.title = agent.job;
    this.#tag.title = [model?.brand, model?.name, effortOf(agent.effort)].filter(Boolean).join(" ");
    this.#progress(agent, kind);
    this.#fit(view, kind);
    return wait;
  }

  /** Makes all words fit in full: more lines first, then smaller letters. What others must match is only measured. */
  #fit({ isTight, said, lines, called, tall, f }: View, kind: Seen): void {
    const wide = this.element.style.getPropertyValue("--w");
    const count = this.#count.short.length;
    const key = [
      this.#said,
      this.#called,
      this.#job.title,
      this.#maker.textContent,
      this.#model.textContent,
      this.#effort.title,
      count,
      this.#place.textContent,
      wide,
      said,
      lines,
      called,
      tall,
      f,
    ].join("|");
    if (key === this.#key) {
      return;
    }
    this.#key = key;
    this.#shape = "";
    const usual = f * (isTight ? 1.05 : 1.28);
    this.nameSize = fitText(
      this.#name,
      this.#called,
      called,
      Math.min(1, Math.max(0.72, LEAST / usual)),
    ).size;
    if (!isTight) {
      fitText(this.#job, this.#job.title, lines, 0.84);
      this.tag = TAGS.findIndex((_, i) => this.#wear(i));
      this.tag = this.tag < 0 ? TAGS.length - 1 : this.tag;
    }
    const [main = "", small = ""] = this.#said.split("\n");
    if (kind === "ask") {
      // A question is the one thing that must be read in full.
      const pad = (isTight ? 0.3 : 0.92) * f;
      fitText(this.#now as HTMLElement, main, 9, 0.8, { tall: tall - pad, end: "\u2026" });
      put(this.#live, "");
    } else {
      const used = fitText(this.#now as HTMLElement, main, small ? said : said + 1, 0.84).lines;
      const live = this.#live as HTMLElement;
      fitText(live, small, Math.max(1, said - used + 1), 0.9);
      if (live.textContent?.replaceAll("\u2060", "") !== small) {
        put(live, ""); // half a phrase says nothing
      }
    }
    this.#wrap();
  }

  /** Whether its line with the model fits in this form. */
  #wear(index: number): boolean {
    const { isSlim, isShort, isNameless, cut, size } = TAGS[index] as (typeof TAGS)[number];
    this.#tag.classList.toggle("slim", isSlim);
    this.#tag.classList.toggle("nameless", isNameless);
    this.#hasShort = isShort;
    this.#writeCount();
    put(this.#effort, cut(this.#effort.title));
    this.#tag.style.fontSize = `${size}em`;
    return this.#tag.scrollWidth <= this.#tag.clientWidth + 1;
  }

  /** Takes the size of its name and the form of its tag from the whole page. */
  match(nameSize: number, tag: number, { isTight, called }: View): void {
    const shape = `${nameSize}|${tag}`;
    if (shape === this.#shape) {
      return;
    }
    this.#shape = shape;
    fitText(this.#name, this.#called, called, nameSize, { from: nameSize });
    if (!isTight) {
      this.#wear(tag);
    }
  }

  /** Draws the bubble in to the lines as they were broken, which a browser leaves as wide as they could have been. */
  #wrap(): void {
    const says = this.#says;
    says.style.removeProperty("--fit");
    const range = document.createRange();
    const texts = [this.#now, this.#live].flatMap((one) => {
      range.selectNodeContents(one);
      return [...range.getClientRects()].map((line) => line.width);
    });
    const { paddingLeft, paddingRight } = getComputedStyle(says);
    if (texts.length > 0) {
      says.style.setProperty(
        "--fit",
        `${Math.ceil(Math.max(...texts) + Number.parseFloat(paddingLeft) + Number.parseFloat(paddingRight)) + 1}px`,
      );
    }
  }

  #say(agent: Agent, kind: Seen, state: State, isTight: boolean, news: News | null): number {
    if (news && kind !== "ask" && kind !== "lost") {
      // What just happened goes before what it does next.
      this.#said = `${news.title}\n${news.text}`;
      this.#says.title = this.#said;
      this.#says.dataset["news"] = news.isGood ? "good" : "bad";
      return Math.max(0.05, news.left);
    }
    delete this.#says.dataset["news"];
    const live = sentenceOf(agent, kind, state);
    const step = agent.quest?.now;
    const isPlain = isTight || !step || isResting(kind) || kind === "ask";
    const [main, small] = isPlain ? [live, ""] : [step, live];
    const says = `${main}\n${small}`;
    if (says === this.#said) {
      return 0;
    }
    const now = performance.now() / 1000;
    const wait = this.#saidAt + READ - now;
    if (wait > 0 && this.#said && kind !== "ask") {
      return wait;
    }
    this.#said = says;
    this.#saidAt = now;
    this.#says.title = says;
    return 0;
  }

  /** The mark of who makes its model. */
  #mark(maker: Maker): void {
    if (this.#shownMark === maker) {
      return;
    }
    this.#shownMark = maker;
    const icon = maker === "other" ? "M12 4a8 8 0 100 16 8 8 0 000-16z" : ICONS[maker];
    for (const svg of this.element.querySelectorAll(".mark")) {
      svg.innerHTML = `<path d="${icon}"/>`;
    }
  }

  #writeCount(): void {
    const { short, full } = this.#count;
    put(this.#counts[0] ?? null, short);
    put(this.#counts[1] ?? null, this.#hasShort ? short : full);
  }

  #progress({ quest }: Agent, kind: Seen): void {
    this.#track.classList.toggle("untold", !quest);
    const [done, of] = [quest?.done ?? 0, quest?.of ?? "?"];
    this.#count = { short: `${done}/${of}`, full: `${done} of ${of}` };
    this.#writeCount();
    this.#track.title = quest ? "" : "It has not told its tasks";
    const tiles = quest ? Math.min(quest.of, 20) : 1;
    const full = quest ? Math.floor((quest.done / quest.of) * tiles) : 0;
    if (this.#bar.children.length !== tiles) {
      this.#bar.replaceChildren(
        ...Array.from({ length: tiles }, () => document.createElement("i")),
      );
    }
    for (const [i, tile] of [...this.#bar.children].entries()) {
      const look = i < full ? "done" : quest && i === full && !isResting(kind) ? "now" : "";
      if (tile.className !== look) {
        tile.className = look;
      }
    }
  }
}

/** All names are of one size, and all tags tell as much as each other. */
export function matchCards(cards: Iterable<Card>, view: View): void {
  const all = [...cards];
  const tag = Math.max(0, ...all.map((card) => card.tag));
  const size = Math.min(1, ...all.map((card) => card.nameSize));
  for (const card of all) {
    card.match(size, tag, view);
  }
}

/** The name of each room, in the middle of its plate. */
export function layNames(
  names: readonly { project: string; x: number; y: number; size: number }[],
): void {
  find("signs").replaceChildren(
    ...names.map(({ project, x, y, size }) => {
      const sign = document.createElement("h3");
      sign.textContent = project;
      sign.style.cssText = `left: ${x}px; top: ${y}px; font-size: ${size}px; --room: ${colourOf(tintOf(project))}`;
      return sign;
    }),
  );
}

/** The sizes of all words. */
export function layWords(view: View): void {
  const { u, f, isTight, lines, called, deep, head } = view;
  document.body.classList.toggle("tight", isTight);
  const sizes = {
    "--f": `${f.toFixed(2)}px`,
    "--head": `${(head * u).toFixed(1)}px`,
    "--deep": `${(deep * u).toFixed(1)}px`,
    "--lines": String(lines),
    "--called": String(called),
  };
  for (const [name, value] of Object.entries(sizes)) {
    document.body.style.setProperty(name, value);
  }
  find("plates").replaceChildren(
    ...view.rows.map(({ y1, floor }) => {
      const plate = document.createElement("i");
      plate.style.transform = `translateY(${(floor + deep) * u}px)`;
      plate.style.height = `${(y1 - floor - deep) * u + 1}px`;
      return plate;
    }),
  );
}
