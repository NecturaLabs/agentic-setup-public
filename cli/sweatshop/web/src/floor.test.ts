// Rehearses whole floors: the crew walks, works, cheers, meets and leaves, and the pets stroll about. Nobody may go
// through a table, a wall, a crate, somebody else or a pet.
import { expect, test } from "bun:test";
import { type Matrix4, Vector3 } from "three/webgpu";
import {
  BOOTS,
  CHEST,
  depth,
  HEADS,
  names,
  points,
  pointsOf,
  type SkinPoint,
  type Solid,
  stretch,
  table,
} from "./audit.js";
import { type PetName, petShapes } from "./pets.js";
import { BONE } from "./robot.js";
import type { Agent, Kind, State } from "./state.js";

// The little of a page that the modules touch when they load.
Object.assign(globalThis, {
  localStorage: { getItem: () => null },
  document: { createElement: () => ({}), querySelector: () => null },
});
const { Theatre } = await import("./theatre.js");
const { Actor, placeOf } = await import("./actor.js");
const { plan, POST } = await import("./plan.js");
type Floor = Parameters<InstanceType<typeof Theatre>["play"]>[0][number];

const FRAME = 1 / 60;
const petPoints = Object.fromEntries(
  Object.entries(petShapes()).map(([name, shape]) => [name, pointsOf(shape)]),
) as Record<PetName, Map<number, SkinPoint[]>>;
const petFlocks = () => ({ cat: flock(1), dog: flock(1), parrot: flock(1) });

