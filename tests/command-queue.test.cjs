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
