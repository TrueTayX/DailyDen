import { cellIndex, cellsIn } from './engine.mjs?v=466acb300e'

export function lightShapes({ size, split }) {
  const squares = new Set(split?.marked.map(position => cellIndex(position, size)))
  return cellsIn(size).map(cell => squares.has(cell) ? 'square' : 'round')
}
