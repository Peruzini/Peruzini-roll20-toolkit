const test=require("node:test"),assert=require("node:assert/strict");
const deviceId="12345678-abcd-1234-abcd-123456789abc",token="a".repeat(64),target={campaignId:"fixture-game",characterId:"fixture-character"},edits=[{section:null,rowId:null,field:"charisma",before:"17",after:"18"}];
async function setup(){
 const {createCommandChannel}=await import("../site/command-channel.mjs");
 let now=1000000,seq=0;
 const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))).toString("hex");
 let state={pairing:null,device:{id:deviceId,tokenHash:hash,lastSeen:now,expiresAt:now+86400000}};
 const channel=createCommandChannel({store:{async transact(owner,fn){const {state:next,result}=fn(state);state=next;return result;}},clock:()=>now,makeId:()=>`12345678-abcd-1234-abcd-${String(++seq).padStart(12,"0")}`});
 return {channel,advance:ms=>{now+=ms;state={...state,device:{...state.device,lastSeen:now}};},state:()=>state};
}
test("unclaimed expiry proves no execution; claimed expiry explicitly uncertain, accepts late response without re-delivery",async()=>{
 const {channel:c,advance}=await setup();
 const first=await c.enqueue("owner",target,edits);
 advance(120000);
 const expired=await c.collect("owner",first.requestId,"write");
 assert.equal(expired.status,"expired_unclaimed");assert.equal(expired.mutationPossible,false);
 assert.equal((await c.poll("owner",deviceId,token)).command,null);
 const second=await c.enqueue("owner",target,edits),{command}=await c.poll("owner",deviceId,token);
 assert.equal(command.requestId,second.requestId);
 advance(120000);
 const uncertain=await c.collect("owner",second.requestId,"write");
 assert.equal(uncertain.status,"expired_claimed");assert.equal(uncertain.mutationPossible,true);
 assert.equal((await c.poll("owner",deviceId,token)).command,null);
 const result={version:command.version,requestId:command.requestId,target,status:"error",data:null,error:"fixture"};
 assert.equal((await c.submit("owner",deviceId,token,result)).accepted,true);
 assert.equal((await c.submit("owner",deviceId,token,result)).duplicate,true);
 assert.deepEqual((await c.collect("owner",second.requestId,"write")).result,result);
 advance(30*60000+1);
 assert.equal((await c.collect("owner",second.requestId,"write")).status,"not_available");
});
test("bounded FIFO does not let retained result block next command",async()=>{
 const {channel:c}=await setup();
 const queue=[];for(let n=0;n<4;n++)queue.push(await c.enqueue("owner",target));
 await assert.rejects(()=>c.enqueue("owner",target),e=>e.code==="command_busy");
 for(const queued of queue){
  const {command}=await c.poll("owner",deviceId,token);assert.equal(command.requestId,queued.requestId);
  assert.equal((await c.poll("owner",deviceId,token)).command,null);
  await c.submit("owner",deviceId,token,{version:command.version,requestId:command.requestId,target,status:"error",data:null,error:"fixture"});
 }
 const summary=await c.status("owner");assert.equal(summary.retained,4);assert.equal(summary.claimed,0);assert.equal(summary.queued,0);
 assert.equal((await c.enqueue("owner",target)).status,"queued");
});

