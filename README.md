# Daily Den

Daily Den is a home for daily puzzle games at [dailyden.games](https://dailyden.games/).

- `apps/home/` is the homepage.
- `apps/unruled/` contains Unruled, previously called Rulebreaker, including its source, dated puzzle catalog, tests, and analytics migration.
- `apps/crosswired/` contains WireWise, its generator, and the daily calendar.
- `apps/cropweave/` contains CropWeave, its dated archive, solver, and review tools.
- Lineup.Day opens the existing site at [lineup.day](https://lineup.day/).

## Upload to Cloudflare Pages

Upload the checked-in `dist/` folder from `main` using Cloudflare Pages Direct Upload. If uploading a zip, put `index.html`, `unruled/`, `wirewise/`, and `cropweave/` at the top level of the archive. The folder includes the homepage, three games, and their assets. Direct Upload uses the static build with analytics off.

## Run checks and build

Use Node.js 22 or later. There are no npm dependencies to install.

```sh
npm test
npm run build
```

Serve `dist/` with a static HTTP server to try the homepage and all three games. The routes are `/`, `/unruled/`, `/wirewise/`, and `/cropweave/`. To work on Unruled by itself, run `npm --prefix apps/unruled run dev`.

After updating an app, run `npm run build` and commit the resulting `dist/` changes. CI rebuilds the site and checks for differences.

The shared footer lives in `packages/shell/`. When adding a game, register its page and a distinct feedback email subject in `scripts/build.mjs`.

## Cloudflare Pages Git deployment

Connect this repository, set the build command to `npm run build`, and set the build output directory to `dist`. Attach `dailyden.games` to that Pages project. Analytics is off by default. To enable it, apply `apps/unruled/migrations/0001_analytics.sql` to a D1 database, bind it as `RULEBREAKER_ANALYTICS`, and set the Pages build command to `npm run build -- --analytics`. The Unruled client sends events to `/unruled/api/events`.

Unruled keeps its existing storage keys. Browser saves from a different origin, such as the private playtest, stay with that origin.

## WireWise calendar

WireWise uses midnight in `America/Los_Angeles` and has four puzzles per day. Lineup.Day uses the browser’s local date. A fixed timezone keeps the static publication schedule consistent for everyone. The release workflow runs shortly after midnight in both Pacific offsets. It advances `published-through.txt`, rebuilds `dist/`, and pushes the release to `main` for the connected Cloudflare Worker. Only released days are in `dist/`. The future archive and reserves are visible to readers of this repository.

Run `npm run crosswired:review -- YYYY-MM-DD` and serve `reports/crosswired/` locally to play through the next 14 days and read the metrics. Review builds include unreleased puzzles. Use `node apps/crosswired/scripts/swap.mjs RESERVE_ID` to replace an unpublished puzzle with a compatible reserve. Run `npm run build && npm run crosswired:verify` after changes.

The 33 starter families cannot supply at least two new families per day under a 21-day cooldown. The scheduler enforces ten intervening days for each stamp family and ten for each concrete goal board. All-off and all-on warm-ups cycle separately. Five advanced families become eligible at two-week intervals. The generator balances uses within tier and probe limits. Human playtesting and difficulty calibration are editorial steps.

From January 4, 2027, sets follow an easier ramp, set by `RAMP_FROM` and `rampRules` in `apps/crosswired/scripts/calendar.mjs`:

1. The warm-up has a pattern from `SIMPLE`, a par of two, and no overlap between presses.
2. Puzzle 2 uses the same pattern on a 5 by 5 board, with at most two lights flipped twice.
3. Puzzle 3 has a new pattern. Advanced patterns wait for Thursday to Saturday.
4. The finale is a Split of both patterns. From Sunday to Thursday its par is five and it has an order in which every press helps. Friday and Saturday have larger boards and no such limit.

Pattern families rest for seven days under the ramp, and a warm-up board can return after a year. `npm run crosswired:verify` checks these rules. To rebuild the calendar, generate it to a new file, replace `calendar.json`, and run `paint.mjs`. Days before the ramp come out the same, so published puzzles do not change.

Goal pictures live in `apps/crosswired/scripts/pictures.mjs`. Run `node apps/crosswired/scripts/paint.mjs YYYY-MM-DD` to give abstract goals from an unpublished date onward a picture. It moves each start by the same lights as its goal, so solutions and par stay the same. Pictures start on January 4, 2027. Run it again after regenerating the calendar.

## CropWeave

See the [CropWeave release and review guide](apps/cropweave/README.md) for the daily calendar, reserve swaps, scoring versions, and optional telemetry.

## WireWise interface

Square and round light shapes are reserved for Split. A Split partition assigns square lights to one hidden pattern and round lights to the other. The generator stores the square light positions in `split.marked`. Locks use a dashed tile outline and lock badge. Wrap uses edge arrows.

Each puzzle in the day has its own bulb color, set by `data-lamp` in `style.css`. High contrast uses one color. Pressing a light draws wires to the lights it flips. `wires.mjs` works out their routes, and `effects.mjs` has the optional sound, vibration, and sparks. Reduced motion shows the wires without animation. The B612 font is self-hosted under the license in `public/fonts/`.

New players start on a practice board (`tutorial.mjs`), which they can reopen from Help or Settings. The practice board and the animated examples in Help (`help.mjs`) are small working boards from `practice.mjs`, drawn with the same code as the daily puzzles (`panel.mjs`). They never touch daily progress or scores.

The first press of each puzzle is a free test: the lights flip, then flip back, and the press is not counted. Boards with two patterns give one free test for round lights and one for square lights. A press that follows a hint or solves the board always counts. A Perfect set is four Perfect ratings. `stats.mjs` works out a player's stats from the rounds saved on their device, so past days follow the current rating rules.

Show highlights is a button beside Hint, and the game suggests it once a solve is three presses over par.

The goal thumbnail uses the board’s light shapes at the same positions, with filled lights for on and hollow lights for off. Board labels identify each light as square or round before announcing its state.

Homepage tracking and private D1 reports have a separate [setup guide](apps/home-analytics/README.md).
