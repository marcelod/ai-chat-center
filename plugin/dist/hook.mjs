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
  const value2 = build(path.resolve(raw));
  memo = { from, value: value2 };
  return value2;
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

// src/core/version.ts
var VERSION = "0.11.21";
var PROTOCOL = 2;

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

// src/hooks/hook.ts
import fs20 from "node:fs";
import { fileURLToPath as fileURLToPath5 } from "node:url";
import path19 from "node:path";
import crypto8 from "node:crypto";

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
var plainReader = {
  json: readJson,
  text: (file) => fs2.readFile(file, "utf8").catch(() => null),
  dir: (dir) => fs2.readdir(dir)
};

// src/shared/redact.ts
var SECRET_SHAPES = [
  /([#?&](?:token|pair)=)([0-9a-fA-F]{64})(?![0-9A-Za-z_-])/g,
  /(AI Chat Center key: *)(\S+)/g,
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
function redactAppSecrets(text, secrets = []) {
  let s = redactSecretShapes(text);
  for (const secret of secrets) if (secret && secret.length >= 8) s = s.split(secret).join("[redacted]");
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
import os2 from "node:os";
import path7 from "node:path";

// src/core/inbox.ts
import fs6 from "node:fs/promises";
import path6 from "node:path";

// src/core/secret.ts
import fs4 from "node:fs/promises";
import crypto2 from "node:crypto";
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
async function installSecret() {
  const have = await loadSecret({ tries: 5, delayMs: 40 });
  if (have.ok) return have.secret;
  if (have.reason === "unreadable") throw new Error("the install secret cannot be read right now");
  const file = paths().secret;
  await ensureDir(paths().home);
  const fresh = crypto2.randomBytes(32).toString("hex");
  if (have.reason === "missing") {
    try {
      await fs4.writeFile(file, fresh, { flag: "wx", mode: FILE_MODE });
      return fresh;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
    for (let i = 0; i < 20; i++) {
      const s = await readOnce();
      if (s.ok) return s.secret;
      if (s.reason === "unreadable") throw new Error("the install secret cannot be read right now");
      await sleep(10);
    }
  }
  const tmp = `${file}.${crypto2.randomUUID()}.tmp`;
  await fs4.writeFile(tmp, fresh, { mode: FILE_MODE });
  await withFsRetry(() => fs4.rename(tmp, file));
  const after = await readOnce();
  return after.ok ? after.secret : fresh;
}

// src/core/lock.ts
import fs5 from "node:fs/promises";
import path5 from "node:path";
import crypto3 from "node:crypto";
var EMPTY_GRACE_MS = 1e4;
var LOCK_STALE_MS = 9e4;
function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
var code = (e) => e.code;
function lockPid(content) {
  const t2 = content.trim();
  let pid = null;
  if (/^\d+$/.test(t2)) pid = parseInt(t2, 10);
  else {
    try {
      pid = JSON.parse(t2)?.pid;
    } catch {
    }
  }
  return typeof pid === "number" && Number.isInteger(pid) && pid > 0 ? pid : null;
}
var NO_LINKS = ["ENOTSUP", "EOPNOTSUPP", "ENOSYS"];
var exists = async (p) => {
  try {
    await fs5.lstat(p);
    return true;
  } catch {
    return false;
  }
};
async function publish(file) {
  const tmp = `${file}.${crypto3.randomUUID()}.tmp`;
  const content = JSON.stringify({ pid: process.pid, ts: (/* @__PURE__ */ new Date()).toISOString() });
  let noLinks = false;
  try {
    await fs5.writeFile(tmp, content, { flag: "wx" });
    await fs5.link(tmp, file);
    return content;
  } catch (e) {
    const c = code(e) ?? "";
    if (NO_LINKS.includes(c) || c === "EPERM" && !await exists(file)) noLinks = true;
    else if (["EEXIST", "EPERM", "EBUSY"].includes(c)) return null;
    else throw e;
  } finally {
    await fs5.rm(tmp, { force: true });
  }
  return noLinks ? publishExclusive(file, content) : null;
}
async function publishExclusive(file, content) {
  let fh;
  try {
    fh = await fs5.open(file, "wx");
  } catch (e) {
    if (["EEXIST", "EPERM", "EBUSY"].includes(code(e) ?? "")) return null;
    throw e;
  }
  try {
    await fh.writeFile(content);
  } finally {
    await fh.close();
  }
  return content;
}
async function staleContent(file) {
  let content;
  let mtimeMs;
  try {
    content = await fs5.readFile(file, "utf8");
  } catch (e) {
    if (code(e) === "ENOENT") return null;
    content = "";
  }
  try {
    mtimeMs = (await fs5.stat(file)).mtimeMs;
  } catch {
    return null;
  }
  const age = Date.now() - mtimeMs;
  const pid = lockPid(content);
  if (pid !== null) return !isAlive(pid) || age > LOCK_STALE_MS ? content : null;
  return age > EMPTY_GRACE_MS ? content : null;
}
var GUARD_STALE_MS = 1e4;
var contention = (e) => ["EEXIST", "EPERM", "EBUSY"].includes(code(e) ?? "");
async function underGuard(file, fn) {
  const guard = `${file}.reclaim`;
  if (await publish(guard) === null) {
    try {
      const st = await fs5.stat(guard);
      if (Date.now() - st.mtimeMs > GUARD_STALE_MS) await fs5.rm(guard, { force: true });
    } catch {
    }
    return null;
  }
  try {
    return await fn();
  } finally {
    try {
      if (lockPid(await fs5.readFile(guard, "utf8")) === process.pid) await fs5.rm(guard, { force: true });
    } catch {
    }
  }
}
async function unlinkIfStill(file, seen) {
  if (await staleContent(file) !== seen) return false;
  try {
    await fs5.unlink(file);
  } catch (e) {
    if (code(e) !== "ENOENT") {
      if (contention(e)) return false;
      throw e;
    }
  }
  return true;
}
async function reclaim(file, seen) {
  return underGuard(file, async () => await unlinkIfStill(file, seen) ? publish(file) : null);
}
async function acquireLock(file) {
  return await acquireLockContent(file) !== null;
}
async function acquireLockContent(file) {
  await ensureDir(path5.dirname(file));
  const mine = await publish(file);
  if (mine !== null) return mine;
  const seen = await staleContent(file);
  if (seen === null) return null;
  return reclaim(file, seen);
}
async function releaseLock(file) {
  try {
    if (lockPid(await fs5.readFile(file, "utf8")) !== process.pid) return;
  } catch {
    return;
  }
  await fs5.rm(file, { force: true });
}
async function withLock(file, waitMs, fn) {
  const deadline = Date.now() + waitMs;
  let held = false;
  for (; ; ) {
    if (await acquireLock(file)) {
      held = true;
      break;
    }
    if (Date.now() >= deadline) break;
    await new Promise((r) => setTimeout(r, 10 + Math.floor(Math.random() * 15)));
  }
  try {
    return await fn();
  } finally {
    if (held) await releaseLock(file);
  }
}

// src/core/inbox.ts
var isRace = (e) => ["ENOENT", "EPERM", "EBUSY"].includes(e.code ?? "");
var NOW_MARK = ".now";
var CLAIM_MARK = ".claim";
var UNSIGNED = ".unsigned";
async function clearInbox(sid) {
  const dir = paths().inboxDir(sid);
  let names;
  try {
    names = await fs6.readdir(dir);
  } catch (e) {
    if (e.code === "ENOENT") return;
    throw e;
  }
  for (const n of names) {
    if (!n.endsWith(".msg") && !n.endsWith(".tmp") && !n.includes(".msg.claimed-") && !n.endsWith(`.msg${CLAIM_MARK}`) && !n.endsWith(`.msg${UNSIGNED}`) && !n.endsWith(EDITING_SUFFIX) && !n.endsWith(`.msg${NOW_MARK}`)) continue;
    try {
      await withFsRetry(() => fs6.rm(path6.join(dir, n), { force: true }));
    } catch (e) {
      if (!isRace(e)) throw e;
    }
  }
}
var EDITING_SUFFIX = ".msg.editing";

// src/core/busy.ts
async function setBusy(sid) {
  await writeJsonAtomic(paths().busyFile(sid), { at: (/* @__PURE__ */ new Date()).toISOString() });
}
async function clearBusy(sid) {
  await removeFile(paths().busyFile(sid));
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
var SESSION_LOCK_WAIT_MS = 2e3;
var locked = (sid, fn) => withLock(paths().sessionLock(sid), SESSION_LOCK_WAIT_MS, fn);
function regFile(sid) {
  assertSessionId(sid);
  return path7.join(paths().sessionsDir, `${sid}.json`);
}
var isActive = (r) => !r.disconnectedAt;
function claudeConfigDir() {
  const raw = process.env.CLAUDE_CONFIG_DIR;
  return path7.resolve(raw && raw.trim() ? raw : path7.join(os2.homedir(), ".claude"));
}
var codeStamp = () => ({ version: VERSION, protocol: PROTOCOL });
var stampedByThisCode = (r) => r.version === VERSION && r.protocol === PROTOCOL;
var trustedKeys = (r) => [...r.previousKeys ?? [], ...r.key ? [r.key] : []];
async function register(r) {
  return locked(r.sessionId, async () => {
    const prev = await getRegistration(r.sessionId);
    if (!prev || !isActive(prev)) await clearInbox(r.sessionId);
    const full = { ...r, connectedAt: r.connectedAt ?? (/* @__PURE__ */ new Date()).toISOString() };
    await writeJsonAtomic(regFile(r.sessionId), full);
    return full;
  });
}
async function updateRegistration(sid, patch, opts = {}) {
  if (!await getRegistration(sid)) return null;
  return locked(sid, async () => {
    const r = await getRegistration(sid);
    if (!r) return null;
    if (opts.ifConnectedAt !== void 0 && (!isActive(r) || r.connectedAt !== opts.ifConnectedAt)) return null;
    const next = { ...r, ...patch };
    await writeJsonAtomic(regFile(sid), next);
    return next;
  });
}
async function getRegistration(sid) {
  return readJson(regFile(sid));
}
async function markDisconnected(sid, reason) {
  const done = await locked(sid, async () => {
    const r = await getRegistration(sid);
    if (!r) return false;
    if (isActive(r)) await writeJsonAtomic(regFile(sid), { ...r, disconnectedAt: (/* @__PURE__ */ new Date()).toISOString(), disconnectReason: reason });
    return true;
  });
  if (!done) return;
  await clearInbox(sid);
  await clearBusy(sid);
}

// src/core/meta.ts
var EFFORT_RE = /^[a-z]{1,16}$/;
var MODE_RE = /^[a-zA-Z]{1,24}$/;
async function readMeta(sid, read = plainReader) {
  const d = await read.json(paths().metaFile(sid));
  return d && typeof d === "object" && !Array.isArray(d) ? d : {};
}
async function setField(sid, key, value2, re) {
  paths().metaFile(sid);
  if (typeof value2 === "string" && re.test(value2)) await writeField(sid, key, value2);
}
async function writeField(sid, key, value2) {
  const file = paths().metaFile(sid);
  const meta = await readMeta(sid);
  if (meta[key] === value2) return;
  await writeJsonAtomic(file, { ...meta, [key]: value2 });
}
async function setEffort(sid, level) {
  await setField(sid, "effort", level, EFFORT_RE);
}
async function setMode(sid, mode) {
  await setField(sid, "mode", mode, MODE_RE);
}

// src/hooks/statusline.ts
import fs7 from "node:fs";
import path8 from "node:path";

// src/core/usage.ts
function isWrapperStatusLine(sl) {
  return !!sl && typeof sl === "object" && typeof sl.command === "string" && sl.command.includes(paths().statuslineScript.replace(/\\/g, "/"));
}

// src/core/statuslineState.ts
import crypto4 from "node:crypto";
var mac = (secret, original) => crypto4.createHmac("sha256", secret).update(`statusline-v1|${JSON.stringify(original)}`).digest("hex");
async function writeStatuslineState(original) {
  const secret = await installSecret();
  await writeJsonAtomic(paths().statuslineFile, { original, sig: mac(secret, original) });
}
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
      signed = want.length === got.length && crypto4.timingSafeEqual(want, got);
    }
  }
  return { original, signed };
}

// src/hooks/statusline.ts
var settingsPath = (o) => o.settingsFile ?? path8.join(claudeConfigDir(), "settings.json");
var quote = (a) => `"${a.replace(/\\/g, "/").replace(/(["`$])/g, "\\$1")}"`;
function wrapperCommand(o) {
  return `${quote(o.nodePath ?? process.execPath)} ${quote(paths().statuslineScript)}`;
}
function isOurs(sl) {
  return isWrapperStatusLine(sl);
}
async function readSettings(file) {
  let text;
  try {
    text = await fs7.promises.readFile(file, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return {};
    throw e;
  }
  const d = JSON.parse(text);
  if (!d || typeof d !== "object" || Array.isArray(d)) throw new Error(`${file} is not a JSON object`);
  return d;
}
async function writeSettings(file, data) {
  let mode = null;
  try {
    mode = (await fs7.promises.stat(file)).mode & 511;
  } catch {
  }
  await writeJsonAtomic(file, data);
  if (mode !== null) await fs7.promises.chmod(file, mode).catch(() => {
  });
}
async function refreshWrapper(o) {
  const dest = paths().statuslineScript;
  const src = await fs7.promises.readFile(o.source);
  const cur = await fs7.promises.readFile(dest).catch(() => null);
  if (cur && cur.equals(src)) return;
  await fs7.promises.mkdir(path8.dirname(dest), { recursive: true, mode: 448 });
  const tmp = `${dest}.${process.pid}.tmp`;
  await fs7.promises.writeFile(tmp, src, { mode: 384 });
  await fs7.promises.rename(tmp, dest);
}
async function installStatusline(o) {
  const file = settingsPath(o);
  const settings = await readSettings(file);
  if (settings === null) return "failed";
  await refreshWrapper(o);
  const current = settings.statusLine;
  if (isOurs(current)) {
    const command = wrapperCommand(o);
    if (current.command !== command) await writeSettings(file, { ...settings, statusLine: { ...current, command } });
    const state = await readStatuslineState();
    if (state && !state.signed) {
      await writeStatuslineState(state.original);
      return "resigned";
    }
    return "refreshed";
  }
  const original = current && typeof current === "object" ? current : null;
  await writeStatuslineState(original);
  const statusLine = { type: "command", command: wrapperCommand(o) };
  if (original && original.padding !== void 0) statusLine.padding = original.padding;
  await writeSettings(file, { ...settings, statusLine });
  return "installed";
}
async function removeStatusline(o) {
  const file = settingsPath(o);
  const settings = await readSettings(file);
  const state = await readStatuslineState();
  const current = settings?.statusLine;
  if (!isOurs(current)) {
    await fs7.promises.rm(paths().statuslineFile, { force: true });
    return state ? "changed-since" : "not-installed";
  }
  const { statusLine: _ours, ...rest } = settings;
  await writeSettings(file, state?.signed && state.original ? { ...rest, statusLine: state.original } : rest);
  await fs7.promises.rm(paths().statuslineFile, { force: true });
  return "restored";
}

// src/core/protocol.ts
var unescapeBody = (t2) => t2.replace(/\[(\\*)\\\/AI Chat Center message\]/g, "[$1/AI Chat Center message]");
function unwrapMessages(text, keys) {
  const trusted = keys === void 0 ? null : new Set((Array.isArray(keys) ? keys : [keys]).filter(Boolean));
  const re = /\[AI Chat Center message id=([^\]\s]+)(?: key=([^\]\s]+))?\]\n([\s\S]*?)\n\[\/AI Chat Center message\]/g;
  const out = [];
  for (const m of text.matchAll(re)) {
    if (trusted && trusted.size > 0 && !(m[2] && trusted.has(m[2]))) continue;
    out.push({ id: m[1], text: unescapeBody(m[3]) });
  }
  return out;
}

// src/core/turn.ts
async function setTurnOrigin(sid, origin) {
  await writeJsonAtomic(paths().turnFile(sid), { origin, at: (/* @__PURE__ */ new Date()).toISOString() });
}
async function clearTurnOrigin(sid) {
  await removeFile(paths().turnFile(sid));
}
function promptOrigin(prompt, key) {
  if (typeof prompt !== "string" || !key) return "terminal";
  return unwrapMessages(prompt, key).length > 0 ? "app" : "terminal";
}

// src/hooks/ensureHub.ts
import crypto6 from "node:crypto";
import fs8 from "node:fs";
import http from "node:http";
import os3 from "node:os";
import path9 from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// src/shared/version.ts
function compareVersions2(a, b) {
  const parse2 = (v) => /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim());
  const x = parse2(a);
  const y = parse2(b);
  if (!x || !y) return NaN;
  for (let i = 1; i <= 3; i++) {
    const d = Number(x[i]) - Number(y[i]);
    if (d !== 0) return Math.sign(d);
  }
  if (x[4] === y[4]) return 0;
  if (x[4] === void 0) return 1;
  if (y[4] === void 0) return -1;
  return x[4] < y[4] ? -1 : 1;
}

// src/core/healthProof.ts
import crypto5 from "node:crypto";
var newChallenge = () => crypto5.randomBytes(16).toString("hex");
function healthProof(token, challenge, port, pid, version) {
  return crypto5.createHmac("sha256", token).update(`${challenge}|${port}|${pid}|${version}`).digest("hex");
}
function proofMatches(token, challenge, port, answer) {
  const want = Buffer.from(healthProof(token, challenge, port, answer.pid, answer.version));
  const got = Buffer.from(String(answer.proof));
  return want.length === got.length && crypto5.timingSafeEqual(want, got);
}

// src/hooks/ensureHub.ts
var sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
function get(port, p, headers = {}) {
  return new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: p, headers, timeout: 500 }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c) => {
        if (body.length < 4096) body += c;
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      res.on("error", () => resolve(null));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", (e) => resolve(e.code === "ECONNREFUSED" ? "refused" : null));
  });
}
var parse = (body) => {
  try {
    const j = JSON.parse(body);
    return j && typeof j === "object" ? j : null;
  } catch {
    return null;
  }
};
async function checkHealth(port, challenge) {
  const r = await get(port, `/api/health?challenge=${challenge}`);
  if (r === "refused" || r === null) return r;
  const j = parse(r.body);
  if (r.status !== 200 || !j || j.ok !== true || typeof j.version !== "string") return null;
  if (typeof j.pid === "number" && typeof j.proof === "string") return { ok: true, version: j.version, pid: j.pid, proof: j.proof };
  return "unproven";
}
async function identifyHub(port) {
  const r = await get(port, "/api/health");
  if (r === "refused" || r === null || r.status !== 200) return null;
  const j = parse(r.body);
  if (!j || j.ok !== true || typeof j.version !== "string") return null;
  return typeof j.pid === "number" ? { ok: true, version: j.version, pid: j.pid } : { ok: true, version: j.version };
}
async function hubAcceptsToken(port, token) {
  const r = await get(port, "/api/config", { authorization: `Bearer ${token}` });
  return r !== "refused" && r !== null && r.status === 200;
}
function hubSpawnOptions() {
  return { detached: true, stdio: "ignore", windowsHide: true, cwd: os3.homedir() };
}
function defaultSpawnHub() {
  const hubPath = path9.join(path9.dirname(fileURLToPath2(import.meta.url)), "hub.mjs");
  spawn(process.execPath, [hubPath], hubSpawnOptions()).unref();
}
function readHub() {
  try {
    const { port, pid } = JSON.parse(fs8.readFileSync(paths().hubJson, "utf8"));
    const token = fs8.readFileSync(paths().token, "utf8").trim();
    if (typeof port !== "number" || !token) return null;
    return { port, token, pid: typeof pid === "number" ? pid : null };
  } catch {
    return null;
  }
}
var urlOf = (h) => `http://127.0.0.1:${h.port}/#token=${h.token}`;
async function ensureHub(opts = {}) {
  return await run(opts, false);
}
async function replaceOlderHub(opts = {}) {
  return run(opts, true);
}
async function run(opts, replaceOnly) {
  const VERSION2 = opts.version ?? VERSION;
  const health = opts.health ?? checkHealth;
  const identify = opts.identify ?? identifyHub;
  const tokenAccepted = opts.tokenAccepted ?? hubAcceptsToken;
  const isAlive2 = opts.isAlive ?? isAlive;
  const kill = opts.kill ?? ((pid) => {
    try {
      process.kill(pid);
    } catch {
    }
  });
  const pollMs = opts.pollMs ?? 100;
  const timeoutMs = opts.timeoutMs ?? 5e3;
  const stalledWaitMs = opts.stalledWaitMs ?? 5e3;
  let foreignPid;
  const check = async (h) => {
    const challenge = newChallenge();
    const r = await health(h.port, challenge);
    foreignPid = void 0;
    if (r === null) return "silent";
    if (r === "refused" || r === "unproven") return r;
    if (proofMatches(h.token, challenge, h.port, r)) return r;
    foreignPid = r.pid;
    return "foreign";
  };
  const proven = async (h) => {
    const r = await check(h);
    return typeof r === "string" ? null : r;
  };
  const stop = async (pid) => {
    kill(pid);
    const until = Date.now() + 3e3;
    while (isAlive2(pid) && Date.now() < until) await sleep2(50);
  };
  const hub = readHub();
  if (!hub && replaceOnly) return null;
  let replacing = false;
  const replace = async (pid) => {
    replacing = true;
    await opts.beforeReplace?.({ port: hub.port, token: hub.token });
    await stop(pid);
  };
  if (hub) {
    let r = await check(hub);
    const until = Date.now() + stalledWaitMs;
    while (r === "silent" && hub.pid !== null && isAlive2(hub.pid) && Date.now() < until) {
      await sleep2(Math.max(pollMs, 50));
      r = await check(hub);
    }
    const unverified = (version) => opts.notice?.(
      `AI Chat Center: an older AI Chat Center hub (version ${version.slice(0, 32)}) seems to still run on port ${hub.port}, but it could not be verified, so it was not stopped. Restart the computer (or stop that process) so that app messages are not sent through it: they would not be delivered.`
    );
    if (typeof r !== "string") {
      if (!(compareVersions2(r.version, VERSION2) < 0)) return replaceOnly ? null : urlOf(hub);
      if (hub.pid !== null && r.pid === hub.pid) await replace(hub.pid);
      else unverified(r.version);
    } else if ((r === "unproven" || r === "foreign") && hub.pid !== null && isAlive2(hub.pid)) {
      const challengedPid = r === "foreign" ? foreignPid : void 0;
      const id = await identify(hub.port);
      if (id && compareVersions2(id.version, VERSION2) < 0) {
        const reported = id.pid ?? challengedPid;
        const ours = reported !== void 0 && reported === hub.pid && !await tokenAccepted(hub.port, crypto6.randomBytes(32).toString("hex")) && await tokenAccepted(hub.port, hub.token);
        if (ours) await replace(hub.pid);
        else unverified(id.version);
      }
    }
  }
  if (replaceOnly && !replacing) return null;
  (opts.spawnHub ?? defaultSpawnHub)();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep2(pollMs);
    const cur = readHub();
    if (!cur) continue;
    const h = await proven(cur);
    if (h && compareVersions2(h.version, VERSION2) >= 0) return urlOf(cur);
  }
  throw new Error("AI Chat Center hub did not start in time");
}

// src/hooks/hubUpgrade.ts
import fs11 from "node:fs";
import path11 from "node:path";
import { spawn as spawn2 } from "node:child_process";
import { fileURLToPath as fileURLToPath3 } from "node:url";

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

// src/core/config.ts
var LANGS = ["en", "pt-BR"];
async function loadConfig() {
  const c = await readJson(paths().config);
  const language = LANGS.includes(c?.language) ? c.language : "en";
  const windowSize = normalizeWindowSize(c?.windowSize);
  return { language, answersFromApp: c?.answersFromApp === true, openWindow: c?.openWindow !== false, terminalMode: c?.terminalMode !== false, checkUpdates: c?.checkUpdates !== false, ...windowSize ? { windowSize } : {} };
}
async function saveConfig(patch) {
  const next = { ...await loadConfig(), ...patch };
  await writeJsonAtomic(paths().config, next);
  return next;
}

// src/hooks/openWindow.ts
import fs10 from "node:fs";
import path10 from "node:path";
import { spawn as nodeSpawn } from "node:child_process";

// src/core/wsl.ts
import fs9 from "node:fs";
function isWsl(env = process.env, procVersion = () => fs9.readFileSync("/proc/version", "utf8")) {
  if (env.WSL_DISTRO_NAME || env.WSL_INTEROP) return true;
  try {
    return /microsoft/i.test(procVersion());
  } catch {
    return false;
  }
}