test("explicit receipt reclaims payload, keeps duplicate submission safe and is idempotent",async()=>{
 const {channel:c,advance,state}=await setup();
 const q=await c.enqueue("owner",target),{command}=await c.poll("owner",deviceId,token);
 const result={version:command.version,requestId:q.requestId,target,status:"ok",error:null,data:{schemaVersion:"0.3.0",identity:target,coverage:{status:"partial"},sections:{bio:"x".repeat(120000)},repeated:{}}};
 assert.equal((await c.acknowledge("owner",q.requestId,"a".repeat(64))).status,"not_completed");
 await c.submit("owner",deviceId,token,result);
 const read=await c.collect("owner",q.requestId);
 assert.deepEqual(read.result,result);assert.match(read.receipt,/^[a-f0-9]{64}$/);
 assert.deepEqual(await c.collect("owner",q.requestId),read);
 await assert.rejects(()=>c.acknowledge("owner",q.requestId,"a".repeat(64)),e=>e.code==="invalid_receipt");
 const before=(await c.status("owner")).storageBytes;
 const ack=await c.acknowledge("owner",q.requestId,read.receipt);
 assert.equal(ack.status,"acknowledged");assert.ok(before-(await c.status("owner")).storageBytes>119000);
 assert.equal(state().commands[0].result,undefined);
 assert.deepEqual(await c.collect("owner",q.requestId),ack);
 assert.deepEqual(await c.acknowledge("owner",q.requestId,read.receipt),ack);
 assert.equal((await c.submit("owner",deviceId,token,result)).duplicate,true);
 await assert.rejects(()=>c.submit("owner",deviceId,token,{...result,error:"changed"}),e=>e.code==="invalid_result");
 assert.equal((await c.poll("owner",deviceId,token)).command,null);
 advance(30*60000+1);assert.equal((await c.collect("owner",q.requestId)).status,"not_available");
});
test("small commands fit when full snapshot reserve cannot; acknowledgement restores capacity",async()=>{
 const {channel:c}=await setup();
 let first;
 for(let i=0;i<11;i++){
  const q=await c.enqueue("owner",target),{command}=await c.poll("owner",deviceId,token);
  const result={version:command.version,requestId:q.requestId,target,status:"ok",error:null,data:{schemaVersion:"0.3.0",identity:target,coverage:{status:"partial"},sections:{bio:"x".repeat(123000)},repeated:{}}};
  await c.submit("owner",deviceId,token,result);
  if(!first)first=await c.collect("owner",q.requestId);
 }
 await assert.rejects(()=>c.enqueue("owner",target),e=>e.code==="queue_capacity");
 const row={action:"create",section:"spell-2",rowId:null,anchorField:null,anchorValue:null};
 await c.enqueue("owner",target,null,row);
 assert.equal((await c.status("owner")).reservedBytes,8192);
 await c.enqueue("owner",target,edits);
 assert.ok((await c.status("owner")).reservedBytes<20000);
 await c.acknowledge("owner",first.requestId,first.receipt);
 assert.equal((await c.enqueue("owner",target)).status,"queued");
});
test("uncertain expired mutation cannot be acknowledged as a completed result",async()=>{
 const {channel:c,advance}=await setup();
 const q=await c.enqueue("owner",target,edits);
 await c.poll("owner",deviceId,token);advance(120000);
 assert.equal((await c.acknowledge("owner",q.requestId,"a".repeat(64))).status,"not_completed");
 assert.equal((await c.collect("owner",q.requestId,"write")).mutationPossible,true);
});

test("batch result uses existing write collection, reserve and acknowledges uncertainty",async()=>{
 const {channel:c}=await setup(),rows=[{section:"spell-2",fields:{spellname:"Aid"}},{section:"spell-2",fields:{spellname:"Silence"}}];
 const q=await c.enqueue("owner",target,null,null,null,rows);
 assert.equal((await c.status("owner")).reservedBytes,8192);
 const {command}=await c.poll("owner",deviceId,token);assert.equal(command.type,"create_sheet_rows");assert.deepEqual(command.rows,rows);
 const result={version:command.version,requestId:q.requestId,target,status:"ok",error:null,data:{stage:"native_batch_observed",persistenceConfirmed:false,outcome:"partial",mutationPossible:true,rows:[{index:0,section:"spell-2",rowId:"new-row",status:"uncertain",error:"fill:fill_failed"},{index:1,section:"spell-2",rowId:null,status:"not_attempted",error:null}]}};
 await assert.rejects(()=>c.submit("owner",deviceId,token,{...result,data:{...result.data,mutationPossible:false}}),e=>e.code==="invalid_result");
 assert.equal((await c.submit("owner",deviceId,token,result)).accepted,true);
 const received=await c.collect("owner",q.requestId,"write");assert.deepEqual(received.result,result);
 assert.equal((await c.acknowledge("owner",q.requestId,received.receipt)).mutationPossible,true);
 assert.equal((await c.submit("owner",deviceId,token,result)).duplicate,true);
});

