// Long-conversation benchmark (spec 2026-12-01-perf-long-chat): mounts ChatView with N synthetic events and
// times, in the browser, opening the conversation (render to painted), an update from another session (the
// App re-renders ChatView with new callbacks and the same events), a new message in this conversation, and
// an in-chat search for a word of an old message. ?n=4000&runs=5 ; results in window.__bench and the console.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import '../src/index.css';
import type { ChatEvent, SessionView } from '@shared/types';
import { LangProvider } from '../src/i18n';
import { ChatView } from '../src/components/ChatView';

const params = new URLSearchParams(location.search);
const N = Number(params.get('n') ?? 1600);
const RUNS = Number(params.get('runs') ?? 5);

const words = 'the hub reads each transcript and the app shows every bubble while the session works on billing reports cobrança função'.split(' ');
const sentence = (i: number, len: number) => Array.from({ length: len }, (_, k) => words[(i * 7 + k * 3) % words.length]).join(' ');

/** About 2 KB per event on average, like the largest real conversation (1595 events, 3.2 MB). */
function makeEvents(n: number): ChatEvent[] {
  const out: ChatEvent[] = [];
  const t0 = Date.parse('2026-11-01T00:00:00.000Z');
  for (let i = 0; i < n; i++) {
    const ts = new Date(t0 + i * 1000).toISOString();
    const id = `e${i}`;
    switch (i % 5) {
      case 0:
        out.push({ kind: 'user', id, ts, text: `${sentence(i, 12)} (message ${i})`, origin: i % 2 ? 'app' : 'terminal' });
        break;
      case 1:
      case 3:
        out.push({
          kind: 'assistant',
          id,
          ts,
          text: `## Step ${i}\n\n${sentence(i, 60)}.\n\n- ${sentence(i + 1, 10)}\n- ${sentence(i + 2, 10)}\n- \`src/hub/provider.ts\`\n\n\`\`\`ts\nconst x${i} = ${i};\nfunction f${i}() { return x${i} * 2; }\n\`\`\`\n\n${sentence(i + 3, 40)} **marker${i}x**.`,
        });
        break;
      case 2:
        out.push({
          kind: 'actions',
          id,
          ts,
          items: Array.from({ length: 4 }, (_, k) => ({ toolUseId: `${id}-${k}`, name: k % 2 ? 'Read' : 'Bash', summary: `npm test -- file${k}.ts`, result: 'ok\n'.repeat(5) })),
        });
        break;
      default:
        out.push({ kind: 'agent', id, ts, from: 'reviewer', text: `${sentence(i, 30)}\n\n${sentence(i + 5, 50)}` });
    }
  }
  return out;
}

const session: SessionView = { sessionId: 'bench', name: 'bench', cwd: '/tmp/bench', state: 'idle', pendingAppMessageIds: [] };

let api: { bump: () => void; add: (e: ChatEvent) => void } | null = null;
function Host({ events: initial }: { events: ChatEvent[] }) {
  const [events, setEvents] = useState(initial);
  const [, setTick] = useState(0);
  api = { bump: () => setTick((n) => n + 1), add: (e) => setEvents((es) => [...es, e]) };
  // New inline callbacks on every render, as App passes them.
  return (
    <LangProvider lang="en">
      <ChatView session={session} events={events} pending={[]} loading={false} onSend={async () => {}} onRetry={() => {}} onRename={async () => {}} onRemove={async () => {}} onBack={() => {}} />
    </LangProvider>
  );
}

const painted = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Time to painted; `sync` gets the time of the React render and commit alone (no frame wait). */
async function timed(fn: () => void, sync?: number[]): Promise<number> {
  const t = performance.now();
  flushSync(fn);
  sync?.push(performance.now() - t);
  await painted();
  return performance.now() - t;
}

async function run() {
  const el = document.getElementById('root')!;
  const events = makeEvents(N);
  const open: number[] = [];
  const other: number[] = [];
  const otherSync: number[] = [];
  const newSync: number[] = [];
  const newMsg: number[] = [];
  const search: number[] = [];
  let bubbles = 0;
  for (let r = 0; r < RUNS; r++) {
    const root = createRoot(el);
    open.push(await timed(() => root.render(<Host events={events} />)));
    bubbles = el.querySelectorAll('[data-bubble]').length;
    for (let k = 0; k < 5; k++) other.push(await timed(() => api!.bump(), otherSync));
    for (let k = 0; k < 3; k++) {
      const i = N + r * 10 + k;
      newMsg.push(await timed(() => api!.add({ kind: 'assistant', id: `new${i}`, ts: new Date(Date.parse('2026-11-02T00:00:00.000Z') + i * 1000).toISOString(), text: `new message ${i}` }), newSync));
    }
    // In-chat search: open the bar, type a word of an old message (the 2nd event), wait for "i of n".
    (el.querySelector('button[aria-label="Search in this conversation"]') as HTMLButtonElement).click();
    await painted();
    const input = el.querySelector('input[type="search"]') as HTMLInputElement;
    const t = performance.now();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, 'marker1x');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    for (;;) {
      await painted();
      const status = [...el.querySelectorAll('[role="status"]')].map((s) => s.textContent ?? '').join(' ');
      if (/\d+ of \d+/.test(status) || performance.now() - t > 10000) break;
    }
    search.push(performance.now() - t);
    root.unmount();
    await painted();
  }
  const out = {
    n: N,
    runs: RUNS,
    bubblesRendered: bubbles,
    openMs: Math.round(median(open)),
    otherSessionUpdateMs: Math.round(median(other)),
    newMessageMs: Math.round(median(newMsg)),
    otherSessionRenderMs: +median(otherSync).toFixed(1),
    newMessageRenderMs: +median(newSync).toFixed(1),
    searchOldMs: Math.round(median(search)),
    raw: { open, other, newMsg, search },
  };
  (window as unknown as { __bench: unknown }).__bench = out;
  console.log('BENCH ' + JSON.stringify(out));
}

void run();