/** Keeps where every bone of every figure is. */
function flock(size: number) {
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

function agent(i: number, projects: number): Agent {
  return {
    id: `robot-${i}`,
    harness: "claude",
    parent: i % 3 ? `robot-${i - (i % 3)}` : null,
    project: `project-${Math.floor((i * projects) / 9)}`,
    name: "",
    job: "",
    model: ["claude-opus-5-6", "gpt-5.1-codex", "gemini-4-flash"][i % 3] ?? "",
    effort: "",
    kind: "think",
    text: "",
    since: 0,
    started: 0,
    quest: { done: 0, of: 8, now: "", did: [], next: [] },
    pace: null,
    saved: 0,
    sent: 0,
    shelf: 0,
    failed: 0,
    subject: "",
    failing: "",
    machine: "",
  };
}

/** The same run every time, the pets' whims included. */
function sameEveryTime(start: number): () => number {
  let seed = start;
  Math.random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  return Math.random;
}

const KINDS: Kind[] = ["write", "build", "test", "read", "ship", "think", "wait", "ask", "rest"];

function rehearse(
  crew: number,
  projects: number,
  width: number,
  height: number,
  seconds: number,
): string[] {
  const found = new Map<string, { worst: number; at: number; frames: number }>();
  const random = sameEveryTime(crew * 7 + projects + Number(process.env["SEED"] ?? 0));
  let agents = Array.from({ length: crew }, (_, i) => agent(i, projects));
  const view = plan(agents, width, height, 1, 20);
  const theatre = new Theatre({ time: 0 } as State);
  const sills = view.rows.map(() => [new Vector3(view.wide * 0.37, 40, -19)]);
  Object.assign(theatre, { view, wide: view.wide, sills });
  const floors = view.rows.map(() => ({
    crew: flock(40),
    bays: flock(40),
    pets: petFlocks(),
    sprites: new Proxy({}, { get: () => () => undefined }),
  }));
  for (const [i, one] of agents.entries()) {
    theatre.actors.set(one.id, new Actor(one, one.kind, view.cells.get(one.id) as never, i, 0));
  }
  const note = (what: string, worst: number) => {
    const known = found.get(what);
    if (known) {
      known.frames += 1;
      if (worst > known.worst) {
        Object.assign(known, { worst, at: theatre.clock });
      }
    } else {
      found.set(what, { worst, at: theatre.clock, frames: 1 });
    }
  };
  let next = 0.5;
  for (let frame = 0; frame < seconds / FRAME; frame++) {
    if (theatre.clock > next) {
      next += 0.7 + random();
      const i = Math.floor(random() * crew);
      const old = agents[i] as Agent;
      const quest =
        old.quest && old.quest.done < 8 && random() < 0.4
          ? { ...old.quest, done: old.quest.done + 1 }
          : old.quest;
      const told: Agent = {
        ...old,
        quest,
        kind:
          old.parent && random() < 0.25
            ? "done"
            : (KINDS[Math.floor(random() * KINDS.length)] as Kind),
      };
      agents = agents.with(i, told);
      theatre.actors.get(told.id)?.hear(told, told.kind, theatre);
    }
    theatre.play(floors as unknown as Floor[], FRAME, false);
    for (const actor of theatre.actors.values()) {
      const far = Math.abs(actor.x - actor.cell.spots[placeOf(actor.kind)].x);
      if (actor.isSettled && far > 1 && ["write", "build", "test"].includes(actor.pose)) {
        note(`${actor.pose} away from its table`, far);
      }
    }
    if (frame % 3 === 0) {
      for (const [r, floor] of floors.entries()) {
        check(floor, r);
      }
    }
  }
  return [...found]
    .sort(([, a], [, b]) => b.worst - a.worst)
    .map(
      ([what, { worst, at, frames }]) =>
        `${what}: ${worst.toFixed(1)} at ${at.toFixed(1)} s, ${frames} frames`,
    );

  function check(floor: (typeof floors)[number], r: number): void {
    const here = [...theatre.actors.values()].filter(({ cell }) => cell.row === r);
    const still: Solid[] = here.flatMap(({ cell, crates }) => [
      ...(cell.desk === null ? [] : table(cell.desk)),
      ...table(cell.bench),
      ...(cell.pile === null || !crates
        ? []
        : [Math.ceil(crates / 2), Math.floor(crates / 2)].flatMap((high, i): Solid[] =>
            high === 0
              ? []
              : [
                  {
                    name: "crates",
                    at: [(cell.pile ?? 0) + 5.4 + i * 11, 4.65 * high, -7],
                    size: [9.6, 9.3 * high - 0.3, 9],
                    round: 0.5,
                  },
                ],
          )),
    ]);
    for (const { x, row } of view.rooms) {
      if (row === r && x > 0) {
        still.push({
          name: "wall",
          at: [x - POST / 2, 60, -8.6],
          size: [POST + 1, 130, 31],
          round: 0.6,
        });
      }
    }
    // The bodies of all robots, as solids for the others.
    const bodies = here.map((_, i) => {
      const bones = floor.crew.seen.get(i) ?? new Map<number, Matrix4>();
      return [...HEADS, CHEST, ...BOOTS].flatMap((solid) => {
        const matrix = bones.get(BONE[solid.bone as keyof typeof BONE]);
        return matrix
          ? [{ solid, back: matrix.clone().invert(), x: matrix.elements[12] as number }]
          : [];
      });
    });
    const [world, local] = [new Vector3(), new Vector3()];
    const probe = (
      who: string,
      bones: Map<number, Matrix4>,
      shape: Map<number, SkinPoint[]>,
      own: number,
    ) => {
      const isPet = who !== "robot";
      for (const [bone, matrix] of bones) {
        const x = matrix.elements[12] as number;
        const nearby = still.filter(({ at, size }) => Math.abs(at[0] - x) < size[0] / 2 + 16);
        const others = bodies.flatMap((body, i) =>
          i === own ? [] : body.filter((one) => Math.abs(one.x - x) < 30),
        );
        const part = isPet ? ` (part ${bone})` : ` ${names[bone]?.replace(/Left|Right|\d$/u, "")}`;
        if (!isPet && /^(?:upper|lower)/u.test(names[bone] ?? "") && stretch(matrix) > 1.5) {
          note(`${who}${part} is stretched`, stretch(matrix));
        }
        for (const point of shape.get(bone) ?? []) {
          point.place(world, bones, matrix);
          if (world.y < (isPet ? -0.4 : -0.2)) {
            note(`${who}${part} in the floor`, -world.y);
          }
          for (const solid of nearby) {
            const inside = depth(world, solid);
            if (inside > 0.7) {
              note(`${who}${part} in the ${solid.name}`, inside);
            }
          }
          for (const { solid, back } of others) {
            const inside = depth(local.copy(world).applyMatrix4(back), solid);
            if (inside > 0.7) {
              note(`${who}${part} in another's ${solid.name}`, inside);
            }
          }
        }
      }
    };
    for (const i of here.keys()) {
      probe("robot", floor.crew.seen.get(i) ?? new Map(), points, i);
    }
    for (const [name, { mesh, seen }] of Object.entries(floor.pets)) {
      if (mesh.visible) {
        probe(name, seen.get(0) ?? new Map(), petPoints[name as PetName], -1);
      }
    }
  }
}

for (const [crew, projects, width, height, seconds] of [
  [3, 1, 1164, 600, 40],
  [6, 2, 1707, 880, 30],
  [9, 3, 1164, 600, 20],
  [11, 3, 1164, 600, 20],
  [19, 8, 1707, 810, 20],
  [25, 8, 1707, 810, 15],
] as const) {
  test(`${crew} robots of ${projects} projects on ${width} by ${height} stay out of everything`, () => {
    expect(rehearse(crew, projects, width, height, seconds)).toEqual([]);
  }, 60_000);
}

test("whoever finishes a step goes on at the table where it worked", () => {
  const places = { write: "desk", build: "bench", test: "bench" } as const;
  for (const kind of ["write", "build", "test"] as const) {
    sameEveryTime(3);
    const one: Agent = { ...agent(0, 1), kind };
    const view = plan([one], 1707, 880, 1, 20);
    const theatre = new Theatre({ time: 0 } as State);
    const sills = view.rows.map(() => [new Vector3(view.wide * 0.37, 40, -19)]);
    Object.assign(theatre, { view, wide: view.wide, sills });
    const nothing = new Proxy({}, { get: () => () => undefined });
    const floors = [{ crew: flock(4), bays: flock(4), pets: petFlocks(), sprites: nothing }];
    const actor = new Actor(one, kind, view.cells.get(one.id) as never, 0, 0);
    theatre.actors.set(one.id, actor);
    const quest = { done: 1, of: 8, now: "", did: [], next: [] };
    theatre.actors.get(one.id)?.hear({ ...one, quest }, kind, theatre);
    for (let frame = 0; frame < 8 / FRAME; frame++) {
      theatre.play(floors as unknown as Floor[], FRAME, false);
    }
    expect(actor.crates, kind).toBe(1);
    expect(actor.isSettled, kind).toBe(true);
    expect(Math.abs(actor.x - actor.cell.spots[places[kind]].x), kind).toBeLessThan(1);
  }
});

test("a crowd that does the same shares its motion, and nobody jumps into or out of it", () => {
  sameEveryTime(5);
  const crew = Array.from({ length: 10 }, (_, i): Agent => ({ ...agent(i, 1), kind: "write" }));
  const view = plan(crew, 2560, 1300, 1, 20);
  const theatre = new Theatre({ time: 0 } as State);
  const sills = view.rows.map(() => [new Vector3(view.wide * 0.37, 40, -19)]);
  Object.assign(theatre, { view, wide: view.wide, sills });
  const nothing = new Proxy({}, { get: () => () => undefined });
  const floors = view.rows.map(() => ({
    crew: flock(14),
    bays: flock(14),
    pets: petFlocks(),
    sprites: nothing,
  }));
  for (const [i, one] of crew.entries()) {
    theatre.actors.set(one.id, new Actor(one, "write", view.cells.get(one.id) as never, i, 0));
  }
  const hands = () =>
    [...theatre.actors.values()].map((actor) => {
      const { row } = actor.cell;
      const here = [...theatre.actors.values()].filter(({ cell }) => cell.row === row);
      const hand = floors[row]?.crew.seen.get(here.indexOf(actor))?.get(BONE.handRight);
      return new Vector3().setFromMatrixPosition(hand as Matrix4).setComponent(0, 0);
    });
  /** How many move as somebody else does. */
  const sharing = () => {
    const all = hands();
    return all.filter((a, i) => all.some((b, j) => i !== j && a.distanceTo(b) < 1e-6)).length;
  };
  const play = (seconds: number) => {
    let furthest = 0;
    let before = hands();
    for (let frame = 0; frame < seconds / FRAME; frame++) {
      theatre.play(floors as unknown as Floor[], FRAME, false);
      const after = hands();
      for (const [i, hand] of after.entries()) {
        furthest = Math.max(furthest, hand.distanceTo(before[i] ?? hand));
      }
      before = after;
    }
    return furthest;
  };
  theatre.play(floors as unknown as Floor[], FRAME, false);
  const alone = play(2);
  expect(sharing()).toBe(0);
  const joining = play(8);
  expect(sharing()).toBe(10);
  const [first] = crew as [Agent];
  theatre.actors.get(first.id)?.hear({ ...first, kind: "think" }, "think", theatre);
  const leaving = play(6);
  expect(sharing()).toBeLessThan(10);
  expect([joining, leaving].map((far) => far < Math.max(alone, 1) * 1.5)).toEqual([true, true]);
});
