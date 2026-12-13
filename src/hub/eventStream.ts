import type http from 'node:http';
import type { Provider } from './providerApi.js';
import type { ProviderChange } from '../shared/types.js';
import { writePresence } from '../core/presence.js';
import { repeatFilter } from '../core/logFile.js';

const HEARTBEAT_MS = 15_000;

/**
 * The app's event stream (GET /api/stream): the open pages, the provider poll that runs while one is open, the
 * heartbeat and the presence file that tells the hooks an app page is open.
 */
export interface EventStream {
  /** How many pages hold the stream. */
  size(): number;
  /** Takes over the response of an authorized GET /api/stream (`remote`: a paired phone's, spec 2026-12-13-phone-access). */
  open(res: http.ServerResponse, o?: { remote?: boolean }): void;
  /** How many pages of this computer (not phones) hold the stream. */
  localSize(): number;
  /** Writes a raw frame to the pages of this computer only. */
  writeLocal(frame: string): void;
  /** Sends a provider change to every open page. */
  fanOut(c: ProviderChange): void;
  /** Writes a raw frame to every open page. */
  writeAll(frame: string): void;
  /** The hub is stopping: no more polls, heartbeats or presence writes. */
  stop(): void;
  /** Ends every open stream with `bye` and forgets them. */
  sayBye(): void;
}

export function createEventStream(o: { provider: Provider; pollMs: number; pollTimeoutMs: number; log: (msg: string) => void }): EventStream {
  const { provider, pollMs, pollTimeoutMs, log } = o;
  const clients = new Set<http.ServerResponse>();
  const remote = new WeakSet<http.ServerResponse>();
  let pollTimer: NodeJS.Timeout | null = null;
  let heartbeat: NodeJS.Timeout | null = null;
  let closed = false;

  const publishPresence = () => {
    writePresence(clients.size).catch((e) => log(`presence write failed: ${(e as Error).message}`));
  };
  const fanOut = (c: ProviderChange) => {
    const frame = `event: ${c.type}\ndata: ${JSON.stringify(c)}\n\n`;
    for (const r of clients) r.write(frame);
  };
  let pollGen = 0;
  let inFlight: Promise<void> | null = null;
  // A failing poll fails again twice a second: the same line is written once, then counted (logFile.ts).
  const pollLog = repeatFilter(log);
  const schedulePoll = (gen: number) => {
    pollTimer = setTimeout(async () => {
      if (gen !== pollGen) return;
      // Never overlap polls, even across generations: wait for any in-flight poll first.
      while (inFlight) {
        await inFlight;
        if (gen !== pollGen) return;
      }
      let changes: ProviderChange[] = [];
      let timer: NodeJS.Timeout | undefined;
      // One source of truth: the timeout wins only while the poll has not settled; then its result is late.
      let settled = false;
      let timedOut = false;
      try {
        const real = Promise.resolve().then(() => provider.poll());
        // A poll that outlives the timeout has already taken its changes from the provider: they are sent
        // when it ends (once: the timed-out path sends nothing). The next poll waits for this one (inFlight).
        const tracked: Promise<void> = real.then(
          (late) => {
            settled = true;
            if (!timedOut || closed || gen !== pollGen) return;
            pollLog(`late poll ended with ${late.length} change(s)`);
            for (const c of late) fanOut(c);
          },
          (e) => {
            settled = true;
            if (timedOut) pollLog(`late poll failed: ${(e as Error).message}`);
          },
        ).finally(() => {
          if (inFlight === tracked) inFlight = null;
        });
        inFlight = tracked;
        const timeout = new Promise<null>((resolve) => {
          timer = setTimeout(() => {
            if (settled) return;
            timedOut = true;
            resolve(null);
          }, pollTimeoutMs);
        });
        const r = await Promise.race([real, timeout]);
        if (timedOut) pollLog('poll timed out');
        else if (r) changes = r;
      } catch (e) {
        pollLog(`poll failed: ${(e as Error).message}`);
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (gen !== pollGen) return;
      for (const c of changes) fanOut(c);
      if (clients.size > 0 && !closed) schedulePoll(gen);
      else pollTimer = null;
    }, pollMs);
  };
  const startTimers = () => {
    if (pollTimer || heartbeat) return;
    schedulePoll(++pollGen);
    heartbeat = setInterval(() => {
      for (const r of clients) r.write(': heartbeat\n\n');
      publishPresence();
    }, HEARTBEAT_MS);
  };
  const stopTimers = () => {
    pollGen++;
    if (pollTimer) clearTimeout(pollTimer);
    if (heartbeat) clearInterval(heartbeat);
    pollTimer = heartbeat = null;
  };

  return {
    size: () => clients.size,
    open(res, o) {
      if (o?.remote) remote.add(res);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      clients.add(res);
      startTimers();
      publishPresence();
      res.on('close', () => {
        clients.delete(res);
        if (!closed) publishPresence();
        if (clients.size === 0) stopTimers();
      });
    },
    fanOut,
    localSize: () => [...clients].filter((r) => !remote.has(r)).length,
    writeLocal(frame) {
      for (const r of clients) if (!remote.has(r)) r.write(frame);
    },
    writeAll(frame) {
      for (const r of clients) r.write(frame);
    },
    stop() {
      closed = true;
      stopTimers();
    },
    sayBye() {
      for (const r of clients) r.end('event: bye\ndata: {"reason":"stopped"}\n\n');
      clients.clear();
    },
  };
}
