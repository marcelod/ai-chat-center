// Publishes the version of plugin.json as a git tag and a GitHub Release, once. The `release` job of
// .github/workflows/ci.yml runs it after every other job is green on main. It needs only Node, git (full
// history) and gh (GH_TOKEN with contents: write).
//   node scripts/release.mjs [--dry-run]     --dry-run only reads and prints what it would do
// Safe to run again: it never moves a tag, and a tag left without its Release gets the Release.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN_JSON = 'plugin/.claude-plugin/plugin.json';

// ---- Decision: pure functions ----

/** 'X.Y.Z' as [X, Y, Z], or null for anything else. */
export function parseVersion(text) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(text);
  return m && m.slice(1).map(Number);
}

/** Negative when `a` is older than `b`: the parts are compared as numbers (0.11.9 < 0.11.14). */
export function compareVersions(a, b) {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/** The `## X.Y.Z` entries of CHANGELOG.md, in file order. */
export function changelogEntries(changelog) {
  return changelog
    .replace(/\r\n/g, '\n')
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [heading, ...body] = section.split('\n');
      return { version: heading.trim(), body: body.join('\n').trim() };
    })
    .filter((e) => parseVersion(e.version));
}

/** Tag name -> commit, from `git ls-remote --tags`: an annotated tag counts as the commit it points at (`^{}`). */
export function parseRemoteTags(output) {
  const tags = new Map();
  for (const line of output.split('\n')) {
    const m = /^([0-9a-f]+)\trefs\/tags\/(.+?)(\^\{\})?\r?$/.exec(line);
    if (m && (m[3] || !tags.has(m[2]))) tags.set(m[2], m[1]);
  }
  return tags;
}

/**
 * What to do for `version`, from facts already read:
 *   commit    the commit that set the version, or null
 *   shallow   the clone has no full history
 *   tags      Map of tag name -> commit on the remote
 *   released  tag names that already have a Release
 *   changelog text of CHANGELOG.md
 * Returns { action: 'nothing' | 'tag-and-release' | 'release' | 'fail', ... }: `reason` for nothing and fail,
 * otherwise { tag, commit, notes, latest }.
 */
export function decide({ version, commit, shallow, tags, released, changelog }) {
  const fail = (reason) => ({ action: 'fail', reason });
  if (!parseVersion(version)) return fail(`"${version}" in ${PLUGIN_JSON} is not an X.Y.Z version`);
  const tag = `v${version}`;
  if (released.includes(tag)) return { action: 'nothing', reason: `${tag} already has a Release` };
  if (shallow) return fail('this is a shallow clone: the commit of the version cannot be found without the full history');
  if (!commit) return fail(`no commit sets ${version} in ${PLUGIN_JSON}`);

  const tagged = tags.get(tag);
  if (tagged && tagged !== commit) {
    return fail(`the tag ${tag} points at ${tagged}, but ${version} was set in ${commit}. Tags are never moved: check which one is right`);
  }

  const others = [...tags.keys()]
    .filter((name) => name !== tag && name.startsWith('v') && parseVersion(name.slice(1)))
    .map((name) => name.slice(1))
    .sort(compareVersions);
  const previous = others.filter((v) => compareVersions(v, version) < 0).at(-1);
  if (!previous) return fail(`no version tag older than ${tag} on the remote: tags are missing, so the text of the Release is unknown`);

  const entries = changelogEntries(changelog)
    .filter((e) => compareVersions(e.version, previous) > 0 && compareVersions(e.version, version) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version));
  if (!entries.find((e) => e.version === version)?.body) return fail(`CHANGELOG.md has no entry for ${version}`);

  return {
    action: tagged ? 'release' : 'tag-and-release',
    tag,
    commit,
    // The title already names the version: headings only when the text covers several.
    notes: entries.length === 1 ? entries[0].body : entries.map((e) => `## ${e.version}\n\n${e.body}`).join('\n\n'),
    // An old CI run started again must not take "Latest" from a newer version.
    latest: compareVersions(others.at(-1), version) < 0,
  };
}

// ---- Commands ----