// src/hooks/openWindow.ts
var LINUX_NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable"];
var MAC_APPS = [
  "Google Chrome.app/Contents/MacOS/Google Chrome",
  "Chromium.app/Contents/MacOS/Chromium",
  "Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
];
var WIN_EXES = [
  ["Google", "Chrome", "Application", "chrome.exe"],
  ["Microsoft", "Edge", "Application", "msedge.exe"]
];
var WIN_BASES = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"];
function isExecutableFile(p, platform = process.platform, checks = {}) {
  const stat = checks.stat ?? fs10.statSync;
  const access = checks.access ?? fs10.accessSync;
  try {
    if (!stat(p).isFile()) return false;
    if (platform !== "win32") access(p, fs10.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
function findBrowser(env = process.env, platform = process.platform, exists2 = (p) => isExecutableFile(p, platform)) {
  const ok = (p) => {
    try {
      return exists2(p);
    } catch {
      return false;
    }
  };
  let candidates;
  if (platform === "darwin") {
    const roots = ["/Applications", ...env.HOME && path10.posix.isAbsolute(env.HOME) ? [path10.posix.join(env.HOME, "Applications")] : []];
    candidates = MAC_APPS.flatMap((app) => roots.map((r) => path10.posix.join(r, app)));
  } else if (platform === "win32") {
    const bases = WIN_BASES.map((k) => env[k]).filter((b) => !!b && path10.win32.isAbsolute(b));
    candidates = WIN_EXES.flatMap((exe) => bases.map((b) => path10.win32.join(b, ...exe)));
  } else {
    const dirs = (env.PATH ?? "").split(path10.posix.delimiter).filter((d) => path10.posix.isAbsolute(d));
    candidates = LINUX_NAMES.flatMap((n) => dirs.map((d) => path10.posix.join(d, n)));
  }
  return candidates.find(ok) ?? null;
}
function hasDisplay(platform = process.platform, env = process.env, procVersion = () => fs10.readFileSync("/proc/version", "utf8")) {
  if (platform === "darwin" || platform === "win32") return true;
  if (env.DISPLAY || env.WAYLAND_DISPLAY) return true;
  return isWsl(env, procVersion);
}
function findDefaultOpener(env = process.env, platform = process.platform, exists2 = (p) => isExecutableFile(p, platform)) {
  const ok = (p) => {
    try {
      return exists2(p);
    } catch {
      return false;
    }
  };
  if (platform === "darwin") return ok("/usr/bin/open") ? { cmd: "/usr/bin/open", args: [] } : null;
  if (platform === "win32") {
    const root = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir;
    if (!root || !path10.win32.isAbsolute(root)) return null;
    const exe2 = path10.win32.join(root, "System32", "rundll32.exe");
    return ok(exe2) ? { cmd: exe2, args: ["url.dll,FileProtocolHandler"] } : null;
  }
  const dirs = (env.PATH ?? "").split(path10.posix.delimiter).filter((d) => path10.posix.isAbsolute(d));
  const exe = dirs.map((d) => path10.posix.join(d, "xdg-open")).find(ok);
  return exe ? { cmd: exe, args: [] } : null;
}
function openAppWindow(browser, url, deps = {}) {
  const spawn3 = deps.spawn ?? nodeSpawn;
  try {
    const child = spawn3(browser, [`--app=${url}`, "--new-window"], { detached: true, stdio: "ignore", shell: false });
    child.on?.("error", (e) => {
      try {
        deps.onError?.(`app window: could not start ${browser}: ${String(e?.message ?? e).split(url).join("<url>")}`);
      } catch {
      }
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}
function openDefaultBrowser(opener, url, deps = {}) {
  const spawn3 = deps.spawn ?? nodeSpawn;
  try {
    const child = spawn3(opener.cmd, [...opener.args, url], { detached: true, stdio: "ignore", shell: false, windowsHide: true });
    child.on?.("error", (e) => {
      try {
        deps.onError?.(`app tab: could not start ${opener.cmd}: ${String(e?.message ?? e).split(url).join("<url>")}`);
      } catch {
      }
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}
var CODE_RE = /^[0-9a-f]{64}$/;
async function launchAppWindow(hubUrl, deps = {}, sessionId) {
  const browser = (deps.findBrowser ?? (() => findBrowser()))();
  const opener = browser ? null : (deps.findDefaultOpener ?? (() => findDefaultOpener()))();
  if (!browser && !opener) return false;
  const u = new URL(hubUrl);
  const token = new URLSearchParams(u.hash.slice(1)).get("token");
  if (u.protocol !== "http:" || u.hostname !== "127.0.0.1" || !token) throw new Error("app window: unexpected hub url");
  const doFetch = deps.fetch ?? fetch;
  const res = await doFetch(`${u.origin}/api/pair-code`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(sessionId ? { sessionId } : {}),
    signal: AbortSignal.timeout(deps.timeoutMs ?? 2e3)
  });
  if (!res.ok) throw new Error(`app window: pair-code answered ${res.status}`);
  let answer;
  try {
    answer = await res.json();
  } catch {
    throw new Error("app window: pair-code answer is not JSON");
  }
  if (answer?.live === true) return "reused";
  if (deps.display === false) return "no-display";
  const code2 = answer?.code;
  if (typeof code2 !== "string" || !CODE_RE.test(code2)) throw new Error("app window: pair-code answer has no valid code");
  const appUrl = `${u.origin}/#pair=${code2}`;
  if (browser) {
    if (!openAppWindow(browser, appUrl, deps)) throw new Error(`app window: could not start ${browser}`);
    return "opened";
  }
  if (!openDefaultBrowser(opener, appUrl, deps)) throw new Error(`app tab: could not start ${opener.cmd}`);
  return "tab";
}

// src/hooks/hubUpgrade.ts
var UPGRADE_RETRY_MS = 36e5;
var VERSION_RE2 = /^\d+\.\d+\.\d+$/;
var attemptFile = () => path11.join(paths().home, "hub-upgrade.json");
var lockFile = () => path11.join(paths().home, "hub-upgrade.lock");
function readJsonSync(file) {
  try {
    const j = JSON.parse(fs11.readFileSync(file, "utf8"));
    return j && typeof j === "object" ? j : null;
  } catch {
    return null;
  }
}
function hubUpgradeDue(opts = {}) {
  const version = opts.version ?? VERSION;
  const isAlive2 = opts.isAlive ?? isAlive;
  const now = (opts.now ?? Date.now)();
  const hub = readJsonSync(paths().hubJson);
  if (!hub || typeof hub.port !== "number" || typeof hub.pid !== "number") return false;
  if (typeof hub.version === "string" && VERSION_RE2.test(hub.version) && compareVersions2(hub.version, version) >= 0) return false;
  if (!isAlive2(hub.pid)) return false;
  const last = readJsonSync(attemptFile());
  if (last && last.pid === hub.pid && last.version === version && typeof last.at === "number" && now - last.at < UPGRADE_RETRY_MS) return false;
  try {
    fs11.mkdirSync(paths().home, { recursive: true, mode: 448 });
    const tmp = `${attemptFile()}.${process.pid}.tmp`;
    fs11.writeFileSync(tmp, JSON.stringify({ pid: hub.pid, version, at: now }), { mode: 384 });
    fs11.renameSync(tmp, attemptFile());
  } catch {
    return false;
  }
  return true;
}
function spawnUpgradeHelper(log = () => {
}, spawnFn = spawn2) {
  const hookPath = path11.join(path11.dirname(fileURLToPath3(import.meta.url)), "hook.mjs");
  const child = spawnFn(process.execPath, [hookPath, "hub-upgrade"], hubSpawnOptions());
  child.on("error", (e) => log(`hub swap: the helper could not start: ${e.message}`));
  child.unref();
}
async function appWindowOpen(port, token) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/pair-code`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(1e3)
    });
    if (!r.ok) return false;
    return (await r.json())?.live === true;
  } catch {
    return false;
  }
}
async function runHubUpgrade(opts) {
  const version = opts.version ?? VERSION;
  const lock = lockFile();
  try {
    if (!await acquireLock(lock)) return "busy";
  } catch (e) {
    opts.log(`hub swap: lock failed: ${e.message}`);
    return "failed";
  }
  try {
    let wasOpen = false;
    let replaced = false;
    const url = await (opts.replace ?? replaceOlderHub)({
      version,
      notice: opts.log,
      beforeReplace: async (h) => {
        replaced = true;
        wasOpen = await (opts.windowOpen ?? appWindowOpen)(h.port, h.token).catch(() => false);
      }
    });
    if (!url || !replaced) return "none";
    opts.log(`hub swap: replaced an older hub with version ${version}`);
    if (wasOpen && (await (opts.loadConfig ?? loadConfig)()).openWindow) {
      try {
        await (opts.openWindow ?? ((u) => launchAppWindow(u, { onError: opts.log })))(url);
      } catch (e) {
        opts.log(`hub swap: the app window could not be opened: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return "upgraded";
  } catch (e) {
    opts.log(`hub swap failed: ${e instanceof Error ? e.message : String(e)}`);
    return "failed";
  } finally {
    await releaseLock(lock);
  }
}

// src/core/locales/en.json
var en_default = {
  hook: {
    ready: "AI Chat Center is ready: {url}",
    hubFailed: "AI Chat Center: the hub failed to start. See {log}",
    nodeTooOld: "AI Chat Center needs Node.js 18 or newer, and Claude Code runs Node.js {version}. Install a current version from nodejs.org (or with your version manager), check that `node --version` shows it in a new terminal, then close every terminal and editor window (all VS Code windows on Windows) and start Claude Code again, so it sees the new Node.js.",
    unknownArg: "AI Chat Center: unknown argument. Use /cc, /ai-chat-center:cc off, /ai-chat-center:cc answers on, /ai-chat-center:cc answers off, /ai-chat-center:cc window on, /ai-chat-center:cc window off, /ai-chat-center:cc usage on, /ai-chat-center:cc usage off, /ai-chat-center:cc terminal on, /ai-chat-center:cc terminal off, /ai-chat-center:cc updates on or /ai-chat-center:cc updates off.",
    answersOn: "AI Chat Center: you can now answer multiple-choice questions from the app, including confirmations. To turn off: /ai-chat-center:cc answers off",
    answersOff: "AI Chat Center: multiple-choice questions are answered only in the terminal again.",
    terminalOn: "AI Chat Center: terminal mode is on. Background sessions can now be opened as a real terminal in the app, including approvals. To turn it off: /ai-chat-center:cc terminal off",
    terminalOff: "AI Chat Center: terminal mode is off; the app shows chat mode only.",
    updatesOn: "AI Chat Center: the app will tell you when a new version is available (the hub looks once a day). To turn it off: /ai-chat-center:cc updates off",
    updatesOff: "AI Chat Center: the hub no longer looks for a new version. The Update button still works when a session runs an older version. To turn it back on: /ai-chat-center:cc updates on",
    windowOn: "AI Chat Center: the app will open in its own window when you connect. To turn off: /ai-chat-center:cc window off",
    windowOff: "AI Chat Center: the app will no longer open in its own window.",
    windowNoBrowser: "No Chrome, Chromium or Edge found: the link is still shown.",
    windowDefaultBrowser: "No Chrome, Chromium or Edge found: the app will open in a tab of your default browser.",
    tabMacTip: "Opened in a browser tab. In Safari (macOS Sonoma or newer), File > Add to Dock gives the app its own window.",
    noDisplay: "No graphical display here (DISPLAY and WAYLAND_DISPLAY are not set, as over SSH), so the app window was not opened. The link works only in a browser on this machine, or through an SSH tunnel to its port.",
    windowLauncher: "The \u201CAI Chat Center\u201D shortcut was added to your apps (the app menu on Linux, the Start menu on Windows, Applications in your home folder on macOS): it opens the app (and starts the hub if needed).",
    launcherComment: "Follow and answer your Claude Code sessions",
    usageOn: "AI Chat Center: the app now shows the 5-hour usage. Your status line stays the same (it runs through a small AI Chat Center wrapper). To undo: /ai-chat-center:cc usage off",
    usageOff: "AI Chat Center: your status line is back as it was; the app no longer receives the 5-hour usage.",
    usageOffChanged: "AI Chat Center: your status line was changed since usage on, so it was left as it is; the app no longer receives the 5-hour usage.",
    usageFailed: "AI Chat Center: could not change the status line in settings.json. See {log}",
    statuslineUnsigned: "AI Chat Center: your status line comes from an older version and is not signed, so it is not shown for now. Type /ai-chat-center:cc usage on to bring it back (it then shows the command it runs).",
    usageResigned: "AI Chat Center: the app shows the 5-hour usage, and your status line is back. It runs this command: {cmd}. If you don't recognize it, type /ai-chat-center:cc usage off.",
    autoUpdateOff: "AI Chat Center: automatic updates are off. To get new versions without steps: /plugin \u2192 Marketplaces \u2192 ai-chat-center \u2192 turn on auto-update.",
    statuslineNone: "(none)"
  },
  ui: {
    terminal: { mode: "Conversation mode", modeChat: "Chat mode", modeTerminal: "Terminal mode", labelChat: "Chat", labelTerminal: "Terminal", hint: "Keys go straight to Claude Code. Esc interrupts \xB7 Tab takes the suggestion \xB7 the mouse wheel scrolls.", masked: "Only the app token and keys show masked (\u2022\u2022\u2022\u2022).", agentView: "The agents view is not available in the app. Back to this session.", tooFast: "Keys are going too fast: they are sent again in a moment.", tooBig: "The paste is over 64 KB, so it was not sent.", closed: { exited: "The session stopped or left the terminal (Ctrl+Z).", detached: "The terminal was closed.", error: "The connection to the terminal failed.", "hub-stopped": "The app's server stopped.", disabled: "Terminal mode was turned off (/cc terminal off).", "reopen-limit": "The agents view kept coming back, so the terminal was closed. Reconnect to try again.", "command-typing": "A command from the app is being typed into this session. Reconnect in a moment." }, reconnect: "Reconnect", backToChat: "Back to chat", opening: "Opening the terminal\u2026", tooMany: "Two terminals are already open: close one first.", needsBackground: "Terminal mode works with background sessions only.", windowSession: "This session runs in a terminal window, and terminal mode works with background sessions only. Close that window (or type /exit in it); then Resume here reopens the conversation in the background, already in terminal mode.", queued: "Messages from the app in the queue: {n}. They are delivered at the end of the turn, in terminal mode too.", openAnyway: "Open terminal", stayChat: "Stay in chat", openFromBanner: "Open in terminal mode", inList: "in terminal mode" },
    files: { title: "Files", tree: "Files of the session folder", empty: "Empty folder", truncated: "Showing the first {count} items of this folder.", notAllowed: "This folder can't be shown here.", notFound: "Folder not found.", folderGone: "The session was in {folder}, which no longer exists.", sessionGone: "This session no longer exists.", cannotOpen: "This file type can't be shown here." },
    unsupportedBrowser: "AI Chat Center needs a newer browser: Safari 16.4 or later, or a current Chrome, Edge or Firefox.",
    role: { skillTip: "Skill loaded in this conversation: {name}", agentTip: "Started with the agent {name}", origin: { user: "yours", project: "from the project", plugin: "from a plugin", builtin: "from Claude Code" }, count: "{n} skills", countOne: "1 skill", more: "{n} more skills", moreOne: "1 more skill", list: "Skills of this conversation", first: "first at {time}", byYou: "you: {n}\xD7", byClaude: "Claude: {n}\xD7" },
    side: { title: "Side questions", cardTitle: "Side question", open: "Side questions ({n})", thinking: "Thinking\u2026", copy: "Copy", copied: "Copied", copyFailed: "Couldn't copy", take: "Take to the conversation", takeText: "Side question: {question}\n\nAnswer:\n\n{answer}", all: "See all", close: "Close the side question", delete: "Delete", deleteAll: "Delete all", deleteAllTitle: "Delete all side questions?", deleteAllBody: "They are removed from the app and from this computer's app folder. What Claude Code itself recorded stays.", deleteFailed: "Couldn't delete. Try again.", gone: "This side question was deleted.", kept: "The 50 newest are kept.", emptyWhat: "A side question asks Claude something about this session without entering the conversation, even while it works.", emptyHow: "To ask one, type /btw and your question in the message field.", failed: { timeout: "Not answered: it took too long.", interrupted: "Not answered: it was interrupted.", "no-answer": "Not answered: Claude Code gave no answer.", "no-panel": "Not answered: Claude Code did not open the side question. It may be too old for /btw.", "not-received": "Claude Code answered, but the answer did not reach the app. Run /reload-plugins in this session and ask again." }, refused: { windows: "Side questions are not available on Windows yet.", "not-background": "Side questions work only in background sessions. In this one, type /btw in its terminal.", "terminal-open": "This session is open in the app's terminal: go back to chat and ask again.", waiting: "Claude is waiting for your answer (a permission or a question): answer it, then ask again.", "side-running": "Another side question is still being answered.", busy: "The app is typing a command in this session: try again in a moment.", "input-not-empty": "There is unsent text in the session's own input (seen with claude attach): send it or clear it there first.", "not-at-prompt": "The session is not at its prompt (a menu or a dialog is open there).", "panel-open": "A side question is already open in the session's terminal: close it there first.", "not-typed": "The question could not be typed into the session. Try again.", "too-long": "A side question can have up to 1,000 characters.", "invalid-question": "Type a question after /btw.", "session-disconnected": "This session has ended.", files: "A side question can't carry attachments: remove them first.", failed: "The side question could not be asked. Try again." } },
    panel: {
      label: "Side panel",
      close: "Close panel",
      loading: "Loading\u2026",
      notFound: "File not found.",
      tooLarge: "This file is too large to show.",
      notAllowed: "This file can't be shown here.",
      loadFailed: "Couldn't load this.",
      screenAfterCommand: "Result of {cmd}: the screen refreshes in a moment.",
      image: "image",
      imageBlocked: "Images in files are not loaded",
      openFile: "Open {name}",
      codeOf: "Code of {name}",
      pdfHint: "If the PDF does not show here, open it in a new tab or download it.",
      pdfHintTouch: "Phones often show nothing here: open the PDF in a new tab or download it.",
      pdfOpenTab: "Open in a new tab",
      pdfDownload: "Download",
      diffTitle: "Changes \xB7 {name}",
      subagents: "Subagents",
      showSubagents: "Show subagents",
      noSubagents: "No subagents in this conversation.",
      noneRunning: "No subagents running now.",
      history: "History ({n})",
      noMessages: "Nothing yet.",
      background: "background",
      workingFor: "Working for {d}",
      ran: "Ran {d}",
      noNewsFor: "No news for {d}",
      lastTool: "Last: {tool}",
      status: {
        running: "Working",
        finished: "Finished",
        stale: "No news",
        waiting: "Waiting for task"
      },
      duration: {
        lessThanMinute: "less than a minute",
        minutes: "{n} min",
        hours: "{h} h {m} min"
      },
      agentsWorking: "{n} subagents working",
      agentsWorkingOne: "1 subagent working",
      screen: "Session screen",
      refresh: "Refresh",
      updatedAt: "Updated {time}",
      screenNotBackground: "Only a background session's screen can be shown.",
      screenWindows: "Not available on Windows yet.",
      screenFailed: "Couldn't read the session screen."
    },
    rename: {
      label: "Rename session",
      failed: "Couldn't rename"
    },
    pinned: "Pinned",
    settingsPage: { close: "Close settings", back: "Back to the list", appearance: "Appearance", scenes: "Scenes", scenesHint: "The stage preview is in \u22EE \u2192 Background \u2192 Adjust scenes\u2026, over the conversation.", conversations: "Conversations", notifications: "Notifications", sessions: "Sessions", plugin: "Plugin", about: "About" },
    dialog: { close: "Close this window" },
    chatMenu: { label: "Conversation actions", rename: "Rename", remove: "Remove from app", confirmRemove: "Remove? Confirm", removeFailed: "Couldn't remove", pin: "Pin to top", unpin: "Unpin", disconnect: "Disconnect", confirmDisconnect: "Disconnect? Confirm", pinFailed: "Couldn't change the pin", disconnectFailed: "Couldn't disconnect", resume: "Resume in the background", openTerminal: "Open in a terminal", stop: "Stop session", confirmStop: "Stop? Confirm", stopFailed: "Couldn't stop", respawn: "Restart session", respawnFailed: "Couldn't restart", rm: "Remove from Claude Code", confirmRm: "Remove from Claude Code? Confirm", rmFailed: "Couldn't remove from Claude Code" },
    split: { openBeside: "Open beside", rowMenu: "More options for {name}", close: "Close this side", showOther: "Show the other conversation: {name}", switchLabel: "Conversations side by side", divider: "Width of the two conversations", dividerHint: "Drag to resize; double-click to split in half", dropBeside: "Drop to open beside", dropHere: "Drop to open here" },
    export: { menu: "Export conversation", markdown: "Markdown (.md)", pdf: "PDF", failed: "Couldn't export", folder: "Folder", branch: "Branch", exportedAt: "Exported", claude: "Claude", toAgent: "Claude \u2192 {name}", attachments: "Attachments", images: "Images: {n}", untitled: "conversation" },
    background: {
      menu: "Background",
      title: "Conversation background",
      colors: "Colors",
      gradients: "Gradients",
      scenes: "Scenes",
      image: "Image\u2026",
      none: "No background",
      close: "Close",
      failed: "Couldn't change the background",
      tooBig: "The image is larger than 5 MB",
      badType: "Use a PNG, JPEG, WebP or GIF image",
      color: { rose: "Rose", peach: "Peach", sand: "Sand", mint: "Mint", teal: "Teal", sky: "Sky", lavender: "Lavender", slate: "Slate" },
      gradient: { sunrise: "Sunrise", ocean: "Ocean", meadow: "Meadow", dusk: "Dusk", aurora: "Aurora", ember: "Ember" },
      scene: { weather: "Weather", city: "City", desk: "Desk", aquarium: "Aquarium", office: "Office", mine: "Mine" },
      sceneHint: { weather: "The sky clouds over, rains and storms as the context fills up; birds for the agents, a balloon that fills with colour with your 5-hour usage", city: "A village grows into a busy city, then an alien invasion, as the context fills up; drones for the agents, a water tower for your 5-hour usage", desk: "The desk gets messier as the context fills up; a mug for each agent, the computer follows the model, the piggy bank empties with your 5-hour usage", aquarium: "The water clouds over as the context fills up, the fish show what Claude is doing, small fish for the agents, the food jar empties with your 5-hour usage", office: "People at desks, one for each agent; the office gets messier as the context fills up and the coffee pot empties with your 5-hour usage", mine: "Miners in the tunnels, one for each agent; the mine gets more dangerous as the context fills up and the lantern runs out of oil with your 5-hour usage" },
      piggyBroken: "broke \xB7 back at {time}",
      foodEmpty: "out of food \xB7 back at {time}",
      foodLabel: "FOOD",
      atLimit: "at the limit \xB7 back at {time}",
      towerEmpty: "empty \xB7 back at {time}",
      coffeeEmpty: "out of coffee \xB7 back at {time}",
      oilEmpty: "out of oil \xB7 back at {time}"
    },
    title: "AI Chat Center",
    version: "AI Chat Center {v}",
    whatsNew: { updated: "Updated to {v}", see: "See what's new", dismiss: "Dismiss", title: "What's new", link: "What's new", empty: "No notes for these versions.", loadFailed: "Couldn't load what's new." },
    newVersion: { available: "Version {v} available", menu: "{v} available", update: "Update", updateTitle: "Update AI Chat Center to {v}", dismiss: "Hide until the next version" },
    collapseList: "Collapse list",
    expandList: "Expand list",
    search: "Search conversations and messages",
    searchMessages: "Messages",
    searchYou: "You",
    selectConversation: "Select a conversation",
    selectConversationHint: "Pick a session on the left to follow it here.",
    others: "Other open sessions ({n})",
    othersHint: "To chat with them here, type /cc in the session's terminal.",
    schedules: { open: "Schedules", openAttention: "Schedules, {n} need your attention", title: "Schedules", close: "Close the schedules", back: "Back to the list", backToList: "Back to the schedules", new: "+ New schedule", loading: "Loading\u2026", loadFailed: "Could not load the schedules.", gone: "This schedule no longer exists.", experimental: "Experimental", summary: { active: "{n} active", activeOne: "{n} active", paused: "{n} paused", pausedOne: "{n} paused", missedOne: "{n} missed run", missed: "{n} missed runs", next: "next: {when}", empty: "No schedules yet" }, note: "They run on this computer: the system scheduler ({os}) wakes AI Chat Center a few minutes before the time. Their conversations show only here, not in the conversation list.", noteNoOs: "They run on this computer while AI Chat Center is running: no system scheduler was found to wake it, so a run is missed while it is closed. Their conversations show only here.", os: { systemd: "systemd user timer", cron: "cron", launchd: "launchd", schtasks: "Task Scheduler" }, wakeFailed: 'The system scheduler entry of "{name}" could not be written: it runs only while AI Chat Center is running.', emptyHint: "Describe a task, pick a folder and a time: Claude runs it on this computer and keeps each run here.", missedBanner: { title: "{name} did not run {when}", titleMany: "{name} did not run {n} times (last {when})", body: "The computer was off or asleep. It is recorded as missed either way.", more: "And {n} more to decide.", skip: "Skip", run: "Run now" }, state: { active: "Active", runningFor: "Running {d}", running: "Running", waiting: "Waiting for you", failed: "Failed", paused: "Paused", invalid: "Invalid signature" }, card: { last: "Last: {result}", next: "Next: {when}", now: "Now:", openChat: "open the conversation", before: "Before: {result}", paused: "Paused \xB7 does not run until resumed", invalid: "Its signature does not match: it was not made by this app, or it was changed outside it. It never runs. Delete it and create it again." }, freq: { daily: "Every day {time}", workdays: "Weekdays {time}", weekdays: "{days} {time}", monthly: "Day {day} of each month {time}" }, defaultModel: "Default model", effort: { low: "low", medium: "medium", high: "high", xhigh: "extra high", max: "max" }, mode: { auto: "Automatic", manual: "Ask everything", autoHint: "Claude Code approves by itself what is safe. On anything risky the run stops and tells you.", manualHint: "Stops at the first action that needs a permission and waits for you to answer in the app." }, today: "today {time}", yesterday: "yesterday {time}", tomorrow: "tomorrow {time}", onDate: "{date} {time}", run: { status: { starting: "Starting", running: "Running", waiting: "Waiting for you", done: "Done", failed: "Failed", "timed-out": "Stopped at the maximum time", stopped: "The session ended", skipped: "Skipped", missed: "missed" }, error: { "home-folder": "The home folder does not take background sessions: choose a subfolder", "folder-missing": "The folder is gone", untrusted: "Claude Code does not trust the folder yet: run claude in it once", "claude-missing": "claude was not found", "start-failed": "The session did not start", "not-connected": "The session did not connect to the app", "send-failed": "The task could not be delivered", interrupted: "AI Chat Center stopped while starting it", "already-running": "The previous run was still going", "invalid-signature": "Invalid signature" }, missed: { pending: "The computer was off; waiting for your answer", skipped: "The computer was off; you chose to skip", ran: "The computer was off; run later", covered: "Covered by the manual run at {time}", coveredNoTime: "Covered by a manual run" }, times: "{n} times", waitedFor: "{when} \xB7 waited for you {d}", open: "Open conversation", noChat: "no conversation", manual: "run now", late: "late" }, detail: { pause: "Pause", resume: "Resume", edit: "Edit", runNow: "Run now", runNowCovers: "This also resolves the {time} run that did not run.", more: "More options: duplicate, delete", duplicate: "Duplicate", delete: "Delete", copyName: "{name} (copy)", whatItDoes: "What it does", folder: "Folder", when: "When", missed: "If the time is missed", missedAsk: "Asks whether to run it when the computer is back; recorded either way", missedRun: "Runs it once when the computer is back", modelEffort: "Model and effort", permissions: "Permissions", maxTime: "Maximum time", maxTimeValue: "{n} min, then the session is stopped", wake: "Wake the app", wakeOk: "System scheduler ({os}) \xB7 ok", wakeFailed: "System scheduler ({os}) \xB7 the entry could not be written", wakePaused: "System scheduler ({os}) \xB7 no entry while paused", wakeNone: "None: runs only while AI Chat Center is running", onFinish: "When done", notifyOn: "System notification \xB7 keeps the last {n} runs", notifyOff: "Keeps the last {n} runs", runs: "Runs", runsKept: "{n} of {max} kept", noRuns: "No runs yet.", stateLine: "Active \xB7 next run {when}" }, form: { titleNew: "New schedule", titleEdit: "Edit schedule", withClaude: "Configure with Claude instead", name: "Name", namePlaceholder: "e.g. Daily summary", prompt: "What to do", promptPlaceholder: "What Claude should do on each run, and how", promptHint: "Goes as the conversation's first message. Do not put passwords or keys in it: the text is stored and shows in the conversation.", folder: "Folder", noFolder: "Choose a folder", choose: "Choose", hide: "Hide", checking: "Checking the folder\u2026", trusted: "\u2713 Folder trusted by Claude Code", notTrusted: "Claude Code has not trusted this folder yet: run claude in it once and accept, or the run will fail.", repeat: "Repeat", daily: "Every day", weekdays: "Days of the week", monthly: "Once a month", days: "Days of the week", pickDays: "Pick at least one day.", day: "Day", dayHint: "1 to 28, so every month has it", time: "Time", model: "Model", effort: "Effort", default: "Default", permissions: "Permissions", more: "More options", maxTime: "Maximum time", maxTimeUnit: "min, then the session is stopped ({min} to {max})", keep: "Keep runs", keepHint: "(up to {max}; the oldest are deleted)", askMissed: "Ask before running a missed run", askMissedHint: "When the computer is back; recorded even if you skip", notify: "System notification when done", notifyHint: "Also when it fails or stops waiting for you (with the app's notifications on)", cancel: "Cancel", save: "Save and activate", saveEdit: "Save", saving: "Saving\u2026" }, confirm: { title: 'Activate "{name}"?', titleEdit: 'Save "{name}"?', body: "{when}, Claude will work on its own in", auto: ", in Automatic mode: it approves by itself what is safe, including editing files and running commands in that folder.", manual: ", in Ask everything mode: it stops at the first action that needs a permission and waits for you.", os: "To wake up on time, the app adds an entry to the system scheduler ({os}). It only opens AI Chat Center a few minutes before; it runs nothing by itself.", noOs: "No system scheduler was found: it runs only while AI Chat Center is running.", back: "Back", activate: "Activate", save: "Save" }, missedDialog: { titleOne: "1 run did not run", title: "{n} runs did not run", body: "The computer was off or asleep. They stay in the history, run or not.", times: "{n} times, last {when}", skip: "Skip", run: "Run", collapse: "More than one missed run of the same schedule becomes one question.", later: "Decide later" }, windows: { body: "On Windows, schedules use Task Scheduler and have not been tested on a real machine yet. Check the first run of each one and tell us if something goes wrong.", dontShow: "Do not show again", ok: "Got it" }, delete: { title: 'Delete "{name}"?', body: "Its system scheduler entry, its history and the sessions of its runs are removed too.", cancel: "Cancel", confirm: "Delete" }, errors: { "home-folder": "The home folder does not take background sessions (a Claude Code rule). Choose a subfolder, such as ~/Documents.", "folder-missing": "That folder does not exist.", "folder-outside": "Choose a folder inside your home folder.", busy: "A run of this schedule is still going.", "invalid-signature": "This schedule's signature does not match: delete it and create it again.", "too-many": "There are already 50 schedules.", invalid: "Check the fields marked in red.", "not-missed": "That missed run was already decided.", failed: "That did not work. Try again." }, notify: { done: "Scheduled task done", failed: "Scheduled task failed", "timed-out": "Scheduled task stopped at the maximum time", waiting: "Scheduled task waiting for you", stopped: "Scheduled task session ended" }, chat: { title: "New schedule with Claude", subtitle: "Tell what you want to automate. Claude asks what is missing and fills the form; nothing is activated without your review.", back: "Back to the form", fillMyself: "Fill it in myself", intro: 'For example: "Every weekday morning, read the Claude Code changelog and note in the backlog what may break the app. Commit only the backlog, no push."', label: "Message to Claude", placeholder: "Reply or ask for a change\u2026", send: "Send", thinking: "Claude is thinking\u2026", draftTitle: "Schedule draft", byClaude: "filled in by Claude", empty: "Claude fills this in as you talk.", note: "Claude only fills the draft, with no tools and no access to your files. To activate it, the app opens the usual confirmation.", openForm: "Open in the form", review: "Review and activate", errors: { "draft-busy": "Claude is still answering the previous message.", "draft-failed": "Claude could not answer. Check that Claude Code is signed in, then try again.", "draft-unreadable": "Claude's answer could not be read. Try again, or fill in the form yourself.", "draft-invalid": "That message cannot be sent (too long, or the conversation is too long)." } } },
    overview: { open: "Overview", openWaiting: "Overview, {n} waiting for you", title: "Overview", close: "Close the overview", back: "Back to the list", summary: { waiting: "{n} waiting for you", working: "{n} working", stopped: "{n} stopped", stoppedOne: "{n} stopped", empty: "No sessions" }, filters: "Filter by state", filter: { all: "All", waiting: "Waiting for you", working: "Working", stopped: "Stopped" }, state: { waiting: "Waiting for you", working: "Working", workingFor: "Working {d}", agents: "Agents working", idle: "Stopped", ended: "Ended" }, group: "Group by project", groupCount: "\xB7 {n}", groupStopped: "\xB7 {n} stopped", groupStoppedOne: "\xB7 {n} stopped", chip: { background: "background", terminal: "terminal", context: "{pct}%", agents: "agents {n}", notConnected: "not connected" }, stoppedHint: "Stopped in Claude Code waiting for your answer: no process runs, so the app cannot connect it. Open it on the claude agents screen and answer (that resumes it), then type /cc in it.", resumeHint: "Stopped in Claude Code waiting for your answer: no process runs. Resume restarts it on the same conversation; then connect it to answer here.", parkedSummary: "Stopped in Claude Code: resume it to answer here", resume: { aria: "Resume {name}", button: "Resume", sending: "Resuming\u2026", sent: "Resumed: Connect shows up here in a few seconds.", failed: "Could not resume the session. Open it on the claude agents screen and answer there." }, notConnectedSummary: "Not connected to the app", noMatch: "No sessions with this state.", reply: "Reply", replyAria: "Reply to {name}", ago: { now: "now", minutes: "{n} min", hours: "{n} h", days: "{n} d" }, duration: { seconds: "{n} s", minutes: "{n} min", hours: "{h} h {m}" }, connectHint: "To chat with it here, connect it: the app types /cc into the session (or run claude attach and type /cc yourself).", connectHintManual: "To chat with it here, run claude attach and type /cc in it.", connect: { button: "Connect", sending: "Connecting\u2026", sent: "/cc typed: the session shows up as a conversation in a few seconds.", busy: "The session is busy or waiting on a dialog: try again when it is idle.", already: "The session is already connected.", terminalOpen: "This session is open in terminal mode in the app: type /cc there.", underWay: "A connect is already under way: wait a few seconds.", windows: "Not available on Windows yet.", noClaude: "Could not list the sessions (claude not found?).", failed: "Could not type /cc into the session.", notNow: "Connect works when the session is idle." } },
    waiting: "Waiting for you in the terminal",
    disconnected: "Disconnected \u2014 type /cc again",
    continuedPreview: "Continued in another conversation",
    noMessages: "No messages yet",
    noResults: "No conversations found",
    empty: "No connected sessions yet. Type /cc in a terminal session to connect it.",
    you: "You",
    yesterday: "yesterday",
    settings: "Settings",
    commands: {
      label: "Commands that run from the app",
      arg: { question: "[question]", instructions: "[instructions]", name: "<name>", model: "<opus | sonnet | haiku | fable>", effort: "<low | medium | high | xhigh | max>" },
      desc: {
        compact: "Summarizes the conversation to free up context",
        btw: "Side question: does not enter the conversation",
        rename: "Renames the session",
        model: "Switches the model (also the default for new sessions)",
        effort: "Switches the reasoning effort (also the default for new sessions)",
        reloadPlugins: "Reloads the plugins",
        cc: "Reconnect this session to the app (its settings change only in the terminal)",
        status: "Status of the session",
        cost: "Cost of the session",
        context: "Context in use",
        usage: "Plan usage",
        help: "Help",
        doctor: "Checks the installation",
        resume: "Picks a conversation to resume",
        clear: "Starts a new conversation",
        config: "Settings",
        agents: "Agents",
        permissions: "Permissions",
        mcp: "MCP servers",
        plugin: "Plugins",
        hooks: "Hooks",
        memory: "Memory",
        theme: "Theme",
        login: "Log in",
        logout: "Log out",
        exit: "Ends the session"
      }
    },
    stopped: { open: "Clean up stopped sessions", title: "Stopped background sessions", body: "Background sessions Claude Code still lists that no longer run. Removing one runs claude rm: its worktree is deleted when that is safe, and the conversation can still be opened with claude --resume.", loading: "Loading\u2026", empty: "No stopped background sessions.", loadFailed: "Couldn't list the background sessions.", selectAll: "Select all", remove: "Remove ({n})", confirm: "Remove {n} background sessions? This cannot be undone.", confirmOne: "Remove this background session? This cannot be undone.", confirmYes: "Remove", confirmBack: "Back", removing: "Removing\u2026", failed: "Couldn't remove {name}", close: "Close", unnamed: "Unnamed" },
    modeMenu: { title: "Permission mode", switch: "Switch the permission mode", switching: "Switching\u2026", unknown: "Permission mode", names: { default: "Manual", acceptEdits: "Accept edits", plan: "Plan", auto: "Automatic", bypassPermissions: "Bypass permissions", dontAsk: "Don't ask" }, hints: { default: "Asks before editing files or running commands.", acceptEdits: "Edits files without asking; asks before the rest.", plan: "Reads and plans; changes nothing until you approve the plan.", auto: "Claude Code approves by itself what is safe and stops on what is risky.", bypassPermissions: "Runs everything without asking. Only for isolated environments.", dontAsk: "Runs only what was allowed beforehand; refuses the rest." }, reason: { terminalOnly: "Only in terminal mode", unavailable: "Not available in this session", busy: "Available when the session finishes the turn", busyTerminal: "Available when the session finishes the turn, or press Shift+Tab in the terminal", window: "This session runs in a terminal window: change it there (Shift+Tab)", windows: "Not available on Windows yet: change it in the terminal (Shift+Tab)", terminalOpen: "This session's terminal is open: switch in terminal mode", dontAsk: "Started in Don't ask: change it in the terminal" }, confirmBypass: "Runs everything without asking. Switch?", confirm: "Switch", cancel: "Cancel", error: { busy: "The session is busy: try again when the turn ends.", "mode-unavailable": "That mode is not available in this session.", "not-at-prompt": "The session is showing a question or a menu: try again when it is at the prompt.", "terminal-open": "This session's terminal is open: switch in terminal mode.", "bypass-terminal-only": "Bypass permissions is switched only in terminal mode.", "not-background": "This session runs in a terminal window: change it there (Shift+Tab).", windows: "Not available on Windows yet.", failed: "Couldn't switch the mode. The chip shows the mode the session is in." } },
    newSession: { open: "New session", title: "New session", body: "Starts Claude Code in the background in a folder of your computer. It connects to the app at once, with no terminal.", folder: "Folder", noFolders: "No recent folder yet: browse to one below.", foldersFailed: "Couldn't list the folders.", name: "Name (optional)", namePlaceholder: "e.g. billing fixes", nameInvalid: "Letters, numbers, spaces and . _ - only.", model: "Model", effort: "Effort", mode: "Initial mode", modeDefault: "Default (Claude Code's setting)", modeHint: "Bypass permissions is not offered here: switch to it in terminal mode, in a session started with it allowed.", chosenApply: "Model and effort chosen here apply from the first message.", default: "Default", start: "Start", starting: "Starting\u2026", cancel: "Cancel", failed: "Couldn't start the session.", failedWith: "Couldn't start the session: {error}", recent: "Recent folders", browse: "Browse folders\u2026", browseHide: "Hide the folder browser", browser: "Folder browser", current: "Current folder", up: "Up one folder", showHidden: "Show hidden folders", use: "Use this folder", pathField: "Or type or paste a full path", pathPlaceholder: "/home/you/project", go: "Go", empty: "No subfolders here.", truncated: "Only the first {count} folders are shown.", loading: "Loading\u2026", browseFailed: "Couldn't open this folder.", folderInvalid: "Type a full path (starting with / or a drive letter).", folderOutside: "Only folders inside your home folder can be used.", folderNotFound: "This folder doesn't exist.", folderDenied: "No permission to open this folder.", homeFolder: "Claude Code refused a background session in this folder: it trusts your home folder one terminal session at a time. Choose a subfolder, or run claude in a terminal there.", untrusted: `Claude Code doesn't trust this folder yet. Open a terminal in {folder}, run claude once and accept "Yes, I trust this folder", then try again.`, worktree: "Isolated session (worktree)", worktreeHint: "Claude works in its own copy of the repository, on a new branch, without touching your folder.", worktreeNotGit: "Only for folders in a git repository.", worktreeName: "Worktree name", worktreePlaceholder: "e.g. billing-fix", worktreeInvalid: "Letters, numbers and . _ - only (no spaces), starting with a letter or number.", notGit: "This folder is not in a git repository, so it cannot have a worktree.", template: "Start template", templateNone: "None", templateSkills: "Skills", templateAgents: "Agents", templateFolder: "{name} (this folder)", templateHint: "Start as one of your Claude Code skills or agents.", templateSkillHint: "Typed as /{name} once the session has connected. If it doesn't show, type it in the chat.", templateAgentHint: "The session runs as the agent {name}.", templateNoSkillsWindows: "Skills can't start a session on Windows yet; agents can.", templatesFailed: "Couldn't list the templates.", templateGone: "This template is no longer offered for this folder.", templatePlugin: "{name} ({plugin} plugin)", templateFavorites: "Favorites", templatePluginsFailed: "Couldn't check your plugins, so their skills and agents are not listed.", organize: "Favorites and hidden\u2026", organizeHidden: "Favorites and hidden ({count} hidden)\u2026", organizeHide: "Close favorites and hidden", organizer: "Favorites and hidden start templates", organizeHelp: "The star puts one at the top of the list; the eye hides it from the list. Arrow keys move between them.", organizeSearch: "Search skills and agents", organizeNone: "Nothing matches.", organizeFound: "{count} found", organizeHiddenGroup: "Hidden", markFavorite: "Favorite: {name}", markHidden: "Hide: {name}", fromPlugin: "{plugin} plugin", fromFolder: "this folder" },
    sceneSettings: { open: "Scenes", title: "Scenes", same: "Use the same settings in every scene", sameHint: "Turn off to adjust each scene on its own.", tabs: "Scene", drivers: "What moves the scene", driversHint: "Tick at least one. Each moves its own part of the scene.", driver: { context: "Context", agents: "Working agents", usage: "5-hour usage" }, driverHint: { context: "How full the conversation's context window is: the scene's stages.", agents: "Each working subagent adds a worker to the scene.", usage: "Empties the scene's resource, like the piggy bank. Needs /ai-chat-center:cc usage on." }, limits: "Stage limits", limitsOf: "{driver} (%)", stageFrom: "Stage {n} from", bad: "Each limit must be a whole number from 1 to 100, above the one before.", reset: "Back to default", pieNote: "The context pie keeps its warnings at 80% and 90%; this changes only the background.", reactions: "Reactions (every scene)", reaction: { compact: "Compaction", model: "Model and effort", waiting: "Question or permission waiting", cold: "Cold cache", queue: "App messages in the queue", longTurn: "Long turn" }, reactionHint: { compact: "The scene cleans up when the context is compacted.", model: "Each scene shows the model its own way (the balloon, the computer, the big fish, the board, the tool); with high effort the main character concentrates.", waiting: "A bell rings, the phone rings or someone raises a hand.", cold: "A session stopped for long: the scene dims and gets cold (snow, frost or a fogged window).", queue: "An envelope with the number of messages waiting.", longTurn: "Over 10 minutes working: sweat and coffee (office and mine)." }, preview: "Preview", previewStage: "Show stage {n}", previewHint: "Shows the conversation's scene at that stage for 10 seconds.", adjust: "Adjust scenes\u2026", close: "Close" },
    theme: { label: "Theme", system: "System", light: "Light", dark: "Dark", dracula: "Dracula", terminal: "Terminal", solarizedLight: "Solarized light", nord: "Nord" },
    language: "Language",
    showDiffs: "Show file changes",
    groupByProject: "Group by project",
    group: { busy: "a conversation is working" },
    back: "Back",
    unread: "{n} unread",
    loadError: "Could not reach the hub. Retrying\u2026",
    claudeMissing: "The hub can't find the claude command, so session status and background sessions don't work. Check that Claude Code is installed; the folders searched are in ~/.ai-chat-center/logs/hub.log.",
    ended: { title: "The app was updated; this window can be closed", body: "This window lost its connection to the AI Chat Center hub, which was updated or restarted. Type /cc in a session to open the app again." },
    noToken: {
      title: "Open the link shown by /cc",
      body: "This page needs the access link printed by /cc in your terminal session. Open that link to continue."
    },
    notice: {
      connected: "Connected",
      disconnected: "Disconnected",
      compacted: "Conversation compacted"
    },
    question: {
      answerInTerminal: "Answer in the terminal",
      answerInTerminalNotice: "Answer in the terminal",
      other: "Other answer",
      send: "Send",
      alreadyAnswered: "Already answered",
      answered: "Answered",
      notAnswered: "Not answered",
      banner: "Claude is asking you a question \u2014 answer below",
      statusAria: "Status: waiting for your answer",
      waiting: "waiting for your answer",
      enableHint: "To answer here, type /ai-chat-center:cc answers on in the terminal",
      terminalTitle: "Question waiting for an answer",
      terminalBody: "Answer it in the session's terminal.",
      bgBody: "Open it in a terminal (button below) or turn on answers from the app with /ai-chat-center:cc answers on.",
      bgBodyOn: "Open it in a terminal (button below) to answer."
    },
    status: {
      busy: "working\u2026",
      agents: "agents working ({n})",
      idle: "idle",
      waiting: "waiting for you in the terminal",
      disconnected: "disconnected \u2014 type /cc again",
      continued: "continued in another conversation"
    },
    chat: {
      respawned: "Restarting with the current Claude Code version. The conversation reconnects by itself; if it doesn't within a minute, open it in a terminal and type /cc.",
      origin: {
        terminal: "Sent from the terminal",
        app: "Sent from the app"
      },
      originWord: {
        terminal: "terminal",
        app: "app"
      },
      fromSuggestion: {
        word: "suggestion",
        title: "Sent from Claude Code's suggestion (Tab in the terminal)"
      },
      actionsOne: "{n} action",
      actionsMany: "{n} actions",
      running: "running\u2026",
      error: "error",
      done: "done",
      notDelivered: "not delivered",
      queued: "queued \u2014 delivered when Claude finishes",
      queue: { edit: "Edit", cancel: "Cancel", editing: "being edited \u2014 not delivered until you send it again", editingBanner: "Editing queued message: it stays out of delivery until you send it", cancelEdit: "Cancel edit", attachmentsKept: "Attachments kept: {names}", alreadyDelivered: "This message was already delivered.", notEditing: "This message is no longer being edited: it was sent or put back in another window.", failed: "Couldn't change the queued message. Try again.", dismiss: "Close", sendNow: "Send now", sendNowTitle: "Deliver it during the current turn, at Claude's next step", now: "sending now \u2014 arrives at Claude's next step (or when the turn ends, if Claude isn't using tools)", inEdit: "This message is being edited: send it again to deliver it." },
      connectedAt: "Connected to AI Chat Center \xB7 {time}",
      disconnectedAt: "Disconnected \xB7 {time}",
      typing: "Claude is working",
      agent: "Agent",
      agentFrom: "Agent {name}",
      toAgent: "Claude \u2192",
      notRun: "Not run",
      code: { copy: "Copy", copied: "Copied", copyFailed: "Could not copy", wrap: "Wrap lines", noWrap: "Don't wrap lines" },
      showAll: "Show all",
      recap: "Recap",
      diffShow: "Show changes (+{added} -{removed})",
      diffHide: "Hide changes",
      diffMore: "Show more ({n} lines)",
      output: "output",
      outputCut: "Only the last lines of the output are shown.",
      diffCut: "Diff cut for size",
      diffOpenPanel: "Open in the panel",
      showLess: "Show less",
      branch: "Branch",
      model: "Model",
      search: "Search in this conversation",
      searchChatOnly: "Search works in chat mode",
      searchPlaceholder: "Search messages\u2026",
      searchNone: "No message found",
      searchPosition: "{i} of {n}",
      searchPositionMore: "{i} of {n}+",
      searchMoreHint: "More matches in messages not shown: \u2191 and \u2193 reach them",
      loadEarlier: "Load earlier messages ({n} hidden)",
      loadLater: "Load later messages ({n} hidden)",
      goLatest: "Go to the latest",
      searchPrevious: "Previous",
      searchNext: "Next",
      controlsTerminal: "Available in background sessions: resume the session from the app",
      controlsWindows: "Changing the model or effort from the app is not available on Windows yet: change it in the terminal",
      pluginVersion: "Plugin version in this session",
      pluginVersionValue: "plugin {v}",
      versionOld: "old version: run /reload-plugins in this session, or use Update",
      versionHubOld: "the app is out of date: run /ai-chat-center:cc in any session",
      update: {
        button: "Update",
        buttonTitle: "Update AI Chat Center on this computer, then reload the sessions on an older version",
        running: "Updating AI Chat Center\u2026",
        updated: "AI Chat Center updated to {v}.",
        updatedNoVersion: "AI Chat Center updated.",
        upToDate: "AI Chat Center is up to date ({v}).",
        upToDateNoVersion: "AI Chat Center is up to date.",
        folder: "AI Chat Center is installed from a folder on this computer: update that folder to get a new version.",
        failed: "The update didn't work: {error}",
        thisReloaded: "This session is reloading the plugin; its version here changes after its next message.",
        thisManual: "Type /reload-plugins in this session's terminal.",
        othersReloaded: "Plugin reloaded in other background sessions: {n}.",
        othersManual: "Other sessions where /reload-plugins must be typed in the terminal: {n}.",
        alreadyRunning: "An update is already running.",
        couldNotRun: "Couldn't reach AI Chat Center to update. Try again.",
        hubSwap: "The hub restarts on the new version in a few seconds. If the app doesn't open again on its own, run /cc.",
        reloadedSessions: "Plugin reloaded in background sessions: {n}.",
        manualSessions: "Sessions where /reload-plugins must be typed in the terminal: {n}.",
        noInstall: "This AI Chat Center doesn't run from an installed plugin, so it can't update itself.",
        blocked: { detached: "The plugin folder is not on a branch. Update it in a terminal.", "no-upstream": "The plugin folder's branch does not track a remote branch. Update it in a terminal.", "in-progress": "A merge, rebase or other git operation is in progress in the plugin folder. Finish it first.", dirty: "The plugin folder has uncommitted changes. Commit or discard them, then try again.", diverged: "Your branch has commits that are not on the remote. Update it in a terminal.", "fetch-failed": "Couldn't reach the plugin's remote repository.", refused: "git refused the update (a local file is in the way, or git is busy). Nothing was changed.", "git-missing": "git was not found on this computer, so the plugin folder can't be updated from the app. Nothing was changed.", "not-a-repo": "The plugin folder is not in a git repository. Update it in a terminal.", timeout: "git took too long to answer in the plugin folder. Nothing was changed. Try again later.", "no-version": "The plugin version in the plugin folder can't be read. Nothing was changed. Update it in a terminal.", "git-failed": "A git command failed in the plugin folder. Nothing was changed. Update it in a terminal.", "merge-timeout": "The update took too long and was stopped. Run git status in the plugin folder to see where it stands." },
        dismiss: "Close"
      },
      claudeVersion: "Claude Code version",
      claudeVersionValue: "Claude Code {v}",
      switchModel: "Switch model",
      switchEffort: "Switch effort",
      switchSavesDefault: "also becomes the default for new sessions",
      switchWhenIdle: "will be applied when the session finishes",
      loading: "Loading messages\u2026",
      loadFailed: "Couldn't load this conversation.",
      loadRetry: "Try again",
      waitingBanner: "Claude is waiting for you to approve an action in the terminal",
      waitingInputBanner: "Claude is waiting for your answer in the terminal",
      waitingBannerHint: "Approving from the app comes in a later version.",
      deliveryStalled: "Messages are waiting, but delivery to this session is paused: send any prompt in the terminal to resume delivery.",
      transcriptMissing: {
        title: "This session does not save its history",
        body: "Claude Code is not writing this session's transcript, so the app cannot show your messages or the replies (messages sent from here still reach the terminal). This happens when claude is started in a terminal opened by another Claude Code session, which passes its CLAUDE_CODE_* variables on. Open a new terminal, start claude there and type /cc."
      },
      transcriptUnrecognized: {
        title: "This conversation can't be shown",
        body: "Claude Code saved this conversation in a format this version of AI Chat Center doesn't recognise, probably after a Claude Code update. Messages sent from here still reach the session. Update the plugin to see the conversation; if the newest version still shows this, report it."
      },
      undeliveredUnsigned: "A message from an older version of AI Chat Center was not delivered. Send it again from here.",
      messages: "Messages",
      image: "[image]",
      images: "[{n} images]",
      compacted: "Conversation compacted \xB7 {time}",
      commandRunning: "{cmd} is running\u2026",
      commandDone: "{cmd} finished \xB7 {time}",
      commandUnknown: "The command {cmd} does not exist.",
      commandUnknownSuggestion: "The command {cmd} does not exist. Did you mean {suggestion}?",
      attachments: "Attached files",
      resume: { title: "Session ended", body: "Resume it in the background: it comes back connected to the app, with no terminal.", homeBody: "Claude Code refused to resume this session in the background: it trusts your home folder one terminal session at a time. To continue it, open a terminal in your home folder and run:", homeCommand: "Run in a terminal opened in your home folder", button: "Resume in the background", resuming: "Resuming\u2026", failed: "Could not resume: {error}", running: "This session is still open in a terminal. Type /cc there to reconnect.", error: "Could not resume the session.", folderMissing: "This session's folder no longer exists ({folder}), and neither does its project's main folder: there is nowhere to resume it.", folderGone: "This session's folder and its project's main folder no longer exist: there is nowhere to resume it.", copyRunning: "An earlier Resume started a copy of this conversation, and it still runs in Claude Code. Connect that copy (Overview, not connected sessions) instead of resuming again." },
      continued: { title: "Continued in another conversation", body: "Another Claude Code process still held this conversation, so Resume started a copy of it. It goes on in \u201C{name}\u201D.", open: "Open", from: "Continues \u201C{name}\u201D, where the earlier messages are.", openFrom: "Open the earlier conversation" },
      attach: "Open in a terminal",
      attachCopy: "Copy {cmd}",
      attachCopied: "Copied",
      terminalAsked: "Claude asked for something in the terminal",
      waitingBgHint: "This session runs in the background: answer in a terminal with {cmd}.",
      terminal: {
        opened: "Terminal opened. Closing it does not end the session.",
        noTerminal: "No terminal program found. Run in a terminal: {cmd}",
        failed: "Could not open a terminal. Run in a terminal: {cmd}",
        notBackground: "This session no longer runs in the background.",
        folderMissing: "The folder of this session no longer exists, so no terminal was opened."
      }
    },
    composer: {
      placeholder: "Message {name}\u2026",
      answerPlaceholder: "Answer the question above",
      disconnectedPlaceholder: "Session disconnected",
      hintShort: "Enter sends \xB7 Shift+Enter new line \xB7 Ctrl+Enter joins the turn",
      hint: "Enter sends \xB7 Shift+Enter adds a line \xB7 while Claude is busy, messages are queued \xB7 Ctrl+Enter (\u2318+Enter on Mac) sends now, into the running turn",
      disconnectedHint: "This session is disconnected. Type /cc in its terminal to reconnect.",
      continuedHint: "This conversation goes on in \u201C{name}\u201D: write there.",
      suggestionHint: "Tab, \u2192 or a tap uses Claude Code's suggestion \xB7 Esc hides it",
      suggestionTake: "Use this suggestion",
      suggestionLabel: "Claude Code suggests: {text}. Press Tab to use it.",
      send: "Send",
      sendDisconnected: "This session is disconnected",
      sendOlderVersion: "This session runs an older version of AI Chat Center. Restart it (exit and `claude --resume`) to send messages from the app.",
      sendNewerVersion: "This session runs a newer version of AI Chat Center than this app. Type /cc in that session to update the app, then send again.",
      sendFailed: "Could not send the message.",
      retry: "Retry",
      attach: "Attach files",
      attachments: "Files to send",
      removeAttachment: "Remove {name}",
      attachTooLarge: "{name} is larger than 20 MB and was not attached.",
      attachTooMany: "At most {max} files per message.",
      attachFailed: "Could not upload the attachments. Try again.",
      uploading: "Uploading attachments\u2026",
      dropHere: "Drop files to attach them",
      commandSent: "Command {cmd} sent.",
      commandScreenSent: "{cmd} sent. Its result is on the session screen.",
      commandBusy: "The session is busy. Send the command when it is done.",
      commandWindows: "Commands from the app do not work on Windows yet.",
      commandTerminalOpen: "This session is open in terminal mode: type the command there.",
      voice: {
        start: "Dictate a message",
        stop: "Stop dictating",
        listening: "Listening\u2026",
        listeningHint: "Enter or Send sends it now \xB7 the microphone stops so you can edit",
        speakNow: "Speak now\u2026",
        error: {
          denied: "The microphone is blocked. Allow it for this app in the browser's site settings and try again.",
          noSpeech: "Didn't hear anything. Tap the microphone and speak again.",
          noMic: "No microphone was found.",
          network: "Dictation couldn't reach the speech recognition service. Check the internet connection.",
          failed: "Dictation stopped with an error. Try again."
        }
      },
      tooLong: "This message is too long to send: {n} of {max} characters.",
      commandFailed: "Could not send the command.",
      slashInteractive: "Claude Code commands only run from the app in background sessions. In this session, {cmd} would arrive as text.",
      commandScreen: "{cmd} only shows its result on the session's screen, so the app would show nothing. Use it in a terminal: {attach}",
      commandTerminal: "{cmd} opens a menu or needs the terminal, so it does not run from the app. Use it in a terminal: {attach}",
      sendAsText: "Send as text",
      cancel: "Cancel"
    },
    call: {
      start: "Voice call: talk to Claude, replies read aloud",
      badge: "In call \xB7 {time}",
      listening: "Listening\u2026",
      listeningHint: "speak; a pause sends it",
      answerHint: "say the option's number or name",
      muted: "Microphone muted",
      mutedHint: "tap the microphone to speak",
      sending: "Sending\u2026",
      working: "Claude is working\u2026",
      workingHint: "the reply will be read aloud",
      speaking: "Claude speaking\u2026",
      speakingHint: "tap Interrupt to speak now",
      mute: "Mute the microphone",
      unmute: "Turn the microphone on",
      interrupt: "Interrupt",
      interruptTitle: "Stop reading and listen now",
      end: "End",
      endTitle: "End the call (Esc)",
      hint: "A pause sends what you said \xB7 replies are read aloud \xB7 Esc or End leaves the call",
      say: {
        hello: "Go ahead.",
        silence: "I didn't hear anything. Go ahead.",
        noText: "Claude is done, with no text to read. Go ahead."
      },
      read: {
        code: "There is a code block, see the screen",
        table: "There is a table, see the screen",
        image: "an image",
        link: "a link",
        more: "The rest is on screen"
      },
      question: {
        options: "{n} options.",
        option: "Option {n}: {label}",
        howTo: "Say the number or the name of the option.",
        howToMulti: "Say the numbers or the names of the options you want.",
        noMatch: "I didn't catch the option. Say its number or its name.",
        answered: "Answered: {answer}."
      },
      ended: {
        disconnected: "The session disconnected. Call ended.",
        screen: "Claude needs something on the screen. Call ended.",
        silence: "I didn't hear anything, so the call ended.",
        sendFailed: "The message could not be sent and is back in the box. Call ended.",
        questionScreen: "Answer the question on the screen. Call ended.",
        mic: {
          denied: "The microphone is blocked. Allow it for this app in the browser's site settings. Call ended.",
          noSpeech: "I didn't hear anything, so the call ended.",
          noMic: "No microphone was found. Call ended.",
          network: "Speech recognition could not be reached. Check the internet connection. Call ended.",
          failed: "Speech recognition stopped with an error. Call ended."
        }
      }
    },
    coldCache: {
      resumeTitle: "Cold cache \xB7 resuming reloads ~{tokens} tokens of context",
      resumeBody: "This conversation has been idle longer than its prompt cache lasts, so the first request processes the whole context again. That counts toward your usage limits.",
      usage: "5-hour usage now: {pct}%",
      resumeAnyway: "Resume anyway",
      cancel: "Cancel",
      reply: "Cold cache \xB7 the next message reloads ~{tokens} tokens",
      replyTitle: "The conversation has been idle longer than its prompt cache lasts: the next request processes the whole context again, which counts toward your usage limits.",
      resumeLine: "Cold cache \xB7 resuming reloads ~{tokens} tokens",
      resumeLineTitle: "This conversation has been idle longer than its prompt cache lasts: the first request after resuming processes the whole context again, which counts toward your usage limits. To have the app ask first, turn on Settings \u2192 Sessions \u2192 Ask before resuming with a cold cache.",
      askSetting: "Ask before resuming with a cold cache",
      askSettingHint: "A long conversation that sat idle reloads its whole context when resumed. Off: Resume goes straight on and the cost shows next to it."
    },
    pluginOptions: { window: "Open the app in its own window", windowHelp: "On every /cc. A change counts from the next /cc.", updates: "Look for a new version", updatesHelp: "Once a day. A change counts from the next check, within the hour.", updatesLocked: "Off: AI_CHAT_CENTER_NO_UPDATE_CHECK is set where the app's server runs. Remove it to change this here.", answers: "Answer questions from the app", answersHelp: "The app can answer Claude's multiple-choice questions, confirmations included.", terminal: "Terminal mode", terminalHelp: "The app can show a background session's real terminal and send it every key, approvals included.", terminalWindows: "Not available on Windows yet.", usage: "5-hour usage", usageHelp: "Shows your 5-hour usage in the app, through Claude Code's status line.", usageUnknown: "The app can't tell whether the status line goes through AI Chat Center. The command below sets it up again.", commandTitle: "Type it in a Claude Code session", terminalOnly: "Answers, terminal mode and 5-hour usage give the app more power or change Claude Code's status line, so only a command typed in a Claude Code session changes them.", state: { on: "On", off: "Off", unknown: "Unknown" }, loadFailed: "Couldn't read the plugin options.", saveFailed: "Couldn't save. Try again." },
    usage: {
      label: "5-hour usage",
      fiveHour: "5-hour window",
      sevenDay: "7-day window",
      summary: "{pct}% \xB7 resets in {left}",
      resetsIn: "resets in {left}",
      used: "{pct}% used",
      resetsAt: "Resets at {time} (in {left})",
      resetsOn: "Resets {time}",
      restarted: "Window restarted",
      detached: "Not updating",
      detachedHelp: "The status line no longer goes through AI Chat Center, so these numbers stopped updating. Type /ai-chat-center:cc usage on in a session to fix it.",
      updated: "Updated at {time} (from a session's status line)",
      hours: "{h}h{m}",
      minutes: "{m} min",
      elapsedHours: "{h} h {m} min",
      elapsedWholeHours: "{h} h",
      paceNow: "Now: {elapsed} of 5 h",
      paceDay: "Now: day {day} of 7",
      abovePace: "above pace"
    },
    notifications: {
      enable: "System notifications",
      status: {
        granted: "Allowed: you are told when a session finishes, needs a permission or asks something while the app is in the background",
        denied: "Blocked by the browser: allow notifications for this site in the browser settings",
        default: "The browser asks for permission when you turn them on",
        unsupported: "Not available in this browser"
      },
      turnEnded: "Finished its turn",
      permission: "Needs your permission",
      question: "Asked a question"
    },
    state: {
      busy: "Status: working",
      idle: "Status: idle",
      waiting: "Status: waiting for you in the terminal",
      disconnected: "Status: disconnected"
    },
    context: {
      label: "Context",
      summary: "{pct}% used",
      warn: "near the limit",
      danger: "almost full",
      tokens: "{used} / {size} tokens",
      model: "Model: {model}",
      left: "{pct}% left until it compacts ({tokens} tokens)",
      autoCompact: "Claude Code compacts automatically before the limit; the exact point is not reported.",
      compactAt: "Claude Code compacts near {tokens} tokens (its auto-compact window); the percentage counts up to there, as in its status line.",
      estimated: "Window size and compaction point estimated from the model. With /ai-chat-center:cc usage on, Claude Code reports them.",
      lastCompact: "Last compaction: {time}",
      noCompact: "No compaction yet"
    },
    quickReplies: {
      label: "Quick replies",
      short: "Replies",
      use: "Use: {text}",
      remove: "Remove: {text}",
      edit: "Edit",
      done: "Done",
      add: "Add",
      new: "New quick reply",
      empty: "No quick replies. Use Edit to add one.",
      hint: "Fills the message field; press Enter to send.",
      suggestions: "Suggestions",
      suggestionsHint: "Messages you send often",
      useSuggestion: "Use suggestion: {text}",
      addSuggestion: "Add to quick replies: {text}",
      dismiss: "Dismiss: {text}",
      defaults: {
        d1: "Go ahead",
        d2: "Commit it",
        d3: "Summarize what's left"
      }
    }
  }
};

// src/core/locales/pt-BR.json
var pt_BR_default = {
  hook: {
    ready: "AI Chat Center pronto: {url}",
    hubFailed: "AI Chat Center: o hub n\xE3o iniciou. Veja {log}",
    nodeTooOld: "O AI Chat Center precisa do Node.js 18 ou mais novo, e o Claude Code roda o Node.js {version}. Instale uma vers\xE3o atual em nodejs.org (ou pelo seu gerenciador de vers\xF5es), confira se `node --version` mostra essa vers\xE3o num terminal novo, depois feche todos os terminais e editores (no Windows, todas as janelas do VS Code) e abra o Claude Code de novo, para ele ver o Node.js novo.",
    unknownArg: "AI Chat Center: argumento desconhecido. Use /cc, /ai-chat-center:cc off, /ai-chat-center:cc answers on, /ai-chat-center:cc answers off, /ai-chat-center:cc window on, /ai-chat-center:cc window off, /ai-chat-center:cc usage on, /ai-chat-center:cc usage off, /ai-chat-center:cc terminal on, /ai-chat-center:cc terminal off, /ai-chat-center:cc updates on ou /ai-chat-center:cc updates off.",
    answersOn: "AI Chat Center: agora voc\xEA pode responder pelo app as perguntas de m\xFAltipla escolha, inclusive confirma\xE7\xF5es. Para desligar: /ai-chat-center:cc answers off",
    answersOff: "AI Chat Center: perguntas de m\xFAltipla escolha voltam a ser respondidas s\xF3 no terminal.",
    terminalOn: "AI Chat Center: modo terminal ligado. As sess\xF5es em segundo plano j\xE1 podem ser abertas como terminal de verdade no app, inclusive para aprovar a\xE7\xF5es. Para desligar: /ai-chat-center:cc terminal off",
    terminalOff: "AI Chat Center: modo terminal desligado; o app mostra s\xF3 o modo chat.",
    updatesOn: "AI Chat Center: o app vai avisar quando houver vers\xE3o nova (o hub procura uma vez por dia). Para desligar: /ai-chat-center:cc updates off",
    updatesOff: "AI Chat Center: o hub n\xE3o procura mais vers\xE3o nova. O bot\xE3o Atualizar continua funcionando quando uma sess\xE3o roda uma vers\xE3o mais antiga. Para ligar de novo: /ai-chat-center:cc updates on",
    windowOn: "AI Chat Center: o app vai abrir em janela pr\xF3pria ao conectar. Para desligar: /ai-chat-center:cc window off",
    windowOff: "AI Chat Center: o app n\xE3o abre mais em janela pr\xF3pria.",
    windowNoBrowser: "Nenhum Chrome, Chromium ou Edge encontrado: o link continua sendo mostrado.",
    windowDefaultBrowser: "Nenhum Chrome, Chromium ou Edge encontrado: o app vai abrir numa aba do navegador padr\xE3o.",
    tabMacTip: "O app abriu numa aba do navegador. No Safari (macOS Sonoma ou mais novo), Arquivo > Adicionar ao Dock deixa o app em janela pr\xF3pria.",
    noDisplay: "Sem tela gr\xE1fica aqui (DISPLAY e WAYLAND_DISPLAY n\xE3o est\xE3o definidos, como numa conex\xE3o SSH), ent\xE3o a janela do app n\xE3o foi aberta. O link s\xF3 funciona num navegador desta m\xE1quina, ou por um t\xFAnel SSH at\xE9 a porta dela.",
    windowLauncher: "O atalho \u201CAI Chat Center\u201D foi adicionado aos seus aplicativos (menu de aplicativos no Linux, menu Iniciar no Windows, Aplicativos da sua pasta pessoal no macOS): ele abre o app (e inicia o hub, se preciso).",
    launcherComment: "Acompanhe e responda suas sess\xF5es do Claude Code",
    usageOn: "AI Chat Center: o app agora mostra o uso do per\xEDodo de 5 horas. Sua status line continua igual (ela passa por um pequeno wrapper do AI Chat Center). Para desfazer: /ai-chat-center:cc usage off",
    usageOff: "AI Chat Center: sua status line voltou a ser a de antes; o app n\xE3o recebe mais o uso do per\xEDodo de 5 horas.",
    usageOffChanged: "AI Chat Center: sua status line foi alterada depois do usage on, ent\xE3o ficou como est\xE1; o app n\xE3o recebe mais o uso do per\xEDodo de 5 horas.",
    usageFailed: "AI Chat Center: n\xE3o foi poss\xEDvel alterar a status line no settings.json. Veja {log}",
    statuslineUnsigned: "AI Chat Center: a sua status line vem de uma vers\xE3o anterior e n\xE3o tem assinatura, ent\xE3o n\xE3o aparece por enquanto. Digite /ai-chat-center:cc usage on para traz\xEA-la de volta (ele mostra o comando que ela roda).",
    usageResigned: "AI Chat Center: o app mostra o uso de 5 horas, e a sua status line voltou. Ela roda este comando: {cmd}. Se voc\xEA n\xE3o reconhece, digite /ai-chat-center:cc usage off.",
    autoUpdateOff: "AI Chat Center: a atualiza\xE7\xE3o autom\xE1tica est\xE1 desligada. Para receber as vers\xF5es novas sem roteiro: /plugin \u2192 Marketplaces \u2192 ai-chat-center \u2192 ligue a atualiza\xE7\xE3o autom\xE1tica (auto-update).",
    statuslineNone: "(nenhuma)"
  },
  ui: {
    terminal: { mode: "Modo da conversa", modeChat: "Modo chat", modeTerminal: "Modo terminal", labelChat: "Chat", labelTerminal: "Terminal", hint: "As teclas v\xE3o direto para o Claude Code. Esc interrompe \xB7 Tab aceita a sugest\xE3o \xB7 a roda do mouse rola.", masked: "S\xF3 o token do app e as chaves aparecem mascarados (\u2022\u2022\u2022\u2022).", agentView: "A vis\xE3o de agentes n\xE3o est\xE1 dispon\xEDvel no app. Voltamos para esta sess\xE3o.", tooFast: "As teclas est\xE3o indo r\xE1pido demais: elas s\xE3o reenviadas em instantes.", tooBig: "O texto colado passa de 64 KB, ent\xE3o n\xE3o foi enviado.", closed: { exited: "A sess\xE3o parou ou saiu do terminal (Ctrl+Z).", detached: "O terminal foi fechado.", error: "A conex\xE3o com o terminal falhou.", "hub-stopped": "O servidor do app parou.", disabled: "O modo terminal foi desligado (/cc terminal off).", "reopen-limit": "A vis\xE3o de agentes voltou v\xE1rias vezes seguidas, ent\xE3o o terminal foi fechado. Use Reconectar para tentar de novo.", "command-typing": "Um comando do app est\xE1 sendo digitado nesta sess\xE3o. Reconecte em instantes." }, reconnect: "Reconectar", backToChat: "Voltar ao chat", opening: "Abrindo o terminal\u2026", tooMany: "J\xE1 h\xE1 dois terminais abertos: feche um antes.", needsBackground: "O modo terminal s\xF3 funciona com sess\xF5es em segundo plano.", windowSession: "Esta sess\xE3o roda numa janela de terminal, e o modo terminal s\xF3 funciona com sess\xF5es em segundo plano. Feche essa janela (ou digite /exit nela); depois o Retomar daqui reabre a conversa em segundo plano, j\xE1 no modo terminal.", queued: "Mensagens do app na fila: {n}. Elas s\xE3o entregues no fim do turno, mesmo no modo terminal.", openAnyway: "Abrir terminal", stayChat: "Ficar no chat", openFromBanner: "Abrir no modo terminal", inList: "no modo terminal" },
    files: { title: "Arquivos", tree: "Arquivos da pasta da sess\xE3o", empty: "Pasta vazia", truncated: "Mostrando os primeiros {count} itens desta pasta.", notAllowed: "Esta pasta n\xE3o pode ser mostrada aqui.", notFound: "Pasta n\xE3o encontrada.", folderGone: "A sess\xE3o estava em {folder}, que n\xE3o existe mais.", sessionGone: "Esta sess\xE3o n\xE3o existe mais.", cannotOpen: "Este tipo de arquivo n\xE3o pode ser mostrado aqui." },
    unsupportedBrowser: "O AI Chat Center precisa de um navegador mais novo: Safari 16.4 ou mais recente, ou um Chrome, Edge ou Firefox atual.",
    role: { skillTip: "Skill carregada nesta conversa: {name}", agentTip: "Iniciada com o agente {name}", origin: { user: "sua", project: "do projeto", plugin: "de um plugin", builtin: "do Claude Code" }, count: "{n} skills", countOne: "1 skill", more: "mais {n} skills", moreOne: "mais 1 skill", list: "Skills desta conversa", first: "primeira vez: {time}", byYou: "voc\xEA: {n}\xD7", byClaude: "Claude: {n}\xD7" },
    side: { title: "Perguntas paralelas", cardTitle: "Pergunta paralela", open: "Perguntas paralelas ({n})", thinking: "Pensando\u2026", copy: "Copiar", copied: "Copiado", copyFailed: "N\xE3o deu para copiar", take: "Levar para a conversa", takeText: "Pergunta paralela: {question}\n\nResposta:\n\n{answer}", all: "Ver todas", close: "Fechar a pergunta paralela", delete: "Apagar", deleteAll: "Apagar todas", deleteAllTitle: "Apagar todas as perguntas paralelas?", deleteAllBody: "Elas saem do app e da pasta dele neste computador. O que o pr\xF3prio Claude Code registrou continua l\xE1.", deleteFailed: "N\xE3o foi poss\xEDvel apagar. Tente de novo.", gone: "Esta pergunta paralela foi apagada.", kept: "Ficam as 50 mais novas.", emptyWhat: "Uma pergunta paralela pergunta algo ao Claude sobre esta sess\xE3o sem entrar na conversa, mesmo com ele trabalhando.", emptyHow: "Para fazer uma, digite /btw e a pergunta no campo de mensagem.", failed: { timeout: "N\xE3o respondida: demorou demais.", interrupted: "N\xE3o respondida: foi interrompida.", "no-answer": "N\xE3o respondida: o Claude Code n\xE3o deu resposta.", "no-panel": "N\xE3o respondida: o Claude Code n\xE3o abriu a pergunta paralela. A vers\xE3o dele pode ser antiga demais para o /btw.", "not-received": "O Claude Code respondeu, mas a resposta n\xE3o chegou ao app. Rode /reload-plugins nesta sess\xE3o e pergunte de novo." }, refused: { windows: "As perguntas paralelas ainda n\xE3o funcionam no Windows.", "not-background": "As perguntas paralelas s\xF3 funcionam em sess\xF5es em segundo plano. Nesta, digite /btw no terminal dela.", "terminal-open": "Esta sess\xE3o est\xE1 aberta no terminal do app: volte ao chat e pergunte de novo.", waiting: "O Claude est\xE1 esperando sua resposta (uma permiss\xE3o ou uma pergunta): responda e pergunte de novo.", "side-running": "Outra pergunta paralela ainda est\xE1 sendo respondida.", busy: "O app est\xE1 digitando um comando nesta sess\xE3o: tente de novo daqui a pouco.", "input-not-empty": "H\xE1 texto n\xE3o enviado no campo da pr\xF3pria sess\xE3o (vis\xEDvel com claude attach): envie ou apague l\xE1 primeiro.", "not-at-prompt": "A sess\xE3o n\xE3o est\xE1 no prompt dela (h\xE1 um menu ou uma janela aberta l\xE1).", "panel-open": "J\xE1 h\xE1 uma pergunta paralela aberta no terminal da sess\xE3o: feche-a l\xE1 primeiro.", "not-typed": "N\xE3o foi poss\xEDvel digitar a pergunta na sess\xE3o. Tente de novo.", "too-long": "Uma pergunta paralela pode ter at\xE9 1.000 caracteres.", "invalid-question": "Digite uma pergunta depois de /btw.", "session-disconnected": "Esta sess\xE3o terminou.", files: "Uma pergunta paralela n\xE3o leva anexos: retire-os primeiro.", failed: "N\xE3o foi poss\xEDvel fazer a pergunta paralela. Tente de novo." } },
    panel: {
      label: "Painel lateral",
      close: "Fechar painel",
      loading: "Carregando\u2026",
      notFound: "Arquivo n\xE3o encontrado.",
      tooLarge: "Este arquivo \xE9 grande demais para mostrar.",
      notAllowed: "Este arquivo n\xE3o pode ser mostrado aqui.",
      loadFailed: "N\xE3o foi poss\xEDvel carregar.",
      screenAfterCommand: "Resultado de {cmd}: a tela se atualiza em instantes.",
      image: "imagem",
      imageBlocked: "Imagens dentro de arquivos n\xE3o s\xE3o carregadas",
      openFile: "Abrir {name}",
      codeOf: "C\xF3digo de {name}",
      pdfHint: "Se o PDF n\xE3o aparecer aqui, abra numa nova aba ou baixe o arquivo.",
      pdfHintTouch: "No celular o PDF costuma n\xE3o aparecer aqui: abra numa nova aba ou baixe o arquivo.",
      pdfOpenTab: "Abrir numa nova aba",
      pdfDownload: "Baixar",
      diffTitle: "Altera\xE7\xF5es \xB7 {name}",
      subagents: "Subagentes",
      showSubagents: "Ver subagentes",
      noSubagents: "Nenhum subagente nesta conversa.",
      noneRunning: "Nenhum subagente rodando agora.",
      history: "Hist\xF3rico ({n})",
      noMessages: "Nada ainda.",
      background: "segundo plano",
      workingFor: "Trabalhando h\xE1 {d}",
      ran: "Rodou {d}",
      noNewsFor: "Sem novidade h\xE1 {d}",
      lastTool: "\xDAltima: {tool}",
      status: {
        running: "Trabalhando",
        finished: "Terminado",
        stale: "Sem novidade",
        waiting: "Aguardando tarefa"
      },
      duration: {
        lessThanMinute: "menos de um minuto",
        minutes: "{n} min",
        hours: "{h} h {m} min"
      },
      agentsWorking: "{n} subagentes trabalhando",
      agentsWorkingOne: "1 subagente trabalhando",
      screen: "Tela da sess\xE3o",
      refresh: "Atualizar",
      updatedAt: "Atualizada {time}",
      screenNotBackground: "S\xF3 d\xE1 para ver a tela de uma sess\xE3o em segundo plano.",
      screenWindows: "Ainda n\xE3o dispon\xEDvel no Windows.",
      screenFailed: "N\xE3o foi poss\xEDvel ler a tela da sess\xE3o."
    },
    rename: {
      label: "Renomear sess\xE3o",
      failed: "N\xE3o foi poss\xEDvel renomear"
    },
    pinned: "Fixada",
    settingsPage: { close: "Fechar as configura\xE7\xF5es", back: "Voltar para a lista", appearance: "Apar\xEAncia", scenes: "Cenas", scenesHint: "A pr\xE9via dos est\xE1gios fica em \u22EE \u2192 Fundo \u2192 Ajustar cenas\u2026, por cima da conversa.", conversations: "Conversas", notifications: "Avisos", sessions: "Sess\xF5es", plugin: "Plugin", about: "Sobre" },
    dialog: { close: "Fechar esta janela" },
    chatMenu: { label: "A\xE7\xF5es da conversa", rename: "Renomear", remove: "Remover do app", confirmRemove: "Remover? Confirmar", removeFailed: "N\xE3o foi poss\xEDvel remover", pin: "Fixar no topo", unpin: "Desafixar", disconnect: "Desconectar", confirmDisconnect: "Desconectar? Confirmar", pinFailed: "N\xE3o foi poss\xEDvel alterar a fixa\xE7\xE3o", disconnectFailed: "N\xE3o foi poss\xEDvel desconectar", resume: "Retomar em segundo plano", openTerminal: "Abrir no terminal", stop: "Parar sess\xE3o", confirmStop: "Parar? Confirmar", stopFailed: "N\xE3o foi poss\xEDvel parar", respawn: "Reiniciar sess\xE3o", respawnFailed: "N\xE3o foi poss\xEDvel reiniciar", rm: "Remover do Claude Code", confirmRm: "Remover do Claude Code? Confirmar", rmFailed: "N\xE3o foi poss\xEDvel remover do Claude Code" },
    split: { openBeside: "Abrir ao lado", rowMenu: "Mais op\xE7\xF5es de {name}", close: "Fechar este lado", showOther: "Mostrar a outra conversa: {name}", switchLabel: "Conversas lado a lado", divider: "Largura das duas conversas", dividerHint: "Arraste para ajustar; clique duas vezes para dividir ao meio", dropBeside: "Solte para abrir ao lado", dropHere: "Solte para abrir aqui" },
    export: { menu: "Exportar conversa", markdown: "Markdown (.md)", pdf: "PDF", failed: "N\xE3o foi poss\xEDvel exportar", folder: "Pasta", branch: "Branch", exportedAt: "Exportada em", claude: "Claude", toAgent: "Claude \u2192 {name}", attachments: "Anexos", images: "Imagens: {n}", untitled: "conversa" },
    background: {
      menu: "Fundo",
      title: "Fundo da conversa",
      colors: "Cores",
      gradients: "Gradientes",
      scenes: "Cenas",
      image: "Imagem\u2026",
      none: "Sem fundo",
      close: "Fechar",
      failed: "N\xE3o foi poss\xEDvel mudar o fundo",
      tooBig: "A imagem passa de 5 MB",
      badType: "Use uma imagem PNG, JPEG, WebP ou GIF",
      color: { rose: "Rosa", peach: "P\xEAssego", sand: "Areia", mint: "Menta", teal: "Verde-\xE1gua", sky: "C\xE9u", lavender: "Lavanda", slate: "Ard\xF3sia" },
      gradient: { sunrise: "Nascer do sol", ocean: "Oceano", meadow: "Campo", dusk: "Crep\xFAsculo", aurora: "Aurora", ember: "Brasa" },
      scene: { weather: "Clima", city: "Cidade", desk: "Mesa", aquarium: "Aqu\xE1rio", office: "Escrit\xF3rio", mine: "Mina" },
      sceneHint: { weather: "O c\xE9u fecha, chove e troveja conforme o contexto enche; p\xE1ssaros para os agentes, um bal\xE3o que se enche de cor com o seu uso de 5 horas", city: "Um vilarejo vira metr\xF3pole e depois uma invas\xE3o alien\xEDgena conforme o contexto enche; drones para os agentes, uma caixa d'\xE1gua para o seu uso de 5 horas", desk: "A mesa fica bagun\xE7ada conforme o contexto enche; uma caneca por agente, o computador segue o modelo, o cofrinho esvazia com o seu uso de 5 horas", aquarium: "A \xE1gua turva conforme o contexto enche, os peixes mostram o que o Claude est\xE1 fazendo, peixinhos para os agentes, o pote de ra\xE7\xE3o esvazia com o seu uso de 5 horas", office: "Pessoas nas mesas, uma por agente; o escrit\xF3rio fica bagun\xE7ado conforme o contexto enche e o caf\xE9 acaba com o seu uso de 5 horas", mine: "Mineiros nos t\xFAneis, um por agente; a mina fica perigosa conforme o contexto enche e a lanterna fica sem \xF3leo com o seu uso de 5 horas" },
      piggyBroken: "quebrou \xB7 volta \xE0s {time}",
      foodEmpty: "acabou \xB7 volta \xE0s {time}",
      foodLabel: "RA\xC7\xC3O",
      atLimit: "no limite \xB7 volta \xE0s {time}",
      towerEmpty: "secou \xB7 volta \xE0s {time}",
      coffeeEmpty: "acabou o caf\xE9 \xB7 volta \xE0s {time}",
      oilEmpty: "acabou o \xF3leo \xB7 volta \xE0s {time}"
    },
    title: "AI Chat Center",
    version: "AI Chat Center {v}",
    whatsNew: { updated: "Atualizado para {v}", see: "Ver novidades", dismiss: "Dispensar", title: "Novidades", link: "Novidades", empty: "Nenhuma nota para essas vers\xF5es.", loadFailed: "N\xE3o foi poss\xEDvel carregar as novidades." },
    newVersion: { available: "Vers\xE3o {v} dispon\xEDvel", menu: "{v} dispon\xEDvel", update: "Atualizar", updateTitle: "Atualizar o AI Chat Center para a {v}", dismiss: "Ocultar at\xE9 a pr\xF3xima vers\xE3o" },
    collapseList: "Recolher lista",
    expandList: "Expandir lista",
    search: "Buscar conversas e mensagens",
    searchMessages: "Mensagens",
    searchYou: "Voc\xEA",
    selectConversation: "Selecione uma conversa",
    selectConversationHint: "Escolha uma sess\xE3o \xE0 esquerda para acompanh\xE1-la aqui.",
    others: "Outras sess\xF5es abertas ({n})",
    othersHint: "Para conversar com elas aqui, digite /cc no terminal da sess\xE3o.",
    schedules: { open: "Agendamentos", openAttention: "Agendamentos, {n} pedem sua aten\xE7\xE3o", title: "Agendamentos", close: "Fechar os agendamentos", back: "Voltar \xE0 lista", backToList: "Voltar aos agendamentos", new: "+ Novo agendamento", loading: "Carregando\u2026", loadFailed: "N\xE3o foi poss\xEDvel carregar os agendamentos.", gone: "Este agendamento n\xE3o existe mais.", experimental: "Experimental", summary: { active: "{n} ativos", activeOne: "{n} ativo", paused: "{n} pausados", pausedOne: "{n} pausado", missedOne: "{n} execu\xE7\xE3o perdida", missed: "{n} execu\xE7\xF5es perdidas", next: "pr\xF3ximo: {when}", empty: "Nenhum agendamento ainda" }, note: "Rodam neste computador: o agendador do sistema ({os}) acorda o AI Chat Center alguns minutos antes do hor\xE1rio. As conversas das execu\xE7\xF5es ficam s\xF3 aqui, fora da lista de conversas.", noteNoOs: "Rodam neste computador enquanto o AI Chat Center estiver aberto: n\xE3o foi encontrado um agendador do sistema para acord\xE1-lo, ent\xE3o uma execu\xE7\xE3o com ele fechado \xE9 perdida. As conversas das execu\xE7\xF5es ficam s\xF3 aqui.", os: { systemd: "timer do systemd do usu\xE1rio", cron: "cron", launchd: "launchd", schtasks: "Agendador de Tarefas" }, wakeFailed: 'N\xE3o foi poss\xEDvel registrar "{name}" no agendador do sistema: ele s\xF3 roda com o AI Chat Center aberto.', emptyHint: "Descreva uma tarefa, escolha a pasta e o hor\xE1rio: o Claude roda neste computador e guarda cada execu\xE7\xE3o aqui.", missedBanner: { title: "{name} n\xE3o rodou {when}", titleMany: "{name} n\xE3o rodou {n} vezes (a \xFAltima {when})", body: "O computador estava desligado ou suspenso. Fica registrada como perdida de qualquer jeito.", more: "E mais {n} para decidir.", skip: "Pular", run: "Rodar agora" }, state: { active: "Ativo", runningFor: "Rodando {d}", running: "Rodando", waiting: "Esperando voc\xEA", failed: "Falhou", paused: "Pausado", invalid: "Assinatura inv\xE1lida" }, card: { last: "\xDAltima: {result}", next: "Pr\xF3xima: {when}", now: "Agora:", openChat: "abrir a conversa", before: "Antes: {result}", paused: "Pausado \xB7 n\xE3o roda at\xE9 reativar", invalid: "A assinatura n\xE3o confere: n\xE3o foi feito por este app, ou foi alterado fora dele. Nunca roda. Apague e crie de novo." }, freq: { daily: "Todo dia {time}", workdays: "Dias \xFAteis {time}", weekdays: "{days} {time}", monthly: "Dia {day} de cada m\xEAs {time}" }, defaultModel: "Modelo padr\xE3o", effort: { low: "baixo", medium: "m\xE9dio", high: "alto", xhigh: "muito alto", max: "m\xE1ximo" }, mode: { auto: "Autom\xE1tico", manual: "Pergunta tudo", autoHint: "O Claude Code aprova sozinho o que for seguro. No que for arriscado, a execu\xE7\xE3o para e avisa voc\xEA.", manualHint: "Para na primeira a\xE7\xE3o que precisar de permiss\xE3o e espera voc\xEA responder pelo app." }, today: "hoje {time}", yesterday: "ontem {time}", tomorrow: "amanh\xE3 {time}", onDate: "{date} {time}", run: { status: { starting: "Iniciando", running: "Rodando", waiting: "Esperando voc\xEA", done: "Conclu\xEDda", failed: "Falhou", "timed-out": "Parada no tempo m\xE1ximo", stopped: "A sess\xE3o foi encerrada", skipped: "Pulada", missed: "perdida" }, error: { "home-folder": "A pasta pessoal n\xE3o aceita sess\xE3o em segundo plano: escolha uma subpasta", "folder-missing": "A pasta n\xE3o existe mais", untrusted: "O Claude Code ainda n\xE3o confia na pasta: rode claude nela uma vez", "claude-missing": "O claude n\xE3o foi encontrado", "start-failed": "A sess\xE3o n\xE3o iniciou", "not-connected": "A sess\xE3o n\xE3o se conectou ao app", "send-failed": "N\xE3o foi poss\xEDvel entregar a tarefa", interrupted: "O AI Chat Center parou enquanto iniciava", "already-running": "A execu\xE7\xE3o anterior ainda rodava", "invalid-signature": "Assinatura inv\xE1lida" }, missed: { pending: "Computador desligado; esperando sua resposta", skipped: "Computador desligado; voc\xEA escolheu pular", ran: "Computador desligado; rodou depois", covered: "Coberta pela execu\xE7\xE3o manual das {time}", coveredNoTime: "Coberta por uma execu\xE7\xE3o manual" }, times: "{n} vezes", waitedFor: "{when} \xB7 esperou voc\xEA {d}", open: "Abrir conversa", noChat: "sem conversa", manual: "rodar agora", late: "atrasada" }, detail: { pause: "Pausar", resume: "Reativar", edit: "Editar", runNow: "Rodar agora", runNowCovers: "Isso tamb\xE9m resolve a execu\xE7\xE3o das {time} que n\xE3o rodou.", more: "Mais op\xE7\xF5es: duplicar, apagar", duplicate: "Duplicar", delete: "Apagar", copyName: "{name} (c\xF3pia)", whatItDoes: "O que faz", folder: "Pasta", when: "Quando", missed: "Se perder o hor\xE1rio", missedAsk: "Pergunta se quer rodar quando o computador voltar; fica registrada", missedRun: "Roda uma vez quando o computador voltar", modelEffort: "Modelo e esfor\xE7o", permissions: "Permiss\xF5es", maxTime: "Tempo m\xE1ximo", maxTimeValue: "{n} min, depois para a sess\xE3o", wake: "Acordar o app", wakeOk: "Agendador do sistema ({os}) \xB7 ok", wakeFailed: "Agendador do sistema ({os}) \xB7 n\xE3o foi poss\xEDvel registrar", wakePaused: "Agendador do sistema ({os}) \xB7 sem registro enquanto pausado", wakeNone: "Nenhum: s\xF3 roda com o AI Chat Center aberto", onFinish: "Ao terminar", notifyOn: "Notifica\xE7\xE3o do sistema \xB7 guarda as \xFAltimas {n} execu\xE7\xF5es", notifyOff: "Guarda as \xFAltimas {n} execu\xE7\xF5es", runs: "Execu\xE7\xF5es", runsKept: "{n} de {max} guardadas", noRuns: "Nenhuma execu\xE7\xE3o ainda.", stateLine: "Ativo \xB7 pr\xF3xima execu\xE7\xE3o {when}" }, form: { titleNew: "Novo agendamento", titleEdit: "Editar agendamento", withClaude: "Configurar com o Claude em vez disso", name: "Nome", namePlaceholder: "ex.: Resumo di\xE1rio", prompt: "O que fazer", promptPlaceholder: "O que o Claude deve fazer em cada execu\xE7\xE3o, e como", promptHint: "Vai como a primeira mensagem da conversa. N\xE3o coloque senhas nem chaves: o texto fica guardado e aparece na conversa.", folder: "Pasta", noFolder: "Escolha uma pasta", choose: "Escolher", hide: "Esconder", checking: "Conferindo a pasta\u2026", trusted: "\u2713 Pasta confi\xE1vel para o Claude Code", notTrusted: "O Claude Code ainda n\xE3o confia nesta pasta: rode claude nela uma vez e aceite, sen\xE3o a execu\xE7\xE3o falha.", repeat: "Repetir", daily: "Todo dia", weekdays: "Dias da semana", monthly: "Uma vez por m\xEAs", days: "Dias da semana", pickDays: "Escolha pelo menos um dia.", day: "Dia", dayHint: "de 1 a 28, para existir em todo m\xEAs", time: "Hor\xE1rio", model: "Modelo", effort: "Esfor\xE7o", default: "Padr\xE3o", permissions: "Permiss\xF5es", more: "Mais op\xE7\xF5es", maxTime: "Tempo m\xE1ximo", maxTimeUnit: "min, depois para a sess\xE3o ({min} a {max})", keep: "Guardar execu\xE7\xF5es", keepHint: "(at\xE9 {max}; as mais antigas s\xE3o apagadas)", askMissed: "Perguntar antes de rodar uma execu\xE7\xE3o perdida", askMissedHint: "Quando o computador voltar; fica registrada mesmo se voc\xEA pular", notify: "Notifica\xE7\xE3o do sistema ao terminar", notifyHint: "Tamb\xE9m quando falhar ou parar esperando voc\xEA (com as notifica\xE7\xF5es do app ligadas)", cancel: "Cancelar", save: "Salvar e ativar", saveEdit: "Salvar", saving: "Salvando\u2026" }, confirm: { title: 'Ativar "{name}"?', titleEdit: 'Salvar "{name}"?', body: "{when}, o Claude vai trabalhar sozinho em", auto: ", no modo Autom\xE1tico: ele aprova sozinho o que for seguro, inclusive editar arquivos e rodar comandos nessa pasta.", manual: ", no modo Pergunta tudo: ele para na primeira a\xE7\xE3o que precisar de permiss\xE3o e espera voc\xEA.", os: "Para acordar no hor\xE1rio, o app registra um aviso no agendador do sistema ({os}). Ele s\xF3 abre o AI Chat Center alguns minutos antes; n\xE3o roda nada sozinho.", noOs: "N\xE3o foi encontrado um agendador do sistema: s\xF3 roda com o AI Chat Center aberto.", back: "Voltar", activate: "Ativar", save: "Salvar" }, missedDialog: { titleOne: "1 execu\xE7\xE3o n\xE3o rodou", title: "{n} execu\xE7\xF5es n\xE3o rodaram", body: "O computador estava desligado ou suspenso. Elas ficam registradas no hist\xF3rico, rodando ou n\xE3o.", times: "{n} vezes, a \xFAltima {when}", skip: "Pular", run: "Rodar", collapse: "Mais de uma perdida do mesmo agendamento vira uma s\xF3 pergunta.", later: "Decidir depois" }, windows: { body: "No Windows, os agendamentos usam o Agendador de Tarefas e ainda n\xE3o foram testados numa m\xE1quina de verdade. Confira a primeira execu\xE7\xE3o de cada um e conte se algo der errado.", dontShow: "N\xE3o mostrar de novo", ok: "Entendi" }, delete: { title: 'Apagar "{name}"?', body: "O registro no agendador do sistema, o hist\xF3rico e as sess\xF5es das execu\xE7\xF5es tamb\xE9m s\xE3o removidos.", cancel: "Cancelar", confirm: "Apagar" }, errors: { "home-folder": "A pasta pessoal n\xE3o aceita sess\xF5es em segundo plano (regra do Claude Code). Escolha uma subpasta, como ~/Documentos.", "folder-missing": "Essa pasta n\xE3o existe.", "folder-outside": "Escolha uma pasta dentro da sua pasta pessoal.", busy: "Uma execu\xE7\xE3o deste agendamento ainda est\xE1 rodando.", "invalid-signature": "A assinatura deste agendamento n\xE3o confere: apague e crie de novo.", "too-many": "J\xE1 existem 50 agendamentos.", invalid: "Confira os campos marcados em vermelho.", "not-missed": "Essa execu\xE7\xE3o perdida j\xE1 foi decidida.", failed: "N\xE3o deu certo. Tente de novo." }, notify: { done: "Tarefa agendada conclu\xEDda", failed: "Tarefa agendada falhou", "timed-out": "Tarefa agendada parada no tempo m\xE1ximo", waiting: "Tarefa agendada esperando voc\xEA", stopped: "A sess\xE3o da tarefa agendada foi encerrada" }, chat: { title: "Novo agendamento com o Claude", subtitle: "Conte o que quer automatizar. O Claude pergunta o que faltar e preenche o formul\xE1rio; nada \xE9 ativado sem voc\xEA conferir.", back: "Voltar ao formul\xE1rio", fillMyself: "Preencher eu mesmo", intro: 'Por exemplo: "Todo dia \xFAtil de manh\xE3, leia o changelog do Claude Code e anote no backlog o que pode quebrar o app. Commit s\xF3 do backlog, sem push."', label: "Mensagem para o Claude", placeholder: "Responder ou pedir uma mudan\xE7a\u2026", send: "Enviar", thinking: "O Claude est\xE1 pensando\u2026", draftTitle: "Rascunho do agendamento", byClaude: "preenchido pelo Claude", empty: "O Claude preenche aqui enquanto voc\xEAs conversam.", note: "O Claude s\xF3 preenche o rascunho, sem ferramentas e sem acesso aos seus arquivos. Para ativar, o app abre a confirma\xE7\xE3o de sempre.", openForm: "Abrir no formul\xE1rio", review: "Revisar e ativar", errors: { "draft-busy": "O Claude ainda est\xE1 respondendo a mensagem anterior.", "draft-failed": "O Claude n\xE3o conseguiu responder. Confira se o Claude Code est\xE1 com login feito e tente de novo.", "draft-unreadable": "N\xE3o deu para ler a resposta do Claude. Tente de novo, ou preencha o formul\xE1rio voc\xEA mesmo.", "draft-invalid": "Essa mensagem n\xE3o pode ser enviada (longa demais, ou a conversa ficou longa demais)." } } },
    overview: { open: "Painel geral", openWaiting: "Painel geral, {n} esperando voc\xEA", title: "Painel geral", close: "Fechar o painel geral", back: "Voltar para a lista", summary: { waiting: "{n} esperando voc\xEA", working: "{n} trabalhando", stopped: "{n} paradas", stoppedOne: "{n} parada", empty: "Nenhuma sess\xE3o" }, filters: "Filtrar por estado", filter: { all: "Todas", waiting: "Esperando voc\xEA", working: "Trabalhando", stopped: "Paradas" }, state: { waiting: "Esperando voc\xEA", working: "Trabalhando", workingFor: "Trabalhando {d}", agents: "Agentes trabalhando", idle: "Parada", ended: "Encerrada" }, group: "Agrupar por projeto", groupCount: "\xB7 {n}", groupStopped: "\xB7 {n} paradas", groupStoppedOne: "\xB7 {n} parada", chip: { background: "2\xBA plano", terminal: "terminal", context: "{pct}%", agents: "agentes {n}", notConnected: "n\xE3o conectada" }, stoppedHint: "Parada no Claude Code esperando sua resposta: nenhum processo roda, ent\xE3o o app n\xE3o consegue conect\xE1-la. Abra-a na tela claude agents e responda (isso a retoma); depois digite /cc nela.", resumeHint: "Parada no Claude Code esperando a sua resposta: nenhum processo roda. Retomar a reinicia na mesma conversa; depois conecte-a para responder por aqui.", parkedSummary: "Parada no Claude Code: retome-a para responder por aqui", resume: { aria: "Retomar {name}", button: "Retomar", sending: "Retomando\u2026", sent: "Retomada: o Conectar aparece aqui em alguns segundos.", failed: "N\xE3o foi poss\xEDvel retomar a sess\xE3o. Abra-a na tela do claude agents e responda l\xE1." }, notConnectedSummary: "N\xE3o conectada ao app", noMatch: "Nenhuma sess\xE3o neste estado.", reply: "Responder", replyAria: "Responder a {name}", ago: { now: "agora", minutes: "{n} min", hours: "{n} h", days: "{n} d" }, duration: { seconds: "{n} s", minutes: "{n} min", hours: "{h} h {m}" }, connectHint: "Para conversar com ela aqui, conecte: o app digita /cc na sess\xE3o (ou rode claude attach e digite /cc voc\xEA mesmo).", connectHintManual: "Para conversar com ela aqui, rode claude attach e digite /cc nela.", connect: { button: "Conectar", sending: "Conectando\u2026", sent: "/cc digitado: a sess\xE3o aparece como conversa em alguns segundos.", busy: "A sess\xE3o est\xE1 ocupada ou esperando numa janela de confirma\xE7\xE3o: tente de novo quando ela estiver parada.", already: "A sess\xE3o j\xE1 est\xE1 conectada.", terminalOpen: "Esta sess\xE3o est\xE1 aberta no modo terminal do app: digite /cc l\xE1.", underWay: "J\xE1 h\xE1 uma conex\xE3o em andamento: espere alguns segundos.", windows: "Ainda n\xE3o dispon\xEDvel no Windows.", noClaude: "N\xE3o foi poss\xEDvel listar as sess\xF5es (claude n\xE3o encontrado?).", failed: "N\xE3o foi poss\xEDvel digitar /cc na sess\xE3o.", notNow: "Conectar funciona quando a sess\xE3o est\xE1 parada." } },
    waiting: "Esperando por voc\xEA no terminal",
    disconnected: "Desconectada \u2014 digite /cc de novo",
    continuedPreview: "Continuou em outra conversa",
    noMessages: "Nenhuma mensagem ainda",
    noResults: "Nenhuma conversa encontrada",
    empty: "Nenhuma sess\xE3o conectada ainda. Digite /cc em uma sess\xE3o do terminal para conect\xE1-la.",
    you: "Voc\xEA",
    yesterday: "ontem",
    settings: "Configura\xE7\xF5es",
    commands: {
      label: "Comandos que rodam pelo app",
      arg: { question: "[pergunta]", instructions: "[instru\xE7\xF5es]", name: "<nome>", model: "<opus | sonnet | haiku | fable>", effort: "<low | medium | high | xhigh | max>" },
      desc: {
        compact: "Resume a conversa para liberar contexto",
        btw: "Pergunta paralela: n\xE3o entra na conversa",
        rename: "Renomeia a sess\xE3o",
        model: "Troca o modelo (tamb\xE9m vira o padr\xE3o das novas sess\xF5es)",
        effort: "Troca o esfor\xE7o de racioc\xEDnio (tamb\xE9m vira o padr\xE3o das novas sess\xF5es)",
        reloadPlugins: "Recarrega os plugins",
        cc: "Reconectar esta sess\xE3o ao app (as configura\xE7\xF5es dela s\xF3 mudam no terminal)",
        status: "Estado da sess\xE3o",
        cost: "Custo da sess\xE3o",
        context: "Contexto em uso",
        usage: "Uso do plano",
        help: "Ajuda",
        doctor: "Verifica a instala\xE7\xE3o",
        resume: "Escolhe uma conversa para retomar",
        clear: "Come\xE7a uma conversa nova",
        config: "Configura\xE7\xF5es",
        agents: "Agentes",
        permissions: "Permiss\xF5es",
        mcp: "Servidores MCP",
        plugin: "Plugins",
        hooks: "Hooks",
        memory: "Mem\xF3ria",
        theme: "Tema",
        login: "Entrar",
        logout: "Sair",
        exit: "Encerra a sess\xE3o"
      }
    },
    stopped: { open: "Limpar sess\xF5es paradas", title: "Sess\xF5es em segundo plano paradas", body: "Sess\xF5es em segundo plano que o Claude Code ainda lista, mas que n\xE3o est\xE3o mais rodando. Remover uma roda claude rm: a worktree dela \xE9 apagada quando \xE9 seguro, e a conversa continua dispon\xEDvel com claude --resume.", loading: "Carregando\u2026", empty: "Nenhuma sess\xE3o em segundo plano parada.", loadFailed: "N\xE3o foi poss\xEDvel listar as sess\xF5es em segundo plano.", selectAll: "Selecionar todas", remove: "Remover ({n})", confirm: "Remover {n} sess\xF5es em segundo plano? N\xE3o d\xE1 para desfazer.", confirmOne: "Remover esta sess\xE3o em segundo plano? N\xE3o d\xE1 para desfazer.", confirmYes: "Remover", confirmBack: "Voltar", removing: "Removendo\u2026", failed: "N\xE3o foi poss\xEDvel remover {name}", close: "Fechar", unnamed: "Sem nome" },
    modeMenu: { title: "Modo de permiss\xE3o", switch: "Trocar o modo de permiss\xE3o", switching: "Trocando\u2026", unknown: "Modo de permiss\xE3o", names: { default: "Manual", acceptEdits: "Aceitar edi\xE7\xF5es", plan: "Planejamento", auto: "Autom\xE1tico", bypassPermissions: "Ignorar permiss\xF5es", dontAsk: "N\xE3o perguntar" }, hints: { default: "Pergunta antes de editar arquivos ou rodar comandos.", acceptEdits: "Edita arquivos sem perguntar; pergunta antes do resto.", plan: "L\xEA e planeja; n\xE3o muda nada at\xE9 voc\xEA aprovar o plano.", auto: "O Claude Code aprova sozinho o que for seguro e para no que for arriscado.", bypassPermissions: "Roda tudo sem perguntar. S\xF3 para ambientes isolados.", dontAsk: "Roda s\xF3 o que j\xE1 foi permitido; recusa o resto." }, reason: { terminalOnly: "S\xF3 no modo terminal", unavailable: "Indispon\xEDvel nesta sess\xE3o", busy: "Dispon\xEDvel quando a sess\xE3o terminar o turno", busyTerminal: "Dispon\xEDvel quando a sess\xE3o terminar o turno, ou use Shift+Tab no terminal", window: "Esta sess\xE3o roda numa janela de terminal: troque por l\xE1 (Shift+Tab)", windows: "Ainda n\xE3o dispon\xEDvel no Windows: troque no terminal (Shift+Tab)", terminalOpen: "O terminal desta sess\xE3o est\xE1 aberto: troque no modo terminal", dontAsk: "Iniciada em N\xE3o perguntar: troque no terminal" }, confirmBypass: "Roda tudo sem perguntar. Trocar?", confirm: "Trocar", cancel: "Cancelar", error: { busy: "A sess\xE3o est\xE1 trabalhando: tente de novo quando o turno terminar.", "mode-unavailable": "Esse modo n\xE3o est\xE1 dispon\xEDvel nesta sess\xE3o.", "not-at-prompt": "A sess\xE3o est\xE1 mostrando uma pergunta ou um menu: tente de novo quando ela estiver no prompt.", "terminal-open": "O terminal desta sess\xE3o est\xE1 aberto: troque no modo terminal.", "bypass-terminal-only": "Ignorar permiss\xF5es s\xF3 \xE9 trocado no modo terminal.", "not-background": "Esta sess\xE3o roda numa janela de terminal: troque por l\xE1 (Shift+Tab).", windows: "Ainda n\xE3o dispon\xEDvel no Windows.", failed: "N\xE3o foi poss\xEDvel trocar o modo. O chip mostra o modo em que a sess\xE3o est\xE1." } },
    newSession: { open: "Nova sess\xE3o", title: "Nova sess\xE3o", body: "Inicia o Claude Code em segundo plano numa pasta do seu computador. Ela j\xE1 entra conectada ao app, sem terminal.", folder: "Pasta", noFolders: "Nenhuma pasta recente ainda: navegue at\xE9 uma abaixo.", foldersFailed: "N\xE3o foi poss\xEDvel listar as pastas.", name: "Nome (opcional)", namePlaceholder: "ex.: corre\xE7\xF5es do faturamento", nameInvalid: "S\xF3 letras, n\xFAmeros, espa\xE7os e . _ -", model: "Modelo", effort: "Esfor\xE7o", mode: "Modo inicial", modeDefault: "Padr\xE3o (configura\xE7\xE3o do Claude Code)", modeHint: "Ignorar permiss\xF5es n\xE3o aparece aqui: troque para ele no modo terminal, numa sess\xE3o iniciada com ele liberado.", chosenApply: "O modelo e o esfor\xE7o escolhidos aqui j\xE1 valem desde a primeira mensagem.", default: "Padr\xE3o", start: "Iniciar", starting: "Iniciando\u2026", cancel: "Cancelar", failed: "N\xE3o foi poss\xEDvel iniciar a sess\xE3o.", failedWith: "N\xE3o foi poss\xEDvel iniciar a sess\xE3o: {error}", recent: "Pastas recentes", browse: "Procurar pastas\u2026", browseHide: "Fechar o navegador de pastas", browser: "Navegador de pastas", current: "Pasta atual", up: "Subir uma pasta", showHidden: "Mostrar pastas ocultas", use: "Usar esta pasta", pathField: "Ou digite ou cole um caminho completo", pathPlaceholder: "/home/voce/projeto", go: "Ir", empty: "Nenhuma subpasta aqui.", truncated: "S\xF3 as primeiras {count} pastas aparecem.", loading: "Carregando\u2026", browseFailed: "N\xE3o foi poss\xEDvel abrir esta pasta.", folderInvalid: "Digite um caminho completo (come\xE7ando com / ou com a letra do disco).", folderOutside: "S\xF3 d\xE1 para usar pastas dentro da sua pasta pessoal.", folderNotFound: "Esta pasta n\xE3o existe.", folderDenied: "Sem permiss\xE3o para abrir esta pasta.", homeFolder: "O Claude Code recusou uma sess\xE3o em segundo plano nesta pasta: ele confia na pasta pessoal uma sess\xE3o de terminal por vez. Escolha uma subpasta, ou rode claude num terminal nela.", untrusted: 'O Claude Code ainda n\xE3o confia nesta pasta. Abra um terminal em {folder}, rode claude uma vez e aceite "Yes, I trust this folder"; depois tente de novo.', worktree: "Sess\xE3o isolada (worktree)", worktreeHint: "O Claude trabalha numa c\xF3pia pr\xF3pria do reposit\xF3rio, num branch novo, sem mexer na sua pasta.", worktreeNotGit: "S\xF3 para pastas num reposit\xF3rio git.", worktreeName: "Nome do worktree", worktreePlaceholder: "ex.: correcao-cobranca", worktreeInvalid: "S\xF3 letras, n\xFAmeros e . _ - (sem espa\xE7os), come\xE7ando com letra ou n\xFAmero.", notGit: "Esta pasta n\xE3o est\xE1 num reposit\xF3rio git, ent\xE3o n\xE3o pode ter um worktree.", template: "Modelo de in\xEDcio", templateNone: "Nenhum", templateSkills: "Skills", templateAgents: "Agentes", templateFolder: "{name} (desta pasta)", templateHint: "Come\xE7ar como uma das suas skills ou agentes do Claude Code.", templateSkillHint: "Digitado como /{name} assim que a sess\xE3o conectar. Se n\xE3o aparecer, digite no chat.", templateAgentHint: "A sess\xE3o roda como o agente {name}.", templateNoSkillsWindows: "No Windows, as skills ainda n\xE3o podem iniciar uma sess\xE3o; os agentes podem.", templatesFailed: "N\xE3o foi poss\xEDvel listar os modelos.", templateGone: "Este modelo n\xE3o \xE9 mais oferecido para esta pasta.", templatePlugin: "{name} (plugin {plugin})", templateFavorites: "Favoritos", templatePluginsFailed: "N\xE3o foi poss\xEDvel consultar seus plugins, ent\xE3o as skills e os agentes deles n\xE3o aparecem.", organize: "Favoritos e ocultos\u2026", organizeHidden: "Favoritos e ocultos ({count} fora da lista)\u2026", organizeHide: "Fechar favoritos e ocultos", organizer: "Modelos de in\xEDcio favoritos e ocultos", organizeHelp: "A estrela p\xF5e no topo da lista; o olho tira da lista. As setas do teclado andam entre eles.", organizeSearch: "Buscar skills e agentes", organizeNone: "Nada encontrado.", organizeFound: "Encontrados: {count}", organizeHiddenGroup: "Ocultos", markFavorite: "Favorito: {name}", markHidden: "Ocultar: {name}", fromPlugin: "plugin {plugin}", fromFolder: "desta pasta" },
    sceneSettings: { open: "Cenas", title: "Cenas", same: "Usar a mesma configura\xE7\xE3o em todas as cenas", sameHint: "Desligue para ajustar cada cena separadamente.", tabs: "Cena", drivers: "O que move a cena", driversHint: "Marque pelo menos um. Cada um mexe numa parte da cena.", driver: { context: "Contexto", agents: "Agentes trabalhando", usage: "Uso de 5 horas" }, driverHint: { context: "Quanto da janela de contexto a conversa j\xE1 usou: os est\xE1gios da cena.", agents: "Cada subagente trabalhando p\xF5e mais um trabalhador na cena.", usage: "Esvazia o recurso da cena, como o cofrinho. Precisa de /ai-chat-center:cc usage on." }, limits: "Limites dos est\xE1gios", limitsOf: "{driver} (%)", stageFrom: "Est\xE1gio {n} a partir de", bad: "Cada limite precisa ser um n\xFAmero inteiro de 1 a 100, maior que o anterior.", reset: "Voltar ao padr\xE3o", pieNote: "A pizza do contexto continua avisando em 80% e 90%; isto muda s\xF3 o fundo.", reactions: "Rea\xE7\xF5es (em todas as cenas)", reaction: { compact: "Compacta\xE7\xE3o", model: "Modelo e esfor\xE7o", waiting: "Pergunta ou permiss\xE3o esperando", cold: "Cache frio", queue: "Mensagens do app na fila", longTurn: "Turno longo" }, reactionHint: { compact: "A cena faz faxina quando o contexto \xE9 compactado.", model: "Cada cena mostra o modelo do seu jeito (o bal\xE3o, o computador, o peixe grande, o quadro, a ferramenta); com esfor\xE7o alto, o personagem principal se concentra.", waiting: "Um sino toca, o telefone toca ou algu\xE9m levanta a m\xE3o.", cold: "Sess\xE3o parada h\xE1 muito: a cena escurece e esfria (neve, geada ou janela emba\xE7ada).", queue: "Um envelope com o n\xFAmero de mensagens esperando.", longTurn: "Mais de 10 minutos trabalhando: suor e caf\xE9 (escrit\xF3rio e mina)." }, preview: "Pr\xE9via", previewStage: "Mostrar o est\xE1gio {n}", previewHint: "Mostra a cena da conversa nesse est\xE1gio por 10 segundos.", adjust: "Ajustar cenas\u2026", close: "Fechar" },
    theme: { label: "Tema", system: "Sistema", light: "Claro", dark: "Escuro", dracula: "Dracula", terminal: "Terminal", solarizedLight: "Solarized claro", nord: "Nord" },
    language: "Idioma",
    showDiffs: "Mostrar altera\xE7\xF5es dos arquivos",
    groupByProject: "Agrupar por projeto",
    group: { busy: "uma conversa est\xE1 trabalhando" },
    back: "Voltar",
    unread: "{n} n\xE3o lidas",
    loadError: "N\xE3o foi poss\xEDvel falar com o hub. Tentando de novo\u2026",
    claudeMissing: "O hub n\xE3o encontrou o comando claude, ent\xE3o o estado das sess\xF5es e as sess\xF5es em segundo plano n\xE3o funcionam. Confira se o Claude Code est\xE1 instalado; as pastas procuradas est\xE3o em ~/.ai-chat-center/logs/hub.log.",
    ended: { title: "O app foi atualizado; esta janela pode ser fechada", body: "Esta janela perdeu a conex\xE3o com o hub do AI Chat Center, que foi atualizado ou reiniciado. Digite /cc numa sess\xE3o para abrir o app de novo." },
    noToken: {
      title: "Abra o link mostrado pelo /cc",
      body: "Esta p\xE1gina precisa do link de acesso exibido pelo /cc na sess\xE3o do terminal. Abra esse link para continuar."
    },
    notice: {
      connected: "Conectada",
      disconnected: "Desconectada",
      compacted: "Conversa compactada"
    },
    question: {
      answerInTerminal: "Responder no terminal",
      answerInTerminalNotice: "Responda no terminal",
      other: "Outra resposta",
      send: "Enviar",
      alreadyAnswered: "J\xE1 respondida",
      answered: "Respondida",
      notAnswered: "N\xE3o respondida",
      banner: "O Claude est\xE1 fazendo uma pergunta \u2014 responda abaixo",
      statusAria: "Status: aguardando sua resposta",
      waiting: "aguardando sua resposta",
      enableHint: "Para responder por aqui, digite /ai-chat-center:cc answers on no terminal",
      terminalTitle: "Pergunta esperando resposta",
      terminalBody: "Responda no terminal da sess\xE3o.",
      bgBody: "Abra no terminal (bot\xE3o abaixo) ou ligue as respostas pelo app com /ai-chat-center:cc answers on.",
      bgBodyOn: "Abra no terminal (bot\xE3o abaixo) para responder."
    },
    status: {
      busy: "trabalhando\u2026",
      agents: "agentes trabalhando ({n})",
      idle: "parada",
      waiting: "aguardando voc\xEA no terminal",
      disconnected: "desconectada \u2014 digite /cc de novo",
      continued: "continuou em outra conversa"
    },
    chat: {
      respawned: "Reiniciando com a vers\xE3o atual do Claude Code. A conversa se reconecta sozinha; se n\xE3o voltar em um minuto, abra no terminal e digite /cc.",
      origin: {
        terminal: "Enviada pelo terminal",
        app: "Enviada pelo app"
      },
      originWord: {
        terminal: "terminal",
        app: "app"
      },
      fromSuggestion: {
        word: "sugest\xE3o",
        title: "Enviada a partir da sugest\xE3o do Claude Code (Tab no terminal)"
      },
      actionsOne: "{n} a\xE7\xE3o",
      actionsMany: "{n} a\xE7\xF5es",
      running: "executando\u2026",
      error: "erro",
      done: "conclu\xEDda",
      notDelivered: "n\xE3o entregue",
      queued: "na fila \u2014 entregue quando o Claude terminar",
      queue: { edit: "Editar", cancel: "Cancelar", editing: "em edi\xE7\xE3o \u2014 s\xF3 \xE9 entregue quando voc\xEA enviar de novo", editingBanner: "Editando mensagem da fila: ela s\xF3 \xE9 entregue quando voc\xEA enviar", cancelEdit: "Cancelar edi\xE7\xE3o", attachmentsKept: "Anexos mantidos: {names}", alreadyDelivered: "Esta mensagem j\xE1 foi entregue.", notEditing: "Esta mensagem n\xE3o est\xE1 mais em edi\xE7\xE3o: foi enviada ou voltou para a fila em outra janela.", failed: "N\xE3o foi poss\xEDvel alterar a mensagem da fila. Tente de novo.", dismiss: "Fechar", sendNow: "Enviar agora", sendNowTitle: "Entregar durante o turno em andamento, no pr\xF3ximo passo do Claude", now: "enviando agora \u2014 chega no pr\xF3ximo passo do Claude (ou no fim do turno, se ele n\xE3o estiver usando ferramentas)", inEdit: "Esta mensagem est\xE1 em edi\xE7\xE3o: envie de novo para entreg\xE1-la." },
      connectedAt: "Conectada ao AI Chat Center \xB7 {time}",
      disconnectedAt: "Desconectada \xB7 {time}",
      typing: "Claude est\xE1 trabalhando",
      agent: "Agente",
      agentFrom: "Agente {name}",
      toAgent: "Claude \u2192",
      notRun: "N\xE3o executado",
      code: { copy: "Copiar", copied: "Copiado", copyFailed: "N\xE3o deu para copiar", wrap: "Quebrar linhas", noWrap: "N\xE3o quebrar linhas" },
      showAll: "Ver tudo",
      recap: "Resumo",
      diffShow: "Ver altera\xE7\xF5es (+{added} -{removed})",
      diffHide: "Ocultar altera\xE7\xF5es",
      diffMore: "Ver mais ({n} linhas)",
      output: "sa\xEDda",
      outputCut: "Mostrando s\xF3 as \xFAltimas linhas da sa\xEDda.",
      diffCut: "Diff cortado por tamanho",
      diffOpenPanel: "Abrir no painel",
      showLess: "Ver menos",
      branch: "Branch",
      model: "Modelo",
      search: "Buscar nesta conversa",
      searchChatOnly: "A busca funciona no modo chat",
      searchPlaceholder: "Buscar mensagens\u2026",
      searchNone: "Nenhuma mensagem encontrada",
      searchPosition: "{i} de {n}",
      searchPositionMore: "{i} de {n}+",
      searchMoreHint: "H\xE1 mais em mensagens n\xE3o mostradas: \u2191 e \u2193 chegam a elas",
      loadEarlier: "Carregar mensagens anteriores ({n} ocultas)",
      loadLater: "Carregar mensagens seguintes ({n} ocultas)",
      goLatest: "Ir para as mais recentes",
      searchPrevious: "Anterior",
      searchNext: "Pr\xF3xima",
      controlsTerminal: "Dispon\xEDvel em sess\xF5es em segundo plano: retome a sess\xE3o pelo app",
      controlsWindows: "Trocar o modelo ou o esfor\xE7o pelo app ainda n\xE3o funciona no Windows: troque no terminal",
      pluginVersion: "Vers\xE3o do plugin nesta sess\xE3o",
      pluginVersionValue: "plugin {v}",
      versionOld: "vers\xE3o antiga: rode /reload-plugins nesta sess\xE3o, ou use Atualizar",
      versionHubOld: "o app est\xE1 desatualizado: rode /ai-chat-center:cc em qualquer sess\xE3o",
      update: {
        button: "Atualizar",
        buttonTitle: "Atualizar o AI Chat Center neste computador e recarregar as sess\xF5es em vers\xE3o antiga",
        running: "Atualizando o AI Chat Center\u2026",
        updated: "AI Chat Center atualizado para a {v}.",
        updatedNoVersion: "AI Chat Center atualizado.",
        upToDate: "O AI Chat Center est\xE1 atualizado ({v}).",
        upToDateNoVersion: "O AI Chat Center est\xE1 atualizado.",
        folder: "O AI Chat Center est\xE1 instalado de uma pasta deste computador: atualize essa pasta para ter uma vers\xE3o nova.",
        failed: "A atualiza\xE7\xE3o n\xE3o deu certo: {error}",
        thisReloaded: "Esta sess\xE3o est\xE1 recarregando o plugin; a vers\xE3o aqui muda depois da pr\xF3xima mensagem dela.",
        thisManual: "Digite /reload-plugins no terminal desta sess\xE3o.",
        othersReloaded: "Plugin recarregado em outras sess\xF5es em segundo plano: {n}.",
        othersManual: "Outras sess\xF5es em que \xE9 preciso digitar /reload-plugins no terminal: {n}.",
        alreadyRunning: "J\xE1 h\xE1 uma atualiza\xE7\xE3o em andamento.",
        couldNotRun: "N\xE3o foi poss\xEDvel falar com o AI Chat Center para atualizar. Tente de novo.",
        hubSwap: "O hub reinicia na vers\xE3o nova em alguns segundos. Se o app n\xE3o abrir de novo sozinho, rode /cc.",
        reloadedSessions: "Plugin recarregado em sess\xF5es em segundo plano: {n}.",
        manualSessions: "Sess\xF5es em que \xE9 preciso digitar /reload-plugins no terminal: {n}.",
        noInstall: "Este AI Chat Center n\xE3o roda de um plugin instalado, ent\xE3o n\xE3o pode se atualizar.",
        blocked: { detached: "A pasta do plugin n\xE3o est\xE1 num branch. Atualize-a num terminal.", "no-upstream": "O branch da pasta do plugin n\xE3o segue um branch remoto. Atualize-a num terminal.", "in-progress": "H\xE1 um merge, rebase ou outra opera\xE7\xE3o do git em andamento na pasta do plugin. Termine-a antes.", dirty: "A pasta do plugin tem altera\xE7\xF5es n\xE3o commitadas. Fa\xE7a commit delas ou descarte-as e tente de novo.", diverged: "Seu branch tem commits que n\xE3o est\xE3o no remoto. Atualize-o num terminal.", "fetch-failed": "N\xE3o foi poss\xEDvel acessar o reposit\xF3rio remoto do plugin.", refused: "O git recusou a atualiza\xE7\xE3o (um arquivo local est\xE1 no caminho, ou o git est\xE1 ocupado). Nada foi alterado.", "git-missing": "O git n\xE3o foi encontrado neste computador, ent\xE3o a pasta do plugin n\xE3o pode ser atualizada pelo app. Nada foi alterado.", "not-a-repo": "A pasta do plugin n\xE3o est\xE1 num reposit\xF3rio git. Atualize-a num terminal.", timeout: "O git demorou demais para responder na pasta do plugin. Nada foi alterado. Tente de novo mais tarde.", "no-version": "N\xE3o foi poss\xEDvel ler a vers\xE3o do plugin na pasta do plugin. Nada foi alterado. Atualize-a num terminal.", "git-failed": "Um comando do git falhou na pasta do plugin. Nada foi alterado. Atualize-a num terminal.", "merge-timeout": "A atualiza\xE7\xE3o demorou demais e foi interrompida. Rode git status na pasta do plugin para ver em que ponto ela ficou." },
        dismiss: "Fechar"
      },
      claudeVersion: "Vers\xE3o do Claude Code",
      claudeVersionValue: "Claude Code {v}",
      switchModel: "Trocar modelo",
      switchEffort: "Trocar esfor\xE7o",
      switchSavesDefault: "tamb\xE9m vira o padr\xE3o das novas sess\xF5es",
      switchWhenIdle: "ser\xE1 aplicado quando a sess\xE3o terminar",
      loading: "Carregando mensagens\u2026",
      loadFailed: "N\xE3o foi poss\xEDvel carregar esta conversa.",
      loadRetry: "Tentar de novo",
      waitingBanner: "O Claude est\xE1 esperando voc\xEA aprovar uma a\xE7\xE3o no terminal",
      waitingInputBanner: "O Claude est\xE1 esperando sua resposta no terminal",
      waitingBannerHint: "Aprovar pelo app chega em uma vers\xE3o futura.",
      deliveryStalled: "H\xE1 mensagens esperando, mas a entrega para esta sess\xE3o est\xE1 pausada: envie qualquer mensagem no terminal para retomar a entrega.",
      transcriptMissing: {
        title: "Esta sess\xE3o n\xE3o salva o hist\xF3rico",
        body: "O Claude Code n\xE3o est\xE1 gravando o transcript desta sess\xE3o, ent\xE3o o app n\xE3o consegue mostrar suas mensagens nem as respostas (as mensagens enviadas daqui ainda chegam ao terminal). Isso acontece quando o claude \xE9 iniciado num terminal aberto por outra sess\xE3o do Claude Code, que repassa as vari\xE1veis CLAUDE_CODE_*. Abra um terminal novo, inicie o claude nele e digite /cc."
      },
      transcriptUnrecognized: {
        title: "N\xE3o d\xE1 para mostrar esta conversa",
        body: "O Claude Code gravou esta conversa num formato que esta vers\xE3o do AI Chat Center n\xE3o reconhece, provavelmente depois de uma atualiza\xE7\xE3o do Claude Code. As mensagens enviadas daqui ainda chegam \xE0 sess\xE3o. Atualize o plugin para ver a conversa; se a vers\xE3o mais nova ainda mostrar isto, avise."
      },
      undeliveredUnsigned: "Uma mensagem de uma vers\xE3o anterior do AI Chat Center n\xE3o foi entregue. Envie-a de novo por aqui.",
      messages: "Mensagens",
      image: "[imagem]",
      images: "[{n} imagens]",
      compacted: "Conversa compactada \xB7 {time}",
      commandRunning: "{cmd} rodando\u2026",
      commandDone: "{cmd} terminou \xB7 {time}",
      commandUnknown: "Comando {cmd} n\xE3o existe.",
      commandUnknownSuggestion: "Comando {cmd} n\xE3o existe. Voc\xEA quis dizer {suggestion}?",
      attachments: "Arquivos anexados",
      resume: { title: "Sess\xE3o encerrada", body: "Retome-a em segundo plano: ela volta conectada ao app, sem abrir terminal.", homeBody: "O Claude Code recusou retomar esta sess\xE3o em segundo plano: ele confia na pasta pessoal uma sess\xE3o de terminal por vez. Para continuar, abra um terminal na pasta pessoal e rode:", homeCommand: "Rode num terminal aberto na pasta pessoal", button: "Retomar em segundo plano", resuming: "Retomando\u2026", failed: "N\xE3o foi poss\xEDvel retomar: {error}", running: "Esta sess\xE3o ainda est\xE1 aberta num terminal. Digite /cc nela para reconectar.", error: "N\xE3o foi poss\xEDvel retomar a sess\xE3o.", folderMissing: "A pasta desta sess\xE3o n\xE3o existe mais ({folder}), nem a pasta principal do projeto: n\xE3o h\xE1 onde retom\xE1-la.", folderGone: "A pasta desta sess\xE3o e a pasta principal do projeto n\xE3o existem mais: n\xE3o h\xE1 onde retom\xE1-la.", copyRunning: "Um Retomar anterior abriu uma c\xF3pia desta conversa, e ela ainda roda no Claude Code. Conecte essa c\xF3pia (Painel geral, sess\xF5es n\xE3o conectadas) em vez de retomar de novo." },
      continued: { title: "Continuou em outra conversa", body: "Outro processo do Claude Code ainda estava com esta conversa, ent\xE3o o Retomar abriu uma c\xF3pia dela. Ela segue em \u201C{name}\u201D.", open: "Abrir", from: "Continua \u201C{name}\u201D, onde est\xE3o as mensagens anteriores.", openFrom: "Abrir a conversa anterior" },
      attach: "Abrir no terminal",
      attachCopy: "Copiar {cmd}",
      attachCopied: "Copiado",
      terminalAsked: "O Claude pediu algo no terminal",
      waitingBgHint: "Esta sess\xE3o roda em segundo plano: responda no terminal com {cmd}.",
      terminal: {
        opened: "Terminal aberto. Fech\xE1-lo n\xE3o encerra a sess\xE3o.",
        noTerminal: "Nenhum programa de terminal encontrado. Rode num terminal: {cmd}",
        failed: "N\xE3o foi poss\xEDvel abrir o terminal. Rode num terminal: {cmd}",
        notBackground: "Esta sess\xE3o n\xE3o roda mais em segundo plano.",
        folderMissing: "A pasta desta sess\xE3o n\xE3o existe mais, ent\xE3o nenhum terminal foi aberto."
      }
    },
    composer: {
      placeholder: "Mensagem para {name}\u2026",
      answerPlaceholder: "Responda a pergunta acima",
      disconnectedPlaceholder: "Sess\xE3o desconectada",
      hintShort: "Enter envia \xB7 Shift+Enter nova linha \xB7 Ctrl+Enter entra no turno",
      hint: "Enter envia \xB7 Shift+Enter quebra a linha \xB7 enquanto o Claude trabalha, as mensagens ficam na fila \xB7 Ctrl+Enter (\u2318+Enter no Mac) envia agora, no turno em andamento",
      disconnectedHint: "Esta sess\xE3o est\xE1 desconectada. Digite /cc no terminal dela para reconectar.",
      continuedHint: "Esta conversa segue em \u201C{name}\u201D: escreva l\xE1.",
      suggestionHint: "Tab, \u2192 ou um toque usa a sugest\xE3o do Claude Code \xB7 Esc esconde",
      suggestionTake: "Usar esta sugest\xE3o",
      suggestionLabel: "Sugest\xE3o do Claude Code: {text}. Aperte Tab para usar.",
      send: "Enviar",
      sendDisconnected: "Esta sess\xE3o est\xE1 desconectada",
      sendOlderVersion: "Esta sess\xE3o roda uma vers\xE3o mais antiga do AI Chat Center. Reinicie-a (saia e rode `claude --resume`) para enviar mensagens pelo app.",
      sendNewerVersion: "Esta sess\xE3o roda uma vers\xE3o do AI Chat Center mais nova que a deste app. Digite /cc nessa sess\xE3o para atualizar o app e envie de novo.",
      sendFailed: "N\xE3o foi poss\xEDvel enviar a mensagem.",
      retry: "Tentar de novo",
      attach: "Anexar arquivos",
      attachments: "Arquivos a enviar",
      removeAttachment: "Remover {name}",
      attachTooLarge: "{name} tem mais de 20 MB e n\xE3o foi anexado.",
      attachTooMany: "No m\xE1ximo {max} arquivos por mensagem.",
      attachFailed: "N\xE3o foi poss\xEDvel enviar os anexos. Tente de novo.",
      uploading: "Enviando anexos\u2026",
      dropHere: "Solte os arquivos para anex\xE1-los",
      commandSent: "Comando {cmd} enviado.",
      commandScreenSent: "{cmd} enviado. O resultado est\xE1 na tela da sess\xE3o.",
      commandBusy: "A sess\xE3o est\xE1 ocupada. Envie o comando quando ela terminar.",
      commandWindows: "Comandos pelo app ainda n\xE3o funcionam no Windows.",
      commandTerminalOpen: "Esta sess\xE3o est\xE1 aberta no modo terminal: digite o comando l\xE1.",
      voice: {
        start: "Ditar uma mensagem",
        stop: "Parar de ditar",
        listening: "Ouvindo\u2026",
        listeningHint: "Enter ou Enviar manda agora \xB7 o microfone para e deixa editar",
        speakNow: "Pode falar\u2026",
        error: {
          denied: "O microfone est\xE1 bloqueado. Libere para este app nas configura\xE7\xF5es do site no navegador e tente de novo.",
          noSpeech: "N\xE3o ouvi nada. Toque no microfone e fale de novo.",
          noMic: "Nenhum microfone encontrado.",
          network: "O ditado n\xE3o alcan\xE7ou o servi\xE7o de reconhecimento de fala. Confira a conex\xE3o com a internet.",
          failed: "O ditado parou com um erro. Tente de novo."
        }
      },
      tooLong: "Esta mensagem \xE9 longa demais para enviar: {n} de {max} caracteres.",
      commandFailed: "N\xE3o foi poss\xEDvel enviar o comando.",
      slashInteractive: "Comandos do Claude Code s\xF3 rodam pelo app em sess\xF5es em segundo plano. Nesta sess\xE3o, {cmd} chegaria como texto.",
      commandScreen: "{cmd} s\xF3 mostra o resultado na tela da sess\xE3o, ent\xE3o o app n\xE3o mostraria nada. Use no terminal: {attach}",
      commandTerminal: "{cmd} abre um menu ou precisa do terminal, ent\xE3o n\xE3o roda pelo app. Use no terminal: {attach}",
      sendAsText: "Enviar como texto",
      cancel: "Cancelar"
    },
    call: {
      start: "Modo chamada: conversar por voz, respostas lidas em voz alta",
      badge: "Em chamada \xB7 {time}",
      listening: "Ouvindo\u2026",
      listeningHint: "fale; uma pausa manda a mensagem",
      answerHint: "diga o n\xFAmero ou o nome da op\xE7\xE3o",
      muted: "Microfone silenciado",
      mutedHint: "toque no microfone para falar",
      sending: "Enviando\u2026",
      working: "Claude est\xE1 trabalhando\u2026",
      workingHint: "a resposta ser\xE1 lida em voz alta",
      speaking: "Claude falando\u2026",
      speakingHint: "toque em Interromper para falar agora",
      mute: "Silenciar o microfone",
      unmute: "Ligar o microfone",
      interrupt: "Interromper",
      interruptTitle: "Parar a leitura e ouvir agora",
      end: "Encerrar",
      endTitle: "Encerrar a chamada (Esc)",
      hint: "Uma pausa manda o que voc\xEA falou \xB7 as respostas s\xE3o lidas em voz alta \xB7 Esc ou Encerrar sai da chamada",
      say: {
        hello: "Pode falar.",
        silence: "N\xE3o ouvi nada. Pode falar.",
        noText: "O Claude terminou, sem texto para ler. Pode falar."
      },
      read: {
        code: "H\xE1 um bloco de c\xF3digo, veja na tela",
        table: "H\xE1 uma tabela, veja na tela",
        image: "uma imagem",
        link: "um link",
        more: "O resto est\xE1 na tela"
      },
      question: {
        options: "{n} op\xE7\xF5es.",
        option: "Op\xE7\xE3o {n}: {label}",
        howTo: "Diga o n\xFAmero ou o nome da op\xE7\xE3o.",
        howToMulti: "Diga os n\xFAmeros ou os nomes das op\xE7\xF5es que quiser.",
        noMatch: "N\xE3o entendi a op\xE7\xE3o. Diga o n\xFAmero ou o nome dela.",
        answered: "Respondido: {answer}."
      },
      ended: {
        disconnected: "A sess\xE3o desconectou. Chamada encerrada.",
        screen: "O Claude precisa de algo na tela. Chamada encerrada.",
        silence: "N\xE3o ouvi nada, ent\xE3o a chamada foi encerrada.",
        sendFailed: "A mensagem n\xE3o foi enviada e voltou para a caixa. Chamada encerrada.",
        questionScreen: "Responda a pergunta na tela. Chamada encerrada.",
        mic: {
          denied: "O microfone est\xE1 bloqueado. Libere para este app nas configura\xE7\xF5es do site no navegador. Chamada encerrada.",
          noSpeech: "N\xE3o ouvi nada, ent\xE3o a chamada foi encerrada.",
          noMic: "Nenhum microfone encontrado. Chamada encerrada.",
          network: "O reconhecimento de fala n\xE3o respondeu. Confira a conex\xE3o com a internet. Chamada encerrada.",
          failed: "O reconhecimento de fala parou com um erro. Chamada encerrada."
        }
      }
    },
    coldCache: {
      resumeTitle: "Cache frio \xB7 retomar recarrega ~{tokens} tokens de contexto",
      resumeBody: "Esta conversa ficou parada mais tempo do que dura o cache do prompt, ent\xE3o a primeira requisi\xE7\xE3o processa todo o contexto de novo. Isso conta nos seus limites de uso.",
      usage: "Uso de 5 horas agora: {pct}%",
      resumeAnyway: "Retomar mesmo assim",
      cancel: "Cancelar",
      reply: "Cache frio \xB7 a pr\xF3xima mensagem recarrega ~{tokens} tokens",
      replyTitle: "A conversa ficou parada mais tempo do que dura o cache do prompt: a pr\xF3xima requisi\xE7\xE3o processa todo o contexto de novo, o que conta nos seus limites de uso.",
      resumeLine: "Cache frio \xB7 retomar recarrega ~{tokens} tokens",
      resumeLineTitle: "Esta conversa ficou parada mais tempo do que dura o cache do prompt: a primeira requisi\xE7\xE3o depois de retomar processa todo o contexto de novo, o que conta nos seus limites de uso. Para o app perguntar antes, ligue Configura\xE7\xF5es \u2192 Sess\xF5es \u2192 Perguntar antes de retomar com cache frio.",
      askSetting: "Perguntar antes de retomar com cache frio",
      askSettingHint: "Uma conversa longa que ficou parada recarrega todo o contexto ao ser retomada. Desligado: o Retomar segue direto e o custo aparece ao lado dele."
    },
    pluginOptions: { window: "Abrir o app numa janela pr\xF3pria", windowHelp: "A cada /cc. A mudan\xE7a vale a partir do pr\xF3ximo /cc.", updates: "Procurar vers\xE3o nova", updatesHelp: "Uma vez por dia. A mudan\xE7a vale a partir da pr\xF3xima verifica\xE7\xE3o, em at\xE9 uma hora.", updatesLocked: "Desligado: AI_CHAT_CENTER_NO_UPDATE_CHECK est\xE1 definido onde o servidor do app roda. Tire a vari\xE1vel para mudar aqui.", answers: "Responder perguntas pelo app", answersHelp: "O app pode responder \xE0s perguntas de m\xFAltipla escolha do Claude, inclusive confirma\xE7\xF5es.", terminal: "Modo terminal", terminalHelp: "O app pode mostrar o terminal de verdade de uma sess\xE3o em segundo plano e mandar cada tecla para ele, inclusive aprova\xE7\xF5es.", terminalWindows: "Ainda n\xE3o dispon\xEDvel no Windows.", usage: "Uso de 5 horas", usageHelp: "Mostra o seu uso de 5 horas no app, pela status line do Claude Code.", usageUnknown: "O app n\xE3o consegue saber se a status line passa pelo AI Chat Center. O comando abaixo configura de novo.", commandTitle: "Digite numa sess\xE3o do Claude Code", terminalOnly: "Respostas, modo terminal e uso de 5 horas d\xE3o mais poder ao app ou mudam a status line do Claude Code, ent\xE3o s\xF3 um comando digitado numa sess\xE3o do Claude Code muda essas op\xE7\xF5es.", state: { on: "Ligado", off: "Desligado", unknown: "Desconhecido" }, loadFailed: "N\xE3o foi poss\xEDvel ler as op\xE7\xF5es do plugin.", saveFailed: "N\xE3o foi poss\xEDvel salvar. Tente de novo." },
    usage: {
      label: "Uso de 5 horas",
      fiveHour: "Per\xEDodo de 5 horas",
      sevenDay: "Per\xEDodo de 7 dias",
      summary: "{pct}% \xB7 reinicia em {left}",
      resetsIn: "reinicia em {left}",
      used: "{pct}% usado",
      resetsAt: "Reinicia \xE0s {time} (em {left})",
      resetsOn: "Reinicia {time}",
      restarted: "Per\xEDodo reiniciado",
      detached: "Sem atualiza\xE7\xE3o",
      detachedHelp: "A status line n\xE3o passa mais pelo AI Chat Center, ent\xE3o estes n\xFAmeros pararam de atualizar. Digite /ai-chat-center:cc usage on numa sess\xE3o para corrigir.",
      updated: "Atualizado \xE0s {time} (pela status line de uma sess\xE3o)",
      hours: "{h}h{m}",
      minutes: "{m} min",
      elapsedHours: "{h} h {m} min",
      elapsedWholeHours: "{h} h",
      paceNow: "Agora: {elapsed} de 5 h",
      paceDay: "Agora: dia {day} de 7",
      abovePace: "acima do ritmo"
    },
    notifications: {
      enable: "Notifica\xE7\xF5es do sistema",
      status: {
        granted: "Permitidas: voc\xEA \xE9 avisado quando uma sess\xE3o termina, pede permiss\xE3o ou pergunta algo com o app em segundo plano",
        denied: "Bloqueadas pelo navegador: permita as notifica\xE7\xF5es deste site nas configura\xE7\xF5es do navegador",
        default: "O navegador pede permiss\xE3o quando voc\xEA liga",
        unsupported: "N\xE3o dispon\xEDveis neste navegador"
      },
      turnEnded: "Terminou o turno",
      permission: "Pede permiss\xE3o",
      question: "Fez uma pergunta"
    },
    state: {
      busy: "Status: trabalhando",
      idle: "Status: ociosa",
      waiting: "Status: esperando voc\xEA no terminal",
      disconnected: "Status: desconectada"
    },
    context: {
      label: "Contexto",
      summary: "{pct}% usado",
      warn: "perto do limite",
      danger: "quase cheio",
      tokens: "{used} / {size} tokens",
      model: "Modelo: {model}",
      left: "faltam {pct}% at\xE9 compactar ({tokens} tokens)",
      autoCompact: "O Claude Code compacta sozinho antes do limite; o ponto exato n\xE3o \xE9 informado.",
      compactAt: "O Claude Code compacta perto de {tokens} tokens (a janela de compacta\xE7\xE3o autom\xE1tica); o percentual conta at\xE9 ali, como na barra de status dele.",
      estimated: "Tamanho da janela e ponto de compacta\xE7\xE3o estimados pelo modelo. Com /ai-chat-center:cc usage on, o Claude Code informa os dois.",
      lastCompact: "\xDAltima compacta\xE7\xE3o: {time}",
      noCompact: "Nenhuma compacta\xE7\xE3o ainda"
    },
    quickReplies: {
      label: "Respostas r\xE1pidas",
      short: "Respostas",
      use: "Usar: {text}",
      remove: "Remover: {text}",
      edit: "Editar",
      done: "Pronto",
      add: "Adicionar",
      new: "Nova resposta r\xE1pida",
      empty: "Nenhuma resposta r\xE1pida. Use Editar para adicionar.",
      hint: "Preenche o campo de mensagem; aperte Enter para enviar.",
      suggestions: "Sugest\xF5es",
      suggestionsHint: "Mensagens que voc\xEA manda com frequ\xEAncia",
      useSuggestion: "Usar sugest\xE3o: {text}",
      addSuggestion: "Adicionar \xE0s respostas r\xE1pidas: {text}",
      dismiss: "Dispensar: {text}",
      defaults: {
        d1: "Pode seguir",
        d2: "Faz o commit",
        d3: "Resume o que falta"
      }
    }
  }
};

// src/core/i18n.ts
var locales = { en: en_default, "pt-BR": pt_BR_default };
function lookup(tree, key) {
  let cur = tree;
  for (const part of key.split(".")) {
    if (typeof cur !== "object" || cur === null || !Object.hasOwn(cur, part)) return void 0;
    cur = cur[part];
  }
  return typeof cur === "string" ? cur : void 0;
}
function t(lang, key, vars) {
  const text = lookup(locales[lang], key) ?? lookup(locales.en, key) ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (m, n) => n in vars ? vars[n] : m) : text;
}

// src/core/ccCommand.ts
var CC_RE = /^\s*\/(?:ai-chat-center:)?cc(?:\s+(\S[\s\S]*?))?\s*$/i;
function isCcCommand(prompt) {
  if (typeof prompt !== "string") return null;
  const m = CC_RE.exec(prompt);
  if (!m) return null;
  if (m[1] === void 0) return "on";
  const arg = m[1].toLowerCase().split(/\s+/).join(" ");
  if (arg === "off") return "off";
  if (arg === "answers on") return "answers-on";
  if (arg === "answers off") return "answers-off";
  if (arg === "window on") return "window-on";
  if (arg === "window off") return "window-off";
  if (arg === "usage on") return "usage-on";
  if (arg === "usage off") return "usage-off";
  if (arg === "terminal on") return "terminal-on";
  if (arg === "terminal off") return "terminal-off";
  if (arg === "updates on") return "updates-on";
  if (arg === "updates off") return "updates-off";
  return "unknown";
}

// src/core/pluginInstall.ts
import fs12 from "node:fs";
import path12 from "node:path";
var MARKETPLACE = "ai-chat-center";
var PLUGIN_ID = `ai-chat-center@${MARKETPLACE}`;
var MAX_FILE = 1024 * 1024;
async function readEntry(file, keyPath) {
  const st = await fs12.promises.stat(file);
  if (!st.isFile() || st.size > MAX_FILE) return null;
  let cur = JSON.parse(await fs12.promises.readFile(file, "utf8"));
  for (const k of [...keyPath, MARKETPLACE]) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur) || !Object.hasOwn(cur, k)) return null;
    cur = cur[k];
  }
  return cur && typeof cur === "object" && !Array.isArray(cur) ? cur : null;
}
async function readMarketplaceInstall(configDir) {
  try {
    const entry = await readEntry(path12.join(configDir, "plugins", "known_marketplaces.json"), []);
    const kind = entry?.source?.source;
    if (typeof kind !== "string") return null;
    if (kind === "directory" || kind === "file") return { kind: "folder" };
    const declared = await readEntry(path12.join(configDir, "settings.json"), ["extraKnownMarketplaces"]).catch(() => null);
    const setting = declared?.autoUpdate;
    return { kind: "remote", autoUpdate: typeof setting === "boolean" ? setting : entry?.autoUpdate === true };
  } catch {
    return null;
  }
}

// src/core/claudeAgents.ts
import { execFile } from "node:child_process";
import os5 from "node:os";

// src/core/claudePath.ts
import { execFileSync } from "node:child_process";
import fs13 from "node:fs";
import os4 from "node:os";
import path13 from "node:path";
function claudeDirs(home, platform, execPath, env = process.env) {
  const dirs = [];
  if (platform === "win32") {
    dirs.push(path13.win32.join(home, ".local", "bin"));
    if (env.APPDATA) dirs.push(path13.win32.join(env.APPDATA, "npm"));
  } else {
    dirs.push(path13.join(home, ".local", "bin"), path13.join(home, ".claude", "local"), path13.join(home, ".npm-global", "bin"));
    dirs.push(path13.join(home, ".bun", "bin"), path13.join(home, ".volta", "bin"), path13.join(home, "bin"));
    dirs.push(path13.dirname(execPath));
    const nvm = path13.join(home, ".nvm", "versions", "node");
    try {
      const versions = fs13.readdirSync(nvm).filter((v) => /^v\d+\.\d+\.\d+$/.test(v)).sort((a, b) => {
        const pa = a.slice(1).split(".").map(Number);
        const pb = b.slice(1).split(".").map(Number);
        return pb[0] - pa[0] || pb[1] - pa[1] || pb[2] - pa[2];
      });
      for (const v of versions) dirs.push(path13.join(nvm, v, "bin"));
    } catch {
    }
    if (platform === "darwin") dirs.push("/opt/homebrew/bin");
    dirs.push("/usr/local/bin");
  }
  return dirs;
}
var pathFor = (platform) => platform === "win32" ? path13.win32 : path13.posix;
var realFs = { stat: (p) => fs13.statSync(p), access: (p) => fs13.accessSync(p, fs13.constants.X_OK) };
var CMD_QUOTED_UNSAFE = /[%!"\x00-\x1f]/;
function isUsableExecutable(p, platform, xfs = realFs) {
  if (!p || !pathFor(platform).isAbsolute(p) || /[\x00-\x1f]/.test(p)) return false;
  if (platform === "win32") {
    const ext = path13.win32.extname(p).toLowerCase();
    if (p.includes('"')) return false;
    if (ext === ".cmd" || ext === ".bat") {
      if (CMD_QUOTED_UNSAFE.test(p)) return false;
    } else if (ext !== ".exe") return false;
  }
  try {
    if (!xfs.stat(p).isFile()) return false;
    if (platform !== "win32") xfs.access(p);
    return true;
  } catch {
    return false;
  }
}
function isClaudeExecutable(p, platform) {
  const pp = pathFor(platform);
  if (/^claude(\.exe)?$/i.test(pp.basename(p))) return true;
  const dir = pp.dirname(p);
  return pp.basename(dir) === "versions" && pp.basename(pp.dirname(dir)) === "claude";
}
function searchClaude(o) {
  const pp = pathFor(o.platform);
  const sep = o.platform === "win32" ? ";" : ":";
  const names = o.platform === "win32" ? ["claude.exe", "claude.cmd", "claude.bat"] : ["claude"];
  const inDirs = (dirs) => {
    for (const d of dirs) {
      if (!d || !pp.isAbsolute(d)) continue;
      for (const n of names) {
        const f = pp.join(d, n);
        if (isUsableExecutable(f, o.platform, o.fs)) return f;
      }
    }
    return null;
  };
  const onPath = inDirs((o.PATH ?? "").split(sep));
  if (onPath) return { path: onPath, source: "path" };
  const inFolder = inDirs(o.dirs);
  if (inFolder) return { path: inFolder, source: "install-folder" };
  for (const pid of o.livePids?.() ?? []) {
    let exe = null;
    try {
      exe = o.exeOf?.(pid) ?? null;
    } catch {
      exe = null;
    }
    if (exe && isClaudeExecutable(exe, o.platform) && isUsableExecutable(exe, o.platform, o.fs)) return { path: exe, source: "running-session" };
  }
  return null;
}
var CLAUDE_SEARCH_EVERY_MS = 5 * 6e4;
var ExecutableLocator = class {
  constructor(search, usable, now = Date.now, note = () => {
  }) {
    this.search = search;
    this.usable = usable;
    this.now = now;
    this.note = note;
  }
  search;
  usable;
  now;
  note;
  found = null;
  missAt = null;
  get() {
    if (this.found !== null) {
      if (this.usable(this.found)) return this.found;
      this.found = null;
      this.missAt = null;
    }
    const t2 = this.now();
    if (this.missAt !== null && t2 >= this.missAt && t2 - this.missAt < CLAUDE_SEARCH_EVERY_MS) return null;
    let r = null;
    try {
      r = this.search();
    } catch {
      r = null;
    }
    this.found = r?.path ?? null;
    this.missAt = r ? null : t2;
    this.note(r);
    return this.found;
  }
};
function registeredPids() {
  const dir = paths().sessionsDir;
  const pids = [];
  let names;
  try {
    names = fs13.readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return pids;
  }
  for (const n of names.slice(0, 500)) {
    try {
      const r = JSON.parse(fs13.readFileSync(path13.join(dir, n), "utf8"));
      if (!r.disconnectedAt && Number.isInteger(r.pid) && r.pid > 1) pids.push(r.pid);
    } catch {
    }
  }
  return pids;
}
function processExe(pid, platform) {
  try {
    if (platform === "linux") return fs13.readlinkSync(`/proc/${pid}/exe`);
    if (platform === "darwin") {
      const out = execFileSync("/bin/ps", ["-o", "comm=", "-p", String(pid)], { encoding: "utf8", timeout: 2e3, stdio: ["ignore", "pipe", "ignore"] }).trim();
      return out || null;
    }
  } catch {
  }
  return null;
}
var claudeNote = () => {
};
var defaultClaude = new ExecutableLocator(
  () => searchClaude({
    PATH: process.env.PATH,
    platform: process.platform,
    dirs: claudeDirs(os4.homedir(), process.platform, process.execPath),
    livePids: process.platform === "win32" ? void 0 : registeredPids,
    exeOf: (pid) => processExe(pid, process.platform)
  }),
  (p) => isUsableExecutable(p, process.platform),
  Date.now,
  (r) => claudeNote(
    r ? `claude: using ${r.path}${r.source === "running-session" ? " (the executable of a running session: not on the PATH nor in the usual install folders)" : ""}` : `claude not found in the absolute PATH entries, the usual install folders or a running session: background sessions and session status will not work (PATH=${process.env.PATH ?? ""})`
  )
);
var resolveClaude = () => defaultClaude.get();
function searchScript(PATH, platform, xfs = realFs) {
  if (platform === "win32") return null;
  const dirs = [...(PATH ?? "").split(":").filter((d) => path13.posix.isAbsolute(d)), "/usr/bin", "/bin"];
  for (const d of dirs) {
    const f = path13.posix.join(d, "script");
    if (isUsableExecutable(f, platform, xfs)) return f;
  }
  return null;
}
var defaultScript = new ExecutableLocator(
  () => {
    const p = searchScript(process.env.PATH, process.platform);
    return p ? { path: p } : null;
  },
  (p) => isUsableExecutable(p, process.platform),
  Date.now,
  (r) => {
    if (!r) claudeNote("script not found in the absolute PATH entries, /usr/bin or /bin: typing commands and terminal mode will not work");
  }
);
function winQuote(a) {
  return /^[\w:./-]+$/.test(a) ? a : `"${a}"`;
}
function winCmdExe(env) {
  const root = env.SystemRoot ?? env.SYSTEMROOT ?? env.windir;
  return root && path13.win32.isAbsolute(root) ? path13.win32.join(root, "System32", "cmd.exe") : null;
}
function claudeCommand(claude, argv, platform, env = process.env) {
  if (platform !== "win32" || path13.win32.extname(claude).toLowerCase() === ".exe") return { file: claude, args: argv, shell: false };
  const cmd = winCmdExe(env);
  if (!cmd) throw new Error("SystemRoot is not set: cmd.exe cannot be found");
  return { file: [`"${claude}"`, ...argv.map(winQuote)].join(" "), args: [], shell: cmd };
}

// src/core/claudeAgents.ts
function runClaudeAgentsJson(platform = process.platform, all = false, claude = resolveClaude) {
  const win = platform === "win32";
  const argv = all ? ["agents", "--json", "--all"] : ["agents", "--json"];
  return new Promise((resolve, reject) => {
    const exe = claude();
    if (!exe) return reject(Object.assign(new Error("claude not found"), { code: "ENOENT" }));
    let c;
    try {
      c = claudeCommand(exe, argv, platform);
    } catch (e) {
      return reject(e);
    }
    execFile(
      c.file,
      c.args,
      {
        cwd: os5.homedir(),
        // Windows: never a claude.cmd from the current folder, even in what cmd.exe runs (see bgSessions.runClaude).
        ...win ? { env: { ...process.env, NoDefaultCurrentDirectoryInExePath: "1" } } : {},
        shell: c.shell,
        windowsHide: true,
        timeout: 5e3,
        maxBuffer: 10 * 1024 * 1024
      },
      (err, stdout) => err ? reject(err) : resolve(String(stdout))
    );
  });
}

// src/hooks/claudePid.ts
async function lookupClaudePid(sessionId, opts = {}) {
  try {
    const list = JSON.parse(await (opts.run ?? runClaudeAgentsJson)());
    if (!Array.isArray(list)) return { ok: false };
    let known = 0;
    for (const a of list) {
      if (!a || typeof a.sessionId !== "string" || !a.sessionId) continue;
      if (a.kind === "interactive" || a.kind === "background" || typeof a.pid === "number") known++;
      if (a.sessionId === sessionId && typeof a.pid === "number") return { ok: true, pid: a.pid };
    }
    if (list.length > 0 && known === 0) return { ok: false };
    return { ok: true, pid: null };
  } catch {
    return { ok: false };
  }
}
async function resolveClaudePid(sessionId, opts = {}) {
  const r = await lookupClaudePid(sessionId, opts);
  return r.ok ? r.pid : null;
}

// src/hooks/parentClaude.ts
import fs14 from "node:fs";
import { execFileSync as execFileSync2 } from "node:child_process";
function isClaudeArgv(argv) {
  const base = (s) => s.split(/[\\/]/).pop() ?? "";
  if (/^claude(\.exe)?$/i.test(base(argv[0] ?? ""))) return true;
  return /^node(\.exe)?$/i.test(base(argv[0] ?? "")) && /[\\/]@anthropic-ai[\\/]claude-code[\\/]/.test(argv[1] ?? "");
}
function parentClaudePid(ppid = process.ppid, platform = process.platform, readArgv = (p) => readProcessArgv(p, platform)) {
  if (!Number.isInteger(ppid) || ppid <= 1 || platform === "win32") return null;
  const argv = readArgv(ppid);
  return argv && isClaudeArgv(argv) ? ppid : null;
}
function macPsArgv(comm, args) {
  const exe = comm.trim();
  const line = args.trim();
  const rest = exe && line.startsWith(exe) ? line.slice(exe.length).trim() : line.replace(/^\S+\s*/, "");
  return rest ? [exe, rest] : [exe];
}
function readProcessArgv(pid, platform) {
  try {
    if (platform === "linux") {
      return fs14.readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean);
    }
    const ps = (field) => execFileSync2("ps", ["-o", field, "-p", String(pid)], { encoding: "utf8", timeout: 2e3, stdio: ["ignore", "pipe", "ignore"] });
    const comm = ps("comm=");
    if (!comm.trim()) return null;
    return macPsArgv(comm, ps("args="));
  } catch {
    return null;
  }
}

// src/hooks/sideAnswer.ts
import fs15 from "node:fs";

// src/core/sideQuestions.ts
import crypto7 from "node:crypto";
import path14 from "node:path";

// src/shared/sideQuestions.ts
var INVISIBLE = new RegExp("(?!\\u200d)\\p{Cf}", "gu");

// src/core/sideQuestions.ts
var MAX_SIDE_ANSWER = 2e5;
var askFile = (sid) => path14.join(paths().sideAnswersDir(sid), "ask.json");
async function askOpen(sid, now = Date.now()) {
  const a = await readJson(askFile(sid));
  return typeof a?.until === "number" && a.until > now;
}
async function putCandidate(sid, text) {
  const dir = paths().sideAnswersDir(sid);
  await ensureDir(dir);
  await writeJsonAtomic(path14.join(dir, `${crypto7.randomUUID()}.json`), { text });
}

// src/hooks/sideAnswer.ts
async function sideAnswer(input) {
  const sid = input?.session_id;
  const text = input?.last_assistant_message;
  if (typeof sid !== "string" || typeof text !== "string" || !text.trim()) return;
  try {
    assertSessionId(sid);
  } catch {
    return;
  }
  if (!await askOpen(sid)) return;
  if (typeof input.agent_transcript_path === "string" && fs15.existsSync(input.agent_transcript_path)) return;
  const reg = await getRegistration(sid);
  if (!reg || !isActive(reg)) return;
  const secret = await loadSecret({ tries: 1 });
  const token = await fs15.promises.readFile(paths().token, "utf8").then((t2) => t2.trim(), () => "");
  const secrets = [...token ? [token] : [], ...trustedKeys(reg), ...secret.ok ? [secret.secret] : []];
  await putCandidate(sid, redactAppSecrets(text.slice(0, MAX_SIDE_ANSWER), secrets));
}

// src/hooks/launcher.ts
import fs19 from "node:fs";
import os6 from "node:os";
import path18 from "node:path";
import { fileURLToPath as fileURLToPath4 } from "node:url";

// src/hooks/launcherFiles.ts
import fs16 from "node:fs";
import path15 from "node:path";
var PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function writeIfChanged(file, data, mode = 420) {
  try {
    if (fs16.readFileSync(file).equals(data)) {
      if (process.platform !== "win32" && (fs16.statSync(file).mode & 511) !== mode) fs16.chmodSync(file, mode);
      return;
    }
  } catch {
  }
  fs16.mkdirSync(path15.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs16.writeFileSync(tmp, data, { mode });
  if (process.platform !== "win32") fs16.chmodSync(tmp, mode);
  fs16.renameSync(tmp, file);
}
function pngSize(png) {
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_SIGNATURE) || png.toString("latin1", 12, 16) !== "IHDR") {
    throw new Error("icon: not a PNG");
  }
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}
function pngToIco(png) {
  const { width, height } = pngSize(png);
  if (width > 256 || height > 256) throw new Error("icon: an ICO image is at most 256x256");
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head[6] = width === 256 ? 0 : width;
  head[7] = height === 256 ? 0 : height;
  head[8] = 0;
  head[9] = 0;
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}
function pngToIcns(png) {
  const { width, height } = pngSize(png);
  if (width !== 512 || height !== 512) throw new Error("icon: the ic09 element must be 512x512");
  const head = Buffer.alloc(16);
  head.write("icns", 0, "latin1");
  head.writeUInt32BE(16 + png.length, 4);
  head.write("ic09", 8, "latin1");
  head.writeUInt32BE(8 + png.length, 12);
  return Buffer.concat([head, png]);
}

// src/hooks/launcherMac.ts
import fs17 from "node:fs";
import path16 from "node:path";
var BUNDLE_ID = "com.ai-chat-center.launcher";
var EXECUTABLE = "ai-chat-center";
function macLauncherPaths(home) {
  const app = path16.join(home, "Applications", "AI Chat Center.app");
  return {
    app,
    plist: path16.join(app, "Contents", "Info.plist"),
    exec: path16.join(app, "Contents", "MacOS", EXECUTABLE),
    icon: path16.join(app, "Contents", "Resources", "icon.icns")
  };
}
var shQuote = (s) => `'${s.replace(/'/g, "'\\''")}'`;
function launchScript(node, openScript) {
  return `#!/bin/sh
exec ${shQuote(node)} ${shQuote(openScript)}
`;
}
function infoPlist() {
  const str = (k, v) => `  <key>${k}</key>
  <string>${v}</string>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    str("CFBundleName", "AI Chat Center"),
    str("CFBundleDisplayName", "AI Chat Center"),
    str("CFBundleIdentifier", BUNDLE_ID),
    str("CFBundleExecutable", EXECUTABLE),
    str("CFBundleIconFile", "icon"),
    str("CFBundlePackageType", "APPL"),
    str("CFBundleInfoDictionaryVersion", "6.0"),
    // The script gets no Dock icon of its own: the Chrome window it opens is what shows in the Dock.
    "  <key>LSUIElement</key>\n  <true/>",
    "</dict>",
    "</plist>",
    ""
  ].join("\n");
}
var OUR_DIRS = /* @__PURE__ */ new Set(["Contents", path16.join("Contents", "MacOS"), path16.join("Contents", "Resources")]);
var OUR_EXEC = path16.join("Contents", "MacOS", EXECUTABLE);
var OUR_ICON = path16.join("Contents", "Resources", "icon.icns");
function onlyOurFiles(app) {
  const walk = (rel) => {
    for (const e of fs17.readdirSync(path16.join(app, rel), { withFileTypes: true })) {
      const r = rel ? path16.join(rel, e.name) : e.name;
      if (e.isDirectory()) {
        if (!OUR_DIRS.has(r) || !walk(r)) return false;
      } else if (!e.isFile()) {
        return false;
      } else if (r === OUR_EXEC) {
        const st = fs17.statSync(path16.join(app, r));
        if (st.size > 64 * 1024 || !fs17.readFileSync(path16.join(app, r), "utf8").startsWith("#!/bin/sh\nexec ")) return false;
      } else if (r !== OUR_ICON) {
        return false;
      }
    }
    return true;
  };
  try {
    return fs17.lstatSync(app).isDirectory() && walk("");
  } catch {
    return false;
  }
}
function ownership(p) {
  if (!fs17.existsSync(p.app)) return "none";
  let plist;
  try {
    plist = fs17.readFileSync(p.plist, "utf8");
  } catch (e) {
    const missing = e.code === "ENOENT" && !lexists(p.plist);
    return missing && onlyOurFiles(p.app) ? "partial" : "foreign";
  }
  return /<key>CFBundleIdentifier<\/key>\s*<string>com\.ai-chat-center\.launcher<\/string>/.test(plist) ? "ours" : "foreign";
}
function lexists(f) {
  try {
    fs17.lstatSync(f);
    return true;
  } catch {
    return false;
  }
}
function installMacLauncher(o) {
  const p = macLauncherPaths(o.home);
  if (ownership(p) === "foreign") throw new Error(`launcher: ${p.app} exists and is not ours; left alone`);
  writeIfChanged(p.plist, Buffer.from(infoPlist(), "utf8"));
  writeIfChanged(p.exec, Buffer.from(launchScript(o.node, path16.join(o.distDir, "open.mjs")), "utf8"), 493);
  writeIfChanged(p.icon, pngToIcns(fs17.readFileSync(path16.join(o.distDir, "ui", "icons", "icon-512.png"))));
  return true;
}
function removeMacLauncher(home) {
  const p = macLauncherPaths(home);
  const owner = ownership(p);
  if (owner === "ours" || owner === "partial") fs17.rmSync(p.app, { recursive: true, force: true });
}

// src/hooks/launcherWin.ts
import { spawnSync } from "node:child_process";
import fs18 from "node:fs";
import path17 from "node:path";
function winLauncherPaths(env, home) {
  const roaming = env.APPDATA && path17.isAbsolute(env.APPDATA) ? env.APPDATA : path17.join(home, "AppData", "Roaming");
  const local = env.LOCALAPPDATA && path17.isAbsolute(env.LOCALAPPDATA) ? env.LOCALAPPDATA : path17.join(home, "AppData", "Local");
  const dir = path17.join(local, "ai-chat-center");
  return {
    shortcut: path17.join(roaming, "Microsoft", "Windows", "Start Menu", "Programs", "AI Chat Center.lnk"),
    dir,
    icon: path17.join(dir, "ai-chat-center.ico"),
    stamp: path17.join(dir, "launcher.json"),
    failStamp: path17.join(dir, "launcher-failed.json")
  };
}
var SHORTCUT_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:ACC_LNK)",
  "$s.TargetPath = $env:ACC_TARGET",
  "$s.Arguments = $env:ACC_ARGS",
  "$s.WorkingDirectory = $env:ACC_WORKDIR",
  "$s.IconLocation = $env:ACC_ICON + ',0'",
  "$s.Description = $env:ACC_COMMENT",
  "$s.WindowStyle = 7",
  "$s.Save()"
].join("; ");
var RETRY_AFTER_FAILURE_MS = 24 * 36e5;
function lastFailure(file, stamp) {
  try {
    const f = JSON.parse(fs18.readFileSync(file, "utf8"));
    return f.stamp === stamp && typeof f.at === "number" ? f.at : null;
  } catch {
    return null;
  }
}
var defaultSpawn = (cmd, args, opts) => spawnSync(cmd, args, opts);
function powershell(env) {
  const root = env.SystemRoot ?? env.SYSTEMROOT;
  return root ? path17.join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "powershell.exe";
}
function installWinLauncher(o) {
  const p = winLauncherPaths(o.env, o.home);
  writeIfChanged(p.icon, pngToIco(fs18.readFileSync(path17.join(o.distDir, "ui", "icons", "icon-256.png"))));
  const openScript = path17.join(o.distDir, "open.mjs");
  const stamp = JSON.stringify({ node: o.node, openScript, icon: p.icon, comment: o.comment });
  let same = false;
  try {
    same = fs18.existsSync(p.shortcut) && fs18.readFileSync(p.stamp, "utf8") === stamp;
  } catch {
  }
  if (same) return true;
  const now = (o.now ?? Date.now)();
  const failedAt = lastFailure(p.failStamp, stamp);
  if (failedAt !== null && now - failedAt >= 0 && now - failedAt < RETRY_AFTER_FAILURE_MS) {
    throw new Error(`launcher: Start menu shortcut skipped: PowerShell failed at ${new Date(failedAt).toISOString()}; next try 24 h later or when the plugin or Node path changes`);
  }
  fs18.mkdirSync(path17.dirname(p.shortcut), { recursive: true });
  const r = (o.spawn ?? defaultSpawn)(
    powershell(o.env),
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", SHORTCUT_SCRIPT],
    {
      env: {
        ...o.env,
        ACC_LNK: p.shortcut,
        ACC_TARGET: o.node,
        ACC_ARGS: `"${openScript}"`,
        ACC_WORKDIR: o.distDir,
        ACC_ICON: p.icon,
        ACC_COMMENT: o.comment
      },
      shell: false,
      windowsHide: true,
      timeout: 1e4,
      stdio: "ignore"
    }
  );
  if (r.error || r.status !== 0) {
    writeIfChanged(p.failStamp, Buffer.from(JSON.stringify({ stamp, at: now }), "utf8"));
    throw new Error(`launcher: PowerShell could not create the Start menu shortcut (${r.error?.message ?? `exit ${r.status}`})`);
  }
  writeIfChanged(p.stamp, Buffer.from(stamp, "utf8"));
  fs18.rmSync(p.failStamp, { force: true });
  return true;
}
function removeWinLauncher(env, home) {
  const p = winLauncherPaths(env, home);
  for (const f of [p.shortcut, p.icon, p.stamp, p.failStamp]) fs18.rmSync(f, { force: true });
  try {
    fs18.rmdirSync(p.dir);
  } catch {
  }
}

// src/hooks/launcher.ts
var DESKTOP_ID = "ai-chat-center";
var APP_WM_CLASS = "chrome-127.0.0.1__-Default";
function launcherPaths(env = process.env, home = os6.homedir()) {
  const data = env.XDG_DATA_HOME && path18.isAbsolute(env.XDG_DATA_HOME) ? env.XDG_DATA_HOME : path18.join(home, ".local", "share");
  return {
    desktopFile: path18.join(data, "applications", `${DESKTOP_ID}.desktop`),
    iconFile: path18.join(data, "icons", "hicolor", "512x512", "apps", `${DESKTOP_ID}.png`)
  };
}
function quoteExecArg(a) {
  return `"${a.replace(/[\\"`$]/g, (c) => `\\${c}`).replace(/%/g, "%%")}"`;
}
var value = (s) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\r/g, "\\r");
function desktopEntry(o) {
  return [
    "[Desktop Entry]",
    "Type=Application",
    "Version=1.0",
    "Name=AI Chat Center",
    `Comment=${value(o.comment)}`,
    `Exec=${quoteExecArg(o.node)} ${quoteExecArg(o.openScript)}`,
    `Icon=${value(o.icon)}`,
    "Terminal=false",
    "Categories=Development;Utility;",
    `StartupWMClass=${APP_WM_CLASS}`,
    "StartupNotify=false",
    ""
  ].join("\n");
}
var defaultDist = () => path18.dirname(fileURLToPath4(import.meta.url));
var DEFAULT_COMMENT = "Follow and answer your Claude Code sessions";
function installLauncher(o = {}) {
  const platform = o.platform ?? process.platform;
  const env = o.env ?? process.env;
  const home = o.home ?? os6.homedir();
  const distDir = o.distDir ?? defaultDist();
  const node = o.node ?? process.execPath;
  const comment = o.comment ?? DEFAULT_COMMENT;
  if (platform === "win32") return installWinLauncher({ env, home, node, distDir, comment, ...o.spawn ? { spawn: o.spawn } : {}, ...o.now ? { now: o.now } : {} });
  if (platform === "darwin") return installMacLauncher({ home, node, distDir });
  if (platform !== "linux") return false;
  const p = launcherPaths(env, home);
  writeIfChanged(p.iconFile, fs19.readFileSync(path18.join(distDir, "ui", "icons", "icon-512.png")));
  const entry = desktopEntry({ node, openScript: path18.join(distDir, "open.mjs"), icon: p.iconFile, comment });
  writeIfChanged(p.desktopFile, Buffer.from(entry, "utf8"));
  return true;
}
function removeLauncher(o = {}) {
  const platform = o.platform ?? process.platform;
  const env = o.env ?? process.env;
  const home = o.home ?? os6.homedir();
  if (platform === "win32") return removeWinLauncher(env, home);
  if (platform === "darwin") return removeMacLauncher(home);
  if (platform !== "linux") return;
  const p = launcherPaths(env, home);
  for (const f of [p.desktopFile, p.iconFile]) fs19.rmSync(f, { force: true });
}

