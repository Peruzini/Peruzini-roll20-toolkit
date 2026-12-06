"use strict";
const VERSION="r20-bridge-1";
const {validSelection,validSelectedData}=require("../extension/read-selection.js");
const READ_TYPES=new Set(["read_open_sheet"]);
const STATUSES=new Set(["ok","unavailable","identity_mismatch","ambiguous","error"]);
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const identifier=s=>typeof s==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(s);
const uuid=s=>typeof s==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
function validTarget(t){return exact(t,["campaignId","characterId"])&&identifier(t.campaignId)&&identifier(t.characterId);}
function validateCommand(c,now=Date.now()){
  if(!exact(c,["version","requestId","type","target","issuedAt","expiresAt",...(Object.hasOwn(c??{},"selection")?["selection"]:[])])||Object.hasOwn(c??{},"selection")&&!validSelection(c.selection)||c.version!==VERSION||!uuid(c.requestId)||!READ_TYPES.has(c.type)||!validTarget(c.target))throw Error("Invalid read-only command");
  if(!Number.isSafeInteger(c.issuedAt)||!Number.isSafeInteger(c.expiresAt)||c.issuedAt>now+5000||c.expiresAt<=now||c.expiresAt<=c.issuedAt||c.expiresAt-c.issuedAt>60000)throw Error("Expired or invalid command window");
  return c;
}
function validateResult(r,c){
  if(!exact(r,["version","requestId","status","target","data","error"])||r.version!==VERSION||r.requestId!==c.requestId||!STATUSES.has(r.status)||!validTarget(r.target)||r.target.campaignId!==c.target.campaignId||r.target.characterId!==c.target.characterId)throw Error("Result does not match request");
  if(r.status==="ok"){
    if(r.error!==null||!object(r.data)||r.data.schemaVersion!=="0.3.0"||r.data.identity?.campaignId!==c.target.campaignId||r.data.identity?.characterId!==c.target.characterId||r.data.coverage?.status!=="partial")throw Error("Unexpected snapshot");
    if(c.selection&&!validSelectedData(r.data,c.selection))throw Error("Unexpected selection");
    if(JSON.stringify(r.data).length>1048576)throw Error("Snapshot too large");
  }else if(r.data!==null||typeof r.error!=="string"||r.error.length<1||r.error.length>500)throw Error("Invalid failure result");
  return r;
}
module.exports={VERSION,validateCommand,validateResult};
