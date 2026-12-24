// The page: takes in the live events, keeps the crew, and runs the picture.
import { Actor } from "./actor.js";
import { keep, recall } from "./bits.js";
import { Board } from "./board.js";
import { modelOf } from "./model.js";
import { keepPlaces, MOST, type Paging, paging, roomFor } from "./pages.js";
import { type Cell, PRESENTER, plan, type Room, SIGN, type View } from "./plan.js";
import { Presenter } from "./presenter.js";
import { EARLY, nextDue } from "./rate.js";
import { suits } from "./robot.js";
import { BOARD_AT, pipeOf, SIGN_AT, sillsOf } from "./room.js";
import { openSettings, settings, ZOOM } from "./settings.js";
import { Sheet } from "./sheet.js";
import { loadEmotes } from "./sprites.js";
import { type Detail, type Level, Stage } from "./stage.js";
import { type Agent, isResting, type Snapshot, State, same } from "./state.js";
import { Theatre } from "./theatre.js";
import { tintOf } from "./tints.js";
import { chosen, hasBoard, pageAsked, TopBar } from "./topbar.js";
import { Card, calledOf, find, layNames, layWords, matchCards } from "./words.js";

const state = new State(JSON.parse(find("first").textContent ?? "{}") as Snapshot);
const wantsStill = matchMedia("(prefers-reduced-motion: reduce)");
const isStill = (): boolean =>
  settings.motion === "off" || (wantsStill.matches && settings.motion === "auto");
const main = document.querySelector("main") as HTMLElement;

let stage: Stage | null = null;
let view: View | null = null;
const theatre = new Theatre(state);
const cards = new Map<string, Card>();
const topBar = new TopBar(
  state,
  (isAnew) => (isAnew ? dissolve(true) : refresh()),
  () => answer(),
);
const sheet = new Sheet();
const board = new Board(
  (project) => topBar.only(project),
  (id) => sheet.open(id),
);
find("crew").addEventListener("click", ({ target }) => {
  const item = (target as Element).closest("li");
  const [id] = [...cards].find(([, card]) => card.element === item) ?? [];
  if (id && getSelection()?.isCollapsed) {
    sheet.open(id);
  }
});
find("crew").addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    (event.target as HTMLElement).click();
  }
});
board.onPoint = (at) => {
  presenter?.turnTo(at);
  explain();
};
/** The clanker at the board, while the board is what is shown. */
let presenter: Presenter | null = null;

const isChosen = ({ project }: Agent): boolean => {
  const names = chosen(state);
  return names.length === 0 || names.some((name) => same(name, project));
};
const byProject = (agents: readonly Agent[]): Agent[] =>
  agents.toSorted((a, b) => a.project.localeCompare(b.project));

/** All that are there, but for those that rest where nobody wants to see them. */
const present = (): Agent[] =>
  byProject(state.now.agents.filter((agent) => settings.resting || !isResting(state.seen(agent))));

const pagingNow = (): Paging =>
  paging(present(), chosen(state), pageAsked(), roomFor(innerWidth, main.clientHeight));

/** Those of this page, and who just left: that one keeps its place until it has waved and gone. */
function shown(page: readonly Agent[]): Agent[] {
  if (isStill() || !stage || document.hidden) {
    return [...page];
  }
  const here = new Set(state.now.agents.map(({ id }) => id));
  const before = [...theatre.actors.values()].map(({ agent }) => agent);
  const gone = before.filter((agent) => !here.has(agent.id) && isChosen(agent));
  // Of a whole crew that ends at once, some go without a farewell.
  return keepPlaces(page, cardsInOrder(), gone.slice(0, Math.max(0, MOST - page.length)));
}

/** Who has a card, from the first to the last. */
const cardsInOrder = (): string[] => {
  const ids = new Map<Element, string>([...cards].map(([id, { element }]) => [element, id]));
  return [...find("crew").children].flatMap((item) => ids.get(item) ?? []);
};

