// The rooms of one floor: walls, floor and what hangs there. Nothing in them moves.
import { type BufferGeometry, Color, PlaneGeometry, Vector3 } from "three/webgpu";
import { ball, block, GLOW, Kit, METAL, ring, rod, SATIN, turned } from "./kit.js";

export const BACK = -24; // where the back wall stands
export const FRONT = 28; // where the floor ends towards us

export interface RoomPlan {
  x: number;
  w: number;
  tint: number;
}

/** The plates with the rooms' names: how wide each is, how high they all are. */
export interface Signs {
  wide: number[];
  high: number;
}

export interface FloorPlan {
  wide: number;
  high: number;
  /** Which floor it is, so that no two look the same. */
  number: number;
  /** How high the middle of the things on its wall is. */
  hang: number;
  rooms: RoomPlan[];
  signs: Signs | null;
  /** Where two bays meet, and there is wall to see. */
  gaps: number[];
  isPlain: boolean;
  post: number;
  isDay: boolean;
  /** A large board on the wall: its left lower corner and its size, without the frame. */
  board?: { x: number; y: number; w: number; h: number };
}

/** The sills of the windows on this floor, where a bird may land. */
export const sillsOf = ({ gaps, number, hang, isPlain }: FloorPlan): Vector3[] =>
  isPlain
    ? []
    : gaps
        .filter((_, i) => (i + number * 2) % 4 === 0)
        .map((x) => new Vector3(x - 7.5, hang - HIGH / 2 + 1.2, BACK + 5));

/** Where the face of the board is. */
export const BOARD_AT = BACK + 6;

const PAINTS = [
  { wall: "#6f78c4", dark: "#343a78", panel: "#4d55a0", trim: "#a7afee", sign: "#4a59d6" },
  { wall: "#b06a9c", dark: "#5c2a55", panel: "#8a4478", trim: "#eeb0dc", sign: "#b8368f" },
  { wall: "#4f9ba3", dark: "#1f5160", panel: "#357884", trim: "#97dde2", sign: "#0f7f8c" },
  { wall: "#c08a5c", dark: "#69401f", panel: "#96663c", trim: "#f2cfa2", sign: "#b85a14" },
  { wall: "#6f9e76", dark: "#2f4f3a", panel: "#517a5a", trim: "#b4dfb6", sign: "#2b8040" },
  { wall: "#a39a5a", dark: "#4f4a20", panel: "#7c743c", trim: "#e6dca0", sign: "#8a7410" },
  { wall: "#8d72c4", dark: "#432f78", panel: "#664ca0", trim: "#ccb8f5", sign: "#7a45d1" },
] as const;

/** How high the pipe hangs: in the middle of the signs, where there are any. */
export const pipeOf = ({ high, signs }: Pick<FloorPlan, "high" | "signs">): number =>
  high - (signs ? signs.high / 2 + 1.5 : 7);
/** Where the names stand on their plates. */
export const SIGN_AT = BACK + 11.4;

const random = (seed: number): number => {
  const x = Math.sin(seed * 127.1 + 11.7) * 43_758.5453;
  return x - Math.floor(x);
};

/** The colour that a project is known by, on its button as in its room. */
export const colourOf = (tint: number): string =>
  (PAINTS[tint % PAINTS.length] as (typeof PAINTS)[number]).sign;
export const PAINT_COUNT = PAINTS.length;

export function roomShape(plan: FloorPlan): BufferGeometry {
  const kit = new Kit();
  for (const [i, room] of plan.rooms.entries()) {
    walls(kit, plan, room, i);
  }
  boards(kit, plan);
  if (plan.board) {
    planBoard(kit, plan.board);
  }
  if (!plan.isPlain) {
    for (const [i, x] of plan.gaps.entries()) {
      decorate(kit, plan, x, i);
    }
  }
  return kit.cast();
}

