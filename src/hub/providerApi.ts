import type { ChatEvent, OtherSession, ProviderChange, SessionView } from '../shared/types.js';
import type { Registration } from '../core/registry.js';
import type { InboxMessage, QueueResult } from '../core/inbox.js';
import { PROTOCOL } from '../core/version.js';

export interface Provider {
  listSessions(): Promise<{ connected: SessionView[]; others: OtherSession[] }>;
  /** The list the last poll built while it is recent, else a new one (GET /api/sessions; spec 2026-12-01-perf-hub). */
  currentSessions?(): Promise<{ connected: SessionView[]; others: OtherSession[] }>;
  /** Something may have changed through the hub (a POST): the next currentSessions builds the list anew. */
  invalidateSessions?(): void;
  /** `diffs: false` skips the line diffs (the search only needs text); a live session's cached reader keeps them. */
  events(sid: string, opts?: { diffs?: boolean }): Promise<ChatEvent[]>;
  poll(): Promise<ProviderChange[]>;
  /** `now`: marked "send now" (spec 2026-12-02-send-now): delivered into the running turn, not at its end. */
  send(sid: string, text: string, opts?: { now?: boolean }): Promise<{ id: string }>;
  /** The session is being restarted (`claude respawn`): do not take its short absence for an exit. */
  expectRestart?(sid: string): void;
  /** A session not connected was restarted from the app: look it up again now, and often for a while. */
  expectLiveChange?(): void;
  /** Queued message edit and cancel (spec 2026-12-01-queue-edit); 'gone' when the waiter took it first. */
  editQueued?(sid: string, id: string): Promise<QueueResult<InboxMessage>>;
  cancelQueued?(sid: string, id: string): Promise<QueueResult>;
  restoreQueued?(sid: string, id: string): Promise<QueueResult>;
  resendQueued?(sid: string, id: string, text: string, opts?: { now?: boolean }): Promise<QueueResult<InboxMessage>>;
  /** Marks a queued message "send now" (spec 2026-12-02-send-now); 'gone' when taken, 'editing' when in edit. */
  sendQueuedNow?(sid: string, id: string): Promise<QueueResult>;
}

export class SessionDisconnectedError extends Error {
  constructor(public readonly sessionId: string) {
    super(`Session ${sessionId} is disconnected`);
    this.name = 'SessionDisconnectedError';
  }
}

/**
 * The session's registration carries another message protocol (or none, before 0.2.4): it runs another copy
 * of the plugin (left open across `plugin update`), whose waiter would drop the message (audit R5-M1).
 * `direction`: the session's code is older or newer than this hub.
 */
export class SessionProtocolError extends Error {
  constructor(
    public readonly sessionId: string,
    public readonly direction: 'older' | 'newer',
  ) {
    super(`Session ${sessionId} runs a ${direction} version of AI Chat Center`);
    this.name = 'SessionProtocolError';
  }
}

/** Throws SessionProtocolError when the session's plugin speaks another protocol than this hub. */
export function assertSameProtocol(reg: Registration): void {
  if (reg.protocol !== PROTOCOL) {
    throw new SessionProtocolError(reg.sessionId, typeof reg.protocol === 'number' && reg.protocol > PROTOCOL ? 'newer' : 'older');
  }
}
