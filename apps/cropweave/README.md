# CropWeave Beta

CropWeave selects a puzzle at midnight in `America/Los_Angeles` (PST or PDT). All browsers use the same Pacific date. Lineup uses each browser’s local date. There is no daily publishing job for CropWeave. The scheduled GitHub workflow still serves WireWise.

The static calendar includes 767 consecutive dates from November 26, 2026 through December 31, 2028. Future puzzles and best-known layouts are intentionally public. A timer switches open tabs at midnight and the game rechecks on focus, visibility changes and page restoration. An unfinished farm stays playable until the player chooses **Play today’s farm**. Reloading opens the current date. Saves remain keyed by puzzle date.

## Editorial workflow

```sh
npm run cropweave:review -- 2026-11-26
python3 -m http.server 4174 --directory reports/cropweave
node apps/cropweave/scripts/swap.mjs YYYY-MM-DD
npm run build && npm run cropweave:verify
```

The review page lists 14 dates with playable plots and benchmark metrics. Swaps require a compatible reserve and a future date. Verification protects every date through today against changes from the base commit. Build and deploy once after extending the archive. Extend it before the last date, since the game falls back to the last available farm if the calendar runs out.

```sh
node apps/cropweave/scripts/generate.mjs calendar 1132 apps/cropweave/content/archive.json
node apps/cropweave/scripts/generate.mjs balance 2000 apps/cropweave/content/balance.json
```

Calendar generation keeps the existing prefix and backtracks among newly generated days. The two-year schedule draws from solver-checked candidates matched to weekdays after the last tile unlock. Each hand is unique. From December 12, 2026 onward, consecutive rules must differ and farms with both flower types must include a Beehive. The balance sample uses the weekday templates with staggered unlocks. Contribution means a tile type's average attributed share when it appears on a best layout. Irrigation, protection and pollination are allocated to their sources, and the flower/hive bonus is split between the two cooperating tiles. River coins stay attributed to terrain. The reported layout pattern compares edge and interior occupancy.

Simulated annealing and a separate beam search estimate benchmarks. Bounded exhaustive search labels a score proven only if it finishes and agrees. The release archive retains the selected benchmark and its alternate layouts. Scoring is frozen per puzzle version. A future tuning pass should add a rules version and use it for unplayed dates, and should keep the old rules in the client. Human difficulty and finish-time calibration continue during Beta.

## Hosting and telemetry

The normal build works as static Cloudflare assets. The game writes bounded, anonymous beta event batches to local storage when network telemetry is disabled. For a Pages deployment with Functions, apply `migrations/0001_events.sql` to a D1 database, bind it as `CROPWEAVE_ANALYTICS`, and build with `npm run build -- --cropweave-analytics`. Worker Static Assets hosting requires routing the events handler through its Worker before enabling that build option. The game can load and finish without D1.

The hub and game carry Beta wording, and the public game is included in the Daily Den sitemap. The [asset ledger](ASSETS.md) records the Beta sprites. Tiny Fox Art Co. art, broader name and handle clearance, and a separate Lineup promotion are public-launch follow-ups.

## Achievements

CropWeave derives all 28 achievements from completed daily results stored in the browser. Each daily result carries its release flag, rule card, weekday, and plot size alongside the saved score, stars and Golden result. Practice and review runs do not qualify. The `BETA_ACHIEVEMENTS` flag lets new daily finishes count during Beta testing. Eligibility is recorded with each finish so earlier Beta results remain excluded. Streak records use Pacific puzzle dates, and Full almanac checks the rule cards defined by the game’s rules versions.

The percentages used to set targets for new puzzles live in `public/config.mjs`. Published puzzles keep their stored targets. Use the CropWeave dashboard to monitor the three-star rate and Golden results before tuning future puzzles. Scores that exceed the shipped benchmark are counted separately.

Strategy badges compare the highest value per finished board, including locked tiles. New eligible records store six counts. Older eligible boards are evaluated using the published puzzle for that date. The rule count at completion preserves Full almanac when later editions add cards.
