import { getPuzzleDate, dayStreak, nextPuzzleMidnight, gameStorage, copyText } from '../assets/game-daily.mjs?v=466acb300e'
import { gameAnalytics, referralSource } from '../assets/game-analytics.mjs?v=466acb300e'
import { buttonName } from './buttons.mjs?v=466acb300e'
import { BETA, GAME_ID, GAME_NAME, GAME_SLUG, HINT_COST, RATINGS } from './config.mjs?v=466acb300e'
import { asBits, asMask, cellCoordinates, cellsIn, flipSets, hasBit } from './engine.mjs?v=466acb300e'
import { applyMove, freshRound, isFreeTest, metInPuzzle, perfectSet, rating, restoreRound, shareResult } from './game.mjs?v=466acb300e'
import { lightShapes } from './lights.mjs?v=466acb300e'
import { canVibrate, createSound, sparks } from './effects.mjs?v=466acb300e'
import { createAnimator, draw, makeLight, miniature, node, position, renderPanel } from './panel.mjs?v=466acb300e'
import { playerStats, timeLeft } from './stats.mjs?v=466acb300e'
import { setupTutorial } from './tutorial.mjs?v=466acb300e'
import { renderHelp } from './help.mjs?v=466acb300e'

const byId = id => document.getElementById(id)
const board = byId('board')
const heading = byId('puzzle')
const announcement = byId('announcement')
const restart = byId('restart')
const hint = byId('hint')
const next = byId('next')
const highlights = byId('highlights')
const result = byId('result')
const assist = byId('assist')
const contrast = byId('contrast')
const vibration = byId('vibration')
const soundButton = byId('sound-button')
const shell = byId('shell')
const stage = byId('stage')
const wires = byId('wires')
const sound = createSound()
const settingsDialog = byId('settings-dialog')
const help = byId('help')
const mechanicTip = byId('mechanic-tip')
const tipList = byId('mechanic-tip-list')
const tipAnnouncement = byId('tip-announcement')
const mechanics = [
  { id: 'locked', name: 'Locked', target: '.blocked', text: "Locked lights can't be pressed. They can still light up or go dark when other presses flip them." },
  { id: 'split', name: 'Two patterns', target: '[data-shape="square"]',
    text: 'Square lights follow a different hidden pattern from round lights. You get a free test of each.' },
  { id: 'wrap', name: 'Wraps', target: null, text: 'Edges wrap around. A wire that leaves through one side comes back on the opposite side.' },
]
const review = document.documentElement.dataset.review === 'true'
const STUCK_OVER_PAR = 3
const requestedDate = review ? new URLSearchParams(location.search).get('date') : null
let storage
try { if (!review) storage = window.localStorage } catch { /* play in this tab */ }
const store = gameStorage(GAME_ID, storage)
const today = () => getPuzzleDate()
const safeObject = value => value && !Array.isArray(value) && typeof value === 'object' ? value : {}
let settings = safeObject(store.read('settings', {}))
let calendar, day, rounds, index, columns, cells, selected = 0, pending = false
let firstTour = false
let offeredFor = null
let test = null // A free test on show: the bits it lights, and the timer that puts them back.
let testNote = false
let replaying = false
const animator = createAnimator({ stage, wires, get cells() { return cells } })
let boardMechanics = []
let visibleTips = []

// Four bulbs on a hanging wire, one for each puzzle in the day.
function renderString(target, solvedPuzzles, current) {
  const svg = draw('svg', { viewBox: '0 0 240 54' })
  const height = x => 5 + 15 * (1 - ((x - 120) / 120) ** 2)
  svg.append(draw('path', { d: 'M0 5Q120 35 240 5' }, 'string-wire'))
  solvedPuzzles.forEach((solved, i) => {
    const x = 33 + i * 58
    const bulb = draw('g', { transform: `translate(${x} ${height(x)})`, 'data-lamp': i + 1 },
      ['string-bulb', solved && 'lit', i === current && 'current'].filter(Boolean).join(' '))
    bulb.append(draw('circle', { cx: 0, cy: 18, r: 17 }, 'string-halo'),
      draw('path', { d: 'M-3.5 6C-4 10-8 12-8 18a8 8 0 0 0 16 0C8 12 4 10 3.5 6z' }, 'string-glass'),
      draw('rect', { x: -4, y: -1, width: 8, height: 8, rx: 1.5 }, 'string-cap'))
    svg.append(bulb)
  })
  target.replaceChildren(svg)
}

