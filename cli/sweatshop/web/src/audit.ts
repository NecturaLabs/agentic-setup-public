// Plays a robot without a screen and measures what its real points do: whether any part goes into another, into the
// floor or into its bench, and whether anything jumps from one frame to the next.
import { type BufferGeometry, type Matrix4, Vector3 } from "three/webgpu";
import { TYPES, WORKS } from "./plan.js";
import type { Pose } from "./poses.js";
import { type Act, BONE, Robot, robotShape } from "./robot.js";
import type { Flock } from "./solid.js";
import { toolOf } from "./tools.js";

const FRAME = 1 / 60;
type Name = keyof typeof BONE;

/** A rounded box, in the frame of the bone it belongs to; without a bone it stands in the room. */
export interface Solid {
  name: string;
  bone?: Name;
  at: [number, number, number];
  size: [number, number, number];
  round: number;
  /** How far it is turned around its own middle, seen from above. */
  turn?: number;
}

export const HEADS: Solid[] = [
  { name: "head", bone: "head0", at: [0, 7.4, 0], size: [21, 15, 16], round: 6.2 },
  { name: "head", bone: "head1", at: [0, 7.4, 0], size: [22.4, 14, 15.4], round: 6.9 },
  { name: "head", bone: "head2", at: [0, 7.4, 0], size: [19.8, 16, 16], round: 7.6 },
];
const VISORS = (["head0", "head1", "head2"] as const).map(
  (bone): Solid => ({ name: "visor", bone, at: [0, 7.2, 6.4], size: [18, 10.8, 4], round: 1.5 }),
);
export const CHEST: Solid = {
  name: "chest",
  bone: "chest",
  at: [0, 0, 0],
  size: [13.4, 10.6, 10.6],
  round: 4.2,
};
export const BOOTS = (["footLeft", "footRight"] as const).map(
  (bone): Solid => ({ name: "boot", bone, at: [0, 2.2, 1], size: [6.4, 4.3, 8.8], round: 1.8 }),
);

/** What two hands hold; they lie against it and not in it. */
const HELD: Solid[] = [
  ...[-1, 1].map(
    (way): Solid => ({
      name: "book",
      bone: "book",
      at: [way * 3.5, 0, 0],
      size: [6.8, 9.4, 1.8],
      round: 0.3,
      turn: way * 0.3,
    }),
  ),
  { name: "crate", bone: "crate", at: [0, 0, 0], size: [9.4, 9.4, 9.4], round: 0.5 },
];

/** A table whose middle is `x` away, as station.ts builds it. */
export const table = (x: number): Solid[] => [
  { name: "table", at: [x, 10.65, 0], size: [25, 1.9, 14], round: 0.7 },
  { name: "shelf", at: [x, 5, 0], size: [21, 4.4, 10], round: 0.4 },
  ...[-10.6, 10.6].flatMap((dx) =>
    [-5, 5].map(
      (z): Solid => ({ name: "table leg", at: [x + dx, 5, z], size: [2, 10, 2], round: 0.4 }),
    ),
  ),
];

const ARMS: Name[] = [
  "handLeft",
  "handRight",
  "cuffLeft",
  "cuffRight",
  "lowerLeft",
  "lowerRight",
  "mittLeft",
  "mittRight",
  "tipLeft",
  "tipRight",
  "thumbLeft",
  "thumbRight",
];
const PROPS: Name[] = ["hammer", "tube", "mug", "glass", "note", "book", "crate", "pointer"];
const BODY: Name[] = [
  "body",
  "chest",
  "head0",
  "head1",
  "head2",
  "legLeft",
  "legRight",
  "footLeft",
  "footRight",
];

/** How deep a point is inside a rounded box; negative outside. */
export function depth(point: Vector3, { at, size, round, turn = 0 }: Solid): number {
  const { y } = point;
  const [dx, dz] = [point.x - at[0], point.z - at[2]];
  const x = at[0] + dx * Math.cos(turn) - dz * Math.sin(turn);
  const z = at[2] + dx * Math.sin(turn) + dz * Math.cos(turn);
  const a = Math.abs(x - at[0]) - size[0] / 2 + round;
  const b = Math.abs(y - at[1]) - size[1] / 2 + round;
  const c = Math.abs(z - at[2]) - size[2] / 2 + round;
  const [oa, ob, oc] = [Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)];
  return round - Math.sqrt(oa * oa + ob * ob + oc * oc) - Math.min(Math.max(a, b, c), 0);
}

/** The tool that a robot works at. */
function toolsOf(label: string, benchAt: number | null): Solid[] {
  const tool = benchAt === null ? null : toolOf(label as Pose, benchAt);
  return tool
    ? [
        {
          name: "tool",
          at: [...tool.at],
          size: [tool.half[0] * 2, tool.half[1] * 2, tool.half[2] * 2],
          round: tool.round,
        },
      ]
    : [];
}

