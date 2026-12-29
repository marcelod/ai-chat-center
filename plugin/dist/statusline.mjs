import { createRequire as __acc_createRequire } from 'node:module';
const require = __acc_createRequire(import.meta.url);

// src/bin/statusline.ts
import { spawn } from "node:child_process";

// src/core/paths.ts
import os from "node:os";
import path from "node:path";
var SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
function assertSessionId(sid) {
  if (typeof sid !== "string" || !SESSION_ID_RE.test(sid)) {
    throw new Error(`Invalid session id: ${JSON.stringify(sid)}`);
  }
}
var memo = null;
function paths() {
  const raw = process.env.AI_CHAT_CENTER_HOME ?? path.join(os.homedir(), ".ai-chat-center");
  const from = path.isAbsolute(raw) ? raw : `${process.cwd()}\0${raw}`;
  if (memo?.from === from) return memo.value;
  const value = build(path.resolve(raw));
  memo = { from, value };
  return value;
}
function build(home) {
  return {
    home,
    token: path.join(home, "token"),
    secret: path.join(home, "install-secret"),
    hubJson: path.join(home, "hub.json"),
    config: path.join(home, "config.json"),
    sessionsDir: path.join(home, "sessions"),
    inboxDir: (sid) => (assertSessionId(sid), path.join(home, "inbox", sid)),
    sessionLock: (sid) => (assertSessionId(sid), path.join(home, "sessions", `${sid}.lock`)),
    waiterLock: (sid) => (assertSessionId(sid), path.join(home, "waiters", `${sid}.lock`)),
    waitingFile: (sid) => (assertSessionId(sid), path.join(home, "waiting", `${sid}.json`)),
    busyFile: (sid) => (assertSessionId(sid), path.join(home, "busy", sid)),
    turnFile: (sid) => (assertSessionId(sid), path.join(home, "turns", `${sid}.json`)),
    deliveredFile: (sid) => (assertSessionId(sid), path.join(home, "delivered", `${sid}.json`)),
    questionsDir: (sid) => (assertSessionId(sid), path.join(home, "questions", sid)),
    namesFile: (sid) => (assertSessionId(sid), path.join(home, "names", `${sid}.json`)),
    pinsFile: (sid) => (assertSessionId(sid), path.join(home, "pins", `${sid}.json`)),
    metaFile: (sid) => (assertSessionId(sid), path.join(home, "meta", `${sid}.json`)),
    suggestionFile: (sid) => (assertSessionId(sid), path.join(home, "suggestions", `${sid}.json`)),
    sideQuestionsFile: (sid) => (assertSessionId(sid), path.join(home, "side-questions", `${sid}.json`)),
    skillsFile: (sid) => (assertSessionId(sid), path.join(home, "skills", `${sid}.json`)),
    sideAnswersDir: (sid) => (assertSessionId(sid), path.join(home, "side-answers", sid)),
    backgroundsDir: path.join(home, "backgrounds"),
    backgroundFile: (sid) => (assertSessionId(sid), path.join(home, "backgrounds", `${sid}.json`)),
    presenceFile: path.join(home, "app-presence.json"),
    attachmentsDir: path.join(home, "attachments"),
    usageFile: path.join(home, "usage.json"),
    statuslineFile: path.join(home, "statusline.json"),
    statuslineScript: path.join(home, "bin", "statusline.mjs"),
    logDir: path.join(home, "logs"),
    /** Pids of the hub's open terminals (terminal mode), reaped by the next hub. */
    terminalsFile: path.join(home, "terminals.json")
  };
}

// src/core/fsAtomic.ts
import fs from "node:fs/promises";
import path2 from "node:path";
import crypto from "node:crypto";
var DIR_MODE = 448;
var FILE_MODE = 384;
async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true, mode: DIR_MODE });
}
var TRANSIENT = /* @__PURE__ */ new Set(["EPERM", "EBUSY", "EACCES"]);
var RETRIES = 5;
async function withFsRetry(op) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await op();
    } catch (e) {
      if (attempt >= RETRIES || !TRANSIENT.has(e.code ?? "")) throw e;
      await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 31)));
    }
  }
}
async function writeJsonAtomic(file, data) {
  await ensureDir(path2.dirname(file));
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), { encoding: "utf8", mode: FILE_MODE });
    await withFsRetry(() => fs.rename(tmp, file));
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
}
async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}
var plainReader = {
  json: readJson,
  text: (file) => fs.readFile(file, "utf8").catch(() => null),
  dir: (dir) => fs.readdir(dir)
};

