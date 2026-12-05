(function(root){
"use strict";
function planSpells(current,patch){
  const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const keys=(v,a)=>obj(v)&&Object.keys(v).every(k=>a.includes(k));
  const own=(v,k)=>obj(v)&&Object.hasOwn(v,k);
  const fail=m=>{throw Error(m)};
  const text=(v,max=50000)=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
  const id=v=>text(v,128)&&v.trim()===v;
  const norm=v=>typeof v==="string"?v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase():"";
  const schools=["abjuration","conjuration","divination","enchantment","evocation","illusion","necromancy","transmutation"];
  const abilities=["strength","dexterity","constitution","intelligence","wisdom","charisma"];
  const damageTypes=["acid","bludgeoning","cold","fire","force","lightning","necrotic","piercing","poison","psychic","radiant","slashing","thunder"];
  if(!keys(patch,["schemaVersion","target","spellcasting","spells"])||patch.schemaVersion!=="0.6.0")fail("Patch de magias inválido.");
  if(!keys(patch.target,["campaignId","characterId"])||!id(patch.target.campaignId)||!id(patch.target.characterId))fail("IDs obrigatórios.");
  if(current?.schemaVersion!=="0.3.0"||current.system!=="dnd5e-classic-candidate"||current.identity?.campaignId!==patch.target.campaignId||current.identity?.characterId!==patch.target.characterId)fail("Alvo não corresponde à ficha aberta.");
  const list=patch.spells??[],casting=patch.spellcasting??{};
  if(!Array.isArray(list)||list.length>200)fail("Lista de magias inválida.");
  if(!keys(casting,["ability","expectedSaveDC","expectedAttackBonus"]))fail("Configuração de conjuração inválida.");
  if(own(casting,"ability")&&!abilities.includes(casting.ability))fail("Atributo de conjuração inválido.");
  if(own(casting,"expectedSaveDC")&&(!Number.isInteger(casting.expectedSaveDC)||casting.expectedSaveDC<1||casting.expectedSaveDC>40))fail("CD inválida.");
  if(own(casting,"expectedAttackBonus")&&(!Number.isInteger(casting.expectedAttackBonus)||Math.abs(casting.expectedAttackBonus)>40))fail("Bônus inválido.");
  for(const s of list){
    if(!keys(s,["name","level","school","castingTime","range","duration","components","material","description","source","uses","targetRestriction","minCharacterLevel","save","damage","ritual","concentration"])||!text(s.name,200)||!Number.isInteger(s.level)||s.level<0||s.level>9||!schools.includes(s.school)||!text(s.castingTime,200)||!text(s.range,200)||!text(s.duration,200))fail("Dados básicos da magia inválidos.");
    if(!Array.isArray(s.components)||!s.components.length||new Set(s.components).size!==s.components.length||s.components.some(c=>!["V","S","M"].includes(c)))fail("Componentes inválidos.");
    if(s.components.includes("M")?!text(s.material):own(s,"material"))fail("Componente material inconsistente.");
    if(!["racial","class","other"].includes(s.source)||!keys(s.uses,["mode","count","recharge"])||!["at-will","limited","slots"].includes(s.uses.mode))fail("Origem ou utilização inválida.");
    if(s.uses.mode==="limited"?(!Number.isSafeInteger(s.uses.count)||s.uses.count<1||!["short-rest","long-rest","daily"].includes(s.uses.recharge)):(own(s.uses,"count")||own(s.uses,"recharge")))fail("Limite de usos inconsistente.");
    if((s.source==="racial"||s.level===0)&&s.uses.mode==="slots")fail("Este patch não aceita espaços para magias raciais ou truques.");
    if(own(s,"minCharacterLevel")&&(!Number.isInteger(s.minCharacterLevel)||s.minCharacterLevel<1||s.minCharacterLevel>20))fail("Nível mínimo inválido.");
    for(const k of ["description","targetRestriction"])if(own(s,k)&&!text(s[k]))fail("Texto inválido: "+k);
    for(const k of ["ritual","concentration"])if(own(s,k)&&typeof s[k]!=="boolean")fail("Indicador inválido: "+k);
    if(own(s,"save")&&(!keys(s.save,["ability","dc","onSuccess"])||!abilities.includes(s.save.ability)||!Number.isInteger(s.save.dc)||s.save.dc<1||s.save.dc>40||!["none","half","other"].includes(s.save.onSuccess)))fail("Resistência inválida.");
    if(own(s,"damage")&&(!keys(s.damage,["dice","type"])||typeof s.damage.dice!=="string"||!/^[1-9]\d{0,2}d(?:4|6|8|10|12|20|100)(?:[+-]\d{1,3})?$/i.test(s.damage.dice)||!damageTypes.includes(s.damage.type)))fail("Dano inválido.");
  }
  const operations=[],seen=new Set(),rows=current.repeated?.spells?.rows??[],attacks=current.repeated?.attacks?.rows??[];
  const add=(path,before,after,status,reason,extra={})=>operations.push({path,before:before??null,after,status,reason,...extra});
  const rawLevel=current.sections?.profile?.level;
  const level=/^\d+$/.test(String(rawLevel??""))?Number(rawLevel):null;
  const castingCurrent=current.sections?.spellcasting??{};
  for(const [key,field] of Object.entries({ability:"spellcasting_ability",expectedSaveDC:"spell_save_dc",expectedAttackBonus:"spell_attack_bonus"})){
    if(!own(casting,key))continue;
    const raw=castingCurrent[field],desired=casting[key],path="spellcasting."+key;
    if(raw==null||current.coverage?.scalarConflicts?.includes(field)){add(path,raw,desired,"blocked","Valor não observado ou conflitante.");continue;}
    const parsed=key==="ability"?norm(raw).replace(/^@\{(strength|dexterity|constitution|intelligence|wisdom|charisma)_mod\}.*$/,"$1"):Number(String(raw).trim());
    if(String(raw).trim()!==""&&parsed===desired)add(path,raw,desired,"unchanged","Valor já corresponde.");
    else if(key!=="ability")add(path,raw,desired,"review","Valor calculado: conferir, nunca sobrescrever.");
    else if(String(raw).trim()==="")add(path,raw,desired,"fill","Atributo vazio observado; simulação.");
    else add(path,raw,desired,"preserve","Atributo existente preservado.");
  }
  function compare(path,raw,desired,conflict,rowId){
    if(conflict||raw==null)add(path,raw,desired,"blocked","Campo ausente ou conflitante.",{rowId});
    else if(JSON.stringify(raw)===JSON.stringify(desired))add(path,raw,desired,"unchanged","Valor já presente.",{rowId});
    else if(typeof raw==="string"&&raw.trim()==="")add(path,raw,desired,"fill","Campo vazio observado; simulação.",{rowId});
    else add(path,raw,desired,"preserve","Valor existente preservado.",{rowId});
  }
  for(const s of list){
    const name=norm(s.name),section=s.level===0?"spell-cantrip":"spell-"+s.level,key=section+":"+name,path="spells."+key;
    if(seen.has(key)){add(path,null,s,"duplicate","Magia repetida no patch.");continue;}
    seen.add(key);
    if(own(s,"minCharacterLevel")&&(level===null||level<s.minCharacterLevel)){add(path,level,s,"blocked","Nível mínimo não comprovado.");continue;}
    const sameName=rows.filter(r=>norm(r.fields?.spellname)===name);
    const matched=sameName.filter(r=>r.sourceSection===section);
    const matchingAttacks=attacks.filter(r=>norm(r.fields?.atkname)===name);
    const policy={possibleExistingAttack:matchingAttacks.length>0,attackCreate:false,slotCreate:false};
    if(sameName.length!==matched.length||matched.length>1){add(path,null,s,"blocked","Mesmo nome em níveis distintos ou múltiplas linhas existentes.",policy);continue;}
    if(!matched.length){add(path,null,s,"blocked","Nova magia candidata; leitura parcial não comprova ausência.",{...policy,candidateCreate:true});continue;}
    const row=matched[0];
    if(!id(row.rowId)||row.conflicts?.includes("spellname")){add(path,null,s,"blocked","Identidade da linha não confirmada.",policy);continue;}
    add(path+".name",row.fields.spellname,s.name,"unchanged","Nome e nível correspondem.",{...policy,rowId:row.rowId});
    const map={school:"spellschool",castingTime:"spellcastingtime",range:"spellrange",duration:"spellduration",material:"spellcomp_materials",description:"spelldescription"};
    for(const [k,field] of Object.entries(map))if(own(s,k))compare(path+"."+k,row.fields[field],s[k],row.conflicts?.includes(field),row.rowId);
    add(path+".mechanics",null,{components:s.components,source:s.source,uses:s.uses,targetRestriction:s.targetRestriction??null,save:s.save??null,damage:s.damage??null,ritual:s.ritual??null,concentration:s.concentration??null},"review","Metadados preservados no plano; mapeamento real de componentes, usos e efeitos ainda não homologado.",{...policy,rowId:row.rowId});
  }
  return {schemaVersion:"0.6.0",mode:"spell-simulation",writeAllowed:false,target:{...patch.target},operations,summary:Object.fromEntries(["fill","unchanged","preserve","blocked","duplicate","review"].map(s=>[s,operations.filter(o=>o.status===s).length])),slotPolicy:{create:false,update:false,delete:false},attackPolicy:{create:false,update:false,delete:false,observedRows:attacks.length}};
}
const api={planSpells};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniSpells=api;
})(globalThis);
