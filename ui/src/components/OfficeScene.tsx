import { useMemo, useRef } from 'react';
import { useLang, useT } from '../i18n';
import { pace } from './crew';
import {
  BOARD_W,
  COLS,
  deskLayout,
  FLOOR_TOP,
  LANES,
  MAIN_DESK,
  officeModel,
  officeOffset,
  ROWS,
  wallLayout,
  WINDOW_BOTTOM,
  WINDOW_TOP,
  type OfficeBoard,
  type OfficeModel,
  type OfficePerson,
} from './office';
import { seeded, type SceneView } from './scene';
import {
  bubble,
  circle,
  designBox,
  ellipse,
  glow,
  Layer,
  line,
  lookOf,
  MAIN_COLOR,
  person,
  rr,
  SHIRTS,
  tag,
  TAU,
  lastOf,
  useCanvasScene,
  useReducedMotion,
  type Ctx,
  type PersonPose,
} from './sceneCanvas';
import { defaultNow, useDaytime, usePageHidden } from './useScene';
import { SceneOverlays } from './SceneExtras';

const LOOKS = Array.from({ length: 12 }, (_, i) => lookOf(i, i === 0 ? MAIN_COLOR : SHIRTS[(i - 1) % SHIRTS.length]));
const CLEANER = { ...lookOf(97, '#3f8f8a'), hair: '#3a2a20' };
/** Every monitor is the same size (scene review 0.11.12): the model shows on the wall board instead. */
const MONITOR = [19, 15] as const;

type Seated = Extract<OfficePerson, { at: 'desk' }>;
type Walker = Extract<OfficePerson, { at: 'floor' }>;
type Frame = { m: OfficeModel; seats: (Seated | null)[]; walkers: Walker[]; emptyLabel: string | null; still: boolean };

/** The desks, the wall and the lamps for a room width, worked out once per size. */
const layoutOf = lastOf((key) => {
  const W = Number(key);
  return { desks: deskLayout(W), wall: wallLayout(W), lamps: lampXs(W) };
});

// ---------- the room (drawn once per size and time of day) ----------

