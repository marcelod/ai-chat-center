// Claude Code hooks module (a "mod", listed under `modules` in plugin/hooks/hooks.json), bundled by
// scripts/build.mjs into plugin/dist/suggestion.mjs. Spec 2026-12-02-next-message-suggestion.
//
// It hears `prompt.suggest`, the dim next-message suggestion Claude Code shows in its prompt box after a turn,
// and keeps the latest one per session in `<state home>/suggestions/<sid>.json` for the hub, which shows it in
// the app's field, only for sessions connected with /cc. The file goes away when a turn starts
// (`session.state` busy) or the session ends.
//
// It runs inside Claude Code, in the hooks-module environment: no Node, no DOM, only `$` (the engine). So it
// imports nothing from src/ that touches Node, and keeps its own small structural types instead of the
// engine's `claude-code` declarations (the API is early access: a changed shape only means no suggestion).
// It never throws into the engine and writes nothing to stderr: a failure is noted in
// `<state home>/logs/suggestion-module.log` (the error's name and message, never the suggestion's text).
import { cleanSuggestion, type SuggestionFile } from '../shared/nextSuggestion.js';

export type ModEngine = {
  env: { get(name: string): Promise<string | undefined> };
  fs: {
    write(path: string, data: string): Promise<unknown>;
    rename(from: string, to: string): Promise<void>;
    remove(path: string): Promise<unknown>;
    stat(path: string): Promise<unknown>;
  };
  session: { info(): Promise<{ transcriptPath?: string }> };
};
type Next<I, R> = (e: I) => Promise<R>;
type Hook<I, R> = ($: ModEngine, e: I, next: Next<I, R>) => Promise<R>;
export type SuggestInput = { text: string; origin: { kind: string } };
export type StateInput = { status: string };
export type ModOn = {
  (event: 'prompt.suggest', hook: Hook<SuggestInput, unknown>): void;
  (event: 'session.state', hook: Hook<StateInput, unknown>): void;
  (event: 'session.end', hook: Hook<unknown, unknown>): void;
};

const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const isAbsolute = (p: string) => p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\');

/** The AI Chat Center state folder, as src/core/paths.ts finds it; null when it cannot be told. */
export async function stateHome($: ModEngine): Promise<string | null> {
  const custom = await $.env.get('AI_CHAT_CENTER_HOME');
  if (custom) return isAbsolute(custom) ? custom.replace(/[\\/]+$/, '') : null; // relative: the hook's cwd is not the hub's
  const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE'));
  return home && isAbsolute(home) ? `${home.replace(/[\\/]+$/, '')}/.ai-chat-center` : null;
}

/** The session id: the transcript file's name (`<sid>.jsonl`), as the hooks register it. */
export async function sessionId($: ModEngine): Promise<string | null> {
  const { transcriptPath } = await $.session.info();
  const m = /([^\\/]+)\.jsonl$/.exec(transcriptPath ?? '');
  return m && SESSION_ID_RE.test(m[1]!) ? m[1]! : null;
}

async function note($: ModEngine, home: string, err: unknown): Promise<void> {
  try {
    const e = err as { name?: unknown; message?: unknown; code?: unknown } | null;
    const what = [e?.name, e?.code, e?.message].filter((x) => typeof x === 'string').join(' ').slice(0, 300);
    await $.fs.write(`${home}/logs/suggestion-module.log`, `${new Date().toISOString()} ${what || 'error'}\n`);
  } catch {
    /* nowhere to note it */
  }
}

/** Writes the suggestion for the hub: a temporary name, then a rename (the hub never reads half a file). */
export async function saveSuggestion($: ModEngine, text: string, now: () => Date = () => new Date()): Promise<void> {
  const home = await stateHome($);
  if (!home) return;
  try {
    const clean = cleanSuggestion(text);
    const sid = await sessionId($);
    if (!clean || !sid) return;
    // Only for a session connected with /cc (its registration is there): the hub shows no other, and an
    // unconnected session leaves nothing behind.
    const registered = await $.fs.stat(`${home}/sessions/${sid}.json`).then(() => true, () => false);
    if (!registered) return;
    const file = `${home}/suggestions/${sid}.json`;
    const body: SuggestionFile = { v: 1, sessionId: sid, text: clean, at: now().toISOString() };
    const tmp = `${file}.${Math.random().toString(36).slice(2)}.tmp`;
    await $.fs.write(tmp, JSON.stringify(body));
    try {
      await $.fs.rename(tmp, file);
    } catch (e) {
      await $.fs.remove(tmp).catch(() => undefined);
      throw e;
    }
  } catch (e) {
    await note($, home, e);
  }
}

/** Removes the session's suggestion, if any. */
export async function clearSuggestion($: ModEngine): Promise<void> {
  try {
    const home = await stateHome($);
    const sid = await sessionId($);
    if (home && sid) await $.fs.remove(`${home}/suggestions/${sid}.json`);
  } catch {
    /* usually: there was none */
  }
}

// A function declaration: `claude plugin validate` reads the bundle and wants `register` declared at its top.
export function register(on: ModOn): void {
  on('prompt.suggest', async ($, e, next) => {
    const r = await next(e);
    // Only Claude Code's own guess; a plugin's proposal is that plugin's business.
    if (e?.origin?.kind === 'suggestion' && typeof e.text === 'string') await saveSuggestion($, e.text);
    return r;
  });
  on('session.state', async ($, e, next) => {
    const r = await next(e);
    if (e?.status === 'busy') await clearSuggestion($);
    return r;
  });
  on('session.end', async ($, e, next) => {
    await clearSuggestion($);
    return next(e);
  });
}
