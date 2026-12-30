import { BETA } from './config.mjs?v=573ffc36ef'

// Only send a recognized label, never the URL or arbitrary campaign text.
const tags = new Map([
  ['lineup','lineup'], ['lineup.day','lineup'], ['share','share'], ['reddit','reddit'],
  ['facebook','facebook'], ['fb','facebook'], ['google','google'], ['bing','bing'],
  ['instagram','instagram'], ['discord','discord'], ['x','x'], ['twitter','x'],
  ['dailyden','dailyden'], ['dailyden.games','dailyden'], ['newsletter','newsletter']
])
const domains = [
  ['lineup.day','lineup'], ['reddit.com','reddit'], ['redd.it','reddit'],
  ['facebook.com','facebook'], ['fb.com','facebook'], ['instagram.com','instagram'],
  ['bing.com','bing'], ['discord.com','discord'], ['twitter.com','x'], ['x.com','x'],
  ['t.co','x'], ['dailyden.games','dailyden']
]

export function referralSource(url, referrer) {
  const params = new URL(url).searchParams
  if (params.get('ref')?.toLowerCase() === 'share') return 'share'
  for (const key of ['from','utm_source','ref']) {
    const tag = tags.get(params.get(key)?.trim().toLowerCase())
    if (tag) return tag
  }
  if (!referrer) return 'direct'
  try {
    const {hostname,pathname} = new URL(referrer)
    if (hostname === 'dailyden.games' && pathname.startsWith('/cropweave/')) return 'direct'
    if (/^(www\.)?google\.(com|[a-z]{2}|com\.[a-z]{2}|co\.[a-z]{2})$/.test(hostname)) return 'google'
    return domains.find(([domain])=>hostname===domain || hostname.endsWith('.'+domain))?.[1] ?? 'other'
  } catch { return 'direct' }
}

const endpoint = '/api/home-analytics/events?action=cropweave'
const controls = new Set([
  'help-button', 'settings-button', 'scores-button', 'undo', 'finish', 'results', 'return',
  'tour-again', 'contrast', 'motion', 'preview-enabled', 'reset-tips', 'stats-button', 'tour-back',
  'tour-next', 'share', 'practice', 'reveal', 'show-solution', 'feedback', 'achievements-button'
])

export function cropAnalytics(review) {
  const noop = () => {}
  if (review !== null || location.origin !== 'https://dailyden.games' || navigator.globalPrivacyControl ||
      [navigator.doNotTrack, window.doNotTrack].includes('1')) return noop

  let visitor
  try {
    const key = 'dailyden.cropweave-analytics.v1'
    visitor = localStorage.getItem(key)
    if (!visitor) {
      visitor = crypto.randomUUID()
      localStorage.setItem(key, visitor)
    }
  } catch {
    return noop
  }

  const queue = []
  let timer
  function flush() {
    clearTimeout(timer)
    if (!queue.length) return
    const body = JSON.stringify({ visitor, beta: BETA, events: queue.splice(0) })
    fetch(endpoint, { method: 'POST', credentials: 'omit', keepalive: true,
      headers: { 'Content-Type': 'application/json' }, body }).catch(() => {})
  }
  function record(kind, data = {}) {
    // Keep new kinds isolated during a rolling deployment to the collector.
    if (['tour_start','tour_complete','image_save','lineup_visit'].includes(kind)) flush()
    queue.push({ kind, id: crypto.randomUUID(), ...data })
    if (kind !== 'button' || queue.length >= 16) flush()
    else if (queue.length === 1) timer = setTimeout(flush, 1500)
  }

  document.addEventListener('click', event => {
    if (!event.isTrusted) return
    const control = event.target.closest('button, a, input[type="checkbox"]')
    if (!control || control.disabled || control.getAttribute('aria-disabled') === 'true') return
    let detail = controls.has(control.id) ? control.id : control.dataset.analyticsButton
    if (control.matches('form[method="dialog"] button')) detail = 'close-' + control.closest('dialog').id
    if (control.matches('.home,.result-links a[href="/"]')) detail = 'home'
    if (control.matches('.site-footer a')) {
      detail = control.getAttribute('href')?.startsWith('mailto:sponsor@') ? 'sponsor' :
        control.getAttribute('href')?.startsWith('mailto:feedback@') ? 'contact' : 'privacy'
    }
    if (detail) record('button', { detail })
  }, true)
  window.addEventListener('pagehide', flush)
  return record
}
