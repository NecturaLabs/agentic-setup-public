// When the next picture is due, so that there are never more in a second than were asked for.

/** The screen's beats are not exact, so a picture may come so many milliseconds early. */
export const EARLY = 3;

/** The moment for the next picture after the one at `at`, which was due at `due`; `step` milliseconds lie between two. */
export function nextDue(due: number, at: number, step: number): number {
  // Counted from when the last one should have come, or a screen whose beats do not fit would get one too many each time.
  const next = due + step;
  return next < at ? at + step : next; // later than a whole step: nothing is made up for
}
