import { compile, WATER } from './engine.mjs?v=573ffc36ef'
import { versions } from './config.mjs?v=573ffc36ef'

const catalog = {
  Play: [
    ['first-sprout', 'First sprout', 'Finish your first daily farm.', 'farms', 1],
    ['green-thumb', 'Green thumb', 'Finish 10 daily farms.', 'farms', 10],
    ['homesteader', 'Homesteader', 'Finish 50 daily farms.', 'farms', 50],
    ['century-farm', 'Century farm', 'Finish 100 daily farms.', 'farms', 100]
  ],
  Strategy: [
    ['busy-bees', 'Busy bees', 'Place 3 flowers beside one Beehive.', 'flowers', 3, 'beehive'],
    ['fields-of-gold', 'Fields of gold', 'Connect 5 Wheat tiles along their sides.', 'wheat', 5, 'wheat'],
    ['guardian', 'Guardian of the farm', 'Protect 5 crops with one Scarecrow.', 'protectedCrops', 5, 'scarecrow'],
    ['water-works', 'Water works', 'Water 3 crops with one Well.', 'watered', 3, 'well'],
    ['barn-raiser', 'Barn raiser', 'Line up 6 crops in one Barn’s row and column combined.', 'barn', 6, 'barn'],
    ['perfect-harmony', 'Perfect harmony', 'Water, protect and pollinate the same crop.', 'bonuses', 3, 'carrot']
  ],
  Streak: [
    ['three-in-a-row', 'Three in a row', 'Finish 3 daily farms in a row.', 'streak', 3],
    ['week-on-the-farm', 'Week on the farm', 'Finish 7 daily farms in a row.', 'streak', 7],
    ['monthly-harvest', 'Monthly harvest', 'Finish 30 daily farms in a row.', 'streak', 30],
    ['year-of-cropweave', 'Year of CropWeave', 'Finish 365 daily farms in a row.', 'streak', 365]
  ],
  Stars: [
    ['rising-star', 'Rising star', 'Earn at least 2 stars on a daily farm.', 'twoStars', 1],
    ['growing-season', 'Growing season', 'Earn at least 2 stars on 5 daily farms.', 'twoStars', 5, 'sunflower'],
    ['skilled-farmer', 'Skilled farmer', 'Earn at least 2 stars on 20 daily farms.', 'twoStars', 20, 'corn'],
    ['master-grower', 'Master grower', 'Earn at least 2 stars on 50 daily farms.', 'twoStars', 50, 'pear-tree'],
    ['harvest-legend', 'Harvest legend', 'Earn at least 2 stars on 100 daily farms.', 'twoStars', 100, 'windmill'],
    ['bumper-crop', 'Bumper crop', 'Earn 3 stars on a daily farm.', 'threeStars', 1],
    ['triple-threat', 'Triple threat', 'Earn 3 stars on 3 daily farms.', 'threeStars', 3],
    ['harvest-festival', 'Harvest festival', 'Earn 3 stars on 15 daily farms.', 'threeStars', 15]
  ],
  Golden: [
    ['golden-farm', 'Golden farm', 'Match or beat a daily farm’s best-known score.', 'golden', 1],
    ['golden-touch', 'Golden touch', 'Finish 5 Golden farms.', 'golden', 5]
  ],
  Variety: [
    ['rule-collector', 'Rule collector', 'Finish farms under 5 different rule cards.', 'rules', 5],
    ['full-almanac', 'Full almanac', 'Finish a farm under every rule card.', 'rules', null],
    ['weekend-warrior', 'Weekend warrior', 'Earn 3 stars on a Saturday or Sunday farm.', 'weekends', 1],
    ['steady-hand', 'Steady hand', 'Earn at least 2 stars 7 days in a row.', 'twoStarStreak', 7]
  ]
}

function longestStreak(dates) {
  let previous = -Infinity, run = 0, best = 0
  for (const date of dates) {
    const day = Date.parse(date + 'T00:00:00Z')
    run = day - previous === 86400000 ? run + 1 : 1
    best = Math.max(best, run)
    previous = day
  }
  return best
}

const rulesInGame = Object.values(versions).flatMap(version => Object.keys(version.cards))
export const ruleCount = new Set(rulesInGame).size
const originalRuleCount = 10

