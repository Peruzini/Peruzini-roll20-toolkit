const test=require("node:test"),assert=require("node:assert/strict");
const core=import("../site/pairing-core.mjs");
const routes=import("../site/pairing-routes.mjs");
const {createClient}=require("../extension/bridge-client.js");
const origin="https://site.example.test",owner="fixture-owner",id="12345678-abcd-1234-abcd-123456789abc";
async function setup(){
 let now=1000000,n=0;const records=new Map();
 const store={async transact(key,update){const next=update(records.get(key));records.set(key,next.state);return next.result;}};
 const p=(await core).createPairing({store,clock:()=>now,makeToken:()=>String(++n).padStart(64,"0"),makeId:()=>id});
 const handle=(await routes).createPairingRoutes({pairing:p,deviceOwner:owner,siteOrigin:origin,ownerForRequest:r=>r.headers.get("x-fixture-auth")==="yes"?owner:null});
 const client=createClient({origin,clock:()=>now,fetcher:(url,opts)=>handle(new Request(url,opts))});
 const admin=(action,auth="yes",source=origin)=>handle(new Request(origin+"/api/bridge/v1/"+action,{method:"POST",headers:{"Content-Type":"application/json","Origin":source,"x-fixture-auth":auth},body:"{}"}));
 return {p,client,admin,records,setTime:x=>{now=x},now:()=>now};
}
test("missing store is not replaced by memory",async()=>{const {createPairing}=await core;assert.throws(()=>createPairing({}),/storage_unavailable/);});
test("admin issuance requires owner and same origin",async()=>{const s=await setup();assert.equal((await s.admin("issue","no")).status,403);assert.equal((await s.admin("issue","yes","https://other.example")).status,403);});
test("pairing, genuine heartbeat and expiry end-to-end",async()=>{const s=await setup(),code=(await (await s.admin("issue")).json()).code;const p=await s.client.pair(code);assert.equal((await s.p.status(owner)).extensao_chrome,"desconectada");await s.client.heartbeat(p);assert.equal((await s.p.status(owner)).extensao_chrome,"conectada");s.setTime(s.now()+90001);assert.equal((await s.p.status(owner)).extensao_chrome,"desconectada");});
test("pairing code is single use even in concurrent redemption",async()=>{const s=await setup(),{code}=await s.p.issue(owner);const r=await Promise.allSettled([s.client.pair(code),s.client.pair(code)]);assert.equal(r.filter(x=>x.status==="fulfilled").length,1);});
test("expired code cannot be redeemed",async()=>{const s=await setup(),{code}=await s.p.issue(owner);s.setTime(s.now()+300000);await assert.rejects(()=>s.client.pair(code));});
test("device token is scoped to owner, stored hashed and revocable",async()=>{const s=await setup(),{code}=await s.p.issue(owner),p=await s.client.pair(code);assert.equal(JSON.stringify(s.records.get(owner)).includes(p.token),false);assert.equal(JSON.stringify(s.records.get(owner)).includes(code),false);await assert.rejects(()=>s.p.heartbeat("other-owner",p.deviceId,p.token));await s.admin("revoke");await assert.rejects(()=>s.client.heartbeat(p));});
test("invalid token and expired device are rejected",async()=>{const s=await setup(),{code}=await s.p.issue(owner),p=await s.client.pair(code);await assert.rejects(()=>s.client.heartbeat({...p,token:"a".repeat(64)}));s.setTime(p.expiresAt);await assert.rejects(()=>s.client.heartbeat(p));});
test("new pair revokes previous credential",async()=>{const s=await setup(),p=await s.client.pair((await s.p.issue(owner)).code);await s.client.pair((await s.p.issue(owner)).code);await assert.rejects(()=>s.client.heartbeat(p));});
test("client refuses insecure origins and path-bearing origins",()=>{for(const url of ["http://example.test","https://example.test/a","https://user:pass@example.test"])assert.throws(()=>createClient({origin:url}));});
