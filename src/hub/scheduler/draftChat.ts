// "Configure with Claude" (spec 2026-12-12-scheduled-tasks, screen 10): the person describes a task, Claude asks what
// is missing and fills a draft. Each message runs Claude Code once in print mode with no tools and no saved session
// (`claude -p --tools ""`), in an empty folder, with the conversation on stdin; the answer is one JSON object. Claude
// can only write text: the hub keeps only the draft fields that pass the form's rules, the draft only fills the form,
// and activating goes through the form's confirmation.
import { spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cleanEnv, folderExists, FOLDER_MISSING, type RunFailure, type Spawn } from '../bgSessions.js';
import { CLAUDE_MISSING, ClaudeMissingError, claudeCommand, resolveClaude, type ClaudeResolver } from '../../core/claudePath.js';
import { paths } from '../../core/paths.js';
import {
  MAX_KEEP,
  MAX_MINUTES,
  MIN_MINUTES,
  SCHEDULE_MODES,
  validEffort,
  validFrequency,
  validModel,
  validPrompt,
  validScheduleName,
  validTime,
  type ScheduleDraft,
} from '../../shared/schedules.js';

export type DraftMessage = { role: 'user' | 'assistant'; text: string };
export type DraftAnswer = { reply: string; draft: Partial<ScheduleDraft> };
/** One model call: the whole prompt in, Claude's text answer out (`code`: why it did not run, when known). */
export type DraftModel = (prompt: string) => Promise<{ ok: true; text: string } | { ok: false; error: string; code?: RunFailure }>;

export const MAX_DRAFT_MESSAGES = 20;
export const MAX_DRAFT_TEXT = 4000;
const DRAFT_TIMEOUT_MS = 120_000;

export class DraftError extends Error {
  constructor(public code: 'invalid' | 'busy' | 'failed' | 'unreadable') {
    super(code);
    this.name = 'DraftError';
  }
}

/** The fixed arguments: print mode, no tools, no MCP servers, no slash commands, nothing saved, JSON out. */
export const DRAFT_ARGS = ['-p', '--tools', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--output-format', 'json', '--model', 'sonnet'];

/** Runs `claude -p` (DRAFT_ARGS) in `cwd` with `prompt` on stdin; the `result` text of its JSON answer. */
export function claudeDraftModel(o: {
  cwd: () => Promise<string>;
  spawn?: Spawn;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  /** The full path of `claude` (default: resolveClaude). */
  claude?: ClaudeResolver;
  /** Whether a folder exists (default: stat). */
  isDir?: (p: string) => boolean;
}): DraftModel {
  return async (prompt) => {
    const platform = o.platform ?? process.platform;
    const win = platform === 'win32';
    const spawn = o.spawn ?? (nodeSpawn as Spawn);
    const isDir = o.isDir ?? folderExists;
    const cwd = await o.cwd();
    if (!isDir(cwd)) return { ok: false, error: FOLDER_MISSING, code: 'folder-missing' };
    const exe = (o.claude ?? resolveClaude)();
    if (!exe) return { ok: false, error: CLAUDE_MISSING, code: 'claude-missing' };
    const env = cleanEnv(o.env ?? process.env);
    if (win) env.NoDefaultCurrentDirectoryInExePath = '1';
    return new Promise((resolve) => {
      let out = '';
      let err = '';
      let done = false;
      const finish = (r: { ok: true; text: string } | { ok: false; error: string; code?: RunFailure }) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(r);
      };
      let child;
      try {
        // Windows' claude.cmd: one command line for cmd.exe, of the constant arguments above ('' quoted as "").
        const c = claudeCommand(exe, DRAFT_ARGS, platform, env);
        child = spawn(c.file, c.args, { cwd, env, shell: c.shell, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      } catch (e) {
        return resolve({ ok: false, error: (e as Error).message });
      }
      const timer = setTimeout(() => {
        child.kill();
        finish({ ok: false, error: 'claude -p did not answer in time' });
      }, o.timeoutMs ?? DRAFT_TIMEOUT_MS);
      child.stdout?.on('data', (d: Buffer | string) => {
        if (out.length < 512 * 1024) out += String(d);
      });
      child.stderr?.on('data', (d: Buffer | string) => {
        if (err.length < 2000) err += String(d);
      });
      // ENOENT is also a folder that vanished meanwhile (see bgSessions.runClaudeProcess).
      child.on('error', (e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') return finish({ ok: false, error: e.message });
        finish(isDir(cwd) ? { ok: false, error: CLAUDE_MISSING, code: 'claude-missing' } : { ok: false, error: FOLDER_MISSING, code: 'folder-missing' });
      });
      child.on('close', (code: number | null) => {
        if (code !== 0) return finish({ ok: false, error: `claude -p exited with ${code}: ${(err || out).trim().split('\n')[0]?.slice(0, 200) ?? ''}` });
        try {
          const j = JSON.parse(out) as { result?: unknown; is_error?: unknown };
          if (j.is_error === true || typeof j.result !== 'string') return finish({ ok: false, error: 'claude -p answered with an error' });
          finish({ ok: true, text: j.result });
        } catch {
          finish({ ok: false, error: 'claude -p answered something that is not JSON' });
        }
      });
      child.stdin?.end(prompt);
    });
  };
}

/** The folder claude -p runs in: empty, under the state folder. */
export async function draftFolder(): Promise<string> {
  const dir = path.join(paths().home, 'drafts');
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/** The first JSON object in Claude's answer (bare, or in a ```json fence). */
export function parseAnswer(text: string): { reply?: unknown; draft?: unknown } | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1];
  const candidates = [fenced, text, text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)].filter((x): x is string => !!x && x.includes('{'));
  for (const c of candidates) {
    try {
      const j = JSON.parse(c.trim()) as unknown;
      if (j && typeof j === 'object' && !Array.isArray(j)) return j as { reply?: unknown; draft?: unknown };
    } catch {
      /* next */
    }
  }
  return null;
}

