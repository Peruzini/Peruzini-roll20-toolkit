const test=require("node:test"),assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite"),{readFileSync}=require("node:fs"),{join}=require("node:path");
const {createClient}=require("../extension/bridge-client.js");
const {createPump,KEY}=require("../extension/bridge-pump.js");
const {createReader}=require("../extension/bridge-read.js");
const {createBatchWriter}=require("../extension/batch-write.js");
const {assemble}=require("../extension/exporter.js");
const {anchors}=require("../extension/batch-contract.js");
const origin="https://fixture.chatgpt.site",identity={"oai-authenticated-user-id":"fixture-owner","oai-authenticated-user-email":"owner@example.test"};
const target={campaignId:"fixture-campaign",characterId:"fixture-character"};
const resolved={status:"identified-candidate",identity:{...target,characterName:"Synthetic fixture"}};
const op=n=>"12345678-abcd-1234-abcd-"+String(n).padStart(12,"0");
const size=o=>Buffer.byteLength(JSON.stringify(o));
function database(t){
 const sqlite=new DatabaseSync(":memory:");sqlite.exec(readFileSync(join(__dirname,"../drizzle/0000_pairing.sql"),"utf8"));t.after(()=>sqlite.close());
 return {prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...args){return {async first(){return stmt.get(...args)??null},async run(){return {meta:{changes:stmt.run(...args).changes}}}}}}}};
}
async function fixture(t){
 const {default:server}=await import("../site/status-worker.mjs");
 const env={DB:database(t),ROLL20_OWNER_EMAIL:"owner@example.test",ROLL20_SITE_ORIGIN:origin};
 const post=async(path,body,headers=identity)=>server.fetch(new Request(origin+path,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)}),env);
 const mcp=async(name,args={},headers=identity)=>{const response=await post("/mcp",{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}},headers);assert.equal(response.status,200);return (await response.json());};
 const call=async(name,args={})=>{const x=await mcp(name,args);assert.equal(x.error,undefined,JSON.stringify(x.error));assert.notEqual(x.result.isError,true,JSON.stringify(x.result));return x.result.structuredContent};
 const issued=await post("/api/bridge/v1/issue",{}, {...identity,Origin:origin});assert.equal(issued.status,200);
 const {code}=await issued.json();
 let failure=null,requests=0,submissions=0;
 const client=createClient({origin,credentials:"include",fetcher:async(url,options)=>{
  const path=new URL(url).pathname;requests++;
  if(path.endsWith("command-result")){submissions++;if(failure==="before"){failure=null;throw Error("network before acceptance");}}
  const response=await server.fetch(new Request(url,{...options,headers:{...options.headers,...identity}}),env);
  if(path.endsWith("command-result")&&failure==="after"){failure=null;assert.equal(response.status,200);throw Error("response lost after acceptance");}
  return response;
 }});
 const credential=await client.pair(code);await client.heartbeat(credential);
 let seq=0,creates=0,edits=0,executions=0,failFill=false,enabled=true;
 const records=[{section:"spell-2",rowId:"old-aid",fields:{spellname:"Auxílio (Aid)",spelldescription:"preserve"}},{section:"spell-2",rowId:"old-partial",fields:{spellname:"Incomplete",spelldescription:"",spellprepared:false}}];
 const session={};const tab={id:1,windowId:1,url:"https://app.roll20.net/editor/"};
 const chromeApi={storage:{session:{async get(k){return {[k]:session[k]}},async set(v){Object.assign(session,v)},async remove(k){delete session[k]}}},permissions:{contains:async()=>true},tabs:{query:async()=>[tab],get:async()=>tab}};
 const readCommand=createReader({chromeApi,enabled:async()=>enabled,identity:{targetMatches:(_r,t)=>t.campaignId===target.campaignId&&t.characterId===target.characterId},reader:{scan:async()=>({resolved}),read:async(_tab,_first,check,selection)=>{
  await check();const fields=[{name:"attr_backstory",value:"x".repeat(100000)},...records.flatMap(r=>Object.entries(r.fields).map(([k,value])=>({name:"attr_"+k,section:r.section,rowId:r.rowId,value})))];
  return assemble({characterIds:[target.characterId],characterNames:[resolved.identity.characterName],fields},resolved,selection);
 }}});
 // Synthetic native-input boundary. Production reader, exporter, batch logic, pump, client,
 // MCP routes, command channel and SQLite CAS store are exercised without a browser.
 const writer={sessionMarker:async t=>enabled&&t.characterId===target.characterId?"grant":null,execute:async(c,guard)=>{
  assert.equal(guard.session,"grant");
  if(c.type==="manage_sheet_row"){
   const section=c.rowAction.section;
   assert.deepEqual(records.filter(r=>r.section===section).map(r=>r.rowId).sort(),guard.expectedIds);
   const rowId="new-"+(++seq);records.push({section,rowId,fields:{[anchors[section]]:"",...(section.startsWith("spell-")?{spelldescription:"",spellprepared:false}:{})}});creates++;
   return {status:"ok",data:{rowId}};
  }
  if(failFill){failFill=false;return {status:"error",error:"write_uncertain_read_before_retry"};}
  for(const e of c.edits){const row=records.find(r=>r.rowId===e.rowId&&r.section===e.section);assert.ok(row);assert.equal(row.fields[e.field],e.before);row.fields[e.field]=e.after;edits++;}
  return {status:"ok"};
 }};
 const batch=createBatchWriter({writer,readCommand});
 // Keep each pump cycle bounded without sleeping through real idle long polls.
 const buildPump=()=>{let virtual=Date.now();return createPump({chromeApi,client:{poll:async(p)=>{const c=await client.poll(p,0);if(!c)virtual+=10000;return c},submit:client.submit},enabled:async()=>enabled,credentialCurrent:async()=>true,clock:()=>virtual,budgetMs:5000,sleep:async ms=>{virtual+=ms},execute:async c=>{executions++;return c.type==="create_sheet_rows"?batch(c):readCommand(c)}})};
 const collect=(q,write=false)=>call(write?"obter_resultado_escrita":"obter_leitura_ficha",{requestId:q.requestId});
 const ack=r=>call("confirmar_consumo_resultado",{requestId:r.requestId,receipt:r.receipt});
 return {call,mcp,client,credential,records,session,buildPump,collect,ack,fail:x=>failure=x,failNextFill:()=>failFill=true,stats:()=>({creates,edits,executions,requests,submissions})};
}
test("08F integrated: selective read, alias skip, creation, explicit recovery, lost response and consumption",async t=>{
 const f=await fixture(t),status=()=>f.call("status_conexao"),selection={section:"spell-2",fields:["spellname","spelldescription","spellprepared"]};
 const full=await f.call("solicitar_leitura_ficha",target);await f.buildPump().start(f.credential);const fullResult=await f.collect(full);assert.equal(fullResult.result.status,"ok");
 const selective=await f.call("solicitar_leitura_ficha",{...target,selection});await f.buildPump().start(f.credential);const selected=await f.collect(selective);
 assert.equal(selected.result.status,"ok");assert.deepEqual(selected.result.data.coverage.selection,selection);assert.deepEqual(Object.keys(selected.result.data.repeated),["spells"]);assert.deepEqual(selected.result.data.sections,{});
 const fullBytes=size(fullResult.result.data),selectiveBytes=size(selected.result.data);assert.ok(selectiveBytes<fullBytes/20);t.diagnostic("08F_PAYLOAD "+JSON.stringify({fullBytes,selectiveBytes}));
 await f.ack(fullResult);await f.ack(selected);
 const rows=[{section:"spell-2",fields:{spellname:"Aid"},aliases:["Auxílio"]},{section:"spell-2",fields:{spellname:"Silence",spelldescription:"Fixture",spellprepared:false}},{section:"spell-2",fields:{spellname:"Incomplete",spelldescription:"Restored"},recovery:{rowId:"old-partial",before:{spellname:"Incomplete",spelldescription:""}}}];
 const args={...target,rows,operationId:op(1)},q=await f.call("criar_registros_em_lote",args);
 const retry=await f.call("criar_registros_em_lote",args);assert.equal(retry.duplicate,true);
 f.fail("after");await f.buildPump().start(f.credential);assert.ok(f.session[KEY]);
 const r=await f.collect(q,true);assert.equal(r.result.data.outcome,"complete");assert.deepEqual(r.result.data.rows.map(x=>x.status),["skipped_existing","filled","recovered"]);
 assert.equal(f.records.find(x=>x.rowId==="old-aid").fields.spelldescription,"preserve");assert.equal(f.records.find(x=>x.rowId==="old-partial").fields.spelldescription,"Restored");
 const before=(await status()).fila.storageBytes;await f.ack(r);const after=(await status()).fila.storageBytes;assert.ok(after<before);
 const exec=f.stats().executions;await f.buildPump().start(f.credential);assert.equal(f.stats().executions,exec);assert.equal(f.session[KEY],undefined);assert.equal(f.stats().creates,1);
 assert.equal((await f.call("criar_registros_em_lote",args)).status,"acknowledged");
 assert.equal((await f.mcp("criar_registros_em_lote",{...args,rows:[{section:"spell-2",fields:{spellname:"Changed"}}]})).result.structuredContent.reason,"operation_conflict");
 t.diagnostic("08F_FLOW "+JSON.stringify({...f.stats(),beforeAck:before,afterAck:after}));
});
test("08F recovery across transport failure",async t=>{
 const f=await fixture(t),rows=[{section:"spell-2",fields:{spellname:"New spell",spelldescription:"Verified"}},{section:"spell-2",fields:{spellname:"Do not create"}}],args={...target,rows,operationId:op(2)};
 f.failNextFill();f.fail("before");const q=await f.call("criar_registros_em_lote",args);await f.buildPump().start(f.credential);assert.ok(f.session[KEY]);assert.equal((await f.collect(q,true)).status,"claimed");
 assert.equal((await f.call("criar_registros_em_lote",args)).status,"claimed");
 const exec=f.stats().executions;await f.buildPump().start(f.credential);assert.equal(f.stats().executions,exec);
 const r=await f.collect(q,true);assert.deepEqual(r.result.data.rows.map(x=>x.status),["uncertain","not_attempted"]);assert.equal(r.result.data.mutationPossible,true);
 const rowId=r.result.data.rows[0].rowId;assert.ok(rowId);assert.equal((await f.ack(r)).mutationPossible,true);
 const check=await f.call("solicitar_leitura_ficha",{...target,selection:{section:"spell-2",rowId,fields:["spellname","spelldescription"]}});await f.buildPump().start(f.credential);
 const read=await f.collect(check),before=read.result.data.repeated.spells.rows[0].fields;assert.equal(before.spellname,"");await f.ack(read);
 const recovery=await f.call("criar_registros_em_lote",{...target,operationId:op(3),rows:[{...rows[0],recovery:{rowId,before}}]});await f.buildPump().start(f.credential);
 const done=await f.collect(recovery,true);assert.equal(done.result.data.rows[0].status,"recovered");assert.equal(done.result.data.rows[0].rowId,rowId);await f.ack(done);
 assert.equal(f.stats().creates,1);assert.equal(f.records.find(x=>x.rowId===rowId).fields.spellname,"New spell");
 assert.equal(f.records.some(x=>x.fields.spellname==="Do not create"),false);
});
test("08F load: 150 snapshots of 120 KB with explicit consumption on SQLite",async t=>{
 const {createD1Store}=await import("../site/pairing-d1.mjs"),{createCommandChannel}=await import("../site/command-channel.mjs");
 const store=createD1Store(database(t)),now=1000000,deviceId=op(900),token="a".repeat(64),tokenHash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))).toString("hex");
 await store.transact("owner",()=>({state:{pairing:null,device:{id:deviceId,tokenHash,lastSeen:now,expiresAt:now+86400000}},result:true}));
 let seq=0;const channel=createCommandChannel({store,clock:()=>now,makeId:()=>op(++seq)});
 let peak=0,total=0;
 for(let i=0;i<150;i++){
  const q=await channel.enqueue("owner",target),{command}=await channel.poll("owner",deviceId,token);
  const result={version:command.version,requestId:q.requestId,target,status:"ok",error:null,data:{schemaVersion:"0.3.0",identity:target,coverage:{status:"partial"},sections:{biography:{backstory:"x".repeat(120000)}},repeated:{}}};
  total+=size(result);await channel.submit("owner",deviceId,token,result);const status=await channel.status("owner");peak=Math.max(peak,status.storageBytes);assert.ok(status.storageBytes<=status.storageLimitBytes);
  const received=await channel.collect("owner",q.requestId);assert.equal((await channel.acknowledge("owner",q.requestId,received.receipt)).status,"acknowledged");
 }
 const status=await channel.status("owner");assert.equal(status.acknowledged,150);assert.equal(status.retained,0);assert.equal(status.queued,0);assert.ok(peak<250000);assert.ok(total>18000000);
 t.diagnostic("08F_LOAD "+JSON.stringify({cycles:150,totalBytes:total,peakBytes:peak,finalBytes:status.storageBytes,acknowledged:status.acknowledged}));
});
