const origin = 'https://dailyden.games'
const targets = new Set(['visit', 'lineup', 'unruled', 'switchlight', 'cropweave', 'sponsor', 'contact', 'privacy'])
const sources = new Set(['direct', 'daily-den', 'lineup', 'unruled', 'switchlight', 'cropweave'])
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/
const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
})

async function readJSON(stream, limit = 768) {
  const reader = stream?.getReader()
  if (!reader) return null
  const buffer = new Uint8Array(limit)
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)))
      if (size + value.length > buffer.length) {
        await reader.cancel()
        return null
      }
      buffer.set(value, size)
      size += value.length
    }
  } catch {
    return null
  }
}

const cookie = '__Secure-dailyden_analytics'
const sessionSeconds = 12 * 60 * 60
const encoder = new TextEncoder()
const dayMs = 86400000

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers
  } })
}

function sessionCookie(value, age) {
  return `${cookie}=${value}; Path=/api/home-analytics/events; Max-Age=${age}; Secure; HttpOnly; SameSite=Strict`
}

function validDay(day) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day
}

const cropSources = new Set(['lineup','share','reddit','facebook','google','bing','instagram',
  'discord','x','dailyden','newsletter','direct','other'])
const wireLevelEvents = new Set(['start', 'solve', 'offer'])
const wireSetEvents = new Set(['finish', 'reopen', 'replay', 'share_attempt', 'share_success', 'share_failure', ...wireLevelEvents])
const wireEvents = new Set(['visit', 'tour_start', 'tour_complete', 'button', ...wireSetEvents])
const wireButtons = new Set([
  'help-button', 'settings-button', 'sound-button', 'restart', 'highlights', 'hint', 'next', 'share', 'replay',
  'play-today', 'open-today', 'help-tutorial', 'settings-tutorial', 'tutorial-skip', 'tutorial-reset', 'tutorial-done',
  'contrast', 'assist', 'vibration', 'reset-tips', 'exit-replay', 'dismiss-tip', 'rule-locked', 'rule-split', 'rule-wrap',
  'help-example', 'close-help', 'close-settings-dialog', 'home', 'cropweave', 'sponsor', 'contact', 'privacy', 'about'
])
const cropMilestones = new Set(['start', 'finish', 'reopen', 'golden'])
const cropEvents = new Set(['visit', 'share_visit', 'share_attempt', 'share_success', 'share_failure',
  'achievement', 'practice', 'reveal', 'button', 'tour_start', 'tour_complete', 'lineup_visit', 'image_save', ...cropMilestones])
const cropButtons = new Set([
  'help-button', 'settings-button', 'pickup', 'scores-button', 'undo', 'finish', 'results', 'return',
  'tour-again', 'contrast', 'motion', 'preview-enabled', 'reset-tips', 'stats-button', 'tour-back',
  'tour-next', 'share', 'practice', 'reveal', 'show-solution', 'feedback', 'achievements-button',
  'home', 'switchlight', 'sponsor', 'contact', 'privacy', 'close-help', 'close-settings', 'close-tutorial',
  'close-score-detail', 'close-outcome', 'close-solution', 'close-stats', 'close-achievements'
])

function validCropEvent(event, day) {
  if (!event || typeof event.id !== 'string' || !uuid.test(event.id) || !cropEvents.has(event.kind)) return false
  if (event.kind === 'visit' && event.source !== undefined) return cropSources.has(event.source)
  if (cropMilestones.has(event.kind) &&
      (typeof event.puzzle !== 'string' || !validDay(event.puzzle) || event.puzzle > day)) return false
  if (event.kind === 'finish' &&
      (!Number.isInteger(event.stars) || event.stars < 0 || event.stars > 3 ||
       !Number.isInteger(event.coins) || event.coins < 0 || event.coins > 10000)) return false
  if (event.kind === 'share_success' && event.puzzle !== undefined &&
      (typeof event.puzzle !== 'string' || !validDay(event.puzzle) || event.puzzle > day || !['native','copy'].includes(event.detail))) return false
  if (event.kind === 'golden') return event.detail === 'matched' || event.detail === 'beat_best'
  if (event.kind === 'achievement') return typeof event.detail === 'string' && /^[a-z0-9-]{1,40}$/.test(event.detail)
  if (event.kind === 'button') return cropButtons.has(event.detail) ||
    (typeof event.detail === 'string' && /^score-category-[0-7]$/.test(event.detail))
  return true
}

