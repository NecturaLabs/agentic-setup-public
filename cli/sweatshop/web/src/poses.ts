// What a robot does in each pose: where its hands, feet, head and eyes want to be at a moment.
const { abs, cos, floor, max, min, PI, sin } = Math;
const clamp = (value: number, low = 0, high = 1): number => min(high, max(low, value));
/** From 0 to 1 while `value` goes from `from` to `to`, soft at both ends. */
const ease = (value: number, from = 0, to = 1): number => {
  const x = clamp((value - from) / (to - from));
  return x * x * (3 - 2 * x);
};
/** Up and down again once, between `from` and `to`. */
const bump = (value: number, from: number, to: number): number =>
  value <= from || value >= to ? 0 : sin(((value - from) / (to - from)) * PI);
/** Now and then something else than the same loop: for `long` seconds of each `every`, from 0 to 1; else -1. */
const flourish = (t: number, every: number, long: number): number => {
  const at = t % every;
  return at < long ? at / long : -1;
};

type Point = [number, number, number];

export type Pose =
  | "write"
  | "build"
  | "test"
  | "ship"
  | "read"
  | "search"
  | "think"
  | "wait"
  | "ask"
  | "rest"
  | "done"
  | "quiet"
  | "lost"
  | "party"
  | "oops"
  | "wave"
  | "give"
  | "present";

export interface Aim {
  turn: number;
  spin: number;
  sink: number;
  lean: number;
  sway: number;
  twist: number;
  squash: number;
  hop: number;
  nod: number;
  look: number;
  tilt: number;
  /** Hands, from the hips. */
  left: Point;
  right: Point;
  /** What each hand does: how far it closes, how far it bends up at the wrist, and how far the palm turns down or to the front. */
  leftHand: Point;
  rightHand: Point;
  leftRoll: number;
  rightRoll: number;
  /** How far what it holds leans outwards. */
  leftOut: number;
  rightOut: number;
  /** Feet, from the ground under it. */
  leftFoot: Point;
  rightFoot: Point;
  toes: number;
  tap: number;
  eyes: {
    w: number;
    h: number;
    x: number;
    y: number;
    joy: number;
    brow: number;
    lid: number;
    light: number;
    noise: number;
    tint: "calm" | "ask" | "bad" | "glad" | "off";
  };
  hold: { left?: string; right?: string; both?: string };
  /** How tightly it follows, from 0 to 1. */
  quick: number;
}

/** Where everything is when it just stands. */
export const stance = (): Aim => ({
  turn: 0,
  spin: 0,
  sink: 0,
  lean: 0,
  sway: 0,
  twist: 0,
  squash: 0,
  hop: 0,
  nod: 0,
  look: 0,
  tilt: 0,
  left: [9.6, 0.8, 1.4],
  right: [-9.6, 0.8, 1.4],
  leftHand: [0.3, 0, 0.15],
  rightHand: [0.3, 0, 0.15],
  leftRoll: 0,
  rightRoll: 0,
  leftOut: 0,
  rightOut: 0,
  leftFoot: [3.9, 0, 0],
  rightFoot: [-3.9, 0, 0],
  toes: 0,
  tap: 0,
  eyes: { w: 1.7, h: 2.6, x: 0, y: 0, joy: 0, brow: 0, lid: 9, light: 1, noise: 0, tint: "calm" },
  hold: {},
  quick: 0,
});

/** A blow that landed: its kind, and which one it was. */
export interface Beat {
  kind: "strike";
  count: number;
}

interface Where {
  dir: number;
  desk: number;
  load: string;
  /** Seconds since it began. */
  since?: number;
  /** How high up it points, from 0 to 1. */
  high?: number;
}

type Doing = (aim: Aim, t: number, where: Where) => Beat | undefined;

/** Closed around a handle, and flat with the palm to us. */
const HOLDS: Point = [0.86, 0, 0];
const OPEN: Point = [0.03, 0, 1];