function renderStringForDay() {
  renderString(byId('string'), rounds.map((round, i) => round.bits === day.puzzles[i].goal.bits), index)
}

function readRounds() {
  const saved = store.read('day:' + day.date, [])
  return day.puzzles.map((puzzle, i) => restoreRound(puzzle, saved?.[i]))
}

store.remove('events') // Left over from the local beta log.
const track = gameAnalytics(GAME_SLUG, { beta: BETA, off: review, buttonName })
let source = referralSource(location.href, document.referrer)

// Practice replays stay out of the daily numbers.
function record(kind, detail = {}) {
  if (!replaying) track(kind, { puzzle: day.date, ...detail })
}

function renderMechanicTips() {
  tipList.replaceChildren(...visibleTips.map(({ text }) => node('li', '', text)))
  mechanicTip.hidden = visibleTips.length === 0
  renderHistory()
  byId('board-rules').querySelectorAll('button').forEach(button =>
    button.setAttribute('aria-expanded', String(visibleTips.some(({ id }) => id === button.dataset.rule))))
  board.querySelectorAll('.tip-target').forEach(cell => cell.classList.remove('tip-target'))
  stage.classList.toggle('tip-edge', visibleTips.some(({ id }) => id === 'wrap'))
  for (const { target } of visibleTips) {
    if (target) board.querySelector(target)?.classList.add('tip-target')
  }
}

// Show what each kind of light does. Boards with two patterns get a group for each shape.
function renderHistory() {
  const puzzle = day.puzzles[index]
  const shapes = lightShapes(puzzle)
  const recent = [...new Set(rounds[index].recent)]
  const tipOpen = visibleTips.length > 0
  const known = shape => metInPuzzle(day.puzzles, index, shape)
  const groups = puzzle.split ? ['round', 'square'] : ['round']
  const diagram = cell => {
    const mask = columns[cell] ?? 0n
    const item = node('li')
    const flipped = cellsIn(puzzle.size).filter(i => hasBit(mask, i))
    item.append(miniature(mask, puzzle.size, { current: cell, shapes }),
      node('span', 'sr-only', `Pressed ${position(cell, puzzle.size)}. Flipped ` + (flipped.map(i => position(i, puzzle.size)).join('; ') || 'no lights')))
    return item
  }
  byId('history').replaceChildren(...groups.map(shape => {
    const presses = recent.filter(cell => shapes[cell] === shape).slice(0, puzzle.split ? 2 : 3)
    const group = node('div', 'history-group')
    const list = node('ol')
    if (puzzle.split) {
      const label = node('h3')
      const key = node('i', 'shape-key')
      key.dataset.shape = shape
      label.append(key, shape === 'round' ? 'Round lights' : 'Square lights')
      group.append(label)
    }
    list.setAttribute('aria-label', puzzle.split ? `Presses of ${shape} lights` : 'Recent presses')
    list.append(...presses.map(diagram))
    group.append(presses.length ? list
      : node('p', 'untried', rounds[index].tested.includes(shape) ? 'Not tried yet'
        : known(shape) ? `Same as puzzle ${known(shape)}` : 'First press is free'))
    return group
  }))
  const empty = recent.length === 0
  byId('empty-history').hidden = tipOpen || !empty || Boolean(puzzle.split)
  byId('history').hidden = tipOpen || (empty && !puzzle.split)
  byId('history').classList.toggle('history--split', Boolean(puzzle.split))
  const title = byId('history-heading')
  title.textContent = tipOpen ? 'On this board' : 'What your presses flipped'
  title.classList.toggle('sr-only', Boolean(puzzle.split) && !tipOpen)
}

