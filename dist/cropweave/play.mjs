import {rememberBest,loadBest,restoreBest,undoMove} from './best.mjs'
import {drawCard,celebrateGoldenFarm} from './share-card.mjs'
import {setupTutorial} from './tutorial.mjs'
import {helperImpact} from './guidance.mjs'
import { getPuzzleDate,nextPuzzleMidnight,dayStreak,gameStorage,copyText } from '../assets/game-daily.mjs'
import { BETA,BETA_ACHIEVEMENTS,categories,sprite } from './config.mjs'
import { compile,score,rating,legal,EMPTY,ROCK,WATER,VOID } from './engine.mjs'
import { puzzleForDay,sharePayload,shareText,starText,summarized } from './daily.mjs'
import { cropAnalytics,referralSource } from './analytics.mjs'
import { nearbyAchievement, achievementProgress, eligibleDays, farmHighlights, ruleCount } from './achievements.mjs'
import { telemetry } from './telemetry.mjs'

const $=id=>document.getElementById(id)
const element=(tag,text,className)=>{
  const node=document.createElement(tag)
  if (text!==undefined) node.textContent=text
  if (className) node.className=className
  return node
}
const object=data=>data&&typeof data==='object'&&!Array.isArray(data)?data:{}
const close=id=>$(id).close()
let storage
try {storage=window.localStorage} catch { /* proceed with a tab-local save */ }
const store=gameStorage('cropweave',storage)
const shared=gameStorage('dailyden',storage)
let settings=object(shared.read('settings',{}))
const progress=object(store.read('progress',{}))
let today=getPuzzleDate()
const review=new URLSearchParams(location.search).get('review')
const track = cropAnalytics(review)
if (document.prerendering) document.addEventListener('prerenderingchange', trackVisit, { once: true })
else trackVisit()
function trackVisit() {
  const source=referralSource(location.href,document.referrer)
  track('visit',{source})
  if (source==='lineup') track('lineup_visit')
  if (source==='share') track('share_visit')
}
let calendar,plot,puzzle,official,run,events
let practice=false,selected=null,inspected=null,recent=null,hovered=null,focused=null,category=null,prediction=null
let roving=0,hold,skipClick=false,deltaTimer,details
const cells=[],trayButtons=[], scoreButtons=[]

function attempt() {
  return {board:plot.origin.slice(),history:[],best:null,peakStars:0,started:null,pickups:0,undos:0,preview:false,result:null}
}
function save() {
  if (!practice&&!review) {
    Object.assign(progress,object(store.read('progress',{})))
    progress[puzzle.date]=official
    store.write('progress',progress)
  }
}
function hydrate(saved) {
  if (!Array.isArray(saved?.board)||saved.board.length!==plot.origin.length) return attempt()
  const remaining=[...plot.hand]
  for (const [i,t] of saved.board.entries()) {
    if (plot.origin[i]!==EMPTY) {
      if (t!==plot.origin[i]) return attempt()
    } else if (t!==EMPTY && (!Number.isInteger(t)||t<0||t>=remaining.length||!legal(plot,i,t)||--remaining[t]<0)) return attempt()
  }
  if (saved.result&&remaining.some(Boolean)) return attempt()
  const restored={...attempt(),...saved,history:Array.isArray(saved.history)?saved.history:[]}
  restored.best=loadBest(plot,restored)
  // Saves from before star celebrations may already have a higher complete farm.
  if (restored.best) restored.peakStars=Math.max(restored.peakStars,rating(puzzle,restored.best.coins).stars)
  return restored
}
function paintSettings() {
  document.documentElement.classList.toggle('contrast',Boolean(settings.highContrast))
  document.documentElement.classList.toggle('reduced',Boolean(settings.reduceMotion))
  $('contrast').checked=Boolean(settings.highContrast)
  $('motion').checked=Boolean(settings.reduceMotion)
  $('preview-enabled').checked=Boolean(settings.cropweavePreview)
}
function updateSetting(key,value) {
  settings={...object(shared.read('settings',{})),[key]:value}
  shared.write('settings',settings)
  paintSettings()
}
for (const [id,key] of [['contrast','highContrast'],['motion','reduceMotion'],['preview-enabled','cropweavePreview']]) {
  $(id).addEventListener('change',e=>updateSetting(key,e.target.checked))
}
paintSettings()