async function storeCropEvents(request, env) {
  const input = await readJSON(request.body, 4096)
  const day = dayFormat.format(new Date())
  if (!input || (input.beta !== undefined && typeof input.beta !== 'boolean') || typeof input.visitor !== 'string' || !uuid.test(input.visitor) ||
      !Array.isArray(input.events) || !input.events.length || input.events.length > 16 ||
      !input.events.every(event => validCropEvent(event, day))) return json({ error: 'Invalid event batch.' }, 400)

  const hash = await crypto.subtle.digest('SHA-256', encoder.encode('cropweave:' + input.visitor))
  // Legacy IDs are hexadecimal and all pre-launch records are beta.
  // Give production its own first visits, milestone keys and retention cohorts.
  const visitor = (input.beta === false ? 'live/' : '') + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
  try {
    const db = env.HOME_ANALYTICS
    const statements = []
    function add(kind, dedup, detail = '', stars = null, coins = null) {
      statements.push(db.prepare(`INSERT OR IGNORE INTO cropweave_activity
        (event_key, day, visitor, kind, detail, stars, coins) VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .bind(`${visitor}:${kind}:${dedup}`, day, visitor, kind, detail, stars, coins))
    }
    for (const event of input.events) {
      const { kind, id, puzzle, seconds } = event
      if (kind === 'finish') {
        const timed = Number.isSafeInteger(seconds) && seconds >= 0 && seconds <= 604800
        add(kind, puzzle, timed ? String(seconds) : input.beta !== undefined ? 'untimed' : '', event.stars, event.coins)
      } else if (kind === 'share_success' && puzzle) {
        add(kind, id, event.detail)
        add('shared_farm', puzzle)
      } else {
        const dedup = kind === 'start' || kind === 'golden' ? puzzle :
          kind === 'achievement' ? event.detail :
          kind === 'tour_start' || kind === 'tour_complete' ? 'first' :
          kind === 'reopen' ? day + ':' + puzzle :
          ['visit', 'share_visit', 'lineup_visit'].includes(kind) ? day : id
        const visitDetail = event.source ? 'v3:'+event.source : input.beta !== undefined ? 'v2' : ''
        add(kind, dedup, kind === 'visit' ? visitDetail : ['button', 'golden', 'achievement'].includes(kind) ? event.detail : '')
      }
    }
    if (input.events.some(event => event.kind === 'visit')) {
      statements.unshift(db.prepare(`INSERT INTO cropweave_visitors (visitor, first_day) VALUES (?, ?)
        ON CONFLICT(visitor) DO UPDATE SET first_day = MIN(first_day, excluded.first_day)`).bind(visitor, day))
    }
    await db.batch(statements)
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    console.error(JSON.stringify({ event: 'cropweave_analytics_write_failed' }))
    return json({ error: 'Analytics unavailable.' }, 503)
  }
}

const count = (value, max) => Number.isInteger(value) && value >= 0 && value <= max

function validWireEvent(event, day) {
  if (!event || typeof event.id !== 'string' || !uuid.test(event.id) || !wireEvents.has(event.kind)) return false
  const { kind, puzzle, level } = event
  if (kind === 'visit') return cropSources.has(event.source)
  if (kind === 'button') return wireButtons.has(event.detail)
  if (wireSetEvents.has(kind) && (typeof puzzle !== 'string' || !validDay(puzzle) || puzzle > day)) return false
  if (wireLevelEvents.has(kind) && !(count(level, 4) && level > 0)) return false
  if (kind === 'solve') return count(event.rating, 3) && count(event.over, 9999) && count(event.hints, 9999) &&
    count(event.restarts, 9999) && typeof event.highlights === 'boolean'
  if (kind === 'finish') return typeof event.perfect === 'boolean' && count(event.over, 99999)
  if (kind === 'share_success') return ['native', 'copy'].includes(event.detail)
  return true
}

async function storeWireEvents(request, env) {
  const input = await readJSON(request.body, 8192)
  const day = dayFormat.format(new Date())
  if (!input || typeof input.beta !== 'boolean' || typeof input.visitor !== 'string' || !uuid.test(input.visitor) ||
      !Array.isArray(input.events) || !input.events.length || input.events.length > 16 ||
      !input.events.every(event => validWireEvent(event, day))) return json({ error: 'Invalid event batch.' }, 400)

  const hash = await crypto.subtle.digest('SHA-256', encoder.encode('wirewise:' + input.visitor))
  const visitor = (input.beta ? '' : 'live/') + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
  try {
    const db = env.HOME_ANALYTICS
    const statements = []
    function add(kind, dedup, { detail = '', puzzle = null, level = null, rating = null, over = null,
      seconds = null, hints = null, restarts = null, highlights = null } = {}) {
      statements.push(db.prepare(`INSERT OR IGNORE INTO wirewise_activity
        (event_key, day, visitor, kind, detail, puzzle, level, rating, over_par, seconds, hints, restarts, highlights)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(`${visitor}:${kind}:${dedup}`, day, visitor, kind, detail, puzzle, level, rating, over, seconds, hints, restarts, highlights))
    }
    for (const event of input.events) {
      const { kind, id, puzzle, level } = event
      const seconds = count(event.seconds, 604800) ? event.seconds : null
      if (kind === 'visit') {
        statements.push(db.prepare(`INSERT INTO wirewise_visitors (visitor, first_day) VALUES (?, ?)
          ON CONFLICT(visitor) DO UPDATE SET first_day = MIN(first_day, excluded.first_day)`).bind(visitor, day))
        add(kind, day, { detail: event.source })
      } else if (kind === 'solve') {
        add(kind, puzzle + ':' + level, { puzzle, level, seconds, rating: event.rating, over: event.over,
          hints: event.hints, restarts: event.restarts, highlights: Number(event.highlights) })
      } else if (kind === 'finish') {
        add(kind, puzzle, { puzzle, seconds, over: event.over, detail: event.perfect ? 'perfect' : '' })
      } else if (wireLevelEvents.has(kind)) add(kind, puzzle + ':' + level, { puzzle, level })
      else if (kind === 'reopen') add(kind, day + ':' + puzzle, { puzzle })
      else if (kind === 'tour_start' || kind === 'tour_complete') add(kind, 'first')
      else {
        add(kind, id, { detail: ['button', 'share_success'].includes(kind) ? event.detail : '', puzzle: wireSetEvents.has(kind) ? puzzle : null })
        if (kind === 'share_success') add('shared_set', puzzle, { puzzle })
      }
    }
    await db.batch(statements)
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  } catch {
    console.error(JSON.stringify({ event: 'wirewise_analytics_write_failed' }))
    return json({ error: 'Analytics unavailable.' }, 503)
  }
}

async function wireReport(db, from, to, today, release) {
  if (!['all', 'beta', 'production'].includes(release)) return json({ error: 'Unknown release.' }, 400)
  const filter = release === 'all' ? '1' : release === 'production' ? "e.visitor GLOB 'live/*'" : "e.visitor NOT GLOB 'live/*'"
  const range = `e.day BETWEEN ? AND ? AND ${filter}`
  const back = (row, first, n) => `EXISTS(SELECT 1 FROM wirewise_activity r
    WHERE r.event_key=${row}.visitor||':visit:'||date(${first},'+${n} days'))`
  // A cohort matures only after its entire return day has elapsed.
  const retention = n => `SUM(CASE WHEN kind='visit' AND e.day=v.first_day AND date(e.day,'+${n} days')<'${today}'
    THEN ${back('e', 'e.day', n)} END) AS retained_${n}`
  const solves = [1, 2, 3, 4].map(n => `SUM(kind='solve' AND level=${n}) AS solved_${n}`).join(', ')
  const ratings = ['perfect', 'great', 'good', 'solved'].map((name, i) => `SUM(kind='solve' AND rating=${i}) AS ${name}`).join(', ')
  // The median of each group, and of the whole range under a null group.
  const median = (kind, group) => `WITH times AS (
      SELECT ${group} AS part, seconds FROM wirewise_activity e WHERE kind='${kind}' AND seconds IS NOT NULL AND ${range}
    ), ranked AS (
      SELECT part, seconds, ROW_NUMBER() OVER (PARTITION BY part ORDER BY seconds) AS pos, COUNT(*) OVER (PARTITION BY part) AS n
      FROM (SELECT part, seconds FROM times UNION ALL SELECT NULL, seconds FROM times)
    ) SELECT part, AVG(seconds) AS seconds FROM ranked WHERE pos IN ((n+1)/2, (n+2)/2) GROUP BY part`
  const play = `SUM(kind='start') AS starts, SUM(kind='solve') AS solves, ${ratings},
    ROUND(AVG(CASE WHEN kind='solve' THEN over_par END), 1) AS over_par,
    SUM(kind='solve' AND hints>0) AS hinted, SUM(kind='solve' AND restarts>0) AS restarted,
    SUM(kind='solve' AND highlights=1) AS highlighted, SUM(kind='offer') AS offers`

  const queries = [
    `SELECT e.day, SUM(kind='visit') AS players,
      SUM(kind='visit' AND v.first_day=e.day) AS new_players, SUM(kind='visit' AND v.first_day<e.day) AS returning_players,
      SUM(kind='start' AND level=1) AS sets_started, SUM(kind='finish') AS sets_finished, ${solves},
      SUM(kind='finish' AND detail='perfect') AS perfect_sets, ${play},
      ${retention(1)}, ${retention(7)},
      SUM(kind='tour_start') AS tour_starts,
      SUM(kind='tour_start' AND EXISTS(SELECT 1 FROM wirewise_activity c
        WHERE c.event_key=e.visitor||':tour_complete:first')) AS tour_completions,
      SUM(kind='share_attempt') AS shares, SUM(kind='share_success') AS shared, SUM(kind='share_failure') AS share_failures,
      SUM(kind='share_success' AND detail='native') AS native_shares, SUM(kind='share_success' AND detail='copy') AS copies,
      SUM(kind='finish' AND EXISTS(SELECT 1 FROM wirewise_activity s
        WHERE s.event_key=e.visitor||':shared_set:'||e.puzzle)) AS shared_sets,
      SUM(kind='visit' AND detail='share') AS share_visits, SUM(kind='visit' AND detail='lineup') AS lineup_visits,
      SUM(kind='reopen') AS reopens, SUM(kind='replay') AS replays
      FROM wirewise_activity e LEFT JOIN wirewise_visitors v USING(visitor)
      WHERE ${range} GROUP BY e.day ORDER BY e.day DESC`,
    `SELECT level, ${play} FROM wirewise_activity e WHERE level IS NOT NULL AND ${range} GROUP BY level ORDER BY level`,
    `SELECT puzzle, level, ${play} FROM wirewise_activity e WHERE level IS NOT NULL AND ${range}
      GROUP BY puzzle, level ORDER BY puzzle DESC, level`,
    `SELECT day, detail AS button, COUNT(*) AS clicks, COUNT(DISTINCT visitor) AS browsers
      FROM wirewise_activity e WHERE kind='button' AND ${range} GROUP BY day, detail ORDER BY day DESC, clicks DESC, button`,
    `SELECT COUNT(DISTINCT visitor) AS browsers FROM wirewise_activity e WHERE kind='visit' AND ${range}`,
    median('finish', 'day'),
    median('solve', 'level'),
    // Attribute each active browser once, to its first recorded visit even when that is outside the range.
    `WITH active AS (
       SELECT e.visitor, MIN(CASE WHEN kind='visit' THEN day END) AS first_active, MAX(kind='start') AS started,
         MAX(kind='finish') AS finished, MAX(kind='share_success') AS shared
       FROM wirewise_activity e WHERE ${range} AND kind IN ('visit','start','finish','share_success')
       GROUP BY e.visitor HAVING MAX(kind='visit')
     ), attributed AS (
       SELECT a.*, v.first_day, v.first_day=first_active AS is_new, COALESCE(f.detail,'untracked') AS source,
         v.first_day=first_active AND date(v.first_day,'+1 day')<'${today}' AS eligible
       FROM active a JOIN wirewise_visitors v USING(visitor)
       LEFT JOIN wirewise_activity f ON f.event_key=a.visitor||':visit:'||v.first_day
     )
     SELECT source, COUNT(*) AS visitors, SUM(is_new) AS new_players, SUM(started) AS started, SUM(finished) AS finished,
       SUM(shared) AS shared, SUM(eligible) AS eligible,
       SUM(eligible AND ${back('a', 'a.first_day', 1)}) AS returned
     FROM attributed a GROUP BY source ORDER BY visitors DESC, source`
  ]
  const [daily, levels, puzzles, buttons, browsers, setTimes, solveTimes, referrals, tracking] = await db.batch([
    ...queries.map(query => db.prepare(query).bind(from, to)),
    db.prepare(`SELECT MIN(first_day) AS first_day FROM wirewise_visitors e WHERE ${filter}`)
  ])
  const setMedian = new Map(setTimes.results.map(row => [row.part, row.seconds]))
  const levelMedian = new Map(solveTimes.results.map(row => [row.part, row.seconds]))
  return json({ game: 'wirewise', from, to, today, release, medianSeconds: setMedian.get(null) ?? null,
    browsers: browsers.results[0].browsers, trackingSince: tracking.results[0]?.first_day ?? null,
    daily: daily.results.map(row => ({ ...row, median_seconds: setMedian.get(row.day) ?? null })),
    levels: levels.results.map(row => ({ ...row, median_seconds: levelMedian.get(row.level) ?? null })),
    puzzles: puzzles.results, buttons: buttons.results, referrals: referrals.results })
}

async function cropReport(db, from, to, today, release) {
  if (!['all','beta','production'].includes(release)) return json({ error: 'Unknown release.' }, 400)
  const filter = release === 'all' ? '1' : release === 'production' ?
    "e.visitor GLOB 'live/*'" : "e.visitor NOT GLOB 'live/*'"
  const range = `e.day BETWEEN ? AND ? AND ${filter}`
  // Look up subsequent visits by primary key, even beyond the selected end date.
  // A cohort matures only after its entire return day has elapsed.
  const retention = n => `SUM(CASE WHEN e.kind='visit' AND e.day=v.first_day AND date(e.day,'+${n} days')<'${today}'
    THEN EXISTS(SELECT 1 FROM cropweave_activity r WHERE r.event_key=e.visitor||':visit:'||date(e.day,'+${n} days')) END) AS retained_${n}`

  const queries = [
    `SELECT e.day, SUM(kind='visit') AS players,
      SUM(kind='visit' AND v.first_day=e.day) AS new_players,
      SUM(kind='visit' AND v.first_day<e.day) AS returning_players,
      SUM(kind='start') AS starts, SUM(kind='finish') AS finishes,
      ${retention(1)}, ${retention(7)},
      SUM(kind='visit' AND detail!='') AS measured_visits, SUM(kind='lineup_visit') AS lineup_visits, SUM(kind='image_save') AS image_saves,
      SUM(kind='tour_start') AS tour_starts,
      SUM(kind='tour_start' AND EXISTS(SELECT 1 FROM cropweave_activity c
        WHERE c.event_key=e.visitor||':tour_complete:first')) AS tour_completions,
      SUM(kind='finish' AND detail!='') AS tracked_finishes,
      SUM(kind='finish' AND detail!='' AND EXISTS(SELECT 1 FROM cropweave_activity s
        WHERE s.event_key=e.visitor||':shared_farm:'||substr(e.event_key,-10))) AS shared_farms,
      SUM(kind='share_success' AND detail='native') AS native_shares,
      SUM(kind='share_success' AND detail='copy') AS copies,
      SUM(kind='finish' AND stars=0) AS zero_stars,
      SUM(kind='finish' AND stars=1) AS one_star,
      SUM(kind='finish' AND stars=2) AS two_stars,
      SUM(kind='finish' AND stars=3) AS three_stars,
      SUM(kind='golden') AS golden_farms,
      SUM(kind='golden' AND detail='beat_best') AS beat_best,
      ROUND(AVG(CASE WHEN kind='finish' THEN coins END), 1) AS average_coins,
      SUM(kind='share_attempt') AS shares, SUM(kind='share_success') AS shared,
      SUM(kind='share_failure') AS share_failures, SUM(kind='share_visit') AS share_visits,
      SUM(kind='achievement') AS achievements, SUM(kind='reopen') AS reopens,
      SUM(kind='practice') AS practices, SUM(kind='reveal') AS reveals
      FROM cropweave_activity e LEFT JOIN cropweave_visitors v USING(visitor)
      WHERE ${range} GROUP BY e.day ORDER BY e.day DESC`,
    `SELECT day, detail AS button, COUNT(*) AS clicks, COUNT(DISTINCT visitor) AS browsers
      FROM cropweave_activity e WHERE kind='button' AND ${range} GROUP BY day, detail
      ORDER BY day DESC, clicks DESC, button`,
    `SELECT kind, COUNT(DISTINCT visitor) AS browsers FROM cropweave_activity e
      WHERE kind IN ('visit','start','finish') AND ${range} GROUP BY kind`,
    `WITH times AS (
        SELECT day, CAST(detail AS INTEGER) AS seconds FROM cropweave_activity e
        WHERE kind='finish' AND detail GLOB '[0-9]*' AND ${range}
      ), ranked AS (
        SELECT day, seconds, ROW_NUMBER() OVER (PARTITION BY day ORDER BY seconds) AS pos,
          COUNT(*) OVER (PARTITION BY day) AS n
        FROM (SELECT day,seconds FROM times UNION ALL SELECT NULL,seconds FROM times)
      )
      SELECT day, AVG(seconds) AS median_seconds FROM ranked
        WHERE pos IN ((n+1)/2,(n+2)/2) GROUP BY day`,
    // Attribute each active browser once, using its first visit even outside the report range.
    `WITH active AS (
       SELECT e.visitor, MIN(CASE WHEN kind='visit' THEN day END) AS first_active, MAX(kind='start') AS started, MAX(kind='finish') AS finished,
         MAX(kind='share_success') AS shared
       FROM cropweave_activity e WHERE ${range} AND kind IN ('visit','start','finish','share_success')
       GROUP BY e.visitor HAVING MAX(kind='visit')
     ), attributed AS (
       SELECT a.*, v.first_day, v.first_day=first_active AS is_new,
         CASE WHEN f.detail LIKE 'v3:%' THEN substr(f.detail,4) ELSE 'untracked' END AS source
       FROM active a JOIN cropweave_visitors v USING(visitor)
       LEFT JOIN cropweave_activity f ON f.event_key=a.visitor||':visit:'||v.first_day
     )
     SELECT source, COUNT(*) AS visitors, SUM(is_new) AS new_players,
       SUM(started) AS started, SUM(finished) AS finished, SUM(shared) AS shared,
       SUM(is_new AND date(first_day,'+1 day')<'${today}') AS eligible,
       SUM(CASE WHEN is_new AND date(first_day,'+1 day')<'${today}' THEN EXISTS(
         SELECT 1 FROM cropweave_activity r WHERE r.event_key=a.visitor||':visit:'||date(a.first_day,'+1 day')
       ) ELSE 0 END) AS returned
     FROM attributed a GROUP BY source ORDER BY visitors DESC, source`
  ]
  const [daily, buttons, funnel, times, referrals, tracking] = await db.batch([
    ...queries.map(query => db.prepare(query).bind(from, to)),
    db.prepare(`SELECT MIN(first_day) AS first_day FROM cropweave_visitors e WHERE ${filter}`)
  ])
  const medians = new Map(times.results.map(row => [row.day, row.median_seconds]))
  return json({ from, to, today, release, medianSeconds: medians.get(null) ?? null,
    daily: daily.results.map(row => ({ ...row, median_seconds: medians.get(row.day) ?? null })),
    referrals: referrals.results, buttons: buttons.results, funnel: funnel.results, trackingSince: tracking.results[0]?.first_day ?? null })
}

async function dashboard(request, env, url, action) {
  if (action === 'logout') return json({}, 200, { 'Set-Cookie': sessionCookie('', 0) })
  if (action !== 'login' && action !== 'report') return json({ error: 'Unknown action.' }, 404)
  const secret = env.ANALYTICS_ADMIN_SECRET
  if (!secret || secret.length < 32) return json({ error: 'Set ANALYTICS_ADMIN_SECRET on the Worker to enable dashboard sign-in.' }, 503)

  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  if (action === 'login') {
    const input = await readJSON(request.body, 4096)
    if (typeof input?.password !== 'string') return json({ error: 'Enter your dashboard password.' }, 400)
    const supplied = await crypto.subtle.importKey('raw', encoder.encode(input.password || ' '),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const message = encoder.encode('dailyden-dashboard-password-check')
    const candidate = await crypto.subtle.sign('HMAC', supplied, message)
    if (!await crypto.subtle.verify('HMAC', key, candidate, message)) return json({ error: 'Incorrect password.' }, 401)
    const value = `${Date.now() + sessionSeconds * 1000}.${crypto.randomUUID()}`
    const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode('session:' + value)))
    const signed = Array.from(signature, byte => byte.toString(16).padStart(2, '0')).join('')
    return json({}, 200, { 'Set-Cookie': sessionCookie(value + '.' + signed, sessionSeconds) })
  }

  const value = request.headers.get('Cookie')?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1) || ''
  const match = /^(\d{13})\.([a-f0-9-]{36})\.([a-f0-9]{64})$/.exec(value)
  if (!match || Number(match[1]) <= Date.now() ||
      !await crypto.subtle.verify('HMAC', key, Uint8Array.from(match[3].match(/../g), byte => parseInt(byte, 16)),
        encoder.encode('session:' + match[1] + '.' + match[2]))) {
    return json({ error: 'Sign in to view analytics.' }, 401)
  }

  const today = dayFormat.format(new Date())
  const to = url.searchParams.get('to') || today
  const from = url.searchParams.get('from') || new Date(Date.parse(today) - 29 * dayMs).toISOString().slice(0, 10)
  if (!validDay(from) || !validDay(to) || from > to || to > today || Date.parse(to) - Date.parse(from) > 365 * dayMs) {
    return json({ error: 'Choose a valid date range of up to 366 days ending today or earlier.' }, 400)
  }

  try {
    if (url.searchParams.get('game') === 'cropweave') return await cropReport(env.HOME_ANALYTICS, from, to, today, url.searchParams.get('release') || 'all')
    if (url.searchParams.get('game') === 'wirewise') return await wireReport(env.HOME_ANALYTICS, from, to, today, url.searchParams.get('release') || 'all')
    const queries = [
      'SELECT * FROM homepage_daily WHERE day BETWEEN ? AND ? ORDER BY day',
      'SELECT source, SUM(unique_browsers) AS browser_days, SUM(page_views) AS page_views FROM homepage_referrals WHERE day BETWEEN ? AND ? GROUP BY source ORDER BY page_views DESC, source',
      'SELECT day, target, unique_clickers, clicks FROM homepage_clicks WHERE day BETWEEN ? AND ? ORDER BY day DESC, clicks DESC, target',
      "SELECT day, COUNT(DISTINCT visitor) AS unique_clickers FROM homepage_activity WHERE target <> 'visit' AND day BETWEEN ? AND ? GROUP BY day"
    ]
    const [daily, referrals, clicks, dailyClickers] = await env.HOME_ANALYTICS.batch(
      queries.map(query => env.HOME_ANALYTICS.prepare(query).bind(from, to)))
    return json({ today, from, to, daily: daily.results, referrals: referrals.results,
      clicks: clicks.results, dailyClickers: dailyClickers.results })
  } catch {
    console.error(JSON.stringify({ event: 'homepage_analytics_report_failed' }))
    return json({ error: 'Report unavailable. Check the D1 binding and the migration for this report.' }, 503)
  }
}

