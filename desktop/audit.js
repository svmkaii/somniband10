/**
 * SomniBand v0.4 - OFFLINE audit of already recorded native sleep intervals.
 * NEVER identifies historical sync as real-time. NEVER sends an alarm to the band.
 * This is intentionally local-only and independent of BLE.
 * Input formats:
 *   (a) Xiaomi Health subData['com.xiaomi.sleep_state.delta'].dataPoints
 *   (b) { format:'somniband-stages-v1', records:[{startMs,endMs,stage:deep|light|rem|awake|unknown}] }
 *   (c) SomniBand iOS HealthKit Audit export format {format:'somniband-healthkit-audit-v1', samples:[...]}
 */
(function(root,factory){
  const audit=factory();
  if(typeof module==='object'&&module.exports)module.exports=audit;
  root.SomniAudit=audit;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const M=60000;
 const TYPE='com.xiaomi.sleep_state.delta';
 const CODES={0:'awake',1:'unknown',2:'deep',3:'light',4:'rem',5:'awake',6:'unknown'};
 const STATES={deep:'sleep',light:'sleep',rem:'sleep',asleep:'sleep',awake:'awake',unknown:'unknown',not_sleep:'awake'};
 function requireMs(t,label){if(!Number.isSafeInteger(t)||t<1_500_000_000_000||t>5_000_000_000_000)throw Error(label+': horodatage Unix millisecondes obligatoire');return t;}
 function toStage(code){if(!Number.isInteger(code)||!(code in CODES))throw Error('Code Xiaomi non documenté: '+code);return CODES[code];}
 function normalizeRecord(r){
   if(!r||typeof r!=='object')throw Error('Enregistrement invalide');
   let startMs,endMs,stage;
   if(r.dataTypeName===TYPE){
     startMs=r.startTime;endMs=r.endTime;
     const v=Array.isArray(r.value)?r.value.find(x=>x&&x.fieldName==='sleep_state'):null;
     if(!v)throw Error('Champ Xiaomi sleep_state manquant');
     stage=toStage(v.integerValue);
   }else{startMs=r.startMs;endMs=r.endMs;stage=r.stage;}
   requireMs(startMs,'Début');requireMs(endMs,'Fin');
   if(endMs<=startMs)throw Error('Intervalle vide / inversé');
   if(endMs-startMs>36*60*M)throw Error('Intervalle anormalement long (>36 h)');
   if(!Object.prototype.hasOwnProperty.call(STATES,stage))throw Error('Phase inconnue: '+stage);
   return {startMs,endMs,stage,state:STATES[stage]};
 }
 function normalizedHealthKit(sample){
   if(!sample||typeof sample!=='object')throw Error('Échantillon HealthKit invalide');
   const map={awake:'awake',asleepCore:'light',asleepDeep:'deep',asleepREM:'rem',asleepUnspecified:'asleep',asleep:'asleep',inBed:null};
   if(!Object.prototype.hasOwnProperty.call(map,sample.stage))throw Error('Type HealthKit inconnu');
   if(map[sample.stage]===null)return null; // inBed envelopes overlap detailed sleep
   return normalizeRecord({startMs:sample.startMs,endMs:sample.endMs,stage:map[sample.stage]});
 }
 function parse(raw){
   if(!raw||typeof raw!=='object')throw Error('JSON invalide');
   let records,format,device='non précisé';
   if(raw.subData&&raw.subData[TYPE]){format='xiaomi_health_history';records=raw.subData[TYPE].dataPoints;}
   else if(raw.format==='somniband-stages-v1'){format=raw.format;records=raw.records;device=raw.device||device;}
   else if(raw.format==='somniband-healthkit-audit-v1'){format=raw.format;records=raw.samples;device='Apple Santé';}
   else throw Error('Format non pris en charge : importer un rapport Xiaomi natif ou l’export SomniBand');
   if(!Array.isArray(records)||records.length===0)throw Error('Aucun intervalle exploitable');
   if(records.length>25000)throw Error('Trop d’intervalles (>25 000)');
   let intervals=records.map(r=>format==='somniband-healthkit-audit-v1'?normalizedHealthKit(r):normalizeRecord(r)).filter(Boolean);
   intervals.sort((a,b)=>a.startMs-b.startMs||a.endMs-b.endMs);
   // Distinct sources may duplicate samples; exact duplicates are safe to collapse.
   intervals=intervals.filter((r,i)=>i===0||!(r.startMs===intervals[i-1].startMs&&r.endMs===intervals[i-1].endMs&&r.stage===intervals[i-1].stage));
   for(let i=1;i<intervals.length;i++)if(intervals[i].startMs<intervals[i-1].endMs)throw Error('Enregistrements qui se chevauchent : source à nettoyer avant calcul');
   if(!intervals.length)throw Error('Aucun état de sommeil (uniquement au lit)');
   return {format,device,intervals};
 }
 function cluster(intervals,gapMinutes){
   if(!Array.isArray(intervals))throw Error('Intervalles invalides');
   if(!Number.isFinite(gapMinutes)||gapMinutes<0||gapMinutes>1440)throw Error('Coupure invalide');
   const result=[];
   let current=[];
   let lastSleepEnd=null;
   const boundary=gapMinutes*M;
   for(const e of intervals){
     if(e.state==='sleep'&&lastSleepEnd!==null&&e.startMs-lastSleepEnd>boundary&&current.length){
       result.push(current);current=[];
     }
     current.push(e);
     if(e.state==='sleep')lastSleepEnd=e.endMs;
   }
   if(current.length)result.push(current);
   return result.filter(group=>group.some(e=>e.state==='sleep'));
 }
 function summarize(group,goalMinutes){
   if(!Array.isArray(group)||!group.length)throw Error('Session vide');
   if(!Number.isFinite(goalMinutes)||goalMinutes<=0)throw Error('Objectif incorrect');
   let sleepMs=0,awakeMs=0,unknownMs=0,reachedAtMs=null;
   const goal=goalMinutes*M;
   for(const r of group){
     const len=r.endMs-r.startMs;
     if(r.state==='sleep'){
       if(reachedAtMs===null&&sleepMs+len>=goal)reachedAtMs=r.startMs+(goal-sleepMs);
       sleepMs+=len;
     } else if(r.state==='awake')awakeMs+=len;
     else unknownMs+=len;
   }
   const first=group.find(r=>r.state==='sleep');
   const last=group.filter(r=>r.state==='sleep').slice(-1)[0];
   return {startMs:first.startMs,endMs:last.endMs,sleepMinutes:sleepMs/M,awakeMinutes:awakeMs/M,unknownMinutes:unknownMs/M,reachedAtMs,goalMinutes};
 }
 function audit(input,options){
   const raw=parse(input),cfg=Object.assign({goalMinutes:480,mode:'session',gapMinutes:90},options||{});
   if(!['session','rolling24'].includes(cfg.mode))throw Error('Mode invalide');
   const groups=cluster(raw.intervals,cfg.mode==='session'?cfg.gapMinutes:1440);
   const sessions=groups.map(g=>summarize(g,cfg.goalMinutes));
   return {source:raw.format,device:raw.device,intervalCount:raw.intervals.length,sessions,
     lastRecordAtMs:raw.intervals[raw.intervals.length-1].endMs,
     isLive:false,canTriggerBand:false,
     warning:'Rapport historique uniquement. Aucune alarme autonome ne peut se déclencher depuis cet import.'};
 }
 return {parse,cluster,summarize,audit,normalizeRecord,toStage,TYPE};
});
