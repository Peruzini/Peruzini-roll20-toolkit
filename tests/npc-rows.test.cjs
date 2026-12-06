const test=require("node:test"),assert=require("node:assert/strict");
const {createBatchWriter}=require("../extension/batch-write.js");
const {assemble}=require("../extension/exporter.js");
const {validBatch,validBatchResult,anchors}=require("../extension/batch-contract.js");
const {validSelectedData}=require("../extension/read-selection.js");
const now=1000000,target={campaignId:"fixture-porto-alvor",characterId:"fixture-polvo"},resolved={status:"identified-candidate",identity:{...target,characterName:"Polvo gigante",sheetMode:"npc"}};
const command=rows=>({version:"r20-bridge-1",type:"create_sheet_rows",requestId:"12345678-abcd-1234-abcd-123456789abc",target,rows,issuedAt:now,expiresAt:now+120000});
const tentacle={section:"npcaction",fields:{name:"Tentáculo",description:"Ataque corpo a corpo, alcance 10 pés; 1d6+2 contundente.",attack_flag:true,attack_type:"Melee",attack_range:"10 ft.",attack_tohit:"4",attack_target:"one target",attack_damage:"1d6+2",attack_damagetype:"bludgeoning"},aliases:["Tentacle"]};
const grapple={section:"npctrait",fields:{name:"Agarrar embarcação",description:"Imobiliza o casco; Atletismo CD 16, ação criativa ou derrota libera o barco."}};
const other=["npcbonusaction","npcreaction","npcaction-l","npcaction-m"].map(section=>({section,fields:{name:"Synthetic "+section,description:"Registro sintético para validar o motor; não pertence ao Polvo."}}));
const blank=Object.fromEntries(Object.entries(tentacle.fields).map(([k,v])=>[k,typeof v==="boolean"?false:""]));
function fixture({existing=[],failFill=false,failCreate=false,readbackMismatch=false,reportUncertainAfterFill=false,missingField=false,unseenRow=false,session="grant"}={}){
 const rows=existing.map(r=>({...r,fields:{...r.fields}})),calls=[];let n=0;
 const readCommand=async c=>{
  calls.push(["read",c.selection]);const fields=rows.flatMap(r=>Object.entries(r.fields).map(([k,v])=>({name:"attr_"+k,section:r.section,rowId:r.rowId,value:typeof v==="boolean"?{checked:v,value:"1"}:v})));
  const data=assemble({characterIds:[target.characterId],characterNames:[resolved.identity.characterName],sheetMode:"npc",fields},resolved,c.selection);
  assert.ok(validSelectedData(data,c.selection));return {status:"ok",data};
 };
 const writer={sessionMarker:async()=>session,execute:async(c,guard)=>{
  calls.push([c.type,c,guard]);assert.equal(guard.session,session);
  if(c.type==="manage_sheet_row"){
   const section=c.rowAction.section,actual=rows.filter(x=>x.section===section).map(x=>x.rowId).sort();
   if(unseenRow||JSON.stringify(actual)!==JSON.stringify(guard.expectedIds))return {status:"error",error:"batch_row_set_changed"};
   if(failCreate)return {status:"error",error:"write_uncertain_read_before_retry:native_row_input:row_change_not_observed"};
   const rowId="row-"+(++n),fields=section==="npcaction"?{...blank}:{name:"",description:""};
   if(missingField)delete fields.description;
   assert.equal(anchors[section],"name");rows.push({section,rowId,fields});return {status:"ok",data:{rowId}};
  }
  if(failFill)return {status:"error",error:"preflight[0]:npc_open_edit_panel"};
  for(const e of c.edits){const row=rows.find(x=>x.section===e.section&&x.rowId===e.rowId);assert.ok(row);assert.equal(row.fields[e.field],e.before);if(!readbackMismatch)row.fields[e.field]=e.after;}
  return reportUncertainAfterFill?{status:"error",error:"write_uncertain_read_before_retry:post_input:native_value_not_confirmed"}:{status:"ok"};
 }};
 return {rows,calls,execute:createBatchWriter({writer,readCommand,clock:()=>now})};
}
test("09D production batch, exporter and read contract create all six NPC record groups in bounded batches",async()=>{
 const f=fixture();const server=await import("../site/batch-contract.mjs");
 for(const rows of [[tentacle,grapple,other[0]],other.slice(1)]){
  assert.ok(validBatch(rows));assert.ok(server.validBatch(rows));const r=await f.execute(command(rows));
  assert.equal(r.data.outcome,"complete");assert.equal(r.data.persistenceConfirmed,false);assert.ok(server.validBatchResult(r.data,rows));
  assert.deepEqual(r.data.rows.map(x=>x.status),["filled","filled","filled"]);
 }
 assert.equal(f.rows.length,6);assert.deepEqual(f.rows[0].fields,tentacle.fields);
 assert.equal(f.rows[1].fields.description,grapple.fields.description);
 assert.equal(f.calls.filter(x=>x[0]==="manage_sheet_row").length,6);
});
test("09D existing bilingual action skipped and same-row recovery preserves unrelated fields",async()=>{
 const f=fixture({existing:[{section:"npcaction",rowId:"existing",fields:{...blank,name:"Tentacle",description:"Preserve"}},{section:"npctrait",rowId:"partial",fields:{name:"",description:"",unrequested:"keep"}}]});
 const rows=[tentacle,{...grapple,recovery:{rowId:"partial",before:{name:"",description:""}}}];
 const r=await f.execute(command(rows));assert.deepEqual(r.data.rows.map(x=>x.status),["skipped_existing","recovered"]);assert.ok(validBatchResult(r.data,rows));
 assert.equal(f.rows[0].fields.description,"Preserve");assert.equal(f.rows[1].fields.unrequested,"keep");assert.equal(f.rows[1].fields.name,grapple.fields.name);assert.equal(f.rows.length,2);
 assert.equal(f.calls.filter(x=>x[0]==="manage_sheet_row").length,0);
});
test("09D ambiguous names, stale recovery, blank row and native row-set mismatch block without mutation",async()=>{
 const opts=[{existing:[{section:"npcaction",rowId:"a",fields:{name:"Tentáculo"}},{section:"npcaction",rowId:"b",fields:{name:"Tentacle"}}]},{existing:[{section:"npcaction",rowId:"a",fields:{name:""}}]},{unseenRow:true},{session:null}];
 for(const o of opts){const f=fixture(o);const rows=[tentacle,grapple],r=await f.execute(command(rows));assert.deepEqual(r.data.rows.map(x=>x.status),["blocked","not_attempted"]);assert.equal(r.data.mutationPossible,false);assert.ok(validBatchResult(r.data,rows));assert.equal(f.calls.filter(x=>x[0]==="edit_sheet_fields").length,0);}
 const f=fixture({existing:[{section:"npctrait",rowId:"partial",fields:{name:"",description:"changed"}}]});
 const rows=[{...grapple,recovery:{rowId:"partial",before:{name:"",description:""}}}];const r=await f.execute(command(rows));assert.equal(r.data.rows[0].status,"blocked");assert.equal(f.rows[0].fields.description,"changed");
});
test("09D uncertain creation/fill/readback stops sequence; explicit recovery completes same row",async()=>{
 for(const options of [{failCreate:true},{failFill:true},{readbackMismatch:true},{missingField:true}]){
  const f=fixture(options),rows=[tentacle,grapple],r=await f.execute(command(rows));
  assert.deepEqual(r.data.rows.map(x=>x.status),["uncertain","not_attempted"]);assert.equal(r.data.mutationPossible,true);assert.ok(validBatchResult(r.data,rows));assert.equal(f.calls.filter(x=>x[0]==="manage_sheet_row").length,1);
 }
 const first=fixture({failFill:true}),initial=await first.execute(command([tentacle]));const rowId=initial.data.rows[0].rowId;assert.ok(rowId);
 const second=fixture({existing:first.rows});const rows=[{...tentacle,recovery:{rowId,before:{...blank}}}];const result=await second.execute(command(rows));assert.equal(result.data.rows[0].status,"recovered");assert.equal(result.data.rows[0].rowId,rowId);assert.equal(second.rows.length,1);assert.equal(second.calls.filter(x=>x[0]==="manage_sheet_row").length,0);
});
test("09D NPC contract refuses arbitrary script/roll fields, duplicate names and fourth row",async()=>{
 const server=await import("../site/batch-contract.mjs");
 for(const rows of [[{...tentacle,fields:{...tentacle.fields,rollbase:"bad"}}],[{...tentacle,fields:{...tentacle.fields,unknown:"bad"}}],[tentacle,{...tentacle,fields:{...tentacle.fields,name:"Tentacle"},aliases:[]}],[tentacle,grapple,...other]]){
  assert.equal(validBatch(rows),false);assert.equal(server.validBatch(rows),false);
 }
});

