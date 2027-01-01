import { calm, sparks } from './effects.mjs?v=466acb300e'
import { cellCoordinates, cellsIn, hasBit } from './engine.mjs?v=466acb300e'
import { wiresFor } from './wires.mjs?v=466acb300e'

export function node(tag, className, text) {
  const el = document.createElement(tag)
  if (className) el.className = className
  if (text !== undefined) el.textContent = text
  return el
}

const SVG = 'http://www.w3.org/2000/svg'
export function draw(tag, attributes, className) {
  const el = document.createElementNS(SVG, tag)
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value)
  if (className) el.setAttribute('class', className)
  return el
}

// The dormant wiring under the lights, and ports where a wrapped board's wires leave.
let clips = 0
export function renderPanel(wires, { size, wrap }) {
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
  const id = `panel-edge-${clips += 1}`
  const clip = draw('clipPath', { id })
  clip.append(draw('rect', { x: -.09, y: -.09, width: size + .18, height: size + .18 }))
  children.push(clip, draw('g', { 'clip-path': `url(#${id})` }, 'live'))
  wires.replaceChildren(...children)
}

const STEP = 65
function runCurrent(wires, wiring) {
  const live = wires.querySelector('.live')
  live.replaceChildren(...wiring.flatMap(({ distance, paths }) => paths.flatMap(d =>
    ['wire-glow', 'wire-core'].map(name => {
      const wire = draw('path', { d, pathLength: 1 }, name)
      wire.style.setProperty('--run', `${Math.round(distance * STEP + 60)}ms`)
      return wire
    }))))
}

export function miniature(mask, size, { current, shapes } = {}) {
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

export const position = (cell, size) => {
  const [r, c] = cellCoordinates(cell, size)
  return `row ${r + 1}, column ${c + 1}`
}

// The parts of one light. Boards add their own behavior.
export function makeLight(tag, shape, blocked, row, column) {
  const light = node(tag, 'light')
  light.dataset.shape = shape
  light.append(node('span', 'halo'), node('span', 'bulb'))
  light.style.setProperty('--wave', `${(row + column) * 45}ms`)
  light.classList.toggle('blocked', blocked)
  if (blocked) {
    const badge = draw('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, 'lock-badge')
    badge.append(draw('path', { d: 'M5 7V5a3 3 0 0 1 6 0v2' }), draw('rect', { x: 3.5, y: 7, width: 9, height: 6.5, rx: 1.5 }))
    light.append(badge)
  }
  return light
}

// Runs the animations for one board: { stage, wires, cells }.
export function createAnimator(parts) {
  let settleTimer, winTimer
  function settle() {
    clearTimeout(settleTimer)
    clearTimeout(winTimer)
    parts.stage.classList.remove('booting', 'winning')
    parts.wires.querySelector('.live')?.replaceChildren()
    for (const light of parts.cells ?? []) light.classList.remove('flipped', 'pressed')
  }
  function boot() {
    parts.stage.classList.add('booting')
    settleTimer = setTimeout(settle, 1100)
  }
  // Current runs from the pressed light, and each light changes as it arrives.
  function flash(cell, mask, puzzle) {
    settle()
    const wiring = wiresFor(mask, puzzle.size, cell, puzzle.wrap)
    const delays = new Map(wiring.map(({ target, distance }) => [target, calm() ? 0 : Math.round(distance * STEP)]))
    if (hasBit(mask, cell)) delays.set(cell, 0)
    void parts.stage.offsetWidth
    parts.cells[cell].classList.add('pressed')
    parts.cells.forEach((light, i) => {
      light.style.setProperty('--delay', `${delays.get(i) ?? 0}ms`)
      if (delays.has(i)) light.classList.add('flipped')
    })
    runCurrent(parts.wires, wiring)
    const longest = Math.max(0, ...delays.values())
    settleTimer = setTimeout(settle, longest + 900)
    return { delays, longest }
  }
  function celebrate(cell, size, delay, sparkCount, onStart) {
    const [row, col] = cellCoordinates(cell, size)
    parts.cells.forEach((light, i) => {
      const [r, c] = cellCoordinates(i, size)
      light.style.setProperty('--wave', `${Math.round(Math.hypot(r - row, c - col) * 75)}ms`)
    })
    clearTimeout(settleTimer)
    settleTimer = setTimeout(settle, delay + 1600)
    winTimer = setTimeout(() => {
      parts.stage.classList.add('winning')
      onStart?.()
      sparks(parts.stage, (col + .5) / size * 100, (row + .5) / size * 100, sparkCount)
    }, calm() ? 0 : delay)
  }
  return { settle, boot, flash, celebrate }
}
