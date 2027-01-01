# A "How to play" button and the version number on the start page

## ELI5

The start page gets a fifth button, "How to play". It opens a box on top of the page with the rules: how to throw, what scores, how wind works and how you win. You close it with the Close button or the Esc key, and you are back where you were.

The lower right corner of the start page shows "Version 0.2.0". The number comes from the `VERSION` file when the game is built, so nobody has to type it in two places.

Both show only on the start page, not during a match. The rules of the game and online play do not change.

## Before → after

| | Before | After |
|---|---|---|
| Learning the rules | Only in the README on GitHub | "How to play" on the start page |
| Seeing which version you have | Not possible in the game | "Version 0.2.0" in the lower right corner |
| Start page menu | Four buttons | Five buttons |

## Why it matters

A new player meets two empty number fields and no explanation. And `index.html` can be copied and opened from disk, so it helps to see which version a copy is.

## What caused this work

The owner asked for it.

## Big decisions

1. **Which text the box shows.** Pick: the whole "How to play" section of the README, word for word. It was already checked against the code. Why not shorter: all of it fits without scrolling in a 1024 × 600 window.
2. **Where the version number comes from.** Pick: the `VERSION` file, put in by the build. Why: one place to change it.
3. **New version number.** Pick: raise it from 0.1.0 to 0.2.0, with a changelog entry, because players get something new. The separate online protocol number in `src/net.ts` stays 1, so old and new copies can still play each other.
4. **Bigger outcome (recommended off):** a practice round that teaches by letting you throw, with hints after each miss. It would teach better than text, but takes a new game mode, hint logic and tests.

## Implementation plan

Players cannot see the rules or the version inside the game. The one idea is to use what is there: the browser's own `<dialog>`, which the "Leave the match?" question already uses, and Vite's built-in replacement of `%NAME%` in `index.html`. The parts added are one button, one dialog, one line of text and one build setting. No dependency and no new file besides this plan. Nothing can be deleted, but the styles of the existing dialog become shared instead of copied.

This was tried in a throwaway copy, in the app's built-in browser: the build shows the version, all 120 tests pass, and the box fits in 1024 × 600 (559 px high).

**Files**

- `vite.config.ts`: `define` `import.meta.env.VERSION` as the trimmed content of `VERSION`.
- `index.html`:
  - In `#menu`, after Tournament: `<button id="how-to-play">How to play</button>` and `<p id="version">Version %VERSION%</p>`. Inside `#menu`, so it disappears with the start page without any code.
  - `#version`: fixed, 16 px from the right and bottom, 14 px text on the same dark background as the other labels, so it is readable against every sky.
  - In windows lower than 440 px the menu scrolls, with room for the focus outline, so the fifth button can be reached.
  - `<dialog id="help" class="panel">` with the README text as real lists and a Close button. 900 px wide, never larger than the window, scrolls if the window is small.
  - The three `#leave` style rules become `dialog` rules that serve both.
- `src/ui.ts`: two click handlers, `showModal()` and `close()`.
- `src/render/scene.ts`: `MENU_END.y` from 400 to 460. The menu now ends at 420 px instead of 360. In narrow windows the landmarks and the sun start below this value; without the change they touch the new button (seen at 480 × 800).
- `relay/test.mjs`: the existing test "the relay serves the game" also checks that the page shows the trimmed content of `VERSION`.
- `VERSION` to 0.2.0, and a `CHANGELOG.md` entry.
- `README.md`: the picture text says "four menu buttons"; make it five. New `docs/images/home.png`, same size and hour (1280 × 720, night).
- `docs/designs/gorillas.md`: the Home screen line gets the button and the version number.

**Steps**

1. Branch `feat/how-to-play` from `main`. Leave the uncommitted `docs/designs/deploy-on-merge.md` alone; it is other work.
2. Make the changes above.
3. Run the checks below, then take the new picture and look at it.
4. Commit. Push and open a pull request only when the owner says so.

**What can fail**

- The focus goes to Close and scrolls the title out of view in a small window. This happened in the trial. Fix: the focus starts on the title (`tabindex="-1" autofocus`).
- Holding Enter would open and close the box again and again. The same fix covers it: Enter on the title does nothing.
- `VERSION` is missing: the build stops with an error that names the file.
- The name `VERSION` is misspelled in one place: the page would show `%VERSION%`. The build check below catches it.

**Tests**

The relay's existing test of the built page is extended to compare the shown version with `VERSION`, so it keeps working at the next release. The rest is checked by hand:

- `npm test` and `npm run build`, then `npm --prefix relay run check`.
- `dist/index.html` contains `Version 0.2.0` and no `%VERSION%`.
- In a browser at 1280 × 720, 1024 × 600 and 480 × 800: the menu, version and box do not overlap wrongly, and the landmarks stay below the menu.
- At 640 × 360, mouse and keyboard can each reach "How to play" and come back to it after closing the box.
- Keyboard: Enter opens, held Enter does not close, Tab reaches Close, Esc and Close both return the focus to "How to play".
- The version is hidden on the setup screen and in a match.
- The "Leave the match?" question looks and works as before, since its styles are now shared.
- The text of the box equals the README section.

### Prior art & build-vs-reuse

No outside search was made: every part already exists in this project or its tools.

- **Q1:** the `<dialog>` for "Leave the match?", the README text, and Vite's `%NAME%` replacement.
- **Q2:** reuse all three. No outside candidate.
- **Q3:** the strongest case against: the rules now live in two places.
- **Q4:** nothing changed through outside research. External decision shifts: 0.
- **Q5:** stopped after reading the code and one local trial. 0 outside searches, 0 outside sources.

### Alternatives

- Type the version into `index.html`: no build setting, but it would be forgotten at the next release.
- Import `VERSION` in `src/ui.ts`: works, but needs extra type settings and code to put the text on the page.
- A full screen like Setup instead of a box: the owner asked for a modal.
- A link to the README: needs a network connection, and the game must work without one.
- Build the box from the README automatically: needs a Markdown converter for one short text.

### Trade-offs

The rules are now written in two places, README and game. If a rule changes, both must be edited. The menu also gets 60 px taller.

### What can't be undone

Nothing: it is text, styles and one button. No data is stored or sent. If it is deployed and turns out wrong, deploying the previous version restores the old page.

### What's still uncertain

- Real Safari was not tried. Chrome, Firefox and WebKit, Safari's engine, were.
- Small flaws found after building and left as they are: in Firefox at 640 × 360 the focus outline of "Tournament" is cut off at the bottom; in WebKit the focus does not return to the button after opening and closing by mouse; at 480 × 360 the version covers a corner of "How to play".

## Review record

- F1: fixed: the menu scrolls in windows lower than 440 px, with a mouse and keyboard check at 640 × 360
- F2: fixed: the relay's page test compares the shown version with `VERSION`, and `npm --prefix relay run check` is part of the checks
