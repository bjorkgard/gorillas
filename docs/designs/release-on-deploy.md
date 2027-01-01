# Create a GitHub release when a new version is deployed

## ELI5

The game already goes live by itself when a pull request is merged. This adds one more step after that: if the version number is new, GitHub also gets a release for it.

The version number is the one in the file `VERSION`. The release is named after it, for example `v0.2.0`, and its text is what `CHANGELOG.md` says about that version.

Most merges do not change the version number. Then the game is deployed as today and no release is made.

The release is made only after the live page has been checked. If the deploy fails, there is no release.

You do nothing new: raise `VERSION` and write in `CHANGELOG.md`, as you already do.

Version 0.1.0 has a tag but no release. That one is made once by hand, before this change is merged.

## Before → after

| Situation | Before | After |
|---|---|---|
| A merge that raises `VERSION` | Deployed, tag and release made by hand | Deployed, then tag and release are created |
| A merge that leaves `VERSION` alone | Deployed | Deployed, no release |
| The deploy or the live page check fails | Red run | Red run, no release |
| `VERSION` is raised but `CHANGELOG.md` has no text for it | Nobody notices | Deployed, but the run turns red and says what is missing |
| `npm run deploy` from your own computer | No release | No release. To deploy and release what is in `main`, press "Run workflow" on GitHub instead |

## Why it matters

The Releases page shows which versions players have had and what was new in each, and every version gets a tag you can go back to.

## What caused this work

You asked: "when a new version is deployed create a release in GitHub as well".

Checked on 2027-01-01: `.github/workflows/deploy.yml` deploys every merge to `main` and its last run is green. `VERSION` says `0.1.0`. The tag `v0.1.0` was made by hand and is on GitHub, but there are no releases. The unmerged branch `feat/how-to-play` raises `VERSION` to `0.2.0` and has changelog text for it.

## Big decisions

1. **What counts as a new version.** Pick: a number in `VERSION` that has no release yet. Every merge deploys, also one that only changes documents, so a release per deploy would fill the page with releases where the game is the same.
2. **What the release says.** Pick: the text for that version in `CHANGELOG.md`. It is already written for players. GitHub's automatic text would list pull request titles such as "ci: deploy the game when a pull request is merged".
3. **Version 0.1.0 gets its release too.** Pick: yes, made once with one command before the merge, on the existing tag. The workflow then needs no exception for a tag that is older than the deployed commit, and it does not matter which of this change and `feat/how-to-play` is merged first.
4. **Bigger outcome (recommended off):** attach the built `index.html` to each release, so that anyone can download and play any version from disk. It takes handing the built file from the deploy job to the release job, two more steps.

## Implementation plan

Deploys are automatic, but releases are not made at all. The idea is to add a second job to the deploy workflow that runs after a successful deploy and creates the release if it is missing. It uses GitHub's own `gh` command, which is already on GitHub's machines. One job and one output are added. No game or relay code changes, no new dependency, no new secret, and nothing can be deleted.

**Files**

- `.github/workflows/deploy.yml`: the new job, and an output from the deploy job that says which commit it deployed
- `docs/designs/gorillas.md`, the Distribution Plan section: raise `VERSION` with text in `CHANGELOG.md` and the release follows, and `npm run deploy` makes no release but "Run workflow" does
- `docs/designs/release-on-deploy.md`, this plan

No `VERSION` or `CHANGELOG.md` change: they cover the game, and the game does not change.

**The workflow**

In the `deploy` job, above `steps`:

```yaml
    outputs:
      commit: ${{ steps.source.outputs.commit }}
```

and as the first `checkout` step's `id`:

```yaml
      - uses: actions/checkout@v7
        id: source
```

`actions/checkout` already reports the commit it fetched as its `commit` output.

After the `deploy` job:

```yaml
  release:
    needs: deploy
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
      contents: write # creates the tag and the release; kept away from the job that installs packages
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ needs.deploy.outputs.commit }} # main may have moved on since the deploy
      - name: Create a release if this version has none
        run: |
          version=$(cat VERSION)
          if gh release view "v$version"; then exit 0; fi
          awk -v v="$version" '/^## /{p=($2==v);next} p' CHANGELOG.md > notes.md
          if ! grep -q '[^[:space:]]' notes.md; then
            echo "::error::Deployed, but not released: CHANGELOG.md has no text under '## $version'."
            exit 1
          fi
          tags=$(git ls-remote origin "refs/tags/v$version" "refs/tags/v$version^{}")
          tagged=$(echo "$tags" | tail -n 1 | cut -f 1) # the last line is the commit, also for an annotated tag
          if [ -n "$tagged" ] && [ "$tagged" != "$COMMIT" ]; then
            echo "::error::Deployed $COMMIT, but not released: the tag v$version already points at $tagged."
            exit 1
          fi
          gh release create "v$version" --title "v$version" --notes-file notes.md --target "$COMMIT"
        env:
          GH_TOKEN: ${{ github.token }}
          COMMIT: ${{ needs.deploy.outputs.commit }}
```

**Steps**

1. In a new git worktree on branch `release-on-deploy` from `origin/main`, change the files above.
2. Run the tests that come before the merge.
3. Create the missing release: `gh release create v0.1.0 --verify-tag --title v0.1.0 --notes-file <the 0.1.0 text>`. Your approval of this plan covers it.
4. When you ask for it, commit and open the pull request. You merge it.
5. Run the remaining tests, then delete the merged branch and sync `main`.

**What can fail**

