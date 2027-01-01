# Deploy the game when a pull request is merged, or by pressing a button

## ELI5

Today the game goes live only when you run a command on your own computer. This adds one GitHub workflow that does it for you.

When a pull request is merged into `main`, GitHub runs the tests, builds the game and puts it on Cloudflare, at the address it already has. If a test fails, nothing is deployed and the old version stays up. Afterwards the workflow downloads the live page and checks that it is the one it just built.

You can also start the same workflow yourself with a "Run workflow" button on GitHub, or with one command.

The relay for online play is part of the same Cloudflare project, so it is deployed together with the game, exactly as your command does today.

GitHub needs a key to your Cloudflare account. You create that key and store it yourself, once. Only runs from `main` can use it.

## Before → after

| Situation | Before | After |
|---|---|---|
| A pull request is merged | Nothing happens | Tests, build, deploy, check of the live page |
| You want to deploy now | `npm run deploy` in `relay/` on your computer | The same, or "Run workflow" on GitHub |
| A test fails | Nothing stops a deploy | No deploy, the old version stays up, GitHub reports the failed run |
| Two merges close together | - | One deploy at a time. If several wait, only the newest runs, and it contains the others |
| The address of the relay | Read from your own `.env` | Written in the workflow, still read from `.env` on your computer |

## Why it matters

What players see is always what is in `main`, and a deploy no longer depends on your computer, its `.env` file or your memory.

## What caused this work

You asked for a workflow that deploys the game when a pull request is merged into `main`, and for a manual start.

Checked on 2027-01-01: there are no workflows, secrets or environments on GitHub. The live page at `gorillas-relay.bjorkgard.workers.dev` is byte for byte the local `dist/index.html`. All 120 game tests and 15 relay tests pass. `main` accepts changes only through pull requests.

## Big decisions

1. **Deploy to the Cloudflare address already in use.** Pick: yes. The relay already serves the game there, so there is no new host and no new address.
2. **Run all tests before each deploy.** Pick: yes. It adds about a minute and stops a broken game from going live.
3. **Every merge deploys, also one that only changes documents.** Pick: yes, as you asked. Cloudflare lets a relay room finish or go idle for up to 5 minutes before it switches version, so matches should normally survive.
4. **Keep the Cloudflare key in a GitHub environment that only `main` may use.** Pick: yes. With an ordinary repository secret, a future collaborator could read the key from a branch of their own, without your approval.
5. **Bigger outcome (recommended off):** run the same tests on every pull request and block merging when they fail, so that `main` can always be deployed. It takes one more trigger and one more GitHub rule.

## Implementation plan

Deploying works, but only from one computer. The idea is to run the existing steps on GitHub: test, build, `wrangler deploy`. One workflow file and one GitHub environment are added. No game or relay code changes, no new dependency, and nothing can be deleted, since `npm run deploy` stays useful.

**Files**

- `.github/workflows/deploy.yml`, new
- `docs/designs/gorillas.md`, the Distribution Plan section: deploys happen on merge, how to start one by hand, and that the relay's address is also in the workflow
- `docs/designs/deploy-on-merge.md`, this plan

No `VERSION` or `CHANGELOG.md` change: they cover the game, and the game does not change.

**The workflow**

```yaml
name: Deploy

on:
  push:
    branches: [main] # only a merged pull request can change main
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: deploy-${{ github.ref }} # a run from another branch cannot push out a waiting one from main

jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    environment:
      name: production # holds the Cloudflare secrets, main only
      url: https://gorillas-relay.bjorkgard.workers.dev
    env:
      VITE_RELAY: wss://gorillas-relay.bjorkgard.workers.dev # public: every built page contains it
    steps:
      - uses: actions/checkout@v7
        with:
          ref: main # re-running an old run deploys the newest main, not the old version
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npm ci --prefix relay
      - run: npm test
      - run: npm run build
      - run: npm run check --prefix relay
      - name: Deploy
        working-directory: relay
        run: npx wrangler deploy
        env:
          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}
          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
      - name: Check the live page
        run: |
          for i in $(seq 12); do
            curl -fsS -m 20 "https://gorillas-relay.bjorkgard.workers.dev/?run=$GITHUB_RUN_ID-$i" -o live.html && cmp live.html dist/index.html && exit 0
            sleep 5
          done
          echo "::error::Deployed, but the live page is not the one just built."
          exit 1
```

The build runs before the relay check because one relay test reads the built page. The deploy step calls `wrangler` directly and not `npm run deploy`, which would build again: what was tested is what goes live.

**Steps**

1. Create the GitHub environment `production` and allow only the branch `main`. This comes first: GitHub creates a missing environment by itself, without that limit.
2. You create a Cloudflare token from the template "Edit Cloudflare Workers", limited to your one account, and store two secrets in the environment. An agent must not handle the token.
   - `gh secret set CLOUDFLARE_API_TOKEN --env production`
   - `gh secret set CLOUDFLARE_ACCOUNT_ID --env production`
3. On a branch `deploy-on-merge`, commit the files and open the pull request.
4. You merge it once both secrets are there. That merge is the first real deploy.
5. Run the remaining tests below, then delete the merged branch and sync `main`.

**What can fail**

