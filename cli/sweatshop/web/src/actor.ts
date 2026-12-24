// One agent on the stage: turns what is told of it into things its robot does.
import type { Emote } from "./emotes.js";
import { modelOf } from "./model.js";
import type { Cell, Spot } from "./plan.js";
import type { Pose } from "./poses.js";
import { Robot } from "./robot.js";
import { Spring } from "./spring.js";
import { type Agent, isResting, type Seen } from "./state.js";
import { CRATES, Station } from "./station.js";

const SPEED = 62; // units a second, at the least
const TRIP = 0.85; // seconds for a way: it runs when it is far
const FASTEST = 150;
const STRIDE = 11; // units a step
const GLIDE = 9; // how quickly a bay slides to its new place
const HOME = 2; // how far from the middle of the floor it stands, towards us
export const MEET = 29; // how far from another one it stops
export const LANE = 20; // where it walks past the tables, before them all
const PUT = 0.32; // seconds to set a crate down
const HANDS = { over: 0.5, away: 1.15, held: 1.9 }; // when a note changes hands, and how long who took it looks at it
const RAMP = 12; // units of its way to get there, and back

type Where = keyof Cell["spots"];
const PLACE: Partial<Record<Seen, Where>> = { write: "desk", build: "bench", test: "bench" };
export const placeOf = (kind: Seen): Where => PLACE[kind] ?? "home";

type Errand =
  | { do: "go"; to?: Where | "work"; x?: number; z?: number }
  | { do: "meet"; who: Actor }
  | { do: "take"; what: "crate" | "note"; since?: number }
  | { do: "put"; since?: number }
  | { do: "drop" }
  | { do: "give"; who: Actor; since?: number };

/** What an actor tells the world around it. */
export interface World {
  clock: number;
  wide: number;
  /** Everybody on its floor. */
  others: (one: Actor) => Actor[];
  /** A sign beside its head, `beside` units to the right. */
  sign: (one: Actor, name: Emote, stay?: number, beside?: number) => void;
  cheer: (one: Actor) => void;
  puff: (one: Actor) => void;
  leader: (one: Actor) => Actor | undefined;
  /** Whether nobody else is out on the floor before the tables. */
  isFree: (one: Actor) => boolean;
  /** Whether no pet is where it steps out and in between the tables, from where it is to `x`; one that is makes way. */
  isClear: (one: Actor, x: number) => boolean;
  /** How high it has to leap at `x`, from 0 to 1. */
  leap: (one: Actor, x: number) => number;
  /** Whether somebody passes right before it. */
  isPassed: (one: Actor) => boolean;
}

/** Something that just happened, told in its bubble for a while. */
export interface News {
  title: string;
  text: string;
  isGood: boolean;
  /** Seconds that it still stays. */
  left: number;
}
const TOLD = 6; // seconds

/** Its finished steps as crates: one each, or in proportion when there are more than the pile holds. */
export function cratesOf({ quest, shelf }: Agent): number {
  if (!quest) {
    return Math.min(CRATES, shelf);
  }
  return quest.of <= CRATES ? quest.done : Math.floor((quest.done / quest.of) * CRATES);
}

/** Read as looking for something, when its words say so. */
function poseOf(kind: Seen, text: string): Pose {
  return kind === "read" && /^(?:search|look|find)/iu.test(text) ? "search" : kind;
}

const seedOf = (id: string): number => {
  let seed = 7;
  for (const letter of id) {
    seed = (seed * 31 + (letter.codePointAt(0) ?? 0)) >>> 0;
  }
  return seed;
};

export class Actor {
  readonly id: string;
  readonly robot: Robot;
  readonly station: Station;
  readonly suitIndex: number;
  agent: Agent;
  cell: Cell;
  x: number;
  z = HOME;
  dir: number;
  /** The angle of its way towards us, how much it turns to the back, and how high it leaps. */
  slope = 0;
  aside = 0;
  leap = 0;
  pose: Pose;
  kind: Seen;
  load: "" | "crate" | "note" = "";
  crates: number;
  tool: "anvil" | "lab";
  /** How far it and its bay still are from their new place. */
  shift = 0;
  isLeaving = false;
  isGone = false;
  /** Steps walked, while it walks. */
  stride: number | null = null;
  #news: (Omit<News, "left"> & { until: number }) | null = null;
  readonly #errands: Errand[] = [];
  #walked = 0;
  #trip: { x: number; z: number; goal: number; end: number; isOut: boolean } | null = null;
  /** Whom it walks to. */
  meets: Actor | null = null;
  #speed = 0;
  #settled: number;
  /** A pose for a moment, whatever it is doing. */
  #moment: { pose: Pose; from: number; until: number } | null = null;
  #ideaAt = -60;
  /** The sign for what it brings to its pile. */
  #prize: Emote = "star";
  #goesAt = 0;
  readonly #presence = new Spring([1], 190, 0.62);
  #signAt = 0;

