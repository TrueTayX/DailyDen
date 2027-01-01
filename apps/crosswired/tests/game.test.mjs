import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { bit, applyPresses, asBits, asMask, flipSets, stampMask } from '../public/engine.mjs'
import { STAMPS } from '../public/stamps.mjs'
import { applyMove, freshRound, isFreeTest, metInPuzzle, perfectSet, rating, rememberPress, restoreRound, shareResult } from '../public/game.mjs'
import { GAME_NAME } from '../public/config.mjs'
import { lightShapes } from '../public/lights.mjs'
import { generateCalendar, RAMP_FROM, rampRules, SIMPLE } from '../scripts/calendar.mjs'
import { solve } from '../public/solver.mjs'
import { wiresFor } from '../public/wires.mjs'
import { PICTURES, paintGoals } from '../scripts/pictures.mjs'
import { goalKey, isGentle, rng, shuffle, signature } from '../scripts/puzzles.mjs'
import { GOAL_COOLDOWN } from '../scripts/calendar.mjs'
import { independentPar } from '../scripts/independent-par.mjs'
import { dayKey, dayStreak, gameStorage } from '../../../packages/game/daily.mjs'

const named = name => STAMPS.find(stamp => stamp.name === name)
const puzzle = {
  id: 'example', index: 1, size: 6, tier: 'standard', wrap: false, par: 3, blocked: [[0, 0]],
  split: { partition: 'random', marked: [[0, 1]] },
  stamps: { A: named('self-only'), B: named('domino-right') },
  start: asBits(bit(35) | bit(2) | bit(1) | bit(9), 6),
  goal: { name: 'target', bits: asBits(bit(3), 6) },
}

test('the shared board and goal shape map follows Split positions in the calendar and reserves', async () => {
  const { calendar, pool } = JSON.parse(await readFile(new URL('../content/calendar.json', import.meta.url), 'utf8'))
  for (const puzzle of [...calendar.flatMap(day => day.puzzles), ...pool]) {
    const expected = Array(puzzle.size ** 2).fill('round')
    for (const [row, column] of puzzle.split?.marked ?? []) expected[row * puzzle.size + column] = 'square'
    assert.deepEqual(lightShapes(puzzle), expected, puzzle.id)
  }
})

test('stamps clip and wrap, split uses the selected family, and locked cells stay in the light system', () => {
  assert.equal(stampMask(named('domino-right'), 6, 35), bit(35))
  assert.equal(stampMask(named('domino-right'), 6, 35, true), bit(35) | bit(30))
  assert.equal(stampMask(named('mirror-180'), 5, 12), bit(12))
  const effects = flipSets(puzzle)
  assert.equal(effects[0], null)
  assert.equal(effects[1], bit(1) | bit(2))
  assert.equal(effects[35], bit(35))
  const cross = { ...puzzle, blocked: [[0, 1]], split: null, stamps: { A: named('domino-right'), B: null } }
  assert.equal(flipSets(cross)[1], null)
  assert.ok(flipSets(cross)[0] & bit(1))
})

test('the solver and independent verifier agree on a 36-cell board with a target picture', () => {
  const columns = flipSets(puzzle)
  const difference = asMask(puzzle.start) ^ asMask(puzzle.goal.bits)
  const result = solve(columns, difference)
  assert.equal(result.par, 4)
  assert.equal(applyPresses(columns, result.presses), difference)
  assert.equal(independentPar(columns, difference, result.par), result.par)
  assert.equal(solve(columns, bit(0)), null)
})