test("stable batch operation ID deduplicates concurrent enqueue, claim, completion and acknowledgment",async()=>{
 const {channel:c,advance}=await setup(),rows=[{section:"spell-2",fields:{spellname:"Aid",spelldescription:"Text"},aliases:["Auxílio"]}],key="12345678-abcd-1234-abcd-abcdef123456";
 const enqueue=(r=rows,t=target)=>c.enqueue("owner",t,null,null,null,r,key);
 const both=await Promise.all([enqueue(),enqueue()]);
 assert.equal(both[0].requestId,key);assert.equal(both[1].requestId,key);assert.equal(both.filter(x=>x.duplicate===true).length,1);
 assert.equal((await c.status("owner")).queued,1);
 const {command}=await c.poll("owner",deviceId,token);assert.equal(command.requestId,key);
 assert.equal((await enqueue()).status,"claimed");
 assert.equal((await c.poll("owner",deviceId,token)).command,null);
 await assert.rejects(()=>enqueue([{...rows[0],fields:{spellname:"Silence"}}]),e=>e.code==="operation_conflict");
 await assert.rejects(()=>enqueue(rows,{...target,characterId:"another"}),e=>e.code==="operation_conflict");
 const result={version:command.version,requestId:key,target,status:"ok",error:null,data:{stage:"native_batch_observed",persistenceConfirmed:false,outcome:"complete",mutationPossible:false,rows:[{index:0,section:"spell-2",rowId:"row-a",status:"filled",error:null}]}};
 await c.submit("owner",deviceId,token,result);assert.equal((await enqueue()).status,"completed");
 const received=await c.collect("owner",key,"write");await c.acknowledge("owner",key,received.receipt);
 assert.equal((await enqueue([{aliases:["Auxílio"],fields:{spelldescription:"Text",spellname:"Aid"},section:"spell-2"}])).status,"acknowledged");
 assert.equal((await c.status("owner")).queued,0);
 assert.equal((await c.submit("owner",deviceId,token,result)).duplicate,true);
 advance(30*60000+1);assert.equal((await c.collect("owner",key,"write")).status,"not_available");
});
test("expired claimed batch cannot be re-enqueued with same operation ID",async()=>{
 const {channel:c,advance}=await setup(),rows=[{section:"spell-2",fields:{spellname:"Aid"}}],key="12345678-abcd-1234-abcd-abcdef123457";
 const enqueue=()=>c.enqueue("owner",target,null,null,null,rows,key);
 await enqueue();await c.poll("owner",deviceId,token);advance(120000);
 const retry=await enqueue();assert.equal(retry.status,"expired_claimed");assert.equal(retry.duplicate,true);assert.equal(retry.mutationPossible,true);
 assert.equal((await c.poll("owner",deviceId,token)).command,null);
});

test("10E1 inventory uses isolated read-only command, validates scope and expires payload with grant",async()=>{const {channel:c,advance}=await setup(),t={campaignId:"21274538",characterId:"journal-authorized"};await assert.rejects(()=>c.enqueue("owner",t),e=>e.code==="invalid_target");await assert.rejects(()=>c.enqueue("owner",target,null,null,null,null,null,true),e=>e.code==="invalid_target");const q=await c.enqueue("owner",t,null,null,null,null,null,true),{command}=await c.poll("owner",deviceId,token);assert.equal(command.type,"read_authorized_journal");assert.equal((await c.collect("owner",q.requestId)).status,"not_available");const data={campaignId:t.campaignId,folderName:"Peruzini NPC",missionFolderName:"A Maldição de Porto Alvor",members:[{characterId:"npc-a",characterName:"Polvo gigante"},{characterId:"white",characterName:"Grande Besta Branca"}],observedAt:command.issuedAt,expiresAt:command.issuedAt+30000};const result={version:command.version,requestId:q.requestId,target:t,status:"ok",data,error:null};await assert.rejects(()=>c.submit("owner",deviceId,token,{...result,data:{...data,members:[{characterId:"white",characterName:" Grande Besta Branca"}]}}),e=>e.code==="invalid_result");await c.submit("owner",deviceId,token,result);const r=await c.collect("owner",q.requestId,"read_authorized_journal");assert.deepEqual(r.result.data,data);advance(30001);assert.equal((await c.collect("owner",q.requestId,"read_authorized_journal")).status,"not_available");});

