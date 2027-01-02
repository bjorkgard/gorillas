# gorillas

A browser remake of the 1991 QBasic game Gorillas: two gorillas stand on New York rooftops and take turns throwing exploding stones.

![The home page at night: the Gorillas title and six menu buttons over a lit New York skyline](docs/images/home.png)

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

![A daytime match: a stone flies past the sun, above two gorillas and buildings with holes in them](docs/images/throw.png)

## Graphics

The game has two looks. New players see Modern, with a realistic sky, city, water, gorillas and explosions. The Graphics button on the start page switches to Old school, the original look, and back. The choice is saved in a cookie named `graphics`, the only thing the game stores on your computer. Both looks play the same, and two online players can each use their own.

The pictures on this page show Modern.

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

The result is `dist/index.html`, a single file that you can open straight from disk. The icons, the app information and `og.png`, the picture for link previews, are in `public/`.

## Online play

Online play needs a relay: a small server that passes messages between the two players. It is a Laravel command, `php artisan relay:serve`. Without a relay address the game says that online play is unavailable. All other modes work without a network.

To try it on this computer you also need PHP 8.4 or later and [Composer](https://getcomposer.org). Install the PHP packages:

```bash
composer install
```

Create your settings file, if you do not have one, and set `VITE_RELAY=ws://127.0.0.1:8090` in it:

```bash
cp .env.example .env
```

Start the relay, and `npm run dev` in a second terminal:

```bash
php artisan relay:serve
```

Open the game in two windows and join with the code. The invite link needs a web server that serves both the game and the relay, as below.

## Run it on a server

The game runs at [gorillas.natcraft.studio](https://gorillas.natcraft.studio), on a server managed by [Laravel Forge](https://forge.laravel.com). Laravel serves `dist/index.html`, nginx serves the files in `public/`, and nginx passes `/room/` on to the relay. There is no database.

If you run your own copy, change the address in the `og:image` tag in `index.html` and in `tests/Feature/PageTest.php`, so that shared links show your game's picture, and the addresses in `.github/workflows/deploy.yml`.

The server needs PHP 8.4 or later and Node.js 22.12 or later, which is enough to build the game; npm warns that the project asks for 24. In Forge:

1. Create the site from this repository, with zero-downtime deployments. Turn off "Push to deploy": GitHub asks for a deploy when the tests have passed.
2. Set the environment: `APP_ENV=production`, `APP_DEBUG=false`, an `APP_KEY` (`php artisan key:generate --show` makes one) and `VITE_RELAY=wss://<host>`, with no slash at the end.
3. Set the deploy script. Put this after Forge's own line that creates the release:

   ```bash
   set -e
   if [ "${FORGE_MANUAL_DEPLOY:-}" = 1 ]; then echo "Use Run workflow on GitHub: it tests the commit first."; exit 1; fi
   cd $FORGE_RELEASE_DIRECTORY
   git fetch origin "$FORGE_DEPLOY_COMMIT"           # the commit GitHub tested, not the newest
   git checkout --detach "$FORGE_DEPLOY_COMMIT"
   $FORGE_COMPOSER install --no-dev --no-interaction --prefer-dist --optimize-autoloader
   npm ci
   npm run build
   $FORGE_PHP artisan config:cache
   $ACTIVATE_RELEASE()
   sudo supervisorctl restart daemon-<id>:*
   echo "$FORGE_DEPLOY_COMMIT" > public/deployed.txt   # last: says that everything above worked
   ```

   Leave out the `supervisorctl` line for the first deploy, as there is no relay process yet. For the first deploy, open the deploy hook's address with `&forge_deploy_commit=<commit>` after it. The script refuses "Deploy now" in Forge, so the old version stays up.
4. Add a background process: `php artisan relay:serve`, in the site's `current` folder, one process only. Put its number in the `supervisorctl` line and deploy again.
5. Add this to the site's nginx configuration, inside the `server` block, and then request the certificate:

   ```nginx
   location /room/ {
       proxy_pass http://127.0.0.1:8090;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_read_timeout 120s;
   }
   ```

   The relay believes `X-Real-IP` when it counts connections per address: at most 30 a minute. That is safe because nginx overwrites the header and the relay listens only on 127.0.0.1.
6. Copy the deploy hook's address to GitHub, as the secret `FORGE_DEPLOY_HOOK` in the `production` environment.

From then on every merge to `main` runs the tests, deploys the tested commit and checks the live site. To deploy by hand, use "Run workflow" on GitHub. A deploy restarts the relay, which ends online matches in progress.

The relay takes at most 500 connections at once. It stores no games or messages, logs only warnings and errors, and keeps an address in memory for a minute to count its connections.

With Forge's settings, nginx keeps no log of visits over `https://`, so neither IP addresses nor the codes in invite links and room addresses are stored. Two exceptions:

- A request to `http://` is sent on to `https://` and ends up in nginx's general log, with its IP address and full address. That log starts a new file each day, and 52 old files are kept.
- When something fails, nginx writes the IP address and the request in the site's error log, which is kept in the same way.

## Development

The source of the game is in `src/` (drawing in `src/render/`, with the Modern look in `src/render/modern/`). The server is in `app/`: `app/Console/Commands/ServeRelay.php` starts the relay, `app/Relay/Rooms.php` has its rules, and `routes/web.php` serves the page. See the [design document](docs/designs/gorillas.md) and the ones for [the two looks](docs/designs/modern-graphics.md) and [the move to Laravel](docs/designs/move-to-laravel.md).

Run the game's tests:

```bash
npm test
```

Run the tests of the page and the relay. They need the PHP packages, and the page tests a built game (`npm run build`). The relay tests take about a minute:

```bash
php artisan test
node --test tests/relay.test.mjs
```

`relay/` is the old relay on Cloudflare. It still runs at the old address and will be removed. Do not run `npm --prefix relay run deploy`: it would publish the old address without its icons and link picture.
