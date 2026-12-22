// SubagentStop: how the answer to a `/btw` reaches the hub (Claude Code writes it nowhere else in every variant).
// The event also fires for real subagents, prompt suggestions and recaps, with nothing that tells the last two from
// a `/btw`: the hook hands over what may be the answer and the hub checks it against the screen.
import fs from 'node:fs';
import { assertSessionId, paths } from '../core/paths.js';
import { askOpen, MAX_SIDE_ANSWER, putCandidate } from '../core/sideQuestions.js';
import { getRegistration, isActive, trustedKeys } from '../core/registry.js';
import { loadSecret } from '../core/secret.js';
import { redactAppSecrets } from '../shared/redact.js';

export type SubagentStopInput = { session_id?: unknown; agent_transcript_path?: unknown; last_assistant_message?: unknown };

/** Does nothing (one failed file read) unless the hub is waiting for a side question of this very session. */
export async function sideAnswer(input: SubagentStopInput): Promise<void> {
  const sid = input?.session_id;
  const text = input?.last_assistant_message;
  if (typeof sid !== 'string' || typeof text !== 'string' || !text.trim()) return;
  try {
    assertSessionId(sid);
  } catch {
    return;
  }
  if (!(await askOpen(sid))) return;
  // A real subagent has a transcript; a `/btw` names a file that does not exist.
  if (typeof input.agent_transcript_path === 'string' && fs.existsSync(input.agent_transcript_path)) return;
  const reg = await getRegistration(sid);
  if (!reg || !isActive(reg)) return;
  const secret = await loadSecret({ tries: 1 });
  const token = await fs.promises.readFile(paths().token, 'utf8').then((t) => t.trim(), () => '');
  const secrets = [...(token ? [token] : []), ...trustedKeys(reg), ...(secret.ok ? [secret.secret] : [])];
  await putCandidate(sid, redactAppSecrets(text.slice(0, MAX_SIDE_ANSWER), secrets));
}