// src/core/usage.ts
function toIso(v) {
  let ms;
  if (typeof v === "number") ms = v < 1e12 ? v * 1e3 : v;
  else if (typeof v === "string" && /^\d+(\.\d+)?$/.test(v)) ms = Number(v) * 1e3;
  else if (typeof v === "string") ms = Date.parse(v);
  else return null;
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}
function toWindow(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const r = raw;
  const pct = typeof r.used_percentage === "string" ? Number(r.used_percentage) : r.used_percentage;
  const resetsAt = toIso(r.resets_at);
  if (typeof pct !== "number" || !Number.isFinite(pct) || resetsAt === null) return void 0;
  return { usedPercentage: Math.min(100, Math.max(0, Math.round(pct * 10) / 10)), resetsAt };
}
function usageFromStatusInput(input, now = /* @__PURE__ */ new Date()) {
  const limits = input?.rate_limits;
  if (!limits || typeof limits !== "object") return null;
  const fiveHour = toWindow(limits.five_hour);
  const sevenDay = toWindow(limits.seven_day);
  if (!fiveHour && !sevenDay) return null;
  return { ...fiveHour ? { fiveHour } : {}, ...sevenDay ? { sevenDay } : {}, updatedAt: now.toISOString() };
}
var sameWindow = (a, b) => a?.usedPercentage === b?.usedPercentage && a?.resetsAt === b?.resetsAt;
var REWRITE_AFTER_MS = 6e4;
async function recordUsage(u) {
  const prev = await readUsage();
  if (prev && sameWindow(prev.fiveHour, u.fiveHour) && sameWindow(prev.sevenDay, u.sevenDay) && Date.parse(u.updatedAt) - Date.parse(prev.updatedAt) < REWRITE_AFTER_MS)
    return false;
  await writeJsonAtomic(paths().usageFile, u);
  return true;
}
async function readUsage(read = plainReader) {
  const d = await read.json(paths().usageFile);
  if (!d || typeof d !== "object" || typeof d.updatedAt !== "string" || Number.isNaN(Date.parse(d.updatedAt))) return null;
  const valid = (w) => {
    if (!w || typeof w !== "object") return void 0;
    const { usedPercentage, resetsAt } = w;
    if (typeof usedPercentage !== "number" || !Number.isFinite(usedPercentage) || usedPercentage < 0 || usedPercentage > 100) return void 0;
    if (typeof resetsAt !== "string" || Number.isNaN(Date.parse(resetsAt))) return void 0;
    return { usedPercentage, resetsAt: new Date(resetsAt).toISOString() };
  };
  const fiveHour = valid(d.fiveHour);
  const sevenDay = valid(d.sevenDay);
  if (!fiveHour && !sevenDay) return null;
  return { ...fiveHour ? { fiveHour } : {}, ...sevenDay ? { sevenDay } : {}, updatedAt: new Date(d.updatedAt).toISOString() };
}

// src/core/statuslineState.ts
import crypto2 from "node:crypto";

// src/core/secret.ts
import fs2 from "node:fs/promises";
var SECRET_RE = /^[0-9a-f]{64}$/;
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function readOnce() {
  try {
    const s = (await fs2.readFile(paths().secret, "utf8")).trim();
    return SECRET_RE.test(s) ? { ok: true, secret: s } : { ok: false, reason: "malformed" };
  } catch (e) {
    return { ok: false, reason: e.code === "ENOENT" ? "missing" : "unreadable" };
  }
}
async function loadSecret(opts = {}) {
  const tries = opts.tries ?? 5;
  const delayMs = opts.delayMs ?? 250;
  let r = { ok: false, reason: "unreadable" };
  for (let i = 0; i < tries; i++) {
    r = await readOnce();
    if (r.ok || r.reason === "missing") return r;
    if (i < tries - 1) await sleep(delayMs);
  }
  return r;
}

