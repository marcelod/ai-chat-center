import type { SessionView } from './types.js';

export type SessionAlert = 'turnEnded' | 'permission' | 'question';
export type AlertStateOf = Pick<SessionView, 'state' | 'waitingKind'>;

const waitingFor = (s: AlertStateOf): 'permission' | 'question' | 'input' | null =>
  s.state !== 'waiting' ? null : s.waitingKind === 'question' ? 'question' : s.waitingKind === 'input' ? 'input' : 'permission';

/**
 * What a change of state between two session lists calls the user for: the turn ended (busy -> idle), or a
 * permission or a question started waiting. Claude Code's "waiting for your input" reminder calls for nothing:
 * the turn end already did. Shared by the app's system notifications and the hub's Web Push to phones.
 */
export function sessionAlert(prev: AlertStateOf, next: AlertStateOf): SessionAlert | null {
  const was = waitingFor(prev);
  const now = waitingFor(next);
  if ((now === 'permission' || now === 'question') && now !== was) return now;
  if (prev.state === 'busy' && next.state === 'idle') return 'turnEnded';
  return null;
}
