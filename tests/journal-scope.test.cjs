const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm");
const {inspectJournal,validPreview,approve,permits,preview,CAMPAIGN,FOLDER,MISSION}=require("../extension/journal-scope.js");
const mission={n:MISSION,id:"mission-npc",i:["polvo","shark","archived","white","handout",{n:"Nested",id:"sub",i:["nested"]}]};
const target={n:FOLDER,id:"folder-npc",i:[{n:"Sangue nos Trilhos - Peruzini",id:"trilhos",i:["other"]},mission]};
const entries={polvo:{name:"Polvo gigante"},shark:{name:"Tubarão costeiro"},archived:{name:"Archived",archived:true},white:{name:"Grande Besta Branca"},nested:{name:"Nested NPC"},other:{name:"Other PC"}};
function scan({campaignId=CAMPAIGN,tree=[{n:"Outside",id:"otherfolder",i:["other"]},target],items=entries}={}){
 const calls=[];
 const d20={Campaign:{get:k=>{assert.equal(k,"journalfolder");return JSON.stringify(tree)},characters:{get:k=>{calls.push(k);const m=items[k];return m&&{id:k,get:p=>{assert.ok(["name","archived"].includes(p));return m[p]}}}}}};
 const result=vm.runInNewContext("("+inspectJournal.toString()+")()",{campaign_id:campaignId,d20});
 return {result:JSON.parse(JSON.stringify(result)),calls};
}
test("10A inventory only direct characters in exact folder, including white beast, excluding archived",()=>{
 const {result,calls}=scan();assert.ok(validPreview(result));assert.deepEqual(result.members,[{characterId:"polvo",characterName:"Polvo gigante"},{characterId:"shark",characterName:"Tubarão costeiro"},{characterId:"white",characterName:"Grande Besta Branca"}]);assert.deepEqual(calls,["polvo","shark","archived","white","handout"]);assert.ok(!JSON.stringify(result).includes("Other PC"));
});
test("10A no member lookup for wrong campaign, ambiguous or absent folder",()=>{
 for(const o of [{campaignId:"other"},{tree:[target,{...target,id:"another"}]},{tree:[]},{tree:[{...target,i:[{...mission,i:["polvo","polvo"]}]}]}]){const x=scan(o);assert.equal(x.result.state,"journal_blocked");assert.deepEqual(x.calls,[]);}
});
test("10A scope grant explicitly selects IDs and fails closed when membership or context changes",()=>{
 const p=scan().result,context={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},now=1000;
 const g=approve(p,["shark"],context,now,"grant-a"),t={campaignId:CAMPAIGN,characterId:"shark"};
 assert.equal(permits(g,p,t,context,now),true);
 for(const [q,u,c,n] of [[p,{...t,characterId:"polvo"},context,now],[p,{...t,campaignId:"other"},context,now],[p,t,{...context,tabId:2},now],[p,t,context,g.expiresAt],[{...p,folderId:"changed"},t,context,now],[{...p,members:[]},t,context,now],[{...p,members:p.members.map(m=>m.characterId==="shark"?{...m,characterName:"Changed"}:m)},t,context,now]])assert.equal(permits(g,q,u,c,n),false);
 for(const ids of [[],["shark","shark"],["other"]])assert.throws(()=>approve(p,ids,context,now,"grant-a"));
});
test("10A live preview enforces enable, exact editor, frame and context without clicks",async()=>{
 const p=scan().result,tab={id:1,windowId:2,url:"https://app.roll20.net/editor/"};
 for(const opts of [{},{enabled:false},{ambiguous:true},{changed:true},{wrongFrame:true}]){
  let calls=0;const chromeApi={permissions:{contains:async()=>true},tabs:{query:async()=>opts.ambiguous?[tab,tab]:[tab],get:async()=>opts.changed?{...tab,url:"https://app.roll20.net/"}:tab},scripting:{executeScript:async arg=>{calls++;assert.equal(arg.world,"MAIN");assert.equal(arg.func,inspectJournal);return [{frameId:opts.wrongFrame?1:0,result:p}]}}};
  const r=await preview({chromeApi,enabled:async()=>opts.enabled!==false});
  assert.equal(r.state,Object.keys(opts).length?"journal_blocked":"journal_preview");if(opts.enabled===false||opts.ambiguous)assert.equal(calls,0);
 }
});

