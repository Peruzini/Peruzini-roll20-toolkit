const test=require("node:test"),assert=require("node:assert/strict"),{createDiagnostic}=require("../extension/npc-menu-diagnostic.js");
function fixture({focused=true,grant=true,changed=false}={}){
 const calls=[],ctx={rootId:"root",context:{tabId:1,windowId:2,url:"https://app.roll20.net/editor/"}};
 const policy={diagnosticContext:async()=>grant?ctx:null,diagnosticCurrent:async()=>true};
 const chromeApi={tabs:{get:async()=>({active:true,windowId:2,url:ctx.context.url})},windows:{get:async()=>({focused})},scripting:{executeScript:async({args})=>{const s=args[1];calls.push(s);return [{frameId:0,result:s==="collect"?{state:"observed",events:[{trusted:true}],controls:[]}:s==="stop"?{state:"stopped"}:{state:"ready",x:changed&&s==="pointer"?41:40,y:50}}]}},debugger:{attach:async()=>calls.push("attach"),detach:async()=>calls.push("detach"),sendCommand:async(_t,m,p)=>{assert.equal(m,"Input.dispatchMouseEvent");assert.equal(p.button,"right");calls.push(p.type)}}};
 return {run:createDiagnostic({chromeApi,policy,sleep:async()=>{},nonce:()=>"test"}),calls};
}
test("11G4C diagnostic observes one native right click and never dispatches a creation click",async()=>{const f=fixture(),r=await f.run();assert.equal(r.state,"menu_diagnostic_observed");assert.deepEqual(f.calls,["start","attach","pointer","mousePressed","mouseReleased","collect","stop","detach"]);});
test("11G4C diagnostic refuses missing grant, unfocused window or moved pointer",async()=>{for(const opts of [{grant:false},{focused:false},{changed:true}]){const f=fixture(opts),r=await f.run();assert.equal(r.state,"menu_diagnostic_blocked");assert.ok(!f.calls.includes("mousePressed"));if(opts.grant===false)assert.deepEqual(f.calls,[]);}});
