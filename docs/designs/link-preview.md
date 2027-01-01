# Show a picture, name and short text when a link to the game is shared

## ELI5

When you paste the game's address into a chat or a post today, people see a bare link. This adds the information that chat apps and social networks look for: a name, a short text and a picture.

The picture is made from the real game: a gorilla dancing on a rooftop at sunset, under fireworks, next to the big pixel GORILLAS logo. A draft already exists.

The picture is one extra file next to the game on the same address. The game itself does not change, and players do not download the picture.

One automatic test checks that the picture is really there and has the right size, so the preview cannot break unnoticed.

It becomes visible the next time the game is deployed.

## Before → after

| Where | Before | After |
|---|---|---|
| Link in a chat or post | The address, at most with the word "Gorillas" | Large picture, "Gorillas", and "Two gorillas stand on New York rooftops and take turns throwing exploding stones. Play the bot, a friend or a whole tournament in your browser." |
| Search results | Text picked by the search engine | The same short text is offered |
| Files in a build | `dist/index.html` | `dist/index.html` and `dist/og.png` (about 60 kB) |
| Opening `index.html` straight from disk | Works | Works, also without the picture |

## Why it matters

Online play starts with one person sending the address to another. A picture of the game shows at once what the link is.

## What caused this work

You asked for Open Graph headers, so that a shared link shows an image, a name and information in a beautiful way.

Checked on 2027-01-01: `index.html` has a title but no preview tags or description. The relay already serves every file in `dist/`, so a picture placed there gets its own address without any relay change. In a trial build, Vite kept the tag unchanged and copied the picture.

## Big decisions

1. **Picture: a staged scene from the game with the logo.** Pick: yes, the sunset draft. An ordinary screenshot has menus or score panels that are unreadable when small. Daytime and night were also tried; sunset had the strongest colours.
2. **Text in the picture: "Two gorillas. One skyline. Exploding stones."** Pick: yes. Some apps show only the picture and the name, so the picture should explain itself.
3. **Write the live address directly in the page.** Pick: yes. Previews need a full address, and the game has one. Someone who runs their own copy must change it, or their preview shows your picture and points to your game.
4. **Bigger outcome (recommended off):** invite links. Instead of a five-character code, the host sends a link that opens the game and joins the match, with a preview such as "You have been challenged". It takes a new address form, joining from the address in `src/main.ts`, and a relay that changes the preview text for such links.

## Implementation plan

A shared link has nothing to show, because the page lacks the tags that apps read. The idea is to add those tags to the page's head and put one picture beside the page. Added: a few lines of HTML, one PNG and one test. No new dependency, no relay or game code changes, and nothing can be deleted.

**Files**

- `index.html`: the tags below, directly after `<title>`
- `public/og.png`: new, 1200×630. Vite copies everything in `public/` to `dist/`
- `relay/test.mjs`: one new test
- `README.md`: the sentence about the build result, and what to change when you run your own copy
- `docs/designs/gorillas.md`: the "Build:" paragraph. The Distribution Plan section is left alone, because the branch `deploy-on-merge` changes it
- `docs/designs/link-preview.md`: this plan

No `VERSION` or `CHANGELOG.md` change: they cover the game, and the game does not change.

**The tags**

```html
<meta name="description" content="Two gorillas stand on New York rooftops and take turns throwing exploding stones. Play the bot, a friend or a whole tournament in your browser." />
<!-- What a shared link shows. Needs full addresses. Apps remember a picture by its address: give a new picture a new name. -->
<meta property="og:type" content="website" />
<meta property="og:url" content="https://gorillas-relay.bjorkgard.workers.dev/" />
<meta property="og:title" content="Gorillas" />
<meta property="og:description" content="Two gorillas stand on New York rooftops and take turns throwing exploding stones. Play the bot, a friend or a whole tournament in your browser." />
<meta property="og:image" content="https://gorillas-relay.bjorkgard.workers.dev/og.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="A pixel gorilla dances on a rooftop at sunset under fireworks, beside the title Gorillas" />
<meta name="twitter:card" content="summary_large_image" />
```