function picture(type) {
  const img=element('img')
  img.src=sprite[plot.config.tiles[type].id]
  img.alt=''
  img.draggable=false
  return img
}
const tileGroups={crop:'Crop',flower:'Flower',animal:'Animal',helper:'Helper'}
function tileDescription(type) {
  return tileGroups[plot.config.tiles[type].group]+'. '+tipFor(type)
}
function tipFor(type) {
  const tile=plot.config.tiles[type]
  const v=plot.values
  return tile.tip(v)+(v.crow&&tile.group==='crop'?' Base coins need protection.':'')+
    (v.corners?' +'+v.corners+' in a corner.':'')
}
function diagram(type) {
  const relation=plot.config.tiles[type]?.relation
  const side=[1,3,5,7], diagonal=[0,2,6,8]
  const positions=relation==='area'||relation==='variety'&&plot.config.tiles[type].id==='market-stall'?[...side,...diagonal]:
    relation==='diagonal'?diagonal:relation==='line'&&plot.config.tiles[type]?.id==='corn'?[3,5]:
    ['line','variety','adjacent'].includes(relation)?side:[]
  $('diagram').classList.toggle('long-range',relation==='line')
  $('diagram').replaceChildren(...Array.from({length:9},(_,i)=>element('span','',i===4?'center':positions.includes(i)?'affects':'')))
}
let placed=null
function updateTip() {
  const active=[hovered,focused].find(tile=>tile?.dataset.type!==undefined||run.board[targetIndex(tile)]>=0)
  const index=inspected??(active?targetIndex(active):placed)
  const cell=details.tiles[index]
  const impact=cell&&helperImpact(plot,run.board,index,details)
  for (const node of cells) node.classList.remove('helped','overlap')
  if (impact && category===null) {
    for (const i of impact.targets) cells[i].classList.add('helped')
    for (const i of impact.overlap) cells[i].classList.add('overlap')
  }
  const type=cell ? run.board[index] : (active?.dataset.type!==undefined ? Number(active.dataset.type) : selected??recent)
  const visible=Number.isInteger(type)&&type>=0
  const points=impact?impact.coins:cell?.total
  const value=impact?.overlap.length
    ? (points?' · −'+points+(points===1?' coin':' coins')+' if removed':' · No loss if removed')
    : cell?' · '+(impact?'+':'')+points+(points===1?' coin':' coins')+(impact?' for the farm':''):''
  const title=$('tip-name')
  title.textContent='Piece scoring'
  if (visible) {
    const {name,group}=plot.config.tiles[type]
    title.replaceChildren(element('span',name),element('span',tileGroups[group],'tile-group '+group))
    if (value) title.append(value)
  }
  $('tip-text').setAttribute('aria-live',inspected!==null||index===placed&&cell?'polite':'off')
  $('tip-text').textContent=impact?impact.text:cell ?
    (cell.parts.flatMap((n,i)=>n?[n+' '+categories[i].name.toLowerCase()]:[]).join(' · ')||
      (plot.values.crow&&plot.config.tiles[type].group==='crop'?'Needs a Scarecrow for base coins.':'No coins from this position.')) :
    visible ? tipFor(type) : 'Choose a tile to see how it scores.'
  diagram(visible?type:null)
  if (visible&&!practice&&!review) events.event('tip_shown',{tile:plot.config.tiles[type].id})
}
function amounts() {
  const counts=[...plot.hand]
  for (const i of plot.open) if (run.board[i]>=0) counts[run.board[i]]--
  return counts
}
const mark=(label,name)=>element('span',label,name)

