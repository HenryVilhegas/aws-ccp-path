// ===== Cenários práticos (estilo PBQ da prova) =====
// Arquivo: data/<modulo>-pbq.json  -> lista de cenários:
//  { id, type:"match", title, intro, pairs:[[item, correspondência], ...], why }
//  { id, type:"order", title, intro, items:[na ordem correta], why }
//  { id, type:"log",   title, intro, log:"texto do log", question, options:[4], answer, why }
// Usa globals: state, showView, loadProgress, saveProgress, shuffle.
const pbq = { all: [], list: [], idx: 0, hits: 0, locked: false };
const $p = (id) => document.getElementById(id);
const pEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function pbqDoneMap() { return loadProgress(state.levelId).pbqDone || {}; }
function pbqMark(id) {
  const p = loadProgress(state.levelId);
  p.pbqDone = p.pbqDone || {};
  p.pbqDone[id] = true;
  saveProgress(state.levelId, p);
}
async function openPbq() {
  showView("pbq");
  $p("pbqCard").innerHTML = "<p class='muted'>Carregando cenários...</p>";
  pbq.all = [];
  try {
    const r = await fetch(`data/${state.levelId}-pbq.json`);
    if (r.ok) pbq.all = await r.json();
  } catch { /* sem cenários */ }
  // Banco extra opcional (data/<modulo>-pbq-extra.json): mais cenários práticos.
  try {
    const rx = await fetch(`data/${state.levelId}-pbq-extra.json`);
    if (rx.ok) pbq.all = pbq.all.concat(await rx.json());
  } catch { /* sem extra */ }
  if (!pbq.all.length) {
    $p("pbqInfo").textContent = state.data ? state.data.name : "";
    $p("pbqCard").innerHTML = "<p class='muted'>Este módulo ainda não tem cenários práticos. Experimente os módulos de domínio (1 a 4).</p>";
    return;
  }
  pbq.list = shuffle(pbq.all.slice());
  pbq.idx = 0; pbq.hits = 0;
  pbqShow();
}
function pbqInfo() {
  const done = pbqDoneMap();
  const n = pbq.all.filter((c) => done[c.id]).length;
  $p("pbqInfo").textContent = `${state.data.name} · ${n}/${pbq.all.length} resolvidos de primeira · nesta rodada: ${pbq.hits}`;
}
function pbqFinish() {
  pbqInfo();
  $p("pbqCard").innerHTML =
    `<h3>Fim da rodada</h3><p>Você acertou <b>${pbq.hits}</b> de ${pbq.list.length} de primeira.</p>` +
    `<button class="btn" id="pbqAgain">Embaralhar e refazer</button>`;
  $p("pbqAgain").onclick = () => { pbq.list = shuffle(pbq.all.slice()); pbq.idx = 0; pbq.hits = 0; pbqShow(); };
}
function pbqShow() {
  pbqInfo();
  if (pbq.idx >= pbq.list.length) { pbqFinish(); return; }
  const c = pbq.list[pbq.idx];
  pbq.locked = false;
  const head = `<div class="counter">Cenário ${pbq.idx + 1} de ${pbq.list.length} · ${({ match: "Ligar", order: "Ordenar", log: "Analisar log" })[c.type] || ""}</div>` +
    `<h3>${c.title}</h3><p>${c.intro || ""}</p>`;
  let body = "";
  if (c.type === "match") body = pbqMatchHtml(c);
  else if (c.type === "order") body = pbqOrderHtml(c);
  else if (c.type === "log") body = pbqLogHtml(c);
  $p("pbqCard").innerHTML = head + body + `<div class="feedback" id="pbqFb"></div><div id="pbqAct"></div>`;
  if (c.type === "match") pbqMatchBind(c);
  else if (c.type === "order") pbqOrderBind(c);
  else if (c.type === "log") pbqLogBind(c);
}
function pbqResult(c, ok, extra) {
  pbq.locked = true;
  if (ok && !c._tried) { pbq.hits++; pbqMark(c.id); }
  c._tried = true;
  const fb = $p("pbqFb");
  fb.className = "feedback " + (ok ? "ok" : "no");
  fb.innerHTML = (ok ? "✓ Correto! " : "✗ Não foi dessa vez. ") + (extra || "") + `<div class="muted" style="margin-top:6px">${c.why || ""}</div>`;
  $p("pbqAct").innerHTML = (ok ? "" : `<button class="btn ghost" id="pbqRetry">Tentar de novo</button> `) + `<button class="btn" id="pbqNext">${pbq.idx + 1 >= pbq.list.length ? "Finalizar" : "Próximo"}</button>`;
  $p("pbqNext").onclick = () => { pbq.idx++; pbqShow(); };
  if (!ok) $p("pbqRetry").onclick = () => { c._shuf = null; pbqShow(); };
}
// ---- ligar ----
function pbqMatchHtml(c) {
  const rights = c._shuf || (c._shuf = shuffle(c.pairs.map((p) => p[1])));
  const opts = `<option value="">— escolha —</option>` + rights.map((r) => `<option value="${pEsc(r)}">${pEsc(r)}</option>`).join("");
  return `<div class="pbq-rows">` + c.pairs.map((p, i) =>
    `<div class="pbq-row" data-i="${i}"><span class="pbq-left">${pEsc(p[0])}</span><select data-i="${i}">${opts}</select><span class="pbq-mark"></span></div>`).join("") +
    `</div><button class="btn" id="pbqCheck">Verificar</button>`;
}
function pbqMatchBind(c) {
  $p("pbqCheck").onclick = () => {
    if (pbq.locked) return;
    let good = 0;
    document.querySelectorAll(".pbq-row").forEach((row) => {
      const i = Number(row.dataset.i);
      const v = row.querySelector("select").value;
      const ok = v === c.pairs[i][1];
      if (ok) good++;
      row.querySelector(".pbq-mark").textContent = ok ? "✓" : "✗";
      row.classList.toggle("is-ok", ok);
      row.classList.toggle("is-no", !ok);
    });
    const all = good === c.pairs.length;
    pbqResult(c, all, `${good}/${c.pairs.length} ligações certas.` + (all ? "" : ""));
  };
}
// ---- ordenar ----
function pbqOrderHtml(c) {
  if (!c._order) {
    let o;
    do { o = shuffle(c.items.slice()); } while (c.items.length > 1 && o.join("|") === c.items.join("|"));
    c._order = o;
  }
  return `<ol class="pbq-order" id="pbqOrder">` + c._order.map((t, i) =>
    `<li data-i="${i}"><span class="pbq-text">${pEsc(t)}</span><span class="pbq-btns"><button class="btn small ghost" data-up="${i}" aria-label="Subir">↑</button><button class="btn small ghost" data-down="${i}" aria-label="Descer">↓</button></span></li>`).join("") +
    `</ol><button class="btn" id="pbqCheck">Verificar ordem</button>`;
}
function pbqOrderBind(c) {
  const move = (i, d) => {
    if (pbq.locked) return;
    const j = i + d;
    if (j < 0 || j >= c._order.length) return;
    [c._order[i], c._order[j]] = [c._order[j], c._order[i]];
    $p("pbqOrder").outerHTML = pbqOrderHtml(c).match(/<ol[\s\S]*<\/ol>/)[0];
    pbqOrderBind2(c);
  };
  c._move = move;
  pbqOrderBind2(c);
  $p("pbqCheck").onclick = () => {
    if (pbq.locked) return;
    const ok = c._order.every((t, i) => t === c.items[i]);
    pbqResult(c, ok, ok ? "" : "Ordem correta: " + c.items.map((t, i) => `${i + 1}. ${pEsc(t)}`).join(" → "));
    if (ok) c._order = null;
  };
}
function pbqOrderBind2(c) {
  document.querySelectorAll("#pbqOrder [data-up]").forEach((b) => (b.onclick = () => c._move(Number(b.dataset.up), -1)));
  document.querySelectorAll("#pbqOrder [data-down]").forEach((b) => (b.onclick = () => c._move(Number(b.dataset.down), 1)));
}
// ---- analisar log ----
function pbqLogHtml(c) {
  return `<pre class="codeblock"><code>${pEsc(c.log)}</code></pre><p><b>${c.question}</b></p><div class="options" id="pbqOpts">` +
    c.options.map((o, i) => `<button class="option" data-i="${i}"><span class="opt-key">${i + 1}</span>${o}</button>`).join("") + `</div>`;
}
function pbqLogBind(c) {
  document.querySelectorAll("#pbqOpts .option").forEach((b) => (b.onclick = () => {
    if (pbq.locked) return;
    const i = Number(b.dataset.i);
    document.querySelectorAll("#pbqOpts .option").forEach((x, k) => {
      x.disabled = true;
      if (k === c.answer) x.classList.add("correct");
    });
    if (i !== c.answer) b.classList.add("wrong");
    pbqResult(c, i === c.answer, "");
  }));
}