function paintRoom(c: Ctx, W: number, H: number, night: boolean, board: OfficeBoard, snow: boolean): void {
  const oy = officeOffset(H);
  c.save();
  c.translate(0, oy);
  const top = -oy;
  const wall = c.createLinearGradient(0, top, 0, FLOOR_TOP);
  wall.addColorStop(0, night ? '#3a4054' : '#ece7dc');
  wall.addColorStop(1, night ? '#323847' : '#ddd5c4');
  c.fillStyle = wall;
  c.fillRect(0, top, W, FLOOR_TOP - top);
  // ceiling strip and a wainscot rail
  c.fillStyle = night ? '#252a36' : '#d9d2c3';
  c.fillRect(0, top, W, 14);
  c.fillStyle = night ? '#2e3442' : '#d3cab6';
  c.fillRect(0, 300, W, FLOOR_TOP - 300);
  c.fillStyle = night ? '#3a4152' : '#e9e3d6';
  c.fillRect(0, 296, W, 5);
  const L = wallLayout(W);
  // windows (bigger since the scene review 0.11.12: panes from WT to WB)
  const WT = WINDOW_TOP;
  const WB = WINDOW_BOTTOM;
  L.windows.forEach((w, wi) => {
    const sky = c.createLinearGradient(0, WT, 0, WB);
    sky.addColorStop(0, night ? '#0e1838' : '#6fb6ea');
    sky.addColorStop(1, night ? '#2a3a66' : '#d3ecfd');
    rr(c, w.x - 7, WT - 8, w.w + 14, WB - WT + 16, 6, night ? '#20242e' : '#b9b09c');
    c.fillStyle = sky;
    c.fillRect(w.x, WT, w.w, WB - WT);
    if (wi === 0) {
      if (night) {
        circle(c, w.x + w.w * 0.25, WT + 31, 11, '#f2efd8');
        circle(c, w.x + w.w * 0.25 + 5, WT + 28, 10, '#1b2850');
      } else {
        glow(c, w.x + w.w * 0.25, WT + 33, 34, '255,230,140', 0.6);
        circle(c, w.x + w.w * 0.25, WT + 33, 12, '#ffd66b');
      }
    }
    if (night) for (let k = 0; k < Math.round(w.w / 16); k++) circle(c, w.x + seeded(k + wi * 20) * w.w, WT + 5 + seeded(k + 7 + wi * 20) * 66, 0.8 + seeded(k + 3) * 0.5, '#fff');
    else {
      // a couple of clouds
      for (let k = 0; k < 2; k++) {
        const cx = w.x + (0.3 + k * 0.4 + seeded(wi * 5 + k) * 0.15) * w.w;
        const cy = WT + 25 + k * 26;
        ellipse(c, cx, cy, 16, 6, 'rgba(255,255,255,0.85)');
        ellipse(c, cx + 9, cy - 4, 10, 6, 'rgba(255,255,255,0.85)');
      }
    }
    // skyline far and near
    c.save();
    c.beginPath();
    c.rect(w.x, WT, w.w, WB - WT);
    c.clip();
    for (let k = 0; k * 22 < w.w + 22; k++) {
      const bh = 40 + seeded(k + wi * 9 + 300) * 50;
      c.fillStyle = night ? '#1b2340' : '#a9b8c9';
      c.fillRect(w.x + k * 22 - 6, WB - bh, 20, bh);
    }
    for (let k = 0; k * 26 < w.w + 10; k++) {
      const bw = 18 + seeded(k + wi * 9) * 14;
      const bh = 26 + seeded(k + 3 + wi * 9) * 58;
      const bx = w.x + k * 26;
      c.fillStyle = night ? '#121829' : '#8496ab';
      c.fillRect(bx, WB - bh, bw, bh);
      for (let q = 0; q < 8; q++) {
        const lit = seeded(k * 13 + q + wi * 31);
        if (night ? lit > 0.5 : lit > 0.75) {
          c.fillStyle = night ? '#ffd97a' : 'rgba(255,255,255,0.45)';
          c.fillRect(bx + 3 + (q % 2) * 8, WB - bh + 6 + Math.floor(q / 2) * 10, 4, 4);
        }
      }
    }
    c.restore();
    // frame, mullion and sill
    c.strokeStyle = night ? '#20242e' : '#b9b09c';
    c.lineWidth = 5;
    line(c, w.x + w.w / 2, WT, w.x + w.w / 2, WB);
    c.lineWidth = 3;
    line(c, w.x, (WT + WB) / 2, w.x + w.w, (WT + WB) / 2);
    rr(c, w.x - 12, WB + 3, w.w + 24, 7, 2, night ? '#3b4253' : '#f2eee6');
    // light from the window on the wall below it (day)
    if (!night) {
      c.fillStyle = 'rgba(255,250,230,0.18)';
      c.beginPath();
      c.moveTo(w.x, WB + 10);
      c.lineTo(w.x + w.w, WB + 10);
      c.lineTo(w.x + w.w + 30, FLOOR_TOP);
      c.lineTo(w.x - 10, FLOOR_TOP);
      c.fill();
    }
    if (snow) paintSnow(c, w.x, w.w);
  });
  // the door frame (the leaf is drawn every frame: it opens for the cleaner)
  rr(c, L.door - 6, 234, 78, 158, 3, night ? '#1f232c' : '#a99f8b');
  // water cooler
  if (L.cooler !== null) {
    const x = L.cooler;
    rr(c, x - 13, 330, 26, 62, 3, night ? '#9aa3ad' : '#e8ecef');
    rr(c, x - 13, 330, 26, 6, 2, night ? '#7d8690' : '#cfd5da');
    rr(c, x - 4, 346, 8, 5, 1, '#3c6fb5');
    rr(c, x - 11, 288, 22, 42, 9, night ? 'rgba(90,150,210,0.75)' : 'rgba(120,190,240,0.85)');
    rr(c, x - 4, 284, 8, 6, 2, night ? '#5f7f9f' : '#7aa6cf');
    c.fillStyle = 'rgba(255,255,255,0.4)';
    c.fillRect(x - 7, 292, 3, 32);
  }
  // the low coffee counter (the machine on it is drawn every frame: its pot follows the usage)
  paintCounter(c, L.counter, night);
  // the wall board under the clock: the model's name and chart
  paintBoard(c, L.board, night, board);
  // clock face (hands drawn every frame)
  circle(c, L.clock, 120, 23, '#3a3a3a');
  circle(c, L.clock, 120, 20.5, night ? '#d8d3c4' : '#fbfaf5');
  c.strokeStyle = '#3a3a3a';
  c.lineWidth = 1.5;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    line(c, L.clock + Math.cos(a) * 16, 120 + Math.sin(a) * 16, L.clock + Math.cos(a) * 18.5, 120 + Math.sin(a) * 18.5);
  }
  // floor: planks with joints and a rug under the desks
  c.fillStyle = night ? '#4f3c2c' : '#b98b5e';
  c.fillRect(0, FLOOR_TOP, W, H - oy - FLOOR_TOP + 2);
  c.strokeStyle = night ? '#433224' : '#a87b50';
  c.lineWidth = 1.4;
  for (let y = FLOOR_TOP + 18, r = 0; y < H - oy; y += 24, r++) {
    line(c, 0, y, W, y);
    for (let x = (r % 2) * 70; x < W; x += 140) line(c, x, y - 24, x, y);
  }
  const desks = deskLayout(W);
  const xs = desks.map((d) => d.x);
  const rugL = Math.min(...xs) - 60;
  const rugR = Math.max(...xs) + 50;
  c.fillStyle = night ? 'rgba(70,80,110,0.35)' : 'rgba(120,140,170,0.25)';
  c.beginPath();
  c.moveTo(rugL + 30, 420);
  c.lineTo(rugR - 10, 420);
  c.lineTo(rugR + 10 + (H - oy - 600) * 0.1, H - oy);
  c.lineTo(rugL - 10 - (H - oy - 600) * 0.1, H - oy);
  c.fill();
  // baseboard
  c.fillStyle = night ? '#262b36' : '#cfc6b3';
  c.fillRect(0, FLOOR_TOP - 6, W, 8);
  // ceiling lamp fixtures
  for (let lx = W - 140; lx > 30; lx -= 230) {
    c.strokeStyle = '#555';
    c.lineWidth = 1.5;
    line(c, lx, top, lx, Math.max(top + 24, 24));
  }
  c.restore();
}

/** Where the ceiling lamps hang. */
function lampXs(W: number): number[] {
  const out: number[] = [];
  for (let lx = W - 140; lx > 30; lx -= 230) out.push(lx);
  return out;
}


// ---------- the back-wall props (scene review 0.11.12; drawn from the approved mockup at a 480-wide room) ----------

