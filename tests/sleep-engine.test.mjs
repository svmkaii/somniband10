import assert from 'node:assert/strict'
import fs from 'node:fs'
const src = fs.readFileSync(new URL('../watch/src/common/sleep-engine.js', import.meta.url),'utf8')
const { summarize, planFallbackAlarm } = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(src))
const M=60000
const p=(start,end,state)=>({startMs:start*M,endMs:end*M,state})
const cases=[
  {name:'exactement 8h sommeil', episodes:[p(0,480,'sleep')],goal:480,expected:480,reach:480},
  {name:'30m éveil décale le reveil',episodes:[p(0,120,'sleep'),p(120,150,'awake'),p(150,510,'sleep')],goal:480,expected:480,reach:510},
  {name:'sommeil incomplet',episodes:[p(0,310,'sleep')],goal:480,expected:310,reach:null},
  {name:'trous inconnus exclus',episodes:[p(0,60,'sleep'),p(100,160,'sleep')],goal:120,expected:120,reach:160},
  {name:'plusieurs interruptions',episodes:[p(0,90,'sleep'),p(90,115,'awake'),p(115,230,'sleep'),p(230,245,'awake'),p(245,365,'sleep')],goal:300,expected:325,reach:340}
]
for (const t of cases){const r=summarize(t.episodes,t.goal);assert.equal(r.sleepMinutes,t.expected,t.name);assert.equal(r.wakeAtMs,t.reach===null?null:t.reach*M,t.name);console.log('OK',t.name)}
assert.throws(()=>summarize([p(0,10,'sleep'),p(9,30,'awake')],20),/overlap/)
assert.throws(()=>summarize([p(0,10,'unknown')],20),/Unknown/)
assert.equal(planFallbackAlarm(0,480,30,600*M),510*M)
assert.equal(planFallbackAlarm(0,480,60,520*M),520*M)
console.log('Tous les tests sont passes.')
