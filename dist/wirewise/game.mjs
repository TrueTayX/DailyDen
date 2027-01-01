import { HINT_COST, RATINGS, RATING_THRESHOLDS } from './config.mjs?v=466acb300e'
import { asMask, asBits, hasBit } from './engine.mjs?v=466acb300e'
import { solve } from './solver.mjs?v=466acb300e'
import { lightShapes } from './lights.mjs?v=466acb300e'

// Keep the latest different presses of each light shape, newest first, so
// trying round lights never pushes out what a square light showed.
export const PRESSES_KEPT = 3
export function rememberPress(recent, cell, shapes) {
  const kept = { round: 0, square: 0 }
  return [cell, ...recent.filter(old => old !== cell)].filter(old => (kept[shapes[old]] += 1) <= PRESSES_KEPT)
}

export const freshRound = puzzle => ({
  id: puzzle.id, bits: puzzle.start, presses: 0, restarts: 0, hints: 0, assisted: false, recent: [], tested: [],
})

export function restoreRound(puzzle, round) {
  if (round?.id !== puzzle.id || !new RegExp(`^[01]{${puzzle.size ** 2}}$`).test(round.bits)
    || !['presses', 'restarts', 'hints'].every(key => Number.isSafeInteger(round[key]) && round[key] >= 0)
    || typeof round.assisted !== 'boolean' || !Array.isArray(round.recent)
    || round.recent.length > PRESSES_KEPT * 2
    || !round.recent.every(cell => Number.isInteger(cell) && cell >= 0 && cell < puzzle.size ** 2)) return freshRound(puzzle)
  // Rounds saved before free tests count their first presses as the tests.
  const shapes = lightShapes(puzzle)
  if (!Array.isArray(round.tested) || !round.tested.every(shape => shapes.includes(shape))) {
    round = { ...round, tested: [...new Set(round.recent.map(cell => shapes[cell]))] }
  }
  if (round.suggestion != null && (!Number.isInteger(round.suggestion) || round.suggestion < 0
    || round.suggestion >= puzzle.size ** 2)) return { ...round, suggestion: null }
  return round
}

// The first press of each light shape is a free test: it shows the pattern and
// leaves the board alone. Following a hint or solving the board always counts.
export function isFreeTest(round, puzzle, columns, cell) {
  if (columns[cell] == null || cell === round.suggestion || round.tested.includes(lightShapes(puzzle)[cell])) return false
  return asBits(asMask(round.bits) ^ columns[cell], puzzle.size) !== puzzle.goal.bits
}

export function applyMove(round, puzzle, columns, type, cell) {
  if (round.bits === puzzle.goal.bits) return round
  if (type === 'restart') return { ...round, bits: puzzle.start, restarts: round.restarts + 1, suggestion: null }
  if (type === 'hint') {
    if (round.suggestion != null) return round
    const solution = solve(columns, asMask(round.bits) ^ asMask(puzzle.goal.bits))
    if (!solution?.presses) return round
    const suggestion = columns.findIndex((_, index) => hasBit(solution.presses, index))
    return { ...round, presses: round.presses + HINT_COST, hints: round.hints + 1, suggestion }
  }
  const flip = columns[cell]
  if (flip === null || flip === undefined) return round
  if (type !== 'press') return round
  const shapes = lightShapes(puzzle)
  const seen = {
    recent: rememberPress(round.recent, cell, shapes),
    tested: [...new Set([...round.tested, shapes[cell]])],
  }
  if (isFreeTest(round, puzzle, columns, cell)) return { ...round, ...seen }
  return {
    ...round, ...seen, bits: asBits(asMask(round.bits) ^ flip, puzzle.size), presses: round.presses + 1, suggestion: null,
  }
}

export function rating(round, puzzle) {
  const index = RATING_THRESHOLDS[puzzle.tier].findIndex(limit => round.presses - puzzle.par <= limit)
  return index === -1 ? RATINGS.at(-1) : RATINGS[index]
}

// The number of the earlier puzzle that day whose pattern a light shape repeats, or 0.
export function metInPuzzle(puzzles, index, shape = 'round') {
  const { stamps, wrap } = puzzles[index]
  const { name } = shape === 'square' ? stamps.B : stamps.A
  return puzzles.slice(0, index).findIndex(old => !old.split && old.stamps.A.name === name && old.wrap === wrap) + 1
}

export const perfectSet = (rounds, puzzles) =>
  rounds.every((round, i) => rating(round, puzzles[i]) === RATINGS[0])

export function shareResult(name, day, rounds, url) {
  const tiles = ['🟩', '🟨', '🟧', '⬜']
  const marks = rounds.map((round, index) => tiles[RATINGS.indexOf(rating(round, day.puzzles[index]))]).join('')
  const total = rounds.reduce((sum, round) => sum + round.presses, 0)
  const par = day.puzzles.reduce((sum, puzzle) => sum + puzzle.par, 0)
  return [`${name} #${day.number}`, marks, `Presses ${total} (par ${par})`, url].join('\n')
}
