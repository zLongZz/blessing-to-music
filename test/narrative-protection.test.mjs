import test from 'node:test';
import assert from 'node:assert/strict';
import {semanticLayout,protectTurns} from '../research/research-form.mjs';
const g=(id,phase)=>[{id,phase,turnId:phase?'e':null,element:{},span:{turn:1}}];
const stages=[g('start'),g('short'),g('long','before'),g('long','after'),g('close')];
test('repairs a turn without splitting or moving its speaker',()=>{
 const old=semanticLayout(4,stages,1,false);
 const out=protectTurns(old,stages);
 assert.deepEqual(out.layout.map(x=>x.group[0].id),['start','long','long','close']);
 assert.deepEqual(old.map(x=>x.group[0].id),['start','short','long','close']);
 assert.equal(out.trace.changed.length,1);
});
test('does not trade a protected single slot for a missing transition',()=>{
 const old=semanticLayout(4,stages,1,false),out=protectTurns(old,stages,{pinned:['short']});
 assert.deepEqual(out.layout,old);assert.equal(out.trace.unresolved.length,1);
});
test('spare room is a no-op',()=>{
 const old=semanticLayout(9,stages,1,false);
 assert.equal(protectTurns(old,stages).layout,old);
});
