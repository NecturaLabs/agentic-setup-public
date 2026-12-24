// The sweatshop's pets. The cat and the dog stroll before the tables from room to room and from floor to floor, sit, nap
// and stretch, and make way for whoever comes running. The parrot flies from perch to perch.
import type { BufferGeometry } from "three/webgpu";
import { Parrot, type Perch, parrotShape } from "./parrot.js";
import { type Kindred, type Mood, petShape, Quadruped } from "./quadruped.js";
import type { Flock } from "./solid.js";

const { sign, abs, max, min, floor } = Math;

/** Where they walk: before the tables, behind those who pass at the front. */
export const PET_LANE = 19.5;
const OUT = 24; // how far beside the picture nobody sees them
const PACE = { cat: 8, dog: 10.5 } as const; // strolling, in units a second
const HURRY = 58;
const APART = 38; // how far they stay from whoever steps out

export type PetName = Kindred | "parrot";
export const petShapes = (): Record<PetName, BufferGeometry> => ({
  cat: petShape("cat"),
  dog: petShape("dog"),
  parrot: parrotShape(),
});

/** What the pets of a floor have to know of it. */
export interface Ground {
  wide: number;
  /** Where one may sit without hiding anybody. */
  places: number[];
  /** Where somebody stands before the tables, or steps out or in between them. */
  taken: number[];
  /** Where somebody comes running. */
  running: number[];
}

class Stroller {
  readonly #rig: Quadruped;
  readonly kind: Kindred;
  row: number;
  x: number;
  mood: Mood = "sit";
  isDucking = false;
  #dir = 1;
  #goal: number;
  /** The floor it is on its way to. */
  #next: number | null = null;
  #time = 0;
  #until: number;
  #speed = 0;
  #glance = 0;

  constructor(kind: Kindred, row: number, x: number) {
    this.kind = kind;
    this.#rig = new Quadruped(kind);
    this.row = row;
    this.x = x;
    this.#goal = x;
    this.#until = 2 + Math.random() * 4;
  }

  move(seconds: number, grounds: readonly Ground[], other: Stroller): void {
    this.#time += seconds;
    if (this.row >= grounds.length) {
      this.row = max(0, grounds.length - 1);
      this.#next = null;
    }
    if (this.#next !== null && this.#next >= grounds.length) {
      this.#next = null; // the floor it was on its way to is gone
      this.#rest("sit", 1);
    }
    const ground = grounds[this.row];
    if (!ground) {
      return;
    }
    const { taken, running, wide } = ground;
    this.x = min(this.x, wide + OUT);
    const isInWay = taken.some((x) => abs(x - this.x) < APART);
    this.isDucking = !isInWay && running.some((x) => abs(x - this.x) < 66);
    if (isInWay) {
      this.#next = null;
      this.mood = "walk";
      // The nearest place that is out of everybody's way.
      const free = taken
        .flatMap((x) => [x - APART - 2, x + APART + 2])
        .filter((x) => x > -OUT && x < wide + OUT && taken.every((one) => abs(one - x) > APART))
        .toSorted((a, b) => abs(a - this.x) - abs(b - this.x));
      this.#goal = free[0] ?? wide + OUT;
      this.#go(seconds, HURRY);
      return;
    }
    if (this.isDucking) {
      this.#speed = 0;
      return;
    }
    if (this.mood !== "walk") {
      this.#speed = 0;
      if (this.#time > this.#until) {
        this.#choose(grounds, other);
      }
      return;
    }
    // Where the other one is, it does not walk on, and turns round.
    const between = (other.x - this.x) * sign(this.#goal - this.x);
    if (other.row === this.row && between > 0 && between < 22) {
      this.#rest("sit", 2 + Math.random() * 3);
      return;
    }
    if (this.#go(seconds, PACE[this.kind])) {
      this.#arrive(grounds);
    }
  }

  /** One bit of the way; true when it is there. It walks only as far as it has turned. */
  #go(seconds: number, pace: number): boolean {
    const far = this.#goal - this.x;
    this.#dir = sign(far) || this.#dir;
    const isTurned = pace === HURRY ? 1 : max(0, this.#rig.facing * this.#dir - 0.55) / 0.45;
    const wanted = pace * min(1, isTurned);
    this.#speed =
      pace === HURRY ? pace : this.#speed + (wanted - this.#speed) * min(1, seconds * 6);
    const step = min(abs(far), this.#speed * seconds);
    this.x += this.#dir * step;
    return abs(this.#goal - this.x) < 0.05;
  }

  #arrive(grounds: readonly Ground[]): void {
    const next = this.#next;
    if (next === null) {
      this.#rest(Math.random() < 0.75 ? "sit" : "lie", 4 + Math.random() * 6);
      return;
    }
    // Out at one side of a floor, and in at the same side of the other.
    this.#next = null;
    const from = grounds[this.row] as Ground;
    const to = grounds[next] as Ground;
    const isLeft = this.x < from.wide / 2;
    this.row = next;
    this.x = isLeft ? -OUT : to.wide + OUT;
    const { places } = to;
    this.#goal =
      places.toSorted((a, b) => abs(a - this.x) - abs(b - this.x))[floor(Math.random() * 2)] ??
      to.wide * (isLeft ? 0.25 : 0.75);
  }

  #choose(grounds: readonly Ground[], other: Stroller): void {
    const chance = Math.random();
    const isUp = this.mood === "sit";
    if (this.mood === "sleep" || (this.mood === "lie" && chance < 0.4)) {
      this.#rest("stretch", 2.2);
      return;
    }
    if (isUp && chance < 0.16) {
      this.#rest(this.kind === "cat" ? "wash" : "lie", 5 + Math.random() * 4);
      return;
    }
    if (this.mood !== "stretch" && chance < 0.3) {
      this.#rest("sleep", 16 + Math.random() * 16);
      return;
    }
    const { places, wide } = grounds[this.row] as Ground;
    const others = grounds.map((_, i) => i).filter((i) => i !== this.row);
    this.mood = "walk";
    if (others.length > 0 && Math.random() < 0.4) {
      this.#next = others[floor(Math.random() * others.length)] ?? null;
      this.#goal = this.x < wide / 2 ? -OUT : wide + OUT;
      return;
    }
    // Each has a side of its own where both share a floor.
    const own = places.filter(
      (x) => abs(x - this.x) > 12 && (other.row !== this.row || abs(x - other.x) > 34),
    );
    this.#goal = own[floor(Math.random() * own.length)] ?? this.x + (this.x > wide / 2 ? -30 : 30);
  }

  #rest(mood: Mood, seconds: number): void {
    this.mood = mood;
    this.#speed = 0;
    this.#until = this.#time + seconds;
  }

