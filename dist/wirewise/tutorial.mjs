import { asBits, asMask, cellsIn, flipSets, hasBit } from './engine.mjs?v=573ffc36ef'
import { miniature } from './panel.mjs?v=573ffc36ef'
import { createPracticeBoard } from './practice.mjs?v=573ffc36ef'
import { solve } from './solver.mjs?v=573ffc36ef'
import { STAMPS } from './stamps.mjs?v=573ffc36ef'

const picture = '#.##.#.#.'
export const LESSON = {
  size: 3, wrap: false, blocked: [], split: null,
  stamps: { A: STAMPS.find(({ name }) => name === 'right-and-below'), B: null },
  start: '000000000',
  goal: picture.replaceAll('#', '1').replaceAll('.', '0'),
  par: 3,
}
// The first steps each ask for one press. The last is a small puzzle.
export const STEPS = [
  { press: 4, test: true, title: 'Every light is a switch.', text: 'Your first press is a free test. Try the middle light.' },
  { press: 0, title: 'One press, three lights.',
    text: 'It flips itself and the lights to its right and below. Tests flip back. Now press the top-left light for real.' },
  { press: 0, title: 'Same pattern, new spot.', text: 'Every light on this board follows it. Press the same light again.' },
  { title: 'That undid it. Now light up a heart.',
    text: `Match the goal. Dashed rings mark lights that don’t match yet. You can do it in ${LESSON.par} presses.` },
]
const HELP_AFTER = 5

export const nextPress = (columns, bits) => {
  const answer = solve(columns, asMask(bits) ^ asMask(LESSON.goal))
  return answer?.presses ? columns.findIndex((_, cell) => hasBit(answer.presses, cell)) : null
}
export const practiceStart = columns => asBits(
  STEPS.reduce((state, { press, test }) => press === undefined || test ? state : state ^ columns[press], 0n), LESSON.size)

export function setupTutorial(dialog, { onPress, onWin, record, onClose }) {
  const find = id => dialog.querySelector('#tutorial-' + id)
  const columns = flipSets(LESSON)
  let step, presses, board, finished

  function show() {
    const { title, text, press } = STEPS[step]
    const puzzle = press === undefined
    find('step').textContent = `${step + 1} of ${STEPS.length}`
    find('title').textContent = title
    find('text').textContent = text
    find('goal').hidden = !puzzle
    find('reset').hidden = !puzzle || presses === 0
    board.mark(puzzle ? { target: LESSON.goal } : { ring: press })
  }

  function finish(cell, longest) {
    finished = true
    board.mark({})
    board.win(cell, longest + 260)
    onWin(longest + 260)
    record('tour_complete')
    find('step').textContent = ''
    find('title').textContent = presses === LESSON.par ? 'Perfect! You found the shortest way.' : 'You did it!'
    find('text').textContent = 'Each daily puzzle hides a new pattern. Test it for free, then match the goal in as few presses as you can.'
    find('reset').hidden = true
    find('skip').hidden = true
    find('done').hidden = false
    find('done').focus()
  }

  function press(cell) {
    if (finished) return
    const wanted = STEPS[step].press
    if (wanted !== undefined && cell !== wanted) {
      board.refuse(wanted)
      return
    }
    const { flips, longest } = STEPS[step].test ? board.test(cell) : board.press(cell)
    onPress(flips)
    if (wanted !== undefined) {
      step += 1
      show()
      return
    }
    presses += 1
    find('reset').hidden = false
    if (board.bits === LESSON.goal) {
      finish(cell, longest)
      return
    }
    if (presses >= HELP_AFTER) {
      find('title').textContent = 'Here’s a hand.'
      find('text').textContent = 'Press the light with the solid ring. Pressing a light twice always undoes it.'
      board.mark({ target: LESSON.goal, ring: nextPress(columns, board.bits) })
    }
  }

  find('reset').addEventListener('click', () => {
    presses = 0
    board.set(practiceStart(columns))
    show()
    board.focus()
  })
  find('done').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => {
    board.stop()
    onClose()
  })

  return () => {
    step = 0
    presses = 0
    finished = false
    board = createPracticeBoard(find('board'), LESSON, { onPress: press, label: '3 by 3 practice board' })
    const goal = miniature(asMask(LESSON.goal), LESSON.size, { shapes: cellsIn(LESSON.size).map(() => 'round') })
    goal.classList.add('goal')
    goal.removeAttribute('aria-hidden')
    goal.setAttribute('role', 'img')
    goal.setAttribute('aria-label', 'Goal: a heart')
    find('goal').replaceChildren(goal)
    find('skip').hidden = false
    find('done').hidden = true
    show()
    dialog.showModal()
    board.focus(STEPS[0].press)
    record('tour_start')
  }
}
