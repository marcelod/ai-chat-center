import { useMemo, useRef } from 'react';
import { useLang, useT } from '../i18n';
import { flee, pace } from './crew';
import { mineLayout, mineModel, SURFACE, TUNNEL_H, type Miner, type MineModel } from './mine';
import { seeded, type SceneView } from './scene';
import { bubble, circle, designBox, ellipse, glow, lastOf, Layer, line, lookOf, MAIN_COLOR, person, rr, SHIRTS, tag, TAU, useCanvasScene, useReducedMotion, type Ctx, type Look } from './sceneCanvas';
import { defaultNow, useDaytime, usePageHidden } from './useScene';
import { SceneOverlays } from './SceneExtras';

const LOOKS: Look[] = Array.from({ length: 12 }, (_, i) => lookOf(i, i === 0 ? '#9c4f35' : SHIRTS[(i + 2) % SHIRTS.length], i === 0 ? MAIN_COLOR : '#f2c230'));
const ORE = ['#5ad1ff', '#ffd34a', '#ff6fa8', '#8ef0a0'];
/** Size of a miner (a tunnel is 78 units high). */
const MINER_S = 1.2;

type Layout = ReturnType<typeof mineLayout>;
type Frame = { m: MineModel; emptyLabel: string | null; still: boolean };

/** Props (wooden supports) along a tunnel, every 130 units from the shaft to the face. */
function propXs(L: Layout): number[] {
  const out: number[] = [];
  for (let x = L.shaft + 110; x < L.face - 40; x += 130) out.push(x);
  return out;
}

/** The shaft, tunnels and props for a box size, worked out once per size. */
const layoutOf = lastOf((key) => {
  const [W, H] = key.split('x').map(Number);
  const L = mineLayout(W, H);
  return { L, props: propXs(L) };
});

// ---------- the mountain (drawn once per size and time of day) ----------

/** The tops of the far and the near hills at x (the snow of a cold cache follows them). */
const farTop = (x: number) => 92 - Math.sin(x / 210 + 1) * 18 - seeded(x + 5) * 5;
const nearTop = (x: number) => 114 - Math.sin(x / 140) * 10 - seeded(x) * 5;

/** A band of snow `depth` units deep (plus up to `rough` more) along the ridge `top`, from 0 to W. */
function ridgeSnow(c: Ctx, W: number, step: number, top: (x: number) => number, depth: number, rough: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(0, top(0) - 0.5);
  let last = 0;
  for (let x = step; x <= W + step; x += step) c.lineTo((last = x), top(x) - 0.5);
  for (let x = last; x >= 0; x -= step) c.lineTo(x, top(x) + depth + seeded(x + 70) * rough);
  c.fill();
}

