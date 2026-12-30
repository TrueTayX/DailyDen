# Daily Den homepage analytics

Use one Cloudflare D1 database named `dailyden-analytics` for the homepage and future Daily Den game analytics. The homepage owns `homepage_activity` and its reporting views. Gameplay can use its own tables in the same database. Lineup.Day has a separate deployment and keeps its existing database.

## Production setup

1. Create `dailyden-analytics` in Cloudflare D1. Run [the homepage migration](migrations/0001_homepage.sql) in its D1 Console.
2. In [wrangler.jsonc](wrangler.jsonc), replace `REPLACE_WITH_DATABASE_ID` with the database UUID. Deploy from this directory with `npx wrangler deploy`. The config binds the database as `HOME_ANALYTICS` and attaches the Worker to the `dailyden.games/api/home-analytics/events*` route. Existing site hosting continues to serve the homepage and game assets. The database UUID is a resource identifier.
3. If deploying through the Cloudflare dashboard, create a Worker named `dailyden-home-analytics` using [worker.mjs](worker.mjs), add the same D1 binding and route, and deploy. Leave the public workers.dev and preview URLs disabled.
4. Visit the production homepage with browser privacy signals off. Open a game tile, return from one of the owned games using its Daily Den link, and check the reporting views below. Network requests to the collector should return HTTP 204. The site works if the analytics endpoint is absent or unavailable.

## Dashboard

