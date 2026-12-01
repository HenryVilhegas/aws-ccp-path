// ===== Terminal de prática =====
// Desafios em data/<level>-terminal.json:
//   [{ id, topic, q, a:[regex], ex, out, why, hint }]
//   q = enunciado · a = regex aceitas (sem diferenciar maiúsculas) · ex = resposta de exemplo
//   out = saída simulada ao acertar · why = explicação · hint = dica
// Usa globals do app.js: state, showView, loadProgress, saveProgress, shuffle.

const term = { all: [], list: [], idx: 0, tries: 0, hits: 0, misses: [] };

const $t = (id) => document.getElementById(id);

function termPrint(text, cls = "") {
  const body = $t("termBody");
  const line = document.createElement("div");
  line.className = "term-line " + cls;
  line.textContent = text;           // textContent: nunca interpreta HTML
  body.appendChild(line);
  body.scrollTop = body.scrollHeight;
}

// Remove "$ " inicial e espaços repetidos.
function termNorm(s) {
  return s.trim().replace(/^\$\s*/, "").replace(/\s+/g, " ");
}

function termDoneMap() {
  return loadProgress(state.levelId).termDone || {};
}
function termMark(id) {
  const p = loadProgress(state.levelId);
  p.termDone = p.termDone || {};
  p.termDone[id] = true;
  saveProgress(state.levelId, p);
}

function termUpdateInfo() {
  const done = termDoneMap();
  const n = term.all.filter((c) => done[c.id]).length;
  $t("termInfo").textContent =
    `${state.data ? state.data.name : ""} · ${n}/${term.all.length} dominados · ` +
    `nesta sessão: ${term.hits} de primeira`;
}

async function openTerminal() {
  showView("terminal");
  $t("termBody").textContent = "";
  $t("termRetry").style.display = "none";
  term.all = [];
  try {
    const r = await fetch(`data/${state.levelId}-terminal.json`);
    if (r.ok) term.all = await r.json();
  } catch { /* sem desafios */ }

  if (!term.all.length) {
    termPrint("Este módulo ainda não tem desafios de terminal.", "err");
    $t("termInput").disabled = true;
    termUpdateInfo();
    return;
  }
  $t("termInput").disabled = false;
  termStart(false);
}

function termStart(retry) {
  let pool = retry ? term.misses.slice() : term.all.slice();
  if (!retry && $t("termOnlyNew").checked) {
    const done = termDoneMap();
    pool = pool.filter((c) => !done[c.id]);
  }
  $t("termBody").textContent = "";
  $t("termRetry").style.display = "none";
  term.hits = 0;
  term.misses = [];
  term.idx = 0;
  term.list = shuffle(pool);

  termPrint("# Terminal de prática. Digite o comando e aperte Enter.", "dim");
  termPrint("# Comandos do treino: dica · resposta · pular · limpar · ajuda", "dim");
  if (!term.list.length) {
    termPrint("Você já dominou todos os desafios! Desmarque 'só os que ainda não dominei'.", "ok");
    termUpdateInfo();
    return;
  }
  termNext();
}

function termShowTask() {
  const c = term.list[term.idx];
  termPrint("");
  termPrint(`# Desafio ${term.idx + 1}/${term.list.length}${c.topic ? " · " + c.topic : ""}`, "dim");
  termPrint(`# ${c.q}`, "task");
}

function termNext() {
  termUpdateInfo();
  if (term.idx >= term.list.length) { termFinish(); return; }
  term.tries = 0;
  termShowTask();
  $t("termInput").focus();
}

function termFinish() {
  const total = term.list.length;
  termPrint("");
  termPrint(`✔ Fim da rodada: ${term.hits}/${total} de primeira.`, "ok");
  if (term.misses.length) {
    termPrint("Para revisar:", "dim");
    term.misses.forEach((c) => termPrint(`  ${c.ex}   → ${c.q}`, "hint"));
    $t("termRetry").style.display = "inline-block";
  } else {
    termPrint("Perfeito! Desmarque 'só os que ainda não dominei' para treinar tudo de novo.", "ok");
  }
  termUpdateInfo();
}

