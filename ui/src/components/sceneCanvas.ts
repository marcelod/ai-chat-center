// What the canvas scenes (the office and the mine) share: a hook that sizes the canvas to its box and runs the
// animation only while it can be seen, the box-to-design scale, drawing helpers and the people.

import { useEffect, useRef, useState, type RefObject } from 'react';

export type Ctx = CanvasRenderingContext2D;

/**
 * The design units of a box `w` × `h` CSS pixels: 600 units tall, as wide as the box allows, and at least
 * `minW` units wide (a phone in portrait gets a taller design instead, so people stay big enough to read).
 */
export function designBox(w: number, h: number, minW: number): { scale: number; width: number; height: number } {
  let scale = h / 600;
  if (w / scale < minW) scale = w / minW;
  if (!(scale > 0)) return { scale: 1, width: minW, height: 600 };
  return { scale, width: w / scale, height: h / scale };
}

/** True with prefers-reduced-motion: the scene draws one still frame. */
export function useReducedMotion(): boolean {
  const query = () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);
  const [reduced, setReduced] = useState(() => query()?.matches ?? false);
  useEffect(() => {
    const mq = query();
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

/** The moment drawn when the scene is still (reduced motion): people mid-gesture, nothing blurred. */
export const STILL_T = 1.3;

export type DrawFn = (ctx: Ctx, t: number, w: number, h: number, dpr: number) => void;

/**
 * Draws `draw` on the canvas, sized to its box at the device pixel ratio (at most 2). It animates with
 * requestAnimationFrame unless `still` (reduced motion) or `paused` (page hidden); then it draws one frame, again
 * when the box or `redraw` changes. Returns whether it is animating. Nothing happens without a 2D context.
 */
export function useCanvasScene(ref: RefObject<HTMLCanvasElement | null>, draw: DrawFn, { paused, still, redraw }: { paused: boolean; still: boolean; redraw: string }): boolean {
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const animating = !paused && !still;
  const frameOnce = useRef<() => void>(() => {});
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext?.('2d') ?? null;
    if (!cv || !ctx) return;
    let w = 0;
    let h = 0;
    let dpr = 1;
    let raf = 0;
    let lastT = STILL_T;
    const size = () => {
      w = cv.clientWidth;
      h = cv.clientHeight;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.max(1, Math.round(w * dpr));
      const ph = Math.max(1, Math.round(h * dpr));
      if (cv.width !== pw) cv.width = pw;
      if (cv.height !== ph) cv.height = ph;
    };
    const paint = (t: number) => {
      if (w <= 0 || h <= 0) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawRef.current(ctx, t, w, h, dpr);
    };
    const loop = (ms: number) => {
      lastT = ms / 1000;
      paint(lastT);
      raf = requestAnimationFrame(loop);
    };
    size();
    frameOnce.current = () => paint(still ? STILL_T : lastT);
    const ro =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            size();
            if (!animating) paint(still ? STILL_T : lastT);
          });
    ro?.observe(cv);
    if (animating && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(loop);
    else paint(STILL_T);
    return () => {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      ro?.disconnect();
      frameOnce.current = () => {};
    };
  }, [ref, animating, still]);
  // A new view while still: draw it once.
  useEffect(() => {
    if (!animating) frameOnce.current();
  }, [redraw, animating]);
  return animating;
}

/** The last result of `make` for a key: the layouts are worked out once per box size, not every frame. */
export function lastOf<T>(make: (key: string) => T): (key: string) => T {
  let k: string | null = null;
  let v: T;
  return (key) => {
    if (key !== k) {
      v = make(key);
      k = key;
    }
    return v;
  };
}

// ---------- drawing helpers ----------

export const TAU = Math.PI * 2;

export function line(c: Ctx, x1: number, y1: number, x2: number, y2: number): void {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

export function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  c.beginPath();
  if (typeof c.roundRect === 'function') c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
  else c.rect(x, y, w, h);
  c.fillStyle = fill;
  c.fill();
}

export function circle(c: Ctx, x: number, y: number, r: number, fill: string): void {
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

export function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, rot = 0): void {
  c.beginPath();
  c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}

