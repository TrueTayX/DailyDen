const buttons = {
  'help-button': 'How to play', 'settings-button': 'Settings', pickup: 'Pick up tile',
  'scores-button': 'Scoring breakdown', undo: 'Undo', finish: 'Finish farm', results: 'View result',
  return: 'Back to daily result', 'tour-again': 'Show the tour', contrast: 'High contrast',
  motion: 'Reduce motion', 'preview-enabled': 'Hold-to-preview', 'reset-tips': 'Show tips again',
  'stats-button': 'View stats', 'tour-back': 'Tour back', 'tour-next': 'Tour next / play',
  share: 'Share result', practice: 'Practice this puzzle', reveal: 'See the best-known farm',
  'show-solution': 'Reveal layout', feedback: 'Send beta feedback', 'achievements-button': 'View achievements',
  home: 'Daily Den', switchlight: 'Play WireWise', sponsor: 'Sponsor', contact: 'Contact',
  privacy: 'Privacy', 'close-help': 'Close how to play', 'close-settings': 'Close settings',
  'close-tutorial': 'Skip tour', 'close-score-detail': 'Close scoring breakdown',
  'close-outcome': 'Close result', 'close-solution': 'Close solution', 'close-stats': 'Close stats',
  'close-achievements': 'Close achievements'
}
const scores = ['Base', 'Crop patterns', 'Flowers & animals', 'Pollination', 'Irrigation', 'Protection', 'Buildings', 'Corners']
const buttonName = id => buttons[id] || (id.startsWith('score-category-') ? 'Score: ' + scores[Number(id.slice(-1))] : id)
const groups = {
  play: [
    ['Players','players'], ['New','new_players'], ['Returning','returning_players'],
    ['Starts','starts'], ['Finishes','finishes'], ['Start rate','start_rate'], ['Finish / start','finish_rate'],
    ['Median time','median_seconds'], ['Achievements','achievements'], ['Reopens','reopens'],
    ['Practice runs','practices'], ['Reveals','reveals']
  ],
  retention: [
    ['Tutorial starts','tour_starts'], ['Completed','tour_completions'], ['Completion rate','tour_rate'],
    ['Back on day 1','retained_1'], ['Day 1 rate','day1_rate'], ['Back on day 7','retained_7'], ['Day 7 rate','day7_rate']
  ],
  score: [
    ['Avg. coins','average_coins'], ['0 stars','zero_stars'], ['0-star rate','zero_rate'],
    ['1-star farms','one_star'], ['1-star rate','one_rate'], ['2-star farms','two_stars'], ['2-star rate','two_rate'],
    ['3-star farms','three_stars'], ['3-star rate','three_rate'], ['Golden farms','golden_farms'], ['Beat best-known score','beat_best']
  ],
  sharing: [
    ['Share attempts','shares'], ['Shared / copied','shared'], ['Native shares','native_shares'], ['Copies','copies'],
    ['Share failures','share_failures'], ['Tracked finishes','tracked_finishes'], ['Farms shared','shared_farms'],
    ['Share rate','share_rate'], ['Save image clicks','image_saves'], ['Share visits','share_visits'], ['Lineup visits','lineup_visits']
  ]
}
const fields = Object.values(groups).flat()
const rates = {
  start_rate:['starts','players'], finish_rate:['finishes','starts'], tour_rate:['tour_completions','tour_starts'],
  day1_rate:['retained_1','new_players'], day7_rate:['retained_7','new_players'],
  zero_rate:['zero_stars','finishes'], one_rate:['one_star','finishes'], two_rate:['two_stars','finishes'],
  three_rate:['three_stars','finishes'], share_rate:['shared_farms','tracked_finishes']
}
const rate = (n,d) => d && n != null ? Math.round(n/d*100)+'%' : '—'
function duration(seconds) {
  if (seconds == null) return '—'
  const s = Math.round(seconds)
  return s >= 3600 ? Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m' : Math.floor(s/60)+'m '+s%60+'s'
}
const buttonHeaders = ['Day', 'Button', 'Clicks', 'Unique browsers']
const $ = id => document.getElementById(id)
const format = new Intl.NumberFormat()
const buttonTotals = data => data.reduce((total, row) => total + row.clicks, 0)
const headers = columns => ['Day', ...columns.map(([label]) => label)]
const newCounts = ['image_saves','lineup_visits','native_shares','copies','tour_starts','tour_completions','tracked_finishes','shared_farms']
const measured = row => row.measured_visits || row.tracked_finishes || newCounts.some(key => row[key])

function dailyRows(data, days, columns) {
  const totals = new Map(data.daily.map(row => [row.day,row]))
  return days.map(({day}) => {
    const row = totals.get(day) || {}
    return [day, ...columns.map(([,key]) => {
      if (rates[key]) {
        const [n,d] = rates[key]
        return rate(row[n],row[d])
      }
      if (key === 'median_seconds') return duration(row[key])
      if (key === 'average_coins' || key.startsWith('retained_')) return row[key] ?? '—'
      if (newCounts.includes(key) && !measured(row)) return '—'
      if (totals.has(day) && !(key in row)) return '—'
      return row[key] ?? 0
    })]
  }).reverse()
}

