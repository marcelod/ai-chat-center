// Limits shared by the hub and the app (spec 2026-11-30-small-fixes-b).

/** The longest message the app may send, in UTF-16 code units (`text.length`). */
export const MAX_MESSAGE_TEXT = 32_000;

/**
 * The body of a message POST in the worst case: every code unit of the longest text escaped by JSON as `\uXXXX`
 * (6 bytes; a raw UTF-8 code unit takes at most 3), plus room for the JSON around it. About 189 KiB.
 */
export const MAX_MESSAGE_BODY = MAX_MESSAGE_TEXT * 6 + 1024;