function walls(
  kit: Kit,
  { high, wide, isPlain, post, signs, rooms }: FloorPlan,
  { x, w, tint }: RoomPlan,
  index: number,
): void {
  const paint = PAINTS[tint % PAINTS.length] as (typeof PAINTS)[number];
  const [from, to] = [index ? x : -80, x + w >= wide - 1 ? wide + 80 : x + w];
  const long = to - from;
  const middle = (from + to) / 2;
  const tall = high + 12;
  kit.add(
    new PlaneGeometry(long, tall, 1, 4),
    paint.wall,
    { x: middle, y: tall / 2, z: BACK },
    { rough: 0.95, top: paint.dark },
  );
  const panel = Math.min(21, high * 0.22);
  kit.add(block(long, 1.5, 1.5, 0.4, 1), paint.trim, { x: middle, y: panel, z: BACK + 0.8 });
  kit.add(block(long, 2.6, 1.6, 0.4, 1), paint.dark, { x: middle, y: 1.3, z: BACK + 0.8 });
  for (let at = from + 5; at < to; at += 10) {
    kit.add(
      block(9.3, panel - 2.4, 1, 0.45, 1),
      paint.panel,
      { x: at, y: panel / 2 + 0.6, z: BACK + 0.2 },
      { rough: 0.7 },
    );
  }
  if (index) {
    // Each side of the wall between two rooms has its own room's colours.
    const before = PAINTS[(rooms[index - 1]?.tint ?? 0) % PAINTS.length] as (typeof PAINTS)[number];
    for (const [side, own] of [
      [-1, before],
      [1, paint],
    ] as const) {
      const face = x - post / 2 + (side * post) / 4;
      kit.add(
        block(post / 2, tall, 30, 0.1, 1),
        own.wall,
        { x: face, y: tall / 2, z: BACK + 15 },
        { rough: 0.95, top: own.dark },
      );
      kit.add(
        block(post / 2 + 0.7, panel, 29.4, 0.1, 1),
        own.panel,
        { x: face, y: panel / 2, z: BACK + 15 },
        { rough: 0.7 },
      );
      kit.add(block(post / 2 + 1.2, 1.5, 29.6, 0.4, 1), own.trim, {
        x: face,
        y: panel,
        z: BACK + 15,
      });
      kit.add(block(post / 2 + 1.2, 2.6, 29.6, 0.4, 1), own.dark, {
        x: face,
        y: 1.3,
        z: BACK + 15,
      });
    }
    kit.add(
      block(post + 1, tall, 1.6, 0.6, 1),
      "#e2c08a",
      { x: x - post / 2, y: tall / 2, z: BACK + 30 },
      { rough: 0.6 },
    );
  }
  if (!isPlain || signs) {
    // A pipe along the top, with its brackets.
    const y = pipeOf({ high, signs });
    kit.add(
      rod(1.5, long, 1.5, 12),
      "#c9824a",
      { x: middle, y, z: BACK + 3, rz: Math.PI / 2 },
      METAL,
    );
    for (let at = from + 30; at < to; at += 74) {
      kit.add(ring(1.9, 0.55), "#8f97bd", { x: at, y, z: BACK + 3, ry: Math.PI / 2 }, METAL);
      kit.add(rod(0.5, 3, 0.5, 8), "#8f97bd", { x: at, y, z: BACK + 1.4, rx: Math.PI / 2 }, METAL);
    }
    const name = signs?.wide[index];
    if (signs && name) {
      plate(kit, { x: x + w / 2, y, w: name, h: signs.high }, paint);
    }
  }
}

/** An enamel plate on the pipe, held by two screws; the name on it is written by the page. */
function plate(
  kit: Kit,
  { x, y, w, h }: { x: number; y: number; w: number; h: number },
  paint: (typeof PAINTS)[number],
): void {
  const z = BACK + 10;
  kit.add(block(w, h, 1.6, 1.7, 4), "#f0dcae", { x, y, z }, { rough: 0.4 });
  kit.add(block(w - 1.3, h - 1.3, 1, 1.2, 4), paint.sign, { x, y, z: z + 0.75 }, { rough: 0.35 });
  for (const way of [-1, 1]) {
    kit.add(
      ball(0.55, 12, 8),
      "#f6e6bd",
      { x: x + way * (w / 2 - 1.7), y, z: z + 1.3, scale: [1, 1, 0.6] },
      SATIN,
    );
  }
}

