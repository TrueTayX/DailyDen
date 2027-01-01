import { HINT_COST, RATINGS, RATING_THRESHOLDS } from './config.mjs?v=466acb300e'
import { calm } from './effects.mjs?v=466acb300e'
import { node } from './panel.mjs?v=466acb300e'
import { createPracticeBoard } from './practice.mjs?v=466acb300e'
import { STAMPS } from './stamps.mjs?v=466acb300e'

const stamp = name => STAMPS.find(entry => entry.name === name)
const example = (name, extra = {}) => ({
  size: 3, wrap: false, blocked: [], split: null, stamps: { A: stamp(name), B: null }, start: '000000000', ...extra,
})
// Each demonstration is a board and the lights it presses, in order.
export const DEMOS = {
  test: { puzzle: example('right-and-below'), presses: [4], test: true },
  press: { puzzle: example('right-and-below'), presses: [4, 0] },
  undo: { puzzle: example('right-and-below'), presses: [4, 4] },
  locked: { puzzle: example('domino-right', { blocked: [[1, 1]] }), presses: [4, 3] },
  split: { puzzle: example('horizontal-trio', {
    split: { marked: [[2, 0], [2, 1], [2, 2]] }, stamps: { A: stamp('horizontal-trio'), B: stamp('vertical-trio') },
  }), presses: [1, 8] },
  wrap: { puzzle: example('domino-right', { wrap: true }), presses: [5, 3] },
}
const BASICS = [
  { demo: 'test', name: 'Your first press is free', text: 'It’s a test. The lights flip, then flip back, and it doesn’t count.' },
  { demo: 'press', name: 'Use the pattern', text: 'Every light flips the same hidden pattern from where it is.' },
  { demo: 'undo', name: 'Press twice to undo', text: 'The same press again puts those lights back. Presses work in any order.' },
]
const BEAT = 1500

export function ratingRows() {
  const limits = RATING_THRESHOLDS['warm-up']
  return RATINGS.map((name, i) => {
    if (i === 0) return [name, 'Solved at par']
    const from = limits[i - 1] + 1
    return [name, i < limits.length ? `${from} to ${limits[i]} over par` : `${from} or more over par`]
  })
}

export function renderHelp(dialog, { mechanics, onThisBoard }) {
  const demos = []
  const find = id => dialog.querySelector('#help-' + id)

  function item({ demo, name, text, rule }) {
    const { puzzle, presses, test } = DEMOS[demo]
    const row = node('li')
    const replay = node('button', 'demo')
    replay.type = 'button'
    replay.setAttribute('aria-label', `Replay the example: ${name}`)
    const board = createPracticeBoard(replay, puzzle)
    let timers = []
    const stop = () => {
      timers.forEach(clearTimeout)
      timers = []
      board.set(puzzle.start)
    }
    const press = cell => { if (!(test ? board.test(cell) : board.press(cell))) board.refuse(cell) }
    const play = () => {
      stop()
      timers = presses.map((cell, i) => setTimeout(() => press(cell), 500 + i * BEAT))
    }
    replay.addEventListener('click', play)
    const copy = node('div')
    const title = node('strong', '', name)
    const badge = node('span', 'here', 'On this board')
    badge.hidden = true
    copy.append(title, badge, node('p', '', text))
    row.append(replay, copy)
    demos.push({ row, play, stop, badge, rule })
    return row
  }

  find('basics').replaceChildren(...BASICS.map(item))
  find('mechanics').replaceChildren(...mechanics.map(({ id, name, text }) => item({ demo: id, name, text, rule: id })))
  find('hint').textContent = `Points to a good next press. It adds ${HINT_COST} presses to your count.`
  find('ratings').replaceChildren(...ratingRows().map(([name, meaning]) => {
    const row = node('div')
    row.append(node('dt', '', name), node('dd', '', meaning))
    return row
  }))

  // Play each example once as it scrolls into view. Tapping one replays it.
  const seen = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || calm()) continue
      demos.find(({ row }) => row === target).play()
      seen.unobserve(target)
    }
  }, { root: dialog, threshold: .7 })
  dialog.addEventListener('close', () => {
    seen.disconnect()
    demos.forEach(({ stop }) => stop())
  })
  return () => {
    const here = onThisBoard()
    demos.forEach(({ badge, rule }) => { badge.hidden = !here.includes(rule) })
    dialog.showModal()
    dialog.scrollTop = 0
    demos.forEach(({ row }) => seen.observe(row))
  }
}
