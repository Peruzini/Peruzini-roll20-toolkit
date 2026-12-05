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
const npcMapping={"npcProfile":["npc","npc_name","npc_type","npc_challenge","npc_xp","npc_languages","npc_senses","npc_vulnerabilities","npc_resistances","npc_immunities","npc_condition_immunities"],"npcCombat":["npc_ac","npc_actype","actype","npc_speed","hp","hp_max","npc_hpformula","npc_legendary_actions","pb","initiative_bonus"],"npcAbilities":["strength","dexterity","constitution","intelligence","wisdom","charisma","strength_base","strength_mod","dexterity_base","dexterity_mod","constitution_base","constitution_mod","intelligence_base","intelligence_mod","wisdom_base","wisdom_mod","charisma_base","charisma_mod"],"npcSkills":["npc_acrobatics_base","npc_acrobatics","npc_animal_handling_base","npc_animal_handling","npc_arcana_base","npc_arcana","npc_athletics_base","npc_athletics","npc_deception_base","npc_deception","npc_history_base","npc_history","npc_insight_base","npc_insight","npc_intimidation_base","npc_intimidation","npc_investigation_base","npc_investigation","npc_medicine_base","npc_medicine","npc_nature_base","npc_nature","npc_perception_base","npc_perception","npc_performance_base","npc_performance","npc_persuasion_base","npc_persuasion","npc_religion_base","npc_religion","npc_sleight_of_hand_base","npc_sleight_of_hand","npc_stealth_base","npc_stealth","npc_survival_base","npc_survival"],"npcSaves":["npc_str_save_base","npc_str_save","npc_dex_save_base","npc_dex_save","npc_con_save_base","npc_con_save","npc_int_save_base","npc_int_save","npc_wis_save_base","npc_wis_save","npc_cha_save_base","npc_cha_save"],"npcSpellcasting":["npcspellcastingflag","spellcasting_ability","npc_spelldc","npc_spellattackmod"]};
const npcGroups={"npctrait":"npcTraits","npcaction":"npcActions","npcbonusaction":"npcBonusActions","npcreaction":"npcReactions","npcaction-l":"npcLegendaryActions","npcaction-m":"npcMythicActions"};
const allMapping={...mapping,...npcMapping};
function detectorScope(selection){
 if(Object.hasOwn(allMapping,selection.section))return {scalarKeys:allMapping[selection.section].filter(k=>!selection.fields||selection.fields.includes(k))};
 return {section:selection.section,rowId:selection.rowId??null,fields:selection.fields??null};
}
function assemble(snapshot, resolved, selection=null) {
  if(resolved?.status!=="identified-candidate"||!resolved.identity||!snapshot) throw Error("Identidade ou ficha indisponível.");
  const id=resolved.identity;
  const npc=id.sheetMode==="npc";
  if(id.sheetMode&&snapshot.sheetMode!==id.sheetMode)throw Error("Modo de ficha mudou.");
  const npcSelection=selection&&(Object.hasOwn(npcMapping,selection.section)||Object.hasOwn(npcGroups,selection.section));
  if(selection&&(npcSelection!==npc)&&!(npc&&/^spell-/.test(selection.section)))throw Error("Seção incompatível com o modo de ficha.");
  const activeMapping=npc?npcMapping:mapping;
  if(snapshot.characterIds?.length!==1||snapshot.characterIds[0]!==id.characterId||snapshot.characterNames?.length!==1||snapshot.characterNames[0]!==id.characterName) throw Error("Ficha mudou durante a leitura.");
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const scalar=Object.create(null), conflicts=[];
  const scope=selection?detectorScope(selection):null;
  const fields=(Array.isArray(snapshot.fields)?snapshot.fields:[]).filter(f=>!scope||(scope.scalarKeys?!f.section&&scope.scalarKeys.includes(f.name?.slice(5)):f.section===scope.section&&(!scope.rowId||f.rowId===scope.rowId)&&(!scope.fields||scope.fields.includes(f.name?.slice(5)))));
  for(const f of fields){
    if(f.section||!/^attr_[a-z0-9_]+$/i.test(f.name))continue;
    const k=f.name.slice(5);
    if(!Object.values(activeMapping).some(keys=>keys.includes(k)))continue;
    if(Object.hasOwn(scalar,k)&&!same(scalar[k],f.value)){if(!conflicts.includes(k))conflicts.push(k);continue;}
    scalar[k]=f.value;
  }
  const sections={};
  for(const [name,keys] of Object.entries(activeMapping)) if(!selection||selection.section===name)sections[name]=Object.fromEntries(keys.filter(k=>!scope||scope.scalarKeys?.includes(k)).map(k=>[k,conflicts.includes(k)||!Object.hasOwn(scalar,k)?null:scalar[k]]));
  const groups=npc?Object.fromEntries(["spells",...Object.values(npcGroups)].map(k=>[k,new Map()])):{attacks:new Map(),equipment:new Map(),spells:new Map(),features:new Map(),proficiencies:new Map(),resources:new Map()};
  const sectionMap=npc?{...npcGroups,spell:"spells"}:{attack:"attacks",inventory:"equipment",traits:"features",proficiencies:"proficiencies",resource:"resources",spell:"spells"};
  const rowConflicts=[];
  // Classic NPC action checkbox and its hidden persistence mirrors have the
  // same name. Only a unique, typed editable checkbox is authoritative.
  const attackControls=new Map();
  if(npc)for(const f of fields){
    if(f.name!=="attr_attack_flag"||!Object.hasOwn(npcGroups,f.section)||!f.rowId)continue;
    const k=f.section+":"+f.rowId;
    const list=attackControls.get(k)||[];list.push(f);attackControls.set(k,list);
  }
  const attackCheckboxes=new Map();
  for(const [k,list] of attackControls){
    const boxes=list.filter(f=>f.control?.type==="checkbox"&&f.control.editable===true&&typeof f.value?.checked==="boolean");
    if(boxes.length===1&&list.every(f=>f===boxes[0]||f.control?.type==="hidden"&&f.control.editable===false))attackCheckboxes.set(k,boxes[0]);
  }
  for(const f of fields){
    const m=/^spell-(cantrip|[1-9])$/.exec(f.section||"");
    const group=m?"spells":Object.hasOwn(sectionMap,f.section)?sectionMap[f.section]:null;
    if(!group||!f.rowId||!/^[-A-Za-z0-9_]+$/.test(f.rowId)||!/^attr_[a-z0-9_]+$/i.test(f.name))continue;
    const key=f.section+":"+f.rowId;
    const row=groups[group].get(key)||{rowId:f.rowId,sourceSection:f.section,fields:Object.create(null),conflicts:[]};
    const name=f.name.slice(5);
    if(name==="attack_flag"&&attackCheckboxes.has(key)&&f!==attackCheckboxes.get(key))continue;
    if(Object.hasOwn(row.fields,name)&&!same(row.fields[name],f.value)){row.fields[name]=null;if(!row.conflicts.includes(name)){row.conflicts.push(name);rowConflicts.push(key+":"+name);}}
    else if(!row.conflicts.includes(name))row.fields[name]=f.value;
    groups[group].set(key,row);
  }
  const repeated=Object.fromEntries(Object.entries(groups).filter(([k])=>!selection||(!scope.scalarKeys&&k===(/^spell-/.test(selection.section)?'spells':sectionMap[selection.section]))).map(([k,v])=>[k,{status:v.size?"observed-partial":"not-observed",rows:[...v.values()]}]));
  const npcControls=npc?fields.filter(f=>f.control&&((!f.section&&Object.values(npcMapping).some(keys=>keys.includes(f.name?.slice(5))))||Object.hasOwn(npcGroups,f.section))&&/^attr_[a-z0-9_]+$/i.test(f.name)&&!/(?:password|credential|token|cookie|session|authorization|secret)/i.test(f.name)).slice(0,160).map(f=>({field:f.name.slice(5),section:f.section??null,rowId:f.rowId??null,...f.control})):null;
  return {schemaVersion:"0.3.0",system:"dnd5e-classic-candidate",identity:{campaignId:id.campaignId,characterId:id.characterId,characterName:id.characterName,campaignName:resolved.campaignName||null},coverage:{status:"partial",reason:"Somente campos DOM presentes; ausência não significa zero ou lista vazia confirmada.",scalarConflicts:conflicts,rowConflicts,...(id.sheetMode?{sheetMode:id.sheetMode}:{}),...(npc?{npcControls,npcPresentation:Array.isArray(snapshot.npcPresentation)?snapshot.npcPresentation:[],npcNativeRows:Array.isArray(snapshot.npcNativeRows)?snapshot.npcNativeRows:[]}:{}),...(selection?{selection}: {})},sections,repeated};
}
const api={assemble,detectorScope};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniExporter=api;
})(globalThis);
