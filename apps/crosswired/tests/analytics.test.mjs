import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import worker from '../../home-analytics/worker.mjs'
import { wire } from '../../home/analytics/wire-report.mjs'
import { sourceCSV } from '../../home/analytics/report.mjs'
import { referralSource } from '../../../packages/game/analytics.mjs'
import { getPuzzleDate } from '../../../packages/game/daily.mjs'
import { CONTROLS } from '../public/buttons.mjs'

const origin = 'https://dailyden.games'
const today = getPuzzleDate()
const ago = n => new Date(Date.parse(today) - n * 86400000).toISOString().slice(0, 10)
const make = (kind, fields = {}) => ({ kind, id: crypto.randomUUID(), ...fields })
const start = level => make('start', { puzzle: today, level })
const solve = (level, fields) => make('solve', { puzzle: today, level, rating: 0, over: 0, hints: 0, restarts: 0, highlights: false, seconds: 60, ...fields })

function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../../home-analytics/migrations/0003_wirewise.sql', import.meta.url), 'utf8'))
  const env = { ANALYTICS_ADMIN_SECRET: crypto.randomUUID(), HOME_ANALYTICS: {
    prepare(sql) {
      const stmt = db.prepare(sql)
      const bind = (...args) => () => ({ results: stmt.columns().length ? stmt.all(...args) : (stmt.run(...args), []) })
      return Object.assign(bind(), { bind })
    },
    batch: async statements => statements.map(run => run()),
  } }
  const post = (action, data, headers = {}) => worker.fetch(new Request(origin + '/api/home-analytics/events?action=' + action, {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  }), env)
  return {
    db, post,
    send: (visitor, beta, ...events) => post('wirewise', { visitor, beta, events }).then(response => response.status),
    async report(params = '') {
      const login = await post('login', { password: env.ANALYTICS_ADMIN_SECRET })
      const response = await post('report&game=wirewise' + params, {}, { Cookie: login.headers.get('set-cookie').split(';')[0] })
      assert.equal(response.status, 200)
      return response.json()
    },
  }
}

test('a set is counted once per browser, with ratings, help used, and times', async () => {
  const { send, report } = fixture()
  const visitor = crypto.randomUUID()
  const first = [make('visit', { source: 'reddit' }), make('tour_start'), make('tour_complete'), start(1), solve(1), start(2),
    make('offer', { puzzle: today, level: 2 }), solve(2, { rating: 2, over: 4, hints: 1, restarts: 2, highlights: true, seconds: 100 })]
  const second = [start(3), solve(3), start(4), solve(4, { rating: 1, over: 2 }),
    make('finish', { puzzle: today, perfect: false, over: 6, seconds: 300 }),
    make('share_attempt', { puzzle: today }), make('share_success', { puzzle: today, detail: 'copy' }),
    make('share_success', { puzzle: today, detail: 'native' }), make('replay', { puzzle: today }), make('button', { detail: 'hint' })]
  for (let i = 0; i < 2; i++) {
    assert.equal(await send(visitor, true, ...first), 204)
    assert.equal(await send(visitor, true, ...second), 204)
  }
  assert.equal(await send(crypto.randomUUID(), true, make('visit', { source: 'share' }), start(1), solve(1, { seconds: 120 }),
    make('finish', { puzzle: ago(1), perfect: true, over: 0, seconds: undefined })), 204)

  const data = await report()
  const [day] = data.daily
  assert.deepEqual([data.browsers, day.players, day.new_players, day.sets_started, day.sets_finished], [2, 2, 2, 2, 2])
  assert.deepEqual([day.solved_1, day.solved_2, day.solved_3, day.solved_4], [2, 1, 1, 1])
  assert.deepEqual([day.perfect, day.great, day.good, day.solved, day.perfect_sets, day.over_par], [3, 1, 1, 0, 1, 1.2])
  assert.deepEqual([day.hinted, day.highlighted, day.restarted, day.offers], [1, 1, 1, 1])
  assert.deepEqual([day.tour_starts, day.tour_completions, day.shared_sets, day.share_visits], [1, 1, 1, 1])
  assert.equal(data.medianSeconds, 300)
  assert.deepEqual(data.levels.map(row => [row.level, row.starts, row.solves, row.median_seconds]),
    [[1, 2, 2, 90], [2, 1, 1, 100], [3, 1, 1, 60], [4, 1, 1, 60]])
  assert.deepEqual(wire.puzzleCSV(data)[2], [today, '2 · Standard', 1, 1, '100%', '0%', '0%', '100%', '0%', 4, '100%', '100%', 1, '100%'])
  const [headers, row] = wire.dailyCSV(data, data.daily)
  assert.equal(row[headers.indexOf('Share rate')], '50%')
  assert.equal(row.length, headers.length)
})