test("11C tree command has independent target and result schema; legacy inventory and PC reads unaffected",async()=>{
 const {channel:c,advance}=await setup(),t={campaignId:"21274538",characterId:"npc-folder-tree"},query={offset:0,limit:2,snapshot:null};
 await assert.rejects(()=>c.enqueue("owner",t),e=>e.code==="invalid_target");
 await assert.rejects(()=>c.enqueue("owner",target,null,null,null,null,null,false,query),e=>e.code==="invalid_target");
 await assert.rejects(()=>c.enqueue("owner",t,null,null,null,null,null,false,{...query,limit:101}),e=>e.code==="invalid_target");
 const q=await c.enqueue("owner",t,null,null,null,null,null,false,query),{command}=await c.poll("owner",deviceId,token);assert.equal(command.type,"read_npc_folder_tree");assert.deepEqual(command.treeQuery,query);
 const data={campaignId:t.campaignId,rootId:"root",folderName:"Peruzini NPC",snapshot:"a".repeat(64),offset:0,limit:2,total:2,entries:[{kind:"character",id:"npc-a",name:"NPC",parentFolderId:"root"},{kind:"folder",id:"root",name:"Peruzini NPC",parentFolderId:null}],observedAt:command.issuedAt,expiresAt:command.issuedAt+120000};
 const result={version:command.version,requestId:q.requestId,target:t,status:"ok",data,error:null};
 for(const bad of [{...data,offset:1},{...data,entries:[...data.entries,{kind:"folder",id:"extra",name:"Extra",parentFolderId:"root"}]},{...data,expiresAt:data.expiresAt+1}])await assert.rejects(()=>c.submit("owner",deviceId,token,{...result,data:bad}),e=>e.code==="invalid_result");
 await c.submit("owner",deviceId,token,result);assert.equal((await c.collect("owner",q.requestId)).status,"not_available");assert.deepEqual((await c.collect("owner",q.requestId,"read_npc_folder_tree")).result.data,data);advance(120001);assert.equal((await c.collect("owner",q.requestId,"read_npc_folder_tree")).status,"not_available");
});

test("11D journal creation uses dedicated target, idempotent operation ID and exact result",async()=>{
 const {channel:c}=await setup(),t={campaignId:"21274538",characterId:"npc-journal-create"},spec={kind:"npc",parentFolderId:"mission",name:"Capitão"},op="12345678-abcd-1234-abcd-123456789abc";
 await assert.rejects(()=>c.enqueue("owner",t),e=>e.code==="invalid_target");
 await assert.rejects(()=>c.enqueue("owner",t,null,null,null,null,null,false,null,spec),e=>e.code==="invalid_target");
 await assert.rejects(()=>c.enqueue("owner",target,null,null,null,null,op,false,null,spec),e=>e.code==="invalid_target");
 const q=await c.enqueue("owner",t,null,null,null,null,op,false,null,spec);assert.equal(q.requestId,op);
 assert.equal((await c.enqueue("owner",t,null,null,null,null,op,false,null,spec)).duplicate,true);
 await assert.rejects(()=>c.enqueue("owner",t,null,null,null,null,op,false,null,{...spec,name:"Outro"}),e=>e.code==="operation_conflict");
 const {command}=await c.poll("owner",deviceId,token);assert.equal(command.type,"create_npc_journal_entry");assert.deepEqual(command.createSpec,spec);
 const data={stage:"native_journal_creation_observed",kind:"npc",parentFolderId:"mission",entryId:"new",name:"Capitão",npcModeConfirmed:true,persistenceConfirmed:false},result={version:command.version,requestId:q.requestId,target:t,status:"ok",data,error:null};
 for(const bad of [{...data,npcModeConfirmed:false},{...data,parentFolderId:"other"},{...data,entryId:"mission"},{...data,persistenceConfirmed:true}])await assert.rejects(()=>c.submit("owner",deviceId,token,{...result,data:bad}),e=>e.code==="invalid_result");
 await c.submit("owner",deviceId,token,result);assert.equal((await c.collect("owner",q.requestId)).status,"not_available");assert.deepEqual((await c.collect("owner",q.requestId,"write")).result.data,data);
});

