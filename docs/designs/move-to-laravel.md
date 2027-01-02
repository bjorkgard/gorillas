# Move the game to Laravel on Forge, at gorillas.natcraft.studio

## ELI5

Yes, it is possible. Today Cloudflare does two jobs: it shows the game page, and it runs the relay, the small server that passes messages between two online players.

A Laravel app takes over both jobs, on your own server managed by Forge. The game itself stays the JavaScript it is: it runs in the player's browser, and no PHP could replace that part.

The new relay is a Laravel command that stays running on the server. It speaks exactly the same language as the old one, so the code for online play in the game does not change.

Both addresses work side by side while you test the new one. Only when the new one is proven does the old address change to a page that says "Gorillas has moved to gorillas.natcraft.studio".

A few steps are yours, because they need your accounts: the DNS record, the Forge site and one secret on GitHub.

## Before → after

| | Before | After |
|---|---|---|
| Address | gorillas-relay.bjorkgard.workers.dev | gorillas.natcraft.studio |
| The page | Served by Cloudflare | Served by Laravel |
| Online play | Cloudflare Durable Object | `php artisan relay:serve`, kept running by Forge |
| A merge to `main` | GitHub tests, then deploys to Cloudflare | GitHub tests, then tells Forge to deploy |
| The old address | The game | A page with a link to the new address |
| The game from disk, the bot, tournaments | Work | Work, unchanged |

## Why it matters

The game gets a proper address under your own domain, and a PHP backend where accounts or high scores could be added later. Players notice no other difference.

## What caused this work

You asked whether the game can be upgraded to Laravel and deployed on Forge, and for a task list that includes a page saying the game has moved.

Tested on 2027-01-01 with a throwaway Laravel 13 app outside this repository:

- A PHP relay of about 100 lines passed all 14 of the existing relay tests that cover the message passing. The tests were changed only in how they start the server, the name of the address header, and a wait that only Cloudflare's limiter needs.
- It also worked through nginx, the web server Forge uses. Refusals kept their reason codes, and a faked address header did not get round the connection limit.
- Laravel served the built game byte for byte, with no cookie, and answered a repeat visit with "not changed" (304).

Not tested: a real Forge server, `wss://` with a certificate, or a complete match in two browsers through the PHP relay.

## Big decisions

1. **How online play works.** Pick: our own small relay command, built on the `amphp/websocket-server` package. Laravel's own package, Reverb, is the better known choice, but it has no idea of "one host and one guest per code". It would mean rewriting the connection code in the game, adding sign-in for guests, and redoing the tests. The relay command needs none of that.
2. **Keep the game as one file that also opens from disk.** Pick: yes. Laravel serves that file instead of a Blade page, so nothing the game can do today is lost.
3. **The old address shows a page with a button, and does not send people on by itself.** Pick: a page, as you asked. An automatic redirect would hide the news that the address has changed.
4. **A deploy restarts the relay and ends online matches in progress.** Pick: accept it. Those players see "The connection was lost", and a host who is still waiting reconnects with the same code. Cloudflare was gentler. Avoiding it means keeping an old and a new relay alive at once, which is a lot of machinery for a small game.
5. **Use no database.** Pick: none. Nothing is stored today.
6. `Bigger outcome (recommended off): online high scores and match history under player names. Takes a database, some form of player identity, and the server checking results instead of trusting browsers.`

## Implementation plan

The problem is that both the page and the relay are tied to Cloudflare. The one idea is to keep the relay's protocol identical, so the game only needs a new address. Added: a Laravel skeleton in the main folder, one command with one class for the rooms, one route, and a new deploy workflow. Deleted at the end: the Cloudflare relay and its packages. There are three pull requests, so that the old address keeps working until the new one is proven.

### TODO, task for task

**Before starting**

- [x] 1. Start from `main` as it is then, in a separate work folder. The Modern graphics pull request and the unfinished landmark work are not part of this: you merge them when you think they are ready, before or after. Each merge that raises `VERSION` also publishes a release.
- [x] 2. You: have a server in Forge with PHP 8.4 or later and Node.js 22.12 or later, or create one. A new server costs money each month.
- [x] 3. You: at one.com, add an A record for `gorillas.natcraft.studio` that points to the server. There is no record today.

