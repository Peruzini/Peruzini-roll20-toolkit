const test=require("node:test"),assert=require("node:assert/strict"),{createDiagnostic}=require("../extension/npc-menu-diagnostic.js");
function fixture({focused=true,grant=true,changed=false}={}){
 const calls=[],ctx={rootId:"root",context:{tabId:1,windowId:2,url:"https://app.roll20.net/editor/"}};
 const policy={diagnosticContext:async()=>grant?ctx:null,diagnosticCurrent:async()=>true};
 const chromeApi={tabs:{get:async()=>({active:true,windowId:2,url:ctx.context.url})},windows:{get:async()=>({focused})},scripting:{executeScript:async({args})=>{const s=args[1];calls.push(s);return [{frameId:0,result:s==="collect"?{state:"observed",events:[{trusted:true}],controls:[]}:s==="stop"?{state:"stopped"}:{state:"ready",x:changed&&s==="pointer"?41:40,y:50}}]}},debugger:{attach:async()=>calls.push("attach"),detach:async()=>calls.push("detach"),sendCommand:async(_t,m,p)=>{assert.equal(m,"Input.dispatchMouseEvent");assert.equal(p.button,"right");calls.push(p.type)}}};
 return {run:createDiagnostic({chromeApi,policy,sleep:async()=>{},nonce:()=>"test"}),calls};
}
test("11G4C diagnostic observes one native right click and never dispatches a creation click",async()=>{const f=fixture(),r=await f.run();assert.equal(r.state,"menu_diagnostic_observed");assert.deepEqual(f.calls,["start","attach","pointer","mousePressed","mouseReleased","collect","stop","detach"]);});
test("11G4C diagnostic refuses missing grant, unfocused window or moved pointer",async()=>{for(const opts of [{grant:false},{focused:false},{changed:true}]){const f=fixture(opts),r=await f.run();assert.equal(r.state,"menu_diagnostic_blocked");assert.ok(!f.calls.includes("mousePressed"));if(opts.grant===false)assert.deepEqual(f.calls,[]);}});

test("11G4N pending input uses passive naming inspection, never clicks, attaches or clears flight",async()=>{
 const ctx={rootId:"root",requestId:"pending",context:{tabId:1,windowId:2,url:"https://app.roll20.net/editor/"}},calls=[];
 const policy={flight:async()=>({kind:"journal_creation",phase:"input_possible"}),pendingNamingContext:async()=>ctx,pendingNamingCurrent:async()=>true};
 const chromeApi={tabs:{get:async()=>({active:true,windowId:2,url:ctx.context.url})},scripting:{executeScript:async o=>{calls.push(o);return [{frameId:0,result:{state:"naming_diagnostic_observed"}}]}}};
 const r=await createDiagnostic({chromeApi,policy})();assert.equal(r.state,"naming_diagnostic_observed");assert.equal(calls.length,1);assert.equal(calls[0].func.name,"observeNaming");assert.equal(calls[0].world,"MAIN");assert.deepEqual(calls[0].args,[{rootId:"root",requestId:"pending"}]);
});
test("11G4N pending operation without validated context cannot fall through to click diagnostic",async()=>{
 const policy={flight:async()=>({kind:"journal_creation",phase:"input_possible"}),pendingNamingContext:async()=>null};const r=await createDiagnostic({chromeApi:{},policy})();assert.equal(r.reason,"pending_scope_unverified");
});

test("11G4P retained evidence works without original browser context, without any input",async()=>{
 const evidence={state:"naming_evidence_retained",requestId:"pending",evidence:{failure:{report:{state:"captured"}}}};
 const policy={flight:async()=>({kind:"journal_creation",phase:"input_possible"}),readCreationEvidence:async()=>evidence,pendingNamingContext:async()=>{throw Error("must not inspect live page")}};
 assert.deepEqual(await createDiagnostic({chromeApi:{},policy})(),evidence);
});

test("11G5A9 retained mode failure inspects exact checkpoint iframe without clicks or clearing the flight",async()=>{
 const stored={state:"naming_evidence_retained",requestId:"pending",evidence:{failure:{report:{stage:"mode"}}}},ctx={rootId:"root",requestId:"pending",context:{tabId:1,windowId:2,url:"https://app.roll20.net/editor/"}},i={campaignId:"21274538",characterId:"new",characterName:"Final",frameId:4,frameName:"frame",sheetMode:"pc"};
 for(const changed of [false,true]){
 let scans=0,injects=0;
 const policy={flight:async()=>({kind:"journal_creation",phase:"input_possible"}),readCreationEvidence:async()=>stored,pendingNamingContext:async()=>ctx,partialStatus:async()=>({state:"npc_partial_ready",entryId:"new",name:"Final"}),pendingNamingCurrent:async()=>true};
 const reader={scan:async()=>({resolved:{identity:{...i,frameId:++scans===2&&changed?5:4}}})},identity={targetMatches:(r,t)=>r.identity.characterId===t.characterId&&r.identity.campaignId===t.campaignId},modeInspector=()=>{};
 const chromeApi={tabs:{get:async()=>({active:true,windowId:2,url:ctx.context.url})},scripting:{executeScript:async o=>{injects++;assert.deepEqual(o.target,{tabId:1,frameIds:[4]});assert.deepEqual(o.args,[i,true]);assert.equal(o.func,modeInspector);return [{frameId:4,result:{state:"npc_mode_diagnostic_observed"}}]}}};
 const r=await createDiagnostic({chromeApi,policy,reader,identity,modeInspector})();assert.equal(r.modeDiagnostic.state,changed?"npc_mode_diagnostic_blocked":"npc_mode_diagnostic_observed");assert.equal(injects,1);
 }
});

test("11G5A13 passive diagnostic exposes mapping and focus without input",async()=>{const stored={state:"naming_evidence_retained",requestId:"pending",evidence:{failure:{report:{stage:"mode"}}}},ctx={rootId:"root",requestId:"pending",context:{tabId:1,windowId:2,url:"https://app.roll20.net/editor/"}},i={characterId:"new",characterName:"Final",frameId:4,frameName:"frame",sheetMode:"pc"};const modeInspector=()=>{},frameInspector=()=>{},pointer={x:10,y:20,width:800,height:600};const policy={flight:async()=>({kind:"journal_creation",phase:"input_possible"}),readCreationEvidence:async()=>stored,pendingNamingContext:async()=>ctx,partialStatus:async()=>({state:"npc_partial_ready",entryId:"new",name:"Final"}),pendingNamingCurrent:async()=>true};const chromeApi={tabs:{get:async()=>({...ctx.context,active:true})},windows:{get:async()=>({focused:false})},permissions:{contains:async()=>true},scripting:{executeScript:async o=>[{frameId:o.target.frameIds[0],result:o.func===modeInspector?{state:"npc_mode_diagnostic_observed",initializationState:"uninitialized",pointer}:{state:"blocked",reason:"mode_viewport_mismatch"}}]}};const r=await createDiagnostic({chromeApi,policy,reader:{scan:async()=>({resolved:{identity:i}})},identity:{targetMatches:()=>true},modeInspector,frameInspector})();assert.equal(r.modeDiagnostic.initializationState,"uninitialized");assert.deepEqual(r.modeDiagnostic.dispatchDiagnostic,{windowFocused:false,debuggerPermission:true,frameMapping:{state:"blocked",reason:"mode_viewport_mismatch"}})});
