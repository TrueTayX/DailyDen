import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from '../../home-analytics/worker.mjs'
import {fromLineup} from '../public/analytics.mjs'
import {cropCSV} from '../../home/analytics/crop-report.mjs'
import {getPuzzleDate} from '../../../packages/game/daily.mjs'

const origin='https://dailyden.games'
const today=getPuzzleDate()
const ago=n=>new Date(Date.parse(today)-n*86400000).toISOString().slice(0,10)

function fixture() {
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../../home-analytics/migrations/0002_cropweave.sql',import.meta.url),'utf8'))
  const env={ANALYTICS_ADMIN_SECRET:crypto.randomUUID(),HOME_ANALYTICS:{
    prepare(sql){
      const stmt=db.prepare(sql)
      const bind=(...args)=>()=>({results:stmt.columns().length ? stmt.all(...args) : (stmt.run(...args),[])})
      return Object.assign(bind(),{bind})
    },
    batch:async statements=>statements.map(run=>run())
  }}
  const post=(action,data,cookie='')=>worker.fetch(new Request(origin+'/api/home-analytics/events?action='+action,{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)
  }),env)
  async function report(params=''){
    const login=await post('login',{password:env.ANALYTICS_ADMIN_SECRET})
    const response=await post('report&game=cropweave'+params,{},login.headers.get('set-cookie').split(';')[0])
    assert.equal(response.status,200)
    return response.json()
  }
  return {db,post,report}
}

test('CropWeave measures first visits on exact return days outside the selected range',async()=>{
  const {db,report}=fixture()
  function visits(visitor,...days){
    db.prepare('INSERT INTO cropweave_visitors VALUES (?,?)').run(visitor,ago(days[0]))
    for(const day of days)db.prepare("INSERT INTO cropweave_activity(event_key,visitor,day,kind) VALUES (?,?,?,'visit')")
      .run(visitor+':visit:'+ago(day),visitor,ago(day))
  }
  visits('a',10,9,3)
  visits('b',10,8)
  visits('c',7,0)
  const data=await report('&from='+ago(10)+'&to='+ago(10))
  const [day]=data.daily
  assert.deepEqual([day.new_players,day.retained_1,day.retained_7],[2,1,1])
  assert.equal((await report()).daily.find(r=>r.day===ago(7)).retained_7,null)
  const [headers,row]=cropCSV(data,data.daily)
  assert.equal(row[headers.indexOf('Day 7 rate')],'50%')
  db.close()
})

test('CropWeave separates releases, deduplicates farms, and excludes missing completion times',async()=>{
  const {db,post,report}=fixture()
  const visitor=crypto.randomUUID()
  const make=(kind,fields={})=>({kind,id:crypto.randomUUID(),...fields})
  const share=()=>make('share_success',{puzzle:today,detail:'copy'})
  const events=[make('visit'),make('tour_start'),make('tour_complete'),make('lineup_visit'),make('image_save'),
    make('finish',{puzzle:today,stars:2,coins:42,seconds:60}),share(),share()]
  for(const beta of [true,true,false]){
    assert.equal((await post('cropweave',{visitor,beta,events})).status,204)
  }
  await post('cropweave',{visitor:crypto.randomUUID(),beta:true,events:[make('visit'),make('finish',{puzzle:today,stars:1,coins:30,seconds:150})]})
  await post('cropweave',{visitor:crypto.randomUUID(),events:[make('visit'),make('finish',{puzzle:today,stars:0,coins:10})]})
  const beta=await report('&release=beta')
  const [r]=beta.daily
  assert.equal(beta.medianSeconds,105)
  assert.deepEqual([r.players,r.zero_stars,r.one_star,r.two_stars,r.median_seconds],[3,1,1,1,105])
  assert.deepEqual([r.tour_starts,r.tour_completions,r.lineup_visits,r.image_saves],[1,1,1,1])
  assert.deepEqual([r.shared_farms,r.tracked_finishes,r.copies],[1,2,2])
  const [prod]=(await report('&release=production')).daily
  assert.deepEqual([prod.players,prod.new_players,prod.median_seconds],[1,1,60])
  assert.equal((await post('report&game=cropweave',{})).status,401)
  assert.equal((await post('cropweave',{visitor,beta:'false',events})).status,400)
  db.close()
})

test('Lineup referrals count recognized links and hosts without collecting referrer URLs',()=>{
  assert.ok(fromLineup(origin+'/?from=lineup',''))
  assert.ok(fromLineup(origin,'https://lineup.day/results'))
  assert.ok(!fromLineup(origin+'/?ref=share','https://lineup.day/'))
  assert.ok(!fromLineup(origin,'https://lineup.day.example/'))
})
