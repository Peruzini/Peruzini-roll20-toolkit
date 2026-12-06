const test=require("node:test"),assert=require("node:assert/strict");
const {createBuilder}=require("../extension/npc-build.js"),contract=require("../extension/npc-build-contract.js");
const target={campaignId:"21274538",characterId:"npc-a"};
const command={version:"r20-bridge-1",type:"build_npc_sheet",requestId:"12345678-abcd-1234-abcd-123456789abc",target,issuedAt:1000,expiresAt:241000,buildSpec:{fields:{strength_base:"16",npc_ac:"17",npc_athletics_base:"5"},rows:[{section:"npctrait",fields:{name:"Vigilante",description:"Nova descrição"}},{section:"npcaction",fields:{name:"Espada",description:"Ataque",attack_flag:true}},{section:"npcreaction",fields:{name:"Aparar",description:"Reação"}}]}};
function fixture(opts={}){
 let session="same",time=1000,guards=0,mode="npc";const calls=[];
 const sections={npcAbilities:{strength_base:"10"},npcCombat:{npc_ac:"13"},npcSkills:{npc_athletics_base:"0"}};
 const repeated={npcTraits:{rows:[{rowId:"old",sourceSection:"npctrait",fields:{name:"Vigilante",description:"Antiga"},conflicts:[]},{rowId:"other",sourceSection:"npctrait",fields:{name:"Outro",description:"Intocado"},conflicts:[]}]},npcActions:{rows:[]},npcReactions:{rows:[{rowId:"keep",sourceSection:"npcreaction",fields:{name:"Aparar",description:"Reação"},conflicts:[]}]}};
 if(opts.duplicate)repeated.npcTraits.rows.push({...repeated.npcTraits.rows[0],rowId:"dup"});
 if(opts.unobserved)sections.npcCombat.npc_ac=null;
 if(opts.pc)mode="pc";
 const copy=v=>JSON.parse(JSON.stringify(v));
 const readCommand=async c=>{calls.push(["read",c.selection?.section??"full"]);assert.equal(c.target,target);return {status:"ok",data:{identity:target,coverage:{sheetMode:mode,scalarConflicts:[]},sections:copy(sections),repeated:copy(repeated)}}};
 const writer={sessionMarker:async()=>session,execute:async(c,o)=>{assert.equal(o.session,"same");calls.push(["write",c.edits.map(e=>e.field)]);for(const e of c.edits){const s=Object.values(sections).find(s=>Object.hasOwn(s,e.field));assert.equal(s[e.field],e.before);s[e.field]=e.after;}if(c.edits.some(e=>e.field==="strength_base"))sections.npcSkills.npc_athletics_base="3";if(opts.failWrite)return {status:"error"};if(opts.revoke)session=null;return {status:"ok"};}};
 const batchCommand=async c=>{const r=c.rows[0],v=repeated[contract.rowGroups[r.section]].rows;calls.push(["batch",r]);assert.equal(c.rows.length,1);if(opts.failRow)return {status:"ok",data:{outcome:"partial",rows:[]}};const rowId=r.recovery?.rowId??"new-"+r.section;if(r.recovery){const x=v.find(x=>x.rowId===rowId);assert.deepEqual(x.fields,r.recovery.before);Object.assign(x.fields,r.fields);}else v.push({rowId,sourceSection:r.section,fields:{...r.fields},conflicts:[]});if(opts.badReadback)v.find(x=>x.rowId===rowId).fields.description="Divergente";return {status:"ok",data:{outcome:"complete",rows:[{status:r.recovery?"recovered":"filled",rowId}]}}};
 const guard=async()=>{guards++;if(opts.guardFail&&guards>2)throw Error("revoked")};
 return {run:createBuilder({writer,readCommand,batchCommand,clock:()=>time}),guard,calls,sections,repeated};
}
test("11E contract rejects PC fields, removal, caller-supplied recovery and duplicate aliases",()=>{
 assert.ok(contract.validBuildCommand(command,1000));const p=command.buildSpec;
 for(const bad of [{...p,fields:{character_name:"Other"}},{...p,fields:{npc:"1"}},{...p,rows:[{section:"spell-1",fields:{spellname:"A"}}]},{...p,rows:[{...p.rows[0],recovery:{rowId:"old",before:{name:"Vigilante"}}}]},{...p,rows:[p.rows[0],{...p.rows[0],fields:{name:"Outro"},aliases:["Vigilante"]}]}])assert.equal(contract.validBuildSpec(bad),false);
});
test("11E updates current values in dependency order, reconciles rows, preserves unrelated rows and verifies all requested values",async()=>{
 const f=fixture(),r=await f.run(command,f.guard);assert.equal(r.status,"ok");assert.equal(r.data.changedScalars,3);assert.equal(r.data.scalarCount,3);assert.deepEqual(r.data.rows.map(x=>x.status),["updated","created","unchanged"]);assert.equal(f.repeated.npcTraits.rows[1].fields.description,"Intocado");assert.equal(f.sections.npcSkills.npc_athletics_base,"5");assert.equal(r.data.persistenceConfirmed,false);assert.ok(contract.validBuildResult(r.data,command.buildSpec));assert.equal(f.calls.filter(x=>x[0]==="batch").length,2);
});
test("11E preflight fails before mutation if PC, missing field or ambiguous row",async()=>{for(const opts of [{pc:true},{unobserved:true},{duplicate:true},{guardFail:true}]){const f=fixture(opts),r=await f.run(command,f.guard);assert.equal(r.status,"error");assert.ok(!f.calls.some(x=>x[0]!=="read"));}});
test("11E interrupted session, failed native write, incomplete row and final mismatch never report success or retry",async()=>{for(const opts of [{revoke:true},{failWrite:true},{failRow:true},{badReadback:true}]){const f=fixture(opts),r=await f.run(command,f.guard);assert.equal(r.status,"error");assert.match(r.error,/^npc_build_/);assert.equal(r.data,null);if(opts.failWrite||opts.revoke)assert.equal(f.calls.filter(x=>x[0]==="write").length,1);if(opts.failRow)assert.equal(f.calls.filter(x=>x[0]==="batch").length,1);}});
test("11E extension and Site contracts agree",async()=>{const server=await import("../site/npc-build-contract.mjs");assert.deepEqual(server.fields,contract.fields);assert.deepEqual(server.rowGroups,contract.rowGroups);assert.equal(server.validBuildSpec(command.buildSpec),true);assert.equal(server.validBuildCommand(command,1000),true);});
