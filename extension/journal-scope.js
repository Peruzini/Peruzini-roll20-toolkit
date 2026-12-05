(function(root){"use strict";
const CAMPAIGN="21274538",FOLDER="Peruzini NPC";
const id=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
const name=x=>typeof x==="string"&&x.length>0&&x.length<=160&&x.trim()===x&&!/[\u0000-\u001f]/.test(x);
const excluded=x=>x.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes("besta branca");
// Self-contained, read-only MAIN-world probe. No model setters, API calls,
// credentials, attributes, handouts, token data or arbitrary DOM selectors.
function inspectJournal(){
 const campaignId="21274538",folderName="Peruzini NPC";
 const fail=reason=>({state:"journal_blocked",reason});
 try{
  if(String(globalThis.campaign_id??"")!==campaignId)return fail("campaign_mismatch");
  const campaign=globalThis.d20?.Campaign;
  if(typeof campaign?.get!=="function"||typeof campaign?.characters?.get!=="function")return fail("journal_model_unavailable");
  const raw=campaign.get("journalfolder");
  if(typeof raw!=="string"||raw.length>500000)return fail("folder_data_unavailable");
  const tree=JSON.parse(raw);if(!Array.isArray(tree))return fail("folder_schema");
  const found=[];let count=0;
  function walk(items,depth){
   if(depth>20||!Array.isArray(items))throw Error("folder_schema");
   for(const item of items){if(++count>10000)throw Error("folder_schema");
    if(item&&typeof item==="object"&&!Array.isArray(item)){if(typeof item.n!=="string"||!Array.isArray(item.i))throw Error("folder_schema");if(item.n===folderName)found.push(item);walk(item.i,depth+1);}
    else if(typeof item!=="string")throw Error("folder_schema");
   }
  }
  walk(tree,0);
  if(found.length!==1)return fail(found.length?"folder_ambiguous":"folder_absent");
  const folder=found[0];const validId=x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x);
  if(!validId(folder.id))return fail("folder_id_unavailable");
  // Only direct children; no implicit authorization of nested folders.
  const ids=folder.i.filter(x=>typeof x==="string");
  if(ids.length>100||new Set(ids).size!==ids.length||ids.some(x=>!validId(x)))return fail("member_schema");
  const members=[];
  for(const characterId of ids){
   const c=campaign.characters.get(characterId);if(!c)continue;
   if(c.id!==characterId||typeof c.get!=="function")return fail("member_identity");
   const characterName=c.get("name"),archived=c.get("archived");
   if(typeof characterName!=="string"||characterName.trim()!==characterName||!characterName.length||characterName.length>160||/[\u0000-\u001f]/.test(characterName))return fail("member_name");
   if(archived===true||archived===1||archived==="1"||archived==="true")continue;
   if(archived!=null&&![false,0,"0","false",""].includes(archived))return fail("archive_state_unknown");
   if(characterName.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().includes("besta branca"))continue;
   members.push({characterId,characterName});
  }
  return {state:"journal_preview",campaignId,folderName,folderId:folder.id,members};
 }catch{return fail("journal_schema_or_access");}
}
function validPreview(p){
 return !!p&&p.state==="journal_preview"&&p.campaignId===CAMPAIGN&&p.folderName===FOLDER&&id(p.folderId)&&Array.isArray(p.members)&&p.members.length<=100&&new Set(p.members.map(x=>x.characterId)).size===p.members.length&&p.members.every(m=>m&&Object.keys(m).length===2&&id(m.characterId)&&name(m.characterName)&&!excluded(m.characterName));
}
function approve(preview,selectedIds,context,now,grantId){
 if(!validPreview(preview)||!Array.isArray(selectedIds)||!selectedIds.length||selectedIds.length>12||new Set(selectedIds).size!==selectedIds.length||!selectedIds.every(x=>id(x)&&preview.members.some(m=>m.characterId===x))||!Number.isSafeInteger(context?.tabId)||!Number.isSafeInteger(context?.windowId)||typeof context.url!=="string"||!Number.isSafeInteger(now)||!id(grantId))throw Error("journal_selection_invalid");
 const url=new URL(context.url);if(url.origin!=="https://app.roll20.net"||!/^\/editor(?:\/|$)/.test(url.pathname))throw Error("journal_context_invalid");
 return {grantId,campaignId:CAMPAIGN,folderId:preview.folderId,context:{tabId:context.tabId,windowId:context.windowId,url:context.url},members:selectedIds.map(x=>({...preview.members.find(m=>m.characterId===x)})),expiresAt:now+30*60000};
}
function permits(grant,preview,target,context,now){
 if(!grant||!validPreview(preview)||grant.campaignId!==CAMPAIGN||grant.folderId!==preview.folderId||!Number.isSafeInteger(now)||now>=grant.expiresAt||!context||context.tabId!==grant.context?.tabId||context.windowId!==grant.context?.windowId||context.url!==grant.context?.url||target?.campaignId!==CAMPAIGN)return false;
 const approved=grant.members?.find(m=>m.characterId===target.characterId);
 return !!approved&&preview.members.some(m=>m.characterId===approved.characterId&&m.characterName===approved.characterName&&!excluded(m.characterName));
}
async function preview({chromeApi,enabled}){
 const fail=reason=>({state:"journal_blocked",reason});
 try{
  const access=async()=>await enabled()&&await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]});
  if(!await access())return fail("read_disabled");
  const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>{try{const u=new URL(t.url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname)}catch{return false}});
  if(tabs.length!==1)return fail("editor_not_unique");
  const t=tabs[0];const out=await chromeApi.scripting.executeScript({target:{tabId:t.id,frameIds:[0]},world:"MAIN",func:inspectJournal});
  const live=await chromeApi.tabs.get(t.id);
  if(!await access()||live.id!==t.id||live.windowId!==t.windowId||live.url!==t.url)return fail("context_changed");
  const p=out.length===1&&out[0].frameId===0?out[0].result:null;
  if(validPreview(p))return p;
  return fail(["campaign_mismatch","journal_model_unavailable","folder_data_unavailable","folder_schema","folder_ambiguous","folder_absent","folder_id_unavailable","member_schema","member_identity","member_name","archive_state_unknown","journal_schema_or_access"].includes(p?.reason)?p.reason:"journal_unverified");
 }catch{return fail("journal_unavailable");}
}
const api={inspectJournal,validPreview,approve,permits,preview,CAMPAIGN,FOLDER};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniJournalScope=api;
})(globalThis);
