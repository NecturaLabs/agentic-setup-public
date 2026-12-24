// Where everything stands: how many floors, how large the robots and how large the words.
import type { Agent } from "./state.js";

export const POST = 4; // the wall between two rooms
const HEAD = 44; // from the floor to the tail of the words over a robot
const DEEP = 10.5; // the floor that is seen before it ends in the name plates
/** The widest that words under a robot are, in ems. */
export const JOB = 24;
/** How high the plate with a room's name is, in ems. */
export const SIGN = 1.9;
const TIGHT = 205; // a lower floor has room for a few words above and below each robot
/** The words on a tight floor, in pixels at the usual size: the letters, a name and its bar, the bubble with its tail, a sign. */
const SMALL = { f: 15, plate: 37, line: 18, bubble: 48, sign: 6 };

/** Where somebody who types stands: beside the desk and a little behind it, so that both hands are seen. */
export const TYPES = { far: 20.6, z: -6.4 } as const;

/** How far from the middle of its bench somebody stands who works at it. */
export const WORKS = 26.4;

/** How far it reaches to its left at its bench, and where that bench ends to its right. */
const [REACH, BENCH] = [21, WORKS + 12.6];

export interface Spot {
  x: number;
  /** Which way it looks there. */
  dir: number;
  /** How far from the middle of the floor it stands, when that is not the usual place. */
  z?: number;
}

/** One robot's part of a room. */
export interface Cell {
  x: number;
  w: number;
  row: number;
  axis: number;
  bench: number;
  desk: number | null;
  pile: number | null;
  plant: number | null;
  spots: { home: Spot; desk: Spot; bench: Spot };
}

export interface Room {
  project: string;
  x: number;
  w: number;
  y: number;
  row: number;
}

export interface Row {
  y0: number;
  y1: number;
  floor: number;
}

export interface View {
  /** Pixels of the page for each unit of the scene. */
  u: number;
  /** The size of the words in the rooms, in pixels. */
  f: number;
  isTight: boolean;
  /** Lines for the job, and for what it says. */
  lines: number;
  said: number;
  /** Lines for its name. */
  called: number;
  /** Pixels that a question may take above a robot. */
  tall: number;
  deep: number;
  head: number;
  /** How high the bubbles reach over the floor. */
  talk: number;
  wide: number;
  high: number;
  hasManyProjects: boolean;
  rows: Row[];
  rooms: Room[];
  cells: Map<string, Cell>;
}

/** Deals the robots out over `count` floors: evenly, and between projects where that costs little. */
function deal(agents: readonly Agent[], count: number): Agent[][] {
  const ideal = agents.length / count;
  const rows: Agent[][] = [];
  let from = 0;
  for (let row = 0; row < count; row++) {
    const rest = count - row - 1;
    const left = agents.length - from;
    const most = rest > 0 ? left - rest : 0; // the last floor takes all that are left
    let best = { size: left, cost: Number.POSITIVE_INFINITY };
    for (let size = 1; size <= most; size++) {
      const splits = agents[from + size - 1]?.project === agents[from + size]?.project;
      const later = (left - size) / rest;
      const cost = (size - ideal) ** 2 + (later - ideal) ** 2 * rest + (splits ? 0.9 : 0);
      if (cost < best.cost) {
        best = { size, cost };
      }
    }
    rows.push(agents.slice(from, from + best.size));
    from += best.size;
  }
  return rows;
}

interface Choice {
  score: number;
  rows: Agent[][];
  u: number;
  f: number;
  isTight: boolean;
  lines: number;
  said: number;
  called: number;
  plate: number;
}

const projectsOf = (agents: readonly Agent[]): number =>
  new Set(agents.map((agent) => agent.project)).size;

/** How much better other floors must be than those that are there, or the rooms would change with everybody who comes and goes. */
const WORTH = 1.15;

/**
 * `zoom` makes the words larger or smaller, at the cost of the picture; `longest` is the widest job, in ems; `floors` is
 * how many there are now.
 */
