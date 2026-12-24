// As 160 frases do teste, uma marca para cada. Cada pergunta rearruma as mesmas marcas.
import dados from "./dados.js";
import { $, el, VERDICTS, verdictIcon, highlight, reduced, sourceName, sourceLang } from "./comum.js";

const { answers, summary, memory } = dados.test;
const NEE = "not_enough_evidence";
const known = answers.filter((a) => a.expected !== NEE);
const open = answers.filter((a) => a.expected === NEE);
const decided = summary.certa + summary.errada;
const outcomeOf = ({ expected }, predicted) => (predicted === expected ? "certa" : predicted === NEE ? "inconclusiva" : "errada");

/** Intervalo de 95% de Wilson para uma proporção. */
export function interval(k, n, z = 1.96) {
  const p = k / n;
  const center = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [center - half, center + half];
}
const rounded = (x) => Math.round(100 * x);
const [low, high] = interval(summary.certa, summary.total).map(rounded);

const RANK = { certa: 0, inconclusiva: 1, errada: 2 };
const items = known
  .map((answer) => ({ answer, own: answer.outcome, alone: outcomeOf(answer, answer.memory.predicted) }))
  // Quem não muda de grupo sem as fontes vem primeiro: assim, na terceira pergunta, só anda quem mudou.
  .sort((a, b) => RANK[a.own] - RANK[b.own] || (a.own !== a.alone) - (b.own !== b.alone) || RANK[a.alone] - RANK[b.alone]);
const byBase = known.filter((a) => a.reason?.origem === "base").length;

const QUESTIONS = [
  {
    label: "Quantas ela acerta?",
    value: rounded(summary.certa / summary.total),
    unit: "%",
    finding: `Nas outras, ela não decidiu em ${summary.inconclusiva} e contrariou o gabarito em ${summary.errada}.`,
    caveat: `Margem de erro: de ${low}% a ${high}%.`,
    groups: [["certa", "certas"], ["inconclusiva", "sem decisão"], ["errada", "contra o gabarito"]],
    group: (m) => m.own,
  },
  {
    label: "E quando ela decide?",
    value: rounded(summary.certa / decided),
    unit: "%",
    finding: `${summary.certa} de ${decided}, contando só as que ela confirmou ou refutou.`,
    caveat: `Cuidado: em outras ${open.length} frases, que o gabarito deixa em aberto, ela deu resposta em ${open.filter((a) => a.predicted !== NEE).length}.`,
    groups: [["certa", "certas"], ["errada", "contra o gabarito"], ["inconclusiva", "fora desta conta"]],
    group: (m) => m.own,
    away: "inconclusiva",
  },
  {
    label: "E a IA sem fontes?",
    value: rounded(memory.certa / memory.total),
    unit: "%",
    finding: `Acerta parecido, ${memory.certa} de ${memory.total}, mas não mostra de onde tirou. A busca não aumentou o acerto: trouxe a prova.`,
    caveat: `Com fontes: ${rounded(summary.certa / summary.total)}%, e cada confirmação ou recusa com o trecho. A diferença cabe na margem de erro.`,
    groups: [["certa", "certas"], ["inconclusiva", "sem decisão"], ["errada", "contra o gabarito"]],
    group: (m) => m.alone,
    alone: true,
  },
  {
    label: `O que houve nas ${summary.errada}?`,
    value: summary.errada,
    unit: "",
    finding: `Na revisão, ${summary.errada - byBase} são erros da extensão e ${byBase} são do próprio gabarito.`,
    caveat: `As ${summary.errada} contam como erro nos ${rounded(summary.certa / summary.total)}%.`,
    groups: [["extensão", "erros da extensão"], ["base", "erros do gabarito"]],
    group: (m) => m.answer.reason?.origem,
    enlarge: true,
  },
];
const NAMES = { certa: "certa", inconclusiva: "sem decisão", errada: "contra o gabarito" };

const stage = $("marcas");
let question = 0;
let selected = items.find((m) => m.answer.claim.startsWith("Nawaz Sharif"));

/* ------------------------------------------------------------------ marcas */

const tilt = (i) => ((Math.sin(i * 91.7) * 1e4) % 1) * 2.2;
items.forEach((m, i) => {
  m.node = el("button", { type: "button", className: "marca", lang: "en" }, el("span", { textContent: m.answer.claim }));
  m.tilt = tilt(i + 1);
  m.node.addEventListener("click", () => select(m, { sheet: true }));
  m.node.addEventListener("pointerenter", (event) => event.pointerType === "mouse" && showHint(m));
  m.node.addEventListener("pointerleave", () => (hint.hidden = true));
});
const hint = el("p", { className: "dica", hidden: true, lang: "en" });
hint.setAttribute("aria-hidden", "true");
stage.append(...items.map((m) => m.node), hint);