test("09E3D exposes bounded fill preflight reason and retains the created ID without a retry",async()=>{
 const f=fixture({failFill:true}),r=await f.execute(command([tentacle,grapple]));
 assert.equal(r.data.rows[0].error,"fill:fill_failed:preflight[0]:npc_open_edit_panel");assert.equal(r.data.rows[0].rowId,"row-1");assert.equal(r.data.rows[1].status,"not_attempted");assert.equal(f.rows.length,1);
 const server=await import("../site/batch-contract.mjs");assert.ok(server.validBatchResult(r.data,[tentacle,grapple]));
});


test("10G4 checkbox wins only against noneditable hidden mirrors in its exact NPC row",()=>{
 const base={characterIds:[target.characterId],characterNames:[resolved.identity.characterName],sheetMode:"npc"};
 const checkbox={name:"attr_attack_flag",section:"npcaction",rowId:"row-1",value:{checked:false,value:"1"},control:{tag:"INPUT",type:"checkbox",editable:true,visible:true}};
 const hidden={...checkbox,value:"",control:{tag:"INPUT",type:"hidden",editable:false,visible:false}};
 const selection={section:"npcaction",rowId:"row-1",fields:["attack_flag"]};
 const row=fields=>assemble({...base,fields},resolved,selection).repeated.npcActions.rows[0];
 assert.deepEqual(row([hidden,checkbox,hidden]).fields.attack_flag,checkbox.value);
 assert.deepEqual(row([hidden,checkbox,hidden]).conflicts,[]);
 const ambiguous=row([checkbox,{...checkbox,value:{checked:true,value:"1"}}]);
 assert.equal(ambiguous.fields.attack_flag,null);assert.deepEqual(ambiguous.conflicts,["attack_flag"]);
});
test("10G4 attack activation precedes dependent fields; uncertain native fill reconciles without repeating",async()=>{
 const f=fixture({reportUncertainAfterFill:true}),r=await f.execute(command([tentacle,grapple]));
 assert.equal(r.data.outcome,"complete");assert.equal(r.data.persistenceConfirmed,false);
 assert.equal(f.rows.length,2);assert.deepEqual(f.rows[0].fields,tentacle.fields);
 const writes=f.calls.filter(x=>x[0]==="edit_sheet_fields");
 assert.equal(writes.length,3);assert.deepEqual(writes[0][1].edits.map(e=>e.field),["attack_flag"]);
 assert.ok(writes[1][1].edits.some(e=>e.field==="attack_damage"));
});
