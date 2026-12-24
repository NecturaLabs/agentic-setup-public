// The cat and the dog. Their legs have knees, and a paw stays where it was set down until it is lifted again, so the
// length of a step always fits how fast they go.
import { type BufferGeometry, Matrix4, Vector3 } from "three/webgpu";
import { ball, Kit, MATTE, METAL, type Place, SATIN, type Surface } from "./kit.js";
import { model, skeletonOf } from "./models.js";
import { joint } from "./robot.js";
import type { Flock } from "./solid.js";
import { follow, Spring } from "./spring.js";

const { sin, cos, PI, max, min, abs, atan2, acos, hypot, sqrt } = Math;

const TAIL = 5;
/** The bones of a skin in the order of models/pets.py, then what is stiff: ears and eyes. */
const SIDES = 9;
export const LIMB = {
  hips: 0,
  chest: 1,
  neck: 2,
  head: 3,
  tail: 4,
  arm: SIDES,
  fore: SIDES + 2,
  hand: SIDES + 4,
  thigh: SIDES + 6,
  shin: SIDES + 8,
  heel: SIDES + 10,
  toes: SIDES + 12,
  ears: 23,
  open: 25,
  shut: 26,
} as const;

export type Kindred = "cat" | "dog";
export type Mood = "duck" | "walk" | "sit" | "wash" | "lie" | "sleep" | "stretch";

type Three = readonly [number, number, number];

const CAT = { fur: "#f39a4d", stripe: "#c9611f", pale: "#ffefd9" };
const DOG = { fur: "#fff0dc", brown: "#b8692f", dark: "#5a3a28", ear: "#9a5224" };

type Add = (shape: BufferGeometry, colour: string, at?: Place, surface?: Surface) => void;

/** The eyes lie in the surface of the head, one thin layer over the other. */
function eyes(
  kit: Kit,
  kind: Kindred,
  { rim, ring, lid }: Record<"rim" | "ring" | "lid", string>,
): void {
  for (const side of ["L", "R"]) {
    for (const [layer, colour] of [
      ["rim", rim],
      ["ring", ring],
      ["pupil", "#17111c"],
      ["light", "#ffffff"],
    ] as const) {
      kit.add(model(`${kind}-${layer}${side}`), colour, {}, EYE, LIMB.open);
    }
    kit.add(model(`${kind}-lid${side}`), lid, {}, EYE, LIMB.shut);
    kit.add(model(`${kind}-smile${side}`), lid, {}, EYE, LIMB.head);
  }
}
const EYE: Surface = { rough: 0.3, open: 1 };
const SHINE: Surface = { rough: 0.12 };

export function petShape(kind: Kindred): BufferGeometry {
  const kit = new Kit();
  const on =
    (bone: number): Add =>
    (shape, colour, at = {}, surface = MATTE) =>
      void kit.add(shape, colour, at, surface, bone);
  const isCat = kind === "cat";
  const [fur, second, third] = isCat
    ? [CAT.fur, CAT.stripe, CAT.pale]
    : [DOG.fur, DOG.brown, DOG.dark];
  const coat: Surface = { rough: 0.9, open: 0.6, marks: [second, third] };
  on(0)(model(`${kind}-skin`), fur, {}, coat);
  on(LIMB.head)(model(`${kind}-head`), fur, {}, coat);
  if (isCat) {
    for (const side of ["L", "R"]) {
      on(LIMB.head)(model(`cat-ear${side}`), "#f2a08e");
    }
    on(LIMB.head)(model("cat-nose"), "#e2707a", {}, EYE);
    eyes(kit, kind, { rim: "#4a2616", ring: "#7fcf5a", lid: "#7a3d18" });
  } else {
    on(LIMB.head)(model("dog-nose"), "#2a2028", {}, SHINE);
    on(LIMB.ears)(model("dog-ear"), DOG.ear, {}, coat);
    on(LIMB.ears + 1)(model("dog-ear", { isMirrored: true }), DOG.ear, {}, coat);
    eyes(kit, kind, { rim: "#2c1a14", ring: "#f0a02c", lid: "#3a2218" });
  }
  // A collar with a little bell or a tag, around the neck as it is at rest.
  const { rest, ends } = skeletonOf(`${kind}-skin`);
  const [[, y0, z0], [, y1, z1]] = [rest["neck"] as Three, ends["neck"] as Three];
  const [y, z, rx] = [y0 + (y1 - y0) * 0.5, z0 + (z1 - z0) * 0.5, atan2(z1 - z0, y1 - y0)];
  const size = isCat ? 0.84 : 0.96;
  const scale: [number, number, number] = [size, size * 0.8, size];
  on(LIMB.neck)(model("dog-collar"), isCat ? "#2bb5a8" : "#e2483c", { y, z, rx, scale }, SATIN);
  const front = { y: y - sin(rx) * 2.6 * size - 0.5, z: z + cos(rx) * 2.6 * size };
  const tag: Place = isCat ? front : { ...front, scale: [1, 1, 0.45] };
  on(LIMB.neck)(ball(0.68, 14, 10), "#ffcf4a", tag, METAL);
  return kit.cast();
}

