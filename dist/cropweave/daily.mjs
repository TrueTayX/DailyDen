import { GAME_NAME,GAME_URL } from './config.mjs?v=573ffc36ef'

export function puzzleForDay(days,date) {
  if (Object.hasOwn(days,date)) return days[date]
  const latest=Object.keys(days).filter(day=>day<=date).sort().at(-1)
  return latest ? days[latest] : null
}

export const starText = stars => '★'.repeat(stars)+'☆'.repeat(3-stars)

export const coinText = result => result.coins+(result.coins===1?' coin':' coins')
export const challenge = result => result.golden?'Can you match my harvest?':'Can you beat my score?'

export function sharePayload(puzzle,result,rule) {
  return {
    title: GAME_NAME,
    text: `🌾 ${GAME_NAME} #${puzzle.day} · ${rule}\n`+
      `${starText(result.stars)}  ${coinText(result)} · ${result.golden?'Golden farm':result.percent+'% of best'}\n`+
      challenge(result),
    url: GAME_URL+'/?ref=share'
  }
}

export function shareText(puzzle,result,rule) {
  const {text,url}=sharePayload(puzzle,result,rule)
  return text+'\n'+url
}

export function summarized(records) {
  const results=Object.entries(records).flatMap(([date,record])=>record?.result ? [{date,...record.result}] : [])
  const distribution=[0,0,0,0]
  for (const result of results) distribution[result.stars]++
  return {dates:results.map(r=>r.date),days:results.length,
    average:results.length?Math.round(results.reduce((n,r)=>n+r.percent,0)/results.length):null,
    distribution,best:results.reduce((a,b)=>!a||b.percent>a.percent?b:a,null)}
}
