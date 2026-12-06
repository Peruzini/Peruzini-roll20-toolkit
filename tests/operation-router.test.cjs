const test=require("node:test"),assert=require("node:assert/strict");
const {selectRoute,createSheetExecutor}=require("../extension/operation-router.js");
const command={type:"edit_sheet_fields",target:{campaignId:"21274538",characterId:"pc-a"}};
test("11A manual path remains default regardless of claimed mode, name or target",()=>{
 for(const mode of ["pc","npc",undefined])assert.equal(selectRoute({...command,mode,characterName:"NPC"}),"manual_sheet");
});
test("11A existing active NPC grant remains exclusive and never falls through to manual",()=>{
 for(const mode of ["pc","npc",undefined])assert.equal(selectRoute({...command,mode},{grant:{members:[{characterId:"npc-a"}]}}),"npc_managed");
});
test("11A recovery blocks both manual and managed writes; inventory has its existing dedicated validation",()=>{
 for(const grant of [null,{}]){assert.equal(selectRoute(command,{grant,recovery:{}}),"recovery");assert.equal(selectRoute({type:"read_authorized_journal"},{grant,recovery:{}}),"npc_inventory");}
});
test("11A legacy dispatch forwards exact command and result for reads, edits, row creation/removal and batches",async()=>{
 const calls=[],result={status:"ok",data:{persistenceConfirmed:false}};
 const record=kind=>async c=>{calls.push([kind,c]);return result};
 const execute=createSheetExecutor({readCommand:record("read"),writeCommand:{execute:record("write")},batchCommand:record("batch")});
 for(const [type,kind] of [["read_open_sheet","read"],["edit_sheet_fields","write"],["manage_sheet_row","write"],["create_sheet_rows","batch"]]){const c={...command,type};assert.equal(await execute(c),result);assert.equal(calls.at(-1)[0],kind);assert.equal(calls.at(-1)[1],c);}
 assert.equal(calls.length,4);
});
test("11A native errors and rejections propagate without retry, fallback or new authorization",async()=>{
 let calls=0;const error=Error("identity_mismatch");const execute=createSheetExecutor({readCommand:()=>{calls++;throw error},writeCommand:{execute:async()=>{calls++;return {status:"error",error:"write_session_missing"}}},batchCommand:async()=>{throw Error("unexpected")}});
 assert.throws(()=>execute({...command,type:"read_open_sheet"}),e=>e===error);assert.deepEqual(await execute(command),{status:"error",error:"write_session_missing"});assert.equal(calls,2);
});