// The rules on a board stay one tap away after their first tip closes.
function renderBoardRules() {
  const rules = byId('board-rules')
  rules.hidden = boardMechanics.length === 0
  rules.replaceChildren(...boardMechanics.map(mechanic => {
    const button = node('button', 'rule', mechanic.name)
    button.type = 'button'
    button.dataset.rule = mechanic.id
    button.setAttribute('aria-controls', 'mechanic-tip')
    button.addEventListener('click', () => {
      const open = visibleTips.length === 1 && visibleTips[0].id === mechanic.id
      visibleTips = open ? [] : [mechanic]
      renderMechanicTips()
      tipAnnouncement.textContent = open ? '' : mechanic.text
    })
    return button
  }))
}

function showMechanicTips() {
  const round = rounds[index]
  const puzzle = day.puzzles[index]
  visibleTips = round.bits === puzzle.goal.bits ? []
    : boardMechanics.filter(({ id }) => !store.read('seen:' + id, false))
  renderMechanicTips()
  tipAnnouncement.textContent = visibleTips.map(({ text }) => text).join(' ')
  for (const { id } of visibleTips) {
    store.write('seen:' + id, true)
  }
}

function dismissMechanicTips() {
  if (!visibleTips.length) return
  const restoreFocus = mechanicTip.contains(document.activeElement)
  visibleTips = []
  renderMechanicTips()
  tipAnnouncement.textContent = ''
  if (restoreFocus) cells[selected]?.focus({ preventScroll: true })
}

const goalName = ({ goal }) => ['fourfold pattern', 'mirror pattern'].includes(goal.name)
  ? 'symmetry' : goal.name

function announceFlips(mask, message, size) {
  const changes = cellsIn(size).filter(cell => hasBit(mask, cell)).map(cell => position(cell, size))
  announcement.textContent = changes.length ? `${message} ${changes.join('; ')}.` : `${message} No lights.`
}

function celebrate(cell, puzzle, delay, currentRating) {
  const level = RATINGS.length - RATINGS.indexOf(currentRating)
  if (soundOn()) sound.win(level + 3, delay)
  animator.celebrate(cell, puzzle.size, delay, level * 8, () => vibrate([18, 40, 18, 40, 40]))
}

const soundOn = () => settings.sound === true
const vibrate = pattern => { if (vibration.checked && canVibrate()) navigator.vibrate(pattern) }

// Show what a free test flips, then flip it back. Any other action ends the show at once.
const TEST_HOLD = 1200
function showTest(cell, puzzle, bits) {
  const run = animator.flash(cell, columns[cell], puzzle)
  test = { bits, timer: setTimeout(() => {
    test = null
    animator.flash(cell, columns[cell], puzzle)
    refreshBoard()
  }, run.longest + TEST_HOLD) }
  testNote = true
  return run
}
function endTest() {
  clearTimeout(test?.timer)
  test = null
  testNote = false
}

