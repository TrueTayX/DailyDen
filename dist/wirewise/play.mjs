import { getPuzzleDate, dayStreak, gameStorage, copyText } from '../assets/game-daily.mjs'
import { GAME_ID, GAME_NAME, GAME_SLUG, HINT_COST, RATINGS } from './config.mjs'
import { asMask, cellCoordinates, cellsIn, countBits, flipSets, hasBit } from './engine.mjs'
import { applyMove, freshRound, rating, restoreRound, shareResult } from './game.mjs'
import { lightShapes } from './lights.mjs'
import { wiresFor } from './wires.mjs'
import { calm, canVibrate, createSound, sparks } from './effects.mjs'

const byId = id => document.getElementById(id)
const board = byId('board')
const heading = byId('puzzle')
const announcement = byId('announcement')
const restart = byId('restart')
const hint = byId('hint')
const next = byId('next')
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
    text: 'Square lights follow a different hidden pattern from round lights.',
    help: 'Square lights follow a different pattern from round lights.' },
  { id: 'wrap', name: 'Wraps', target: null, text: 'Edges wrap around. A wire that leaves through one side comes back on the opposite side.' },
]
const review = document.documentElement.dataset.review === 'true'
const requestedDate = review ? new URLSearchParams(location.search).get('date') : null
let storage
try { if (!review) storage = window.localStorage } catch { /* play in this tab */ }
const store = gameStorage(GAME_ID, storage)
const today = () => getPuzzleDate()
const safeObject = value => value && !Array.isArray(value) && typeof value === 'object' ? value : {}
let settings = safeObject(store.read('settings', {}))
let day, rounds, index, columns, cells, flashTimer, winTimer, selected = 0, pending = false
let abandoned = false
let replaying = false
let boardMechanics = []
let visibleTips = []

function node(tag, className, text) {
  const el = document.createElement(tag)
  if (className) el.className = className
  if (text !== undefined) el.textContent = text
  return el
}

const SVG = 'http://www.w3.org/2000/svg'
function draw(tag, attributes, className) {
  const el = document.createElementNS(SVG, tag)
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value)
  if (className) el.setAttribute('class', className)
  return el
}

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

// The dormant wiring under the lights, and ports where a wrapped board's wires leave.
function renderPanel({ size, wrap }) {
  const frame = .06
  wires.setAttribute('viewBox', `0 0 ${size} ${size}`)
  const grid = []
  for (let i = 0; i < size; i += 1) {
    const from = wrap ? 0 : .5, to = wrap ? size : size - .5
    grid.push(`M${from} ${i + .5}H${to}M${i + .5} ${from}V${to}`)
  }
  const children = [draw('path', { d: grid.join('') }, 'etched'),
    draw('rect', { x: -frame, y: -frame, width: size + frame * 2, height: size + frame * 2, rx: .2, pathLength: 1 }, 'perimeter')]
  if (wrap) {
    const ports = []
    for (let i = 0; i < size; i += 1) {
      const at = i + .5
      ports.push(`M${at - .09} .01L${at} -.09L${at + .09} .01z`, `M${at - .09} ${size - .01}L${at} ${size + .09}L${at + .09} ${size - .01}z`,
        `M.01 ${at - .09}L-.09 ${at}L.01 ${at + .09}z`, `M${size - .01} ${at - .09}L${size + .09} ${at}L${size - .01} ${at + .09}z`)
    }
    children.push(draw('path', { d: ports.join('') }, 'ports'))
  }
  const id = 'panel-edge'
  const clip = draw('clipPath', { id })
  clip.append(draw('rect', { x: -.09, y: -.09, width: size + .18, height: size + .18 }))
  children.push(clip, draw('g', { 'clip-path': `url(#${id})` }, 'live'))
  wires.replaceChildren(...children)
}

const STEP = 65
function runCurrent(cell, wiring) {
  const live = wires.querySelector('.live')
  live.replaceChildren(...wiring.flatMap(({ distance, paths }) => paths.flatMap(d =>
    ['wire-glow', 'wire-core'].map(name => {
      const wire = draw('path', { d, pathLength: 1 }, name)
      wire.style.setProperty('--run', `${Math.round(distance * STEP + 60)}ms`)
      return wire
    }))))
}

function readRounds() {
  const saved = store.read('day:' + day.date, [])
  return day.puzzles.map((puzzle, i) => restoreRound(puzzle, saved?.[i]))
}

function record(event, detail = {}) {
  if (review || replaying) return
  const previous = store.read('events', [])
  store.write('events', [...(Array.isArray(previous) ? previous.slice(-249) : []), { event, day: day.date, ...detail }])
}

