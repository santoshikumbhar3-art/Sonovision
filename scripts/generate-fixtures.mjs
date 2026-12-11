import fs from "fs";
import path from "path";
import zlib from "zlib";

const OUT_DIR = path.join(process.cwd(), "public", "test-fixtures");
fs.mkdirSync(OUT_DIR, { recursive: true });

// Minimal 5x7 bitmap font (uppercase + digits + basic math symbols)
const FONT = {
  A: ["01110","10001","10001","11111","10001","10001","10001"],
  B: ["11110","10001","10001","11110","10001","10001","11110"],
  C: ["01110","10001","10000","10000","10000","10001","01110"],
  D: ["11110","10001","10001","10001","10001","10001","11110"],
  E: ["11111","10000","10000","11110","10000","10000","11111"],
  F: ["11111","10000","10000","11110","10000","10000","10000"],
  G: ["01110","10001","10000","10111","10001","10001","01110"],
  H: ["10001","10001","10001","11111","10001","10001","10001"],
  I: ["01110","00100","00100","00100","00100","00100","01110"],
  J: ["00111","00010","00010","00010","10010","10010","01100"],
  K: ["10001","10010","10100","11000","10100","10010","10001"],
  L: ["10000","10000","10000","10000","10000","10000","11111"],
  M: ["10001","11011","10101","10101","10001","10001","10001"],
  N: ["10001","11001","10101","10011","10001","10001","10001"],
  O: ["01110","10001","10001","10001","10001","10001","01110"],
  P: ["11110","10001","10001","11110","10000","10000","10000"],
  Q: ["01110","10001","10001","10001","10101","10010","01101"],
  R: ["11110","10001","10001","11110","10100","10010","10001"],
  S: ["01111","10000","10000","01110","00001","00001","11110"],
  T: ["11111","00100","00100","00100","00100","00100","00100"],
  U: ["10001","10001","10001","10001","10001","10001","01110"],
  V: ["10001","10001","10001","10001","10001","01010","00100"],
  W: ["10001","10001","10001","10101","10101","11011","10001"],
  X: ["10001","10001","01010","00100","01010","10001","10001"],
  Y: ["10001","10001","01010","00100","00100","00100","00100"],
  Z: ["11111","00001","00010","00100","01000","10000","11111"],
  "0": ["01110","10011","10101","10101","11001","10001","01110"],
  "1": ["00100","01100","00100","00100","00100","00100","01110"],
  "2": ["01110","10001","00001","00110","01000","10000","11111"],
  "3": ["11110","00001","00001","01110","00001","00001","11110"],
  "4": ["00010","00110","01010","10010","11111","00010","00010"],
  "5": ["11111","10000","11110","00001","00001","10001","01110"],
  "6": ["01110","10000","10000","11110","10001","10001","01110"],
  "7": ["11111","00001","00010","00100","01000","01000","01000"],
  "8": ["01110","10001","10001","01110","10001","10001","01110"],
  "9": ["01110","10001","10001","01111","00001","00001","01110"],
  "=": ["00000","00000","11111","00000","11111","00000","00000"],
  "+": ["00000","00100","00100","11111","00100","00100","00000"],
  "-": ["00000","00000","00000","11111","00000","00000","00000"],
  "^": ["00100","01010","10001","00000","00000","00000","00000"],
  "(": ["00010","00100","01000","01000","01000","00100","00010"],
  ")": ["01000","00100","00010","00010","00010","00100","01000"],
  "/": ["00001","00010","00010","00100","01000","01000","10000"],
  "±": ["00100","00100","11111","00100","00000","11111","00000"],
  " ": ["00000","00000","00000","00000","00000","00000","00000"],
};