function insights(data, sum) {
  $('crop-insights').hidden = !data.release
  if (!data.release) return
  const hasData = data.daily.some(measured)
  const count = key => hasData ? format.format(sum(key)) : '—'
  function panel(id, rows) {
    $(id).replaceChildren(...rows.map(([label,value,base]) => {
      const line = document.createElement('p')
      const stat = document.createElement('strong')
      if (base != null && base > 0) {
        const sample = document.createElement('small')
        sample.textContent = format.format(value)+' / '+format.format(base)+'   '
        stat.append(sample,'('+rate(value,base)+')')
      } else stat.textContent = base === 0 ? '—' : value
      line.append(label,stat)
      return line
    }))
  }
  const retention = n => {
    const key = 'retained_'+n
    const eligible = data.daily.filter(row=>row[key]!=null).reduce((total,row)=>total+row.new_players,0)
    return ['Day '+n+' return rate',sum(key),eligible]
  }
  panel('crop-retention', [
    ['New players',format.format(sum('new_players'))],
    ['Tutorial completed',sum('tour_completions'),sum('tour_starts')],
    retention(1),retention(7),['From Lineup',count('lineup_visits')]
  ])
  panel('crop-stars', [
    ['Median time',duration(data.medianSeconds)],
    ...['zero_stars','one_star','two_stars','three_stars'].map((k,i)=>[i===1?'1 star':i+' stars',sum(k),sum('finishes')])
  ])
  panel('crop-sharing', [
    ['Farms shared',sum('shared_farms'),sum('tracked_finishes')],
    ['Native shares',count('native_shares')], ['Copies',count('copies')],
    ['Save image clicks',count('image_saves')], ['From shared links',format.format(sum('share_visits'))]
  ])
}
export function cropCSV(data, days, clickDay) {
  if (clickDay === undefined) return [headers(fields), ...dailyRows(data, days, fields)]
  return [buttonHeaders, ...data.buttons.filter(row => !clickDay || row.day === clickDay)
    .map(row => [row.day, buttonName(row.button), row.clicks, row.browsers])]
}

export function renderButtons(data, table) {
  const selected = $('button-day').value
  const rows = data.buttons.filter(row => !selected || row.day === selected)
  const totals = new Map()
  for (const row of rows) totals.set(row.button, (totals.get(row.button) ?? 0) + row.clicks)
  table('crop-buttons', ['Button', 'Clicks'], [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([button, clicks]) => [buttonName(button), clicks]))
}

const sourceNames = {
  lineup:'Lineup', share:'Shared link', reddit:'Reddit', facebook:'Facebook', google:'Google',
  bing:'Bing', instagram:'Instagram', discord:'Discord', x:'X / Twitter', dailyden:'Daily Den',
  newsletter:'Newsletter', direct:'Direct / unknown', other:'Other sites', untracked:'Source not recorded'
}
export function sourceCSV(data) {
  return [['Source','Visitors','New','Started','Finished','Shared','Returned next day','Eligible','Return rate'],
    ...data.referrals.map(r=>[sourceNames[r.source],r.visitors,r.new_players,r.started,r.finished,
      r.shared,r.returned,r.eligible,rate(r.returned,r.eligible)])]
}

export function renderCrop(data, days, table, cards) {
  const reach = new Map(data.funnel.map(row => [row.kind, row.browsers]))
  const sum = key => data.daily.reduce((total, day) => total + (day[key] ?? 0), 0)
  cards([
    ['Unique browsers', reach.get('visit') ?? 0], ['Puzzles started', sum('starts')],
    ['Puzzles finished', sum('finishes')], ['Share attempts', sum('shares')],
    ['Achievements earned', sum('achievements')], ['Button clicks', buttonTotals(data.buttons)]
  ])

  const stages = [['visit', 'Visited'], ['start', 'Started'], ['finish', 'Finished']]
  const max = Math.max(1, ...reach.values())
  $('crop-funnel').replaceChildren(...stages.map(([key, label]) => {
    const count = reach.get(key) ?? 0
    const stage = document.createElement('div')
    const line = document.createElement('p')
    const value = document.createElement('strong')
    value.textContent = format.format(count)
    line.append(label, value)
    const bar = document.createElement('progress')
    bar.max = max
    bar.value = count
    bar.setAttribute('aria-label', label)
    stage.append(line, bar)
    return stage
  }))
  const tracking = data.trackingSince ? 'Tracking since ' + data.trackingSince + '. ' : 'No visits recorded yet. '
  $('crop-tracking').textContent = tracking + format.format(sum('reopens')) + ' completed puzzles reopened.'
  const select = $('button-day')
  const selected = select.value
  select.replaceChildren(new Option('Entire date range', ''), ...days.slice().reverse()
    .map(({ day }) => new Option(day, day)))
  if ([...select.options].some(option => option.value === selected)) select.value = selected
  $('export-sources').hidden = !data.referrals?.length
  if (data.referrals) {
    const [headers,...rows] = sourceCSV(data)
    table('crop-sources',[...headers.slice(0,6),'Returned next day'],rows.map(row=>[
      ...row.slice(0,6), row[7] ? row[6]+' / '+row[7]+' ('+row[8]+')' : '—'
    ]))
  } else $('crop-sources').textContent = 'Update the analytics Worker to see referral sources.'
  insights(data, sum)
  renderDaily(data,days,table)
  renderButtons(data,table)
}

export function renderDaily(data,days,table) {
  const select = $('button-day')
  const group = $('metric-group').value
  const columns = group === 'all' ? fields : [...(group === 'retention' ? [groups.play[1]] :
    group === 'score' ? [groups.play[4]] : []), ...groups[group]]
  table('crop-daily', headers(columns), dailyRows(data,days,columns), day => {
    select.value = day
    renderButtons(data, table)
    select.scrollIntoView({ block: 'nearest' })
    select.focus({ preventScroll: true })
  })
}
