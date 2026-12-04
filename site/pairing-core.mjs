import { pruneCommand } from './command-channel.mjs';
// R20-MCP-03: storage-independent pairing core. Never use process memory in production.
const TOKEN=/^[0-9a-f]{64}$/;
const DEVICE=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const CONSUMER_STATES=new Set(["idle","polling","poll_ok","poll_failed","claimed","result_submitted","result_pending","result_unavailable","result_rejected","consumer_failed"]);
function validConsumer(c){return c===null||!!c&&typeof c==="object"&&!Array.isArray(c)&&Object.keys(c).length===2&&CONSUMER_STATES.has(c.state)&&(c.httpStatus===null||Number.isInteger(c.httpStatus)&&c.httpStatus>=100&&c.httpStatus<=599);}
const CODE_TTL=5*60_000, DEVICE_TTL=30*24*60*60_000, HEARTBEAT_TTL=90_000;
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async value=>hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))));
const validOwner=o=>typeof o==="string"&&o.length>0&&o.length<=256;
const empty=()=>({pairing:null,device:null});
const fail=(code)=>Object.assign(new Error(code),{code});
/*
 Store contract: transact(owner, update) atomically reads the durable state,
 runs a synchronous pure update(state), persists its returned state and returns
 its result. Serialize concurrent calls for that owner. Never log secrets.
 resolveDevice(deviceId) must use a trusted unique index (not request owner).
 For the first pilot use a single configured owner, verified from platform auth.
*/
export function createPairing({store,clock=Date.now,makeToken=random,makeId=()=>crypto.randomUUID()}){
 if(typeof store?.transact!=="function")throw fail("storage_unavailable");
 const tx=(owner,fn)=>{if(!validOwner(owner))throw fail("unauthorized");return store.transact(owner,state=>fn(state??empty()));};
 return {
  async issue(owner){
   const code=makeToken(),hash=await digest(code),now=clock();
   if(!TOKEN.test(code))throw fail("randomness_failure");
   return tx(owner,s=>({state:{...s,pairing:{hash,expiresAt:now+CODE_TTL}},result:{code,expiresAt:now+CODE_TTL}}));
  },
  async redeem(owner,code){
   if(typeof code!=="string"||!TOKEN.test(code))throw fail("invalid_pairing");
   const hash=await digest(code),token=makeToken(),tokenHash=await digest(token),deviceId=makeId(),now=clock();
   if(!TOKEN.test(token)||!DEVICE.test(deviceId))throw fail("randomness_failure");
   return tx(owner,s=>{
    if(!s.pairing||s.pairing.expiresAt<=now||s.pairing.hash!==hash)throw fail("invalid_pairing");
    return {state:{pairing:null,device:{id:deviceId,tokenHash,expiresAt:now+DEVICE_TTL,lastSeen:null}},result:{deviceId,token,expiresAt:now+DEVICE_TTL}};
   });
  },
  async heartbeat(owner,deviceId,token,consumer=null){
   if(!validConsumer(consumer))throw fail("invalid_consumer");
   if(!DEVICE.test(deviceId??"")||typeof token!=="string"||!TOKEN.test(token))throw fail("unauthorized");
   const tokenHash=await digest(token),now=clock();
   return tx(owner,s=>{
    if(!s.device||s.device.id!==deviceId||s.device.expiresAt<=now||s.device.tokenHash!==tokenHash)throw fail("unauthorized");
    return {state:{...pruneCommand(s,now),device:{...s.device,lastSeen:now,...(consumer?{consumerReport:{...consumer,reportedAt:now}}:{})}},result:{connected:true,expiresAt:s.device.expiresAt}};
   });
  },
  async revoke(owner){return tx(owner,()=>({state:empty(),result:{revoked:true}}));},
  async status(owner){const now=clock();return tx(owner,s=>{
   const d=s.device,paired=!!d&&d.expiresAt>now,online=paired&&Number.isSafeInteger(d.lastSeen)&&d.lastSeen<=now&&now-d.lastSeen<=HEARTBEAT_TTL;
   return {state:s,result:{servidor:"operacional",extensao_chrome:online?"conectada":"desconectada",pareamento:paired?"pareado":"nao_pareado",verificado_em:new Date(now).toISOString(),ultimo_contato:paired&&Number.isSafeInteger(d.lastSeen)?new Date(d.lastSeen).toISOString():null}};
  });}
 };
}
