(function(root){"use strict";
const scalarSections=["profile","abilities","combat","skills","savingThrows","currency","spellcasting","personality","biography","notes","npcProfile","npcCombat","npcAbilities","npcSkills","npcSaves","npcSpellcasting"];
const repeatingGroups={...{"npctrait":"npcTraits","npcaction":"npcActions","npcbonusaction":"npcBonusActions","npcreaction":"npcReactions","npcaction-l":"npcLegendaryActions","npcaction-m":"npcMythicActions"},attack:"attacks",inventory:"equipment",traits:"features",proficiencies:"proficiencies",resource:"resources",spell:"spells",...Object.fromEntries(["cantrip",1,2,3,4,5,6,7,8,9].map(n=>["spell-"+n,"spells"]))};
const own=(o,k)=>Object.hasOwn(o,k);
const obj=o=>!!o&&typeof o==="object"&&!Array.isArray(o);
const validField=v=>typeof v==="string"&&/^[a-z][a-z0-9_]{0,127}$/i.test(v)&&!/(?:password|credential|token|cookie|session|authorization|secret)/i.test(v);
const validId=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
function validSelection(s){
 if(!obj(s)||!own(s,"section")||Object.keys(s).some(k=>!["section","rowId","fields"].includes(k)))return false;
 if(!scalarSections.includes(s.section)&&!own(repeatingGroups,s.section))return false;
 if(own(s,"rowId")&&(!own(repeatingGroups,s.section)||!validId(s.rowId)))return false;
 if(own(s,"fields")&&(!Array.isArray(s.fields)||s.fields.length<1||s.fields.length>40||!s.fields.every(validField)||new Set(s.fields).size!==s.fields.length))return false;
 return true;
}
function sameSelection(a,b){
 return validSelection(a)&&validSelection(b)&&a.section===b.section&&a.rowId===b.rowId&&JSON.stringify(a.fields??null)===JSON.stringify(b.fields??null);
}
function validSelectedData(d,s){
 if(!validSelection(s)||!obj(d)||!obj(d.coverage)||!sameSelection(d.coverage.selection,s)||!obj(d.sections)||!obj(d.repeated))return false;
 const allowed=k=>validField(k)&&(!s.fields||s.fields.includes(k));
 const fieldsOk=o=>obj(o)&&Object.keys(o).every(allowed);
 const scalar=scalarSections.includes(s.section);
 const sc=d.coverage.scalarConflicts,rc=d.coverage.rowConflicts;
 if(!Array.isArray(sc)||!Array.isArray(rc))return false;
 if(scalar)return Object.keys(d.sections).length===1&&own(d.sections,s.section)&&fieldsOk(d.sections[s.section])&&Object.keys(d.repeated).length===0&&rc.length===0&&sc.every(k=>allowed(k)&&own(d.sections[s.section],k));
 const group=repeatingGroups[s.section],value=d.repeated[group];
 if(Object.keys(d.sections).length||Object.keys(d.repeated).length!==1||!own(d.repeated,group)||!obj(value)||!Array.isArray(value.rows)||sc.length)return false;
 if(value.status!==(value.rows.length?"observed-partial":"not-observed"))return false;
 const seen=new Set(),conflicts=new Set();
 for(const r of value.rows){
  if(!obj(r)||!validId(r.rowId)||seen.has(r.rowId)||r.sourceSection!==s.section||(s.rowId&&r.rowId!==s.rowId)||!fieldsOk(r.fields)||!Object.keys(r.fields).length||!Array.isArray(r.conflicts)||!r.conflicts.every(k=>allowed(k)&&own(r.fields,k)))return false;
  seen.add(r.rowId);for(const k of r.conflicts)conflicts.add(r.sourceSection+":"+r.rowId+":"+k);
 }
 return rc.length===conflicts.size&&rc.every(k=>conflicts.has(k));
}

const api={scalarSections,repeatingGroups,validSelection,validSelectedData};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniReadSelection=api;
})(globalThis);
