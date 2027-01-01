# An invite link for online games

## ELI5

Today the player who creates an online game gets a five-character code and has to explain where to type it. Now they also get a link and a "Copy link" button.

They send the link to a friend. The friend opens it, the game connects by itself, and the match starts. The friend types nothing.

Online, every player needs a name. Someone who comes in by link has not typed one, so they are called "Guest" in that match.

The code stays on the screen and works as before. If the link does not work, for example because the game is already full, the friend sees why and can type a new code.

## Before → after

| | Before | After |
|---|---|---|
| Creating a game | Shows a code | Shows a link with a Copy button, and the code below it |
| Joining | Open the game, Play online, type name and code, Join | Open the link |
| Name of the player who joins | What they typed | "Guest" by link, what they typed by code |
| A full or unknown game | Message at the code field | The same message, also after opening a link |

## Why it matters

Joining takes four steps and needs the game's address as well as the code. One link holds both.

## What caused this work

The owner asked for it: a link that the creator can copy, which contains the code and connects the other player directly on opening.

## Big decisions

1. **What happens with the guest's name.** Pick: connect at once and call them "Guest". Why: you asked for a direct connection, and nothing stores a name from before. The other way is to open the join form with the code filled in, so that the guest types a name and presses Join. That is one more step, but it gives real names, and it avoids a problem: with a direct connection, whatever opens the link first takes the seat and starts the match. That could be a phone, which the game does not support, or a chat or mail program that opens links in a real browser to check them. If that page stays open, the host waits for "Guest" without an end, must leave the match and create a new game.
2. **Where the link points.** Pick: always to the relay's own address, such as `https://gorillas-relay.bjorkgard.workers.dev/?join=ABC29`. Why: the relay already serves the game, and a host who opened the game from disk has no address of their own that a friend could open.
3. **Remove the `og:url` tag from the page.** Pick: yes. It tells apps that the page's real address is the home page without a code. Facebook's documentation says that without the tag it uses the address that was shared. Picture, title and text stay. Not confirmed: whether any app really opens the tag's address instead of the link.
4. **Version number.** Pick: 0.3.0 with a changelog entry, because players get something new. Merging then also publishes release v0.3.0. The online protocol number in `src/net.ts` stays 1, so old and new copies can still play each other.
5. **Bigger outcome (recommended off):** make the game playable on phones, so that a link sent in a chat works where most people open it. It takes a layout for small screens, number entry by touch and performance work on the 3D city.

## Implementation plan

The host can share only a code, and the guest needs the address, a form and a name to use it. The one idea is to put the code in the game's address as `?join=CODE` and, when the page opens with it, do what the Join button already does. The parts added are one small function that builds the link, a link field with a Copy button on the waiting screen, and a few lines at start-up. The relay and the protocol do not change. The connection code gets one fix: an old code disappears from the screen as soon as it is given up. The `og:url` tag can be deleted.

**Files**

- `src/net.ts`: `inviteLink(code, relay = RELAY)` returns the relay's address with `ws` replaced by `http` (so `wss` becomes `https`), plus `/?join=` and the code. It lives here because this is the only file that knows about the relay.
- `src/net.ts`, class `Link`: when a code that the host has seen is given up, because the relay refuses it or 15 s of retries failed, report an empty code at once with "The connection was lost. Making a new code…". Today the old code stays on screen until the relay accepts the new one, so the host could copy a link that no longer works. The path for a silent guest already does this. During a short interruption the code and link stay.
- `index.html`:
  - `#waiting` gets a labelled, read-only link field, a "Copy link" main button beside Cancel, and a status line that screen readers announce. The text becomes: "Send them this link. The game connects when they open it." and, above the code: "Or they enter this code under "Play online"."
  - `#waiting` becomes 640 px wide, like `#online`, so that the whole link is visible.
  - Remove `og:url`.
- `src/ui.ts`:
  - `showWaiting` fills the link field and clears "Link copied". While a new code is being made there is no code: link, copy button and instructions are hidden. If the copy button had the focus, it moves to Cancel.
  - When the waiting screen opens, the focus is on "Copy link" instead of Cancel.
  - Ignore repeated Enter key presses on the waiting screen. The existing guard lasts only until the next frame, so Enter held since Create would otherwise copy, or cancel the game.
  - Copy button: `navigator.clipboard.writeText`, then "Link copied". If the browser refuses or has no clipboard access, select the link and say "Copy the selected link yourself." The result is dropped if the code changed in the meantime.
  - `showInvite(text)`: opens the online screen, puts the text in the code field and returns the valid code, or shows the normal problem at the field and returns null.
- `src/main.ts`: after `ui.showHome()`, read `join` from `location.search`. If it is there, remove it from the address with `history.replaceState`, call `ui.showInvite`, and with a valid code and a relay address call `connect('Guest', undefined, code)`.
- `src/net.test.ts`, `relay/test.mjs`: see Tests.
- `README.md` ("Play online"), `docs/designs/gorillas.md` (Online play), `VERSION`, `CHANGELOG.md`. The README's advice on `og:` tags stays correct for the picture.

**Simpler things rejected, and why**

- No separate "join by link" mode in `Link` or `Online`: the existing guest path does everything.
- No message for changing the name after joining: it would change the protocol.

**Steps**

1. Branch `feat/invite-link` from `main`.
2. Write the automatic tests and see them fail.
3. Make the changes above and run all checks.
4. Try it by hand in two browser tabs against a local relay.
5. Commit. Push and open a pull request only when the owner says so. Merging deploys it.

**What can fail**