function cellLabel(i,type,data,fixed) {
  const [row,col]=plot.positions[i]
  const label=type>=0?`${fixed?'locked ':''}${plot.config.tiles[type].name}, ${data.total} ${data.total===1?'coin':'coins'}`:
    type===ROCK?'rock':type===WATER?'river':type===VOID?'outside the plot':'empty'
  return `Row ${row+1}, column ${col+1}, ${label}`
}
function drawCell(node,board,i,scoreData,earlier=null,interactive=true) {
  const type=board[i], data=scoreData.tiles[i], fixed=plot.permanent.has(i)
  node.className='cell'
  node.setAttribute('aria-label',cellLabel(i,type,data,fixed))
  node.classList.toggle('void',type===VOID)
  if (interactive) {
    node.tabIndex=type!==VOID&&i===roving?0:-1
    node.setAttribute('aria-hidden',String(type===VOID))
    node.setAttribute('aria-disabled',String(type===VOID || type===ROCK || type===WATER ||
      (type===EMPTY&&(Boolean(run.result)||selected!==null&&!legal(plot,i,selected)))))
  }
  node.replaceChildren()
  if (type>=0) {
    node.classList.add('occupied')
    node.append(picture(type))
    if (data.total) node.append(mark(data.total,'tile-value'))
    if (fixed) {
      node.classList.add('fixed')
      const badge=mark('', 'fixed-mark')
      badge.setAttribute('aria-hidden','true')
      node.append(badge)
    }
    if (interactive) node.setAttribute('aria-description',tileDescription(type))
  } else {
    node.removeAttribute('aria-description')
    if (type===WATER||type===ROCK) {
      node.classList.add(type===WATER?'river':'rock')
      if (type===ROCK) {
        const rock=element('img')
        rock.src='./art/rock.png'
        rock.alt=''
        node.append(rock)
      }
    }
  }
  if (!interactive) {node.setAttribute('role','img');return}
  node.classList.toggle('inspected',inspected===i)
  const feedsHive=category===2 && plot.config.tiles[type]?.group==='flower' &&
    plot.neighbors[i].side.some(j=>board[j]===plot.byId.beehive)
  node.classList.toggle('highlight',category!==null && (Boolean(data?.parts[category]) || feedsHive))
  if (selected!==null&&plot.config.tiles[selected].id==='pond'&&type===EMPTY&&!run.result) {
    node.classList.add(legal(plot,i,selected)?'legal-edge':'ineligible')
  }
  if (earlier&&data) {
    const changed=data.total-(earlier.tiles[i]?.total??0)
    if (changed>0) {
      const icons=[3,4,5].filter(k=>data.parts[k]>(earlier.tiles[i]?.parts[k]??0)).map(k=>categories[k].icon).join('')
      const delta=mark(icons+' +'+changed,'delta')
      delta.setAttribute('aria-hidden','true')
      node.append(delta)
    }
  }
  if (prediction?.index===i) node.append(mark((prediction.coins>=0?'+':'')+prediction.coins+' coins','prediction'))
}
function setCategory(next) {
  placed=inspected=null
  category=category===next?null:next
  render()
  if ($('score-detail').open) close('score-detail')
  $('message').textContent=category===null?'Highlight cleared.':categories[category].name+' highlighted.'
}
function createUI() {
  $('board').style.setProperty('--size',plot.size)
  for (let i=0;i<plot.origin.length;i++) {
    const button=element('button',undefined,'cell')
    button.type='button'
    button.dataset.index=i
    cells.push(button)
    $('board').append(button)
  }
  for (const [type,n] of plot.hand.entries()) {
    if (!n) continue
    const tile=plot.config.tiles[type]
    const button=element('button',undefined,'tile')
    button.type='button'
    button.dataset.type=type
    const count=mark(n,'count')
    button.append(picture(type),element('small',tile.name.length>10?tile.name.split(' ').at(-1):tile.name),count)
    if (type>=7&&puzzle.day-tile.unlock<7) button.append(mark('New','new'))
    button.setAttribute('aria-description',tileDescription(type))
    button.addEventListener('click',()=>{
      if (run.result||!amounts()[type]) return
      placed=null
      selected=selected===type?null:type
      recent=type
      inspected=null
      prediction=null
      $('message').textContent=selected===null?'':tile.name+' selected.'
      render()
    })
    $('tray').append(button)
    trayButtons.push({button,count,type})
  }
  for (const [i,threshold] of puzzle.stars.entries()) {
    const target=element('span')
    target.setAttribute('role','img')
    const stars=element('b','★'.repeat(i+1))
    stars.setAttribute('aria-hidden','true')
    target.setAttribute('aria-label',threshold+' coins for '+(i+1)+(i?' stars':' star'))
    target.append(stars,' '+threshold)
    $('help-targets').append(target)
    const tick=element('i')
    tick.style.left=(threshold/puzzle.bestKnown.score*100)+'%'
    $('milestones').append(tick)
  }
  for (const id of ['desktop-scores','mobile-scores']) {
    for (const [i,c] of categories.entries()) {
      const button=element('button'), coins=element('strong','0')
      button.type='button'
      button.dataset.analyticsButton='score-category-'+i
      const label=element('span',c.name)
      const symbol=element('span',['●','▦','✿','⬡','≈','✥','⌂','◇'][i],'category-symbol')
      symbol.setAttribute('aria-hidden','true')
      button.append(symbol,label,coins)
      button.addEventListener('click',()=>setCategory(i))
      $(id).append(button)
      scoreButtons.push({button,coins,i})
    }
  }
  for (const [group,label] of Object.entries(tileGroups)) {
    const list=element('ul',undefined,'roster')
    for (const [i,tile] of plot.config.tiles.entries()) {
      if (tile.group!==group||tile.unlock>puzzle.day) continue
      const row=element('li'), text=element('div')
      text.append(element('strong',tile.name),element('div',tipFor(i)))
      row.append(picture(i),text)
      list.append(row)
    }
    if (list.childElementCount) $('roster').append(element('h4',label+'s','tile-group '+group),list)
  }
}
const sparkles=[[-18,-12,8],[0,-22,10],[18,-14,7],[22,3,9],[-21,4,6],[11,-23,5],[-12,-21,5]]
function renderStars(count,earlier) {
  const display=$('stars')
  const peak=run.peakStars
  run.peakStars=Math.max(peak,count)
  // Only a placement supplies the previous score. Undo, restore and reload stay quiet.
  const previous=earlier ? rating(puzzle,earlier.coins).stars : count
  const animate=count>previous&&!settings.reduceMotion&&!matchMedia('(prefers-reduced-motion: reduce)').matches
  display.setAttribute('aria-label',count+' of 3 stars')
  display.replaceChildren(...Array.from(starText(count),(glyph,i)=>{
    const star=element('span',glyph)
    if (!animate||i<previous||i>=count) return star
    const fresh=i>=peak
    star.replaceChildren(element('span',glyph,fresh?'star-pop':'star-regain'))
    if (fresh) {
      for (const [j,[x,y,size]] of sparkles.entries()) {
        const spark=element('i')
        spark.style.cssText='--x:'+x+'px;--y:'+y+'px;--size:'+size+'px;animation-delay:'+(30+j%3*35)+'ms'
        spark.addEventListener('animationend',()=>spark.remove(),{once:true})
        star.append(spark)
      }
    }
    return star
  }))
}

