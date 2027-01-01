import { $, cards, duration, format, funnel, gameReport, panel, rate, returnRate, table, totals } from './report.mjs?v=466acb300e'

const buttons = {
  'help-button': 'How to play', 'settings-button': 'Settings', 'sound-button': 'Sound', restart: 'Restart',
  highlights: 'Show highlights', hint: 'Hint', next: 'Next puzzle', share: 'Share result', replay: 'Play again for practice',
  'play-today': 'Play today’s set (results)', 'open-today': 'Open today’s set (banner)',
  'help-tutorial': 'Practice board (help)', 'settings-tutorial': 'Practice board (settings)',
  'tutorial-skip': 'Skip practice board', 'tutorial-reset': 'Reset practice board', 'tutorial-done': 'Finish practice board',
  contrast: 'High contrast', assist: 'Always show highlights', vibration: 'Vibration', 'reset-tips': 'Show tips again',
  'exit-replay': 'Leave practice', 'dismiss-tip': 'Dismiss tip',
  'rule-locked': 'Rule: locked lights', 'rule-split': 'Rule: split', 'rule-wrap': 'Rule: wraps', 'help-example': 'Help example',
  'close-help': 'Close how to play', 'close-settings-dialog': 'Close settings', home: 'Daily Den', cropweave: 'Play CropWeave',
  sponsor: 'Sponsor', contact: 'Contact', privacy: 'Privacy', about: 'About'
}
const levels = ['Warm-up', 'Standard', 'Challenge', 'Finale']
const levelName = level => level + ' · ' + levels[level - 1]
const groups = {
  play: [
    ['Players','players'], ['New','new_players'], ['Returning','returning_players'],
    ['Sets started','sets_started'], ['Sets finished','sets_finished'], ['Start rate','start_rate'], ['Finish / start','finish_rate'],
    ['Median set time','median_seconds'], ['Solved 1','solved_1'], ['Solved 2','solved_2'], ['Solved 3','solved_3'], ['Solved 4','solved_4'],
    ['Reopens','reopens'], ['Practice replays','replays']
  ],
  retention: [
    ['Tutorial starts','tour_starts'], ['Completed','tour_completions'], ['Completion rate','tour_rate'],
    ['Back on day 1','retained_1'], ['Day 1 rate','day1_rate'], ['Back on day 7','retained_7'], ['Day 7 rate','day7_rate']
  ],
  score: [
    ['Puzzles started','starts'], ['Puzzles solved','solves'], ['Solve rate','solve_rate'], ['Perfect','perfect'], ['Perfect rate','perfect_rate'],
    ['Great','great'], ['Good','good'], ['Rated Solved','solved'], ['Avg. over par','over_par'],
    ['Perfect sets','perfect_sets'], ['Perfect set rate','perfect_set_rate'],
    ['Used a hint','hinted'], ['Hint rate','hint_rate'], ['Used highlights','highlighted'], ['Highlights rate','highlight_rate'],
    ['Highlights offered','offers'], ['Restarted','restarted'], ['Restart rate','restart_rate']
  ],
  sharing: [
    ['Share attempts','shares'], ['Shared / copied','shared'], ['Native shares','native_shares'], ['Copies','copies'],
    ['Share failures','share_failures'], ['Sets shared','shared_sets'], ['Share rate','share_rate'],
    ['Share visits','share_visits'], ['Lineup visits','lineup_visits']
  ]
}
const rates = {
  start_rate:['sets_started','players'], finish_rate:['sets_finished','sets_started'], tour_rate:['tour_completions','tour_starts'],
  day1_rate:['retained_1','new_players'], day7_rate:['retained_7','new_players'],
  solve_rate:['solves','starts'], perfect_rate:['perfect','solves'], perfect_set_rate:['perfect_sets','sets_finished'],
  hint_rate:['hinted','solves'], highlight_rate:['highlighted','solves'], restart_rate:['restarted','solves'],
  share_rate:['shared_sets','sets_finished']
}

const puzzleHeaders = ['Started', 'Solved', 'Solve rate', 'Perfect', 'Great', 'Good', 'Rated Solved', 'Over par',
  'Hints', 'Highlights', 'Offered', 'Restarted']
const puzzleRow = row => [row.starts, row.solves, rate(row.solves, row.starts),
  ...['perfect', 'great', 'good', 'solved'].map(key => rate(row[key], row.solves)), row.over_par ?? '—',
  rate(row.hinted, row.solves), rate(row.highlighted, row.solves), row.offers, rate(row.restarted, row.solves)]

export const wire = {
  ...gameReport({ prefix: 'wire', groups, rates, buttonName: id => buttons[id] ?? id, nullable: ['over_par'],
    lead: { retention: [groups.play[1]], sharing: [groups.play[4]] } }),
  puzzleCSV: data => [['Set', 'Puzzle', ...puzzleHeaders],
    ...data.puzzles.map(row => [row.puzzle, levelName(row.level), ...puzzleRow(row)])],
  render(data, days) {
    const sum = totals(data)
    const count = key => format.format(sum(key))
    cards([
      ['Unique browsers', data.browsers], ['Sets started', sum('sets_started')], ['Sets finished', sum('sets_finished')],
      ['Puzzles solved', sum('solves')], ['Perfect sets', sum('perfect_sets')], ['Share attempts', sum('shares')]
    ])
    funnel('wire-funnel', [['Visited', sum('players')], ['Started puzzle 1', sum('sets_started')],
      ...levels.map((name, i) => ['Solved ' + levelName(i + 1), sum('solved_' + (i + 1))])])
    const tracking = data.trackingSince ? 'Tracking since ' + data.trackingSince + '. ' : 'No visits recorded yet. '
    $('wire-tracking').textContent = tracking + count('reopens') + ' finished sets reopened.'
    panel('wire-retention', [
      ['New players', count('new_players')], ['Tutorial completed', sum('tour_completions'), sum('tour_starts')],
      returnRate(data, 1), returnRate(data, 7), ['From Lineup', count('lineup_visits')]
    ])
    panel('wire-ratings', [
      ['Median set time', duration(data.medianSeconds)], ['Perfect sets', sum('perfect_sets'), sum('sets_finished')],
      ...['Perfect', 'Great', 'Good', 'Solved'].map(name => ['Rated ' + name, sum(name.toLowerCase()), sum('solves')])
    ])
    panel('wire-sharing', [
      ['Sets shared', sum('shared_sets'), sum('sets_finished')], ['Native shares', count('native_shares')],
      ['Copies', count('copies')], ['Share failures', count('share_failures')], ['From shared links', count('share_visits')]
    ])
    table('wire-levels', ['Puzzle', ...puzzleHeaders, 'Median time'],
      data.levels.map(row => [levelName(row.level), ...puzzleRow(row), duration(row.median_seconds)]))
    table('wire-puzzles', ['Set', 'Puzzle', ...puzzleHeaders],
      data.puzzles.map(row => [row.puzzle, levelName(row.level), ...puzzleRow(row)]))
    $('wire-export-puzzles').hidden = !data.puzzles.length
    wire.renderShared(data, days)
  }
}
