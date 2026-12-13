import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, EMPTY, WATER } from '../public/engine.mjs'
import { achievementProgress, farmHighlights, nearbyAchievement } from '../public/achievements.mjs'

function map(records, rules) {
  return Object.fromEntries(achievementProgress(records,rules).map(badge=>[badge.id,badge]))
}

test('achievements count eligible test and production finishes while excluding earlier Beta results',()=>{
  const records={
    '2026-11-26':{result:{stars:3,golden:true}},
    '2026-11-27':{result:{beta:true,stars:3,golden:true}},
    '2026-11-28':{result:{beta:false,stars:3,golden:true,ruleCard:'standard'}},
    '2026-11-29':{result:null},
    '2026-11-30':{result:{beta:true,achievementEligible:true,stars:2,ruleCard:'dry-season'}},
    '2026-12-01':{result:{beta:true,achievementEligible:false,stars:3,golden:true}}
  }
  const badges=map(records,['standard','dry-season'])
  assert.equal(Object.keys(badges).length,28)
  for (const id of ['first-sprout','rising-star','bumper-crop','golden-farm','weekend-warrior']) assert.ok(badges[id].earned,id)
  assert.equal(badges['green-thumb'].count,2)
  assert.equal(badges['full-almanac'].count,2)
  assert.ok(badges['full-almanac'].earned)
  assert.equal(badges['triple-threat'].count,1)
  assert.equal(badges['full-almanac'].goal,2)
  assert.ok(map(records,['standard'])['full-almanac'].earned)
})

test('historic streaks persist after gaps and a low-star farm breaks only the two-star streak',()=>{
  const records={}
  for (let i=1;i<=9;i++) records['2027-01-0'+i]={result:{beta:false,stars:i===2?1:2}}
  records['2027-01-12']={result:{beta:false,stars:3}}
  const badges=map(records)
  assert.equal(badges['green-thumb'].count,10)
  assert.equal(badges['monthly-harvest'].count,9)
  assert.equal(badges['steady-hand'].count,7)
  assert.ok(badges['steady-hand'].earned)
  assert.equal(badges['triple-threat'].count,1)
})


const farm={rulesVersion:'1.0',ruleCard:'standard',plot:{size:7},hand:{}}
const plot=compile(farm)
const id=plot.byId
function boardOf(...pieces) {
  const board=plot.origin.slice()
  for (const [type,...cells] of pieces) for (const i of cells) board[i]=type
  return board
}

test('strategy counts connected wheat, side flowers, nearby crops and long barn lines',()=>{
  const board=boardOf([id.barn,24],[id.wheat,0,1,2,3,10,18],[id.carrot,17,21,25,26,27],
    [id.beehive,40],[id.lavender,39,41],[id.sunflower,47,48])
  const stats=farmHighlights(plot,board)
  assert.equal(stats.wheat,5)
  assert.equal(stats.flowers,3)
  assert.equal(stats.barn,7)
  board[1]=EMPTY
  assert.equal(farmHighlights(plot,board).wheat,3)
})
test('each helper scores its own reach and harmony needs three bonuses on one crop',()=>{
  const board=boardOf([id.scarecrow,24],[id.carrot,16,17,18,23,25],[id.well,10],[id.beehive,26])
  assert.equal(farmHighlights(plot,board).protectedCrops,5)
  assert.equal(farmHighlights(plot,board).bonuses,2)
  for (const water of [id.pond,WATER,id.well]) {
    board[32]=water
    assert.equal(farmHighlights(plot,board).bonuses,3)
  }
  board[31]=board[33]=id.wheat
  assert.equal(farmHighlights(plot,board).watered,3)
})
test('strategy uses the best single eligible layout and backfills earlier boards',()=>{
  const board=boardOf([id.beehive,16],[id.sunflower,15,17,23])
  const records={'2026-11-27':{board,result:{beta:true,achievementEligible:true}},
    '2026-11-28':{highlights:{wheat:4},result:{beta:false}},
    '2026-11-29':{highlights:{wheat:2},result:{beta:false}},
    '2026-11-30':{highlights:{wheat:5},result:{beta:true}}}
  const badges=achievementProgress(records,undefined,{'2026-11-27':farm})
  assert.ok(badges.find(b=>b.id==='busy-bees').earned)
  assert.equal(badges.find(b=>b.id==='fields-of-gold').count,4)
})
test('a completed almanac survives expansion, unfinished editions grow',()=>{
  const records={'2026-11-27':{result:{beta:false,ruleCount:2,ruleCard:'a'}},
    '2026-11-28':{result:{beta:false,ruleCount:2,ruleCard:'b'}}}
  assert.ok(map(records,['a','b','c'])['full-almanac'].earned)
  records['2026-11-28'].result.ruleCount=3
  assert.equal(map(records,['a','b','c'])['full-almanac'].earned,false)
})

test('a new player starts every badge at zero',()=>{
  const badges=achievementProgress({})
  assert.ok(badges.every(badge=>badge.count===0&&!badge.earned))
})

test('star milestones count qualifying daily finishes across gaps, including prior eligible Beta farms',()=>{
  const records={
    '2026-11-26':{result:{stars:3,beta:true,achievementEligible:false}},
    '2026-11-27':{result:{stars:1,beta:false}}
  }
  const milestones=[
    ['growing-season',5],['skilled-farmer',20],['master-grower',50],['harvest-legend',100],
    ['triple-threat',3],['harvest-festival',15]
  ]
  for (let n=1;n<=100;n++) {
    const date=new Date(Date.UTC(2027,0,n*2)).toISOString().slice(0,10)
    records[date]={result:{stars:n<=15?3:2,beta:true,achievementEligible:true}}
    const badges=map(records)
    for (const [id,goal] of milestones) {
      assert.equal(badges[id].goal,goal,id)
      assert.equal(badges[id].count,Math.min(n,goal),id)
      assert.equal(badges[id].earned,n>=goal,id)
    }
  }
})

test('two-star farms alone unlock all four new medals without earning three-star medals',()=>{
  const records={}
  for (let n=1;n<=100;n++) {
    const date=new Date(Date.UTC(2027,0,n)).toISOString().slice(0,10)
    records[date]={result:{stars:2,beta:false}}
  }
  const badges=map(records)
  for (const id of ['growing-season','skilled-farmer','master-grower','harvest-legend']) assert.ok(badges[id].earned,id)
  for (const id of ['bumper-crop','triple-threat','harvest-festival']) assert.equal(badges[id].count,0,id)
})

test('harvest reminders require a close cumulative milestone or an active streak',()=>{
  const records={}
  const next=streak=>nearbyAchievement(achievementProgress(records),streak)
  for(let day=1;day<=10;day++) {
    records['2027-01-'+String(day).padStart(2,'0')]={result:{beta:false,stars:1},highlights:{wheat:4}}
    if(day===1||day===7||day===10) assert.equal(next(day),undefined)
    if(day===2) assert.equal(next(day).id,'three-in-a-row')
    if(day===6) {
      assert.equal(next(day).id,'week-on-the-farm')
      assert.equal(next(1),undefined)
    }
    if(day===8) assert.equal(next(day).id,'green-thumb')
  }
  assert.equal(nearbyAchievement([{category:'Play',goal:100,count:97}],1),undefined)
})
