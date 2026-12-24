// Shapes, cast together into one geometry whose every point knows its bone and its surface.

import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import {
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  LatheGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from "three/webgpu";

/** What the shader does with a surface besides lighting it. */
export const SPECIAL = {
  none: 0,
  visor: 1,
  screen: 2,
  hot: 3,
  bulb: 4,
  liquid: 5,
  glow: 6,
  tint: 7,
  badge: 8,
} as const;

export interface Surface {
  /** How much of the suit's own colour it takes. */
  suit?: number;
  rough?: number;
  metal?: number;
  special?: number;
  /** How light it stays where little light gets in, from 0 to 1. */
  open?: number;
  /** Its colour at the top, when it changes with the height. */
  top?: string;
  /** Its second and third colour, for a model that tells where they are. */
  marks?: [string, string];
}

export const MATTE: Surface = { rough: 0.88 };
export const SATIN: Surface = { rough: 0.38 };
export const METAL: Surface = { rough: 0.3, metal: 0.8 };
export const SUIT: Surface = { rough: 0.32, suit: 1 };
export const GLOW: Surface = { special: SPECIAL.glow };

export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  scale?: [number, number, number];
}

/** Shapes that were made before: a room has hundreds of parts, most of them alike. */
const made = new Map<string, BufferGeometry>();
const MOST_MADE = 1500;

function once(name: string, sizes: number[], make: () => BufferGeometry): BufferGeometry {
  const key = `${name} ${sizes.join(" ")}`;
  const known = made.get(key);
  if (known) {
    return known;
  }
  if (made.size >= MOST_MADE) {
    made.clear();
  }
  const shape = welded(make());
  made.set(key, shape);
  return shape;
}

/** Its points without doubles, in a plain geometry: a copy of any other kind is first built anew by three.js. */
function welded(shape: BufferGeometry): BufferGeometry {
  const plain = new BufferGeometry().copy(shape);
  plain.deleteAttribute("uv");
  const whole = mergeVertices(plain, 1e-3);
  whole.userData["isWelded"] = true;
  return whole;
}

export const block = (w: number, h: number, d: number, round = 0.6, steps = 2): BufferGeometry =>
  once("block", [w, h, d, round, steps], () => new RoundedBoxGeometry(w, h, d, steps, round));
export const ball = (r: number, wide = 18, high = 12): BufferGeometry =>
  once("ball", [r, wide, high], () => new SphereGeometry(r, wide, high));
export const rod = (r: number, long: number, end = r, sides = 16): BufferGeometry =>
  once("rod", [r, long, end, sides], () => new CylinderGeometry(end, r, long, sides));
export const pill = (r: number, long: number): BufferGeometry =>
  once("pill", [r, long], () => new CapsuleGeometry(r, long, 4, 12));
export const ring = (r: number, thick: number, arc = Math.PI * 2): BufferGeometry =>
  once("ring", [r, thick, arc], () => new TorusGeometry(r, thick, 8, 24, arc));
/** Turned around its height from [radius, height] pairs. */
export const turned = (points: [number, number][], sides = 24): BufferGeometry =>
  new LatheGeometry(
    points.map(([r, y]) => new Vector2(r, y)),
    sides,
  );

export class Kit {
  readonly #parts: BufferGeometry[] = [];

  add(
    shape: BufferGeometry,
    colour: string,
    at: Place = {},
    surface: Surface = MATTE,
    bone = 0,
  ): this {
    const solid = (shape.userData["isWelded"] ? shape : welded(shape)).clone();
    if (at.scale) {
      solid.scale(...at.scale);
    }
    if (at.rx) {
      solid.rotateX(at.rx);
    }
    if (at.rz) {
      solid.rotateZ(at.rz);
    }
    if (at.ry) {
      solid.rotateY(at.ry);
    }
    solid.translate(at.x ?? 0, at.y ?? 0, at.z ?? 0);
    const count = solid.getAttribute("position").count;
    const { suit = 0, rough = 0.88, metal = 0, special = SPECIAL.none, top } = surface;
    const low = new Color(colour);
    solid.setAttribute("tone", fill(count, low.toArray()));
    if (top) {
      fade(solid, low, new Color(top));
    }
    mark(solid, surface.marks);
    darken(solid, surface.open ?? 0.3);
    solid.setAttribute("finish", fill(count, [suit, rough, metal, special]));
    if (!solid.hasAttribute("skin")) {
      solid.setAttribute("bone", fill(count, [bone]));
      solid.setAttribute("skin", fill(count, [0, 0, 0, 0]));
    }
    this.#parts.push(solid);
    return this;
  }

  cast(): BufferGeometry {
    return mergeGeometries(this.#parts);
  }
}

function fill(count: number, values: number[]): BufferAttribute {
  const all = new Float32Array(count * values.length);
  for (let i = 0; i < count; i++) {
    all.set(values, i * values.length);
  }
  return new BufferAttribute(all, values.length);
}

/** Paints the second and the third colour where its model tells. */
function mark(shape: BufferGeometry, colours: [string, string] | undefined): void {
  if (!shape.hasAttribute("marks")) {
    return;
  }
  if (colours) {
    const [marks, tone] = [shape.getAttribute("marks"), shape.getAttribute("tone")];
    const [second, third] = colours.map((colour) => new Color(colour)) as [Color, Color];
    const mixed = new Color();
    for (let i = 0; i < marks.count; i++) {
      mixed.fromBufferAttribute(tone as BufferAttribute, i);
      mixed.lerp(second, marks.getX(i)).lerp(third, marks.getY(i));
      tone.setXYZ(i, mixed.r, mixed.g, mixed.b);
    }
  }
  shape.deleteAttribute("marks");
}

/** Darkens it where little light gets in, as far as its model tells. */
function darken(shape: BufferGeometry, least: number): void {
  if (!shape.hasAttribute("shade")) {
    return;
  }
  const shade = shape.getAttribute("shade");
  const tone = shape.getAttribute("tone");
  for (let i = 0; i < shade.count; i++) {
    const open = least + (1 - least) * shade.getX(i);
    tone.setXYZ(i, tone.getX(i) * open, tone.getY(i) * open, tone.getZ(i) * open);
  }
  shape.deleteAttribute("shade");
}

/** Colours a shape from `low` at its foot to `high` at its top. */
function fade(shape: BufferGeometry, low: Color, high: Color): void {
  shape.computeBoundingBox();
  const { min, max } = shape.boundingBox as { min: { y: number }; max: { y: number } };
  const place = shape.getAttribute("position");
  const tone = shape.getAttribute("tone");
  const mixed = new Color();
  for (let i = 0; i < place.count; i++) {
    mixed.lerpColors(low, high, (place.getY(i) - min.y) / Math.max(1e-6, max.y - min.y));
    tone.setXYZ(i, mixed.r, mixed.g, mixed.b);
  }
}
