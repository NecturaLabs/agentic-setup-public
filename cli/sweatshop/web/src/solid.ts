// Everything solid is drawn with one material. The matrices of all bones, and a few numbers for each figure, lie in one
// small texture, so a whole row of robots is a single draw.

import {
  abs,
  attribute,
  dot,
  exp,
  Fn,
  float,
  floor,
  fract,
  fwidth,
  hash,
  If,
  instanceIndex,
  int,
  ivec2,
  length,
  max,
  min,
  mix,
  normalGeometry,
  normalize,
  normalLocal,
  normalView,
  output,
  positionGeometry,
  positionViewDirection,
  reflect,
  renderOutput,
  select,
  sin,
  smoothstep,
  step,
  textureLoad,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import {
  type BufferGeometry,
  DataTexture,
  FloatType,
  type Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  NearestFilter,
  NeutralToneMapping,
  type Node,
  RGBAFormat,
  SRGBColorSpace,
} from "three/webgpu";
import { SPECIAL } from "./kit.js";

/** The most bones a figure has, and the four-number notes behind them. */
export const BONES = 44;
const NOTES = 5;
const WIDE = BONES * 3 + NOTES;
/**
 * How many figures there can be at once: two for each robot, of which there are 40 at most, and ten more for each of
 * seven floors. All of it goes to the graphics card for each picture.
 */
const FIGURES = 160;

const numbers = new Float32Array(WIDE * FIGURES * 4);
const memory = new DataTexture(numbers, WIDE, FIGURES, RGBAFormat, FloatType);
memory.minFilter = NearestFilter;
memory.magFilter = NearestFilter;

const free = Array.from({ length: FIGURES }, (_, i) => FIGURES - 1 - i);

/** Sends what changed to the graphics card. */
export function upload(): void {
  memory.needsUpdate = true;
}

/** Several figures of the same shape, one draw. Their places in the texture follow each other. */
export class Flock {
  readonly mesh: Mesh;
  readonly first: number;
  readonly size: number;

  constructor(shape: BufferGeometry, size: number) {
    this.size = size;
    this.first = take(size);
    this.mesh = new Mesh(shape, material);
    this.mesh.count = size;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.userData["first"] = this.first;
  }

  bone(figure: number, bone: number, { elements: e }: Matrix4): void {
    let at = ((this.first + figure) * WIDE + bone * 3) * 4;
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < 4; column++) {
        numbers[at] = e[column * 4 + row] as number;
        at += 1;
      }
    }
  }

  /** Puts all bones of `figure` where those of another one are, moved by `x` and `z`. */
  copy(figure: number, from: Flock, other: number, x: number, z: number): void {
    const to = (this.first + figure) * WIDE * 4;
    const start = (from.first + other) * WIDE * 4;
    numbers.copyWithin(to, start, start + BONES * 12);
    for (let at = to; at < to + BONES * 12; at += 12) {
      numbers[at + 3] = (numbers[at + 3] as number) + x;
      numbers[at + 11] = (numbers[at + 11] as number) + z;
    }
  }

  /** Where all bones of `figure` are now. */
  keep(figure: number): Float32Array {
    const at = (this.first + figure) * WIDE * 4;
    return numbers.slice(at, at + BONES * 12);
  }

  /** Draws `figure` back by `share` to where it was. */
  mix(figure: number, was: Float32Array, share: number): void {
    const to = (this.first + figure) * WIDE * 4;
    for (const [i, before] of was.entries()) {
      const now = numbers[to + i] as number;
      numbers[to + i] = now + (before - now) * share;
    }
  }

  /** A bone without size is not seen. */
  hide(figure: number, bone: number): void {
    const at = ((this.first + figure) * WIDE + bone * 3) * 4;
    numbers.fill(0, at, at + 12);
  }

  note(figure: number, note: number, x: number, y: number, z: number, w: number): void {
    numbers.set([x, y, z, w], ((this.first + figure) * WIDE + BONES * 3 + note) * 4);
  }

  free(): void {
    this.mesh.removeFromParent();
    for (let i = 0; i < this.size; i++) {
      free.push(this.first + i);
    }
    free.sort((a, b) => b - a);
  }
}

/** Where the first run of `size` places starts in `sorted`, or -1. */
const runOf = (sorted: readonly number[], size: number): number =>
  sorted.findIndex((place, i) => sorted[i + size - 1] === place + size - 1);

/** Whether flocks of these sizes have room once those of `left` are gone. */
export function hasRoom(sizes: readonly number[], left: readonly Flock[]): boolean {
  const gone = left.flatMap(({ first, size }) => Array.from({ length: size }, (_, i) => first + i));
  const sorted = [...free, ...gone].sort((a, b) => a - b);
  return sizes.every((size) => {
    const start = runOf(sorted, size);
    if (start >= 0) {
      sorted.splice(start, size);
    }
    return start >= 0;
  });
}