/** The counter's centre in the mockup: its drawing is offset from there to the layout's counter. */
const COUNTER_AT = 347;
/** Bar heights of the board's rising bars. */
const BARS = [12, 17, 22, 27, 32, 37, 43, 49] as const;
/** The board's line chart points, from its left edge. */
const LINE_PTS = [
  [16, 222],
  [28, 213],
  [40, 217],
  [52, 204],
  [64, 208],
  [76, 195],
  [88, 198],
  [102, 184],
] as const;
/** The donut's slices (share of the turn) and colours, with a legend line as long as each share. */
const DONUT = [
  { share: 0.5, color: '#3d8adf', legend: 31 },
  { share: 0.3, color: MAIN_COLOR, legend: 23 },
  { share: 0.2, color: '#f2c230', legend: 17 },
] as const;

function strokePath(c: Ctx, pts: readonly (readonly [number, number])[]): void {
  c.beginPath();
  pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}

/** The low coffee counter on the back wall, centred at x: a wooden top and a two-door cupboard. */
function paintCounter(c: Ctx, x: number, night: boolean): void {
  c.save();
  c.translate(x - COUNTER_AT, 0);
  rr(c, 292, 347, 110, 7, 2, night ? '#6f523a' : '#8a6648');
  rr(c, 296, 354, 102, 38, 1, night ? '#5e4430' : '#7a573b');
  c.strokeStyle = 'rgba(0,0,0,0.25)';
  c.lineWidth = 1.2;
  line(c, 347, 358, 347, 388);
  circle(c, 342, 372, 1.7, '#d9c39a');
  circle(c, 352, 372, 1.7, '#d9c39a');
  c.restore();
}

/**
 * The wall board (left edge x, under the clock): the model's name with its chart (Opus rising bars, Sonnet a
 * line, Haiku a donut), or sticky notes and a to-do list when no model is known.
 */
function paintBoard(c: Ctx, x: number, night: boolean, board: OfficeBoard): void {
  const frame = night ? '#5c6270' : '#8f8a80';
  c.save();
  c.translate(x, 0);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  rr(c, 0, 148, BOARD_W, 92, 3, frame);
  rr(c, 4, 152, BOARD_W - 8, 84, 2, night ? '#b9bcc2' : '#fbfbf7');
  // the marker tray
  rr(c, 28, 240, 62, 3, 1, frame);
  rr(c, 34, 237, 12, 3, 1, '#3d8adf');
  rr(c, 50, 237, 12, 3, 1, '#e5484d');
  if (board.name) {
    c.fillStyle = '#1f2a44';
    c.font = '700 17px Inter, system-ui, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillText(board.name, 10, 171);
  }
  if (board.chart === 'bars' || board.chart === 'line') {
    c.strokeStyle = '#5b6170';
    c.lineWidth = 1.4;
    strokePath(c, [
      [12, 178],
      [12, 230],
      [108, 230],
    ]);
  }
  if (board.chart === 'bars') {
    c.fillStyle = '#3d8adf';
    BARS.forEach((h, k) => c.fillRect(16 + k * 11.2, 229 - h, 8, h));
  } else if (board.chart === 'line') {
    c.strokeStyle = '#2f9e44';
    c.lineWidth = 2.6;
    strokePath(c, LINE_PTS);
    for (const [px, py] of LINE_PTS) circle(c, px, py, 2.2, '#2f9e44');
  } else if (board.chart === 'donut') {
    c.lineCap = 'butt';
    c.lineWidth = 9;
    let from = -Math.PI / 2;
    for (const d of DONUT) {
      const to = from + d.share * TAU;
      c.strokeStyle = d.color;
      c.beginPath();
      c.arc(34, 206, 14, from, to);
      c.stroke();
      from = to;
    }
    c.lineCap = 'round';
    c.strokeStyle = '#8a8f99';
    c.lineWidth = 2;
    DONUT.forEach((d, k) => {
      c.fillStyle = d.color;
      c.fillRect(60, 190 + k * 13, 7, 7);
      line(c, 71, 193.5 + k * 13, 71 + d.legend, 193.5 + k * 13);
    });
  } else {
    rr(c, 10, 158, 16, 14, 1, '#ffadc6');
    rr(c, 90, 212, 16, 14, 1, '#ffe066');
    c.strokeStyle = '#8a8f99';
    [40, 32, 46].forEach((len, k) => {
      c.lineWidth = 1.2;
      c.strokeRect(34, 161 + k * 16, 6, 6);
      c.lineWidth = 2;
      line(c, 46, 164 + k * 16, 46 + len, 164 + k * 16);
    });
    line(c, 16, 214, 66, 214);
    line(c, 16, 224, 50, 224);
  }
  c.restore();
}

/**
 * A cold cache on a window pane at x, w wide (spec scene review 0.11.12): a frosty tint, snow on the transom and
 * the pane's bottom edge, a pile on the sill and icicles under it. The falling flakes are drawn every frame.
 */
