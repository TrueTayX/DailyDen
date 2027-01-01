import { asBits, asMask, cellCoordinates, cellsIn, flipSets } from './engine.mjs?v=466acb300e'
import { lightShapes } from './lights.mjs?v=466acb300e'
import { createAnimator, draw, makeLight, node, position, renderPanel } from './panel.mjs?v=466acb300e'

// A small working board, separate from the daily puzzles and their scores.
export function createPracticeBoard(host, puzzle, { onPress, label } = {}) {
  const { size } = puzzle
  const columns = flipSets(puzzle)
  const shapes = lightShapes(puzzle)
  const stage = node('div', 'stage practice')
  const wires = draw('svg', { 'aria-hidden': 'true' }, 'wires')
  const board = node('div', 'board')
  let bits = puzzle.start
  let goal = null, ringed = null, focused = 0, test = null
  stage.style.setProperty('--size', size)
  stage.classList.toggle('wrap', puzzle.wrap)
  const cells = cellsIn(size).map(cell => {
    const light = makeLight(onPress ? 'button' : 'span', shapes[cell], columns[cell] === null, ...cellCoordinates(cell, size))
    if (!onPress) return light
    light.type = 'button'
    light.addEventListener('click', () => {
      focus(cell, false)
      onPress(cell)
    })
    light.addEventListener('keydown', event => {
      const [r, c] = cellCoordinates(cell, size)
      const to = { ArrowUp: [r - 1, c], ArrowDown: [r + 1, c], ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1] }[event.key]
      if (!to) return
      event.preventDefault()
      if (to.every(i => i >= 0 && i < size)) focus(to[0] * size + to[1])
    })
    return light
  })
  const animator = createAnimator({ stage, wires, cells })
  function focus(cell, move = true) {
    focused = cell
    cells.forEach((light, i) => { light.tabIndex = i === cell ? 0 : -1 })
    if (move) cells[cell].focus({ preventScroll: true })
  }
  function flip(cell) {
    const run = animator.flash(cell, columns[cell], puzzle)
    bits = asBits(asMask(bits) ^ columns[cell], size)
    refresh()
    return { ...run, flips: [...run.delays].map(([target, delay]) => ({ on: bits[target] === '1', delay })) }
  }
  // Put back a free test that is still on show.
  function endTest() {
    if (!test) return
    clearTimeout(test.timer)
    bits = test.bits
    test = null
  }
  function refresh() {
    cells.forEach((light, cell) => {
      const on = bits[cell] === '1'
      const differs = goal !== null && goal[cell] !== bits[cell]
      light.classList.toggle('on', on)
      light.classList.toggle('differs', differs)
      light.classList.toggle('suggested', cell === ringed)
      if (onPress) {
        light.setAttribute('aria-label', [position(cell, size), on ? 'on' : 'off',
          cell === ringed ? 'press this light' : '', differs ? 'doesn’t match the goal yet' : ''].filter(Boolean).join(', '))
      }
    })
  }
  if (onPress) {
    board.setAttribute('role', 'group')
    board.setAttribute('aria-label', label)
    focus(0, false)
  }
  renderPanel(wires, puzzle)
  board.append(...cells)
  stage.append(wires, board)
  host.replaceChildren(stage)
  refresh()
  return {
    get bits() { return bits },
    set(next) {
      endTest()
      animator.settle()
      stage.classList.remove('won')
      bits = next
      refresh()
    },
    // Mark one light to press, and the lights that differ from a goal.
    mark({ ring = null, target = null }) {
      ringed = ring
      goal = target
      refresh()
    },
    focus: (cell = focused) => focus(cell),
    press(cell) {
      if (columns[cell] === null) return null
      endTest()
      return flip(cell)
    },
    // Flip a light's pattern, then flip it back.
    test(cell) {
      endTest()
      const before = bits
      const run = flip(cell)
      test = { bits: before, timer: setTimeout(() => {
        test = null
        flip(cell)
      }, run.longest + 1200) }
      return run
    },
    refuse(cell) {
      cells[cell].classList.remove('refused')
      void stage.offsetWidth
      cells[cell].classList.add('refused')
    },
    win(cell, delay) {
      stage.classList.add('won')
      animator.celebrate(cell, size, delay, 24)
    },
    stop() {
      endTest()
      animator.settle()
    },
  }
}