/** How it holds itself, as it differs from how it stands. Angles tip what is in front down when they are above 0. */
interface Pose {
  /** How high its hips are, as a share of how high they are when it stands; how far ahead; and how they tip. */
  hips: Three;
  /** How the chest, the neck and the head are tipped, then how the head turns and tilts. */
  front: readonly [number, number, number, number, number];
  /** How far ahead of their usual place its front and back paws are, and how far the heels lie down. */
  feet: Three;
  /** How its tail rises where it begins and how each further part bends on, both up and to the side. */
  tail: readonly [number, number, number, number];
}

function poseOf(kind: Kindred, mood: Mood): Pose {
  const isCat = kind === "cat";
  const lain = isCat ? -0.3 : -0.36;
  switch (mood) {
    case "sit":
    case "wash":
      return {
        hips: [isCat ? 0.34 : 0.385, 1, -0.86],
        front: [-0.6, -0.22, mood === "wash" ? 0.42 : 0, 0, 0],
        feet: [0.2, 4, -1.12],
        tail: isCat ? [-0.3, 0.5, 0.075, 0.5] : [0.25, 0, 0.2, 0],
      };
    case "lie":
    case "duck":
    case "sleep":
      return {
        hips: [isCat ? 0.31 : 0.355, 0.3, lain],
        front:
          mood === "lie"
            ? [-0.06, 0.05, 0, 0, 0]
            : [-0.06, mood === "duck" ? 0.62 : 0.86, 0.1, mood === "duck" ? 0 : 0.3, 0.1],
        feet: [2.6, 2.7, -1.16],
        tail: isCat ? [-0.24, 0.5, 0.055, 0.5] : [-0.3, 0.15, 0.09, 0.12],
      };
    case "stretch":
      return {
        hips: [0.98, 0, 0.36],
        front: [0.4, -0.3, -0.2, 0, 0],
        feet: [3, 0, 0],
        tail: isCat ? [0.85, 0, 0.2, 0] : [0.85, 0, 0.18, 0],
      };
    default:
      return {
        hips: [0.965, 0, 0],
        front: [0, 0.04, 0.04, 0, 0],
        feet: [0, 0, 0],
        tail: isCat ? [0.42, 0, 0.27, 0] : [0.6, 0, 0.22, 0],
      };
  }
}

/** Turns what is at `rest` by an angle around x, and moves the joint where it hangs to `to`. */
const swung = (
  out: Matrix4,
  root: Matrix4,
  rest: Three,
  to: Three,
  angle: Three | number,
): Matrix4 =>
  joint(out, root, to, typeof angle === "number" ? [angle, 0, 0] : angle).multiply(
    away.makeTranslation(-rest[0], -rest[1], -rest[2]),
  );
const away = new Matrix4();

/** The angle around x that turns what points down into the way from one joint to another. */
const slope = (from: Three, to: Three): number => atan2(from[2] - to[2], from[1] - to[1]);

/** When each paw is lifted within a round of steps, walking and running. */
const WALK = [0.25, 0.75, 0, 0.5] as const;
const RUN = [0.5, 0.62, 0, 0.12] as const;

export class Quadruped {
  readonly kind: Kindred;
  readonly #rest: Record<string, Three>;
  /** How long both halves of its legs are: arm, forearm, thigh, shin. */
  readonly #long: readonly [number, number, number, number];
  readonly #tailLong: number;
  readonly #hips: Spring;
  readonly #front: Spring;
  readonly #feet: Spring;
  readonly #tail: Spring;
  readonly #turn = new Spring([0.5], 42, 1);
  readonly #go = new Spring([0], 80, 1);
  /** How far through a round of steps it is. */
  #round = 0;
  #time = 0;