function paintMountain(c: Ctx, W: number, H: number, night: boolean, snow: boolean): void {
  const L = mineLayout(W, H);
  // a cold cache: the colours of its snow (the scene is dimmed over it by SceneOverlays)
  const snowFront = night ? '#c7d2e2' : '#f4f8fc';
  const snowBack = night ? '#aab8cc' : '#e4edf6';
  const sky = c.createLinearGradient(0, 0, 0, SURFACE);
  sky.addColorStop(0, night ? '#0b1634' : '#6dbcef');
  sky.addColorStop(1, night ? '#26375f' : '#d8efff');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, SURFACE + 4);
  if (night) {
    for (let k = 0; k < Math.round(W / 24); k++) circle(c, seeded(k) * W, seeded(k + 99) * 92, 0.7 + seeded(k + 7) * 0.6, '#fff');
    circle(c, W - 160, 38, 14, '#f2efd8');
    circle(c, W - 154, 34, 12, '#1a2a55');
  } else {
    glow(c, W - 160, 40, 50, '255,230,140', 0.6);
    circle(c, W - 160, 40, 15, '#ffd66b');
    for (let k = 0; k < Math.max(2, Math.round(W / 300)); k++) {
      const cx = seeded(k + 400) * W;
      const cy = 24 + seeded(k + 410) * 30;
      ellipse(c, cx, cy, 26, 8, 'rgba(255,255,255,0.9)');
      ellipse(c, cx + 14, cy - 6, 16, 9, 'rgba(255,255,255,0.9)');
      ellipse(c, cx - 12, cy - 3, 12, 7, 'rgba(255,255,255,0.9)');
    }
  }
  // far hills, near hills, grass edge and trees
  c.fillStyle = night ? '#1c3326' : '#8fbf7a';
  c.beginPath();
  c.moveTo(0, SURFACE);
  for (let x = 0; x <= W + 30; x += 30) c.lineTo(x, farTop(x));
  c.lineTo(W, SURFACE);
  c.fill();
  if (snow) ridgeSnow(c, W, 30, farTop, 10, 6, snowBack);
  c.fillStyle = night ? '#24402c' : '#6aa25a';
  c.beginPath();
  c.moveTo(0, SURFACE + 2);
  for (let x = 0; x <= W + 40; x += 40) c.lineTo(x, nearTop(x));
  c.lineTo(W, SURFACE + 2);
  c.fill();
  if (snow) ridgeSnow(c, W, 40, nearTop, 13, 6, snowFront);
  for (let k = 0; k * 70 < W; k++) {
    const x = k * 70 + seeded(k + 30) * 40;
    if (x > L.shaft - 70 && x < L.shaft + 120) continue;
    const y = 120 - Math.sin(x / 140) * 10;
    c.fillStyle = night ? '#3b2a1c' : '#6b4a2b';
    c.fillRect(x - 1.5, y - 8, 3, 9);
    const top = y - 26 - seeded(k) * 8;
    c.fillStyle = night ? '#173022' : '#3f7a3c';
    c.beginPath();
    c.moveTo(x, top);
    c.lineTo(x + 9, y - 6);
    c.lineTo(x - 9, y - 6);
    c.fill();
    if (snow) {
      // a cap of snow on the top half of the tree, its lower edge uneven
      const d = (y - 6 - top) * 0.45;
      const half = (9 * d) / (y - 6 - top);
      c.fillStyle = snowFront;
      c.beginPath();
      c.moveTo(x, top - 0.5);
      c.lineTo(x + half, top + d);
      c.quadraticCurveTo(x + half * 0.45, top + d * 0.8, x, top + d);
      c.quadraticCurveTo(x - half * 0.45, top + d * 1.15, x - half, top + d);
      c.fill();
    }
  }
  // a cabin by the shaft when there is room on the left
  if (L.left > 140) {
    const x = L.left - 60;
    rr(c, x - 26, SURFACE - 30, 52, 30, 2, night ? '#5a4030' : '#9a6b45');
    c.fillStyle = night ? '#3c2a20' : '#6e4a2f';
    c.beginPath();
    c.moveTo(x - 32, SURFACE - 28);
    c.lineTo(x, SURFACE - 50);
    c.lineTo(x + 32, SURFACE - 28);
    c.fill();
    if (snow) {
      c.fillStyle = snowFront;
      c.beginPath();
      c.moveTo(x - 33, SURFACE - 27);
      c.lineTo(x, SURFACE - 52);
      c.lineTo(x + 33, SURFACE - 27);
      c.quadraticCurveTo(x + 20, SURFACE - 33, x, SURFACE - 44);
      c.quadraticCurveTo(x - 20, SURFACE - 31, x - 33, SURFACE - 27);
      c.fill();
    }
    rr(c, x - 16, SURFACE - 22, 12, 10, 1, night ? '#ffd97a' : '#bfe3f7');
    rr(c, x + 6, SURFACE - 20, 10, 20, 1, night ? '#2e2018' : '#5a3b24');
    if (night) glow(c, x - 10, SURFACE - 17, 26, '255,210,120', 0.5);
  }
  // earth strata
  const bands = night ? ['#4a3526', '#3f2d20', '#36261b', '#2d2017', '#271b13'] : ['#8a6142', '#7a5538', '#694930', '#583c27', '#4d3322'];
  const bandH = (H - SURFACE) / bands.length;
  bands.forEach((col, i) => {
    c.fillStyle = col;
    c.beginPath();
    const y0 = SURFACE + i * bandH;
    c.moveTo(0, y0 + (i ? 0 : -2));
    for (let x = 0; x <= W + 60; x += 60) c.lineTo(x, y0 + (i ? Math.sin(x / 90 + i) * 6 : -2));
    c.lineTo(W, H);
    c.lineTo(0, H);
    c.fill();
  });
  c.fillStyle = night ? '#2d4a2a' : '#4e8a3e';
  c.fillRect(0, SURFACE - 2, W, 5);
  // pebbles and cracks
  const specks = Math.round((W * (H - SURFACE)) / 1800);
  for (let k = 0; k < specks; k++) circle(c, seeded(k + 300) * W, SURFACE + 8 + seeded(k + 600) * (H - SURFACE), 0.8 + seeded(k + 900) * 2.4, night ? 'rgba(0,0,0,0.25)' : 'rgba(40,25,15,0.25)');
  for (let k = 0; k < specks / 3; k++) circle(c, seeded(k + 1300) * W, SURFACE + 8 + seeded(k + 1600) * (H - SURFACE), 0.6 + seeded(k + 1900) * 1.4, 'rgba(255,240,220,0.12)');
  // ore veins
  for (let v = 0; v < Math.round(W / 220); v++) {
    const col = ORE[v % ORE.length];
    let x = seeded(v + 2000) * W;
    let y = SURFACE + 30 + seeded(v + 2100) * (H - SURFACE - 60);
    c.strokeStyle = night ? 'rgba(20,12,8,0.5)' : 'rgba(40,25,15,0.4)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += 10 + seeded(v * 9 + k) * 14;
      y += (seeded(v * 7 + k + 50) - 0.5) * 16;
      c.lineTo(x, y);
      if (k % 2 === 0) circle(c, x, y, 1.8, col);
    }
    c.stroke();
  }
  // shaft with guide rails
  c.fillStyle = '#1d150f';
  c.fillRect(L.shaft, SURFACE, 42, L.floors[2] + 14 - SURFACE);
  c.strokeStyle = '#3a2a1c';
  c.lineWidth = 2;
  line(c, L.shaft + 4, SURFACE, L.shaft + 4, L.floors[2] + 14);
  line(c, L.shaft + 38, SURFACE, L.shaft + 38, L.floors[2] + 14);
  for (let y = SURFACE + 20; y < L.floors[2]; y += 40) line(c, L.shaft, y, L.shaft + 42, y);
  // tunnels: carved with a darker roof, a rough rock face, plank floors and rails
  L.floors.forEach((ty, ti) => {
    const g = c.createLinearGradient(0, ty - TUNNEL_H, 0, ty);
    g.addColorStop(0, '#1a120c');
    g.addColorStop(1, '#2c2016');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(L.shaft + 42, ty - TUNNEL_H);
    for (let x = L.shaft + 42; x < L.face; x += 30) c.lineTo(x, ty - TUNNEL_H - seeded(x + ti * 3) * 6);
    for (let y = ty - TUNNEL_H; y <= ty; y += 12) c.lineTo(L.face + seeded(y + ti * 7) * 18, y);
    c.lineTo(L.shaft + 42, ty + 2);
    c.closePath();
    c.fill();
    // cracks in the back wall
    c.strokeStyle = 'rgba(0,0,0,0.35)';
    c.lineWidth = 1;
    for (let k = 0; k < (L.face - L.shaft) / 80; k++) {
      const x = L.shaft + 60 + seeded(k + ti * 40) * (L.face - L.shaft - 80);
      const y = ty - 70 + seeded(k + ti * 50) * 40;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 6, y + 7);
      c.lineTo(x + 3, y + 14);
      c.stroke();
    }
    // the rock face's ore
    for (let k = 0; k < 6; k++) circle(c, L.face + 6 + seeded(k + ti * 13) * 22, ty - 70 + seeded(k + ti * 17) * 62, 2.6, ORE[k % 3]);
    // floor, sleepers and rails
    c.fillStyle = '#3a2a1d';
    c.fillRect(L.shaft + 42, ty - 2, L.face - L.shaft - 30, 5);
    c.strokeStyle = '#4a3a2c';
    c.lineWidth = 3;
    for (let x = L.shaft + 48; x < L.face - 6; x += 18) line(c, x, ty - 1, x + 8, ty - 1);
    c.strokeStyle = '#8b939b';
    c.lineWidth = 2;
    line(c, L.shaft + 42, ty - 4, L.face - 6, ty - 4);
  });
  if (snow) {
    // snow on the ground, over the rim of the shaft but not into it, drifts banked against its mouth, and flakes
    // caught inside it
    c.fillStyle = snowFront;
    c.beginPath();
    c.moveTo(0, SURFACE + 3);
    for (let x = 0; x < W + 20; x += 20) c.lineTo(x, SURFACE - 6 - seeded(x + 3) * 3);
    c.lineTo(W, SURFACE + 3);
    c.lineTo(L.shaft + 42, SURFACE + 3);
    c.lineTo(L.shaft + 42, SURFACE);
    c.lineTo(L.shaft, SURFACE);
    c.lineTo(L.shaft, SURFACE + 3);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(L.shaft - 24, SURFACE);
    c.quadraticCurveTo(L.shaft - 10, SURFACE - 12, L.shaft, SURFACE - 7);
    c.lineTo(L.shaft, SURFACE + 2);
    c.fill();
    c.beginPath();
    c.moveTo(L.shaft + 42, SURFACE - 7);
    c.quadraticCurveTo(L.shaft + 54, SURFACE - 12, L.shaft + 68, SURFACE);
    c.lineTo(L.shaft + 42, SURFACE + 2);
    c.fill();
    for (let k = 0; k < 7; k++) circle(c, L.shaft + 4 + seeded(k + 2400) * 34, SURFACE + 6 + seeded(k + 2500) * 60, 0.9 + seeded(k + 2600) * 0.9, 'rgba(255,255,255,0.85)');
  }
  // headframe legs
  const sx = L.shaft + 21;
  c.strokeStyle = night ? '#4a321c' : '#5b3d22';
  c.lineWidth = 5;
  line(c, sx - 28, SURFACE, sx, 50);
  line(c, sx + 28, SURFACE, sx, 50);
  line(c, sx - 20, 100, sx + 20, 100);
  c.lineWidth = 3;
  line(c, sx - 24, 112, sx + 15, 75);
  line(c, sx + 24, 112, sx - 15, 75);
  if (snow) {
    c.strokeStyle = snowFront;
    c.lineCap = 'round';
    c.lineWidth = 3;
    line(c, sx - 21, 97, sx + 21, 97);
    c.lineCap = 'butt';
  }
}

