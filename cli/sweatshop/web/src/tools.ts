// The tools of a bench as the things that arms keep out of.
import type { Pose } from "./poses.js";
import type { Tool } from "./robot.js";
import { TABLE, WORKED } from "./station.js";

/** What stands on its bench while it works there, for its arms to keep out of. */
export function toolOf(pose: Pose, bench: number): Tool | null {
  return pose === "build"
    ? { at: [bench - WORKED.anvil + 0.6, TABLE + 2.3, 1.6], half: [5.5, 2.3, 2.8], round: 0.7 }
    : null;
}
