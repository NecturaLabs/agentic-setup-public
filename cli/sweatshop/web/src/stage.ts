// The picture: one small stage for each floor, drawn one under the other on the same canvas.
import {
  type BufferGeometry,
  DirectionalLight,
  HemisphereLight,
  LinearSRGBColorSpace,
  Matrix4,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGPURenderer,
} from "three/webgpu";
import { type PetName, petShapes } from "./pets.js";
import { robotShape } from "./robot.js";
import { type FloorPlan, roomShape } from "./room.js";
import { clock, Flock, hasRoom, upload } from "./solid.js";
import { Sprites, TILT, uploadSprites } from "./sprites.js";
import { stationShape } from "./station.js";

export interface Level {
  /** Where it is on the page, in units from the top; `floor` is where the robots stand. */
  top: number;
  floor: number;
  end: number;
  plan: FloorPlan;
  /** How many robots and bays it needs places for. */
  crew: number;
}

export type Detail = "high" | "medium" | "low";
const DETAILS = {
  high: { most: 2, shadow: 1 },
  medium: { most: 1.25, shadow: 0.5 },
  low: { most: 0.85, shadow: 0 },
} as const;

const SPARE = 3; // places for robots that come and go
/** The figures of one floor, by flocks: the room, the crew, their tables and the pets. */
const sizesOf = (crew: number): number[] => [1, crew + SPARE, crew + SPARE, 1, 1, 1];

/** Whether WebGPU runs on a real graphics chip here; drawn by the processor it would be slower than WebGL. */
async function hasGpu(): Promise<boolean> {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  return (
    Boolean(adapter) &&
    !adapter?.info.isFallbackAdapter &&
    !/swiftshader|llvmpipe/iu.test(`${adapter?.info.architecture} ${adapter?.info.description}`)
  );
}

interface Shapes {
  robot: BufferGeometry;
  station: BufferGeometry;
  pets: Record<PetName, BufferGeometry>;
}

/** One floor with everything on it. */
export class Floor {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera();
  readonly sprites: Sprites;
  readonly crew: Flock;
  readonly bays: Flock;
  readonly pets: Record<PetName, Flock>;
  readonly #room: Flock;
  readonly #key: DirectionalLight;
  readonly #rim = new DirectionalLight("#86a2ff", 2.1);
  readonly isDay: boolean;

  constructor(index: number, level: Level, shapes: Shapes, shadow: number) {
    const { plan, crew } = level;
    this.isDay = plan.isDay;
    this.#room = new Flock(roomShape(plan), 1);
    this.#room.bone(0, 0, new Matrix4());
    this.#room.note(0, 0, 1, 1, 1, 1);
    this.#room.mesh.castShadow = false;
    this.crew = new Flock(shapes.robot, crew + SPARE);
    this.bays = new Flock(shapes.station, crew + SPARE);
    this.pets = {
      cat: new Flock(shapes.pets.cat, 1),
      dog: new Flock(shapes.pets.dog, 1),
      parrot: new Flock(shapes.pets.parrot, 1),
    };
    this.sprites = new Sprites(index);

    const sky = new HemisphereLight("#d3d2ff", "#8a5a48", plan.isDay ? 2.7 : 1.45);
    this.#key = new DirectionalLight(plan.isDay ? "#fff3e2" : "#ffe2bd", plan.isDay ? 3.3 : 2.7);
    if (shadow) {
      const { shadow: cast } = this.#key;
      this.#key.castShadow = true;
      cast.mapSize.set(
        Math.min(4096, 2 ** Math.round(Math.log2(plan.wide * 5 * shadow))),
        1024 * shadow,
      );
      cast.radius = 2.4;
      cast.normalBias = 0.35;
      cast.bias = -0.0004;
    }
    this.scene.add(
      sky,
      this.#key,
      this.#key.target,
      this.#rim,
      this.#rim.target,
      this.#room.mesh,
      this.bays.mesh,
      this.crew.mesh,
      ...Object.values(this.pets).map(({ mesh }) => mesh),
      this.sprites.mesh,
    );
    this.#light(plan.wide);
    this.#look(level);
  }

  get flocks(): Flock[] {
    return [this.#room, this.crew, this.bays, ...Object.values(this.pets)];
  }

  /** Whether another level fits here without a new scene, which takes much longer than a new room. */
  suits({ crew, plan }: Level): boolean {
    return crew + SPARE <= this.crew.size && plan.isDay === this.isDay;
  }

  /** Makes another level of it. */
  change(level: Level): void {
    const old = this.#room.mesh.geometry;
    this.#room.mesh.geometry = roomShape(level.plan);
    old.dispose();
    this.#light(level.plan.wide);
    this.#look(level);
  }

  /** The light falls from the upper left, over the whole width. */
  #light(wide: number): void {
    this.#key.position.set(wide / 2 - 75, 215, 95);
    this.#key.target.position.set(wide / 2, 0, 0);
    this.#rim.position.set(wide / 2 + 90, 70, -110);
    this.#rim.target.position.set(wide / 2, 10, 0);
    const half = wide / 2 + 30;
    const { camera } = this.#key.shadow;
    Object.assign(camera, { left: -half, right: half, top: 62, bottom: -46, near: 20, far: 420 });
    camera.updateProjectionMatrix();
  }

