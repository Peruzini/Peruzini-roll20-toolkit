(function(root){
"use strict";
function planNarrative(current,patch){
  const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const keys=(v,a)=>obj(v)&&Object.keys(v).every(k=>a.includes(k));
  const text=(v,max=50000)=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
  const id=v=>text(v,128)&&v.trim()===v;
  const norm=v=>typeof v==="string"?v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase():"";
  const fail=m=>{throw Error(m)};
  if(!keys(patch,["schemaVersion","target","narrative","features","languages"])||patch.schemaVersion!=="0.7.0")fail("Patch narrativo inválido.");
  if(!keys(patch.target,["campaignId","characterId"])||!id(patch.target.campaignId)||!id(patch.target.characterId))fail("IDs obrigatórios.");
  if(current?.schemaVersion!=="0.3.0"||current.system!=="dnd5e-classic-candidate"||current.identity?.campaignId!==patch.target.campaignId||current.identity?.characterId!==patch.target.characterId)fail("Alvo não corresponde à ficha aberta.");
  const narrative=patch.narrative??{},features=patch.features??[],languages=patch.languages??[];
  const map={personalityTraits:["personality","personality_traits"],ideals:["personality","ideals"],bonds:["personality","bonds"],flaws:["personality","flaws"],backstory:["biography","backstory"],alliesAndOrganizations:["biography","allies_and_organizations"],otherTraits:["biography","other_traits"],treasure:["biography","treasure"]};
  if(!keys(narrative,Object.keys(map))||Object.values(narrative).some(v=>!text(v)))fail("Campo narrativo inválido ou não autorizado.");
  if(!Array.isArray(features)||features.length>200||!Array.isArray(languages)||languages.length>100)fail("Listas inválidas.");
  for(const f of features)if(!keys(f,["name","description","source","minCharacterLevel"])||!text(f.name,200)||!text(f.description)||!text(f.source,200)||!Number.isInteger(f.minCharacterLevel)||f.minCharacterLevel<1||f.minCharacterLevel>20)fail("Característica inválida.");
  for(const l of languages)if(!keys(l,["name","spoken","read","written"])||!text(l.name,200)||["spoken","read","written"].some(k=>typeof l[k]!=="boolean")||!(l.spoken||l.read||l.written))fail("Idioma inválido.");
  const operations=[];
  const add=(path,before,after,status,reason,extra={})=>operations.push({path,before:before??null,after,status,reason,...extra});
  function compare(path,raw,desired,conflict,rowId){
    if(conflict||raw==null||typeof raw!=="string")add(path,raw,desired,"blocked","Campo não observado ou conflitante.",{rowId});
    else if(raw===desired)add(path,raw,desired,"unchanged","Texto já presente.",{rowId});
    else if(raw.trim()==="")add(path,raw,desired,"fill","Campo observado vazio; simulação.",{rowId});
    else add(path,raw,desired,"preserve","Texto existente mantido integralmente.",{rowId});
  }
  for(const [k,v] of Object.entries(narrative)){
    const [section,field]=map[k];
    compare("narrative."+k,current.sections?.[section]?.[field],v,current.coverage?.scalarConflicts?.includes(field));
  }
  const rawLevel=current.sections?.profile?.level;
  const level=/^\d+$/.test(String(rawLevel??""))?Number(rawLevel):null;
  const seen=new Set(),rows=current.repeated?.features?.rows??[];
  for(const f of features){
    const key=norm(f.name),path="features."+key;
    if(seen.has(key)){add(path,null,f,"duplicate","Característica repetida.");continue;}
    seen.add(key);
    if(level===null||level<f.minCharacterLevel){add(path,level,f,"blocked","Nível mínimo não comprovado.");continue;}
    const matches=rows.filter(r=>r.sourceSection==="traits"&&norm(r.fields?.name)===key);
    if(matches.length!==1){add(path,null,f,"blocked",matches.length?"Linhas ambíguas.":"Nova característica: cobertura parcial.",{candidateCreate:matches.length===0});continue;}
    const r=matches[0];
    if(!id(r.rowId)||r.conflicts?.includes("name")){add(path,null,f,"blocked","Identidade da linha não confirmada.");continue;}
    add(path+".name",r.fields.name,f.name,"unchanged","Nome equivalente.",{rowId:r.rowId});
    compare(path+".description",r.fields.description,f.description,r.conflicts?.includes("description"),r.rowId);
    compare(path+".source",r.fields.source,f.source,r.conflicts?.includes("source"),r.rowId);
  }
  const languageRows=current.repeated?.proficiencies?.rows??[],seenLanguages=new Set();
  for(const l of languages){
    const key=norm(l.name),path="languages."+key;
    if(seenLanguages.has(key)){add(path,null,l,"duplicate","Idioma repetido.");continue;}
    seenLanguages.add(key);
    // Do not interpret prose or assume that a language row proves literacy.
    const matches=languageRows.filter(r=>r.sourceSection==="proficiencies"&&["language","idioma"].includes(norm(r.fields?.prof_type))&&norm(r.fields?.name)===key);
    if(matches.length!==1){add(path,null,l,"blocked",matches.length?"Idioma ambíguo.":"Idioma não confirmado na leitura parcial; preservar texto e linhas existentes.");continue;}
    const r=matches[0];
    if(!id(r.rowId)||r.conflicts?.length){add(path,null,l,"blocked","Evidência de idioma conflitante.");continue;}
    add(path,r.fields,l,"review","Idioma encontrado; modos falado, leitura e escrita exigem verificação explícita. Nenhuma substituição.",{rowId:r.rowId});
  }
  return {schemaVersion:"0.7.0",mode:"narrative-simulation",writeAllowed:false,target:{...patch.target},operations,summary:Object.fromEntries(["fill","unchanged","preserve","blocked","duplicate","review"].map(s=>[s,operations.filter(o=>o.status===s).length])),languagePolicy:{preserveExisting:true,inferLiteracy:false},featurePolicy:{create:false,delete:false}};
}
function planBundle(current,patch,modules){
  const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const keys=(v,a)=>obj(v)&&Object.keys(v).every(k=>a.includes(k));
  if(!keys(patch,["schemaVersion","target","inventory","currency","spellcasting","spells","narrative","features","languages","expectations"])||patch.schemaVersion!=="yi02-0.7.0")throw Error("Pacote consolidado inválido.");
  if(!keys(patch.target,["campaignId","characterId"]))throw Error("Alvo inválido.");
  if(patch.expectations!==undefined&&(!keys(patch.expectations,["armorClass"])||!Number.isInteger(patch.expectations.armorClass)||patch.expectations.armorClass<0||patch.expectations.armorClass>40))throw Error("CA esperada inválida.");
  const target=patch.target;
  const i=modules.inventory(current,{schemaVersion:"0.5.0",target,inventory:patch.inventory??[],currency:patch.currency??{}});
  const s=modules.spells(current,{schemaVersion:"0.6.0",target,spellcasting:patch.spellcasting??{},spells:patch.spells??[]});
  const n=modules.narrative(current,{schemaVersion:"0.7.0",target,narrative:patch.narrative??{},features:patch.features??[],languages:patch.languages??[]});
  const operations=[...i.operations.map(o=>({...o,module:"inventory"})),...s.operations.map(o=>({...o,module:"spells"})),...n.operations.map(o=>({...o,module:"narrative"}))];
  if(patch.expectations){
    const raw=current.sections?.combat?.ac,desired=patch.expectations.armorClass;
    const conflict=current.coverage?.scalarConflicts?.includes("ac");
    const observed=!conflict&&raw!=null&&String(raw).trim()!==""&&Number.isFinite(Number(raw));
    operations.push({module:"expectations",path:"combat.ac",before:raw??null,after:desired,status:!observed?"blocked":Number(raw)===desired?"unchanged":"review",reason:"CA apenas para conferência; não sobrescrever."});
  }
  return {schemaVersion:"yi02-0.7.0",mode:"bundle-simulation",writeAllowed:false,target:{...target},operations,summary:Object.fromEntries(["fill","unchanged","preserve","blocked","duplicate","review"].map(s=>[s,operations.filter(o=>o.status===s).length])),weight:i.weight,attackPolicy:s.attackPolicy,slotPolicy:s.slotPolicy,languagePolicy:n.languagePolicy,featurePolicy:n.featurePolicy};
}
const api={planNarrative,planBundle};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniNarrative=api;
})(globalThis);
