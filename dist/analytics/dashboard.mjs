import { $, cards, format, sourceCSV, table } from './report.mjs?v=573ffc36ef'
import { crop } from './crop-report.mjs?v=573ffc36ef'
import { wire } from './wire-report.mjs?v=573ffc36ef'

const endpoint = '/api/home-analytics/events'
const dayMs = 86400000
const labels = {
  direct: 'Direct / unknown', 'daily-den': 'Other Daily Den pages', lineup: 'Lineup',
  switchlight: 'WireWise', unruled: 'Unruled', cropweave: 'CropWeave',
  sponsor: 'Sponsor', contact: 'Contact', privacy: 'Privacy'
}
const name = value => labels[value] ?? value.replace(/^web:/, '')
let report
let busy = false
const slug = new URLSearchParams(location.search).get('game')
const game = { cropweave: crop, wirewise: wire }[slug]
const chartId = game ? game.prefix + '-trend' : 'trend'
if (game) {
  const title = labels[slug === 'wirewise' ? 'switchlight' : slug] + ' analytics'
  document.title = title + ' | Daily Den'
  $('dashboard-title').textContent = title
  $('home-view').removeAttribute('aria-current')
  $(game.prefix + '-view').setAttribute('aria-current', 'page')
  $('home-report').hidden = true
  $(game.prefix + '-report').hidden = false
  $('preset-label').hidden = false
  $('release-label').hidden = false
  $('export-buttons').hidden = false
  $('export').textContent = 'Download daily CSV'
  $('filters').querySelector('button').textContent = 'Refresh'
}

async function api(action, params = {}, data = {}) {
  const query = new URLSearchParams({ action, ...params })
  const response = await fetch(endpoint + '?' + query, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data), cache: 'no-store'
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(body.error || 'Analytics is unavailable. Try again shortly.'), { status: response.status })
  return body
}

function trend(days) {
  const canvas = $(chartId)
  const ratio = devicePixelRatio || 1
  const width = canvas.clientWidth
  if (!width) return
  const height = canvas.clientHeight
  canvas.width = width * ratio
  canvas.height = height * ratio
  const ctx = canvas.getContext('2d')
  ctx.scale(ratio, ratio)
  ctx.font = '12px system-ui'
  const top = 15, bottom = height - 27, left = 46, right = width - 12
  const max = Math.max(1, ...days.map(row => row.unique_browsers))
  for (const count of new Set([max, Math.round(max / 2), 0])) {
    const y = bottom - count / max * (bottom - top)
    ctx.fillStyle = '#53665b'
    ctx.fillText(format.format(count), 0, y + 4, left - 4)
    ctx.strokeStyle = '#e4dfd0'
    ctx.beginPath()
    ctx.moveTo(left, y)
    ctx.lineTo(right, y)
    ctx.stroke()
  }
  const step = (right - left) / days.length
  ctx.fillStyle = '#3a6856'
  days.forEach((row, i) => {
    const bar = row.unique_browsers / max * (bottom - top)
    ctx.fillRect(left + i * step, bottom - bar, Math.max(1, step - 2), bar)
  })
  ctx.fillStyle = '#53665b'
  ctx.fillText(days[0].day, left, height - 6)
  if (days.length > 1) {
    ctx.textAlign = 'right'
    ctx.fillText(days.at(-1).day, right, height - 6)
  }
}

function fullDays(data) {
  const totals = new Map(data.daily.map(row => [row.day, row]))
  const clickers = new Map((data.dailyClickers ?? []).map(row => [row.day, row.unique_clickers]))
  const days = []
  for (let time = Date.parse(data.from); time <= Date.parse(data.to); time += dayMs) {
    const day = new Date(time).toISOString().slice(0, 10)
    days.push({ day, unique_browsers: 0, page_views: 0, ...totals.get(day), ...(game ? { unique_browsers: totals.get(day)?.players ?? 0 } : {}), unique_clickers: clickers.get(day) ?? 0 })
  }
  return days
}