test("11E composite command is durable, target-bound and deduplicated; result is strictly validated",async()=>{
 const {channel:c}=await setup(),t={campaignId:"21274538",characterId:"npc-a"},p={fields:{npc_ac:"15"},rows:[{section:"npctrait",fields:{name:"Vigia",description:"Atento"}}]},op="12345678-abcd-1234-abcd-123456789abc";
 await assert.rejects(()=>c.enqueue("owner",target,null,null,null,null,op,false,null,null,p),e=>e.code==="invalid_target");
 await assert.rejects(()=>c.enqueue("owner",t,null,null,null,null,null,false,null,null,p),e=>e.code==="invalid_target");
 const q=await c.enqueue("owner",t,null,null,null,null,op,false,null,null,p);assert.equal(q.requestId,op);assert.equal((await c.enqueue("owner",t,null,null,null,null,op,false,null,null,p)).duplicate,true);
 await assert.rejects(()=>c.enqueue("owner",t,null,null,null,null,op,false,null,null,{...p,fields:{npc_ac:"16"}}),e=>e.code==="operation_conflict");
 const {command}=await c.poll("owner",deviceId,token);assert.equal(command.type,"build_npc_sheet");assert.equal(command.expiresAt-command.issuedAt,240000);
 const data={stage:"native_npc_build_observed",outcome:"complete",persistenceConfirmed:false,scalarCount:1,changedScalars:1,rows:[{index:0,section:"npctrait",rowId:"row-a",status:"created"}]},result={version:command.version,requestId:op,target:t,status:"ok",data,error:null};
 for(const bad of [{...data,scalarCount:2},{...data,persistenceConfirmed:true},{...data,rows:[]}])await assert.rejects(()=>c.submit("owner",deviceId,token,{...result,data:bad}),e=>e.code==="invalid_result");
 await c.submit("owner",deviceId,token,result);assert.equal((await c.collect("owner",op)).status,"not_available");assert.deepEqual((await c.collect("owner",op,"write")).result.data,data);
});

test("11F group queue uses dedicated target, deduplicates and accepts precise partial outcomes",async()=>{
 const {channel:c}=await setup(),t={campaignId:"21274538",characterId:"npc-group"},op="12345678-abcd-1234-abcd-123456789abc",p={models:[{modelId:"guard",spec:{fields:{npc_ac:"14"},rows:[]}}],members:[{kind:"create",modelId:"guard",parentFolderId:"mission",name:"Guarda A"},{kind:"create",modelId:"guard",parentFolderId:"mission",name:"Guarda B"}]};
 await assert.rejects(()=>c.enqueue("owner",t),e=>e.code==="invalid_target");
 await assert.rejects(()=>c.enqueue("owner",target,null,null,null,null,op,false,null,null,null,p),e=>e.code==="invalid_target");
 const q=await c.enqueue("owner",t,null,null,null,null,op,false,null,null,null,p);assert.equal(q.requestId,op);assert.equal((await c.enqueue("owner",t,null,null,null,null,op,false,null,null,null,p)).duplicate,true);
 await assert.rejects(()=>c.enqueue("owner",t,null,null,null,null,op,false,null,null,null,{...p,members:p.members.slice(0,1)}),e=>e.code==="operation_conflict");
 const {command}=await c.poll("owner",deviceId,token);assert.equal(command.type,"manage_npc_group");assert.equal(command.expiresAt-command.issuedAt,240000);
 const data={stage:"native_npc_group_observed",outcome:"partial",persistenceConfirmed:false,mutationPossible:true,members:[{index:0,kind:"create",characterId:"new",status:"uncertain",error:"native_write_failed"},{index:1,kind:"create",characterId:null,status:"not_attempted",error:null}]},result={version:command.version,requestId:op,target:t,status:"ok",data,error:null};
 for(const bad of [{...data,mutationPossible:false},{...data,outcome:"complete"},{...data,members:data.members.slice(0,1)}])await assert.rejects(()=>c.submit("owner",deviceId,token,{...result,data:bad}),e=>e.code==="invalid_result");
 await c.submit("owner",deviceId,token,result);assert.deepEqual((await c.collect("owner",op,"write")).result.data,data);
});