  constructor(agent: Agent, kind: Seen, cell: Cell, suitIndex: number, clock: number) {
    this.id = agent.id;
    this.agent = agent;
    this.kind = kind;
    this.cell = cell;
    this.suitIndex = suitIndex;
    const seed = seedOf(agent.id);
    this.robot = new Robot(suitIndex, seed);
    this.robot.model = modelOf(agent.model);
    this.station = new Station(seed);
    this.pose = poseOf(kind, agent.text);
    this.tool = kind === "test" ? "lab" : "anvil";
    this.crates = cratesOf(agent);
    const spot = this.#spot(kind);
    this.x = spot.x;
    this.z = spot.z ?? HOME;
    this.dir = spot.dir;
    this.#settled = clock;
  }

  /** Where it does this kind of work. */
  #spot(kind = this.kind): Spot {
    return this.cell.spots[placeOf(kind)];
  }

  /** Whether it is at somebody else's place. */
  get isVisiting(): boolean {
    return this.#errands.length > 0 && Math.abs(this.x - this.cell.axis) > this.cell.w / 2;
  }

  /** What just happened to it, for as long as that is told. */
  newsAt(now: number): News | null {
    return this.#news && this.#news.until > now
      ? { ...this.#news, left: this.#news.until - now }
      : null;
  }

  #tell(title: string, text: string, isGood: boolean): void {
    this.#news = { title, text, isGood, until: performance.now() / 1000 + TOLD };
  }

  /** How far it stands from the middle of its bay, wherever it went. */
  get offset(): number {
    return this.x + this.shift - this.cell.axis;
  }

  /** Whether it is out before the tables. */
  get isOut(): boolean {
    return this.z > 7 || this.#trip?.isOut === true;
  }

  /** Where it crosses the way of the pets: where it set out and where it is going, or where it stands. */
  get crossings(): number[] {
    if (this.#trip) {
      return this.#trip.isOut ? [this.#trip.x, this.#trip.goal] : [];
    }
    return this.z > 7 ? [this.x] : [];
  }

  get isBusy(): boolean {
    return (
      this.#errands.length > 0 ||
      this.#moment !== null ||
      Math.abs(this.#presence.v(0)) > 0.02 ||
      Math.abs(this.shift) > 0.2
    );
  }

  /** Stands and does its work, rather than walking or cheering. */
  get isSettled(): boolean {
    return this.#errands.length === 0 && this.#moment === null;
  }

  /** Whether it has stood at its place for a while and moves as anybody would who does the same there. */
  isAtWork(clock: number): boolean {
    return (
      this.isSettled &&
      !this.isLeaving &&
      this.stride === null &&
      Math.abs(this.shift) < 0.02 &&
      this.#presence.p(0) > 0.999 &&
      clock - this.#settled > 3 &&
      this.aside === 0 &&
      this.leap === 0
    );
  }

  get isWalking(): boolean {
    return this.#errands.length > 0;
  }

  /** The pose to draw, and since when. */
  shown(clock: number): { pose: Pose; since: number } {
    const errand = this.#errands[0];
    if (this.#moment) {
      return { pose: this.#moment.pose, since: clock - this.#moment.from };
    }
    if (errand?.do === "give" || errand?.do === "put" || (errand?.do === "take" && this.load)) {
      return { pose: "give", since: 0 };
    }
    return { pose: this.pose, since: clock - this.#settled };
  }

  /** How much of it and its bay is there, from 0 to 1. */
  get presence(): number {
    return Math.max(0, this.#presence.p(0));
  }

  /** Springs up in its place and greets. */
  enter(world: World): void {
    this.#presence.jump([0]);
    this.act("wave", world.clock, 1.1);
    world.sign(this, "hello", 1.6);
    world.puff(this);
  }

  /** Waves, and is gone from its place in less than a second. */
  leave(world: World): void {
    this.isLeaving = true;
    this.load = "";
    this.#errands.length = 0;
    this.act("wave", world.clock, 3);
    this.#goesAt = world.clock + 0.55;
  }

  #appear(seconds: number, world: World): void {
    const isGoing = this.isLeaving && world.clock > this.#goesAt;
    const steps = Math.max(1, Math.ceil(seconds / 0.012));
    for (let i = 0; i < steps; i++) {
      this.#presence.to([isGoing ? 0 : 1], seconds / steps);
    }
    if (isGoing && this.#presence.p(0) < 0.06) {
      this.isGone = true;
      world.puff(this);
    }
  }

  /** Puts it where its work is, at once. */
  settle(kind = this.kind, clock = this.#settled): void {
    const spot = this.#spot(kind);
    Object.assign(this, {
      kind,
      x: spot.x,
      dir: spot.dir,
      z: spot.z ?? HOME,
      slope: 0,
      aside: 0,
      leap: 0,
      meets: null,
      pose: poseOf(kind, this.agent.text),
      stride: null,
      load: "",
      crates: cratesOf(this.agent),
    });
    this.tool = kind === "test" ? "lab" : kind === "build" ? "anvil" : this.tool;
    this.#errands.length = 0;
    this.#trip = null;
    this.#speed = 0;
    this.#moment = null;
    this.#settled = clock;
  }

  /** Its bay moved: it slides there with all that stands in it. `scale` is how much smaller a unit became. */
  relocate(old: Cell, scale: number): void {
    const by = this.cell.axis - old.axis * scale;
    this.x = this.x * scale + by;
    this.#trip = null; // from here it sets out anew
    this.shift -= by;
  }

  /** Puts what is new into words, so that nobody wonders what it cheers about. */
  #announce(before: Agent, agent: Agent, kind: Seen, was: Seen): void {
    const [old, quest] = [before.quest, agent.quest];
    const steps = quest && old && quest.of === old.of ? quest.done - old.done : 0;
    if (kind === "done" && was !== "done" && agent.parent) {
      this.#tell(
        "Finished its part",
        quest && quest.done >= quest.of ? `All ${quest.of} steps are done` : agent.job,
        true,
      );
    } else if (steps > 0 && quest && quest.done >= quest.of) {
      this.#tell(`All ${quest.of} steps are done`, old?.now ? `Last one: ${old.now}` : "", true);
    } else if (steps > 0) {
      this.#tell(steps === 1 ? "Step done" : `${steps} steps done`, old?.now ?? "", true);
    } else if (agent.sent > before.sent) {
      this.#tell("Work published", agent.subject, true);
    } else if (agent.saved > before.saved) {
      this.#tell("Work saved", agent.subject, true);
    } else if (agent.failed > before.failed) {
      this.#tell("That did not work", agent.failing, false);
    } else if (was === "test" && kind !== "test" && !isResting(kind)) {
      this.#tell("The tests are finished", "", true);
    }
  }

  act(pose: Pose, clock: number, seconds: number): void {
    this.#moment = { pose, from: clock, until: clock + seconds };
  }

  /** Takes in what is newly told of it, as things for it to do. */
  hear(agent: Agent, kind: Seen, world: World): void {
    const [before, was] = [this.agent, this.kind];
    this.agent = agent;
    this.kind = kind;
    this.robot.model = modelOf(agent.model);
    const { clock } = world;
    this.#announce(before, agent, kind, was);
    const hasStep =
      (agent.quest?.done ?? 0) > (before.quest?.done ?? 0) && agent.quest?.of === before.quest?.of;
    const hasSaved = agent.saved > before.saved;
    const isOut = this.#errands.some((errand) => errand.do === "drop");
    if ((hasStep || hasSaved) && !isOut) {
      const pile = this.cell.pile;
      if (pile === null) {
        this.crates = cratesOf(agent);
        this.act("party", clock, 1.5);
        world.cheer(this);
      } else {
        this.#errands.push(
          { do: "go", to: "bench" },
          { do: "take", what: "crate" },
          { do: "go", x: pile + 27, z: 16 },
          { do: "put" },
          { do: "drop" },
        );
      }
      this.#prize =
        agent.quest && agent.quest.done >= agent.quest.of ? "trophy" : hasStep ? "star" : "parcel";
      if (pile === null) {
        world.sign(this, this.#prize, 2.6);
      }
    } else if (!isOut) {
      this.crates = cratesOf(agent);
    }
    if (agent.failed > before.failed) {
      if (this.isSettled) {
        this.act("oops", clock, 1.7);
      }
      world.sign(this, "failed");
    } else if (was === "test" && kind !== "test" && !isResting(kind)) {
      world.sign(this, "done");
    }
    if (kind !== was) {
      this.#turnTo(was, world);
    }
    if (kind === "done" && was !== "done") {
      const leader = world.leader(this);
      if (leader && leader.cell.row === this.cell.row) {
        this.#errands.push(
          { do: "take", what: "note" },
          { do: "meet", who: leader },
          { do: "give", who: leader },
          { do: "go", to: "home" },
        );
      }
    }
  }

  #turnTo(was: Seen, world: World): void {
    const { clock } = world;
    if (this.kind === "ask") {
      world.sign(this, "call", 3);
    } else if (this.kind === "wait") {
      world.sign(this, "coffee");
    } else if (
      was === "think" &&
      (this.kind === "write" || this.kind === "build") &&
      clock - this.#ideaAt > 25
    ) {
      this.#ideaAt = clock;
      world.sign(this, "idea");
    } else if (was === "ask" || (isResting(was) && !isResting(this.kind))) {
      world.sign(this, "spark");
    }
  }

  /** Signs that come again while something lasts. */
  murmur(world: World): void {
    const every = this.kind === "ask" ? 4.5 : this.pose === "rest" || this.pose === "quiet" ? 7 : 0;
    if (every && this.isSettled && world.clock - this.#signAt > every) {
      this.#signAt = world.clock + Math.random();
      world.sign(this, this.kind === "ask" ? "call" : "sleep", 2.6);
    }
  }

  // --- moving -----------------------------------------------------------------------------------

  move(seconds: number, world: World): void {
    const { clock } = world;
    this.#appear(seconds, world);
    this.shift *= Math.exp(-GLIDE * seconds);
    if (this.#moment) {
      this.stride = null;
      if (clock <= this.#moment.until) {
        return;
      }
      this.#moment = null;
      this.aside = 0;
      this.load = this.#errands.length > 0 ? this.load : "";
    }
    const [errand] = this.#errands;
    this.stride = null;
    this.slope = 0;
    this.leap = 0;
    if (!this.isOut) {
      // At its anvil it stands a little further back, and it makes room for whoever passes before it.
      const isHammering = this.pose === "build" && !errand;
      const place = world.isPassed(this)
        ? isHammering
          ? -11
          : -5
        : isHammering
          ? -7
          : (this.#spot().z ?? HOME);
      this.z += (place - this.z) * (1 - Math.exp(-9 * seconds));
    }
    if (errand) {
      this.#run(errand, seconds, world);
      if (this.#errands.length > 0 || this.#moment) {
        return; // else it goes back to its work at once
      }
    }
    const pose = poseOf(this.kind, this.agent.text);
    const spot = this.#spot();
    const isThere = Math.abs(spot.x - this.x) <= 1;
    if (pose === this.pose && isThere) {
      return;
    }
    this.pose = pose;
    this.#settled = clock;
    this.tool = this.kind === "test" ? "lab" : this.kind === "build" ? "anvil" : this.tool;
    if (isThere) {
      this.dir = spot.dir;
    } else {
      this.#errands.push({ do: "go", to: "work" });
    }
  }

  /** Whether the straight way to or from its place beside the desk would lead through the desk. */
  #mustPassHome(errand: Errand): boolean {
    if (this.#trip || (errand.do !== "go" && errand.do !== "meet")) {
      return false;
    }
    const spot =
      errand.do === "go" && errand.to
        ? errand.to === "work"
          ? this.#spot()
          : this.cell.spots[errand.to]
        : undefined;
    const isBeside = this.z < 0 && Math.abs(this.x - this.cell.spots.desk.x) < 3;
    const isFar = this.z > 7 || Math.abs(this.x - this.cell.axis) > this.cell.w / 2;
    return spot ? isFar && (spot.z ?? HOME) < 0 : isBeside;
  }

  #run(errand: Errand, seconds: number, world: World): void {
    const { clock } = world;
    const next = () => this.#errands.shift();
    if (this.#mustPassHome(errand)) {
      this.#errands.unshift({ do: "go", to: "home" });
      return;
    }
    switch (errand.do) {
      case "go": {
        const spot: Spot | undefined =
          errand.to === "work" ? this.#spot() : errand.to && this.cell.spots[errand.to];
        this.aside = 0;
        if (
          this.#walk(spot?.x ?? errand.x ?? this.x, errand.z ?? spot?.z ?? HOME, seconds, world)
        ) {
          this.dir = spot?.dir ?? this.dir;
          this.#settled = clock;
          next();
        }
        break;
      }
      case "meet":
        this.meets = errand.who;
        if (
          errand.who.isGone ||
          this.#walk(errand.who.x + (errand.who.x > this.x ? -MEET : MEET), 17, seconds, world)
        ) {
          this.meets = null;
          next();
        }
        break;
      case "take":
        // It turns to us with it, clear of its table, once nobody passes there.
        if (errand.since === undefined && !world.isFree(this)) {
          break;
        }
        errand.since ??= clock;
        this.load = errand.what;
        this.aside = -0.85;
        if (clock - errand.since > 0.24) {
          this.aside = 0;
          next();
        }
        break;
      case "put":
        errand.since ??= clock;
        this.dir = -1; // its pile is on the left
        if (clock - errand.since > PUT) {
          next();
        }
        break;
      case "drop":
        this.load = "";
        world.sign(this, this.#prize, 2.4, -20);
        this.crates = cratesOf(this.agent);
        next();
        this.#errands.unshift({ do: "go", to: "work" });
        this.act("party", clock, 1.3);
        if (this.#news) {
          this.#news.until = Math.max(this.#news.until, performance.now() / 1000 + 3.5);
        }
        world.cheer(this);
        world.puff(this);
        break;
      case "give": {
        const { who } = errand;
        if (errand.since === undefined) {
          errand.since = clock;
          this.dir = who.x > this.x ? 1 : -1;
          this.aside = 0.3;
          who.dir = -this.dir;
          who.aside = -0.3;
          who.act("give", clock, HANDS.held);
        }
        const age = clock - errand.since;
        if (age > HANDS.over && this.load) {
          this.load = "";
          who.load = who.isWalking ? who.load : "note";
          world.sign(who, "heart", 1.9, who.dir * 18);
        }
        if (age > HANDS.away) {
          this.aside = 0;
          next();
        }
        break;
      }
      default:
        break;
    }
  }

  /**
   * One frame of walking to `x`, `z` from the middle of the floor; true when it is there. Past the tables it takes the
   * way before them, where one walks at a time.
   */
  #walk(x: number, z: number, seconds: number, world: World): boolean {
    if (!this.#trip || Math.abs(this.#trip.goal - x) > 0.5) {
      const isInBay =
        x > (this.cell.desk ?? this.cell.x) + 18 && x < this.cell.bench - 18 && z <= HOME;
      const isOut = this.z > 7 || !isInBay;
      if (isOut && !(world.isFree(this) && (this.#trip || world.isClear(this, x)))) {
        return false;
      }
      this.#trip = { x: this.x, z: this.z, goal: x, end: z, isOut };
      // It keeps the speed that it set out with, so that it neither crawls nor stops short.
      this.#speed = Math.min(FASTEST, Math.max(SPEED, Math.abs(x - this.x) / TRIP));
    }
    const trip = this.#trip;
    const far = x - this.x;
    const step = this.#speed * seconds * Math.cos(this.slope);
    if (Math.abs(far) <= step) {
      Object.assign(this, { x, z, slope: 0, leap: 0 });
      this.#trip = null;
      this.#speed = 0;
      return true;
    }
    this.dir = Math.sign(far);
    const depth = (at: number): number => {
      const [gone, left] = [Math.abs(at - trip.x), Math.abs(x - at)];
      const base = trip.z + (trip.end - trip.z) * soft(gone / Math.max(1, gone + left));
      return trip.isOut ? base + (LANE - base) * soft(gone / RAMP) * soft(left / RAMP) : base;
    };
    const next = this.x + this.dir * step;
    this.slope = Math.atan2(depth(next) - this.z, step || 1);
    this.x = next;
    this.z = depth(next);
    this.leap = world.leap(this, next + this.dir * this.#speed * 0.05); // its legs need a moment
    this.#walked += (this.#speed * seconds) / (STRIDE * Math.max(1, this.#speed / SPEED) ** 0.6);
    this.stride = this.#walked;
    return false;
  }
}

/** From 0 to 1, soft at both ends. */
function soft(value: number): number {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
}