**Pull request 1: the game on Laravel** (branch `feat/laravel`)

- [x] 4. Add Laravel 13 to the main folder: `artisan`, `composer.json`, `app/`, `bootstrap/`, `config/`, `routes/`, `storage/`, `tests/`, `public/index.php`. Leave out its frontend files, migrations, models and queue setup. Merge `.gitignore` and `.env.example` by hand. Use the file drivers for cache and sessions.
- [x] 5. `vite.config.ts`: set `build.copyPublicDir` to `false`, so that Laravel's `public/` is not copied into `dist/`. The icons and `og.png` stay in `public/`, where nginx serves them.
- [x] 6. `routes/web.php`: `/` returns `dist/index.html` with `Cache-Control: no-cache` and a 304 for repeat visits. Without the `web` middleware, so that the game still sets no cookie but its own.
- [x] 7. `composer require amphp/websocket-server`. Add `app/Console/Commands/ServeRelay.php` (starts and stops the server on 127.0.0.1) and `app/Relay/Rooms.php` (the rules from `relay/src/worker.ts`).
- [x] 8. Two protections that Cloudflare gave for free: at most 500 connections at once, and forgetting addresses after a minute so that memory does not grow.
- [x] 9. Copy `relay/test.mjs` to `tests/relay.test.mjs`, started with `php artisan relay:serve`. Add a test for the 500 limit, with the limit set low. Add a test with two matches at the same time: messages never cross, and closing and reusing one code leaves the other match alone. Move the three tests about the page and its icons out of `relay/test.mjs`, as they expect icons in `dist/`. PHP feature tests take over the page: no cookie, 304, an invite link gives the same page. The icons and `og.png` are checked over HTTP on the new site, as nginx serves them.
- [x] 10. `index.html`: new address in `og:image`, and the notice in the online form no longer says that Cloudflare handles names and throws, but the game's own server. Look at what nginx logs on the server (addresses, invite codes, room codes) and for how long, and say so in the README. README: new setup and development steps. `CHANGELOG.md` and `VERSION`: the next number, which also publishes a release.
- [x] 11. `.github/workflows/deploy.yml`: set `VITE_RELAY` to `wss://gorillas.natcraft.studio`. Install PHP and Node, build first, then run the game, page and relay tests (the relay tests by name, as `npm test` does not include them). Call the Forge deploy hook with the exact commit that was tested. Wait until `/deployed.txt` on the site shows that commit, which the deploy script writes last, after the relay has restarted. Only then compare the live page and check that the relay answers a guest without a host with 4004. The release job runs after all of this.
- [x] 12. Play a whole online match in two browsers on this computer, through nginx.

**On Forge** (you, or me with your go-ahead for each step)

- [x] 13. Create the site `gorillas.natcraft.studio` from the GitHub repository, with zero-downtime deployment, and branch `feat/laravel` for now. Turn **off** "Push to deploy", or Forge deploys before the tests have run.
- [x] 14. Environment: `APP_ENV=production`, `APP_DEBUG=false`, an `APP_KEY`, and `VITE_RELAY=wss://gorillas.natcraft.studio`.
- [x] 15. Deploy script: see below. For the first deploy, leave out the restart line, as there is no relay process yet. Deploy once.
- [x] 16. Background process: `php artisan relay:serve`, run in the site's `current` folder, one process only. Put its number in the restart line and deploy again. Check that the relay now runs from the new release.
- [x] 17. Nginx: add the `/room/` block below. Then request the Let's Encrypt certificate.
- [ ] 18. Copy the deploy hook address to GitHub as the secret `FORGE_DEPLOY_HOOK`, in the `production` environment that only `main` can use.

**Try it, then go live**

- [ ] 19. On the real address: play the bot, play an online match on two different networks, copy an invite link and check that it opens the new address and joins the game, check the picture of a shared link, and restart the relay during a match. Also make the relay restart fail once, and check that the workflow reports it and publishes no release.
- [ ] 20. Switch the Forge site to `main`, then merge pull request 1. From now on merges deploy to Forge. The old address still has the old game.

**Pull request 2: the page that says the game has moved**