function refreshBoard() {
  const puzzle = day.puzzles[index]
  const round = rounds[index]
  const bits = test?.bits ?? round.bits
  const solved = round.bits === puzzle.goal.bits
  const currentRating = solved ? rating(round, puzzle) : ''
  const suggestion = solved ? null : round.suggestion
  const preview = suggestion == null ? 0n : columns[suggestion] ?? 0n
  stage.classList.toggle('won', solved)
  byId('test-note').hidden = !testNote
  cells.forEach((button, cell) => {
    const on = bits[cell] === '1'
    const blocked = columns[cell] === null
    button.classList.toggle('on', on)
    button.classList.toggle('suggested', cell === suggestion)
    button.classList.toggle('preview', hasBit(preview, cell))
    button.classList.toggle('differs', assist.checked && bits[cell] !== puzzle.goal.bits[cell])
    button.tabIndex = cell === selected && !solved ? 0 : -1
    button.disabled = solved
    button.setAttribute('aria-disabled', String(blocked || solved))
    button.setAttribute('aria-label', [
      position(cell, puzzle.size), `${button.dataset.shape} light`, on ? 'on' : 'off', blocked ? 'locked' : '',
      cell === suggestion ? 'suggested move' : '',
      assist.checked && bits[cell] !== puzzle.goal.bits[cell] ? 'differs from goal' : '',
    ].filter(Boolean).join(', '))
  })
  byId('presses').textContent = round.presses
  byId('restarts').textContent = round.restarts
  if (solved) {
    result.replaceChildren(node('strong', 'stamp', currentRating === 'Solved' ? 'Lit up!' : currentRating + '!'),
      node('span', '', ` Solved in ${round.presses} (par ${puzzle.par})`))
  } else result.textContent = suggestion != null ? `Try ${position(suggestion, puzzle.size)}. Hint added ${HINT_COST} presses.` : ''
  renderStringForDay()
  result.hidden = !result.textContent
  result.classList.toggle('result--hint', suggestion != null)
  result.parentElement.classList.toggle('action-dock--solved', solved)
  // Offer the free help once a solve is well over par.
  const stuck = !solved && !assist.checked && round.presses - puzzle.par >= STUCK_OVER_PAR
  highlights.hidden = solved
  highlights.setAttribute('aria-pressed', String(assist.checked))
  highlights.parentElement.classList.toggle('actions--stuck', stuck)
  if (stuck && offeredFor !== puzzle.id) {
    offeredFor = puzzle.id
    record('offer', { level: index + 1 })
  }
  hint.hidden = solved
  hint.disabled = suggestion != null
  restart.hidden = solved
  next.hidden = !solved
  next.textContent = index === day.puzzles.length - 1 ? 'See results' : 'Next puzzle'
  renderHistory()
}

function renderPuzzle() {
  endTest()
  if (index >= day.puzzles.length) {
    renderResults()
    return
  }
  const puzzle = day.puzzles[index]
  const size = puzzle.size
  const shapes = lightShapes(puzzle)
  const round = rounds[index]
  columns = flipSets(puzzle)
  selected = round.suggestion ?? columns.findIndex(column => column !== null)
  animator.settle()
  shell.dataset.lamp = index + 1
  byId('complete').hidden = true
  byId('play').hidden = false
  heading.textContent = `Puzzle ${index + 1} of ${day.puzzles.length}`
  byId('tier').textContent = puzzle.tier
  const known = metInPuzzle(day.puzzles, index)
  byId('empty-history').textContent = known
    ? `Same pattern as puzzle ${known}. Your first press is still free.`
    : 'Your first press is a free test. See which lights flip before they flip back.'
  byId('par').textContent = puzzle.par
  byId('goal-name').textContent = goalName(puzzle)
  const goal = miniature(asMask(puzzle.goal.bits), size, { shapes })
  goal.classList.add('goal')
  goal.removeAttribute('aria-hidden')
  goal.setAttribute('role', 'img')
  const lit = cellsIn(size).filter(cell => puzzle.goal.bits[cell] === '1')
  goal.setAttribute('aria-label', 'Goal lights on: ' + (lit.length
    ? lit.map(cell => `${position(cell, size)}, ${shapes[cell]} light`).join('; ') : 'none'))
  byId('goal').replaceChildren(goal)
  stage.style.setProperty('--size', size)
  stage.classList.toggle('wrap', puzzle.wrap)
  renderPanel(wires, puzzle)
  board.setAttribute('aria-label', `${size} by ${size} light board. Use arrow keys to move and Space to press.`)
  cells = cellsIn(size).map(cell => {
    const button = makeLight('button', shapes[cell], columns[cell] === null, ...cellCoordinates(cell, size))
    button.type = 'button'
    button.addEventListener('click', () => {
      if (columns[cell] === null) return
      selected = cell
      void perform('press', cell)
    })
    button.addEventListener('keydown', event => {
      const [r, c] = cellCoordinates(cell, size)
      const arrows = { ArrowUp: [r - 1, c], ArrowDown: [r + 1, c], ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1] }
      const to = arrows[event.key]
      if (!to) return
      event.preventDefault()
      if (to.some(i => i < 0 || i >= size)) return
      cells[selected].tabIndex = -1
      selected = to[0] * size + to[1]
      cells[selected].tabIndex = 0
      cells[selected].focus({ preventScroll: true })
    })
    return button
  })
  board.replaceChildren(...cells)
  animator.boot()
  boardMechanics = mechanics.filter(({ target }) => target ? board.querySelector(target) : puzzle.wrap)
  renderBoardRules()
  showMechanicTips()
  if (assist.checked && !round.assisted && round.bits !== puzzle.goal.bits) void perform('assist')
  refreshBoard()
}

