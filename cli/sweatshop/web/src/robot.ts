// One robot: its body, its face, and how it moves. Every joint is a spring that is drawn to where the pose wants it,
// so one pose flows into the next and nothing ever jumps.

import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  Vector3,
} from "three/webgpu";
import { ICONS } from "./icons.js";
import {
  ball,
  block,
  GLOW,
  Kit,
  MATTE,
  METAL,
  type Place,
  pill,
  ring,
  rod,
  SATIN,
  SPECIAL,
  SUIT,
  type Surface,
  turned,
} from "./kit.js";
import type { Maker, Model } from "./model.js";
import { model } from "./models.js";
import { type Aim, act, type Pose, stance, stride as walking } from "./poses.js";
import type { Flock } from "./solid.js";
import { Spring } from "./spring.js";

const SUITS = [
  "#ff8f1f",
  "#1f9df0",
  "#ff4a3d",
  "#35c257",
  "#8257ff",
  "#ff5fa6",
  "#10c0a4",
  "#e0c81e",
  "#ff7038",
  "#5b7dff",
  "#8fce2b",
  "#c3cee8",
];
const SUIT_COUNT = SUITS.length;
/** The suits on which its maker's mark is easily lost. */
const LOST: Partial<Record<Maker, readonly number[]>> = { claude: [0, 2, 5, 8], gemini: [1, 4, 9] };
export const suits = (maker: Maker): number[] =>
  SUITS.map((_, i) => i).filter((i) => !LOST[maker]?.includes(i));
export const suitOf = (index: number): string => SUITS[index % SUIT_COUNT] as string;

const HIP = 8.6;
const ARM = 6.2; // half an arm
const CREAM = "#fff0d8";
/** Its hands: a cool white, so that they are a machine's and not skin. */
const GLOVE = "#f1f4ff";
const DARK = "#23263c";
const RUBBER = "#4a5072";
const STEEL = "#aab4d6";
const GOLD = "#ffc63a";

const { abs, max, min, PI, sqrt, exp, floor, sin, cos } = Math;
const clamp = (value: number, low = 0, high = 1): number => min(high, max(low, value));

// --- its shape ----------------------------------------------------------------------------------

const MAKERS = [...(Object.keys(ICONS) as (keyof typeof ICONS)[]), "other"] as const;
const PROPS = ["hammer", "tube", "mug", "glass", "note", "book", "crate", "pointer"] as const;
export type Prop = (typeof PROPS)[number];

const names = [
  "body",
  "chest",
  "head0",
  "head1",
  "head2",
  "one",
  "twin",
  "crown",
  "upperLeft",
  "lowerLeft",
  "handLeft",
  "cuffLeft",
  "mittLeft",
  "tipLeft",
  "thumbLeft",
  "upperRight",
  "lowerRight",
  "handRight",
  "cuffRight",
  "mittRight",
  "tipRight",
  "thumbRight",
  "legLeft",
  "footLeft",
  "legRight",
  "footRight",
  ...MAKERS,
  ...PROPS,
] as const;
type BoneName = (typeof names)[number];
export const BONE = Object.fromEntries(names.map((name, i) => [name, i])) as Record<
  BoneName,
  number
>;

/** How high the antenna stands on each of the three heads. */
const TOPS = [14.6, 14.2, 15] as const;

export function robotShape() {
  const kit = new Kit();
  const on =
    (bone: BoneName) =>
    (shape: Parameters<Kit["add"]>[0], colour: string, at: Place = {}, surface: Surface = MATTE) =>
      kit.add(shape, colour, at, surface, BONE[bone]);

  on("body")(ball(5.1), RUBBER, { scale: [1, 0.62, 0.8] });
  const chest = on("chest");
  for (const maker of MAKERS) {
    // Its maker's mark is cut into its chest, and the floor of the cut has the maker's colour.
    const [low, top] = BRANDS[maker];
    on(maker)(model(`chest-${maker}`, { kind: 0 }), "#ffffff", {}, SUIT);
    on(maker)(
      model(`chest-${maker}`, { kind: 1 }),
      low,
      {},
      { rough: 0.5, open: 0.8, special: SPECIAL.badge, top },
    );
    on(maker)(model(`chest-${maker}`, { kind: 2 }), "#8a8a8a", {}, SUIT);
  }
  chest(rod(2.6, 3), RUBBER, { y: 6 });
  chest(model("pack"), CREAM, {}, SATIN);

  const heads = [
    { bone: "head0", front: 6.6, wide: 10.4 },
    { bone: "head1", front: 6.3, wide: 11.1 },
    { bone: "head2", front: 6.7, wide: 9.8 },
  ] as const;
  for (const [i, { bone, front, wide }] of heads.entries()) {
    const head = on(bone);
    head(model(`skull${i}`), "#ffffff", {}, SUIT);
    head(model(`rim${i}`), CREAM, {}, SATIN);
    head(
      block(16.4, 9.2, 4, 1.99, 5),
      "#04060f",
      { y: 7.2, z: front },
      { rough: 0.12, special: SPECIAL.visor },
    );
    for (const way of [-1, 1]) {
      head(model("ear"), CREAM, { x: way * wide, y: 7.2, rz: (-way * PI) / 2 }, SATIN);
      if (i === 1) {
        head(
          block(1.5, 7, 2.8, 0.7),
          "#ffffff",
          { x: way * (wide + 1), y: 9.6, rz: -way * 0.2 },
          SUIT,
        );
      } else {
        head(rod(1.6, 1.3), DARK, { x: way * (wide + 1), y: 7.2, rz: PI / 2 });
      }
    }
  }

  const stalk = (bone: BoneName, x: number, r: number) => {
    on(bone)(rod(1.2, 0.9), DARK, { x, y: 0.3 });
    on(bone)(rod(0.42, 4.4, 0.42, 8), STEEL, { x: x * 1.12, y: 2.2, rz: -x * 0.05 }, METAL);
    on(bone)(
      ball(r, 14, 10),
      "#101010",
      { x: x * 1.2, y: 4.9 },
      { rough: 0.4, special: SPECIAL.tint },
    );
  };
  stalk("one", 0, 1.5);
  stalk("twin", -3.4, 1.15);
  stalk("twin", 3.4, 1.15);

  const crown = on("crown");
  crown(crownShape(), GOLD, {}, METAL);
  for (let i = 0; i < CROWN.points; i++) {
    const at = (i * 2 * PI) / CROWN.points;
    const r = CROWN.r + CROWN.tip * CROWN.flare;
    crown(
      ball(0.85, 12, 10),
      i % 2 ? "#ff4a3d" : "#38d4ff",
      { x: sin(at) * r, y: CROWN.tip + 0.55, z: cos(at) * r },
      GLOW,
    );
  }

  for (const side of ["Left", "Right"] as const) {
    for (const part of ["upper", "lower"] as const) {
      on(`${part}${side}`)(pill(1.45, ARM), RUBBER);
    }
    const isMirrored = side === "Right";
    on(`hand${side}`)(model("palm", { isMirrored }), GLOVE, {}, SATIN);
    on(`mitt${side}`)(model("near", { isMirrored }), GLOVE, {}, SATIN);
    on(`tip${side}`)(model("tip", { isMirrored }), GLOVE, {}, SATIN);
    on(`thumb${side}`)(model("thumb", { isMirrored }), GLOVE, {}, SATIN);
    on(`cuff${side}`)(model("cuff"), "#ffffff", {}, SUIT);
    on(`leg${side}`)(pill(1.55, ARM), RUBBER);
    on(`foot${side}`)(model("boot"), "#ffffff", {}, SUIT);
    on(`foot${side}`)(model("sole"), CREAM, {});
  }

  const hammer = on("hammer");
  hammer(rod(0.75, 10), "#a4602f", { y: 3.6 });
  hammer(block(4.2, 4.2, 7.4, 0.9), STEEL, { y: 8.8 }, METAL);
  hammer(block(4.7, 4.7, 1.6, 0.6), "#ff4a3d", { y: 8.8, z: 3.2 });
  const tube = on("tube");
  tube(rod(1.15, 6.8), "#dfeaff", { y: 2.7 }, SATIN);
  tube(rod(1.25, 3.4), GOLD, { y: 0.9 }, GLOW);
  tube(ring(1.25, 0.32), "#ffffff", { y: 6.1, rx: PI / 2 }, SATIN);
  const mug = on("mug");
  mug(
    turned([
      [0, 0],
      [2, 0],
      [2.3, 0.4],
      [2.3, 4.2],
      [1.9, 4.2],
      [1.8, 1],
    ]),
    ENAMEL,
    { x: MUG, y: -2.1 },
    SATIN,
  );
  mug(rod(1.85, 0.3), "#4a2612", { x: MUG, y: 1.4 });
  mug(ring(1.35, 0.45), ENAMEL, { x: 1.2 }, SATIN);
  const glass = on("glass");
  glass(rod(0.8, 5.2), "#5b3420", { y: 1 });
  glass(ring(3.7, 0.75), GOLD, { y: 7.2 }, METAL);
  glass(ring(2.6, 0.2, 1.1), "#dff6ff", { y: 7.2, rz: 1.75 }, GLOW); // the light on its lens
  paper(on("note"));
  const pointer = on("pointer");
  pointer(rod(0.5, 10, 0.8), "#c98a4b", { y: 3.4 });
  pointer(ball(1.1, 14, 10), "#ff4a3d", { y: 8.8 }, SATIN);
  // An open book whose cover looks to us and whose pages look to the reader.
  const book = on("book");
  book(block(1.1, 9.4, 1, 0.4), "#a3271f", { z: 0.75 });
  for (const way of [-1, 1]) {
    book(block(6.8, 9.4, 0.8, 0.35), "#e8453a", { x: way * 3.5, ry: way * 0.3 });
    book(block(6.2, 8.6, 1.1, 0.3), "#fff6e2", { x: way * 3.2, z: -0.8, ry: way * 0.3 });
  }
  // The title, on the half that is its front.
  book(block(3.8, 0.8, 0.3, 0.12), GOLD, { x: 3.7, y: 2.4, z: 0.5, ry: 0.3 });
  book(block(2.6, 0.6, 0.3, 0.12), GOLD, { x: 3.7, y: 0.9, z: 0.5, ry: 0.3 });
  crate(on("crate"), 9.4);
  return kit.cast();
}