function domScan(opts={},probe=inspectJournal){
 const node=(tagName,classes,attrs={},textContent="",parent=null)=>{
  const n={tagName,children:[],parentElement:parent,isConnected:true,textContent,classList:Object.assign([...classes],{contains:x=>classes.includes(x)}),getAttribute:k=>attrs[k]??null,getClientRects:()=>n.hidden?[]:[{}],matches(s){return s==="#journalfolderroot"?attrs.id==="journalfolderroot":s==="[data-globalfolderid]"?!!attrs["data-globalfolderid"]:s==="[data-itemid]"?!!attrs["data-itemid"]:s==="li.dd-folder[data-globalfolderid]"?tagName==="LI"&&classes.includes("dd-folder")&&!!attrs["data-globalfolderid"]:s==="li.character[data-itemid]"?tagName==="LI"&&classes.includes("character")&&!!attrs["data-itemid"]:s===".name"?classes.includes("name"):false},closest(s){for(let p=n;p;p=p.parentElement)if(p.matches(s))return p;return null},querySelectorAll(s){return n.children.flatMap(c=>[...(c.matches(s)?[c]:[]),...c.querySelectorAll(s)])}};
  if(parent)parent.children.push(n);return n;
 };
 const doc=node("DOCUMENT",[]),r=node("DIV",[],{id:"journalfolderroot"},"",doc);
 const f=node("LI",["dd-folder"],{"data-globalfolderid":"folder-npc"},"",r);
 node("DIV",["dd-content"],{},FOLDER,f);const parentList=node("OL",["dd-list"],{},"",f);parentList.hidden=!!opts.collapsed;
 const mission=node("LI",["dd-folder"],{"data-globalfolderid":"mission-npc"},"",parentList);node("DIV",["dd-content"],{},opts.missingMission?"Outra aventura":MISSION,mission);const l=node("OL",["dd-list"],{},"",mission);l.hidden=!!opts.missionCollapsed;
 const sibling=node("LI",["dd-folder"],{"data-globalfolderid":"trilhos"},"",parentList);node("DIV",["dd-content"],{},opts.duplicateMission?MISSION:"Sangue nos Trilhos - Peruzini",sibling);const siblingList=node("OL",["dd-list"],{},"",sibling);
 const make=(parent,id,text,classes=["character"],attrs={})=>{const wrapper=opts.wrapper?node("LI",[],{},"",parent):parent;const row=node(opts.wrapper?"DIV":"LI",opts.untyped?[]:classes,{"data-itemid":id,...attrs},"",wrapper);node("SPAN",["name"],{},text,row);return row};
 make(siblingList,"trilhos-npc","NPC de Sangue nos Trilhos");make(l,"polvo","Polvo gigante");make(l,"white","Grande Besta Branca");make(l,"archived","Archived",["character"],{"data-archived":"true"});make(l,"handout","Handout",["handout"]);make(l,"hidden","Hidden").hidden=true;
 const sub=node("LI",["dd-folder"],{"data-globalfolderid":"nested"},"",l);node("DIV",["dd-content"],{},"Nested",sub);const sublist=node("OL",["dd-list"],{},"",sub);make(sublist,"nested-npc","Other NPC");
 const other=node("LI",["dd-folder"],{"data-globalfolderid":"other"},"",r);node("DIV",["dd-content"],{},opts.duplicate?FOLDER:"Outside",other);const otherList=node("OL",["dd-list"],{},"",other);make(otherList,"pc","Other PC");
 if(opts.duplicateId)make(l,"polvo","Duplicate");if(opts.hideRoot)r.hidden=true;
 const result=vm.runInNewContext("("+probe.toString()+")()",{campaign_id:opts.wrongCampaign?"wrong":CAMPAIGN,document:doc,getComputedStyle:()=>({visibility:"visible",display:"block"})});
 return JSON.parse(JSON.stringify(result));
}
test("10D1 rendered Journal inventory works without d20, only visible typed direct children",()=>{
 const p=domScan();assert.ok(validPreview(p));assert.deepEqual(p.members,[{characterId:"polvo",characterName:"Polvo gigante"},{characterId:"white",characterName:"Grande Besta Branca"}]);assert.equal(p.folderId,"mission-npc");assert.equal(p.parentFolderId,"folder-npc");
});
test("10D1 DOM fallback rejects collapsed, hidden, ambiguous and wrong campaign without model access",()=>{
 for(const [o,reason] of [[{collapsed:true},"folder_expand_required"],[{hideRoot:true},"journal_not_visible"],[{duplicate:true},"folder_ambiguous"],[{duplicateId:true},"member_schema"],[{wrongCampaign:true},"campaign_mismatch"]])assert.equal(domScan(o).reason,reason);
});

