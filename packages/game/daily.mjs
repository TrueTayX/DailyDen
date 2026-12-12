export const PUZZLE_TIME_ZONE = 'America/Los_Angeles'

export function getPuzzleDate(now = new Date(), timeZone = PUZZLE_TIME_ZONE) {
  return dayKey(now, timeZone ?? undefined)
}

// Find the next calendar boundary in the puzzle zone. A local day can be
// 23 or 25 hours long. Search whole minutes to avoid depending on device time.
export function nextPuzzleMidnight(now = new Date(), timeZone = PUZZLE_TIME_ZONE) {
  const key = getPuzzleDate(now, timeZone)
  let low = Math.floor(now.getTime() / 60000)
  let high = low + 26 * 60
  while (high - low > 1) {
    const mid = Math.floor((high + low) / 2)
    if (getPuzzleDate(new Date(mid * 60000), timeZone) === key) low = mid
    else high = mid
  }
  return high * 60000
}

export function dayKey(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const part = type => parts.find(entry => entry.type === type).value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function dayStreak(dates, today) {
  const completed = new Set(dates)
  const day = new Date(today + 'T00:00:00Z')
  const previous = () => day.setUTCDate(day.getUTCDate() - 1)
  const key = () => day.toISOString().slice(0, 10)
  if (!completed.has(today)) previous()
  let streak = 0
  while (completed.has(key())) {
    streak += 1
    previous()
  }
  return streak
}

export function gameStorage(gameId, storage) {
  const prefix = `${gameId}:v1:`
  const memory = new Map()
  let persistent = Boolean(storage)
  return {
    read(key, fallback) {

      if (persistent) {
        try {
          const stored = storage.getItem(prefix + key)
          if (stored !== null) return JSON.parse(stored)
        } catch { persistent = false }
      }
      return memory.has(key) ? memory.get(key) : fallback
    },
    write(key, value) {
      memory.set(key, value)
      if (persistent) {
        try { storage.setItem(prefix + key, JSON.stringify(value)) }
        catch { persistent = false }
      }
    },
    remove(key) {
      memory.delete(key)
      if (persistent) {
        try { storage.removeItem(prefix + key) }
        catch { persistent = false }
      }
    },
    get persistent() { return persistent },
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch { return false }
}