function fields(round, puzzle) {
  return { index: puzzle.index, presses: round.presses, par: puzzle.par, restarts: round.restarts,
    hintUsed: round.hints > 0, assistUsed: round.assisted }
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
    group.append(presses.length ? list : node('p', 'untried', 'Not tried yet'))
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
    record('tip_shown', { mechanic: id, index: puzzle.index })
  }
}

function dismissMechanicTips(reason) {
  if (!visibleTips.length) return
  const restoreFocus = mechanicTip.contains(document.activeElement)
  for (const { id } of visibleTips) {
    record('tip_dismissed', { mechanic: id, index: day.puzzles[index].index, reason })
  }
  visibleTips = []
  renderMechanicTips()
  tipAnnouncement.textContent = ''
  if (restoreFocus) cells[selected]?.focus({ preventScroll: true })
}

function miniature(mask, size, { current, shapes } = {}) {
  const diagram = node('div', 'mini')
  diagram.style.setProperty('--size', size)
  diagram.setAttribute('aria-hidden', 'true')
  for (const cell of cellsIn(size)) {
    const tile = node('span', hasBit(mask, cell) ? 'flip' : '')
    tile.classList.toggle('pressed', cell === current)
    if (shapes) tile.dataset.shape = shapes[cell]
    diagram.append(tile)
  }
  return diagram
}

const goalName = ({ goal }) => ['fourfold pattern', 'mirror pattern'].includes(goal.name)
  ? 'symmetry' : goal.name

const position = (cell, size) => {
  const [r, c] = cellCoordinates(cell, size)
  return `row ${r + 1}, column ${c + 1}`
}

function announceFlips(mask, message, size) {
  const changes = cellsIn(size).filter(cell => hasBit(mask, cell)).map(cell => position(cell, size))
  announcement.textContent = changes.length ? `${message} ${changes.join('; ')}.` : `${message} No lights.`
}

function settle() {
  clearTimeout(flashTimer)
  clearTimeout(winTimer)
  stage.classList.remove('booting', 'winning')
  wires.querySelector('.live')?.replaceChildren()
  for (const button of cells ?? []) button.classList.remove('flipped', 'pressed')
}

// Current runs from the pressed light, and each light changes as it arrives.
function flash(cell, puzzle) {
  settle()
  const mask = columns[cell]
  const wiring = wiresFor(mask, puzzle.size, cell, puzzle.wrap)
  const delays = new Map(wiring.map(({ target, distance }) => [target, calm() ? 0 : Math.round(distance * STEP)]))
  if (hasBit(mask, cell)) delays.set(cell, 0)
  void board.offsetWidth
  cells[cell].classList.add('pressed')
  cells.forEach((button, i) => {
    button.style.setProperty('--delay', `${delays.get(i) ?? 0}ms`)
    if (delays.has(i)) button.classList.add('flipped')
  })
  runCurrent(cell, wiring)
  const longest = Math.max(0, ...delays.values())
  flashTimer = setTimeout(settle, longest + 900)
  return { delays, longest }
}

function celebrate(cell, puzzle, delay, currentRating) {
  const [row, col] = cellCoordinates(cell, puzzle.size)
  cells.forEach((button, i) => {
    const [r, c] = cellCoordinates(i, puzzle.size)
    button.style.setProperty('--wave', `${Math.round(Math.hypot(r - row, c - col) * 75)}ms`)
  })
  const level = RATINGS.length - RATINGS.indexOf(currentRating)
  if (soundOn()) sound.win(level + 3, delay)
  clearTimeout(flashTimer)
  flashTimer = setTimeout(settle, delay + 1600)
  winTimer = setTimeout(() => {
    stage.classList.add('winning')
    vibrate([18, 40, 18, 40, 40])
    sparks(stage, (col + .5) / puzzle.size * 100, (row + .5) / puzzle.size * 100, level * 8)
  }, calm() ? 0 : delay)
}

const soundOn = () => settings.sound === true
const vibrate = pattern => { if (vibration.checked && canVibrate()) navigator.vibrate(pattern) }