function paintSnow(c: Ctx, x: number, w: number): void {
  const WT = WINDOW_TOP;
  const WB = WINDOW_BOTTOM;
  const mid = (WT + WB) / 2;
  const half = w / 2 - 4.5;
  c.fillStyle = 'rgba(225,234,246,0.32)';
  c.fillRect(x, WT, w, WB - WT);
  // on the transom, either side of the mullion
  c.fillStyle = 'rgba(246,249,253,0.95)';
  for (const x0 of [x, x + w - half]) {
    c.beginPath();
    c.moveTo(x0, mid + 1);
    c.lineTo(x0, mid - 3);
    c.quadraticCurveTo(x0 + half / 2, mid - 7, x0 + half, mid - 3);
    c.lineTo(x0 + half, mid + 1);
    c.fill();
  }
  // drifts at the bottom of each pane
  c.fillStyle = '#f6f9fd';
  c.strokeStyle = '#c9d6e6';
  c.lineWidth = 0.8;
  for (const x0 of [x, x + w - half]) {
    c.beginPath();
    c.moveTo(x0, WB);
    c.lineTo(x0, WB - 8);
    c.quadraticCurveTo(x0 + half * 0.23, WB - 15, x0 + half * 0.5, WB - 10);
    c.quadraticCurveTo(x0 + half * 0.77, WB - 16, x0 + half, WB - 10);
    c.lineTo(x0 + half, WB);
    c.closePath();
    c.fill();
    c.stroke();
  }
  // the pile on the sill, in soft humps
  const sill = WB + 10;
  const x0 = x - 15;
  const x1 = x + w + 15;
  const humps = Math.max(2, Math.round((x1 - x0 - 10) / 33));
  const step = (x1 - x0 - 10) / humps;
  c.fillStyle = '#f8fbff';
  c.strokeStyle = '#b9c9dd';
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(x0, sill);
  c.quadraticCurveTo(x0 - 1, sill - 11, x0 + 5, sill - 16);
  for (let k = 0; k < humps; k++) {
    const a = x0 + 5 + k * step;
    c.quadraticCurveTo(a + step / 2, sill - 26 - seeded(k + 600) * 3, a + step, sill - 19 - seeded(k + 620) * 5);
  }
  c.quadraticCurveTo(x1 + 1, sill - 11, x1, sill);
  c.closePath();
  c.fill();
  c.stroke();
  // icicles hanging from it
  c.fillStyle = '#dfeaf6';
  c.lineWidth = 0.6;
  for (let k = 0, ix = x - 1; ix <= x + w - 13; k++, ix += 26) {
    const len = 8 + Math.round(seeded(k + 640) * 8);
    c.beginPath();
    c.moveTo(ix, sill);
    c.lineTo(ix + 3, sill + len);
    c.lineTo(ix + 6, sill);
    c.closePath();
    c.fill();
    c.stroke();
  }
}

// ---------- things drawn every frame ----------

/** Snowflakes per window pane: a few, falling slowly (still with reduced motion), so a cold cache costs little. */
const FLAKES = 14;

function drawFlakes(c: Ctx, f: Frame, t: number, windows: { x: number; w: number }[]): void {
  const span = WINDOW_BOTTOM - WINDOW_TOP + 8;
  c.fillStyle = '#ffffff';
  c.strokeStyle = 'rgba(90,110,140,0.55)';
  c.lineWidth = 0.7;
  windows.forEach((w, wi) => {
    c.save();
    c.beginPath();
    c.rect(w.x, WINDOW_TOP, w.w, WINDOW_BOTTOM - WINDOW_TOP);
    c.clip();
    for (let k = 0; k < FLAKES; k++) {
      const seed = k + wi * 37 + 700;
      const fall = f.still ? 0 : t * (8 + seeded(seed + 1) * 6);
      const y = WINDOW_TOP - 4 + ((seeded(seed + 2) * span + fall) % span);
      const x = w.x + seeded(seed) * w.w + (f.still ? 0 : Math.sin(t * 0.8 + k) * 2);
      c.beginPath();
      c.arc(x, y, 2 + seeded(seed + 3) * 1.3, 0, TAU);
      c.fill();
      c.stroke();
    }
    c.restore();
  });
}

/**
 * The coffee machine on its counter (centred at x): a drip machine with a glass pot whose coffee follows the
 * 5-hour usage, a red light that goes out when it is empty, two buttons and a cup beside it. No pot when the usage
 * driver is off.
 */
function drawCoffee(c: Ctx, f: Frame, t: number, x: number): void {
  const m = f.m;
  const on = !!m.coffee && !m.coffee.empty;
  c.save();
  c.translate(x - COUNTER_AT, 0);
  c.translate(338, 347);
  c.scale(1.2, 1.2);
  c.translate(-338, -347);
  if (m.steam) {
    for (let k = 0; k < 3; k++) {
      const p = f.still ? 0.3 + k * 0.2 : (t * 0.5 + k / 3) % 1;
      c.globalAlpha = 0.55 * (1 - p);
      ellipse(c, 326 + Math.sin(t * 2 + k) * 3, 274 - p * 24, 3 + p * 3, 2.5 + p * 2, '#ffffff');
    }
    c.globalAlpha = 1;
  }
  rr(c, 309, 337, 58, 10, 2, '#2f3136');
  rr(c, 349, 284, 18, 55, 2, '#3b3e44');
  rr(c, 307, 279, 60, 17, 4, '#2f3136');
  rr(c, 310, 282, 36, 2, 1, '#4a4e55');
  rr(c, 325, 296, 10, 4, 1, '#1f2023');
  const light = on ? '#ff4a3a' : '#555a60';
  if (on) {
    c.globalAlpha = 0.35;
    circle(c, 358, 300, 5.5, light);
    c.globalAlpha = 1;
  }
  circle(c, 358, 300, 2.6, light);
  rr(c, 354, 309, 8, 3, 1, '#6b7178');
  rr(c, 354, 315, 8, 3, 1, '#6b7178');
  if (m.coffee) {
    // the glass pot: handle, glass, the coffee inside it, a highlight and the lid
    c.strokeStyle = '#2f3136';
    c.lineWidth = 2.4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(316, 317);
    c.quadraticCurveTo(308, 319, 309, 327);
    c.quadraticCurveTo(310, 334, 316, 333);
    c.stroke();
    const glass = () => {
      c.beginPath();
      c.moveTo(318, 311);
      c.lineTo(342, 311);
      c.lineTo(345, 333);
      c.quadraticCurveTo(345, 337, 341, 337);
      c.lineTo(319, 337);
      c.quadraticCurveTo(315, 337, 315, 333);
      c.closePath();
    };
    glass();
    c.fillStyle = 'rgba(225,238,246,0.55)';
    c.fill();
    const lvl = m.coffee.level;
    if (lvl > 0) {
      c.save();
      c.clip();
      c.fillStyle = '#5a321b';
      c.fillRect(314, 337 - 22 * lvl, 32, 22 * lvl);
      c.restore();
      glass();
    }
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 0.8;
    c.stroke();
    rr(c, 319.5, 315, 2, 17, 1, 'rgba(255,255,255,0.5)');
    rr(c, 317, 308, 26, 4, 1.5, '#2f3136');
  }
  // a cup beside the machine
  rr(c, 372, 335, 10, 12, 2, '#fbfaf5');
  c.strokeStyle = '#fbfaf5';
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(382, 338);
  c.quadraticCurveTo(387, 339, 386, 342);
  c.quadraticCurveTo(385, 345, 382, 344);
  c.stroke();
  c.fillStyle = '#6b4226';
  c.fillRect(373, 335.5, 8, 2);
  c.fillStyle = MAIN_COLOR;
  c.fillRect(372, 340, 10, 2.5);
  c.restore();
}

