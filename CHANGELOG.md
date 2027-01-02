# Changelog

Notable changes to the game, newest first. The current version number is in `VERSION`. It is separate from `VERSION` in `src/net.ts`, which only tells whether two online players can play each other.

## 0.6.4 - 2027-01-02

### Changed

- The old address now shows a page that says the game has moved, with a link to [gorillas.natcraft.studio](https://gorillas.natcraft.studio). An invite link to the old address no longer joins a game: ask your friend for a new one from the new address.

## 0.6.3 - 2027-01-02

### Changed

- The game has a new address: [gorillas.natcraft.studio](https://gorillas.natcraft.studio). It runs on its own server with Laravel, which also passes the messages between two online players. The new address does not use Cloudflare. The old address still works for now.
- An update of the game ends online matches in progress. Before, they could go on.

## 0.6.2 - 2027-01-02

### Changed

- Modern has its own menus: dark see-through panels, thin lines and a plain typeface. They are solid for players who ask their computer for less transparency.
- Modern measures its own speed during a match. Below about 48 frames per second it lowers the quality of the picture a step when a turn begins, and takes a step back that brings nothing.

## 0.6.1 - 2027-01-02

### Changed

- Hits look real in Modern: a fireball with sparks, dust in the colour of the wall, and rough pieces of brick, concrete, plaster or glass. A gorilla that is hit bursts into dust and tufts of fur.
- Modern has its own flag of cloth, sheets of paper that bend in the wind, a stone that looks like a rock, and round fireworks that glow. Its menus still have the old look.

## 0.6.0 - 2027-01-01

### Added

- Modern graphics, the new default: a sky calculated for the time of day, brick, concrete and glass buildings, a street, furry gorillas, and a start page with realistic landmarks and moving water. Flying pieces, fireworks and menus still have the old look.
- A button on the start page switches between Modern and Old school, the original look. The choice is saved in a cookie.

## 0.5.0 - 2027-01-01

### Changed

- Angle and velocity are set with two sliders instead of typed. A number above each slider shows the value, and both go back to 45° and 50 m/s every turn. The sliders move in whole steps.

## 0.4.1 - 2027-01-01

### Changed

- The line in the lower right corner also says who created the game.

## 0.4.0 - 2027-01-01

### Changed

- Opening an invite link no longer joins at once as "Guest". It shows the join page with the code filled in, and the player types a name first.

## 0.3.0 - 2027-01-01

### Added

- An invite link for online games. The player who creates a game can copy it, and opening it joins that game as "Guest".

### Fixed

- A code that no longer works leaves the waiting screen at once.

## 0.2.1 - 2027-01-01

### Changed

- The version number shows in the lower right corner of every page, not only the start page.

## 0.2.0 - 2027-01-01

### Added

- A "How to play" button on the start page that opens the rules.
- The version number in the lower right corner of the start page.

## 0.1.0 - 2027-01-01

First version.

### Added

- Gorillas in a 3D New York: take turns throwing an exploding stone by typing an angle and a velocity.
- Three ways to play a match: against the bot, two players on one computer, or online with a five-character join code.
- Local tournaments for 3 to 12 players, with a results table and tiebreaks.
- Hits tear holes in buildings, and parts left hanging in the air fall down.
- Wind that changes every round and shows in the clouds, blown paper and a rooftop flag.
- A sky that follows the local clock, with a sun or moon that looks shocked when a stone flies close.
- A victory dance with fireworks.
- A relay for online play, which runs on Cloudflare.
- The game builds to a single `index.html`. Everything except online play works without a network connection.
