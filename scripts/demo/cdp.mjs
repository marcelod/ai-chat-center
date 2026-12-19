// A minimal Chrome DevTools Protocol client (Node's built-in WebSocket, no dependency) for the demo captures:
// headless Chrome with its own profile, screenshots and screencast recording.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launchChrome({ profile, env, chrome = '/usr/bin/google-chrome' }) {
  fs.mkdirSync(profile, { recursive: true });
  const portFile = path.join(profile, 'DevToolsActivePort');
  fs.rmSync(portFile, { force: true });
  const args = [
    '--headless=new',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--disable-background-networking',
    '--disable-component-update',
    '--no-sandbox', // inside the demo's bubblewrap sandbox, where Chrome's own cannot start
    '--hide-scrollbars',
    '--mute-audio',
    '--force-color-profile=srgb',
    '--window-size=1440,900',
    'about:blank',
  ];
  const child = spawn(chrome, args, { env, stdio: 'ignore' });
  for (let i = 0; i < 150 && !fs.existsSync(portFile); i++) await sleep(100);
  const port = Number(fs.readFileSync(portFile, 'utf8').split('\n')[0]);
  return { child, port };
}

export class Page {
  static async open(port) {
    const r = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' });
    const t = await r.json();
    const p = new Page(t.webSocketDebuggerUrl);
    await p.ready;
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    return p;
  }

  constructor(url) {
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.ws = new WebSocket(url);
    this.ready = new Promise((res, rej) => {
      this.ws.onopen = res;
      this.ws.onerror = rej;
    });
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { res, rej } = this.pending.get(m.id);
        this.pending.delete(m.id);
        if (m.error) rej(new Error(`${m.error.message} ${m.error.data ?? ''}`));
        else res(m.result);
      } else if (m.method) {
        for (const fn of this.listeners.get(m.method) ?? []) fn(m.params);
      }
    };
  }

  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method).delete(fn);
  }

  async viewport(width, height, scale) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  }

  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(`eval failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}\n${expr.slice(0, 300)}`);
    return r.result.value;
  }

  /** Calls `fn` (a function, serialized) in the page with JSON arguments. */
  run(fn, ...args) {
    return this.eval(`(${fn.toString()})(...${JSON.stringify(args)})`);
  }

  async waitFor(fn, { timeout = 15_000, every = 150, args = [] } = {}) {
    const end = Date.now() + timeout;
    for (;;) {
      const v = await this.run(fn, ...args).catch(() => null);
      if (v) return v;
      if (Date.now() > end) throw new Error(`timed out waiting for ${fn.toString().slice(0, 200)} ${JSON.stringify(args)}`);
      await sleep(every);
    }
  }

  async goto(url) {
    const loaded = new Promise((r) => {
      const off = this.on('Page.loadEventFired', () => {
        off();
        r();
      });
    });
    await this.send('Page.navigate', { url });
    await loaded;
  }

  async reload() {
    const loaded = new Promise((r) => {
      const off = this.on('Page.loadEventFired', () => {
        off();
        r();
      });
    });
    await this.send('Page.reload', { ignoreCache: true });
    await loaded;
  }

  async screenshot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }

  /** The centre of the first visible element matching `selector` whose text, label or title holds `text`. */
  async find(selector, text, timeout = 15_000) {
    return this.waitFor(
      (sel, txt) => {
        const els = [...document.querySelectorAll(sel)].filter(
          (e) => !txt || (e.textContent ?? '').includes(txt) || (e.getAttribute('aria-label') ?? '').includes(txt) || (e.getAttribute('title') ?? '').includes(txt),
        );
        const el = els.find((e) => e.getClientRects().length);
        if (!el) return null;
        el.scrollIntoView({ block: 'nearest' });
        const r = el.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      },
      { args: [selector, text ?? null], timeout },
    );
  }

  /** Real input events: a click on the first element matching `selector` (and `text`). */
  async click(selector, text) {
    const box = await this.find(selector, text);
    await this.mouse(box.x, box.y);
    return box;
  }

  async mouse(x, y) {
    if (this.cursor) await this.moveCursor(x, y);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  /** Types like a person: one character at a time. */
  async type(text, { delay = 55 } = {}) {
    for (const ch of text) {
      await this.send('Input.insertText', { text: ch });
      await sleep(delay + Math.random() * delay * 0.6);
    }
  }

  async key(key, { code = key, keyCode = 13, text } = {}) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, text: text ?? (key === 'Enter' ? '\r' : undefined) });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
  }

  /** A visible pointer for the recordings (headless Chrome draws none). */
  async showCursor() {
    this.cursor = true;
    await this.eval(`(() => {
      if (document.getElementById('__demo_cursor')) return;
      const c = document.createElement('div');
      c.id = '__demo_cursor';
      c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 2l14 10-6 1.5L15 21l-3 1.5-3-7.5-5 4z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
      Object.assign(c.style, { position: 'fixed', left: '0px', top: '0px', zIndex: 2147483647, pointerEvents: 'none', transition: 'transform 0.5s cubic-bezier(.4,0,.2,1)', transform: 'translate(' + (innerWidth * 0.55) + 'px,' + (innerHeight * 0.55) + 'px)' });
      document.documentElement.appendChild(c);
    })()`);
  }

  async moveCursor(x, y) {
    await this.eval(`(() => { const c = document.getElementById('__demo_cursor'); if (c) c.style.transform = 'translate(${x - 4}px,${y - 2}px)'; })()`);
    await sleep(600);
  }

  /** Starts a screencast; stop() returns the frames ({ data: Buffer, t: seconds }). */
  async startRecording({ width, height }) {
    const frames = [];
    const off = this.on('Page.screencastFrame', (p) => {
      frames.push({ data: Buffer.from(p.data, 'base64'), t: p.metadata.timestamp });
      this.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
    });
    await this.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: width, maxHeight: height, everyNthFrame: 1 });
    return {
      stop: async () => {
        await this.send('Page.stopScreencast');
        off();
        return frames;
      },
    };
  }

  close() {
    this.ws.close();
  }
}

