// What the person at this page chose. It stays in this browser.
export interface Settings {
  motion: "auto" | "full" | "calm" | "off";
  detail: "auto" | "high" | "medium" | "low";
  words: "small" | "normal" | "large";
  sky: "auto" | "day" | "night";
  emotes: boolean;
  pets: boolean;
  resting: boolean;
}

const DEFAULTS: Settings = {
  motion: "auto",
  detail: "auto",
  words: "normal",
  sky: "auto",
  emotes: true,
  pets: true,
  resting: true,
};

const KEY = "workshop"; // what earlier versions called it, so that nobody loses their choices

export const ZOOM = { small: 0.86, normal: 1, large: 1.2 } as const;

function load(): Settings {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>;
    const known = Object.entries(DEFAULTS).map(([name, usual]) => {
      const value = kept[name];
      const allowed = document.querySelector(
        `#settings [name="${name}"][value="${String(value)}"]`,
      );
      return [
        name,
        typeof usual === "boolean"
          ? typeof value === "boolean"
            ? value
            : usual
          : allowed
            ? value
            : usual,
      ];
    });
    return Object.fromEntries(known) as Settings;
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings: Settings = load();

/** Wires the panel up; `changed` is called after each choice. */
export function openSettings(changed: () => void): void {
  const panel = document.querySelector("#settings") as HTMLElement;
  const form = panel.querySelector("form") as HTMLFormElement;
  for (const field of form.querySelectorAll<HTMLInputElement>("input")) {
    const value = settings[field.name as keyof Settings];
    field.checked = field.type === "checkbox" ? value === true : value === field.value;
  }
  form.addEventListener("change", ({ target }) => {
    const field = target as HTMLInputElement;
    const name = field.name as keyof Settings;
    Object.assign(settings, { [name]: field.type === "checkbox" ? field.checked : field.value });
    localStorage.setItem(KEY, JSON.stringify(settings));
    changed();
  });
  form.addEventListener("submit", (event) => event.preventDefault());
}
