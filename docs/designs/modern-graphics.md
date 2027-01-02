# Two graphic styles: Modern and Old school

**Status:** steps 1 to 4 (switch and cookie, sky, city and street, gorillas, landmarks and water) are in version 0.6.0, step 5 (effects, wind and victory) in 0.6.1, and step 6 (menus, speed and documents) in 0.6.2.

## ELI5

The game gets a second look. "Modern" tries to look like a real photo of New York: a real sky, brick and concrete walls, glass windows, furry gorillas, smoke and dust.

The look you have today stays, unchanged, and is called "Old school".

A new visitor sees Modern. A button on the start page switches between the two, at once and without reloading.

The choice is saved in a cookie, so the next visit starts with the same look.

Only the picture changes. Rules, aiming, holes in buildings and online play are the same, so two players online can each use their own look.

The page grows from 0.6 MB to at most 3 MB, because real photos of walls are packed into it. It is still one file that works without a network.

## Before → after

| | Before | After |
|---|---|---|
| Looks | One, blocky | Two: Modern (default) and Old school (today's) |
| Start page | Five buttons | Six: the new one reads "Graphics: Modern" or "Graphics: Old school" |
| Stored on the player's computer | Nothing | One cookie, `graphics`, with the value `modern` or `old` |
| Walls | One colour per building | Photographed brick, concrete and plaster, with windows set into the wall |
| Sky | Colour gradient, sun with a face | A calculated real sky that follows the clock, sun and moon without faces |
| Gorillas | Boxes | One rounded, furry body with the same size and moves |
| Size of the page | 0.6 MB | At most 3 MB |

## Why it matters

The first thing a visitor sees decides whether they play. Modern makes that first picture stronger, and nobody who likes today's look loses it.

## What caused this work

The owner asked for a realistic version as the default, with the original kept, a switch on the start page and a cookie. They supplied `make-it-realistic.txt`, a guide with 100 upgrades and tested graphics code.

## Big decisions

1. **Where the wall photos come from.** Pick: pack small scans into the page. They are 12 JPEG files from Poly Haven (`red_brick_03`, `concrete_wall_008`, `painted_plaster_wall`, `asphalt_02`; colour, relief and roughness of each), 8 MB to download once and shrunk to under 1.5 MB together. They are CC0: free for any use. Approving this plan approves that download. The guide's other ways do not fit: loading them from Poly Haven while playing breaks "works without a network" and shows every player's address to a third party, and drawing them in code looks less real.
2. **The sun's face.** Pick: no face in Modern, where a cartoon face would spoil the photo look. Old school keeps it, with its shocked look. This is the one joke that Modern loses.
3. **The sky.** Pick: three.js' own calculated sky, which follows the clock minute by minute as today. The guide prefers sky photos, but one photo shows one hour, and four of them would add many megabytes.
4. **Menus and panels.** Pick: in Modern they get a plain modern typeface, darker see-through panels and thin lines. Every size and place stays, because the camera is fitted around them.
5. **Sound.** Pick: none. The guide suggests it, but you asked for graphics, and the game's design lists sound as not included.
6. **Version number.** Pick: 0.6.0 with a changelog entry (0.5.0 went to the sliders). Merging publishes the release and makes Modern the default for everyone.
7. **Bigger outcome (recommended off):** a slow replay of each winning hit from a camera close to the stone. It is what people would record and share. It takes a second camera path and a stored throw, roughly a feature of its own, and is better judged once Modern exists.

## Implementation plan

The renderer draws everything from boxes with plain colours, and one class, `GameScene`, both runs the show and creates those parts. The one idea is to let `GameScene` receive its parts from a style, so that one show runs with two sets of parts. Added are a set of modern parts, a finishing pass for the picture, and about 20 lines for the cookie and the button. Nothing of today's look is deleted. `sim.ts`, `match.ts`, `bot.ts`, `net.ts`, `online.ts`, `tournament.ts` and the relay do not change, so old and new versions can play each other.

**Files**

- `src/graphics.ts` (new): `type Graphics = 'modern' | 'old'`, `readGraphics(cookie)` and `graphicsCookie(graphics)`. Anything unknown or missing means `modern`. No DOM, so it can be tested. Reading and writing the browser's cookie happens in `main.ts` behind a guard: if the browser refuses, the choice lives until the page closes.
- `src/main.ts`: reads the cookie and creates the scene with that style. `const scene` becomes `let scene`. The switch disposes the old scene, creates the new one and writes the cookie. If Modern cannot start, on the first visit or after a switch, it starts Old school instead, and the button says so; only when that fails too does the WebGL message replace the page. It also writes an existing cookie again on each visit, so that it does not run out for a player who returns.
- `src/ui.ts`, `index.html`: the sixth button in `#menu`, its label, `data-graphics` on `body`, and one block of CSS for Modern. The title is pixel letters in Old school and plain text in Modern.
- The work starts from `origin/main` at version 0.4.1, on its own branch.
- `src/render/scene.ts`:
  - The constructor takes a style: functions that create city, gorilla, skyline, heavens, weather, debris and lights, and one that draws the finished frame.
  - New `dispose()`: stops the loop, removes the canvas and frees the graphics memory, including the WebGL context. Browsers allow only a limited number of contexts, so without it repeated switching would end in a blank page.
  - `MENU_END.y` goes from 460 to 520 for the sixth button, and the low-window rule in `index.html` from 448 to 508 pixels.
- `src/render/old.ts` (new, a few lines): today's parts as a style. Their files stay where they are.
- `src/render/modern/` (new):

| File | What it draws |
|---|---|
| `city.ts` | The same 1 m cells in the same places, so what you see is still what you hit. Photo walls laid on by position, so cells join without seams. The front edge of every solid cell stays in the plane that stones hit; only the glass inside a window frame is drawn 0.35 m deeper, with a lit room or a dark one behind it. Inside a hole: raw concrete, floor edges and dust. Cornices and pipes are flat details on the cells and vanish with them |
| `gorilla.ts` | A rounded body that fills the same 8 x 10 m, made once with the guide's `sculpt`, with layers of fur. It reuses the movement in today's `Gorilla`, which then takes its body parts as input |
| `sky.ts` | Sky, sun, moon, stars, soft clouds, and the light and reflections that follow from them |
| `skyline.ts` | The same three landmarks and rows of houses in real materials, haze with distance, moving water that reflects |
| `blast.ts`, `air.ts`, `sparks.ts`, `rubble.ts`, `stone.ts`, `wind.ts`, `fireworks.ts` | Fireball, dust cloud and tufts of fur, sparks, broken pieces with rough shapes, the rock, real paper and flag cloth, softer fireworks |
| `textures.ts` | The packed photos. The only file that imports pictures, so tests never load it |
| `look.js`, `sculpt.js` | Copied by script from the guide: contact shadows, haze, glow, film look, and the shape maker. The parts that can load from the internet are removed. Each gets a small `.d.ts` file, because the build checks types strictly |

- `README.md` (text, and the three pictures in Modern), `docs/designs/gorillas.md` (constraints, code layout, home page, time of day), `VERSION`, `CHANGELOG.md`.

**Upgrades from the guide:** 1, 7, 9, 11 (calculated instead of photographed), 12, 17, 18, 19, 31, 34, 38, 41, 43, 45, 54, 66, 71, 76, 78, 81, 86, 87, 88 (night only), 90 and 100. Camera upgrades 83 to 85 are out: the camera must show the whole city and every throw.

**Steps**

1. The seam, the button and the cookie, with Modern still showing today's parts. Proof: Old school gives the same picture as before.
2. Sky, light, city and street. This fills most of the screen. Then stop: the owner sees the pictures and says go on or change course.
3. Gorillas.
4. Start page: landmarks and water.
5. Effects, wind, victory.
6. Menus, speed, documents.

Steps 2 to 5 each end with pictures at 07:00, 13:00, 19:00 and 01:00. After step 5 come at least five rounds of look, name the weakest thing, fix it.

**What can fail**

| What | What happens |
|---|---|
| Cookies are off, or the page is opened from disk, where some browsers keep none | The switch still works at once; the next visit starts in Modern |
| The cookie has a strange value | Modern |
| Slow computer | Modern measures its own speed. Below about 48 frames per second it lowers resolution, lowers it once more, and then leaves out shadows and smooth edges. It measures and changes only in a match, when a turn or round begins. A step that brings less than a tenth is taken back at the next turn, and another is tried only if it gets clearly slower still; one that helped stays until the page closes. Old school is one click away |
| Modern cannot start, but Old school can | Old school starts, the menu keeps working, and the saved choice is not changed |
| No WebGL at all | The same plain message as today |
| The browser refuses cookies with an error | The game starts in Modern and the switch works until the page closes |
| Photos are still unpacking, or one cannot be read | City and menu show at once with plain materials of the right colour. Each photo is added when it is ready, but only to the scene that is still on screen |
| The player switches many times | Each scene frees its memory before the next starts |
| Gorilla hard to see at night | It gets light from behind and lit windows around it; checked in the 01:00 pictures |

**Tests**

- `src/graphics.test.ts`: no cookie, `modern`, `old`, a strange value, other cookies around it, and a cookie whose name only ends in `graphics`.
- `src/render/modern/city.test.ts`: as many cells as the round has, removed cells disappear, and no cell is drawn outside its place in the grid.
- `gorilla.test.ts` also runs for the modern gorilla.
- Old school unchanged: pictures before and after, with the clock and the random numbers fixed, compared pixel by pixel at four hours on the start page and in a match. The version text and the new button are masked, and the window is wide, so that the skyline stands beside the menu in both. The narrow layout, where it stands below, and the low window, where the menu scrolls, are checked by eye.
- Modern is made to fail on purpose, at the first visit and after a switch: a match can still be started in Old school.
- Photos that arrive late or not at all, while a match starts or the style is switched: the picture on screen stays right.
- The built file opened from disk, without a network and with cookies that throw an error: switch both ways and play a local match.
- The same throws in both styles, one that grazes a window at the edge of a hole and one that grazes a gorilla: the stone stops where something is seen.
- `npm run build` as soon as the guide's two files are connected, before any pictures.
- In a real browser: switch on the start page, reload and see the same style, switch 30 times without an error, then play a whole match against the bot in both styles with an empty console.
- One online match between a Modern and an Old school window through a local relay.
- Speed: 60 frames per second in both styles on the owner's computer, also during an explosion, as the game's design demands. The guide's 50 is not enough. The report says at which window size and with which effects it was measured.
- No request to any other address while playing.
- `dist/index.html` stays one file under 3 MB.

**People will see:** the menu and Manhattan at the hour of their clock at once, with the photo walls added within about two seconds. The new button is the last in the menu and keeps the focus when pressed, so a keyboard player can press it again.

### Prior art & build-vs-reuse

**Q1:** In this repository: the whole show in `GameScene`, the clock in `skyAt`, the movement in `Gorilla`. Outside: three.js 0.188.0, already installed, has a calculated sky and a glow pass; the owner's guide has the finishing pass and the shape maker; Poly Haven has the scans.

**Q2:** three.js sky and glow: reuse (MIT, installed). The guide's `look.js` and `sculpt.js`: adapt (its text allows free use; the internet loading is removed). Its `sky()`, `surface()`, `car`, `person`, `steel`: skip, they need downloads or draw things this game does not have. Poly Haven scans: reuse, shrunk (CC0, confirmed on their licence page).

**Q3:** The strongest argument against: a realistic look on a flat, sideways game can look odd, like cut-out photos. The pictures after step 2 show early whether that happens.

**Q4:**

| Decision | Changed (yes/no) | Origin | Note |
|---|---|---|---|
| Pack scans instead of loading them | yes | internal peer/code audit | The design demands one file that works offline |
| Switch without reloading | yes | internal peer/code audit | From disk a cookie may not be kept, so a reload would undo the choice |
| Calculated sky | yes | internal peer/code audit | The sky follows the clock |
| three.js | no | brief/baseline | Unchanged (justified): already used |

External decision shifts: 0

**Q5:** Stopped after one pass and three calls: one verification (the file sizes of the 12 scans), two sources read (Poly Haven's licence page, the licence of three.js), none failed. None changed a decision; all three confirmed one. Invariance check: would another pass flip a disposition, license constraint or architectural fork? no, because every part is either installed or supplied by the owner.

| Candidate | Kind | Claim Status | URL | HTTP | Cited As Spec | API Fields |
|---|---|---|---|---|---|---|
| Poly Haven scans, CC0 | spec_or_doc | verified_live | https://polyhaven.com/license | 200 | no | |
| three.js, MIT | repo_license | verified_live | https://api.github.com/repos/mrdoob/three.js | 200 | no | default_branch=dev license.spdx_id=MIT |

### Alternatives

- **Replace the old look with the new one.** Less to maintain, but you want to keep the original.
- **A second, separate renderer.** It could not disturb Old school at all, but camera, throws, falls and victory would exist twice, and each later change would have to be made twice.
- **Only better light and effects on today's boxes.** Much less work and no photos, but it would look like a polished block game, not real.
- **Save the choice and reload the page.** Simpler by a few lines, but the switch would do nothing where the browser keeps no cookie.

### Trade-offs

- The first visit loads up to five times as much as today.
- Modern needs a better graphics chip than Old school.
- Each later change to how things look may have to be made in both styles. The show itself is shared.
- Modern can still show the steps of the 1 m grid at the edge of a hole. Rough stones cover them, but the shape must stay true, because stones hit it.

### What can't be undone

Nothing of weight: a later version can make Old school the default again, and the cookie holds no personal data. The release v0.6.0 stays published, as every release does.

### What's still uncertain

- How real it will look. The guide promises much, but it was not made for a flat city seen from the side. You judge the pictures after step 2, before the rest is built.
- Safari keeps cookies that a page writes itself for only seven days. A Safari player who stays away longer sees Modern again. Each visit starts the seven days anew.
- Speed on computers other than yours. Nothing has been measured yet.

## Review record

One model from another family (gpt-6.3-astra) read the plan once, on 2027-01-01.

- F1: fixed: if Modern cannot start, Old school starts and the menu stays; the WebGL message is only for when both fail. Both cases are tested.
- F2: fixed: plain materials show at once, and a late photo only reaches the scene on screen. Late and broken photos are tested.
- F3: fixed: reading and writing the cookie is guarded, and the built file is tested from disk with cookies that throw.
- F4: fixed: the two copied files get type declarations, and the build runs as soon as they are connected.
- F5: fixed: cells keep their front edge in the plane of play, only glass lies deeper, the gorilla fills 8 x 10 m, and grazing shots are compared.
- F6: fixed: version and button are masked, and the comparison uses a wide window; narrow and low windows are checked separately.
- F7: fixed: the target is 60 frames per second in both styles, as before.
