// Goal pictures. Each row is a line of lights, with # for on.
const art = (size, source) => source.trim().split(/\n\s*\n/).map(block => {
  const [name, ...rows] = block.trim().split('\n').map(line => line.trim())
  if (rows.length !== size || rows.some(row => !new RegExp(`^[#.]{${size}}$`).test(row))) throw new Error('Bad picture: ' + name)
  return { name, size, bits: rows.join('').replaceAll('#', '1').replaceAll('.', '0') }
})

export const PICTURES = [...art(5, `
heart
.#.#.
#####
#####
.###.
..#..

smile
.#.#.
.#.#.
.....
#...#
.###.

house
..#..
.###.
#####
##.##
##.##

up arrow
..#..
.###.
#.#.#
..#..
..#..

right arrow
..#..
...#.
#####
...#.
..#..

mushroom
.###.
#####
#####
..#..
.###.

umbrella
.###.
#####
..#..
..#.#
..##.

sailboat
..#..
..##.
..###
#####
.###.

tree
..#..
.###.
#####
..#..
..#..

lightning bolt
..##.
.##..
#####
..##.
.##..

crown
#...#
#.#.#
#####
#####
.....

mug
####.
#####
####.
####.
.....

flower
.#.#.
#.#.#
.#.#.
..#..
.##..

anchor
..#..
.###.
..#..
#.#.#
.###.

music note
..##.
..#.#
..#..
###..
##...

cat
#...#
#####
#.#.#
#####
.###.

ghost
.###.
#.#.#
#####
#####
#.#.#

space invader
#...#
.###.
#.#.#
#####
.#.#.

fish
.##.#
#####
#####
.##.#
.....

cherry
...#.
..##.
.#..#
##.##
##.##

hourglass
#####
.###.
..#..
.###.
#####

bow tie
#...#
##.##
#####
##.##
#...#

candle
..#..
.....
.###.
.###.
#####

moon
.###.
##...
#....
##...
.###.

sun
#.#.#
.###.
#####
.###.
#.#.#

cup
#...#
#...#
.###.
..#..
.###.

glasses
.....
##.##
#####
##.##
.....

rocket
..#..
.###.
.###.
#####
#.#.#

ladder
#...#
#####
#...#
#####
#...#

snake
####.
...#.
.###.
.#...
.####

spiral
#####
....#
###.#
#...#
#####

bell
..#..
.###.
.###.
#####
..#..

lamp
.###.
#####
..#..
..#..
.###.

plane
..#..
..#..
#####
..#..
.###.

butterfly
##.##
#####
..#..
#####
##.##

check mark
....#
...##
#.##.
###..
.#...

question mark
.###.
#...#
..##.
.....
..#..

letter A
.###.
#...#
#####
#...#
#...#

letter B
####.
#...#
####.
#...#
####.

letter E
#####
#....
####.
#....
#####

letter F
#####
#....
####.
#....
#....

letter H
#...#
#...#
#####
#...#
#...#

letter K
#..#.
#.#..
##...
#.#..
#..#.

letter M
#...#
##.##
#.#.#
#...#
#...#

letter N
#...#
##..#
#.#.#
#..##
#...#

letter P
####.
#...#
####.
#....
#....

letter R
####.
#...#
####.
#..#.
#...#

letter S
.####
#....
.###.
....#
####.

letter U
#...#
#...#
#...#
#...#
.###.

letter W
#...#
#...#
#.#.#
##.##
#...#

letter Y
#...#
.#.#.
..#..
..#..
..#..

letter Z
#####
...#.
..#..
.#...
#####

number 2
####.
....#
.###.
#....
#####

number 3
####.
....#
.###.
....#
####.

number 5
#####
#....
####.
....#
####.
`), ...art(6, `
heart
##..##
######
######
.####.
..##..
......

smile
.#..#.
.#..#.
......
#....#
.#..#.
..##..

skull
.####.
######
#.##.#
######
.####.
.#..#.

house
..##..
.####.
######
.####.
.#..#.
.#..#.

tree
..##..
.####.
..##..
.####.
######
..##..

mushroom
.####.
######
######
..##..
..##..
.####.

space invader
.#..#.
..##..
.####.
##..##
######
#.##.#

cat
#....#
##..##
######
#.##.#
######
.####.

rocket
..##..
.####.
.#..#.
.####.
######
#.##.#

umbrella
..##..
.####.
######
..#...
..#..#
..####

sailboat
...#..
...##.
...###
...#..
######
.####.

crown
#....#
#.##.#
######
######
######
......

pumpkin
...#..
.####.
#.##.#
######
#....#
.####.

sword
....##
...###
#.###.
.###..
.##...
#..#..

mug
#####.
######
####.#
######
####..
......

robot
..##..
######
#.##.#
######
#....#
######
`)]

const ABSTRACT = new Set(['mirror pattern', 'fourfold pattern'])
const xor = (a, b) => [...a].map((value, i) => value === b[i] ? '0' : '1').join('')

// Swap a goal and move the start by the same lights. The lights left to flip stay
// the same, so the solution, par and difficulty do too.
export function repaint(puzzle, { name, bits }) {
  return { ...puzzle, goal: { name, bits }, start: xor(xor(puzzle.start, puzzle.goal.bits), bits) }
}

// Give every abstract goal from a date onward a picture. Returns the number of puzzles changed.
export function paintGoals(archive, from, { random, shuffle, cooldown, signature }) {
  const key = (size, bits) => `${size}:${bits}`
  const uses = new Map()
  const use = (id, day) => uses.set(id, [...(uses.get(id) ?? []), day])
  for (const day of archive.calendar) {
    for (const puzzle of day.puzzles) {
      if (puzzle.index > 1 && !(day.date >= from && ABSTRACT.has(puzzle.goal.name))) use(key(puzzle.size, puzzle.goal.bits), day.number)
    }
  }
  const signatures = new Set([...archive.calendar.flatMap(day => day.puzzles), ...archive.pool].map(signature))
  let painted = 0
  for (const day of archive.calendar) {
    if (day.date < from) continue
    day.puzzles.forEach((puzzle, i) => {
      if (puzzle.index === 1 || !ABSTRACT.has(puzzle.goal.name)) return
      const reserves = archive.pool.filter(p => p.day === day.number && p.index === puzzle.index)
      const taken = new Set([...day.puzzles.filter(p => p !== puzzle), ...archive.pool.filter(p => p.day === day.number && p.index !== puzzle.index)]
        .map(p => p.start))
      const last = picture => Math.max(-Infinity, ...(uses.get(key(picture.size, picture.bits)) ?? []).filter(n => n <= day.number))
      const picture = shuffle(PICTURES, random).filter(({ name, size, bits }) => size === puzzle.size
        && (uses.get(key(size, bits)) ?? []).every(n => Math.abs(n - day.number) > cooldown)
        && !day.puzzles.some(p => p.goal.name === name)
        && [puzzle, ...reserves].map(p => repaint(p, { bits })).every(p => !taken.has(p.start) && !signatures.has(signature(p))))
        .sort((a, b) => last(a) === last(b) ? 0 : last(a) - last(b))[0]
      if (!picture) throw new Error('No picture is free for ' + puzzle.id)
      day.puzzles[i] = repaint(puzzle, picture)
      signatures.add(signature(day.puzzles[i]))
      for (const reserve of reserves) {
        const replacement = repaint(reserve, picture)
        archive.pool[archive.pool.indexOf(reserve)] = replacement
        signatures.add(signature(replacement))
      }
      use(key(picture.size, picture.bits), day.number)
      painted += 1
    })
  }
  return painted
}