// ---------- things drawn every frame ----------

function drawCart(c: Ctx, x: number, ty: number, load: 'ore' | 'rubble', tilt: number): void {
  c.save();
  c.translate(x, ty - 6);
  if (tilt) c.rotate(tilt);
  for (let k = 0; k < 5; k++) circle(c, -12 + k * 6, -24, 4, load === 'ore' ? ['#7c6a58', ORE[0], '#6d5c4b', ORE[1], '#7c6a58'][k] : ['#8a7a66', '#7c6a58', '#9a8a74', '#6d5c4b', '#8a7a66'][k]);
  c.fillStyle = '#5d6670';
  c.beginPath();
  c.moveTo(-22, -22);
  c.lineTo(22, -22);
  c.lineTo(17, -2);
  c.lineTo(-17, -2);
  c.fill();
  c.fillStyle = '#6f7983';
  c.fillRect(-21, -22, 42, 3);
  c.strokeStyle = '#4b535b';
  c.lineWidth = 1;
  line(c, -8, -19, -6, -3);
  line(c, 8, -19, 6, -3);
  circle(c, -11, 0, 4, '#2b2b2b');
  circle(c, 11, 0, 4, '#2b2b2b');
  circle(c, -11, 0, 1.4, '#777');
  circle(c, 11, 0, 1.4, '#777');
  c.restore();
}