- The game is full, gone, or the guest is over the connection limit: the existing messages appear on the online screen with the code still filled in.
- The link was cut off or got an extra character in the chat: the code field shows what arrived and the normal explanation of a valid code.
- The guest reloads or goes back to the home screen: the code is no longer in the address, so the page does not try to join an old game again.
- The relay drops out while the host waits and the host gets a new code: the old link no longer leads to this game. Link and code disappear until the new code works. Then the field shows the new link, "Link copied" disappears, and the existing note says that the code is new.
- Something other than the friend opens the link first: see decision 1. If that page closes, the host sees that the match has ended. If it stays open, it keeps sending signs of life, so the host keeps waiting for "Guest". If the friend reports a full game, the host leaves the match and creates a new one.
- A very old link is opened: it normally says that no game has this code. Codes are random, about 28 million of them, and can be used again, so in rare cases the link joins somebody else's new game. Typing an old code has the same effect today.
- The host runs an old copy from disk and the guest gets the newest page from the relay: the existing version check handles it.
- The browser has no WebGL: the page stops before it connects, so it takes no seat.

**Tests**

Automatic:

- `src/net.test.ts`: `inviteLink` turns `wss://` into `https://` and `ws://` into `http://`, and `readCode` accepts the `join` value read back from the link.
- `src/net.test.ts`: the existing tests for 15 s without the relay and for a code still in use also require that the old code disappears at once and that a code appears again only when the relay accepts it. A short interruption keeps the code.
- `relay/test.mjs`: `/?join=ABC29` serves the game. The preview test requires that `og:url` is absent, instead of its present value.
- `npm test`, `npm run build`, `npm --prefix relay run check`.

By hand, with a local relay and a build that points to it:

- Create a game, copy, open the link in a second tab: the match starts with "Guest" on the right, and a throw from each side arrives.
- Leave the second tab open without throwing, and open the same link in a third tab: "This game already has two players", with the code filled in. Type a name and a new code: joining works. The host can leave the waiting match and create a new game.
- Open a link with an unknown code, and one with a broken code.
- Reload the guest's page after the match: the home screen, no attempt to join.
- Refuse clipboard access: the link is selected and the text says what to do.
- Stop the relay while the host waits: link and button disappear while there is no code, then the new link appears.
- Keyboard only: Enter on Create, then Enter on "Copy link". Then hold Enter on Create until the waiting screen has been up for a while: the clipboard stays unchanged and the game is not cancelled until Enter is pressed again.
- The waiting screen at 1280 × 720 and 1024 × 600.

### Owner's words

- Owner, 2027-01-01 13:35Z: "When creating an online game show a link that the creator can copy and send to another player. The link shall contain the code so that the other player gets connected directly on opening the link" → does it

### Day one

| Action | Frequency | Source | Feature | Route | First build | Check |
|---|---|---|---|---|---|---|
| Copy the link after creating a game | Every online game | The request | Link field and "Copy link" | Waiting screen | 0.3.0 | Copy in one tab, paste gives the full link |
| Open the link and get connected | Every game joined by link | The request | Direct join | `/?join=CODE` | 0.3.0 | Open it in a second tab, the match starts |

### Prior art & build-vs-reuse

- **Q1:** in this project: the code check `readCode`, the guest path in `connect`, the relay that serves the page, and the join form with its error messages. An earlier plan, `link-preview.md`, already named invite links as the next larger step. In browsers: `URLSearchParams`, `history.replaceState` and the clipboard API.
- **Q2:** reuse all of them. No outside library is a serious candidate for a few lines.
- **Q3:** the strongest evidence against: a direct connection gives the seat to whatever opens the link first (decision 1).
- **Q4:** research supported one change, removing `og:url`.
- **Q5:** stopped after the code and two web searches. The result pages were not opened, so their claims come from search summaries.

### Alternatives

- **Open the form with the code filled in** and let the guest type a name: see decision 1.
- **`#ABC29` instead of `?join=ABC29`:** the code would stay out of the page request, but the relay gets the code anyway. Pasting such a link into a tab where the game is already open would not reload the page, so it would need an extra listener.
- **`/join/ABC29`:** looks nicer, but the relay would have to serve the page for such addresses.
- **Remember the player's last name in the browser:** returning guests would have a real name. Left out, because the game stores nothing today and nobody asked for it.
- **The system's Share button:** not available in every desktop browser, and copying was the request.

### Trade-offs

- Players who join by link are all called "Guest" in that match.
- Whatever opens the link first gets the seat.
- A guest by link sees the text about the relay only briefly, if at all, before they are connected. Opponents still do not see each other's IP address.
- Anyone who gets the link can join, as with the code today.

### What can't be undone

Merging publishes release v0.3.0 and deploys the page. A revert restores the old page, but the release has then been announced, and links already sent open the game without joining. No data is stored.

### What's still uncertain

- How chat and mail programs treat the link: whether any of them opens it in a real browser before the friend does, or removes `?join=…`. Only sending it through the apps you use will show that.
- Whether copying works in every browser when the host opened the game from disk. If not, the link is selected for manual copying.

## Review record

- F1: fixed: a code that is given up disappears from the screen at once, and the two existing tests are extended to check it
- F2: fixed: the plan no longer calls an old link dead, and says that a reused code can rarely lead to another game
- F3: fixed: the plan now says that the host can wait without an end if the wrong page stays open, and what to do then, with a check by hand
- F4: fixed: repeated Enter is ignored on the waiting screen, and the keyboard check holds Enter through the change of screen
- F5: kept: if an app follows the tag, the link loses its code and the feature fails there without any message. Without the tag, Facebook's documentation says the shared address is used, so previews of the home page should stay the same. It is decision 3, for the owner to change
