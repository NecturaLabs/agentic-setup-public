// The parrot. It lands on whatever is there (a window sill, a screen, a pile of crates), looks about, preens,
// dances, and flies on. When what it sits on goes away, or somebody comes too near, it leaves at once.
import { type BufferGeometry, Matrix4, Vector3 } from "three/webgpu";
import { Kit, MATTE, SATIN, type Surface } from "./kit.js";
import { model } from "./models.js";
import { joint } from "./robot.js";
import type { Flock } from "./solid.js";
import { follow, Spring } from "./spring.js";

const { sin, cos, max, min, abs, floor } = Math;
const PART = {
  body: 0,
  head: 1,
  jaw: 2,
  wings: 3,
  tail: 5,
  feet: 6,
  open: 8,
  shut: 9,
  folds: 10,
} as const;
const SPEED = 46; // units a second
const [UP, DOWN] = [1.2, 1.5]; // how long it takes to rise over all heads, and to come down
const FRONT = 24; // how near to us it flies

/** Something to land on. */
export interface Perch {
  id: string;
  row: number;
  /** Where its feet go. */
  at: Vector3;
  /** Which way it looks there. */
  turn: number;
}

export function parrotShape(): BufferGeometry {
  const kit = new Kit();
  const plume = (marks: [string, string]): Surface => ({ rough: 0.8, open: 0.5, marks });
  const [red, dark] = ["#ee3f3a", "#2a2028"];
  kit.add(model("parrot-body"), red, {}, plume([red, "#ff6a4a"]), PART.body);
  kit.add(model("parrot-head"), red, {}, plume([red, red]), PART.head);
  kit.add(model("parrot-beak"), "#fff0d2", {}, SATIN, PART.head);
  kit.add(model("parrot-jaw"), dark, {}, SATIN, PART.jaw);
  for (const [i, isMirrored] of [false, true].entries()) {
    for (const [row, colour] of [
      ["", red],
      ["-mid", "#ffc83a"],
      ["-long", "#2f7be8"],
    ] as const) {
      const feathers = plume([colour, colour]);
      kit.add(model(`parrot-fold${row}`, { isMirrored }), colour, {}, feathers, PART.folds + i);
      kit.add(model(`parrot-wing${row}`, { isMirrored }), colour, {}, feathers, PART.wings + i);
    }
    const claws: Surface = { rough: 0.7, marks: ["#2f2838", "#2f2838"] };
    kit.add(model("parrot-foot"), "#8a7f96", {}, claws, PART.feet + i);
  }
  kit.add(model("parrot-tail"), red, {}, plume(["#2f7be8", red]), PART.tail);
  for (const side of ["L", "R"]) {
    // A bare white patch around each eye, as a macaw has.
    kit.add(model(`parrot-cheek${side}`), "#fff6ea", {}, MATTE, PART.head);
    kit.add(model(`parrot-ring${side}`), "#ffc52e", {}, SATIN, PART.open);
    kit.add(model(`parrot-eye${side}`), "#17121c", {}, SATIN, PART.open);
    kit.add(model(`parrot-light${side}`), "#ffffff", {}, SATIN, PART.open);
    kit.add(model(`parrot-lid${side}`), "#8d7a70", {}, MATTE, PART.shut);
  }
  return kit.cast();
}

type Doing = "sit" | "look" | "preen" | "dance" | "fly";

export class Parrot {
  row = 0;
  #at: Perch | null = null;
  #to: Perch | null = null;
  #doing: Doing = "sit";
  #until = 3;
  #time = 0;
  #gaze = 0;
  /** Its way, and how long it takes. */
  #way: (Way & { long: number; since: number }) | null = null;
  readonly #open = new Spring([0], 90, 0.9);
  readonly #lean = new Spring([0, 0.35, 0], 60, 0.85); // forward, around, to the side
  readonly #tail = new Spring([1], 60, 1); // how high it holds it
  readonly #head = new Spring([0, 0, 0], 190, 0.9); // birds turn their heads at once