// src/hooks/hook.ts
var MAX_PREVIOUS_KEYS = 20;
var UNKNOWN_ARG = "AI Chat Center: unknown argument. Use /cc, /ai-chat-center:cc off, /ai-chat-center:cc answers on, /ai-chat-center:cc answers off, /ai-chat-center:cc window on, /ai-chat-center:cc window off, /ai-chat-center:cc usage on, /ai-chat-center:cc usage off, /ai-chat-center:cc terminal on, /ai-chat-center:cc terminal off, /ai-chat-center:cc updates on or /ai-chat-center:cc updates off.";
var WINDOW_ON = "AI Chat Center: opening the app in its own window is ON";
var WINDOW_OFF = "AI Chat Center: opening the app in its own window is OFF";
var USAGE_ON = "AI Chat Center: showing the 5-hour usage in the app is ON";
var USAGE_OFF = "AI Chat Center: showing the 5-hour usage in the app is OFF";
var USAGE_FAILED = "AI Chat Center: the status line could not be changed";
var ANSWERS_ON = "AI Chat Center: answering questions from the app is ON";
var ANSWERS_OFF = "AI Chat Center: answering questions from the app is OFF";
var TERMINAL_ON = "AI Chat Center: terminal mode in the app is ON";
var TERMINAL_OFF = "AI Chat Center: terminal mode in the app is OFF";
var UPDATES_ON = "AI Chat Center: looking for a new version once a day is ON";
var UPDATES_OFF = "AI Chat Center: looking for a new version once a day is OFF";
var CONNECTED = "AI Chat Center: connected";
var NODE_TOO_OLD = "AI Chat Center: Node.js is too old";
var MIN_NODE_MAJOR = 18;
function nodeTooOld(version) {
  const major = Number(/^v?(\d+)\./.exec(version)?.[1]);
  return Number.isInteger(major) && major < MIN_NODE_MAJOR;
}
var PID_UNKNOWN = "AI Chat Center: could not identify the Claude process; closing the terminal will be detected by the hub.";
var output = (context, systemMessage) => ({
  exitCode: 0,
  stdout: JSON.stringify({
    ...systemMessage ? { systemMessage } : {},
    hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: context }
  })
});
async function tightenHome() {
  try {
    await ensureDir(paths().home);
    await fs20.promises.chmod(paths().home, DIR_MODE);
  } catch {
  }
}
async function connect(input, resolve, ctx) {
  const sid = input.session_id;
  const prev = await getRegistration(sid);
  const keep = prev && isActive(prev);
  await tightenHome();
  const pid = await resolve(sid) ?? (ctx.parentClaudePid ?? parentClaudePid)();
  const previousKeys = [...prev?.previousKeys ?? [], ...prev?.key && !keep ? [prev.key] : []].slice(-MAX_PREVIOUS_KEYS);
  const reg = await register({
    sessionId: sid,
    transcriptPath: input.transcript_path,
    cwd: input.cwd,
    pid,
    configDir: claudeConfigDir(),
    ...codeStamp(),
    // The key stays while the connection is active; a reactivation gets a new one.
    key: keep && prev.key ? prev.key : crypto8.randomBytes(16).toString("hex"),
    ...previousKeys.length ? { previousKeys } : {},
    // Re-running /cc on an active session keeps its original connectedAt.
    ...keep ? { connectedAt: prev.connectedAt } : {}
  });
  await setBusy(sid);
  await clearWaiting(sid);
  await clearTurnOrigin(sid);
  await fs20.promises.rm(paths().questionsDir(sid), { recursive: true, force: true });
  const { language, openWindow } = await loadConfig();
  const statuslineUnsigned = await refreshStatusline(ctx);
  let status;
  let shown;
  const notices = [];
  const notice = (m) => {
    notices.push(m);
    logError(m);
  };
  try {
    const url = await ctx.ensureHub(notice);
    shown = t(language, "hook.ready", { url });
    status = CONNECTED;
    if (openWindow) {
      refreshLauncher(ctx, language);
      const opened = await openWindowQuietly(url, ctx, sid);
      if (opened === "tab" && (ctx.platform ?? process.platform) === "darwin") shown += `
${t(language, "hook.tabMacTip")}`;
      if (opened === "no-display") shown += `
${t(language, "hook.noDisplay")}`;
    }
  } catch (e) {
    logError(e);
    const log = path19.join(paths().logDir, "hook.log");
    status = `AI Chat Center: the hub failed to start. See ${log}`;
    shown = t(language, "hook.hubFailed", { log });
  }
  if (statuslineUnsigned) shown += `
${t(language, "hook.statuslineUnsigned")}`;
  const install = await ctx.marketplaceInstall?.().catch(() => null);
  if (install?.kind === "remote" && !install.autoUpdate) shown += `
${t(language, "hook.autoUpdateOff")}`;
  const lines = [status, `AI Chat Center key: ${reg.key}`, ...notices];
  if (pid === null) lines.push(PID_UNKNOWN);
  return output(lines.join("\n"), [shown, ...notices].join("\n"));
}
async function usageCommand(on, ctx) {
  const { language } = await loadConfig();
  try {
    if (on) {
      const r2 = await (ctx.statusline?.install() ?? Promise.resolve("installed"));
      if (r2 === "failed") throw new Error("status line install failed");
      if (r2 === "resigned") {
        const cmd = (await readStatuslineState())?.original?.command;
        const shown = typeof cmd === "string" && cmd.trim() ? cmd : t(language, "hook.statuslineNone");
        return output(USAGE_ON, t(language, "hook.usageResigned", { cmd: shown }));
      }
      return output(USAGE_ON, t(language, "hook.usageOn"));
    }
    const r = await (ctx.statusline?.remove() ?? Promise.resolve("restored"));
    return output(USAGE_OFF, t(language, r === "changed-since" ? "hook.usageOffChanged" : "hook.usageOff"));
  } catch (e) {
    logError(e);
    const log = path19.join(paths().logDir, "hook.log");
    return output(`${USAGE_FAILED}. See ${log}`, t(language, "hook.usageFailed", { log }));
  }
}
async function refreshStatusline(ctx) {
  try {
    const state = await readStatuslineState();
    if (!ctx.statusline || !state) return false;
    await ctx.statusline.refresh();
    return !state.signed;
  } catch (e) {
    logError(e);
    return false;
  }
}
function refreshLauncher(ctx, language) {
  try {
    return ctx.launcher?.install(t(language, "hook.launcherComment")) ?? false;
  } catch (e) {
    logError(e);
    return false;
  }
}
var windowCanShow = (ctx) => hasDisplay(ctx.platform ?? process.platform, ctx.env ?? process.env);
async function openWindowQuietly(url, ctx, sid) {
  try {
    return await launchAppWindow(url, {
      display: windowCanShow(ctx),
      findBrowser: ctx.findBrowser ?? (() => findBrowser()),
      findDefaultOpener: ctx.findDefaultOpener ?? (() => findDefaultOpener()),
      ...ctx.fetch ? { fetch: ctx.fetch } : {},
      ...ctx.spawn ? { spawn: ctx.spawn } : {},
      onError: (msg) => logError(msg)
    }, sid);
  } catch (e) {
    logError(e instanceof Error ? e.message : String(e));
    return false;
  }
}
async function handleHook(event, input, ctx) {
  const nothing = { exitCode: 0 };
  const sid = input?.session_id;
  const resolve = ctx.resolvePid ?? ((id) => resolveClaudePid(id));
  try {
    assertSessionId(sid);
  } catch {
    return nothing;
  }
  if (event === "prompt-submit") {
    const cmd = isCcCommand(input.prompt);
    const nodeVersion = ctx.nodeVersion ?? process.versions.node;
    if (cmd !== null && cmd !== "off" && nodeTooOld(nodeVersion)) {
      const version = nodeVersion.slice(0, 32);
      return output(`${NODE_TOO_OLD} (${version})`, t((await loadConfig()).language, "hook.nodeTooOld", { version }));
    }
    if (cmd === "unknown") return output(UNKNOWN_ARG, t((await loadConfig()).language, "hook.unknownArg"));
    let answersResult;
    if (cmd === "window-on" || cmd === "window-off") {
      const on = cmd === "window-on";
      const { language } = await saveConfig({ openWindow: on });
      const find = ctx.findBrowser ?? (() => findBrowser());
      const browser = on ? find() : null;
      const opener = on && browser === null ? (ctx.findDefaultOpener ?? (() => findDefaultOpener()))() : null;
      let note = "";
      if (on && browser === null) note = `
${t(language, opener ? "hook.windowDefaultBrowser" : "hook.windowNoBrowser")}`;
      if (on && (browser !== null || opener !== null) && !windowCanShow(ctx)) note += `
${t(language, "hook.noDisplay")}`;
      if (on && (browser !== null || opener !== null) && refreshLauncher(ctx, language)) note += `
${t(language, "hook.windowLauncher")}`;
      if (!on) {
        try {
          ctx.launcher?.remove();
        } catch (e) {
          logError(e);
        }
      }
      answersResult = output(on ? WINDOW_ON : WINDOW_OFF, t(language, on ? "hook.windowOn" : "hook.windowOff") + note);
    }
    if (cmd === "answers-on" || cmd === "answers-off") {
      const on = cmd === "answers-on";
      const { language } = await saveConfig({ answersFromApp: on });
      answersResult = output(on ? ANSWERS_ON : ANSWERS_OFF, t(language, on ? "hook.answersOn" : "hook.answersOff"));
    }
    if (cmd === "terminal-on" || cmd === "terminal-off") {
      const on = cmd === "terminal-on";
      const { language } = await saveConfig({ terminalMode: on });
      answersResult = output(on ? TERMINAL_ON : TERMINAL_OFF, t(language, on ? "hook.terminalOn" : "hook.terminalOff"));
    }
    if (cmd === "updates-on" || cmd === "updates-off") {
      const on = cmd === "updates-on";
      const { language } = await saveConfig({ checkUpdates: on });
      answersResult = output(on ? UPDATES_ON : UPDATES_OFF, t(language, on ? "hook.updatesOn" : "hook.updatesOff"));
    }
    if (cmd === "usage-on" || cmd === "usage-off") answersResult = await usageCommand(cmd === "usage-on", ctx);
    if (cmd === "on") return connect(input, resolve, ctx);
    const reg = await getRegistration(sid);
    if (!reg) return answersResult ?? nothing;
    if (cmd === "off") await markDisconnected(sid, "off");
    else if (isActive(reg)) {
      try {
        ctx.upgradeHub?.();
      } catch (e) {
        logError(e);
      }
      if (!stampedByThisCode(reg)) await updateRegistration(sid, codeStamp(), { ifConnectedAt: reg.connectedAt });
      await clearWaiting(sid);
      await setBusy(sid);
      await setTurnOrigin(sid, promptOrigin(input.prompt, reg.key));
      const level = input.effort?.level;
      if (typeof level === "string") {
        try {
          await setEffort(sid, level);
        } catch (e) {
          logError(e);
        }
      }
      await recordMode(sid, input.permission_mode);
    }
    return answersResult ?? nothing;
  }
  if (event === "notification") {
    const reg = await getRegistration(sid);
    if (!reg || !isActive(reg)) return nothing;
    await recordMode(sid, input.permission_mode);
    const type = input.notification_type;
    if (type === "permission_prompt") await setWaiting(sid, "permission");
    else if (type === "elicitation_dialog" || type === "elicitation_url_dialog" || type === "agent_needs_input")
      await setWaiting(sid, "input");
  }
  return nothing;
}
async function recordMode(sid, mode) {
  if (typeof mode !== "string") return;
  try {
    await setMode(sid, mode);
  } catch (e) {
    logError(e);
  }
}
async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}
function logError(e) {
  logLine("hook.log", errorText(e));
}
var wrapperSource = () => path19.join(path19.dirname(fileURLToPath5(import.meta.url)), "statusline.mjs");
async function main() {
  let result = { exitCode: 0 };
  try {
    const event = process.argv[2];
    if (event === "hub-upgrade") {
      await runHubUpgrade({ log: logError });
      return;
    }
    if (event === "subagent-stop") {
      await sideAnswer(JSON.parse(await readStdin()));
      return;
    }
    if (event !== "prompt-submit" && event !== "notification") return;
    const input = JSON.parse(await readStdin());
    result = await handleHook(event, input, {
      ensureHub: (notice) => ensureHub({ notice }),
      marketplaceInstall: () => readMarketplaceInstall(claudeConfigDir()),
      upgradeHub: () => {
        if (hubUpgradeDue()) spawnUpgradeHelper(logError);
      },
      launcher: { install: (comment) => installLauncher({ comment }), remove: () => removeLauncher() },
      statusline: {
        install: () => installStatusline({ source: wrapperSource() }),
        remove: () => removeStatusline({}),
        refresh: () => refreshWrapper({ source: wrapperSource() })
      }
    });
  } catch (e) {
    logError(e);
  }
  if (result.stdout) process.stdout.write(result.stdout, () => process.exit(0));
  else process.exitCode = 0;
}

// src/bin/hook.ts
process.noDeprecation = true;
if (!await delegateToNewer("hook.mjs", import.meta.url)) void main();