function render(earlier=null) {
  details=score(plot,run.board,true)
  const counts=amounts(), left=counts.reduce((a,b)=>a+b,0), total=plot.hand.reduce((a,b)=>a+b,0)
  const was=$('coins').textContent
  $('coins').textContent=details.coins
  if (was!==String(details.coins)) {
    const unit=details.coins===1?'coin':'coins'
    $('coin-unit').textContent=unit
    $('coins').setAttribute('aria-label',details.coins+' '+unit)
  }
  $('harvest-fill').style.width=Math.min(100,details.coins/puzzle.bestKnown.score*100)+'%'
  const result=rating(puzzle,details.coins)
  renderStars(result.stars,earlier)
  $('target').textContent=practice?'Practice farm':result.golden?'Golden farm':
    run.result?result.percent+'% of best':(puzzle.stars[result.stars]??puzzle.bestKnown.score)+' coins for '+(puzzle.stars[result.stars]?'next star':'Golden farm')
  $('placed').textContent=(total-left)+'/'+total+' placed'
  for (const {button,count,type} of trayButtons) {
    const n=counts[type]
    count.textContent=n
    button.setAttribute('aria-pressed',String(type===selected))
    button.setAttribute('aria-label',plot.config.tiles[type].name+', '+n+' remaining')
    button.setAttribute('aria-disabled',String(Boolean(run.result)||!n))
  }
  for (const [i,cell] of cells.entries()) drawCell(cell,run.board,i,details,earlier)
  for (const {button,coins,i} of scoreButtons) {
    coins.textContent=details.totals[i]
    button.setAttribute('aria-pressed',String(category===i))
  }
  clearTimeout(deltaTimer)
  if (earlier) deltaTimer=setTimeout(()=>document.querySelectorAll('.delta').forEach(node=>node.remove()),830)
  $('undo').disabled=Boolean(run.result)||!run.history.length
  $('undo').textContent=run.history.at(-1)?.restore?'Undo restore':'Undo'
  if (!run.result&&!left) rememberBest(run,details.coins)
  $('restore-best').hidden=Boolean(run.result)||!run.best||(!left&&details.coins>=run.best.coins)
  if (run.best) $('best-coins').textContent=run.best.coins
  $('finish').hidden=Boolean(run.result)
  $('finish').disabled=Boolean(run.result)||left!==0
  $('finish').textContent=practice?'Finish practice':'Finish farm'
  $('results').hidden=!run.result||practice
  $('return').hidden=!practice
  updateTip()
}
$('coins').setAttribute('aria-live','polite')

function inspect(index) {
  inspected=index
  prediction=null
  render()
}

function act(index) {
  const t=run.board[index]
  if (t===VOID||t===ROCK||t===WATER) return
  roving=index
  prediction=null
  if (t>=0&&(run.result||plot.permanent.has(index))) {
    inspect(index)
    return
  }
  placed=inspected=null
  if (t>=0) {
    run.history.push({index,before:t,selected})
    run.board[index]=EMPTY
    run.pickups++
    recent=selected=t
    $('message').textContent=plot.config.tiles[t].name+' returned to the hand.'
    track('button',{detail:'pickup'})
    render()
    save()
    return
  }
  if (selected===null||run.result) {render();return}
  if (!legal(plot,index,selected)) {
    $('message').textContent='Ponds can only go on the edge of the plot.'
    render()
    return
  }
  if (!run.started) {
    run.started=Date.now()
    if (!practice&&!review) {
      events.event('puzzle_started')
      track('start', { puzzle: puzzle.date })
    }
  }
  const tile=selected
  run.history.push({index,before:EMPTY,selected})
  run.board[index]=tile
  category=null
  placed=index
  recent=tile
  if (!amounts()[tile]) selected=null
  $('message').textContent=''
  render(details)
  save()
}
$('restore-best').addEventListener('click',()=>{
  if (run.result||!run.best||$('restore-best').hidden) return
  restoreBest(run,selected)
  resetBoard()
  $('message').textContent='Restored your '+run.best.coins+'-coin farm.'
  $('undo').focus({preventScroll:true})
  save()
})
$('undo').addEventListener('click',()=>{
  if (run.result||!run.history.length) return
  const move=undoMove(run)
  selected=recent=move.selected
  placed=inspected=prediction=hovered=focused=null
  $('message').textContent=move.restore?'Restore undone.':''
  render()
  save()
})