export function eligibleDays(records) {
  // Earlier Beta results did not carry an eligibility flag.
  return Object.keys(records).filter(date=>{
    const result=records[date]?.result
    return result && (result.achievementEligible ?? (result.beta === false))
  }).sort()
}

export function achievementProgress(records, rules = rulesInGame, days = {}) {
  const availableRules = new Set(rules)
  const daily = eligibleDays(records).map(date=>[date,records[date]])
  const highlights = {}
  const collected = new Set()
  let almanacGoal = availableRules.size
  for (const [date,{result,board,highlights:saved}] of daily) {
    if (availableRules.has(result.ruleCard)) collected.add(result.ruleCard)
    // Preserve a complete edition when later releases introduce more cards.
    const edition=result.ruleCount ?? originalRuleCount
    if (collected.size>=edition) almanacGoal=Math.min(almanacGoal,edition)
    let stats=saved
    if (!stats && Array.isArray(board) && days[date]) {
      const plot=compile(days[date])
      if (board.length===plot.origin.length) stats=farmHighlights(plot,board)
    }
    for (const [, , , key] of catalog.Strategy) {
      highlights[key]=Math.max(highlights[key]??0,stats?.[key]??0)
    }
  }
  const twoStarResults = daily.filter(([, {result}]) => result.stars >= 2)
  const threeStarResults = daily.filter(([, {result}]) => result.stars === 3)
  const counts = {
    ...highlights,
    farms: daily.length,
    streak: longestStreak(daily.map(([date]) => date)),
    twoStars: twoStarResults.length,
    threeStars: threeStarResults.length,
    golden: daily.filter(([, {result}]) => result.golden).length,
    rules: collected.size,
    weekends: threeStarResults.filter(([date, {result}]) =>
      [0, 6].includes(result.weekday ?? new Date(date + 'T00:00:00Z').getUTCDay())).length,
    twoStarStreak: longestStreak(twoStarResults.map(([date]) => date))
  }

  return Object.entries(catalog).flatMap(([category, entries]) => entries.map(([id, name, description, metric, target, art]) => {
    const goal = target ?? almanacGoal
    const count = counts[metric] ?? 0
    return { id, art, category, metric, name, description, count: Math.min(count, goal), goal, earned: goal > 0 && count >= goal }
  }))
}

// Each record is a personal best on one finished farm, never a sum across farms.
export function farmHighlights(plot, board) {
  const best = { flowers:0, wheat:0, protectedCrops:0, watered:0, barn:0, bonuses:0 }
  const {byId:id, neighbors} = plot
  const group = i => plot.config.tiles[board[i]]?.group
  const crop = i => group(i)==='crop'
  const seen = new Set()
  for (const [i,tile] of board.entries()) {
    const {side,area,line} = neighbors[i]
    if (tile===id.beehive) best.flowers=Math.max(best.flowers,side.filter(j=>group(j)==='flower').length)
    if (tile===id.scarecrow) best.protectedCrops=Math.max(best.protectedCrops,area.filter(crop).length)
    if (tile===id.well) best.watered=Math.max(best.watered,side.filter(crop).length)
    if (tile===id.barn) best.barn=Math.max(best.barn,line.filter(crop).length)
    if (crop(i)) {
      const water=side.some(j=>board[j]===id.well||board[j]===WATER)||area.some(j=>board[j]===id.pond)
      const protectedHere=area.some(j=>board[j]===id.scarecrow)
      const pollinated=side.some(j=>board[j]===id.beehive)
      best.bonuses=Math.max(best.bonuses,Number(water)+Number(protectedHere)+Number(pollinated))
    }
    if (tile===id.wheat && !seen.has(i)) {
      const patch=new Set([i])
      for (const cell of patch) {
        seen.add(cell)
        for (const j of neighbors[cell].side) if (board[j]===id.wheat) patch.add(j)
      }
      best.wheat=Math.max(best.wheat,patch.size)
    }
  }
  return best
}

// Only suggest milestones that can advance across daily farms. Strategy records
// describe one layout, and a longest streak may already have ended.
export function nearbyAchievement(badges, streak) {
  return badges.filter(badge=>{
    if (badge.earned || badge.goal-badge.count>2 || badge.count*3<badge.goal*2) return false
    if (badge.category==='Streak') return badge.count===streak
    return ['Play','Stars','Golden'].includes(badge.category)
  }).sort((a,b)=>(a.goal-a.count)-(b.goal-b.count) || b.count/b.goal-a.count/a.goal)[0]
}
