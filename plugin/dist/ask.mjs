import { createRequire as __acc_createRequire } from 'node:module';
const require = __acc_createRequire(import.meta.url);

// src/hooks/delegate.ts
import fs from "node:fs";
import path2 from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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
    terminalsFile: path.join(home, "terminals.json"),
    tlsDir: path.join(home, "tls"),
    devicesFile: path.join(home, "devices.json")
  };
}

// src/core/version.ts
var VERSION = "0.11.1";

// src/hooks/delegate.ts
var FLAG = /* @__PURE__ */ Symbol.for("ai-chat-center.delegated");
var flags = globalThis;
var VERSION_RE = /^\d+\.\d+\.\d+$/;
function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}
var recordFile = () => path2.join(paths().home, "plugin.json");
function readRecord() {
  try {
    const r = JSON.parse(fs.readFileSync(recordFile(), "utf8"));
    if (typeof r?.version !== "string" || !VERSION_RE.test(r.version) || typeof r.dist !== "string") return null;
    return { version: r.version, dist: r.dist };
  } catch {
    return null;
  }
}
function writeRecord(rec) {
  try {
    fs.mkdirSync(paths().home, { recursive: true, mode: 448 });
    const tmp = `${recordFile()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(rec), { mode: 384 });
    fs.renameSync(tmp, recordFile());
  } catch {
  }
}
function pluginVersionOf(dist) {
  try {
    const v = JSON.parse(fs.readFileSync(path2.join(dist, "..", ".claude-plugin", "plugin.json"), "utf8")).version;
    return typeof v === "string" && VERSION_RE.test(v) ? v : null;
  } catch {
    return null;
  }
}
function newerScript(entry, ownDist, version = VERSION) {
  if (flags[FLAG]) return null;
  let own;
  try {
    own = fs.realpathSync(ownDist);
  } catch {
    return null;
  }
  const rec = readRecord();
  let target = null;
  if (rec && compareVersions(rec.version, version) > 0) {
    try {
      const dist = fs.realpathSync(rec.dist);
      const versionDir = path2.dirname(dist);
      const siblings = path2.dirname(path2.dirname(own)) === path2.dirname(versionDir) && dist !== own;
      if (siblings && path2.basename(dist) === "dist" && path2.basename(versionDir) === rec.version && pluginVersionOf(dist) === rec.version && fs.statSync(path2.join(dist, entry)).isFile()) {
        target = path2.join(dist, entry);
      }
    } catch {
      target = null;
    }
  }
  if (target) return target;
  const same = rec && rec.version === version && rec.dist === own;
  if (!same && path2.basename(path2.dirname(own)) === version && pluginVersionOf(own) === version) writeRecord({ version, dist: own });
  return null;
}
async function delegateToNewer(entry, moduleUrl) {
  let target = null;
  try {
    target = newerScript(entry, path2.dirname(fileURLToPath(moduleUrl)));
  } catch {
    return false;
  }
  if (!target) return false;
  flags[FLAG] = VERSION;
  try {
    await import(pathToFileURL(target).href);
    return true;
  } catch {
    flags[FLAG] = void 0;
    return false;
  }
}

// src/hooks/ask.ts
import fs5 from "node:fs";

// src/core/logFile.ts
import fs3 from "node:fs";
import path4 from "node:path";

// src/core/fsAtomic.ts
import fs2 from "node:fs/promises";
import path3 from "node:path";
import crypto from "node:crypto";
var DIR_MODE = 448;
var FILE_MODE = 384;
async function ensureDir(dir) {
  await fs2.mkdir(dir, { recursive: true, mode: DIR_MODE });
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
function removeFile(file) {
  return withFsRetry(() => fs2.rm(file, { force: true }));
}
async function writeJsonAtomic(file, data) {
  await ensureDir(path3.dirname(file));
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  try {
    await fs2.writeFile(tmp, JSON.stringify(data, null, 2), { encoding: "utf8", mode: FILE_MODE });
    await withFsRetry(() => fs2.rename(tmp, file));
  } catch (e) {
    await fs2.rm(tmp, { force: true });
    throw e;
  }
}
async function readJson(file) {
  try {
    return JSON.parse(await fs2.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

// src/shared/redact.ts
var SECRET_SHAPES = [
  /([#?&](?:token|pair|phone-pair)=)([0-9a-fA-F]{64})(?![0-9A-Za-z_-])/g,
  /(AI Chat Center key: *)(\S+)/g,
  // A paired phone's credential (spec 2026-12-13-phone-access), as its cookie carries it.
  /(__Host-acc_device=)([0-9a-f]{32}\.[\w-]{43})/g,
  /(\[AI Chat Center message id=[^\]\s]+ key=)(?!\[redacted\])([^\]\s]+)/g
];
var LINK_VALUE_LEN = 64;
var CUT_LINK_VALUE = /[#?&](?:token|pair)=([0-9a-fA-F]{1,63})$/i;
var HEX_HEAD = /^[0-9a-fA-F]+/;
function cutLinkRest(prev, line, indent = 0) {
  const cut = CUT_LINK_VALUE.exec(prev.trimEnd());
  if (!cut) return 0;
  const head = HEX_HEAD.exec(line.slice(indent));
  return head && cut[1].length + head[0].length === LINK_VALUE_LEN ? head[0].length : 0;
}
function cutLinkHead(line, next, nextIndent = 0) {
  return cutLinkRest(line, next, nextIndent) > 0 ? CUT_LINK_VALUE.exec(line.trimEnd())?.[1].length ?? 0 : 0;
}
function cutLinkRuns(lines) {
  const out = /* @__PURE__ */ new Map();
  for (let i = 0; i < lines.length; i++) {
    const end = lines[i].trimEnd();
    const cut = CUT_LINK_VALUE.exec(end);
    if (!cut) continue;
    const found = [[i, [end.length - cut[1].length, end.length]]];
    let total = cut[1].length;
    for (let j = i + 1; j < lines.length && total < LINK_VALUE_LEN; j++) {
      const indent = lines[j].length - lines[j].trimStart().length;
      const head = HEX_HEAD.exec(lines[j].slice(indent));
      if (!head) break;
      total += head[0].length;
      found.push([j, [indent, indent + head[0].length]]);
      if (indent + head[0].length < lines[j].trimEnd().length) break;
    }
    if (total !== LINK_VALUE_LEN || found.length < 3) continue;
    for (const [k, r] of found) out.set(k, [...out.get(k) ?? [], r]);
  }
  return out;
}
var LINK_VALUE_MASK = "\u2022\u2022\u2022\u2022";
function redactSecretShapes(text) {
  let s = text;
  if (/[#?&](?:token|pair)=/i.test(s)) {
    const lines = s.split("\n");
    const cuts = [];
    for (let i = 1; i < lines.length; i++) {
      const indent = lines[i].length - lines[i].trimStart().length;
      const rest = cutLinkRest(lines[i - 1], lines[i], indent);
      if (rest > 0) cuts.push({ i, head: cutLinkHead(lines[i - 1], lines[i], indent), rest, indent });
    }
    for (const { i, head, rest, indent } of cuts) {
      lines[i] = lines[i].slice(0, indent) + LINK_VALUE_MASK + lines[i].slice(indent + rest);
      const prev = lines[i - 1].trimEnd();
      lines[i - 1] = prev.slice(0, prev.length - head) + LINK_VALUE_MASK;
    }
    for (const [i, ranges] of cutLinkRuns(lines)) {
      for (const [a, b] of [...ranges].sort((x, y) => y[0] - x[0])) lines[i] = lines[i].slice(0, a) + LINK_VALUE_MASK + lines[i].slice(b);
    }
    s = lines.join("\n");
  }
  const [link, ...keys] = SECRET_SHAPES;
  s = s.replace(link, `$1${LINK_VALUE_MASK}`);
  for (const re of keys) s = s.replace(re, "$1[redacted]");
  return s;
}

// src/core/logFile.ts
var LOG_MAX_BYTES = 5 * 1024 * 1024;
var LOG_CHECK_EVERY = 200;
function sizeOf(file) {
  try {
    return fs3.statSync(file).size;
  } catch {
    return 0;
  }
}
function createLogWriter(file, opts = {}) {
  const maxBytes = opts.maxBytes ?? LOG_MAX_BYTES;
  const checkEvery = opts.checkEvery ?? LOG_CHECK_EVERY;
  const now = opts.now ?? (() => /* @__PURE__ */ new Date());
  let size = null;
  let writes = 0;
  const rotateIfDue = () => {
    if (size === null || size >= maxBytes || writes >= checkEvery) {
      size = sizeOf(file);
      writes = 0;
    }
    if (size < maxBytes) return;
    try {
      fs3.renameSync(file, `${file}.1`);
    } catch {
    }
    size = sizeOf(file);
  };
  return (line) => {
    try {
      rotateIfDue();
      const text = `${now().toISOString()} ${redactSecretShapes(line)}
`;
      fs3.appendFileSync(file, text, { mode: FILE_MODE });
      size = (size ?? 0) + Buffer.byteLength(text);
      writes++;
    } catch {
    }
  };
}
var writers = /* @__PURE__ */ new Map();
function logLine(name, line) {
  try {
    const dir = paths().logDir;
    const file = path4.join(dir, name);
    let w = writers.get(file);
    if (!w) {
      fs3.mkdirSync(dir, { recursive: true, mode: DIR_MODE });
      w = createLogWriter(file);
      writers.set(file, w);
    }
    w(line);
  } catch {
  }
}
function errorText(e) {
  return e instanceof Error ? e.stack ?? e.message : String(e);
}

// src/core/registry.ts
import path5 from "node:path";

// src/core/secret.ts
import fs4 from "node:fs/promises";
var SECRET_RE = /^[0-9a-f]{64}$/;
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function readOnce() {
  try {
    const s = (await fs4.readFile(paths().secret, "utf8")).trim();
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

// src/core/lock.ts
function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

// src/core/waiting.ts
async function setWaiting(sid, kind) {
  await writeJsonAtomic(paths().waitingFile(sid), { kind, at: (/* @__PURE__ */ new Date()).toISOString() });
}
async function clearWaiting(sid) {
  await removeFile(paths().waitingFile(sid));
}

// src/shared/background.ts
var BACKGROUND_IMAGE_MAX = 5 * 1024 * 1024;

// src/core/attachments.ts
var ATTACHMENT_MAX_AGE_MS = 30 * 864e5;

// src/core/registry.ts
function regFile(sid) {
  assertSessionId(sid);
  return path5.join(paths().sessionsDir, `${sid}.json`);
}
var isActive = (r) => !r.disconnectedAt;
async function getRegistration(sid) {
  return readJson(regFile(sid));
}

// src/shared/windowSize.ts
var MIN_WINDOW_SIZE = { width: 480, height: 480 };
var MAX_WINDOW_SIZE = { width: 8192, height: 8192 };
var clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(n)));
var finite = (n) => typeof n === "number" && Number.isFinite(n);
function normalizeWindowSize(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { width, height } = v;
  if (!finite(width) || !finite(height)) return null;
  return {
    width: clamp(width, MIN_WINDOW_SIZE.width, MAX_WINDOW_SIZE.width),
    height: clamp(height, MIN_WINDOW_SIZE.height, MAX_WINDOW_SIZE.height)
  };
}

// src/core/gateway.ts
function normalizeMac(raw) {
  const parts = (raw ?? "").trim().toLowerCase().split(/[:-]/);
  if (parts.length !== 6 || parts.some((p) => !/^[0-9a-f]{1,2}$/.test(p))) return null;
  const mac = parts.map((p) => p.padStart(2, "0")).join(":");
  return mac === "00:00:00:00:00:00" || mac === "ff:ff:ff:ff:ff:ff" ? null : mac;
}

// src/core/lan.ts
var toInt = (ip) => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return (parts[0] << 24 | parts[1] << 16 | parts[2] << 8 | parts[3]) >>> 0;
};
function isPrivateIPv4(ip) {
  const n = toInt(ip);
  if (n === null) return false;
  return n >>> 24 === 10 || n >>> 20 === (172 << 4) + 1 || n >>> 16 === (192 << 8) + 168;
}
function normalizeNetwork(v) {
  if (!v || typeof v !== "object") return null;
  const o = v;
  if (typeof o.cidr !== "string") return null;
  const [net, len] = o.cidr.split("/");
  if (!isPrivateIPv4(net) || !/^\d{1,2}$/.test(len ?? "") || Number(len) < 8 || Number(len) > 32) return null;
  const n = { cidr: o.cidr };
  if (typeof o.iface === "string" && o.iface.length > 0 && o.iface.length <= 64 && !/[\p{C}]/u.test(o.iface)) n.iface = o.iface;
  if (typeof o.gateway === "string" && toInt(o.gateway) !== null) {
    n.gateway = o.gateway;
    const mac = typeof o.gatewayMac === "string" ? normalizeMac(o.gatewayMac) : null;
    if (mac) n.gatewayMac = mac;
  }
  if (o.left === true) n.left = true;
  return n;
}

// src/core/config.ts
var LANGS = ["en", "pt-BR"];
async function loadConfig() {
  const c = await readJson(paths().config);
  const language = LANGS.includes(c?.language) ? c.language : "en";
  const windowSize = normalizeWindowSize(c?.windowSize);
  const phoneNetwork = normalizeNetwork(c?.phoneNetwork) ?? void 0;
  return {
    language,
    answersFromApp: c?.answersFromApp === true,
    openWindow: c?.openWindow !== false,
    terminalMode: c?.terminalMode !== false,
    checkUpdates: c?.checkUpdates !== false,
    phoneAccess: c?.phoneAccess === true,
    ...windowSize ? { windowSize } : {},
    ...phoneNetwork ? { phoneNetwork } : {}
  };
}

// src/core/turn.ts
async function getTurnOrigin(sid) {
  const t = await readJson(paths().turnFile(sid));
  return t?.origin === "app" || t?.origin === "terminal" ? t.origin : null;
}

// src/core/presence.ts
var FRESH_MS = 45e3;
async function appPresent(now = Date.now()) {
  const p = await readJson(paths().presenceFile);
  if (!p || typeof p.clients !== "number" || typeof p.pid !== "number" || typeof p.at !== "number") return false;
  return p.clients > 0 && now - p.at < FRESH_MS && isAlive(p.pid);
}

// src/core/questions.ts
import crypto2 from "node:crypto";
import { rmSync } from "node:fs";
import path6 from "node:path";
var TOOL_USE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
function assertToolUseId(id) {
  if (typeof id !== "string" || !TOOL_USE_ID_RE.test(id)) {
    throw new Error(`Invalid tool use id: ${JSON.stringify(id)}`);
  }
}
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var nonEmpty = (v) => typeof v === "string" && v.length > 0;
function parseQuestions(input) {
  if (!isObj(input) || !Array.isArray(input.questions)) return null;
  const raw = input.questions;
  if (raw.length < 1 || raw.length > 4) return null;
  const out = [];
  for (const q of raw) {
    if (!isObj(q) || !nonEmpty(q.question) || !Array.isArray(q.options)) return null;
    if (q.options.length < 2 || q.options.length > 4) return null;
    const options = [];
    for (const o of q.options) {
      if (!isObj(o) || !nonEmpty(o.label)) return null;
      options.push(typeof o.description === "string" ? { label: o.label, description: o.description } : { label: o.label });
    }
    const question = { question: q.question, options };
    if (typeof q.header === "string") question.header = q.header;
    if (typeof q.multiSelect === "boolean") question.multiSelect = q.multiSelect;
    out.push(question);
  }
  return out;
}
var pendingFile = (sid, id) => (assertToolUseId(id), path6.join(paths().questionsDir(sid), `${id}.json`));
var answerFile = (sid, id) => (assertToolUseId(id), path6.join(paths().questionsDir(sid), `${id}.answer.json`));
async function putPending(sid, q) {
  await writeJsonAtomic(pendingFile(sid, q.toolUseId), q);
}
async function removePending(sid, toolUseId) {
  await removeFile(pendingFile(sid, toolUseId));
  await removeFile(answerFile(sid, toolUseId));
}
function removePendingSync(sid, toolUseId) {
  rmSync(pendingFile(sid, toolUseId), { force: true });
  rmSync(answerFile(sid, toolUseId), { force: true });
}
async function removeAnswer(sid, toolUseId) {
  await removeFile(answerFile(sid, toolUseId));
}
var payloadOf = (a) => "release" in a ? "release" : `answers:${JSON.stringify(Object.keys(a.answers).sort().map((k) => [k, a.answers[k]]))}`;
var answerMac = (secret, sid, toolUseId, createdAt, a) => crypto2.createHmac("sha256", secret).update(`ask1|${sid}|${toolUseId}|${createdAt}|${payloadOf(a)}`).digest("hex");
function verifyAnswer(a, sid, toolUseId, secret) {
  if (!isObj(a) || typeof a.sig !== "string" || typeof a.createdAt !== "string" || a.createdAt.includes("|")) return false;
  const hasRelease = Object.hasOwn(a, "release");
  if (hasRelease === Object.hasOwn(a, "answers")) return false;
  let answer;
  if (hasRelease) {
    if (a.release !== true) return false;
    answer = { release: true };
  } else {
    const ans = a.answers;
    if (!isObj(ans) || !Object.values(ans).every((v) => typeof v === "string")) return false;
    answer = { answers: ans };
  }
  const want = Buffer.from(answerMac(secret, sid, toolUseId, a.createdAt, answer));
  const got = Buffer.from(a.sig);
  return want.length === got.length && crypto2.timingSafeEqual(want, got);
}
async function readAnswer(sid, toolUseId) {
  return readJson(answerFile(sid, toolUseId));
}
function validAnswers(questions, answers) {
  if (!isObj(answers)) return null;
  const keys = Object.keys(answers);
  const want = questions.map((q) => q.question);
  if (keys.length !== want.length || !want.every((k) => Object.hasOwn(answers, k))) return null;
  const out = {};
  for (const k of want) {
    const v = answers[k];
    if (typeof v !== "string" || v.length < 1 || v.length > 2e3 || v !== v.trim()) return null;
    out[k] = v;
  }
  return out;
}

// src/hooks/ask.ts
var valid = (check, v) => {
  try {
    check(v);
    return true;
  } catch {
    return false;
  }
};
var active = null;
function abortActiveSync() {
  const a = active;
  active = null;
  if (!a) return;
  try {
    removePendingSync(a.sid, a.id);
  } catch (e) {
    logError(e);
  }
  if (!a.waiting) return;
  try {
    fs5.rmSync(paths().waitingFile(a.sid), { force: true });
  } catch (e) {
    logError(e);
  }
}
var sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
async function runAsk(input, opts = {}) {
  try {
    return await ask(input, opts);
  } catch (e) {
    logError(e);
    return null;
  }
}
async function ask(input, opts) {
  const { pollMs = 500, deadlineMs = 86e6, parentPid = process.ppid, isAlive: isAlive2 = isAlive, present = appPresent } = opts;
  const sid = input.session_id;
  const id = input.tool_use_id;
  if (input.tool_name !== "AskUserQuestion" || !valid(assertSessionId, sid)) return null;
  const reg = await getRegistration(sid);
  if (!reg || !isActive(reg)) return null;
  const questions = parseQuestions(input.tool_input);
  if (!questions || !valid(assertToolUseId, id)) return null;
  const toTerminal = async () => {
    await setWaiting(sid, "question");
    return null;
  };
  if ((await loadConfig()).answersFromApp !== true) return toTerminal();
  if (await getTurnOrigin(sid) !== "app") return toTerminal();
  if (!await present()) return toTerminal();
  const start = Date.now();
  let released = false;
  const mine = { sid, id, waiting: false };
  active = mine;
  try {
    await putPending(sid, { toolUseId: id, questions, createdAt: new Date(start).toISOString(), pid: process.pid });
    mine.waiting = true;
    await setWaiting(sid, "question");
    for (; ; ) {
      const r = await getRegistration(sid);
      if (!r || !isActive(r) || r.connectedAt !== reg.connectedAt) return null;
      if (parentPid != null && !isAlive2(parentPid)) return null;
      const a = await readAnswer(sid, id);
      if (a && !await signedByHub(a, sid, id, start)) {
        logError(`ignored an answer for ${sid}/${id}: not signed by the hub for this question; the terminal dialog answers it`);
        released = true;
        mine.waiting = false;
        await removeAnswer(sid, id);
        await setWaiting(sid, "question");
        return null;
      }
      if (a && "release" in a && a.release === true) {
        released = true;
        mine.waiting = false;
        await setWaiting(sid, "input");
        return null;
      }
      if (a) {
        const answers = "answers" in a ? validAnswers(questions, a.answers) : null;
        if (answers) {
          return JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: "allow",
              permissionDecisionReason: "Answered in AI Chat Center",
              updatedInput: { ...input.tool_input, answers }
            }
          });
        }
        await removeAnswer(sid, id);
      }
      if (Date.now() - start >= deadlineMs) return null;
      await sleep2(pollMs);
    }
  } finally {
    if (active === mine) active = null;
    await cleanup(sid, id, released);
  }
}
async function signedByHub(a, sid, id, start) {
  const at = typeof a.createdAt === "string" ? Date.parse(a.createdAt) : NaN;
  if (!Number.isFinite(at) || at < start - 1e3) return false;
  const secret = await loadSecret();
  return secret.ok && verifyAnswer(a, sid, id, secret.secret);
}
async function cleanup(sid, id, released) {
  try {
    await removePending(sid, id);
  } catch (e) {
    logError(e);
  }
  if (released) return;
  try {
    await clearWaiting(sid);
  } catch (e) {
    logError(e);
  }
}
function logError(e) {
  logLine("ask.log", errorText(e));
}
async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}
async function main() {
  let out = null;
  const onSignal = () => {
    abortActiveSync();
    process.exit(0);
  };
  for (const sig of ["SIGTERM", "SIGINT", "SIGHUP"]) {
    try {
      process.on(sig, onSignal);
    } catch {
    }
  }
  try {
    if (process.argv[2] === "pre-tool") out = await runAsk(JSON.parse(await readStdin()));
  } catch (e) {
    logError(e);
  }
  if (out) process.stdout.write(out, () => process.exit(0));
  else process.exit(0);
}

// src/bin/ask.ts
process.noDeprecation = true;
if (!await delegateToNewer("ask.mjs", import.meta.url)) void main();
