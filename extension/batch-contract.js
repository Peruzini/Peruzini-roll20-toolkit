(function(root){"use strict";
const MAX_ROWS=3,MAX_FIELDS=20,MAX_BATCH_BYTES=32768;
const anchors={...{"npctrait":"name","npcaction":"name","npcbonusaction":"name","npcreaction":"name","npcaction-l":"name","npcaction-m":"name"},attack:"atkname",inventory:"itemname",traits:"name",proficiencies:"name",...Object.fromEntries(["cantrip",1,2,3,4,5,6,7,8,9].map(n=>["spell-"+n,"spellname"]))};
const obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v,ks)=>obj(v)&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
const id=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const field=v=>typeof v==="string"&&/^[a-z][a-z0-9_]{0,127}$/.test(v)&&!/(?:password|credential|token|cookie|session|authorization|secret)/i.test(v)&&!["character_name","constructor","prototype","__proto__","rollcontent","spellattackid","spellid","rollbase","rollbase_dmg","rollbase_crit"].includes(v);
const val=v=>typeof v==="boolean"||typeof v==="string"&&v.length<=8192;
const norm=v=>v.normalize("NFKD").replace(/\p{M}/gu,"").trim().replace(/\s+/g," ").toLowerCase();
const validName=v=>typeof v==="string"&&v.length<=512&&!!norm(v);
function nameKeys(r){
 const names=[r.fields[anchors[r.section]],...(r.aliases??[])].map(norm);
 const keys=new Set(names);
 // Parenthetical bilingual forms are recognized only when both names were explicitly supplied.
 for(const a of names)for(const b of names)if(a!==b)keys.add(a+" ("+b+")");
 return keys;
}
const matchesName=(r,v)=>typeof v==="string"&&nameKeys(r).has(norm(v));
const allowedRowKeys=r=>obj(r)&&Object.hasOwn(r,"section")&&Object.hasOwn(r,"fields")&&Object.keys(r).every(k=>["section","fields","aliases","recovery"].includes(k));
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).byteLength;
function validBatch(rows){
 if(!Array.isArray(rows)||rows.length<1||rows.length>MAX_ROWS)return false;
 const seen=new Set(),recoveries=new Set();
 for(const r of rows){
  if(!allowedRowKeys(r)||!Object.hasOwn(anchors,r.section)||!obj(r.fields))return false;
  const keys=Object.keys(r.fields),a=anchors[r.section],name=r.fields[a];
  if(["npctrait","npcaction","npcbonusaction","npcreaction","npcaction-l","npcaction-m"].includes(r.section)&&keys.some(k=>!["name","description","attack_flag","attack_type","attack_range","attack_tohit","attack_target","attack_damage","attack_damagetype","attack_damage2","attack_damagetype2"].includes(k)))return false;
  if(!keys.length||keys.length>MAX_FIELDS||!keys.every(k=>field(k)&&val(r.fields[k]))||!Object.hasOwn(r.fields,a)||typeof name!=="string"||!norm(name)||name.length>512)return false;
  if(Object.hasOwn(r,"aliases")&&(!Array.isArray(r.aliases)||r.aliases.length>8||!r.aliases.every(validName)||new Set(r.aliases.map(norm)).size!==r.aliases.length))return false;
  for(const n of nameKeys(r)){const k=r.section+":"+n;if(seen.has(k))return false;seen.add(k);}
  if(Object.hasOwn(r,"recovery")){
   const v=r.recovery;
   if(!exact(v,["rowId","before"])||!id(v.rowId)||!exact(v.before,keys)||!keys.every(k=>val(v.before[k])&&typeof v.before[k]===typeof r.fields[k])||typeof v.before[a]!=="string"||(v.before[a]!==""&&!matchesName(r,v.before[a])))return false;
   const k=r.section+":"+v.rowId;if(recoveries.has(k))return false;recoveries.add(k);
  }
 }
 return bytes(rows)<=MAX_BATCH_BYTES;
}
function validBatchCommand(c,now){
 return exact(c,["version","requestId","type","target","rows","issuedAt","expiresAt"])&&c.version==="r20-bridge-1"&&c.type==="create_sheet_rows"&&uuid(c.requestId)&&exact(c.target,["campaignId","characterId"])&&id(c.target.campaignId)&&id(c.target.characterId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=120000&&validBatch(c.rows);
}
function validBatchResult(d,rows){
 if(!validBatch(rows)||!exact(d,["stage","persistenceConfirmed","outcome","mutationPossible","rows"])||d.stage!=="native_batch_observed"||d.persistenceConfirmed!==false||typeof d.mutationPossible!=="boolean"||!Array.isArray(d.rows)||d.rows.length!==rows.length)return false;
 let stopped=false,uncertain=false;const ids=new Set();
 for(const [i,r] of d.rows.entries()){
  if(!exact(r,["index","section","rowId","status","error"])||r.index!==i||r.section!==rows[i].section)return false;
  if(stopped){if(r.status!=="not_attempted"||r.rowId!==null||r.error!==null)return false;continue;}
  if(r.status==="filled"||r.status==="skipped_existing"||r.status==="recovered"){
   if(!id(r.rowId)||r.error!==null||ids.has(r.section+":"+r.rowId)||(rows[i].recovery?(r.status!=="recovered"||r.rowId!==rows[i].recovery.rowId):r.status==="recovered"))return false;
   ids.add(r.section+":"+r.rowId);
  }else if(r.status==="blocked"||r.status==="uncertain"){
   if(r.rowId!==null&&!id(r.rowId)||typeof r.error!=="string"||!r.error.length||r.error.length>160)return false;
   if(r.status==="blocked"&&r.rowId!==null||rows[i].recovery&&r.rowId!==null&&r.rowId!==rows[i].recovery.rowId)return false;
   stopped=true;uncertain=r.status==="uncertain";
  }else return false;
 }
 return d.outcome===(stopped?"partial":"complete")&&d.mutationPossible===uncertain;
}

const api={MAX_ROWS,MAX_FIELDS,anchors,validBatch,validBatchCommand,validBatchResult,matchesName,norm};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniBatchContract=api;
})(globalThis);