export function plan(
  agents: readonly Agent[],
  width: number,
  height: number,
  zoom: number,
  longest: number,
  floors = 0,
): View {
  const hasManyProjects = projectsOf(agents) > 1;
  const most = Math.min(7, Math.max(1, agents.length));
  let best: Choice | null = null;
  // Large words that have no room here become the usual ones.
  for (const size of zoom > 1 ? [zoom, 1] : [zoom]) {
    for (let count = 1; count <= most; count++) {
      const rows = agents.length > 0 ? deal(agents, count) : [[]];
      const choice = fitRows(rows, { width, height, zoom: size, longest, hasManyProjects });
      if (choice) {
        choice.score *= count === floors ? WORTH : 1;
        best = !best || choice.score > best.score * 1.02 ? choice : best;
      }
    }
    if (best) {
      break;
    }
  }
  if (!best) {
    // More than there is room for: narrow places on as many floors as stay apart.
    const count = Math.min(most, Math.max(1, Math.floor(height / 165)));
    best = {
      score: 0,
      rows: agents.length > 0 ? deal(agents, count) : [[]],
      u: 1,
      f: SMALL.f,
      isTight: true,
      lines: 1,
      said: 1,
      called: 1,
      plate: DEEP + SMALL.plate,
    };
  }
  return place(best, width, height, hasManyProjects);
}

interface Page {
  width: number;
  height: number;
  zoom: number;
  longest: number;
  hasManyProjects: boolean;
}

/** The best picture and words for these floors. */
function fitRows(
  rows: Agent[][],
  { width, height, zoom, longest, hasManyProjects }: Page,
): Choice | null {
  const count = rows.length;
  const rowHigh = height / count;
  const isTight = rowHigh < TIGHT;
  const widest = Math.max(1, ...rows.map((row) => row.length));
  const rooms = Math.max(1, ...rows.map(projectsOf));
  // A few robots on uneven floors leave one alone with bare walls.
  const isEven = rows.every((row) => row.length === widest) || rows.flat().length > 4;
  const size = width / 1.78 < height ? width / 1.78 : height; // how large the page is to its reader
  let best: Choice | null = null;
  const largest = size / 128;
  for (let u = Math.max(1, largest); u >= 1; u -= 0.1) {
    const cell = (width / u - (rooms - 1) * POST) / widest;
    if (cell * u < (isTight ? 118 : 140) * Math.max(1, zoom) || cell < REACH + BENCH) {
      continue;
    }
    const plate = (f: number, lines: number) => DEEP * u + f * (5.3 + 1.28 * lines);
    const above = (f: number, said: number) =>
      (HEAD + 3) * u + f * (2.6 + 1.24 * said + (hasManyProjects ? SIGN + 0.5 : 0));
    const spare = (f: number, lines: number, said: number) =>
      rowHigh -
      (isTight
        ? (DEEP + HEAD) * u +
          zoom * (SMALL.plate + SMALL.bubble + (hasManyProjects ? SMALL.f * SIGN + SMALL.sign : 0))
        : plate(f, lines) + above(f, said));
    // Room for the whole job first, then larger words.
    for (const lines of isTight ? [1] : [2, 1, 0]) {
      let f =
        zoom *
        (isTight ? SMALL.f : Math.max(16, Math.min(29, size / 46, (cell * u) / 17, rowHigh / 15)));
      while (spare(f, lines, 2) < 0 && f > Math.max(16, size / 72) * zoom) {
        f -= 0.5;
      }
      if (spare(f, lines, 2) < 0) {
        continue;
      }
      // A job is cut short when its lines cannot hold it.
      const isCut =
        longest > lines * Math.min(JOB, ((cell - 22) * u) / f - 1) * (lines > 1 ? 0.9 : 1);
      const picture = Math.min(1, u / (size / 205)) * Math.min(1, cell / 114) ** 0.5;
      const words = Math.min(1, f / ((size / 60) * zoom)) ** 3;
      const full = 1 - Math.max(0, spare(f, lines, 3)) / rowHigh; // little bare wall
      const score =
        picture *
        words *
        full ** 0.7 *
        Math.min(1, (cell * u) / 260) *
        (isEven ? 1 : 0.7) *
        (isTight ? (spare(f, lines, 2) >= SMALL.line * zoom ? 0.5 : 0.35) : isCut ? 0.6 : 1);
      if (!best || score > best.score * 1.02) {
        // On a tight floor a name in full goes before another line in the bubble.
        const left = spare(f, lines, 2) / zoom;
        const called = isTight && left >= SMALL.line ? 2 : 1;
        const said = isTight ? (left >= SMALL.line + 19 ? 2 : 1) : spare(f, lines, 3) >= 0 ? 3 : 2;
        best = {
          score,
          rows,
          u,
          f,
          isTight,
          lines,
          said,
          called,
          plate: isTight
            ? DEEP * u + zoom * (SMALL.plate + (called - 1) * SMALL.line)
            : plate(f, lines),
        };
      }
    }
  }
  return best;
}

