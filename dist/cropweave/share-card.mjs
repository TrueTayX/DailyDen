import {GAME_NAME,GAME_URL} from './config.mjs?v=466acb300e'
import {challenge,coinText} from './daily.mjs?v=466acb300e'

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
  if (result.golden) {
    drawGoldTrim(ctx)
  } else {
    for (let i=0;i<3;i++) {
      starPath(ctx,838+i*108,412,35,17)
      ctx.lineWidth=5
      ctx.lineJoin='round'
      ctx.strokeStyle=gold
      ctx.stroke()
      ctx.fillStyle=gold
      if (i<result.stars) ctx.fill()
    }
    label(result.percent+'% of best',946,501,'bold 42px system-ui',gold,'center')
  }
  label(challenge(result),48,594,'bold 42px Georgia,serif')
  label(GAME_URL.replace('https://',''),1152,592,'600 34px system-ui',forest,'right')
  return true
}

function starPath(ctx,x,y,outer,inner) {
  ctx.beginPath()
  for (let j=0;j<10;j++) {
    const r=j%2?inner:outer, angle=j*Math.PI/5
    ctx.lineTo(x+r*Math.sin(angle),y-r*Math.cos(angle))
  }
  ctx.closePath()
}

function drawGoldTrim(ctx) {
  ctx.save()
  const gold=ctx.createLinearGradient(0,0,1200,260)
  const stops=['#ad7016','#ffdf79','#fff3bc','#dc9e30','#ffe896','#ba7917']
  stops.forEach((color,i)=>gold.addColorStop(i/5,color))
  ctx.lineWidth=15
  ctx.strokeStyle=gold
  ctx.strokeRect(7,7,1186,616)
  ctx.lineWidth=4
  ctx.strokeStyle='#b98222'
  ctx.strokeRect(22,22,1156,586)
  ctx.fillStyle=gold
  ctx.fillRect(0,345,1200,9)
  ctx.fillRect(0,524,1200,8)
  ctx.textAlign='center'
  ctx.font='bold 46px Georgia,serif'
  ctx.fillText('Golden Farm',937,499)
  for (let i=0;i<3;i++) {
    starPath(ctx,835+i*102,413,37,18)
    ctx.fill()
  }
  // Mirrored wheat sprigs around the stars.
  for (const side of [-1,1]) {
    ctx.save()
    ctx.translate(937+side*182,436)
    ctx.scale(side,1)
    ctx.beginPath()
    ctx.moveTo(-20,55)
    ctx.quadraticCurveTo(45,0,8,-62)
    ctx.strokeStyle=gold
    ctx.stroke()
    for (let j=-2;j<=2;j++) for (const k of [-1,1]) {
      ctx.save()
      ctx.translate(19-j*j*4-j*3,j*20)
      ctx.rotate(k*.7-j*.22)
      ctx.beginPath()
      ctx.ellipse(0,-10,5,13,0,0,2*Math.PI)
      ctx.fill()
      ctx.restore()
    }
    ctx.restore()
  }
  ctx.restore()
}

// A separate, temporary canvas keeps the download clean even during the shower.
export function celebrateGoldenFarm(card) {
  const dialog=card.closest('dialog')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  if (!dialog.open||reduced.matches) return
  const layer=document.createElement('canvas')
  const ctx=layer.getContext('2d')
  if (!ctx) return
  layer.className='golden-shower'
  layer.setAttribute('aria-hidden','true')
  dialog.append(layer)
  const pieces=Array.from({length:47},(_,i)=>({
    x:Math.random(),phase:Math.random()*2*Math.PI,delay:Math.random()*370,
    life:700+Math.random()*420,r:3+Math.random()*6,type:i%5
  }))
  const start=performance.now()
  function frame(now) {
    const elapsed=now-start
    if (!dialog.open||reduced.matches||elapsed>=1500) {
      layer.remove()
      return
    }
    const w=layer.clientWidth,h=card.offsetTop+card.clientHeight
    if (layer.width!==w*2||layer.height!==layer.clientHeight*2) {
      layer.width=w*2
      layer.height=layer.clientHeight*2
      ctx.scale(2,2)
    }
    ctx.clearRect(0,0,w,layer.height/2)
    for (const p of pieces) {
      const u=(elapsed-p.delay)/p.life
      if (u<0||u>1) continue
      ctx.save()
      ctx.translate(14+p.x*(w-28)+Math.sin(p.phase+u*5)*12,5+(h-20)*(.57*u+.43*u*u))
      ctx.globalAlpha=Math.min(1,u*8,(1-u)*3)*.94
      ctx.rotate(Math.sin(p.phase+u*4)*.7+u*(p.type===0?1:3))
      drawParticle(ctx,p.type,p.r*Math.min(1,w/445))
      ctx.restore()
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

function drawParticle(ctx,type,r) {
  ctx.fillStyle=type%2?'#d99a22':'#ffcf49'
  ctx.strokeStyle='#a66a1c'
  ctx.lineWidth=.75
  if (type===0) {
    starPath(ctx,0,0,r,r*.49)
    ctx.fill()
    ctx.stroke()
  } else if (type===1) {
    ctx.beginPath()
    ctx.moveTo(0,r*1.5)
    ctx.lineTo(0,-r)
    ctx.stroke()
    for (let k=0;k<3;k++) for (const side of [-1,1]) {
      ctx.beginPath()
      ctx.ellipse(side*r*.32,r*(.42*k-.82),r*.19,r*.44,-side*.7,0,2*Math.PI)
      ctx.fill()
    }
  } else if (type===2) {
    ctx.beginPath()
    ctx.ellipse(0,0,r*.38,r,0,0,2*Math.PI)
    ctx.fill()
  } else {
    ctx.scale(1,1.25)
    ctx.shadowColor='#e4a315'
    ctx.shadowBlur=5
    ctx.beginPath()
    for (let k=0;k<8;k++) {
      const angle=k*Math.PI/4,d=k%2?r*.23:r
      ctx.lineTo(d*Math.cos(angle),d*Math.sin(angle))
    }
    ctx.closePath()
    ctx.fillStyle='#ffed9f'
    ctx.fill()
  }
}