- A test or the build fails: the deploy step never runs, and the old version stays up.
- A secret is missing, wrong or expired: `wrangler` stops with an authentication error before anything changes. Store a new secret and press "Run workflow".
- The live page does not match within about a minute: the run turns red although the new version may be up. The message says so.
- A bad version goes live: revert the pull request, which deploys again, or, if it is urgent, run `npx wrangler rollback` in `relay/` first. The rollback is only temporary: the bad code is still in `main`, and the next merge of anything publishes it again. So cancel any waiting deploy and merge the revert or fix before anything else.
- An old run is started again with "Re-run jobs": it deploys the newest `main`, so it cannot bring back an old version.
- A commit message contains `[skip ci]`: GitHub starts nothing. Press "Run workflow".

**Tests**

1. Before the merge: run `actionlint` on the workflow, and run its test, build and check commands in a fresh clone with Node 24, ending with `wrangler deploy --dry-run`. Expected: all pass.
2. Read the environment back from GitHub. Expected: only `main` is allowed, and both secret names are listed.
3. Merge the pull request. Expected: one run starts by itself and is green, including the live page check.
4. Start an online match in two tabs, then start the workflow by hand with `gh workflow run deploy.yml --ref main`. Throw during the deploy and again more than 5 minutes after it. Expected: the run is green, and both players are still in the same match with the same score. If the match is cut off, report it to the owner; the deploy itself still counts as working.
5. Start it by hand on another branch. Expected: refused by the environment, and no new deployment in `npx wrangler deployments list`.
6. Re-run the run from test 3 after `main` has moved on, if another merge has happened by then. Expected: it deploys the newest `main`. Otherwise this is reported as not tested.
7. Open the live address and start a new online game in two tabs. Expected: they connect.

### Prior art & build-vs-reuse

**Q1, what exists:** `npm run deploy` in `relay/`, and both test suites. Outside: Cloudflare's documented GitHub Actions setup, Cloudflare's `wrangler-action`, and Cloudflare's own Git integration (Workers Builds).

**Q2, each candidate:** the project's pinned `wrangler`: reuse, already installed and locked. `cloudflare/wrangler-action`: skip, it wraps the same command and adds a third party that sees the token. Workers Builds: skip, see Alternatives. License and upkeep of the skipped ones were not examined.

**Q3, strongest evidence against:** a deploy also updates the relay. Cloudflare says a room still active after 300 seconds is reset and its players are disconnected, and that the delay is best effort. The relay uses connections that survive hibernation, so this should be rare, but it has not been tested with a live match.

**Q4, what the research changed:**

| Decision | Changed (yes/no) | Origin | Note |
|---|---|---|---|
| Deploy on every merge, no filter for documents | yes | external primary source | Deferred code updates keep hibernating connections open |
| Call `wrangler` directly | no | engineering judgment | Unchanged (justified): already a locked dependency |
| Secrets in an environment limited to `main` | no | engineering judgment | Unchanged (justified): GitHub's documentation confirms it is available for public repositories |

External decision shifts: 1

**Q5, where it stopped:** one pass over the repository, GitHub's settings and the documentation of Cloudflare and GitHub. Invariance check: would another pass flip a disposition, license constraint or architectural fork? no, because the deploy command, the host and the trigger are already settled by the repository and the request.

| Candidate | Kind | Claim Status | URL | HTTP | Cited As Spec | API Fields |
|---|---|---|---|---|---|---|
| Durable Objects code updates | spec_or_doc | verified_live | https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/ | 200 | yes | - |
| Cloudflare GitHub Actions guide | spec_or_doc | verified_live | https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/ | 200 | yes | - |
| GitHub deployments and environments | spec_or_doc | verified_live | https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments | 200 | yes | - |
| GitHub workflow syntax | spec_or_doc | verified_live | https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax | 200 | yes | - |

### Alternatives

- **Cloudflare's own Git integration.** No token on GitHub, but the setup lives in Cloudflare's dashboard instead of the repository, and Cloudflare's app gets access to the repository.
- **GitHub Pages for the game.** No Cloudflare token for the page, but a second address, and the relay would still need its own deploy.
- **Trigger on "pull request closed and merged".** Closer to your words, but it runs in the pull request's context. Because `main` only accepts pull requests, a push to `main` is the same event and simpler.

### Trade-offs

- A Cloudflare token that can change Workers in your account is stored at GitHub.
- The relay's address is in two places: the workflow and your `.env`.
- A merge takes a few minutes to go live.
- A long-running active match could be cut off by a deploy, as with a deploy by hand today.

### What can't be undone

- Every merge publishes to players at once. A revert replaces the page, but whoever loaded a bad version has seen it, and an online match cut off by a deploy is lost.
- If the token leaks, someone could change your Workers until you delete the token in Cloudflare. Deleting it stops that, but not what was already done.

### What's still uncertain

- Whether an ongoing match survives a deploy has not been tested, only read in Cloudflare's documentation. Test 4 settles it.
- The workflow has never run. The tests have passed on a Mac, not yet on GitHub's Linux machines.

## Review record

- F1: fixed: runs from main now have their own queue, so a manual run on another branch cannot replace a waiting merge. Only the newest waiting merge runs, which is enough because it contains the earlier ones
- F2: fixed: the workflow always checks out the newest main, so re-running an old run cannot publish an old version
- F3: fixed: rollback is now described as temporary, with cancel waiting deploys and merge a revert or fix first
- F4: fixed: test 4 now keeps a match going during the deploy and past the five-minute window
