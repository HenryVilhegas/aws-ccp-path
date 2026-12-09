// ===== 🤖 Tirar dúvidas =====
// Dois modos que funcionam juntos:
//  1) Busca no material (sempre, offline, grátis): procura nas seções "a fundo", flashcards e
//     explicações das questões de todos os módulos e mostra os trechos mais relevantes.
//  2) IA (opcional): com uma chave da API da Anthropic salva SÓ neste navegador, o Claude responde
//     usando os trechos encontrados como base (RAG) e cita as seções.
// A chave nunca vai para o código, para o GitHub nem para outro servidor além de api.anthropic.com.

const CHAT_KEY = `${PREFIX}:chat:key`;
const CHAT_MODEL = `${PREFIX}:chat:model`;
const CHAT_LOG = `${PREFIX}:chat:log`;
const CHAT_AI = `${PREFIX}:chat:ai`;
const API = "https://api.anthropic.com/v1";
const chat = { index: null, docs: [], log: [], busy: false, models: [] };

const escC = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const stripHtml = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();

// ---------- Índice de busca (BM25) ----------
const STOP = new Set(("a o e de da do das dos em no na nos nas um uma uns umas para por com sem que qual quais como " +
  "quando onde porque pra pro é são ser se ao aos à às ou mais menos muito isso esse essa este esta the of to and " +
  "in on for is are a an what how why when which do does diferenca diferença entre sobre me explique explica").split(" "));
const SYN = { sg: "security group", nacl: "network acl", acl: "network acl", ri: "reserved instances", sp: "savings plans",
  mfa: "mfa multi-factor", ddos: "ddos shield", waf: "waf firewall", iam: "iam identity access", kms: "kms chave criptografia",
  vpc: "vpc rede", cdn: "cloudfront cdn", dns: "route 53 dns", s3: "s3 bucket objeto", ec2: "ec2 instancia", rds: "rds banco relacional",
  backup: "backup recuperacao", custo: "custo preco billing", preco: "preco custo pricing", suporte: "suporte support plan" };
const tokensOf = (t) => fold(t).replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !STOP.has(w))
  .map((w) => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w));
const expandQuery = (q) => { const t = tokensOf(q); return t.concat(...t.map((w) => (SYN[w] ? tokensOf(SYN[w]) : []))); };

const blocksText = (blocks) => blocks.map((b) => [b.h, b.p, (b.list || []).join(" "), (b.table || []).map((r) => r.join(" ")).join(" "),
  b.tip, b.warn, b.analogy, (b.aws || []).join(" "), b.scene && `${b.scene.story} ${b.scene.ask} ${b.scene.answer}`,
  [].concat(b.red || []).join(" "), [].concat(b.blue || []).join(" "),
  (b.tools || []).map((t) => [t.name, t.what, t.does.join(" "), t.how.join(" "), t.ex, t.exam].join(" ")).join(" ")].filter(Boolean).join(" ")).join(" ");

async function chatBuildIndex() {
  if (chat.index) return;
  const docs = [];
  for (const lvl of LEVELS) {
    const [deep, mod] = await Promise.all([fetchJSON(`${lvl.id}-deep.json`), fetchJSON(`${lvl.id}.json`)]);
    (deep?.sections || []).forEach((s) => docs.push({ kind: "sec", mod: lvl.id, title: s.title, text: stripHtml(blocksText(s.blocks)), label: lvl.label }));
    (mod?.flashcards || []).forEach((f) => docs.push({ kind: "fc", mod: lvl.id, title: stripHtml(f.front), text: stripHtml(f.back), topic: f.topic, label: lvl.label }));
    (mod?.questions || []).forEach((q) => {
      const ans = [].concat(q.answer).map((i) => q.options[i]).join(" / ");
      docs.push({ kind: "q", mod: lvl.id, title: stripHtml(q.question), text: `Resposta: ${stripHtml(ans)}. ${stripHtml(q.explanation)}`, topic: q.topic, label: lvl.label });
    });
  }
  const df = new Map();
  docs.forEach((d) => {
    d.tf = new Map();
    const toks = tokensOf(d.title).flatMap((t) => [t, t, t]).concat(tokensOf(d.text));   // título vale 3x
    d.len = toks.length;
    toks.forEach((t) => d.tf.set(t, (d.tf.get(t) || 0) + 1));
    new Set(toks).forEach((t) => df.set(t, (df.get(t) || 0) + 1));
  });
  chat.docs = docs;
  chat.index = { df, N: docs.length, avg: docs.reduce((a, d) => a + d.len, 0) / docs.length };
}

