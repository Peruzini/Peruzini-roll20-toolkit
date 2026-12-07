(function(root){
"use strict";
// Typed field protocol. No selectors, scripts, URLs or arbitrary DevTools methods from MCP.
const VERSION="r20-bridge-1",TYPE="edit_sheet_fields";
const id=v=>typeof v==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(v);
const field=v=>typeof v==="string"&&/^[a-z][a-z0-9_]{0,127}$/i.test(v)&&!/(?:password|credential|token|cookie|session|authorization|secret)/i.test(v);
const section=v=>typeof v==="string"&&/^[a-z][a-z0-9_-]{0,63}$/i.test(v);
const obj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v,k)=>obj(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const val=v=>typeof v==="string"&&v.length<=8192||typeof v==="boolean";
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function validEdits(edits){
 if(!Array.isArray(edits)||!edits.length||edits.length>20)return false;
 const seen=new Set();
 for(const e of edits){
  if(!exact(e,["section","rowId","field","before","after"])||!field(e.field)||!((e.section===null&&e.rowId===null)||(section(e.section)&&id(e.rowId)))||!val(e.before)||!val(e.after)||typeof e.before!==typeof e.after||same(e.before,e.after))return false;
  // Renaming character changes the identity anchor; use a separate native character-edit workflow.
  if(e.section===null&&["character_name","npc","npc_name","npc_toggle"].includes(e.field.toLowerCase()))return false;
  const k=[e.section,e.rowId,e.field.toLowerCase()].join(":");if(seen.has(k))return false;seen.add(k);
 }
 return JSON.stringify(edits).length<=65536;
}
function validCommand(c,now){
 return exact(c,["version","requestId","type","target","edits","issuedAt","expiresAt"])&&c.version===VERSION&&c.type===TYPE&&typeof c.requestId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.requestId)&&exact(c.target,["campaignId","characterId"])&&id(c.target.campaignId)&&id(c.target.characterId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=120000&&validEdits(c.edits);
}
function validRowAction(a){
 return exact(a,["action","section","rowId","anchorField","anchorValue"])&&section(a.section)&&(
  a.action==="create"&&a.rowId===null&&a.anchorField===null&&a.anchorValue===null||
  a.action==="remove"&&id(a.rowId)&&field(a.anchorField)&&typeof a.anchorValue==="string"&&a.anchorValue.length>0&&a.anchorValue.length<=8192);
}
function validRowCommand(c,now){
 return exact(c,["version","requestId","type","target","rowAction","issuedAt","expiresAt"])&&c.version===VERSION&&c.type==="manage_sheet_row"&&typeof c.requestId==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.requestId)&&exact(c.target,["campaignId","characterId"])&&id(c.target.campaignId)&&id(c.target.characterId)&&Number.isSafeInteger(c.issuedAt)&&Number.isSafeInteger(c.expiresAt)&&c.issuedAt<=now+5000&&c.expiresAt>now&&c.expiresAt>c.issuedAt&&c.expiresAt-c.issuedAt<=120000&&validRowAction(c.rowAction);
}
// Legacy sheet adapter. Self-contained functions are injected into the exact isolated frame.
 // Presentation flags may change; data values are changed only by trusted native input.
 // A successful observed value is NOT proof of durable persistence.
function control(identity,edit,mode,expected,deadline){
 const fail=reason=>({status:"blocked",reason});
 // Chrome script argument marshalling can distort nested nulls. Send the already
 // validated typed edit as a JSON string, then restore exact nulls in the frame.
 if(typeof edit==="string"){try{edit=JSON.parse(edit)}catch{return fail("field_payload_invalid")}}
 if(!edit||typeof edit!=="object"||typeof edit.field!=="string")return fail("field_payload_invalid");
 if(Date.now()>=deadline||window.name!==identity.frameName||!identity.characterName)return fail("context");
 const visible=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none";
 const eligible=e=>!e.disabled&&!e.readOnly&&!e.multiple&&!e.closest("[inert]")&&(e.tagName==="TEXTAREA"||e.tagName==="SELECT"||["text","number","checkbox","radio","search","tel","email","url"].includes(e.type));
 const roots=[...document.querySelectorAll(".charsheet")].filter(r=>visible(r)&&[...r.querySelectorAll('[name="attr_character_name"]')].some(e=>e.closest(".charsheet")===r&&e.value===identity.characterName));
 if(roots.length!==1)return fail("sheet_not_unique");
 const sheet=roots[0],fieldName=edit.field.toLowerCase(),base="attr_"+fieldName;
 const scalar=edit.section===null&&edit.rowId===null;
 if(!scalar&&!(typeof edit.section==="string"&&typeof edit.rowId==="string"))return fail("field_scope_invalid");
 function sheetMode(controls){
 const markers=Array.from(controls).filter(e=>e.name==="attr_npc"&&!(e.type==="radio"&&!e.checked));
 if(!markers.length)return "legacy";
 const values=[...new Set(markers.map(e=>e.type==="checkbox"?(e.checked?"1":"0"):String(e.value??"").trim()))];
 if(values.length!==1)return "ambiguous";
 return values[0]==="1"?"npc":["0",""].includes(values[0])?"pc":"ambiguous";
}
 const owned=[...sheet.querySelectorAll("input[name],textarea[name],select[name]")].filter(e=>e.closest(".charsheet")===sheet);
 const actualMode=sheetMode(owned);
 if(actualMode==="ambiguous"||(identity.sheetMode&&actualMode!==identity.sheetMode))return fail("sheet_mode_changed");
 const npcGroups=["npctrait","npcaction","npcbonusaction","npcreaction","npcaction-l","npcaction-m"];

 const npcFields=["npc_type","npc_challenge","npc_xp","npc_languages","npc_senses","npc_vulnerabilities","npc_resistances","npc_immunities","npc_condition_immunities","npc_ac","npc_actype","actype","npc_speed","hp","hp_max","npc_hpformula","npc_legendary_actions","strength","dexterity","constitution","intelligence","wisdom","charisma","strength_base","dexterity_base","constitution_base","intelligence_base","wisdom_base","charisma_base","npc_acrobatics_base","npc_acrobatics","npc_animal_handling_base","npc_animal_handling","npc_arcana_base","npc_arcana","npc_athletics_base","npc_athletics","npc_deception_base","npc_deception","npc_history_base","npc_history","npc_insight_base","npc_insight","npc_intimidation_base","npc_intimidation","npc_investigation_base","npc_investigation","npc_medicine_base","npc_medicine","npc_nature_base","npc_nature","npc_perception_base","npc_perception","npc_performance_base","npc_performance","npc_persuasion_base","npc_persuasion","npc_religion_base","npc_religion","npc_sleight_of_hand_base","npc_sleight_of_hand","npc_stealth_base","npc_stealth","npc_survival_base","npc_survival","npc_str_save_base","npc_str_save","npc_dex_save_base","npc_dex_save","npc_con_save_base","npc_con_save","npc_int_save_base","npc_int_save","npc_wis_save_base","npc_wis_save","npc_cha_save_base","npc_cha_save"],npcRowFields=["name","description","attack_flag","attack_type","attack_range","attack_tohit","attack_target","attack_damage","attack_damagetype","attack_damage2","attack_damagetype2"];
 if(actualMode==="npc"){
  if(scalar&&!npcFields.includes(fieldName))return fail("npc_scalar_field_not_allowed:"+fieldName);
  if(!scalar&&!npcGroups.includes(edit.section))return fail("npc_row_section_not_allowed");
  if(!scalar&&!npcRowFields.includes(fieldName))return fail("npc_row_field_not_allowed:"+fieldName);
 }else if((edit.section!==null&&npcGroups.includes(edit.section))||(edit.section===null&&/^(?:npc|actype)/i.test(edit.field)))return fail("npc_mode_required");
 function belongs(e){
  const name=e.name.toLowerCase();
  if(edit.section!==null&&e.name==="attr_repeating_"+edit.section+"_"+edit.rowId+"_"+edit.field)return true;
  if(name!==base)return false;
  const row=e.closest("[data-reprowid],[data-rep-row-id]");
  const group=e.closest("[data-groupname],fieldset[class*='repeating_'],.repcontainer");
  if(edit.section===null)return !row&&!group&&!e.closest(".repitem");
  if(!row||!group||!sheet.contains(row)||!sheet.contains(group))return false;
  const rid=row.getAttribute("data-reprowid")||row.getAttribute("data-rep-row-id");
  const g=(group.getAttribute("data-groupname")||[...group.classList].find(c=>c.startsWith("repeating_"))||"").replace(/^repeating_/,"");
  return rid===edit.rowId&&g===edit.section;
 }
 let all=[...sheet.querySelectorAll("input[name],textarea[name],select[name]")].filter(e=>e.closest(".charsheet")===sheet&&belongs(e));
 // Resolve the real owner page and panel from the DOM, not a guessed field-name list.
 const pageOf=e=>e.closest(".sheet-page,.page");
 const pageKey=p=>["core","bio","spells","options"].find(k=>p.classList.contains("sheet-"+k)||p.classList.contains(k));
 const refresh=()=>[...sheet.querySelectorAll("input[name],textarea[name],select[name]")].filter(e=>e.closest(".charsheet")===sheet&&belongs(e));
 const tabControls=()=>[...sheet.querySelectorAll('input[type="radio"][name="attr_tab"]')].filter(t=>t.closest(".charsheet")===sheet&&!t.disabled&&(t.classList.contains("tab-button")||t.classList.contains("sheet-tab-button")));
 function matchingFlags(e){
  // Walk only ancestors of the requested control. A flag must govern the precise
  // sibling panel containing the target (the actual Legacy CSS relationship).
  const out=[];
  for(let p=e.parentElement;p&&p!==sheet;p=p.parentElement){
   const siblings=Array.from(p.parentElement?.children??[]),at=siblings.indexOf(p);
   const before=at<0?[]:siblings.slice(0,at);
   // Legacy action gears may be wrapped or unnamed. Only known gear classes
   // in the preceding sibling subtree of the exact target panel qualify.
   const siblingFlags=actualMode==="npc"&&!scalar?before.flatMap(x=>[x,...Array.from(x.querySelectorAll('input[type="checkbox"]'))]):before;
   for(const t of siblingFlags){
    if(t.tagName!=="INPUT"||t.type!=="checkbox"||t.disabled||t.readOnly||t.closest("[inert]")||t.closest(".charsheet")!==sheet)continue;
    const cls=c=>t.classList.contains(c)||t.classList.contains("sheet-"+c);
    const panel=c=>p.classList.contains(c)||p.classList.contains("sheet-"+c);
    const isFlag=n=>{
     const names=[n,n.replace(/-/g,"_")];
     return names.some(name=>t.name==="attr_"+name||edit.section!==null&&t.name==="attr_repeating_"+edit.section+"_"+edit.rowId+"_"+name);
    };
    const npcMain=actualMode==="npc"&&scalar&&cls("npc_options-flag")&&t.name==="attr_npc_options-flag"&&panel("npc_options")&&!t.closest("[data-reprowid],[data-rep-row-id],.repitem");
    const npcRow=actualMode==="npc"&&!scalar&&(
     cls("npc_options-flag")&&(isFlag("npc_options-flag")||!t.name)&&panel("npc_options")||
     cls("options-flag")&&(isFlag("options-flag")||!t.name)&&panel("options")
    );
    if(npcMain||npcRow||(cls("inventorysubflag")&&isFlag("inventorysubflag")&&panel("subitem"))||
       (cls("options-flag")&&isFlag("options-flag")&&panel("options"))||
       (cls("details-flag")&&isFlag("details-flag")&&(panel("details")||panel("wrapper")))){
      if(edit.rowId!==null){
       const row=t.closest("[data-reprowid],[data-rep-row-id]");
       if(!row||(row.getAttribute("data-reprowid")||row.getAttribute("data-rep-row-id"))!==edit.rowId)continue;
       const group=row.closest("[data-groupname],fieldset[class*='repeating_'],.repcontainer");
       const groupName=(group?.getAttribute("data-groupname")||Array.from(group?.classList??[]).find(c=>c.startsWith("repeating_"))||"").replace(/^repeating_/,"");
       if(actualMode==="npc"&&groupName!==edit.section)continue;
      }
      out.push(t);
    }
   }
  }
  return [...new Set(out)].reverse();
 }
 // Observed Classic structures: npcaction (10G4F1), npctrait (11G7G2A).
 // Explicit allowlist; no inference for other repeating groups.
 function nativeNpcGear(targets){
  if(actualMode!=="npc"||scalar||!["npcaction","npctrait"].includes(edit.section))return null;
  const trait=edit.section==="npctrait",groupName=trait?"repeating_npctrait":"repeating_npcaction",gearClass=trait?"toggle_repeating_npctrait_edit":"toggle_repeating_npcaction_edit",containerClass=trait?"trait":"action";
  const cls=(e,c)=>e.classList.contains(c)||e.classList.contains("sheet-"+c);
  const rowSelector="[data-reprowid],[data-rep-row-id]";
  const groups=Array.from(sheet.querySelectorAll(".repcontainer[data-groupname]")).filter(g=>g.closest(".charsheet")===sheet&&g.getAttribute("data-groupname")===groupName);
  const rows=groups.flatMap(g=>Array.from(g.querySelectorAll(rowSelector)).filter(r=>r.closest(".repcontainer")===g&&(r.getAttribute("data-reprowid")||r.getAttribute("data-rep-row-id"))===edit.rowId));
  const buttons=rows.flatMap(r=>Array.from(r.children).filter(b=>b.tagName==="BUTTON"&&cls(b,gearClass)));
  if(!buttons.length)return null;
  if(groups.length!==1||rows.length!==1||buttons.length!==1)return fail("npc_native_gear_ambiguous");
  const row=rows[0],button=buttons[0];
  if(!cls(button,"npc_options-flag")||button.type!=="submit"||button.disabled||button.closest("[inert]")||button.closest(".charsheet")!==sheet||button.closest(rowSelector)!==row||!visible(row)||!visible(button))return fail("npc_native_gear_unavailable");
  const actions=Array.from(row.children).filter(e=>e.tagName==="DIV"&&cls(e,containerClass));
  if(actions.length!==1)return fail("npc_native_action_ambiguous");
  const action=actions[0],panels=Array.from(action.children).filter(e=>e.tagName==="DIV"&&cls(e,"npc_options"));
  const displays=Array.from(action.children).filter(e=>e.tagName==="DIV"&&cls(e,"display"));
  if(panels.length!==1||displays.length!==1||!visible(action)||!visible(displays[0])||visible(panels[0]))return fail("npc_native_panel_state");
  const panel=panels[0],ownedTargets=targets.filter(e=>panel.contains(e)&&e.closest(rowSelector)===row&&e.closest(".repcontainer")===groups[0]);
  if(ownedTargets.length!==1||targets.length!==1)return fail("npc_native_target_ambiguous");
  if(Date.now()>=deadline)return fail("context");
  button.click(); // Only the observed presentation button; never roll/delete/move.
  return {status:"opening"};
 }
 if(mode==="prepare"&&all.length&&!all.some(e=>visible(e)&&eligible(e))){
  const candidates=all.filter(eligible);
  const pages=[...new Set(candidates.map(pageOf).filter(Boolean))];
  if(actualMode!=="npc"&&pages.length===1){
   const k=pageKey(pages[0]),tabs=tabControls().filter(t=>t.value===k);
   if(tabs.length===1&&!tabs[0].checked)tabs[0].click();
  }else if(actualMode!=="npc"&&pages.length>1)return fail("owner_page_ambiguous");
  all=refresh();
  if(!all.some(e=>visible(e)&&eligible(e))){
   const eligibleTargets=all.filter(eligible);
   // Ambiguous hidden controls cannot justify opening unrelated panels.
   const matching=eligibleTargets.filter(e=>e.type==="checkbox"?e.checked===expected:e.value===expected);
   // A hidden mirror must not prevent opening the unique editable panel.
   const targets=matching.length?matching:eligibleTargets;
   const nativeGear=nativeNpcGear(matching);
   if(nativeGear){
    if(nativeGear.status!=="opening")return nativeGear;
    all=refresh();
    if(!all.some(e=>visible(e)&&eligible(e)))return {status:"opening",reason:"npc_native_panel_opening"};
   }else{
   const paths=targets.map(e=>({e,flags:matchingFlags(e).filter(t=>actualMode!=="npc"||scalar?t.name==="attr_npc_options-flag"||actualMode!=="npc":(["options-flag","sheet-options-flag","npc_options-flag","sheet-npc_options-flag"].some(c=>t.classList.contains(c))))})).filter(x=>x.flags.length);
   // Do not click several alternative row gears or infer which duplicate
   // target is authoritative. One closed, structurally scoped gear only.
   if(actualMode==="npc"&&!scalar&&paths.some(x=>x.flags.filter(t=>!t.checked).length>1))return fail("presentation_control_ambiguous");
   if(paths.length===1){
    for(const t of paths[0].flags)if(!t.checked){
     if(actualMode==="npc"&&!visible(t))return fail("npc_presentation_toggle_hidden");
     t.click();
    }
   }else if(paths.length>1)return fail("presentation_control_ambiguous");
   }
  }
  all=refresh();
 }
 const editable=all.filter(e=>visible(e)&&eligible(e));
 // A committed NPC control may collapse during a Sheet Worker rerender.
 // Read-only probe can observe a unique editable DOM control even if its
 // presentation is hidden; never use this exception for input or focus.
 if(mode==="post_input_probe"&&actualMode==="npc"&&editable.length===0){
  const candidates=all.filter(eligible);
  if(candidates.length===1){
   const candidate=candidates[0];
   const value=candidate.type==="checkbox"?candidate.checked:candidate.value;
   if(value===expected)return {status:"ready",kind:candidate.type==="checkbox"?"checkbox":candidate.tagName==="SELECT"?"select":"text",optionIndex:null};
  }
 }
 let e=editable.length===1?editable[0]:null;
 if(editable.length&&editable.every(x=>x.type==="radio")&&typeof expected==="string"){
  const selected=editable.filter(x=>x.checked);
  if(selected.length!==1||selected[0].value!==expected)return fail("radio_value_mismatch");
  const desired=editable.filter(x=>x.value===edit.after);
  if(desired.length!==1)return fail("radio_option_not_unique");
  e=desired[0];
 }
 if(!e){
  if(all.length&&editable.length===0){
   const candidates=all.filter(eligible);
   if(!candidates.length)return fail("control_readonly");
   if(actualMode==="npc")return fail("npc_open_edit_panel");
   const hiddenPage=candidates.some(x=>{const p=pageOf(x);return p&&!visible(p)});
   if(hiddenPage)return fail("owner_page_hidden");
   const simple=candidates.some(x=>{
    const p=x.closest(".sheet-complex,.complex");
    if(!p||visible(p))return false;
    return [...(p.parentElement?.children??[])].some(t=>t.tagName==="INPUT"&&t.type==="hidden"&&["attr_simpleproficencies","attr_simpleinventory","attr_simpletraits"].includes(t.name)&&t.value==="simple");
   });
   if(simple)return fail("section_simple_mode");
   const flags=candidates.flatMap(matchingFlags);
   if(flags.length&&!flags.some(t=>!t.checked))return fail("presentation_open_but_hidden");
   if(flags.length)return fail("presentation_flag_closed");
   return fail("presentation_flag_not_found");
  }
  return fail(all.length===0?"field_not_found":"control_ambiguous");
 }
 const kind=e.type==="radio"?"radio":e.type==="checkbox"?"checkbox":e.tagName==="SELECT"?"select":"text";
 const read=()=>kind==="radio"?(editable.find(x=>x.checked)?.value??""):kind==="checkbox"?e.checked:e.value;
 if(read()!==expected)return fail("current_value_mismatch");
 if(kind==="checkbox"?typeof edit.after!=="boolean":typeof edit.after!=="string")return fail("type_mismatch");
 if(kind==="text"&&e.type==="number"&&(edit.after!==""&&!Number.isFinite(Number(edit.after))))return fail("invalid_number");
 if(kind==="text"&&e.tagName!=="TEXTAREA"&&/[\r\n]/.test(edit.after))return fail("multiline_not_supported");
 let optionIndex=null;
 if(kind==="select"){
  const options=[...e.options],matched=options.map((o,i)=>({o,i})).filter(x=>x.o.value===edit.after&&!x.o.disabled&&!x.o.parentElement?.disabled);
  if(matched.length!==1||options.some(o=>o.disabled||o.parentElement?.disabled))return fail("select_option_unavailable");
  optionIndex=matched[0].i;if(optionIndex>100)return fail("select_option_unavailable");
 }
 if(mode==="point"||mode==="diagnose"||mode==="keyboard_focus"){
  // The keyboard alternative is limited to visible, uniquely identified NPC
  // text controls underneath a passive structural element of the same sheet.
  // It never clicks the overlay and never mutates values through DOM APIs.
  const keyboardEligible=actualMode==="npc"&&kind==="text";
  const passive=h=>!!h&&["DIV","SPAN","SECTION"].includes(h.tagName)&&h.closest(".charsheet")===sheet&&!h.closest('button,a,label,[role="button"],[role="tab"],[role="dialog"],[aria-modal="true"],[inert]');
  let hits=[],points=[],underlay=[],left=0,right=0,top=0,bottom=0,alignment="center";
  const describe=h=>{
   if(!h)return "none";
   const cls=c=>h.classList?.contains(c)||h.classList?.contains("sheet-"+c);
   if(cls("npc_options-flag"))return "npc_options_flag";
   if(cls("inventorysubflag"))return "inventorysubflag";
   if(cls("options-flag"))return "options_flag";
   if(cls("details-flag"))return "details_flag";
   if(h.matches?.("input,textarea,select"))return "other_form_control";
   if(h.matches?.("button,[role=button]"))return "button";
   if(h===e)return "target";
   return ["DIV","SPAN","LABEL","TD","SECTION","BODY","HTML"].includes(h.tagName)?h.tagName.toLowerCase():"other";
  };
  const sample=block=>{
   alignment=block;hits=[];points=[];underlay=[];
   e.scrollIntoView({block,inline:"nearest",behavior:"instant"});
   const rect=e.getBoundingClientRect();
   left=Math.max(0,rect.left);right=Math.min(innerWidth,rect.right);top=Math.max(0,rect.top);bottom=Math.min(innerHeight,rect.bottom);
   if(right-left>1&&bottom-top>1){
    for(const [fx,fy] of [[.5,.5],[.2,.5],[.8,.5],[.1,.5],[.9,.5],[.5,.25],[.5,.75],[.2,.25],[.8,.25],[.2,.75],[.8,.75]]){
     const x=left+(right-left)*fx,y=top+(bottom-top)*fy;
     const stack=document.elementsFromPoint(x,y);
     const pt={x,y,width:innerWidth,height:innerHeight};
     if(stack[0]===e)points.push(pt);
     else {hits.push(describe(stack[0]));if(keyboardEligible&&stack.includes(e)&&passive(stack[0]))underlay.push(pt);}
    }
   }
  };
  sample("center");
  if(keyboardEligible&&!points.length){
   for(const block of ["nearest","start","end"]){sample(block);if(points.length)break;}
   // Restore the deterministic initial placement if no alignment exposes it.
   if(!points.length)sample("center");
  }
  if(!points.length&&keyboardEligible&&underlay.length>0&&underlay.length===hits.length){
   const diagnostic={hits:[...new Set(hits)],sampleCount:hits.length,accessibleSamples:0,underlaySamples:underlay.length,route:"keyboard",alignment};
   if(mode==="keyboard_focus"){
    e.focus({preventScroll:true});
    if(document.activeElement!==e||!document.hasFocus()||read()!==expected)return fail("keyboard_focus_unconfirmed");
   }
   return {status:"ready",kind,optionIndex,route:"keyboard",point:underlay[0],diagnostic};
  }
  if(mode==="keyboard_focus")return fail("keyboard_route_changed");
  if(!points.length){
   const reason=hits.includes("npc_options_flag")?"pointer_npc_options_flag":hits.includes("inventorysubflag")?"pointer_inventorysubflag":hits.includes("options_flag")?"pointer_options_flag":hits.includes("details_flag")?"pointer_details_flag":hits.includes("other_form_control")?"pointer_other_control":!hits.length?"pointer_outside_viewport":"pointer_overlay";
   return {status:"blocked",reason,diagnostic:{hits:[...new Set(hits)],sampleCount:hits.length,underlaySamples:underlay.length,visibleWidth:Math.max(0,right-left),visibleHeight:Math.max(0,bottom-top),alignment}};
  }
  return {status:"ready",kind,optionIndex,route:"pointer",point:points[0],diagnostic:{hits:[...new Set(hits)],sampleCount:hits.length+points.length,accessibleSamples:points.length,route:"pointer",alignment}};
 }
 if(mode==="blur"){
  if(document.activeElement===e)e.blur();
  return {status:"ready",kind,optionIndex};
 }
 if(mode==="focus"){e.scrollIntoView({block:"nearest",inline:"nearest"});e.focus({preventScroll:true});}
 if(mode==="focus"||mode==="focused"){
  if(document.activeElement!==e)return fail("active_element_mismatch");
  if(!document.hasFocus())return fail("document_not_focused");
 }
 return {status:"ready",kind,optionIndex};
}
// Native repeating-row controls only. No selectors or code supplied by the caller.
function controlRow(identity,action,mode,deadline){
 const fail=reason=>({status:"blocked",reason});
 if(Date.now()>=deadline||window.name!==identity.frameName||!identity.characterName)return fail("context");
 const visible=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).visibility==="visible"&&getComputedStyle(e).display!=="none";
 const roots=[...document.querySelectorAll(".charsheet")].filter(r=>visible(r)&&[...r.querySelectorAll('[name="attr_character_name"]')].some(e=>e.closest(".charsheet")===r&&e.value===identity.characterName));
 if(roots.length!==1)return fail("sheet_not_unique");
 const sheet=roots[0],groupName="repeating_"+action.section;
 function sheetMode(controls){
 const markers=Array.from(controls).filter(e=>e.name==="attr_npc"&&!(e.type==="radio"&&!e.checked));
 if(!markers.length)return "legacy";
 const values=[...new Set(markers.map(e=>e.type==="checkbox"?(e.checked?"1":"0"):String(e.value??"").trim()))];
 if(values.length!==1)return "ambiguous";
 return values[0]==="1"?"npc":["0",""].includes(values[0])?"pc":"ambiguous";
}
 const owned=[...sheet.querySelectorAll("input[name],textarea[name],select[name]")].filter(e=>e.closest(".charsheet")===sheet);
 const actualMode=sheetMode(owned);
 if(actualMode==="ambiguous"||(identity.sheetMode&&actualMode!==identity.sheetMode))return fail("sheet_mode_changed");
 const npcGroups=["npctrait","npcaction","npcbonusaction","npcreaction","npcaction-l","npcaction-m"];

 if((actualMode==="npc")!==npcGroups.includes(action.section))return fail("sheet_mode_section_mismatch");
 const groupId=e=>(e.getAttribute("data-groupname")||[...e.classList].find(c=>c===groupName)||"").replace(/^repeating_/,"");
 const belongsGroup=e=>groupId(e)===action.section;
 if(actualMode!=="npc"&&mode==="prepare"){
  const groupCandidates=[...sheet.querySelectorAll(".repcontainer[data-groupname],fieldset[class*='repeating_']")].filter(e=>belongsGroup(e)&&e.closest(".charsheet")===sheet);
  const pages=[...new Set(groupCandidates.map(e=>e.closest(".sheet-page,.page")).filter(Boolean))];
  if(pages.length===1){
   const key=["core","bio","spells","options"].find(k=>pages[0].classList.contains("sheet-"+k)||pages[0].classList.contains(k));
   const tabs=[...sheet.querySelectorAll('input[type="radio"][name="attr_tab"]')].filter(e=>e.closest(".charsheet")===sheet&&e.value===key&&!e.disabled);
   if(tabs.length===1&&!tabs[0].checked)tabs[0].click();
  }else if(pages.length>1)return fail("owner_page_ambiguous");
 }
 const groups=[...sheet.querySelectorAll(".repcontainer[data-groupname],.repcontainer,fieldset[class*='repeating_']")].filter(e=>belongsGroup(e)&&visible(e)&&e.closest(".charsheet")===sheet);
 const containers=groups.filter(e=>e.classList.contains("repcontainer"));
 const g=containers.length===1?containers[0]:containers.length===0&&groups.length===1?groups[0]:null;
 if(!g)return fail("repeating_section_not_unique");
 // Roll20 may generate an unlabelled .repcontrol immediately after the matching
 // .repcontainer. Accept it only by structural association, never global order.
 const controlsFor=()=>{
  // The native controls immediately AFTER the exact live repcontainer own
  // that container. The preceding controls can belong to a different rendered
  // section, even when a hidden/template group repeats data-groupname.
  const next=g.nextElementSibling;
  const usable=e=>e?.classList.contains("repcontrol")&&e.closest(".charsheet")===sheet&&e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).display!=="none";
  if(usable(next)&&(!next.hasAttribute("data-groupname")||belongsGroup(next)))return [next];
  // Fallback only to a unique explicitly labelled, rendered sibling, with
  // no intervening repeating container assigning it to another section.
  const direct=[...sheet.querySelectorAll(".repcontrol[data-groupname]")].filter(e=>belongsGroup(e)&&usable(e)&&e.parentElement===g.parentElement);
  return direct.filter(e=>{
   const siblings=Array.from(g.parentElement.children),i=siblings.indexOf(g),j=siblings.indexOf(e);
   return j>i&&!siblings.slice(i+1,j).some(x=>x.classList.contains("repcontainer")||x.classList.contains("repcontrol"));
  });
 };
 const nativeButton=e=>["BUTTON","A","INPUT"].includes(e.tagName)&&!e.disabled&&e.getAttribute("aria-disabled")!=="true"&&(e.tagName!=="A"||["","#",null].includes(e.getAttribute("href")))&&(e.tagName!=="INPUT"||["button","submit"].includes(e.type));
 const geometric=e=>e.isConnected&&e.getClientRects().length>0&&getComputedStyle(e).display!=="none";
 const rowId=e=>e.getAttribute("data-reprowid")||e.getAttribute("data-rep-row-id");
 const rows=[...g.querySelectorAll("[data-reprowid],[data-rep-row-id]")].filter(e=>e.closest(".repcontainer")===g||!e.closest(".repcontainer")&&g.contains(e));
 const ids=[...new Set(rows.map(rowId).filter(x=>typeof x==="string"&&/^[-A-Za-z0-9_]{1,128}$/.test(x)))].sort();
 if(mode==="inspect")return {status:"ready",ids};
 let buttons=[];
 if(action.action==="create"){
  const controls=controlsFor();
  if(controls.length!==1)return fail(controls.length?"row_controls_ambiguous":"row_controls_not_found");
  buttons=[...controls[0].querySelectorAll(".repcontrol_add")];
 }else{
  if(!ids.includes(action.rowId))return fail("row_absent");
  const target=rows.filter(e=>rowId(e)===action.rowId);
  const belongs=e=>{const p=e.closest("[data-reprowid],[data-rep-row-id],.repitem");return p&&rowId(p)===action.rowId&&g.contains(p)};
  const anchors=[...new Set(target.flatMap(e=>[...e.querySelectorAll("input[name],textarea[name],select[name]")]))].filter(e=>belongs(e)&&(e.name==="attr_"+action.anchorField||e.name==="attr_"+groupName+"_"+action.rowId+"_"+action.anchorField));
  if(!anchors.length||anchors.some(e=>e.value!==action.anchorValue))return fail("anchor_mismatch");
  buttons=[...new Set(target.flatMap(e=>[...e.querySelectorAll(".repcontrol_del")]))].filter(b=>belongs(b));
 }
 buttons=[...new Set(buttons)].filter(nativeButton);
 if(mode==="prepare"&&action.action==="remove"&&buttons.length===1&&!visible(buttons[0])){
  const controls=controlsFor();
  const editButtons=controls.length===1?[...controls[0].querySelectorAll(".repcontrol_edit")].filter(e=>nativeButton(e)&&visible(e)):[];
  if(editButtons.length===1)editButtons[0].click();
 }
 if(buttons.length!==1)return fail(buttons.length?"row_button_ambiguous":"row_button_not_found");
 // A pseudo-element may be visible even when the parent button uses visibility:hidden.
 // Geometric eligibility alone never permits a click: point mode must hit the exact button.
 buttons=buttons.filter(geometric);
 if(buttons.length!==1)return fail("row_button_hidden");
 const b=buttons[0];
 if(mode==="point"){
  b.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
  const r=b.getBoundingClientRect(),l=Math.max(0,r.left),t=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
  for(const [fx,fy] of [[.5,.5],[.2,.5],[.8,.5],[.5,.25],[.5,.75]]){
   if(right<=l||bottom<=t)break;
   const x=l+(right-l)*fx,y=t+(bottom-t)*fy,hit=document.elementsFromPoint(x,y)[0];
   if(hit===b||b.contains(hit))return {status:"ready",ids,point:{x,y,width:innerWidth,height:innerHeight}};
  }
  return fail("row_pointer_obstructed");
 }
 if(mode==="focus"){b.scrollIntoView({block:"nearest",inline:"nearest"});b.focus({preventScroll:true});}
 if(mode==="focus"||mode==="focused"){
  if(document.activeElement!==b)return fail("active_element_mismatch");
  if(!document.hasFocus())return fail("document_not_focused");
 }
 return {status:"ready",ids};
}
// Translate a verified child-frame control to the top viewport for a native pointer event.
// Only the unique sheet iframe associated with the already resolved character may receive input.
function mapFramePoint(identity,p){
 const fail=reason=>({status:"blocked",reason});
 if(!p||![p.x,p.y,p.width,p.height].every(Number.isFinite)||p.x<0||p.y<0||p.x>=p.width||p.y>=p.height)return fail("pointer_invalid");
 const frames=[...document.querySelectorAll("iframe[name]")].filter(f=>f.name===identity.frameName&&f.isConnected&&f.getClientRects().length&&f.closest(".ui-dialog"));
 if(frames.length!==1)return fail("sheet_iframe_not_unique");
 const f=frames[0],owner=f.closest("[data-characterid],[data-character-id]");
 const ids=[f.getAttribute("data-characterid"),f.getAttribute("data-character-id"),owner?.getAttribute("data-characterid"),owner?.getAttribute("data-character-id")].filter(Boolean);
 if(ids.some(id=>id!==identity.characterId))return fail("sheet_iframe_identity_mismatch");
 if(Math.abs(f.clientWidth-p.width)>3||Math.abs(f.clientHeight-p.height)>3)return fail("sheet_iframe_size_mismatch");
 const r=f.getBoundingClientRect(),sx=r.width/f.offsetWidth,sy=r.height/f.offsetHeight;
 if(!Number.isFinite(sx)||!Number.isFinite(sy)||sx<=0||sy<=0)return fail("sheet_iframe_geometry");
 const x=r.left+(f.clientLeft+p.x)*sx,y=r.top+(f.clientTop+p.y)*sy;
 if(x<0||y<0||x>=innerWidth||y>=innerHeight||document.elementFromPoint(x,y)!==f)return fail("sheet_iframe_obstructed");
 return {status:"ready",x,y};
}
function createWriter({chromeApi,reader,identity,enabled,authorize=async()=>true,clock=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 const KEY="peruziniGeneralWriteSession",store=chromeApi.storage.session;
 let flight=Promise.resolve(),lastDiagnostic=null;const serial=fn=>{const p=flight.then(fn,fn);flight=p.catch(()=>{});return p;};
 const editor=url=>{try{const u=new URL(url);return u.origin==="https://app.roll20.net"&&/^\/editor(?:\/|$)/.test(u.pathname)}catch{return false}};
 const match=(a,b)=>a&&b&&a.campaignId===b.campaignId&&a.characterId===b.characterId;
 const docId=x=>typeof x==="string"&&/^[a-f0-9-]{32,36}$/i.test(x);
 const documents=(scan,i)=>({top:scan.documents?.[0],sheet:scan.documents?.[i.frameId]});
 const readyTab=t=>t&&!t.discarded&&!t.frozen;
 async function context(deadline,background=false){
  if(clock()>=deadline||!await enabled()||!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]}))throw Error("access");
  const tabs=(await chromeApi.tabs.query({url:"https://app.roll20.net/*"})).filter(t=>editor(t.url));
  if(tabs.length!==1)throw Error("editor_not_unique");
  const t=tabs[0];
  if(!readyTab(t))throw Error("editor_unavailable");
  // Resolve the exact identity without activating a tab or window.
  const first=await reader.scan(t.id),i=first.resolved?.identity;
  if(!i||!identity.targetMatches(first.resolved,i))throw Error("identity");
  const docs=documents(first,i);
  if(background&&(i.sheetMode!=="npc"||!docId(docs.top)||!docId(docs.sheet)))throw Error("background_document_unverified");
  return {t,i,background,docs};
 }
 async function activate(c,g){
  const grant=(await store.get(KEY))[KEY],t=await chromeApi.tabs.get(c.t.id);
  if(!grant||grant.sessionId!==g.sessionId||t.id!==c.t.id||t.url!==c.t.url||t.windowId!==c.t.windowId)throw Error("context_changed");
  if(!readyTab(t))throw Error("editor_unavailable");
  const w=await chromeApi.windows.get(t.windowId);
  if(c.background){if(w.state==="minimized")throw Error("background_minimized");return;}
  if(!t.active)throw Error("editor_not_active");
  if(!w.focused)throw Error("window_not_focused");
 }
 async function verify(c,deadline,g){
  if(clock()>=deadline)throw Error("command_expired");
  if(!await enabled())throw Error("read_disabled");
  if(!await chromeApi.permissions.contains({origins:["https://app.roll20.net/*"]}))throw Error("roll20_permission_missing");
  if(!await chromeApi.permissions.contains({permissions:["debugger"]}))throw Error("debugger_permission_missing");
  const grant=(await store.get(KEY))[KEY],t=await chromeApi.tabs.get(c.t.id);
  if(!grant||grant.sessionId!==g.sessionId||!await authorize(g.target))throw Error("write_session_revoked");
  if(t.id!==c.t.id||t.url!==c.t.url||t.windowId!==c.t.windowId)throw Error("context_changed");
  if(!readyTab(t))throw Error("editor_unavailable");
  const w=await chromeApi.windows.get(t.windowId);
  if(c.background){if(w.state==="minimized")throw Error("background_minimized");}
  else {if(!t.active)throw Error("editor_not_active");if(!w.focused)throw Error("window_not_focused");}
  const fresh=await reader.scan(t.id),i=fresh.resolved?.identity;
  if(!identity.targetMatches(fresh.resolved,c.i)||i.frameId!==c.i.frameId||i.frameName!==c.i.frameName||i.characterName!==c.i.characterName||i.sheetMode!==c.i.sheetMode)throw Error("identity");
  if(c.background){const d=documents(fresh,i);if(d.top!==c.docs.top||d.sheet!==c.docs.sheet||g.topDocumentId!==d.top||g.sheetDocumentId!==d.sheet)throw Error("background_document_changed");}
 }
 const targetFrame=(c,frameId)=>({tabId:c.t.id,...(c.background?{documentIds:[frameId===0?c.docs.top:c.docs.sheet]}:{frameIds:[frameId]})});
 const matchedFrame=(c,out,frameId)=>out.length===1&&out[0].frameId===frameId&&(!c.background||out[0].documentId===(frameId===0?c.docs.top:c.docs.sheet));
 async function locate(c,e,mode,expected,deadline){
  const out=await chromeApi.scripting.executeScript({target:targetFrame(c,c.i.frameId),func:control,args:[c.i,JSON.stringify(e),mode,expected,deadline]});
  return matchedFrame(c,out,c.i.frameId)?out[0].result:{status:"blocked",reason:"frame"};
 }
 async function pointer(c,p){
  if(!p||![p.x,p.y,p.width,p.height].every(Number.isFinite))throw Error("pointer_invalid");
  if(c.i.frameId===0)return {x:p.x,y:p.y};
  const out=await chromeApi.scripting.executeScript({target:targetFrame(c,0),func:mapFramePoint,args:[c.i,p]});
  const v=matchedFrame(c,out,0)?out[0].result:null;
  if(v?.status!=="ready")throw Error(v?.reason||"pointer_frame_unavailable");
  return {x:v.x,y:v.y};
 }
 async function clear(){await store.remove(KEY);}
 return {
  clear,
  diagnostic:()=>lastDiagnostic?{...lastDiagnostic}:null,
  arm:(options=null)=>serial(async()=>{
   await clear();
   const background=options?.background===true;
   const c=await context(clock()+60000,background);
   if(background&&(options.tabId!==c.t.id||options.windowId!==c.t.windowId||options.url!==c.t.url||options.topDocumentId!==c.docs.top))return {state:"write_blocked"};
   if(!await authorize(c.i))return {state:"write_blocked"};
   if(!await chromeApi.permissions.contains({permissions:["debugger"]}))return {state:"permission_required"};
   const grant={sessionId:crypto.randomUUID(),target:{campaignId:c.i.campaignId,characterId:c.i.characterId},tabId:c.t.id,windowId:c.t.windowId,url:c.t.url,frameName:c.i.frameName,characterName:c.i.characterName,sheetMode:c.i.sheetMode??null,...(background?{background:true,topDocumentId:c.docs.top,sheetDocumentId:c.docs.sheet}:{})};
   await store.set({[KEY]:grant});return {state:"write_enabled",characterName:c.i.characterName};
  }),
  sessionMarker:async target=>{const g=(await store.get(KEY))[KEY];return g&&match(g.target,target)?g.sessionId:null;},
  execute:(cmd,internal=null)=>serial(async()=>{
   const rowMode=cmd.type==="manage_sheet_row";
   if(!(rowMode?validRowCommand(cmd,clock()):validCommand(cmd,clock())))throw Error("invalid_command");
   const base={version:VERSION,requestId:cmd.requestId,target:cmd.target};
   const reject=error=>({...base,status:"error",data:null,error});
   lastDiagnostic=null;
   const g=(await store.get(KEY))[KEY];if(!g||!match(g.target,cmd.target)||(internal?.session&&g.sessionId!==internal.session))return reject("write_session_missing");
   let dbg=null,attempted=false,phase="context";const results=[];
   const remember=(index,p)=>{
    if(!p?.diagnostic)return;
    // Sanitized class categories only; no sheet values, DOM text or credentials.
    const d=p.diagnostic,allowed=new Set(["npc_options_flag","inventorysubflag","options_flag","details_flag","other_form_control","button","div","span","label","td","section","body","html","other","none"]);
    lastDiagnostic={index,reason:p.reason??"accessible",hits:Array.isArray(d.hits)?d.hits.filter(h=>allowed.has(h)).slice(0,12):[],accessibleSamples:Number.isInteger(d.accessibleSamples)?d.accessibleSamples:0,underlaySamples:Number.isInteger(d.underlaySamples)?d.underlaySamples:0,...(["pointer","keyboard"].includes(d.route)?{route:d.route}:{}),...(["center","nearest","start","end"].includes(d.alignment)?{alignment:d.alignment}:{})};
   };
   try{
    const c=await context(cmd.expiresAt,g.background===true);
    if(c.background&&(g.topDocumentId!==c.docs.top||g.sheetDocumentId!==c.docs.sheet))return reject("background_document_changed");
    if(!match(c.i,cmd.target)||c.t.id!==g.tabId||c.t.windowId!==g.windowId||c.t.url!==g.url||c.i.frameName!==g.frameName||c.i.characterName!==g.characterName||(c.i.sheetMode??null)!==(g.sheetMode??null))return reject("identity_changed");
    phase="activation";await activate(c,g);
    phase="verification";await verify(c,cmd.expiresAt,g);
    // Validate the whole batch before any edit. Exact controls; reveal only native presentation toggles.
    const rowLocate=async mode=>{const out=await chromeApi.scripting.executeScript({target:targetFrame(c,c.i.frameId),func:controlRow,args:[c.i,cmd.rowAction,mode,cmd.expiresAt]});return matchedFrame(c,out,c.i.frameId)?out[0].result:{status:"blocked",reason:"frame"};};
    const prepareField=async e=>{
     let p=await locate(c,e,"prepare",e.before,cmd.expiresAt);
     if(p?.status!=="opening")return p;
     // A native handler may render asynchronously. Probe, never blindly re-click.
     for(const delay of [150,300,600]){
      await new Promise(resolve=>setTimeout(resolve,delay));
      await verify(c,cmd.expiresAt,g);
      p=await locate(c,e,"probe",e.before,cmd.expiresAt);
      if(p?.status==="ready"||p?.reason!=="npc_open_edit_panel")return p;
     }
     return {status:"blocked",reason:"npc_native_panel_not_opened"};
    };
    phase="preflight";
    if(rowMode){
     const p=await rowLocate("prepare");if(p?.status!=="ready")return reject("preflight:"+ (p?.reason||"row_unavailable"));
     if(internal?.expectedIds&&!same(p.ids,internal.expectedIds))return reject("batch_row_set_changed");
     const q=await rowLocate("point");if(q?.status!=="ready")return reject("preflight:"+(q?.reason||"row_pointer_failed"));
     await pointer(c,q.point);
    }
    else for(const [index,e] of cmd.edits.entries()){
     await verify(c,cmd.expiresAt,g);
     const p=await prepareField(e);
     if(p?.status!=="ready"){remember(index,p);return reject("preflight["+index+"]:"+ (p?.reason||"control_unavailable"));}
     let q=await locate(c,e,"point",e.before,cmd.expiresAt);remember(index,q);
     // Bounded read-only re-sampling after native dialog transition. No
     // clicks or weakening of hit-testing; verify the exact identity each time.
     if(c.i.sheetMode==="npc")for(let retry=0;retry<3&&q?.reason==="pointer_overlay";retry++){
      await new Promise(resolve=>setTimeout(resolve,250*(retry+1)));
      await verify(c,cmd.expiresAt,g);
      q=await locate(c,e,"point",e.before,cmd.expiresAt);remember(index,q);
     }
     if(q?.status!=="ready")return reject("preflight["+index+"]:"+(q?.reason||"pointer_failed"));
     await pointer(c,q.point);
    }
    phase="debugger_attach";
    const debugTarget={tabId:c.t.id};await chromeApi.debugger.attach(debugTarget,"1.3");dbg=debugTarget;
    const send=async(method,params)=>{if(c.background)await verify(c,cmd.expiresAt,g);return chromeApi.debugger.sendCommand(dbg,method,params);};
    const click=async p=>{
     await send("Input.dispatchMouseEvent",{type:"mousePressed",x:p.x,y:p.y,button:"left",buttons:1,clickCount:1});
     await send("Input.dispatchMouseEvent",{type:"mouseReleased",x:p.x,y:p.y,button:"left",buttons:0,clickCount:1});
    };
    const key=async(key,code,vk,modifiers=0)=>{
     await send("Input.dispatchKeyEvent",{type:"rawKeyDown",key,code,windowsVirtualKeyCode:vk,modifiers});
     await send("Input.dispatchKeyEvent",{type:"keyUp",key,code,windowsVirtualKeyCode:vk,modifiers});
    };
    if(rowMode){
     await verify(c,cmd.expiresAt,g);
     phase="row_pointer";const p=await rowLocate("point");if(p?.status!=="ready")return reject(p?.reason||"row_pointer_failed");
     if(internal?.expectedIds&&!same(p.ids,internal.expectedIds))return reject("batch_row_set_changed");
     const mapped=await pointer(c,p.point);
     const f=await rowLocate("point");if(f?.status!=="ready"||!same(f.ids,p.ids)||!same(f.point,p.point))return reject("row_context_changed");
     const mappedAgain=await pointer(c,f.point);if(!same(mapped,mappedAgain))return reject("row_pointer_moved");
     await verify(c,cmd.expiresAt,g);
     phase="native_row_input";attempted=true;await click(mappedAgain);
     const before=f.ids;let after=null;
     // Read-only polling of the already identified section, never repeat the mutation.
     for(let n=0;n<12;n++){
      await new Promise(resolve=>setTimeout(resolve,250));
      await verify(c,cmd.expiresAt,g);const v=await rowLocate("inspect");
      if(v?.status!=="ready")throw Error("row_inspection_failed");
      if(!same(v.ids,before)){after=v.ids;break;}
     }
     if(!after)throw Error("row_change_not_observed");
     const added=after.filter(id=>!before.includes(id)),removed=before.filter(id=>!after.includes(id));
     const a=cmd.rowAction;
     if(a.action==="create"?(added.length!==1||removed.length!==0):(added.length!==0||removed.length!==1||removed[0]!==a.rowId))throw Error("unexpected_row_delta");
     return {...base,status:"ok",data:{stage:"native_row_change_observed",persistenceConfirmed:false,action:a.action,section:a.section,rowId:a.action==="create"?added[0]:a.rowId,beforeCount:before.length,afterCount:after.length},error:null};
    }
    for(const [index,e] of cmd.edits.entries()){
     await verify(c,cmd.expiresAt,g);
     phase="field_prepare";const ready=await prepareField(e);if(ready?.status!=="ready")throw Error("field_"+(ready?.reason||"unavailable"));
     phase="field_pointer";
     const p=await locate(c,e,"point",e.before,cmd.expiresAt);remember(index,p);if(p?.status!=="ready")throw Error("field_"+(p?.reason||"pointer_failed"));
     const mapped=await pointer(c,p.point);
     const v=await locate(c,e,"point",e.before,cmd.expiresAt);
     if(v?.status!=="ready"||!same(v.point,p.point)||v.kind!==p.kind||v.route!==p.route)throw Error("field_pointer_moved");
     const mappedAgain=await pointer(c,v.point);if(!same(mapped,mappedAgain))throw Error("field_pointer_moved");
     await verify(c,cmd.expiresAt,g);
     // A checkbox/radio click changes data immediately; text/select click merely establishes native focus.
     if(v.kind==="checkbox"||v.kind==="radio"){phase="native_input";attempted=true;await click(mappedAgain);}
     else {
      if(v.route==="keyboard"){
       if(c.background)throw Error("background_keyboard_route_unverified");
       if(v.kind!=="text"||c.i.sheetMode!=="npc")throw Error("field_keyboard_route_changed");
       phase="field_focus";
       const k=await locate(c,e,"keyboard_focus",e.before,cmd.expiresAt);
       remember(index,k);
       if(k?.status!=="ready"||k.route!=="keyboard"||!same(k.point,v.point))throw Error("field_"+(k?.reason||"keyboard_route_changed"));
       const mappedFocused=await pointer(c,k.point);if(!same(mappedAgain,mappedFocused))throw Error("field_pointer_moved");
      }else {phase="field_click";await click(mappedAgain);}
      phase="field_focus";await verify(c,cmd.expiresAt,g);
      const f=await locate(c,e,"focused",e.before,cmd.expiresAt);if(f?.status!=="ready")throw Error("field_"+(f?.reason||"focus_changed"));
      phase="native_input";
      // Ensure the exact control still holds focus immediately before each data-changing input.
      const focusCheck=async expected=>{
       await verify(c,cmd.expiresAt,g);
       const focused=await locate(c,e,"focused",expected,cmd.expiresAt);
       if(focused?.status!=="ready")throw Error("field_"+(focused?.reason||"focus_changed"));
      };
      if(f.kind==="text"){
       await focusCheck(e.before);
       await key("a","KeyA",65,2);
       await focusCheck(e.before);
       attempted=true;
       if(e.after==="")await key("Backspace","Backspace",8);else await send("Input.insertText",{text:e.after});
      }
      else if(f.kind==="select"){attempted=true;await key("Home","Home",36);for(let n=0;n<f.optionIndex;n++)await key("ArrowDown","ArrowDown",40);await key("Enter","Enter",13);}
     }
     phase="commit_input";
     // NPC sheet-worker transitions can briefly hide or replace a control.
     // Read-only retries never repeat the mutation or relax identity checks.
     const npc=c.i.sheetMode==="npc";
     const transient=new Set(["current_value_mismatch","npc_open_edit_panel","field_not_found","active_element_mismatch"]);
     const observe=async mode=>{
      await verify(c,cmd.expiresAt,g);
      const p=await locate(c,e,mode,e.after,cmd.expiresAt);
      if(p?.status!=="ready"){
       const safe=transient.has(p?.reason)||["control_ambiguous","control_readonly","document_not_focused","frame","sheet_mode_changed","sheet_not_unique","context"].includes(p?.reason)?p.reason:"unclassified";
       lastDiagnostic={index,reason:safe,hits:[],accessibleSamples:0,underlaySamples:0};
      }
      return p;
     };
     if(v.kind==="text"||v.kind==="select"){
      let confirmed=false;
      for(const delay of npc?[0,150,300,600,1000]:[0]){
       if(delay)await sleep(delay);
       const current=await observe("focused");
       if(current?.status==="ready"){await key("Tab","Tab",9);confirmed=true;break;}
       const observed=await observe("post_input_probe");
       if(observed?.status==="ready"){confirmed=true;break;}
       if(!npc||!transient.has(current?.reason)||!transient.has(observed?.reason))break;
      }
      if(!confirmed)throw Error("native_value_not_confirmed");
     }
     phase="post_input";
     let consecutive=0;
     for(const delay of npc?[350,650,300,600,1000,1000]:[350,650]){
      await sleep(delay);
      const check=await observe("post_input_probe");
      if(check?.status==="ready"){if(++consecutive===2)break;}
      else {consecutive=0;if(!npc||!transient.has(check?.reason))break;}
     }
     if(consecutive!==2)throw Error("native_value_not_confirmed");
     results.push({...e,status:"native_input_observed"});
    }
    return {...base,status:"ok",data:{stage:"native_input_observed",persistenceConfirmed:false,results},error:null};
   }catch(e){
    const known=new Set(["editor_unavailable","background_document_unverified","background_document_changed","background_minimized","background_keyboard_route_unverified","access","editor_not_unique","editor_not_active","identity","context_changed","command_expired","read_disabled","roll20_permission_missing","debugger_permission_missing","write_session_revoked","window_not_focused","field_focus_lost","field_active_element_mismatch","field_document_not_focused","field_control_pointer_obstructed","field_pointer_inventorysubflag","field_pointer_options_flag","field_pointer_details_flag","field_pointer_other_control","field_pointer_outside_viewport","field_pointer_overlay","field_owner_page_ambiguous","field_pointer_moved","field_pointer_failed","pointer_invalid","sheet_iframe_not_unique","sheet_iframe_identity_mismatch","sheet_iframe_size_mismatch","sheet_iframe_geometry","sheet_iframe_obstructed","pointer_frame_unavailable","field_current_value_mismatch","field_control_not_unique_or_visible","field_control_unavailable","field_focus_failed","field_focus_changed","field_keyboard_focus_unconfirmed","field_keyboard_route_changed","field_not_found","field_control_hidden_or_readonly","field_control_readonly","field_owner_page_hidden","field_section_simple_mode","field_presentation_open_but_hidden","field_presentation_flag_closed","field_presentation_flag_not_found","field_presentation_control_ambiguous","field_control_ambiguous","field_npc_open_edit_panel","field_npc_presentation_toggle_hidden","field_npc_row_section_not_allowed","field_pointer_npc_options_flag","field_scope_invalid","field_sheet_mode_changed","field_npc_mode_required","field_npc_field_not_allowed","native_value_not_confirmed","row_change_not_observed","row_inspection_failed","unexpected_row_delta"]);
    const reason=known.has(e?.message)||/^field_npc_(?:scalar|row)_field_not_allowed:[a-z][a-z0-9_]{0,127}$/.test(e?.message||"")?e.message:phase==="debugger_attach"?"debugger_attach_failed":"operation_failed";
    return reject((attempted?"write_uncertain_read_before_retry":"precondition")+":"+phase+":"+reason);
   }
   finally{if(dbg)try{await chromeApi.debugger.detach(dbg)}catch{}}
  })
 };
}
const api={validEdits,validCommand,validRowAction,validRowCommand,createWriter,control,controlRow,mapFramePoint};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniGeneralWrite=api;
})(globalThis);