let answered = "";
/** Shows who needs somebody, on whatever page, and what it asks; the next one each time. */
function answer(): void {
  const asks = present().filter((agent) => isChosen(agent) && state.seen(agent) === "ask");
  const one = asks[(asks.findIndex(({ id }) => id === answered) + 1) % asks.length];
  if (one) {
    answered = one.id;
    const isAsking = ({ id }: Agent) => id === one.id;
    const { agents, pages } = pagingNow();
    if (!agents.some(isAsking)) {
      topBar.turn(pages.findIndex((page) => page.some(isAsking)));
    }
    sheet.open(one.id);
  }
}

const suitsOf = new Map<string, number>();
/** A colour for each robot that stays its own for as long as the page is open. */
function suitFor(agent: Agent): number {
  const known = suitsOf.get(agent.id) ?? newSuit(agent);
  suitsOf.delete(agent.id);
  suitsOf.set(agent.id, known);
  const [oldest] = suitsOf.keys();
  if (oldest && suitsOf.size > 400) {
    suitsOf.delete(oldest);
  }
  return known;
}

function newSuit({ id, model }: Agent): number {
  let index = 0;
  for (const letter of id) {
    index = (index * 31 + (letter.codePointAt(0) ?? 0)) >>> 0;
  }
  const taken = new Set(state.now.agents.map((agent) => suitsOf.get(agent.id)));
  const all = suits(modelOf(model)?.maker ?? "other");
  const from = index % all.length;
  const mine = [...all.slice(from), ...all.slice(0, from)];
  return mine.find((suit) => !taken.has(suit)) ?? (mine[0] as number);
}

const ruler = document.createElement("canvas").getContext("2d");
/** The widest job of all, in ems. */
function widestJob(agents: readonly Agent[]): number {
  if (!ruler) {
    return 30;
  }
  ruler.font = "500 100px Atkinson";
  return Math.max(0, ...agents.map(({ job }) => (job ? ruler.measureText(job).width / 100 : 0)));
}

/** How large the name of a room is written, and how wide its plate is for that, in the units of the scene. */
function signOf({ project, w }: Room, { u, f }: View): { size: number; wide: number } {
  if (!ruler) {
    return { size: f, wide: w * 0.6 };
  }
  ruler.font = "700 100px Atkinson";
  const long = ruler.measureText(project).width / 100 + 1.6;
  const size = Math.min(f * 1.12, (w * u - 40) / long);
  return { size, wide: (long * size) / u };
}

const shapeOf = (one: View): string => JSON.stringify([{ ...one, cells: 0 }, [...one.cells]]);

/** Another layout is on its way, and whether everybody stands there at once. */
let pending: { isAnew: boolean } | null = null;
let isDissolving = false;

/** Goes softly over to a picture that is laid out otherwise, where things could only jump. */
function dissolve(isAnew: boolean): void {
  if (pending) {
    pending.isAnew ||= isAnew;
    return;
  }
  if (isStill() || document.hidden || !stage || !("startViewTransition" in document)) {
    isDissolving = true;
    refresh(isAnew, isAnew);
    isDissolving = false;
    return;
  }
  pending = { isAnew };
  const { ready } = document.startViewTransition(() => {
    const isAll = pending?.isAnew ?? false;
    pending = null;
    isDissolving = true;
    document.body.classList.add("cut");
    try {
      refresh(isAll, isAll);
    } finally {
      isDissolving = false;
    }
    requestAnimationFrame(() => document.body.classList.remove("cut"));
  });
  ready.catch(() => undefined); // one that is broken off by the next changes the page all the same
}

/** Whether the picture shows another size or other floors, so that nobody could slide to a new place. */
const isCut = (from: View, to: View): boolean =>
  from.rows.length !== to.rows.length || Math.abs(from.u / to.u - 1) > 0.01;

