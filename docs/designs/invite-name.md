# A name for the player who opens an invite link

## ELI5

Today a friend who opens an invite link lands straight in the match and is called "Guest". They never get to say who they are.

With this change the link opens a small join page. The code from the link is already filled in and the cursor is in the name field.

The friend types a name and presses Enter or Join. The game connects, and both players see the real name.

If the game is full or gone, the friend sees why on the same page and keeps the name they typed.

The player who created the game does nothing new. The text beside their link now says that the friend types a name first.

## Before → after

| | Before | After |
|---|---|---|
| Opening the link | Connects at once | Shows the join page with the code filled in |
| What the friend does | Nothing | Types a name, presses Enter or Join |
| Name in the match | "Guest" | What they typed, 1 to 16 characters |
| When the seat is taken | When anything opens the page | When the friend presses Join |
| Text beside the host's link | "The game connects when they open it." | "They open it, type a name and join." |

## Why it matters

Scores, turns and the victory screen all show the names, and "Guest wins" says little. There is a second gain: a chat or mail program that opens the link to check it no longer takes the friend's seat.

## What caused this work

The owner asked for it, after version 0.3.0 went live with "Guest" as the only name for a player who comes by link.

## Big decisions

1. **Ask for the name before connecting.** Pick: yes. This replaces the earlier decision that the link connects at once. It costs the friend one step. Connecting first and asking afterwards would need a new kind of message between the players, or would hold the seat while the friend types, and the host gives up on a silent friend after 15 seconds.
2. **Must the friend type a name?** Pick: yes, as everywhere else in the game. The other way is to fill in "Guest" beforehand, so that Enter alone joins. That is faster, but many would then stay "Guest".
3. **Hide "Create a game" on the join page.** Pick: yes, when the page was opened by a link. Otherwise the first yellow button under the name field is "Create", and a friend could start a game of their own by mistake. Back and then "Play online" shows both again.
4. **Version number.** Pick: 0.4.0 with a changelog entry. Merging then also publishes release v0.4.0.
5. **Bigger outcome (recommended off):** remember the last name in the browser, so that a returning player only presses Join. It takes a few lines, but the game stores nothing on the player's computer today, and nobody asked for it.

## Implementation plan

A friend who opens an invite link is connected as "Guest" before they can type anything. The one idea is to stop connecting on opening and use the join form that already exists, with the code filled in. The parts added are an "opened by link" state of the online page, where "Create a game" is hidden and Enter in the name field joins. The automatic connection and the fixed name "Guest" are deleted. The relay, the protocol and the connection code do not change.

**Files**

- `src/main.ts`, last block: keep reading `join` and removing it from the address, then only call `ui.showInvite(invited)`. Remove the `connect('Guest', …)` call and the `hasRelay` import if nothing else uses it.
- `src/ui.ts`:
  - `showInvite(text)` returns nothing. It calls `showOnline()`, hides `#create`, sets `form="join"` on the name field, fills in the code and checks it. A good code leaves the focus in the name field. A bad code shows the normal explanation and moves the focus to the code field.
  - `showOnline()` shows `#create` again and removes the `form` attribute. Do not give `showOnline` a parameter: it is also a click listener and would receive the event.
- `index.html`:
  - One CSS rule, `#create[hidden] + #join { grid-column: 1 / 3; }`, so that the join form uses the full width.
  - The label of the host's link: "Send them this link. They open it, type a name and join."
- `README.md` ("Play online"), `docs/designs/gorillas.md` (the invite link under Online play), `VERSION`, `CHANGELOG.md`. `docs/designs/invite-link.md` stays as the record of the earlier decision.

Why `form="join"`: the name field stands outside both forms because both use it, so Enter in it does nothing today. With the attribute, the browser sends the join form. This needs no key handler.

**Reused:** the join form and its checks (`readName`, `readCode`), its `submit` handler, `connect`, and all messages for a full or unknown game.

**Simpler thing rejected:** only filling in the code and leaving the page as it is. Enter in the name field would do nothing, and "Create" would stand before "Join".