const PLANKS = ["#b07a3c", "#a26d33", "#bb8646", "#96632d"] as const;
function boards(kit: Kit, { wide }: FloorPlan): void {
  const deep = (FRONT - BACK) / 6;
  for (let row = 0; row < 6; row++) {
    let at = -80 - random(row) * 40;
    for (let i = 0; at < wide + 80; i++) {
      const long = 46 + random(row * 31 + i) * 34;
      const colour = PLANKS[Math.floor(random(row * 17 + i * 5) * PLANKS.length)] as string;
      // Darker towards the wall.
      const shade = `#${new Color(colour).multiplyScalar(0.62 + 0.076 * row).getHexString()}`;
      kit.add(
        block(long - 0.5, 2, deep - 0.4, 0.35, 1),
        shade,
        { x: at + long / 2, y: -1, z: BACK + deep * (row + 0.5) },
        { rough: 0.5 },
      );
      at += long;
    }
  }
  // Under the boards, so that no gap between them looks into the dark.
  kit.add(block(wide + 160, 1, FRONT - BACK, 0.2, 1), "#74452a", {
    x: wide / 2,
    y: -1.4,
    z: (FRONT + BACK) / 2,
  });
  kit.add(
    block(wide + 160, 2.2, 2, 0.5, 1),
    "#7c4a2a",
    { x: wide / 2, y: -2.2, z: FRONT - 0.4 },
    { rough: 0.6 },
  );
}

/** The board with the plans, in a frame of wood; what is written on it is written by the page. */
function planBoard(kit: Kit, { x, y, w, h }: NonNullable<FloorPlan["board"]>): void {
  const [cx, cy, z] = [x + w / 2, y + h / 2, BOARD_AT];
  kit.add(block(w + 1, h + 1, 2, 0.4, 1), "#34504c", { x: cx, y: cy, z: z - 1 }, { rough: 0.9 });
  const frame = "#c98a4b";
  for (const way of [-1, 1]) {
    const long = { x: cx, y: cy + (way * (h + 2.2)) / 2, z };
    kit.add(block(w + 4.4, 2.4, 3.4, 0.7, 2), frame, long, { rough: 0.55 });
    const tall = { x: cx + (way * (w + 2.2)) / 2, y: cy, z };
    kit.add(block(2.4, h + 1, 3.4, 0.7, 2), frame, tall, { rough: 0.55 });
    for (const up of [-1, 1]) {
      // A brass corner, held by a screw.
      const corner = { x: cx + (way * (w + 2.2)) / 2, y: cy + (up * (h + 2.2)) / 2 };
      kit.add(block(4.4, 4.4, 3.9, 0.9, 2), "#f0c04c", { ...corner, z }, METAL);
      kit.add(ball(0.6, 12, 8), "#fff0c0", { ...corner, z: z + 2, scale: [1, 1, 0.5] }, SATIN);
    }
  }
  // The ledge below it, with chalk.
  kit.add(block(w * 0.4, 1, 4.4, 0.4, 1), "#a86c36", { x: cx, y: y - 3, z: z + 1.4 });
  for (const [i, colour] of ["#fff4dc", "#ffd35c", "#ff8a7a"].entries()) {
    const at = { x: cx - 8 + i * 7, y: y - 2, z: z + 1.6, rz: Math.PI / 2 };
    kit.add(rod(0.5, 4, 0.5, 8), colour, at, SATIN);
  }
}

const HIGH = 28; // a window