/**
 * Encodes screencast frames (irregular times) into a constant 30 fps WebM (VP9) and MP4 (H.264), plus a poster PNG
 * (the frame shown at `poster` seconds).
 */
export function encode(frames, { dir, name, width, height, poster = 2, tail = 1.5 }) {
  if (!frames.length) throw new Error(`no frames for ${name}`);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(dir, `.${name}-`));
  const file = (i) => path.join(tmp, `${String(i).padStart(5, '0')}.jpg`);
  const list = [];
  let acc = 0;
  let posterFrame = frames.length - 1;
  frames.forEach((f, i) => {
    fs.writeFileSync(file(i), f.data);
    const next = frames[i + 1];
    const dur = next ? Math.max(0.001, next.t - f.t) : tail;
    if (posterFrame === frames.length - 1 && acc + dur > poster) posterFrame = i;
    acc += dur;
    list.push(`file '${file(i)}'`, `duration ${dur.toFixed(4)}`);
  });
  list.push(`file '${file(frames.length - 1)}'`);
  const listFile = path.join(tmp, 'list.txt');
  fs.writeFileSync(listFile, `${list.join('\n')}\n`);
  const vf = `fps=30,scale=${width}:${height}:flags=lanczos,format=yuv420p`;
  const base = ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-an', '-vf', vf];
  const ff = (args) => {
    const r = spawnSync('/usr/bin/ffmpeg', args, { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
  };
  const mp4 = path.join(dir, `${name}.mp4`);
  const webm = path.join(dir, `${name}.webm`);
  ff([...base, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-profile:v', 'high', '-movflags', '+faststart', mp4]);
  ff([...base, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '36', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', webm]);
  ff(['-y', '-hide_banner', '-loglevel', 'error', '-i', file(posterFrame), '-vf', `scale=${width}:${height}:flags=lanczos`, path.join(dir, `${name}-poster.png`)]);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { mp4, webm, seconds: acc };
}
