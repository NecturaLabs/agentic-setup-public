// The small signs that pop up beside a robot: drawn once, side by side, into one picture.
export const EMOTES = [
  "idea",
  "done",
  "failed",
  "heart",
  "call",
  "question",
  "sleep",
  "music",
  "star",
  "sweat",
  "coffee",
  "hello",
  "trophy",
  "fire",
  "parcel",
  "spark",
] as const;
export type Emote = (typeof EMOTES)[number];

const CELL = 128;
const SIDE = 4;
const INK = "#1c1f3a";

type Pen = CanvasRenderingContext2D;
/** Each is drawn around the middle of a square from -50 to 50. */
const drawings: Record<Emote, (pen: Pen) => void> = {
  idea(pen) {
    path(pen, "#ffd23e", () => {
      pen.arc(0, -10, 27, Math.PI * 0.82, Math.PI * 2.18);
      pen.lineTo(11, 20);
      pen.lineTo(-11, 20);
      pen.closePath();
    });
    path(pen, "#d8def2", () => pen.roundRect(-11, 21, 22, 15, 6));
    line(pen, "#ffffff", 7, [
      [-13, -14],
      [-6, -22],
    ]);
    for (const at of [-2.5, -1.95, -1.19, -0.64]) {
      line(pen, "#ffd23e", 7, [
        [Math.cos(at) * 37, -10 + Math.sin(at) * 37],
        [Math.cos(at) * 45, -10 + Math.sin(at) * 45],
      ]);
    }
  },
  done(pen) {
    disc(pen, "#2fc96b");
    line(pen, "#ffffff", 12, [
      [-17, 1],
      [-5, 14],
      [18, -13],
    ]);
  },
  failed(pen) {
    disc(pen, "#ff5247");
    line(pen, "#ffffff", 12, [
      [-13, -13],
      [13, 13],
    ]);
    line(pen, "#ffffff", 12, [
      [13, -13],
      [-13, 13],
    ]);
  },
  heart(pen) {
    path(pen, "#ff4f86", () => {
      pen.moveTo(0, 34);
      pen.bezierCurveTo(-52, 0, -36, -42, 0, -16);
      pen.bezierCurveTo(36, -42, 52, 0, 0, 34);
    });
    line(pen, "#ffc2d6", 7, [
      [-22, -9],
      [-17, -16],
    ]);
  },
  call(pen) {
    path(pen, "#ffd23e", () => pen.roundRect(-11, -42, 22, 52, 10));
    path(pen, "#ffd23e", () => pen.arc(0, 29, 12, 0, 7));
  },
  question(pen) {
    letter(pen, "?", "#66d9ff", 92);
  },
  sleep(pen) {
    pen.save();
    pen.translate(-12, 12);
    letter(pen, "Z", "#c3c9ff", 62);
    pen.restore();
    pen.translate(24, -22);
    letter(pen, "z", "#c3c9ff", 48);
  },
  music(pen) {
    path(pen, "#c59bff", () => {
      pen.ellipse(-17, 24, 13, 10, -0.3, 0, 7);
      pen.moveTo(32, 14);
      pen.ellipse(20, 15, 13, 10, -0.3, 0, 7);
    });
    line(pen, INK, 17, [
      [-7, 22],
      [-7, -26],
      [30, -35],
      [30, 12],
    ]);
    line(pen, "#c59bff", 8, [
      [-7, 22],
      [-7, -26],
      [30, -35],
      [30, 12],
    ]);
  },
  star(pen) {
    path(pen, "#ffd23e", () => {
      for (let i = 0; i < 10; i++) {
        const [r, at] = [i % 2 ? 18 : 41, (i * Math.PI) / 5 - Math.PI / 2];
        pen.lineTo(Math.cos(at) * r, 3 + Math.sin(at) * r);
      }
      pen.closePath();
    });
  },
  sweat(pen) {
    path(pen, "#5cc8ff", () => {
      pen.moveTo(0, -38);
      pen.bezierCurveTo(12, -14, 25, 0, 25, 14);
      pen.arc(0, 14, 25, 0, Math.PI);
      pen.bezierCurveTo(-25, 0, -12, -14, 0, -38);
    });
    line(pen, "#ffffff", 7, [
      [-11, 14],
      [-8, 23],
    ]);
  },
  coffee(pen) {
    path(pen, "#fff0d8", () => {
      pen.arc(25, 9, 13, -1.6, 1.6);
      pen.arc(25, 9, 5, 1.6, -1.6, true);
    });
    path(pen, "#fff0d8", () => pen.roundRect(-30, -12, 54, 44, [4, 4, 18, 18]));
    line(pen, "#8a5a34", 8, [
      [-22, -5],
      [16, -5],
    ]);
    for (const x of [-16, 4]) {
      line(pen, "#ffffff", 6, [
        [x, -22],
        [x + 5, -29],
        [x, -36],
        [x + 4, -42],
      ]);
    }
  },
  hello(pen) {
    path(pen, "#ffce7a", () => {
      pen.roundRect(-20, -6, 40, 40, 16);
      for (const [x, y] of [
        [-20, -28],
        [-9.5, -38],
        [1, -38],
        [11, -30],
      ] as const) {
        pen.roundRect(x, y, 10, 44, 5);
      }
      pen.roundRect(17, -2, 19, 11, 5);
    });
  },
  trophy(pen) {
    line(pen, INK, 16, [
      [-26, -26],
      [-40, -22],
      [-34, -2],
      [-16, 2],
    ]);
    line(pen, INK, 16, [
      [26, -26],
      [40, -22],
      [34, -2],
      [16, 2],
    ]);
    line(pen, "#ffb01f", 7, [
      [-26, -26],
      [-40, -22],
      [-34, -2],
      [-16, 2],
    ]);
    line(pen, "#ffb01f", 7, [
      [26, -26],
      [40, -22],
      [34, -2],
      [16, 2],
    ]);
    path(pen, "#ffd23e", () => {
      pen.moveTo(-25, -38);
      pen.lineTo(25, -38);
      pen.bezierCurveTo(25, 0, 14, 10, 6, 12);
      pen.lineTo(6, 24);
      pen.lineTo(19, 24);
      pen.lineTo(19, 37);
      pen.lineTo(-19, 37);
      pen.lineTo(-19, 24);
      pen.lineTo(-6, 24);
      pen.lineTo(-6, 12);
      pen.bezierCurveTo(-14, 10, -25, 0, -25, -38);
    });
    line(pen, "#fff6c9", 7, [
      [-13, -27],
      [-11, -13],
    ]);
  },
  fire(pen) {
    path(pen, "#ff7a2b", () => {
      pen.moveTo(2, -44);
      pen.bezierCurveTo(8, -22, 33, -12, 31, 14);
      pen.bezierCurveTo(29, 40, -29, 42, -31, 13);
      pen.bezierCurveTo(-32, -2, -22, -10, -18, -22);
      pen.bezierCurveTo(-10, -14, -8, -10, -6, -6);
      pen.bezierCurveTo(-2, -18, 4, -26, 2, -44);
    });
    pen.fillStyle = "#ffd94a";
    pen.beginPath();
    pen.moveTo(2, -5);
    pen.bezierCurveTo(5, 6, 16, 10, 14, 20);
    pen.bezierCurveTo(12, 34, -14, 34, -15, 19);
    pen.bezierCurveTo(-15, 9, 0, 8, 2, -5);
    pen.fill();
  },
  parcel(pen) {
    path(pen, "#d9964f", () => pen.roundRect(-31, -26, 62, 57, 7));
    line(pen, "#8a5526", 6, [
      [-26, -7],
      [26, -7],
    ]);
    pen.fillStyle = "#fff0d8";
    pen.fillRect(-9, -23, 18, 27);
    line(pen, "#2fc96b", 6, [
      [-5, -11],
      [-1, -6],
      [6, -16],
    ]);
  },
  spark(pen) {
    path(pen, "#fff3b0", () => {
      for (let i = 0; i < 8; i++) {
        const [r, at] = [i % 2 ? 11 : 40, (i * Math.PI) / 4];
        pen.lineTo(Math.cos(at) * r, Math.sin(at) * r);
      }
      pen.closePath();
    });
  },
};