const secondsSince = start => start ? Math.max(0, Math.round((Date.now() - start) / 1000)) : undefined

async function perform(type, cell) {
  if (pending || !day?.puzzles[index]) return
  pending = true
  const puzzle = day.puzzles[index]
  const write = () => {
    if (!replaying) rounds = readRounds()
    const before = rounds[index]
    if (before.bits === puzzle.goal.bits) {
      refreshBoard()
      return
    }
    let after = type === 'assist' ? { ...before, assisted: true } : applyMove(before, puzzle, columns, type, cell)
    if (after === before) {
      refreshBoard()
      if (type === 'hint' && before.suggestion == null) announcement.textContent = 'No hint is available for this board.'
      return
    }
    endTest()
    const free = type === 'press' && isFreeTest(before, puzzle, columns, cell)
    // Time runs from the first press or hint. Rounds begun before timing have no start.
    if ((type === 'press' || type === 'hint') && !('startedAt' in before)) {
      after = { ...after, startedAt: before.presses || before.tested.length ? null : Date.now() }
      record('start', { level: index + 1 })
    }
    rounds[index] = after
    if (!replaying) store.write('day:' + day.date, rounds)
    if (type === 'hint') selected = after.suggestion
    let current
    if (free) current = showTest(cell, puzzle, asBits(asMask(before.bits) ^ columns[cell], puzzle.size))
    else if (type === 'press') current = animator.flash(cell, columns[cell], puzzle)
    if (type === 'restart') {
      animator.settle()
      cells.forEach((button, i) => button.style.setProperty('--delay', `${cellCoordinates(i, puzzle.size)[0] * 35}ms`))
      if (soundOn()) sound.restart()
    }
    refreshBoard()
    if (type === 'restart') announcement.textContent = 'Board restored. Press count kept.'
    if (type === 'press') {
      dismissMechanicTips()
      announceFlips(columns[cell], free ? 'Free test. These lights flipped, and will flip back:' : 'Flipped:', puzzle.size)
      vibrate(12)
      if (soundOn()) {
        sound.press([...current.delays].sort((a, b) => a[1] - b[1])
          .map(([target, delay]) => ({ on: (test?.bits ?? after.bits)[target] === '1', delay })))
      }
    }
    if (type === 'hint') {
      animator.settle()
      if (soundOn()) sound.hint()
      announceFlips(columns[selected], `Hint added ${HINT_COST} presses. Try ${position(selected, puzzle.size)}. Would flip:`, puzzle.size)
      cells[selected].focus({ preventScroll: true })
    }
    if (after.bits === puzzle.goal.bits) {
      record('solve', {
        level: index + 1, rating: RATINGS.indexOf(rating(after, puzzle)), over: after.presses - puzzle.par,
        hints: after.hints, restarts: after.restarts, highlights: after.assisted, seconds: secondsSince(after.startedAt),
      })
      if (!replaying && rounds.every((round, i) => round.bits === day.puzzles[i].goal.bits)) {
        const stats = safeObject(store.read('stats', {}))
        const completed = safeObject(stats.completed)
        if (!completed[day.date]) {
          completed[day.date] = { perfect: perfectSet(rounds, day.puzzles) }
          store.write('stats', { completed })
          record('finish', {
            perfect: perfectSet(rounds, day.puzzles), seconds: secondsSince(rounds[0].startedAt),
            over: rounds.reduce((sum, round, i) => sum + round.presses - day.puzzles[i].par, 0),
          })
        }
      }
      if (current) celebrate(cell, puzzle, current.longest + 260, rating(after, puzzle))
      announcement.textContent += ' ' + result.textContent
      next.focus({ preventScroll: true })
    }
  }
  try {
    if (navigator.locks && !review && !replaying) await navigator.locks.request(`${GAME_ID}:v1:play`, write)
    else write()
  } finally { pending = false }
}

