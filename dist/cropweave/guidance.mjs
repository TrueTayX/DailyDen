import {compile, EMPTY, score} from './engine.mjs'

// The practice patch always uses standard rules, independent of today's card.
export const patch=compile({rulesVersion:'1.0',ruleCard:'standard',plot:{size:3},hand:{carrot:1,well:2,scarecrow:1,beehive:1}})
export const lesson=[
  {tile:'carrot',at:4,tip:'Grow your score by placing tiles together. Try this practice patch first.'},
  {tile:'well',at:3,tip:'A Carrot earns 2 coins. A Well waters crops that share a side with it.'},
  {tile:'well',at:5,tip:'Water adds 1 coin. What happens if you add another Well?'},
  {tile:'well',at:5,remove:true,tip:'No extra coins! A crop gets water once, even from two Wells. Tap the Well on the right to pick it up.'},
  {tile:'scarecrow',at:0,tip:'The first Well still waters the Carrot. A Scarecrow protects crops even diagonally.'},
  {tile:'beehive',at:7,tip:'Protection adds 1 more coin. A Beehive can also pollinate the Carrot from beside it.'}
]

export function practiceBoard(step) {
  const board=patch.origin.slice()
  for (const {tile,at,remove} of lesson.slice(0,step)) board[at]=remove?EMPTY:patch.byId[tile]
  return board
}

// Compare the entire farm with and without this helper. This includes indirect
// changes such as Crow Day base coins, Lavender bonuses and corner points.
export function helperImpact(plot,board,index,details) {
  const tile=plot.config.tiles[board[index]]
  const rule={
    well:['side',4,'watered'], pond:['area',4,'watered'],
    scarecrow:['area',5,'protected'], beehive:['side',3,'pollinated'],
    barn:['line'], windmill:['diagonal']
  }[tile?.id]
  if (!rule) return null
  const [range,part,verb]=rule
  const without=board.slice()
  without[index]=EMPTY
  const before=score(plot,without,true)
  const coins=details.coins-before.coins
  const targets=[],overlap=[]
  let crops=0,flowers=0
  for (const j of plot.neighbors[index][range]) {
    const group=plot.config.tiles[board[j]]?.group
    if (group==='crop') {
      if (part && before.tiles[j].parts[part]) overlap.push(j)
      else {targets.push(j);crops++}
    } else if (tile.id==='beehive' && group==='flower') {
      targets.push(j)
      flowers++
    }
  }
  const messages=[]
  if (crops) messages.push(crops+' crop'+(crops===1?'':'s')+(verb?' '+verb:' in range'))
  if (overlap.length) messages.push(overlap.length+' already '+verb)
  if (flowers) messages.push(flowers+' flower'+(flowers===1?'':'s')+' beside this Hive')
  if (!messages.length) messages.push(tile.id==='beehive'?'No crops or flowers beside it.':'No crops in range.')
  if (overlap.length && !crops && !flowers) messages.push('Each crop gets this bonus once.')
  return {coins,targets,overlap,text:messages.join(' · ')}
}

// Small, fixed examples independent of the player's layout. The chosen tile
// sits in the bottom middle by default. A Pond must sit on a plot edge.
const examples = {
  wheat:         [null,'wheat',null, 'wheat','wheat',null],
  sunflower:     ['beehive','sunflower','beehive'],
  lavender:      ['beehive','lavender','beehive'],
  beehive:       [null,'carrot',null, 'sunflower','beehive','sunflower'],
  well:          [null,'wheat',null, 'carrot','well','cabbage'],
  scarecrow:     ['wheat',null,'carrot', 'cabbage','scarecrow',null],
  barn:          ['barn',null,'wheat', null,null,null, 'carrot',null,null],
  cabbage:       [null,'wheat',null, 'carrot','cabbage',null],
  'chicken-coop':['wheat','chicken-coop','carrot'],
  corn:          ['corn',null,'corn'],
  pond:          ['carrot','wheat','cabbage', null,'pond',null],
  windmill:      ['carrot',null,'wheat', null,'windmill',null],
  'market-stall':['carrot','well',null, 'sunflower','market-stall','wheat']
}

export function tileExamples({rulesVersion,ruleCard}) {
  const plot=compile({rulesVersion,ruleCard,plot:{size:5},hand:{}})
  return Object.fromEntries(Object.entries(examples).map(([id,tiles])=>{
    const focus=id==='barn'||id==='corn'?0:tiles.length-2
    const start=id==='pond'?16:6
    const index=i=>start+Math.floor(i/3)*plot.size+i%3
    const board=plot.origin.slice()
    tiles.forEach((tile,i)=>{ if (tile) board[index(i)]=plot.byId[tile] })
    const details=score(plot,board,true)
    const impact=helperImpact(plot,board,index(focus),details)
    const coins=impact?impact.coins:details.tiles[index(focus)].total
    const label=impact?'+'+coins+' to farm':coins+(coins===1?' coin':' coins')
    const cells=tiles.map((tile,i)=>{
      if (!tile) return 'empty'
      return (i===focus?'selected ':'')+plot.config.tiles[plot.byId[tile]].name
    })
    const rows=[]
    for (let i=0;i<cells.length;i+=3) rows.push(cells.slice(i,i+3).join(', '))
    return [id,{tiles,focus,label,description:rows.join('. Next row, ')}]
  }))
}
