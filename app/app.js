// ===== AWS Cloud Practitioner Path (CLF-C02) =====
// App de estudo com: resumo, estudo a fundo (🔴 atacante / 🔵 defensor),
// flashcards com repetição espaçada, quiz, questões de múltipla resposta,
// simulado no formato da prova (navegar, marcar para revisão, grade de questões),
// caderno de erros com revisão espaçada, pontos fracos por tópico, nota
// estimada 100-1000, sequência de dias e busca no material.
// Dados em /data/<id>.json. Progresso salvo em localStorage.

const LEVELS = [
  { id: "plano", label: "0 · Plano e Visão Geral", ready: true },
  { id: "base", label: "🧱 Base de TI e Nuvem", ready: true },
  { id: "d1", label: "1 · Conceitos de Nuvem", ready: true },
  { id: "d2", label: "2 · Segurança e Compliance", ready: true },
  { id: "d3", label: "3 · Tecnologia e Serviços", ready: true },
  { id: "d4", label: "4 · Cobrança e Suporte", ready: true },
  { id: "svc", label: "📌 Mapa de Serviços", ready: true },
  { id: "pil", label: "🎯 Os 5 pilares", ready: true },
  { id: "lab", label: "🧪 Laboratórios", ready: true },
];
// Módulos que têm terminal (AWS CLI) e cenários práticos.
const HAS_TERMINAL = ["d1", "d2", "d3", "d4", "pil"];
const HAS_PBQ = ["d1", "d2", "d3", "d4", "svc", "pil"];
const HAS_TOOLS = ["d2"];

// Peso oficial dos domínios do CLF-C02 (simulado geral).
const DOMAINS = [
  { id: "d1", label: "Domínio 1 · Conceitos de Nuvem", weight: 0.24 },
  { id: "d2", label: "Domínio 2 · Segurança e Compliance", weight: 0.30 },
  { id: "d3", label: "Domínio 3 · Tecnologia e Serviços", weight: 0.34 },
  { id: "d4", label: "Domínio 4 · Cobrança, Preços e Suporte", weight: 0.12 },
];

// Prova real: 65 questões em 90 minutos (~83 s por questão).
const EXAM_SECONDS_PER_Q = Math.round((90 * 60) / 65);
const EXAM_MIN_SECONDS = 60;
const PASS_SCALED = 700; // nota de corte da AWS (escala 100-1000)

const PREFIX = "awsccp";
const levelLabel = (id) => (LEVELS.find((l) => l.id === id) || {}).label || id;

const state = {
  levelId: "plano",
  data: null,
  study: null,
  studyDeep: null,
  studyVariant: "resumo",
  flashIndex: 0,
  flashHistory: [],
  flashTopic: null,
  quizTopic: null,
  mode: null,          // 'quiz' | 'exam' | 'fullexam' | 'review'
  examCfg: { difficulty: "todas", amount: 20 },
  fullAmount: 65,
  wrongQuestions: [],
  questions: [],
  qIndex: 0,
  answers: [],         // por posição: { choice, locked }
  flags: new Set(),
  selection: [],       // seleção em andamento (múltipla resposta no quiz)
  timerId: null,
  timeLeft: 0,
};

// ---------- Storage ----------
const storeKey = (lvl) => `${PREFIX}:${lvl}`;
function readJSON(key, def) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? def : v; }
  catch { return def; }
}
function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage cheio/bloqueado */ }
}
function loadProgress(lvl) { return readJSON(storeKey(lvl), {}); }
function saveProgress(lvl, p) { writeJSON(storeKey(lvl), p); }

const MAX_HISTORY = 10;
function recordAttempt(lvl, mode, pct, total, scaled) {
  const p = loadProgress(lvl);
  const hist = p.history || [];
  hist.unshift({ mode, pct, total, scaled, date: Date.now() });
  p.history = hist.slice(0, MAX_HISTORY);
  saveProgress(lvl, p);
}

// ---------- Datas, sequência de dias ----------
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
function markStudyDay() {
  const days = readJSON(`${PREFIX}:days`, []);
  const t = today();
  if (!days.includes(t)) { days.push(t); writeJSON(`${PREFIX}:days`, days.slice(-400)); }
  renderStreak();
}
function streakCount() {
  const set = new Set(readJSON(`${PREFIX}:days`, []));
  let d = today();
  if (!set.has(d)) d--; // ainda não estudou hoje: conta até ontem
  let n = 0;
  while (set.has(d)) { n++; d--; }
  return n;
}
function renderStreak() {
  const el = document.getElementById("streak");
  if (!el) return;
  const n = streakCount();
  const studiedToday = readJSON(`${PREFIX}:days`, []).includes(today());
  el.textContent = n ? `🔥 ${n} dia${n > 1 ? "s" : ""} seguido${n > 1 ? "s" : ""}` : "🔥 comece hoje";
  el.title = studiedToday ? "Você já estudou hoje." : "Estude algo hoje para manter a sequência.";
  el.classList.toggle("cold", !studiedToday);
}

// ---------- Caderno de erros (revisão espaçada) ----------
// Toda questão errada entra aqui. Revisão: acertou sobe de caixa
// (1, 3, 7, 14, 30 dias). Acertou na última caixa: sai do caderno. Errou: volta à caixa 0.
const SRS_DAYS = [1, 3, 7, 14, 30];
const errKey = `${PREFIX}:errors`;
const loadErrors = () => readJSON(errKey, {});
const saveErrors = (e) => writeJSON(errKey, e);
function cleanQ(q) {
  const src = q._src || q;
  return { id: src.id, topic: src.topic, difficulty: src.difficulty, question: src.question,
    options: src.options, answer: src.answer, explanation: src.explanation, wrong: src.wrong };
}
function addError(q) {
  const e = loadErrors();
  e[q.id] = { q: cleanQ(q), mod: q._mod, box: 0, due: today() + 1, misses: ((e[q.id] || {}).misses || 0) + 1 };
  saveErrors(e);
}
function srsAnswer(q, ok) {
  const e = loadErrors();
  const it = e[q.id];
  if (!it) return;
  if (!ok) { it.box = 0; it.due = today() + 1; it.misses = (it.misses || 0) + 1; }
  else if (it.box + 1 >= SRS_DAYS.length) { delete e[q.id]; saveErrors(e); return "graduated"; }
  else { it.box++; it.due = today() + SRS_DAYS[it.box]; }
  saveErrors(e);
}
function errorStats() {
  const all = Object.values(loadErrors());
  return { total: all.length, due: all.filter((x) => x.due <= today()).length };
}
function renderErrorCard() {
  const card = document.getElementById("srsCard");
  if (!card) return;
  const s = errorStats();
  document.getElementById("srsInfo").textContent = s.total
    ? `${s.due} para revisar hoje · ${s.total} no caderno`
    : "Vazio por enquanto. Toda questão que você errar vem pra cá e volta em 1, 3, 7, 14 e 30 dias.";
  document.getElementById("srsDueBtn").disabled = s.due === 0;
  document.getElementById("srsAllBtn").disabled = s.total === 0;
  card.classList.toggle("has-due", s.due > 0);
}
function startReview(onlyDue) {
  const items = Object.values(loadErrors()).filter((x) => !onlyDue || x.due <= today());
  if (!items.length) return;
  const pool = items.map((x) => ({ ...x.q, _mod: x.mod, _domainLabel: levelLabel(x.mod) }));
  beginSession("review", shuffle(pool));
}

// ---------- Estatística por tópico (pontos fracos) ----------
function recordTopic(mod, topic, ok) {
  if (!mod || !topic) return;
  const p = loadProgress(mod);
  const ts = p.topicStats || {};
  const t = ts[topic] || { ok: 0, n: 0 };
  t.n++; if (ok) t.ok++;
  ts[topic] = t;
  p.topicStats = ts;
  saveProgress(mod, p);
}
function weakTopics(mods, limit = 3) {
  const out = [];
  mods.forEach((m) => {
    const ts = loadProgress(m).topicStats || {};
    Object.entries(ts).forEach(([topic, t]) => {
      if (t.n >= 3) out.push({ mod: m, topic, acc: Math.round((t.ok / t.n) * 100), n: t.n });
    });
  });
  return out.filter((x) => x.acc < 80).sort((a, b) => a.acc - b.acc).slice(0, limit);
}
function renderWeak() {
  const card = document.getElementById("weakCard");
  if (!card) return;
  const mods = state.levelId === "plano" ? LEVELS.filter((l) => l.id !== "plano").map((l) => l.id) : [state.levelId];
  const weak = weakTopics(mods);
  if (!weak.length) { card.style.display = "none"; return; }
  card.style.display = "block";
  const list = document.getElementById("weakList");
  list.innerHTML = weak.map((w, i) =>
    `<div class="weak-item"><span><b>${w.topic}</b>${state.levelId === "plano" ? ` <small class="muted">· ${levelLabel(w.mod)}</small>` : ""}</span>` +
    `<span class="weak-acc ${w.acc < 60 ? "no" : "mid"}">${w.acc}% <small>(${w.n})</small></span>` +
    `<button class="btn small" data-weak="${i}">Treinar</button></div>`).join("");
  list.querySelectorAll("[data-weak]").forEach((b) => {
    b.onclick = async () => {
      const w = weak[Number(b.dataset.weak)];
      if (state.levelId !== w.mod) await selectLevel(w.mod);
      startQuiz("quiz", w.topic);
    };
  });
}