// src/core/statuslineState.ts
var mac = (secret, original) => crypto2.createHmac("sha256", secret).update(`statusline-v1|${JSON.stringify(original)}`).digest("hex");
async function readStatuslineState() {
  const d = await readJson(paths().statuslineFile);
  if (!d || typeof d !== "object" || !("original" in d)) return null;
  const o = d.original;
  const original = o && typeof o === "object" && !Array.isArray(o) ? o : null;
  let signed = false;
  if (typeof d.sig === "string") {
    const s = await loadSecret({ tries: 2, delayMs: 50 });
    if (s.ok) {
      const want = Buffer.from(mac(s.secret, d.original));
      const got = Buffer.from(d.sig);
      signed = want.length === got.length && crypto2.timingSafeEqual(want, got);
    }
  }
  return { original, signed };
}

// src/shared/context.ts
var MIN_CONTEXT_WINDOW = 1e3;
var MAX_CONTEXT_WINDOW = 1e8;
var isContextWindow = (n) => typeof n === "number" && Number.isInteger(n) && n >= MIN_CONTEXT_WINDOW && n <= MAX_CONTEXT_WINDOW;

// src/shared/promptCache.ts
var isCacheTtl = (v) => v === "5m" || v === "1h";

// src/core/meta.ts
async function readMeta(sid, read = plainReader) {
  const d = await read.json(paths().metaFile(sid));
  return d && typeof d === "object" && !Array.isArray(d) ? d : {};
}
async function setContextWindow(sid, size, compact) {
  const file = paths().metaFile(sid);
  if (!isContextWindow(size)) return;
  const meta = await readMeta(sid);
  const next = { ...meta, contextWindow: size };
  if (isContextWindow(compact) && compact <= size) next.compactWindow = compact;
  if (meta.contextWindow === next.contextWindow && meta.compactWindow === next.compactWindow) return;
  await writeJsonAtomic(file, next);
}
var num = (v) => typeof v === "number" && Number.isFinite(v) ? v : void 0;
function compactWindowFrom(cw, size) {
  const pct = num(cw.used_percentage);
  const cur = cw.current_usage && typeof cw.current_usage === "object" ? cw.current_usage : null;
  const fromCurrent = cur ? (num(cur.input_tokens) ?? 0) + (num(cur.cache_creation_input_tokens) ?? 0) + (num(cur.cache_read_input_tokens) ?? 0) : 0;
  const used = fromCurrent > 0 ? fromCurrent : num(cw.total_input_tokens);
  if (pct === void 0 || pct < 5 || pct > 100 || !used) return void 0;
  const base = used * 100 / pct;
  if (Math.abs(base - size) <= size * 0.03) return size;
  const rounded = Math.round(base / 1e3) * 1e3;
  return isContextWindow(rounded) && rounded <= size ? rounded : void 0;
}
function contextWindowFromStatusInput(input) {
  if (!input || typeof input !== "object") return null;
  const { session_id: sessionId, context_window: cw } = input;
  const size = cw && typeof cw === "object" ? cw.context_window_size : void 0;
  if (typeof sessionId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId) || !isContextWindow(size)) return null;
  const compact = compactWindowFrom(cw, size);
  return compact === void 0 ? { sessionId, size } : { sessionId, size, compact };
}
var isTime = (v) => typeof v === "number" && Number.isFinite(v) && v > 0;
var isTokens = (v) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1e8;
function validPromptCache(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v;
  if (typeof r.warm !== "boolean" || typeof r.observed !== "boolean" || !isTime(r.at)) return null;
  if (r.expiresAt !== null && !isTime(r.expiresAt)) return null;
  if (r.recacheTokens !== null && !isTokens(r.recacheTokens)) return null;
  if (r.ttl !== null && !isCacheTtl(r.ttl)) return null;
  return { warm: r.warm, observed: r.observed, ttl: r.ttl, expiresAt: r.expiresAt, recacheTokens: r.recacheTokens, at: r.at };
}
async function setPromptCache(sid, rec) {
  const file = paths().metaFile(sid);
  if (!validPromptCache(rec)) return;
  const meta = await readMeta(sid);
  const prev = validPromptCache(meta.promptCache);
  if (prev && prev.warm === rec.warm && prev.observed === rec.observed && prev.ttl === rec.ttl && prev.expiresAt === rec.expiresAt && prev.recacheTokens === rec.recacheTokens) return;
  await writeJsonAtomic(file, { ...meta, promptCache: rec });
}
var epochMs = (v) => isTime(v) ? v < 1e12 ? v * 1e3 : v : null;
function promptCacheFromStatusInput(input, now = Date.now()) {
  if (!input || typeof input !== "object") return null;
  const { session_id: sessionId, prompt_cache: pc } = input;
  if (typeof sessionId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) return null;
  if (!pc || typeof pc !== "object" || Array.isArray(pc)) return null;
  const c = pc;
  if (typeof c.warm !== "boolean") return null;
  const recache = c.recache_tokens_if_cold;
  const record = {
    warm: c.warm,
    // Absent on a Claude Code that does not send it: caching assumed on.
    observed: c.caching_observed !== false,
    ttl: isCacheTtl(c.ttl) ? c.ttl : null,
    expiresAt: epochMs(c.expires_at),
    recacheTokens: isTokens(recache) ? recache : null,
    at: now
  };
  return { sessionId, record };
}
async function recordSessionStatus(input, isKnown, now = Date.now()) {
  const cw = contextWindowFromStatusInput(input);
  const pc = promptCacheFromStatusInput(input, now);
  const sid = cw?.sessionId ?? pc?.sessionId;
  if (!sid || !await isKnown(sid)) return;
  if (cw) await setContextWindow(cw.sessionId, cw.size, cw.compact);
  if (pc) await setPromptCache(pc.sessionId, pc.record);
}

