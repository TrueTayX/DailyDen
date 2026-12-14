import assert from 'node:assert/strict'
import {test} from 'node:test'
import {compile,score} from '../public/engine.mjs'
import {lesson,patch,practiceBoard,helperImpact} from '../public/guidance.mjs'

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
test('overlap feedback includes shared crops and reports only coins at risk',()=>{
  const result=impact('dry-season',{6:'well',5:'carrot',7:'carrot',8:'well'})
  assert.equal(result.coins,2)
  assert.deepEqual(result.targets,[5,7])
  assert.deepEqual(result.overlap,[7])
  assert.equal(result.text,'2 crops watered · 1 shared')
  const duplicate=impact('standard',{6:'well',7:'carrot',8:'well'})
  assert.equal(duplicate.coins,0)
  assert.equal(duplicate.text,'1 crop watered · 1 shared')
})
test('helper feedback includes restored base points, flowers, and long-range crops',()=>{
  assert.equal(impact('crow-day',{6:'scarecrow',12:'carrot'}).coins,3)
  assert.equal(impact('cozy-corners',{6:'scarecrow',12:'carrot',13:'scarecrow'}).coins,0)
  const hive=impact('bee-festival',{6:'beehive',7:'lavender',11:'carrot',16:'beehive'})
  assert.equal(hive.coins,4)
  assert.deepEqual(hive.targets,[7,11])
  assert.deepEqual(hive.overlap,[11])
  assert.deepEqual(impact('market-day',{6:'barn',9:'carrot',21:'wheat'}).targets,[9,21])
})

test('both Wells highlight the shared crop and either Well can water it alone',()=>{
  const board=practiceBoard(3)
  const details=score(patch,board,true)
  assert.equal(details.tiles[4].parts[4],1)
  for (const i of [3,5]) {
    const impact=helperImpact(patch,board,i,details)
    assert.deepEqual(impact.targets,[4])
    assert.deepEqual(impact.overlap,[4])
    assert.equal(impact.coins,0)
    const single=board.slice()
    single[i]=patch.origin[i]
    const remaining=helperImpact(patch,single,8-i,score(patch,single,true))
    assert.deepEqual(remaining.targets,[4])
    assert.deepEqual(remaining.overlap,[])
    assert.equal(remaining.coins,1)
  }
})
