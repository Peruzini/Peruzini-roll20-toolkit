(function(root){
"use strict";
function planInventory(current,patch){
  const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const keys=(v,allowed)=>obj(v)&&Object.keys(v).every(k=>allowed.includes(k));
  const own=(v,k)=>obj(v)&&Object.hasOwn(v,k);
  const fail=m=>{throw Error(m)};
  const norm=v=>typeof v==="string"?v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase():"";
  const id=v=>typeof v==="string"&&v.trim()===v&&v.length>0&&v.length<=128;
  const quantity=v=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=1&&v<=1000000;
  const money=v=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=1000000000;
  const weight=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1000000;
  function observedNumber(v,valid){
    if(typeof v==="string"&&/^\d+(?:\.\d+)?$/.test(v.trim()))v=Number(v);
    return valid(v)?v:null;
  }
  function observedEquipped(v){
    if(typeof v==="boolean")return v;
    if(obj(v)&&typeof v.checked==="boolean")return v.checked;
    if(v==="1"||v==="on")return true;
    if(v==="0")return false;
    return null;
  }
  if(!keys(patch,["schemaVersion","target","inventory","currency"])||patch.schemaVersion!=="0.5.0")fail("Patch de inventário inválido.");
  if(!keys(patch.target,["campaignId","characterId"])||!id(patch.target.campaignId)||!id(patch.target.characterId))fail("IDs obrigatórios.");
  if(current?.schemaVersion!=="0.3.0"||current.system!=="dnd5e-classic-candidate"||current.identity?.campaignId!==patch.target.campaignId||current.identity?.characterId!==patch.target.characterId)fail("Alvo não corresponde à ficha aberta.");
  const items=patch.inventory??[];
  if(!Array.isArray(items)||items.length>200)fail("Lista de inventário inválida.");
  const coins=patch.currency??{};
  if(!keys(coins,["cp","sp","ep","gp","pp"]))fail("Moeda inválida.");
  for(const [coin,value] of Object.entries(coins))if(!money(value))fail("Valor de moeda inválido: "+coin);
  for(const item of items){
    if(!keys(item,["name","quantity","unitWeightLb","equipped"])||!norm(item.name)||item.name.length>200||!quantity(item.quantity))fail("Nome ou quantidade inválidos.");
    if(own(item,"unitWeightLb")&&item.unitWeightLb!==null&&!weight(item.unitWeightLb))fail("Peso unitário inválido.");
    if(own(item,"equipped")&&typeof item.equipped!=="boolean")fail("Estado equipado deve ser booleano.");
  }
  const operations=[],seen=new Set();
  const rows=current.repeated?.equipment?.rows??[];
  const attacks=current.repeated?.attacks?.rows??[];
  const add=(path,before,after,status,reason,extra={})=>operations.push({path,before:before??null,after,status,reason,...extra});
  function compare(path,raw,desired,parse,conflict,rowId){
    if(conflict||raw===undefined||raw===null){add(path,raw,desired,"blocked","Campo não observado ou conflitante.",{rowId});return;}
    if(typeof raw==="string"&&raw.trim()===""){add(path,raw,desired,"fill","Campo observado vazio; candidato em simulação.",{rowId});return;}
    const parsed=parse(raw);
    if(parsed===null)add(path,raw,desired,"blocked","Representação atual não reconhecida.",{rowId});
    else if(parsed===desired)add(path,parsed,desired,"unchanged","Valor já presente.",{rowId});
    else add(path,parsed,desired,"preserve","Valor existente mantido; sem alteração automática.",{rowId});
  }
  let knownRequestedWeightLb=0,unknownRequestedWeightItems=0;
  for(const item of items){
    const key=norm(item.name),path="inventory."+key;
    if(seen.has(key)){add(path,null,item,"duplicate","Nome repetido no arquivo; não somar quantidades.");continue;}
    seen.add(key);
    if(item.unitWeightLb==null)unknownRequestedWeightItems++;
    else knownRequestedWeightLb+=item.unitWeightLb*item.quantity;
    const matches=rows.filter(r=>r.sourceSection==="inventory"&&norm(r.fields?.itemname)===key);
    const possibleAttack=attacks.some(r=>norm(r.fields?.atkname)===key);
    if(matches.length>1){add(path,null,item,"blocked","Mais de uma linha existente com o mesmo nome.");continue;}
    if(!matches.length){add(path,null,item,"blocked","Novo item candidato; cobertura parcial não confirma ausência.",{candidateCreate:true,possibleExistingAttack:possibleAttack});continue;}
    const r=matches[0];
    if(r.conflicts?.includes("itemname")||!id(r.rowId)){add(path,null,item,"blocked","Identidade da linha não confirmada.");continue;}
    add(path+".name",r.fields.itemname,item.name,"unchanged","Nome equivalente; não duplicar linha.",{rowId:r.rowId,possibleExistingAttack:possibleAttack});
    compare(path+".quantity",r.fields.itemcount,item.quantity,v=>observedNumber(v,quantity),r.conflicts?.includes("itemcount"),r.rowId);
    if(item.unitWeightLb!=null)compare(path+".unitWeightLb",r.fields.itemweight,item.unitWeightLb,v=>observedNumber(v,weight),r.conflicts?.includes("itemweight"),r.rowId);
    if(own(item,"equipped"))compare(path+".equipped",r.fields.equipped,item.equipped,observedEquipped,r.conflicts?.includes("equipped"),r.rowId);
  }
  for(const [coin,value] of Object.entries(coins)){
    const raw=current.sections?.currency?.[coin],path="currency."+coin;
    if(current.coverage?.scalarConflicts?.includes(coin)||raw==null)add(path,raw,value,"blocked","Moeda não observada ou conflitante.");
    else if(typeof raw==="string"&&raw.trim()==="")add(path,raw,value,"fill","Campo observado vazio; candidato em simulação.");
    else {
      const parsed=observedNumber(raw,money);
      if(parsed===null)add(path,raw,value,"blocked","Saldo atual inválido.");
      else if(parsed===value)add(path,parsed,value,"unchanged","Saldo já corresponde.");
      else add(path,parsed,value,"review","Saldo absoluto solicitado explicitamente; exige confirmação futura. Não somar.");
    }
  }
  return {schemaVersion:"0.5.0",mode:"inventory-simulation",writeAllowed:false,target:{...patch.target},operations,summary:Object.fromEntries(["fill","unchanged","preserve","blocked","duplicate","review"].map(s=>[s,operations.filter(o=>o.status===s).length])),weight:{knownRequestedWeightLb:Math.round(knownRequestedWeightLb*1e6)/1e6,unknownRequestedWeightItems,complete:unknownRequestedWeightItems===0,scope:"unique-requested-items-only"},attackPolicy:{mode:"preserve",observedRows:attacks.length,create:false,update:false,delete:false}};
}
const api={planInventory};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniInventory=api;
})(globalThis);
