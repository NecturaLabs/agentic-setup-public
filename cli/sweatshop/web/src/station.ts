// What stands in one robot's bay: its desk, its workbench with what is on it, its lamp and the crates of finished steps.
import { Color, Matrix4 } from "three/webgpu";
import {
  ball,
  block,
  Kit,
  MATTE,
  METAL,
  type Place,
  ring,
  rod,
  SATIN,
  SPECIAL,
  type Surface,
  turned,
} from "./kit.js";
import { model } from "./models.js";
import { crate, joint } from "./robot.js";
import type { Flock } from "./solid.js";
import { Spring } from "./spring.js";

export const CRATES = 8;
const BONE = {
  desk: 0,
  screen: 1,
  keys: 2,
  lamp: 3,
  bench: 4,
  anvil: 5,
  lab: 6,
  plant: 7,
  iron: 8,
  crate: 9,
};
type BoneName = keyof typeof BONE;
export const TABLE = 11.6; // how high the tables are
/** How far to the left of the middle of the bench each tool is worked on. */
export const WORKED = { anvil: 6.4, lab: 7.4 } as const;

const { PI, sin, max, min, exp } = Math;
const WOOD = "#b8733c";
const WOOD_DARK = "#7a4523";
const FRAME = "#3b4160";

export function stationShape() {
  const kit = new Kit();
  const on =
    (bone: BoneName) =>
    (shape: Parameters<Kit["add"]>[0], colour: string, at: Place = {}, surface: Surface = MATTE) =>
      kit.add(shape, colour, at, surface, BONE[bone]);

  for (const bone of ["desk", "bench"] as const) {
    const table = on(bone);
    const isDesk = bone === "desk";
    table(block(25, 1.9, 14, 0.7), isDesk ? "#c88a50" : WOOD, { y: TABLE - 0.95 }, { rough: 0.55 });
    for (const x of isDesk ? [-10.6] : [-10.6, 10.6]) {
      for (const z of [-5, 5]) {
        table(
          isDesk ? rod(0.75, TABLE - 1.6, 1) : block(2, TABLE - 1.6, 2, 0.4, 1),
          isDesk ? FRAME : WOOD_DARK,
          { x, y: (TABLE - 1.6) / 2, z },
        );
      }
    }
    if (isDesk) {
      // The drawers carry its other end.
      table(
        block(8, TABLE - 1.8, 11, 0.7),
        "#e9dcc6",
        { x: 7.8, y: (TABLE - 1.8) / 2, z: -0.6 },
        SATIN,
      );
      for (const y of [-3.6, -6.7, -9.8]) {
        table(block(6.8, 2.6, 0.8, 0.35), "#fff4de", { x: 7.8, y: TABLE + y, z: 4.9 }, SATIN);
        table(rod(0.35, 2.4, 0.35, 8), FRAME, { x: 7.8, y: TABLE + y, z: 5.5, rz: PI / 2 }, METAL);
      }
    } else {
      table(block(21, 1.1, 10, 0.4, 1), WOOD_DARK, { y: 3.4 });
      table(block(6, 3.6, 7, 0.6), "#4a7ab8", { x: -5, y: 5.6 }, SATIN);
      table(block(4.4, 5.2, 5, 0.5), "#c9503f", { x: 4.6, y: 6.4 }, SATIN);
    }
  }

  const screen = on("screen");
  screen(rod(3.8, 0.8, 3.4, 20), FRAME, { y: 0.4, z: -1.6 }, METAL);
  screen(block(1.7, 6, 1.5, 0.5), FRAME, { y: 3, z: -2 }, METAL);
  screen(block(20.4, 14.4, 2.6, 1.2, 3), "#dfe3f3", { y: 11.4, z: -0.8 }, SATIN);
  const keys = on("keys");
  keys(block(10, 0.9, 4.6, 0.4), "#454c74", { y: 0.45 }, SATIN);
  for (const z of [-1.2, 0, 1.2]) {
    keys(block(8.8, 0.5, 0.8, 0.2, 1), "#aeb6dc", { y: 0.95, z });
  }

  const lamp = on("lamp");
  lamp(rod(0.32, 60, 0.32, 6), "#14172a", { y: 34 });
  lamp(
    turned(
      [
        [1.2, 5.2],
        [1.5, 3.6],
        [6.6, 0.4],
        [7, -0.4],
        [6.4, -0.3],
        [1.3, 3],
        [0.6, 3.2],
      ],
      28,
    ),
    "#2f8f86",
    {},
    { rough: 0.3 },
  );
  lamp(ring(6.9, 0.35), "#e8c36a", { y: -0.3, rx: PI / 2 }, METAL);
  lamp(ball(2.3, 14, 10), "#201a10", { y: 0.2 }, { special: SPECIAL.bulb });

  const anvil = on("anvil");
  anvil(model("anvil"), "#8791b8", {}, METAL);
  on("iron")(
    block(6, 1.2, 2.4, 0.4),
    "#5a1f0c",
    { x: 0.2, y: 5.1 },
    { rough: 0.6, special: SPECIAL.hot },
  );

  const lab = on("lab");
  const glass: Surface = { rough: 0.06 };
  lab(
    turned(
      [
        [0, 0],
        [4.7, 0],
        [5.1, 0.8],
        [1.8, 5.4],
        [1.7, 7.2],
        [2.2, 7.6],
        [1.3, 7.6],
        [1.2, 5.4],
      ],
      24,
    ),
    "#33507a",
    { x: -5 },
    glass,
  );
  lab(
    turned(
      [
        [5.2, 0.5],
        [5.3, 1],
        [3.7, 3.3],
        [3.4, 3.3],
      ],
      24,
    ),
    "#0c2a22",
    { x: -5 },
    { rough: 0.1, special: SPECIAL.liquid },
  );
  lab(block(10.4, 0.9, 3.8, 0.3), WOOD_DARK, { x: 5.6, y: 3.9 });
  lab(block(10.4, 0.9, 3.8, 0.3), WOOD_DARK, { x: 5.6, y: 0.5 });
  for (const [i, colour] of ["#ffb02e", "#a06bff", "#ff5fa6"].entries()) {
    lab(rod(1.15, 7, 1.15, 12), "#33507a", { x: 2.4 + i * 3.2, y: 4.6 }, glass);
    lab(rod(1.24, 3.4, 1.24, 12), colour, { x: 2.4 + i * 3.2, y: 2.7 }, { special: SPECIAL.glow });
  }

  const plant = on("plant");
  plant(
    turned([
      [0, 0],
      [3.4, 0],
      [4.4, 6],
      [4.8, 6],
      [4.8, 7.4],
      [3.9, 7.4],
      [3.8, 6.4],
      [0, 6.4],
    ]),
    "#e07a4c",
    {},
    SATIN,
  );
  for (const [i, [turnTo, lean, long]] of (
    [
      [0, 0.12, 13],
      [1.3, 0.55, 10],
      [2.6, 0.6, 11],
      [3.8, 0.5, 10],
      [5.1, 0.62, 9.5],
      [0.6, 0.35, 12],
    ] as const
  ).entries()) {
    plant(
      ball(1, 10, 8),
      i % 2 ? "#2f9e5b" : "#46bd6c",
      {
        x: sin(turnTo) * lean * long * 0.5,
        y: 6.4 + long * 0.44,
        z: Math.cos(turnTo) * lean * long * 0.5,
        rx: Math.cos(turnTo) * lean,
        rz: -sin(turnTo) * lean,
        scale: [2, long * 0.5, 0.7],
      },
      SATIN,
    );
  }
  for (let i = 0; i < CRATES; i++) {
    crate((shape, colour, at, surface) => kit.add(shape, colour, at, surface, BONE.crate + i), 10);
  }
  // Last, so that nothing else shares its points: the picture on the screen.
  screen(
    block(18, 12, 0.6, 0.29, 1),
    "#050912",
    { y: 11.4, z: 0.42 },
    { rough: 0.25, special: SPECIAL.screen },
  );
  return kit.cast();
}

