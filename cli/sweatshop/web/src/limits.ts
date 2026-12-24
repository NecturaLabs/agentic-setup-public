// What is used of the limits of those harnesses that are at work, and a warning before one is reached.
import { ICONS } from "./icons.js";
import { COLOURS } from "./model.js";
import { type Agent, ago, type Harness, isResting, type Limit, type State } from "./state.js";
import { put } from "./words.js";

const NEAR = 0.8; // the share from which on it warns
const HARNESSES = {
  claude: { name: "Claude", icon: "claude" },
  codex: { name: "Codex", icon: "openai" },
  antigravity: { name: "Antigravity", icon: "gemini" },
} as const satisfies Record<Harness, { name: string; icon: keyof typeof ICONS }>;

/** A limit that is soon reached while somebody works with it, or that is reached. */
export interface Warning {
  harness: Harness;
  level: "near" | "out";
  text: string;
  /** Which limit it is, and when it starts anew. */
  more: string;
}

/** The name of a window by its minutes: "week", "5 hours". */
function windowOf({ window, model }: Limit): string {
  const hours = Math.round(window / 60);
  const name =
    hours === 168
      ? "week"
      : hours % 24 === 0 && hours > 24
        ? `${hours / 24} days`
        : `${hours} hours`;
  return model ? `${name} for ${model}` : name;
}

/** How long until a limit starts anew: "2 days and 14 hours", "1 hour and 20 minutes". */
export function untilReset(resets: number, now: number): string {
  const minutes = Math.max(1, Math.ceil((resets - now) / 60));
  const [days, hours] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60)];
  const parts: [number, string][] = days
    ? [
        [days, "day"],
        [hours, "hour"],
      ]
    : [
        [hours, "hour"],
        [minutes % 60, "minute"],
      ];
  return parts
    .filter(([count]) => count > 0)
    .map(([count, unit]) => `${count} ${unit}${count === 1 ? "" : "s"}`)
    .join(" and ");
}

/** The moment itself: "Sun 27 Dec, 14:30". */
const exactly = (resets: number): string =>
  new Date(resets * 1000).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** What is left of a limit; only one that is spent has nothing left. */
const leftOf = (used: number): string =>
  `${used >= 1 ? 0 : Math.max(1, 100 - Math.floor(used * 100 + 1e-6))}% left`;

/** One warning at most for each harness that somebody shown works with: of the limit nearest to its end. */
export function warningsOf(agents: readonly Agent[], state: State): Warning[] {
  const now = state.time;
  return (Object.keys(HARNESSES) as Harness[]).flatMap((harness): Warning[] => {
    const crew = agents.filter((agent) => agent.harness === harness);
    const [most] = state.now.limits
      .filter(
        (limit) =>
          limit.harness === harness &&
          limit.resets > now &&
          crew.some(
            ({ machine, model }) =>
              machine === limit.machine && model.toLowerCase().includes(limit.model.toLowerCase()),
          ),
      )
      .toSorted((a, b) => b.used - a.used || a.resets - b.resets);
    if (!most) {
      return [];
    }
    const isBusy = crew.some(
      (agent) => agent.machine === most.machine && !isResting(state.seen(agent)),
    );
    const isOut = most.used >= 1;
    if (!isOut && !(isBusy && most.used >= NEAR)) {
      return [];
    }
    const { name } = HARNESSES[harness];
    return [
      {
        harness,
        level: isOut ? "out" : "near",
        text: isOut ? `${name} is used up` : `${name} ${leftOf(most.used)}`,
        more: `${name}'s limit for ${windowOf(most)} resets in ${untilReset(most.resets, now)}`,
      },
    ];
  });
}

/** What the panel tells of one limit. */
export interface Quota {
  window: string;
  used: number;
  level: "calm" | Warning["level"];
  told: string;
  /** How old the figure is, when that matters. */
  age: string;
  /** When it starts anew, to the minute. */
  at: string;
}