**Steps**

1. Branch `feat/invite-name` from `main`, in a worktree.
2. Make the changes and run all automatic checks.
3. Try it in the browser against a local relay, as listed under Tests.
4. Independent review, then commit. Push and open a pull request only when the owner says so. Merging deploys it.

**What the friend sees**

- First: "Play online", an empty name field with the cursor in it, "Join a game", the code, and Join.
- While connecting: "Connecting…", as today.
- Nothing typed: "1 to 16 characters" at the name field.
- Game full or unknown: the existing message at the code field. Name and code stay.
- Damaged link: what arrived stands in the code field, with the rule for a valid code.

**What can fail**

- The host cancels, or gets a new code, while the friend types: joining says that no game has this code. The friend asks for a new link.
- The friend reloads before joining: the code has left the address, so the home screen appears. They open the link again. Keeping the code in the address would instead bring back an old invitation on every reload after the match.
- The friend presses Enter twice: `connect` already ignores a second attempt while one is running.
- Both players use the same name: allowed online today, and unchanged.
- This copy has no relay address: the existing explanation appears and Back has the focus.

**Tests**

Automatic: `npm test`, `npm run build` and `npm --prefix relay run check`. They cover the name and code rules, the link, the guest's connection and that `/?join=…` serves the game. The project has no automatic tests of the page itself, and adding a browser test tool for this change is not worth a new dependency. The new behavior is therefore checked in a real browser, with a local relay and a build that points to it:

- Create a game, open its link in a second tab: no connection yet, the host still waits, and the cursor is in the name field. Type "Anna" and press Enter: the match starts, and both tabs show "Anna" on the right.
- The same with the Join button.
- Empty name, and 17 characters: the message at the name field, no connection.
- Open the link of a full game, and one with an unknown code: the message at the code field, with the name kept. A new valid code then works.
- Open a link with a broken code: the focus is on the code field.
- From the join page, Back and then "Play online": "Create a game" is back, and Enter in the name field does nothing, as before.
- Reload after the match: the home screen.
- The join page and the waiting screen at 1280 × 720 and 1024 × 600.

### Owner's words

- Owner, 2027-01-01: "a user with the invitation link shall be able to write a name" → does it

### Day one

| Action | Frequency | Source | Feature | Route | First build | Check |
|---|---|---|---|---|---|---|
| Open the link, type a name and join | Every game joined by link | owner words 1 | Join page with the code filled in | `/?join=CODE` | 0.4.0 | Both tabs show the typed name |

### Prior art & build-vs-reuse

- **Q1:** the join form in this project already does all of it. Browsers connect a field to a form elsewhere on the page with the standard `form` attribute.
- **Q2:** reuse both. No outside library is a candidate.
- **Q3:** strongest evidence against: the owner chose a direct connection earlier the same day, and this gives it up.
- **Q4:** nothing changed by outside research. None was done.
- **Q5:** stopped after reading the code.

### Alternatives

- **Connect at once and let the friend change the name during the match:** needs a new message between the players, and old copies of the game would not understand it.
- **Connect at once and hold the seat while the friend types:** the host makes a new code after 15 seconds of silence, and a link checker could still take the seat.
- **Let the host type the friend's name into the link:** the friend would not write it, and the name would travel in the address.
- **A separate page or dialog only for the name:** would repeat the checks and messages that the join form has.

### Trade-offs

- Joining by link takes one more step than in 0.3.0.
- A reload before joining loses the invitation, and the friend must open the link again.
- The page's new behavior has no automatic test.

### What can't be undone

Merging deploys the page and publishes release v0.4.0. A revert brings back "Guest", but the release has then been announced. No data is stored, and links already sent work with both versions.

### What's still uncertain

Nothing about the code: every claim above was checked against it. Not yet seen: how the join page looks in the browser.

## Review record

- gpt-6.3-astra read the whole plan once and raised no points. Afterwards only the "Day one" table was added.