function termAddMiss(c) {
  if (!term.misses.includes(c)) term.misses.push(c);
}

function termHint() {
  const c = term.list[term.idx];
  if (!c) return;
  const fallback = "Começa com: " + c.ex.split(" ").slice(0, 2).join(" ") + " …";
  termPrint(`💡 ${c.hint || fallback}`, "hint");
}

function termReveal() {
  const c = term.list[term.idx];
  if (!c) return;
  termPrint(`→ ${c.ex}`, "ans");
  if (c.out) c.out.split("\n").forEach((l) => termPrint(l, "out"));
  termPrint(`ℹ ${c.why}`, "dim");
  termAddMiss(c);
  term.idx++;
  termNext();
}

function termSkip() {
  const c = term.list[term.idx];
  if (!c) return;
  termPrint("(pulado)", "dim");
  termAddMiss(c);
  term.idx++;
  termNext();
}

function termSubmit(raw) {
  const cmd = termNorm(raw);
  if (!cmd) return;
  termPrint(`$ ${raw.trim()}`, "cmd");
  const lower = cmd.toLowerCase();

  if (["dica", "hint"].includes(lower)) { termHint(); return; }
  if (["resposta", "answer", "solucao", "solução"].includes(lower)) { termReveal(); return; }
  if (["pular", "skip"].includes(lower)) { termSkip(); return; }
  if (["limpar", "clear"].includes(lower)) {
    $t("termBody").textContent = "";
    if (term.list[term.idx]) termShowTask();
    return;
  }
  if (["ajuda", "help"].includes(lower)) {
    termPrint("dica = pista · resposta = mostra e segue · pular = próxima · limpar = limpa a tela", "dim");
    return;
  }

  const c = term.list[term.idx];
  if (!c) { termPrint("Rodada encerrada. Use 'Recomeçar'.", "dim"); return; }

  const ok = c.a.some((re) => new RegExp(re, "i").test(cmd));
  if (ok) {
    if (c.out) c.out.split("\n").forEach((l) => termPrint(l, "out"));
    termPrint(`✓ ${c.why}`, "ok");
    if (term.tries === 0) { term.hits++; termMark(c.id); } else { termAddMiss(c); }
    term.idx++;
    termNext();
    return;
  }

  term.tries++;
  const ex = c.ex.toLowerCase().split(" ");
  const inp = lower.split(" ");
  const incomplete = inp.length < ex.length && inp.every((t, i) => t === ex[i]);
  if (incomplete) {
    termPrint("✗ Quase! O comando está incompleto.", "err");
  } else {
    const first = cmd.split(" ")[0];
    const known = ex[0];
    termPrint(first.toLowerCase() === known
      ? "✗ O comando existe, mas não é o que o desafio pede."
      : `✗ Esse não é o comando esperado (comece com '${known}').`, "err");
  }
  if (term.tries === 2) termHint();
  if (term.tries >= 4) {
    termPrint("Vamos ver a resposta e seguir:", "dim");
    termReveal();
  }
}

// ---- Eventos (o script é carregado no fim do <body>) ----
$t("termForm").onsubmit = (e) => {
  e.preventDefault();
  const inp = $t("termInput");
  const v = inp.value;
  inp.value = "";
  termSubmit(v);
};
$t("termHint").onclick = termHint;
$t("termReveal").onclick = termReveal;
$t("termSkip").onclick = termSkip;
$t("termRestart").onclick = () => { if (term.all.length) termStart(false); };
$t("termRetry").onclick = () => termStart(true);
$t("termOnlyNew").onchange = () => { if (term.all.length) termStart(false); };
$t("term").onclick = () => { if (!$t("termInput").disabled) $t("termInput").focus(); };
