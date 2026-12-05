const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {inspectJournal,validPreview,approve,permits,preview,CAMPAIGN,FOLDER}=require("../extension/journal-scope.js");
const target={n:FOLDER,id:"folder-npc",i:["polvo","shark","archived","white","handout",{n:"Nested",id:"sub",i:["nested"]}]};
const entries={polvo:{name:"Polvo gigante"},shark:{name:"Tubarão costeiro"},archived:{name:"Archived",archived:true},white:{name:"Grande Besta Branca"},nested:{name:"Nested NPC"},other:{name:"Other PC"}};
function scan({campaignId=CAMPAIGN,tree=[{n:"Outside",id:"otherfolder",i:["other"]},target],items=entries}={}){
 const calls=[];
 const d20={Campaign:{get:k=>{assert.equal(k,"journalfolder");return JSON.stringify(tree)},characters:{get:k=>{calls.push(k);const m=items[k];return m&&{id:k,get:p=>{assert.ok(["name","archived"].includes(p));return m[p]}}}}}};
 const result=vm.runInNewContext("("+inspectJournal.toString()+")()",{campaign_id:campaignId,d20});
 return {result:JSON.parse(JSON.stringify(result)),calls};
}
test("10A inventory only direct characters in exact folder, excluding archived and white beast",()=>{
 const {result,calls}=scan();assert.ok(validPreview(result));assert.deepEqual(result.members,[{characterId:"polvo",characterName:"Polvo gigante"},{characterId:"shark",characterName:"Tubarão costeiro"}]);assert.deepEqual(calls,["polvo","shark","archived","white","handout"]);assert.ok(!JSON.stringify(result).includes("Other PC"));
});
test("10A no member lookup for wrong campaign, ambiguous or absent folder",()=>{
 for(const o of [{campaignId:"other"},{tree:[target,{...target,id:"another"}]},{tree:[]},{tree:[{...target,i:["polvo","polvo"]}]}]){const x=scan(o);assert.equal(x.result.state,"journal_blocked");assert.deepEqual(x.calls,[]);}
});
test("10A scope grant explicitly selects IDs and fails closed when membership or context changes",()=>{
 const p=scan().result,context={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},now=1000;
 const g=approve(p,["shark"],context,now,"grant-a"),t={campaignId:CAMPAIGN,characterId:"shark"};
 assert.equal(permits(g,p,t,context,now),true);
 for(const [q,u,c,n] of [[p,{...t,characterId:"polvo"},context,now],[p,{...t,campaignId:"other"},context,now],[p,t,{...context,tabId:2},now],[p,t,context,g.expiresAt],[{...p,folderId:"changed"},t,context,now],[{...p,members:[]},t,context,now],[{...p,members:p.members.map(m=>m.characterId==="shark"?{...m,characterName:"Changed"}:m)},t,context,now]])assert.equal(permits(g,q,u,c,n),false);
 for(const ids of [[],["white"],["shark","shark"],["other"]])assert.throws(()=>approve(p,ids,context,now,"grant-a"));
});
test("10A live preview enforces enable, exact editor, frame and context without clicks",async()=>{
 const p=scan().result,tab={id:1,windowId:2,url:"https://app.roll20.net/editor/"};
 for(const opts of [{},{enabled:false},{ambiguous:true},{changed:true},{wrongFrame:true}]){
  let calls=0;const chromeApi={permissions:{contains:async()=>true},tabs:{query:async()=>opts.ambiguous?[tab,tab]:[tab],get:async()=>opts.changed?{...tab,url:"https://app.roll20.net/"}:tab},scripting:{executeScript:async arg=>{calls++;assert.equal(arg.world,"MAIN");assert.equal(arg.func,inspectJournal);return [{frameId:opts.wrongFrame?1:0,result:p}]}}};
  const r=await preview({chromeApi,enabled:async()=>opts.enabled!==false});
  assert.equal(r.state,Object.keys(opts).length?"journal_blocked":"journal_preview");if(opts.enabled===false||opts.ambiguous)assert.equal(calls,0);
 }
});
