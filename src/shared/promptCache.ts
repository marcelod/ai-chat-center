// Cold prompt cache warning (backlog idea 26): when a conversation sits idle past the prompt cache's lifetime,
// the next request processes and writes its whole context to the cache again, which counts against the account's
// usage limits. The hub works out here whether that is the case for a session, from what the status line recorded
// (`/cc usage on`) or else from the transcript, and the app warns before Resume or a reply.

export type CacheTtl = '5m' | '1h';
export const isCacheTtl = (v: unknown): v is CacheTtl => v === '5m' || v === '1h';

/** The status line's `prompt_cache`, as recorded in the session's meta file (see core/meta.ts). */
export type PromptCacheRecord = {
  warm: boolean;
  /** `caching_observed`: false when no response of the session reported cache tokens (caching off). */
  observed: boolean;
  ttl: CacheTtl | null;
  /** Epoch ms when the cached prefix goes cold; null when the last response reported no cache tokens. */
  expiresAt: number | null;
  /** `recache_tokens_if_cold`; null right after a compaction, until the next request. */
  recacheTokens: number | null;
  /** Epoch ms when this state was recorded (rewritten only when it changes, so: at the latest request it knows). */
  at: number;
};

/** What the transcript says (TranscriptParser): the context at the last reply, when it came, and the cache lifetime used. */
export type TranscriptCache = {
  /** Tokens in the context at the last main-thread reply, or left by the last compaction. */
  tokens?: number;
  /** ISO time of the last main-thread reply, or of a compaction after it; absent when none. */
  lastActivityAt?: string;
  /** The lifetime of the latest cache write (`cache_creation.ephemeral_1h/5m_input_tokens`), when one was seen. */
  ttl?: CacheTtl;
};

/** Only a reload above this many tokens is worth a warning (real data: median context ~88k, p90 ~281k). */
export const COLD_CACHE_MIN_TOKENS = 100_000;

/**
 * The lifetime assumed when the transcript shows no cache write: 1 hour, what Claude Code uses on subscriptions,
 * whose 5-hour limit this warning is about (API keys use 5 minutes, but have no such limit). Almost every reply
 * writes some cache, so the transcript nearly always says which one it was.
 */
export const DEFAULT_CACHE_TTL: CacheTtl = '1h';

export const ttlMs = (ttl: CacheTtl): number => (ttl === '1h' ? 3_600_000 : 300_000);

/**
 * How far before the transcript's last reply a status line record may have been written and still count: the
 * status line runs right after each reply, and the record keeps the time of the request that changed it.
 */
const RECORD_SLACK_MS = 60_000;

/**
 * The tokens the next request would write to the cache again because it has gone cold, when that is worth a
 * warning (above COLD_CACHE_MIN_TOKENS); null when the cache is warm, the size is unknown or small, or caching is
 * off. The status line record is used when it knows about the latest reply (a record left over from before
 * `/cc usage off` does not); a warm record whose `expiresAt` has passed is cold (the status line did not run
 * again to say so). Otherwise the transcript: cold once its TTL has passed since the last reply, an upper bound
 * (part of the system prompt often stays cached elsewhere, so the real reload can be smaller).
 */
export function coldCacheTokens(opts: { record?: PromptCacheRecord | null; transcript?: TranscriptCache; now: number }): number | null {
  const { record, transcript = {}, now } = opts;
  const last = transcript.lastActivityAt ? Date.parse(transcript.lastActivityAt) : NaN;
  if (record && (Number.isNaN(last) || record.at >= last - RECORD_SLACK_MS)) {
    if (!record.observed) return null;
    const warm = record.warm && record.expiresAt !== null && now <= record.expiresAt;
    if (warm) return null;
    return worthWarning(record.recacheTokens ?? transcript.tokens);
  }
  if (transcript.tokens === undefined) return null;
  const ttl = ttlMs(transcript.ttl ?? DEFAULT_CACHE_TTL);
  const cold = Number.isNaN(last) || now - last > ttl;
  return cold ? worthWarning(transcript.tokens) : null;
}

const worthWarning = (tokens: number | undefined): number | null => (tokens !== undefined && tokens > COLD_CACHE_MIN_TOKENS ? tokens : null);