function showHint(m) {
  if (QUESTIONS[question].enlarge && m.w > 60) return;
  hint.textContent = m.answer.claim;
  hint.hidden = false;
  const x = Math.min(Math.max(0, m.x - 20), stage.clientWidth - hint.offsetWidth);
  hint.style.translate = `${x}px ${m.y - hint.offsetHeight - 10}px`;
}

/* ----------------------------------------------------------------- arrumar */

/** Posição de cada marca e de cada rótulo para a pergunta atual. */
function layout(q) {
  const W = stage.clientWidth;
  const small = W < 560;
  const groups = q.groups.map(([id, label]) => ({ id, label, items: items.filter((m) => q.group(m) === id) }));
  const labels = [];
  if (q.enlarge) return enlarged(groups, W, small);

  if (small) {
    const cols = 14;
    const cw = W / cols;
    let y = 0;
    for (const g of groups) {
      labels.push({ ...g, x: 0, y });
      y += 40;
      g.items.forEach((m, i) => place(m, (i % cols) * cw, y + Math.floor(i / cols) * 26, cw - 5, 19));
      y += Math.ceil(g.items.length / cols) * 26 + 16;
    }
    return { labels, height: y };
  }

  const rows = 10;
  const gap = 34;
  const columns = groups.map((g) => Math.ceil(g.items.length / rows));
  // O tamanho da marca é o mesmo nas três primeiras perguntas, para a área continuar valendo como quantidade.
  const cw = Math.min(54, (W - 2 * gap - 188) / 16);
  const ch = innerHeight < 860 ? 28 : 31;
  let x = 0;
  groups.forEach((g, k) => {
    if (q.away === g.id) x = W - Math.max(columns[k] * cw, 124);
    labels.push({ ...g, x, y: 0 });
    g.items.forEach((m, i) => place(m, x + Math.floor(i / rows) * cw, 66 + (i % rows) * ch, cw - 7, ch - 8));
    x += Math.max(columns[k] * cw, k ? 92 : 0) + gap;
  });
  return { labels, height: 66 + rows * ch };
}

/** As divergências crescem até dar para ler a frase; as outras viram a fila de baixo, para lembrar do total. */
function enlarged(groups, W, small) {
  const labels = [];
  const gap = 28;
  const width = small ? W : (W - gap) / 2;
  const h = small ? 58 : 62;
  let bottom = 0;
  let y = 0;
  groups.forEach((g, k) => {
    const x = small ? 0 : k * (width + gap);
    if (!small) y = 0;
    labels.push({ ...g, x, y });
    y += small ? 40 : 66;
    for (const m of g.items) {
      place(m, x, y, width, h - 8);
      y += h;
    }
    y += 14;
    bottom = Math.max(bottom, y);
  });
  const rest = items.filter((m) => !m.answer.reason);
  const cols = small ? 51 : 77;
  const cw = W / cols;
  rest.forEach((m, i) => place(m, (i % cols) * cw, bottom + 8 + Math.floor(i / cols) * 14, cw - 2, 10));
  return { labels, height: bottom + 8 + Math.ceil(rest.length / cols) * 14 };
}

function place(m, x, y, w, h) {
  Object.assign(m, { x, y, w, h });
}

function arrange({ animate = true } = {}) {
  const q = QUESTIONS[question];
  const { labels, height } = layout(q);
  stage.classList.toggle("parada", !animate || reduced());
  stage.style.height = `${height}px`;
  stage.classList.toggle("estreito", stage.clientWidth < 560);
  items.forEach((m, i) => {
    const outcome = q.alone ? m.alone : m.own;
    const big = q.enlarge && m.answer.reason;
    const { style, classList } = m.node;
    style.translate = `${m.x}px ${m.y}px`;
    style.width = `${m.w}px`;
    style.height = `${m.h}px`;
    style.rotate = `${big ? m.tilt / 5 : m.tilt}deg`;
    style.transitionDelay = `${Math.floor(i / 10) * 12}ms`;
    m.node.className = `marca ${outcome}`;
    classList.toggle("com-trecho", !q.alone && Boolean(m.answer.passage));
    classList.toggle("fora", q.away === m.own || Boolean(q.enlarge && !m.answer.reason));
    classList.toggle("miuda", Boolean(q.enlarge) && !big);
    classList.toggle("grande", Boolean(big));
    classList.toggle("escolhida", m === selected);
    m.node.setAttribute("aria-label", `${NAMES[outcome]}: ${m.answer.claim}`);
    m.node.tabIndex = m === selected ? 0 : -1;
  });
  stage.querySelectorAll(".grupo").forEach((n) => n.remove());
  for (const g of labels) {
    const node = el("p", { className: "grupo" }, el("b", { textContent: g.items.length }), ` ${g.label}`);
    node.style.translate = `${g.x}px ${g.y}px`;
    stage.append(node);
  }
}

