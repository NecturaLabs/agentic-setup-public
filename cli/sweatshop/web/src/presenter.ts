// The clanker beside the board, who points at one project after the other.
import { PRESENTER } from "./plan.js";
import { Robot } from "./robot.js";
import { Spring } from "./spring.js";
import { KIND, rgb } from "./sprites.js";
import type { Floor } from "./stage.js";

const SHADE = rgb("#0a0716");
const STAY = 6.5; // seconds that it speaks of one project

export class Presenter {
  readonly #robot = new Robot(0, 5);
  readonly #high = new Spring([0.6], 90, 0.9);
  readonly #presence = new Spring([0], 190, 0.62);
  #since = 0;
  #left = STAY;
  /** Which project it speaks of. */
  at = 0;
  /** How high up each project is on the board, from 0 to 1. */
  lanes: number[] = [];
  onTurn: () => void = () => undefined;

  /** Goes to a project at once, because something happened there. */
  turnTo(lane: number): void {
    this.#left = STAY;
    if (lane !== this.at) {
      this.at = lane;
      this.onTurn();
    }
  }

  play(floor: Floor, seconds: number, isSharp: boolean): void {
    this.#since += seconds;
    this.#left -= seconds;
    if (this.#left < 0 && this.lanes.length > 0) {
      this.#left = STAY;
      if (this.lanes.length > 1) {
        this.at = (this.at + 1) % this.lanes.length;
        this.onTurn();
      }
    }
    const high = this.lanes[this.at] ?? 0.6;
    if (isSharp) {
      this.#high.jump([high]);
      this.#presence.jump([1]);
    } else {
      this.#high.to([high], seconds);
      this.#presence.to([1], seconds);
    }
    const { x, z } = PRESENTER;
    const presence = Math.max(0, this.#presence.p(0));
    floor.sprites.begin(seconds);
    this.#robot.update(
      seconds,
      { pose: "present", since: this.#since, x, z, high: this.#high.p(0), presence },
      floor.crew,
      0,
      isSharp,
    );
    floor.sprites.put({
      x,
      y: 0.25,
      z,
      size: 25 * Math.min(1, presence),
      aspect: 1.15,
      colour: SHADE,
      alpha: 0.55,
      kind: KIND.shade,
    });
    floor.sprites.end();
    floor.crew.mesh.count = 1;
    floor.crew.mesh.visible = true;
    floor.bays.mesh.visible = false;
    for (const { mesh } of Object.values(floor.pets)) {
      mesh.visible = false;
    }
  }
}
