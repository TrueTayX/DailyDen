import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPresses, asBits, asMask, bit, flipSets } from '../public/engine.mjs'
import { solve } from '../public/solver.mjs'
import { DEMOS, ratingRows } from '../public/help.mjs'
import { rating } from '../public/game.mjs'
import { LESSON, STEPS, nextPress, practiceStart } from '../public/tutorial.mjs'

const columns = flipSets(LESSON)

test('the guided presses do what the tutorial says', () => {
  const [first, second, third] = STEPS
  assert.equal(columns[first.press], bit(4) | bit(5) | bit(7), 'flips itself, right, and below')
  assert.deepEqual([first.test, second.test], [true, undefined], 'only the first press is a free test')
  assert.equal(second.press, third.press, 'the third step repeats the second press')
  assert.equal(practiceStart(columns), LESSON.start, 'the test flips back and the repeat undoes the press')
})

test('the practice puzzle can be solved in the promised number of presses', () => {
  const start = practiceStart(columns)
  assert.notEqual(start, LESSON.goal)
  assert.equal(solve(columns, asMask(start) ^ asMask(LESSON.goal)).par, LESSON.par)
})

test('the guided ring leads from every practice board to the goal', () => {
  for (let presses = 0n; presses < 512n; presses += 1n) {
    let bits = asBits(asMask(practiceStart(columns)) ^ applyPresses(columns, presses), LESSON.size)
    for (let i = 0; i < 9 && bits !== LESSON.goal; i += 1) {
      bits = asBits(asMask(bits) ^ columns[nextPress(columns, bits)], LESSON.size)
    }
    assert.equal(bits, LESSON.goal)
  }
  assert.equal(nextPress(columns, LESSON.goal), null)
})

test('each help example shows the rule it describes', () => {
  const run = ({ puzzle, presses }) => {
    const flips = flipSets(puzzle)
    return { flips, end: presses.reduce((state, cell) => state ^ (flips[cell] ?? 0n), 0n) }
  }
  assert.equal(run(DEMOS.undo).end, 0n)
  const { flips: locked } = run(DEMOS.locked)
  assert.equal(locked[4], null, 'the first press lands on a locked light')
  assert.ok(locked[3] & bit(4), 'the second press flips the locked light')
  const { flips: wrapped } = run(DEMOS.wrap)
  assert.equal(wrapped[5], bit(5) | bit(3), 'the first press leaves the right side and returns on the left')
  const { flips: split } = run(DEMOS.split)
  assert.equal(split[1], bit(0) | bit(1) | bit(2))
  assert.equal(split[8], bit(5) | bit(8), 'the square light flips upward instead of sideways')
})

test('the rating table in Help matches the ratings players get', () => {
  const par = 4
  const limits = ratingRows().map(([name, meaning]) => [name, meaning === 'Solved at par' ? 0 : Number(meaning.split(' ')[0])])
  for (const tier of ['warm-up', 'standard', 'challenge', 'finale']) {
    for (const [name, over] of limits) assert.equal(rating({ presses: par + over }, { par, tier }), name, `${tier}: ${over} over par`)
  }
})