/** Soft light sprites, one per colour, drawn scaled: no gradient made per frame. */
const glowCache = new Map<string, HTMLCanvasElement | null>();
function glowSprite(rgb: string): HTMLCanvasElement | null {
  if (glowCache.has(rgb)) return glowCache.get(rgb) ?? null;
  const cv = typeof document === 'undefined' ? null : document.createElement('canvas');
  const g = cv?.getContext?.('2d') ?? null;
  if (!cv || !g) {
    glowCache.set(rgb, null);
    return null;
  }
  cv.width = cv.height = 64;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.45, `rgba(${rgb},0.45)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowCache.set(rgb, cv);
  return cv;
}

/** A soft round light of colour `rgb` ("255,200,120"), radius r, opacity a. */
export function glow(c: Ctx, x: number, y: number, r: number, rgb: string, a: number): void {
  if (a <= 0.01 || r <= 0) return;
  const s = glowSprite(rgb);
  if (!s) return;
  const prev = c.globalAlpha;
  c.globalAlpha = prev * Math.min(1, a);
  c.drawImage(s, x - r, y - r, r * 2, r * 2);
  c.globalAlpha = prev;
}

/** A layer drawn once and reused until its key changes (the room, the rock), at the device pixel ratio. */
export class Layer {
  private cv: HTMLCanvasElement | null = null;
  private key = '';
  get(key: string, w: number, h: number, dpr: number, paint: (c: Ctx) => void): HTMLCanvasElement | null {
    if (this.cv && this.key === key) return this.cv;
    const cv = this.cv ?? (typeof document === 'undefined' ? null : document.createElement('canvas'));
    const c = cv?.getContext?.('2d') ?? null;
    if (!cv || !c) return null;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    paint(c);
    this.cv = cv;
    this.key = key;
    return cv;
  }
}

/** A speech bubble with one character ("?", "!") pointing down at (x, y). */
export function bubble(c: Ctx, x: number, y: number, s: number, text: string, bg: string, fg: string): void {
  rr(c, x - 9 * s, y - 24 * s, 18 * s, 18 * s, 6 * s, bg);
  c.beginPath();
  c.moveTo(x - 3 * s, y - 7 * s);
  c.lineTo(x, y);
  c.lineTo(x + 3 * s, y - 7 * s);
  c.fill();
  c.fillStyle = fg;
  c.font = `700 ${13 * s}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y - 14.5 * s);
}

/** A rounded label with a short text centred at (x, y). */
export function tag(c: Ctx, x: number, y: number, text: string, bg: string, fg: string): void {
  c.font = '600 11px Inter, system-ui, sans-serif';
  const w = (c.measureText?.(text)?.width ?? text.length * 6) + 14;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.25)';
  c.shadowBlur = 3;
  c.shadowOffsetY = 1;
  rr(c, x - w / 2, y - 10, w, 20, 6, bg);
  c.restore();
  c.fillStyle = fg;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, x, y + 0.5);
}

// ---------- people ----------

export const MAIN_COLOR = '#d97757';
export const SHIRTS = ['#4f7cac', '#6a994e', '#8e6c8a', '#3d8a8a', '#c49a3a', '#5d6d7e', '#b5566b', '#7a8b3f', '#4a6fa5', '#9c6644', '#507d6a'];
const SKINS = ['#f1c9a5', '#d8a27a', '#a8714f', '#7a4e33', '#e9b892'];
const HAIR = ['#2b1d14', '#5a3a22', '#141414', '#8a6a3c', '#b04a2a'];
const PANTS = ['#33415c', '#3b3b3b', '#4b3a2a', '#2f4858'];

export type PersonPose = 'type' | 'rest' | 'raise' | 'sitpanic' | 'walk' | 'run' | 'panic' | 'carry' | 'swing' | 'sweep' | 'flee' | 'idle';
export type Tool = 'pickaxe' | 'hammer' | 'drill' | 'broom';

/** How a person looks: drawn once per id (seeded), reused every frame. */
export type Look = { ph: number; shirt: string; skin: string; hair: string; pants: string; helmet?: string; long: boolean };