The first four Open Graph tags that the standard requires are type, url, title and image. Width and height let Facebook show the picture on the very first share. The last line asks X for the large picture; X takes the rest from the Open Graph tags.

**Steps**

1. Make a git worktree on the branch `link-preview` from `origin/main`. Other sessions are working in the main folder, and it stays untouched.
2. Write the test first and see it fail.
3. Add the picture from the approved draft, and the tags.
4. Update the README and the design document.
5. Run all checks, then commit, push and open a pull request.
6. After the merge, the game must be deployed. If the workflow from `deploy-on-merge` is live by then, it does this. Otherwise, with your go-ahead: in the clean worktree, at the merged commit, with `VITE_RELAY=wss://gorillas-relay.bjorkgard.workers.dev` set, run the checks and then `npm run deploy` in `relay/`. Never from the main folder, where another session's unfinished changes could go live. Without that address online play would be turned off.
7. Check the live address (test 4).

**What can fail**

- The picture is missing or has the wrong address: apps show name and text without a picture. The new test catches this before a deploy.
- An app remembers the old, empty preview: some keep it for days. Facebook's Sharing Debugger can refresh it; others update by themselves.
- The picture is changed later under the same name: apps keep showing the old one. The comment beside the tags says to use a new name.
- The address of the game changes: the tags must change too, like the address in the deploy workflow.

**Tests**

1. New automatic test in `relay/test.mjs`, "a shared link has a picture": get the page from the local relay, require the exact public addresses in `og:url` and `og:image`, the name "Gorillas" in `og:title`, and the same text in `og:description` as in the page's description. Then get the picture's path from the local relay and require status 200, type `image/png` and the width and height that the tags state. Expected: fails before the change, passes after.
2. `npm test`, `npm run build` and `npm --prefix relay run check`. Expected: all pass.
3. Open `dist/index.html` from disk. Expected: the game starts as before, and the browser does not ask for `og.png`.
4. After the deploy: get the live page with `curl`, and then the picture from the exact address in its `og:image` tag. Expected: the tags are there, and the picture is byte for byte the one in the repository.
5. Paste the address into a chat app you use, as the real test of how it looks. Only the owner can do this one.

### Prior art & build-vs-reuse

- **What exists:** the Open Graph standard (ogp.me) and Facebook's image guide, both read on 2027-01-01. In the project: the relay's file serving, the logo and the victory scene.
- **Reuse or build:** plain tags by hand, reusing the game's own scene. A tag plugin or picture service would replace about ten fixed lines with a dependency.
- **Strongest evidence against:** Facebook remembers a picture by its address, so a changed picture under the same name is not picked up. Hence the comment about new names.
- **What the research changed:** width, height and picture description were added, and the size was set to 1200×630.
- **Where it stopped:** one pass. Another would not change the approach, because the tags are a fixed standard.

### Alternatives

- **Use an existing README picture.** No new picture, but it has the wrong shape, so apps crop it, and it lacks the big name.
- **Take the address from `VITE_RELAY` when building.** Would suit people who run their own copy, but adds build code, and builds without an address would need a special case.
- **Draw the picture on the server for each link.** Only useful together with invite links.
- **Keep the picture's script in the repository.** Another part to maintain for one picture. A copy is kept in the local work folder, outside git.

### Trade-offs

- The address of the game is written in one more place.
- The picture goes out of date if the look of the game changes, and must then be made again by hand.
- A build is now two files if you want the preview, though the game still needs only one.

### What can't be undone

A preview that an app has already shown or stored can stay there after a revert. It contains only the game's picture, name and public address, so nothing private is exposed. The address becomes easier to find in the public repository; it is already inside every published page's code.

### What's still uncertain

- How each app crops and places the picture. The size is the one Facebook recommends, and the important parts are away from the edges, but it has not been tried in any app.
- Whether X reads the tags exactly as described was taken from third-party guides, not from X's own documentation.

## Review record

- F1: fixed: the test now checks the exact addresses, name and text, the example has the real text, and the live check uses the address from the live page
- F2: fixed: a manual deploy runs only from a clean worktree at the merged commit, with the relay's address set, after the checks
