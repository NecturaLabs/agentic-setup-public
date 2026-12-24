// Runs the play: moves everybody and writes them, their bays and all effects into the floors.
import { Vector3 } from "three/webgpu";
import type { Actor, World } from "./actor.js";
import type { Emote } from "./emotes.js";
import type { Perch } from "./parrot.js";
import { type Ground, Pets } from "./pets.js";
import { type Cell, SIGN, type View } from "./plan.js";
import { settings } from "./settings.js";
import { KIND, rgb } from "./sprites.js";
import type { Floor } from "./stage.js";
import { isResting, type State } from "./state.js";
import { type Bay, TABLE, WORKED } from "./station.js";
import { toolOf } from "./tools.js";

const LAMP = rgb("#ffbf6e");
const SCREEN = rgb("#59b8ff");
const BUBBLE = { good: rgb("#6dffbd"), bad: rgb("#ff7a6b") };
const SHADE = rgb("#0a0716");

export class Theatre implements World {
  readonly actors = new Map<string, Actor>();
  /** Those that were just set down on another floor. */
  readonly landed = new Set<Actor>();
  clock = 0;
  wide = 100;
  view: View | null = null;
  readonly #state: State;
  #floors: Floor[] = [];
  #ambient = 0;
  /** Where somebody waits for a pet to make way. */
  #called: { row: number; at: number }[] = [];
  /** The window sills of each floor. */
  sills: Vector3[][] = [];
  readonly #pets = new Pets();

  constructor(state: State) {
    this.#state = state;
  }

  /** Milliseconds to wait before the next picture: quick while somebody walks, slow while all sleep. */
  get pause(): number {
    const all = [...this.actors.values()];
    if (all.some((actor) => actor.isBusy)) {
      return 8;
    }
    return all.some((actor) => !isResting(actor.kind)) ? 24 : 60;
  }

  isFree(one: Actor): boolean {
    return !this.others(one).some((other) => other.isOut);
  }

  isPassed(one: Actor): boolean {
    return this.others(one).some(
      (other) =>
        other.isOut &&
        other.stride !== null &&
        other.meets !== one &&
        Math.abs(other.x - one.x) < 64,
    );
  }

  isClear(one: Actor, x: number): boolean {
    if (!this.#hasPets) {
      return true;
    }
    const { row } = one.cell;
    const both = [one.x, x];
    const isClear = !both.some((at) => this.#pets.isAt(row, at));
    if (!isClear) {
      this.#called.push(...both.map((at) => ({ row, at })));
    }
    return isClear;
  }

  /** It leaps over the cat and the dog. */
  leap(one: Actor, x: number): number {
    return this.#hasPets && one.z >= 9 ? this.#pets.near(one.cell.row, x) : 0;
  }

  isDay = false;

  get #hasPets(): boolean {
    return settings.pets && !this.view?.isTight;
  }

  others(one: Actor): Actor[] {
    return [...this.actors.values()].filter(
      (other) => other !== one && other.cell.row === one.cell.row && !other.isLeaving,
    );
  }

  leader({ agent }: Actor): Actor | undefined {
    return agent.parent ? this.actors.get(agent.parent) : undefined;
  }

