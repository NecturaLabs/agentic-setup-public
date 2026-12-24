// The parts modelled in Blender by ../../models/robot.py: their places, normals, and how open each point lies.
import { BufferAttribute, BufferGeometry } from "three/webgpu";
import text from "./models.txt" with { type: "text" };

const STEP = 1 / 1024;

export type Joints = Record<string, [number, number, number]>;

interface Part {
  name: string;
  points: number;
  /** How many faces there are of each kind; on a chest the suit, the floor of the cut mark, and its walls. */
  faces: number[];
  /** Set when each of its points tells how much of a second and a third colour it takes. */
  marks?: 1;
  /** Of a skin over a skeleton: where each bone begins and ends while it stands at rest. */
  rest?: Joints;
  ends?: Joints;
  at: number;
}

const bytes = Uint8Array.from(atob(text.trim()), (letter) => letter.charCodeAt(0));
const view = new DataView(bytes.buffer);

const sizeOf = ({ marks, rest }: Omit<Part, "at">): number => 10 + (marks ? 2 : 0) + (rest ? 6 : 0);

function contents(): Map<string, Part> {
  const long = view.getUint32(0, true);
  const parts = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + long))) as Omit<
    Part,
    "at"
  >[];
  let at = 4 + long;
  const all = new Map<string, Part>();
  for (const part of parts) {
    all.set(part.name, { ...part, at });
    at += part.points * sizeOf(part) + part.faces.reduce((sum, count) => sum + count, 0) * 6;
  }
  return all;
}
const parts = contents();

/** The skeleton of a skin, at rest. */
export function skeletonOf(name: string): { rest: Joints; ends: Joints } {
  const { rest, ends } = parts.get(name) ?? {};
  if (!(rest && ends)) {
    throw new Error(`${name} has no skeleton`);
  }
  return { rest, ends };
}

/** A part, or only its faces of one kind; `isMirrored` turns a left one into a right one. */
export function model(
  name: string,
  { kind, isMirrored = false }: { kind?: number; isMirrored?: boolean } = {},
): BufferGeometry {
  const part = parts.get(name);
  if (!part) {
    throw new Error(`no model is called ${name}`);
  }
  const { points, faces, marks, rest, at } = part;
  const behind = at + points * sizeOf(part);
  const [places, normals, shades] = [
    new Float32Array(points * 3),
    new Float32Array(points * 3),
    new Float32Array(points),
  ];
  const way = isMirrored ? -1 : 1;
  for (let i = 0; i < points; i++) {
    const normal = at + points * 6 + i * 4;
    for (const axis of [0, 1, 2]) {
      const sign = axis ? 1 : way;
      places[i * 3 + axis] = view.getInt16(at + (i * 3 + axis) * 2, true) * STEP * sign;
      normals[i * 3 + axis] = (view.getInt8(normal + axis) / 127) * sign;
    }
    shades[i] = view.getUint8(normal + 3) / 255;
  }
  const before =
    kind === undefined ? 0 : faces.slice(0, kind).reduce((sum, count) => sum + count, 0);
  const count =
    kind === undefined ? faces.reduce((sum, some) => sum + some, 0) : (faces[kind] ?? 0);
  const index = new Uint16Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [a, b, c] = [0, 1, 2].map((n) =>
      view.getUint16(behind + ((before + i) * 3 + n) * 2, true),
    ) as [number, number, number];
    index.set(isMirrored ? [a, c, b] : [a, b, c], i * 3);
  }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new BufferAttribute(places, 3));
  shape.setAttribute("normal", new BufferAttribute(normals, 3));
  shape.setAttribute("shade", new BufferAttribute(shades, 1));
  if (marks) {
    const second = new Float32Array(points * 2);
    for (let i = 0; i < points * 2; i++) {
      second[i] = view.getUint8(at + points * 10 + i) / 255;
    }
    shape.setAttribute("marks", new BufferAttribute(second, 2));
  }
  if (rest) {
    // Three bones and how strongly each pulls; the first goes into the attribute that every shape has.
    const pulls = Array.from({ length: points * 6 }, (_, i) =>
      view.getUint8(at + points * (marks ? 12 : 10) + i),
    );
    const [bone, skin] = [new Float32Array(points), new Float32Array(points * 4)];
    for (let i = 0; i < points; i++) {
      const [a = 0, , b = 0, more = 0, c = 0, most = 0] = pulls.slice(i * 6, i * 6 + 6);
      bone[i] = a;
      skin.set([b, more / 255, c, most / 255], i * 4);
    }
    shape.setAttribute("bone", new BufferAttribute(bone, 1));
    shape.setAttribute("skin", new BufferAttribute(skin, 4));
  }
  shape.setIndex(new BufferAttribute(index, 1));
  return shape;
}
