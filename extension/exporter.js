(function(root){
"use strict";
  const mapping={
    profile:["character_name","class","level","race","background","alignment","experience"],
    abilities:["strength","dexterity","constitution","intelligence","wisdom","charisma","strength_mod","dexterity_mod","constitution_mod","intelligence_mod","wisdom_mod","charisma_mod"],
    combat:["ac","initiative_bonus","speed","hp","hp_max","hp_temp","hit_dice","hit_dice_max","pb"],
    skills:["acrobatics","animal_handling","arcana","athletics","deception","history","insight","intimidation","investigation","medicine","nature","perception","performance","persuasion","religion","sleight_of_hand","stealth","survival"].flatMap(k=>[k,k+"_bonus",k+"_prof"]),
    savingThrows:["strength","dexterity","constitution","intelligence","wisdom","charisma"].flatMap(k=>[k+"_save_bonus",k+"_save_prof"]),
    currency:["cp","sp","ep","gp","pp"],
    spellcasting:["spellcasting_ability","spell_save_dc","spell_attack_bonus",...Array.from({length:9},(_,i)=>["lvl"+(i+1)+"_slots_total","lvl"+(i+1)+"_slots_expended"]).flat()],
    personality:["personality_traits","ideals","bonds","flaws"],
    biography:["backstory","other_proficiencies","other_traits","allies_and_organizations","treasure","age","height","weight","eyes","skin","hair"],
    notes:["equipment","features_and_traits"]
  };
function detectorScope(selection){
 if(Object.hasOwn(mapping,selection.section))return {scalarKeys:mapping[selection.section].filter(k=>!selection.fields||selection.fields.includes(k))};
 return {section:selection.section,rowId:selection.rowId??null,fields:selection.fields??null};
}
function assemble(snapshot, resolved, selection=null) {
  if(resolved?.status!=="identified-candidate"||!resolved.identity||!snapshot) throw Error("Identidade ou ficha indisponível.");
  const id=resolved.identity;
  if(snapshot.characterIds?.length!==1||snapshot.characterIds[0]!==id.characterId||snapshot.characterNames?.length!==1||snapshot.characterNames[0]!==id.characterName) throw Error("Ficha mudou durante a leitura.");
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const scalar=Object.create(null), conflicts=[];
  const scope=selection?detectorScope(selection):null;
  const fields=(Array.isArray(snapshot.fields)?snapshot.fields:[]).filter(f=>!scope||(scope.scalarKeys?!f.section&&scope.scalarKeys.includes(f.name?.slice(5)):f.section===scope.section&&(!scope.rowId||f.rowId===scope.rowId)&&(!scope.fields||scope.fields.includes(f.name?.slice(5)))));
  for(const f of fields){
    if(f.section||!/^attr_[a-z0-9_]+$/i.test(f.name))continue;
    const k=f.name.slice(5);
    if(!Object.values(mapping).some(keys=>keys.includes(k)))continue;
    if(Object.hasOwn(scalar,k)&&!same(scalar[k],f.value)){if(!conflicts.includes(k))conflicts.push(k);continue;}
    scalar[k]=f.value;
  }
  const sections={};
  for(const [name,keys] of Object.entries(mapping)) if(!selection||selection.section===name)sections[name]=Object.fromEntries(keys.filter(k=>!scope||scope.scalarKeys?.includes(k)).map(k=>[k,conflicts.includes(k)||!Object.hasOwn(scalar,k)?null:scalar[k]]));
  const groups={attacks:new Map(),equipment:new Map(),spells:new Map(),features:new Map(),proficiencies:new Map(),resources:new Map()};
  const sectionMap={attack:"attacks",inventory:"equipment",traits:"features",proficiencies:"proficiencies",resource:"resources",spell:"spells"};
  const rowConflicts=[];
  for(const f of fields){
    const m=/^spell-(cantrip|[1-9])$/.exec(f.section||"");
    const group=m?"spells":Object.hasOwn(sectionMap,f.section)?sectionMap[f.section]:null;
    if(!group||!f.rowId||!/^[-A-Za-z0-9_]+$/.test(f.rowId)||!/^attr_[a-z0-9_]+$/i.test(f.name))continue;
    const key=f.section+":"+f.rowId;
    const row=groups[group].get(key)||{rowId:f.rowId,sourceSection:f.section,fields:Object.create(null),conflicts:[]};
    const name=f.name.slice(5);
    if(Object.hasOwn(row.fields,name)&&!same(row.fields[name],f.value)){row.fields[name]=null;if(!row.conflicts.includes(name)){row.conflicts.push(name);rowConflicts.push(key+":"+name);}}
    else if(!row.conflicts.includes(name))row.fields[name]=f.value;
    groups[group].set(key,row);
  }
  const repeated=Object.fromEntries(Object.entries(groups).filter(([k])=>!selection||(!scope.scalarKeys&&k===(/^spell-/.test(selection.section)?'spells':sectionMap[selection.section]))).map(([k,v])=>[k,{status:v.size?"observed-partial":"not-observed",rows:[...v.values()]}]));
  return {schemaVersion:"0.3.0",system:"dnd5e-classic-candidate",identity:{campaignId:id.campaignId,characterId:id.characterId,characterName:id.characterName,campaignName:resolved.campaignName||null},coverage:{status:"partial",reason:"Somente campos DOM presentes; ausência não significa zero ou lista vazia confirmada.",scalarConflicts:conflicts,rowConflicts,...(selection?{selection}: {})},sections,repeated};
}
const api={assemble,detectorScope};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniExporter=api;
})(globalThis);
