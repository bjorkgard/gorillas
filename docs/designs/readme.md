# A README that shows the game, plus GitHub About text and topics

## ELI5

The GitHub page for this game is almost empty: the README is one word, and the About box has nothing in it. This plan writes a README that says what the game is, shows three pictures taken from the real game, and explains how to play. It also says how to build and run it. Then it fills in the About text and adds topics (GitHub's name for tags on a project), so people can find the game. No game code changes. The pictures come from the built game running in Chrome, so they show exactly what players see. A trial run has already produced usable pictures.

## Before → after

- README: the single line `# gorillas` → what it is, three pictures, how to play, ways to play, run and build, how online play is set up.
- About text: empty → "A browser remake of the 1991 QBasic game Gorillas: 3D New York, exploding stones, a bot, online play and tournaments."
- Topics: none → `game`, `browser-game`, `gorillas`, `qbasic`, `retro-game`, `artillery-game`, `threejs`, `typescript`, `webgl`, `cloudflare-workers`.

## Why it matters

The repository is public. A visitor cannot tell today what it is or how to play it.

## What caused this work

The owner asked for it, right after the first version was merged to `main`.

## Big decisions

1. **How it reaches GitHub.** Pick: a new branch `docs/readme`, pushed as a pull request that the owner merges. Why: GitHub shows the README from `main`, so a commit that stays on this computer changes nothing there. Other choice: commit locally only, no push.
2. **Link to the playable game.** Pick: leave it out, and say in the README that you build the game yourself. The relay already serves the game on a public address, so a "Play now" link in the README and the About box is possible. The cost: that address runs on Cloudflare's free plan (100,000 requests a day), and a public link sends strangers to it. When the limit is reached, online play stops for everyone that day.
3. **Meaning of "tags".** Pick: GitHub topics, because they sit next to the About text. Git version tags are not touched.
4. **Bigger outcome (recommended off):** people play from the GitHub page with one click. It takes choice 2 turned on, or hosting the file on GitHub Pages so that only online play uses the relay.

## Implementation plan

The README has no content and the About box is empty. The one idea is to describe the game from its own code and show it with real screenshots. The parts added are README text, three PNG files in `docs/images/`, and two GitHub settings. The screenshot script is a throwaway and is not added to the repository. Nothing can be deleted.

Files:

- `README.md`: replaced.
- `docs/images/home.png`, `throw.png`, `victory.png`: new, 1280×720, about 80 kB each.
- This plan, `docs/designs/readme.md`, beside the existing design.

Steps:

1. Make a git worktree on branch `docs/readme` from `origin/main`. Uncommitted `CHANGELOG.md` and `VERSION` from other work are in the main folder, and stay untouched.
2. Build the game from that commit and take the pictures in headless Chrome: home page at night, a stone in flight by day, and the winner's dance with fireworks. Clock and random numbers are fixed; player names are made up. Look at each picture before using it.
3. Write the README in this order: title and one-sentence description, home picture, How to play, throw picture, Ways to play, victory picture, Run it, Online play, Development.
4. Check every statement in the README against the code:
   - Angle 0 to 90 degrees: 0 points at the opponent, 90 straight up. Velocity 1 to 100 m/s. One decimal allowed.
   - Type the angle, press Enter, type the velocity, then press Enter or click Throw. Players alternate throws within a round, and take turns starting each new round, whoever scored.
   - Wind is up to 15 m/s either way and is new each round. The bar at the top, clouds, paper and flag show it.
   - Only a direct hit on a gorilla scores. Hitting yourself gives the opponent the point.
   - A hit ends the round and a new city appears. Holes stay until then.
   - First to 1 to 10 hits wins, 3 by default.
   - Bot, two players on one computer, online with a five-character code, tournament for 3 to 12 players.
   - Made for desktop browsers with WebGL 2.
   - Node 24 or later; `npm install`, `npm run dev`, `npm run build`, `npm test`. `dist/index.html` opens straight from disk.
   - Online play needs a relay. Without one, everything else works. To set it up: run `npm install` in `relay/` too, sign in to Cloudflare, and run `npm run deploy` there. Copy `.env.example` to `.env` in the main folder and set `VITE_RELAY=wss://<host>` with no slash at the end. The address is built into the game, so it must be set before building; if the first deploy is what gives you the host name, set it and deploy again.
5. Commit, push and open the pull request.
6. Set the About text and topics with `gh repo edit`, then read them back.

What can fail:

- A picture shows an empty or half-drawn scene: looking at each one catches it; take it again.
- A picture path is wrong: check that every linked file exists, and open the README on the branch on GitHub.
- `gh repo edit` is refused: the account has admin rights, so this is unlikely; report the error and leave the setting.

Tests: no code changes, so no new automated tests. The checks are: every local README command is run from a fresh install, `npm run check` is run in `relay/` against a local server, `npm run deploy` is **not** run (it would replace the live game with a build that has no relay address), every image link resolves, each rule is compared with the code, and the GitHub settings are read back.

### Alternatives

- Draw or generate artwork: rejected, the owner asked for images from the game.
- An animated GIF of a throw: shows more, but is several times larger than a picture and keeps moving while people read. Optional, recommended off.
- Keep the screenshot script in the repository: rejected, another part to maintain for three pictures.

### Trade-offs

The pictures go out of date if the look of the game changes, and must then be taken again by hand.

### What can't be undone

Nothing serious: README, About text and topics can be changed back at any time. The repository is public, so what was published may have been copied. It holds no private data: the relay address stays out unless the owner picks the link.

### What's still uncertain

- The victory picture has not been tried yet; home and match pictures have.
- There is no licence file, so the README says nothing about reuse. That is the owner's choice and not part of this work.

## Review record

- F1: fixed: `npm run deploy` is never run as a check; the relay is checked with its local `npm run check`
- F2: fixed: the README covers the separate install in `relay/`, Cloudflare sign-in, `.env`, and setting the address before building
- F3: fixed: turn order says players alternate within a round and take turns starting rounds
- F4: fixed: the exact key sequence is given
- F5: fixed: the requirement is WebGL 2
