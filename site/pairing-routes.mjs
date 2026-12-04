// Integrate only with verified Sites authentication and durable atomic storage.
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const json=(body,status=200)=>Response.json(body,{status,headers});
const error=(code,status)=>json({error:code},status);
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const limitByAction={issue:5,pair:12,heartbeat:30,revoke:10};
async function body(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||""))throw Error("invalid_body");
 if(!request.body||Number(request.headers.get("content-length"))>4096)throw Error("invalid_body");
 const reader=request.body.getReader(),decoder=new TextDecoder();
 let text="",bytes=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   bytes+=value.byteLength;
   if(bytes>4096){await reader.cancel();throw Error("invalid_body");}
   text+=decoder.decode(value,{stream:true});
  }
  text+=decoder.decode();
 }finally{reader.releaseLock();}
 return JSON.parse(text);
}
export function createPairingRoutes({pairing,ownerForRequest,deviceOwner,siteOrigin,rateLimit}){
 if(!pairing||typeof ownerForRequest!=="function"||typeof deviceOwner!=="string"||!deviceOwner||new URL(siteOrigin).origin!==siteOrigin||!siteOrigin.startsWith("https://"))throw Error("missing_verified_runtime_configuration");
 // deviceOwner is derived from private deployment configuration, never request input.
 return async request=>{
  const path=new URL(request.url).pathname;
  if(!path.startsWith("/api/bridge/v1/"))return null;
  if(request.method!=="POST")return error("method_not_allowed",405);
  const action=path.slice('/api/bridge/v1/'.length);
  if(!Object.hasOwn(limitByAction,action))return error("not_found",404);
  try{
   if(path==="/api/bridge/v1/issue"||path==="/api/bridge/v1/revoke"){
    if(request.headers.get("origin")!==siteOrigin)return error("unauthorized",403);
    const owner=await ownerForRequest(request);
    if(!owner||owner!==deviceOwner)return error("unauthorized",403);
    if(rateLimit&&!(await rateLimit(action,limitByAction[action])))return error("rate_limited",429);
    const args=await body(request);
    if(!exact(args,[]))return error("invalid_body",400);
    return json(await (path.endsWith("/issue")?pairing.issue(owner):pairing.revoke(owner)));
   }
   if(rateLimit&&!(await rateLimit(action,limitByAction[action])))return error("rate_limited",429);
   if(path==="/api/bridge/v1/pair"){
    const args=await body(request);
    if(!exact(args,["code"]))return error("invalid_body",400);
    return json(await pairing.redeem(deviceOwner,args.code));
   }
   if(path==="/api/bridge/v1/heartbeat"){
    const args=await body(request),auth=request.headers.get("authorization")||"";
    const match=/^Bearer ([0-9a-f]{64})$/.exec(auth);
    if(!match||!(exact(args,["deviceId"])||exact(args,["deviceId","consumer"])))return error("unauthorized",401);
    return json(await pairing.heartbeat(deviceOwner,args.deviceId,match[1],args.consumer??null));
   }
   return error("not_found",404);
  }catch(e){
   if(["invalid_pairing","unauthorized"].includes(e.code))return error("unauthorized",401);
   if(e instanceof SyntaxError||e.message==="invalid_body"||e.code==="invalid_consumer")return error("invalid_body",400);
   return error("service_unavailable",503);
  }
 };
}
