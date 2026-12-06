(function(root){
"use strict";
function plan(current,patch) {
  const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const fail=m=>{throw Error(m)};
  const keys=(o,allowed)=>record(o)&&Object.keys(o).every(k=>allowed.includes(k));
  const own=(o,k)=>record(o)&&Object.hasOwn(o,k);
  const nonempty=v=>typeof v==="string"&&v.trim().length>0;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const norm=v=>typeof v==="string"?v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase():"";
  if(!keys(patch,["schemaVersion","target","sections","repeated"])||patch.schemaVersion!=="0.4.0")fail("Formato de importação inválido.");
  if(!keys(patch.target,["campaignId","characterId"])||!nonempty(patch.target.campaignId)||!nonempty(patch.target.characterId))fail("IDs obrigatórios.");
  if(current?.schemaVersion!=="0.3.0"||current.system!=="dnd5e-classic-candidate"||current.identity?.campaignId!==patch.target.campaignId||current.identity?.characterId!==patch.target.characterId)fail("Alvo não corresponde à ficha aberta.");
  const allowed={profile:["class","level","race","background","alignment","experience"],abilities:["strength","dexterity","constitution","intelligence","wisdom","charisma"],combat:["speed","hp","hp_temp"],currency:["cp","sp","ep","gp","pp"],spellcasting:["spellcasting_ability"],personality:["personality_traits","ideals","bonds","flaws"],biography:["backstory","other_proficiencies","other_traits","allies_and_organizations","treasure","age","height","weight","eyes","skin","hair"],notes:["equipment","features_and_traits"]};
  const repeat={equipment:{name:"itemname",section:"inventory",fields:["itemname","itemcount","itemweight","itemcontent","itemmodifiers","equipped"]},spells:{name:"spellname",fields:["spellname","spellschool","spellcastingtime","spellrange","spellduration","spellcomp_v","spellcomp_s","spellcomp_m","spellcomp_materials","spelldescription","spellathigherlevels","spellritual","spellconcentration"]},attacks:{name:"atkname",section:"attack",fields:["atkname","atkrange","dmgbase","dmgtype","atkdesc"]},features:{name:"name",section:"traits",fields:["name","description","source","source_type"]}};
  if(patch.sections!==undefined&&!keys(patch.sections,Object.keys(allowed)))fail("Seção escalar não permitida.");
  if(patch.repeated!==undefined&&!keys(patch.repeated,Object.keys(repeat)))fail("Seção repetida não permitida.");
  const operations=[];
  const add=(path,before,after,status,reason)=>operations.push({path,before:before??null,after,status,reason});
  function compare(path,before,after,conflict=false){
    if(conflict||before===undefined||before===null)add(path,before,after,"blocked","Campo não observado ou conflitante.");
    else if(same(before,after))add(path,before,after,"unchanged","Valor já presente.");
    else if(typeof before==="string"&&before.trim()==="")add(path,before,after,"fill","Campo observado vazio; simulação.");
    else add(path,before,after,"preserve","Valor existente preservado.");
  }
  for(const [section,values] of Object.entries(patch.sections||{})){
    if(!keys(values,allowed[section]))fail("Campo não permitido: "+section);
    for(const [name,value] of Object.entries(values)){
      if(!nonempty(value)||value.length>50000)fail("Valor deve ser texto não vazio: "+name);
      compare(section+"."+name,current.sections?.[section]?.[name],value,current.coverage?.scalarConflicts?.includes(name));
    }
  }
  for(const [group,rows] of Object.entries(patch.repeated||{})){
    const spec=repeat[group];
    if(!Array.isArray(rows)||rows.length>200)fail("Lista inválida: "+group);
    const seen=new Set(),existing=current.repeated?.[group]?.rows||[];
    for(const row of rows){
      if(!keys(row,["sourceSection","fields"])||!keys(row.fields,spec.fields)||!nonempty(row.fields[spec.name]))fail("Linha inválida: "+group);
      const section=row.sourceSection;
      if(group==="spells"?!/^spell-(cantrip|[1-9])$/.test(section):section!==spec.section)fail("Seção de origem inválida.");
      for(const [k,v] of Object.entries(row.fields))if(!nonempty(v)||v.length>50000)fail("Valor inválido: "+k);
      const label=row.fields[spec.name],nameKey=norm(label),key=section+":"+nameKey,path=group+"."+key;
      if(seen.has(key)){add(path,null,label,"duplicate","Duplicado no próprio arquivo.");continue;}
      seen.add(key);
      const matched=existing.filter(r=>r.sourceSection===section&&norm(r.fields?.[spec.name])===nameKey);
      if(matched.length>1){add(path,null,label,"blocked","Múltiplas linhas existentes com o mesmo nome.");continue;}
      if(!matched.length){add(path,null,row.fields,"blocked","Nova linha candidata; inventário parcial não comprova ausência.");continue;}
      const match=matched[0];
      for(const [field,v] of Object.entries(row.fields)){
        const p=path+"."+field;
        if(field===spec.name)add(p,match.fields[field],v,"unchanged","Nome equivalente após normalização.");
        else compare(p,match.fields?.[field],v,match.conflicts?.includes(field));
      }
    }
  }
  return {schemaVersion:"0.4.0",mode:"simulation",writeAllowed:false,target:{campaignId:patch.target.campaignId,characterId:patch.target.characterId},operations,summary:Object.fromEntries(["fill","unchanged","preserve","blocked","duplicate"].map(s=>[s,operations.filter(o=>o.status===s).length]))};
}
const api={plan};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniImporter=api;
})(globalThis);