function drawMiner(c: Ctx, f: Frame, t: number, p: Miner, L: Layout): void {
  const m = f.m;
  const ty = L.floors[p.tunnel];
  const tool = p.tool;
  if (p.spot !== null) {
    const x = L.spots[p.spot] ?? L.spots[L.spots.length - 1];
    // rubble pile in front of the miner
    for (let k = 0; k < m.rubble * 2; k++) circle(c, x + 26 + (k % 3) * 5, ty - 4 - Math.floor(k / 3) * 4, 3 + seeded(p.id * 7 + k) * 1.5, k % 2 ? '#6d5c4b' : '#7c6a58');
    if (p.pose === 'swing' && !f.still) {
      const hit = Math.sin(t * (tool === 'hammer' ? 8 : 5) * m.swing + LOOKS[p.id].ph);
      if (hit > 0.9 || tool === 'drill') for (let k = 0; k < 4; k++) circle(c, x + 28 + k * 3 + (tool === 'drill' ? 16 : 0), ty - 16 - k * 3 - ((t * 9) % 1) * 3, 1.4, '#e9dcc4');
    }
    glow(c, x + 6, ty - 40, 30, '255,246,190', 0.3);
    person(c, x, ty - 2, MINER_S, { t, pose: p.pose === 'swing' ? 'swing' : 'idle', look: LOOKS[p.id], tool, lines: p.main && m.swingLines, speed: m.swing, sweat: p.sweat });
    return;
  }
  let x: number;
  let face: 1 | -1;
  if (p.pose === 'flee') {
    x = f.still ? L.shaft + 70 + seeded(p.id) * (L.face - L.shaft - 140) : flee(p.id, t, L.face - 40, L.shaft + 50, p.speed);
    face = -1;
  } else {
    const pos = pace(p.id, t, L.shaft + 60, L.face - 60, p.speed);
    x = f.still ? L.shaft + 70 + seeded(p.id) * (L.face - L.shaft - 140) : pos.x;
    face = pos.face;
  }
  glow(c, x + face * 6, ty - 40, 26, '255,246,190', 0.3);
  person(c, x, ty - 2, MINER_S, { t, pose: p.pose === 'flee' ? 'flee' : p.pose, look: LOOKS[p.id], face, tool: p.main ? tool : undefined, sweat: p.sweat });
}