test('beta and production keep separate first visits, sources and returns', async () => {
  const { db, send, report } = fixture()
  const visitor = crypto.randomUUID()
  await send(visitor, true, make('visit', { source: 'reddit' }), make('visit', { source: 'google' }))
  await send(visitor, false, make('visit', { source: 'lineup' }))
  assert.deepEqual((await report('&release=production')).referrals.map(row => row.source), ['lineup'])
  const id = db.prepare("SELECT visitor FROM wirewise_visitors WHERE visitor NOT GLOB 'live/*'").get().visitor
  db.prepare('UPDATE wirewise_visitors SET first_day=? WHERE visitor=?').run(ago(8), id)
  const add = db.prepare("INSERT INTO wirewise_activity (event_key, day, visitor, kind, detail) VALUES (?, ?, ?, 'visit', ?)")
  for (const n of [8, 7, 1]) add.run(`${id}:visit:${ago(n)}`, ago(n), id, n === 8 ? 'facebook' : 'direct')
  const cohort = await report(`&release=beta&from=${ago(8)}&to=${ago(8)}`)
  assert.deepEqual([cohort.daily[0].new_players, cohort.daily[0].retained_1, cohort.daily[0].retained_7], [1, 1, 1])
  assert.deepEqual(sourceCSV(cohort)[1], ['Facebook', 1, 1, 0, 0, 0, 1, 1, '100%'])
  assert.equal(cohort.trackingSince, ago(8))
})

test('the Worker rejects malformed WireWise events and honors privacy signals', async () => {
  const { db, send, post } = fixture()
  const id = crypto.randomUUID()
  for (const event of [make('visit', { source: 'https://example.com' }), make('button', { detail: 'light-3' }), make('start', { puzzle: today, level: 5 }),
    make('start', { puzzle: ago(-1), level: 1 }), solve(1, { rating: 4 }), solve(1, { over: -1 }), solve(1, { highlights: 1 }),
    make('finish', { puzzle: today, perfect: 1, over: 0 }), make('share_success', { puzzle: today, detail: 'x' }), make('other'), null]) {
    assert.equal(await send(id, true, event), 400)
  }
  assert.equal((await post('wirewise', { visitor: id, events: [make('visit', { source: 'direct' })] })).status, 400)
  const events = [make('visit', { source: 'direct' })]
  assert.equal((await post('wirewise', { visitor: id, beta: true, events }, { 'Sec-GPC': '1' })).status, 204)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM wirewise_activity').get().n, 0)
  assert.equal((await post('report&game=wirewise', {})).status, 401)
})

test('every button the game reports is one the Worker accepts and the report names', async () => {
  const { send, report } = fixture()
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
  const inPage = [...html.matchAll(/<(?:button|input)[^>]* id="([^"]+)"/g)].map(match => match[1])
  assert.deepEqual(inPage.filter(id => !CONTROLS.includes(id)), [])
  const dialogs = [...html.matchAll(/<dialog id="([^"]+)"/g)].map(match => 'close-' + match[1]).filter(id => id !== 'close-tutorial')
  const names = [...CONTROLS, ...dialogs, 'rule-locked', 'rule-split', 'rule-wrap', 'help-example', 'home', 'cropweave',
    'sponsor', 'contact', 'privacy', 'about']
  for (const detail of names) assert.equal(await send(crypto.randomUUID(), true, make('button', { detail })), 204, detail)
  assert.deepEqual(wire.buttonCSV(await report()).slice(1).filter(row => names.includes(row[1])), [])
})

test('WireWise sources ignore its own pages and never keep the address', () => {
  const page = origin + '/wirewise/'
  assert.equal(referralSource(page + '?ref=share', 'https://lineup.day/'), 'share')
  assert.equal(referralSource(page, origin + '/'), 'dailyden')
  assert.equal(referralSource(page, page), 'direct')
  assert.equal(referralSource(page, 'https://example.com/private?q=1'), 'other')
})