/** A shape with a thick dark edge, so that it reads on any wall. */
function path(pen: Pen, colour: string, draw: () => void): void {
  pen.beginPath();
  draw();
  pen.lineJoin = "round";
  pen.lineWidth = 11;
  pen.strokeStyle = INK;
  pen.stroke();
  pen.fillStyle = colour;
  pen.fill();
}

function line(pen: Pen, colour: string, thick: number, points: [number, number][]): void {
  pen.beginPath();
  for (const [x, y] of points) {
    pen.lineTo(x, y);
  }
  pen.lineCap = "round";
  pen.lineJoin = "round";
  pen.lineWidth = thick;
  pen.strokeStyle = colour;
  pen.stroke();
}

const disc = (pen: Pen, colour: string): void => path(pen, colour, () => pen.arc(0, 0, 37, 0, 7));

function letter(pen: Pen, text: string, colour: string, size: number): void {
  pen.font = `700 ${size}px Atkinson, sans-serif`;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.lineJoin = "round";
  pen.lineWidth = 14;
  pen.strokeStyle = INK;
  pen.strokeText(text, 0, 4);
  pen.lineWidth = 3;
  pen.strokeStyle = colour;
  pen.strokeText(text, 0, 4);
  pen.fillStyle = colour;
  pen.fillText(text, 0, 4);
}

/** All of them in one picture, four by four. */
export function drawEmotes(): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = CELL * SIDE;
  sheet.height = CELL * SIDE;
  const pen = sheet.getContext("2d");
  if (!pen) {
    return sheet;
  }
  for (const [i, name] of EMOTES.entries()) {
    pen.save();
    pen.translate(((i % SIDE) + 0.5) * CELL, (Math.floor(i / SIDE) + 0.5) * CELL);
    drawings[name](pen);
    pen.restore();
  }
  return sheet;
}