const seededLocal = (n: number) => {
  const x = Math.sin(n * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};

export function lookOf(id: number, shirt: string, helmet?: string): Look {
  return {
    ph: seededLocal(id + 3) * TAU,
    shirt,
    skin: SKINS[Math.floor(seededLocal(id + 11) * SKINS.length)],
    hair: HAIR[Math.floor(seededLocal(id + 21) * HAIR.length)],
    pants: PANTS[Math.floor(seededLocal(id + 31) * PANTS.length)],
    helmet,
    long: seededLocal(id + 51) > 0.6,
  };
}

/** Darker or lighter shade of a #rrggbb colour (k < 1 darker). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const shadeCache = new Map<string, string>();
const shaded = (hex: string, k: number) => {
  const key = hex + k;
  let v = shadeCache.get(key);
  if (!v) shadeCache.set(key, (v = shade(hex, k)));
  return v;
};

export type PersonOpts = {
  t: number;
  pose: PersonPose;
  look: Look;
  face?: 1 | -1;
  /** Animation speed multiplier (typing, walking, swinging). */
  speed?: number;
  sweat?: boolean;
  tool?: Tool;
  /** Swing lines behind the tool. */
  lines?: boolean;
};

/**
 * A person with feet at (x, y), scale s. Seated poses draw no legs (they are behind the desk). Facing the viewer
 * when seated or panicking, in profile when moving.
 */