- [ ] 21. Add `relay/moved/index.html`: the Gorillas title, "Gorillas has moved", the new address as a large link, and one line for people with an old invite link: "Invited to a game? Ask your friend to open gorillas.natcraft.studio, create a new game there and send you that link". A new link from an old tab would lead back here. Plain HTML in the game's colors, readable without JavaScript. It has the game's title and picture for shared links, and a canonical link to the new address.
- [ ] 22. `relay/wrangler.jsonc`: serve `./moved` instead of `../dist`. Keep the relay itself, so that matches already in progress can finish. Update its tests: the page names the new address, also with `?join=`.
- [ ] 23. Merge, then with your go-ahead deploy it once from `relay/`. Check the old address in a browser, with and without `?join=ABC29`, and follow the page's advice with a host who still has the old game open.

**Pull request 3: clean up, at least a day later**

- [ ] 24. Remove the `Room` class from the worker, with the deletion step Cloudflare requires, and delete the relay code, its tests and the rate limit. What stays in the folder is the page and its settings; rename it to `moved/`.
- [ ] 25. Deploy once more with your go-ahead, then delete the Cloudflare secrets from GitHub. Keep the Cloudflare account and the worker, as they show the page.
- [ ] 26. Change the GitHub repository's website link, which is the old address today.

### Forge settings

Deploy script, after Forge's own line that creates the release:

```bash
set -e
if [ "${FORGE_MANUAL_DEPLOY:-}" = 1 ]; then echo "Use Run workflow on GitHub: it tests the commit first."; exit 1; fi
cd $FORGE_RELEASE_DIRECTORY
git fetch origin "$FORGE_DEPLOY_COMMIT"           # the commit GitHub tested, not the newest
git checkout --detach "$FORGE_DEPLOY_COMMIT"
$FORGE_COMPOSER install --no-dev --no-interaction --prefer-dist --optimize-autoloader
npm ci
npm run build
$FORGE_PHP artisan config:cache
$ACTIVATE_RELEASE()
sudo supervisorctl restart daemon-<id>:*
echo "$FORGE_DEPLOY_COMMIT" > public/deployed.txt   # last: says that everything above worked
```

The commit comes from the deploy hook's `forge_deploy_commit` parameter. The script refuses a deploy started by hand in Forge, before anything is activated; use "Run workflow" on GitHub instead. For the first deploys from the branch, open the hook with the branch's commit.

Nginx, inside the site's `server` block:

```nginx
location /room/ {
    proxy_pass http://127.0.0.1:8090;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_read_timeout 120s;
}
```

`X-Real-IP` is overwritten here, and the relay listens only on 127.0.0.1, so a visitor cannot pretend to have another address.

### What can fail

| Failure | What happens |
|---|---|
| A test fails | Forge is never called, the old version stays up |
| The build fails on the server | The release is not activated, the old version stays up, and the workflow reports that the live page is not the new one |
| The relay crashes | Forge's process manager starts it again. Matches in progress end, all other ways to play still work |
| The relay does not start after a deploy | `deployed.txt` is never written, or the 4004 check fails. GitHub reports it and publishes no release |
| Two merges close together | Each run deploys the commit it tested, one run at a time |
| Too many connections | New ones are refused and the game says that the relay could not be reached. Without the limit, PHP's standard event loop fails for everyone at about 1,000 |
| Someone has an old invite link | The moved page tells them to have the host start a new game at the new address |
| Someone saved the game file to disk | Everything but online play works after pull request 3. They need to download it again |
| The server is down | The game is down. On Cloudflare this was very unlikely |

### What people see

The moved page shows, from the top: the title, the sentence, the link. It has no loading state and needs no script. The link is a real link with visible focus and is first in the tab order. The Graphics choice does not follow to the new address, as it is a cookie of the old one; new visitors see Modern.

### Tests

The 14 relay tests, the limit test and the test with two matches run against the PHP relay. PHP feature tests cover the page. The existing game tests are unchanged. Two things are checked by hand: a full match in two browsers, and the real address before the switch.

### Prior art & build-vs-reuse