function chatSearch(query, k = 8) {
  const { df, N, avg } = chat.index, q = [...new Set(expandQuery(query))];
  if (!q.length) return [];
  const W = { sec: 1.25, fc: 1, q: 0.8 };
  return chat.docs.map((d) => {
    let s = 0;
    q.forEach((t) => {
      const f = d.tf.get(t); if (!f) return;
      const idf = Math.log(1 + (N - df.get(t) + 0.5) / (df.get(t) + 0.5));
      s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg));
    });
    return { d, s: s * W[d.kind] };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.d);
}

/** Trecho com as frases que mais batem com a pergunta, com os termos destacados. */
function chatSnippet(text, query, max = 320) {
  const q = new Set(expandQuery(query));
  const sents = text.split(/(?<=[.!?])\s+/);
  const scored = sents.map((s, i) => ({ s, i, n: tokensOf(s).filter((t) => q.has(t)).length })).sort((a, b) => b.n - a.n || a.i - b.i);
  let out = "";
  for (const x of scored) { if ((out + x.s).length > max) break; out += (out ? " … " : "") + x.s; }
  out = escC(out || text.slice(0, max));
  [...q].filter((t) => t.length > 2).forEach((t) => { out = out.replace(new RegExp(`\\b(${t}\\w*)`, "gi"), "<mark>$1</mark>"); });
  return out;
}

// ---------- Interface ----------
function openChat() {
  showView("chat");
  document.querySelectorAll("#levelNav button").forEach((b) => b.classList.toggle("active", b.id === "navChat"));
  try { chat.log = JSON.parse(localStorage.getItem(CHAT_LOG)) || []; } catch { chat.log = []; }
  renderChat();
  chatBuildIndex().then(() => document.getElementById("chatStatus").textContent = `Material indexado: ${chat.docs.length} trechos.`);
  document.getElementById("chatInput").focus();
}

const aiOn = () => !!localStorage.getItem(CHAT_KEY) && localStorage.getItem(CHAT_AI) !== "off";

function renderChat() {
  const key = localStorage.getItem(CHAT_KEY);
  document.getElementById("chatMode").innerHTML = key
    ? `<label class="chat-toggle"><input type="checkbox" id="chatAiToggle" ${aiOn() ? "checked" : ""}> Responder com IA (Claude)</label>
       <span class="muted">modelo: ${escC(localStorage.getItem(CHAT_MODEL) || "automático")}</span>`
    : `<span class="muted">Modo: busca no material (grátis, offline). Para respostas com IA, configure uma chave em ⚙️.</span>`;
  const t = document.getElementById("chatAiToggle");
  if (t) t.onchange = () => { localStorage.setItem(CHAT_AI, t.checked ? "on" : "off"); renderChat(); };
  const box = document.getElementById("chatLog");
  box.innerHTML = chat.log.length ? chat.log.map(msgHtml).join("") : `<div class="chat-empty">
      <p><b>Pergunte qualquer coisa sobre a prova.</b> Eu procuro no material do app${key ? " e o Claude explica" : ""}.</p>
      <div class="chat-sugg">${["Qual a diferença entre Security Group e NACL?", "Quando usar Savings Plans, Reserved ou Spot?",
        "O que é o modelo de responsabilidade compartilhada?", "Explique VPC do zero", "GuardDuty x Inspector x Macie", "Qual plano de suporte tem TAM?"]
        .map((s) => `<button class="config-chip" data-sugg="${escC(s)}">${escC(s)}</button>`).join("")}</div></div>`;
  box.querySelectorAll("[data-sugg]").forEach((b) => (b.onclick = () => chatAsk(b.dataset.sugg)));
  bindSources(box);
  box.scrollTop = box.scrollHeight;
}

