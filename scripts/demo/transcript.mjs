// Builds Claude Code transcript entries (JSONL lines) in the shapes of test/fixtures/claude-code, for the demo.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CLAUDE_VERSION = '2.1.347';
export const MODEL = 'claude-opus-5-5';

/** Claude Code's project folder name for a cwd (every non-alphanumeric character becomes `-`). */
export const projectSlug = (cwd) => cwd.replace(/[^A-Za-z0-9]/g, '-');

export class Transcript {
  /**
   * @param {object} o
   * @param {string} o.file   the .jsonl path
   * @param {string} o.sessionId
   * @param {string} o.cwd    the cwd shown (need not exist)
   * @param {boolean} [o.bg]  a background session
   * @param {string} [o.branch]
   */
  constructor(o) {
    Object.assign(this, { branch: 'main', bg: false, ...o });
    this.parent = null;
    this.context = 18_000 + Math.floor(Math.random() * 6000);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (!fs.existsSync(this.file)) fs.writeFileSync(this.file, '');
  }

  base(type, at) {
    const uuid = crypto.randomUUID();
    const e = {
      parentUuid: this.parent,
      isSidechain: false,
      type,
      uuid,
      timestamp: new Date(at ?? Date.now()).toISOString(),
      ...(this.bg ? { sessionKind: 'bg' } : {}),
      userType: 'external',
      entrypoint: 'cli',
      cwd: this.cwd,
      sessionId: this.sessionId,
      version: CLAUDE_VERSION,
      gitBranch: this.branch,
    };
    this.parent = uuid;
    return e;
  }

  write(...entries) {
    fs.appendFileSync(this.file, entries.map((e) => `${JSON.stringify(e)}\n`).join(''));
  }

  /** A prompt typed in the terminal. */
  user(text, at) {
    const e = this.base('user', at);
    e.message = { role: 'user', content: text };
    e.origin = { kind: 'human' };
    this.write(e);
    return e;
  }

  /** The /cc command (shown as "connected"). */
  cc(at) {
    return this.user('<command-message>ai-chat-center:cc</command-message>\n<command-name>/ai-chat-center:cc</command-name>', at);
  }

  /** An app message as Claude Code records the Stop hook feedback that delivered it (the waiter's keyed block). */
  appMessage(block, at) {
    const e = this.base('user', at);
    e.message = { role: 'user', content: `Stop hook feedback:\n${block}` };
    e.isMeta = false;
    this.write(e);
    return e;
  }

  assistantEntry(content, at, outTokens = 400) {
    const e = this.base('assistant', at);
    this.context += 600 + Math.floor(Math.random() * 2400);
    e.message = {
      model: MODEL,
      id: `msg_${crypto.randomBytes(8).toString('hex')}`,
      type: 'message',
      role: 'assistant',
      content,
      stop_reason: content.some((b) => b.type === 'tool_use') ? 'tool_use' : 'end_turn',
      usage: {
        input_tokens: 4,
        cache_creation_input_tokens: 800,
        cache_read_input_tokens: this.context,
        output_tokens: outTokens,
        cache_creation: { ephemeral_1h_input_tokens: 800, ephemeral_5m_input_tokens: 0 },
      },
    };
    e.requestedModel = MODEL;
    e.effort = 'high';
    this.write(e);
    return e;
  }

  /** Claude's text reply. */
  say(text, at) {
    return this.assistantEntry([{ type: 'text', text }], at);
  }

  /** A tool call; returns its id for result(). */
  toolUse(name, input, at) {
    const id = `toolu_${crypto.randomBytes(10).toString('hex')}`;
    this.assistantEntry([{ type: 'tool_use', id, name, input }], at, 120);
    return id;
  }

  /** The result of a tool call. */
  result(id, content, at, { isError = false, toolUseResult } = {}) {
    const e = this.base('user', at);
    e.message = { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content, is_error: isError }] };
    e.toolUseResult = toolUseResult ?? { stdout: content, stderr: '', interrupted: false, isImage: false };
    this.write(e);
    return e;
  }

  /** A tool call and its result at once. */
  tool(name, input, output, at, opts) {
    const id = this.toolUse(name, input, at);
    this.result(id, output, at === undefined ? undefined : at + 800, opts);
    return id;
  }

  /** The answer to an AskUserQuestion call. */
  answered(id, questions, answers, at) {
    const text = `User has answered your questions: ${Object.entries(answers).map(([q, a]) => `"${q}"="${a}"`).join(', ')}.`;
    return this.result(id, text, at, { toolUseResult: { questions, answers, annotations: {} } });
  }

  /** The name Claude Code gives the conversation. */
  title(title) {
    this.write({ type: 'custom-title', customTitle: title, sessionId: this.sessionId });
  }
}