class Canvas {
  constructor(w, h, bg = [255, 255, 255]) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      this.buf[i * 3] = bg[0];
      this.buf[i * 3 + 1] = bg[1];
      this.buf[i * 3 + 2] = bg[2];
    }
  }
  setPixel(x, y, color) {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h) return;
    const idx = (iy * this.w + ix) * 3;
    this.buf[idx] = color[0];
    this.buf[idx + 1] = color[1];
    this.buf[idx + 2] = color[2];
  }
  line(x0, y0, x1, y1, color, thickness = 2) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const x = x0 + ((x1 - x0) * i) / steps;
      const y = y0 + ((y1 - y0) * i) / steps;
      for (let dx = -Math.floor(thickness / 2); dx <= Math.floor(thickness / 2); dx++) {
        for (let dy = -Math.floor(thickness / 2); dy <= Math.floor(thickness / 2); dy++) {
          this.setPixel(x + dx, y + dy, color);
        }
      }
    }
  }
  rect(x, y, w, h, color, fill = false) {
    if (fill) {
      for (let py = y; py < y + h; py++) {
        for (let px = x; px < x + w; px++) this.setPixel(px, py, color);
      }
    } else {
      this.line(x, y, x + w, y, color);
      this.line(x + w, y, x + w, y + h, color);
      this.line(x + w, y + h, x, y + h, color);
      this.line(x, y + h, x, y, color);
    }
  }
  circle(cx, cy, r, color, fill = false) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const d2 = dx * dx + dy * dy;
        if (fill ? d2 <= r * r : Math.abs(Math.sqrt(d2) - r) <= 1.2) {
          this.setPixel(cx + dx, cy + dy, color);
        }
      }
    }
  }
  text(str, x, y, color = [0, 0, 0], scale = 2) {
    const upper = str.toUpperCase();
    let cx = x;
    for (const ch of upper) {
      const glyph = FONT[ch] || FONT[" "];
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] === "1") {
            this.rect(cx + col * scale, y + row * scale, scale, scale, color, true);
          }
        }
      }
      cx += 6 * scale;
    }
  }
  toPNG() {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++) {
      const rowStart = y * (this.w * 3 + 1);
      raw[rowStart] = 0;
      this.buf.copy(raw, rowStart + 1, y * this.w * 3, (y + 1) * this.w * 3);
    }
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
    const crc32 = (buf) => {
      let c = -1;
      for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ crcTable[(c ^ buf[i]) & 0xff];
      return (c ^ -1) >>> 0;
    };
    const chunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const t = Buffer.from(type);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
      return Buffer.concat([len, t, data, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0);
    ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8;
    ihdr[9] = 2;
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

// 1. Binary Tree
{
  const c = new Canvas(480, 300, [248, 250, 252]);
  const dark = [15, 23, 42];
  const blue = [56, 189, 248];
  c.line(240, 55, 130, 140, dark);
  c.line(240, 55, 350, 140, dark);
  c.line(130, 140, 75, 235, dark);
  c.line(130, 140, 185, 235, dark);
  c.line(350, 140, 295, 235, dark);
  c.line(350, 140, 405, 235, dark);
  const nodes = [[240,55,"50"],[130,140,"30"],[350,140,"70"],[75,235,"20"],[185,235,"40"],[295,235,"60"],[405,235,"80"]];
  for (const [x, y, lbl] of nodes) {
    c.circle(x, y, 22, blue, true);
    c.circle(x, y, 22, dark, false);
    c.text(lbl, x - 11, y - 7, dark, 2);
  }
  fs.writeFileSync(path.join(OUT_DIR, "binary-tree.png"), c.toPNG());
}

// 2. Calculus Parabola y = x^2
{
  const c = new Canvas(480, 300, [255, 255, 255]);
  const black = [15, 23, 42];
  const blue = [37, 99, 235];
  const orange = [234, 88, 12];
  c.line(60, 240, 420, 240, black, 2); // X axis
  c.line(240, 30, 240, 270, black, 2); // Y axis
  c.text("X AXIS", 360, 250, black, 2);
  c.text("Y AXIS", 250, 25, black, 2);
  c.text("Y = X^2", 60, 30, blue, 2);
  let prev = null;
  for (let px = -120; px <= 120; px += 4) {
    const xVal = px / 40;
    const yVal = xVal * xVal;
    const sx = 240 + px;
    const sy = 240 - yVal * 20;
    if (prev) c.line(prev[0], prev[1], sx, sy, blue, 3);
    prev = [sx, sy];
  }
  c.circle(280, 220, 5, orange, true);
  c.text("TANGENT (1,1)", 290, 205, orange, 2);
  fs.writeFileSync(path.join(OUT_DIR, "calculus-parabola.png"), c.toPNG());
}

// 3. Series Circuit
{
  const c = new Canvas(480, 300, [255, 255, 255]);
  const black = [15, 23, 42];
  const red = [220, 38, 38];
  const amber = [217, 119, 6];
  c.rect(90, 60, 300, 180, black, false);
  c.rect(72, 125, 36, 50, [56, 189, 248], true);
  c.text("9V", 78, 143, black, 2);
  c.rect(190, 45, 100, 30, amber, true);
  c.text("330 OHM", 200, 53, black, 2);
  c.circle(390, 150, 22, red, true);
  c.text("LED", 373, 143, [255, 255, 255], 2);
  c.text("SERIES CIRCUIT", 155, 260, black, 2);
  fs.writeFileSync(path.join(OUT_DIR, "series-circuit.png"), c.toPNG());
}

// 4. Water Cycle
{
  const c = new Canvas(480, 300, [240, 249, 255]);
  const black = [15, 23, 42];
  c.circle(240, 60, 32, [148, 163, 184], true);
  c.text("CONDENSE", 192, 53, black, 2);
  c.circle(370, 210, 34, [56, 189, 248], true);
  c.text("EVAP", 346, 203, black, 2);
  c.circle(110, 210, 34, [34, 197, 94], true);
  c.text("RUNOFF", 74, 203, black, 2);
  c.line(350, 180, 268, 78, black, 2);
  c.line(212, 78, 130, 180, black, 2);
  c.line(146, 210, 334, 210, black, 2);
  c.text("WATER CYCLE", 175, 268, black, 2);
  fs.writeFileSync(path.join(OUT_DIR, "water-cycle.png"), c.toPNG());
}

// 5. Quadratic Formula
{
  const c = new Canvas(560, 200, [255, 255, 255]);
  const black = [15, 23, 42];
  c.text("QUADRATIC FORMULA", 130, 35, [37, 99, 235], 2);
  c.text("X = (-B ± SQRT(B^2 - 4AC)) / 2A", 45, 95, black, 2);
  fs.writeFileSync(path.join(OUT_DIR, "quadratic-formula.png"), c.toPNG());
}

// 6. Noisy / Low-Contrast Screenshot
{
  const c = new Canvas(480, 300, [55, 65, 81]);
  const muted = [148, 163, 184];
  c.rect(60, 50, 360, 200, muted, false);
  c.text("LOW CONTRAST", 145, 90, muted, 2);
  c.text("INPUT -> PROCESS -> OUT", 90, 150, muted, 2);
  // Add deterministic noise
  for (let i = 0; i < 1800; i++) {
    const x = (i * 73) % 480;
    const y = (i * 137) % 300;
    const v = i % 2 === 0 ? 80 : 40;
    c.setPixel(x, y, [v, v + 5, v + 10]);
  }
  fs.writeFileSync(path.join(OUT_DIR, "noisy-screenshot.png"), c.toPNG());
}

// 7. Bar Chart with 5 Bars and Legend
{
  const c = new Canvas(520, 320, [255, 255, 255]);
  const black = [15, 23, 42];
  c.line(70, 250, 460, 250, black, 2);
  c.line(70, 40, 70, 250, black, 2);
  c.text("SCORE", 15, 45, black, 1);
  c.text("MONTH", 410, 265, black, 1);
  const bars = [
    [100, 90, [37, 99, 235], "JAN"],
    [160, 130, [16, 185, 129], "FEB"],
    [220, 170, [245, 158, 11], "MAR"],
    [280, 110, [239, 68, 68], "APR"],
    [340, 190, [139, 92, 246], "MAY"],
  ];
  for (const [x, h, col, lbl] of bars) {
    c.rect(x, 250 - h, 36, h, col, true);
    c.text(lbl, x + 2, 260, black, 1);
  }
  c.rect(390, 30, 110, 60, black, false);
  c.text("LEGEND", 405, 38, black, 1);
  c.text("PASS RATE", 405, 58, [37, 99, 235], 1);
  fs.writeFileSync(path.join(OUT_DIR, "bar-chart-legend.png"), c.toPNG());
}

// 8. Flowchart with Decision Diamond and Loop
{
  const c = new Canvas(500, 320, [255, 255, 255]);
  const black = [15, 23, 42];
  c.rect(190, 20, 120, 40, [219, 234, 254], true);
  c.rect(190, 20, 120, 40, black, false);
  c.text("START", 218, 33, black, 2);
  c.line(250, 60, 250, 95, black, 2);
  // Diamond
  c.line(250, 95, 320, 145, black, 2);
  c.line(320, 145, 250, 195, black, 2);
  c.line(250, 195, 180, 145, black, 2);
  c.line(180, 145, 250, 95, black, 2);
  c.text("OK?", 232, 138, black, 2);
  // Yes branch
  c.line(250, 195, 250, 240, black, 2);
  c.text("YES", 260, 210, [22, 163, 74], 2);
  c.rect(190, 240, 120, 40, [220, 252, 231], true);
  c.rect(190, 240, 120, 40, black, false);
  c.text("DONE", 225, 253, black, 2);
  // No loop back
  c.line(320, 145, 410, 145, black, 2);
  c.line(410, 145, 410, 40, black, 2);
  c.line(410, 40, 310, 40, black, 2);
  c.text("NO", 345, 125, [220, 38, 38], 2);
  fs.writeFileSync(path.join(OUT_DIR, "flowchart-loop.png"), c.toPNG());
}

// 9. Skewed Equation (~5 deg) with Noise
{
  const c = new Canvas(480, 220, [250, 250, 245]);
  const black = [15, 23, 42];
  // Draw into temp canvas then rotate ~5 deg
  const tmp = new Canvas(480, 220, [250, 250, 245]);
  tmp.text("E = M C ^ 2", 120, 95, black, 3);
  const angle = (5 * Math.PI) / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const cx = 240, cy = 110;
  for (let y = 0; y < 220; y++) {
    for (let x = 0; x < 480; x++) {
      const sx = Math.round((x - cx) * cos + (y - cy) * sin + cx);
      const sy = Math.round(-(x - cx) * sin + (y - cy) * cos + cy);
      if (sx >= 0 && sx < 480 && sy >= 0 && sy < 220) {
        const idx = (sy * 480 + sx) * 3;
        c.setPixel(x, y, [tmp.buf[idx], tmp.buf[idx + 1], tmp.buf[idx + 2]]);
      }
    }
  }
  for (let i = 0; i < 900; i++) {
    c.setPixel((i * 59) % 480, (i * 101) % 220, [160, 160, 160]);
  }
  fs.writeFileSync(path.join(OUT_DIR, "skewed-equation.png"), c.toPNG());
}

console.log("Generated 9 PNG fixtures in public/test-fixtures/");