  /** Moves on by `seconds`; false while there is nowhere to sit. */
  move(seconds: number, perches: readonly Perch[], floors: number): boolean {
    this.#time += seconds;
    const way = this.#way;
    if (this.row >= floors) {
      this.#at = null;
      this.#way = null;
    }
    // A new plan of the floors moves the perches, and it goes along with its own.
    const own = perches.find(({ id }) => id === this.#at?.id);
    if (own && !this.#way) {
      this.#at = own;
      this.row = own.row;
    }
    if (!this.#at) {
      const at = perches[floor(Math.random() * perches.length)];
      if (!at) {
        return false;
      }
      this.#at = at;
      this.row = at.row;
      this.#rest();
    }
    if (way) {
      way.since += seconds;
      const to = this.#to;
      if (to?.row === this.row && !perches.some(({ id }) => id === to.id)) {
        this.#leave(perches, along(way, way.since)); // somebody took its place: it turns off
      } else if (way.since >= way.long) {
        this.#land(perches);
      }
      return true;
    }
    if (!own && !perches.includes(this.#at)) {
      this.#leave(perches);
    } else if (this.#time > this.#until) {
      const next = Math.random();
      if (next < 0.4) {
        this.#leave(perches);
      } else {
        this.#rest(next < 0.6 ? "look" : next < 0.74 ? "preen" : next < 0.9 ? "dance" : "sit");
      }
    }
    return true;
  }

  #rest(doing: Doing = "sit"): void {
    this.#doing = doing;
    this.#until = this.#time + 3 + Math.random() * 5;
  }

  #leave(perches: readonly Perch[], from?: Vector3): void {
    const { at: seat, id } = this.#at as Perch;
    const at = from ?? seat;
    const others = perches.filter((one) => one.id !== id);
    const to = others[floor(Math.random() * others.length)] ?? null;
    if (!to && perches.length > 0 && !from) {
      this.#rest();
      return;
    }
    this.#to = to;
    this.#doing = "fly";
    const isNear = to !== null && to.row === this.row;
    this.#fly(at, isNear ? to.at : new Vector3(at.x + (at.x > 90 ? -46 : 46), at.y + 80, FRONT));
  }

