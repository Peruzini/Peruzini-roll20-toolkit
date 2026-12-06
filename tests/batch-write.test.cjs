const test=require("node:test"),assert=require("node:assert/strict");
const {createBatchWriter}=require("../extension/batch-write.js");
const {validBatch,validBatchResult}=require("../extension/batch-contract.js");
const now=1000000,target={campaignId:"fixture-game",characterId:"fixture-character"},requestId="12345678-abcd-1234-abcd-123456789abc";
const spell=name=>({section:"spell-2",fields:{spellname:name,spellprepared:false,spelldescription:"Fixture"}});
const command=rows=>({version:"r20-bridge-1",type:"create_sheet_rows",requestId,target,rows,issuedAt:now,expiresAt:now+120000});
function setup({existing=[],failCreate=false,failFill=false,conflict=false,readbackMismatch=false,session="grant",missingAnchor=false}={}){
 const records=existing.map(r=>({...r,fields:{...r.fields}})),calls=[];let seq=0;
 const group=s=>s.startsWith("spell-")?"spells":({attack:"attacks",inventory:"equipment",traits:"features",proficiencies:"proficiencies"})[s];
 const reader=async c=>{
  calls.push(["read",c.selection]);const s=c.selection;
  const rows=records.filter(r=>r.sourceSection===s.section&&(!s.rowId||r.rowId===s.rowId)).map(r=>({rowId:r.rowId,sourceSection:r.sourceSection,fields:Object.fromEntries(Object.entries(r.fields).filter(([k])=>s.fields.includes(k))),conflicts:conflict&&s.rowId?["spellprepared"]:[]}));
  return {status:"ok",data:{repeated:{[group(s.section)]:{rows}}}};
 };
 const writer={sessionMarker:async()=>session,execute:async(c,internal)=>{
  calls.push([c.type,c,internal]);assert.equal(internal.session,session);
  if(c.type==="manage_sheet_row"){
   const s=c.rowAction.section,ids=records.filter(r=>r.sourceSection===s).map(r=>r.rowId).sort();
   if(JSON.stringify(ids)!==JSON.stringify(internal.expectedIds))return {status:"error",error:"batch_row_set_changed"};
   if(failCreate)return {status:"error",error:"write_uncertain_read_before_retry:native_row_input:row_change_not_observed"};
   const rowId="row-new-"+(++seq),anchor=require("../extension/batch-contract.js").anchors[s],fields={[anchor]:"",...(s.startsWith("spell-")?{spellprepared:{checked:false,value:"1"},spelldescription:""}:{})};
   if(missingAnchor)delete fields[anchor];
   records.push({rowId,sourceSection:s,fields});return {status:"ok",data:{rowId}};
  }
  if(failFill)return {status:"error",error:"preflight[0]:field_unavailable"};
  for(const e of c.edits){
   const r=records.find(r=>r.rowId===e.rowId&&r.sourceSection===e.section);assert.ok(r);
   if(!readbackMismatch)r.fields[e.field]=e.after;
  }
  return {status:"ok"};
 }};
 return {calls,records,execute:createBatchWriter({writer,readCommand:reader,clock:()=>now})};
}
test("valid batch covers general anchors and rejects duplicate names and forbidden fields",async()=>{
 const valid=[spell("Aid"),{section:"inventory",fields:{itemname:"Rope"}},{section:"attack",fields:{atkname:"Mace"}}];
 assert.ok(validBatch(valid));
 assert.ok(validBatch([{section:"traits",fields:{name:"Feature"}},{section:"proficiencies",fields:{name:"Language"}}]));
 for(const invalid of [[],[spell("Aid"),spell(" aid ")],[{section:"profile",fields:{name:"x"}}],[{section:"spell-2",fields:{spellname:"x",session_token:"x"}}],[{section:"spell-2",fields:{spellname:"x",rollcontent:"x"}}],[{section:"spell-2",fields:{spellname:""}}],[spell("a"),spell("b"),spell("c"),spell("d")]])assert.equal(validBatch(invalid),false);
 const server=await import("../site/batch-contract.mjs");assert.equal(server.validBatch(valid),true);assert.equal(server.validBatch([spell("Aid"),spell(" aid ")]),false);
});
test("creates and fills sequentially, verifies readback, skips existing without editing",async()=>{
 const s=setup({existing:[{rowId:"old",sourceSection:"spell-2",fields:{spellname:"Aid",spelldescription:"Keep"}}]});
 const rows=[spell("aid"),spell("Silence"),{section:"inventory",fields:{itemname:"Rope"}}],r=await s.execute(command(rows));
 assert.equal(r.data.outcome,"complete");assert.equal(r.data.persistenceConfirmed,false);
 assert.deepEqual(r.data.rows.map(x=>x.status),["skipped_existing","filled","filled"]);assert.ok(validBatchResult(r.data,rows));
 assert.equal(s.records[0].fields.spelldescription,"Keep");
 assert.equal(s.calls.filter(c=>c[0]==="manage_sheet_row").length,2);
 assert.equal(s.calls.filter(c=>c[0]==="edit_sheet_fields").length,2);
 assert.equal(s.records[1].fields.spellname,"Silence");
});
test("uncertain creation stops remaining rows and is never retried",async()=>{
 const s=setup({failCreate:true}),rows=[spell("Aid"),spell("Silence")],r=await s.execute(command(rows));
 assert.deepEqual(r.data.rows.map(x=>x.status),["uncertain","not_attempted"]);assert.equal(r.data.mutationPossible,true);
 assert.equal(s.calls.filter(c=>c[0]==="manage_sheet_row").length,1);assert.ok(validBatchResult(r.data,rows));
});
test("known newly created row retained in partial result on field conflict, fill error or readback mismatch",async()=>{
 for(const options of [{conflict:true},{failFill:true},{readbackMismatch:true},{missingAnchor:true}]){
  const s=setup(options),rows=[spell("Aid"),spell("Silence")],r=await s.execute(command(rows));
  assert.equal(r.data.rows[0].rowId,"row-new-1");assert.deepEqual(r.data.rows.map(x=>x.status),["uncertain","not_attempted"]);assert.ok(validBatchResult(r.data,rows));
 }
});
test("no session and blank existing row block mutation",async()=>{
 for(const options of [{session:null},{existing:[{rowId:"blank",sourceSection:"spell-2",fields:{spellname:""}}]}]){
  const s=setup(options),rows=[spell("Aid")],r=await s.execute(command(rows));assert.equal(r.data.rows[0].status,"blocked");assert.equal(r.data.mutationPossible,false);assert.equal(s.calls.filter(c=>c[0]==="manage_sheet_row").length,0);
 }
});
test("result rejects fabricated continuation after a stopped row",()=>{
 const rows=[spell("Aid"),spell("Silence")],d={stage:"native_batch_observed",persistenceConfirmed:false,outcome:"partial",mutationPossible:true,rows:[{index:0,section:"spell-2",rowId:null,status:"uncertain",error:"create_failed"},{index:1,section:"spell-2",rowId:"new",status:"filled",error:null}]};
 assert.equal(validBatchResult(d,rows),false);
});

