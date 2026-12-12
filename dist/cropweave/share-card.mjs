import {GAME_NAME,GAME_URL} from './config.mjs'
import {challenge,coinText} from './daily.mjs'

// Only public result fields go into the picture. Never draw the player's board.
export async function drawCard(canvas,day,result,rule) {
  const ctx=canvas.getContext('2d')
  if (!ctx) return false
  const art=new Image()
  art.src=new URL('./art/countryside.webp',import.meta.url)
  try { await art.decode() } catch { /* The cream background also works on its own. */ }
  const forest='#204638', cream='#fff5db', gold='#ffda82'
  const label=(text,x,y,font,color=forest,align='left')=>{
    ctx.fillStyle=color
    ctx.font=font
    ctx.textAlign=align
    ctx.fillText(text,x,y)
  }
  ctx.fillStyle=cream
  ctx.fillRect(0,0,1200,630)
  if (art.naturalWidth) {
    ctx.drawImage(art,0,-36,1200,400)
    const wash=ctx.createLinearGradient(0,0,780,0)
    wash.addColorStop(0,cream)
    wash.addColorStop(.55,'#fff5dbde')
    wash.addColorStop(1,'#fff5db00')
    ctx.fillStyle=wash
    ctx.fillRect(0,0,780,350)
  }
  label('DAILY DEN   /   #'+day,52,90,'bold 36px system-ui')
  label(GAME_NAME,46,209,'bold 108px Georgia,serif')
  label(rule,52,280,'600 46px system-ui')
  ctx.fillStyle=forest
  ctx.fillRect(0,350,1200,178)
  label(coinText(result),48,472,'bold 94px system-ui',cream)
  for (let i=0;i<3;i++) {
    ctx.beginPath()
    for (let j=0;j<10;j++) {
      const r=j%2?17:35, angle=j*Math.PI/5
      ctx.lineTo(838+i*108+r*Math.sin(angle),412-r*Math.cos(angle))
    }
    ctx.closePath()
    ctx.lineWidth=5
    ctx.lineJoin='round'
    ctx.strokeStyle=gold
    ctx.stroke()
    ctx.fillStyle=gold
    if (i<result.stars) ctx.fill()
  }
  label(result.golden?'Golden farm':result.percent+'% of best',946,501,'bold 42px system-ui',gold,'center')
  label(challenge(result),48,594,'bold 42px Georgia,serif')
  label(GAME_URL.replace('https://',''),1152,592,'600 34px system-ui',forest,'right')
  return true
}