export default {
  async fetch(request, env) {
    const respond = status => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
    const url = new URL(request.url)
    if (url.origin !== origin || url.pathname !== '/api/home-analytics/events') return respond(404)
    if (request.method !== 'POST') return respond(405)
    if (request.headers.get('Origin') !== origin) return respond(403)
    const action = url.searchParams.get('action')
    if (action && !['cropweave', 'wirewise'].includes(action)) return dashboard(request, env, url, action)
    if (request.headers.get('Sec-GPC') === '1' || request.headers.get('DNT') === '1') return respond(204)
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return respond(415)

    if (action === 'cropweave') return storeCropEvents(request, env)
    if (action === 'wirewise') return storeWireEvents(request, env)
    const event = await readJSON(request.body)
    if (!event || typeof event.visitor !== 'string' || !uuid.test(event.visitor) ||
        typeof event.source !== 'string' || (!sources.has(event.source) && !/^web:[a-z0-9.-]{1,253}$/.test(event.source)) ||
        !targets.has(event.target)) return respond(400)

    const day = dayFormat.format(new Date())
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(day + ':' + event.visitor))
    const visitor = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
    try {
      await env.HOME_ANALYTICS.prepare(`
        INSERT INTO homepage_activity (day, visitor, source, target, events)
        VALUES (?, ?, ?, ?, 1)
        ON CONFLICT (day, visitor, source, target) DO UPDATE SET events = events + 1
      `).bind(day, visitor, event.source, event.target).run()
      return respond(204)
    } catch {
      console.error(JSON.stringify({ event: 'homepage_analytics_write_failed' }))
      return respond(503)
    }
  }
}
