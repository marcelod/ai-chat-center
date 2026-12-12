// Folder install (spec docs/superpowers/specs/2026-12-10-new-version-notice-design.md, "Folder install" and "Folder
// Update"): the plugin is read in place from a folder inside a git repository. The check fetches only the branch the
// current branch tracks and reads the plugin's version at that commit; the update is a fast-forward to that same
// commit, only on a branch that tracks a remote, with no operation in progress, no tracked change, no local commit,
// and a newer version upstream. Nothing is changed before the final `git merge --ff-only`.
//
// What leaves this module is a fixed code (CheckResult.error, FolderBlock): never a path, a URL or git's output. The
// optional `note` dependency receives one short line per failure with git's first error line, user info removed
// from URLs, for the hub log (which masks the home folder and the secrets).
import fs from 'node:fs/promises';
import path from 'node:path';
import { compareVersions } from '../../shared/version.js';
import type { CheckResult, FolderBlock, FolderInstall, FolderUpdateResult } from '../../shared/updateCheck.js';
import { isCommitHash, isPlainVersion, isSafeRefName, repoRelativePath, runGit as defaultRunGit, stripUserInfo, type GitRun, type RunGit } from './git.js';

export const CHECK_FETCH_TIMEOUT_MS = 30_000;
export const UPDATE_FETCH_TIMEOUT_MS = 120_000;
/** Local commands (rev-parse, status, show, merge): no network, but a busy disk or a big checkout can be slow. */
export const LOCAL_TIMEOUT_MS = 30_000;
export const MERGE_TIMEOUT_MS = 120_000;

const PLUGIN_JSON = '.claude-plugin/plugin.json';
/** Files and folders under the git directory that mean an operation is in progress. */
const IN_PROGRESS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'BISECT_LOG'];

export interface FolderDeps {
  runGit?: RunGit;
  /** One short line about a failure (git's first error line, URL user info removed), for the hub log. */
  note?: (line: string) => void;
}

/** Why a step failed, as a short fixed code (CheckResult.error) plus the line for the log. */
class Stop extends Error {
  constructor(
    readonly code: string,
    readonly detail?: string,
  ) {
    super(code);
  }
}

type Git = (args: string[], timeoutMs?: number) => Promise<GitRun>;

/** Runs git in `cwd`; a missing git or a timeout stops with a code. */
function gitIn(cwd: string, run: RunGit): Git {
  return async (args, timeoutMs = LOCAL_TIMEOUT_MS) => {
    const r = await run(args, { cwd, timeoutMs });
    if ('error' in r) throw new Stop(r.error === 'missing' ? 'git-missing' : 'timeout', `git ${args[0]}: ${r.error}`);
    return r;
  };
}

