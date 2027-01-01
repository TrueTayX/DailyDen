import { $, cards, duration, format, funnel, gameReport, panel, returnRate, totals } from './report.mjs?v=466acb300e'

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
const rates = {
  start_rate:['starts','players'], finish_rate:['finishes','starts'], tour_rate:['tour_completions','tour_starts'],
  day1_rate:['retained_1','new_players'], day7_rate:['retained_7','new_players'],
  zero_rate:['zero_stars','finishes'], one_rate:['one_star','finishes'], two_rate:['two_stars','finishes'],
  three_rate:['three_stars','finishes'], share_rate:['shared_farms','tracked_finishes']
}
const newCounts = ['image_saves','lineup_visits','native_shares','copies','tour_starts','tour_completions','tracked_finishes','shared_farms']
const measured = row => row.measured_visits || row.tracked_finishes || newCounts.some(key => row[key])

export const crop = {
  ...gameReport({
    prefix: 'crop', groups, rates, buttonName, nullable: ['average_coins'],
    lead: { retention: [groups.play[1]], score: [groups.play[4]] },
    unmeasured: (key, row) => newCounts.includes(key) && !measured(row)
  }),
  render(data, days) {
    const reach = new Map(data.funnel.map(row => [row.kind, row.browsers]))
    const sum = totals(data)
    cards([
      ['Unique browsers', reach.get('visit') ?? 0], ['Puzzles started', sum('starts')],
      ['Puzzles finished', sum('finishes')], ['Share attempts', sum('shares')],
      ['Achievements earned', sum('achievements')], ['Button clicks', data.buttons.reduce((total, row) => total + row.clicks, 0)]
    ])
    funnel('crop-funnel', [['visit', 'Visited'], ['start', 'Started'], ['finish', 'Finished']]
      .map(([key, label]) => [label, reach.get(key) ?? 0]))
    const tracking = data.trackingSince ? 'Tracking since ' + data.trackingSince + '. ' : 'No visits recorded yet. '
    $('crop-tracking').textContent = tracking + format.format(sum('reopens')) + ' completed puzzles reopened.'
    insights(data, sum)
    crop.renderShared(data, days)
  }
}

function insights(data, sum) {
  $('crop-insights').hidden = !data.release
  if (!data.release) return
  const hasData = data.daily.some(measured)
  const count = key => hasData ? format.format(sum(key)) : '—'
  panel('crop-retention', [
    ['New players',format.format(sum('new_players'))],
    ['Tutorial completed',sum('tour_completions'),sum('tour_starts')],
    returnRate(data,1),returnRate(data,7),['From Lineup',count('lineup_visits')]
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
