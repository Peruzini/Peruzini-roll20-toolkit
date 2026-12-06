(function(root) {
  "use strict";
  const keys = ["attr_character_name","attr_strength","attr_dexterity","attr_constitution","attr_intelligence","attr_wisdom","attr_charisma","attr_ac"];
  function sheetMode(controls){
 const markers=Array.from(controls).filter(e=>e.name==="attr_npc"&&!(e.type==="radio"&&!e.checked));
 if(!markers.length)return "legacy";
 const values=[...new Set(markers.map(e=>e.type==="checkbox"?(e.checked?"1":"0"):String(e.value??"").trim()))];
 if(values.length!==1)return "ambiguous";
 return values[0]==="1"?"npc":["0",""].includes(values[0])?"pc":"ambiguous";
}
  function classify(snapshot) {
    const names = new Set(snapshot.names || []);
    const required=snapshot.sheetMode==="npc"?keys.filter(k=>k!=="attr_ac").concat("attr_npc_ac"):keys;
    const missing = required.filter(k => !names.has(k));
    if (snapshot.sheetMode==="ambiguous" || snapshot.modernMarker || snapshot.classicMarker && snapshot.dualMarker)
      return {status:"unknown", reason:"Marcadores conflitantes ou ficha moderna."};
    if (missing.length === 0)
      return {status:"classic-candidate", reason:"Estrutura compatível; versão ainda não homologada."};
    return {status:"unknown", reason:"Evidência estrutural insuficiente.", missing};
  }
  // A bounded, structural-only diagnostic for an explicitly selected NPC row.
  // No HTML, text, form values, handlers, IDs, URLs or arbitrary attributes.
  function inspectRowPresentation(row, visible) {
    const safeClass=c=>/^(?:sheet-)?[a-z][a-z0-9_-]{0,47}$/i.test(c)&&!/(?:secret|token|passw|credential|session|cookie|authorization)/i.test(c);
    const allowedTags=new Set(["DIV","SPAN","LABEL","BUTTON","INPUT","SELECT","TEXTAREA","I","B","A","SVG","USE","P","SECTION","FIELDSET"]);
    const roleSet=new Set(["button","checkbox","switch","presentation","img"]);
    const elements=Array.from(row.querySelectorAll("*")).filter(e=>e.closest("[data-reprowid],[data-rep-row-id]")===row);
    const indices=new Map([[row,-1],...elements.slice(0,180).map((e,i)=>[e,i])]);
    const shape=(e,i)=>{
      const tag=String(e.tagName).toUpperCase(),type=e.type||"",role=e.getAttribute("role")||"";
      const classes=Array.from(e.classList??[]).filter(safeClass).slice(0,8);
      const markers=["title","aria-label","aria-expanded","tabindex","for","onclick"].filter(k=>e.hasAttribute(k));
      return {i,parent:indices.get(e.parentElement)??-2,tag:allowedTags.has(tag)?tag:"OTHER",classes,visible:visible(e),...(roleSet.has(role)?{role}:{}),...(["checkbox","radio","button","submit","hidden","text","select-one","textarea"].includes(type)?{type}:{}),...(type==="checkbox"||type==="radio"?{checked:!!e.checked}:{}),...(markers.length?{markers}:{}),...(e.getAttribute("aria-expanded")==="true"?{expanded:true}:e.getAttribute("aria-expanded")==="false"?{expanded:false}:{})};
    };
    return {count:elements.length,truncated:elements.length>180,nodes:elements.slice(0,180).map(shape)};
  }
  function inspectDocument(doc, expected = null, scope = null) {
    const visible = el => !!(el && el.getClientRects().length && doc.defaultView.getComputedStyle(el).visibility !== "hidden");
    const unique = values => [...new Set(values.map(v => String(v || "").trim()).filter(Boolean))];
    const attrs = (nodes, names) => unique(nodes.flatMap(node => names.map(name => node?.getAttribute(name))));
    const controls = Array.from(doc.querySelectorAll("input[name], select[name], textarea[name]"));
    const inputs = controls.filter(visible);
    const ownerOf = el => el.closest(".charsheet") || el.closest("[data-characterid], [data-character-id]") || el.closest("form");
    const frameName = String(doc.defaultView.name || "");
    const groups = new Map();
    for (const el of inputs) {
      const container = ownerOf(el);
      if (!container) continue;
      if (!groups.has(container)) groups.set(container, []);
      groups.get(container).push(el);
    }
    const classicMarker = !!doc.querySelector('img[alt*="D&D 5E (Classic) Preview"]');
    // A secondary preview for a sheet that can be added is NOT evidence of an active second sheet.
    const dualMarker = !!doc.querySelector('[data-dual-sheets="true"]');
    const modernMarker = !!doc.querySelector('[data-sheet-version="2024"]');
    const candidates = [];
    const candidateRoots = [];
    const structuralGroups = [];
    const metadataNames = el => el ? Array.from(el.attributes).map(a=>a.name).filter(n=>/^(?:id|class|name|data-.*(?:game|campaign|character|sheet|id).*)$/i.test(n)).sort() : [];
    const url = new URL(doc.URL);
    const idQueryKeys = [...new Set([...url.searchParams.keys()].filter(k=>/^(?:game|campaign|character)(?:_?id)?$/i.test(k)))];
    const sheetRoots = Array.from(doc.querySelectorAll('.charsheet')).map(root=>{
      const controls=Array.from(root.querySelectorAll('input[name],select[name],textarea[name]'));
      const names=unique(controls.map(e=>e.name).filter(n=>/^attr_(?:strength|dexterity|constitution|intelligence|wisdom|charisma|str_|dex_|con_|int_|wis_|cha_|character_name|ac$|personality|ideals|bonds|flaws|backstory|gp$|spellcasting|spell_save|spell_attack)/i.test(n)&&!n.startsWith('attr_repeating_'))).sort();
      const equipped=controls.filter(e=>e.name==="attr_equipped" && e.closest("[data-reprowid], [data-rep-row-id], .repitem"));
      const signatures=new Map();
      for(const e of equipped){
        const key=JSON.stringify({tag:e.tagName,type:e.type,visible:visible(e),checked:e.type==="checkbox"?e.checked:null,value:["0","1","on","off",""].includes(e.value)?e.value:"other"});
        signatures.set(key,(signatures.get(key)||0)+1);
      }
      const repeatingGroups=unique(Array.from(root.querySelectorAll("[data-groupname],fieldset[class*='repeating_'],.repcontainer")).flatMap(e=>[e.getAttribute("data-groupname"),...Array.from(e.classList).filter(c=>c.startsWith("repeating_"))])).sort();
      return {controlCount:controls.length,visibleCount:controls.filter(visible).length,fieldNames:names.slice(0,100),equippedSignatures:[...signatures].map(([k,count])=>({...JSON.parse(k),count})),narrativeFieldNames:unique(controls.map(e=>e.name).filter(n=>/^attr_.*(?:backstory|biograph|history|story|other_proficiencies|other_traits)/i.test(n))).sort(),repeatingGroups,rootAttributeNames:metadataNames(root),ancestorAttributeNames:[...new Set([root.parentElement,root.parentElement?.parentElement,doc.body,doc.documentElement].flatMap(metadataNames))]};
    });
    const frameEvidence=Array.from(doc.querySelectorAll('iframe')).filter(visible).map(f=>({attributeNames:metadataNames(f),ancestorAttributeNames:[...new Set([f.parentElement,f.parentElement?.parentElement,f.closest('.ui-dialog')].flatMap(metadataNames))],dialog:!!f.closest('.ui-dialog')}));
    for (const [container, fields] of groups) {
      // Only a visible named sheet root qualifies; hidden attribute controls can establish its structure.
      const owned=controls.filter(el=>ownerOf(el)===container);
      const names=new Set(owned.map(el=>el.name));
      const mode=sheetMode(owned);
      const classification = classify({names:[...names],sheetMode:mode});
      if(keys.some(k=>names.has(k)))structuralGroups.push({root:container.matches('.charsheet')?'charsheet':container.matches('[data-characterid], [data-character-id]')?'character-id-container':'form',present:keys.filter(k=>names.has(k)),missing:keys.filter(k=>!names.has(k)),characterIdMarker:!!container.closest('[data-characterid], [data-character-id]'),versionMarker:!!container.closest('[data-sheet-version]')});
      if (classification.status !== "classic-candidate" || !visible(container) || !fields.some(el=>/^attr_/i.test(el.name))) continue;
      const observedNames=unique(owned.filter(el=>el.name==="attr_character_name").map(el=>el.value));
      if(observedNames.length!==1)continue;
      const idOwner = container.closest("[data-characterid], [data-character-id]");
      const characterIds = attrs([container,idOwner],["data-characterid","data-character-id"]);
      const characterNames = observedNames;
      const versionOwner = container.closest("[data-sheet-version]");
      const version = versionOwner?.getAttribute("data-sheet-version") || null;
      candidates.push({characterIds,characterNames,version,sheetMode:mode});
      candidateRoots.push(container);
    }
    const frameBindings=Array.from(doc.querySelectorAll("iframe")).filter(visible).flatMap(f=>{
      const name=f.getAttribute("name");
      const marker=f.closest("[data-characterid], [data-character-id]");
      if(!name||!marker||!f.closest(".ui-dialog"))return [];
      return [{name,characterIds:attrs([f,marker],["data-characterid","data-character-id"])}];
    });
    // Only explicit identifiers on the current document root; never chat links or journal options.
    const campaignIds = attrs([doc.documentElement,doc.body],["data-gameid","data-game-id","data-campaignid","data-campaign-id"]);
    const campaignName = /\s*[|–-]\s*Roll20\s*$/i.test(doc.title) ? doc.title.replace(/\s*[|–-]\s*Roll20\s*$/i,"").trim() : null;
    if (expected && candidates.length===1) {
      const c=candidates[0];
      const direct = c.characterIds.length===1 && c.characterIds[0]===expected.characterId;
      const linked = c.characterIds.length===0 && !!expected.frameName && frameName===expected.frameName;
      if((direct||linked) && c.characterNames.length===1 && c.characterNames[0]===expected.characterName && (!expected.sheetMode||c.sheetMode===expected.sheetMode)) {
        const root=candidateRoots[0];
        if(c.sheetMode==="npc"){
          const flags=Array.from(root.querySelectorAll('input[type="checkbox"][name="attr_npc_options-flag"]')).filter(e=>ownerOf(e)===root);
          const npcGroups=new Set(["npctrait","npcaction","npcbonusaction","npcreaction","npcaction-l","npcaction-m"]);
          c.npcNativeRows=Array.from(root.querySelectorAll(".repcontainer[data-groupname]")).filter(g=>ownerOf(g)===root&&npcGroups.has((g.getAttribute("data-groupname")||"").replace(/^repeating_/,""))).filter(g=>!scope?.section||scope.section===(g.getAttribute("data-groupname")||"").replace(/^repeating_/,"")).slice(0,24).map(g=>{
            const section=g.getAttribute("data-groupname").replace(/^repeating_/,"");
            const rows=Array.from(g.querySelectorAll("[data-reprowid],[data-rep-row-id]")).filter(r=>r.closest(".repcontainer")===g).map(r=>({r,rowId:r.getAttribute("data-reprowid")||r.getAttribute("data-rep-row-id")})).filter(x=>/^[-A-Za-z0-9_]{1,128}$/.test(x.rowId||""));
            return {section,visible:visible(g),count:rows.length,truncated:rows.length>30,rows:rows.filter(x=>!scope?.rowId||x.rowId===scope.rowId).slice(0,30).map(({r,rowId})=>({rowId,visible:visible(r),...(scope?.rowId===rowId&&scope?.section===section?{structure:inspectRowPresentation(r,visible)}:{}),presentation:Array.from(r.querySelectorAll('input[type="checkbox"]')).filter(e=>e.closest("[data-reprowid],[data-rep-row-id]")===r).slice(0,16).map(e=>{
              const prefix="attr_repeating_"+section+"_"+rowId+"_";
              const n=e.name.startsWith(prefix)?e.name.slice(prefix.length):e.name.startsWith("attr_")?e.name.slice(5):"";
              const safeClass=c=>/^(?:sheet-)?(?:npc[_-][a-z_-]{1,40}|[a-z_-]{0,32}options[_-]flag|options|details|wrapper|display|gear|attack[_-]flag)$/i.test(c);
              const shape=p=>Array.from(p?.classList??[]).filter(safeClass).slice(0,8);
              const siblings=Array.from(e.parentElement?.children??[]),at=siblings.indexOf(e);
              return {kind:!e.name?"unnamed":["npc_options-flag","npc_options_flag","options-flag","options_flag","attack_flag"].includes(n)?n:"other",checked:e.checked,visible:visible(e),classes:shape(e),parentClasses:shape(e.parentElement),following:siblings.slice(at+1,at+9).map(shape),parentFollowing:Array.from(e.parentElement?.parentElement?.children??[]).slice(Array.from(e.parentElement?.parentElement?.children??[]).indexOf(e.parentElement)+1,Array.from(e.parentElement?.parentElement?.children??[]).indexOf(e.parentElement)+9).map(shape)};
            }),controls:Array.from(r.querySelectorAll("input[name],textarea[name],select[name]")).filter(e=>e.closest("[data-reprowid],[data-rep-row-id]")===r).flatMap(e=>{const prefix="attr_repeating_"+section+"_"+rowId+"_";const name=e.name.startsWith(prefix)?e.name.slice(prefix.length):e.name.startsWith("attr_")?e.name.slice(5):"";return ["name","description","npc_options-flag","options-flag","attack_flag","attack_type","attack_range","attack_tohit","attack_target","attack_damage","attack_damagetype"].includes(name)?[{field:name,type:e.type,visible:visible(e),...(name.endsWith("-flag")?{checked:e.checked}: {})}]:[]}).slice(0,20)}))};
          });
          c.npcPresentation=flags.slice(0,8).map(e=>({checked:e.checked,visible:visible(e),classMatched:e.classList.contains("npc_options-flag")||e.classList.contains("sheet-npc_options-flag"),panelSiblings:Array.from(e.parentElement?.children??[]).slice(Array.from(e.parentElement?.children??[]).indexOf(e)+1).filter(p=>p.classList.contains("npc_options")||p.classList.contains("sheet-npc_options")).length}));
        }
        c.fields=Array.from(root.querySelectorAll("input[name],select[name],textarea[name]")).flatMap(el=>{
          const owner=el.closest(".charsheet")||el.closest("[data-characterid], [data-character-id]")||el.closest("form");
          if(owner!==root || /^(password|file|button|submit|reset|image)$/i.test(el.type))return [];
          let name=el.name, section=null, rowId=null;
          if(!/^attr_/i.test(name))return [];
          const qualified=/^attr_repeating_(spell-(?:cantrip|[1-9])|attack|inventory|traits|proficiencies|resource|npctrait|npcaction(?:-[lm])?|npcbonusaction|npcreaction)_([-A-Za-z0-9]+)_([A-Za-z0-9_]+)$/.exec(name);
          if(qualified){[,section,rowId]=qualified;name="attr_"+qualified[3];}
          else {
            const row=el.closest("[data-reprowid], [data-rep-row-id], .repitem");
            const rep=el.closest("[data-groupname], fieldset[class*='repeating_'], .repcontainer");
            if(row||rep){
              if(!row||!rep||!root.contains(row)||!root.contains(rep))return [];
              rowId=row.getAttribute("data-reprowid")||row.getAttribute("data-rep-row-id");
              const group=rep.getAttribute("data-groupname")||Array.from(rep.classList).find(s=>s.startsWith("repeating_"));
              section=group?.replace(/^repeating_/,"");
              if(!rowId||!section)return [];
            }
          }
          if(scope){
            if(scope.scalarKeys){if(section||!scope.scalarKeys.includes(name.slice(5)))return [];}
            else if(section!==scope.section||(scope.rowId&&rowId!==scope.rowId)||(scope.fields&&!scope.fields.includes(name.slice(5))))return [];
          }
          if(el.type==="radio"&&!el.checked)return [];
          const value=el.type==="checkbox"?{checked:el.checked,value:el.value}:el.multiple?Array.from(el.selectedOptions,o=>o.value):el.value;
          return [{name,section,rowId,value,...(c.sheetMode==="npc"?{control:{tag:el.tagName,type:el.type,visible:visible(el),editable:!el.disabled&&!el.readOnly&&!el.multiple&&!el.closest("[inert]")&&el.type!=="hidden"}}:{})}];
        });
      }
    }
    return {candidateCount:candidates.length,candidates,frameName,frameBindings,campaignIds,campaignName,classicCampaignMarker:classicMarker,dualMarker,modernMarker,diagnostics:{structuralGroups,campaignIdCount:campaignIds.length,frameBindingCount:frameBindings.length,frameNamePresent:!!frameName,sheetRoots,frameEvidence,idQueryKeys,documentAttributeNames:[...new Set([doc.body,doc.documentElement].flatMap(metadataNames))]}};
  }
  const api = {classify, inspectDocument,sheetMode,inspectRowPresentation};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PeruziniDetector = api;
})(globalThis);