  constructor(kind: Kindred) {
    this.kind = kind;
    const { rest, ends } = skeletonOf(`${kind}-skin`);
    this.#rest = rest;
    const long = (name: string) =>
      new Vector3(...(rest[name] as Three)).distanceTo(new Vector3(...(ends[name] as Three)));
    this.#long = [long("armL"), long("foreL"), long("thighL"), long("shinL")];
    this.#tailLong = long("tail1");
    const pose = poseOf(kind, "sit");
    this.#hips = new Spring(pose.hips, 60, 0.85);
    this.#front = new Spring(pose.front, 46, 0.85);
    this.#feet = new Spring(pose.feet, 70, 1);
    this.#tail = new Spring(pose.tail, 26, 0.7);
  }

  /** How far it has turned to the side it goes to, from -1 to 1. */
  get facing(): number {
    return sin(this.#turn.p(0));
  }

  #at(name: string): Three {
    return this.#rest[name] as Three;
  }

  /**
   * `x` and `z` are where it is, `dir` where it looks, and `speed` how fast it goes at this moment. `glance` turns its
   * head to something.
   */
  draw(
    flock: Flock,
    seconds: number,
    isSharp: boolean,
    now: { x: number; z: number; dir: number; speed: number; mood: Mood; glance: number },
  ): void {
    this.#time += seconds;
    const t = this.#time;
    const { mood, speed } = now;
    const pose = poseOf(this.kind, mood);
    const isWalking = mood === "walk";
    const isAsleep = mood === "sleep";
    // Sideways on, it still looks at us.
    const toUs = mood === "sit" || mood === "lie" ? now.dir * 0.6 : 0;
    const [chestTip, neckTip, nod, look, tilt] = pose.front;
    follow(
      [
        [this.#turn, [now.dir * (isWalking ? 1.42 : 1.2)]],
        [this.#go, [isWalking ? 1 : 0]],
        [this.#hips, pose.hips],
        [this.#front, [chestTip, neckTip, nod, look + now.glance - toUs, tilt]],
        [this.#feet, pose.feet],
        [this.#tail, pose.tail],
      ],
      seconds,
      isSharp,
    );
    // While a paw stands, the body passes over it by `reach`; the faster it goes, the longer all paws are in the air.
    const reach = this.#long[1] * 1.12;
    const stride = reach / 0.62 + max(0, speed - 12) * 0.24;
    this.#round += (speed * seconds) / stride;
    const go = this.#go.p(0) * min(1, speed / 3);
    const isRunning = speed > 22;
    const beat = this.#round * PI * 2;
    const bounce = go * (isRunning ? abs(sin(beat)) * 0.8 : sin(beat * 2 + 0.6) * 0.13);
    const rock = go * (isRunning ? sin(beat + 0.8) * 0.13 : sin(beat * 2) * 0.012);
    const breath = sin(t * (isAsleep ? 1.5 : 2.4)) * (isAsleep ? 0.016 : 0.008);
    const wash = mood === "wash" ? sin(t * 6) : null;

    // It turns round in a small bow towards us, clear of whoever sits behind it.
    const bow = 3 * (1 - abs(this.facing)) ** 1.5;
    const root = joint(new Matrix4(), null, [now.x, 0, now.z + bow], [0, this.#turn.p(0), 0]);
    const plain = new Matrix4();
    const carried = (by: Matrix4, name: string): Three => {
      const { x, y, z } = new Vector3(...this.#at(name)).applyMatrix4(by);
      return [x, y, z];
    };
    const put = (bone: number, own: Matrix4) =>
      flock.bone(0, bone, new Matrix4().multiplyMatrices(root, own));
    // From the hips forward: each part hangs on the one behind it.
    const [, high, back] = this.#at("hips");
    const roll = go * sin(beat) * 0.035;
    const hipsAt: Three = [0, high * this.#hips.p(0) + bounce, back + this.#hips.p(1)];
    const hips = swung(new Matrix4(), plain, this.#at("hips"), hipsAt, [
      this.#hips.p(2) - rock,
      go * sin(beat) * 0.05,
      roll,
    ]);
    put(LIMB.hips, hips);
    const chestTurn: Three = [this.#front.p(0) + rock + breath, go * sin(beat) * -0.05, -roll];
    const chest = swung(new Matrix4(), plain, this.#at("chest"), carried(hips, "chest"), chestTurn);
    put(LIMB.chest, chest);
    const turned = this.#front.p(3);
    const neck = swung(new Matrix4(), plain, this.#at("neck"), carried(chest, "neck"), [
      this.#front.p(1) - bounce * 0.06,
      turned * 0.3,
      0,
    ]);
    put(LIMB.neck, neck);
    const skull = carried(neck, "head");
    const dip = this.#front.p(2) + (wash ?? 0) * 0.08;
    const head = joint(new Matrix4(), root, skull, [
      dip,
      turned,
      this.#front.p(4) + (wash === null ? 0 : 0.1),
    ]);
    flock.bone(0, LIMB.head, head);

    const isShut = isAsleep || mood === "wash" || t % 4.7 < 0.13;
    for (const [bone, isOn] of [
      [LIMB.open, !isShut],
      [LIMB.shut, isShut],
    ] as const) {
      if (isOn) {
        flock.bone(0, bone, head);
      } else {
        flock.hide(0, bone);
      }
    }
    if (this.kind === "dog") {
      const flop = bounce * 0.3 + sin(t * 2.4) * 0.02;
      for (const [i, way] of [1, -1].entries()) {
        const ear = joint(
          new Matrix4(),
          head,
          [way * 3.2, 1.5, -0.75],
          [0.06, 0, way * (0.1 + flop)],
        );
        flock.bone(0, LIMB.ears + i, ear);
      }
    }
    this.#wag(put, carried(hips, "tail1"), mood, speed);
    for (const [i, way] of ["L", "R"].entries()) {
      const front = this.#step((isRunning ? RUN : WALK)[i] ?? 0, reach, stride, go, isRunning);
      const rear = this.#step((isRunning ? RUN : WALK)[i + 2] ?? 0, reach, stride, go, isRunning);
      const isWashing = wash !== null && i === 0;
      const lick: [number, number] | null = isWashing
        ? [skull[1] - 2.7 + wash * 0.45, skull[2] + 3.2]
        : null;
      this.#frontLeg(put, way, i, carried(chest, `arm${way}`), front, lick);
      this.#backLeg(put, way, i, carried(hips, `thigh${way}`), rear);
    }
    flock.note(0, 0, 1, 1, 1, 1);
  }

  /** How far ahead a paw is and how high, and how far it is through its way in the air. */
  #step(late: number, reach: number, stride: number, go: number, isRunning: boolean): Three {
    const stands = reach / stride;
    const phase = (this.#round + late) % 1;
    if (phase < stands) {
      const through = phase / stands;
      return [reach * (0.5 - through) * go, 0, -through * go];
    }
    const through = (phase - stands) / (1 - stands);
    const ahead = through * through * (3 - 2 * through) - 0.5;
    return [
      reach * ahead * go,
      sin(through * PI) * (isRunning ? 2 : 1.25) * go,
      (1 - through) * go,
    ];
  }

  #frontLeg(
    put: (bone: number, own: Matrix4) => void,
    way: string,
    i: number,
    from: Three,
    [ahead, up]: Three,
    lick: [number, number] | null,
  ): void {
    const [upper, lower] = this.#long;
    const [arm, fore, hand] = [`arm${way}`, `fore${way}`, `hand${way}`].map((name) =>
      this.#at(name),
    ) as [Three, Three, Three];
    const wrist: Three = lick
      ? [from[0], ...lick]
      : [from[0], hand[1] + up, hand[2] + this.#feet.p(0) + ahead];
    const [elbow, end] = bent(from, wrist, upper, lower, -1);
    const plain = new Matrix4();
    put(
      LIMB.arm + i,
      swung(new Matrix4(), plain, arm, from, slope(from, elbow) - slope(arm, fore)),
    );
    put(
      LIMB.fore + i,
      swung(new Matrix4(), plain, fore, elbow, slope(elbow, end) - slope(fore, hand)),
    );
    put(LIMB.hand + i, swung(new Matrix4(), plain, hand, end, lick ? -1.3 : up * 0.5));
  }

  #backLeg(
    put: (bone: number, own: Matrix4) => void,
    way: string,
    i: number,
    from: Three,
    [ahead, up, push]: Three,
  ): void {
    const [, , upper, lower] = this.#long;
    const [thigh, shin, heel, toes] = [`thigh${way}`, `shin${way}`, `heel${way}`, `toes${way}`].map(
      (name) => this.#at(name),
    ) as [Three, Three, Three, Three];
    const foot: Three = [from[0], toes[1] + up, toes[2] + this.#feet.p(1) + ahead];
    // The heel rises while the paw is behind, and folds under the leg in the air.
    const lain = this.#feet.p(2) + (push < 0 ? max(0, -push - 0.45) * 0.55 : push * 0.5);
    const [dy, dz] = [heel[1] - toes[1], heel[2] - toes[2]];
    const hock: Three = [
      from[0],
      foot[1] + dy * cos(lain) - dz * sin(lain),
      foot[2] + dy * sin(lain) + dz * cos(lain),
    ];
    const [knee, end] = bent(from, hock, upper, lower, 1);
    const plain = new Matrix4();
    put(
      LIMB.thigh + i,
      swung(new Matrix4(), plain, thigh, from, slope(from, knee) - slope(thigh, shin)),
    );
    put(
      LIMB.shin + i,
      swung(new Matrix4(), plain, shin, knee, slope(knee, end) - slope(shin, heel)),
    );
    put(
      LIMB.heel + i,
      swung(new Matrix4(), plain, heel, end, slope(end, foot) - slope(heel, toes)),
    );
    put(LIMB.toes + i, swung(new Matrix4(), plain, toes, foot, up * 0.45));
  }

  #wag(put: (bone: number, own: Matrix4) => void, from: Three, mood: Mood, speed: number): void {
    const t = this.#time;
    const isDog = this.kind === "dog";
    const isStill = mood === "sleep" || mood === "duck";
    const [quick, wide] = isDog
      ? isStill
        ? [1, 0]
        : [mood === "sit" || mood === "stretch" ? 11 : 7.5, mood === "lie" ? 0.12 : 0.42]
      : [1.7 + speed * 0.05, isStill ? 0.03 : mood === "walk" ? 0.26 : 0.16];
    let [x, y, z] = [from[0], max(from[1], 1.05), from[2]];
    let [rise, aside] = [0, 0];
    for (let i = 0; i < TAIL; i++) {
      const own = i ? 2 : 0;
      // While it turns round it holds its tail up, away from what stands behind it.
      rise += this.#tail.p(own) + (i ? 0.06 : 1.1) * (1 - abs(this.facing)) ** 1.5;
      // It lies round towards us, not towards what stands behind.
      aside += this.#tail.p(own + 1) * max(-1, min(1, this.facing * 1.6));
      aside += sin(t * quick - i * 0.55) * wide * (isDog ? 0.42 : 0.25 + i * 0.16);
      const name = `tail${i + 1}`;
      const [rest, next] = [this.#at(name), this.#rest[`tail${i + 2}`]];
      const atRest = next ? atan2(next[1] - rest[1], rest[2] - next[2]) : LAST;
      const bone = joint(new Matrix4(), null, [x, y, z], [rise, aside, 0]);
      bone
        .multiply(new Matrix4().makeRotationX(-atRest))
        .multiply(away.makeTranslation(-rest[0], -rest[1], -rest[2]));
      put(LIMB.tail + i, bone);
      const flat = cos(rise) * this.#tailLong;
      [x, y, z] = [
        x - sin(aside) * flat,
        max(1, y + sin(rise) * this.#tailLong),
        z - cos(aside) * flat,
      ];
    }
  }
}
const LAST = 1.55; // how steeply the last part of a tail rises at rest
const LOW = 1.05; // how high a knee or an elbow is that rests on the floor

/** Where the joint between two bones comes to lie, and where they end; `way` is 1 when it points ahead. */
function bent(from: Three, to: Three, upper: number, lower: number, way: number): [Three, Three] {
  const [dy, dz] = [to[1] - from[1], to[2] - from[2]];
  const line = hypot(dy, dz) || 1;
  const far = max(abs(upper - lower) + 0.02, min(line, upper + lower - 0.02));
  const open = acos(
    max(-1, min(1, (upper * upper + far * far - lower * lower) / (2 * upper * far))),
  );
  const angle = atan2(-dz, -dy) - way * open;
  const middle: [number, number, number] = [
    from[0],
    from[1] - upper * cos(angle),
    from[2] - upper * sin(angle),
  ];
  const end: [number, number, number] = [
    from[0],
    from[1] + (dy / line) * far,
    from[2] + (dz / line) * far,
  ];
  if (middle[1] < LOW) {
    // It lies: the joint rests on the floor, and the rest of the leg before it.
    middle[1] = LOW;
    middle[2] = from[2] + way * sqrt(max(0, upper * upper - (from[1] - LOW) ** 2));
    end[1] = to[1];
    end[2] = middle[2] + sqrt(max(0, lower * lower - (LOW - to[1]) ** 2));
  }
  return [middle, end];
}