const doings: Record<Pose, Doing> = {
  /** Types in bursts, looks up at what it wrote. */
  write(aim, t, { desk, since = 9 }) {
    const isBurst = sin(t * 0.9) + sin(t * 2.3) > -0.55;
    const tap = t * 17;
    const pause = flourish(t, 9.5, 1.6);
    aim.turn = desk;
    aim.lean = isBurst ? 0.17 : 0.15;
    // Both hands apart, each over its half of the keys; one goes down while the other one rises.
    // They come over the table from above, and never from under its edge.
    const far = 7 + 5 * ease(since, 0.28, 0.62);
    const press = (way: number) => (isBurst ? max(0, sin(tap) * way) : 0.35);
    aim.left = [4.2, 7.8 + press(1) * 0.9, far];
    aim.right = [-4.2, 7.8 + press(-1) * 0.9, far];
    aim.leftHand = [0.3 - press(1) * 0.16, 0, 1];
    aim.rightHand = [0.3 - press(-1) * 0.16, 0, 1];
    aim.nod = isBurst ? 0.08 + sin(tap) * 0.018 : -0.04;
    aim.look = desk * (isBurst ? -0.3 + sin(t * 1.7) * 0.1 : -0.1);
    Object.assign(aim.eyes, { x: sin(t * 3.1) * 0.9, y: -0.3, h: 2.3 });
    if (pause >= 0) {
      const way = bump(pause, 0, 1);
      Object.assign(aim, { nod: -0.14, look: desk * -0.5 * way, tilt: 0.16 * way });
    }
  },

  /** Swings a hammer: gathers itself, strikes, gives with the blow. */
  build(aim, t) {
    const long = 1.05;
    const at = (t % long) / long;
    const wipe = flourish(t, long * 7, long);
    aim.turn = 1.42;
    aim.look = -0.55;
    aim.left = [7.6, 5.2, 12.4]; // on the table, beside the anvil
    aim.hold.right = "hammer";
    aim.leftHand = [0.2, 0, 1];
    aim.rightHand = HOLDS;
    if (wipe >= 0) {
      aim.right = [-12.4, 9, -1];
      aim.rightRoll = -0.8;
      aim.rightOut = 0.5;
      aim.tilt = 0.12 + sin(t * 10) * 0.05;
      aim.eyes.joy = 0.9;
      return;
    }
    // The arm swings in front of it, beside its face, where all of it can be seen: up in one arc and down in the
    // same one, so that the hammer falls flat on the iron and never slides.
    const up = ease(at, 0.04, 0.42) * (1 - ease(at, 0.52, 0.69) ** 1.4);
    const hit = bump(at, 0.67, 0.9);
    aim.right = [-0.8 - up * 9.4, 14.8 + hit * 7.8 + up * 6.2, 6.8 + bump(up, 0, 1) * 3 + up * 5.4];
    aim.rightRoll = 1.5 - up * 1.75;
    aim.rightOut = up * 0.5;
    aim.lean = 0.06 + hit * 0.02 - up * 0.12;
    aim.squash = hit * 0.12 - up * 0.05;
    aim.sink = hit * 0.2;
    aim.nod = 0.06;
    Object.assign(aim.eyes, { h: 2.2 - hit * 1.2, brow: 0.35, lid: 1.9 });
    aim.quick = at > 0.42 && at < 0.8 ? 1 : 0.3;
    return at > 0.7 ? { kind: "strike", count: floor(t / long) } : undefined;
  },

  /** Mixes, pours a little into the flask, bends down to see what it does. */
  test(aim, t) {
    const at = t % 7.4;
    const pour = bump(at, 3.2, 5);
    const peer = ease(at, 5, 5.7) * (1 - ease(at, 6.8, 7.3));
    const shake = at < 2.7 ? sin(t * 19) : 0;
    aim.turn = 1.25;
    aim.lean = 0.05 + peer * 0.05;
    // Its far hand swirls the tube and then tips it, with its mouth over that of the flask; then it takes the tube
    // away and looks, from a little distance.
    aim.hold.left = "tube";
    aim.leftHand = [0.72, 0, 0];
    aim.left = [
      5.6 + shake * 0.6 + pour,
      7.6 + pour * 7.6 + abs(shake) * 0.4,
      9.8 - pour * 0.5 - peer * 1.4,
    ];
    aim.leftRoll = 0.12 + pour * 1.62 + shake * 0.1;
    aim.leftOut = 0;
    aim.right = [-9.2, 3.6, 0.8];
    aim.rightHand = [0.5, 0, 0];
    aim.nod = 0.04 + peer * 0.12 - pour * 0.08;
    aim.look = -0.34;
    aim.tilt = peer * 0.1;
    aim.sink = peer * 0.7;
    Object.assign(aim.eyes, { w: 1.7 + peer * 0.5, h: 2.6 + peer * 0.7, y: -0.4 });
  },

  /** Holds out the crate that goes to its person: draws it in, then lifts it towards us. */
  ship(aim, t) {
    const at = (t % 2.6) / 2.6;
    const out = ease(at, 0.18, 0.4) * (1 - ease(at, 0.78, 1));
    aim.turn = 0.3 - out * 0.1;
    aim.hold.both = "crate";
    aim.leftHand = [0, 0, 0];
    aim.rightHand = [0, 0, 0];
    aim.left = [7.2, 5 + out * 1.6, 9.4 + out * 1.6];
    aim.right = [-7.2, 5 + out * 1.6, 9.4 + out * 1.6];
    aim.lean = -0.06 - out * 0.05;
    aim.squash = bump(at, 0.02, 0.24) * 0.08 - out * 0.03;
    aim.nod = -0.04;
    aim.tilt = out * 0.1 * sin(t * 5);
    aim.eyes.joy = out > 0.5 ? 1 : 0;
  },

  /** Reads a book, line by line, and turns the page. */
  read(aim, t) {
    const line = (t * 0.55) % 1;
    const flip = flourish(t, 5.4, 0.7);
    aim.turn = 0.2 + sin(t * 0.4) * 0.12;
    aim.lean = 0.05;
    aim.hold.both = "book";
    // It holds the book by its outer edges, so that nothing of the cover is hidden and no page is in the way.
    aim.leftHand = [0.3, 0, 0];
    aim.rightHand = [0.3, 0, 0];
    aim.left = [8.8, 4.8, 9.4];
    aim.right = [-8.8, 4.8, 9.4];
    aim.nod = 0.18;
    aim.look = (line - 0.5) * 0.24;
    Object.assign(aim.eyes, { x: (line - 0.5) * 2.8, y: -0.9, h: 2 });
    if (flip >= 0) {
      // A new page: it lifts the book a little, and its eyes begin at the top again.
      const way = bump(flip, 0, 1);
      aim.left[1] += way * 0.9;
      aim.right[1] += way * 0.9;
      aim.nod = 0.18 - way * 0.1;
      aim.eyes.y = -0.9 + way * 1.1;
    }
  },

  /** Looks for something, with a magnifying glass. */
  search(aim, t) {
    const way = sin(t * 0.75);
    const near = sin(t * 1.5);
    aim.turn = way * 0.55;
    aim.lean = 0.16 + near * 0.06;
    aim.sway = -way * 0.06;
    aim.hold.right = "glass";
    aim.rightHand = HOLDS;
    // The lens is before one of its eyes, and goes where it looks.
    aim.right = [-4.2 + way * 0.6, 10.6 + near * 0.3, 13];
    aim.rightOut = 0.06;
    aim.look = way * 0.3;
    aim.tilt = way * 0.1;
    Object.assign(aim.eyes, { x: way * 1.8, w: 1.9, h: 2.9 });
  },

  /** Hand on its chin, eyes up; taps a foot. */
  think(aim, t) {
    const aside = flourish(t + 3, 8, 2.6);
    aim.turn = 0.25 + sin(t * 0.5) * 0.18;
    // One hand at its chin, the other one hangs.
    aim.right = [-3.6, 10.8, 10.6];
    aim.rightHand = [0.35, 0.85, 0];
    aim.rightFoot = [-4, 0, 1.4];
    aim.tap = max(0, sin(t * 6)) * (t % 6 < 2.5 ? 1.4 : 0);
    aim.nod = -0.1 + sin(t * 1.1) * 0.03;
    aim.tilt = 0.15 + sin(t * 0.7) * 0.06;
    aim.sway = sin(t * 0.7) * 0.03;
    Object.assign(aim.eyes, { x: 1.3 * sin(t * 0.8), y: 1.2, h: 2.2 });
    if (aside >= 0) {
      aim.look = sin(aside * PI) * 0.45;
    }
  },

  /** A mug in its hand; sips, looks around, shifts its weight. */
  wait(aim, t) {
    const sip = bump(t % 7, 4, 6.4);
    const shift = sin(t * 0.6);
    aim.turn = 0.1 + shift * 0.2;
    aim.sway = shift * 0.05;
    aim.hold.right = "mug";
    aim.rightHand = HOLDS;
    // Up to the lower edge of its visor, where a mouth would be, and tipped towards it.
    aim.right = [-6 + sip * 1.4, 5.6 + sip * 11, 9.2 + sip * 6];
    aim.rightRoll = -sip * 0.6;
    aim.nod = -sip * 0.2;
    aim.look = sip > 0.1 ? 0 : sin(t * 0.45) * 0.5;
    Object.assign(aim.eyes, { h: 2.3 - sip * 1.6, x: sin(t * 0.45) * 1.2 });
  },

  /** Waves at its person and hops, so that nobody overlooks it. */
  ask(aim, t) {
    const at = t % 2.4;
    const hop = bump(at, 0.2, 0.62) + 0.6 * bump(at, 0.72, 1.06);
    const gather = bump(at, 0, 0.22) + 0.7 * bump(at, 1.04, 1.3);
    aim.hop = hop * 5;
    aim.squash = gather * 0.13 - hop * 0.06;
    aim.right = [-14.8 + sin(t * 11) * 2, 15.4, 3];
    aim.rightHand = OPEN;
    aim.tilt = sin(t * 2.6) * 0.09;
    aim.nod = -0.06;
    aim.quick = 0.35;
    Object.assign(aim.eyes, { w: 2, h: 3, tint: "ask" });
  },

  /** Sits on the floor and sleeps. */
  rest(aim, t) {
    const breath = sin(t * 1.5);
    sit(aim);
    aim.squash = breath * 0.02;
    aim.nod = 0.3 + breath * 0.03;
    aim.tilt = 0.12;
    aim.left = [10.4, -1.2, 1.6];
    aim.right = [-10.4, -1.2, 1.6];
    aim.leftHand = [0.2, 0, 1];
    aim.rightHand = [0.2, 0, 1];
    Object.assign(aim.eyes, { h: 0.34, w: 2, y: -0.7, light: 0.42, tint: "off" });
  },

  /** All done: sits, content, swings its feet. */
  done(aim, t) {
    sit(aim);
    aim.lean = -0.16;
    aim.nod = -0.02 + sin(t * 1.1) * 0.03;
    aim.look = sin(t * 0.5) * 0.35;
    aim.tilt = sin(t * 0.9) * 0.08;
    aim.left = [10.2, -1.4, -2.6];
    aim.right = [-10.2, -1.4, -2.6];
    aim.leftHand = [0.12, 0, 1];
    aim.rightHand = [0.12, 0, 1];
    aim.leftFoot = [4.6, 0.4 + max(0, sin(t * 3)) * 1.2, 9];
    aim.rightFoot = [-4.6, 0.4 + max(0, -sin(t * 3)) * 1.2, 9];
    Object.assign(aim.eyes, { joy: 1, light: 0.85 });
  },

  /** Nothing heard for a while: dozes where it stands. */
  quiet(aim, t) {
    aim.nod = 0.26 + sin(t * 1.2) * 0.03;
    aim.lean = 0.05;
    aim.sink = 0.6;
    aim.turn = 0.14;
    aim.left = [9.2, -0.6, 2.2];
    aim.right = [-9.2, -0.6, 2.2];
    Object.assign(aim.eyes, { h: 0.5, y: -0.8, light: 0.5, tint: "off" });
  },

  /** No word from its machine: switched off, only noise on its visor. */
  lost(aim) {
    aim.nod = 0.36;
    aim.lean = 0.12;
    aim.sink = 1;
    aim.left = [8.6, -1.4, 3.4];
    aim.right = [-8.6, -1.4, 3.4];
    aim.tilt = 0.16;
    Object.assign(aim.eyes, { h: 0.7, light: 0.5, noise: 1, tint: "bad" });
  },

  /** A step is done: leaps, turns once in the air, lands with both arms up. */
  party(aim, t) {
    const at = t % 1.5;
    const air = bump(at, 0.18, 0.72);
    const gather = bump(at, 0, 0.2);
    const land = bump(at, 0.7, 0.98);
    const wave = at > 0.95 ? sin(t * 14) * 1.4 : 0;
    aim.hop = air * 12;
    aim.squash = gather * 0.2 + land * 0.18 - air * 0.1;
    aim.sink = (gather + land) * 1.6;
    aim.spin = ease(at, 0.2, 0.7) * PI * 2;
    aim.left = [14.6 + wave, 15.8, 3];
    aim.right = [-14.6 - wave, 15.8, 3];
    aim.leftHand = OPEN;
    aim.rightHand = OPEN;
    aim.leftFoot = [4.4, air * 10.5, 0];
    aim.rightFoot = [-4.4, air * 10.5, 0];
    aim.nod = -0.14;
    aim.quick = 0.8;
    Object.assign(aim.eyes, { joy: 1, tint: "glad" });
  },

  /** Something it ran went wrong: hands to its head. */
  oops(aim, t) {
    aim.left = [11.2, 12.4, 6.6];
    aim.right = [-11.2, 12.4, 6.6];
    aim.leftHand = [0.35, 0.7, 0];
    aim.rightHand = [0.35, 0.7, 0];
    aim.nod = 0.1;
    aim.look = sin(t * 13) * 0.16;
    aim.squash = 0.05;
    aim.quick = 0.5;
    Object.assign(aim.eyes, { h: 2.4, brow: -0.7, lid: 1.4, tint: "bad" });
  },

  /** Greets somebody. */
  wave(aim, t, { dir }) {
    aim.turn = dir * 0.5;
    aim.right = [-15 + sin(t * 12) * 1.8, 14.2, 2];
    aim.rightHand = OPEN;
    aim.tilt = 0.12;
    aim.nod = -0.05;
    aim.quick = 0.3;
    aim.eyes.joy = 1;
  },

  /** Explains the board beside it: points at a line, looks there, and then at us. */
  present(aim, t, { high = 0.5 }) {
    const tap = bump(t % 3.4, 0.2, 0.7);
    const toUs = ease(t % 6.8, 2.6, 3.2) * (1 - ease(t % 6.8, 5.8, 6.4));
    aim.turn = 0.62 - toUs * 0.3;
    aim.hold.left = "pointer";
    aim.leftHand = HOLDS;
    aim.left = [10.6 + tap * 0.7, 6.4 + high * 11.4, 5.4];
    aim.leftOut = 1.5 - high * 0.95;
    aim.look = 0.5 - toUs * 0.72;
    aim.nod = 0.1 - high * 0.36 * (1 - toUs) - toUs * 0.06;
    aim.tilt = toUs * (0.05 + sin(t * 1.3) * 0.04);
    aim.sway = sin(t * 0.8) * 0.02;
    aim.right = [-9.4, 1.4 + toUs * 3, 1.6 + toUs * 5];
    aim.rightHand = [0.16, 0, 0.3 + toUs * 0.3];
    aim.eyes.x = 0.9 * (1 - toUs);
    aim.eyes.joy = toUs > 0.6 && t % 13.6 > 6.8 ? 1 : 0;
  },

  /** Hands something over, takes it, or sets it down. */
  give(aim, _t, { dir, load }) {
    aim.turn = dir * 1.2;
    aim.eyes.joy = 1;
    if (load === "crate") {
      carry(aim, load, dir);
      aim.lean = 0.16;
      return;
    }
    // The hand on our side, so that everybody sees it.
    const [near, hand] =
      dir > 0 ? (["right", "rightHand"] as const) : (["left", "leftHand"] as const);
    aim[near] = [dir * -4, 9.6, 11.4];
    aim[hand] = [0.12, 0, -0.7];
    aim.lean = 0.12;
    if (load === "note") {
      aim.hold[near] = "note";
      aim[hand] = [0.75, 0, 0];
    }
  },
};