/** Every limit that is known, for each harness, at work or not. */
export function overview(state: State): { harness: Harness; active: number; quotas: Quota[] }[] {
  const { limits, machines, agents } = state.now;
  const now = state.time;
  return (Object.keys(HARNESSES) as Harness[]).map((harness) => {
    const own: Limit[] = [];
    for (const limit of limits.filter(
      // An untouched limit for one model alone says nothing.
      (one) => one.harness === harness && one.resets > now && !(one.model && one.used === 0),
    )) {
      // The same account on two computers: the newest figure counts.
      const same = own.findIndex(
        (one) =>
          one.window === limit.window &&
          one.model === limit.model &&
          Math.abs(one.resets - limit.resets) < 120,
      );
      if (same < 0) {
        own.push(limit);
      } else if ((own[same]?.told ?? 0) < limit.told) {
        own[same] = limit;
      }
    }
    const isElsewhere = new Set(own.map(({ machine }) => machine)).size > 1;
    return {
      harness,
      active: agents.filter((one) => one.harness === harness && !isResting(state.seen(one))).length,
      quotas: own
        .toSorted((a, b) => a.model.localeCompare(b.model) || a.window - b.window)
        .map((limit) => {
          const place = isElsewhere ? ` on ${machines[limit.machine]?.label ?? limit.machine}` : "";
          const age = now - limit.told > 15 * 60 ? `Usage as of ${ago(now - limit.told)} ago` : "";
          return {
            window: titleOf(limit) + place,
            used: limit.used,
            level: limit.used >= 1 ? "out" : limit.used >= NEAR ? "near" : "calm",
            told: `Resets in ${untilReset(limit.resets, now)}`,
            age,
            at: exactly(limit.resets),
          };
        }),
    };
  });
}

/** "Weekly limit", "5-hour limit". */
function titleOf(limit: Limit): string {
  const hours = Math.round(limit.window / 60);
  const name = hours === 168 ? "Weekly" : hours % 24 === 0 ? `${hours / 24}-day` : `${hours}-hour`;
  return `${name} limit${limit.model ? ` for ${limit.model}` : ""}`;
}

/** Writes the gauge, which tells the most pressing warning, and the panel behind it. */
export function writeOverview(
  panel: HTMLElement,
  gauge: HTMLElement,
  agents: readonly Agent[],
  state: State,
): void {
  const all = overview(state);
  const warnings = warningsOf(agents, state);
  const worst = warnings.find(({ level }) => level === "out") ?? warnings[0];
  if (worst) {
    gauge.dataset["level"] = worst.level;
  } else {
    delete gauge.dataset["level"];
  }
  put(gauge.lastElementChild, worst?.text ?? "");
  gauge.title = warnings.map(({ more }) => more).join("\n") || "Usage limits";
  const key = JSON.stringify(all);
  if (panel.dataset["key"] === key) {
    return;
  }
  panel.dataset["key"] = key;
  panel.replaceChildren(
    ...all.map(({ harness, active, quotas }) => {
      const { name, icon } = HARNESSES[harness];
      const part = document.createElement("section");
      part.style.setProperty("--maker", COLOURS[icon]);
      part.innerHTML = `<h3><svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[icon]}"/></svg>${name}<small>${active || "No"} active agent${active === 1 ? "" : "s"}</small></h3>`;
      for (const { window, used, level: how, told, age, at } of quotas) {
        const row = document.createElement("div");
        row.className = "quota";
        row.dataset["level"] = how;
        row.style.setProperty("--share", Math.max(0, 1 - used).toFixed(3));
        row.innerHTML = "<span></span><b></b><i></i><small></small><small></small>";
        const [title, figure, , small, old] = row.children;
        put(title ?? null, window);
        put(figure ?? null, leftOf(used));
        put(small ?? null, told);
        put(old ?? null, age);
        row.title = at;
        part.append(row);
      }
      if (quotas.length === 0) {
        const none = document.createElement("p");
        none.textContent = "No usage known yet";
        part.append(none);
      }
      return part;
    }),
  );
}