function drawDesk(c: Ctx, f: Frame, t: number, di: number, x: number, y: number, s: number, night: boolean): void {
  const m = f.m;
  const d = m.desks[di];
  const who = f.seats[di];
  // chair back (a turned chair when empty)
  const chair = night ? '#3a4258' : '#5b6680';
  if (who) {
    rr(c, x - 10 * s, y - 48 * s, 20 * s, 24 * s, 6 * s, chair);
    rr(c, x - 8 * s, y - 46 * s, 16 * s, 3 * s, 2 * s, night ? '#465071' : '#6b7794');
  } else {
    rr(c, x + 2 * s, y - 41 * s, 15 * s, 17 * s, 5 * s, chair);
    rr(c, x + 3.5 * s, y - 39.5 * s, 12 * s, 2.5 * s, 1.5 * s, night ? '#465071' : '#6b7794');
  }
  if (who) {
    let pose: PersonPose = who.pose === 'panic' ? 'sitpanic' : who.pose;
    if (pose === 'type' && m.typing === 'still') pose = 'rest';
    const typeSpeed = m.typing === 'fast' ? 1.5 : 1;
    if (night) glow(c, x - 2 * s, y - 42 * s, 22 * s, '140,200,255', 0.35);
    person(c, x, y - 9 * s, s, { t, pose, look: LOOKS[who.id], speed: typeSpeed * m.pace, sweat: who.sweat });
  }
  // desk shadow, legs, top and front panel
  ellipse(c, x, y, 32 * s, 3.5 * s, 'rgba(0,0,0,0.18)');
  rr(c, x - 30 * s, y - 25 * s, 60 * s, 5 * s, 2 * s, night ? '#6f523a' : '#8a6648');
  rr(c, x - 27 * s, y - 21 * s, 54 * s, 19 * s, 2 * s, night ? '#5e4430' : '#7a573b');
  c.fillStyle = night ? '#6f523a' : '#8e6a4c';
  c.fillRect(x - 27 * s, y - 21 * s, 54 * s, 1.5 * s);
  rr(c, x + 8 * s, y - 17 * s, 15 * s, 6 * s, 1.5 * s, night ? '#6a4d36' : '#86634a');
  circle(c, x + 15.5 * s, y - 14 * s, 1 * s, '#c9b38f');
  // keyboard
  rr(c, x - 8 * s, y - 27 * s, 16 * s, 2.4 * s, 1 * s, night ? '#9aa1aa' : '#d9dde2');
  // monitor (its back; the screen faces the person)
  const [mw, mh] = MONITOR;
  if (d.knocked) {
    c.save();
    c.translate(x - 18 * s, y - 27 * s);
    c.rotate(-0.2);
    rr(c, -10 * s, -6 * s, 20 * s, 6 * s, 1.5 * s, '#3a3d42');
    c.restore();
  } else {
    const mx = x - 8 * s - mw * s;
    const my = y - 29 * s - mh * s;
    if (who && (night || di === MAIN_DESK)) glow(c, mx + (mw * s) / 2, my + (mh * s) / 2, (mw + 10) * s, '120,190,255', night ? 0.45 : 0.18);
    rr(c, mx, my, mw * s, mh * s, 2 * s, '#3a3d42');
    rr(c, mx + 1.5 * s, my + 1.5 * s, mw * s - 3 * s, 2 * s, 1 * s, '#4a4e55');
    c.fillStyle = '#34373c';
    c.fillRect(mx + (mw * s) / 2 - 1.5 * s, my + mh * s, 3 * s, 3.5 * s);
    rr(c, mx + (mw * s) / 2 - 5 * s, y - 26 * s, 10 * s, 1.6 * s, 0.8 * s, '#34373c');
    if (who) circle(c, mx + mw * s - 3 * s, my + mh * s - 3 * s, 0.9 * s, '#5be37a');
  }
  // mug (with steam while the room is calm)
  if (d.mug) {
    rr(c, x + 13 * s, y - 32 * s, 6.5 * s, 7 * s, 1.5 * s, '#f4f1ea');
    c.strokeStyle = '#f4f1ea';
    c.lineWidth = 1.2 * s;
    c.beginPath();
    c.arc(x + 20 * s, y - 28.5 * s, 2 * s, -1.4, 1.4);
    c.stroke();
    rr(c, x + 13.8 * s, y - 31.5 * s, 5 * s, 1.5 * s, 0.5 * s, '#6b4226');
  }
  // paper cups of a long turn
  for (let k = 0; k < d.cups; k++) {
    const cx = x - 24 * s + k * 5.5 * s;
    c.fillStyle = k === 1 ? '#e9e4d8' : '#fbfaf5';
    c.beginPath();
    c.moveTo(cx - 2.4 * s, y - 33 * s);
    c.lineTo(cx + 2.4 * s, y - 33 * s);
    c.lineTo(cx + 1.7 * s, y - 25 * s);
    c.lineTo(cx - 1.7 * s, y - 25 * s);
    c.fill();
    rr(c, cx - 2.2 * s, y - 30.5 * s, 4.4 * s, 2 * s, 0.4 * s, MAIN_COLOR);
  }
  // paper stack
  for (let k = 0; k < d.stack; k += 2) {
    rr(c, x + 19 * s + (k % 4) * 0.6 * s, y - 27 * s - k * s, 10 * s, 1.8 * s, 0.5, k % 4 ? '#f1eee6' : '#fbfaf5');
  }
  // desk phone, shaking when it rings
  if (d.ringing || di === MAIN_DESK) {
    const ring = d.ringing && !f.still;
    const j = ring ? Math.sin(t * 50) * 0.8 * s : 0;
    const px = x + (di === MAIN_DESK ? -26 : 2) * s;
    rr(c, px - 4 * s + j, y - 29 * s, 9 * s, 4 * s, 1.5 * s, '#2f3238');
    rr(c, px - 5 * s + j, y - 31.5 * s - (ring ? Math.abs(j) : 0), 11 * s, 2.6 * s, 1.3 * s, '#3a3e45');
    if (d.ringing) {
      const on = f.still || Math.floor(t * 2 + di) % 2 === 0;
      if (on) {
        c.strokeStyle = di === MAIN_DESK && m.waiting ? '#ffb02e' : '#e5484d';
        c.lineWidth = 1.2 * s;
        c.beginPath();
        c.arc(px, y - 31 * s, 7 * s, -2.4, -1.9);
        c.stroke();
        c.beginPath();
        c.arc(px, y - 31 * s, 7 * s, -1.2, -0.7);
        c.stroke();
        if (!(di === MAIN_DESK && m.waiting)) bubble(c, px + 6 * s, y - 40 * s, s * 0.85, '!', '#e5484d', '#fff');
      }
    }
  }
}

