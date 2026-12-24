// What the server tells, as it tells it.

export type Kind =
  | "read"
  | "write"
  | "build"
  | "test"
  | "ship"
  | "think"
  | "wait"
  | "ask"
  | "quiet"
  | "rest"
  | "done";

export interface Quest {
  done: number;
  of: number;
  now: string;
  /** What was finished, when that is known, the newest at the end; only the last few of it. */
  did: string[];
  /** What comes after this step, in order; the first few of it. */
  next: string[];
}

export type Harness = "claude" | "codex" | "antigravity";

/** How much of one usage limit is spent. */
export interface Limit {
  harness: Harness;
  /** The minutes after which it starts anew. */
  window: number;
  /** The only model it counts for, or nothing. */
  model: string;
  used: number;
  resets: number;
  told: number;
  machine: string;
}

/** What an agent worked out for a whole project: its parts, and the seconds of work left. */
export interface Estimate {
  project: string;
  done: number;
  of: number;
  low: number;
  high: number;
  basis: string;
  told: number;
}

export interface Agent {
  id: string;
  parent: string | null;
  harness: Harness;
  project: string;
  name: string;
  job: string;
  model: string;
  effort: string;
  kind: Kind;
  text: string;
  since: number;
  started: number;
  quest: Quest | null;
  pace: { steps: number; seconds: number } | null;
  saved: number;
  sent: number;
  shelf: number;
  failed: number;
  subject: string;
  failing: string;
  machine: string;
}

export interface Snapshot {
  build: string;
  now: number;
  title: string;
  home: string[];
  machines: Record<string, { label: string; lost: number; met: boolean }>;
  agents: Agent[];
  limits: Limit[];
  estimates?: Estimate[];
}

/** What an agent is seen to do: what it told, or that nobody hears it. */
export type Seen = Kind | "lost";

const SILENT = 12; // seconds without the server before the page says so
const MEETING = 20; // seconds that a computer has for its first word

/** The newest word of the server, and what follows from it. */
export class State {
  now: Snapshot;
  isCut = false;
  #arrived = performance.now();
  /** Since when each of the other computers is waited for. */
  readonly #awaited = new Map<string, number>();
  #missed = "";

  constructor(first: Snapshot) {
    this.now = first;
    this.#await();
  }

  take(told: Snapshot): void {
    this.now = told;
    this.#await();
    this.#arrived = performance.now();
    this.isCut = false;
  }

  #await(): void {
    for (const [name, { met }] of Object.entries(this.now.machines)) {
      if (met) {
        this.#awaited.delete(name);
      } else if (name !== "here" && !this.#awaited.has(name)) {
        this.#awaited.set(name, performance.now());
      }
    }
  }

  /** The other computers that gave no word yet. */
  get awaited(): string[] {
    return [...this.#awaited.keys()].filter((name) => name in this.now.machines);
  }

  /** Seconds since the server was last heard. */
  get silence(): number {
    return (performance.now() - this.#arrived) / 1000;
  }

  /** Looks whether the server still speaks; true when that changed, or while it does not. */
  watch(): boolean {
    const wasCut = this.isCut;
    this.isCut = this.silence > SILENT;
    const missed = this.unmet.join("|");
    const isNews = missed !== this.#missed;
    this.#missed = missed;
    return this.isCut || wasCut || isNews;
  }

  /** The other computers, by name and label, that had time enough for a first word and never gave one. */
  get unmet(): [name: string, label: string][] {
    return this.awaited
      .filter((name) => performance.now() - (this.#awaited.get(name) ?? 0) >= MEETING * 1000)
      .map((name) => [name, this.now.machines[name]?.label ?? name]);
  }

  /** The server's time by this moment. */
  get time(): number {
    return this.now.now + this.silence;
  }

  lostFor(agent: Agent): number {
    return this.isCut ? this.silence : (this.now.machines[agent.machine]?.lost ?? 0);
  }

  seen(agent: Agent): Seen {
    return this.lostFor(agent) > 0 &&
      (this.isCut || (this.now.machines[agent.machine]?.lost ?? 0) > 0)
      ? "lost"
      : agent.kind;
  }
}

const RESTING: ReadonlySet<Seen> = new Set<Seen>(["rest", "done", "quiet", "lost"]);
export const isResting = (kind: Seen): boolean => RESTING.has(kind);

export function ago(seconds: number): string {
  if (seconds < 45) {
    return "a few seconds";
  }
  if (seconds < 90) {
    return "a minute";
  }
  return seconds < 5400
    ? `${Math.round(seconds / 60)} minutes`
    : `${Math.round(seconds / 3600)} hours`;
}

export const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