const intIn = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

/** Only the draft fields that pass the form's rules (the folder through `folder`, which gives its real path or null). */
export async function keepValid(raw: unknown, folder: (cwd: string) => Promise<string | null>): Promise<Partial<ScheduleDraft>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const d = raw as Record<string, unknown>;
  const out: Partial<ScheduleDraft> = {};
  if (typeof d.name === 'string' && validScheduleName(d.name.trim().slice(0, 80))) out.name = d.name.trim().slice(0, 80);
  if (validPrompt(d.prompt)) out.prompt = d.prompt as string;
  if (typeof d.cwd === 'string' && d.cwd) {
    const real = await folder(d.cwd).catch(() => null);
    if (real) out.cwd = real;
  }
  if (validFrequency(d.frequency)) {
    const f = d.frequency;
    out.frequency = f.kind === 'weekdays' ? { kind: 'weekdays', days: [...f.days].sort((a, b) => a - b) } : f;
  }
  if (validTime(d.time)) out.time = d.time as string;
  if (typeof d.model === 'string' && d.model && validModel(d.model)) out.model = d.model;
  if (typeof d.effort === 'string' && d.effort && validEffort(d.effort)) out.effort = d.effort;
  if (SCHEDULE_MODES.includes(d.mode as ScheduleDraft['mode'])) out.mode = d.mode as ScheduleDraft['mode'];
  if (intIn(d.maxMinutes, MIN_MINUTES, MAX_MINUTES)) out.maxMinutes = d.maxMinutes as number;
  if (intIn(d.keepRuns, 1, MAX_KEEP)) out.keepRuns = d.keepRuns as number;
  if (typeof d.askMissed === 'boolean') out.askMissed = d.askMissed;
  if (typeof d.notify === 'boolean') out.notify = d.notify;
  return out;
}

