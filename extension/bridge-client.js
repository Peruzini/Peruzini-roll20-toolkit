(function(root){
"use strict";
const secret=/^[0-9a-f]{64}$/,device=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function createClient({origin,fetcher=fetch,clock=Date.now,credentials="omit"}){
 const url=new URL(origin);
 if(url.protocol!=="https:"||url.origin!==origin||url.username||url.password)throw Error("A origem HTTPS exata do Site é obrigatória.");
 if(!["omit","include"].includes(credentials)||credentials==="include"&&!url.hostname.endsWith(".chatgpt.site"))throw Error("Transporte autenticado inválido.");
 // The origin must be pinned by deployment configuration and host permission.
 async function post(route,args,token){
  const headers={"Content-Type":"application/json","Accept":"application/json"};
  if(token)headers.Authorization="Bearer "+token;
  const res=await fetcher(origin+"/api/bridge/v1/"+route,{method:"POST",headers,body:JSON.stringify(args),credentials,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Object.assign(Error("Ponte indisponível ("+res.status+")."),{status:res.status});
  if(!/^application\/json(?:;|$)/i.test(res.headers.get("content-type")||""))throw Error("Resposta da ponte inválida.");
  return res.json();
 }
 function validate(p){
  if(!p||typeof p.token!=="string"||!secret.test(p.token)||!device.test(p.deviceId??"")||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=clock()||p.expiresAt>clock()+31*86400000)throw Error("Credencial da extensão inválida ou expirada.");
  return {deviceId:p.deviceId,token:p.token,expiresAt:p.expiresAt};
 }
 return {
  async pair(code){if(typeof code!=="string"||!secret.test(code))throw Error("Código de pareamento inválido.");return validate(await post("pair",{code}));},
  async poll(credential,waitMs=0){const p=validate(credential);if(!Number.isSafeInteger(waitMs)||waitMs<0||waitMs>7000)throw Error("Espera inválida.");const value=await post("command-poll",{deviceId:p.deviceId,...(waitMs?{waitMs}:{})},p.token);if(!value||!Object.hasOwn(value,"command"))throw Error("Resposta de fila inválida.");return value.command;},
  async submit(credential,result){const p=validate(credential);const value=await post("command-result",{deviceId:p.deviceId,result},p.token);if(value?.accepted!==true)throw Error("Resultado não confirmado.");return true;},
  async heartbeat(credential,consumer=null){const p=validate(credential);const result=await post("heartbeat",{deviceId:p.deviceId,...(consumer?{consumer:{state:consumer.state,httpStatus:consumer.httpStatus}}:{})},p.token);if(result?.connected!==true||result.expiresAt!==p.expiresAt)throw Error("Heartbeat não confirmado.");return {connected:true,expiresAt:p.expiresAt};}
 };
}
const api={createClient};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniBridgeClient=api;
})(globalThis);
