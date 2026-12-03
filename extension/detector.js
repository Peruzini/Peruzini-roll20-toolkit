(function(root) {
  "use strict";
  const keys = ["attr_character_name","attr_strength","attr_dexterity","attr_constitution","attr_intelligence","attr_wisdom","attr_charisma","attr_ac"];
  function classify(snapshot) {
    const names = new Set(snapshot.names || []);
    const missing = keys.filter(k => !names.has(k));
    if (snapshot.modernMarker || snapshot.classicMarker && snapshot.dualMarker)
      return {status:"unknown", reason:"Marcadores conflitantes ou ficha moderna."};
    if (missing.length === 0)
      return {status:"classic-candidate", reason:"Estrutura compatível; versão ainda não homologada."};
    return {status:"unknown", reason:"Evidência estrutural insuficiente.", missing};
  }
  function inspectDocument(doc) {
    const visible = el => !!(el && el.getClientRects().length && doc.defaultView.getComputedStyle(el).visibility !== "hidden");
    const unique = values => [...new Set(values.map(v => String(v || "").trim()).filter(Boolean))];
    const attrs = (nodes, names) => unique(nodes.flatMap(node => names.map(name => node?.getAttribute(name))));
    const inputs = Array.from(doc.querySelectorAll("input[name], select[name], textarea[name]")).filter(visible);
    const groups = new Map();
    for (const el of inputs) {
      const container = el.closest(".charsheet") || el.closest("[data-characterid], [data-character-id]") || el.closest("form");
      if (!container) continue;
      if (!groups.has(container)) groups.set(container, []);
      groups.get(container).push(el);
    }
    const classicMarker = !!doc.querySelector('img[alt*="D&D 5E (Classic) Preview"]');
    // A secondary preview for a sheet that can be added is NOT evidence of an active second sheet.
    const dualMarker = !!doc.querySelector('[data-dual-sheets="true"]');
    const modernMarker = !!doc.querySelector('[data-sheet-version="2024"]');
    const candidates = [];
    for (const [container, fields] of groups) {
      const classification = classify({names:fields.map(el=>el.name)});
      if (classification.status !== "classic-candidate") continue;
      const idOwner = container.closest("[data-characterid], [data-character-id]");
      const characterIds = attrs([container,idOwner],["data-characterid","data-character-id"]);
      const characterNames = unique(fields.filter(el=>el.name==="attr_character_name").map(el=>el.value));
      const versionOwner = container.closest("[data-sheet-version]");
      const version = versionOwner?.getAttribute("data-sheet-version") || null;
      candidates.push({characterIds,characterNames,version});
    }
    // Only explicit identifiers on the current document root; never chat links or journal options.
    const campaignIds = attrs([doc.documentElement,doc.body],["data-gameid","data-game-id","data-campaignid","data-campaign-id"]);
    const campaignName = /\\s*[|–-]\\s*Roll20\\s*$/i.test(doc.title) ? doc.title.replace(/\\s*[|–-]\\s*Roll20\\s*$/i,"").trim() : null;
    return {candidateCount:candidates.length,candidates,campaignIds,campaignName,classicCampaignMarker:classicMarker,dualMarker,modernMarker};
  }
  const api = {classify, inspectDocument};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PeruziniDetector = api;
})(globalThis);