function drawFrame(c: Ctx, f: Frame, layer: Layer, t: number, w: number, h: number, dpr: number): void {
  const m = f.m;
  const night = m.time === 'night';
  const box = designBox(w, h, 480);
  const W = box.width;
  const H = box.height;
  c.clearRect(0, 0, w, h);
  c.save();
  c.scale(box.scale, box.scale);
  // the snow of a cold cache is part of the cached mountain, so it is in the key
  const rock = layer.get(`${Math.round(W)}x${Math.round(H)}|${night}|${m.snow}|${dpr}|${box.scale.toFixed(3)}`, W, H, dpr * box.scale, (g) => paintMountain(g, W, H, night, m.snow));
  if (rock) c.drawImage(rock, 0, 0, W, H);
  const { L, props } = layoutOf(`${W}x${H}`);
  const sx = L.shaft + 21;

  // the headframe wheel, the cable and the lift
  c.save();
  c.translate(sx, 52);
  c.rotate((f.still ? 0 : t) * m.wheel);
  c.strokeStyle = '#2f2f2f';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, 0, 12, 0, TAU);
  c.stroke();
  line(c, -12, 0, 12, 0);
  line(c, 0, -12, 0, 12);
  c.restore();
  const cage = SURFACE + 8 + ((Math.sin((f.still ? 1 : t) * 0.5 * (m.wheel / 1.2)) + 1) / 2) * (L.floors[2] - TUNNEL_H * 0.4 - SURFACE - 8);
  c.strokeStyle = '#777';
  c.lineWidth = 1.5;
  line(c, sx + 1, 52, sx + 1, cage);
  rr(c, L.shaft + 5, cage, 32, 30, 2, '#6b6f74');
  c.fillStyle = '#1d150f';
  c.fillRect(L.shaft + 9, cage + 4, 24, 22);
  c.strokeStyle = '#6b6f74';
  c.lineWidth = 1;
  for (let k = 1; k < 4; k++) line(c, L.shaft + 9 + k * 6, cage + 4, L.shaft + 9 + k * 6, cage + 26);

  // the shaft bell: rings with a "?" while a question waits
  const swing = m.bell && !f.still ? Math.sin(t * 12) * 0.5 : m.bell ? 0.35 : 0;
  c.save();
  c.translate(sx + 18, 100);
  c.rotate(swing);
  c.strokeStyle = '#3a3a3a';
  c.lineWidth = 1;
  line(c, 0, 0, 0, 4);
  c.fillStyle = '#d4a531';
  c.beginPath();
  c.moveTo(-5, 12);
  c.quadraticCurveTo(-5, 3, 0, 3);
  c.quadraticCurveTo(5, 3, 5, 12);
  c.closePath();
  c.fill();
  circle(c, 0, 13, 1.6, '#8a6a1c');
  c.restore();
  if (m.bell) {
    c.strokeStyle = '#ffb02e';
    c.lineWidth = 1.4;
    const on = f.still || Math.floor(t * 4) % 2 === 0;
    if (on) {
      c.beginPath();
      c.arc(sx + 18, 108, 11, -0.6, 0.6);
      c.stroke();
      c.beginPath();
      c.arc(sx + 18, 108, 11, Math.PI - 0.6, Math.PI + 0.6);
      c.stroke();
    }
  }

  // the shaft lantern (5-hour usage): its oil and flame
  if (m.oil) {
    const lx = L.shaft + 62;
    const ly = SURFACE - 4;
    c.save();
    c.translate(lx, SURFACE);
    c.scale(1.5, 1.5);
    c.translate(-lx, -SURFACE);
    c.strokeStyle = '#4a321c';
    c.lineWidth = 3;
    line(c, lx, SURFACE, lx, ly - 34);
    line(c, lx, ly - 34, lx + 10, ly - 34);
    const lvl = m.oil.level;
    const fx = lx + 10;
    const fy = ly - 22;
    if (lvl > 0) {
      const flick = f.still ? 1 : 0.9 + Math.sin(t * 13) * 0.05 + seeded(Math.floor(t * 10)) * 0.08;
      glow(c, fx, fy, (30 + 50 * lvl) * flick, '255,190,90', 0.55 * (0.4 + lvl * 0.6));
    }
    c.lineWidth = 1.2;
    line(c, fx, ly - 34, fx, ly - 30);
    rr(c, fx - 6, ly - 31, 12, 3, 1, '#3a3a3a');
    c.fillStyle = 'rgba(230,240,245,0.35)';
    c.fillRect(fx - 5, ly - 28, 10, 11);
    if (lvl > 0) {
      const fh = 3 + 6 * lvl;
      c.fillStyle = '#ffb347';
      c.beginPath();
      c.moveTo(fx - 2.4, fy + 3);
      c.quadraticCurveTo(fx, fy + 3 - fh * 2, fx + 2.4, fy + 3);
      c.fill();
      circle(c, fx, fy + 2, 1.4, '#fff3c4');
    }
    rr(c, fx - 6, ly - 17, 12, 8, 2, '#3a3a3a');
    // oil gauge
    rr(c, fx - 4.5, ly - 15.5, 9, 5, 1, '#1e1e1e');
    if (lvl > 0) rr(c, fx - 4.5, ly - 15.5 + 5 * (1 - lvl), 9, 5 * lvl, 1, m.oil.low ? '#e5484d' : '#e0a030');
    c.restore();
    if (m.oil.empty && f.emptyLabel) tag(c, lx + 80, SURFACE - 76, f.emptyLabel, night ? '#2b2f38' : '#fff', night ? '#f87171' : '#b42318');
  }

  // tunnels: props, lanterns and their light, the warning lights
  L.floors.forEach((ty, ti) => {
    props.forEach((px, k) => {
      const tilt = m.crookedProps && seeded(k + ti * 5) > (m.stage === 4 ? 0.35 : 0.6) ? (seeded(k + 3) - 0.5) * 0.45 : 0;
      c.save();
      c.translate(px, ty);
      if (tilt) c.rotate(tilt);
      c.strokeStyle = '#6e4b2a';
      c.lineWidth = 6;
      line(c, -24, 0, -24, -TUNNEL_H + 4);
      line(c, 24, 0, 24, -TUNNEL_H + 4);
      c.strokeStyle = '#7d5833';
      line(c, -31, -TUNNEL_H + 4, 31, -TUNNEL_H + 4);
      c.strokeStyle = 'rgba(0,0,0,0.25)';
      c.lineWidth = 1;
      line(c, -26, -20, -22, -20);
      line(c, 22, -40, 26, -40);
      c.restore();
      let lit = 1;
      if (!f.still && m.lanterns !== 'steady') lit = seeded(Math.floor(t * (m.lanterns === 'strobe' ? 12 : 6)) + k + ti * 9) > 0.2 ? 1 : 0.2;
      c.strokeStyle = '#333';
      c.lineWidth = 1;
      line(c, px, ty - TUNNEL_H + 4, px, ty - TUNNEL_H + 14);
      glow(c, px, ty - TUNNEL_H + 22, 72, '255,190,90', 0.42 * lit);
      glow(c, px, ty - 2, 34, '255,190,90', 0.14 * lit);
      rr(c, px - 4, ty - TUNNEL_H + 14, 8, 10, 2, lit > 0.5 ? '#ffcf6b' : '#6b5a3a');
      rr(c, px - 5, ty - TUNNEL_H + 13, 10, 2, 1, '#3a3a3a');
    });
    // ore glints at the face
    if (!f.still)
      for (let k = 0; k < 6; k++) {
        const tw = (Math.sin(t * 3 + k * 2 + ti) + 1) / 2;
        if (tw > 0.85) glow(c, L.face + 6 + seeded(k + ti * 13) * 22, ty - 70 + seeded(k + ti * 17) * 62, 9, '255,255,255', 0.8);
      }
    if (m.warning) {
      const a = f.still ? 1 : (Math.sin(t * 8 + ti) + 1) / 2;
      circle(c, L.shaft + 58, ty - 64, 6, a > 0.5 ? '#ff3b30' : '#6a1a16');
      glow(c, L.shaft + 58, ty - 64, 54, '255,50,40', 0.5 * a);
    }
  });

  // ore carts
  for (let k = 0; k < m.carts; k++) {
    const ty = L.floors[k % 3];
    const p = pace(k + 100, f.still ? 0 : t, L.shaft + 80, L.face - 90, (m.stage >= 3 ? 120 : 60) * (m.swing > 1 ? 1 : m.swing));
    const x = f.still ? L.shaft + 120 + seeded(k + 100) * (L.face - L.shaft - 240) : p.x;
    drawCart(c, x, ty, 'ore', m.stage === 4 && k === 2 ? 0.5 : 0);
  }
  // the clean-up: a cart takes the rubble to the shaft
  if (m.haul) {
    for (let ti = 0; ti < 3; ti++) {
      const ty = L.floors[ti];
      const x = f.still ? L.shaft + 74 : flee(200 + ti, t, L.face - 70, L.shaft + 70, 110);
      drawCart(c, x, ty, 'rubble', 0);
    }
  }

  // miners
  for (const p of m.miners) drawMiner(c, f, t, p, L);
  const main = m.miners[0];
  if (main && m.bell) {
    const ty = L.floors[main.tunnel];
    const x = main.spot !== null ? L.spots[main.spot] : f.still ? L.shaft + 90 : flee(main.id, t, L.face - 40, L.shaft + 50, main.speed);
    bubble(c, x, ty - 60 + (f.still ? 0 : Math.sin(t * 4) * 1.5), 1.15, '?', '#ffb02e', '#2a1a00');
  }

  // falling stones and drops
  for (let i = 0; i < m.stones; i++) {
    const ty = L.floors[i % 3];
    const x = L.shaft + 70 + seeded(i + 200) * (L.face - L.shaft - 100);
    const p = f.still ? seeded(i + 40) : (t * (0.6 + seeded(i) * 0.6) + seeded(i + 40)) % 1;
    circle(c, x, ty - TUNNEL_H + 2 + p * (TUNNEL_H - 6), 2 + seeded(i + 80) * 3, '#8a7a66');
  }
  for (let i = 0; i < m.drops; i++) {
    const ty = L.floors[i % 3];
    const x = L.shaft + 90 + seeded(i + 500) * (L.face - L.shaft - 120);
    const p = f.still ? seeded(i + 60) : (t * (0.9 + seeded(i + 1) * 0.5) + seeded(i + 60)) % 1;
    ellipse(c, x, ty - TUNNEL_H + 2 + p * (TUNNEL_H - 6), 1.2, 2, '#7fc7ff');
  }
  if (m.dust) {
    for (let i = 0; i < (m.stage === 4 ? 9 : 5); i++) {
      const ty = L.floors[i % 3];
      const x = L.shaft + 80 + ((seeded(i) * (L.face - L.shaft) + (f.still ? 0 : t * 12)) % (L.face - L.shaft - 100));
      glow(c, x, ty - 30, 60, '150,125,95', 0.32);
    }
  }
  // the flood in the bottom tunnel
  if (m.flood) {
    const ty = L.floors[2];
    const rise = 18 + (f.still ? 14 : (Math.sin(t * 0.7) + 1) * 14);
    c.fillStyle = 'rgba(70,140,200,0.55)';
    c.fillRect(L.shaft, ty - rise, L.face - L.shaft + 20, rise + 3);
    c.strokeStyle = 'rgba(200,235,255,0.7)';
    c.lineWidth = 2;
    c.beginPath();
    for (let x = L.shaft; x <= L.face + 20; x += 10) c.lineTo(x, ty - rise + Math.sin(x / 20 + t * 4) * 2);
    c.stroke();
  }
  if (night) {
    c.fillStyle = 'rgba(8,10,24,0.14)';
    c.fillRect(0, 0, W, H);
  }
  c.restore();
}

