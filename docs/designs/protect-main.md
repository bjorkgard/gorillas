# Protect main and require the owner's OK on other people's pull requests

## ELI5

Today nothing guards `main` on GitHub. Anyone with write access can push straight to it, rewrite its history or delete it. Right now only you have write access, so strangers can already open pull requests but never merge them.

This adds two GitHub rules. The first says every change to `main` must come through a pull request, and nobody may delete `main` or rewrite its history. It applies to you too. The second says a pull request needs your approval before it can merge. You are exempt from the second rule, so your own pull requests merge as they do today.

One small file, `.github/CODEOWNERS`, tells GitHub that "approval" means yours and not just anyone's.

## Before → after

| Situation | Before | After |
|---|---|---|
| You push straight to `main` | Works | Refused, open a pull request |
| Anyone force-pushes or deletes `main` | Works with write access | Refused |
| You merge your own pull request | Works | Works, no extra step |
| A stranger opens a pull request | Only you can merge | Only you can merge, and you are asked to review |
| A future collaborator merges a pull request | Works without you | Blocked until you approve |
| A collaborator adds commits after you approved | Merges without you | Approval is cancelled, you approve again |

## Why it matters

The repository is public. The day you invite a collaborator, nothing would stop them from changing `main` without you. It also stops a mistaken push or force-push from your own machine or from a coding agent using your account.

## What caused this work

You asked to protect `main` and to confirm every pull request that is not your own.

Checked on 2027-01-01: `main` has no branch protection, the repository has no rulesets, `bjorkgard` is the only collaborator, both earlier pull requests are yours, and there are no GitHub Actions workflows.

## Big decisions

1. **Your own pull requests merge with no extra step.** Pick: yes, by making you exempt from the approval rule only. GitHub does not let authors approve their own pull requests, so without an exemption you would be locked out. The other way is to make you tick "bypass rules" (or pass `--admin`) on every merge.
2. **The pull-request-only rule applies to you too.** Pick: yes. It is what "protect main" means, and your last two changes already went through pull requests.
3. **Approval must come from you.** Pick: yes, with `CODEOWNERS`. Without it, one collaborator could approve another collaborator's work.
4. **Bigger outcome (recommended off):** run the tests automatically on each pull request and block merging when they fail. It takes a GitHub Actions workflow and one more rule. You did not ask for it, and it can be added later without redoing this.

## Implementation plan

`main` is open and the owner wants a say in every outside change. GitHub's built-in rulesets do this with no code. Two rulesets are added because the owner should be exempt from one and not the other. One new file, `.github/CODEOWNERS`, names the owner. Nothing can be deleted, since no protection exists today.

**Files**

- `.github/CODEOWNERS`, one line: `* @bjorkgard`
- `docs/designs/protect-main.md`, this plan

No `VERSION` or `CHANGELOG.md` change: that changelog covers the game, and the game does not change.

**Steps**

1. On a branch `protect-main`, commit both files.
2. Create ruleset "Protect main" on the default branch, enforcement active, no bypass: rules `deletion`, `non_fast_forward`, and `pull_request` with 0 required approvals.
3. Create ruleset "Owner approves pull requests" on the default branch, enforcement active: rule `pull_request` with 1 required approval, `require_code_owner_review` on, `dismiss_stale_reviews_on_push` on, the remaining required settings off. Bypass list: the user `bjorkgard`, mode `exempt`.
4. Run the tests below, which include opening and merging the pull request for step 1.
5. Delete the merged branch locally and on GitHub, and sync `main`.

**What can fail**

- GitHub refuses a single user in the bypass list on a personal repository: use the repository admin role instead. On a personal repository only the owner is admin, so the effect is the same.
- `exempt` is refused or does not let the owner merge normally: use mode `pull_request`, which adds the "bypass rules" tick, and tell the owner.
- A rule turns out wrong: the owner can turn off or delete a ruleset under Settings, Rules. No rule can lock the owner out of settings.

**Tests**

1. Push a new empty commit straight to `main` from a temporary branch, after test 2 has merged. Expected: refused by GitHub. If it lands, report it, fix the rule and retry with a fresh empty commit.
2. Open the pull request and merge it normally, without `--admin`. Expected: it merges. This runs first.
3. Read both rulesets back from GitHub and compare every setting with this plan.
4. Ask GitHub whether `CODEOWNERS` has errors (`/codeowners/errors`). Expected: none.
5. Read `.github/CODEOWNERS` from `main` on GitHub. Expected: it exists and its only rule is `* @bjorkgard`.

### Prior art & build-vs-reuse

GitHub's own rulesets and code owners cover the whole request, so nothing is built. Checked in GitHub's documentation on creating rulesets, available rules, the rules REST API and code owners. It states that `exempt` skips the rules for that actor, that the "pull requests only" bypass still requires a pull request, and that code owners are read from the base branch and need write access. It does not state whether a free personal repository can use rulesets; this public repository answered the rulesets request with an empty list and no plan error.

### Alternatives

- **One ruleset with a "pull requests only" bypass for the owner.** One part fewer, but every own merge needs an extra tick or `--admin`, which makes bypassing a habit.
- **Classic branch protection.** One setting with "administrators can bypass" switched on also lets the owner push straight to `main`, so it protects less.
- **Do nothing but stay the only collaborator.** Already stops strangers from merging, but leaves `main` open to mistaken pushes and to future collaborators.

### Trade-offs

- Even a one-word fix from you needs a pull request.
- When you merge someone else's pull request, pressing merge counts as your confirmation. GitHub will not also demand a written approval from you, because you are exempt. The exemption follows whoever presses merge, not who opened the pull request.
- A coding agent using your account looks like you to GitHub, so it could merge someone else's pull request without a stop. Agents must ask you before merging another person's work; GitHub cannot enforce that here.
- A pull request opened through your account, for example by a coding agent, counts as yours.

### What can't be undone

Nothing: both rulesets can be switched off or deleted in settings at any time, and the file can be removed with a pull request. No data is deleted and no access is widened.

### What's still uncertain

- Blocking another person's merge cannot be tried for real, because there is no second account with write access. The settings are read back and compared instead.
- GitHub's documentation describes `exempt` as "rules will not be run for that actor" but does not show this exact setup. Test 2 settles it.

## Review record

- F1: fixed: added test 5, which reads CODEOWNERS from main and checks its only rule is @bjorkgard
- F2: fixed: trade-offs now say the exemption follows whoever merges, and that agents must ask before merging another person's work
- F3: fixed: the owner merge runs first, then the direct push is tried with a fresh empty commit
