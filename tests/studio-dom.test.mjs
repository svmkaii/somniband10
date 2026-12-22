import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
const root = new URL('../desktop/', import.meta.url)
const html = fs.readFileSync(new URL('index.html', root), 'utf8')
const core = fs.readFileSync(new URL('core.js', root), 'utf8')
const audit = fs.readFileSync(new URL('audit.js', root), 'utf8')
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(x => x[1])
const registry = new Map()
function element(id=''){
  return { id, children: [], style: {}, dataset: {}, classList:{toggle(){},add(){},remove(){}},
    textContent:'', value:'', title:'', className:'', onclick:null, oninput:null, onchange:null,
    addEventListener(event,cb){this['on'+event]=cb},
    replaceChildren(){this.children=[]}, appendChild(child){this.children.push(child)}, click(){if(this.onclick)this.onclick()} }
}
for(const id of ids)registry.set(id,element(id))
const document={getElementById(id){assert.ok(registry.has(id),'missing id '+id);return registry.get(id)},
  querySelectorAll(selector){return selector==='.view'?['studio','band','audit','transfer','restore'].map(id=>registry.get(id)):[]},
  createElement(){return element()}}
const sandbox={document,window:{},setTimeout(){return 1},clearTimeout(){},Date,Math,JSON,Number,Object,Array,String,console,
 localStorage:{getItem(){return null},setItem(){}},Blob:class{},URL:{createObjectURL(){return 'blob:test'},revokeObjectURL(){} }}
vm.createContext(sandbox);vm.runInContext(core,sandbox);vm.runInContext(audit,sandbox)
const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).filter(x=>x.trim())
assert.equal(scripts.length,1)
vm.runInContext(scripts[0],sandbox)
const $=id=>registry.get(id)
assert.match($('goalDisplay').textContent,/8 h 00/)
$('autoBtn').click()
assert.match($('result').textContent,/Objectif atteint/)
assert.equal($('watchRemain').textContent,'SEUIL ATTEINT')
assert.match($('result').textContent,/3 cycle/)
$('stopAlert').click()
assert.match($('result').textContent,/Réveil arrêté/)
$('resetBtn').click()
$('pattern').value='intense';$('pattern').onchange()
$('moreRepeat').click()
assert.equal($('repeatsDisplay').textContent,'4')
$('autoBtn').click()
assert.match($('result').textContent,/4 cycle/)
$('testPattern').click()
assert.equal($('pulses').children.length,3)
$('auditDemo').click()
assert.match($('auditStatus').textContent,/Historique analysé/)
assert.equal($('auditCount').textContent,'4')
assert.equal($('auditSessions').textContent,'1')
assert.equal($('auditExport').disabled,false)
console.log('Interface Desktop: chargement, nuit automatique, arret, motifs, repetitions OK')
