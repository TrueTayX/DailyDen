// Only send a recognized label, never the URL or arbitrary campaign text.
const tags = new Map([
  ['lineup', 'lineup'], ['lineup.day', 'lineup'], ['share', 'share'], ['reddit', 'reddit'],
  ['facebook', 'facebook'], ['fb', 'facebook'], ['google', 'google'], ['bing', 'bing'],
  ['instagram', 'instagram'], ['discord', 'discord'], ['x', 'x'], ['twitter', 'x'],
  ['dailyden', 'dailyden'], ['dailyden.games', 'dailyden'], ['newsletter', 'newsletter'],
])
const domains = [
  ['lineup.day', 'lineup'], ['reddit.com', 'reddit'], ['redd.it', 'reddit'],
  ['facebook.com', 'facebook'], ['fb.com', 'facebook'], ['instagram.com', 'instagram'],
  ['bing.com', 'bing'], ['discord.com', 'discord'], ['twitter.com', 'x'], ['x.com', 'x'],
  ['t.co', 'x'], ['dailyden.games', 'dailyden'],
]

export function referralSource(url, referrer) {
  const here = new URL(url)
  if (here.searchParams.get('ref')?.toLowerCase() === 'share') return 'share'
  for (const key of ['from', 'utm_source', 'ref']) {
    const tag = tags.get(here.searchParams.get(key)?.trim().toLowerCase())
    if (tag) return tag
  }
  if (!referrer) return 'direct'
  try {
    const { origin, hostname, pathname } = new URL(referrer)
    if (origin === here.origin && pathname.startsWith(here.pathname)) return 'direct'
    if (/^(www\.)?google\.(com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/.test(hostname)) return 'google'
    return domains.find(([domain]) => hostname === domain || hostname.endsWith('.' + domain))?.[1] ?? 'other'
  } catch { return 'direct' }
}

// Send a game's anonymous events in small batches. Nothing is sent outside the
// live site, in review builds, or when the browser asks not to be tracked.
export function gameAnalytics(game, { beta, off = false, buttonName }) {
  if (off || location.origin !== 'https://dailyden.games' || navigator.globalPrivacyControl
    || [navigator.doNotTrack, window.doNotTrack].includes('1')) return () => {}
  let visitor
  try {
    const key = `dailyden.${game}-analytics.v1`
    visitor = localStorage.getItem(key)
    if (!visitor) {
      visitor = crypto.randomUUID()
      localStorage.setItem(key, visitor)
    }
  } catch { return () => {} }

  const queue = []
  let timer
  function flush() {
    clearTimeout(timer)
    while (queue.length) {
      const body = JSON.stringify({ visitor, beta, events: queue.splice(0, 16) })
      fetch('/api/home-analytics/events?action=' + game, {
        method: 'POST', credentials: 'omit', keepalive: true, headers: { 'Content-Type': 'application/json' }, body,
      }).catch(() => {})
    }
  }
  function record(kind, data = {}) {
    queue.push({ kind, id: crypto.randomUUID(), ...data })
    clearTimeout(timer)
    if (queue.length >= 16) flush()
    else timer = setTimeout(flush, kind === 'button' ? 1500 : 50)
  }
  document.addEventListener('click', event => {
    const control = event.isTrusted && event.target.closest('button, a, input[type="checkbox"]')
    if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true') return
    const detail = buttonName(control)
    if (detail) record('button', { detail })
  }, true)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
  window.addEventListener('pagehide', flush)
  return record
}