test('repeated presses cancel, while hints and restart keep cumulative scoring', () => {
  const effects = flipSets(puzzle)
  const start = { ...freshRound(puzzle), tested: ['round', 'square'] }
  const next = applyMove(start, puzzle, effects, 'press', 35)
  const twice = applyMove(next, puzzle, effects, 'press', 35)
  assert.equal(twice.bits, puzzle.start)
  assert.equal(twice.presses, 2)
  assert.equal(applyMove(twice, puzzle, effects, 'press', 0), twice)
  const hint = applyMove(twice, puzzle, effects, 'hint')
  assert.equal(hint.presses, 4)
  assert.equal(hint.bits, puzzle.start)
  assert.equal(rating(hint, puzzle), 'Great')
  assert.equal(rating({ presses: 7 }, puzzle), 'Good')
  assert.equal(rating({ presses: 10 }, puzzle), 'Solved')
  const restart = applyMove(hint, puzzle, effects, 'restart')
  assert.equal(restart.restarts, 1)
  assert.equal(restart.presses, 4)
  assert.deepEqual(restoreRound(puzzle, restart), restart)
  assert.match(shareResult(GAME_NAME, { number: 1, puzzles: [puzzle] }, [restart], 'https://dailyden.games/wirewise/'),
    /^WireWise #1\n🟨\nPresses 4 \(par 3\)\nhttps:\/\/dailyden.games\/wirewise\/$/)
})

test('the first press of each light shape is a free test', () => {
  const effects = flipSets(puzzle)
  const press = (round, cell) => applyMove(round, puzzle, effects, 'press', cell)
  const locked = press(freshRound(puzzle), 0)
  assert.deepEqual(locked, freshRound(puzzle), 'a locked light does not use up the test')
  const round = press(freshRound(puzzle), 35)
  assert.deepEqual([round.bits, round.presses, round.recent, round.tested], [puzzle.start, 0, [35], ['round']])
  const counted = press(round, 35)
  assert.equal(counted.presses, 1)
  assert.notEqual(counted.bits, puzzle.start)
  const square = press(counted, 1)
  assert.deepEqual([square.bits, square.presses, square.tested], [counted.bits, 1, ['round', 'square']])
  assert.equal(press(square, 1).presses, 2)
  const restarted = applyMove(square, puzzle, effects, 'restart')
  assert.equal(press(restarted, 35).presses, 2, 'Restart does not bring a free test back')
})

test('following a hint or solving the board is never a free test', () => {
  const effects = flipSets(puzzle)
  const hinted = applyMove(freshRound(puzzle), puzzle, effects, 'hint')
  const followed = applyMove(hinted, puzzle, effects, 'press', hinted.suggestion)
  assert.equal(followed.presses, hinted.presses + 1)
  assert.notEqual(followed.bits, hinted.bits)
  const other = effects.findIndex((mask, cell) => mask !== null && cell !== hinted.suggestion)
  const tested = applyMove(hinted, puzzle, effects, 'press', other)
  assert.deepEqual([tested.presses, tested.suggestion], [hinted.presses, hinted.suggestion], 'a test keeps the hint')
  const last = { ...freshRound(puzzle), bits: asBits(asMask(puzzle.goal.bits) ^ effects[1], 6), tested: ['round'], presses: 2 }
  assert.equal(isFreeTest(last, puzzle, effects, 1), false)
  const solved = applyMove(last, puzzle, effects, 'press', 1)
  assert.deepEqual([solved.bits, solved.presses], [puzzle.goal.bits, 3])
})

test('rounds saved before free tests keep their progress', () => {
  const { tested, ...old } = freshRound(puzzle)
  assert.deepEqual(restoreRound(puzzle, old).tested, [])
  const started = restoreRound(puzzle, { ...old, presses: 4, recent: [35, 1] })
  assert.deepEqual([started.presses, started.tested], [4, ['round', 'square']])
  assert.deepEqual(restoreRound(puzzle, { ...old, recent: [35], tested: ['hexagon'] }).tested, ['round'])
})

test('a perfect set needs four Perfect ratings', () => {
  const day = Array(4).fill(puzzle)
  const at = presses => ({ presses })
  assert.equal(perfectSet([at(3), at(3), at(3), at(3)], day), true)
  assert.equal(perfectSet([at(3), at(3), at(4), at(3)], day), false)
})

test('a hint recommends a legal move from the current board and charges once', () => {
  const effects = flipSets(puzzle)
  const before = applyMove({ ...freshRound(puzzle), tested: ['round'] }, puzzle, effects, 'press', 35)
  const target = asMask(puzzle.goal.bits)
  const distance = solve(effects, asMask(before.bits) ^ target).par
  const hinted = applyMove(before, puzzle, effects, 'hint')
  assert.equal(hinted.bits, before.bits)
  assert.equal(hinted.presses, before.presses + 2)
  assert.ok(effects[hinted.suggestion])
  assert.deepEqual(restoreRound(puzzle, hinted), hinted)
  assert.equal(applyMove(hinted, puzzle, effects, 'hint'), hinted)
  const after = applyMove(hinted, puzzle, effects, 'press', hinted.suggestion)
  assert.equal(after.presses, hinted.presses + 1)
  assert.equal(solve(effects, asMask(after.bits) ^ target).par, distance - 1)
  assert.equal(after.suggestion, null)
  assert.equal(applyMove(hinted, puzzle, effects, 'restart').suggestion, null)
})

test('calendar generation is reproducible on a small fixture', () => {
  assert.deepEqual(generateCalendar(2, 6109321), generateCalendar(2, 6109321))
})

test('the easier ramp teaches a simple pattern, adds a second, then combines them', async () => {
  const { calendar } = JSON.parse(await readFile(new URL('../content/calendar.json', import.meta.url), 'utf8'))
  const first = calendar.findIndex(day => day.date === RAMP_FROM)
  const made = generateCalendar(first + 7, 6109321).calendar
  assert.deepEqual(made.slice(0, first), calendar.slice(0, first))
  for (const { date, puzzles } of made.slice(first)) {
    const rules = rampRules(new Date(date).getUTCDay())
    assert.ok(SIMPLE.includes(puzzles[0].stamps.A.name))
    assert.deepEqual([1, 2, 3].map(i => metInPuzzle(puzzles, i)), [1, 0, 1])
    puzzles.forEach((p, i) => {
      assert.ok(p.par >= rules[i].par[0] && p.par <= rules[i].par[1], p.id)
      const columns = flipSets(p)
      const difference = asMask(p.start) ^ asMask(p.goal.bits)
      if (rules[i].gentle) assert.ok(isGentle(columns, difference, solve(columns, difference).presses, rules[i].gentle), p.id)
    })
    assert.equal(metInPuzzle(puzzles, 3, 'square'), puzzles[2].wrap === puzzles[3].wrap ? 3 : 0)
  }
})

test('Pacific rollover handles both offsets and storage failure falls back to memory', () => {
  const zone = 'America/Los_Angeles'
  assert.equal(dayKey(new Date('2026-11-24T07:59:59Z'), zone), '2026-11-23')
  assert.equal(dayKey(new Date('2026-11-24T08:00:00Z'), zone), '2026-11-24')
  assert.equal(dayKey(new Date('2027-07-01T07:00:00Z'), zone), '2027-07-01')
  assert.equal(dayStreak(['2026-11-23', '2026-11-24'], '2026-11-25'), 2)
  const store = gameStorage('crosswired', { getItem() { throw new Error('denied') } })
  assert.equal(store.read('key', 0), 0)
  store.write('key', 3)
  assert.equal(store.read('key', 0), 3)
  store.remove('key')
  assert.equal(store.read('key', 0), 0)
  assert.equal(store.persistent, false)
})

test('resetting a seen tip removes only its key from browser storage', () => {
  const data = new Map()
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  }
  const store = gameStorage('crosswired', storage)
  store.write('seen:wrap', true)
  store.write('settings', { contrast: true })
  store.remove('seen:wrap')
  const reopened = gameStorage('crosswired', storage)
  assert.equal(reopened.read('seen:wrap', false), false)
  assert.deepEqual(reopened.read('settings', {}), { contrast: true })
  assert.equal(data.has('crosswired:v1:seen:wrap'), false)
})

