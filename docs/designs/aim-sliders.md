# Aim with sliders instead of typing numbers

## ELI5

Today you type an angle and a velocity. Instead you will drag two sliders.

Above each slider stands a small number, such as "45°" or "50 m/s". It changes while you drag.

When it is your turn again, both sliders are back in the middle: 45° and 50 m/s. Your last throw is not remembered.

You press Throw as before. The keyboard still works: arrow keys move a slider one step, Enter goes from angle to velocity, and Enter again throws.

The sliders move in whole numbers, so 45.5 is no longer possible.

The flight of the stone, the bot, scoring and online play do not change.

## Before → after

| | Before | After |
|---|---|---|
| Setting a throw | Type two numbers | Drag two sliders |
| Seeing the amount | The text you typed | A small number above each slider |
| Start of each turn | Two empty fields | Both sliders in the middle: 45° and 50 m/s |
| Smallest step | 0.1 | 1 |
| Wrong input | An error message | Cannot happen |

## Why it matters

Two empty number fields tell a new player nothing. A slider shows what is possible and where you are in it, and needs no keyboard.

## What caused this work

The owner asked for it: "Instead of writing Angle and velocity use sliders. Reset the sliders after every turn and show a small number on top of the sliders so that the user can see the amount".

## Big decisions

1. **Where the sliders go back to.** Pick: the middle, 45° and 50 m/s. Why not the far left: 0° at 1 m/s drops the stone on your own gorilla and gives the opponent the point. A simulation of 60 cities gave that result in 120 of 120 throws. From the middle, an untouched throw hit the opponent in 4 of 120 and the thrower in none.
2. **Step size.** Pick: whole numbers. The slider is about 220 pixels wide, so a whole step is about 2 pixels, which a hand can hit. With steps of 0.1 the mouse would skip most values and the arrow keys would need ten presses per degree. Every new city can still be won, because the game already checks each one with whole numbers only. In the 60 cities each player had at least 10 winning throws in whole numbers, and typically 63.
3. **Where the number stands.** Pick: above the slider at its right end, on the same line as the word "Angle" or "Velocity". A number that travels with the handle would run into that word, and making room for both would make the panel taller and the city smaller.
4. **Where it is built.** Pick: on its own branch from `main`, in a separate folder (worktree). The unfinished Modern graphics work sits uncommitted in the main folder and changes two of the same files, so mixing them would make both harder to check. The bucket is `aim-sliders`.
5. **Version number.** Pick: the next free minor number when it lands, with a changelog entry. That is 0.5.0 if it lands before Modern graphics, which planned the same number and then takes 0.6.0. Merging publishes the release.
6. **Bigger outcome (recommended off):** show the first part of the flight as a dotted line while you drag. It would teach aiming far better than numbers, but it makes the game easier and changes its character, and it takes new drawing in both graphic styles.

## Implementation plan

Players type two numbers into text fields that the game must read and check itself. The one idea is the browser's own slider, `<input type="range">`, which always holds a valid number and already works with mouse, touch, keyboard and screen readers. Added are two small number labels, a few lines that keep them up to date, and some CSS. The number reading, its error messages and their tests can be deleted. Nothing outside the throw form changes.

**Files**

- `index.html`, the form `#throw`:
  - `#angle` becomes `type="range" min="0" max="90" step="1" value="45"`, and `#velocity` becomes `type="range" min="1" max="100" step="1" value="50"`.
  - Each gets a number above it: `<span id="angle-value" aria-hidden="true">` and `<span id="velocity-value" aria-hidden="true">`. Hidden from screen readers because the slider itself announces the same text through `aria-valuetext`.
  - The two error lines and the separate unit texts go, and so does the CSS for errors in `#throw`.
  - CSS: label and number on one line, the slider under them, the button on the right as now. The form keeps its 330 × 100 pixels, because `src/render/scene.ts` fits the camera around it. The general `input` rule (white box, border, padding, 30 px) is undone for the sliders. The track and handle use `accent-color` in the yellow of the main button, and the orange focus outline stays.
  - The "How to play" text: see the wording below.
- `src/ui.ts`:
  - One function writes a slider's value with its unit into the number above and into `aria-valuetext`. It runs on every `input` event and after a reset.
  - `showTurn` calls `reset()` on the form, which puts both sliders back to the values in `index.html`, then updates the numbers and focuses the angle slider.
  - Enter on angle moves to velocity. Enter on velocity throws through `requestSubmit()`, so that it does not depend on how each browser treats Enter on a slider. Both Enter handlers first stop the browser's own action and do nothing for a repeated key (`event.repeat`) or one already stopped (`event.defaultPrevented`): a handler on the slider runs before the guard on the form. The guards against a held Enter and against a second submit stay.
  - Submit passes `valueAsNumber` of both sliders on.
- `src/input.ts`, `src/input.test.ts`: delete `readAngle`, `readVelocity`, the shared `read`, and their three tests. The name functions stay.
- `README.md` and the same text in `index.html`. The steps become: "Drag the angle slider, from 0 to 90 degrees. 0 is straight across, towards your opponent; 90 is straight up.", "Drag the velocity slider, from 1 to 100 m/s.", "Click Throw." The line about one decimal becomes: "The numbers above the sliders show what you have set. With the keyboard, the arrow keys move a slider and Enter goes on. Both sliders go back to the middle after every turn."
- `docs/designs/gorillas.md`: the overview and the "Throw" section say slider instead of typing, and whole numbers instead of one decimal.
- `VERSION` and `CHANGELOG.md`.

Not changed: `net.ts` still accepts decimals, so old and new copies of the game can play each other. The bot still throws with decimals.