function drawWalker(c: Ctx, f: Frame, t: number, p: Walker, W: number): void {
  const lane = LANES[p.lane];
  const pos = pace(p.id, f.still ? 0 : t, 30, W - 30, p.speed);
  const x = f.still ? 60 + seeded(p.id + 5) * (W - 120) : pos.x;
  person(c, x, lane.y, lane.s, { t, pose: p.pose, look: LOOKS[p.id], face: pos.face, speed: f.m.pace, sweat: p.sweat });
}

function drawFrame(c: Ctx, f: Frame, layer: Layer, tSec: number, w: number, h: number, dpr: number): void {
  const m = f.m;
  const night = m.time === 'night';
  const box = designBox(w, h, 480);
  const W = box.width;
  const H = box.height;
  const t = tSec;
  c.clearRect(0, 0, w, h);
  c.save();
  c.scale(box.scale, box.scale);
  // the board and the snow on the sill are part of the room layer, so they are in its key
  const roomKey = `${Math.round(W)}x${Math.round(H)}|${night}|${dpr}|${box.scale.toFixed(3)}|${m.board.chart}|${m.board.name ?? ''}|${m.snow}`;
  const room = layer.get(roomKey, W, H, dpr * box.scale, (g) => paintRoom(g, W, H, night, m.board, m.snow));
  if (room) c.drawImage(room, 0, 0, W, H);
  const oy = officeOffset(H);
  c.translate(0, oy);
  const lay = layoutOf(String(W));
  const L = lay.wall;

  // lights
  const lamps = lay.lamps;
  lamps.forEach((lx, li) => {
    let on = 1;
    if (!f.still && m.lights === 'flicker') on = seeded(Math.floor(t * 8) + li * 7) > 0.25 ? 1 : 0.15;
    if (!f.still && m.lights === 'strobe') on = seeded(Math.floor(t * 14) + li * 5) > 0.5 ? 1 : 0.1;
    const ly = Math.max(-oy + 24, 24);
    c.fillStyle = '#4a4a4a';
    c.beginPath();
    c.moveTo(lx - 22, ly + 10);
    c.lineTo(lx + 22, ly + 10);
    c.lineTo(lx + 12, ly - 2);
    c.lineTo(lx - 12, ly - 2);
    c.closePath();
    c.fill();
    if (night) {
      glow(c, lx, ly + 16, 230, '255,214,140', 0.5 * on);
      glow(c, lx, FLOOR_TOP + 70, 150, '255,214,140', 0.22 * on);
    } else glow(c, lx, ly + 14, 40, '255,244,200', 0.4 * on);
    circle(c, lx, ly + 11, 5, on > 0.5 ? '#fff3c4' : '#7a7466');
  });

  // clock hands
  const spin = f.still ? 2 : m.clockSpin === 'wild' ? t * 9 : m.clockSpin === 'fast' ? t * 3 : t * 0.05;
  c.strokeStyle = '#2a2a2a';
  c.lineCap = 'round';
  c.lineWidth = 2;
  line(c, L.clock, 120, L.clock + Math.cos(spin) * 15, 120 + Math.sin(spin) * 15);
  c.lineWidth = 3;
  line(c, L.clock, 120, L.clock + Math.cos(spin / 12 + 2) * 10, 120 + Math.sin(spin / 12 + 2) * 10);
  circle(c, L.clock, 120, 2, '#e5484d');

  // the door: open while the cleaner comes in
  if (m.cleaner) {
    rr(c, L.door, 240, 66, 150, 2, night ? '#0f1116' : '#3a3530');
    c.fillStyle = night ? '#3c3f48' : '#c8b49a';
    c.beginPath();
    c.moveTo(L.door, 240);
    c.lineTo(L.door + 18, 246);
    c.lineTo(L.door + 18, 384);
    c.lineTo(L.door, 390);
    c.fill();
  } else {
    rr(c, L.door, 240, 66, 150, 2, night ? '#4a4038' : '#c8a27a');
    rr(c, L.door + 8, 250, 50, 58, 2, night ? '#54493f' : '#d2ae88');
    rr(c, L.door + 8, 318, 50, 62, 2, night ? '#54493f' : '#d2ae88');
    circle(c, L.door + 56, 318, 3, '#e3c25a');
  }

  // water cooler bubble
  if (L.cooler !== null && !f.still) {
    const p = (t * 0.35) % 1;
    if (p < 0.5) circle(c, L.cooler - 2 + Math.sin(t * 5) * 2, 325 - p * 70, 2, 'rgba(255,255,255,0.7)');
  }

  // snow falling outside (a cold cache), the coffee machine and pot (5-hour usage) with its empty tag
  if (m.snow) drawFlakes(c, f, t, L.windows);
  drawCoffee(c, f, t, L.counter);
  if (m.coffee?.empty && f.emptyLabel) {
    // over the machine, kept inside the right edge whatever the label's length (as tag() measures it)
    c.font = '600 11px Inter, system-ui, sans-serif';
    const half = ((c.measureText?.(f.emptyLabel)?.width ?? f.emptyLabel.length * 6) + 14) / 2;
    tag(c, Math.min(L.counter + 33, W - 6 - half), 253, f.emptyLabel, night ? '#2b2f38' : '#fff', night ? '#f87171' : '#b42318');
  }

  // plant
  c.save();
  c.translate(L.plant, 432);
  if (m.plant === 'fallen') {
    c.rotate(1.35);
    ellipse(c, -10, -36, 18, 5, '#5a3d2a');
  }
  rr(c, -14, -26, 28, 26, 4, '#b5694a');
  rr(c, -16, -28, 32, 6, 2, '#c97a59');
  for (let k = 0; k < 7; k++) {
    c.save();
    const sway = m.plant === 'green' && !f.still ? Math.sin(t * 0.8 + k) * 0.03 : 0;
    c.rotate(-1.05 + k * 0.35 + sway);
    const droop = m.plant === 'wilted';
    ellipse(c, droop ? 8 : 0, droop ? -34 : -48, 6, droop ? 15 : 21, droop ? (k % 2 ? '#8a8a4a' : '#7b7a3c') : k % 2 ? '#4f8a4b' : '#3f7a3c', droop ? 0.9 : 0);
    c.restore();
  }
  c.restore();

  // printer
  const pr = L.printer;
  rr(c, pr - 34, 392, 68, 44, 5, '#cfd3d6');
  rr(c, pr - 26, 384, 52, 12, 3, '#b3b8bc');
  c.fillStyle = '#2b2b2b';
  c.fillRect(pr - 22, 408, 44, 4);
  circle(c, pr + 24, 400, 2, m.stage >= 2 ? '#5be37a' : '#8fa39a');
  if (m.stage >= 2) {
    const p = f.still ? 0.5 : (t * 0.6) % 1;
    rr(c, pr - 18, 410 + p * 16, 36, 12, 1, '#fbfaf5');
  }
  if (m.fire) {
    for (let k = 0; k < 7; k++) {
      const p = f.still ? k / 7 : (t * 0.5 + k / 7) % 1;
      glow(c, pr + Math.sin(k + t) * 10, 380 - p * 140, 18 + p * 30, '80,80,80', 0.55 * (1 - p));
    }
    const fl = f.still ? 0 : Math.sin(t * 20) * 3;
    glow(c, pr, 372, 40, '255,140,40', 0.5);
    c.fillStyle = '#ff8a2a';
    c.beginPath();
    c.moveTo(pr - 12, 386);
    c.quadraticCurveTo(pr + fl, 348, pr + 12, 386);
    c.fill();
    c.fillStyle = '#ffd34a';
    c.beginPath();
    c.moveTo(pr - 6, 386);
    c.quadraticCurveTo(pr - fl, 364, pr + 6, 386);
    c.fill();
  }

  // papers on the floor
  for (const p of m.floor) {
    c.save();
    c.translate(p.x * W, p.y);
    c.rotate((p.turn * Math.PI) / 180);
    rr(c, -7, -3, 14, 6, 1, night ? '#cfcabc' : '#fbfaf5');
    c.restore();
  }

  // desk rows from the back, with the walkers' lanes between them
  const layout = lay.desks;
  for (let r = 0; r < ROWS.length; r++) {
    for (let col = COLS - 1; col >= 0; col--) {
      const di = r * COLS + col;
      const d = layout[di];
      drawDesk(c, f, t, di, d.x, d.y, d.s, night);
    }
    if (r < LANES.length) for (const p of f.walkers) if (p.lane === r) drawWalker(c, f, t, p, W);
    if (r === 1 && m.cleaner) {
      const x = f.still ? L.door + 70 : pace(97, t, L.door + 40, W - 50, 95).x;
      const face = f.still ? 1 : pace(97, t, L.door + 40, W - 50, 95).face;
      person(c, x, LANES[1].y, LANES[1].s, { t, pose: 'sweep', look: CLEANER, face });
      if (!f.still) for (let k = 0; k < 4; k++) glow(c, x + face * (22 + k * 6), LANES[1].y - 3 - ((t * 3 + k) % 1) * 12, 7, '200,190,170', 0.35);
    }
  }

  // the conversation's person: hand raised with a "?", focus lines
  const main = layout[MAIN_DESK];
  const mainSeated = m.people[0]?.at === 'desk';
  if (mainSeated) {
    const s = main.s;
    const hx = main.x;
    const hy = main.y - 9 * s - 33.5 * s;
    if (m.waiting) {
      const bob = f.still ? 0 : Math.sin(t * 4) * 1.5;
      bubble(c, hx + 14 * s, hy - 20 * s + bob, s * 1.2, '?', '#ffb02e', '#2a1a00');
    }
    if (m.focus) {
      c.strokeStyle = night ? 'rgba(255,230,160,0.8)' : 'rgba(217,119,87,0.85)';
      c.lineWidth = 1.4;
      const pulse = f.still ? 0 : (Math.sin(t * 6) + 1) * 1.2;
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI + (k / 6) * Math.PI;
        const r0 = 10 * s + pulse;
        line(c, hx + Math.cos(a) * r0, hy + Math.sin(a) * r0, hx + Math.cos(a) * (r0 + 5 * s), hy + Math.sin(a) * (r0 + 5 * s));
      }
    }
  }

  // flying papers
  for (let i = 0; i < m.flying; i++) {
    const sp = 40 + seeded(i) * 70;
    const x = (((seeded(i + 5) * W + (f.still ? 0 : t * sp)) % (W + 40)) + W + 40) % (W + 40) - 20;
    const y = 120 + seeded(i + 9) * 420 + Math.sin(t * 2 + i) * 18;
    c.save();
    c.translate(x, y);
    c.rotate(t * (1 + seeded(i)) + i);
    rr(c, -6, -4, 12, 8, 1, '#fbfaf5');
    c.strokeStyle = '#c9c4b8';
    c.lineWidth = 0.6;
    line(c, -4, -1, 4, -1);
    line(c, -4, 1.5, 3, 1.5);
    c.restore();
  }

  // the alarm
  if (m.alarm) {
    const a = f.still ? 1 : (Math.sin(t * 6) + 1) / 2;
    c.fillStyle = `rgba(220,40,40,${0.07 + a * 0.1})`;
    c.fillRect(0, -oy, W, H);
    const ax = W - 300;
    const ay = Math.max(-oy + 8, 8);
    rr(c, ax - 12, ay, 24, 12, 3, '#3a3a3a');
    circle(c, ax, ay + 14, 9, a > 0.5 ? '#ff3b30' : '#8a1f1a');
    glow(c, ax, ay + 14, 40, '255,60,50', 0.6 * a);
    c.save();
    c.globalAlpha = 0.25;
    c.fillStyle = '#ff3b30';
    c.beginPath();
    c.moveTo(ax, ay + 14);
    c.arc(ax, ay + 14, 420, t * 4, t * 4 + 0.45);
    c.fill();
    c.restore();
  }
  if (night) {
    c.fillStyle = 'rgba(10,14,32,0.08)';
    c.fillRect(0, -oy, W, H);
  }
  c.restore();
}