// ---------- "Por que não as outras" ----------
// q.wrong = { "texto da alternativa errada": "por que ela não serve" }
function whyNotHtml(q, only) {
  if (!q.wrong) return "";
  const items = Object.entries(q.wrong).filter(([o]) => !only || only.includes(o));
  if (!items.length) return "";
  return `<div class="whynot"><b>${only ? "Por que a sua não serve" : "Por que as outras não"}</b><ul>` +
    items.map(([o, r]) => `<li><span class="wn-opt">${o}</span>: ${r}</li>`).join("") + "</ul></div>";
}

// ---------- Reportar questão ----------
const repKey = `${PREFIX}:reports`;
const loadReports = () => readJSON(repKey, {});
function reportQuestion(q) {
  const reps = loadReports();
  const src = q._src || q;
  if (reps[src.id]) {
    if (confirm("Você já reportou esta questão. Remover o reporte?")) { delete reps[src.id]; writeJSON(repKey, reps); }
  } else {
    const note = prompt("O que parece errado nesta questão? (opcional: ex.: 'a resposta B também está certa')", "");
    if (note === null) return;
    reps[src.id] = { id: src.id, module: q._mod || state.levelId, question: src.question, options: src.options, answer: src.answer, note, date: new Date().toISOString() };
    writeJSON(repKey, reps);
  }
  updateReportBtn();
  renderReportCard();
}
function updateReportBtn() {
  const b = document.getElementById("quizReport");
  const q = state.questions[state.qIndex];
  if (!b || !q) return;
  const on = !!loadReports()[(q._src || q).id];
  b.textContent = on ? "🚩 Reportada" : "🚩 Reportar questão";
  b.classList.toggle("on", on);
}
function renderReportCard() {
  const card = document.getElementById("reportCard");
  if (!card) return;
  const n = Object.keys(loadReports()).length;
  card.style.display = state.levelId === "plano" && n ? "flex" : "none";
  document.getElementById("reportInfo").textContent = `${n} questão(ões) reportada(s). Exporte e me mande o arquivo para eu revisar.`;
}
function exportReports() {
  const reps = Object.values(loadReports());
  const txt = reps.map((r, i) => {
    const ans = Array.isArray(r.answer) ? r.answer.map((a) => r.options[a]).join(" + ") : r.options[r.answer];
    return `#${i + 1} [${r.id}] (${r.module})\n${r.question.replace(/<[^>]+>/g, "")}\nOpções: ${r.options.join(" | ")}\nGabarito do app: ${ans}\nObservação: ${r.note || "-"}\n`;
  }).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([txt], { type: "text/plain;charset=utf-8" }));
  a.download = `awsccp-questoes-reportadas-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a); a.click(); a.remove();
}

// ---------- Meta diária ----------
const goalKey = `${PREFIX}:goal`;
const dailyKey = `${PREFIX}:daily`;
const loadGoal = () => readJSON(goalKey, 20);
function addDaily(kind, n = 1) {
  const d = readJSON(dailyKey, {});
  const t = today();
  d[t] = d[t] || { q: 0, f: 0 };
  d[t][kind] += n;
  // guarda só os últimos 60 dias
  Object.keys(d).filter((k) => Number(k) < t - 60).forEach((k) => delete d[k]);
  writeJSON(dailyKey, d);
  renderGoal();
}
function renderGoal() {
  const el = document.getElementById("goalChip");
  if (!el) return;
  const d = readJSON(dailyKey, {})[today()] || { q: 0, f: 0 };
  const g = loadGoal();
  const done = d.q >= g;
  el.textContent = `🎯 ${Math.min(d.q, g)}/${g} hoje${done ? " ✓" : ""}`;
  el.title = `Hoje: ${d.q} questões e ${d.f} flashcards. Meta: ${g} questões.`;
  el.classList.toggle("done", done);
  document.querySelectorAll("#goalOptions .config-chip").forEach((b) => b.classList.toggle("active", Number(b.dataset.goal) === g));
  const info = document.getElementById("goalInfo");
  if (info) {
    const days = readJSON(dailyKey, {});
    const last7 = Array.from({ length: 7 }, (_, i) => (days[today() - i] || { q: 0 }).q);
    const hit = last7.filter((x) => x >= g).length;
    info.textContent = `Hoje: ${d.q} questões, ${d.f} flashcards. Meta batida em ${hit} dos últimos 7 dias.`;
  }
}

// ---------- View routing ----------
function showView(name) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.getElementById(`view-${name}`).classList.add("active");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---------- Level nav ----------
function renderLevelNav() {
  const nav = document.getElementById("levelNav");
  nav.innerHTML = "";
  LEVELS.forEach((lvl) => {
    const b = document.createElement("button");
    b.textContent = lvl.label;
    b.className = lvl.id === state.levelId ? "active" : "";
    b.onclick = () => selectLevel(lvl.id);
    nav.appendChild(b);
  });
  const c = document.createElement("button");
  c.id = "navChat"; c.textContent = "🤖 Tirar dúvidas";
  c.onclick = () => openChat();
  nav.appendChild(c);
}

async function fetchJSON(file) {
  try { const r = await fetch(`data/${file}`); return r.ok ? await r.json() : null; }
  catch { return null; }
}

async function selectLevel(id) {
  state.levelId = id;
  renderLevelNav();
  const d = await fetchJSON(`${id}.json`);
  if (!d) {
    state.data = null;
    document.getElementById("levelTitle").textContent = "Erro ao carregar";
    document.getElementById("levelDesc").textContent =
      "Abra o app pelo iniciar.bat (servidor local). Abrir o index.html direto bloqueia o carregamento dos dados.";
    showView("home");
    return;
  }
  const ex = await fetchJSON(`${id}-extra.json`);
  if (ex) {
    d.questions = d.questions.concat(ex.questions || []);
    d.flashcards = d.flashcards.concat(ex.flashcards || []);
  }
  state.data = d;
  state.study = null;
  state.studyDeep = null;
  const s = await fetchJSON(`${id}-study.json`);
  if (s && s.sections) state.study = s;
  renderHome();
  showView("home");
}

// ---------- Home ----------
function renderHome() {
  const d = state.data;
  if (!d) return;
  const isPlan = state.levelId === "plano";
  document.getElementById("fullExamCard").style.display = isPlan ? "flex" : "none";
  document.getElementById("readyCard").style.display = isPlan ? "block" : "none";
  document.getElementById("moduleProgress").style.display = isPlan ? "none" : "block";
  document.querySelector(".mode-grid").classList.toggle("plan-grid", isPlan);
  document.querySelectorAll(".mode-card").forEach((c) => {
    const m = c.dataset.mode;
    const hide = (m === "flashcards" && !d.flashcards.length) ||
      ((m === "quiz" || m === "exam") && !d.questions.length) ||
      (m === "terminal" && !HAS_TERMINAL.includes(state.levelId)) ||
      (m === "pbq" && !HAS_PBQ.includes(state.levelId)) ||
      (m === "tools" && !HAS_TOOLS.includes(state.levelId));
    c.style.display = hide ? "none" : "";
  });
  document.getElementById("backupCard").style.display = isPlan ? "flex" : "none";
  const isLab = state.levelId === "lab";
  document.querySelector('[data-mode="study"] h3').textContent = isLab ? "Lista de labs" : "Estudar (resumo)";
  document.querySelector('[data-mode="study-deep"] h3').textContent = isLab ? "Roteiros passo a passo" : "Estudar a fundo";
  if (isPlan) { renderFullExamInfo(); renderReadiness(); }
  if (typeof renderOverall === "function") renderOverall();
  renderErrorCard();
  renderWeak();
  renderStreak();
  renderGoal();
  renderReportCard();
  document.getElementById("goalCard").style.display = isPlan ? "flex" : "none";

  document.getElementById("levelTitle").textContent = d.name;
  document.getElementById("levelDesc").textContent = d.description || "";

  const p = loadProgress(state.levelId);
  const mastered = (p.masteredFlashcards || []).length;
  const total = d.flashcards.length;
  document.getElementById("statFlash").textContent = `${mastered}/${total}`;
  document.getElementById("barFlash").style.width = total ? `${Math.round((mastered / total) * 100)}%` : "0%";
  document.getElementById("statQuiz").textContent = p.bestQuiz != null ? `${p.bestQuiz}%` : "—";
  document.getElementById("statExam").textContent = p.bestExam != null ? `${p.bestExam}%` : "—";
  document.getElementById("statBank").textContent = d.questions.length || total
    ? `${d.questions.length} questões · ${total} flashcards` : "";

  const readCount = (p.readSections || []).length;
  const secTotal = state.study ? state.study.sections.length : 0;
  document.getElementById("statStudyLabel").textContent = state.levelId === "lab" ? "Labs concluídos" : "Seções estudadas";
  document.getElementById("flashRow").style.display = total ? "" : "none";
  document.getElementById("barFlash").parentElement.style.display = total ? "" : "none";
  document.getElementById("statStudy").textContent = secTotal ? `${Math.min(readCount, secTotal)}/${secTotal}` : "—";
  document.getElementById("barStudy").style.width = secTotal ? `${Math.round((Math.min(readCount, secTotal) / secTotal) * 100)}%` : "0%";

  renderHistory(p.history || []);
}

function renderHistory(hist) {
  const card = document.getElementById("historyCard");
  const list = document.getElementById("historyList");
  if (!hist.length) { card.style.display = "none"; return; }
  card.style.display = "block";
  const names = { exam: "Simulado", fullexam: "Simulado Geral", quiz: "Quiz", review: "Revisão" };
  list.innerHTML = hist.map((h) => {
    const d = new Date(h.date);
    const when = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " +
      d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const ok = h.scaled != null ? h.scaled >= PASS_SCALED : h.pct >= 70;
    const score = h.scaled != null ? `${h.scaled} <small>(${h.pct}% · ${h.total}q)</small>` : `${h.pct}% <small>(${h.total}q)</small>`;
    return `<div class="history-item"><span class="h-mode">${names[h.mode] || h.mode}</span>` +
      `<span class="h-when">${when}</span><span class="h-score ${ok ? "ok" : "no"}">${score}</span></div>`;
  }).join("");
}

// ---------- Simulado geral e prontidão ----------
const scaledScore = (pct) => Math.round(100 + 9 * pct); // estimativa linear 100..1000
function renderFullExamInfo() {
  const p = loadProgress("fullexam");
  document.getElementById("fullExamInfo").textContent =
    p.best != null ? `Melhor nota: ${p.best}/1000` : "Ainda não tentado.";
}
function renderReadiness() {
  const hist = (loadProgress("fullexam").history || []).filter((h) => h.total >= 40).slice(0, 3);
  const el = document.getElementById("readyInfo");
  const bar = document.getElementById("readyBar");
  if (!hist.length) {
    el.innerHTML = "Faça um <b>Simulado Geral de 65 questões</b> para medir sua prontidão. A estimativa usa a média dos 3 últimos.";
    bar.style.width = "0%";
    return;
  }
  const avg = Math.round(hist.reduce((s, h) => s + h.scaled, 0) / hist.length);
  bar.style.width = `${Math.round(((avg - 100) / 900) * 100)}%`;
  const msg = avg >= 800 ? "✅ Pronto: média com folga acima do corte. Pode agendar a prova."
    : avg >= PASS_SCALED ? "🟡 Quase: passando, mas com pouca margem. Revise os pontos fracos e o caderno de erros."
    : "🔴 Ainda não: foque nos domínios 2 e 3 (64% da prova) e nos pontos fracos abaixo.";
  el.innerHTML = `Média dos últimos ${hist.length} simulado(s): <b>${avg}/1000</b> (corte ${PASS_SCALED}). ${msg}`;
}
async function loadDomainBanks() {
  const banks = {};
  for (const dom of DOMAINS) {
    const base = await fetchJSON(`${dom.id}.json`);
    const ex = await fetchJSON(`${dom.id}-extra.json`);
    banks[dom.id] = ((base && base.questions) || []).concat((ex && ex.questions) || []);
  }
  return banks;
}
async function openFullExamConfig() {
  showView("fullexamconfig");
  const info = document.getElementById("fullExamAvail");
  info.textContent = "Carregando banco de questões...";
  const banks = await loadDomainBanks();
  state._banks = banks;
  const avail = Object.values(banks).reduce((s, a) => s + a.length, 0);
  info.textContent = `${avail} questões no banco, sorteadas no peso oficial: ` +
    DOMAINS.map((d) => `${Math.round(d.weight * 100)}%`).join(" / ") + ".";
  const box = document.getElementById("fullExamAmount");
  box.innerHTML = "";
  [20, 40, 65].forEach((n) => {
    const b = document.createElement("button");
    b.className = "config-chip" + (n === state.fullAmount ? " active" : "");
    b.textContent = n === 65 ? "65 (igual à prova, 90 min)" : `${n} questões`;
    b.onclick = () => { state.fullAmount = n; openFullExamConfig(); };
    box.appendChild(b);
  });
}
function buildWeightedPool(banks, amount) {
  let pool = [];
  let allocated = 0;
  DOMAINS.forEach((dom, i) => {
    const n = i === DOMAINS.length - 1 ? amount - allocated : Math.round(amount * dom.weight);
    allocated += n;
    const take = shuffle(banks[dom.id] || []).slice(0, n).map((q) => ({ ...q, _mod: dom.id, _domainLabel: dom.label }));
    pool = pool.concat(take);
  });
  if (pool.length < amount) {
    const used = new Set(pool.map((q) => q.id));
    const rest = [];
    DOMAINS.forEach((dom) => (banks[dom.id] || []).forEach((q) => {
      if (!used.has(q.id)) rest.push({ ...q, _mod: dom.id, _domainLabel: dom.label });
    }));
    pool = pool.concat(shuffle(rest).slice(0, amount - pool.length));
  }
  return shuffle(pool);
}
async function startFullExam() {
  const banks = state._banks || (await loadDomainBanks());
  beginSession("fullexam", buildWeightedPool(banks, state.fullAmount));
}

// ---------- Study ----------
async function openStudy(variant = "resumo") {
  state.studyVariant = variant;
  const container = document.getElementById("studyContent");
  container.innerHTML = "<p class='muted'>Carregando material…</p>";
  document.getElementById("studySearch").value = "";
  document.getElementById("studySearch").placeholder = variant === "tools" ? "Buscar ferramenta (ex.: KMS, role, WAF, CloudTrail)" : "Buscar no material (ex.: GuardDuty, Savings Plans, NACL)";
  showView("study");
  const isDeep = variant === "deep" || variant === "tools";
  let study = isDeep ? state.studyDeep : state.study;
  if (!study) {
    study = await fetchJSON(isDeep ? `${state.levelId}-deep.json` : `${state.levelId}-study.json`);
    if (study && study.sections) { if (isDeep) state.studyDeep = study; else state.study = study; }
  }
  if (!study || !study.sections) {
    container.innerHTML = "<p class='muted'>Material de estudo deste módulo ainda não disponível.</p>";
    return;
  }
  renderStudy();
}

const slug = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const fold = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function renderStudy() {
  if (state.studyVariant === "tools") return renderTools();
  const isDeep = state.studyVariant === "deep";
  const study = isDeep ? state.studyDeep : state.study;
  const container = document.getElementById("studyContent");
  const read = new Set(loadProgress(state.levelId).readSections || []);
  const topics = new Set((state.data.questions || []).map((q) => q.topic));

  let html = `<h1>${state.data.name} — ${isDeep ? "Estudo a fundo" : "Resumo"}</h1>`;
  html += `<nav class="study-toc" aria-label="Sumário">` + study.sections.map((sec) =>
    `<a class="toc-chip${read.has(sec.title) ? " done" : ""}" href="#sec-${slug(sec.title)}">${read.has(sec.title) ? "✓ " : ""}${sec.title}</a>`).join("") + `</nav>`;

  for (const sec of study.sections) {
    const isRead = read.has(sec.title);
    html += `<section class="study-section" id="sec-${slug(sec.title)}"><h2>${sec.title}</h2>`;
    for (const b of sec.blocks) {
      if (b.scene) html += `<div class="scene"><b>🎬 Cenário</b><p>${b.scene.story}</p><p class="scene-ask">🤔 ${b.scene.ask}</p>` +
        `<details><summary>Pense um pouco e toque para ver a resposta</summary><p>${b.scene.answer}</p></details></div>`;
      if (b.analogy) html += `<div class="callout analogy"><b>🧠 Analogia</b><p>${b.analogy}</p></div>`;
      if (b.tools) html += `<button class="btn small tools-link" data-sec="${encodeURIComponent(sec.title)}">🧰 Ver as ${b.tools.length} ferramentas desta seção</button>`;
      if (b.h) html += `<h3>${b.h}</h3>`;
      if (b.p) html += `<p>${b.p}</p>`;
      if (b.list) html += "<ul>" + b.list.map((i) => `<li>${i}</li>`).join("") + "</ul>";
      if (b.table) {
        html += `<div class="table-wrap"><table class="study-table"><thead><tr>` + b.table[0].map((c) => `<th>${c}</th>`).join("") +
          `</tr></thead><tbody>` + b.table.slice(1).map((r) => "<tr>" + r.map((c) => `<td>${c}</td>`).join("") + "</tr>").join("") + `</tbody></table></div>`;
      }
      if (b.red || b.blue) {
        const side = (v) => (Array.isArray(v) ? "<ul>" + v.map((i) => "<li>" + i + "</li>").join("") + "</ul>" : "<p>" + v + "</p>");
        html += '<div class="rb">' +
          (b.red ? '<div class="rb-red"><b>🔴 Visão do atacante</b>' + side(b.red) + "</div>" : "") +
          (b.blue ? '<div class="rb-blue"><b>🔵 Visão do defensor</b>' + side(b.blue) + "</div>" : "") + "</div>";
      }
      if (b.aws) html += '<div class="callout aws"><b>☁️ Na AWS</b><ul>' + b.aws.map((i) => "<li>" + i + "</li>").join("") + "</ul></div>";
      if (b.tip) html += '<div class="callout tip"><b>💡 Dica de prova</b><p>' + b.tip + "</p></div>";
      if (b.warn) html += '<div class="callout warn"><b>⚠ Pegadinha</b><p>' + b.warn + "</p></div>";
      if (b.clean) html += '<div class="callout clean"><b>🧹 Limpeza (não pule)</b><p>' + b.clean + "</p></div>";
      if (b.seealso) {
        html += '<div class="crosslink-box"><b>🔗 Veja também</b>' +
          b.seealso.map((x) => `<a class="crosslink" data-goto="${encodeURIComponent(x.to)}" href="#">${x.label}</a>`).join("") + "</div>";
      }
      if (b.svg) html += `<figure class="diagram">${b.svg}</figure>`;
      if (b.code) {
        const esc = b.code.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        html += `<pre class="codeblock"><code>${esc}</code></pre>`;
      }
    }
    html += `<div class="section-actions"><button class="btn small toggle-read${isRead ? " is-read" : ""}" data-section="${encodeURIComponent(sec.title)}">${isRead ? (state.levelId === "lab" ? "✓ Feito" : "✓ Lida") : (state.levelId === "lab" ? "Marcar como feito" : "Marcar como lida")}</button>`;
    if (topics.has(sec.title)) html += `<button class="btn small test-section" data-topic="${encodeURIComponent(sec.title)}">Testar esta seção</button>`;
    html += `</div></section>`;
  }
  container.innerHTML = html;

  container.querySelectorAll(".toggle-read").forEach((b) => {
    b.onclick = () => toggleReadSection(decodeURIComponent(b.dataset.section));
  });
  container.querySelectorAll(".test-section").forEach((b) => {
    b.onclick = () => startQuiz("quiz", decodeURIComponent(b.dataset.topic));
  });
  container.querySelectorAll(".crosslink").forEach((a) => {
    a.onclick = async (e) => {
      e.preventDefault();
      const [targetId, targetSlug] = decodeURIComponent(a.dataset.goto).split("#");
      await selectLevel(targetId);
      await openStudy("deep");
      if (targetSlug) setTimeout(() => {
        const el = document.getElementById(`sec-${targetSlug}`);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    };
  });
  container.querySelectorAll(".tools-link").forEach((b) => {
    b.onclick = () => openToolsAt(decodeURIComponent(b.dataset.sec));
  });
  applyStudySearch();
}

async function openToolsAt(title) {
  state.toolsSection = title;
  await openStudy("tools");
  window.scrollTo({ top: 0 });
}

const escCode = (c) => c.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const TOOL_ICONS = ["🤝", "🔑", "🔐", "🛡️", "🔎", "🏛️", "📜", "🚨"];
function toolCard(t) {
  const known = new Set(toolGroups().flatMap((g) => g.tools.map((x) => x.name)));
  const vs = (t.vs || []).map(([other, diff]) => `<li><b>${known.has(other) ? `<a href="#" class="tool-jump" data-tool="${encodeURIComponent(other)}">${other}</a>` : other}</b>: ${diff}</li>`).join("");
  return `<details class="tool" id="tool-${slug(t.name)}"><summary><span class="tool-name">${t.name}</span><span class="tool-what">${t.what}</span></summary><div class="tool-body">` +
    (t.simple ? `<div class="tool-simple"><b>💬 Em palavras simples</b><p>${t.simple}</p></div>` : "") +
    (t.analogy ? `<div class="tool-analogy"><b>🧠 Pense assim</b><p>${t.analogy}</p></div>` : "") +
    (t.problem ? `<div class="tool-problem"><div class="tp-sem"><b>😩 Sem ela</b><p>${t.problem[0]}</p></div><div class="tp-com"><b>😌 Com ela</b><p>${t.problem[1]}</p></div></div>` : "") +
    `<div class="tool-part"><h4>1 · O que faz</h4><ul>${t.does.map((i) => `<li>${i}</li>`).join("")}</ul></div>` +
    `<div class="tool-part"><h4>2 · Como usar</h4><ol>${t.how.map((i) => `<li>${i}</li>`).join("")}</ol></div>` +
    `<div class="tool-part"><h4>3 · Exemplo</h4><p>${t.ex}</p>` + (t.code ? `<pre class="codeblock"><code>${escCode(t.code)}</code></pre>` : "") + `</div>` +
    (vs ? `<div class="tool-vs"><b>⚖️ Não confunda com</b><ul>${vs}</ul></div>` : "") +
    (t.terms && t.terms.length ? `<details class="tool-terms"><summary>📖 Termos técnicos desta ferramenta (${t.terms.length})</summary><dl>${t.terms.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl></details>` : "") +
    (t.exam ? `<p class="tool-exam">🎯 <b>Na prova:</b> ${t.exam}</p>` : "") +
    (t.nova ? `<p class="tool-nova">🆕 ${t.nova}</p>` : "") + `</div></details>`;
}

function jumpToTool(name) {
  const g = toolGroups().find((x) => x.tools.some((t) => t.name === name));
  if (!g) return;
  document.getElementById("studySearch").value = "";
  state.toolsSection = g.title;
  renderTools();
  const el = document.getElementById(`tool-${slug(name)}`);
  if (el) { el.open = true; setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }
}

function toolGroups() {
  return state.studyDeep.sections.map((sec, i) => ({ title: sec.title, icon: TOOL_ICONS[i] || "🧰", tools: sec.blocks.flatMap((b) => b.tools || []) }))
    .filter((g) => g.tools.length);
}

function renderTools() {
  const container = document.getElementById("studyContent");
  if (!container.dataset.jumpBound) {
    container.dataset.jumpBound = "1";
    container.addEventListener("click", (e) => {
      const a = e.target.closest(".tool-jump");
      if (!a) return;
      e.preventDefault();
      jumpToTool(decodeURIComponent(a.dataset.tool));
    });
  }
  const groups = toolGroups();
  const cur = groups.find((g) => g.title === state.toolsSection);
  if (!cur) {
    // Nível 1: escolher a seção
    const total = groups.reduce((n, g) => n + g.tools.length, 0);
    container.innerHTML = `<h1>🧰 Caixa de ferramentas</h1>` +
      `<p class="muted">${total} ferramentas do ${state.data.name}, separadas por assunto. Escolha um assunto ou busque pelo nome acima.</p>` +
      `<div class="tools-grid">` + groups.map((g) =>
        `<button class="tools-sec-card" data-sec="${encodeURIComponent(g.title)}"><span class="tsc-ico">${g.icon}</span>` +
        `<span class="tsc-title">${g.title}</span><span class="tsc-count">${g.tools.length} ferramenta${g.tools.length > 1 ? "s" : ""}</span>` +
        `<span class="tsc-list">${g.tools.slice(0, 4).map((t) => t.name.replace(/\s*\(.*?\)/, "")).join(" · ")}${g.tools.length > 4 ? " …" : ""}</span></button>`).join("") +
      `</div><div id="toolsResults"></div>`;
    container.querySelectorAll(".tools-sec-card").forEach((b) => (b.onclick = () => { state.toolsSection = decodeURIComponent(b.dataset.sec); renderTools(); window.scrollTo({ top: 0 }); }));
  } else {
    // Nível 2: ferramentas de uma seção, em subgrupos
    const idx = groups.indexOf(cur), prev = groups[idx - 1], next = groups[idx + 1];
    const sub = [];
    for (const t of cur.tools) {
      const name = t.group || "Ferramentas";
      let g = sub.find((x) => x.name === name);
      if (!g) sub.push((g = { name, items: [] }));
      g.items.push(t);
    }
    container.innerHTML = `<button class="btn small" id="toolsHome">← Todos os assuntos</button>` +
      `<h1>${cur.icon} ${cur.title}</h1><p class="muted">${cur.tools.length} ferramentas. Toque no nome para abrir; cada uma tem 3 partes: o que faz, como usar e exemplo.</p>` +
      sub.map((g) => `<section class="study-section tools-section"><h3 class="tools-sub">${g.name}</h3><div class="toolbox">${g.items.map(toolCard).join("")}</div></section>`).join("") +
      `<div class="tools-nav">` +
      (prev ? `<button class="btn small" data-go="${encodeURIComponent(prev.title)}">← ${prev.title}</button>` : "<span></span>") +
      `<button class="btn small" id="toolsRead">📚 Ler a teoria desta seção</button>` +
      (next ? `<button class="btn small" data-go="${encodeURIComponent(next.title)}">${next.title} →</button>` : "<span></span>") + `</div>`;
    document.getElementById("toolsHome").onclick = () => { state.toolsSection = null; renderTools(); window.scrollTo({ top: 0 }); };
    container.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => { state.toolsSection = decodeURIComponent(b.dataset.go); renderTools(); window.scrollTo({ top: 0 }); }));
    document.getElementById("toolsRead").onclick = async () => {
      await openStudy("deep");
      setTimeout(() => { const el = document.getElementById(`sec-${slug(cur.title)}`); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 120);
    };
  }
  applyStudySearch();
}

function applyToolsSearch() {
  const raw = document.getElementById("studySearch").value.trim();
  const q = fold(raw);
  const info = document.getElementById("studySearchInfo");
  const results = document.getElementById("toolsResults");
  if (results) {
    const grid = document.querySelector("#studyContent .tools-grid");
    if (!q) { results.innerHTML = ""; grid.style.display = ""; info.textContent = ""; return; }
    const hits = toolGroups().flatMap((g) => g.tools.filter((t) => fold(`${t.name} ${t.what} ${t.does.join(" ")} ${t.ex}`).includes(q)).map((t) => ({ g, t })));
    grid.style.display = "none";
    info.textContent = `${hits.length} ferramenta(s) com "${raw}"`;
    results.innerHTML = hits.length ? `<div class="toolbox">` + hits.map(({ g, t }) => toolCard(t).replace('<span class="tool-what">', `<span class="tool-where">${g.icon} ${g.title}</span><span class="tool-what">`)).join("") + `</div>`
      : `<p class="muted">Nenhuma ferramenta encontrada. Tente outro termo (ex.: chave, firewall, log).</p>`;
    return;
  }
  let shown = 0;
  document.querySelectorAll("#studyContent .tools-section").forEach((s) => {
    let any = false;
    s.querySelectorAll(".tool").forEach((t) => {
      const hit = !q || fold(t.textContent).includes(q);
      t.style.display = hit ? "" : "none";
      if (hit) { any = true; shown++; }
    });
    s.style.display = any ? "" : "none";
  });
  info.textContent = q ? `${shown} ferramenta(s) com "${raw}" neste assunto` : "";
}

function applyStudySearch() {
  if (state.studyVariant === "tools") return applyToolsSearch();
  const q = fold(document.getElementById("studySearch").value.trim());
  let shown = 0;
  document.querySelectorAll("#studyContent .study-section").forEach((s) => {
    const hit = !q || fold(s.textContent).includes(q);
    s.style.display = hit ? "" : "none";
    if (hit) shown++;
  });
  document.querySelectorAll("#studyContent .toc-chip").forEach((c) => {
    const sec = document.querySelector(c.getAttribute("href"));
    c.style.display = sec && sec.style.display === "none" ? "none" : "";
  });
  document.getElementById("studySearchInfo").textContent = q ? `${shown} seção(ões) com "${document.getElementById("studySearch").value.trim()}"` : "";
}

function toggleReadSection(title) {
  const p = loadProgress(state.levelId);
  const set = new Set(p.readSections || []);
  if (set.has(title)) set.delete(title); else { set.add(title); markStudyDay(); }
  p.readSections = [...set];
  saveProgress(state.levelId, p);
  renderStudy();
}

// ---------- Flashcards (repetição espaçada leve) ----------
const FLASH_MAX_LEVEL = 5;
const FLASH_MASTERED_AT = 3;
const FLASH_WEIGHTS = [16, 8, 4, 2, 1, 1];

function loadFlashLevels() { return loadProgress(state.levelId).flashLevels || {}; }
function saveFlashLevels(levels) {
  const p = loadProgress(state.levelId);
  p.flashLevels = levels;
  p.masteredFlashcards = Object.keys(levels).filter((id) => levels[id] >= FLASH_MASTERED_AT);
  saveProgress(state.levelId, p);
}
function activeFlashcards() {
  const all = state.data.flashcards;
  return state.flashTopic ? all.filter((c) => c.topic === state.flashTopic) : all;
}
function openFlashcards() { renderFlashTopics(); showView("flashtopics"); }
function renderFlashTopics() {
  const box = document.getElementById("flashTopicList");
  const cards = state.data.flashcards;
  const levels = loadFlashLevels();
  const topics = [...new Set(cards.map((c) => c.topic))];
  const makeRow = (label, list, topicValue) => {
    const mastered = list.filter((c) => (levels[c.id] || 0) >= FLASH_MASTERED_AT).length;
    const b = document.createElement("button");
    b.className = "topic-card";
    b.innerHTML = `<span class="t-name">${label}</span><span class="t-count">${mastered}/${list.length} dominados</span>`;
    b.onclick = () => startFlashcards(topicValue);
    return b;
  };
  box.innerHTML = "";
  box.appendChild(makeRow("Todos os tópicos", cards, null));
  topics.forEach((t) => box.appendChild(makeRow(t, cards.filter((c) => c.topic === t), t)));
}
function startFlashcards(topic) {
  state.flashTopic = topic;
  state.flashHistory = [];
  state.flashIndex = pickWeightedFlashcard(null);
  renderFlashcard();
  showView("flashcards");
}
function pickWeightedFlashcard(exclude) {
  const cards = activeFlashcards();
  const levels = loadFlashLevels();
  const pool = [];
  let totalWeight = 0;
  cards.forEach((c, i) => {
    if (i === exclude && cards.length > 1) return;
    const w = FLASH_WEIGHTS[Math.min(levels[c.id] || 0, FLASH_MAX_LEVEL)];
    totalWeight += w;
    pool.push({ i, w });
  });
  let r = Math.random() * totalWeight;
  for (const item of pool) { r -= item.w; if (r <= 0) return item.i; }
  return pool[pool.length - 1].i;
}
function renderFlashcard() {
  const cards = activeFlashcards();
  const c = cards[state.flashIndex];
  const levels = loadFlashLevels();
  const lvl = Math.min(levels[c.id] || 0, FLASH_MAX_LEVEL);
  const status = lvl === 0 ? "novo" : lvl >= FLASH_MASTERED_AT ? `dominado (nível ${lvl})` : `aprendendo (nível ${lvl})`;
  const mastered = cards.filter((x) => (levels[x.id] || 0) >= FLASH_MASTERED_AT).length;
  document.getElementById("flashCounter").textContent = `${c.topic} · ${status} · ${mastered}/${cards.length} dominados`;
  document.getElementById("flashFront").innerHTML = c.front;
  document.getElementById("flashBack").innerHTML = c.back;
  document.getElementById("flashcard").classList.remove("flipped");
}
function markFlashcard(hit) {
  const levels = loadFlashLevels();
  const id = activeFlashcards()[state.flashIndex].id;
  levels[id] = hit ? Math.min((levels[id] || 0) + 1, FLASH_MAX_LEVEL) : 0;
  saveFlashLevels(levels);
  markStudyDay();
  addDaily("f");
  nextFlashcard();
}
function nextFlashcard() {
  state.flashHistory.push(state.flashIndex);
  if (state.flashHistory.length > 50) state.flashHistory.shift();
  state.flashIndex = pickWeightedFlashcard(state.flashIndex);
  renderFlashcard();
}
function prevFlashcard() {
  if (state.flashHistory.length) state.flashIndex = state.flashHistory.pop();
  renderFlashcard();
}

// ---------- Questões: utilidades ----------
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const isMulti = (q) => Array.isArray(q.answer);
function shuffleOptions(q) {
  const idx = shuffle(q.options.map((_, i) => i));
  return {
    ...q,
    _src: q._src || q,
    options: idx.map((i) => q.options[i]),
    answer: isMulti(q) ? q.answer.map((a) => idx.indexOf(a)).sort((a, b) => a - b) : idx.indexOf(q.answer),
  };
}
function isCorrect(q, choice) {
  if (choice == null) return false;
  if (isMulti(q)) {
    if (!Array.isArray(choice) || choice.length !== q.answer.length) return false;
    const s = [...choice].sort((a, b) => a - b);
    return s.every((v, i) => v === q.answer[i]);
  }
  return choice === q.answer;
}
const answerText = (q, choice) => choice == null || (Array.isArray(choice) && !choice.length) ? "(em branco)"
  : Array.isArray(choice) ? choice.map((i) => q.options[i]).join(" + ") : q.options[choice];
const isExamMode = () => state.mode === "exam" || state.mode === "fullexam";

// ---------- Simulado do módulo: configuração ----------
const EXAM_AMOUNTS = [10, 20, 40, 65];
function countByDifficulty(diff) {
  const all = state.data.questions;
  return diff === "todas" ? all.length : all.filter((q) => q.difficulty === diff).length;
}
function openExamConfig() { renderExamConfig(); showView("examconfig"); }
function renderExamConfig() {
  const diff = state.examCfg.difficulty;
  const avail = countByDifficulty(diff);
  document.querySelectorAll("#cfgDifficulty .config-chip").forEach((b) => b.classList.toggle("active", b.dataset.diff === diff));
  const amountBox = document.getElementById("cfgAmount");
  amountBox.innerHTML = "";
  const amounts = EXAM_AMOUNTS.filter((n) => n < avail);
  amounts.push(avail);
  if (!amounts.includes(state.examCfg.amount)) state.examCfg.amount = amounts.includes(20) ? 20 : amounts[amounts.length - 1];
  amounts.forEach((n) => {
    const b = document.createElement("button");
    b.className = "config-chip" + (n === state.examCfg.amount ? " active" : "");
    b.textContent = n === avail ? `Todas (${n})` : n;
    b.onclick = () => { state.examCfg.amount = n; renderExamConfig(); };
    amountBox.appendChild(b);
  });
  document.getElementById("cfgAvail").textContent = avail > 0
    ? `${avail} questões nesta dificuldade · tempo: ${Math.round((state.examCfg.amount * EXAM_SECONDS_PER_Q) / 60)} min (ritmo da prova real).`
    : "Nenhuma questão nesta dificuldade.";
  document.getElementById("startExamBtn").disabled = avail === 0;
}

// ---------- Sessão de questões (quiz, simulado, simulado geral, revisão) ----------
function startQuiz(mode, topic = null) {
  state.quizTopic = topic;
  let pool;
  if (mode === "exam") {
    const diff = state.examCfg.difficulty;
    pool = diff === "todas" ? state.data.questions : state.data.questions.filter((q) => q.difficulty === diff);
    pool = shuffle(pool).slice(0, state.examCfg.amount);
  } else {
    pool = shuffle(topic ? state.data.questions.filter((q) => q.topic === topic) : state.data.questions);
  }
  beginSession(mode, pool.map((q) => ({ ...q, _mod: state.levelId })));
}

function beginSession(mode, pool) {
  state.mode = mode;
  if (mode !== "quiz") state.quizTopic = null;
  state.questions = pool.map(shuffleOptions);
  state.qIndex = 0;
  state.answers = [];
  state.flags = new Set();
  state.selection = [];
  showView("quiz");
  document.getElementById("examNav").style.display = isExamMode() ? "block" : "none";
  const timerEl = document.getElementById("quizTimer");
  stopTimer();
  timerEl.classList.remove("danger");
  if (isExamMode()) {
    state.timeLeft = Math.max(EXAM_MIN_SECONDS, state.questions.length * EXAM_SECONDS_PER_Q);
    tickTimer();
    state.timerId = setInterval(tickTimer, 1000);
  } else {
    timerEl.textContent = mode === "review" ? "🔁 revisão espaçada" : "sem limite";
  }
  renderQuestion();
}

function tickTimer() {
  const el = document.getElementById("quizTimer");
  const m = Math.floor(state.timeLeft / 60);
  const s = state.timeLeft % 60;
  el.textContent = `⏱ ${m}:${String(s).padStart(2, "0")}`;
  el.classList.toggle("danger", state.timeLeft <= 60);
  if (state.timeLeft <= 0) { stopTimer(); finishQuiz(); return; }
  state.timeLeft--;
}
function stopTimer() { if (state.timerId) { clearInterval(state.timerId); state.timerId = null; } }

function renderQuestion() {
  const q = state.questions[state.qIndex];
  const a = state.answers[state.qIndex];
  const answered = state.answers.filter((x) => x && x.choice != null && (!Array.isArray(x.choice) || x.choice.length)).length;
  document.getElementById("quizCounter").textContent =
    (state.quizTopic ? `${state.quizTopic} · ` : "") +
    (q._domainLabel && state.mode !== "exam" ? `${q._domainLabel} · ` : "") +
    `Questão ${state.qIndex + 1} de ${state.questions.length}`;
  document.getElementById("quizProgress").style.width =
    `${Math.round(((isExamMode() ? answered : state.qIndex) / state.questions.length) * 100)}%`;

  const multiTag = isMulti(q) ? ` <span class="multi-tag">Escolha ${q.answer.length}</span>` : "";
  document.getElementById("quizQuestion").innerHTML = q.question + multiTag;
  const fb = document.getElementById("quizFeedback");
  fb.innerHTML = ""; fb.className = "feedback";
  document.getElementById("quizNext").style.display = "none";
  document.getElementById("quizConfirm").style.display = "none";

  const box = document.getElementById("quizOptions");
  box.innerHTML = "";
  const chosen = a ? (Array.isArray(a.choice) ? a.choice : [a.choice]) : [];
  if (!isExamMode() && !(a && a.locked)) state.selection = [];
  q.options.forEach((opt, i) => {
    const b = document.createElement("button");
    b.className = "option" + (isMulti(q) ? " multi" : "");
    b.innerHTML = `<span class="opt-key">${i + 1}</span>${opt}`;
    if (isExamMode() && chosen.includes(i)) b.classList.add("selected");
    b.onclick = () => choose(i);
    box.appendChild(b);
  });
  if (!isExamMode() && a && a.locked) showFeedback(q, a.choice);
  if (isExamMode()) renderExamNav();
  updateReportBtn();
}

// Clique numa alternativa.
function choose(i) {
  const q = state.questions[state.qIndex];
  const a = state.answers[state.qIndex];
  if (isExamMode()) {
    // Simulado: grava sem feedback; pode trocar até finalizar.
    let choice;
    if (isMulti(q)) {
      const cur = new Set(a && Array.isArray(a.choice) ? a.choice : []);
      if (cur.has(i)) cur.delete(i);
      else { if (cur.size >= q.answer.length) return flashMsg(`Esta questão pede exatamente ${q.answer.length}. Desmarque uma antes.`); cur.add(i); }
      choice = [...cur];
    } else choice = i;
    state.answers[state.qIndex] = { choice };
    renderQuestion();
    if (!isMulti(q) && state.qIndex < state.questions.length - 1) setTimeout(() => { if (state.answers[state.qIndex] && state.answers[state.qIndex].choice === i) gotoQuestion(state.qIndex + 1); }, 300);
    return;
  }
  if (a && a.locked) return;
  if (isMulti(q)) {
    const sel = new Set(state.selection);
    if (sel.has(i)) sel.delete(i); else if (sel.size < q.answer.length) sel.add(i);
    state.selection = [...sel];
    document.querySelectorAll("#quizOptions .option").forEach((b, k) => b.classList.toggle("selected", sel.has(k)));
    const c = document.getElementById("quizConfirm");
    c.style.display = "inline-block";
    c.disabled = sel.size !== q.answer.length;
    return;
  }
  commitAnswer(i);
}

function flashMsg(text) {
  const fb = document.getElementById("quizFeedback");
  fb.className = "feedback no"; fb.textContent = text;
}

// Quiz/revisão: trava a resposta, mostra feedback e registra estatística.
function commitAnswer(choice) {
  const q = state.questions[state.qIndex];
  const ok = isCorrect(q, choice);
  state.answers[state.qIndex] = { choice, locked: true };
  recordTopic(q._mod, q.topic, ok);
  markStudyDay();
  addDaily("q");
  if (state.mode === "review") {
    const r = srsAnswer(q, ok);
    if (r === "graduated") q._graduated = true;
  } else if (!ok) addError(q);
  showFeedback(q, choice);
}

function showFeedback(q, choice) {
  const ok = isCorrect(q, choice);
  const chosen = Array.isArray(choice) ? choice : [choice];
  document.querySelectorAll("#quizOptions .option").forEach((b, i) => {
    b.disabled = true;
    const right = isMulti(q) ? q.answer.includes(i) : i === q.answer;
    if (right) b.classList.add("correct");
    if (chosen.includes(i) && !right) b.classList.add("wrong");
  });
  const fb = document.getElementById("quizFeedback");
  fb.className = "feedback " + (ok ? "ok" : "no");
  let extra = "";
  if (state.mode === "review") extra = q._graduated ? "<div class='srs-note'>🎓 Dominada: saiu do caderno de erros.</div>"
    : ok ? "<div class='srs-note'>Subiu de caixa: volta mais tarde.</div>" : "<div class='srs-note'>Volta amanhã para nova revisão.</div>";
  else if (!ok) extra = "<div class='srs-note'>📒 Adicionada ao caderno de erros.</div>";
  fb.innerHTML = (ok ? "✓ Correto! " : "✗ ") + q.explanation + whyNotHtml(q) + extra;
  document.getElementById("quizConfirm").style.display = "none";
  const next = document.getElementById("quizNext");
  next.style.display = "inline-block";
  next.textContent = state.qIndex + 1 >= state.questions.length ? "Ver resultado" : "Próxima";
}

function nextQuestion() {
  if (state.qIndex + 1 >= state.questions.length) { finishQuiz(); return; }
  state.qIndex++;
  renderQuestion();
}
function gotoQuestion(i) {
  if (i < 0 || i >= state.questions.length) return;
  state.qIndex = i;
  renderQuestion();
}

// Grade de navegação do simulado (como na prova: marcar para revisão).
function renderExamNav() {
  const grid = document.getElementById("examGrid");
  grid.innerHTML = state.questions.map((q, i) => {
    const a = state.answers[i];
    const done = a && a.choice != null && (!Array.isArray(a.choice) || a.choice.length === (isMulti(q) ? q.answer.length : 1));
    const cls = ["g-cell", done ? "done" : "", state.flags.has(i) ? "flag" : "", i === state.qIndex ? "cur" : ""].join(" ");
    return `<button class="${cls}" data-g="${i}">${i + 1}</button>`;
  }).join("");
  grid.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => gotoQuestion(Number(b.dataset.g))));
  const fl = document.getElementById("examFlag");
  fl.textContent = state.flags.has(state.qIndex) ? "🚩 Desmarcar" : "🚩 Marcar p/ revisão";
  fl.classList.toggle("on", state.flags.has(state.qIndex));
  document.getElementById("examPrev").disabled = state.qIndex === 0;
  document.getElementById("examNext").disabled = state.qIndex === state.questions.length - 1;
}
function toggleFlag() {
  if (state.flags.has(state.qIndex)) state.flags.delete(state.qIndex); else state.flags.add(state.qIndex);
  renderExamNav();
}
function confirmFinish() {
  const pending = state.questions.filter((q, i) => {
    const a = state.answers[i];
    return !a || a.choice == null || (Array.isArray(a.choice) && a.choice.length !== q.answer.length);
  }).length;
  const msg = (pending ? `${pending} questão(ões) sem resposta completa (contam como erro). ` : "") +
    (state.flags.size ? `${state.flags.size} marcada(s) para revisão. ` : "") + "Finalizar a prova?";
  if (confirm(msg)) finishQuiz();
}

function finishQuiz() {
  stopTimer();
  const total = state.questions.length;
  const results = state.questions.map((q, i) => {
    const a = state.answers[i];
    return { q, choice: a ? a.choice : null, ok: a ? isCorrect(q, a.choice) : false, answered: !!(a && (a.locked || isExamMode())) };
  });
  // No quiz/revisão, só conta o que foi respondido (pode sair no meio).
  const counted = isExamMode() ? results : results.filter((r) => r.answered);
  const n = counted.length || 1;
  const correct = counted.filter((r) => r.ok).length;
  const pct = Math.round((correct / n) * 100);
  const scaled = state.mode === "fullexam" ? scaledScore(pct) : null;

  // Simulados: estatística e caderno de erros são gravados no fim.
  if (isExamMode()) results.forEach((r) => { recordTopic(r.q._mod, r.q.topic, r.ok); if (!r.ok) addError(r.q); });
  if (isExamMode()) { markStudyDay(); addDaily("q", results.filter((r) => r.choice != null && (!Array.isArray(r.choice) || r.choice.length)).length); }

  if (state.mode === "fullexam") {
    const p = loadProgress("fullexam");
    if (p.best == null || scaled > p.best) p.best = scaled;
    saveProgress("fullexam", p);
    recordAttempt("fullexam", "fullexam", pct, total, scaled);
    recordAttempt("plano", "fullexam", pct, total, scaled);
  } else if (state.mode === "review") {
    if (counted.length) recordAttempt("plano", "review", pct, counted.length);
  } else if (counted.length) {
    const p = loadProgress(state.levelId);
    const key = state.mode === "exam" ? "bestExam" : "bestQuiz";
    if (p[key] == null || pct > p[key]) p[key] = pct;
    saveProgress(state.levelId, p);
    recordAttempt(state.levelId, state.mode, pct, counted.length);
  }

  const titles = { exam: "Resultado do Simulado", fullexam: "Resultado do Simulado Geral", review: "Resultado da Revisão", quiz: "Resultado do Quiz" };
  document.getElementById("resultTitle").textContent = titles[state.mode];
  const scoreEl = document.getElementById("resultScore");
  const pass = scaled != null ? scaled >= PASS_SCALED : pct >= 70;
  scoreEl.innerHTML = scaled != null ? `${scaled}<small>/1000</small>` : `${pct}%`;
  scoreEl.style.color = pass ? "#6ee787" : "#ff8f8f";
  document.getElementById("resultMsg").textContent = !counted.length && !isExamMode()
    ? "Nenhuma questão respondida."
    : `${correct} de ${counted.length} corretas (${pct}%). ` +
      (scaled != null ? (pass ? `Acima do corte de ${PASS_SCALED}. 🎉` : `Abaixo do corte de ${PASS_SCALED}. Revise os erros e os pontos fracos.`) + " (Nota estimada: a AWS usa escala própria.)"
        : pass ? "Acima de 70%! 🎉" : "Abaixo de 70%, revise os erros e tente de novo.");

  // Desempenho por domínio (simulado geral) ou por tópico (demais).
  const groupKey = state.mode === "fullexam" || state.mode === "review" ? (r) => r.q._domainLabel || levelLabel(r.q._mod) : (r) => r.q.topic;
  const groups = {};
  counted.forEach((r) => { const k = groupKey(r); groups[k] = groups[k] || { ok: 0, n: 0 }; groups[k].n++; if (r.ok) groups[k].ok++; });
  const bd = document.getElementById("resultBreakdown");
  const entries = Object.entries(groups).sort((a, b) => a[1].ok / a[1].n - b[1].ok / b[1].n);
  bd.innerHTML = entries.length > 1 ? `<h3>Desempenho por ${state.mode === "fullexam" || state.mode === "review" ? "domínio" : "tópico"}</h3>` + entries.map(([k, g]) => {
    const p = Math.round((g.ok / g.n) * 100);
    return `<div class="overall-row"><span>${k}</span><span class="overall-mini-bar"><span style="width:${p}%;background:${p >= 70 ? "var(--green)" : "#d9534f"}"></span></span><span class="overall-pct">${g.ok}/${g.n}</span></div>`;
  }).join("") : "";

  const wrong = counted.filter((r) => !r.ok);
  state.wrongQuestions = wrong.map((r) => ({ ...(r.q._src || r.q), _mod: r.q._mod, _domainLabel: r.q._domainLabel }));
  const review = document.getElementById("resultReview");
  review.innerHTML = wrong.map((r) =>
    `<div class="review-item">` +
    (r.q._domainLabel ? `<div class="muted" style="margin-bottom:4px">${r.q._domainLabel} · ${r.q.topic}</div>` : `<div class="muted" style="margin-bottom:4px">${r.q.topic}</div>`) +
    `<div class="q">${r.q.question}${isMulti(r.q) ? ` <span class="multi-tag">Escolha ${r.q.answer.length}</span>` : ""}</div>` +
    `<div class="yours">Sua resposta: ${answerText(r.q, r.choice)}</div>` +
    `<div class="a">Correta: ${answerText(r.q, r.q.answer)}</div>` +
    `<div class="muted" style="margin-top:6px">${r.q.explanation}</div>` +
    whyNotHtml(r.q, (Array.isArray(r.choice) ? r.choice : r.choice == null ? [] : [r.choice]).map((i) => r.q.options[i]).filter((o) => r.q.wrong && r.q.wrong[o])) +
    `</div>`).join("") ||
    (counted.length ? "<div class='review-item a'>Perfeito, nenhum erro! 💯</div>" : "");
  document.getElementById("resultSrs").textContent = wrong.length && state.mode !== "review"
    ? `📒 ${wrong.length} questão(ões) foram para o caderno de erros e voltam amanhã na revisão espaçada.` : "";
  document.getElementById("retryWrongBtn").style.display = wrong.length ? "inline-block" : "none";

  renderHome();
  showView("result");
}