**Steps**

1. Worktree and branch `feat/aim-sliders` from `origin/main`. This plan file moves there. Install the packages of the game and of the relay. A new worktree has no `.env`, so build with `VITE_RELAY` set to a relay running on this computer, and keep that relay running for the two-tab check.
2. Write the new test below and see it fail. Then make the changes.
3. Run the checks below, in parallel where they do not depend on each other.
4. Later, when Modern graphics is brought up to date with `main`, its style block for panels must also be looked at with the sliders.

**What can fail**

| What | What happens |
|---|---|
| Throw pressed without moving a slider | A normal throw with 45° and 50 m/s. It counts |
| Enter held down on the angle slider | It moves to velocity once and never throws |
| Enter pressed twice, also quickly | The first moves to velocity, the second throws, exactly once |
| The turn changes while a slider is being dragged | Cannot happen by throwing, since that needs a second click. If an online opponent leaves, the form disappears as today |
| A browser draws the slider in its own way | Size and colour can differ a little; the number above is ours and looks the same |

**Tests**

- New test in `src/input.test.ts`: reads `index.html` and checks that the angle slider goes from 0 to 90 and the velocity slider from 1 to `MAX_SPEED`, both in steps of 1 and with their start value inside. Without it the page and the game rules could drift apart unnoticed, which the deleted code prevented.
- `npm test`, `npm run build`, and the relay check.
- There is no automatic test of the page in this repo, so these are done by hand in a real browser and reported one by one: a throw set to two other values, such as 30° and 70 m/s, flies with exactly those values, once by the button and once by Enter, and an untouched next turn flies with 45 and 50 (read from the online message, which carries angle and speed); numbers follow the drag; both sliders are back in the middle after a hit, a miss and a new round; arrow keys; two presses of Enter from angle throw exactly once; Enter held from angle only moves to velocity; left and right player; against the bot; online in two tabs; 1024 × 600 and a narrow window; the focus outline is visible.

### Owner's words

- owner, 2027-01-01: "Instead of writing Angle and velocity use sliders. Reset the sliders after every turn and show a small number on top of the sliders so that the user can see the amount" → does it

### Day one

| Action | Frequency | Source | Feature | Route | First build | Check |
|---|---|---|---|---|---|---|
| Drag angle and velocity, then click Throw | Every turn | owner words 1 | Two sliders | A match, throw form | The first build of this branch | The stone flies with the numbers shown |
| Read the amount while dragging | Every turn | owner words 1 | Number above each slider | A match, throw form | The first build of this branch | The number follows the slider |
| Start the next turn from the middle | Every turn | owner words 1 | Reset | A match, throw form | The first build of this branch | 45° and 50 m/s again |

### Prior art & build-vs-reuse

**Q1, what exists:** in this repo, the throw form, its focus and Enter guards, and the 2 degree by 1 m/s check that every new city can be won. Outside, the browser's own slider.

**Q2, each candidate:** `<input type="range">`: reuse, built into browsers, no license or upkeep. A slider library: skip, a dependency for what the browser does. An own drawn slider: skip, it would have to rebuild keyboard and screen reader support.

**Q3, strongest evidence against:** browsers draw the native slider differently, and a slider is slower than typing for an exact number.

**Q4, what the research changed:** External decision shifts: 0

| Decision | Changed (yes/no) | Origin | Note |
|---|---|---|---|
| Native slider | no | external primary source | Unchanged (justified): the HTML standard makes the browser correct any value that is not a number, out of range or off a step |
| Delete the reading and error code | no | external primary source | Unchanged (justified): the same rule means a wrong value cannot occur |
| Reset to the middle | yes | internal peer/code audit | The far left is an own goal in 120 of 120 simulated throws |

**Q5, where it stopped:** 1 pass, 2 calls (1 search, 1 substantive, 0 failed). No outside source changed a decision.

### Alternatives

- **Keep the number fields beside the sliders.** Keeps decimals and fast typing, but you asked for sliders instead of typing, and it keeps the reading and error code.
- **Steps of 0.1.** Keeps today's precision on paper, but the mouse cannot reach most values.
- **A number that follows the handle.** Livelier, but needs its own row, so a taller panel and a smaller city.
- **Drag from the gorilla, like a slingshot.** Nicer on a touch screen, but another control than the one you asked for.
- **A slider library or our own drawn slider.** More code, for what the browser already does.

### Trade-offs

- Less precision: whole numbers only.
- Players who remember their last throw must set it again from the middle every turn, with up to 50 arrow presses by keyboard. Page Up and Page Down take bigger steps.
- Pressing Throw too early now wastes a turn, where an empty field used to stop you.

### What can't be undone

Merging publishes a release, and that version stays in the release list. The game itself can be put back by reverting: nothing is stored, and no data or message format changes.

### What's still uncertain

- How precise dragging feels at about 2 pixels per step. Only trying it will tell. Arrow keys give exact steps.
- Two rows of text and slider in the 100 pixel high form are calculated (84 pixels inside, 42 per row), not yet seen in a browser.
- Firefox and Safari draw sliders differently from Chrome. The look will be checked in the built-in browser; the other two are for you to glance at.

## Review record

- F1: fixed: both Enter handlers ignore repeated and already stopped keys, the table now separates holding Enter from pressing it twice, and both are checked in the browser
- F2: fixed: a browser check now compares the thrown angle and speed with two other values, by button and by Enter, and then with 45 and 50 on an untouched turn
- F3: fixed: the first step now installs both sets of packages and builds with the address of a relay on this computer, which keeps running for the two-tab check