function sit(aim: Aim): void {
  aim.turn = 0.3;
  aim.sink = 4.5;
  aim.lean = -0.1;
  aim.leftFoot = [4.6, 0, 9];
  aim.rightFoot = [-4.6, 0, 9];
  aim.toes = 0.9;
}

const LOCAL = new Set<Pose>(["party", "oops", "wave"]);

/** Sets `aim` to what `pose` wants at the moment `t`; `since` counts from when it began. */
export function act(
  aim: Aim,
  pose: Pose,
  t: number,
  since: number,
  where: Where,
): Beat | undefined {
  return doings[pose](aim, LOCAL.has(pose) ? since : t, { ...where, since }) ?? undefined;
}

/** Its arms around a crate, or a note in the hand on our side. */
function carry(aim: Aim, load: string, dir: number): void {
  if (load === "crate") {
    aim.left = [7.2, 5.4, 9.4];
    aim.right = [-7.2, 5.4, 9.4];
    aim.hold.both = "crate";
    aim.leftHand = [0, 0, 0];
    aim.rightHand = [0, 0, 0];
  } else if (load === "note") {
    const [near, hand] =
      dir > 0 ? (["right", "rightHand"] as const) : (["left", "leftHand"] as const);
    aim[near] = [dir * -4, 10.4, 9.4];
    aim.hold[near] = "note";
    aim[hand] = [0.75, 0, 0];
  }
}