function renderResults() {
  byId('play').hidden = true
  byId('complete').hidden = false
  byId('summary').textContent = `Presses ${rounds.reduce((sum, round) => sum + round.presses, 0)} (par ${day.puzzles.reduce((sum, puzzle) => sum + puzzle.par, 0)})`
  shell.dataset.lamp = day.puzzles.length
  renderString(byId('results-string'), rounds.map(() => true))
  byId('ratings').replaceChildren(...rounds.map((round, i) => {
    const puzzle = day.puzzles[i]
    const item = node('li')
    item.dataset.lamp = i + 1
    const picture = miniature(asMask(puzzle.goal.bits), puzzle.size, { shapes: lightShapes(puzzle) })
    picture.classList.add('goal')
    item.append(picture, node('span', 'sr-only', `Puzzle ${i + 1}, ${goalName(puzzle)}: `),
      node('strong', '', rating(round, puzzle)), node('span', '', ` ${round.presses} (par ${puzzle.par})`))
    return item
  }))
  const perfect = !replaying && perfectSet(rounds, day.puzzles)
  byId('complete-heading').textContent = replaying ? 'Practice replay complete' : perfect ? 'Perfect set!' : 'Daily set complete'
  byId('complete').classList.toggle('results--perfect', perfect)
  byId('share').hidden = replaying
  byId('stats').hidden = replaying
  if (!replaying) renderStats()
  renderCountdown()
  byId('complete-heading').focus()
}

function renderStats() {
  const dates = Object.keys(safeObject(store.read('stats', {})?.completed))
  const stats = playerStats({ dates, days: calendar.days, readDay: date => store.read('day:' + date, []) })
  const streak = dayStreak(dates, today())
  const pair = (name, ...values) => {
    const row = node('div')
    row.append(node('dt', '', name), ...values)
    return row
  }
  byId('stat-numbers').replaceChildren(...[['Days played', stats.days], ['Streak', streak],
    ['Best streak', stats.best], ['Perfect sets', stats.perfectSets]].map(([name, value]) => pair(name, node('dd', '', value))))
  const most = Math.max(1, ...stats.ratings.map(({ count }) => count))
  byId('rating-counts').replaceChildren(...stats.ratings.map(({ name, count }) => {
    const value = node('dd')
    const bar = node('i')
    bar.hidden = count === 0
    bar.style.setProperty('--share', count / most)
    value.append(bar, node('span', '', count))
    return pair(name, value)
  }))
  byId('next-streak').textContent = streak ? `Come back tomorrow for a ${streak + 1}-day streak.` : ''
}