const board=$('board')
const targetIndex=target=>Number(target?.closest?.('[data-index]')?.dataset.index)
const tileTarget=target=>target?.closest?.('button[data-index],button[data-type]')??null
for (const surface of [board,$('tray')]) {
  surface.addEventListener('pointerover',e=>{if(e.pointerType!=='touch'){hovered=tileTarget(e.target);updateTip()}})
  surface.addEventListener('pointerleave',()=>{hovered=null;updateTip()})
  surface.addEventListener('focusin',e=>{focused=tileTarget(e.target);updateTip()})
  surface.addEventListener('focusout',e=>{focused=tileTarget(e.relatedTarget);updateTip()})
}
function canInspectOnHold(index) {
  return run.board[index]>=0&&!run.result&&!plot.permanent.has(index)
}
function canPreview(index) {
  return settings.cropweavePreview&&selected!==null&&!run.result&&run.board[index]===EMPTY&&legal(plot,index,selected)
}
function preview(index) {
  const next=run.board.slice()
  next[index]=selected
  const coins=score(plot,next)-details.coins
  prediction={index,coins}
  run.preview=true
  $('message').textContent=(coins>=0?'+':'')+coins+' coins if placed here.'
  render()
  save()
}
board.addEventListener('pointerdown',e=>{
  clearTimeout(hold)
  skipClick=false
  const index=targetIndex(e.target)
  if (e.button!==0||(!canPreview(index)&&!canInspectOnHold(index))) return
  const controller=new AbortController()
  hold=setTimeout(()=>{
    if (canInspectOnHold(index)) {
      skipClick=true
      inspect(index)
    } else if (canPreview(index)) {
      skipClick=true
      preview(index)
    }
  },420)
  for (const name of ['pointerup','pointercancel']) window.addEventListener(name,()=>{
    clearTimeout(hold)
    controller.abort()
  },{once:true,signal:controller.signal})
  window.addEventListener('pointermove',move=>{
    if (Math.hypot(move.clientX-e.clientX,move.clientY-e.clientY)>10) clearTimeout(hold)
  },{signal:controller.signal})
})
board.addEventListener('contextmenu',e=>{
  const index=targetIndex(e.target)
  if (canPreview(index)||canInspectOnHold(index)) e.preventDefault()
})
board.addEventListener('click',e=>{
  if (skipClick&&e.detail) {skipClick=false;return}
  const index=targetIndex(e.target)
  if (Number.isInteger(index)) act(index)
})
board.addEventListener('keydown',e=>{
  const index=targetIndex(e.target)
  if (!Number.isInteger(index)) return
  if (e.key.toLowerCase()==='p'&&canPreview(index)) {e.preventDefault();preview(index);return}
  const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-plot.size,ArrowDown:plot.size}[e.key]
  if (!step) return
  e.preventDefault()
  for (let i=index+step;i>=0&&i<cells.length;i+=step) {
    if (Math.abs(step)===1&&plot.positions[i][0]!==plot.positions[index][0]) break
    if (plot.origin[i]===VOID) continue
    cells[roving].tabIndex=-1
    roving=i
    cells[i].tabIndex=0
    cells[i].focus()
    break
  }
})
function achievementArt(badge) {
  const image=element('img')
  image.src=badge.art?sprite[badge.art]:'./art/achievements/'+badge.id+'.webp'
  if (badge.art) image.className='strategy-medal'
  image.alt=''
  image.width=64
  image.height=64
  return image
}

