// The colour of each project: chosen by its name, so that it stays the same whoever else is shown.
import { PAINT_COUNT } from "./room.js";

const tints = new Map<string, number>();

export function tintOf(project: string): number {
  if (!project) {
    return 0; // the empty room
  }
  const known = tints.get(project);
  if (known !== undefined) {
    return known;
  }
  let hash = 0;
  for (const letter of project) {
    hash = (hash * 33 + (letter.codePointAt(0) ?? 0)) >>> 0;
  }
  const taken = new Set([...tints.values()].slice(-PAINT_COUNT + 1));
  let tint = hash % PAINT_COUNT;
  while (taken.has(tint)) {
    tint = (tint + 1) % PAINT_COUNT;
  }
  tints.set(project, tint);
  return tint;
}