export function person(c: Ctx, x: number, y: number, s: number, o: PersonOpts): void {
  const { t, look } = o;
  const sp = o.speed ?? 1;
  const pose = o.pose;
  c.save();
  c.translate(x, y);
  c.scale(s * (o.face === -1 ? -1 : 1), s);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const seated = pose === 'type' || pose === 'rest' || pose === 'raise' || pose === 'sitpanic';
  let leg = 0;
  let bob = 0;
  const walkRate = pose === 'run' || pose === 'panic' || pose === 'flee' ? 14 : 7;
  if (!seated && pose !== 'swing' && pose !== 'idle') {
    const k = t * walkRate * sp + look.ph;
    leg = Math.sin(k) * (walkRate > 7 ? 0.8 : 0.55);
    bob = Math.abs(Math.sin(k)) * (walkRate > 7 ? 2.2 : 1.4);
    if (pose === 'sweep') {
      leg *= 0.5;
      bob *= 0.5;
    }
  }
  // ground shadow
  if (!seated) ellipse(c, 0, 0.5, 9, 2.2, 'rgba(0,0,0,0.22)');
  // legs and shoes
  if (!seated) {
    const lx = Math.sin(leg) * 9;
    c.strokeStyle = shaded(look.pants, 0.8);
    c.lineWidth = 4.4;
    line(c, 0, -13 - bob, -lx, -0.5);
    c.strokeStyle = look.pants;
    line(c, 0, -13 - bob, lx, -0.5);
    c.strokeStyle = '#2a2622';
    c.lineWidth = 4.2;
    line(c, lx, -0.5, lx + 3.2, -0.5);
    line(c, -lx, -0.5, -lx + 3.2, -0.5);
  }
  const lean = pose === 'rest' ? -0.16 : pose === 'run' || pose === 'flee' ? 0.18 : 0;
  const by = -bob;
  c.save();
  if (lean) {
    c.translate(0, -13 + by);
    c.rotate(lean);
    c.translate(0, 13 - by);
  }
  // body with a collar and a little shading
  rr(c, -6.8, -28 + by, 13.6, 16.5, 4, look.shirt);
  rr(c, 1.5, -27 + by, 4.6, 15, 3, shaded(look.shirt, 0.86));
  c.fillStyle = shaded(look.shirt, 0.7);
  c.beginPath();
  c.moveTo(-3, -28 + by);
  c.lineTo(0, -24.5 + by);
  c.lineTo(3, -28 + by);
  c.fill();
  const sh = -25 + by;
  c.lineWidth = 3.6;
  c.strokeStyle = look.shirt;
  const hand = (hx: number, hy: number) => circle(c, hx, hy, 1.9, look.skin);
  if (pose === 'type') {
    const j = Math.sin(t * 22 * sp + look.ph) * 1.6;
    line(c, -5, sh, -7, -17 + by + j);
    line(c, 5, sh, 7, -17 + by - j);
    hand(-7, -16.5 + by + j);
    hand(7, -16.5 + by - j);
  } else if (pose === 'rest') {
    // hands behind the head
    line(c, -5, sh, -9, -36 + by);
    line(c, 5, sh, 9, -36 + by);
  } else if (pose === 'raise') {
    const w = Math.sin(t * 6 + look.ph) * 1.5;
    line(c, 5, sh, 9 + w, -45 + by);
    hand(9 + w, -46 + by);
    line(c, -5, sh, -7, -17 + by);
    hand(-7, -16.5 + by);
  } else if (pose === 'panic' || pose === 'sitpanic') {
    const w = Math.sin(t * 16 + look.ph) * 3;
    line(c, -5, sh, -9 + w, -40 + by);
    line(c, 5, sh, 9 - w, -40 + by);
    hand(-9 + w, -41 + by);
    hand(9 - w, -41 + by);
  } else if (pose === 'carry') {
    line(c, 4, sh, 11, -19 + by);
    line(c, -3, sh, 9, -18 + by);
    rr(c, 7, -28 + by, 10, 12, 1, '#fbfaf5');
    c.strokeStyle = '#c9c4b8';
    c.lineWidth = 0.8;
    line(c, 9, -25 + by, 15, -25 + by);
    line(c, 9, -22.5 + by, 15, -22.5 + by);
    line(c, 9, -20 + by, 13, -20 + by);
  } else if (pose === 'swing') {
    swingArm(c, t, sp, look, sh, o.tool ?? 'pickaxe', Boolean(o.lines));
  } else if (pose === 'sweep') {
    const a = Math.sin(t * 6 + look.ph) * 0.35;
    const hx = 6 + Math.sin(a) * 6;
    line(c, 2, sh, hx, -16 + by);
    line(c, -3, sh, hx - 2, -12 + by);
    c.strokeStyle = '#a0763f';
    c.lineWidth = 1.8;
    const bx = 14 + Math.sin(a) * 9;
    line(c, hx - 4, -20 + by, bx, -1);
    c.fillStyle = '#d9b45a';
    c.beginPath();
    c.moveTo(bx - 4, -4);
    c.lineTo(bx + 6, -4);
    c.lineTo(bx + 8, 0);
    c.lineTo(bx - 6, 0);
    c.fill();
  } else if (pose === 'idle') {
    // standing at ease, leaning on the tool planted beside
    const breathe = Math.sin(t * 1.5 + look.ph) * 0.4;
    line(c, -3, sh, -5, -14 + by);
    line(c, 4, sh, 10, -20 + by + breathe);
    circle(c, -5, -13.5 + by, 1.9, look.skin);
    circle(c, 10, -20 + by + breathe, 1.9, look.skin);
    // the tool rests beside the miner, each in its own shape (see toolAt; only the mine passes a tool)
    if (o.tool === 'drill') drillAt(c, 13, -30, Math.PI / 2, 0);
    else if (o.tool === 'hammer') toolAt(c, 'hammer', 11, -20 + by, Math.PI / 2, 15);
    else if (o.tool === 'pickaxe') toolAt(c, 'pickaxe', 12, -0.5, -Math.PI / 2 - 0.06, 25);
  } else if (pose === 'flee' && o.tool) {
    // tool over the shoulder
    line(c, 2, sh, 8, -30 + by);
    circle(c, 8, -30.5 + by, 1.9, look.skin);
    if (o.tool === 'drill') drillAt(c, 0, -30 + by, Math.PI, 0);
    else toolAt(c, o.tool === 'hammer' ? 'hammer' : 'pickaxe', 9, -33 + by, 2.55, o.tool === 'hammer' ? 12 : 21);
  } else {
    const a = Math.sin(t * walkRate * sp + look.ph) * 0.7;
    line(c, 0, sh, Math.sin(-a) * 8, -14 + by);
    line(c, 0, sh, Math.sin(a) * 8, -14 + by);
  }
  // head
  const hy = -33.5 + by;
  circle(c, 0, hy, 5.9, look.skin);
  const front = seated || pose === 'panic';
  if (front) {
    circle(c, -2, hy - 0.3, 0.9, '#2a2622');
    circle(c, 2, hy - 0.3, 0.9, '#2a2622');
    if (pose === 'panic' || pose === 'sitpanic') ellipse(c, 0, hy + 2.8, 1.5, 1.2, '#2a2622');
    else {
      c.strokeStyle = '#2a2622';
      c.lineWidth = 0.7;
      c.beginPath();
      c.arc(0, hy + 1.4, 1.6, 0.3, Math.PI - 0.3);
      c.stroke();
    }
  } else {
    circle(c, 2.8, hy - 0.3, 0.9, '#2a2622');
    circle(c, -3.6, hy + 0.6, 1.1, shaded(look.skin, 0.85));
  }
  if (look.helmet) {
    c.beginPath();
    c.arc(0, hy - 1.5, 6.7, Math.PI, 0);
    c.fillStyle = look.helmet;
    c.fill();
    rr(c, -7.8, hy - 2.2, 15.6, 2.2, 1, shaded(look.helmet, 0.8));
    circle(c, front ? 0 : 5, hy - 4.6, 1.9, '#fff6c2');
  } else {
    c.beginPath();
    c.arc(0, hy - 1, 6.1, Math.PI * 1.02, Math.PI * 1.98);
    c.fillStyle = look.hair;
    c.fill();
    if (look.long && !front) rr(c, -6.2, hy - 2, 3.4, 8, 1.5, look.hair);
    if (look.long && front) {
      rr(c, -6.4, hy - 2, 2.4, 7, 1.2, look.hair);
      rr(c, 4, hy - 2, 2.4, 7, 1.2, look.hair);
    }
  }
  if (o.sweat) {
    const p = (t * 1.6 * sp + look.ph) % 1;
    c.globalAlpha = 1 - p;
    ellipse(c, 6.8, hy - 2 + p * 6, 1.1, 1.6, '#7fc7ff');
    c.globalAlpha = 1;
  }
  c.restore();
  c.restore();
}

