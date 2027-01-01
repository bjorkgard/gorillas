# Give the game its own icon in browser tabs and on home screens

## ELI5

The browser tab for the game has no picture today. This gives it one: the face of our gorilla, drawn in big pixels on the yellow of the GORILLAS logo.

The same face becomes the app icon when someone adds the game to a phone's home screen, or installs it as an app from Chrome or Safari.

The tab icon is stored inside the game's single file, so it also shows when you open that file straight from disk. The app icons are small extra files beside it.

A small information file tells browsers the app's name and icons. Because of it, Chrome can offer to install the game in its own window.

The game itself does not change. An automatic test checks that every icon is there and has the right size.

The drawings already exist as drafts, so you can judge them before anything is built.

## Before → after

| Where | Before | After |
|---|---|---|
| Browser tab and bookmark | No icon, on purpose | Gorilla face on yellow |
| iPhone or iPad home screen | The system picks something itself | Gorilla face, 180×180 |
| Chrome or Android | No proper app icon or name | Can be installed as "Gorillas" with the gorilla icon, in its own window |
| `dist/index.html` | About 613 kB | About 1 kB more |
| Files beside it | `og.png` | `og.png`, three PNG icons (under 2 kB together) and `manifest.webmanifest` |
| Opening `index.html` from disk | Works | Works, with the tab icon |

## Why it matters

Players waiting for an opponent often switch tabs. An icon makes the game easy to find again, and makes a saved shortcut look like a game.

## What caused this work

You asked for suitable favicon and app icons for the game.

Checked on 2027-01-01: `index.html` turns the icon off with `<link rel="icon" href="data:," />`, so that browsers do not ask the relay for a missing file, which counts as a request. An icon inside the page keeps that advantage. There is no manifest and no app icon.

## Big decisions

1. **Picture: the gorilla's face, close up.** It follows the gorilla in `src/render/gorilla.ts`: its colours, the separate eye and mouth areas, and the dark tuft. Nostrils are added because the face needs them at this size. The whole gorilla with raised arms was drawn too, but is unreadable at 16 pixels.
2. **Background: logo yellow `#ffd84a`.** Brown stands out most on it, and it is visible on light and dark tabs. Sky blue `#2463da` is drafted as the other choice.
3. **App icons include an install file (manifest).** Chrome and Android need it to find the icons. Its side effect is that the game can be installed in its own window. An installed game still needs a network connection to open. Known limit: the game's panels are made for desktop windows. On a narrow phone the results table (640 pixels wide, 960 after a tiebreak) goes past the screen, and the Home button after a tournament can be out of reach. That is so today as well, but an installed app has no browser bar to reload with. Changing the phone layout is not part of this work.
4. **Bigger outcome (recommended off): the installed game works offline.** Bot and two-player matches could then open without a network. It takes a service worker, and rules for replacing an old version, which could leave players on different versions for online play. Not part of this request.

## Implementation plan

The page switches its icon off and has nothing for home screens. The idea is one 16×16 pixel drawing that everything comes from. Added: one SVG that Vite puts inside the page, three PNG files, one manifest and one test. The line that turns the icon off is replaced. No new dependency, and no game or relay code changes.

**Files**

- `src/icon.svg`: new, the drawing, about 1 kB
- `public/apple-touch-icon.png` (180×180), `public/icon-192.png`, `public/icon-512.png`: new, square and without transparency, because the systems cut the corners themselves
- `public/manifest.webmanifest`: new
- `index.html`: replace the "No icon" comment and its line
- `relay/test.mjs`: one new test
- `README.md`: the sentence about files beside `index.html`
- `docs/designs/gorillas.md`: the "Build:" paragraph
- `docs/designs/app-icons.md`: this plan

No `VERSION` or `CHANGELOG.md` change: as with the link preview, they cover the game itself.

**The tags**

```html
<!-- Inside the page, so that it works from disk and browsers do not ask the relay for a missing icon, which counts as a request. -->
<link rel="icon" type="image/svg+xml" href="/src/icon.svg?inline" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<link rel="manifest" href="/manifest.webmanifest" />
```

`?inline` is needed: in a trial build without it, Vite wrote the SVG as a separate file.

**The manifest**

```json
{
  "name": "Gorillas",
  "start_url": "./",
  "display": "standalone",
  "background_color": "#0a3fc4",
  "theme_color": "#0b1a4a",
  "icons": [
    { "src": "icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

The colours are the ones the page already uses. "maskable" lets Android cut the icon to a circle or another shape. Eyes, nostrils and mouth lie inside the safe circle; only the background, shoulders and outer fur may be cut.

**How the PNG files are made**

Once, from `src/icon.svg`, on a Mac with ImageMagick. `sips` draws the 16×16 pixels, because ImageMagick's own SVG drawing loses details one pixel wide. Each pixel is then enlarged by a whole number, so edges stay sharp, and the margin continues the edge pixels:

```bash
sips -s format png -z 16 16 src/icon.svg --out icon-16.png
# size, enlargement, margin: 180 10 10 | 192 9 24 | 512 24 64
magick icon-16.png -scale 384x384 -virtual-pixel Edge -set option:distort:viewport 512x512-64-64 \
  -filter point -distort SRT 0 +repage -strip -define png:color-type=3 icon-512.png
