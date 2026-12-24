// The pets get along with floors that come and go under them, as agents start and end.
import { expect, test } from "bun:test";
import { Vector3 } from "three/webgpu";
import type { Perch } from "./parrot.js";
import { type Ground, Pets, petShapes } from "./pets.js";
import { Flock } from "./solid.js";

const FRAME = 1 / 30;
const grounds = (count: number, wide: number): Ground[] =>
  Array.from({ length: count }, () => ({ wide, places: [40, 90, 140], taken: [], running: [] }));
/** One perch on each floor, which is at another place on a page of another width. */
const perches = (count: number, wide: number): Perch[] =>
  Array.from({ length: count }, (_, row) => ({
    id: `screen-${row}`,
    row,
    at: new Vector3(wide / 2 + row, 40, -8),
    turn: 0,
  }));

test("no pet is left on a floor that is gone", () => {
  const shapes = petShapes();
  const pets3 = Array.from({ length: 3 }, () => ({
    pets: {
      cat: new Flock(shapes.cat, 1),
      dog: new Flock(shapes.dog, 1),
      parrot: new Flock(shapes.parrot, 1),
    },
  }));
  for (let seed = 1; seed <= 60; seed++) {
    let last = seed * 7919;
    Math.random = () => {
      last = (last * 16_807) % 2_147_483_647;
      return last / 2_147_483_647;
    };
    const pets = new Pets();
    for (const [count, wide] of [
      [2, 180],
      [1, 150],
      [3, 240],
      [1, 180],
    ] as const) {
      const [ground, perch] = [grounds(count, wide), perches(count, wide)];
      for (let frame = 0; frame < 25 / FRAME; frame++) {
        pets.move(FRAME, ground, perch);
      }
      pets.draw(pets3.slice(0, count), FRAME, true, true);
      const seen = (name: "cat" | "dog" | "parrot") =>
        pets3.slice(0, count).filter((floor) => floor.pets[name].mesh.visible).length;
      expect([seen("cat"), seen("dog"), seen("parrot")], `seed ${seed}`).toEqual([1, 1, 1]);
    }
  }
});

test("the parrot moves along with its perch", () => {
  const flock = new Flock(petShapes().parrot, 1);
  const at: number[] = [];
  flock.bone = (_, bone, { elements }) => {
    if (bone === 0) {
      at.push(elements[12] as number);
    }
  };
  const pets = new Pets();
  const floor = { pets: { cat: flock, dog: flock, parrot: flock } } as never;
  for (const x of [60, 160]) {
    pets.move(FRAME, grounds(1, 200), [
      { id: "screen", row: 0, at: new Vector3(x, 40, -8), turn: 0 },
    ]);
    at.length = 0;
    pets.draw([floor], FRAME, true, true);
    expect(at.at(-1)).toBeCloseTo(x, 0);
  }
});