/** Walking: `steps` counts strides; the body rises, falls, rolls and swings with the feet. */
export function stride(
  aim: Aim,
  steps: number,
  dir: number,
  load: string,
  slope: number,
  leap: number,
): void {
  const at = steps * PI;
  const foot = (phase: number): [number, number] => [-cos(phase) * 5.4, max(0, sin(phase)) * 3.4];
  const [leftFar, leftUp] = foot(at);
  const [rightFar, rightUp] = foot(at + PI);
  // It looks where it goes: to us on its way to the front, away on its way back.
  aim.turn = dir * (1.22 - slope * 0.8);
  aim.lean = 0.14;
  aim.sway = sin(at) * 0.05;
  aim.twist = cos(at) * 0.16;
  aim.hop = abs(sin(at)) * 1.3 + leap * 18;
  aim.squash = cos(at * 2) * 0.035;
  aim.nod = -0.02 + cos(at * 2) * 0.03;
  aim.look = dir * -0.38;
  aim.tilt = -sin(at) * 0.05;
  aim.quick = 0.8;
  aim.leftFoot = [3.5, leftUp + leap * 17, leftFar];
  aim.rightFoot = [-3.5, rightUp + leap * 17, rightFar];
  aim.left = [9.2, 1.2 + abs(cos(at)) * 1.2, 1 + cos(at) * 4.6];
  aim.right = [-9.2, 1.2 + abs(cos(at)) * 1.2, 1 - cos(at) * 4.6];
  aim.eyes.x = 0.6;
  carry(aim, load, dir);
  if (load === "crate") {
    aim.lean = -0.09;
  }
}