/**
 * The mine scene: a cut through the mountain with three tunnels and a shaft; a miner for the conversation (the
 * orange helmet) and one per working subagent, the shaft lantern's oil for the 5-hour usage, and the reactions (a
 * cold cache puts snow on the hills, the ground and the mouth of the shaft, under the shared dimming). Drawn on a canvas; the tunnels fill the right side. Animates only while the page is visible; one still frame
 * with reduced motion.
 */
export function MineScene({ view, now = defaultNow }: { view: SceneView; now?: () => Date }) {
  const day = useDaytime(now);
  const paused = usePageHidden();
  const still = useReducedMotion();
  const t = useT();
  const lang = useLang();
  const m = useMemo(() => mineModel(view, day), [view, day]);
  const emptyLabel = m.oil?.empty && m.oil.resetsAt ? t('ui.background.oilEmpty', { time: new Date(m.oil.resetsAt).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) }) : null;
  const ref = useRef<HTMLCanvasElement>(null);
  const layer = useRef(new Layer());
  const frame: Frame = { m, emptyLabel, still };
  const animating = useCanvasScene(ref, (c, ts, w, h, dpr) => drawFrame(c, frame, layer.current, ts, w, h, dpr), {
    paused,
    still,
    redraw: JSON.stringify([view, day, emptyLabel]),
  });
  return (
    <div
      className="mine absolute inset-0 overflow-hidden"
      data-testid="mine-scene"
      data-stage={m.stage}
      data-time={m.time}
      data-people={m.miners.length}
      data-mood={view.mood}
      data-tool={m.tool}
      data-cold-snow={m.snow || undefined}
      data-swing-lines={m.swingLines || undefined}
      data-bell={m.bell || undefined}
      data-haul={m.haul || undefined}
      data-long-turn={m.longTurn || undefined}
      data-oil={m.oil ? m.oil.level : undefined}
      data-oil-empty={emptyLabel ?? undefined}
      data-animating={animating}
      style={{ background: day ? '#7a5538' : '#36261b' }}
    >
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <SceneOverlays view={view} />
    </div>
  );
}