const GREEN = new Color("#2dffa0");
const RED = new Color("#ff3d2e");

export interface Work {
  isLit: boolean;
  isWriting: boolean;
  isHammering: boolean;
  isTesting: boolean;
  hasFailed: boolean;
  /** Which tool is on the bench when nothing is going on. */
  tool: "anvil" | "lab";
  crates: number;
}

export interface Bay {
  desk: number | null;
  bench: number;
  pile: number | null;
  plant: number | null;
  axis: number;
  /** How high its lamp hangs, or none. */
  lamp: number | null;
}

/** One bay, alive. */
export class Station {
  /** How brightly its lamp burns, from 0 to 1. */
  glow = 0;
  /** How much its flask bubbles, from 0 to 1. */
  boil = 0;
  hot = 0;
  readonly liquid = GREEN.clone();
  /** How much of the bay is there, from 0 to 1. */
  presence = 1;
  readonly #seed: number;
  #scroll = 0;
  #busy = 0;
  #time = 0;
  readonly #part = new Matrix4();
  readonly #drops = Array.from({ length: CRATES }, () => new Spring([0], 210, 0.42));
  readonly #shows = { anvil: new Spring([1], 160, 0.6), lab: new Spring([0], 160, 0.6) };
  readonly #swing = new Spring([0], 8, 0.06);

