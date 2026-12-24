/** A few numbers on springs. */
export class Spring {
  readonly #at: Float64Array;
  readonly #speed: Float64Array;
  readonly #stiff: number;
  /** 1 comes to rest at once; less swings past and back. */
  readonly #damp: number;

  constructor(from: readonly number[], stiff: number, damp: number) {
    this.#at = Float64Array.from(from);
    this.#speed = new Float64Array(from.length);
    this.#stiff = stiff;
    this.#damp = damp;
  }

  /** Its place. */
  p(i: number): number {
    return this.#at[i] ?? 0;
  }

  /** Its speed. */
  v(i: number): number {
    return this.#speed[i] ?? 0;
  }

  /** One small step towards `goal`; `quick`, from 0 to 1, makes it tighter. */
  to(goal: readonly number[], seconds: number, quick = 0): void {
    const stiff = this.#stiff * (1 + quick * 6);
    const brake = 2 * (this.#damp + (1 - this.#damp) * quick * 0.6) * Math.sqrt(stiff);
    for (const [i, end] of goal.entries()) {
      const speed = this.v(i) + ((end - this.p(i)) * stiff - this.v(i) * brake) * seconds;
      this.#speed[i] = speed;
      this.#at[i] = this.p(i) + speed * seconds;
    }
  }

  /** Something is in its way: it is at `there` now, and no longer moves into what it met. */
  stop(there: readonly [number, number, number]): void {
    const by = there.map((end, i) => end - this.p(i)) as [number, number, number];
    const far = Math.hypot(...by);
    if (far < 1e-4) {
      return;
    }
    const into = Math.min(
      0,
      by.reduce((sum, way, i) => sum + (way / far) * this.v(i), 0),
    );
    for (const [i, end] of there.entries()) {
      this.#at[i] = end;
      this.#speed[i] = this.v(i) - ((by[i] ?? 0) / far) * into;
    }
  }

  jump(goal: readonly number[]): void {
    this.#at.set(goal);
    this.#speed.fill(0);
  }
}

/** Brings each spring nearer to its goal, in steps small enough for the stiffest; `isSharp` puts it there at once. */
export function follow(
  goals: readonly (readonly [Spring, readonly number[]])[],
  seconds: number,
  isSharp: boolean,
): void {
  const steps = Math.max(1, Math.ceil(seconds / 0.012));
  for (const [spring, goal] of goals) {
    if (isSharp) {
      spring.jump(goal);
    } else {
      for (let i = 0; i < steps; i++) {
        spring.to(goal, seconds / steps);
      }
    }
  }
}