/** Takes in the newest state: who came, who left, who moved, and all the words. */
function refresh(isFirst = false, isAnew = false): void {
  const pages = pagingNow();
  const agents = shown(pages.agents);
  const before = view;
  const all = present().filter(isChosen);
  topBar.write(all, pages);
  if (document.hidden && !isFirst) {
    return; // only the title of its tab is seen; the rest is written when it comes into sight
  }
  document.body.classList.toggle("still", isStill());
  sheet.write(all, state, suitFor);
  if (hasBoard()) {
    showBoard(agents);
    return;
  }
  if (presenter) {
    presenter = null;
    board.show(false);
    refresh(true, true);
    return;
  }
  const next = plan(
    agents,
    innerWidth,
    main.clientHeight,
    ZOOM[settings.words],
    widestJob(agents),
    isFirst ? 0 : before?.rows.length,
  );
  if (before && !isDissolving && !isFirst && !isAnew && (pending || isCut(before, next))) {
    dissolve(false);
    return;
  }
  const isNew =
    !before || shapeOf(before) !== shapeOf(next) || (stage && theatre.isDay !== isDaytime());
  view = next;
  theatre.wide = next.wide;
  const here = new Set(agents.map((agent) => agent.id));
  for (const actor of theatre.actors.values()) {
    if (!here.has(actor.id)) {
      remove(actor);
    }
  }
  for (const agent of agents) {
    greet(agent, next.cells.get(agent.id) as Cell, before, isFirst);
  }
  const list = find("crew");
  for (const [i, { id }] of agents.entries()) {
    const element = cards.get(id)?.element as HTMLElement;
    if (list.children[i] !== element) {
      list.insertBefore(element, list.children[i] ?? null);
    }
  }
  if (isNew || isAnew) {
    lay(next);
  }
  write();
  if (isStill()) {
    picture(0, true);
  } else if (isNew || isAnew) {
    picture(0); // at once, since a stage that was just rebuilt is empty until it is drawn
  }
}

/** Shows the board, and a clanker beside it. */
function showBoard(agents: readonly Agent[]): void {
  const isNew = !presenter;
  if (!presenter) {
    for (const actor of theatre.actors.values()) {
      remove(actor);
    }
    layNames([]);
    view = null;
    presenter = new Presenter();
    presenter.onTurn = explain;
    board.show(true);
  }
  const [width, height] = [innerWidth, main.clientHeight];
  const u = Math.min(height / 116, width / 215);
  const [wide, high] = [width / u, height / u];
  const floor = high - 9;
  const frame = { x: PRESENTER.wide + 2, y: 11, w: wide - PRESENTER.wide - 8, h: floor - 11 - 6 };
  const level: Level = {
    top: 0,
    floor,
    end: high,
    crew: 1,
    plan: {
      wide,
      high: floor,
      number: 0,
      hang: 60,
      post: 4,
      isDay: isDaytime(),
      isPlain: true,
      rooms: [{ x: 0, w: wide, tint: 3 }],
      signs: null,
      gaps: [],
      board: frame,
    },
  };
  theatre.isDay = level.plan.isDay;
  stage?.build([level], u, width, height, detailNow());
  const flat = (x: number, y: number) => ({ x: x * u, y: (floor - y) * u });
  const corner = (x: number, y: number) => stage?.at(0, x, y, BOARD_AT) ?? flat(x, y);
  // Seen from a little above, the board is narrower at its foot.
  const [foot, to] = [corner(frame.x, frame.y), corner(frame.x + frame.w, frame.y)];
  const { y } = corner(frame.x, frame.y + frame.h);
  const box = { x: foot.x, y, w: to.x - foot.x, h: to.y - y };
  const news = board.write(agents, state, suitFor, box, chosen(state).length > 0);
  presenter.lanes = board
    .middles()
    .map((y) => Math.max(0, Math.min(1, (frame.y + frame.h * (1 - y / box.h) - 14) / 72)));
  presenter.at = Math.min(presenter.at, Math.max(0, board.lanes.length - 1));
  if (news !== null) {
    presenter.turnTo(news);
  }
  explain();
  if (isNew || isStill()) {
    picture(0, isStill());
  }
}