// Count down to the next set, then offer it.
let countdownTimer
function renderCountdown() {
  clearTimeout(countdownTimer)
  const waiting = !replaying && Boolean(day) && index >= day.puzzles.length
  byId('next-set').hidden = !waiting
  if (!waiting) return
  const ready = !review && day.date !== today()
  const left = nextPuzzleMidnight() - Date.now()
  byId('next-time').textContent = ready ? 'New puzzles are ready.' : `Next puzzles in ${timeLeft(left)}`
  byId('next-streak').hidden = ready
  byId('play-today').hidden = !ready
  if (!ready) countdownTimer = setTimeout(renderCountdown, left % 60000 || 60000)
}

function setReplay(active) {
  replaying = active
  byId('replay-mode').hidden = !active
  byId('exit-replay').hidden = !active
  byId('manual-copy').hidden = true
  byId('share-status').textContent = ''
}

async function exportText(text, success, share = false) {
  const status = byId('share-status')
  const manual = byId('manual-copy')
  if (share) record('share_attempt')
  if (share && navigator.share) {
    try {
      await navigator.share({ text })
      manual.hidden = true
      status.textContent = 'Result shared.'
      record('share_success', { detail: 'native' })
      return
    } catch (error) { if (error.name === 'AbortError') return }
  }
  if (await copyText(text)) {
    manual.hidden = true
    status.textContent = success
    if (share) record('share_success', { detail: 'copy' })
  } else {
    if (share) record('share_failure')
    manual.hidden = false
    manual.value = text
    manual.focus()
    manual.select()
    status.textContent = 'Select and copy the text.'
  }
}

async function load() {
  byId('loading').hidden = false
  byId('loading').textContent = 'Loading today’s puzzles…'
  try {
    const response = await fetch('./calendar.json', { cache: 'no-cache' })
    if (!response.ok) throw new Error('Calendar fetch failed')
    calendar = await response.json()
    const requested = requestedDate ?? today()
    const selectedDay = calendar.days[requested]
    if (!selectedDay) {
      byId('loading').textContent = 'Today’s puzzles haven’t been published yet.'
      byId('rollover').hidden = false
      byId('open-today').textContent = 'Check again'
      return
    }
    day = selectedDay
    setReplay(false)
    rounds = readRounds()
    index = rounds.findIndex((round, i) => round.bits !== day.puzzles[i].goal.bits)
    if (index < 0) index = day.puzzles.length
    byId('loading').hidden = true
    byId('rollover').hidden = true
    byId('open-today').textContent = 'Open today’s puzzles'
    const label = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(day.date))
    byId('day-number').textContent = `#${day.number}`
    byId('day-label').textContent = label
    renderPuzzle()
    track('visit', { source })
    source = 'direct'
    if (index === day.puzzles.length) record('reopen')
    if (!settings.introSeen && index === 0 && !review) {
      firstTour = true
      openTutorial()
    }
  } catch {
    byId('loading').textContent = 'The puzzles couldn’t load.'
    byId('rollover').hidden = false
    byId('open-today').textContent = 'Check again'
  }
}

function markIntroSeen() {
  settings = { ...settings, introSeen: true }
  store.write('settings', settings)
}

