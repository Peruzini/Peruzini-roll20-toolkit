(function(root){"use strict";
const batch=typeof module!=="undefined"&&module.exports?require("./batch-contract.js"):root.PeruziniBatchContract;
const scalarGroups={
 npcAbilities:["strength","dexterity","constitution","intelligence","wisdom","charisma"].map(x=>x+"_base"),
 npcProfile:["npc_type","npc_challenge","npc_xp","npc_languages","npc_senses","npc_vulnerabilities","npc_resistances","npc_immunities","npc_condition_immunities"],
 npcCombat:["npc_ac","npc_actype","npc_speed","hp_max","npc_hpformula","hp","npc_legendary_actions"],
 npcSaves:["str","dex","con","int","wis","cha"].map(x=>"npc_"+x+"_save_base"),
 npcSkills:["acrobatics","animal_handling","arcana","athletics","deception","history","insight","intimidation","investigation","medicine","nature","perception","performance","persuasion","religion","sleight_of_hand","stealth","survival"].map(x=>"npc_"+x+"_base")
};
const rowGroups={"npctrait":"npcTraits","npcaction":"npcActions","npcbonusaction":"npcBonusActions","npcreaction":"npcReactions","npcaction-l":"npcLegendaryActions","npcaction-m":"npcMythicActions"};
const obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const id=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const fields=Object.values(scalarGroups).flat();
function validBuildSpec(p){
 if(!exact(p,["fields","rows"])||!obj(p.fields)||!Array.isArray(p.rows)||p.rows.length>12||Object.keys(p.fields).length>fields.length||(!Object.keys(p.fields).length&&!p.rows.length)||new TextEncoder().encode(JSON.stringify(p)).length>65536)return false;
 if(!Object.entries(p.fields).every(([k,v])=>fields.includes(k)&&typeof v==="string"&&v.length<=8192))return false;
 const seen=new Set();
 for(const r of p.rows){
  if(!obj(r)||!Object.hasOwn(rowGroups,r.section)||Object.hasOwn(r,"recovery")||!batch.validBatch([r]))return false;
  const names=[r.fields.name,...(r.aliases??[])].map(batch.norm),keys=new Set(names);
  for(const a of names)for(const b of names)if(a!==b)keys.add(a+" ("+b+")");
  for(const n of keys){const k=r.section+":"+n;if(seen.has(k))return false;seen.add(k);}
 }
 return true;
}
function validBuildCommand(c,now){
 return exact(c,["version","type","requestId","target","buildSpec","issuedAt","expiresAt"])&&c.version==="r20-bridge-1"&&c.type==="build_npc_sheet"&&uuid(c.requestId)&&exact(c.target,["campaignId","characterId"])&&c.target.campaignId==="21274538"&&id(c.target.characterId)&&!["npc-journal-create","npc-folder-tree","journal-authorized"].includes(c.target.characterId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=240000&&validBuildSpec(c.buildSpec);
}
function validBuildResult(d,p){
 if(!validBuildSpec(p)||!exact(d,["stage","outcome","persistenceConfirmed","scalarCount","changedScalars","rows"])||d.stage!=="native_npc_build_observed"||d.outcome!=="complete"||d.persistenceConfirmed!==false||d.scalarCount!==Object.keys(p.fields).length||!Number.isSafeInteger(d.changedScalars)||d.changedScalars<0||d.changedScalars>d.scalarCount||!Array.isArray(d.rows)||d.rows.length!==p.rows.length)return false;
 const ids=new Set();
 return d.rows.every((r,i)=>{if(!exact(r,["index","section","rowId","status"])||r.index!==i||r.section!==p.rows[i].section||!id(r.rowId)||!["created","updated","unchanged"].includes(r.status)||ids.has(r.section+":"+r.rowId))return false;ids.add(r.section+":"+r.rowId);return true});
}

const api={scalarGroups,rowGroups,fields,validBuildSpec,validBuildCommand,validBuildResult};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniNpcBuildContract=api;
})(globalThis);
