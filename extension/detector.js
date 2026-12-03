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
    const inputs = Array.from(doc.querySelectorAll("input[name], select[name], textarea[name]")).filter(visible);
    // Separar formulários por contêiner para não combinar fichas distintas.
    const groups = new Map();
    for (const el of inputs) {
      const container = el.closest(".charsheet, form, [data-characterid]");
      if (!container) continue;
      if (!groups.has(container)) groups.set(container, new Set());
      groups.get(container).add(el.name);
    }
    const classicMarker = !!doc.querySelector('img[alt*="D&D 5E (Classic) Preview"]');
    const dualMarker = Array.from(doc.querySelectorAll('img[alt*="Preview"]')).some(el => /dnd2024/i.test(el.getAttribute("src") || ""));
    const modernMarker = !!doc.querySelector('[data-sheet-version="2024"]');
    const candidates = [...groups.values()].map(names => classify({names:[...names], modernMarker, classicMarker, dualMarker})).filter(r => r.status === "classic-candidate");
    return {candidateCount:candidates.length, classicCampaignMarker:classicMarker, dualMarker, modernMarker};
  }
  const api = {classify, inspectDocument};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PeruziniDetector = api;
})(globalThis);