export interface Finding {
  what: string;
  /** How deep, or how far it jumped, at the worst. */
  worst: number;
  /** When that was, in seconds, and in how many frames it was seen. */
  at: number;
  frames: number;
}

/** A point of a shape, and which bones pull at it if there is more than one. */
export class SkinPoint extends Vector3 {
  pulls: readonly (readonly [bone: number, share: number])[] = [];

  /** Where it is once its bones have moved, as the graphics card works it out. */
  place(out: Vector3, bones: ReadonlyMap<number, Matrix4>, own: Matrix4): Vector3 {
    if (this.pulls.length === 0) {
      return out.copy(this).applyMatrix4(own);
    }
    out.set(0, 0, 0);
    for (const [bone, share] of this.pulls) {
      const matrix = bones.get(bone);
      if (matrix && share > 0) {
        out.addScaledVector(pulled.copy(this).applyMatrix4(matrix), share);
      }
    }
    return out;
  }
}
const pulled = new Vector3();

/** The points of each bone, thinned out where they are dense. */
export function pointsOf(shape: BufferGeometry): Map<number, SkinPoint[]> {
  const [place, bone] = [shape.getAttribute("position"), shape.getAttribute("bone")];
  const skin = shape.getAttribute("skin");
  const all = new Map<number, SkinPoint[]>();
  for (let i = 0; i < place.count; i++) {
    const own = all.get(bone.getX(i)) ?? [];
    const point = new SkinPoint(place.getX(i), place.getY(i), place.getZ(i));
    if (skin.getY(i) > 0.002) {
      const [second, third] = [skin.getY(i), skin.getW(i)];
      point.pulls = [
        [bone.getX(i), 1 - second - third],
        [skin.getX(i), second],
        [skin.getZ(i), third],
      ];
    }
    own.push(point);
    all.set(bone.getX(i), own);
  }
  for (const [name, own] of all) {
    const step = Math.ceil(own.length / 24);
    all.set(
      name,
      own.filter((_, i) => i % step === 0),
    );
  }
  return all;
}
export const points = pointsOf(robotShape());

/** One robot on a stage of nothing. */
export class Rehearsal {
  readonly findings = new Map<string, Finding>();
  readonly #robot: Robot;
  readonly #seen = new Map<number, Matrix4>();
  readonly #before = new Map<number, { at: Vector3; speed: Vector3; turns: number }>();
  readonly #flock: Flock;
  #time = 0;
  #frame = 0;

  constructor(size: number, maker: "claude" | "openai" | "gemini") {
    this.#robot = new Robot(0, 3);
    this.#robot.model = { maker, brand: "", name: "", size };
    const seen = this.#seen;
    const flock = {
      bone: (_: number, bone: number, matrix: Matrix4) => void seen.set(bone, matrix.clone()),
      hide: (_: number, bone: number) => void seen.delete(bone),
      note: () => undefined,
    };
    this.#flock = flock as unknown as Flock;
  }

  /** Plays `seconds` of something; `label` names it in what is found. `benchAt` is where its table stands from it. */
  play(
    label: string,
    seconds: number,
    act: (t: number) => Act,
    benchAt: number | null = null,
  ): void {
    const solids = [
      ...HEADS,
      ...VISORS,
      CHEST,
      ...BOOTS,
      ...HELD,
      ...(benchAt === null ? [] : table(benchAt)),
      ...toolsOf(label, benchAt),
    ];
    for (let t = 0; t < seconds; t += FRAME) {
      const now = { ...act(t) };
      if (benchAt !== null) {
        Object.assign(now, { tables: [benchAt], tool: toolOf(now.pose, benchAt) });
      }
      this.#robot.update(FRAME, now, this.#flock, 0, this.#time === 0); // it is set down in its first pose
      this.#time += FRAME;
      this.#check(label, solids);
    }
  }

