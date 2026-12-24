// Light, sparks, steam and signs: flat pictures that always face us, all in one draw for each floor.

import {
  abs,
  attribute,
  cos,
  exp,
  Fn,
  floor,
  instanceIndex,
  int,
  ivec2,
  length,
  max,
  mix,
  positionGeometry,
  select,
  sin,
  smoothstep,
  texture,
  textureLoad,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import {
  CanvasTexture,
  Color,
  CustomBlending,
  DataTexture,
  FloatType,
  Mesh,
  MeshBasicNodeMaterial,
  NearestFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
} from "three/webgpu";
import { drawEmotes, EMOTES, type Emote } from "./emotes.js";

export const KIND = { dot: 0, flake: 1, pool: 2, cone: 3, ring: 4, shade: 5, wall: 6, emote: 8 };

const EACH = 200; // the most on one floor
const FLOORS = 8;
const TEXELS = 3;
const numbers = new Float32Array(EACH * FLOORS * TEXELS * 4);
const memory = new DataTexture(numbers, EACH * TEXELS, FLOORS, RGBAFormat, FloatType);
memory.minFilter = NearestFilter;
memory.magFilter = NearestFilter;

export const uploadSprites = (): void => {
  memory.needsUpdate = true;
};

/** How far the camera looks down; the pictures lean back by as much. */
export const TILT = 0.23;

const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
material.blending = CustomBlending;
material.blendSrc = OneFactor;
material.blendDst = OneMinusSrcAlphaFactor;
const sheet = new CanvasTexture(document.createElement("canvas"));
sheet.colorSpace = SRGBColorSpace;
sheet.anisotropy = 4;

const row = uniform(0).onObjectUpdate(({ object }) => (object?.userData["row"] as number) ?? 0);
const texel = (at: number) =>
  textureLoad(memory, ivec2(int(instanceIndex).mul(TEXELS).add(at), int(row)));
const [where, colour, look] = [texel(0), varying(texel(1)), varying(texel(2))];

material.positionNode = Fn(() => {
  const spin = texel(2).y;
  const p = positionGeometry.xy.mul(vec2(texel(2).z, 1)).mul(where.w);
  const [x, y] = [
    p.x.mul(cos(spin)).sub(p.y.mul(sin(spin))),
    p.x.mul(sin(spin)).add(p.y.mul(cos(spin))),
  ];
  const isFlat = abs(texel(2).x.sub(KIND.shade)).lessThan(0.5);
  const isUpright = abs(texel(2).x.sub(KIND.wall))
    .lessThan(0.5)
    .or(abs(texel(2).x.sub(KIND.cone)).lessThan(0.5));
  const up = select(
    isFlat,
    vec2(0, -0.6),
    select(isUpright, vec2(1, 0), vec2(Math.cos(TILT), -Math.sin(TILT))),
  );
  return vec3(where.x.add(x), where.y.add(y.mul(up.x)), where.z.add(y.mul(up.y)));
})();

const uv = varying(attribute<"vec2">("uv", "vec2"));
material.outputNode = Fn(() => {
  const p = uv.sub(0.5).mul(2);
  const r = length(p);
  const kind = look.x;
  const cell = max(floor(kind.add(0.5)).sub(KIND.emote), 0);
  const inside = uv.clamp(0.01, 0.99);
  const picture = texture(
    sheet,
    vec2(cell.mod(4).add(inside.x), floor(cell.div(4)).negate().add(3).add(inside.y)).div(4),
  );
  const dot = smoothstep(1, 0.55, r);
  const flake = smoothstep(1.02, 0.9, max(abs(p.x), abs(p.y)));
  const pool = exp(r.mul(r).mul(-3.4)).mul(smoothstep(1, 0.7, r));
  const wide = mix(0.92, 0.16, uv.y);
  const cone = smoothstep(wide, wide.mul(0.35), abs(p.x))
    .mul(uv.y.pow(1.5))
    .mul(smoothstep(0, 0.2, uv.y));
  const ringed = smoothstep(0.16, 0.05, abs(r.sub(0.82)));
  const shape = select(
    kind.lessThan(0.5),
    dot,
    select(
      kind.lessThan(1.5),
      flake,
      select(
        kind.lessThan(2.5),
        pool,
        select(kind.lessThan(3.5), cone, select(kind.lessThan(4.5), ringed, pool)),
      ),
    ),
  );
  const isEmote = kind.greaterThan(KIND.emote - 0.5);
  const alpha = select(isEmote, picture.a, shape).mul(colour.a);
  // Its colours are ready for the screen: no tone mapping here.
  const rgb = select(isEmote, picture.rgb.pow(vec3(1 / 2.2)), colour.rgb);
  return vec4(rgb.mul(alpha), alpha.mul(look.w.oneMinus()));
})();
/** Paints the signs; the letters need the font to be there. */
export function loadEmotes(): void {
  sheet.image = drawEmotes();
  sheet.needsUpdate = true;
}

interface Sprite {
  x: number;
  y: number;
  z: number;
  size: number;
  colour: readonly [number, number, number];
  alpha?: number;
  kind?: number;
  spin?: number;
  aspect?: number;
  /** 1 adds light, 0 covers. */
  glow?: number;
}

type Rgb = readonly [number, number, number];
export const rgb = (colour: string): Rgb => {
  const { r, g, b } = new Color(colour).convertLinearToSRGB();
  return [r, g, b];
};
const WARM = rgb("#ffc270");
const SPARKS = [rgb("#fff0a8"), rgb("#ffb347"), rgb("#ff7a2b")] as const;
const PAPER = ["#ffd23e", "#ff5d7a", "#4fb7f2", "#5fd98a", "#b18cff"].map(rgb);
const DUST = rgb("#e8dcc8");
const STEAM = rgb("#dfe7ff");

/** Something short: how old it is and how it looks at an age from 0 to 1. */
interface Spark {
  age: number;
  life: number;
  draw: (age: number, seconds: number) => Sprite;
}

export class Sprites {
  readonly mesh = new Mesh(new PlaneGeometry(1, 1), material);
  readonly #row: number;
  readonly #live: Spark[] = [];
  #count = 0;

  constructor(floorIndex: number) {
    this.#row = floorIndex;
    this.mesh.userData["row"] = floorIndex;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  get isBusy(): boolean {
    return this.#live.length > 0;
  }

  /** Forgets the last picture and draws what still flies. */
  begin(seconds: number): void {
    this.#count = 0;
    for (const one of this.#live) {
      one.age += seconds;
    }
    for (let i = this.#live.length - 1; i >= 0; i--) {
      const one = this.#live[i] as Spark;
      if (one.age >= one.life) {
        this.#live.splice(i, 1);
      }
    }
  }

  put({
    x,
    y,
    z,
    size,
    colour: [r, g, b],
    alpha = 1,
    kind = KIND.dot,
    spin = 0,
    aspect = 1,
    glow = 0,
  }: Sprite): void {
    if (this.#count >= EACH) {
      return;
    }
    numbers.set(
      [x, y, z, size, r, g, b, alpha, kind, spin, aspect, glow],
      (this.#row * EACH + this.#count) * TEXELS * 4,
    );
    this.#count += 1;
  }

  end(): void {
    for (const { age, life, draw } of this.#live) {
      if (age >= 0) {
        this.put(draw(age / life, age));
      }
    }
    this.mesh.count = this.#count;
    this.mesh.visible = this.#count > 0;
  }

  clear(): void {
    this.#live.length = 0;
  }

  #fly(life: number, draw: Spark["draw"], delay = 0): void {
    if (this.#live.length < 120) {
      this.#live.push({ age: -delay, life, draw });
    }
  }

  // --- what flies -------------------------------------------------------------------------------

  strike(x: number, y: number, z: number): void {
    for (let i = 0; i < 9; i++) {
      const [at, fast] = [Math.random() * 2.6 + 0.3, 26 + Math.random() * 34];
      const [vx, vy, vz] = [Math.cos(at) * fast, Math.sin(at) * fast, (Math.random() - 0.2) * 24];
      const colour = SPARKS[i % 3] as Rgb;
      this.#fly(0.35 + Math.random() * 0.3, (age, t) => ({
        x: x + vx * t,
        y: Math.max(0.4, y + vy * t - 95 * t * t),
        z: z + vz * t,
        size: 1.5 * (1 - age * 0.6),
        aspect: 2.4,
        spin: Math.atan2(vy - 190 * t, vx),
        colour,
        alpha: 1 - age * age,
        glow: 0.7,
      }));
    }
    this.#fly(0.16, (age) => ({
      x,
      y,
      z: z + 2,
      size: 15 * (0.6 + age),
      colour: WARM,
      alpha: 0.8 * (1 - age),
      kind: KIND.pool,
      glow: 1,
    }));
  }

  puff(x: number, y: number, z: number, amount = 7, spread = 1): void {
    for (let i = 0; i < amount; i++) {
      const way = (i / amount) * Math.PI * 2;
      const [dx, dy, big] = [
        Math.cos(way) * 9 * spread,
        Math.abs(Math.sin(way)) * 5 * spread,
        3 + Math.random() * 2.4,
      ];
      this.#fly(0.55 + Math.random() * 0.25, (age) => ({
        x: x + dx * (1 - (1 - age) ** 3),
        y: y + dy * age + 1,
        z: z + Math.sin(way) * 4,
        size: big * (0.5 + age),
        colour: DUST,
        alpha: 0.42 * (1 - age) ** 1.4,
      }));
    }
  }

  confetti(x: number, y: number, z: number): void {
    for (let i = 0; i < 34; i++) {
      const [vx, vy, vz, turn] = [
        (Math.random() - 0.5) * 62,
        38 + Math.random() * 46,
        (Math.random() - 0.3) * 26,
        Math.random() * 9 - 4.5,
      ];
      const colour = PAPER[i % PAPER.length] as Rgb;
      const slow = (t: number) => (1 - Math.exp(-2.2 * t)) / 2.2;
      this.#fly(
        1.5 + Math.random() * 0.8,
        (age, t) => ({
          x: x + vx * slow(t) + Math.sin(t * 7 + i) * 1.2,
          y: Math.max(0.4, y + (vy + 16) * slow(t) - 15 * t * t),
          z: z + vz * slow(t),
          size: 1.9,
          aspect: 0.25 + Math.abs(Math.sin(t * 8 + i)) * 0.9,
          spin: turn * t,
          colour,
          alpha: Math.min(1, (1 - age) * 4),
          kind: KIND.flake,
        }),
        0.28,
      );
    }
  }

  halo(x: number, y: number, z: number, colour = WARM): void {
    this.#fly(0.5, (age) => ({
      x,
      y,
      z,
      size: 10 + 26 * (1 - (1 - age) ** 3),
      colour,
      alpha: 0.9 * (1 - age),
      kind: KIND.ring,
      glow: 0.6,
    }));
  }

  steam(x: number, y: number, z: number, size = 1): void {
    const drift = Math.random() * 6;
    this.#fly(1.7, (age, t) => ({
      x: x + Math.sin(t * 2.4 + drift) * 1.1,
      y: y + 8.5 * age * size,
      z,
      size: (1.4 + age * 2.6) * size,
      colour: STEAM,
      alpha: 0.34 * Math.sin(age * Math.PI),
    }));
  }

  bubble(x: number, y: number, z: number, colour: Rgb): void {
    const [drift, big] = [Math.random() * 6, 0.8 + Math.random() * 0.9];
    this.#fly(1.2 + Math.random() * 0.5, (age, t) => ({
      x: x + Math.sin(t * 5 + drift) * 1.1,
      y: y + 14 * age,
      z,
      size: big * (1 + age * 0.5) * (age > 0.92 ? 1.5 : 1),
      colour,
      alpha: age > 0.92 ? 0.35 : 0.9,
      glow: 0.4,
    }));
  }

  /** A sign beside a robot's head: it springs up, hangs a moment, and is gone. */
  emote(name: Emote, follow: () => { x: number; y: number; z: number }, stay = 1.9): void {
    const kind = KIND.emote + EMOTES.indexOf(name);
    this.#fly(stay, (_age, t) => {
      const { x, y, z } = follow();
      const grow = t < 0.5 ? 1 - Math.exp(-9 * t) * Math.cos(17 * t) : 1;
      const end = Math.max(0, (t - stay + 0.22) / 0.22);
      return {
        x,
        y: y + Math.sin(t * 3.4) * 0.5 + end * 3,
        z,
        size: 13.5 * grow * (1 - end * 0.6),
        spin: Math.sin(t * 5.2) * 0.11 * Math.exp(-t * 0.8),
        colour: [1, 1, 1],
        alpha: 1 - end,
        kind,
      };
    });
  }
}