restart.addEventListener('click', () => { void perform('restart') })
byId('hint-cost').textContent = `· costs ${HINT_COST} presses`
byId('hint-cost-short').textContent = `+${HINT_COST}`
hint.setAttribute('aria-label', `Hint, costs ${HINT_COST} presses`)
hint.addEventListener('click', () => { void perform('hint') })
next.addEventListener('click', () => {
  index += 1
  renderPuzzle()
  if (index < day.puzzles.length) {
    heading.focus()
    return
  }
  if (replaying || !perfectSet(rounds, day.puzzles)) return
  if (soundOn()) sound.win(RATINGS.length + 3, 0)
  sparks(byId('results-string'), 50, 60, 40)
})
assist.checked = settings.assist === true
contrast.checked = settings.contrast === true
document.documentElement.classList.toggle('high-contrast', contrast.checked)
function setHighlights(on) {
  assist.checked = on
  settings = { ...settings, assist: on }
  store.write('settings', settings)
  if (!day?.puzzles[index]) return
  if (on) void perform('assist')
  refreshBoard()
}
assist.addEventListener('change', () => setHighlights(assist.checked))
highlights.addEventListener('click', () => {
  setHighlights(!assist.checked)
  const { bits } = rounds[index], goal = day.puzzles[index].goal.bits
  const left = [...bits].filter((value, i) => value !== goal[i]).length
  announcement.textContent = assist.checked
    ? `Highlights on. ${left} ${left === 1 ? 'light doesn’t' : 'lights don’t'} match the goal yet.` : 'Highlights off.'
})
contrast.addEventListener('change', () => {
  settings = { ...settings, contrast: contrast.checked }
  store.write('settings', settings)
  document.documentElement.classList.toggle('high-contrast', contrast.checked)
})
vibration.checked = settings.vibration !== false
byId('vibration-row').hidden = !canVibrate()
vibration.addEventListener('change', () => {
  settings = { ...settings, vibration: vibration.checked }
  store.write('settings', settings)
  vibrate(12)
})
soundButton.setAttribute('aria-pressed', String(soundOn()))
soundButton.addEventListener('click', () => {
  settings = { ...settings, sound: !soundOn() }
  store.write('settings', settings)
  soundButton.setAttribute('aria-pressed', String(soundOn()))
  if (soundOn()) sound.hint()
})
byId('dismiss-tip').addEventListener('click', dismissMechanicTips)
byId('play').addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !visibleTips.length) return
  event.preventDefault()
  dismissMechanicTips()
})
byId('reset-tips').addEventListener('click', () => {
  for (const { id } of mechanics) store.remove('seen:' + id)
  settingsDialog.close()
  if (!day?.puzzles[index]) return
  dismissMechanicTips()
  showMechanicTips()
})
byId('settings-button').addEventListener('click', () => settingsDialog.showModal())
const openHelp = renderHelp(help, { mechanics, onThisBoard: () => day?.puzzles[index] ? boardMechanics.map(({ id }) => id) : [] })
const openTutorial = setupTutorial(byId('tutorial'), {
  onPress: flips => {
    vibrate(12)
    if (soundOn()) sound.press(flips)
  },
  onWin: delay => { if (soundOn()) sound.win(6, delay) },
  // Count only the tour that opens by itself, not later practice.
  record: event => { if (firstTour) track(event) },
  onClose: () => {
    firstTour = false
    markIntroSeen()
  },
})
byId('help-button').addEventListener('click', openHelp)
byId('help-tutorial').addEventListener('click', () => {
  help.close()
  openTutorial()
})
byId('settings-tutorial').addEventListener('click', () => {
  settingsDialog.close()
  openTutorial()
})
byId('share').addEventListener('click', () => {
  const url = new URL(`/${GAME_SLUG}/?ref=share`, 'https://dailyden.games').href
  void exportText(shareResult(GAME_NAME, day, rounds, url), 'Result copied.', true)
})
byId('replay').addEventListener('click', () => {
  if (pending) return
  record('replay')
  setReplay(true)
  rounds = day.puzzles.map(freshRound)
  index = 0
  renderPuzzle()
  renderCountdown()
  heading.focus()
})
byId('exit-replay').addEventListener('click', () => {
  if (pending) return
  settingsDialog.close()
  setReplay(false)
  rounds = readRounds()
  index = day.puzzles.length
  renderResults()
})
for (const id of ['open-today', 'play-today']) {
  byId(id).addEventListener('click', () => {
    if (pending) return
    void load()
  })
}
function checkRollover() {
  renderCountdown()
  if (!review && day && day.date !== today() && byId('next-set').hidden) byId('rollover').hidden = false
}
document.addEventListener('visibilitychange', checkRollover)
setInterval(checkRollover, 30_000)
void load()