/** The arm and the tool of a miner at the rock face (facing right). */
function swingArm(c: Ctx, t: number, sp: number, look: Look, sh: number, tool: Tool, lines: boolean): void {
  if (tool === 'drill') {
    // a jackhammer held level against the rock, shaking
    const j = Math.sin(t * 60 * sp) * 0.8;
    drillAt(c, 7, -19.5, 0, j);
    c.strokeStyle = look.shirt;
    c.lineWidth = 3.6;
    line(c, 2, sh, 6, -20 + j);
    line(c, -3, sh, 10, -14 + j);
    circle(c, 6, -20 + j, 1.9, look.skin);
    circle(c, 10, -14 + j, 1.9, look.skin);
    // vibration marks: always on, it is a power tool
    c.strokeStyle = 'rgba(255,240,200,0.8)';
    c.lineWidth = 0.9;
    for (let k = 0; k < 2; k++) {
      const yy = k ? -11.5 : -28;
      c.beginPath();
      c.moveTo(9, yy + j);
      for (let q = 1; q <= 4; q++) c.lineTo(9 + q * 2.5, yy + (q % 2 ? -1.4 : 1.4) + j);
      c.stroke();
    }
    if (lines) {
      c.strokeStyle = 'rgba(255,240,200,0.75)';
      c.lineWidth = 1;
      for (let k = 0; k < 3; k++) line(c, 38 + k * 2, -24 + k * 4, 42 + k * 2, -25 + k * 4);
    }
    return;
  }
  const rate = tool === 'hammer' ? 8 : 5;
  const p = (Math.sin(t * rate * sp + look.ph) + 1) / 2;
  const a = -2.3 + p * 2.0;
  const ex = Math.cos(a) * 11;
  const ey = sh + Math.sin(a) * 11;
  line(c, 2, sh, ex, ey);
  circle(c, ex, ey, 1.9, look.skin);
  const len = tool === 'hammer' ? 9 : 16;
  if (lines) {
    c.strokeStyle = 'rgba(255,240,200,0.55)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(2, sh, 11 + len, a - 0.9, a - 0.15);
    c.stroke();
    c.beginPath();
    c.arc(2, sh, 7 + len, a - 0.7, a - 0.2);
    c.stroke();
  }
  toolAt(c, tool === 'hammer' ? 'hammer' : 'pickaxe', ex, ey, a, len);
}

