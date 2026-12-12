import assert from 'node:assert/strict'
import {test} from 'node:test'
import {compile,score} from '../public/engine.mjs'
import {lesson,patch,practiceBoard,helperImpact,tileExamples} from '../public/guidance.mjs'

test('the practice patch teaches one bonus per kind and pickup with real scoring',()=>{
  assert.deepEqual(Array.from({length:lesson.length+1},(_,i)=>score(patch,practiceBoard(i))),[0,2,3,3,3,4,5])
  assert.deepEqual(score(patch,practiceBoard(6),true).tiles[4].parts,[2,0,0,1,1,1,0,0])
  assert.deepEqual(practiceBoard(2),practiceBoard(4))
})

function impact(ruleCard,positions) {
  const plot=compile({rulesVersion:'1.0',ruleCard,plot:{size:5},hand:{}})
  const board=plot.origin.slice()
  for (const [at,name] of Object.entries(positions)) board[at]=plot.byId[name]
  return helperImpact(plot,board,6,score(plot,board,true))
}
test('overlap feedback separates already watered crops from newly watered crops',()=>{
  const result=impact('dry-season',{6:'well',5:'carrot',7:'carrot',8:'well'})
  assert.equal(result.coins,2)
  assert.deepEqual(result.targets,[5])
  assert.deepEqual(result.overlap,[7])
  assert.match(result.text,/1 already watered/)
  const duplicate=impact('standard',{6:'well',7:'carrot',8:'well'})
  assert.equal(duplicate.coins,0)
  assert.match(duplicate.text,/once/)
})
test('helper feedback includes restored base points, flowers, and long-range crops',()=>{
  assert.equal(impact('crow-day',{6:'scarecrow',12:'carrot'}).coins,3)
  assert.equal(impact('cozy-corners',{6:'scarecrow',12:'carrot',13:'scarecrow'}).coins,0)
  const hive=impact('bee-festival',{6:'beehive',7:'lavender',11:'carrot',16:'beehive'})
  assert.equal(hive.coins,4)
  assert.deepEqual(hive.targets,[7])
  assert.deepEqual(hive.overlap,[11])
  assert.deepEqual(impact('market-day',{6:'barn',9:'carrot',21:'wheat'}).targets,[9,21])
})

test('hand examples show the selected tile and use the daily scoring rules',()=>{
  const examples=ruleCard=>tileExamples({rulesVersion:'1.0',ruleCard})
  const standard=examples('standard')
  const {tiles}=patch.config
  assert.deepEqual(Object.keys(standard).sort(),tiles.filter(t=>t.relation).map(t=>t.id).sort())
  for (const [id,example] of Object.entries(standard)) {
    assert.equal(example.tiles[example.focus],id)
  }
  assert.deepEqual(standard.barn.tiles,['barn',null,'wheat', null,null,null, 'carrot',null,null])
  assert.equal(standard.barn.label,'+2 to farm')
  assert.equal(examples('market-day').barn.label,'+4 to farm')
  assert.equal(examples('dry-season').well.label,'+6 to farm')
  assert.equal(examples('crow-day').wheat.label,'2 coins')
})