```

**Steps**

1. Make a git worktree on the branch `app-icons` from `origin/main`. Run `npm ci`, `npm ci --prefix relay` and `npm run build` there, since a new worktree has no dependencies or build. The branch `feat/how-to-play` also changes `index.html`, in another place.
2. Write the test first and see it fail because the icons are missing, not for another reason.
3. Copy the approved drafts from `.claude/scratch/app-icons/draft/` in the main folder (git ignores it, so the worktree lacks it). Add the tags and the manifest.
4. Update the README and the design document.
5. Run all checks. A second agent reviews the change and runs them again.
6. Show you the result. Commit and open a pull request when you say so. Merging it deploys the game.

**What can fail**

- An icon is missing or has the wrong size: the browser shows a plain one, and the game still works. The test catches it before a deploy.
- Safari before version 26 does not show SVG tab icons: those visitors probably see no icon or a letter, much as today.
- `index.html` is opened from disk: browsers cannot read the manifest there and may write a line in the developer console. The game and the tab icon work.
- An icon is changed later: browsers and phones can keep the old one for a long time.

**Tests**

1. New automatic test in `relay/test.mjs`, "the page has icons": the page's `rel="icon"` starts with `data:image/svg+xml,`; the touch icon gives status 200, type `image/png` and 180×180; the manifest gives status 200 and is valid JSON with a name, `start_url` and `display`; it lists 192 and 512 icons and a maskable one; and every listed icon gives status 200, type `image/png` and the size it states. Expected: fails before, passes after.
2. `npm test`, `npm run build` and `npm --prefix relay run check`. Expected: all pass.
3. Serve the build locally and open it in Chrome. Expected: the gorilla in the tab, and no manifest errors under Application in the developer tools.
4. Open `dist/index.html` from disk. Expected: the game starts and the tab has its icon.
5. After the deploy: get the four files from the live address. Expected: the same bytes as in the repository.
6. Add the live game to a real phone's home screen. This checks the icon and that the game opens, not that it can be played on a phone. Only the owner can do this one.

### Prior art & build-vs-reuse

- **What exists:** the gorilla, its colours and the logo yellow in this project; Vite's own embedding of files; the relay's file serving.
- **Reuse or build:** reuse all of these. An icon generator package would add a dependency and many files for old devices.
- **Strongest evidence against:** web.dev recommends a separate maskable picture, because its margin makes the normal icon look smaller. One picture is used for both here, since the margin is moderate. They are listed as two entries, as web.dev advises.
- **What the research changed:** WebKit states that Safari 26 supports SVG and `data:` icons, so no extra PNG tab icon is needed. Chrome's list requires 192 and 512 pixel icons. Cloudflare states that existing files are free and unlimited, so the icon files cost no requests.
- **Where it stopped:** one pass over those four sources (webkit.org, two on web.dev, developers.cloudflare.com), read on 2027-01-01. Another would not change the approach.

### Alternatives

- **Only a tab icon.** Smallest, but you also asked for app icons.
- **`favicon.ico` and a full set of sizes.** Helps old browsers; more files for few visitors.
- **The sun's face or the letter G.** The sun already has a face and reads well, but the game is about gorillas. A G says little.
- **A rendered 3D picture from the game.** Richer at large sizes, blurred in a tab.
- **A separate picture for maskable.** One more file, for a slightly larger face in Chrome's normal icon.

### Trade-offs

- The PNG files are made by hand, so a changed drawing means making them again.
- The app can be installed on phones, although the game is made for desktop browsers and phones are not tested. Some buttons can be off screen there.
- The installed app needs a network connection to open.

### What can't be undone

Nothing is lost or exposed: the files contain only a drawing and the game's name. After a revert, browsers can show the old icon for a while, and people who installed the game keep the shortcut until they remove it.

### What's still uncertain

- How the icon looks on a real phone and in Safari. So far it was only drawn in the cut shapes, not tried on a device.
- What Safari before version 26 shows instead.
- Chrome's install offer was not tried. The manifest follows its published list, but Chrome also waits until a visitor has used the page for a while.

## Review record

- F1: fixed: the steps install the dependencies, build first, and copy the drafts from the main folder
- F2: fixed: decision 3 and the trade-offs name the phone limit, and the phone check covers only the icon and opening the game