/** The first run of `size` places that nobody has. */
function take(size: number): number {
  const sorted = free.toSorted((a, b) => a - b);
  const start = runOf(sorted, size);
  const first = sorted[start];
  if (first === undefined) {
    throw new Error("more figures than the sweatshop has places for");
  }
  const taken = new Set(sorted.slice(start, start + size));
  free.splice(0, free.length, ...free.filter((place) => !taken.has(place)));
  return first;
}

// --- the material -------------------------------------------------------------------------------

/** Whatever is higher than this hangs. */
const LOW = 62;

export const clock = uniform(0);

const material = new MeshStandardNodeMaterial();
const first = uniform(0).onObjectUpdate(({ object }) => (object?.userData["first"] as number) ?? 0);
const figure = int(instanceIndex).add(int(first));
const texel = (at: Node<"int">) => textureLoad(memory, ivec2(at, figure));
const note = (at: number) => varying(texel(int(BONES * 3 + at)));

const tone = varying(attribute<"vec3">("tone", "vec3"));
const finish = varying(attribute<"vec4">("finish", "vec4"));
const at = varying(positionGeometry);
/** Suit and brightness; then what it means depends on the figure. */
const [suit, a, b, c, d] = [note(0), note(1), note(2), note(3), note(4)];

material.positionNode = Fn(() => {
  const bone = int(attribute<"float">("bone", "float")).mul(3);
  const [x, y, z] = [texel(bone).toVar(), texel(bone.add(1)).toVar(), texel(bone.add(2)).toVar()];
  // Most things follow one bone. A skin is pulled by up to three, so that it bends without a break.
  const skin = attribute<"vec4">("skin", "vec4");
  If(skin.y.greaterThan(0.002), () => {
    const [second, third] = [int(skin.x).mul(3), int(skin.z).mul(3)];
    const own = float(1).sub(skin.y).sub(skin.w);
    for (const [i, row] of [x, y, z].entries()) {
      row.assign(
        row
          .mul(own)
          .add(texel(second.add(i)).mul(skin.y))
          .add(texel(third.add(i)).mul(skin.w)),
      );
    }
  });
  const n = normalGeometry;
  normalLocal.assign(normalize(vec3(dot(x.xyz, n), dot(y.xyz, n), dot(z.xyz, n)).add(1e-6)));
  const p = vec4(positionGeometry, 1);
  return vec3(dot(x, p), dot(y, p), dot(z, p));
})();

const isKind = (kind: number) => abs(finish.w.sub(kind)).lessThan(0.5);
const base = tone.mul(mix(vec3(1), suit.rgb, finish.x));
material.colorNode = base.mul(suit.a);
material.roughnessNode = finish.y;
material.metalnessNode = finish.z;

// What hangs from the ceiling would throw its shadow high on the wall, over nothing: it is left out.
material.castShadowPositionNode = Fn(() => {
  const p = (material.positionNode as Node<"vec3">).toVar();
  return select(p.y.greaterThan(LOW), vec3(0), p);
})();

/** One eye: a rounded box that can bend into a glad arch, cut by a brow. */
const eye = Fn(([p, side]: [Node<"vec2">, Node<"float">]) => {
  const size = a.xy;
  const round = min(size.x, size.y).mul(0.98);
  const q = abs(p).sub(size).add(round);
  const open = length(max(q, 0))
    .add(min(max(q.x, q.y), 0))
    .sub(round);
  const arch = max(abs(length(p.add(vec2(0, 1.5))).sub(2.2)).sub(0.62), p.y.negate().sub(0.9));
  const brow = dot(p.sub(vec2(0, b.z)), normalize(vec2(side.mul(b.y), 1)));
  return max(mix(open, arch, b.x), brow);
});