- The deploy fails: the release job is skipped.
- `CHANGELOG.md` has no text for the version: the new version is live, the run is red and the message says what to add. Merging the added text deploys again and creates the release.
- GitHub does not answer: the run turns red, or the step tries to create a release that exists and GitHub refuses, so there is never a second one. Press "Re-run failed jobs".
- Two merges close together: the whole run, release included, finishes before the next one starts. If a waiting run is replaced by a newer one and both raised `VERSION`, only the newest number gets a release, which is right, since the other was never deployed.
- An old run is started again: it deploys the newest `main` and looks at that commit's `VERSION`. "Re-run failed jobs" on only the release job uses the commit that was deployed.
- `VERSION` is set back to an older number: that release exists, so nothing happens.
- You deploy from your own computer: that publishes whatever is in your folder, which GitHub cannot see. A version deployed only that way never gets a release. "Run workflow" on `main` is the way to deploy by hand with a release.
- The tag exists already, made by hand: if it points at the deployed commit, the release uses it. If not, nothing is published, the tag is left alone, and the run turns red and names both commits.

**Tests**

1. Before the merge: run `actionlint` on the workflow. Expected: no errors.
2. Before the merge: run the release step's script from the workflow file on this computer, against a small test repository. A stand-in `gh` answers "found" or "not found" as each case needs, and writes down every create command. Expected:
   - a release exists: no create
   - a new version, no tag: exactly one create, with the right tag, only that version's text, and the deployed commit, which in the test differs from the newest commit
   - a tag, plain or annotated, on the deployed commit: one create
   - a tag on another commit: no create, and the message names both commits
   - a version without text, and one with a heading but no text: no create, and the message says what is missing
3. Before the merge: `npm test`, `npm run build` and the relay check still pass.
4. Before the merge: `gh release view v0.1.0` shows the changelog text, and the tag still points at `643e29c`.
5. After the merge: the run is green. If `VERSION` is still 0.1.0, there is still only one release.
6. The first merge that raises `VERSION`, which should be `feat/how-to-play` with 0.2.0: a new tag on the deployed commit, and a release marked as latest. Until then this is reported as not tested.
7. Start the workflow by hand after that. Expected: green, and no second release.

### Prior art & build-vs-reuse

**Q1, what exists:** the deploy workflow, `VERSION`, `CHANGELOG.md` and the tag `v0.1.0`. Outside: the `gh` command, and ready-made tools such as `release-please`, `semantic-release` and `softprops/action-gh-release`.

**Q2, each candidate:** `gh release create`: reuse, GitHub's own and already installed on its machines. `softprops/action-gh-release`: skip, it does what one `gh` line does and would give a third party a token that can write. `release-please` and `semantic-release`: skip, they take over how versions and changelogs are written, which you do by hand. Licenses and upkeep of the skipped ones were not examined.

**Q3, strongest evidence against:** the version and the changelog are still raised by hand, so a forgotten `VERSION` means no release and no warning.

**Q4, what the research changed:**

| Decision | Changed (yes/no) | Origin | Note |
|---|---|---|---|
| Release only when `VERSION` is new | no | internal peer/code audit | Unchanged (justified): every merge deploys, also documents |
| A separate job with the write permission | no | external primary source | Unchanged (justified): GitHub sets permissions per job |
| Refuse a tag on another commit | yes | external primary source | GitHub ignores the target commit when the tag exists, so the wrong code could be published |

External decision shifts: 1

**Q5, where it stopped:** one pass over the repository, GitHub's settings and GitHub's documentation. Invariance check: would another pass flip a disposition, license constraint or architectural fork? no, because the workflow, the version file and the changelog already exist and `gh` covers the rest.

| Candidate | Kind | Claim Status | URL | HTTP | Cited As Spec | API Fields |
|---|---|---|---|---|---|---|
| GitHub REST API, create a release | spec_or_doc | verified_live | https://docs.github.com/en/rest/releases/releases | 200 | yes | - |
| GitHub workflow syntax, permissions per job | spec_or_doc | verified_live | https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax | 200 | yes | - |

### Alternatives

- **A release for every deploy.** Simplest to explain, but each needs an invented number, and most would contain nothing new for players.
- **Start the release from a tag you push.** Common elsewhere, but it adds a step for you, and the release would not depend on the deploy having worked.
- **One more step in the deploy job instead of a second job.** About eight lines shorter, but the token that can write to the repository would then be within reach of every installed npm package.
- **Let the workflow make the 0.1.0 release.** Its tag is older than what is deployed, so the workflow would need an exception for it, and the merge order would matter.
- **Check for the changelog text before the deploy.** It would stop a version without notes from going live, but a missing text is not a reason to hold back a working game.

### Trade-offs

- The workflow may now write to the repository's contents. Only the release job has it, and it installs no packages.
- A run takes some seconds longer.
- Headings in `CHANGELOG.md` must keep the form `## 0.2.0 - date`.
- If you forget to raise `VERSION`, nothing tells you.

### What can't be undone

- A release is public at once, and GitHub may notify people who watch the repository. The release and its tag can be deleted afterwards, but not a notification already sent.

### What's still uncertain

- Creating a brand new tag from the workflow is not tested until 0.2.0 is merged.
- GitHub may refuse the token to tag a commit whose workflow files differ from those on `main`. That could only happen if another merge changes a workflow in the seconds between deploy and release. The run would turn red, and the next deploy would try again.

## Review record

- F1: fixed: an existing tag on another commit than the deployed one now stops the release and names both commits. Instead of an exception for 0.1.0, that release is made once by hand before the merge
- F2: fixed: the plan and the design document say that a deploy from your own computer makes no release, and that "Run workflow" on main is the way to get one
- F3: fixed: 0.1.0 no longer depends on the merge order, because its release is made before the merge
- F4: fixed: the stand-in now answers found or not found, and the tests check the exact create commands, also with a deployed commit that is not the newest