/**
 * The office scene: people at desks (the conversation in orange, one more per working subagent) in a room that
 * gets messier with the context stages, a coffee pot for the 5-hour usage and the reactions. Drawn on a canvas;
 * the desks and the coffee corner stand on the right, clear of Claude's wide replies. Animates only while the page
 * is visible; one still frame with reduced motion.
 */
export function OfficeScene({ view, now = defaultNow }: { view: SceneView; now?: () => Date }) {
  const day = useDaytime(now);
  const paused = usePageHidden();
  const still = useReducedMotion();
  const t = useT();
  const lang = useLang();
  const m = useMemo(() => officeModel(view, day), [view, day]);
  const emptyLabel = m.coffee?.empty && m.coffee.resetsAt ? t('ui.background.coffeeEmpty', { time: new Date(m.coffee.resetsAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) }) : null;
  const ref = useRef<HTMLCanvasElement>(null);
  const layer = useRef(new Layer());
  const crew = useMemo(() => {
    const seats: (Seated | null)[] = m.desks.map(() => null);
    const walkers: Walker[] = [];
    for (const p of m.people) {
      if (p.at === 'desk') seats[p.desk] = p;
      else walkers.push(p);
    }
    return { seats, walkers };
  }, [m]);
  const frame: Frame = { m, ...crew, emptyLabel, still };
  const animating = useCanvasScene(ref, (c, ts, w, h, dpr) => drawFrame(c, frame, layer.current, ts, w, h, dpr), {
    paused,
    still,
    redraw: JSON.stringify([view, day, emptyLabel]),
  });
  return (
    <div
      className="office absolute inset-0 overflow-hidden"
      data-testid="office-scene"
      data-stage={m.stage}
      data-time={m.time}
      data-people={m.people.length}
      data-mood={view.mood}
      data-board-chart={m.board.chart}
      data-board-name={m.board.name}
      data-cold-snow={m.snow || undefined}
      data-focus={m.focus || undefined}
      data-waiting={m.waiting || undefined}
      data-cleaner={m.cleaner || undefined}
      data-long-turn={m.longTurn || undefined}
      data-coffee={m.coffee ? m.coffee.level : undefined}
      data-coffee-empty={emptyLabel ?? undefined}
      data-animating={animating}
      style={{ background: day ? '#e4ddcf' : '#2a2f3d' }}
    >
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <SceneOverlays view={view} />
    </div>
  );
}
