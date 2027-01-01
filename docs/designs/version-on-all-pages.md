# The version number on every page

## ELI5

Today "Version 0.2.0" shows in the lower right corner of the start page only. After this change it stays there on every page: setup, tournament, online, the match, the victory and the end page. It looks the same, but sits right in the corner instead of 16 pixels from it.

The line of text is now inside the start page, so it disappears with it. We move it out, and then nothing hides it.

In a match the city moves up a few pixels, so that the version lies on the street. Otherwise it could hide a gorilla whose building has been shot away.

In very low windows a box can lie on top of the version. That is on purpose: the buttons matter more.

## Before → after

| | Before | After |
|---|---|---|
| Start page | Version 16 px from the lower right corner | Version right in the corner |
| Setup, tournament, online, waiting, match, victory, match ended | No version | Version in the lower right corner |
| "This game needs WebGL" message | No version | Version in the lower right corner |
| "How to play" and "Leave the match?" boxes | Over the start page: version dimmed behind. Over a match: no version | Version dimmed behind, in both |

## Why it matters

You can see which version you have, and name it when something goes wrong, without leaving a match. A screenshot of any page also shows it.

## What caused this work

The owner asked: "Show the version information on all pages in the lower right corner".

## Big decisions

1. **During a match too.** Pick: yes, because "all pages" includes it. It covers only street: the label sits right in the corner, and the city moves up just enough to stay above it (6 px at 1280 × 720). A gorilla that has fallen to the ground stays fully visible.
2. **When space runs out.** Pick: boxes lie on top of the version, never the other way round. This only happens in very low windows (360 px high in the trial).
3. **New version number.** Pick: 0.2.0 to 0.2.1, with a changelog entry, because players see a small change. Merging then also publishes release v0.2.1 by itself. The separate online protocol number in `src/net.ts` stays 1, so old and new copies can still play each other.
4. **New README pictures (recommended off).** The match and victory pictures will lack the small version label. Everything they are there to show is still right, and a picture with a number in it is outdated at the next release.
5. **Bigger outcome (recommended off):** none is worth it. A "new version available" message would do more for people with an old copy, but it needs the network, and the game is made to work without it.

## Implementation plan

The version is hidden on other pages only because it is a child of `#menu`, and `show()` in `src/ui.ts` hides every screen except the current one. The one idea: make it a sibling of the screens instead. Three places then need room for it: the street under the city, the long tiebreak table, and the message shown without WebGL. The only part added is one number in the scene: how many pixels the label covers. Nothing can be deleted.

All of this was tried in a throwaway copy: type check, build and all 120 game tests pass. In the built-in browser, the right gorilla on the ground at x = 285 was fully visible at 1280 × 720, 704 × 480 and 480 × 800. The tiebreak table with five stages ended 2 px above the version at 1024 × 600 and 1280 × 720. Without WebGL, message and version both showed.

**Files**

- `index.html`:
  - Move `<p id="version">Version %VERSION%</p>` from the end of `#menu` to directly after `#menu`: before the panels, so that they are painted over it.
  - `#version`: `right: 0; bottom: 0` instead of 16 px. The label is 21.5 px high.
  - `#tiebreaks`: maximum height `100vh - 206px` instead of `100vh - 190px`, and its comment, so that the panel ends above the version.
- `src/render/scene.ts`: a constant of 22 px for the label's height. `#fitWindow()` makes the strip below the city at least that high (`#below`, today the fixed `BELOW` of 4 m), and `#up` and the view use it. The comment at the top of the styles in `index.html` names the new link between the two files.
- `src/main.ts`: the WebGL message replaces everything on the page except the version.
- `relay/test.mjs`, test "the relay serves the game": keep the check of the number, and add one line that fails if the version is moved back in after the last menu button: `assert.match(page, /<\/div>\s*<p id="version">/);`
- `VERSION` to 0.2.1, and a `CHANGELOG.md` entry under "Changed": "The version number shows in the lower right corner of every page, not only the start page."
- `docs/designs/gorillas.md`: the Home line says the version number is there; say that it is on every page.

**Steps**

1. Branch `feat/version-on-all-pages` from `main`.
2. Add the line to the relay test first and see it fail on the current build.
3. Make the other changes and run the checks.
4. Commit, push and open a pull request only when the owner says so.

**What can fail**

- The version covers a button: only the start page in windows about 480 × 360 has this, and it has it today (a corner of a menu button).
- In windows 360 px high, the tournament setup and online panels cover part of the version. Panels are always on top, so they stay usable.
- Someone changes the label's height and forgets the number in the scene: a fallen gorilla could lose its feet again. The comments in both files name each other.

**Tests**

- `npm test` and `npm run build` at the same time, then `npm --prefix relay run check`, which reads the build.
- In a browser, at 1280 × 720, 1024 × 600, 704 × 480, 480 × 800 and 640 × 360: the version is on every screen and covers no field, and no button except as above.
- A damaged round with the right gorilla on the ground (x = 285), at 1280 × 720, 704 × 480 and 480 × 800: all of it is visible.
- A tournament table with tiebreaks at 1024 × 600, and the page without WebGL.
- Played for real: a two-player match to the victory screen, and the "Leave the match?" box.

### Alternatives

- Repeat the line in every screen: nine copies instead of one.
- Show and hide it from `src/ui.ts`: code for something that is always visible.
- Keep the label 16 px from the corner: it would need 38 px of street instead of 22, and the city would shrink more in low windows.
- Put it in the top bar during a match: the owner asked for the lower right corner, and the bar is full in narrow windows.

### Trade-offs

A small label is always on the picture during a match and the victory dance.

### What can't be undone

Merging deploys the game and publishes release v0.2.1 on GitHub. If the change is wrong, a later version can fix it, but people may already have seen or downloaded that one. No data is stored or sent.

### What's still uncertain

- The victory screen was measured with empty text, not looked at after a real win. It is in the checks above.
- Real Safari was not tried. The label's style is almost the one already live on the start page.

## Review record

- F1: fixed: the label moves into the corner and the street below the city is always at least as high as the label; tried with the gorilla on the ground at three window sizes
- F2: fixed: the tiebreak list is 16 px lower, so the panel ends above the label; measured at 1024 × 600 and 1280 × 720
- F3: fixed: the WebGL message keeps the version on the page; tried with WebGL turned off