function refreshBoard() {
  const puzzle = day.puzzles[index]
  const round = rounds[index]
  const solved = round.bits === puzzle.goal.bits
  const currentRating = solved ? rating(round, puzzle) : ''
  const suggestion = solved ? null : round.suggestion
  const preview = suggestion == null ? 0n : columns[suggestion] ?? 0n
  stage.classList.toggle('won', solved)
  cells.forEach((button, cell) => {
    const on = round.bits[cell] === '1'
    const blocked = columns[cell] === null
    button.classList.toggle('on', on)
    button.classList.toggle('suggested', cell === suggestion)
    button.classList.toggle('preview', hasBit(preview, cell))
    button.classList.toggle('differs', assist.checked && round.bits[cell] !== puzzle.goal.bits[cell])
    button.tabIndex = cell === selected && !solved ? 0 : -1
    button.disabled = solved
    button.setAttribute('aria-disabled', String(blocked || solved))
    button.setAttribute('aria-label', [
      position(cell, puzzle.size), `${button.dataset.shape} light`, on ? 'on' : 'off', blocked ? 'locked' : '',
      cell === suggestion ? 'suggested move' : '',
      assist.checked && round.bits[cell] !== puzzle.goal.bits[cell] ? 'differs from goal' : '',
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
  hint.hidden = solved
  hint.disabled = suggestion != null
  restart.hidden = solved
  next.hidden = !solved
  next.textContent = index === day.puzzles.length - 1 ? 'See results' : 'Next puzzle'
  renderHistory()
}

function renderPuzzle() {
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
  abandoned = false
  settle()
  shell.dataset.lamp = index + 1
  byId('complete').hidden = true
  byId('play').hidden = false
  heading.textContent = `Puzzle ${index + 1} of ${day.puzzles.length}`
  byId('tier').textContent = puzzle.tier
  byId('empty-history').textContent = index === 0
    ? 'Each press flips a hidden pattern of lights. Watch what changes.' : 'Flipped lights will appear here.'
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
  renderPanel(puzzle)
  board.setAttribute('aria-label', `${size} by ${size} light board. Use arrow keys to move and Space to press.`)
  cells = cellsIn(size).map(cell => {
    const button = node('button', 'light')
    button.type = 'button'
    button.dataset.shape = shapes[cell]
    button.append(node('span', 'halo'), node('span', 'bulb'))
    const [row, column] = cellCoordinates(cell, size)
    button.style.setProperty('--wave', `${(row + column) * 45}ms`)
    const blocked = columns[cell] === null
    button.classList.toggle('blocked', blocked)
    if (blocked) {
      const badge = draw('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, 'lock-badge')
      badge.append(draw('path', { d: 'M5 7V5a3 3 0 0 1 6 0v2' }), draw('rect', { x: 3.5, y: 7, width: 9, height: 6.5, rx: 1.5 }))
      button.append(badge)
    }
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
  stage.classList.add('booting')
  flashTimer = setTimeout(settle, 1100)
  boardMechanics = mechanics.filter(({ target }) => target ? board.querySelector(target) : puzzle.wrap)
  renderBoardRules()
  showMechanicTips()
  if (assist.checked && !round.assisted && round.bits !== puzzle.goal.bits) void perform('assist')
  refreshBoard()
}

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
    const after = type === 'assist' ? { ...before, assisted: true } : applyMove(before, puzzle, columns, type, cell)
    if (after === before) {
      refreshBoard()
      if (type === 'hint' && before.suggestion == null) announcement.textContent = 'No hint is available for this board.'
      return
    }
    rounds[index] = after
    if (!replaying) store.write('day:' + day.date, rounds)
    if (type === 'hint') selected = after.suggestion
    let current
    if (type === 'press') current = flash(cell, puzzle)
    if (type === 'restart') {
      settle()
      cells.forEach((button, i) => button.style.setProperty('--delay', `${cellCoordinates(i, puzzle.size)[0] * 35}ms`))
      if (soundOn()) sound.restart()
    }
    refreshBoard()
    if (type === 'restart') announcement.textContent = 'Board restored. Press count kept.'
    if (type === 'press') {
      dismissMechanicTips('press')
      announceFlips(columns[cell], 'Flipped:', puzzle.size)
      vibrate(12)
      if (soundOn()) {
        sound.press([...current.delays].sort((a, b) => a[1] - b[1])
          .map(([target, delay]) => ({ on: after.bits[target] === '1', delay })))
      }
    }
    if (type === 'hint') {
      settle()
      if (soundOn()) sound.hint()
      announceFlips(columns[selected], `Hint added ${HINT_COST} presses. Try ${position(selected, puzzle.size)}. Would flip:`, puzzle.size)
      cells[selected].focus({ preventScroll: true })
    }
    if (after.bits === puzzle.goal.bits) {
      record('puzzle_completed', { ...fields(after, puzzle), rating: rating(after, puzzle) })
      if (!replaying && rounds.every((round, i) => round.bits === day.puzzles[i].goal.bits)) {
        const stats = safeObject(store.read('stats', {}))
        const completed = safeObject(stats.completed)
        if (!completed[day.date]) {
          completed[day.date] = { perfect: rounds.every((round, i) => RATINGS.indexOf(rating(round, day.puzzles[i])) <= 1) }
          store.write('stats', { completed })
          record('day_completed')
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
      node('strong', '', rating(round, puzzle)), node('span', '', ` ${round.presses} presses, par ${puzzle.par}`))
    return item
  }))
  const completed = safeObject(store.read('stats', {})?.completed)
  const streak = dayStreak(Object.keys(completed), today())
  byId('complete-heading').textContent = replaying ? 'Practice replay complete' : 'Daily set complete'
  byId('streak').textContent = `${streak}-day streak`
  byId('streak').hidden = replaying
  byId('perfect').hidden = replaying || !completed[day.date]?.perfect
  byId('share').hidden = replaying
  byId('export').hidden = replaying
  byId('complete-heading').focus()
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
  if (share && navigator.share) {
    try {
      await navigator.share({ text })
      manual.hidden = true
      status.textContent = 'Result shared.'
      return
    } catch (error) { if (error.name === 'AbortError') return }
  }
  if (await copyText(text)) {
    manual.hidden = true
    status.textContent = success
  } else {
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
    const calendar = await response.json()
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
    if (!settings.introSeen && index === 0 && !review) help.showModal()
  } catch {
    byId('loading').textContent = 'The puzzles couldn’t load.'
    byId('rollover').hidden = false
    byId('open-today').textContent = 'Check again'
  }
}

function noteAbandonment() {
  if (replaying || !day || index >= day.puzzles.length || abandoned) return
  const round = rounds[index]
  const puzzle = day.puzzles[index]
  if (round.bits === puzzle.goal.bits || !(round.presses || round.restarts)) return
  abandoned = true
  record('puzzle_abandoned', fields(round, puzzle))
}

restart.addEventListener('click', () => { void perform('restart') })
byId('hint-cost').textContent = `· costs ${HINT_COST} presses`
hint.addEventListener('click', () => { void perform('hint') })
next.addEventListener('click', () => {
  index += 1
  renderPuzzle()
  if (index < day.puzzles.length) heading.focus()
})
assist.checked = settings.assist === true
contrast.checked = settings.contrast === true
document.documentElement.classList.toggle('high-contrast', contrast.checked)
assist.addEventListener('change', () => {
  settings = { ...settings, assist: assist.checked }
  store.write('settings', settings)
  if (!day?.puzzles[index]) return
  if (assist.checked) void perform('assist')
  else refreshBoard()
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
byId('dismiss-tip').addEventListener('click', () => dismissMechanicTips('got_it'))
byId('play').addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !visibleTips.length) return
  event.preventDefault()
  dismissMechanicTips('escape')
})
byId('reset-tips').addEventListener('click', () => {
  for (const { id } of mechanics) store.remove('seen:' + id)
  settingsDialog.close()
  if (!day?.puzzles[index]) return
  dismissMechanicTips('reset')
  showMechanicTips()
})
byId('settings-button').addEventListener('click', () => settingsDialog.showModal())
byId('help-mechanics').replaceChildren(...mechanics.map(mechanic => node('li', '', mechanic.help ?? mechanic.text)))
byId('help-button').addEventListener('click', () => help.showModal())
help.addEventListener('close', () => {
  settings = { ...settings, introSeen: true }
  store.write('settings', settings)
})
byId('share').addEventListener('click', () => {
  record('share_clicked')
  const url = new URL(`/${GAME_SLUG}/`, 'https://dailyden.games').href
  void exportText(shareResult(GAME_NAME, day, rounds, url), 'Result copied.', true)
})
byId('replay').addEventListener('click', () => {
  if (pending) return
  setReplay(true)
  rounds = day.puzzles.map(freshRound)
  index = 0
  renderPuzzle()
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
byId('export').addEventListener('click', () => {
  void exportText(JSON.stringify(store.read('events', []), null, 2), 'Events copied.')
})
byId('open-today').addEventListener('click', () => {
  if (pending) return
  noteAbandonment()
  void load()
})
window.addEventListener('pagehide', noteAbandonment)
function checkRollover() {
  if (!review && day && day.date !== today()) byId('rollover').hidden = false
}
document.addEventListener('visibilitychange', checkRollover)
setInterval(checkRollover, 30_000)
void load()