  draw(flock: Flock, seconds: number, isSharp: boolean): void {
    if (floor(this.#time * 0.55) !== floor((this.#time - seconds) * 0.55)) {
      this.#glance = this.mood === "sit" || this.mood === "lie" ? (Math.random() - 0.5) * 1.3 : 0;
    }
    const { x, mood } = this;
    this.#rig.draw(flock, seconds, isSharp, {
      x,
      z: PET_LANE,
      dir: this.#dir,
      speed: mood === "walk" && !this.isDucking ? this.#speed : 0,
      mood: this.isDucking && mood !== "sleep" ? "duck" : mood,
      glance: this.isDucking ? 0 : this.#glance,
    });
  }
}

export class Pets {
  readonly #cat = new Stroller("cat", 0, 60);
  readonly #dog = new Stroller("dog", 1, 120);
  readonly #parrot = new Parrot();
  #hasPerch = false;

  move(seconds: number, grounds: readonly Ground[], perches: readonly Perch[]): void {
    this.#cat.move(seconds, grounds, this.#dog);
    this.#dog.move(seconds, grounds, this.#cat);
    this.#hasPerch = this.#parrot.move(seconds, perches, grounds.length);
  }

  isAt(row: number, x: number): boolean {
    return [this.#cat, this.#dog].some(
      (pet) => pet.row === row && abs(pet.x - x) < APART - 4 && pet.x > -8,
    );
  }

  /** How near one of them is to `x`, from 0 to 1, for whoever has to leap over it. */
  near(row: number, x: number): number {
    return max(
      ...[this.#cat, this.#dog].map((pet) =>
        pet.row === row ? max(0, 1 - ((x - pet.x) / 36) ** 2) ** 0.7 : 0,
      ),
    );
  }

  /** Each is on one floor; on the others its place stays empty. */
  draw(
    floors: readonly { pets: Record<PetName, Flock> }[],
    seconds: number,
    isSharp: boolean,
    isIn: boolean,
  ): void {
    for (const [r, { pets }] of floors.entries()) {
      for (const pet of [this.#cat, this.#dog]) {
        const flock = pets[pet.kind];
        flock.mesh.visible = isIn && pet.row === r;
        if (flock.mesh.visible) {
          pet.draw(flock, seconds, isSharp);
        }
      }
      pets.parrot.mesh.visible = isIn && this.#hasPerch && this.#parrot.row === r;
      if (pets.parrot.mesh.visible) {
        this.#parrot.draw(pets.parrot, seconds, isSharp);
      }
    }
  }
}
