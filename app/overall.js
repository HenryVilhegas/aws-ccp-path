// ===== Progresso geral (todos os módulos) =====
// Mede, somando os módulos de conteúdo (exclui "plano", que não tem flashcards/seções):
//  - seções estudadas (marcadas como lidas)
//  - flashcards dominados
// Usa globals de app.js: LEVELS, loadProgress, state.
const OVERALL_CONTENT_LEVELS = LEVELS.filter((l) => l.id !== "plano").map((l) => l.id);
let _overallCache = null; // { sections: {done,total}, flash: {done,total}, perModule: [...] }

async function overallCompute(force) {
  if (_overallCache && !force) return _overallCache;
  let secDone = 0, secTotal = 0, flashDone = 0, flashTotal = 0;
  const perModule = [];
  for (const id of OVERALL_CONTENT_LEVELS) {
    const lvl = LEVELS.find((l) => l.id === id);
    let secN = 0, flashN = 0;
    try {
      const r = await fetch(`data/${id}-deep.json`);
      if (r.ok) secN = ((await r.json()).sections || []).length;
    } catch { /* sem material */ }
    try {
      const r = await fetch(`data/${id}.json`);
      if (r.ok) flashN = ((await r.json()).flashcards || []).length;
    } catch { /* sem banco */ }
    const p = loadProgress(id);
    const read = (p.readSections || []).length;
    const mastered = (p.masteredFlashcards || []).length;
    secDone += Math.min(read, secN);
    secTotal += secN;
    flashDone += Math.min(mastered, flashN);
    flashTotal += flashN;
    perModule.push({ id, label: lvl ? lvl.label : id, secDone: Math.min(read, secN), secN, flashDone: Math.min(mastered, flashN), flashN });
  }
  _overallCache = { secDone, secTotal, flashDone, flashTotal, perModule };
  return _overallCache;
}

async function renderOverall() {
  const card = document.getElementById("overallCard");
  if (!card) return;
  // Só mostra na Visão Geral (plano), pra não poluir a home de cada módulo.
  if (state.levelId !== "plano") { card.style.display = "none"; return; }
  card.style.display = "block";
  const o = await overallCompute(true);
  const totalUnits = o.secTotal + o.flashTotal;
  const doneUnits = o.secDone + o.flashDone;
  const pct = totalUnits ? Math.round((doneUnits / totalUnits) * 100) : 0;
  document.getElementById("overallPct").textContent =
    `${pct}% · ${o.secDone}/${o.secTotal} seções · ${o.flashDone}/${o.flashTotal} flashcards`;
  document.getElementById("overallBar").style.width = `${pct}%`;
  const box = document.getElementById("overallBreakdown");
  box.innerHTML = o.perModule
    .map((m) => {
      const mp = (m.secN + m.flashN) ? Math.round(((m.secDone + m.flashDone) / (m.secN + m.flashN)) * 100) : 0;
      return `<div class="overall-row"><span>${m.label}</span><span class="overall-mini-bar"><span style="width:${mp}%"></span></span><span class="overall-pct">${mp}%</span></div>`;
    })
    .join("");
}