/** The first non-empty line of git's error output, user info removed, at most 200 characters. */
function firstLine(text: string): string {
  const line = stripUserInfo(text).split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/** A short reason for a failed fetch, from git's message (LC_ALL=C keeps it in English). */
export function fetchReason(stderr: string): string {
  const s = stderr.toLowerCase();
  if (/terminal prompts disabled|could not read (username|password)|authentication failed|permission denied|host key verification failed|invalid username or password/.test(s)) return 'auth';
  if (/could not resolve host|name or service not known|temporary failure in name resolution/.test(s)) return 'dns';
  if (/could not connect|connection refused|connection timed out|network is unreachable|failed to connect|operation timed out/.test(s)) return 'connect';
  if (/repository .* not found|not found|does not appear to be a git repository|couldn't find remote ref/.test(s)) return 'not-found';
  return 'other';
}

type Located = { top: string; pluginPath: string; branch: string; remote: string; mergeRef: string };

/** Step 1: the repository, the plugin's path in it, the branch and what it tracks. */
async function locate(root: string, git: Git): Promise<Located> {
  let real: string;
  try {
    real = await fs.realpath(root);
  } catch {
    throw new Stop('not-a-repo', 'plugin folder not found');
  }
  const top = await git(['rev-parse', '--show-toplevel']);
  if (top.code !== 0 || !top.stdout.trim()) throw new Stop('not-a-repo', firstLine(top.stderr));
  let topReal: string;
  try {
    topReal = await fs.realpath(top.stdout.trim());
  } catch {
    throw new Stop('not-a-repo', 'repository folder not found');
  }
  const pluginPath = repoRelativePath(topReal, real);
  if (pluginPath === null) throw new Stop('not-a-repo', 'plugin folder outside the repository');
  const head = await git(['symbolic-ref', '-q', '--short', 'HEAD']);
  const branch = head.stdout.trim();
  if (head.code !== 0 || !branch) throw new Stop('detached');
  if (!isSafeRefName(branch)) throw new Stop('no-upstream', 'branch name not supported');
  const remoteRun = await git(['config', '--get', `branch.${branch}.remote`]);
  const mergeRun = await git(['config', '--get', `branch.${branch}.merge`]);
  const remote = remoteRun.stdout.trim();
  const mergeRef = mergeRun.stdout.trim();
  if (remoteRun.code !== 0 || mergeRun.code !== 0 || !remote || !mergeRef) throw new Stop('no-upstream');
  // Remote `.` tracks a local branch: there is nothing to fetch.
  if (remote === '.') throw new Stop('no-upstream', 'branch tracks a local branch');
  const name = mergeRef.startsWith('refs/heads/') ? mergeRef.slice('refs/heads/'.length) : '';
  if (!isSafeRefName(remote) || !isSafeRefName(name)) throw new Stop('no-upstream', 'remote or branch name not supported');
  return { top: topReal, pluginPath, branch, remote, mergeRef };
}

/** `git fetch` of the tracked branch only: moves `<remote>/<branch>`, never the branch, the index or the files. */
async function fetchUpstream(loc: Located, git: Git, timeoutMs: number): Promise<void> {
  let r: GitRun;
  try {
    r = await git(['fetch', '--no-tags', '--no-write-fetch-head', '--quiet', '--end-of-options', loc.remote, loc.mergeRef], timeoutMs);
  } catch (e) {
    if (e instanceof Stop && e.code === 'timeout') throw new Stop('fetch-failed:timeout', 'git fetch: timeout');
    throw e;
  }
  if (r.code !== 0) throw new Stop(`fetch-failed:${fetchReason(r.stderr)}`, `git fetch (exit ${r.code}): ${firstLine(r.stderr)}`);
}

/** The commit the branch tracks, as a full hash (read once; every later step uses it). */
async function upstreamCommit(git: Git): Promise<string> {
  const r = await git(['rev-parse', '--verify', '-q', '@{upstream}^{commit}']);
  const sha = r.stdout.trim();
  if (r.code !== 0 || !isCommitHash(sha)) throw new Stop('no-upstream', 'upstream ref not found after fetch');
  return sha;
}

/** The plugin version at `rev` (a validated commit hash or HEAD); null when unreadable or not `x.y.z`. */
async function versionAt(git: Git, rev: string, pluginPath: string): Promise<string | null> {
  const file = pluginPath ? `${pluginPath}/${PLUGIN_JSON}` : PLUGIN_JSON;
  const r = await git(['show', '--end-of-options', `${rev}:${file}`]);
  if (r.code !== 0) return null;
  try {
    const v = (JSON.parse(r.stdout) as { version?: unknown } | null)?.version;
    return isPlainVersion(v) ? v : null;
  } catch {
    return null;
  }
}

function report(what: string, e: unknown, note: FolderDeps['note']): string {
  const stop = e instanceof Stop ? e : new Stop('error', e instanceof Error ? firstLine(e.message) : undefined);
  if (note) {
    try {
      note(`${what}: ${stop.code}${stop.detail ? ` (${stop.detail})` : ''}`);
    } catch {
      /* the log must not break the check */
    }
  }
  return stop.code;
}

/**
 * The newest plugin version on the branch the plugin folder's branch tracks (fetches it first). `latest` is that
 * version; the caller compares it with the current one. Errors are fixed codes: `git-missing`, `timeout`,
 * `not-a-repo`, `detached`, `no-upstream`, `fetch-failed:<auth|dns|connect|not-found|timeout|other>`, `no-version`.
 */
export async function checkFolder(install: FolderInstall, deps: FolderDeps = {}): Promise<CheckResult> {
  const git = gitIn(install.root, deps.runGit ?? defaultRunGit);
  try {
    const loc = await locate(install.root, git);
    await fetchUpstream(loc, git, CHECK_FETCH_TIMEOUT_MS);
    const sha = await upstreamCommit(git);
    const latest = await versionAt(git, sha, loc.pluginPath);
    if (!latest) throw new Stop('no-version', 'plugin.json missing or without a valid version upstream');
    return { ok: true, latest };
  } catch (e) {
    return { ok: false, error: report('folder check', e, deps.note) };
  }
}

/** The internal stop codes mapped to the reasons the app knows (each with its own fixed text). */
function blockFor(code: string): FolderBlock {
  switch (code) {
    case 'detached':
    case 'no-upstream':
    case 'git-missing':
    case 'not-a-repo':
    case 'timeout':
    case 'merge-timeout':
      return code;
    case 'no-local-version':
      return 'no-version';
    case 'merge-refused':
      return 'refused';
  }
  if (code.startsWith('fetch-failed')) return 'fetch-failed';
  // status or rev-list failed, or anything unexpected: all before the merge, so nothing was changed.
  return 'git-failed';
}

async function inProgress(git: Git): Promise<boolean> {
  const r = await git(['rev-parse', '--absolute-git-dir']);
  const dir = r.stdout.trim();
  if (r.code !== 0 || !dir) throw new Stop('not-a-repo', firstLine(r.stderr));
  for (const name of IN_PROGRESS) {
    try {
      await fs.lstat(path.join(dir, name));
      return true;
    } catch {
      /* absent */
    }
  }
  return false;
}

/**
 * Fast-forwards the plugin folder's branch to its upstream when that has a newer plugin version (spec "Folder
 * Update", steps 1–6; the hub swap of step 7 is the caller's). Each step stops with a reason and nothing is changed
 * before the merge, which uses the commit read after the fetch.
 */
export async function updateFolder(install: FolderInstall, deps: FolderDeps = {}): Promise<FolderUpdateResult> {
  const git = gitIn(install.root, deps.runGit ?? defaultRunGit);
  const blocked = (reason: FolderBlock): FolderUpdateResult => ({ outcome: 'blocked', reason });
  try {
    // 1. Repository, branch, upstream.
    const loc = await locate(install.root, git);
    // 2. An operation in progress.
    if (await inProgress(git)) return blocked('in-progress');
    // 3. Tracked changes, staged or not (untracked files are allowed: git refuses if the update would overwrite one).
    const status = await git(['--no-optional-locks', 'status', '--porcelain=v2', '--untracked-files=no']);
    if (status.code !== 0) throw new Stop('status-failed', firstLine(status.stderr));
    if (status.stdout.trim() !== '') return blocked('dirty');
    // 4. Fetch.
    await fetchUpstream(loc, git, UPDATE_FETCH_TIMEOUT_MS);
    // 5. Ahead / behind, then the versions on both sides.
    const sha = await upstreamCommit(git);
    const counts = await git(['rev-list', '--left-right', '--count', '--end-of-options', `HEAD...${sha}`]);
    const m = /^(\d+)\s+(\d+)\s*$/.exec(counts.stdout.trim());
    if (counts.code !== 0 || !m) throw new Stop('rev-list-failed', firstLine(counts.stderr));
    const ahead = Number(m[1]);
    const behind = Number(m[2]);
    if (ahead > 0) return blocked('diverged');
    if (behind === 0) return blocked('up-to-date');
    const to = await versionAt(git, sha, loc.pluginPath);
    const from = await versionAt(git, 'HEAD', loc.pluginPath);
    // Only commits without a version change (or an unreadable version upstream): leave the checkout alone.
    if (!to) return blocked('up-to-date');
    if (!from) throw new Stop('no-local-version', 'plugin.json missing or without a valid version in HEAD');
    if (!(compareVersions(to, from) > 0)) return blocked('up-to-date');
    // 6. The fast-forward, to the commit read above (never a ref that may have moved since).
    let merge: GitRun;
    try {
      merge = await git(['merge', '--ff-only', '--quiet', '--end-of-options', sha], MERGE_TIMEOUT_MS);
    } catch (e) {
      // Killed at its time limit, the merge may have moved some files already: never "nothing was changed".
      if (e instanceof Stop && e.code === 'timeout') throw new Stop('merge-timeout', 'git merge: timeout');
      throw e;
    }
    if (merge.code !== 0) throw new Stop('merge-refused', `git merge (exit ${merge.code}): ${firstLine(merge.stderr)}`);
    return { outcome: 'updated', from, to };
  } catch (e) {
    return blocked(blockFor(report('folder update', e, deps.note)));
  }
}