function showAchievements() {
  const records=object(store.read('progress',progress))
  const badges=achievementProgress(records,undefined,calendar)
  const earned=badges.filter(badge=>badge.earned).length
  $('achievement-count').textContent=earned+' of '+badges.length+' earned'
  const streak=dayStreak(eligibleDays(records),today)
  $('achievement-streak').textContent='Current streak · '+streak+(streak===1?' day':' days')
  $('achievement-beta').textContent=BETA&&!BETA_ACHIEVEMENTS
    ? 'Achievement progress begins after Beta.'
    : 'Finish a daily farm to earn badges. Practice doesn’t count.'
  const next=badges.filter(b=>!b.earned)
    .sort((a,b)=>b.count/b.goal-a.count/a.goal || a.goal-b.goal).slice(0,2)
  $('next-up').hidden=!next.length
  $('next-badges').replaceChildren()
  for (const badge of next) {
    const link=element('button')
    link.append(achievementArt(badge),element('span',badge.name),element('strong',badge.count+'/'+badge.goal))
    link.addEventListener('click',()=>{
      const row=$('badge-'+badge.id)
      row.focus({preventScroll:true})
      row.scrollIntoView({block:'center'})
    })
    $('next-badges').append(link)
  }
  const groups=new Map()
  for (const badge of badges) {
    if (!groups.has(badge.category)) {
      const group=element('section')
      const list=element('ul',undefined,'achievement-grid')
      group.append(element('h3',badge.category))
      if (badge.category==='Strategy') group.append(element('p','Each badge tracks your best effort on one finished farm.'))
      if (badge.category==='Streak') group.append(element('p','Progress shows your longest streak.'))
      group.append(list)
      groups.set(badge.category,list)
    }
    const row=element('li',undefined,badge.earned?'badge-earned':'badge-locked')
    row.id='badge-'+badge.id
    row.tabIndex=-1
    const text=element('div')
    text.append(element('strong',badge.name),element('p',badge.description))
    const progress=element('span',badge.earned?'✓ Earned':badge.count+'/'+badge.goal,'badge-progress')
    progress.setAttribute('aria-label',badge.earned?'✓ Earned':badge.count+' of '+badge.goal)
    if (!badge.earned && badge.goal>1) {
      const meter=element('progress')
      meter.max=badge.goal
      meter.value=badge.count
      meter.setAttribute('aria-label',badge.name)
      text.append(meter)
    }
    row.append(achievementArt(badge),text,progress)
    groups.get(badge.category).append(row)
  }
  $('achievement-groups').replaceChildren(...Array.from(groups.values(),list=>list.parentElement))
  $('achievements').showModal()
  $('achievements').scrollTop=0
}
$('achievements-button').addEventListener('click',showAchievements)
$('result-badge').addEventListener('click',()=>{
  showAchievements()
  const row=$('badge-'+$('result-badge').dataset.badge)
  row?.focus({preventScroll:true})
  row?.scrollIntoView({block:'center'})
})

let countdownTimer
function updateCountdown() {
  clearTimeout(countdownTimer)
  if (!$('outcome').open || review) return
  const remaining=rollover-Date.now()
  $('next-farm').hidden=remaining<=0 || puzzle.date!==today || !calendar[getPuzzleDate(new Date(rollover))]
  if ($('next-farm').hidden) return
  const minutes=Math.ceil(remaining/60000)
  $('farm-countdown').textContent=(minutes>=60?Math.floor(minutes/60)+'h ':'')+minutes%60+'m'
  countdownTimer=setTimeout(updateCountdown,remaining%60000 || 60000)
}
$('outcome').addEventListener('close',()=>clearTimeout(countdownTimer))

function harvestProgress(unlocked) {
  $('harvest-progress').hidden=Boolean(review)
  if (review) return
  const records=object(store.read('progress',progress))
  const streak=dayStreak(eligibleDays(records),today)
  $('result-streak').textContent=streak+'-day streak'
  const notice=$('result-badge')
  notice.replaceChildren()
  const badge=unlocked[0] ?? nearbyAchievement(achievementProgress(records,undefined,calendar),streak)
  notice.hidden=!badge
  if (!badge) return
  notice.dataset.badge=badge.id
  notice.append(achievementArt(badge))
  const text=element('span',undefined,'harvest-goal')
  notice.append(text)
  if (unlocked.length) {
    text.append('Earned ',element('strong',badge.name))
    if (unlocked.length>1) text.append(' + '+(unlocked.length-1)+' more')
    if (badge.id==='first-sprout') text.append(element('small','Come back tomorrow to grow your streak.'))
    return
  }
  const left=badge.goal-badge.count
  const unit={streak:'day',golden:'Golden farm',twoStars:'2+ star farm',threeStars:'3-star farm',farms:'farm'}[badge.metric]
  const line=element('span')
  line.append(left+' more '+unit+(left===1?'':'s')+' for ',element('strong',badge.name))
  const meter=element('progress')
  meter.max=badge.goal
  meter.value=badge.count
  meter.setAttribute('aria-label',badge.name)
  text.append(element('b',badge.count+'/'+badge.goal),line,meter)
}

