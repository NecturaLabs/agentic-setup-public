// The small pieces that the board and the sheet with a whole plan are made of.
import { suitOf } from "./robot.js";
import type { Agent } from "./state.js";

const FACE =
  "M4.5 4h15a2.5 2.5 0 012.5 2.5v11a2.5 2.5 0 01-2.5 2.5h-15A2.5 2.5 0 012 17.5v-11A2.5 2.5 0 014.5 4z";

export const element = (name: string, kind: string, ...inner: (Node | string)[]): HTMLElement => {
  const one = document.createElement(name);
  one.className = kind;
  one.append(...inner);
  return one;
};

/** What this tab was told to keep, where the browser keeps anything. */
export function recall(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function keep(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Then it holds until the page is loaded again.
  }
}

/** The head of a clanker, in its colour. */
export function faceOf(suit: number, isAsleep: boolean): string {
  const eyes = isAsleep
    ? "M7.4 12h3v1.3h-3zM13.6 12h3v1.3h-3z"
    : "M7.8 9.6h2.4v4.6H7.8zM13.8 9.6h2.4v4.6h-2.4z";
  return `<svg class="face" viewBox="0 0 24 24" aria-hidden="true"><path fill="${suitOf(suit)}" d="${FACE}"/><rect x="4.6" y="7.4" width="14.8" height="9" rx="2.6"/><path class="eyes" d="${eyes}"/></svg>`;
}

/** A bar with a part for each step, where there are not too many: done, on, and to come. */
export function track(quest: Agent["quest"]): HTMLElement {
  const bar = element("i", "track");
  const [done, of] = [quest?.done ?? 0, quest?.of ?? 1];
  bar.style.setProperty("--done", `${(done / of) * 100}%`);
  bar.style.setProperty("--on", `${(Math.min(of, done + (quest ? 1 : 0)) / of) * 100}%`);
  bar.style.setProperty("--part", of <= 16 ? `${100 / of}%` : "100%");
  return bar;
}

/** Puts these into `parent` in this order, and leaves alone what is in its place already. */
export function settle(parent: Element, wanted: readonly HTMLElement[]): void {
  for (const [i, one] of wanted.entries()) {
    if (parent.children[i] !== one) {
      parent.insertBefore(one, parent.children[i] ?? null);
    }
  }
  while (parent.children.length > wanted.length) {
    parent.lastElementChild?.remove();
  }
}
