(function(root){
"use strict";
function validateOrigin(origin){
 const u=new URL(origin);
 if(u.protocol!=="https:"||u.origin!==origin||!u.hostname.endsWith(".chatgpt.site")||u.username||u.password)throw Error("Expected exact HTTPS ChatGPT Sites origin");
 return u.origin;
}
async function probe(origin,{fetcher=fetch}={}){
 const url=validateOrigin(origin)+"/api/status";
 async function attempt(credentials){
  try{
   const res=await fetcher(url,{method:"GET",credentials,cache:"no-store",redirect:"manual",headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
   if(res.type==="opaqueredirect"||res.status>=300&&res.status<400)return {outcome:"redirect",httpStatus:res.status||null};
   if(!res.ok)return {outcome:"http_error",httpStatus:res.status};
   if(!/^application\/json(?:;|$)/i.test(res.headers.get("content-type")||""))return {outcome:"unexpected_response",httpStatus:res.status};
   const value=await res.json();
   // Never retain or display response body, headers, cookies or identity.
   const valid=value?.servidor==="operacional"&&["conectada","desconectada"].includes(value.extensao_chrome)&&["pareado","nao_pareado"].includes(value.pareamento)&&Number.isFinite(Date.parse(value.verificado_em));
   return {outcome:valid?"worker_status":"unexpected_response",httpStatus:res.status};
  }catch{return {outcome:"network_error",httpStatus:null};}
 }
 const omit=await attempt("omit"),include=await attempt("include");
 const denied=x=>x.outcome==="redirect"||x.outcome==="http_error"&&[401,403].includes(x.httpStatus);
 const conclusion=denied(omit)&&include.outcome==="worker_status"?"authenticated_read_confirmed":omit.outcome==="worker_status"?"unexpected_unauthenticated_access":denied(include)?"authentication_not_available":"inconclusive";
 return {omit,include,conclusion};
}
const api={probe,validateOrigin};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniSitesProbe=api;
})(globalThis);