/** Runs a program without a shell and returns its stdout; any failure throws. */
export function run(command, args, { cwd = root, input } = {}) {
  const r = spawnSync(command, args, { cwd, input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`${command} could not run: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${command} ${args.slice(0, 2).join(' ')} failed (${r.signal ?? r.status}): ${r.stderr.trim()}`);
  return r.stdout;
}

/** The oldest commit that set plugin.json to `version` (as in test/core/version.test.ts), or null. */
export function releaseCommit(version, git) {
  const commit = git('log', '--reverse', '--format=%H', `-S"version": "${version}"`, '--', PLUGIN_JSON).split('\n')[0].trim();
  return commit && JSON.parse(git('show', `${commit}:${PLUGIN_JSON}`)).version === version ? commit : null;
}

/** Reads the facts. Everything local comes from HEAD, and the tags from the remote: a clone may lack some. */
export function readFacts(git, gh) {
  const { version } = JSON.parse(git('show', `HEAD:${PLUGIN_JSON}`));
  const shallow = git('rev-parse', '--is-shallow-repository').trim() !== 'false';
  return {
    version,
    shallow,
    commit: shallow ? null : releaseCommit(version, git),
    tags: parseRemoteTags(git('ls-remote', '--tags', 'origin')),
    // The whole list, not `gh release view`: there "not found" and a network or permission failure both exit 1.
    released: gh(['api', '--paginate', 'repos/{owner}/{repo}/releases?per_page=100', '--jq', '.[].tag_name']).split(/\r?\n/).filter(Boolean),
    changelog: git('show', 'HEAD:CHANGELOG.md'),
  };
}

/** Annotated, with the bare version as message, like the tags made by hand. */
function createTag({ tag, commit }, gh) {
  const version = tag.slice(1);
  const tagger = { name: 'github-actions[bot]', email: '41898282+github-actions[bot]@users.noreply.github.com' };
  const post = (endpoint, body) => gh(['api', `repos/{owner}/{repo}/git/${endpoint}`, '--input', '-'], JSON.stringify(body));
  try {
    const { sha } = JSON.parse(post('tags', { tag, message: version, object: commit, type: 'commit', tagger }));
    post('refs', { ref: `refs/tags/${tag}`, sha });
  } catch (e) {
    // GitHub may refuse the job token on a commit whose .github/workflows differ from main.
    throw new Error(
      `the tag ${tag} was not created: ${e.message}\nIf GitHub refuses it, create it by hand and run this again, it then makes only the Release:\n` +
        `  git tag -a ${tag} ${commit} -m ${version} && git push origin ${tag}`,
    );
  }
}

/** Decides and, without `dryRun`, publishes. Returns the decision; throws when a command fails. */
export function release({ git, gh, dryRun = false, log = console.log }) {
  const plan = decide(readFacts(git, gh));
  if (plan.action === 'fail') throw new Error(plan.reason);
  if (plan.action === 'nothing') {
    log(`Nothing to do: ${plan.reason}.`);
    return plan;
  }
  const { tag, commit, notes, latest } = plan;
  const what = plan.action === 'release' ? `the Release of the existing tag ${tag}` : `the tag ${tag} and its Release`;
  if (dryRun) {
    log(`Dry run: would create ${what}, on ${commit}${latest ? '' : ', not marked as latest'}, with this text:\n\n${notes}`);
    return plan;
  }
  // The tag first and on its own. `gh release create --target` would do both, but GitHub refuses it to the job
  // token when the workflow files changed after that commit; --verify-tag keeps gh from tagging main's head.
  if (plan.action === 'tag-and-release') createTag(plan, gh);
  const args = ['release', 'create', tag, '--verify-tag', '--title', tag, '--notes-file', '-'];
  gh(latest ? args : [...args, '--latest=false'], notes);
  log(`Created ${what}, on ${commit}.`);
  return plan;
}

// realpath: through a symlinked folder the two would differ, and the script would do nothing and exit 0.
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  try {
    // A mistyped --dry-run must not publish.
    if (args.some((a) => a !== '--dry-run')) throw new Error('usage: node scripts/release.mjs [--dry-run]');
    release({
      git: (...a) => run('git', a),
      gh: (a, input) => run('gh', a, { input }),
      dryRun: args.includes('--dry-run'),
    });
  } catch (e) {
    console.error(`Release: ${e.message}`);
    process.exitCode = 1;
  }
}