function outcome(unlocked=[],justFinished=false) {
  const result=official.result
  if (!result) return
  $('outcome').classList.toggle('golden',Boolean(result.golden))
  $('result-title').textContent=result.golden?'Golden Farm!':'Harvest result'
  $('result-score').textContent=result.coins+' coins · '+starText(result.stars)
  $('result-meta').textContent=result.percent+'% of best · '+plot.config.cards[puzzle.ruleCard].name+(result.golden?' · Golden farm':'')
  const rule=plot.config.cards[puzzle.ruleCard].name
  const card=$('share-card')
  const save=$('save-card')
  const native=typeof navigator.share==='function'
  $('copy-result').hidden=!native
  if (card.hidden) {
    const source=puzzle
    drawCard(card,puzzle.day,result,rule).then(ok=>{
      if (!ok||source!==puzzle) return
      card.setAttribute('aria-label',sharePayload(puzzle,result,rule).text+' · '+result.percent+'% of best')
      card.hidden=false
      $('result-score').hidden=$('result-meta').hidden=true
      save.href=card.toDataURL('image/png')
      save.download='CropWeave-'+puzzle.day+'.png'
      save.hidden=false
      if (justFinished&&result.golden&&!review&&!settings.reduceMotion) celebrateGoldenFarm(card)
    }).catch(()=>{}) // Text sharing remains available if artwork cannot be rendered.
  }
  $('feedback').href='mailto:feedback@dailyden.games?subject='+encodeURIComponent('CropWeave Beta feedback '+puzzle.id+' · rules '+puzzle.rulesVersion)+
    '&body='+encodeURIComponent('Puzzle '+puzzle.id+' ('+puzzle.date+')\nRules '+puzzle.rulesVersion+' · Generator '+puzzle.generator+'\n\n')
  harvestProgress(unlocked)
  shareStatus('')
  $('share-fallback').hidden=true
  $('outcome').showModal()
  updateCountdown()
}
$('finish').addEventListener('click',()=>{
  if (run.result||amounts().some(Boolean)) return
  const eligible=!practice&&!review&&(!BETA||BETA_ACHIEVEMENTS)
  const before=eligible ? new Set(achievementProgress(object(store.read('progress',progress)),undefined,calendar)
    .filter(badge=>badge.earned).map(badge=>badge.id)) : null
  run.result=rating(puzzle,score(plot,run.board))
  if (eligible) run.highlights=farmHighlights(plot,run.board)
  if (!practice&&!review) Object.assign(run.result,{
    ruleCount,
    beta:BETA, achievementEligible:eligible, ruleCard:puzzle.ruleCard, weekday:new Date(puzzle.date+'T00:00:00Z').getUTCDay(), size:plot.size
  })
  if (practice) $('message').textContent='Practice complete · '+run.result.coins+' coins.'
  if (!practice&&!review) {
    events.event('puzzle_finished',{...run.result,time:Math.min(86400000,Date.now()-run.started),undos:run.undos,
      pickups:run.pickups,preview:run.preview,beatBest:run.result.coins>puzzle.bestKnown.score})
    events.flush()
    track('finish', { puzzle: puzzle.date, stars: run.result.stars, coins: run.result.coins,
      seconds: run.started ? Math.max(0,Math.round((Date.now()-run.started)/1000)) : undefined })
    if (run.result.golden) track('golden', {
      puzzle: puzzle.date, detail: run.result.coins>puzzle.bestKnown.score?'beat_best':'matched'
    })
  }
  save()
  render()
  const unlocked=before ? achievementProgress(progress,undefined,calendar).filter(badge=>badge.earned&&!before.has(badge.id)) : []
  for (const badge of unlocked) track('achievement',{detail:badge.id})
  if (!practice) outcome(unlocked,true)
})
$('results').addEventListener('click',()=>outcome())
$('save-card').addEventListener('click',()=>track('image_save'))
$('share').addEventListener('click',()=>sendResult(true))
$('copy-result').addEventListener('click',()=>sendResult(false))
let statusTimer
function shareStatus(message) {
  clearTimeout(statusTimer)
  $('copied').textContent=message
  if (message) statusTimer=setTimeout(()=>shareStatus(''),3000)
}
async function sendResult(native) {
  if (!official?.result) return
  const button=native?$('share'):$('copy-result')
  const status=$('copied')
  const fallback=$('share-fallback')
  const rule=plot.config.cards[puzzle.ruleCard].name
  const sharedDate=puzzle.date
  const payload=sharePayload(puzzle,official.result,rule)
  button.disabled=true
  shareStatus('')
  fallback.hidden=true
  if (!review) events.event('share_clicked')
  track('share_attempt')
  try {
    try {
      if (native && typeof navigator.share==='function' && (typeof navigator.canShare!=='function'||navigator.canShare(payload))) {
        await navigator.share(payload)
        track('share_success',{puzzle:sharedDate,detail:'native'})
        shareStatus('Result shared.')
        return
      }
    } catch (error) {
      if (error?.name==='AbortError') {
        shareStatus('Sharing canceled.')
        return
      }
    }

    const text=shareText(puzzle,official.result,rule)
    if (await copyText(text)) {
      track('share_success',{puzzle:sharedDate,detail:'copy'})
      shareStatus('Result copied!')
      return
    }
    track('share_failure')
    status.textContent='Copy your result from the text below.'
    fallback.value=text
    fallback.hidden=false
    fallback.focus()
    fallback.select()
  } finally {
    button.disabled=false
  }
}
$('practice').addEventListener('click',()=>{
  close('outcome')
  practice=true
  track('practice')
  run=attempt()
  resetBoard()
})
$('return').addEventListener('click',()=>{
  practice=false
  run=official
  resetBoard()
  outcome()
})
function resetBoard() {
  placed=selected=inspected=recent=hovered=focused=category=prediction=null
  $('message').textContent=''
  render()
}
$('reveal').addEventListener('click',()=>{
  close('outcome')
  $('solution-board').hidden=true
  $('show-solution').hidden=false
  $('solution').showModal()
})
$('show-solution').addEventListener('click',()=>{
  track('reveal')
  const layout=puzzle.bestKnown.layout, display=score(plot,layout,true)
  $('solution-board').style.setProperty('--size',plot.size)
  $('solution-board').replaceChildren(...layout.map((_,i)=>{
    const node=element('div')
    drawCell(node,layout,i,display,null,false)
    if (layout[i]===VOID) node.setAttribute('aria-hidden','true')
    return node
  }))
  $('solution-board').hidden=false
  $('show-solution').hidden=true
  $('solution').querySelector('button').focus()
})
$('scores-button').addEventListener('click',()=>$('score-detail').showModal())
$('settings-button').addEventListener('click',()=>$('settings').showModal())
$('help-button').addEventListener('click',()=>$('help').showModal())
$('stats-button').addEventListener('click',()=>{
  close('settings')
  const result=summarized(progress)
  const rows=[['Days played',result.days],['Current streak',dayStreak(result.dates,today)],
    ['Average percent of best',result.average===null?'—':result.average+'%'],
    ['Best day',result.best?result.best.date+' · '+result.best.percent+'%':'—'],
    ...result.distribution.map((n,i)=>[starText(i),n])]
  $('stats-body').replaceChildren(...rows.map(([title,value])=>{
    const row=element('div')
    row.append(element('dt',title),element('dd',value))
    return row
  }))
  $('stats').showModal()
})
const tour=setupTutorial(store,track)
$('tour-again').addEventListener('click',()=>{close('help');tour()})
$('reset-tips').addEventListener('click',()=>{close('settings');tour()})