/** Something on the wall between two bays, where no words are. */
function decorate(kit: Kit, plan: FloorPlan, x: number, index: number): void {
  const kinds = [windowAt, shelf, tools, poster] as const;
  const draw = kinds[(index + plan.number * 2) % kinds.length] as (typeof kinds)[number];
  draw(kit, x, plan.hang, index + plan.number, plan.isDay);
}

function windowAt(kit: Kit, x: number, y: number, index: number, isDay: boolean): void {
  const z = BACK + 0.6;
  const [w, h] = [30, HIGH];
  kit.add(
    new PlaneGeometry(w, h, 1, 6),
    isDay ? "#bfe6ff" : "#4a4f9e",
    { x, y, z: z + 0.1 },
    { ...GLOW, top: isDay ? "#4aa3e8" : "#0c1038" },
  );
  if (isDay) {
    for (const [dx, dy, r] of [
      [-6, 3, 2.6],
      [-3, 4, 3.4],
      [1, 3, 2.6],
    ] as const) {
      kit.add(
        ball(r, 12, 8),
        "#ffffff",
        { x: x + dx + (index % 2) * 5, y: y + dy, z: z + 0.2, scale: [1, 0.8, 0.05] },
        GLOW,
      );
    }
  } else {
    kit.add(
      ball(2.8, 16, 12),
      "#fff0c4",
      { x: x + 7, y: y + 7, z: z + 0.2, scale: [1, 1, 0.05] },
      GLOW,
    );
    for (let i = 0; i < 9; i++) {
      kit.add(
        ball(0.28, 6, 4),
        "#dfe6ff",
        {
          x: x - 13 + random(index * 9 + i) * 26,
          y: y - 1 + random(i * 3 + index) * 14,
          z: z + 0.2,
          scale: [1, 1, 0.1],
        },
        GLOW,
      );
    }
  }
  for (let i = 0; i < 6; i++) {
    const tall = 5 + random(index * 5 + i) * 9;
    kit.add(
      block(5.2, tall, 0.3, 0.1, 1),
      isDay ? "#5f94bd" : "#151a44",
      { x: x - 12.6 + i * 5, y: y - 14 + tall / 2, z: z + 0.35 },
      GLOW,
    );
    if (!isDay) {
      for (let j = 0; j < 3; j++) {
        kit.add(
          block(0.8, 1, 0.2, 0.08, 1),
          "#ffce6b",
          { x: x - 14 + i * 5 + random(i + j) * 2.6, y: y - 13 + j * 2.4, z: z + 0.6 },
          GLOW,
        );
      }
    }
  }
  const frame = "#f1dfbf";
  // The sill is deep enough for a bird.
  const sill = { x, y: y - h / 2, z: z + 3.4 };
  kit.add(block(w + 6, 2.4, 7.6, 0.6, 1), frame, sill, { rough: 0.6 });
  for (const [dx, dy, fw, fh] of [
    [0, h / 2, w + 3, 2],
    [-w / 2, 0, 2, h],
    [w / 2, 0, 2, h],
    [0, 0, 1.2, h],
    [0, 2, w, 1.2],
  ] as const) {
    kit.add(
      block(fw, fh, 2.6, 0.5, 1),
      frame,
      { x: x + dx, y: y + dy, z: z + 0.9 },
      { rough: 0.6 },
    );
  }
}