  constructor(seed: number) {
    this.#seed = seed % 100;
    this.#scroll = seed % 50;
  }

  /** A gust: the lamp swings. */
  push(force: number): void {
    this.#swing.to([force * 60], 0.016);
  }

  update(
    seconds: number,
    bay: Bay,
    work: Work,
    flock: Flock,
    figure: number,
    isSharp: boolean,
  ): void {
    const near = (rate: number) => (isSharp ? 1 : 1 - exp(-seconds * rate));
    this.#time += seconds;
    this.glow += ((work.isLit ? 1 : 0) - this.glow) * near(3);
    this.boil += ((work.isTesting ? 1 : 0) - this.boil) * near(3);
    this.hot += ((work.isHammering ? 1 : 0) - this.hot) * near(work.isHammering ? 4 : 0.6);
    this.#busy += ((work.isWriting ? 1 : 0) - this.#busy) * near(5);
    this.liquid.lerp(work.hasFailed ? RED : GREEN, near(5));
    this.#scroll += seconds * this.#busy * (0.8 + 0.8 * max(0, sin(this.#time * 1.3)));

    const { presence } = this;
    const middle = bay.axis;
    const set = (
      bone: number,
      [x, y, z]: [number, number, number],
      turned: [number, number, number] = [0, 0, 0],
      whole = 1,
    ) => {
      // It grows out of the floor in the middle of the bay, and goes back there.
      const size = whole * presence;
      const at: [number, number, number] = [
        middle + (x - middle) * presence,
        y > 60 ? y : y * presence,
        z,
      ];
      if (size < 0.02) {
        flock.hide(figure, bone);
      } else {
        flock.bone(figure, bone, joint(this.#part, null, at, turned, [size, size, size]));
      }
    };
    const { desk, bench, pile } = bay;
    const writesHere = desk ?? (work.isWriting ? bench : null);
    if (writesHere === null) {
      for (const bone of [BONE.desk, BONE.screen, BONE.keys]) {
        flock.hide(figure, bone);
      }
    } else {
      // On its bench, when the bay has no room for a desk, the screen looks the other way.
      const way = desk === null ? -1 : 1;
      if (desk === null) {
        flock.hide(figure, BONE.desk);
      } else {
        set(BONE.desk, [desk, 0, 0]);
      }
      set(
        BONE.screen,
        [writesHere - 5 * way, TABLE, -1.4],
        [0, 0.7 * way, 0],
        desk === null ? 0.86 : 1,
      );
      set(BONE.keys, [writesHere + 8 * way, TABLE, 1.8], [0, way, 0], desk === null ? 0.8 : 1);
    }
    set(BONE.bench, [bench, 0, 0]);

    const isScreen = desk === null && work.isWriting;
    const isLab = work.tool === "lab" && !isScreen;
    const wanted = { anvil: isLab || isScreen ? 0 : 1, lab: isLab ? 1 : 0 };
    for (const name of ["anvil", "lab"] as const) {
      const spring = this.#shows[name];
      this.#spring(spring, wanted[name], seconds, isSharp);
      set(
        BONE[name],
        [bench - (name === "lab" ? 2.4 : WORKED[name]), TABLE, name === "lab" ? 0.5 : 1.6],
        [0, 0, 0],
        spring.p(0),
      );
      if (name === "anvil") {
        // The iron lies there only while it is worked.
        const size = spring.p(0) * Math.min(1, this.hot * 3);
        set(BONE.iron, [bench - WORKED.anvil, TABLE, 1.6], [0, 0, 0], size);
      }
    }

    this.#lamp(seconds, bay, set, isSharp);
    if (bay.plant === null) {
      flock.hide(figure, BONE.plant);
    } else {
      set(
        BONE.plant,
        [bay.plant, 0, -11],
        [0, this.#seed, sin(this.#time * 0.8 + this.#seed) * 0.02],
      );
    }
    for (const [i, drop] of this.#drops.entries()) {
      const isThere = pile !== null && i < work.crates;
      // A new crate falls into its place and settles.
      if (isThere && drop.p(0) === 0 && !isSharp) {
        drop.jump([0.6]);
      }
      if (isThere) {
        this.#spring(drop, 1, seconds, isSharp);
      } else {
        drop.jump([0]);
      }
      const level = Math.floor(i / 2);
      const shift = ((i * 7 + this.#seed) % 5) - 2;
      set(
        BONE.crate + i,
        [
          (pile ?? 0) + 5.4 + (i % 2) * 11 + shift * 0.22,
          4.6 + level * 9.3 + max(0, 1 - drop.p(0)) * 9,
          -7 + shift * 0.3,
        ],
        [0, shift * 0.05, 0],
        isThere ? min(1.06, 0.4 + drop.p(0) * 0.6) : 0,
      );
    }

    flock.note(figure, 0, 1, 1, 1, 0.72 + 0.28 * this.glow);
    flock.note(figure, 1, this.glow, this.#busy, this.#seed, this.#scroll);
    flock.note(figure, 2, this.hot, 0.08 + this.glow, this.boil, 0);
    flock.note(figure, 3, this.liquid.r, this.liquid.g, this.liquid.b, 0);
  }

  #lamp(
    seconds: number,
    bay: Bay,
    set: (
      bone: number,
      at: [number, number, number],
      turned?: [number, number, number],
      size?: number,
    ) => void,
    isSharp: boolean,
  ): void {
    if (bay.lamp === null) {
      set(BONE.lamp, [0, 0, 0], [0, 0, 0], 0);
      return;
    }
    this.#spring(this.#swing, sin(this.#time * 0.9 + this.#seed) * 0.02, seconds, isSharp);
    set(BONE.lamp, [bay.axis, bay.lamp, -16.4], [0, 0, this.#swing.p(0)]);
  }

  #spring(spring: Spring, goal: number, seconds: number, isSharp: boolean): void {
    if (isSharp) {
      spring.jump([goal]);
      return;
    }
    const steps = max(1, Math.ceil(seconds / 0.012));
    for (let i = 0; i < steps; i++) {
      spring.to([goal], seconds / steps);
    }
  }
}
