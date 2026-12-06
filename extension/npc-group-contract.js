(function(root){"use strict";
const build=typeof module!=="undefined"&&module.exports?require("./npc-build-contract.js"):root.PeruziniNpcBuildContract;
const TARGET={campaignId:"21274538",characterId:"npc-group"};
const MAX_MEMBERS=4,TTL=240000;
const obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const id=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
const charId=v=>id(v)&&!["npc-group","npc-journal-create","npc-folder-tree","journal-authorized"].includes(v);
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const name=v=>typeof v==="string"&&v.length>=1&&v.length<=160&&v.trim()===v&&!/[\u0000-\u001f]/.test(v);
const norm=v=>v.normalize("NFC").toLocaleLowerCase("pt-BR");
function validGroupSpec(p){
 if(!exact(p,["models","members"])||!Array.isArray(p.models)||p.models.length<1||p.models.length>4||!Array.isArray(p.members)||p.members.length<1||p.members.length>MAX_MEMBERS||new TextEncoder().encode(JSON.stringify(p)).length>65536)return false;
 const models=new Map();
 for(const m of p.models){
  if(!obj(m)||!id(m.modelId)||models.has(m.modelId)||!(exact(m,["modelId","spec"])&&build.validBuildSpec(m.spec)||exact(m,["modelId","sourceCharacterId"])&&charId(m.sourceCharacterId)))return false;
  models.set(m.modelId,m);
 }
 const seen=new Set(),used=new Set();
 for(const m of p.members){
  if(!obj(m)||!models.has(m.modelId))return false;
  const keys=m.kind==="create"?["kind","modelId","parentFolderId","name"]:m.kind==="update"?["kind","modelId","characterId"]:null;
  if(!keys||!exact(m,Object.hasOwn(m,"fields")?[...keys,"fields"]:keys))return false;
  if(m.kind==="create"?(!id(m.parentFolderId)||!name(m.name)):!charId(m.characterId))return false;
  if(Object.hasOwn(m,"fields")&&(!obj(m.fields)||!Object.entries(m.fields).every(([k,v])=>build.fields.includes(k)&&typeof v==="string"&&v.length<=8192)))return false;
  const model=models.get(m.modelId);if(model.spec&&!build.validBuildSpec({fields:{...model.spec.fields,...m.fields},rows:model.spec.rows}))return false;
  const key=m.kind==="create"?"create:"+m.parentFolderId+":"+norm(m.name):"update:"+m.characterId;if(seen.has(key))return false;seen.add(key);used.add(m.modelId);
 }
 return used.size===models.size;
}
function validGroupCommand(c,now){
 return exact(c,["version","type","requestId","target","groupSpec","issuedAt","expiresAt"])&&c.version==="r20-bridge-1"&&c.type==="manage_npc_group"&&uuid(c.requestId)&&exact(c.target,["campaignId","characterId"])&&c.target.campaignId===TARGET.campaignId&&c.target.characterId===TARGET.characterId&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=TTL&&validGroupSpec(c.groupSpec);
}
function validGroupResult(d,p){
 if(!validGroupSpec(p)||!exact(d,["stage","outcome","persistenceConfirmed","mutationPossible","members"])||d.stage!=="native_npc_group_observed"||d.persistenceConfirmed!==false||typeof d.mutationPossible!=="boolean"||!Array.isArray(d.members)||d.members.length!==p.members.length)return false;
 let stopped=false,uncertain=false;const seen=new Set();
 for(const [i,r] of d.members.entries()){
  const m=p.members[i];
  if(!exact(r,["index","kind","characterId","status","error"])||r.index!==i||r.kind!==m.kind)return false;
  if(stopped){if(r.status!=="not_attempted"||r.characterId!==null||r.error!==null)return false;continue;}
  if(r.status==="complete"){if(!charId(r.characterId)||m.kind==="update"&&r.characterId!==m.characterId||r.error!==null||seen.has(r.characterId))return false;seen.add(r.characterId);}
  else if(["blocked","uncertain"].includes(r.status)){if(r.characterId!==null&&(!charId(r.characterId)||m.kind==="update"&&r.characterId!==m.characterId)||typeof r.error!=="string"||!/^[a-z_0-9:]{1,160}$/.test(r.error)||r.status==="blocked"&&r.characterId!==null)return false;stopped=true;uncertain=r.status==="uncertain";}
  else return false;
 }
 return d.outcome===(stopped?"partial":"complete")&&d.mutationPossible===uncertain;
}

const api={TARGET,MAX_MEMBERS,TTL,validGroupSpec,validGroupCommand,validGroupResult};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniNpcGroupContract=api;
})(globalThis);
