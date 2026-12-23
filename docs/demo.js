import dados from "./dados.js";

const $ = (id) => document.getElementById(id);
const { pages, test } = dados;
const CLASSES = { supported: "Verdadeira", refuted: "Falsa", not_enough_evidence: "Sem evidência" };
const VERDICTS = { supported: "Confirmada", refuted: "Refutada", not_enough_evidence: "Inconclusiva", error: "Erro" };
const OUTCOMES = { certa: "Certa", inconclusiva: "Não decidiu", errada: "Errada", decidiu: "Decidiu" };
const PAGE_SIZE = 12;

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const date = (iso) => iso.split("-").reverse().join("/");
const percent = (part, total) => `${((100 * part) / total).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/** Intervalo de 95% de Wilson para uma proporção. */
export function interval(k, n, z = 1.96) {
  const p = k / n;
  const center = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [center - half, center + half];
}

/* ------------------------------------------------------------- extensão em uso */

$("gravado").textContent = `As ${pages.reports.length} páginas e as ${test.answers.length} afirmações do teste passaram pela extensão em ${date(pages.date)}, com o modelo Claude Haiku 5.5.`;

pages.reports.forEach((r, i) => $("pagina").append(el("option", { value: i, textContent: `${r.site}: ${r.title.length > 60 ? `${r.title.slice(0, 60)}…` : r.title}` })));

function showPage(index, finished) {
  const report = pages.reports[index];
  $("site-nome").textContent = report.site;
  $("site-titulo").textContent = report.title;
  $("site-link").href = report.url;
  $("trechos").replaceChildren(...report.claims.map((c) => el("li", { textContent: c.quote })));
  $("painel").src = `painel/index.html?tab=${index + 1}&${finished ? "pronto" : "rodar"}`;
}

$("pagina").addEventListener("change", (event) => showPage(Number(event.target.value), false));
addEventListener("message", (event) => {
  if (event.source !== $("painel").contentWindow || event.data?.type !== "destacar") return;
  [...$("trechos").children].forEach((li, i) => li.classList.toggle("marcado", i === event.data.index));
  $("trechos").children[event.data.index]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
});
showPage(0, true);

/* ----------------------------------------------------------------------- teste */

const { summary, memory, answers } = test;
const decided = summary.certa + summary.errada;
const range = (k, n) => interval(k, n).map((x) => Math.round(100 * x)).join("% a ") + "%";
$("teste-texto").textContent = `O FEVER é uma base pública de frases em inglês, escritas por outras pessoas, com a resposta já conhecida. Foram sorteadas ${answers.length} que não participaram do desenvolvimento: ${summary.total} verdadeiras ou falsas e ${answers.length - summary.total} que a Wikipedia de 2017 não resolvia.`;
$("numeros").replaceChildren(
  ...[
    [percent(summary.certa, summary.total), `de acerto nas ${summary.total} verdadeiras ou falsas (margem: ${range(summary.certa, summary.total)})`],
    [percent(summary.certa, decided), `de acerto quando confirmou ou refutou uma delas (${summary.certa} de ${decided})`],
    [String(summary.inconclusiva), "ficaram inconclusivas: a extensão preferiu não decidir"],
    [String(summary.errada), `respostas contrárias à da base. Em ${answers.filter((r) => r.reason?.origem === "base").length} delas quem errou foi a base`],
  ].map(([value, label]) => el("div", {}, el("b", { textContent: value }), el("span", { textContent: label })))
);

function bar(label, counts, onClick) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const parts = Object.keys(OUTCOMES).filter((o) => counts[o]).map((o) => {
    const text = `${label}: ${OUTCOMES[o].toLowerCase()} em ${counts[o]} de ${total} (${percent(counts[o], total)})`;
    const part = el(onClick ? "button" : "div", { className: `parte ${o}`, title: text, textContent: counts[o] / total >= 0.04 ? counts[o] : "" });
    part.setAttribute("aria-label", text);
    if (!onClick) part.setAttribute("role", "img");
    part.style.flex = `${counts[o]} 1 0`;
    if (onClick) part.addEventListener("click", () => onClick(o));
    return part;
  });
  return el("div", { className: "linha" }, el("span", { textContent: `${label} (${total})` }), el("div", { className: "barra" }, ...parts));
}

const count = (rows) => ({ certa: 0, inconclusiva: 0, errada: 0, decidiu: 0, ...Object.fromEntries(Object.entries(Object.groupBy(rows, (r) => r.outcome)).map(([k, v]) => [k, v.length])) });
$("classes").append(
  ...Object.entries(CLASSES).map(([id, label]) =>
    bar(label, count(answers.filter((r) => r.expected === id)), (o) => {
      $("f-classe").value = id;
      $("f-resultado").value = o;
      $("f-texto").value = "";
      renderList();
      $("t-lista").scrollIntoView();
    })
  )
);
const onlyCounts = ({ certa, inconclusiva, errada }) => ({ certa, inconclusiva, errada });
$("memoria-nota").textContent = `As mesmas ${summary.total} verdadeiras ou falsas, com o modelo respondendo de memória.`;
$("memoria").append(bar("ClaimCheck, com busca e fontes", onlyCounts(summary)), bar("Só o modelo, sem fontes", onlyCounts(memory)));

/* ----------------------------------------------------------------------- lista */

let shown = PAGE_SIZE;

function item(r) {
  const row = (term, ...content) => [el("dt", { textContent: term }), el("dd", {}, ...content)];
  const links = r.citations.flatMap((c, i) => [i ? ", " : "", el("a", { href: c.url, target: "_blank", rel: "noopener noreferrer", textContent: c.title.replace(/ \(Wikipedia EN\)$/, "") })]);
  return el(
    "details",
    { className: "item" },
    el("summary", {}, el("span", { className: "selo" }, el("i", { className: r.outcome }), OUTCOMES[r.outcome]), el("span", { lang: "en", textContent: r.claim })),
    el(
      "dl",
      {},
      ...row("Resposta da base", CLASSES[r.expected]),
      ...row("Resposta da extensão", `${VERDICTS[r.predicted]}, com confiança declarada de ${Math.round(100 * r.confidence)}%`),
      ...row("Explicação", r.explanation),
      ...(r.passage ? row("Trecho da fonte", el("blockquote", { lang: "en", textContent: r.passage.text })) : []),
      ...(links.length ? row("Fontes citadas", ...links) : []),
      ...(r.reason ? row("Por que divergiu", r.reason.nota) : [])
    )
  );
}

const inClass = ({ expected }, value) => !value || (value === "known" ? expected !== "not_enough_evidence" : expected === value);

function renderList() {
  const text = $("f-texto").value.trim().toLowerCase();
  const rows = answers.filter(
    (r) => inClass(r, $("f-classe").value) && (!$("f-resultado").value || r.outcome === $("f-resultado").value) && (!text || r.claim.toLowerCase().includes(text))
  );
  $("contagem").textContent = rows.length ? `${rows.length} ${rows.length === 1 ? "afirmação" : "afirmações"}` : "Nenhuma afirmação com esses filtros.";
  $("lista").replaceChildren(...rows.slice(0, shown).map(item));
  $("mais").hidden = rows.length <= shown;
}

const refilter = () => {
  shown = PAGE_SIZE;
  renderList();
};
$("f-classe").addEventListener("change", refilter);
$("f-resultado").addEventListener("change", refilter);
$("f-texto").addEventListener("input", refilter);
$("limpar").addEventListener("click", () => {
  for (const id of ["f-classe", "f-resultado", "f-texto"]) $(id).value = "";
  refilter();
});
$("mais").addEventListener("click", () => {
  shown += 24;
  renderList();
});
// Começa pelas divergências, que é o que mais ajuda a julgar a extensão.
$("f-resultado").value = "errada";
$("f-classe").value = "known";
renderList();

$("limites").replaceChildren(
  ...[
    "A extensão pode errar. Por isso cada confirmação ou recusa traz o trecho e o link da fonte.",
    "O teste usa frases curtas em inglês sobre assuntos da Wikipedia. Em notícias e em outros idiomas o acerto pode ser diferente.",
    "O modelo sem fontes foi bem provavelmente porque a base é pública, antiga e feita a partir da Wikipedia, textos que ele já deve ter lido no treino. Isso não foi testado.",
    "O código garante que o trecho citado existe na fonte. Se ele prova mesmo a resposta, quem julga é o modelo.",
    "Refutada quer dizer que a fonte diz outra coisa, e não que a página esteja errada. A fonte também pode errar ou medir de outro jeito.",
    "Nas páginas reais não há resposta conhecida para comparar. Elas mostram o comportamento da extensão, e não uma taxa de acerto.",
    "Só com a Wikipedia, fatos recentes ou muito específicos costumam ficar inconclusivos.",
  ].map((text) => el("li", { textContent: text }))
);