test('wires reach every flipped light, hop over lights that stay put, and leave through wrapped edges', () => {
  const targets = (name, cell, wrap) => wiresFor(stampMask(named(name), 5, cell, wrap), 5, cell, wrap)
  assert.deepEqual(targets('plus', 12).map(wire => wire.target), [7, 11, 13, 17])
  assert.ok(targets('plus', 12).every(({ paths }) => paths.length === 1 && paths[0].includes('l')))
  assert.ok(targets('skip-2-plus', 12).every(({ paths }) => paths[0].includes('c')))
  assert.ok(targets('row', 10).every(({ paths }) => paths[0].includes('l')))
  const [wrapped] = targets('domino-right', 14, true)
  assert.equal(wrapped.target, 10)
  assert.deepEqual(wrapped.paths, ['M4.5 2.5l1 0', 'M-0.5 2.5l1 0'])
  assert.deepEqual(targets('self-only', 12), [])
})

test('pictures replace abstract goals without changing any solution', async () => {
  assert.equal(new Set(PICTURES.map(({ size, bits }) => size + bits)).size, PICTURES.length)
  const archive = generateCalendar(12, 6109321)
  const before = structuredClone(archive)
  const from = archive.calendar[4].date
  assert.ok(paintGoals(archive, from, { random: rng(1), shuffle, cooldown: GOAL_COOLDOWN, signature }) > 0)
  assert.deepEqual(archive.calendar.slice(0, 4), before.calendar.slice(0, 4))
  const difference = p => asMask(p.start) ^ asMask(p.goal.bits)
  const all = ({ calendar, pool }) => [...calendar.flatMap(day => day.puzzles), ...pool]
  all(archive).forEach((painted, i) => assert.equal(difference(painted), difference(all(before)[i])))
  for (const day of archive.calendar.slice(4)) {
    assert.ok(day.puzzles.every(p => !/mirror|fourfold/.test(p.goal.name)))
    for (const reserve of archive.pool.filter(p => p.day === day.number)) {
      assert.equal(goalKey(reserve), goalKey(day.puzzles[reserve.index - 1]))
    }
  }
})

test('press memory keeps each light shape separately and skips repeats', () => {
  const shapes = ['round', 'square', 'round', 'round', 'round']
  assert.deepEqual([1, 0, 2, 3, 2, 4].reduce((recent, cell) => rememberPress(recent, cell, shapes), []), [4, 2, 3, 1])
  const remembered = { ...freshRound(puzzle), recent: [2, 3, 4, 1] }
  assert.deepEqual(restoreRound(puzzle, remembered), remembered)
})
