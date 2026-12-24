import { expect, test } from "bun:test";
import { type Matrix4, Vector3 } from "three/webgpu";
import { type Finding, flock as keeps, names, POSES, points, REACH, Rehearsal } from "./audit.js";
import { PRESENTER, TYPES } from "./plan.js";
import { BONE, Robot } from "./robot.js";
import type { Flock } from "./solid.js";

const report = (findings: Iterable<Finding>): string[] =>
  [...findings]
    .sort((a, b) => b.worst - a.worst)
    .map(
      ({ what, worst, frames, at }) =>
        `${what}: ${worst.toFixed(1)} at ${at.toFixed(1)} s, ${frames} frames`,
    );

const SIZES = [
  { size: 1, maker: "claude" },
  { size: 0.92, maker: "openai" },
  { size: 0.84, maker: "gemini" },
] as const;

for (const { size, maker } of SIZES) {
  test(`no part of a ${maker} robot of size ${size} goes into another in any pose`, () => {
    const found: Finding[] = [];
    for (const pose of POSES) {
      const stage = new Rehearsal(size, maker);
      stage.play(
        pose,
        8,
        (t) => ({ pose, since: t, x: 0, z: pose === "write" ? TYPES.z : 2, dir: 1, desk: -1 }),
        REACH[pose] ?? null,
      );
      found.push(...stage.findings.values());
    }
    expect(report(found)).toEqual([]);
  }, 40_000);
}

test("no part goes into another or jumps from one pose to the next", () => {
  const stage = new Rehearsal(1, "claude");
  for (const from of POSES) {
    for (const to of POSES) {
      if (from !== to) {
        stage.play(from, 0.4, (t) => ({ pose: from, since: t, x: 0, z: 2 }));
        stage.play(`${from} to ${to}`, 0.5, (t) => ({ pose: to, since: t, x: 0, z: 2 }));
      }
    }
  }
  expect(report(stage.findings.values())).toEqual([]);
}, 40_000);

for (const load of ["", "crate", "note"] as const) {
  test(`walks with ${load || "nothing"} without going into itself or the floor`, () => {
    const stage = new Rehearsal(1, "claude");
    let from = 0;
    for (const dir of [1, -1]) {
      const start = from;
      from += dir * 3 * 62;
      stage.play(`walk ${load}`, 3, (t) => ({
        pose: "think",
        since: 0,
        x: start + dir * t * 62,
        z: 2,
        stride: t * 5.6,
        dir,
        load,
      }));
      stage.play(`stops after ${load || "a walk"}`, 1, (t) => ({
        pose: "think",
        since: t,
        x: start + dir * 186,
        z: 2,
      }));
    }
    expect(report(stage.findings.values())).toEqual([]);
  });
}

test("whoever presents the board stays beside it, with the pointer too", () => {
  const robot = new Robot(0, 5);
  let [far, tip] = [0, 0];
  const flock = {
    bone: (_: number, bone: number, matrix: Matrix4) => {
      for (const point of points.get(bone) ?? []) {
        const { x } = point.clone().applyMatrix4(matrix);
        far = Math.max(far, x);
        tip = names[bone] === "pointer" ? Math.max(tip, x) : tip;
      }
    },
    hide: () => undefined,
    note: () => undefined,
  } as unknown as Flock;
  for (let t = 0; t < 14; t += 1 / 30) {
    const high = Math.min(1, Math.max(0, 0.5 + 0.7 * Math.sin(t * 0.9)));
    const { x, z } = PRESENTER;
    robot.update(1 / 30, { pose: "present", since: t, x, z, high }, flock, 0, t === 0);
  }
  expect(tip).toBeGreaterThan(PRESENTER.wide - 8); // it reaches for the board
  expect(far).toBeLessThan(PRESENTER.wide - 0.9); // where the frame begins
});

test("whoever ceases to move with another goes on from where it is seen, however soon", () => {
  const places = (robot: string, seen: Map<string, Vector3>, bones: Map<number, Matrix4>) => {
    let furthest = 0;
    for (const name of ["handLeft", "handRight", "head2", "footLeft"] as const) {
      const at = new Vector3().setFromMatrixPosition(bones.get(BONE[name]) as Matrix4);
      furthest = Math.max(furthest, seen.get(robot + name)?.distanceTo(at) ?? 0);
      seen.set(robot + name, at);
    }
    return furthest;
  };
  const STEP = 1 / 30;
  for (const [was, now] of [
    ["write", "think"],
    ["build", "wait"],
    ["wait", "build"],
  ] as const) {
    /** The furthest that a part of it goes in one picture, when it moved with another for so many before it went on. */
    const leaving = (pictures: number) => {
      const flock = keeps(2);
      const [guide, robot] = [new Robot(0, 5), new Robot(1, 8)];
      const seen = new Map<string, Vector3>();
      const act = (pose: typeof was | typeof now, since: number) => ({ pose, since, x: 0 });
      const at = { robot: guide, flock: flock as never, figure: 0, x: 0 };
      let t = 0;
      for (; t < 4; t += STEP) {
        guide.update(STEP, act(was, t), flock as never, 0, t === 0);
        robot.update(STEP, act(was, t), flock as never, 1, t === 0);
      }
      places("robot", seen, flock.seen.get(1) ?? new Map());
      let furthest = 0;
      for (let i = 0; i < pictures + 20; i++, t += STEP) {
        guide.update(STEP, act(was, t), flock as never, 0);
        if (i < pictures) {
          robot.mirror(STEP, 0, at, flock as never, 1);
        } else {
          robot.update(STEP, act(now, (i - pictures) * STEP), flock as never, 1);
        }
        furthest = Math.max(furthest, places("robot", seen, flock.seen.get(1) ?? new Map()));
      }
      return furthest;
    };
    const alone = leaving(0);
    for (const pictures of [1, 3, 7, 11, 15, 40]) {
      expect(leaving(pictures), `${was} to ${now} after ${pictures}`).toBeLessThan(
        alone * 1.3 + 0.5,
      );
    }
  }
});
