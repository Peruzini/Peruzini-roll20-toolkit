"use strict";
async function configurePanel(){await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false});}
chrome.runtime.onInstalled.addListener(()=>configurePanel().catch(console.error));
chrome.runtime.onStartup.addListener(()=>configurePanel().catch(console.error));
chrome.action.onClicked.addListener(tab=>{if(Number.isInteger(tab.id))chrome.sidePanel.open({tabId:tab.id}).catch(console.error);});
configurePanel().catch(console.error);
