const prefix="/api/bridge/v1/",json=(v,status=200)=>Response.json(v,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
async function parse(request,limit){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("content-type")||"")||!request.body||Number(request.headers.get("content-length"))>limit)throw Error("invalid_body");
 const reader=request.body.getReader(),decoder=new TextDecoder();let text="",n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel();throw Error("invalid_body");}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}finally{reader.releaseLock();}
}
export function createCommandRoutes({channel,ownerForRequest,rateLimit}){
 return async request=>{
  const path=new URL(request.url).pathname;
  if(![prefix+"command-poll",prefix+"command-result"].includes(path))return null;
  if(request.method!=="POST")return json({error:"method_not_allowed"},405);
  const owner=await ownerForRequest(request);
  const auth=/^Bearer ([0-9a-f]{64})$/.exec(request.headers.get("authorization")||"");
  if(!owner||!auth)return json({error:"unauthorized"},401);
  const poll=path.endsWith("command-poll");
  try{
   if(rateLimit&&!await rateLimit(poll?"command-poll":"command-result",poll?30:20))return json({error:"rate_limited"},429);
   const body=await parse(request,poll?4096:140*1024),keys=poll?(Object.hasOwn(body??{},"waitMs")?["deviceId","waitMs"]:["deviceId"]):["deviceId","result"];
   if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==keys.length||keys.some(k=>!Object.hasOwn(body,k)))return json({error:"invalid_body"},400);
   if(!poll)return json(await channel.submit(owner,body.deviceId,auth[1],body.result));
   const wait=body.waitMs??0;if(!Number.isSafeInteger(wait)||wait<0||wait>7000)return json({error:"invalid_body"},400);
   const deadline=Date.now()+wait;
   let value=await channel.poll(owner,body.deviceId,auth[1]);
   while(!value.command&&Date.now()<deadline&&!request.signal.aborted){
    await new Promise(resolve=>setTimeout(resolve,Math.min(750,Math.max(0,deadline-Date.now()))));
    if(request.signal.aborted)break;
    value=await channel.poll(owner,body.deviceId,auth[1],{recordContact:false});
   }
   return json(value);
  }catch(e){const status=e.code==="unauthorized"?401:e.code==="command_unavailable"?409:e.code==="invalid_result"||e.message==="invalid_body"||e instanceof SyntaxError?400:503;return json({error:status===503?"service_unavailable":e.code||"invalid_body"},status);}
 };
}