/** Marks what the clanker at the board points at, and writes what it says. */
function explain(): void {
  if (!presenter) {
    return;
  }
  const u = Math.min(main.clientHeight / 116, innerWidth / 215);
  const head = stage?.at(0, PRESENTER.x, 45, PRESENTER.z) ?? {
    x: PRESENTER.x * u,
    y: main.clientHeight / 2,
  };
  const f = Math.max(14, Math.min(26, u * 2.9));
  board.tell(presenter.at, { ...head, w: (PRESENTER.x * 2 - 1.5) * u, f }, state);
  board.reveal(presenter.at);
}

/** Lets one agent's robot in, or tells it what is new. */
function greet(agent: Agent, cell: Cell, before: View | null, isFirst: boolean): void {
  const kind = state.seen(agent);
  let actor = theatre.actors.get(agent.id);
  const hasLeft = !state.now.agents.some(({ id }) => id === agent.id);
  if (actor && hasLeft) {
    if (!actor.isLeaving) {
      actor.leave(theatre);
      cards.get(actor.id)?.element.classList.add("leaves");
    }
    move(actor, cell, before);
    return;
  }
  if (actor?.isLeaving) {
    remove(actor); // it came back
    actor = undefined;
  }
  if (!actor) {
    actor = new Actor(agent, kind, cell, suitFor(agent), theatre.clock);
    theatre.actors.set(agent.id, actor);
    cards.set(agent.id, new Card(actor.suitIndex));
    if (!isFirst && !isStill()) {
      actor.enter(theatre);
    }
    return;
  }
  actor.hear(agent, kind, theatre);
  move(actor, cell, before);
}

/** Gives a robot its new place, and lets it slide there. */
function move(actor: Actor, cell: Cell, before: View | null): void {
  const old = actor.cell;
  const { kind } = actor;
  actor.cell = cell;
  if (isStill() || isDissolving || old.row !== cell.row) {
    actor.settle(kind, theatre.clock);
    if (old.row !== cell.row && !isStill() && !isDissolving) {
      theatre.landed.add(actor);
    }
  } else if (before && view && (old.axis !== cell.axis || before.wide !== view.wide)) {
    actor.relocate(old, view.wide / before.wide);
  }
}

function remove(actor: Actor): void {
  theatre.actors.delete(actor.id);
  cards.get(actor.id)?.element.remove();
  cards.delete(actor.id);
}

function isDaytime(): boolean {
  const hour = new Date().getHours();
  return settings.sky === "auto" ? hour >= 7 && hour < 18 : settings.sky === "day";
}

function detailNow(): Detail {
  if (settings.detail !== "auto") {
    return settings.detail;
  }
  return innerWidth * innerHeight * devicePixelRatio ** 2 > 9e6 ? "medium" : "high";
}

/** Where something can hang on the wall of a bay without a bubble before it. */
function freeWall(cell: Cell, { u, f, rooms, wide }: View, r: number, isOver: boolean): number[] {
  const bubble = Math.min(cell.w / 2 - 11, (12.2 * f) / u);
  const half = bubble + 19;
  const isEdge = (x: number) =>
    x < 17 ||
    x > wide - 17 ||
    rooms.some((room) => room.row === r && room.x > 0 && Math.abs(room.x - x) < 21);
  // Between two bays first, then wherever a wide bay has wall to spare.
  const places = isOver || cell.w - 2 * bubble > 38 ? [cell.x + 11] : [];
  for (let x = cell.x + 11 + 58; x < cell.x + cell.w - 30; x += 58) {
    if (Math.abs(x - cell.axis) > half) {
      places.push(x);
    }
  }
  return places.filter((x) => !isEdge(x));
}

/** Where things hang while nobody is at work. */
const bareWall = (wide: number): number[] => {
  const count = Math.max(1, Math.floor(wide / 62));
  return Array.from({ length: count }, (_, i) => (wide * (i + 0.5)) / count);
};

