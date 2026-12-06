(function(root){"use strict";
// Routing is derived exclusively from trusted local state, never from a
// remote command's claimed PC/NPC mode or character name. 11A preserves the
// original exclusive journal interlock; future folder grants are a separate
// policy change, not implicit authorization in this module.
function selectRoute(command,{grant=null,recovery=null}={}){
 if(command?.type==="read_authorized_journal")return "npc_inventory";
 if(recovery)return "recovery";
 return grant?"npc_managed":"manual_sheet";
}
// The existing native primitives are shared; this executor itself never
// opens/closes dialogs or grants permission. PC/manual calls retain their
// original explicit read/write checks, and managed NPC calls invoke the
// same primitives only after the NPC controller verifies its grant.
function createSheetExecutor({readCommand,writeCommand,batchCommand}){
 return command=>command.type==="create_sheet_rows"?batchCommand(command):["edit_sheet_fields","manage_sheet_row"].includes(command.type)?writeCommand.execute(command):readCommand(command);
}
const api={selectRoute,createSheetExecutor};if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.PeruziniOperationRouter=api;
})(globalThis);