test("explicit PT/EN aliases match accents and bilingual names without rewriting existing rows",async()=>{
 for(const name of ["Auxílio","AUXILIO","Auxílio (Aid)","Aid (Auxílio)"]){
  const s=setup({existing:[{rowId:"old",sourceSection:"spell-2",fields:{spellname:name,spelldescription:"Preserve"}}]});
  const rows=[{...spell("Aid"),aliases:["Auxílio"]}],r=await s.execute(command(rows));
  assert.equal(r.data.rows[0].status,"skipped_existing");assert.equal(r.data.rows[0].rowId,"old");
  assert.equal(s.calls.filter(c=>c[0]==="manage_sheet_row"||c[0]==="edit_sheet_fields").length,0);
  assert.equal(s.records[0].fields.spelldescription,"Preserve");
 }
 const rows=[{...spell("Aid"),aliases:["Auxílio"]},spell("Auxilio")];
 assert.equal(validBatch(rows),false);
 assert.equal(require("../extension/batch-contract.js").matchesName({...spell("Aid"),aliases:["Auxílio"]},"Aid (variant)"),false);
});
test("alias ambiguity blocks all following mutations",async()=>{
 const s=setup({existing:[{rowId:"en",sourceSection:"spell-2",fields:{spellname:"Aid"}},{rowId:"pt",sourceSection:"spell-2",fields:{spellname:"Auxílio"}}]});
 const rows=[{...spell("Aid"),aliases:["Auxílio"]},spell("Silence")],r=await s.execute(command(rows));
 assert.deepEqual(r.data.rows.map(x=>x.status),["blocked","not_attempted"]);assert.equal(s.calls.filter(c=>c[0]==="manage_sheet_row").length,0);
});
test("recovers exact blank or named row without creating another",async()=>{
 for(const name of ["","Aid","Auxílio"]){
  const before={spellname:name,spellprepared:false,spelldescription:""};
  const s=setup({existing:[{rowId:"partial",sourceSection:"spell-2",fields:{...before,unrequested:"keep"}}]});
  const rows=[{...spell("Aid"),aliases:["Auxílio"],recovery:{rowId:"partial",before}}],r=await s.execute(command(rows));
  assert.ok(validBatch(rows));assert.equal(r.data.rows[0].status,"recovered");assert.equal(r.data.rows[0].rowId,"partial");assert.ok(validBatchResult(r.data,rows));
  assert.equal(s.calls.filter(c=>c[0]==="manage_sheet_row").length,0);
  assert.equal(s.records.length,1);assert.equal(s.records[0].fields.spellname,"Aid");assert.equal(s.records[0].fields.spelldescription,"Fixture");assert.equal(s.records[0].fields.unrequested,"keep");
 }
});
test("recovery refuses stale field values, unrelated anchors and duplicate destination",async()=>{
 const before={spellname:"",spellprepared:false,spelldescription:""};
 const rows=[{...spell("Aid"),aliases:["Auxílio"],recovery:{rowId:"partial",before}}];
 for(const existing of [
  [{rowId:"partial",sourceSection:"spell-2",fields:{...before,spelldescription:"changed"}}],
  [{rowId:"partial",sourceSection:"spell-2",fields:{...before,spellname:"Silence"}}],
  [{rowId:"partial",sourceSection:"spell-2",fields:before},{rowId:"other",sourceSection:"spell-2",fields:{spellname:"Auxílio"}}],
  []
 ]){
  const s=setup({existing}),r=await s.execute(command(rows));
  assert.equal(r.data.rows[0].status,"blocked");assert.ok(validBatchResult(r.data,rows));
  assert.equal(s.calls.filter(c=>c[0]==="manage_sheet_row"||c[0]==="edit_sheet_fields").length,0);
 }
 assert.equal(validBatch([{...rows[0],recovery:{rowId:"partial",before:{...before,spellname:"Silence"}}}]),false);
 assert.equal(validBatch([{...rows[0],recovery:{rowId:"partial",before:{spellname:""}}}]),false);
});
test("recovery fill failure is uncertain and does not replay",async()=>{
 const before={spellname:"",spellprepared:false,spelldescription:""},s=setup({failFill:true,existing:[{rowId:"partial",sourceSection:"spell-2",fields:before}]});
 const rows=[{...spell("Aid"),recovery:{rowId:"partial",before}},spell("Silence")],r=await s.execute(command(rows));
 assert.deepEqual(r.data.rows.map(x=>x.status),["uncertain","not_attempted"]);assert.equal(r.data.rows[0].rowId,"partial");assert.ok(validBatchResult(r.data,rows));
 assert.equal(s.calls.filter(c=>c[0]==="manage_sheet_row").length,0);assert.equal(s.calls.filter(c=>c[0]==="edit_sheet_fields").length,1);
});
test("server and extension agree on alias and recovery contract",async()=>{
 const server=await import("../site/batch-contract.mjs"),ext=require("../extension/batch-contract.js");
 const row={...spell("Aid"),aliases:["Auxílio"],recovery:{rowId:"partial",before:{spellname:"",spellprepared:false,spelldescription:""}}};
 for(const rows of [[row],[row,{...spell("Silence"),recovery:{rowId:"partial",before:{spellname:"",spellprepared:false,spelldescription:""}}}],[row,spell("Auxilio")],[{...row,aliases:["Auxílio","Auxilio"]}],[{...row,aliases:[null]}]])assert.equal(server.validBatch(rows),ext.validBatch(rows));
});
