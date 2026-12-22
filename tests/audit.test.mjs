import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const {parse,cluster,audit,toStage}=require('../desktop/audit.js')
const M=60000,base=Date.UTC(2026,9,24,22,0)
const rec=(a,b,stage)=>({startMs:base+a*M,endMs:base+b*M,stage})
let stages={format:'somniband-stages-v1',records:[
 rec(0,30,'awake'),rec(30,210,'light'),rec(210,240,'awake'),rec(240,420,'deep'),rec(420,540,'rem')
]}
let parsed=parse(stages)
assert.equal(parsed.intervals.length,5)
let out=audit(stages,{goalMinutes:480})
assert.equal(out.isLive,false)
assert.equal(out.canTriggerBand,false)
assert.equal(out.sessions.length,1)
assert.equal(out.sessions[0].sleepMinutes,480)
assert.equal(out.sessions[0].reachedAtMs,base+540*M)
assert.equal(out.sessions[0].awakeMinutes,60)
assert.equal(out.lastRecordAtMs,base+540*M)
let two={format:'somniband-stages-v1',records:[rec(0,420,'light'),rec(1020,1200,'deep')]}
assert.equal(audit(two,{goalMinutes:480}).sessions.length,2,'sieste séparée de la nuit')
assert.equal(audit(two,{goalMinutes:480,mode:'rolling24'}).sessions.length,1)
assert.equal(audit(two,{goalMinutes:480,mode:'rolling24'}).sessions[0].sleepMinutes,600)
let hk={format:'somniband-healthkit-audit-v1',samples:[
 {startMs:base,endMs:base+240*M,stage:'inBed'},
 {startMs:base,endMs:base+90*M,stage:'asleepCore'},
 {startMs:base+90*M,endMs:base+120*M,stage:'awake'},
 {startMs:base+120*M,endMs:base+240*M,stage:'asleepDeep'}
]}
assert.equal(audit(hk,{goalMinutes:480}).sessions[0].sleepMinutes,210)
let x={subData:{'com.xiaomi.sleep_state.delta':{dataPoints:[
 {dataTypeName:'com.xiaomi.sleep_state.delta',startTime:base,endTime:base+45*M,value:[{fieldName:'sleep_state',integerValue:3}]}
]}}}
assert.equal(audit(x,{}).sessions[0].sleepMinutes,45)
assert.throws(()=>parse({format:'somniband-stages-v1',records:[rec(0,50,'deep'),rec(45,70,'rem')]}),/chevauchent/)
assert.throws(()=>parse({format:'somniband-stages-v1',records:[{startMs:15,endMs:18,stage:'deep'}]}),/millisecondes/)
assert.throws(()=>toStage(7),/non documenté/)
assert.equal(cluster(parsed.intervals,90).length,1)
console.log('SomniBand v0.4: import natif + HealthKit + siestes + sécurité historique testés OK')
