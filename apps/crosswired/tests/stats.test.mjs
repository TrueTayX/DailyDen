import assert from 'node:assert/strict'
import test from 'node:test'
import { freshRound } from '../public/game.mjs'
import { longestStreak, playerStats, timeLeft } from '../public/stats.mjs'

const puzzle = id => ({ id, index: 1, size: 2, tier: 'warm-up', wrap: false, blocked: [], split: null, par: 2, start: '0000', goal: { bits: '1111' } })
const days = Object.fromEntries(['2026-12-30', '2026-12-31', '2027-01-01'].map(date =>
  [date, { puzzles: [puzzle(date + 'a'), puzzle(date + 'b')] }]))
const solved = (date, ...presses) => presses.map((count, i) =>
  ({ ...freshRound(days[date].puzzles[i]), bits: '1111', presses: count }))

test('the longest streak crosses months, years, and clock changes', () => {
  assert.equal(longestStreak([]), 0)
  assert.equal(longestStreak(['2027-01-01', '2026-12-30', '2026-12-31', '2027-01-03']), 3)
  assert.equal(longestStreak(['2027-03-13', '2027-03-14', '2027-03-15']), 3)
})

test('stats follow the current ratings and skip days that cannot be read', () => {
  const saved = { '2026-12-30': solved('2026-12-30', 2, 2), '2026-12-31': solved('2026-12-31', 3, 9), '2027-01-01': [null, 'broken'] }
  const stats = playerStats({ dates: Object.keys(saved).concat('2020-01-01'), days, readDay: date => saved[date] })
  assert.deepEqual([stats.days, stats.best, stats.perfectSets], [4, 3, 1])
  assert.deepEqual(stats.ratings.map(({ name, count }) => [name, count]), [['Perfect', 2], ['Great', 1], ['Good', 0], ['Solved', 1]])
})

test('the countdown shows hours and minutes, and never zero', () => {
  assert.equal(timeLeft(5 * 3600000 + 12 * 60000), '5h 12m')
  assert.equal(timeLeft(3600000), '1h 0m')
  assert.equal(timeLeft(59 * 60000 + 1), '1h 0m')
  assert.equal(timeLeft(20), '1m')
})
