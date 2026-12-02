// src/shared/nextSuggestion.ts
var SUGGESTION_MAX_LENGTH = 1e3;
function cleanSuggestion(text) {
  if (typeof text !== "string") return null;
  const t = text.replace(/\r\n?/g, "\n").replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, (c) => c === "\n" || c === "	" ? c : " ").trim();
  if (!t || [...t].length > SUGGESTION_MAX_LENGTH) return null;
  return t;
}

// src/mod/suggestion.ts
var SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
var isAbsolute = (p) => p.startsWith("/") || /^[A-Za-z]:[\\/]/.test(p) || p.startsWith("\\\\");
async function stateHome($) {
  const custom = await $.env.get("AI_CHAT_CENTER_HOME");
  if (custom) return isAbsolute(custom) ? custom.replace(/[\\/]+$/, "") : null;
  const home = await $.env.get("HOME") || await $.env.get("USERPROFILE");
  return home && isAbsolute(home) ? `${home.replace(/[\\/]+$/, "")}/.ai-chat-center` : null;
}
async function sessionId($) {
  const { transcriptPath } = await $.session.info();
  const m = /([^\\/]+)\.jsonl$/.exec(transcriptPath ?? "");
  return m && SESSION_ID_RE.test(m[1]) ? m[1] : null;
}
async function note($, home, err) {
  try {
    const e = err;
    const what = [e?.name, e?.code, e?.message].filter((x) => typeof x === "string").join(" ").slice(0, 300);
    await $.fs.write(`${home}/logs/suggestion-module.log`, `${(/* @__PURE__ */ new Date()).toISOString()} ${what || "error"}
`);
  } catch {
  }
}
async function saveSuggestion($, text, now = () => /* @__PURE__ */ new Date()) {
  const home = await stateHome($);
  if (!home) return;
  try {
    const clean = cleanSuggestion(text);
    const sid = await sessionId($);
    if (!clean || !sid) return;
    const registered = await $.fs.stat(`${home}/sessions/${sid}.json`).then(() => true, () => false);
    if (!registered) return;
    const file = `${home}/suggestions/${sid}.json`;
    const body = { v: 1, sessionId: sid, text: clean, at: now().toISOString() };
    const tmp = `${file}.${Math.random().toString(36).slice(2)}.tmp`;
    await $.fs.write(tmp, JSON.stringify(body));
    try {
      await $.fs.rename(tmp, file);
    } catch (e) {
      await $.fs.remove(tmp).catch(() => void 0);
      throw e;
    }
  } catch (e) {
    await note($, home, e);
  }
}
async function clearSuggestion($) {
  try {
    const home = await stateHome($);
    const sid = await sessionId($);
    if (home && sid) await $.fs.remove(`${home}/suggestions/${sid}.json`);
  } catch {
  }
}
function register(on) {
  on("prompt.suggest", async ($, e, next) => {
    const r = await next(e);
    if (e?.origin?.kind === "suggestion" && typeof e.text === "string") await saveSuggestion($, e.text);
    return r;
  });
  on("session.state", async ($, e, next) => {
    const r = await next(e);
    if (e?.status === "busy") await clearSuggestion($);
    return r;
  });
  on("session.end", async ($, e, next) => {
    await clearSuggestion($);
    return next(e);
  });
}
export {
  clearSuggestion,
  register,
  saveSuggestion,
  sessionId,
  stateHome
};