// src/core/registry.ts
import path3 from "node:path";

// src/shared/background.ts
var BACKGROUND_IMAGE_MAX = 5 * 1024 * 1024;

// src/core/attachments.ts
var ATTACHMENT_MAX_AGE_MS = 30 * 864e5;

// src/core/registry.ts
function regFile(sid) {
  assertSessionId(sid);
  return path3.join(paths().sessionsDir, `${sid}.json`);
}
async function getRegistration(sid) {
  return readJson(regFile(sid));
}

// src/core/statuslineShell.ts
import fs3 from "node:fs";
import path4 from "node:path";
var isFile = (p) => {
  try {
    return fs3.statSync(p).isFile();
  } catch {
    return false;
  }
};
var DEFAULT_BASH = ["C:\\Program Files\\Git\\bin\\bash.exe", "C:\\Program Files (x86)\\Git\\bin\\bash.exe"];
function findGitBash(env = process.env, exists = isFile) {
  const win = path4.win32;
  const set = env.CLAUDE_CODE_GIT_BASH_PATH;
  if (set && win.isAbsolute(set) && exists(set)) return set;
  for (const p of DEFAULT_BASH) if (exists(p)) return p;
  for (const dir of (env.PATH ?? env.Path ?? "").split(";")) {
    if (!dir || !win.isAbsolute(dir) || !exists(win.join(dir, "git.exe"))) continue;
    for (const up of [[".."], ["..", ".."]]) {
      const bash = win.join(dir, ...up, "bin", "bash.exe");
      if (exists(bash)) return bash;
    }
  }
  return null;
}
function windowsPowerShell(env, exists) {
  const root = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir;
  if (!root || !path4.win32.isAbsolute(root)) return null;
  const exe = path4.win32.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return exists(exe) ? exe : null;
}
function originalStatuslineSpawn(command, platform = process.platform, env = process.env, exists = isFile, shell) {
  if (platform === "win32") {
    const bash = shell === "powershell" ? null : findGitBash(env, exists);
    if (bash) return { file: bash, args: ["-c", command], shell: false };
    const ps = windowsPowerShell(env, exists);
    if (ps) return { file: ps, args: ["-NoProfile", "-Command", command], shell: false };
  }
  return { file: command, args: [], shell: true };
}

// src/bin/statusline.ts
async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks);
}
async function main() {
  const input = await readStdin();
  try {
    const data = JSON.parse(input.toString("utf8"));
    const usage = usageFromStatusInput(data);
    if (usage) await recordUsage(usage);
    await recordSessionStatus(data, getRegistration);
  } catch {
  }
  let command = null;
  let shell;
  try {
    const state = await readStatuslineState();
    if (state?.signed) {
      command = state.original?.command;
      shell = state.original?.shell;
    }
  } catch {
  }
  if (typeof command !== "string" || !command.trim()) return;
  const plan = originalStatuslineSpawn(command, process.platform, process.env, void 0, shell);
  const child = spawn(plan.file, plan.args, { shell: plan.shell, windowsHide: true, stdio: ["pipe", "inherit", "inherit"] });
  child.on("error", () => process.exit(0));
  child.stdin.on("error", () => {
  });
  child.stdin.end(input);
  child.on("exit", (code) => process.exit(code ?? 0));
}
main().catch(() => process.exit(0));
