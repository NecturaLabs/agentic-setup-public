// Which model an agent runs on, and who makes it: told by the look of its robot and by a tag beside its name.

import type { ICONS } from "./icons.js";

export type Maker = keyof typeof ICONS | "other";

export interface Model {
  maker: Maker;
  /** Who makes it, in a word. */
  brand: string;
  /** The model itself, short enough for a tag. */
  name: string;
  /** How large its robot is: the small models are small. */
  size: number;
}

const MAKERS: readonly (readonly [RegExp, Maker, string])[] = [
  [/claude|opus|sonnet|haiku|fable/iu, "claude", "Claude"],
  [/^gpt|codex|^o\d/iu, "openai", "OpenAI"],
  [/gemini|gemma/iu, "gemini", "Google"],
];

const SMALL = /haiku|mini|nano|flash|luna|lite/iu;
const MIDDLE = /sonnet|terra|medium/iu;

const capital = (word: string): string =>
  /^[a-z]/u.test(word) ? word.charAt(0).toUpperCase() + word.slice(1) : word;

/** "claude-opus-4-5-20260101" becomes "Opus 4.5", and "gpt-5.1-codex" becomes "GPT-5.1 Codex". */
export function modelOf(id: string): Model | null {
  if (!id) {
    return null;
  }
  const [, maker, brand] = MAKERS.find(([pattern]) => pattern.test(id)) ?? [
    null,
    "other" as const,
    "Other",
  ];
  const plain = (id.split("/").at(-1) ?? id).replace(/\[.*\]$/u, "").replace(/[-@]\d{8}.*$/u, "");
  const words = plain
    .replace(/^claude-/iu, "")
    .replace(/(\d)-(?=\d)/gu, "$1.")
    .split(/[-_ ]+/u)
    .filter(Boolean);
  const name =
    maker === "openai" && /^gpt$/iu.test(words[0] ?? "")
      ? `GPT-${words.slice(1).map(capital).join(" ")}`
      : words.map(capital).join(" ");
  return { maker, brand, name, size: SMALL.test(id) ? 0.84 : MIDDLE.test(id) ? 0.92 : 1 };
}

const EFFORTS: Record<string, string> = { xhigh: "Extra High" };
/** "(High Effort)", or nothing when nobody told. */
export const effortOf = (effort: string): string =>
  effort ? `(${EFFORTS[effort] ?? capital(effort)} Effort)` : "";

/** Its colour in words on the dark plate. */
export const COLOURS: Record<Maker, string> = {
  claude: "#ff9068",
  openai: "#f1f3ff",
  gemini: "#7db1ff",
  other: "#c9cbe8",
};