  #note(what: string, worst: number): void {
    const known = this.findings.get(what);
    if (!known) {
      this.findings.set(what, { what, worst, at: this.#time, frames: 1 });
      return;
    }
    known.frames += 1;
    if (worst > known.worst) {
      Object.assign(known, { worst, at: this.#time });
    }
  }

  #check(label: string, solids: Solid[]): void {
    this.#frame += 1;
    for (const [bone, matrix] of this.#seen) {
      const name = names[bone] as Name;
      if (/^(?:upper|lower)/u.test(name) && stretch(matrix) > 1.5) {
        this.#note(`${label}: ${name} is stretched`, stretch(matrix));
      }
      this.#jumps(label, name, bone, matrix);
    }
    if (this.#frame % 2) {
      return; // nothing gets in and out again within a thirtieth of a second
    }
    const [world, local] = [new Vector3(), new Vector3()];
    const frames = new Map<Solid, Matrix4 | null>();
    for (const solid of solids) {
      const matrix = solid.bone ? this.#seen.get(BONE[solid.bone]) : null;
      if (matrix !== undefined) {
        frames.set(solid, matrix?.clone().invert() ?? null);
      }
    }
    for (const [bone, matrix] of this.#seen) {
      const name = names[bone] as Name;
      const near = [...frames].filter(([solid]) => canMeet(name, solid));
      let low = 0;
      const deep = new Map<string, number>();
      for (const point of points.get(bone) ?? []) {
        world.copy(point).applyMatrix4(matrix);
        low = Math.max(low, -world.y);
        for (const [solid, toSolid] of near) {
          const inside = depth(toSolid ? local.copy(world).applyMatrix4(toSolid) : world, solid);
          if (inside > (deep.get(solid.name) ?? 0)) {
            deep.set(solid.name, inside);
          }
        }
      }
      if (low > 0.12) {
        this.#note(`${label}: ${name} in the floor`, low);
      }
      for (const [solid, inside] of deep) {
        if (inside > 0.45) {
          this.#note(`${label}: ${name} in the ${solid}`, inside);
        }
      }
    }
  }

  /** Even the quickest part picks up speed first; one that leaps from one frame to the next, or goes there and back and there again, flickers. */
  #jumps(label: string, name: Name, bone: number, matrix: Matrix4): void {
    const at = new Vector3().setFromMatrixPosition(matrix);
    const before = this.#before.get(bone);
    let turns = 0;
    const speed = before ? at.clone().sub(before.at) : new Vector3();
    if (before && !PROPS.includes(name)) {
      const jump = speed.distanceTo(before.speed);
      if (jump > 9) {
        this.#note(`${label}: ${name} jumps`, jump);
      }
      const shake =
        speed.dot(before.speed) < 0 ? Math.min(speed.length(), before.speed.length()) : 0;
      turns = shake > 0.4 ? before.turns + 1 : 0;
      if (turns > 1) {
        this.#note(`${label}: ${name} shakes`, shake);
      }
    }
    this.#before.set(bone, { at, speed, turns });
  }
}

/** How many times its own length a limb is. */
export function stretch({ elements }: Matrix4): number {
  return (
    Math.hypot(elements[4] as number, elements[5] as number, elements[6] as number) /
    Math.hypot(elements[0] as number, elements[1] as number, elements[2] as number)
  );
}

export const names = Object.fromEntries(Object.entries(BONE).map(([name, bone]) => [bone, name]));

/** Which parts have no business in which solids; what is joined there anyway does not count. */
function canMeet(name: Name, solid: Solid): boolean {
  if (solid.bone === undefined) {
    return BODY.includes(name) || ARMS.includes(name);
  }
  if (solid.name === "book" || solid.name === "crate") {
    return /^(?:hand|mitt|tip|thumb)/u.test(name);
  }
  if (solid.name === "boot") {
    return (
      name !== solid.bone && (name === "footLeft" || name === "footRight" || ARMS.includes(name))
    );
  }
  const isArm = ARMS.includes(name) || PROPS.includes(name);
  if (solid.name === "chest") {
    return isArm || name === "footLeft" || name === "footRight";
  }
  return isArm || name === "upperLeft" || name === "upperRight";
}

export const POSES: Pose[] = [
  "write",
  "build",
  "test",
  "ship",
  "read",
  "search",
  "think",
  "wait",
  "ask",
  "rest",
  "done",
  "quiet",
  "lost",
  "party",
  "oops",
  "wave",
  "give",
  "present",
];
/** Where the table is from a robot that works at it. */
export const REACH: Partial<Record<Pose, number>> = {
  write: -TYPES.far,
  build: WORKS,
  test: WORKS,
};

/** Keeps where every bone of every figure is. */
export function flock(size: number) {
  const seen = new Map<number, Map<number, Matrix4>>();
  const of = (figure: number) =>
    seen.get(figure) ?? seen.set(figure, new Map()).get(figure) ?? new Map<number, Matrix4>();
  return {
    seen,
    size,
    mesh: { count: 0, visible: true },
    bone: (figure: number, bone: number, matrix: Matrix4) =>
      void of(figure).set(bone, matrix.clone()),
    hide: (figure: number, bone: number) => void of(figure).delete(bone),
    note: () => undefined,
    copy: (figure: number, from: { seen: typeof seen }, other: number, x: number, z: number) => {
      const bones = [...(from.seen.get(other) ?? [])].map(([bone, matrix]) => {
        const moved = matrix.clone();
        moved.elements[12] = (moved.elements[12] as number) + x;
        moved.elements[14] = (moved.elements[14] as number) + z;
        return [bone, moved] as const;
      });
      seen.set(figure, new Map(bones));
    },
    keep: (figure: number) => new Map(seen.get(figure)),
    mix: (figure: number, was: Map<number, Matrix4>, share: number) => {
      for (const [bone, matrix] of of(figure)) {
        const before = was.get(bone);
        if (before) {
          const now = matrix.elements;
          matrix.fromArray(now.map((n, i) => n + ((before.elements[i] as number) - n) * share));
        }
      }
    },
  };
}