/**
 * A pickaxe or a sledgehammer held at (ex, ey), its handle `len` units long at angle `a`. The two must not be
 * mixed up at the mine's scale (the author's scene review saw an old pickaxe as a sledgehammer). The pickaxe has a long handle and a
 * curved, double-pointed steel head across it; the sledgehammer a short, thicker handle and a heavy block.
 */
export function toolAt(c: Ctx, tool: 'pickaxe' | 'hammer', ex: number, ey: number, a: number, len: number): void {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const nx = -dy;
  const ny = dx;
  const hx = ex + dx * len;
  const hy = ey + dy * len;
  c.strokeStyle = '#7a5531';
  c.lineWidth = tool === 'hammer' ? 2.8 : 2.2;
  line(c, ex - dx * 2, ey - dy * 2, hx, hy);
  if (tool === 'hammer') {
    c.save();
    c.translate(hx, hy);
    c.rotate(a);
    rr(c, -4, -6.5, 8, 13, 1.2, '#4b5157');
    rr(c, -4, -6.5, 8, 2.2, 0.8, '#8a929a');
    rr(c, -4, 4.3, 8, 2.2, 0.8, '#8a929a');
    c.restore();
    return;
  }
  // a crescent: two pointed tips bent away from the hands, filled so it reads as steel, not a bar
  c.fillStyle = '#c3cad1';
  c.beginPath();
  c.moveTo(hx + nx * 10.5 - dx * 4.5, hy + ny * 10.5 - dy * 4.5);
  c.quadraticCurveTo(hx + dx * 6.5, hy + dy * 6.5, hx - nx * 10.5 - dx * 4.5, hy - ny * 10.5 - dy * 4.5);
  c.quadraticCurveTo(hx - dx * 0.5, hy - dy * 0.5, hx + nx * 10.5 - dx * 4.5, hy + ny * 10.5 - dy * 4.5);
  c.fill();
  c.strokeStyle = '#5f676f';
  c.lineWidth = 0.6;
  c.stroke();
  circle(c, hx + dx * 0.6, hy + dy * 0.6, 1.3, '#5f676f');
}

/** A jackhammer at (x, y) turned by `a`, shaken by `j`: a yellow body with grooves, an air hose and a long spiral bit. */
export function drillAt(c: Ctx, x: number, y: number, a: number, j: number): void {
  c.save();
  c.translate(x, y + j);
  c.rotate(a);
  c.strokeStyle = '#1f1f1f';
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(-2, 2);
  c.quadraticCurveTo(-12, 10, -16, 18);
  c.stroke();
  c.strokeStyle = '#222';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(-1, 0, 4.2, Math.PI / 2, Math.PI * 1.5);
  c.stroke();
  rr(c, -1, -5.5, 15, 11, 2.5, '#e3b230');
  rr(c, -1, -5.5, 15, 3, 1.5, '#f2cc5a');
  c.strokeStyle = '#8a6a14';
  c.lineWidth = 0.8;
  for (let k = 0; k < 3; k++) line(c, 3 + k * 3, -2, 3 + k * 3, 3.5);
  rr(c, 14, -2.6, 4, 5.2, 1, '#3a3a3a');
  c.strokeStyle = '#c3cad1';
  c.lineWidth = 2.2;
  line(c, 18, 0, 30, 0);
  c.strokeStyle = '#6b737b';
  c.lineWidth = 0.7;
  for (let k = 0; k < 4; k++) line(c, 19 + k * 2.6, -1.3, 20.4 + k * 2.6, 1.3);
  c.restore();
}
