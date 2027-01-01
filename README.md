# gorillas

A browser remake of the 1991 QBasic game Gorillas: two gorillas stand on New York rooftops and take turns throwing exploding stones.

![The home page at night: the Gorillas title and five menu buttons over a lit New York skyline](docs/images/home.png)

## How to play

Each turn:

1. Drag the angle slider, from 0 to 90 degrees. 0 is straight across, towards your opponent; 90 is straight up.
2. Drag the velocity slider, from 1 to 100 m/s.
3. Click Throw.

The numbers above the sliders show what you have set. With the keyboard, the arrow keys move a slider, and Enter goes from angle to velocity and then throws. Both sliders go back to the middle after every turn.

- Only a direct hit on a gorilla scores. If you hit yourself, your opponent gets the point.
- Stones blow holes in the buildings. The holes stay for the rest of the round.
- A hit ends the round, and a new city appears.
- Wind blows up to 15 m/s to the left or right and changes each round. Check the bar at the top, or watch the clouds, flying paper and flag.
- Players take turns throwing, and also take turns starting each new round, whoever scored.
- The first to the chosen number of hits wins: 1 to 10, normally 3.

The sky follows your computer's clock, through night, dawn, day and dusk.

![A daytime match: a stone flies past the shocked sun, above two gorillas and buildings with holes in them](docs/images/throw.png)

## Graphics

The game has two looks. New players see Modern, with a realistic sky, city, water, gorillas and explosions. The Graphics button on the start page switches to Old school, the original look, and back. The choice is saved in a cookie named `graphics`, the only thing the game stores on your computer. Both looks play the same, and two online players can each use their own.

The pictures on this page show Old school.

## Ways to play

- **Play the bot:** you against the computer.
- **Two players, one computer:** take turns at the same keyboard.
- **Play online:** one player creates a game and sends the other a link or the five-character code. Opening the link shows the join page with the code filled in; they type a name and join.
- **Tournament:** 3 to 12 players on one computer. Everyone plays everyone once, and a tie for first place is settled with more matches.

![A gorilla dancing on a rooftop under fireworks, beside the result Kong 3, Mighty Joe 1](docs/images/victory.png)

## Run it

You need [Node.js](https://nodejs.org) 24 or later and a desktop browser with WebGL 2. Phones and tablets are not supported.

Install the dependencies:

```bash
npm install
```

Start a development server, then open the address it prints:

```bash
npm run dev
```

Or build the game:

```bash
npm run build
```

The result is `dist/index.html`, a single file that you can open straight from disk. The `og.png` beside it is only for link previews, and `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` and `manifest.webmanifest` are the app icons and app information.

## Online play

Online play needs a relay: a small server that passes messages between the two players. It runs on Cloudflare, so you need a Cloudflare account. Without a relay address the game says that online play is unavailable. All other modes work without a network.

If you run your own copy, change the addresses in the `og:` tags in `index.html` and in `relay/test.mjs`, so that shared links show your game's picture.

All commands below start in the main folder. Install the relay's dependencies:

```bash
npm --prefix relay install
```

Sign in to Cloudflare:

```bash
(cd relay && npx wrangler login)
```

Create your settings file, if you do not have one:

```bash
cp .env.example .env
```

Deploy the relay. This also builds the game and publishes it at the relay's address:

```bash
npm --prefix relay run deploy
```

In `.env`, set `VITE_RELAY=wss://<host>`, where `<host>` is the host name that the deploy printed, with no slash at the end. The address is built into the game, so deploy again:

```bash
npm --prefix relay run deploy
```

## Development

The source is in `src/` (drawing in `src/render/`, with the Modern look in `src/render/modern/`) and the relay in `relay/`; see the [design document](docs/designs/gorillas.md) and the one for [the two looks](docs/designs/modern-graphics.md).

Run the game's tests:

```bash
npm test
```

Check the relay. This needs the relay's dependencies (see Online play) and a built game (`npm run build`):

```bash
npm --prefix relay run check
```