function msgHtml(m) {
  if (m.role === "user") return `<div class="msg me"><div class="bubble">${escC(m.text)}</div></div>`;
  return `<div class="msg bot"><div class="bubble">${m.html || mdLite(m.text)}${m.sources?.length ? sourcesHtml(m.sources) : ""}
    ${m.usage ? `<p class="chat-usage">${m.usage}</p>` : ""}</div></div>`;
}
const sourcesHtml = (src) => `<div class="chat-src"><b>Fontes no app:</b> ${src.map((s) =>
  `<a href="#" class="crosslink" data-src="${escC(s.mod)}#${escC(slug(s.title))}">${escC(s.title)}</a>`).join("")}</div>`;
function bindSources(root) {
  root.querySelectorAll("[data-src]").forEach((a) => (a.onclick = async (e) => {
    e.preventDefault();
    const [mod, sl] = a.dataset.src.split("#");
    await selectLevel(mod); await openStudy("deep");
    setTimeout(() => document.getElementById(`sec-${sl}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
  }));
}

/** Markdown mínimo e seguro: escapa tudo antes de aplicar negrito, código, títulos e listas. */
function mdLite(t) {
  const lines = escC(t).split("\n");
  let html = "", list = null;
  const inline = (s) => s.replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|\s)\*([^*]+)\*(?=\s|$|[.,])/g, "$1<i>$2</i>");
  const close = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const l = raw.trim();
    let m;
    if (!l) { close(); continue; }
    if ((m = l.match(/^#{1,4}\s+(.*)/))) { close(); html += `<h4>${inline(m[1])}</h4>`; continue; }
    if ((m = l.match(/^[-*•]\s+(.*)/))) { if (list !== "ul") { close(); html += "<ul>"; list = "ul"; } html += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = l.match(/^\d+[.)]\s+(.*)/))) { if (list !== "ol") { close(); html += "<ol>"; list = "ol"; } html += `<li>${inline(m[1])}</li>`; continue; }
    close(); html += `<p>${inline(l)}</p>`;
  }
  close();
  return html;
}

function saveLog() { try { localStorage.setItem(CHAT_LOG, JSON.stringify(chat.log.slice(-30))); } catch { /* cheio */ } }

async function chatAsk(text) {
  text = text.trim();
  if (!text || chat.busy) return;
  await chatBuildIndex();
  chat.log.push({ role: "user", text });
  const hits = chatSearch(text, 8);
  if (aiOn()) await askAI(text, hits);
  else chat.log.push({ role: "bot", html: localAnswer(text, hits) });
  saveLog(); renderChat();
}

function localAnswer(q, hits) {
  if (!hits.length) return `<p>Não achei nada no material sobre isso. Tente com outras palavras (por exemplo, o nome do serviço em inglês).</p>`;
  const secs = hits.filter((h) => h.kind === "sec").slice(0, 3), fcs = hits.filter((h) => h.kind === "fc").slice(0, 3), qs = hits.filter((h) => h.kind === "q").slice(0, 2);
  let h = `<p>Encontrei isto no material:</p>`;
  secs.forEach((s) => (h += `<div class="chat-hit"><a href="#" class="crosslink" data-src="${escC(s.mod)}#${escC(slug(s.title))}">${escC(s.title)}</a> <small class="muted">${escC(s.label)}</small><p>${chatSnippet(s.text, q)}</p></div>`));
  if (fcs.length) h += `<h4>Flashcards</h4><ul>${fcs.map((f) => `<li><b>${escC(f.title)}</b>: ${escC(f.text)}</li>`).join("")}</ul>`;
  if (qs.length) h += `<h4>Questões parecidas</h4><ul>${qs.map((x) => `<li>${escC(x.title)}<br><small>${chatSnippet(x.text, q, 220)}</small></li>`).join("")}</ul>`;
  return h;
}

// ---------- IA (Anthropic Messages API, streaming) ----------
const SYSTEM = `Você é um tutor da certificação AWS Certified Cloud Practitioner (CLF-C02) dentro de um app de estudos.
O aluno é brasileiro, estuda defesa cibernética e tem a certificação OCI Foundations.
Regras:
- Responda em português do Brasil, com os nomes de serviços e termos técnicos em inglês.
- Use o MATERIAL DO APP enviado como fonte principal e cite as seções usadas entre colchetes, ex.: [IAM e gestão de acesso].
- Se o material não cobrir algo, responda com seu conhecimento e avise. Se não tiver certeza de um detalhe atual (preço, limite, nome de plano), diga que pode ter mudado e indique a documentação da AWS.
- Explique do zero quando o conceito for básico, com uma analogia curta. Quando fizer sentido, inclua a visão de segurança (como atacam / como a AWS e o cliente protegem).
- Termine com uma linha "Na prova:" dizendo como o assunto costuma ser cobrado e a pegadinha comum.
- Seja direto: no máximo uns 250 palavras, a não ser que peçam mais. Fora de AWS/nuvem/TI/prova, responda em uma frase e volte ao foco.`;

function contextFrom(hits) {
  let total = 0;
  return hits.map((h) => {
    const piece = `### [${h.title}] (${h.kind === "sec" ? "seção" : h.kind === "fc" ? "flashcard" : "questão"}, ${h.label})\n${h.text.slice(0, 1400)}`;
    total += piece.length;
    return total < 9000 ? piece : "";
  }).filter(Boolean).join("\n\n");
}

async function chooseModel(key) {
  const saved = localStorage.getItem(CHAT_MODEL);
  if (saved) return saved;
  const list = await listModels(key);
  const pick = list.find((m) => /sonnet/i.test(m.id)) || list.find((m) => /haiku/i.test(m.id)) || list[0];
  if (!pick) throw new Error("Nenhum modelo disponível para esta chave.");
  localStorage.setItem(CHAT_MODEL, pick.id);
  return pick.id;
}
async function listModels(key) {
  const r = await fetch(`${API}/models?limit=50`, { headers: apiHeaders(key) });
  if (!r.ok) throw apiError(r.status, await r.text());
  return (await r.json()).data || [];
}
const apiHeaders = (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true", "content-type": "application/json" });
function apiError(status, body) {
  const msg = { 401: "Chave inválida ou revogada. Confira em ⚙️.", 403: "A chave não tem permissão para isso.", 429: "Limite de uso atingido. Espere um pouco ou confira seus limites no console da Anthropic.",
    400: "Pedido recusado pela API.", 529: "A API está sobrecarregada agora. Tente de novo em instantes." }[status];
  let detail = ""; try { detail = JSON.parse(body).error?.message || ""; } catch { /* corpo não é JSON */ }
  return new Error(`${msg || `Erro ${status} da API.`}${detail ? ` (${detail})` : ""}`);
}

async function askAI(question, hits) {
  const key = localStorage.getItem(CHAT_KEY);
  chat.busy = true;
  const sources = hits.filter((h) => h.kind === "sec").slice(0, 4);
  const msg = { role: "bot", text: "", sources };
  chat.log.push(msg);
  renderChat();
  const bubble = document.querySelector("#chatLog .msg.bot:last-child .bubble");
  bubble.innerHTML = `<p class="muted">Pensando…</p>`;
  const history = chat.log.slice(0, -2).filter((m) => m.text).slice(-6).map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
  while (history.length && history[0].role !== "user") history.shift();
  const content = `MATERIAL DO APP (trechos mais relevantes para a pergunta):\n\n${contextFrom(hits) || "(nada encontrado no material)"}\n\nPERGUNTA DO ALUNO:\n${question}`;
  try {
    const model = await chooseModel(key);
    const r = await fetch(`${API}/messages`, {
      method: "POST", headers: apiHeaders(key),
      body: JSON.stringify({ model, max_tokens: 1200, stream: true, system: SYSTEM, messages: [...history, { role: "user", content }] }),
    });
    if (!r.ok) throw apiError(r.status, await r.text());
    const reader = r.body.getReader(), dec = new TextDecoder();
    let buf = "", inTok = 0, outTok = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const events = buf.split("\n\n"); buf = events.pop();
      for (const ev of events) {
        const line = ev.split("\n").find((l) => l.startsWith("data: "));
        if (!line) continue;
        const data = JSON.parse(line.slice(6));
        if (data.type === "content_block_delta" && data.delta?.type === "text_delta") {
          msg.text += data.delta.text;
          bubble.innerHTML = mdLite(msg.text);
          document.getElementById("chatLog").scrollTop = 1e9;
        } else if (data.type === "message_start") inTok = data.message?.usage?.input_tokens || 0;
        else if (data.type === "message_delta") outTok = data.usage?.output_tokens || outTok;
        else if (data.type === "error") throw new Error(data.error?.message || "Erro durante a resposta.");
      }
    }
    msg.usage = `${model} · ${inTok} tokens de entrada, ${outTok} de saída`;
  } catch (e) {
    msg.text = "";
    msg.html = `<p class="chat-err">⚠️ ${escC(e.message || "Não consegui falar com a API (sem internet?).")}</p>` + localAnswer(question, hits);
    msg.sources = [];
  } finally {
    chat.busy = false;
  }
}

// ---------- Ajustes da IA ----------
function renderChatSettings() {
  const key = localStorage.getItem(CHAT_KEY), box = document.getElementById("chatSettings");
  box.innerHTML = `<h3>IA (opcional)</h3>
    <p class="muted">Com uma chave da API da Anthropic, o Claude responde usando o material do app como base. Cada pergunta custa uma fração de centavo de dólar na sua conta da API.</p>
    <ol class="muted small-list">
      <li>Crie a chave em <b>console.anthropic.com</b> → API Keys (use uma chave só para este app).</li>
      <li>Defina um limite de gasto mensal baixo no console (Billing → Limits).</li>
      <li>Cole a chave abaixo. Ela fica salva <b>só neste navegador</b>; não use em computador compartilhado.</li>
    </ol>
    ${key ? `<p>Chave salva: <code>${escC(key.slice(0, 10))}…${escC(key.slice(-4))}</code></p>
      <label for="chatModelSel">Modelo</label> <select id="chatModelSel"><option>${escC(localStorage.getItem(CHAT_MODEL) || "carregando…")}</option></select>
      <div class="chat-set-actions"><button class="btn small" id="chatTestKey">Testar</button><button class="btn small ghost" id="chatDelKey">Remover chave</button></div>`
    : `<label for="chatKeyInput" class="sr-only">Chave da API</label><input type="password" id="chatKeyInput" placeholder="sk-ant-..." autocomplete="off" spellcheck="false">
      <div class="chat-set-actions"><button class="btn small" id="chatSaveKey">Salvar e testar</button></div>`}
    <p id="chatKeyMsg" class="muted"></p>`;
  const msg = (t) => (document.getElementById("chatKeyMsg").textContent = t);
  const fillModels = async () => {
    try {
      chat.models = await listModels(localStorage.getItem(CHAT_KEY));
      const cur = await chooseModel(localStorage.getItem(CHAT_KEY));
      const sel = document.getElementById("chatModelSel");
      sel.innerHTML = chat.models.map((m) => `<option value="${escC(m.id)}"${m.id === cur ? " selected" : ""}>${escC(m.display_name || m.id)}</option>`).join("");
      sel.onchange = () => { localStorage.setItem(CHAT_MODEL, sel.value); renderChat(); };
      msg("Chave funcionando. Modelos mais rápidos (Haiku) custam menos; Sonnet explica melhor.");
    } catch (e) { msg(`⚠️ ${e.message}`); }
  };
  if (key) {
    fillModels();
    document.getElementById("chatTestKey").onclick = fillModels;
    document.getElementById("chatDelKey").onclick = () => { [CHAT_KEY, CHAT_MODEL].forEach((k) => localStorage.removeItem(k)); renderChatSettings(); renderChat(); };
  } else {
    document.getElementById("chatSaveKey").onclick = async () => {
      const v = document.getElementById("chatKeyInput").value.trim();
      if (!/^sk-ant-/.test(v)) { msg("Isso não parece uma chave da Anthropic (começa com sk-ant-)."); return; }
      msg("Testando…");
      try { await listModels(v); localStorage.setItem(CHAT_KEY, v); localStorage.removeItem(CHAT_MODEL); renderChatSettings(); renderChat(); }
      catch (e) { msg(`⚠️ ${e.message}`); }
    };
  }
}

(function bindChat() {
  const form = document.getElementById("chatForm"), input = document.getElementById("chatInput");
  form.onsubmit = (e) => { e.preventDefault(); const t = input.value; input.value = ""; chatAsk(t); };
  input.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
  document.getElementById("chatGear").onclick = () => {
    const s = document.getElementById("chatSettings"); s.hidden = !s.hidden;
    document.getElementById("chatGear").setAttribute("aria-expanded", String(!s.hidden));
    if (!s.hidden) renderChatSettings();
  };
  document.getElementById("chatClear").onclick = () => { if (confirm("Apagar a conversa?")) { chat.log = []; saveLog(); renderChat(); } };
})();