export function draftPrompt(o: { messages: DraftMessage[]; draft: Partial<ScheduleDraft>; home: string; folders: string[]; timezone: string; language: string }): string {
  const talk = o.messages.map((m) => `${m.role === 'user' ? 'PERSON' : 'YOU'}: ${m.text}`).join('\n\n');
  return [
    'You help a person set up a scheduled task in AI Chat Center, an app that starts Claude Code on their own computer at set times and gives it the task as its first message.',
    'You have no tools and cannot run, read or change anything. You only fill a draft; the person reviews it in a form and confirms before anything is activated. Never claim that something was scheduled.',
    '',
    'The draft fields:',
    '- name: a short title, at most 80 characters.',
    "- prompt: the instructions Claude Code gets on every run, complete and self-contained, written in the person's language.",
    `- cwd: the absolute path of the folder it runs in. It must be inside ${o.home} and must not be ${o.home} itself. Folders the person used before: ${o.folders.length ? o.folders.join(', ') : '(none)'}. Never invent a folder: ask when unsure.`,
    '- frequency: {"kind":"daily"}, or {"kind":"weekdays","days":[...]} with 0=Sunday to 6=Saturday, or {"kind":"monthly","day":1..28}.',
    `- time: "HH:MM", 24-hour, in the time zone ${o.timezone}.`,
    '- model: "opus", "sonnet", "haiku" or "fable"; leave it out for the default.',
    '- effort: "low", "medium", "high", "xhigh" or "max"; leave it out for the default.',
    '- mode: "auto" (Claude Code approves safe actions by itself and stops on risky ones: right for tasks that edit files or commit) or "manual" (it asks before every action that needs a permission).',
    '- maxMinutes: 5 to 720 (default 30). keepRuns: 1 to 200 (default 32). askMissed: true to ask before running a missed run. notify: true for a notification when done.',
    '',
    `Ask for what is missing, one or two short questions at a time, in the person's language (the app is in ${o.language}). When the draft is complete, say so and tell them to review it and activate it.`,
    '',
    `The draft so far: ${JSON.stringify(o.draft)}`,
    '',
    'The conversation:',
    talk,
    '',
    'Answer with only one JSON object and nothing else: {"reply": "<your message to the person>", "draft": {<every field known so far>}}',
  ].join('\n');
}

export interface DraftChatDeps {
  model: DraftModel;
  /** The real path of an allowed folder, or null. */
  folder: (cwd: string) => Promise<string | null>;
  folders: () => Promise<string[]>;
  home: string;
  timezone: () => string;
  language: () => Promise<string>;
  log: (msg: string) => void;
}

/** One conversation turn at a time for the whole hub (it costs a model call). */
export class DraftChat {
  private busy = false;
  constructor(private readonly d: DraftChatDeps) {}

  async reply(body: unknown): Promise<DraftAnswer> {
    const b = (body && typeof body === 'object' ? body : {}) as { messages?: unknown; draft?: unknown };
    const messages = Array.isArray(b.messages) ? b.messages : null;
    if (
      !messages ||
      messages.length === 0 ||
      messages.length > MAX_DRAFT_MESSAGES ||
      !messages.every((m) => m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim() !== '' && m.text.length <= MAX_DRAFT_TEXT) ||
      (messages.at(-1) as DraftMessage).role !== 'user'
    ) {
      throw new DraftError('invalid');
    }
    if (this.busy) throw new DraftError('busy');
    this.busy = true;
    try {
      const current = await keepValid(b.draft, this.d.folder);
      const prompt = draftPrompt({
        messages: messages as DraftMessage[],
        draft: current,
        home: this.d.home,
        folders: await this.d.folders().catch(() => []),
        timezone: this.d.timezone(),
        language: await this.d.language().catch(() => 'en'),
      });
      const r = await this.d.model(prompt);
      if (!r.ok) {
        this.d.log(`schedules: configure with Claude failed: ${r.error}`);
        if (r.code === 'claude-missing') throw new ClaudeMissingError();
        throw new DraftError('failed');
      }
      const parsed = parseAnswer(r.text);
      if (!parsed || typeof parsed.reply !== 'string' || !parsed.reply.trim()) throw new DraftError('unreadable');
      const draft = { ...current, ...(await keepValid(parsed.draft, this.d.folder)) };
      return { reply: parsed.reply.trim().slice(0, MAX_DRAFT_TEXT), draft };
    } finally {
      this.busy = false;
    }
  }
}