  /** The camera stands far off, a little above, so that one unit is one unit on the page where the robots stand. */
  #look({ top, floor, end, plan }: Level): void {
    const high = end - top;
    const far = Math.max(620, plan.wide * 1.25);
    const { camera } = this;
    camera.fov = (2 * Math.atan(high / 2 / far) * 180) / Math.PI;
    camera.aspect = plan.wide / high;
    camera.near = far - 260;
    camera.far = far + 260;
    const y = (floor - (top + end) / 2) / Math.cos(TILT);
    camera.position.set(plan.wide / 2, y + Math.sin(TILT) * far, Math.cos(TILT) * far);
    camera.lookAt(plan.wide / 2, y, 0);
    camera.updateProjectionMatrix();
  }

  free(): void {
    // The library keeps what it made for each thing in a scene until that thing says that it is gone. Shapes and the
    // material go on to other floors, so they never say it.
    this.scene.traverse((one) => one.dispatchEvent({ type: "dispose" } as never));
    for (const flock of this.flocks) {
      flock.free();
    }
    this.#room.mesh.geometry.dispose();
    this.sprites.mesh.geometry.dispose();
    this.#key.shadow.dispose();
  }
}

interface Loop {
  start: () => void;
  stop: () => void;
}

export class Stage {
  readonly #renderer: WebGPURenderer;
  readonly #shapes = { robot: robotShape(), station: stationShape(), pets: petShapes() };
  #detail: Detail = "high";
  #levels: Level[] = [];
  #unit = 1;
  #size = "";
  floors: Floor[] = [];

  private constructor(renderer: WebGPURenderer) {
    this.#renderer = renderer;
  }

  /**
   * The stage on `canvas`, on WebGPU or else WebGL 2; null when the browser can do neither. `lost` is called when the
   * graphics chip was reset and everything on it is gone.
   */
  static async open(canvas: HTMLCanvasElement, lost: () => void): Promise<Stage | null> {
    try {
      const renderer = new WebGPURenderer({
        canvas,
        antialias: true,
        alpha: false,
        forceWebGL: !(await hasGpu()),
      });
      // The materials turn their colours into the screen's themselves, so nothing is drawn twice.
      renderer.toneMapping = NoToneMapping;
      renderer.outputColorSpace = LinearSRGBColorSpace;
      await renderer.init();
      renderer.onDeviceLost = lost;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = PCFShadowMap;
      renderer.autoClear = false;
      renderer.frameAutoUpdate = false;
      // The library runs a loop of its own, as often as the screen can. draw() does its work, so it never has to start.
      const { _animation: loop } = renderer as unknown as { _animation?: Loop };
      loop?.stop();
      Object.assign(loop ?? {}, { start: () => undefined });
      renderer.setClearColor("#1c1430");
      return new Stage(renderer);
    } catch (reason) {
      console.warn("No 3D here, so the sweatshop shows words only.", reason);
      return null;
    }
  }

  /** "WebGPU" or "WebGL 2". */
  get engine(): string {
    return "isWebGPUBackend" in this.#renderer.backend ? "WebGPU" : "WebGL 2";
  }

  /** Where a point of a floor is on the page, in pixels. */
  at(row: number, x: number, y: number, z: number): { x: number; y: number } | null {
    const [level, floor] = [this.#levels[row], this.floors[row]];
    if (!level || !floor) {
      return null;
    }
    floor.camera.updateMatrixWorld();
    const seen = new Vector3(x, y, z).project(floor.camera);
    const [wide, high] = [level.plan.wide * this.#unit, (level.end - level.top) * this.#unit];
    return { x: ((seen.x + 1) / 2) * wide, y: level.top * this.#unit + ((1 - seen.y) / 2) * high };
  }

  build(levels: Level[], unit: number, width: number, height: number, detail: Detail): void {
    const { most, shadow } = DETAILS[detail];
    // Setting a size empties the picture, even when it is the same size.
    const size = [Math.min(devicePixelRatio || 1, most), width, height] as const;
    if (String(size) !== this.#size) {
      this.#size = String(size);
      this.#renderer.setPixelRatio(size[0]);
      this.#renderer.setSize(width, height, false);
    }
    const isSame =
      detail === this.#detail &&
      this.floors.length === levels.length &&
      JSON.stringify(levels) === JSON.stringify(this.#levels);
    this.#unit = unit;
    if (isSame) {
      return;
    }
    const isKept = (floor: Floor, i: number): boolean =>
      detail === this.#detail && levels[i] !== undefined && floor.suits(levels[i]);
    const stay = this.floors.map((floor, i) => (isKept(floor, i) ? floor : null));
    const left = this.floors.filter((_, i) => !stay[i]).flatMap((floor) => floor.flocks);
    const fresh = levels.filter((_, i) => !stay[i]).flatMap(({ crew }) => sizesOf(crew));
    // Floors that stay may leave too little room between them for the others; then all are made anew.
    const kept = hasRoom(fresh, left) ? stay : stay.map(() => null);
    for (const [i, floor] of this.floors.entries()) {
      if (!kept[i]) {
        floor.free();
      }
    }
    this.floors = levels.map((level, i) => {
      const floor = kept[i];
      if (!floor) {
        return new Floor(i, level, this.#shapes, shadow);
      }
      if (JSON.stringify(level) !== JSON.stringify(this.#levels[i])) {
        floor.change(level);
      }
      return floor;
    });
    this.#levels = levels;
    this.#detail = detail;
  }

  draw(seconds: number): void {
    clock.value = seconds % 1000;
    upload();
    uploadSprites();
    const renderer = this.#renderer;
    renderer.updateFrame();
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const [i, { top, end, plan }] of this.#levels.entries()) {
      const floor = this.floors[i] as Floor;
      const u = this.#unit;
      const box = [0, top * u, plan.wide * u, (end - top) * u] as const;
      renderer.setViewport(...box);
      renderer.setScissor(...box);
      renderer.render(floor.scene, floor.camera);
    }
  }
}