function place(
  { rows, u, f, isTight, lines, said, called, plate }: Choice,
  width: number,
  height: number,
  hasManyProjects: boolean,
): View {
  const wide = width / u;
  const high = height / u;
  const head = HEAD + ((isTight ? 0.35 : 0.5) * f) / u; // the tail hangs down between the bubble and the robot
  const view: View = {
    u,
    f,
    isTight,
    lines,
    said,
    called,
    tall: height / rows.length - plate - head * u - 0.2 * f,
    deep: DEEP,
    head,
    talk: head + ((2.7 + 1.24 * Math.min(2, said)) * f) / u,
    wide,
    high,
    hasManyProjects,
    rows: [],
    rooms: [],
    cells: new Map(),
  };
  for (const [r, row] of rows.entries()) {
    const y0 = (high * r) / rows.length;
    const y1 = (high * (r + 1)) / rows.length;
    const groups: { project: string; agents: Agent[] }[] = [];
    for (const agent of row) {
      const last = groups.at(-1);
      if (last?.project === agent.project) {
        last.agents.push(agent);
      } else {
        groups.push({ project: agent.project, agents: [agent] });
      }
    }
    const cell = (wide - POST * (groups.length - 1)) / Math.max(1, row.length);
    let x = 0;
    for (const { project, agents } of groups) {
      const w = cell * agents.length;
      view.rooms.push({ project, x, w, y: y0, row: r });
      for (const [i, agent] of agents.entries()) {
        view.cells.set(agent.id, bay(x + cell * i, cell, r));
      }
      x += w + POST;
    }
    if (groups.length === 0) {
      view.rooms.push({ project: "", x: 0, w: wide, y: y0, row: r });
    }
    view.rows.push({ y0, y1, floor: y1 - plate / u });
  }
  return view;
}

/** Its crates, its desk, itself in the middle, and its workbench. */
function bay(x: number, w: number, row: number): Cell {
  const room = Math.max(0, Math.min(8, (w - 126) / 2));
  if (w >= 116) {
    const axis = x + w / 2 + 11;
    const pile = axis - 64 - room;
    const spare = pile - x;
    return {
      x,
      w,
      row,
      axis,
      bench: axis + 27 + room,
      desk: axis - 27 - room,
      pile,
      plant: spare > 20 ? x + spare / 2 : null,
      spots: {
        home: { x: axis, dir: 1 },
        desk: { x: axis - 27 - room + TYPES.far, dir: -1, z: TYPES.z },
        bench: { x: axis + 27 + room - WORKS, dir: 1 },
      },
    };
  }
  const hasPile = w >= 92;
  // In a narrow place it stands as far from the wall as its hands reach, and its bench ends before the next one.
  const axis = x + (hasPile ? w / 2 : Math.max(w / 2 - 13.7, Math.min(REACH, w - BENCH)));
  const here = { x: axis, dir: 1 };
  return {
    x,
    w,
    row,
    axis,
    bench: axis + WORKS,
    desk: null,
    pile: hasPile ? axis - 42 : null,
    plant: null,
    spots: { home: here, desk: { x: axis + WORKS - TYPES.far, dir: 1, z: TYPES.z }, bench: here },
  };
}

/** Where the clanker at the board stands, and how much room it takes beside the board. */
export const PRESENTER = { x: 15.5, z: 4, wide: 38 } as const;