test("10D2 nested typed marker within direct list wrapper",()=>{const p=domScan({wrapper:true});assert.ok(validPreview(p));assert.deepEqual(p.members,[{characterId:"polvo",characterName:"Polvo gigante"},{characterId:"white",characterName:"Grande Besta Branca"}]);});
test("10D2 untyped item markers remain excluded and report structural evidence",()=>{const p=domScan({untyped:true});assert.ok(validPreview(p));assert.equal(p.members.length,0);assert.ok(p.diagnostics.itemMarkers>0);assert.equal(p.diagnostics.typedCharacters,0);assert.ok(p.diagnostics.shapes.every(s=>typeof s.tag==="string"));});

test("10D3 exact Porto Alvor child only, sibling excluded, collapsed or missing mission blocked",()=>{const p=domScan();assert.ok(validPreview(p));assert.equal(p.missionFolderName,MISSION);assert.deepEqual(p.members,[{characterId:"polvo",characterName:"Polvo gigante"},{characterId:"white",characterName:"Grande Besta Branca"}]);for(const [o,reason] of [[{missionCollapsed:true},"mission_folder_expand_required"],[{missingMission:true},"mission_folder_absent"],[{duplicateMission:true},"mission_folder_ambiguous"]])assert.equal(domScan(o).reason,reason);const g=approve(p,["polvo"],{tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},1000,"grant-a");assert.equal(permits(g,{...p,parentFolderId:"changed"},{campaignId:CAMPAIGN,characterId:"polvo"},g.context,1001),false);});

 test("10G6B white beast requires explicit selection like every other NPC; scope remains exact",()=>{for(const p of [scan().result,domScan()]){const context={tabId:1,windowId:2,url:"https://app.roll20.net/editor/"},t={campaignId:CAMPAIGN,characterId:"white"},g=approve(p,["white"],context,1000,"grant-white");assert.equal(permits(g,p,t,context,1001),true);assert.equal(permits(approve(p,["polvo"],context,1000,"grant-other"),p,t,context,1001),false);assert.equal(permits(g,{...p,members:p.members.filter(x=>x.characterId!=="white")},t,context,1001),false);assert.equal(permits(g,p,{...t,campaignId:"other"},context,1001),false);assert.equal(permits(g,p,t,context,g.expiresAt),false);}});

test("11B root inventory traverses sibling missions and nested folders but excludes other roots, archived, hidden and handouts",()=>{const {inspectRoot,validPreview}=require("../extension/npc-folder-policy.js");const p=domScan({},inspectRoot);assert.ok(validPreview(p));assert.equal(p.rootId,"folder-npc");assert.deepEqual(p.members.map(m=>[m.characterId,m.folderId]).sort(),[["nested-npc","nested"],["polvo","mission-npc"],["trilhos-npc","trilhos"],["white","mission-npc"]]);assert.equal(domScan({collapsed:true},inspectRoot).members.length,0);assert.equal(domScan({duplicate:true},inspectRoot).state,"folder_blocked");assert.equal(domScan({wrongCampaign:true},inspectRoot).state,"folder_blocked");assert.equal(domScan({duplicateId:true},inspectRoot).state,"folder_blocked");});
