import crypto from 'node:crypto';
import { assertSessionId } from '../../core/paths.js';
import { getPending } from '../../core/questions.js';
import { getRegistration, isActive, isRemoved, trustedKeys, type Registration } from '../../core/registry.js';
import { loadSecret } from '../../core/secret.js';
import { activeSides, addSide, candidates, closeAsk, deleteSide, deleteSides, listSides, markSidePanel, MAX_SIDE_ANSWER, openAsk, updateSide } from '../../core/sideQuestions.js';
import { ClaudeMissingError } from '../../core/claudePath.js';
import { redactAppSecrets } from '../../shared/redact.js';
import { cleanSideQuestion, MAX_SIDE_QUESTION, type SideQuestion } from '../../shared/sideQuestions.js';
import { HttpError, readJsonBody, sendJson } from '../http.js';
import { askSide, awaitSide, keptAnswer, openSideTerm, type SideTerm } from '../sideQuestion.js';
import { isShownAnswer, panelAnswer, showsQuestion, type SidePanelRead } from '../sideScreen.js';
import type { TerminalManager } from '../terminal.js';
import { claudeMissingHttp, type HubContext, type Route } from './context.js';

const ROUTE = /^\/api\/sessions\/([^/]+)\/side-questions(?:\/([^/]+))?$/;
const ID = /^[0-9a-f-]{36}$/;