/* --------------------------------------------------------------- perguntas */

let counting = 0;
function countTo(value, unit) {
  const node = $("numero");
  cancelAnimationFrame(counting);
  const show = (v) => (node.textContent = `${Math.round(v)}${unit}`);
  const from = parseInt(node.textContent, 10);
  if (reduced() || !unit || !node.textContent.endsWith(unit) || from === value) return show(value);
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, Math.max(0, t - t0) / 700);
    show(from + (value - from) * (1 - (1 - k) ** 3));
    if (k < 1) counting = requestAnimationFrame(step);
  };
  counting = requestAnimationFrame(step);
}

function ask(index, options) {
  question = index;
  const q = QUESTIONS[index];
  [...$("perguntas").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === index)));
  countTo(q.value, q.unit);
  $("achado").textContent = q.finding;
  $("ressalva").textContent = q.caveat;
  $("numero").classList.toggle("sozinho", Boolean(q.alone));
  $("legenda").replaceChildren(
    ...[["certa com-trecho", "certa, com trecho da fonte"], ["certa", "certa, sem trecho"], ["inconclusiva", "sem decisão"], ["errada", "contra o gabarito"]]
      .filter((_, i) => i !== (q.alone ? 0 : 1))
      .map(([name, text]) => el("span", {}, el("i", { className: `marca ${name}` }), text))
  );
  if (q.enlarge) {
    const rest = items.length - summary.errada;
    $("legenda").replaceChildren(`Na fila acima, as outras ${rest}: ${summary.certa} certas e ${summary.inconclusiva} sem decisão.`);
    if (!selected.answer.reason) selected = items.find((m) => m.answer.reason);
  }
  hint.hidden = true;
  arrange(options);
  showCard();
}

/** No celular as perguntas ficam presas no alto: se a resposta estiver escondida atrás delas, a página volta até ela. */
function showAnswer() {
  const bar = $("perguntas");
  if (getComputedStyle(bar).position !== "sticky") return;
  const gap = $("numero").getBoundingClientRect().top - bar.getBoundingClientRect().bottom;
  if (gap < 0) scrollBy({ top: gap - 12, behavior: reduced() ? "instant" : "smooth" });
}

$("perguntas").append(
  ...QUESTIONS.map((q, i) => {
    const button = el("button", { type: "button", textContent: q.label });
    button.addEventListener("click", () => {
      ask(i);
      showAnswer();
    });
    return button;
  })
);

/* ------------------------------------------------------------------- ficha */

const LABELS = { supported: "Verdadeira", refuted: "Falsa" };

const verdictText = (verdict) => el("b", { className: `veredito ${verdict}` }, verdictIcon(verdict), VERDICTS[verdict].label);

