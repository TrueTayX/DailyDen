import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from '../../home-analytics/worker.mjs'
import {referralSource} from '../public/analytics.mjs'
import {sourceCSV} from '../../home/analytics/report.mjs'
import {crop} from '../../home/analytics/crop-report.mjs'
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
  const [headers,row]=crop.dailyCSV(data,data.daily)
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
  const fromLineup=(url,ref)=>referralSource(url,ref)==='lineup'
  assert.ok(fromLineup(origin+'/?from=lineup',''))
  assert.ok(fromLineup(origin,'https://lineup.day/results'))
  assert.ok(!fromLineup(origin+'/?ref=share','https://lineup.day/'))
  assert.ok(!fromLineup(origin,'https://lineup.day.example/'))
})

test('trusted source labels take priority over referring hosts and discard arbitrary text',()=>{
  for (const [query,ref,source] of [
    ['?from=Reddit','https://lineup.day/','reddit'],
    ['?utm_source=facebook','https://www.google.com/','facebook'],
    ['?ref=share&from=lineup','','share'],
    ['','https://www.google.co.uk/search?q=puzzles','google'],
    ['','https://old.reddit.com/r/games','reddit'],
    ['','https://dailyden.games/','dailyden'],
    ['?from=private@example.com','https://example.com/private','other'],
    ['','','direct']
  ]) assert.equal(referralSource(origin+query,ref),source)
})

test('source counts are unique, release-specific and preserve the first visit',async()=>{
  const {db,post,report}=fixture()
  const visitor=crypto.randomUUID()
  const event=(kind,fields={})=>({kind,id:crypto.randomUUID(),...fields})
  const visit=source=>event('visit',{source})
  const send=(beta,...events)=>post('cropweave',{visitor,beta,events})
  assert.equal((await send(true,visit('https://example.com'))).status,400)
  assert.equal((await send(true,visit('reddit'),visit('facebook'),event('start',{puzzle:today}),
    event('finish',{puzzle:today,stars:2,coins:40}),event('share_success'),event('share_success'))).status,204)
  await send(false,visit('google'))
  const data=await report('&release=beta')
  assert.deepEqual(sourceCSV(data)[1],['Reddit',1,1,1,1,1,0,0,'—'])
  assert.equal(data.daily[0].measured_visits,1)
  assert.equal((await report('&release=production')).referrals[0].source,'google')
  const id=db.prepare("SELECT visitor FROM cropweave_visitors WHERE visitor NOT GLOB 'live/*'").get().visitor
  db.prepare('UPDATE cropweave_visitors SET first_day=? WHERE visitor=?').run(ago(5),id)
  for(const n of [5,4])db.prepare("INSERT INTO cropweave_activity(event_key,visitor,day,kind,detail) VALUES (?,?,?,'visit',?)")
    .run(id+':visit:'+ago(n),id,ago(n),n===5?'v3:lineup':'v3:direct')
  const first=await report('&from='+ago(5)+'&to='+ago(5))
  assert.deepEqual(sourceCSV(first)[1],['Lineup',1,1,0,0,0,1,1,'100%'])
  const later=await report('&release=beta&from='+today+'&to='+today)
  assert.deepEqual(sourceCSV(later)[1],['Lineup',1,0,1,1,1,0,0,'—'])
  db.close()
})
