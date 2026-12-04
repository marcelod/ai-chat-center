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

// src/core/meta.ts
async function readMeta(sid, read = plainReader) {
  const d = await read.json(paths().metaFile(sid));
  return d && typeof d === "object" && !Array.isArray(d) ? d : {};
}
async function writeField(sid, key, value) {
  const file = paths().metaFile(sid);
  const meta = await readMeta(sid);
  if (meta[key] === value) return;
  await writeJsonAtomic(file, { ...meta, [key]: value });
}
async function setContextWindow(sid, size) {
  paths().metaFile(sid);
  if (!isContextWindow(size)) return;
  await writeField(sid, "contextWindow", size);
}
function contextWindowFromStatusInput(input) {
  if (!input || typeof input !== "object") return null;
  const { session_id: sessionId, context_window: cw } = input;
  const size = cw && typeof cw === "object" ? cw.context_window_size : void 0;
  if (typeof sessionId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId) || !isContextWindow(size)) return null;
  return { sessionId, size };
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
    const cw = contextWindowFromStatusInput(data);
    if (cw && await getRegistration(cw.sessionId)) await setContextWindow(cw.sessionId, cw.size);
  } catch {
  }
  let command = null;
  try {
    const state = await readStatuslineState();
    if (state?.signed) command = state.original?.command;
  } catch {
  }
  if (typeof command !== "string" || !command.trim()) return;
  const child = spawn(command, { shell: true, stdio: ["pipe", "inherit", "inherit"] });
  child.on("error", () => process.exit(0));
  child.stdin.on("error", () => {
  });
  child.stdin.end(input);
  child.on("exit", (code) => process.exit(code ?? 0));
}
main().catch(() => process.exit(0));