function retryWrong() {
  if (!state.wrongQuestions.length) return;
  beginSession("quiz", shuffle(state.wrongQuestions));
  document.getElementById("quizTimer").textContent = "refazendo erros";
}

function leaveSession() {
  const quizActive = document.getElementById("view-quiz").classList.contains("active");
  if (quizActive && isExamMode() && !confirm("Sair do simulado? Esta tentativa será perdida.")) return false;
  stopTimer();
  return true;
}

// ---------- Backup do progresso ----------
// Exporta todas as chaves "awsccp:*" do localStorage num arquivo JSON e importa de volta.
function exportProgress() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(PREFIX + ":")) data[k] = localStorage.getItem(k);
  }
  const blob = new Blob([JSON.stringify({ app: "awsccp", version: 1, exportedAt: new Date().toISOString(), data }, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `awsccp-progresso-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  document.getElementById("backupInfo").textContent = `Backup gerado com ${Object.keys(data).length} itens.`;
}
function importProgress(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const obj = JSON.parse(reader.result);
      if (!obj || obj.app !== "awsccp" || typeof obj.data !== "object") throw new Error("formato");
      const keys = Object.keys(obj.data).filter((k) => k.startsWith(PREFIX + ":") && typeof obj.data[k] === "string");
      if (!confirm(`Restaurar ${keys.length} itens do backup de ${obj.exportedAt ? new Date(obj.exportedAt).toLocaleString("pt-BR") : "data desconhecida"}? O progresso atual será substituído.`)) return;
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PREFIX + ":")) localStorage.removeItem(k);
      }
      keys.forEach((k) => localStorage.setItem(k, obj.data[k]));
      document.getElementById("backupInfo").textContent = "Progresso restaurado.";
      renderStreak();
      selectLevel(state.levelId);
    } catch {
      document.getElementById("backupInfo").textContent = "Arquivo inválido: use um backup gerado por este app.";
    }
  };
  reader.readAsText(file);
}

// ---------- Events ----------
function bindEvents() {
  document.querySelectorAll(".mode-card").forEach((c) => {
    c.onclick = () => {
      const mode = c.dataset.mode;
      if (mode === "study") openStudy("resumo");
      else if (mode === "study-deep") openStudy("deep");
      else if (mode === "tools") { state.toolsSection = null; openStudy("tools"); }
      else if (mode === "flashcards") openFlashcards();
      else if (mode === "quiz") startQuiz("quiz");
      else if (mode === "exam") openExamConfig();
      else if (mode === "terminal") openTerminal();
      else if (mode === "pbq") openPbq();
    };
  });
  document.querySelectorAll("[data-back]").forEach((b) => {
    b.onclick = () => {
      if (!leaveSession()) return;
      renderHome();
      showView("home");
    };
  });
  // Sair do quiz no meio: mostra o resultado do que foi respondido.
  document.getElementById("quizExit").onclick = () => {
    if (isExamMode()) { if (!leaveSession()) return; renderHome(); showView("home"); return; }
    if (state.answers.some((a) => a && a.locked)) finishQuiz(); else { renderHome(); showView("home"); }
  };
  document.querySelectorAll("[data-back-flash]").forEach((b) => {
    b.onclick = () => { renderFlashTopics(); showView("flashtopics"); };
  });

  document.getElementById("flashcard").onclick = () => document.getElementById("flashcard").classList.toggle("flipped");
  document.getElementById("flashHit").onclick = () => markFlashcard(true);
  document.getElementById("flashMiss").onclick = () => markFlashcard(false);
  document.getElementById("flashNext").onclick = nextFlashcard;
  document.getElementById("flashPrev").onclick = prevFlashcard;

  document.getElementById("quizNext").onclick = nextQuestion;
  document.getElementById("quizConfirm").onclick = () => {
    const q = state.questions[state.qIndex];
    if (state.selection.length === q.answer.length) commitAnswer([...state.selection]);
  };
  document.getElementById("retryWrongBtn").onclick = retryWrong;
  document.getElementById("examPrev").onclick = () => gotoQuestion(state.qIndex - 1);
  document.getElementById("examNext").onclick = () => gotoQuestion(state.qIndex + 1);
  document.getElementById("examFlag").onclick = toggleFlag;
  document.getElementById("examFinish").onclick = confirmFinish;

  document.querySelectorAll("#cfgDifficulty .config-chip").forEach((b) => {
    b.onclick = () => { state.examCfg.difficulty = b.dataset.diff; renderExamConfig(); };
  });
  document.getElementById("startExamBtn").onclick = () => startQuiz("exam");
  document.getElementById("fullExamBtn").onclick = openFullExamConfig;
  document.getElementById("startFullExamBtn").onclick = startFullExam;
  document.getElementById("srsDueBtn").onclick = () => startReview(true);
  document.getElementById("srsAllBtn").onclick = () => startReview(false);
  document.getElementById("studySearch").oninput = applyStudySearch;
  document.getElementById("exportBtn").onclick = exportProgress;
  document.getElementById("quizReport").onclick = () => { const q = state.questions[state.qIndex]; if (q) reportQuestion(q); };
  document.getElementById("reportExportBtn").onclick = exportReports;
  document.getElementById("reportClearBtn").onclick = () => { if (confirm("Limpar a lista de questões reportadas?")) { writeJSON(repKey, {}); renderReportCard(); } };
  document.querySelectorAll("#goalOptions .config-chip").forEach((b) => { b.onclick = () => { writeJSON(goalKey, Number(b.dataset.goal)); renderGoal(); }; });
  document.getElementById("importBtn").onclick = () => document.getElementById("importFile").click();
  document.getElementById("importFile").onchange = (e) => { if (e.target.files[0]) importProgress(e.target.files[0]); e.target.value = ""; };

  document.getElementById("clearHistory").onclick = () => {
    const p = loadProgress(state.levelId);
    delete p.history;
    saveProgress(state.levelId, p);
    renderHome();
  };
  document.getElementById("resetProgress").onclick = () => {
    if (confirm("Zerar todo o progresso deste módulo? (O caderno de erros e a sequência de dias continuam.)")) {
      localStorage.removeItem(storeKey(state.levelId));
      if (state.levelId === "plano") localStorage.removeItem(storeKey("fullexam"));
      renderHome();
    }
  };
  document.addEventListener("keydown", handleKeydown);
}

function handleKeydown(e) {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) return;
  const quizActive = document.getElementById("view-quiz").classList.contains("active");
  const flashActive = document.getElementById("view-flashcards").classList.contains("active");
  if (quizActive) {
    if (/^[1-6]$/.test(e.key)) {
      const opts = [...document.querySelectorAll("#quizOptions .option")];
      const i = Number(e.key) - 1;
      if (opts[i] && !opts[i].disabled) { e.preventDefault(); opts[i].click(); }
      return;
    }
    if (e.key === "Enter" || e.key.toLowerCase() === "n") {
      const confirmBtn = document.getElementById("quizConfirm");
      const next = document.getElementById("quizNext");
      if (confirmBtn.style.display !== "none" && !confirmBtn.disabled) { e.preventDefault(); confirmBtn.click(); }
      else if (next.style.display !== "none") { e.preventDefault(); next.click(); }
      else if (isExamMode()) { e.preventDefault(); gotoQuestion(state.qIndex + 1); }
      return;
    }
    if (isExamMode()) {
      if (e.key === "ArrowRight") { e.preventDefault(); gotoQuestion(state.qIndex + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); gotoQuestion(state.qIndex - 1); }
      else if (e.key.toLowerCase() === "f") { e.preventDefault(); toggleFlag(); }
    }
  }
  if (flashActive) {
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); document.getElementById("flashcard").classList.toggle("flipped"); }
    else if (e.key === "ArrowRight") { e.preventDefault(); nextFlashcard(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); prevFlashcard(); }
    else if (e.key.toLowerCase() === "a") { e.preventDefault(); markFlashcard(true); }
    else if (e.key.toLowerCase() === "e") { e.preventDefault(); markFlashcard(false); }
  }
}

// ---------- Init ----------
// Modo offline / instalável (PWA). Funciona em http://localhost e em HTTPS (GitHub Pages).
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
bindEvents();
renderLevelNav();
renderStreak();
renderGoal();
selectLevel("plano");
