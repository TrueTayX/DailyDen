import { readFile, writeFile } from 'node:fs/promises'
import { dayKey } from '../../../packages/game/daily.mjs'
import { TIME_ZONE } from '../public/config.mjs'
import { CALENDAR_SEED, GOAL_COOLDOWN, serializeArchive } from './calendar.mjs'
import { paintGoals } from './pictures.mjs'
import { rng, shuffle, signature } from './puzzles.mjs'

const [from] = process.argv.slice(2)
if (!/^\d{4}-\d\d-\d\d$/.test(from ?? '')) throw new Error('Enter the first date to change, such as 2027-01-06')
const content = new URL('../content/', import.meta.url)
const source = new URL('calendar.json', content)
const released = (await readFile(new URL('published-through.txt', content), 'utf8')).trim()
if (from <= released || from <= dayKey(new Date(), TIME_ZONE)) throw new Error('Published and current puzzles are immutable')
const archive = JSON.parse(await readFile(source, 'utf8'))
const painted = paintGoals(archive, from, { random: rng(CALENDAR_SEED), shuffle, cooldown: GOAL_COOLDOWN, signature })
await writeFile(source, serializeArchive(archive))
console.log(`Painted ${painted} goals from ${from}.`)