/** Fits the picture and the places of all words to the plan. */
function lay(next: View): void {
  layWords(next);
  for (const actor of theatre.actors.values()) {
    cards.get(actor.id)?.place(next, actor);
  }
  const isDay = isDaytime();
  theatre.isDay = isDay;
  const levels = next.rows.map(({ y0, floor }, r): Level => {
    const cells = [...next.cells.values()].filter((cell) => cell.row === r);
    const wall = floor - y0;
    // A high wall has room for things over all bubbles.
    const isOver = wall - next.talk > 48;
    return {
      top: y0,
      floor,
      end: floor + next.deep,
      crew: cells.length,
      plan: {
        wide: next.wide,
        high: wall,
        number: r,
        hang: isOver ? (next.talk + wall) / 2 : Math.min(wall - 34, 66),
        post: 4,
        isDay,
        isPlain: next.isTight,
        rooms: next.rooms
          .filter((room) => room.row === r)
          .map(({ x, w, project }) => ({ x, w, tint: tintOf(project) })),
        signs: next.hasManyProjects
          ? {
              high: (SIGN * next.f) / next.u,
              wide: next.rooms
                .filter((room) => room.row === r)
                .map((room) => signOf(room, next).wide),
            }
          : null,
        gaps:
          cells.length > 0
            ? cells.flatMap((cell) => freeWall(cell, next, r, isOver))
            : bareWall(next.wide),
      },
    };
  });
  theatre.view = next;
  theatre.sills = levels.map(({ plan: floorPlan }) => sillsOf(floorPlan));
  stage?.build(levels, next.u, innerWidth, main.clientHeight, detailNow());
  layNames(
    next.hasManyProjects
      ? next.rooms.map((room) => {
          const x = room.x + room.w / 2;
          const level = levels[room.row] as Level;
          const at = stage?.at(room.row, x, pipeOf(level.plan), SIGN_AT) ?? {
            x: x * next.u,
            y: room.y * next.u + next.f * 1.3,
          };
          return { project: room.project, ...at, size: signOf(room, next).size };
        })
      : [],
  );
}

let waiting = 0;
function write(): void {
  let wait = 0;
  if (!view) {
    return;
  }
  const agents = [...theatre.actors.values()].map(({ agent }) => agent);
  // The room's sign tells the project, or the one button that is lit.
  const isTold = view.hasManyProjects || chosen(state).length === 1;
  for (const actor of theatre.actors.values()) {
    if (!actor.isLeaving) {
      const { agent } = actor;
      const called = calledOf(agent, isTold, agents);
      const again =
        cards
          .get(actor.id)
          ?.write(
            agent,
            actor.kind,
            state,
            { view, called },
            actor.newsAt(performance.now() / 1000),
          ) ?? 0;
      wait = again && wait ? Math.min(wait, again) : wait || again;
    }
  }
  matchCards(cards.values(), view);
  if (!stage) {
    for (const card of cards.values()) {
      card.follow(0, false);
      card.settle();
    }
  }
  if (wait && !waiting) {
    waiting = window.setTimeout(
      () => {
        waiting = 0;
        write();
      },
      wait * 1000 + 20,
    );
  }
}

// --- time ---------------------------------------------------------------------------------------

let last = 0;
let timer = 0;
let asked = 0;
let due = 0;

function picture(seconds: number, isSharp = false): void {
  if (presenter && stage?.floors[0]) {
    theatre.clock += seconds;
    presenter.play(stage.floors[0], seconds, isSharp);
    stage.draw(theatre.clock);
    return;
  }
  if (!stage || !view) {
    return;
  }
  theatre.play(stage.floors, seconds, isSharp);
  for (const [id, card] of cards) {
    const actor = theatre.actors.get(id);
    card.follow((actor?.offset ?? 0) * view.u, actor?.isVisiting ?? false);
  }
  for (const [id, visitor] of cards) {
    if (theatre.actors.get(id)?.isVisiting) {
      for (const card of cards.values()) {
        if (card !== visitor) {
          card.yieldTo(visitor);
        }
      }
    }
  }
  for (const card of cards.values()) {
    card.settle();
  }
  const gone = [...theatre.actors.values()].filter((actor) => actor.isGone);
  for (const actor of gone) {
    remove(actor);
  }
  if (gone.length > 0) {
    refresh();
  }
  stage.draw(theatre.clock);
}

