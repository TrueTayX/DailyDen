import { RATINGS } from './config.mjs?v=466acb300e'
import { perfectSet, rating, restoreRound } from './game.mjs?v=466acb300e'

export function longestStreak(dates) {
  let previous = -Infinity, run = 0, best = 0
  for (const date of [...dates].sort()) {
    const day = Date.parse(date + 'T00:00:00Z')
    run = day - previous === 86400000 ? run + 1 : 1
    best = Math.max(best, run)
    previous = day
  }
  return best
}

// Ratings come from the saved rounds, so every day follows the current rules.
export function playerStats({ dates, days, readDay }) {
  const ratings = RATINGS.map(name => ({ name, count: 0 }))
  let perfectSets = 0
  for (const date of dates) {
    const puzzles = days[date]?.puzzles
    if (!puzzles) continue
    const saved = readDay(date)
    const rounds = puzzles.map((puzzle, i) => restoreRound(puzzle, saved?.[i]))
    if (!rounds.every((round, i) => round.bits === puzzles[i].goal.bits)) continue
    rounds.forEach((round, i) => { ratings[RATINGS.indexOf(rating(round, puzzles[i]))].count += 1 })
    if (perfectSet(rounds, puzzles)) perfectSets += 1
  }
  return { days: dates.length, best: longestStreak(dates), perfectSets, ratings }
}

export function timeLeft(milliseconds) {
  const minutes = Math.max(1, Math.ceil(milliseconds / 60000))
  const hours = Math.floor(minutes / 60)
  return [hours && `${hours}h`, `${minutes % 60}m`].filter(Boolean).join(' ')
}