/** Side questions (`/btw`) of a session: asked in the background, stored apart from the conversation. */
export function createSideQuestionRoutes(ctx: HubContext, terminals: TerminalManager): { route: Route; stop: () => Promise<void> } {
  const { opts, provider, token, log, now, bgPlatform, listLive, liveFailed, requireClaude, fanOut, typing } = ctx;
  const open = opts.bg?.sideTerm ?? ((id: string) => openSideTerm(id));
  const timings = opts.bg?.sideTimings ?? {};
  /** The question under way of each session. */
  const running = new Map<string, { id: string; aborted: boolean; done: Promise<void> }>();
  let stopping = false;

  const secretsOf = async (reg: Registration) => {
    const secret = await loadSecret({ tries: 1 });
    return [token, ...trustedKeys(reg), ...(secret.ok ? [secret.secret] : [])];
  };

  const list = async (sid: string, reg: Registration): Promise<SideQuestion[]> => {
    const secrets = await secretsOf(reg);
    return (await listSides(sid))
      .reverse()
      .map((q) => ({ ...q, question: redactAppSecrets(q.question, secrets), ...(q.answer === undefined ? {} : { answer: redactAppSecrets(q.answer, secrets) }) }));
  };

  const ask = async (sid: string, reg: Registration, question: string): Promise<SideQuestion> => {
    if (!isActive(reg)) throw new HttpError(409, 'session is disconnected', 'session-disconnected');
    if (bgPlatform === 'win32') throw new HttpError(501, 'not available on Windows yet', 'windows');
    requireClaude();
    const live = await listLive();
    if (live === null) throw liveFailed();
    const l = live.find((x) => x.sessionId === sid);
    if (!l || l.kind !== 'background' || !l.bgId) throw new HttpError(409, 'not a background session', 'not-background');
    const bgId = l.bgId;
    if (terminals.isOpen(bgId)) throw new HttpError(409, 'a terminal is open', 'terminal-open');
    if (l.status === 'waiting' || (await getPending(sid))) throw new HttpError(409, 'the session waits for an answer', 'waiting');
    if (running.has(sid)) throw new HttpError(409, 'a side question is under way', 'side-running');
    if (stopping || typing.has(sid) || typing.has(`bg:${bgId}`)) throw new HttpError(409, 'a command is being typed', 'busy');

    // Held to the end, so no command, mode switch or terminal types into the panel (their own checks refuse).
    typing.add(sid);
    let term: SideTerm | undefined;
    const release = async () => {
      term?.close();
      markSidePanel(sid, false);
      typing.delete(sid);
      await closeAsk(sid).catch(() => {});
    };
    try {
      const secrets = await secretsOf(reg);
      const mine = await listSides(sid);
      // A panel left by a hub that stopped: by its question or, once that scrolled away, by its answer.
      const ours = async (panel: SidePanelRead) => {
        for (const q of mine) {
          if (showsQuestion(panel, q.question)) return true;
          const answer = q.answer ?? (await keptAnswer(reg.transcriptPath, q.question, Date.parse(q.at)));
          if (answer && isShownAnswer(panelAnswer(panel, q.question), answer, panel.cut)) return true;
        }
        return false;
      };
      const since = now();
      const limit = timings.limitMs ?? 120_000;
      await openAsk(sid, Date.now() + limit + 60_000);
      term = await open(bgId);
      markSidePanel(sid, true);
      const refused = await askSide(term, question, ours, timings);
      if (refused) throw new HttpError(409, `side question not asked: ${refused}`, refused);
      const entry: SideQuestion = { id: crypto.randomUUID(), at: new Date(since).toISOString(), question: redactAppSecrets(question, secrets), status: 'asking' };
      activeSides.add(entry.id);
      const run = { id: entry.id, aborted: false, done: Promise.resolve() };
      running.set(sid, run);
      const t = term;
      const finish = async () => {
        let p: Partial<SideQuestion>;
        try {
          const r = await awaitSide(t, question, { texts: () => candidates(sid), kept: () => keptAnswer(reg.transcriptPath, question, since), aborted: () => run.aborted }, timings);
          p = 'answer' in r ? { status: 'answered', answer: redactAppSecrets(r.answer.slice(0, MAX_SIDE_ANSWER), secrets) } : { status: 'failed', reason: r.failed };
        } catch (e) {
          log(`side question of ${sid} failed: ${(e as Error).message}`);
          p = { status: 'failed', reason: 'no-answer' };
        }
        await release();
        try {
          await updateSide(sid, entry.id, p);
        } catch (e) {
          log(`side question of ${sid}: could not store it: ${(e as NodeJS.ErrnoException).code ?? 'error'}`);
        }
        activeSides.delete(entry.id);
        running.delete(sid);
        log(`side question of ${sid}: ${p.status}${p.reason ? ` (${p.reason})` : ''}`);
        // Not within a request, so the list kept from the last poll still says it is being asked.
        provider.invalidateSessions?.();
        fanOut({ type: 'sessions' });
      };
      let stored: unknown;
      try {
        await addSide(sid, entry);
      } catch (e) {
        stored = e;
        run.aborted = true;
      }
      run.done = finish();
      if (stored) throw stored;
      fanOut({ type: 'sessions' });
      return entry;
    } catch (e) {
      if (!running.has(sid)) await release();
      if (e instanceof HttpError) throw e;
      log(`side question of ${sid} could not be asked: ${(e as Error).message}`);
      if (e instanceof ClaudeMissingError) throw claudeMissingHttp();
      throw new HttpError(502, 'could not reach the session', 'not-reached');
    }
  };

  /** Stops waiting for a deleted question, which also closes its panel. */
  const abort = (sid: string, id?: string) => {
    const r = running.get(sid);
    if (r && (id === undefined || r.id === id)) r.aborted = true;
  };

  const route: Route = async (req, res, url) => {
    const m = ROUTE.exec(url.pathname);
    if (!m) return false;
    const method = req.method ?? 'GET';
    let sid: string;
    try {
      sid = decodeURIComponent(m[1]);
      assertSessionId(sid);
    } catch {
      req.resume();
      throw new HttpError(404, 'no such session', 'no-session');
    }
    const reg = await getRegistration(sid);
    if (!reg || isRemoved(reg)) {
      req.resume();
      throw new HttpError(404, 'no such session', 'no-session');
    }
    if (m[2] === undefined && method === 'POST') {
      const body = (await readJsonBody(req, MAX_SIDE_QUESTION * 6 + 1024)) as { question?: unknown } | null;
      const raw = body && typeof body === 'object' && !Array.isArray(body) ? body.question : undefined;
      const question = cleanSideQuestion(raw);
      if (question === null) {
        const long = typeof raw === 'string' && raw.trim().length > MAX_SIDE_QUESTION;
        throw new HttpError(400, 'invalid question', long ? 'too-long' : 'invalid-question');
      }
      return sendJson(res, 201, { question: await ask(sid, reg, question) });
    }
    req.resume();
    if (m[2] === undefined && method === 'GET') return sendJson(res, 200, { questions: await list(sid, reg) });
    if (method === 'DELETE' && (m[2] === undefined || ID.test(m[2]))) {
      abort(sid, m[2]);
      if (m[2] === undefined) await deleteSides(sid);
      else await deleteSide(sid, m[2]);
      fanOut({ type: 'sessions' });
      return sendJson(res, 200, { ok: true });
    }
    throw new HttpError(404, 'not found');
  };

  /** The hub is closing: a moment for the panels under way to close; their questions then read as not answered. */
  const stop = async () => {
    stopping = true;
    for (const r of running.values()) r.aborted = true;
    await Promise.race([Promise.all([...running.values()].map((r) => r.done)), new Promise<void>((r) => setTimeout(r, 2500).unref?.())]);
  };
  return { route, stop };
}
