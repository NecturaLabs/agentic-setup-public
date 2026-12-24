// Builds ../page/page.js from src/. The result is kept in the repository, so that installing needs Rust alone.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { BunPlugin } from "bun";

const root = import.meta.dir;

/** Changes with any source, and with the versions they are built with; the tests compare it. */
export function sources(): string {
  const hash = createHash("sha256");
  const files = [
    ...readdirSync(`${root}/src`)
      .sort()
      .map((name) => `src/${name}`),
    "bun.lock",
    "build.ts",
  ];
  for (const file of files) {
    hash.update(`${file}\n`).update(readFileSync(`${root}/${file}`));
  }
  return hash.digest("hex");
}

/** The add-ons ask for "three", which would bring a second copy of its core along. */
const oneThree: BunPlugin = {
  name: "one three",
  setup(build) {
    const whole = Bun.resolveSync("three/webgpu", root);
    build.onResolve({ filter: /^three$/u }, () => ({ path: whole }));
  },
};

if (import.meta.main) {
  const { outputs } = await Bun.build({
    entrypoints: [`${root}/src/page.ts`],
    target: "browser",
    format: "esm",
    minify: true,
    plugins: [oneThree],
  });
  const [bundle] = outputs;
  if (!bundle) {
    throw new Error("nothing was built");
  }
  const text = await bundle.text();
  const note = `// Built from ../web by "bun run build"; do not edit. Holds three.js, MIT (THREE-LICENSE.txt).\n// Sources: ${sources()}\n`;
  writeFileSync(`${root}/../page/page.js`, note + text);
  console.info(`page.js: ${Math.round(text.length / 1024)} KB`);
}