  sign(one: Actor, name: Emote, stay?: number, beside = 17): void {
    if (settings.emotes) {
      this.#floors[one.cell.row]?.sprites.emote(
        name,
        () => ({ x: one.x + one.shift + beside, y: 35, z: 12 }),
        stay,
      );
    }
  }

  cheer(one: Actor): void {
    if (settings.motion === "calm") {
      return;
    }
    this.#floors[one.cell.row]?.sprites.confetti(one.x, 30, 6);
    for (const other of this.others(one)) {
      if (
        other.isSettled &&
        ["think", "wait", "read"].includes(other.kind) &&
        Math.abs(other.x - one.x) < 260 &&
        this.others(other).every((near) => Math.abs(near.x - other.x) > 44) // room for its arm
      ) {
        other.dir = Math.sign(one.x - other.x);
        other.act("wave", this.clock, 1.5);
      }
    }
  }

  puff(one: Actor): void {
    this.#floors[one.cell.row]?.sprites.puff(
      one.isBusy && one.presence > 0.9 ? (one.cell.pile ?? one.x) + 11 : one.x,
      0,
      4,
      9,
      1.3,
    );
  }

  play(floors: Floor[], seconds: number, isSharp: boolean): void {
    this.#floors = floors;
    this.clock += seconds;
    this.#ambient += seconds;
    const isTick = this.#ambient > 0.22;
    if (isTick) {
      this.#ambient = 0;
    }
    for (const actor of this.actors.values()) {
      if (!isSharp) {
        actor.move(seconds, this);
        actor.murmur(this);
      }
    }
    this.#playPets(floors, seconds, isSharp);
    const parents = new Set([...this.actors.values()].map(({ agent }) => agent.parent));
    for (const [r, floor] of floors.entries()) {
      const here = [...this.actors.values()].filter((actor) => actor.cell.row === r);
      floor.sprites.begin(seconds);
      let bay = 0;
      for (const [i, actor] of here.entries()) {
        this.#robot(floor, actor, i, seconds, isSharp, parents.has(actor.id));
        if (actor.presence > 0.02) {
          this.#bay(floor, actor, bay, seconds, isSharp, isTick);
          bay += 1;
        }
      }
      floor.crew.mesh.count = here.length;
      floor.crew.mesh.visible = here.length > 0;
      floor.bays.mesh.count = bay;
      floor.bays.mesh.visible = bay > 0;
      floor.sprites.end();
    }
  }

  #playPets(floors: Floor[], seconds: number, isSharp: boolean): void {
    if (this.#hasPets && !isSharp) {
      const { wide } = this;
      const all = [...this.actors.values()].filter((actor) => actor.isOut);
      const grounds = floors.map((_, r): Ground => {
        const cells = [...(this.view?.cells.values() ?? [])].filter(({ row }) => row === r);
        const out = all.filter(({ cell }) => cell.row === r);
        return {
          wide,
          places:
            cells.length > 0
              ? cells.map((cell) => cell.x + cell.w - 8)
              : [0.2, 0.35, 0.5, 0.65, 0.8].map((share) => wide * share),
          taken: [
            ...out.flatMap((actor) => actor.crossings),
            ...this.#called.filter(({ row }) => row === r).map(({ at }) => at),
          ],
          running: out.filter(({ stride }) => stride !== null).map(({ x }) => x),
        };
      });
      this.#pets.move(seconds, grounds, this.#perches(floors.length));
      this.#called = [];
    }
    this.#pets.draw(floors, seconds, isSharp, this.#hasPets);
  }

  /** What a bird may land on: window sills, screens and piles of crates, unless somebody is at them. */
  #perches(floors: number): Perch[] {
    const all = this.sills
      .slice(0, floors)
      .flatMap((sills, row) =>
        sills.map((at, i): Perch => ({ id: `sill ${row} ${i}`, row, at, turn: 1.2 })),
      );
    const out = [...this.actors.values()].filter((actor) => actor.isOut);
    const isNear = (row: number, x: number, reach: number) =>
      out.some(
        (one) => one.cell.row === row && one.crossings.some((at) => Math.abs(at - x) < reach),
      );
    for (const { id, cell, crates, presence, shift, isLeaving } of this.actors.values()) {
      if (presence < 0.98 || shift !== 0 || isLeaving) {
        continue;
      }
      const { row, desk, pile } = cell;
      if (desk !== null) {
        // On the corner that is away from whoever types.
        const at = new Vector3(desk - 9.9, TABLE + 18.5, 1.7);
        if (!isNear(row, at.x, 24)) {
          all.push({ id: `screen ${id}`, row, at, turn: 1.25 });
        }
      }
      if (pile !== null && crates > 0) {
        const last = crates - 1;
        const x = pile + 5.4 + (last % 2) * 11;
        if (!isNear(row, x, 40)) {
          const at = new Vector3(x, 9.3 * (Math.floor(last / 2) + 1), -6.6);
          all.push({ id: `crates ${id} ${crates}`, row, at, turn: 0.6 });
        }
      }
    }
    return all;
  }

  /** The tables near it, its own and others', while they stand. */
  #tables(actor: Actor): number[] {
    const near: number[] = [];
    for (const { cell, shift, presence } of this.actors.values()) {
      if (cell.row === actor.cell.row && presence > 0.7) {
        for (const x of [cell.desk, cell.bench]) {
          if (x !== null && Math.abs(x + shift - actor.x - actor.shift) < 34) {
            near.push(x + shift);
          }
        }
      }
    }
    return near;
  }

  #robot(
    { crew, sprites }: Floor,
    actor: Actor,
    figure: number,
    seconds: number,
    isSharp: boolean,
    isLead: boolean,
  ): void {
    const { robot, station, cell } = actor;
    if (figure >= crew.size) {
      return;
    }
    const x = actor.x + actor.shift;
    robot.isLead = isLead;
    robot.lit = isResting(actor.kind) && actor.kind !== "done" ? 0.62 : 1;
    robot.onHit = () => {
      sprites.strike(cell.bench + actor.shift - WORKED.anvil, TABLE + 6, 3);
      station.push(0.05);
    };
    const { pose, since } = actor.shown(this.clock);
    robot.update(
      seconds,
      {
        pose,
        since,
        x,
        z: actor.z,
        stride: actor.stride,
        dir: actor.dir,
        slope: actor.slope,
        aside: actor.aside,
        leap: actor.leap,
        load: actor.load,
        desk: cell.desk === null ? 1 : -1,
        presence: actor.presence,
        tables: this.#tables(actor),
        tool: toolOf(pose, cell.bench + actor.shift),
      },
      crew,
      figure,
      isSharp,
    );
    // Its soft shadow on the floor, which holds it to the ground.
    sprites.put({
      x,
      y: 0.25,
      z: actor.z,
      size: 25 * Math.min(1, actor.presence),
      aspect: 1.15,
      colour: SHADE,
      alpha: 0.55,
      kind: KIND.shade,
    });
    if (this.landed.delete(actor)) {
      sprites.puff(x, 0, 4, 9, 1.4);
    }
  }

  #bay(
    { bays, sprites }: Floor,
    actor: Actor,
    figure: number,
    seconds: number,
    isSharp: boolean,
    isTick: boolean,
  ): void {
    const { station, agent, kind, pose, isSettled, tool, crates } = actor;
    const cell = slid(actor.cell, actor.shift);
    const wall = this.#wall(actor);
    const bay: Bay = { ...cell, lamp: wall };
    station.presence = actor.presence;
    const hasFailed = this.#state.time - agent.failed < 5;
    const isTesting = isSettled && pose === "test";
    station.update(
      seconds,
      bay,
      {
        isLit: !isResting(kind),
        isWriting: isSettled && pose === "write",
        isHammering: isSettled && pose === "build",
        isTesting,
        hasFailed,
        tool,
        crates,
      },
      bays,
      figure,
      isSharp,
    );
    const glow = station.glow * Math.min(1, actor.presence) * (this.isDay ? 0.5 : 1);
    if (wall !== null) {
      sprites.put({
        x: cell.axis,
        y: wall * 0.47,
        z: -15,
        size: wall * 1.02,
        aspect: 0.86,
        colour: LAMP,
        alpha: 0.17 * glow,
        kind: KIND.cone,
        glow: 1,
      });
      sprites.put({
        x: cell.axis,
        y: wall - 1,
        z: -18.5,
        size: 30,
        colour: LAMP,
        alpha: 0.5 * glow,
        kind: KIND.pool,
        glow: 1,
      });
    }
    sprites.put({
      x: cell.axis,
      y: 28,
      z: -23,
      size: 150,
      aspect: 1.05,
      colour: LAMP,
      alpha: 0.42 * glow,
      kind: KIND.wall,
      glow: 1,
    });
    if (cell.desk !== null) {
      sprites.put({
        x: cell.desk - 2,
        y: TABLE + 11,
        z: 3,
        size: 34,
        colour: SCREEN,
        alpha: 0.16 * glow,
        kind: KIND.pool,
        glow: 1,
      });
    }
    if (station.hot > 0.05) {
      sprites.put({
        x: cell.bench - WORKED.anvil + 0.2,
        y: TABLE + 5.4,
        z: 5,
        size: 19,
        colour: rgb("#ff7a2b"),
        alpha: 0.5 * station.hot,
        kind: KIND.pool,
        glow: 1,
      });
    }
    if (isTick && !isSharp && settings.motion !== "calm") {
      if (isTesting) {
        sprites.bubble(
          cell.bench - 7.4 + (Math.random() - 0.5) * 3,
          TABLE + 9,
          2,
          hasFailed ? BUBBLE.bad : BUBBLE.good,
        );
      }
      if (isSettled && pose === "wait" && Math.random() < 0.4) {
        sprites.steam(actor.x - 3, 20, 12);
      }
    }
  }

  /** How high over the floor its lamp hangs: over its words, or none where there is no room. */
  #wall({ cell }: Actor): number | null {
    const row = this.view?.rows[cell.row];
    if (!row || !this.view || this.view.isTight) {
      return null;
    }
    // A lamp behind a bubble would look as if the bubble hung on its cord.
    const high =
      row.floor - row.y0 - (this.view.hasManyProjects ? (SIGN * this.view.f) / this.view.u - 3 : 0);
    return high - 18 > this.view.talk ? high - 15 : null;
  }
}

/** The bay on its way to its new place. */
function slid(cell: Cell, by: number): Cell {
  const { axis, bench, desk, pile, plant } = cell;
  const move = (x: number | null) => (x === null ? null : x + by);
  return {
    ...cell,
    axis: axis + by,
    bench: bench + by,
    desk: move(desk),
    pile: move(pile),
    plant: move(plant),
  };
}
