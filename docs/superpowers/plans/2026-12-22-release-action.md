# Reliable CI and automatic GitHub Release (deploy improvement, step 1)

Status: ready
Branch: `ci/release-action` (from `main` at 7a54ee2)

## Goal

Make a green CI mean something and publish each version by itself, as the first step to let other people collaborate. The author (2026-12-22): "pode começar pelo teste instável e a action de Release".

Today a UI test fails now and then on CI (run 50540232388 on macOS, run 50772889469 on Ubuntu), and tags are made by hand: 3 of the 13 versions from 0.11.4 to 0.11.16 have one, and there is no GitHub Release.

Out of scope: pull requests without `plugin/dist`, `CONTRIBUTING.md`, branch protection, a stable channel, tags for old versions, any change in what the plugin does.

## Acceptance criteria

| # | A person can check that… | Checked by |
|---|---|---|
| A1 | The cause of the failure in "a fresh install shows no card; the settings link opens the whole history" is known and shown by making it fail on purpose | F1 report |
| A2 | With the fix, the test passes under that same forced condition and in repeated runs, and still fails if the app stops saving the version | F1: forced condition, repeated runs, mutation |
| A3 | After a push to `main` with every CI job green, a version without a Release gets the tag `vX.Y.Z` on its `build:` commit and a Release with its changelog text | Unit tests, dry run on this repo's history, then live after the first push |
| A4 | Commits after the `build:` commit (docs) do not move the tag; a push without a new version, or a second run, changes nothing | Unit tests, dry run |
| A5 | Several versions in one push: one Release, for the current version, whose text also has the entries of the versions since the last Release (since the last tag while there is no Release at all) | Unit tests, dry run |
| A6 | A red or cancelled job, a pull request or another branch never releases | Workflow conditions, review |
| A7 | A tag that already exists is never moved; if it points at another commit the job fails with a clear message. A tag on the right commit without a Release gets its Release | Unit tests |
| A8 | The docs say that pushing a new version to `main` publishes a public tag and Release, and what to do when macOS jobs are cancelled for lack of runners | Review |

## Decisions

- A `release` job inside `ci.yml` with `needs` on every other job, not a separate `workflow_run` workflow: pull request runs cannot reach the write token, and the gate is visible in one place (coordinator).
- `contents: write` only on that job; no `npm ci` and no new third-party action in it; it uses the runner's `gh` (coordinator).
- macOS stays required for a Release for now. When GitHub has no runners, re-run the cancelled jobs: the `release` job runs after them (coordinator; F2 confirms in GitHub's docs).
- Versions 0.11.6 to 0.11.13 get no tag now; the author decides later (coordinator).
- No version bump and no CHANGELOG entry: nothing in `plugin/dist` changes (coordinator).
- If F1 finds that the bug is in the app and not in the test, it stops and reports (coordinator).

## Model

None.

## Contract between fronts

None: the fronts are independent.

## Fronts

| Front | Delivers | Owns (paths) | Depends on | Covers |
|---|---|---|---|---|
| F1 | The unstable test fixed at its cause | `ui/src/App.test.tsx` | none | A1, A2 |
| F2 | The release script, its tests, the CI job and the docs | `scripts/release.mjs`, `test/core/release.test.ts`, `.github/workflows/ci.yml`, `README.md`, `README.pt-BR.md`, `docs/testing/release-checklist.md`, `CLAUDE.md` | none | A3 to A8 |

Shared files (`docs/backlog.md`, this plan): owner coordinator. `plugin/dist`, `package.json`, `CHANGELOG.md`: nobody.

## Test strategy

The risk is a wrong or repeated publication, so the decision (what to tag, where, with which text) is a pure function with unit tests, and the script has a dry run that only reads. The real publication can only be seen after the workflow is on GitHub.

## Delivery

Merging into the local `main` publishes nothing. **From the first push to GitHub with this job, a push with a new version creates a public tag and Release when CI is green.** Verify on the first push: the `release` job, the tag's commit and the Release text. GitHub may refuse the first tag: its docs do not let the job token publish on a commit whose workflow files differ from `main`, and the `build:` commit of the first version is older than this change to `ci.yml`. The job then fails without publishing: run the command it prints and re-run the job. Go back: revert the job's commit; delete the Release and the tag by hand.

## Log

- 2026-12-22 plan written; F1 and F2 launched.
- 2026-12-22 F1 done (36f27d3): the test asserted before the effect that saves the version; no app bug. F2 done (d90851b to 84d5679).
- 2026-12-22 integrated in 7145a2f: src 1847, ui 1244, build 8 tests pass, type checks clean.
- 2026-12-22 independent review: nothing blocks. Sent to F2: three weak tests (S2 to S4), text since the last Release (N1), a real run only in GitHub Actions (N4), a dry run warning (N5), withdrawing a version in the checklist (N3). Left as is: a wrong tag on a version that already has a Release is not reported (N2).
- 2026-12-22 fixes done (c362afd, 3b7ec66): src 1855, ui 1244, build 8 tests pass, type checks clean. The first src run failed in `test/shared/redact.test.ts` ("stays fast on long runs", 340 ms against a limit of 300 ms on a busy machine; not part of this change); it passed alone and in a second full run. In the backlog.
- 2026-12-22 second review: ready to merge. Open notes: after a manual first tag, re-run the job, or the text of that version can be lost; a hand-made draft Release for the same tag was not tried on GitHub.