function frame(at: number): void {
  // A page that is out of sight gets no frames, so nothing is computed for it.
  // After a wake the browser's time for this picture can lie before the last one: time never runs back.
  asked = 0;
  if (at < due - EARLY) {
    next(); // the browser hands out a beat that has passed when it is asked shortly before the next one
    return;
  }
  const seconds = Math.min(0.1, Math.max(0, (at - last) / 1000));
  last = Math.max(last, at);
  try {
    picture(seconds);
  } finally {
    goOn(at); // one picture that fails does not stop all that come after it
  }
}

function goOn(at: number): void {
  due = nextDue(due, at, 1000 / (presenter ? theatre.most : theatre.rate));
  const wait = due - EARLY / 2 - performance.now();
  if (wait > 0) {
    timer = window.setTimeout(next, wait);
  } else {
    next();
  }
}
function next(): void {
  clearTimeout(timer);
  if (!asked && !document.hidden && !isStill() && stage) {
    asked = requestAnimationFrame(frame); // there is never more than one on its way
  }
}

function wake(): void {
  due = 0;
  last = performance.now();
  if (isStill()) {
    refresh();
  } else {
    next();
  }
}

/** The graphics chip was reset. A new page starts on it again, but not over and over where it keeps failing. */
function restart(): void {
  const before = Number(recall("restarted") ?? 0);
  if (Date.now() - before > 60_000) {
    keep("restarted", String(Date.now()));
    openAnew();
  } else {
    stage = null; // from here on it shows words only
    document.body.classList.add("flat");
    refresh(true, true);
  }
}

/** Loads the page again. The browser keeps the old picture until the new one is whole, which it does not for a reload. */
function openAnew(): void {
  if ("onpagereveal" in window) {
    location.replace(location.href);
  } else {
    location.reload();
  }
}

function listen(): void {
  const events = new EventSource("/events");
  events.addEventListener("message", ({ data }) => {
    const told = JSON.parse(data as string) as Snapshot;
    if (told.build !== state.now.build) {
      openAnew(); // the page itself is newer
      return;
    }
    state.take(told);
    refresh();
  });
}

wantsStill.addEventListener("change", wake);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    // Whoever left in the meantime has no farewell now, and whoever came is there already.
    const here = new Set(state.now.agents.map(({ id }) => id));
    for (const actor of theatre.actors.values()) {
      if (!here.has(actor.id)) {
        remove(actor);
      }
    }
    refresh(true);
    wake();
  }
});
window.addEventListener("keydown", (event) => {
  const isReload = event.key === "F5" || (event.key === "r" && (event.ctrlKey || event.metaKey));
  if (isReload && !event.shiftKey && !event.altKey && !(event.key === "F5" && event.ctrlKey)) {
    event.preventDefault();
    openAnew();
  }
});
addEventListener("resize", () => refresh());
addEventListener("popstate", () => refresh());
setInterval(() => {
  if (state.watch() || (stage && theatre.isDay !== isDaytime())) {
    refresh();
  }
}, 3000);
openSettings(() => {
  refresh(false, true);
  wake();
});

await document.fonts.load("700 16px Atkinson");
stage = await Stage.open(find<HTMLCanvasElement>("scene"), restart);
document.body.classList.toggle("flat", !stage);
document.body.dataset["engine"] = stage?.engine ?? "none";
loadEmotes();
refresh(true);
picture(0, true);
document.documentElement.classList.remove("opening");
wake();
listen();
