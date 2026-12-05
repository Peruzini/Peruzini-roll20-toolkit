const VERSION="r20-bridge-1",TYPE="edit_sheet_fields";
const id=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
const field=v=>typeof v==="string"&&/^[a-z][a-z0-9_]{0,127}$/i.test(v)&&!/(?:password|credential|token|cookie|session|authorization|secret)/i.test(v);
const section=v=>typeof v==="string"&&/^[a-z][a-z0-9_-]{0,63}$/i.test(v);
const obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const val=v=>typeof v==="string"&&v.length<=8192||typeof v==="boolean";
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function validEdits(edits){
 if(!Array.isArray(edits)||!edits.length||edits.length>20)return false;
 const seen=new Set();
 for(const e of edits){
  if(!exact(e,["section","rowId","field","before","after"])||!field(e.field)||!((e.section===null&&e.rowId===null)||(section(e.section)&&id(e.rowId)))||!val(e.before)||!val(e.after)||typeof e.before!==typeof e.after||same(e.before,e.after))return false;
  // Renaming character changes the identity anchor; use a separate native character-edit workflow.
  if(e.section===null&&["character_name","npc","npc_name","npc_toggle"].includes(e.field.toLowerCase()))return false;
  const k=[e.section,e.rowId,e.field.toLowerCase()].join(":");if(seen.has(k))return false;seen.add(k);
 }
 return JSON.stringify(edits).length<=65536;
}
function validCommand(c,now){
 return exact(c,["version","requestId","type","target","edits","issuedAt","expiresAt"])&&c.version===VERSION&&c.type===TYPE&&typeof c.requestId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.requestId)&&exact(c.target,["campaignId","characterId"])&&id(c.target.campaignId)&&id(c.target.characterId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=120000&&validEdits(c.edits);
}
function validRowAction(a){
 return exact(a,["action","section","rowId","anchorField","anchorValue"])&&section(a.section)&&(
  a.action==="create"&&a.rowId===null&&a.anchorField===null&&a.anchorValue===null||
  a.action==="remove"&&id(a.rowId)&&field(a.anchorField)&&typeof a.anchorValue==="string"&&a.anchorValue.length>0&&a.anchorValue.length<=8192);
}
function validRowCommand(c,now){
 return exact(c,["version","requestId","type","target","rowAction","issuedAt","expiresAt"])&&c.version===VERSION&&c.type==="manage_sheet_row"&&typeof c.requestId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.requestId)&&exact(c.target,["campaignId","characterId"])&&id(c.target.campaignId)&&id(c.target.characterId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=120000&&validRowAction(c.rowAction);
}

export {validEdits,validCommand,validRowAction,validRowCommand};
