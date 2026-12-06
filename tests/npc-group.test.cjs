const test=require("node:test"),assert=require("node:assert/strict");
const {createGroupRunner,modelFromSnapshot}=require("../extension/npc-group.js"),api=require("../extension/npc-group-contract.js"),build=require("../extension/npc-build-contract.js");
const spec={fields:{npc_ac:"14",hp_max:"20"},rows:[{section:"npctrait",fields:{name:"Vigia",description:"Atento"}}]};
const groupSpec={models:[{modelId:"guard",spec}],members:[{kind:"create",modelId:"guard",parentFolderId:"mission",name:"Guarda A"},{kind:"create",modelId:"guard",parentFolderId:"mission",name:"Guarda B",fields:{npc_ac:"16"}},{kind:"update",modelId:"guard",characterId:"existing"}]};
const command={version:"r20-bridge-1",type:"manage_npc_group",requestId:"12345678-abcd-1234-abcd-123456789abc",target:api.TARGET,issuedAt:1000,expiresAt:241000,groupSpec};
const snapshot={identity:{campaignId:"21274538",characterId:"source"},coverage:{sheetMode:"npc",scalarConflicts:[],npcNativeRows:Object.keys(build.rowGroups).map(section=>({section,count:section==="npctrait"?1:0,rows:section==="npctrait"?[{rowId:"trait"}]:[],truncated:false}))},sections:{npcAbilities:Object.fromEntries(build.scalarGroups.npcAbilities.map(k=>[k,"12"])),npcCombat:{npc_ac:"15",hp_max:"20"},npcProfile:{npc_type:"humanoide"}},repeated:Object.fromEntries(Object.entries(build.rowGroups).map(([section,g])=>[g,{rows:section==="npctrait"?[{rowId:"trait",fields:{name:"Vigia",description:"Atento"},conflicts:[]}]:[]}]))};
function fixture(opts={}){
 const calls=[],progress=[];let flight=false,group=false,revoked=false,count=0;
 const session={grant:{grantId:"grant"},preview:{folders:[{folderId:"root"},{folderId:"mission"}],members:[{characterId:"existing",characterName:"Existente",folderId:"mission"},{characterId:"source",characterName:"Modelo",folderId:"mission"}]}};
 const policy={prepareGroup:async()=>opts.noGrant?null:session,beginGroup:async()=>{group=true;return true},groupCurrent:async()=>!revoked,checkpointGroup:async(_s,r)=>progress.push(JSON.parse(JSON.stringify(r))),flight:async()=>flight,clearGroup:async()=>{group=false}};
 const executeOne=async(c,s)=>{assert.equal(s,session);calls.push(c);
 if(c.type==="read_open_sheet")return {status:"ok",data:snapshot};
 if(c.type==="create_npc_journal_entry"){count++;return {status:"ok",data:{kind:"npc",entryId:"new-"+count,npcModeConfirmed:true}}}
 if(opts.fail){flight=true;return {status:"error",error:"native_write_failed"}}
 const p=c.buildSpec;if(opts.revoke)revoked=true;
 return {status:"ok",data:{stage:"native_npc_build_observed",outcome:"complete",persistenceConfirmed:false,scalarCount:Object.keys(p.fields).length,changedScalars:0,rows:p.rows.map((r,i)=>({index:i,section:r.section,rowId:"row-"+i,status:"created"}))}};
 };
 return {run:c=>createGroupRunner({policy,clock:()=>1000})(c,executeOne),calls,progress,group:()=>group};
}
test("11F contract accepts reusable models and rejects duplicates, foreign model ids, unsupported overrides and PC targets",()=>{
 assert.ok(api.validGroupCommand(command,1000));
 for(const p of [{...groupSpec,members:[groupSpec.members[0],{...groupSpec.members[0],name:"GUARDA A"}]},{...groupSpec,members:[{...groupSpec.members[0],modelId:"unknown"}]},{...groupSpec,members:[{...groupSpec.members[0],fields:{character_name:"Bad"}}]},{...groupSpec,members:[{...groupSpec.members[2],characterId:"npc-group"}]}])assert.equal(api.validGroupSpec(p),false);
});
test("11F creates and builds multiple members sequentially with one reusable model and per-member overrides",async()=>{
 const f=fixture(),r=await f.run(command);assert.equal(r.status,"ok");assert.equal(r.data.outcome,"complete");assert.deepEqual(r.data.members.map(x=>x.characterId),["new-1","new-2","existing"]);assert.deepEqual(f.calls.map(x=>x.type),["create_npc_journal_entry","build_npc_sheet","create_npc_journal_entry","build_npc_sheet","build_npc_sheet"]);assert.equal(f.calls[3].buildSpec.fields.npc_ac,"16");assert.equal(f.calls[1].buildSpec.fields.npc_ac,"14");assert.equal(f.group(),false);assert.ok(api.validGroupResult(r.data,groupSpec));
});
test("11F copies observed NPC data only; refuses missing core, incomplete rows or PC mode",()=>{
 const p=modelFromSnapshot(snapshot);assert.equal(p.fields.npc_ac,"15");assert.equal(p.fields.strength_base,"12");assert.equal(p.rows[0].fields.name,"Vigia");
 for(const d of [{...snapshot,coverage:{...snapshot.coverage,sheetMode:"pc"}},{...snapshot,sections:{...snapshot.sections,npcAbilities:{}}},{...snapshot,coverage:{...snapshot.coverage,npcNativeRows:[]}}])assert.throws(()=>modelFromSnapshot(d));
});
test("11F existing NPC model is read once before destination writes",async()=>{
 const f=fixture(),p={models:[{modelId:"guard",sourceCharacterId:"source"}],members:groupSpec.members.slice(0,2)},r=await f.run({...command,groupSpec:p});assert.equal(r.data.outcome,"complete");assert.equal(f.calls[0].type,"read_open_sheet");assert.equal(f.calls.filter(c=>c.type==="read_open_sheet").length,1);assert.equal(f.calls[2].buildSpec.fields.npc_ac,"15");assert.equal(f.calls[4].buildSpec.fields.npc_ac,"16");
});
test("11F missing grant, outside folder or duplicate destination never writes",async()=>{
 for(const [opts,p] of [[{noGrant:true},groupSpec],[{}, {...groupSpec,members:[{...groupSpec.members[0],parentFolderId:"outside"}]}],[{}, {...groupSpec,members:[{...groupSpec.members[0],name:"Existente"}]}]]){const f=fixture(opts),r=await f.run({...command,groupSpec:p});assert.equal(r.status,"error");assert.deepEqual(f.calls,[]);}
});
test("11F partial failure stops later members, preserves newly created ID and durable lock",async()=>{
 const f=fixture({fail:true}),r=await f.run(command);assert.equal(r.status,"ok");assert.equal(r.data.outcome,"partial");assert.equal(r.data.mutationPossible,true);assert.deepEqual(r.data.members.map(x=>x.status),["uncertain","not_attempted","not_attempted"]);assert.equal(r.data.members[0].characterId,"new-1");assert.equal(f.calls.length,2);assert.equal(f.group(),true);
});
test("11F revocation stops remaining members, reports blocked and does not retry",async()=>{
 const f=fixture({revoke:true}),r=await f.run(command);assert.equal(r.data.outcome,"partial");assert.deepEqual(r.data.members.map(x=>x.status),["complete","blocked","not_attempted"]);assert.equal(f.calls.length,2);assert.equal(f.group(),false);
});
test("11F Site and extension contract parity",async()=>{const server=await import("../site/npc-group-contract.mjs");assert.equal(server.validGroupCommand(command,1000),true);assert.equal(server.MAX_MEMBERS,api.MAX_MEMBERS);});
