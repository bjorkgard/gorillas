# "Created by natcraft.studio" after the version

## ELI5

Every page of the game shows "Version 0.3.0" in the lower right corner. After this change it says "Version 0.3.0 · Created by natcraft.studio".

It is one line of text in one place, so it shows on every page at once.

The line becomes three times wider. In very low windows it would then cover part of the "How to play" button on the start page. We give the menu a little more room at the bottom, so that the button can be scrolled clear of it. In windows as narrow as a phone the text gets slightly smaller, so that it stays on one line.

The name is plain text, not a link. The website does not open safely at the moment: browsers show a certificate warning.

## Before → after

| | Before | After |
|---|---|---|
| Lower right corner, every page | Version 0.3.0 | Version 0.3.0 · Created by natcraft.studio |
| Width of that line | About 120 px | 366 px, less in windows under 390 px wide |
| Start page in low windows | Up to 440 px high, the menu scrolls until 7 px below the last button | Up to 448 px high, it scrolls until 29 px below it, so the line covers no button |

## Why it matters

Everybody who plays the game, or sees a screenshot of it, can see who made it.

## What caused this work

The owner asked: "Add 'Created by natcraft.studio' after the version information".

## Big decisions

1. **Same line, with a dot between.** Pick: yes. "After the version" reads that way, and the line keeps its height. A second line would be 17 px higher and could hide the feet of a gorilla that stands on the street.
2. **Plain text or a link?** Pick: plain text. Nobody asked for a link, and on 2027-01-01 `https://natcraft.studio` answered with a certificate for another name, so players who clicked would meet a security warning. A link can be added when the site works.
3. **Version number.** Pick: the next patch number, 0.4.1, with a changelog entry, because players see the change. Merging also publishes that release.
4. **Bigger outcome (recommended off):** none is worth it. A link to the studio would bring visitors, but needs the site to work first.

## Implementation plan

The credit belongs in the one element that already shows on every page, `#version` in `index.html`. The one idea is to add the words there. The other parts are room at the bottom of the scrolling menu, because the wider line reaches it, and smaller text in narrow windows, so that the line never becomes two. No code is added and nothing can be deleted.

**Files**

- `index.html`:
  - `<p id="version">Version %VERSION% · Created by natcraft.studio</p>`. The same dot already separates the facts in the match bar.
  - `#version`: `white-space: nowrap` and `font-size: min(14px, (100vw - 12px) / 27)`. The line is about 25 times as wide as its font size, plus 12 px of padding; 27 leaves room for a longer version number.
  - The rule `@media (max-height: 440px)` becomes 448 px: the last button ends at 420 px, its focus outline needs 7 px and the line 22 px. In it, `#menu`: `padding: 48px 7px 29px` and `scroll-padding: 7px 7px 29px` (today 7 px at the bottom in both), and its comment: the 22 px more are the height of `#version`.
- `relay/test.mjs`, test "the relay serves the game": the check of the version line expects the whole line, credit included.
- `VERSION` and `CHANGELOG.md`: the new number, and under "Changed": "The line in the lower right corner also says who created the game."
- `docs/designs/gorillas.md`, the Home line: the version number and "Created by natcraft.studio" are in the lower right corner of every page.

`src/render/scene.ts` stays as it is: the line is still 21.5 px high, and the scene keeps 22 px for it.

**Steps**

1. Branch `feat/created-by` from `main` in a separate worktree, because other work is going on in the main folder.
2. In the worktree: `npm ci`, `npm --prefix relay ci` and `npm run build`. Git leaves out `node_modules` and `dist`, and the relay test needs them.
3. Change the relay test first and see it fail on the current build.
4. Make the other changes and run the checks.
5. Commit, push and open a pull request only when the owner says so.

**What can fail**

- A two-line label would be 39 px high and could hide a whole gorilla on the street. The line cannot wrap, and a much longer version number would be cut off at its left end instead.
- In low windows the panels cover more of the line than before. They are always on top, so they stay usable.
- Both this and the invite name plan change `VERSION` and `CHANGELOG.md`: whoever lands second gets a small conflict to solve.

**Tests**

- `npm test` and `npm run build`, then `npm --prefix relay run check`, which reads the build.
- In a browser, at 1280 × 720, 704 × 480, 640 × 360 and 480 × 800: the line is whole and on one row, on the start page and in a match, and covers no menu button once the menu is scrolled to its end.
- At 640 × 360 and 640 × 443, Tab to "How to play": the whole button and its focus outline are above the line.
- At 360 × 640, a match with a gorilla on the street: the line is on one row and all of the gorilla is visible.

### Alternatives

- A separate element for the credit: one more thing to place, for the same picture.
- A second line under the version: see decision 1.
- Only on the start page: the version shows on every page, and the request puts the credit after it.
- Smaller text, so that the line is shorter: harder to read everywhere, and it would still reach the menu in narrow windows.

### Trade-offs

The line takes more of the street during a match: 366 px instead of about 120 px. Only street is there.

### What can't be undone

Merging deploys the game and publishes a release on GitHub. A later version can take the words away, but people may already have seen or downloaded that one. No data is stored or sent.

### What's still uncertain

- Measured on a copy of the built 0.2.1 page with the new text put in, not on a build of this change. The later version 0.3.0 did not change the line or the menu styles.
- A match was not looked at with the longer line. It is in the checks above.

## Review record

- F1: fixed: the line never wraps, and its text shrinks in windows under 390 px wide; tried at 360 and 320 px wide, where it was 20 and 18 px high. A match with a gorilla on the street at 360 × 640 is added to the checks
- F2: fixed: the scrolling rule reaches to 448 px high; tried at 640 × 443 and 640 × 449
- F3: fixed: installing and building in the new worktree is now step 2