function render(data) {
  const days = fullDays(data)
  if (game) {
    game.render(data, days)
    $('report').hidden = false
    trend(days)
    return
  }
  const sum = key => days.reduce((total, row) => total + row[key], 0)
  const today = days.find(row => row.day === data.today)
  const clicks = new Map()
  for (const row of data.clicks) clicks.set(row.target, (clicks.get(row.target) ?? 0) + row.clicks)
  cards([
    ['Latest day’s unique browsers', (today ?? days.at(-1)).unique_browsers],
    ['Average daily unique browsers', Math.round(sum('unique_browsers') / days.length)],
    ['Homepage views', sum('page_views')],
    ['Total clicks', [...clicks.values()].reduce((total, count) => total + count, 0)]
  ])
  table('daily', ['Pacific day', 'Unique browsers', 'Views', 'Unique clickers'],
    days.slice().reverse().map(row => [row.day, row.unique_browsers, row.page_views, row.unique_clickers]))
  table('referrals', ['Source', 'Views', 'Daily visitor totals'],
    data.referrals.map(row => [name(row.source), row.page_views, row.browser_days]))
  table('clicks', ['Tile or action', 'Clicks'], [...clicks].sort((a, b) => b[1] - a[1]).map(([target, count]) => [name(target), count]))
  table('daily-clicks', ['Pacific day', 'Tile or action', 'Clicks', 'Unique clickers'],
    data.clicks.map(row => [row.day, name(row.target), row.clicks, row.unique_clickers]))
  $('report').hidden = false
  trend(days)
}

function showLogin(message) {
  report = null
  $('report').hidden = true
  $('logout').hidden = true
  $('login').hidden = false
  $('status').textContent = message
}

async function load(params) {
  try {
    const data = await api('report', game ? { game: slug, release: $('release').value, ...params } : params)
    report = data
    $('from').value = data.from
    $('to').value = data.to
    $('from').max = $('to').max = data.today
    $('login').hidden = true
    $('logout').hidden = false
    // An older Worker does not know WireWise and answers with the homepage report.
    if (game === wire && data.game !== 'wirewise') {
      report = null
      $('report').hidden = true
      $('status').textContent = 'WireWise needs the updated analytics Worker and its database migration.'
      return
    }
    const legacy = game && !data.release
    $('release').disabled = legacy
    if (legacy) $('release').value = 'all'
    $('status').textContent = legacy ? 'Showing the original report. The new metrics need the updated analytics Worker.' : ''
    render(data)
  } catch (error) {
    if (error.status === 401) showLogin('')
    else if (!report) showLogin(error.message)
    else $('status').textContent = error.message
  }
}

$('login').addEventListener('submit', async event => {
  event.preventDefault()
  const button = event.submitter
  button.disabled = true
  try {
    await api('login', {}, { password: $('password').value })
    $('login').reset()
    await load()
  } catch (error) {
    $('status').textContent = error.message
  } finally {
    button.disabled = false
  }
})
$('filters').addEventListener('submit', async event => {
  event.preventDefault()
  if (busy) return
  busy = true
  try { await load({ from: $('from').value, to: $('to').value }) }
  finally { busy = false }
})
$('logout').addEventListener('click', async () => {
  try { await api('logout'); showLogin('Signed out.') }
  catch (error) { $('status').textContent = error.message }
})
function download(rows, label) {
  const csv = rows.map(row => row.map(value => '"' + String(value).replaceAll('"', '""') + '"').join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `dailyden-${label}${game ? (report.release || 'all') + '-' : ''}${report.from}-to-${report.to}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
$('export').addEventListener('click', () => {
  if (!report) return
  const rows = game ? game.dailyCSV(report, fullDays(report)) : [
    ['Report', 'Pacific day', 'Source or action', 'Views or clicks', 'Unique browsers or clickers'],
    ...fullDays(report).map(row => ['Daily visits', row.day, '', row.page_views, row.unique_browsers]),
    ...report.referrals.map(row => ['Referrals (one count per browser per source per day)', '', name(row.source), row.page_views, row.browser_days]),
    ...report.clicks.map(row => ['Daily clicks', row.day, name(row.target), row.clicks, row.unique_clickers])
  ]
  download(rows, game ? slug + '-daily-' : '')
})
if (game) {
  const on = (name, event, run) => $(game.prefix + '-' + name).addEventListener(event, () => { if (report) run() })
  on('export-sources', 'click', () => { if (report.referrals) download(sourceCSV(report), slug + '-sources-') })
  on('group', 'change', () => game.renderDaily(report, fullDays(report)))
  on('button-day', 'change', () => game.renderButtons(report))
  $('export-buttons').addEventListener('click', () => {
    if (report) download(game.buttonCSV(report, $(game.prefix + '-button-day').value), slug + '-buttons-')
  })
}
$('wire-export-puzzles').addEventListener('click', () => { if (report) download(wire.puzzleCSV(report), 'wirewise-puzzles-') })
$('preset').addEventListener('change', () => {
  const range = Number($('preset').value)
  if (!report || !range) return
  $('to').value = report.today
  $('from').value = new Date(Date.parse(report.today) - (range - 1) * dayMs).toISOString().slice(0, 10)
})
for (const id of ['from', 'to']) $(id).addEventListener('change', () => { $('preset').value = '' })
new ResizeObserver(() => { if (report) trend(fullDays(report)) }).observe($(chartId))
load()