Open [Daily Den analytics](https://dailyden.games/analytics/). In **Workers & Pages → dailyden-home-analytics → Settings → Variables and Secrets**, add a **Secret** named `ANALYTICS_ADMIN_SECRET` with a randomly generated password of at least 32 characters. Save it in your password manager. Replace the Worker code with the current [worker.mjs](worker.mjs) and deploy. Keep the existing D1 binding. Under **Domains**, replace the route with `dailyden.games/api/home-analytics/events*` if it lacks the trailing wildcard. Cloudflare requires the wildcard for dashboard requests that use query parameters for sign-in, sign-out, and reports. The Worker still checks the exact request path. No new D1 migration is needed for the dashboard.

The dashboard shows date-filtered daily uniques, total views, referral sources, clicks by action and day, and a CSV download. Its 12-hour sign-in is stored in a secure, HttpOnly cookie. Replacing the secret invalidates existing sessions. Use a distinct, randomly generated password for this dashboard.

## D1 Console queries

```sql
SELECT * FROM homepage_daily ORDER BY day DESC LIMIT 30;
SELECT * FROM homepage_referrals ORDER BY day DESC, unique_browsers DESC;
SELECT * FROM homepage_clicks ORDER BY day DESC, clicks DESC;
```

Use the first query for unique browsers and total homepage loads. The second breaks visits down by source. A browser arriving from several sources counts under each source and once in the daily total. The third shows total clicks and unique clickers per game tile and footer action. For a source-by-click report, group `homepage_activity` by `day, source, target` and filter out `target = 'visit'`. Clicking a game tile measures intent to open the game.

Days start at midnight Pacific. Browser storage resets, separate devices, privacy signals, and blockers affect the totals. Tracking begins after setup. Referrals use the referring hostname and recognize the paths of Daily Den’s games. A link from an owned game can explicitly use `?from=lineup`, `?from=unruled`, `?from=wirewise`, or `?from=cropweave`. Lineup links that send a normal `lineup.day` referrer are recognized without a tag. Missing or suppressed referrers are counted as direct unless an owned-game tag is present.

The dashboard report is accessible only with a signed-in session. D1 stores a daily hash of the browser’s random ID, the day, source, tracked action, and a count. The client sends its random ID to the collector for hashing. Its requests omit credentials and respect GPC and DNT.

## Add CropWeave to an existing dashboard

1. In the `dailyden-analytics` D1 Console, run [the CropWeave migration](migrations/0002_cropweave.sql).
2. Replace the code for `dailyden-home-analytics` with the updated [worker.mjs](worker.mjs) and deploy. Keep the existing `HOME_ANALYTICS` binding, dashboard secret, and `dailyden.games/api/home-analytics/events*` route.
3. Play CropWeave with browser privacy signals off and open the [CropWeave report](https://dailyden.games/analytics/?game=cropweave) under the same sign-in. Select **Refresh** to load the latest counts.

CropWeave counts a browser once a day for visits, once per daily puzzle for first placements and finished farms, and once per puzzle per day for completed puzzles reopened. Practice play does not enter the official funnel. Button clicks count individually. The share metrics include copy attempts, copy successes and failures, and arrivals from tagged result links. Achievement counts come from newly earned badges. Collection begins after the migration and Worker update. Counts reflect the Pacific day on which the collector received the event.

To enable Golden farm and above-benchmark counts, deploy the latest [Worker](worker.mjs). It writes to the existing CropWeave activity table. Achievement events are deduplicated per browser and badge. No additional database migration is required.

## CropWeave launch metrics

Deploy the single file `worker.mjs` on `dailyden-home-analytics` with the existing D1 binding and admin secret. No migration is needed after 0002. Deploy the Worker first when possible. The dashboard detects older reports and displays a notice until the Worker is updated. The site does not automatically refresh reports.

* Untagged historical traffic belongs to Beta. Production browser keys use a separate prefix. All releases counts a browser in each release it used.
* Return rates use first visits in the selected range. The numerator counts a visit exactly one or seven Pacific dates later, including returns after the end of the selected range. Only complete return days contribute to either count.
* Tutorial counts use the first automatic tour and reaching its final lesson. Manual replays are excluded. Lineup traffic uses the lineup.day host or a recognized from, ref or utm_source tag. No raw referrer is submitted.
* New finishes store elapsed seconds in the existing detail field. Elapsed time includes breaks. Missing or implausible durations over seven days are excluded from the median. The range median includes every measured finish.
* The share rate counts tracked finishes with at least one successful native share or copy per browser and puzzle, even if shared later. Attempts, successful actions and Save Image clicks have separate totals. A share sheet cannot confirm delivery. Image saving cannot confirm the file was kept.
* Historical visits and stars support retrospective return and star rates. Other new measurements begin when both the client and Worker are deployed.

## CropWeave referral sources

Use links like `https://dailyden.games/cropweave/?from=reddit`. Shared results use `?ref=share`, which takes priority. Otherwise the first recognized tag in `from`, `utm_source`, then `ref` wins, followed by the referring site. Supported labels include lineup, reddit, facebook, google, bing, instagram, discord, x, dailyden and newsletter. The client sends only a category and the Worker checks it against a fixed list.

The source table groups visitors by their first recorded visit per release, including when that visit preceded the report dates. The daily visit key keeps the first source on repeat visits. Earlier visits without a source remain separate. Each visitor counts once per action in the date range, including successful copies and native shares under Shared. Next-day returns follow the same eligibility rule as the main report. Lineup and shared-link visit totals still measure incoming visits by day.

Deploy the updated single-file Worker using the existing binding and secret. No migration is required. Older Workers accept visits but ignore the new source field.

## Add WireWise to an existing dashboard

1. In the `dailyden-analytics` D1 Console, run [the WireWise migration](migrations/0003_wirewise.sql). It only adds new tables.
2. Replace the code for `dailyden-home-analytics` with the updated [worker.mjs](worker.mjs) and deploy. Keep the existing `HOME_ANALYTICS` binding, dashboard secret, and route.
3. Play WireWise with browser privacy signals off and open the [WireWise report](https://dailyden.games/analytics/?game=wirewise) under the same sign-in.

Until both steps are done the game works normally, its events are dropped, and the WireWise tab shows a notice. The homepage and CropWeave reports are unaffected.

## WireWise metrics

* A set is one day's four puzzles. Starts and solves count once per browser per puzzle, and finished sets once per browser. A start is the first light pressed or hint used. Practice replays are excluded and have their own count.
* Each solve stores the rating, presses over par, hints, restarts, whether highlights were used, and elapsed seconds. Free test presses are not part of the press count. Times include breaks, and times over seven days are excluded from the medians.
* `offer` counts puzzles where the game suggested highlights to a player who was well over par.
* Tutorial counts use the practice board that opens on a first visit. Opening it again from Help or Settings is counted only as a button click.
* Sources, return rates, releases and share rates follow the CropWeave rules above. Shared results link to `/wirewise/?ref=share`.
* `BETA` in `apps/crosswired/public/config.mjs` sets the release. Setting it to `false` at launch gives every browser a fresh first visit under Production.
* The game's button names in `apps/crosswired/public/buttons.mjs` must also be in `wireButtons` in the Worker. The Worker rejects a batch that contains a name it does not know, so deploy the Worker before a game version with a new button. A test compares the two lists.
