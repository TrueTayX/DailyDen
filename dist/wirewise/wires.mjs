import { cellCoordinates, cellsIn, hasBit } from './engine.mjs?v=573ffc36ef'

const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a)

// The shortest way to a cell. On a wrapped board that can leave through an edge.
function shortest(from, to, size, wrap) {
  const delta = to - from
  if (!wrap || Math.abs(delta) <= size / 2) return delta
  return delta - Math.sign(delta) * size
}

// Describe the wires from a pressed light to every light it flips.
// Coordinates are in cells, with each light at the center of its cell.
export function wiresFor(mask, size, cell, wrap = false) {
  const [row, col] = cellCoordinates(cell, size)
  return cellsIn(size).filter(target => target !== cell && hasBit(mask, target)).map(target => {
    const [r, c] = cellCoordinates(target, size)
    const dr = shortest(row, r, size, wrap)
    const dc = shortest(col, c, size, wrap)
    const wrapped = row + dr !== r || col + dc !== c
    const steps = gcd(dr, dc)
    // A straight wire would look like it joins the lights it passes, so hop over any that don't flip.
    let hops = false
    for (let i = 1; i < steps; i += 1) {
      const passedRow = (row + dr / steps * i + size) % size
      const passedCol = (col + dc / steps * i + size) % size
      if (!hasBit(mask, passedRow * size + passedCol)) hops = true
    }
    const x = col + .5, y = row + .5
    const path = (x0, y0) => {
      if (!hops) return `M${x0} ${y0}l${dc} ${dr}`
      const length = Math.hypot(dr, dc)
      // Bow toward the middle of the board to stay on the panel.
      const side = (-dr * (size / 2 - x) + dc * (size / 2 - y)) >= 0 ? 1 : -1
      const bx = -dr / length * side * .68, by = dc / length * side * .68
      return `M${x0} ${y0}c${dc * .2 + bx} ${dr * .2 + by} ${dc * .8 + bx} ${dr * .8 + by} ${dc} ${dr}`
    }
    return {
      target, distance: Math.hypot(dr, dc),
      paths: wrapped ? [path(x, y), path(c + .5 - dc, r + .5 - dr)] : [path(x, y)],
    }
  })
}