**Q1, what exists:** the relay protocol and its tests in `relay/`. Outside: Laravel Reverb, which Forge can turn on with a switch, and `amphp/websocket-server`.

**Q2, each candidate:** `amphp/websocket-server`: reuse, MIT, changes pushed in December 2026, installs with Laravel 13. Reverb: skip, MIT and well kept, but made for channels and not for rooms with a host and a guest. Laravel Octane: skip, it solves speed, which is no problem here.

**Q3, strongest evidence against:** Reverb is supported by Laravel and Forge, and our own relay is about 100 lines that you maintain. The existing tests are what makes that acceptable.

**Q4, what the research changed:**

| Decision | Changed (yes/no) | Origin | Note |
|---|---|---|---|
| Own relay instead of Reverb | yes | internal peer/code audit | The same tests pass and the game code is unchanged |
| Turn off "Push to deploy" | yes | external primary source | Forge turns it on for new sites |
| Restart the relay after the release is activated | yes | external primary source | Forge's documentation gives the order |
| Limit of 500 connections | yes | internal peer/code audit | The standard event loop uses `stream_select` |

External decision shifts: 2

**Q5, where it stopped:** one pass over the repository, the documentation of Forge and Reverb, and a working test. Invariance check: would another pass flip a disposition, license constraint or architectural fork? no, because the relay was proven by running it.

| Candidate | Kind | Claim Status | URL | HTTP | Cited As Spec | API Fields |
|---|---|---|---|---|---|---|
| Forge deployments | spec_or_doc | verified_live | https://laravel.com/forge/docs/sites/deployments | 200 | yes | - |
| Forge and Laravel | spec_or_doc | verified_live | https://laravel.com/forge/docs/sites/laravel | 200 | yes | - |
| amphp/websocket-server | repo_license | verified_live | https://github.com/amphp/websocket-server | 200 | no | default_branch=4.x license.spdx_id=MIT |
| laravel/reverb | repo_license | verified_live | https://github.com/laravel/reverb | 200 | no | default_branch=main license.spdx_id=MIT |
| Removing a Durable Object class | spec_or_doc | verified_live | https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/ | 200 | yes | - |

### Alternatives

- **Stay on Cloudflare and only add the new domain.** Much less work and no server to look after, but it needs the domain's DNS at Cloudflare, and it is not what you asked for.
- **Laravel for the page, Cloudflare for the relay.** Half the work, but two places to deploy to and the move is not complete.
- **Laravel Reverb.** See decision 1.
- **Keep the Node relay on Forge.** Forge can run it, but then Laravel does nothing for online play.

### Trade-offs

- You get a server to pay for and keep updated. Cloudflare needed neither.
- Players far from the server wait a little longer for the page and the other player's throws.
- One relay process on one server: no spare if it fails.
- Each deploy ends online matches in progress.

### What can't be undone

- Removing the `Room` class in pull request 3 deletes its storage for good. Nothing is stored in it, and the old relay could be deployed again as new.
- Once people use and share the new address, going back means a second "we have moved" page.
- Money spent on a new server, if you need one.

### What's still uncertain

- Whether you already have a Forge server with room for this, and which PHP version it runs.
- Whether Forge's server builds exactly the same file as GitHub, byte for byte. The live check depends on it. If not, the check compares the version and the commit instead.
- Whether the release folder lets the deploy script fetch one exact commit. If not, the script compares commits and stops when they differ.
- Whether a small server has enough memory to build the game. If not, GitHub builds it and sends the file.

## Review record

- F1: fixed: the move starts from `main`, and the graphics release is a separate decision
- F2: fixed: the workflow builds before the tests, runs the relay tests by name, and the old page tests are retired in the first pull request
- F3: fixed: GitHub's build gets the new relay address, and the invite link is checked on the real site
- F4: fixed: the tested commit is sent to Forge and the deploy script checks out exactly that one
- F5: fixed: the deploy script writes the commit last, and the workflow waits for it before the live checks and the release
- F6: fixed: the first deploy has no restart line, and a second deploy proves the restart
- F7: fixed: a test with two matches at the same time
- F8: fixed: the moved page tells invited players that the host must start a new game at the new address
- F9: fixed: the notice in the online form changes, and what the server logs is checked and described