const VISOR_AT = 7.2;
const light = Fn(() => {
  const sum = vec3(0).toVar();
  const soft = fwidth(at.y).mul(1.2).add(0.02).toVar();
  // Soft boxes over the bench, seen in everything that shines.
  const r = reflect(positionViewDirection.negate(), normalView);
  const shine = float(1).sub(finish.y);
  const box = smoothstep(0.72, 0.86, dot(r, normalize(vec3(-0.5, 0.75, 0.5))));
  const strip = smoothstep(0.86, 0.94, dot(r, normalize(vec3(0.8, 0.35, 0.35))));
  const edge = float(1)
    .sub(max(dot(normalView, positionViewDirection), 0))
    .pow(3);
  sum.addAssign(
    vec3(1, 0.93, 0.82)
      .mul(box.mul(0.62).add(strip.mul(0.3)))
      .mul(shine.mul(shine)),
  );
  // A made-up room for metal to mirror: warm lamps above, a dim floor below.
  const seen = mix(vec3(0.16, 0.1, 0.12), vec3(1.15, 0.98, 0.86), smoothstep(-0.25, 0.75, r.y)).add(
    vec3(0.5, 0.55, 0.8).mul(smoothstep(0.35, 0, abs(r.y.sub(0.1)))),
  );
  sum.addAssign(base.mul(seen).mul(finish.z).mul(0.62));
  sum.addAssign(vec3(0.42, 0.5, 1).mul(edge).mul(shine).mul(0.34));

  If(isKind(SPECIAL.visor), () => {
    const noise = hash(floor(at.y.mul(2)).add(floor(clock.mul(9)).mul(17))).sub(0.5);
    const p = at.xy
      .sub(vec2(0, VISOR_AT))
      .sub(a.zw)
      .add(vec2(noise.mul(c.x).mul(5), 0));
    const far = min(
      eye(p.add(vec2(3.7, 0)), float(1)),
      eye(p.sub(vec2(3.7, 0)), float(-1)),
    ).toVar();
    const on = smoothstep(soft, soft.negate(), far);
    const halo = exp(max(far, 0).mul(-1.1)).mul(0.3);
    const lines = sin(at.y.mul(9)).mul(0.07).add(0.93);
    sum.addAssign(d.rgb.mul(on.mul(1.9).mul(lines).add(halo)).mul(b.w).mul(step(0.4, at.z)));
  });
  If(isKind(SPECIAL.screen), () => {
    // Lines of made-up code, no words: a few round bars that scroll while somebody writes.
    const ROWS = 6;
    const x = at.x.add(9).toVar();
    const y = float(6)
      .sub(at.y)
      .add(a.w.mul(12 / ROWS))
      .div(12 / ROWS)
      .toVar();
    const row = floor(y);
    const high = fract(y)
      .sub(0.5)
      .mul(12 / ROWS)
      .toVar();
    const soft = fwidth(at.x).add(fwidth(at.y)).mul(0.75).add(0.01).toVar();
    const bar = (from: Node<"float">, to: Node<"float">) => {
      const past = max(
        abs(x.sub(from.add(to).mul(0.5)))
          .sub(to.sub(from).mul(0.5))
          .add(0.42),
        0,
      );
      return smoothstep(soft, soft.negate(), length(vec2(past, high)).sub(0.42));
    };
    const start = floor(hash(row.add(a.z)).mul(3))
      .mul(1.5)
      .add(1.6)
      .toVar();
    const middle = start.add(hash(row.add(11)).mul(2.6).add(2)).toVar();
    const end = middle.add(1).add(hash(row.mul(3).add(a.z).add(5)).mul(5).add(2.2));
    const hue = hash(row.mul(7).add(2));
    const colour = mix(
      vec3(0.25, 0.75, 1),
      mix(vec3(1, 0.62, 0.2), vec3(0.62, 0.45, 1), step(0.66, hue)),
      step(0.4, hue),
    );
    const bright = mix(0.34, 1.1, a.y);
    const face = vec3(0.012, 0.03, 0.075)
      .add(colour.mul(bar(start, middle)).mul(bright))
      .add(
        vec3(0.62, 0.74, 1)
          .mul(bar(middle.add(1), end))
          .mul(bright),
      );
    sum.addAssign(face.mul(mix(0.12, 1, a.x)));
  });
  If(isKind(SPECIAL.hot), () => {
    sum.addAssign(vec3(1.9, 0.5, 0.08).mul(b.x));
  });
  If(isKind(SPECIAL.bulb), () => {
    sum.addAssign(vec3(1.5, 1.15, 0.66).mul(b.y));
  });
  If(isKind(SPECIAL.liquid), () => {
    sum.addAssign(c.rgb.mul(b.z.mul(0.75).add(0.2)));
  });
  If(isKind(SPECIAL.glow), () => {
    sum.addAssign(base.mul(1.05));
  });
  If(isKind(SPECIAL.badge), () => {
    sum.addAssign(base.mul(0.4));
  });
  If(isKind(SPECIAL.tint), () => {
    sum.addAssign(d.rgb.mul(d.a));
  });
  return sum;
});
material.emissiveNode = light();
// The colours are made ready for the screen here, which saves a pass over the whole picture.
material.outputNode = renderOutput(output, NeutralToneMapping, SRGBColorSpace);