function shelf(kit: Kit, x: number, y: number, index: number): void {
  const z = BACK + 4;
  const books = ["#ff6b57", "#ffc044", "#4fb7f2", "#7ad07f", "#b18cff", "#fff0d8"];
  for (const level of [-9, 6]) {
    kit.add(block(30, 1.6, 7, 0.4, 1), "#c88a50", { x, y: y + level, z }, { rough: 0.6 });
    for (const dx of [-12, 12]) {
      kit.add(block(1.2, 3.4, 5, 0.3, 1), "#7a4523", { x: x + dx, y: y + level - 2, z: z - 0.6 });
    }
    let at = x - 13;
    for (let i = 0; i < 6; i++) {
      const [thick, tall] = [
        1.8 + random(i + index + level) * 1.6,
        7 + random(i * 3 + level) * 3.4,
      ];
      kit.add(
        block(thick, tall, 5, 0.3, 1),
        books[Math.floor(random(i * 7 + index + level) * books.length)] as string,
        { x: at + thick / 2, y: y + level + 0.8 + tall / 2, z, rz: i === 5 ? -0.16 : 0 },
        SATIN,
      );
      at += thick + 0.25;
    }
    if (level < 0) {
      kit.add(ball(3, 16, 12), "#ffc044", { x: x + 9, y: y + level + 3.6, z }, METAL);
    } else {
      kit.add(
        turned([
          [0, 0],
          [2, 0],
          [2.6, 4],
          [2.2, 4],
        ]),
        "#e07a4c",
        { x: x + 9, y: y + level + 0.8, z },
        SATIN,
      );
      for (const way of [-1, 0, 1]) {
        kit.add(ball(1, 8, 6), "#46bd6c", {
          x: x + 9 + way * 1.5,
          y: y + level + 7,
          z,
          rz: -way * 0.5,
          scale: [1.2, 3, 0.8],
        });
      }
    }
  }
}

function tools(kit: Kit, x: number, y: number): void {
  const z = BACK + 1;
  kit.add(block(30, 24, 1.4, 0.8), "#d9b27a", { x, y, z }, { rough: 0.8 });
  kit.add(block(27.6, 21.6, 0.6, 0.4, 1), "#a87e4b", { x, y, z: z + 0.7 });
  const hang = z + 1.7;
  kit.add(rod(0.8, 13, 0.8, 8), "#8a4f27", { x: x - 9, y: y - 1.6, z: hang });
  kit.add(block(6.4, 3.2, 2.2, 0.6, 1), "#9aa6cc", { x: x - 9, y: y + 6, z: hang }, METAL);
  kit.add(rod(0.7, 9, 0.7, 8), "#ff6b57", { x: x - 2.4, y: y + 3.4, z: hang }, SATIN);
  kit.add(rod(0.4, 8, 0.3, 8), "#c5cde8", { x: x - 2.4, y: y - 4.4, z: hang }, METAL);
  kit.add(ring(3, 0.9, 5), "#c5cde8", { x: x + 5, y: y + 6, z: hang, rz: 2.2 }, METAL);
  kit.add(block(1.9, 11, 1, 0.4, 1), "#c5cde8", { x: x + 5, y: y - 2.4, z: hang }, METAL);
  kit.add(ring(3.4, 0.8), "#ffc044", { x: x + 10.4, y: y - 5, z: hang }, SATIN);
}

function poster(kit: Kit, x: number, y: number): void {
  const z = BACK + 0.8;
  kit.add(block(26, 22, 1.2, 0.5, 1), "#f1dfbf", { x, y, z }, { rough: 0.6 });
  kit.add(block(23.4, 19.4, 0.8, 0.3, 1), "#1f5fae", { x, y, z: z + 0.4 });
  // A robot's plan, in white lines.
  const line = "#cfe6ff";
  for (const [dx, dy, w, h] of [
    [0, 7, 11, 0.5],
    [0, 0, 11, 0.5],
    [-5.5, 3.5, 0.5, 7.4],
    [5.5, 3.5, 0.5, 7.4],
    [0, 3.6, 7.6, 3],
    [0, -1.6, 0.5, 2.6],
    [0, -3, 7, 0.5],
    [0, -7.4, 7, 0.5],
    [-3.5, -5.2, 0.5, 4.6],
    [3.5, -5.2, 0.5, 4.6],
    [8.6, 4, 2.6, 0.45],
    [8.6, 2.4, 1.8, 0.45],
    [-8.6, -4, 2.6, 0.45],
  ] as const) {
    kit.add(block(w, h, 0.3, 0.1, 1), line, { x: x + dx, y: y + dy, z: z + 0.9 });
  }
}
