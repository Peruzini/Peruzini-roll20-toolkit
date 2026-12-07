const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {createClient}=require("../extension/bridge-client.js");
const {createAgent}=require("../extension/bridge-agent.js");
const {build}=require("../tools/build-sites-toolkit.cjs");
const origin="https://fixture.chatgpt.site",now=1000000,deviceId="12345678-abcd-1234-abcd-123456789abc",credential={deviceId,token:"a".repeat(64),expiresAt:now+86400000};
test("direct session transport uses include for POST and never follows redirect",async()=>{
 const calls=[];const client=createClient({origin,clock:()=>now,credentials:"include",fetcher:async(url,options)=>{calls.push([url,options]);return Response.json(url.endsWith("/pair")?credential:{connected:true,expiresAt:credential.expiresAt});}});
 assert.deepEqual(await client.pair("b".repeat(64)),credential);await client.heartbeat(credential);
 assert.equal(calls.length,2);for(const [url,o] of calls){assert.ok(url.startsWith(origin+"/api/bridge/v1/"));assert.equal(o.method,"POST");assert.equal(o.credentials,"include");assert.equal(o.redirect,"error");}
 assert.equal(calls[0][1].headers.Authorization,undefined);assert.equal(calls[1][1].headers.Authorization,"Bearer "+credential.token);
});
test("authenticated transport restricted to Sites origin",()=>assert.throws(()=>createClient({origin:"https://example.test",credentials:"include"})));
test("gateway rejection does not destroy credential",async()=>{
 const db={};const api={storage:{local:{async get(k){return {[k]:db[k]}},async set(o){Object.assign(db,o)},async remove(k){delete db[k]},async setAccessLevel(){}}},alarms:{async create(){},async clear(){}}};
 let reject=false;const client={async pair(){return credential},async heartbeat(){if(reject)throw Object.assign(Error("401"),{status:401});return {connected:true}}};
 const agent=createAgent({chromeApi:api,client,clock:()=>now});
 assert.equal((await agent.pair("b".repeat(64))).state,"connected");reject=true;assert.equal((await agent.heartbeat()).state,"authentication_required");assert.equal((await agent.localStatus()).state,"paired");
 reject=false;assert.equal((await agent.heartbeat()).state,"connected");assert.equal((await agent.disconnect()).state,"unpaired");
});
test("packaged main extension has exact optional origin, scripts and no origin in source manifest",()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),"r20-toolkit-"));try{const out=build(origin,path.join(temp,"toolkit"));const m=JSON.parse(fs.readFileSync(path.join(out,"manifest.json")));
 assert.equal(m.version,"0.13.47");assert.equal(m.minimum_chrome_version,"120");assert.ok(m.permissions.includes("storage")&&m.permissions.includes("alarms")&&m.permissions.includes("debugger"));assert.ok(m.optional_host_permissions.includes(origin+"/*"));assert.ok(m.optional_host_permissions.includes("https://app.roll20.net/*"));assert.equal(m.optional_host_permissions.length,2);
 assert.match(fs.readFileSync(path.join(out,"service-worker.js"),"utf8"),/importScripts\("bridge-runtime\.js"\)/);assert.ok(fs.existsSync(path.join(out,"bridge-pump.js")));assert.match(fs.readFileSync(path.join(out,"sidepanel.html"),"utf8"),/id="bridgePair"/);assert.match(fs.readFileSync(path.join(out,"sidepanel.html"),"utf8"),/id="bridgeJournalPreview"/);assert.ok(fs.existsSync(path.join(out,"journal-scope.js")));assert.ok(fs.existsSync(path.join(out,"journal-navigator.js")));assert.ok(fs.existsSync(path.join(out,"journal-batch.js")));assert.ok(fs.existsSync(path.join(out,"operation-router.js")));assert.ok(fs.existsSync(path.join(out,"npc-folder-policy.js")));assert.ok(fs.existsSync(path.join(out,"npc-journal-create.js")));assert.ok(fs.existsSync(path.join(out,"npc-menu-diagnostic.js")));assert.match(fs.readFileSync(path.join(out,"sidepanel.html"),"utf8"),/id="bridgeNpcMenuDiagnostic"/);assert.match(fs.readFileSync(path.join(out,"sidepanel.html"),"utf8"),/id="bridgeNpcPartialApprove"/);assert.ok(fs.existsSync(path.join(out,"npc-build-contract.js")));assert.ok(fs.existsSync(path.join(out,"npc-build.js")));assert.ok(fs.existsSync(path.join(out,"npc-group.js")));assert.ok(fs.existsSync(path.join(out,"npc-group-contract.js")));assert.match(fs.readFileSync(path.join(out,"sidepanel.html"),"utf8"),/id="bridgeNpcFolderToggle"/);assert.match(fs.readFileSync(path.join(out,"bridge-runtime.js"),"utf8"),/importScripts\([^\n]*"operation-router\.js"[^\n]*"journal-batch\.js"/);assert.match(fs.readFileSync(path.join(out,"sidepanel.html"),"utf8"),/id="bridgeJournalApprove"/);assert.match(fs.readFileSync(path.join(out,"sidepanel.html"),"utf8"),/id="bridgeJournalAdopt"/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