/** The makers' own colours, from the foot of the mark to its top. */
const BRANDS: Record<Maker, readonly [string, string]> = {
  claude: ["#e8764a", "#e8764a"],
  openai: ["#0c0d12", "#0c0d12"],
  gemini: ["#2f78f6", "#a76bf0"],
  other: ["#7d83ad", "#7d83ad"],
};

/** How long both halves of its mitten are, and how far each bends when the hand is closed. */
const LONG = [1.3, 0.8] as const;
const BENDS = [1.15, 1.5] as const;
/** From the middle of a left palm to its knuckles, and to the root of its thumb. */
const KNUCKLES = [0.4, 0, 0.95] as const;
const THUMB = [-0.1, 1.5, -0.3] as const;
/** What it holds lies across its palm, before the knuckles. */
const GRIP = [1.8, 0.9] as const;
/** How far inwards from its handle a mug stands. */
const MUG = 3.9;
/** The colour of that mug, so that it stands out from the hand. */
const ENAMEL = "#34406e";

/** One band of gold whose upper edge rises to points, so that nothing in it runs through anything else. */
const CROWN = {
  points: 6,
  r: 5.2,
  thick: 0.55,
  foot: -1.6,
  low: 1.7,
  tip: 4.6,
  flare: 0.16,
} as const;
function crownShape(): BufferGeometry {
  const { points, r, thick, foot, low, tip, flare } = CROWN;
  const sides = points * 12;
  const strip = (at: (turn: number) => readonly [number, number, number][]) => {
    const [places, faces]: [number[], number[]] = [[], []];
    for (let i = 0; i <= sides; i++) {
      for (const [far, y] of at((i / sides) * points)) {
        const angle = (i / sides) * PI * 2;
        places.push(sin(angle) * far, y, cos(angle) * far);
      }
      if (i < sides) {
        const k = i * 2;
        faces.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
    const shape = new BufferGeometry();
    shape.setAttribute("position", new Float32BufferAttribute(places, 3));
    shape.setIndex(faces);
    shape.computeVertexNormals();
    return shape;
  };
  const edge = (turn: number) => low + (tip - low) * abs(1 - 2 * (turn % 1)) ** 1.5;
  const out = (y: number) => r + max(0, y) * flare;
  return mergeGeometries([
    strip((turn) => [
      [r, foot, 0],
      [out(edge(turn)), edge(turn), 0],
    ]),
    strip((turn) => [
      [out(edge(turn)), edge(turn), 0],
      [out(edge(turn)) - thick, edge(turn), 0],
    ]),
    strip((turn) => [
      [out(edge(turn)) - thick, edge(turn), 0],
      [r - thick, foot, 0],
    ]),
  ]);
}

type Adder = (
  shape: Parameters<Kit["add"]>[0],
  colour: string,
  at?: Place,
  surface?: Surface,
) => void;

function paper(add: Adder): void {
  add(block(7, 8.4, 0.4, 0.15), "#fff6e2", { y: 3.6 });
  add(block(4.6, 0.8, 0.3, 0.1), "#5b6bd0", { y: 5.9, z: 0.2 });
  add(block(5, 0.6, 0.3, 0.1), "#aab0cf", { y: 4.3, z: 0.2 });
  add(block(3.4, 0.6, 0.3, 0.1), "#aab0cf", { x: -0.7, y: 2.9, z: 0.2 });
}

/** A finished step: a small wooden crate around the origin. */
export function crate(add: Adder, size: number): void {
  const half = size / 2;
  const thick = size * 0.15;
  add(block(size * 0.94, size * 0.9, size * 0.94, 0.5, 1), "#b87636");
  for (const way of [-1, 1]) {
    for (const ry of [0, PI / 2]) {
      add(block(size, thick, size, 0.35, 1), "#dc9a52", { y: way * (half * 0.94 - thick / 2) });
      add(block(thick, size * 0.76, size, 0.35, 1), "#dc9a52", {
        x: ry ? 0 : way * (half - thick / 2),
        z: 0,
      });
    }
  }
  add(ball(size * 0.16, 12, 8), "#6d3c18", { z: half * 0.95, scale: [1, 1, 0.3] });
}

// --- how it stands and looks --------------------------------------------------------------------

const EYES = {
  calm: new Color("#5cf0ff"),
  ask: new Color("#ffcf3a"),
  bad: new Color("#ff6a4a"),
  glad: new Color("#86ff9d"),
  off: new Color("#5a66ad"),
} as const;
const ALARM = new Color("#ff3b2e");
const ASLEEP = new Color("#3a4070");

export interface Act {
  pose: Pose;
  /** Seconds since it took this pose. */
  since: number;
  x: number;
  z?: number;
  /** Steps walked so far, while it walks. */
  stride?: number | null;
  /** 1 to the right, -1 to the left. */
  dir?: number;
  /** The angle of its way towards us, and how high it leaps on it, from 0 to 1. */
  slope?: number;
  leap?: number;
  load?: "" | "crate" | "note";
  /** Which side its desk is on: -1 left, 1 right. */
  desk?: number;
  /** How much of it is there, from 0 to 1, while it comes or goes. */
  presence?: number;
  /** How high up on the board it points, from 0 to 1. */
  high?: number;
  /** How much further it turns to the back than to the side. */
  aside?: number;
  /** The tables around it, by where their middles are; no arm goes into them. */
  tables?: readonly number[];
  /** What stands on the table it works at, which its arms keep out of too. */
  tool?: Tool | null;
}

export interface Tool {
  at: readonly [number, number, number];
  half: readonly [number, number, number];
  round: number;
}

/** Each maker's robots share a head. */
const HEADS: Partial<Record<Maker, 0 | 1 | 2>> = { claude: 0, openai: 1 };

const UP = new Vector3(0, 1, 0);
const from = new Vector3();
const to = new Vector3();
const between = new Vector3();
const side = new Vector3();
const elbow = new Vector3();
const place = new Vector3();
const size = new Vector3();
const turn = new Quaternion();
const angles = new Euler();
const own = new Matrix4();
const ahead = new Vector3();
const thumb = new Vector3();
const across = new Vector3();
const nudge = new Vector3();
const was = new Vector3();
const wristAt = new Vector3();
const cuffAt = new Vector3();
const wrist = new Quaternion();
/** Both sides of the end of its mitten, and the end and the middle of its thumb. */
const FEELERS = Array.from({ length: 4 }, () => ({ at: new Vector3(), r: 1.5 }));

/** `out` = `parent` moved, then turned, then stretched. */
export function joint(
  out: Matrix4,
  parent: Matrix4 | null,
  [x, y, z]: readonly [number, number, number],
  [rx, ry, rz]: readonly [number, number, number] = [0, 0, 0],
  [sx, sy, sz]: readonly [number, number, number] = [1, 1, 1],
): Matrix4 {
  turn.setFromEuler(angles.set(rx, ry, rz, "YXZ"));
  own.compose(place.set(x, y, z), turn, size.set(sx, sy, sz));
  return parent ? out.multiplyMatrices(parent, own) : out.copy(own);
}

/** Somebody whose motion others share, and where it stands. */
export interface Mirrored {
  robot: Robot;
  flock: Flock;
  figure: number;
  x: number;
}

type Springs = ReturnType<typeof springs>;

const ease = (share: number): number => share * share * (3 - 2 * share);

export class Robot {
  /** Told of a blow, for what flies off then. */
  onHit: () => void = () => undefined;
  isLead = false;
  /** How brightly it is lit, from 0 to 1. */
  lit = 1;
  model: Model | null = null;
  readonly suit: Color;
  readonly #seed: number;
  readonly #phase: number;
  #time = 0;
  #struck = -1;
  #lastX: number | null = null;
  #dim = 1;
  #presence = 1;
  #held = { left: "", right: "", both: "" };
  readonly #tint = EYES.calm.clone();
  readonly #bulb = new Color();
  readonly #root = new Matrix4();
  readonly #body = new Matrix4();
  readonly #head = new Matrix4();
  readonly #part = new Matrix4();
  readonly #wrist = new Matrix4();
  readonly #knuckle = new Matrix4();
  readonly #things = new Things();
  /** What the hands hold lies in these frames; the palms turn with their arms. */
  readonly #hands = [new Matrix4(), new Matrix4()] as const;
  readonly #palms = [new Quaternion(), new Quaternion()] as const;
  readonly #feet = [new Matrix4(), new Matrix4()] as const;
  readonly #elbows = [new Vector3(11, 4, 0), new Vector3(-11, 4, 0)] as const;
  readonly #rests = [new Vector3(9.6, 2.4, 1.2), new Vector3(-9.6, 2.4, 1.2)] as const;
  readonly #sleeves = [new Vector3(0, 1, 0), new Vector3(0, 1, 0)] as const;
  /** How far each hand has closed around what it holds. */
  readonly #grasps: [number, number] = [0, 0];
  readonly #nudges = [new Vector3(), new Vector3()] as const;
  #follow = 1;
  #land = 1;
  /** The furthest a palm turns in one picture. */
  #twist = 9;
  readonly #springs = springs();
  #place: { flock: Flock; figure: number } | null = null;
  /** Whom it moves with, where it was before that, and how much of that is still seen. */
  #guide: Mirrored | null = null;
  #was: Float32Array | null = null;
  #drift = 0;

  /** `seed` decides what sets it apart: the shape of its head, its antenna, its rhythm. */
  constructor(suitIndex: number, seed: number) {
    this.suit = new Color(suitOf(suitIndex));
    this.#seed = seed;
    this.#phase = (seed % 97) / 7;
  }

  /**
   * Moves on by `seconds` and writes itself into `flock` as its `figure`. `isSharp` puts everything in place at once,
   * for a picture that does not move.
   */
  update(seconds: number, now: Act, flock: Flock, figure: number, isSharp = false): void {
    if (this.#guide) {
      this.#leaveGuide();
    }
    const aim = stance();
    this.#presence = now.presence ?? 1;
    this.#time += seconds;
    this.#follow = isSharp ? 1 : 1 - exp(-seconds * 20);
    this.#land = isSharp ? 1 : 1 - exp(-seconds * 50);
    this.#twist = isSharp ? 9 : seconds * 16;
    const t = this.#time + this.#phase;
    aim.squash = sin(t * 2.1) * 0.012; // it breathes
    if (typeof now.stride === "number") {
      walking(aim, now.stride, now.dir ?? 1, now.load ?? "", now.slope ?? 0, now.leap ?? 0);
    } else {
      const beat = act(aim, now.pose, t, now.since, {
        dir: now.dir ?? 1,
        desk: now.desk ?? -1,
        load: now.load ?? "",
        high: now.high ?? 0.5,
      });
      if (beat && beat.count !== this.#struck) {
        this.#struck = beat.count;
        this.onHit();
      }
    }
    aim.turn += (now.dir ?? 1) * (now.aside ?? 0);
    this.#move(seconds, now.x, aim, t, isSharp);
    this.#stand(now, aim, flock, figure);
    this.#place = { flock, figure };
    this.#look(aim, t, seconds, flock, figure, isSharp);
  }

  /** Whether that is where it was drawn the last time. */
  isAt(flock: Flock, figure: number): boolean {
    return this.#place?.flock === flock && this.#place.figure === figure;
  }

  /**
   * Moves just as `guide` does, who does the same elsewhere, which costs next to nothing. What sets it apart stays its
   * own: its colour, its mark, its head and its blinking. It drifts into that motion, and goes on by itself from there.
   */
  mirror(seconds: number, x: number, guide: Mirrored, flock: Flock, figure: number): void {
    const { robot } = guide;
    if (this.#guide?.robot !== robot) {
      this.#guide = guide;
      this.#was = flock.keep(figure);
      this.#drift = 1;
    }
    this.#guide.x = guide.x;
    this.#time += seconds;
    this.#lastX = x;
    const by = x - guide.x;
    flock.copy(figure, guide.flock, guide.figure, by, 0);
    const [body, head, part] = [
      this.#body.copy(robot.#body),
      this.#head.copy(robot.#head),
      this.#part,
    ];
    for (const { elements } of [body, head]) {
      elements[12] = (elements[12] as number) + by;
    }
    this.#wearOwn(flock, figure, body, head, part);
    this.#place = { flock, figure };
    this.#drift = max(0, this.#drift - seconds / 0.45);
    if (this.#drift > 0 && this.#was) {
      flock.mix(figure, this.#was, ease(this.#drift));
    } else {
      this.#was = null;
    }
    // Its eyes look as those of its guide do, but they shut when it wants.
    const e = robot.#springs.eyes;
    this.#tint.copy(robot.#tint);
    this.#dim += (this.lit - this.#dim) * (1 - exp(-seconds * 3));
    const isShut = e.p(4) < 0.5 && this.#isBlinking(this.#time + this.#phase);
    flock.note(figure, 0, this.suit.r, this.suit.g, this.suit.b, this.#dim);
    flock.note(figure, 1, max(0.3, e.p(0)), isShut ? 0.2 : max(0.4, e.p(1)), e.p(2), e.p(3));
    flock.note(figure, 2, clamp(e.p(4)), e.p(5), e.p(6), max(0, e.p(7)));
    flock.note(figure, 3, clamp(e.p(8)), 0, 0, 0);
    flock.note(figure, 4, this.#tint.r, this.#tint.g, this.#tint.b, 1);
  }

  /** Goes on by itself from where its guide has brought it, which may be only a part of the way. */
  #leaveGuide(): void {
    const { robot } = this.#guide as Mirrored;
    const part = this.#was ? 1 - ease(this.#drift) : 1;
    this.#guide = null;
    this.#was = null;
    this.#drift = 0;
    for (const [name, spring] of Object.entries(this.#springs)) {
      if (name !== "crown") {
        spring.adopt(robot.#springs[name as keyof Springs], part);
      }
    }
    for (const i of [0, 1] as const) {
      this.#palms[i].slerp(robot.#palms[i], part);
      this.#elbows[i].lerp(robot.#elbows[i], part);
      this.#rests[i].lerp(robot.#rests[i], part);
      this.#sleeves[i].lerp(robot.#sleeves[i], part);
      this.#nudges[i].lerp(robot.#nudges[i], part);
      this.#grasps[i] = robot.#grasps[i];
    }
    this.#held = { ...robot.#held };
  }

  #isBlinking(t: number): boolean {
    return t % (2.6 + (this.#seed % 5) * 0.7) < 0.13;
  }

  #move(seconds: number, x: number, aim: Aim, t: number, isSharp: boolean): void {
    const { eyes } = aim;
    const all = this.#springs;
    const isBlinking = eyes.joy < 0.5 && eyes.h > 1 && this.#isBlinking(t);
    // The nearest way round, so that a turn that is broken off never spins back.
    const spin = aim.spin + Math.round((all.spin.p(0) - aim.spin) / (PI * 2)) * PI * 2;
    const goals: Record<keyof typeof all, readonly number[]> = {
      turn: [aim.turn],
      spin: [spin],
      body: [aim.sink, aim.lean, aim.sway, aim.twist, aim.squash, aim.hop],
      head: [aim.nod, aim.look, aim.tilt],
      left: aim.left,
      right: aim.right,
      fingers: [...aim.leftHand, ...aim.rightHand],
      rolls: [aim.leftRoll, aim.rightRoll, aim.leftOut, aim.rightOut],
      leftFoot: aim.leftFoot,
      rightFoot: aim.rightFoot,
      eyes: [
        eyes.w,
        isBlinking ? 0.2 : eyes.h,
        eyes.x,
        eyes.y,
        eyes.joy,
        eyes.brow,
        eyes.lid,
        eyes.light,
        eyes.noise,
      ],
      crown: [this.isLead ? 1 : 0],
      toes: [aim.toes],
      // What takes both hands is there once they are.
      grip: [
        aim.hold.both && !isSharp && !isNear(all.left, aim.left, all.right, aim.right) ? 0 : 1,
      ],
      whip: [0, 0],
    };
    if (isSharp) {
      for (const [name, goal] of Object.entries(goals)) {
        all[name as keyof typeof all].jump(goal);
      }
      this.#lastX = x;
      return;
    }
    const drift =
      this.#lastX === null || !seconds ? 0 : clamp((x - this.#lastX) / seconds / 34, -1, 1);
    this.#lastX = x;
    const steps = max(1, Math.ceil(seconds / 0.012));
    const dt = seconds / steps;
    const {
      whip,
      fingers,
      turn: turning,
      spin: round,
      body,
      head,
      eyes: gaze,
      crown,
      grip,
      ...limbs
    } = all;
    for (let i = 0; i < steps; i++) {
      turning.to(goals.turn, dt);
      round.to(goals.spin, dt);
      gaze.to(goals.eyes, dt);
      fingers.to(goals.fingers, dt);
      crown.to(goals.crown, dt);
      grip.to(goals.grip, dt);
      body.to(goals.body, dt, aim.quick);
      head.to(goals.head, dt, aim.quick);
      for (const [name, limb] of Object.entries(limbs)) {
        limb.to(goals[name as keyof typeof goals], dt, aim.quick);
      }
      // What stands on its head lags behind and swings out.
      whip.to(
        [
          clamp(-body.v(1) * 0.16 - head.v(0) * 0.12 - body.v(5) * 0.006, -0.7, 0.7) -
            0.12 * abs(drift),
          clamp(-head.v(1) * 0.14 - turning.v(0) * 0.05, -0.7, 0.7),
        ],
        dt,
      );
    }
  }

  #stand(now: Act, aim: Aim, flock: Flock, figure: number): void {
    const s = this.#springs;
    const { x, z = 0 } = now;
    const set = (bone: BoneName, matrix: Matrix4) => flock.bone(figure, BONE[bone], matrix);
    const [root, body, head, part] = [this.#root, this.#body, this.#head, this.#part];
    const [sink, lean, sway, twist, squash, hop] = [0, 1, 2, 3, 4, 5].map((i) => s.body.p(i)) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const high = HIP - sink + max(hop, -0.5);
    const wide = 1 + squash * 0.6;
    const tall = max(0.001, (this.model?.size ?? 1) * this.#presence);
    joint(root, null, [x, 0, z], [0, s.turn.p(0) + s.spin.p(0), 0], [tall, tall, tall]);
    joint(body, root, [sway * -12, high, 0], [lean, twist, sway], [wide, 1 - squash, wide]);
    set("body", body);
    joint(
      head,
      body,
      [0, 11.6, 0],
      [s.head.p(0), s.head.p(1), s.head.p(2)],
      [1 + squash * 0.35, 1 - squash * 0.5, 1 + squash * 0.35],
    );
    this.#wearOwn(flock, figure, body, head, part);
    this.#legs(aim, sway, high, hop, set);
    const style = HEADS[this.model?.maker ?? "other"] ?? 2;
    this.#things.gather(body, head, this.#feet, style, now, tall);
    const { both } = aim.hold;
    if (both) {
      const grip = this.#held.both === both ? clamp(s.grip.p(0), 0.02, 1) : 0.02;
      this.#things.hold(this.#bothAt(both === "book", grip), both === "book", tall * grip);
    }
    this.#arm(0, s.left, s.rolls.p(0), s.rolls.p(2), aim.hold.left, set);
    this.#arm(1, s.right, s.rolls.p(1), s.rolls.p(3), aim.hold.right, set);
    this.#hold(aim, flock, figure);
  }

  /** What sets it apart: the mark on its chest, its head, and what stands on that. */
  #wearOwn(flock: Flock, figure: number, body: Matrix4, head: Matrix4, part: Matrix4): void {
    const s = this.#springs;
    const set = (bone: BoneName, matrix: Matrix4) => flock.bone(figure, BONE[bone], matrix);
    const maker = this.model?.maker ?? "other";
    set("chest", joint(part, body, [0, 5.6, 0]));
    for (const one of MAKERS) {
      if (one === maker) {
        set(one, part);
      } else {
        flock.hide(figure, BONE[one]);
      }
    }
    const style = HEADS[maker] ?? 2;
    for (const i of [0, 1, 2]) {
      if (i === style) {
        set(`head${style as 0 | 1 | 2}`, head);
      } else {
        flock.hide(figure, BONE.head0 + i);
      }
    }
    const [bend, swing] = [s.whip.p(0), s.whip.p(1)];
    const crown = clamp(s.crown.p(0), 0, 1.3);
    const antenna = this.#seed % 4 === 1 ? "twin" : "one";
    flock.hide(figure, BONE[antenna === "one" ? "twin" : "one"]);
    const shown = max(0, 1 - crown * 1.6);
    set(
      antenna,
      joint(part, head, [0, TOPS[style] as number, 0], [bend, 0, swing], [shown, shown, shown]),
    );
    set(
      "crown",
      joint(
        part,
        head,
        [0, (TOPS[style] as number) - 0.5, 0],
        [bend * 0.25, 0, swing * 0.25],
        [crown, crown, crown],
      ),
    );
  }

  /** A hand goes where the pose wants it, as near as its arm, its body, the table and what it holds allow. */
  #arm(
    i: 0 | 1,
    goal: Spring,
    roll: number,
    out: number,
    held: string | undefined,
    set: (bone: BoneName, matrix: Matrix4) => void,
  ): void {
    const things = this.#things;
    const way = i ? -1 : 1;
    const name = i ? "Right" : "Left";
    const hand = this.#hands[i];
    const reach = ARM * 1.96;
    const grips = HELD[held as Prop] ?? [];
    const isHolding = held !== undefined;
    from.set(way * 6.7, 9.2, 0.4).applyMatrix4(this.#body);
    to.set(goal.p(0), goal.p(1), goal.p(2)).applyMatrix4(this.#body);
    const scale = place.setFromMatrixScale(this.#root).x;
    turn
      .setFromEuler(angles.set(roll, way * 0.1, -way * out, "ZYX"))
      .premultiply(facing.setFromRotationMatrix(own.extractRotation(this.#body)));
    const grasp = this.#grasps;
    grasp[i] += (Number(isHolding) - grasp[i]) * this.#follow;
    this.#feel(i, grasp[i]);
    for (let pass = 0; pass < 4; pass++) {
      things.push(to, 2.3, true);
      this.#touch(this.#palms[i], scale);
      for (const [y, z, r, x = 0] of grips) {
        // What it holds is moved out, and the hand with it.
        side.set(-way * x * scale, y * scale, z * scale).applyQuaternion(turn);
        to.add(side);
        things.push(to, r, false);
        to.sub(side);
      }
      between.subVectors(to, from);
      const far = between.length() / scale;
      if (far > reach) {
        to.copy(from).addScaledVector(between, reach / far);
      }
    }
    // It rests against what is in its way, so that it slides along that rather than through it.
    place.copy(to).applyMatrix4(own.copy(this.#body).invert());
    goal.stop([place.x, place.y, place.z]);
    to.copy(this.#rests[i].lerp(place, this.#land)).applyMatrix4(this.#body); // softly
    between.subVectors(to, from).divideScalar(scale);
    const half = between.length() / 2;
    between.normalize();
    side.set(way * 0.65, -0.8, -0.25).applyQuaternion(facing);
    side.addScaledVector(between, -side.dot(between)).normalize();
    elbow
      .addVectors(from, to)
      .multiplyScalar(0.5)
      .addScaledVector(side, scale * sqrt(max(0.05, ARM * ARM - half * half)));
    for (let pass = 0; pass < 4; pass++) {
      things.push(elbow, 1.6, true);
      // Then what lies between the joints: the cuff behind the hand, and the middles of both halves.
      for (const [end, share, r] of [
        [to, 0.42, 2.9],
        [to, 0.7, 1.6],
        [from, 0.5, 1.5],
        [from, 0.8, 1.7],
      ] as const) {
        place.lerpVectors(end, elbow, share);
        between.copy(place);
        things.push(place, r, true);
        elbow.addScaledVector(between.subVectors(place, between), 0.8 / share);
      }
      const long = between.subVectors(elbow, from).length();
      if (long > ARM * 1.3 * scale) {
        elbow.copy(from).addScaledVector(between, (ARM * 1.3 * scale) / long);
      }
    }
    // The elbow follows a little softly, so that it never flicks from one side of a corner to the other.
    const bent = this.#elbows[i];
    own.copy(this.#body).invert();
    elbow.applyMatrix4(own);
    elbow.copy(bent.lerp(elbow, this.#follow)).applyMatrix4(this.#body);
    // While it follows, the upper arm stays an arm and does not become a rubber band.
    const upper = between.subVectors(elbow, from).length();
    if (upper > ARM * 1.38 * scale) {
      elbow.copy(from).addScaledVector(between, (ARM * 1.38 * scale) / upper);
    }
    this.#shorten(scale);
    // The cuff sits on the arm just behind the hand.
    // Its way follows softly too: with the elbow close to the hand it would swing about.
    const sleeve = this.#sleeves[i];
    sleeve.lerp(between.subVectors(elbow, to).normalize(), this.#follow).normalize();
    this.#turnPalm(i, isHolding);
    // It may have turned into something: out at once, and back softly.
    nudge.copy(to);
    for (let pass = 0; pass < 12; pass++) {
      was.copy(to);
      this.#cuffAt(i, scale, side);
      to.add(side);
      things.push(to, 2.8, true);
      to.sub(side);
      things.push(to, 2.3, true);
      this.#touch(this.#palms[i], scale);
      if (was.distanceToSquared(to) < 1e-4) {
        break;
      }
    }
    to.sub(nudge);
    const known = this.#nudges[i];
    if (to.lengthSq() >= known.lengthSq()) {
      known.copy(to);
    } else {
      known.lerp(to, this.#follow);
    }
    to.addVectors(nudge, known);
    this.#shorten(scale);
    hand.compose(to, turn, size.set(scale, scale, scale));
    this.#hand(i, scale, set);
    // The arm ends in the wrist, and the cuff sits there, turned half as the arm and half as the hand.
    wristAt.set(way * 0.5, 0, -1.9).applyMatrix4(this.#wrist);
    const cuff = this.#cuffAt(i, scale, cuffAt).add(to);
    // The hand turns a little later than its arm, so in a quick swing its wrist can be on the far side.
    const lower = between.subVectors(elbow, wristAt).length();
    if (lower > ARM * 1.38 * scale) {
      elbow.copy(wristAt).addScaledVector(between, (ARM * 1.38 * scale) / lower);
    }
    set(`upper${name}`, limb(this.#part, scale, from, elbow));
    set(`lower${name}`, limb(this.#part, scale, elbow, wristAt));
    lying.setFromUnitVectors(
      UP,
      side.set(0, 0, -1).applyQuaternion(this.#palms[i]).add(sleeve).normalize(),
    );
    set(`cuff${name}`, this.#part.compose(cuff, lying, size.set(scale, scale, scale)));
  }

  /** Where the ends of its fingers and of its thumb are now, from the hand. */
  #feel(i: 0 | 1, grasp: number): void {
    const way = i ? -1 : 1;
    const fingers = this.#springs.fingers;
    const curl = fingers.p(i * 3);
    const [out, back] = [GRIP[0] * grasp, GRIP[1] * grasp];
    const [near, tip] = [curl * BENDS[0], curl * (BENDS[0] + BENDS[1])];
    for (const [n, y] of [0.8, -0.8].entries()) {
      FEELERS[n]?.at.set(
        way * (KNUCKLES[0] + out - LONG[0] * sin(near) - LONG[1] * sin(tip)),
        y,
        KNUCKLES[2] - back + LONG[0] * cos(near) + LONG[1] * cos(tip),
      );
    }
    const [up, over] = [0.75 - curl * 0.75, 0.1 + curl * 0.95];
    for (const [n, far] of [1.7, 0.8].entries()) {
      FEELERS[2 + n]?.at.set(
        way * (THUMB[0] + out - far * sin(over) * cos(up)),
        THUMB[1] + far * sin(up),
        THUMB[2] - back + far * cos(over) * cos(up),
      );
    }
  }

  /** The middle of the cuff, from the hand. */
  #cuffAt(i: 0 | 1, scale: number, out: Vector3): Vector3 {
    const grasp = this.#grasps[i];
    out
      .set((i ? -1 : 1) * (0.5 + GRIP[0] * grasp), 0, -1.9 - GRIP[1] * grasp)
      .applyQuaternion(this.#palms[i]);
    return out.addScaledVector(this.#sleeves[i], 0.7).multiplyScalar(scale);
  }

  /** Brings the elbow as near to the hand as the arm is long. */
  #shorten(scale: number): void {
    const long = between.subVectors(elbow, to).length();
    if (long > ARM * 1.22 * scale) {
      elbow.copy(to).addScaledVector(between, (ARM * 1.22 * scale) / long);
    }
  }

  /** A finger that meets something moves the whole hand. */
  #touch(palm: Quaternion, scale: number): void {
    for (const { at, r } of FEELERS) {
      side.copy(at).multiplyScalar(scale).applyQuaternion(palm);
      to.add(side);
      this.#things.push(to, r, true);
      to.sub(side);
    }
  }

  /** The hand goes on where its arm ends. When it holds something, its fingers lie across that. */
  #turnPalm(i: 0 | 1, isHolding: boolean): void {
    const way = i ? -1 : 1;
    const twist = this.#springs.fingers.p(i * 3 + 2);
    ahead.copy(this.#sleeves[i]).negate();
    if (isHolding) {
      thumb.set(0, 1, 0).applyQuaternion(turn);
      ahead.addScaledVector(across.set(0, 0, 1).applyQuaternion(turn), 0.5);
      ahead.addScaledVector(thumb, -ahead.dot(thumb)).normalize();
    } else {
      const lift = this.#springs.fingers.p(i * 3 + 1);
      if (lift > 0.01) {
        ahead.lerp(thumb.set(0, 1, 0).applyQuaternion(facing), lift).normalize();
      }
      // The palm looks to the body, and turns down or to the front from there.
      across.set(-way, -0.25, 0).applyQuaternion(facing);
      thumb.crossVectors(across, ahead).multiplyScalar(way).normalize();
      thumb.applyAxisAngle(ahead, (way * twist * PI) / 2);
    }
    across.crossVectors(thumb, ahead);
    wrist.setFromRotationMatrix(own.makeBasis(across, thumb, ahead));
    const palm = this.#palms[i];
    palm.rotateTowards(
      wrist,
      min(this.#twist, palm.angleTo(wrist) * (isHolding ? this.#land : this.#follow)),
    );
  }

  #hand(i: 0 | 1, scale: number, set: (bone: BoneName, matrix: Matrix4) => void): void {
    const way = i ? -1 : 1;
    const name = i ? "Right" : "Left";
    const fingers = this.#springs.fingers;
    const curl = fingers.p(i * 3);
    const palm = this.#palms[i];
    side.set(way * GRIP[0], 0, -GRIP[1]).multiplyScalar(scale * this.#grasps[i]);
    place.copy(to).add(side.applyQuaternion(palm));
    const root = this.#wrist.compose(place, palm, size.set(scale, scale, scale));
    set(`hand${name}`, root);
    const near = joint(
      this.#knuckle,
      root,
      [way * KNUCKLES[0], KNUCKLES[1], KNUCKLES[2]],
      [0, -way * curl * BENDS[0], 0],
    );
    set(`mitt${name}`, near);
    set(`tip${name}`, joint(this.#part, near, [0, 0, LONG[0]], [0, -way * curl * BENDS[1], 0]));
    set(
      `thumb${name}`,
      joint(
        this.#part,
        root,
        [way * THUMB[0], THUMB[1], THUMB[2]],
        [-0.75 + curl * 0.75, -way * (0.1 + curl * 0.95), 0],
      ),
    );
  }

  #legs(
    aim: Aim,
    sway: number,
    high: number,
    hop: number,
    set: (bone: BoneName, matrix: Matrix4) => void,
  ): void {
    for (const [i, foot] of [this.#springs.leftFoot, this.#springs.rightFoot].entries()) {
      const way = i ? -1 : 1;
      const name = i ? "Right" : "Left";
      const lift = i ? aim.tap : 0;
      const up = max(0, foot.p(1) + max(0, hop - 3) * 0.12);
      const toes = this.#springs.toes.p(0);
      const pitch = -toes - lift * 0.22 + min(1, up / 2) * 0.24 * (1 - min(1, toes));
      // A tilted foot stands on its heel or its toes, never in the floor.
      const stand = max(0, sin(-pitch) * 3.5, sin(pitch) * 5.5);
      joint(own, null, [foot.p(0) + sway * -4, up + stand, foot.p(2)], [pitch, way * 0.16, 0]);
      const ankle = to.set(0, 3.9, -0.6).applyMatrix4(own);
      set(`foot${name}`, this.#feet[i as 0 | 1].multiplyMatrices(this.#root, own));
      const scale = place.setFromMatrixScale(this.#root).x;
      from.set(way * 3.1 + sway * -12, high - 0.6, 0).applyMatrix4(this.#root);
      set(`leg${name}`, limb(this.#part, scale, from, ankle.applyMatrix4(this.#root)));
    }
  }

  /** Where that is what it holds in both hands: before its chest, between them. */
  #bothAt(isBook: boolean, grip: number): Matrix4 {
    const { left, right } = this.#springs;
    const [y, z] = [1, 2].map((i) => (left.p(i) + right.p(i)) / 2) as [number, number];
    const at: [number, number, number] = isBook
      ? [0, max(5.2, y + 1.4), max(11.2, z + 1.4)]
      : [(left.p(0) + right.p(0)) / 2, y + 3, max(12.7, z + 3.4)];
    return joint(this.#part, this.#body, at, [isBook ? 0.42 : 0, 0, 0], [grip, grip, grip]);
  }

  #hold(aim: Aim, flock: Flock, figure: number): void {
    const s = this.#springs;
    const wanted = {
      left: aim.hold.left ?? "",
      right: aim.hold.right ?? "",
      both: aim.hold.both ?? "",
    };
    if (
      wanted.right !== this.#held.right ||
      wanted.both !== this.#held.both ||
      wanted.left !== this.#held.left
    ) {
      if (wanted.right || wanted.both || wanted.left) {
        s.grip.jump([wanted.both ? 0.02 : 0.25]);
      }
      this.#held = wanted;
    }
    const grip = max(0.01, s.grip.p(0));
    const scale = [grip, grip, grip] as const;
    for (const prop of PROPS) {
      const bone = BONE[prop];
      if (prop === wanted.left || prop === wanted.right) {
        flock.bone(
          figure,
          bone,
          joint(this.#part, this.#hands[prop === wanted.left ? 0 : 1], [0, 0, 0], [0, 0, 0], scale),
        );
      } else if (prop === wanted.both) {
        flock.bone(figure, bone, this.#bothAt(prop === "book", grip));
      } else {
        flock.hide(figure, bone);
      }
    }
  }

  #look(
    { eyes }: Aim,
    t: number,
    seconds: number,
    flock: Flock,
    figure: number,
    isSharp: boolean,
  ): void {
    const e = this.#springs.eyes;
    this.#tint.lerp(EYES[eyes.tint], isSharp ? 1 : 1 - exp(-seconds * 9));
    this.#dim += (this.lit - this.#dim) * (isSharp ? 1 : 1 - exp(-seconds * 3));
    const isAlarm = eyes.noise > 0;
    this.#bulb.copy(isAlarm ? ALARM : eyes.light < 0.6 ? ASLEEP : this.#tint);
    const power = isAlarm && floor(t * 1.6) % 2 === 0 ? 0.15 : 1;
    flock.note(figure, 0, this.suit.r, this.suit.g, this.suit.b, this.#dim);
    flock.note(figure, 1, max(0.3, e.p(0)), max(0.16, e.p(1)), e.p(2), e.p(3));
    flock.note(figure, 2, clamp(e.p(4)), e.p(5), e.p(6), max(0, e.p(7)));
    flock.note(figure, 3, clamp(e.p(8)), 0, 0, 0);
    flock.note(figure, 4, this.#tint.r, this.#tint.g, this.#tint.b, power);
  }
}

/** Whether both hands are almost where they go. */
const isNear = (
  left: Spring,
  toLeft: readonly number[],
  right: Spring,
  toRight: readonly number[],
): boolean =>
  toLeft.every((end, i) => abs(end - left.p(i)) < 2.4) &&
  toRight.every((end, i) => abs(end - right.p(i)) < 2.4);

const facing = new Quaternion();
const lying = new Quaternion();

/** The balls that fill what a hand can hold: how far up and forward from the hand, how thick, and how far inwards. */
const HELD: Partial<Record<Prop, readonly (readonly [number, number, number, number?])[]>> = {
  hammer: [
    [4, 0, 1],
    [8.8, 2.6, 2.9],
    [8.8, -2.6, 2.7],
  ],
  tube: [
    [3, 0, 1.5],
    [6, 0, 1.8],
  ],
  mug: [[0, 0, 3, MUG]],
  // The lens is flat: it may come close to a face.
  glass: [
    [4, 0, 1.2],
    [7.2, 0, 2.4],
  ],
  pointer: [
    [4, 0, 1],
    [8, 0, 1.2],
  ],
  note: [
    [2, 0, 3.2],
    [5.4, 0, 3.4],
  ],
};

/** Everything that an arm keeps out of, as rounded boxes in frames of their own. */
class Things {
  readonly #all = Array.from({ length: 11 }, () => new Thing());
  #count = 0;

  gather(
    body: Matrix4,
    head: Matrix4,
    feet: readonly Matrix4[],
    style: 0 | 1 | 2,
    { tables = [], tool = null }: Act,
    scale: number,
  ): void {
    this.#count = 0;
    this.#add(joint(own, null, [0, 5.6, 0]).premultiply(body), CHEST, scale);
    this.#add(joint(own, null, [0, 7.4, 0]).premultiply(head), SKULLS[style], scale);
    this.#add(joint(own, null, [0, 7.2, 6.4]).premultiply(head), VISOR, scale);
    for (const foot of feet) {
      this.#add(joint(own, null, [0, 2.2, 1]).premultiply(foot), BOOT, scale);
    }
    for (const x of tables.slice(0, 3)) {
      this.#add(joint(own, null, [x, 5.8, 0]), TABLE_BOX, 1, scale);
    }
    if (tool) {
      this.#add(joint(own, null, tool.at), tool, 1, scale);
    }
  }

  /** What it holds in both hands: they lie against it. */
  hold(frame: Matrix4, isBook: boolean, scale: number): void {
    if (!isBook) {
      this.#add(frame, CRATE, scale);
      return;
    }
    for (const way of [-1, 1]) {
      this.#add(joint(own, frame, [way * 3.5, 0, 0], [0, way * 0.3, 0]), COVER, scale);
    }
  }

  #add(frame: Matrix4, box: Rounded, scale: number, thick = scale): void {
    this.#all[this.#count]?.put(frame, box, scale, thick);
    this.#count += 1;
  }

  /** Moves a ball of radius `r` around `point` out of them all; what a hand holds may touch the table. */
  push(point: Vector3, r: number, isArm: boolean): void {
    for (let i = 0; i < this.#count; i++) {
      const thing = this.#all[i] as Thing;
      if (isArm || thing.isBody) {
        thing.push(point, r);
      }
    }
    if (isArm) {
      point.y = max(point.y, r * 1.06 * (this.#all[0] as Thing).thick);
    }
  }
}

interface Rounded {
  half: readonly [number, number, number];
  round: number;
}
const CHEST: Rounded = { half: [6.7, 5.3, 5.3], round: 4.2 };
const SKULLS: readonly [Rounded, Rounded, Rounded] = [
  { half: [10.5, 7.5, 8], round: 6.2 },
  { half: [11.2, 7, 7.7], round: 6.9 },
  { half: [9.9, 8, 8], round: 7.6 },
];
const VISOR: Rounded = { half: [9, 5.4, 2.4], round: 1.8 };
const BOOT: Rounded = { half: [3.3, 2.3, 4.5], round: 1.8 };
/** What it may hold in both hands: a crate, and each half of a book. */
const CRATE: Rounded = { half: [4.7, 4.7, 4.7], round: 0.5 };
const COVER: Rounded = { half: [3.4, 4.7, 0.9], round: 0.3 };
const TABLE_BOX: Rounded = { half: [12.5, 5.8, 7], round: 0.7 };
const local = new Vector3();

class Thing {
  thick = 1;
  isBody = true;
  readonly #frame = new Matrix4();
  readonly #back = new Matrix4();
  #box: Rounded = CHEST;
  #scale = 1;

  put(frame: Matrix4, box: Rounded, scale: number, thick: number): void {
    this.#frame.copy(frame);
    this.#back.copy(frame).invert();
    this.#box = box;
    this.#scale = scale;
    this.thick = thick;
    this.isBody = box !== TABLE_BOX && !("at" in box);
  }

  push(point: Vector3, r: number): void {
    const { half, round } = this.#box;
    const room = (r * this.thick) / this.#scale;
    local.copy(point).applyMatrix4(this.#back);
    const x = abs(local.x) - half[0] + round;
    const y = abs(local.y) - half[1] + round;
    const z = abs(local.z) - half[2] + round;
    const most = max(x, y, z);
    if (most > round + room) {
      return;
    }
    if (most > 0) {
      const [ox, oy, oz] = [max(x, 0), max(y, 0), max(z, 0)];
      const far = Math.hypot(ox, oy, oz);
      const out = round + room - far;
      if (out <= 0) {
        return;
      }
      local.x += (Math.sign(local.x) * ox * out) / far;
      local.y += (Math.sign(local.y) * oy * out) / far;
      local.z += (Math.sign(local.z) * oz * out) / far;
    } else {
      // Deep inside it goes the shortest way out, and between two ways a bit of each.
      const [wx, wy, wz] = [exp(x - most), exp(y - most), exp(z - most)];
      const far = Math.hypot(wx, wy, wz);
      const out = round + room - most;
      local.x += ((local.x < 0 ? -1 : 1) * wx * out) / far;
      // A table stands on the floor: nothing gets out of it downwards.
      local.y += ((local.y < 0 && this.isBody ? -1 : 1) * wy * out) / far;
      local.z += ((local.z < 0 ? -1 : 1) * wz * out) / far;
    }
    point.copy(local.applyMatrix4(this.#frame));
  }
}

/** Lays a limb between two points. */
function limb(out: Matrix4, scale: number, a: Vector3, b: Vector3): Matrix4 {
  between.subVectors(b, a);
  const long = between.length();
  lying.setFromUnitVectors(UP, between.multiplyScalar(1 / max(long, 0.001)));
  return out.compose(
    place.addVectors(a, b).multiplyScalar(0.5),
    lying,
    size.set(scale, max(0.3 * scale, long / ARM), scale),
  );
}

function springs() {
  const { left, right, leftFoot, rightFoot } = stance();
  return {
    turn: new Spring([0], 150, 0.84),
    spin: new Spring([0], 300, 0.95),
    body: new Spring([0, 0, 0, 0, 0, 0], 150, 0.62),
    head: new Spring([0, 0, 0], 120, 0.55),
    left: new Spring(left, 170, 0.72),
    right: new Spring(right, 170, 0.72),
    fingers: new Spring([...stance().leftHand, ...stance().rightHand], 240, 0.85),
    rolls: new Spring([0, 0, 0, 0], 170, 0.7),
    leftFoot: new Spring(leftFoot, 260, 0.9),
    rightFoot: new Spring(rightFoot, 260, 0.9),
    eyes: new Spring([1.7, 2.6, 0, 0, 0, 0, 9, 1, 0], 260, 0.8),
    whip: new Spring([0, 0], 130, 0.16),
    crown: new Spring([0], 140, 0.5),
    toes: new Spring([0], 150, 0.9),
    grip: new Spring([1], 260, 0.6),
  };
}