function showCard() {
  const q = QUESTIONS[question];
  const { answer: a, own, alone } = selected;
  const said = q.alone ? a.memory : a;
  const outcome = q.alone ? alone : own;
  const same = (m) => q.group(m) === q.group(selected) && (!q.enlarge || Boolean(m.answer.reason) || m.own === own);
  const peers = items.filter(same);
  const at = peers.indexOf(selected);
  const move = (step, name, sign) => {
    const button = el("button", { type: "button", textContent: sign });
    button.setAttribute("aria-label", name);
    button.addEventListener("click", () => {
      select(peers.at((at + step) % peers.length), { sheet: true });
      $("ficha").querySelector(`[aria-label="${name}"]`)?.focus({ preventScroll: true });
    });
    return button;
  };
  const close = el("button", { type: "button", className: "fechar", textContent: "Fechar" });
  close.addEventListener("click", closeCard);

  const heading = q.enlarge && a.reason ? (a.reason.origem === "base" ? "Erro do gabarito" : "Erro da extensão") : { certa: "Certa", inconclusiva: "Sem decisão", errada: "Contra o gabarito" }[outcome];

  const content = [
    el("div", { className: "ficha-topo" }, el("p", {}, `${heading} `, el("span", { textContent: `${at + 1} de ${peers.length}` })), move(-1, "Frase anterior", "←"), move(1, "Próxima frase", "→"), close),
    el("p", { className: "afirmacao", lang: "en", textContent: a.claim }),
    el("dl", { className: "respostas" }, el("div", {}, el("dt", { textContent: "Gabarito" }), el("dd", { textContent: LABELS[a.expected] })), el("div", {}, el("dt", { textContent: q.alone ? "A IA sozinha" : "A extensão" }), el("dd", {}, verdictText(said.predicted)))),
  ];
  if (!q.alone && a.reason) content.push(el("p", { className: "revisao" }, el("b", { textContent: "Na revisão: " }), a.reason.nota.replace("Erro da base.", "erro do gabarito.").replace("Erro da", "erro da")));
  const source = !q.alone && a.passage && a.citations.find((c) => c.id === a.passage.id);
  if (source) {
    content.push(
      el("blockquote", { lang: sourceLang(source.url) }, el("span", { className: "trecho-texto", textContent: a.passage.text })),
      el("p", { className: "de-onde" }, "Wikipedia: ", el("a", { href: source.url, target: "_blank", rel: "noopener noreferrer", textContent: sourceName(source.title) }), ` (fonte ${source.id})`)
    );
  } else {
    content.push(el("p", { className: "sem-fonte", textContent: q.alone ? "Resposta de memória: neste teste a IA não recebeu fontes." : "Nenhum trecho decide." }));
  }
  content.push(el("p", { className: "motivo", textContent: said.explanation }));
  $("ficha").replaceChildren(...content);
  $("ficha").scrollTop = 0;
  const passage = $("ficha").querySelector(".trecho-texto");
  if (passage) highlight(passage, reduced() ? 0 : 420);
}

function closeCard() {
  if (!$("ficha").classList.contains("aberta")) return;
  $("ficha").classList.remove("aberta");
  selected.node.focus({ preventScroll: true });
}

/** No celular a ficha cobre a parte de baixo da tela: a marca escolhida sobe para a faixa que sobra. */
function keepInSight(m) {
  if (getComputedStyle($("ficha")).position !== "fixed") return;
  const top = $("perguntas").getBoundingClientRect().height + 12;
  const bottom = innerHeight - $("ficha").offsetHeight - 12;
  const y = stage.getBoundingClientRect().top + m.y;
  if (y < top || y + m.h > bottom) scrollBy({ top: y + m.h / 2 - (top + bottom) / 2, behavior: reduced() ? "instant" : "smooth" });
}

function select(m, { sheet = false } = {}) {
  selected.node.classList.remove("escolhida");
  selected.node.tabIndex = -1;
  selected = m;
  m.node.classList.add("escolhida");
  m.node.tabIndex = 0;
  if (sheet) $("ficha").classList.add("aberta");
  showCard();
  if (sheet) keepInSight(m);
}

/** Setas andam para a marca mais próxima naquela direção. */
stage.addEventListener("keydown", (event) => {
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (!dir) return;
  event.preventDefault();
  const from = selected;
  let best = null;
  let cost = Infinity;
  for (const m of items) {
    const [dx, dy] = [m.x - from.x, m.y - from.y];
    const ahead = dx * dir[0] + dy * dir[1];
    if (ahead < 4) continue;
    const c = ahead + 4 * Math.abs(dx * dir[1] + dy * dir[0]);
    if (c < cost) [best, cost] = [m, c];
  }
  if (!best) return;
  select(best);
  best.node.focus({ preventScroll: true });
});
// No celular a ficha fica presa embaixo; fora da seção do teste ela não tem o que fazer.
new IntersectionObserver(([entry]) => entry.isIntersecting || $("ficha").classList.remove("aberta")).observe($("teste"));
addEventListener("keydown", (event) => event.key === "Escape" && closeCard());

/* ------------------------------------------------------------------ início */

ask(0, { animate: false });
document.fonts.ready.then(() => ask(question, { animate: false }));
let width = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === width) return;
  width = innerWidth;
  arrange({ animate: false });
  const passage = $("ficha").querySelector(".trecho-texto");
  if (passage) highlight(passage);
});

// Na primeira vez que o quadro aparece, as marcas saem de um bloco só e se separam nos três grupos.
if (!reduced() && "IntersectionObserver" in window) {
  const once = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      once.disconnect();
      if (question) return;
      stage.classList.add("parada");
      const cols = 20;
      items.forEach((m, i) => {
        const k = (i * 73) % items.length;
        m.node.style.translate = `${((k % cols) * stage.clientWidth) / cols}px ${66 + Math.floor(k / cols) * 31}px`;
      });
      stage.getBoundingClientRect();
      requestAnimationFrame(() => arrange());
    },
    { threshold: 0.35 }
  );
  once.observe(stage);
}