function startFarm(next) {
  puzzle=next
  Object.assign(progress,object(store.read('progress',{})))
  plot=compile(puzzle)
  official=hydrate(review?null:progress[puzzle.date])
  if (official.result) track('reopen', { puzzle: puzzle.date })
  run=official
  roving=plot.open[0]
  events=telemetry(store,puzzle,document.querySelector('meta[name="cropweave-analytics"]')?.content)
  const rule=plot.config.cards[puzzle.ruleCard]
  const ruleArt={'dry-season':'well','bee-festival':'beehive','crow-day':'scarecrow','market-day':'barn','orchard-season':'pear-tree','free-range':'chicken-coop','windy-day':'windmill','cozy-corners':'sunflower'}
  $('rule-art').src=sprite[ruleArt[puzzle.ruleCard]??'wheat']
  $('rule-name').textContent=rule.name
  $('rule-text').textContent=rule.text
  $('puzzle-id').textContent='#'+puzzle.day
  $('date').textContent=new Date(puzzle.date+'T12:00:00Z').toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'})
  createUI()
  resetBoard()
  $('availability').hidden=true
  $('farm').hidden=false
  if (!review&&!store.read('tour',false)) tour(true)
}

function switchDay() {
  const next=calendar[getPuzzleDate()]
  if (!next||next.date===puzzle?.date) return
  events?.flush()
  clearTimeout(hold)
  skipClick=practice=false
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close()
  for (const id of ['board','tray','roster','help-targets','milestones','desktop-scores','mobile-scores']) $(id).replaceChildren()
  cells.length=trayButtons.length=scoreButtons.length=0
  $('new-day').hidden=$('share-card').hidden=$('save-card').hidden=true
  $('result-score').hidden=$('result-meta').hidden=false
  today=next.date
  track('visit')
  startFarm(next)
}
$('play-today').addEventListener('click',switchDay)

let midnightTimer,rollover
function checkDay() {
  clearTimeout(midnightTimer)
  const now=new Date()
  today=getPuzzleDate(now)
  rollover=nextPuzzleMidnight(now)
  midnightTimer=setTimeout(checkDay,rollover-now.getTime())
  updateCountdown()
  if (!calendar[today]||today===puzzle?.date) return
  // Don't replace an unfinished board while the player is arranging it.
  if (!$('new-day').hidden) return
  if (run?.started&&!run.result) $('new-day').hidden=false
  else switchDay()
}

async function load() {
  const response=await fetch(review?'./review.json':'./calendar.json',{cache:'no-cache'})
  if (!response.ok) throw Error('Calendar unavailable')
  const {days}=await response.json()
  calendar=days
  today=getPuzzleDate()
  const next=review ? days[review] : puzzleForDay(days,today)
  if (next) startFarm(next)
  else $('availability').textContent='CropWeave Beta opens when its first daily plot is released.'
  if (!review) {
    checkDay()
    window.addEventListener('pageshow',checkDay)
    window.addEventListener('focus',checkDay)
    document.addEventListener('visibilitychange',()=>{if (!document.hidden) checkDay()})
  }
  window.addEventListener('pagehide',()=>{
    if (official&&!review&&!official.result&&official.started) events.event('puzzle_abandoned')
    events?.flush()
  })
}
load().catch(()=>{$('availability').textContent='The daily plot couldn’t load. Refresh to try again.'})