  /** It rises from where it sits, crosses over all heads and drops to where it lands. */
  #fly(from: Vector3, to: Vector3): void {
    const high = max(from.y + 18, to.y + 18, 64);
    const long = UP + DOWN + abs(to.x - from.x) / SPEED;
    this.#way = { from, to, high, long, since: 0 };
  }

  #land(perches: readonly Perch[]): void {
    const to = perches.find(({ id }) => id === this.#to?.id) ?? null;
    const here = (this.#way as { to: Vector3 }).to;
    this.#way = null;
    if (to && to.row === this.row) {
      this.#at = to;
      if (here.distanceTo(to.at) < 1) {
        this.#rest("look");
      } else {
        this.#fly(here, to.at); // it came in from above, or what it wanted has moved
      }
      return;
    }
    const next = to ?? perches[floor(Math.random() * perches.length)] ?? null;
    if (!next) {
      this.#at = null; // there is nothing left to land on
      return;
    }
    // It left through the ceiling and comes in by that of the other floor.
    this.#to = next;
    this.#at = next;
    this.row = next.row;
    const side = next.at.x > 90 ? -46 : 46;
    this.#fly(new Vector3(next.at.x + side, next.at.y + 80, FRONT), next.at);
  }

  draw(flock: Flock, seconds: number, isSharp: boolean): void {
    const at = this.#at;
    if (!at) {
      return;
    }
    const t = this.#time;
    const way = this.#way;
    const place = at.at.clone();
    let [turn, isFlying, flare] = [at.turn, false, 0];
    if (way) {
      const { since, long } = way;
      place.copy(along(way, since));
      const ahead = along(way, min(long, since + 0.1)).sub(along(way, max(0, since - 0.1)));
      turn = Math.atan2(ahead.x, max(4, ahead.z));
      flare = max(0, 1 - (long - since) / 0.9); // it brakes with spread wings
      isFlying = since < long - 0.12;
    }
    const doing = way ? "fly" : this.#doing;
    if (floor(t * 0.9) !== floor((t - seconds) * 0.9)) {
      this.#gaze = (Math.random() - 0.5) * (doing === "look" ? 2.3 : 1.1);
    }
    const beat = t * (flare > 0.1 ? 34 : 25);
    const dance = doing === "dance" ? sin(t * 6.5) : 0;
    follow(
      [
        [this.#open, [isFlying ? 1 : 0]],
        [this.#tail, [way ? 0 : 1]],
        [this.#lean, isFlying ? [1.05 - flare * 0.7, turn, 0] : [0.12, turn, dance * 0.22]],
        [
          this.#head,
          isFlying
            ? [-0.85 + flare * 0.5, 0, 0]
            : doing === "preen"
              ? [0.75 + sin(t * 9) * 0.1, 1.5, 0.3]
              : [doing === "dance" ? 0.25 + sin(t * 13) * 0.3 : 0.05, this.#gaze, dance * -0.3],
        ],
      ],
      seconds,
      isSharp,
    );
    const open = max(0, this.#open.p(0));
    const lift = isFlying ? -sin(beat) * 0.5 : Math.abs(dance) * 0.35;
    const root = joint(new Matrix4(), null, [place.x, place.y, place.z], [0, this.#lean.p(1), 0]);
    const breath = 1 + sin(t * 2.6) * 0.014;
    const body = joint(
      new Matrix4(),
      root,
      [sin(this.#lean.p(2)) * -2, 3.5 + lift, 0],
      [this.#lean.p(0), 0, this.#lean.p(2)],
      [breath, 1, breath],
    );
    flock.bone(0, PART.body, body);
    const head = joint(
      new Matrix4(),
      body,
      [0, 4.35, 0.45],
      [this.#head.p(0), this.#head.p(1), this.#head.p(2)],
    );
    flock.bone(0, PART.head, head);
    const says = doing === "look" && t % 3.1 < 0.5 ? Math.abs(sin(t * 16)) * 0.3 : 0;
    flock.bone(0, PART.jaw, joint(new Matrix4(), head, [0, 0, 0], [says, 0, 0]));
    const isShut = t % 3.7 < 0.11;
    for (const [bone, isOn] of [
      [PART.open, !isShut],
      [PART.shut, isShut],
    ] as const) {
      if (isOn) {
        flock.bone(0, bone, head);
      } else {
        flock.hide(0, bone);
      }
    }
    // Folded, a wing lies along the side; spread, it beats. Half open it changes from one to the other.
    const flap = sin(beat) * 0.75 + 0.12;
    const lifted = doing === "dance" ? 0.26 + Math.abs(dance) * 0.3 : 0.17;
    for (const [i, side] of [1, -1].entries()) {
      const at: [number, number, number] = [side * 1.95, 2.55, 0];
      if (open < 0.4) {
        flock.hide(0, PART.wings + i);
        const out = side * (lifted + open * 1.6);
        flock.bone(0, PART.folds + i, joint(new Matrix4(), body, at, [0.1, side * -0.1, out]));
      } else {
        flock.hide(0, PART.folds + i);
        const spread = (open - 0.4) / 0.6;
        const down = flap * spread - 0.7 * (1 - spread);
        const back = -(0.95 + cos(beat) * 0.2);
        const wide = 0.55 + spread * 0.5;
        const wing = joint(new Matrix4(), body, at, [back, 0, side * down], [wide, 1, 1.05]);
        flock.bone(0, PART.wings + i, wing);
      }
    }
    flock.bone(
      0,
      PART.tail,
      joint(
        new Matrix4(),
        body,
        [0, -3.2 + this.#tail.p(0) * 0.9, -1.9],
        [-1.18 + flare * 0.4 + this.#tail.p(0) * 1.2, 0, 0],
      ),
    );
    for (const [i, side] of [1, -1].entries()) {
      flock.bone(
        0,
        PART.feet + i,
        isFlying
          ? joint(new Matrix4(), body, [side * 0.85, -2.7, -0.4], [-0.6, 0, 0], [0.8, 0.8, 0.8])
          : joint(new Matrix4(), root, [side * 0.95, 0.35, 0.1]),
      );
    }
    flock.note(0, 0, 1, 1, 1, 1);
  }
}

interface Way {
  from: Vector3;
  to: Vector3;
  high: number;
}

/** Where it is after `since` seconds: first up, then to the front and across, and down the other way round. */
function along({ from, to, high, long }: Way & { long: number }, since: number): Vector3 {
  const left = long - since;
  const place = from.clone().lerp(to, soft((since - UP * 0.7) / (long - (UP + DOWN) * 0.7)));
  place.y += (high - place.y) * soft(since / UP) * soft(left / DOWN);
  const ahead = soft((since - UP * 0.4) / (UP * 0.6)) * soft((left - DOWN * 0.4) / (DOWN * 0.6));
  place.z += (FRONT - place.z) * ahead;
  return place;
}

/** From 0 to 1, soft at both ends. */
function soft(value: number): number {
  const x = min(1, max(0, value));
  return x * x * (3 - 2 * x);
}
