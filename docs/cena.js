// Abertura: a frase da página, o trecho da fonte e o fio que liga os dois. No fim, o painel da extensão com a mesma página.
import dados from "./dados.js";
import { $, el, svg, VERDICTS, verdictIcon, highlight, reduced, wait, sourceName, sourceLang } from "./comum.js";

const { reports, date } = dados.pages;
const FIRST = { page: reports.findIndex((r) => r.site === "Toda Matéria"), phrase: 1 };
const MEANING = { supported: "a fonte diz o mesmo", refuted: "a fonte diz outra coisa", not_enough_evidence: "as fontes lidas não bastam" };
/** O trecho da abertura está em inglês; quem chega precisa entender sem ajuda. */
const TRANSLATIONS = {
  "An estimated 60 million to more than 75 million people died in the war including at least 20 million who died from deprivation, famine and disease.":
    "Estima-se que de 60 milhões a mais de 75 milhões de pessoas morreram na guerra, incluindo pelo menos 20 milhões por privação, fome e doença.",
};
const narrow = matchMedia("(max-width: 800px)");

const mesa = $("mesa");
const sheet = $("fonte");
const thread = $("fio");
const seen = reports.map(() => new Set());
let current = { page: -1, phrase: -1 };
let run = 0;
let panelReady = false;

/* ------------------------------------------------------------------- frases */

function phraseItem(claim, index) {
  const text = el("span", { className: "frase-texto", textContent: claim.quote });
  if (/^(Wikipedia|NASA|UNICEF|Prêmio Nobel|Our World)/.test(reports[current.page].site)) text.lang = "en";
  const button = el("button", { type: "button", className: "frase" }, text);
  button.addEventListener("click", () => check(index));
  return el("li", {}, el("span", { className: "margem" }), button);
}

function showPage(index, phrase) {
  current = { page: index, phrase: -1 };
  const report = reports[index];
  $("materia-site").replaceChildren(el("a", { href: report.url, target: "_blank", rel: "noopener noreferrer", textContent: report.site, title: "Abrir a página original" }));
  $("materia-titulo").textContent = shortTitle(report);
  $("frases").replaceChildren(...report.claims.map(phraseItem));
  for (const [i, button] of [...$("paginas").children].entries()) button.setAttribute("aria-pressed", String(i === index));
  seen[index].forEach((i) => margin(i));
  showPanel(index);
  return check(phrase);
}

/** O título da aba costuma repetir o nome do site no fim. */
function shortTitle({ title }) {
  return title.split(/ \| | [-–:] (?=(?:Toda Matéria|Brasil Escola|Mundo Educação|eBiografia|Portal Embrapa|BBC|Wikip|Revista|Fiocruz|NobelPrize|NASA)\b)/)[0].trim();
}

function margin(index) {
  const { verdict } = reports[current.page].claims[index];
  const slot = $("frases").children[index].firstChild;
  slot.className = `margem ${verdict}`;
  slot.replaceChildren(verdictIcon(verdict), el("span", { className: "so-leitor", textContent: `${VERDICTS[verdict].label}: ` }));
}

/* -------------------------------------------------------------------- fonte */

function buildSheet(claim) {
  const cited = claim.citations.map((c) => c.id);
  const link = (e) => el("a", { href: e.url, target: "_blank", rel: "noopener noreferrer", textContent: sourceName(e.title) });
  const stamp = el("p", { className: `carimbo ${claim.verdict}` }, el("b", {}, verdictIcon(claim.verdict), VERDICTS[claim.verdict].label), el("span", { textContent: MEANING[claim.verdict] }));
  const why = el("p", { className: "motivo", textContent: claim.explanation });

  if (!claim.passage) {
    const list = el("ul", { className: "lidas" }, ...claim.evidence.map((e) => el("li", {}, el("span", { textContent: e.id }), link(e))));
    return [
      stamp,
      el("p", { className: "origem" }, `${claim.evidence.length} ${claim.evidence.length === 1 ? "fonte lida" : "fontes lidas"}`),
      el("p", { className: "sem-trecho", textContent: "Nenhum trecho decide." }),
      list, why,
    ];
  }
  const source = claim.evidence.find((e) => e.id === claim.passage.id);
  const others = claim.evidence.filter((e) => cited.includes(e.id) && e !== source);
  const lang = sourceLang(source.url);
  const passage = el("blockquote", { className: "trecho", lang }, el("span", { className: "trecho-texto", textContent: claim.passage.text }));
  if (claim.passage.text.length > 190) passage.classList.add("longo");
  const translation = TRANSLATIONS[claim.passage.text];
  return [
    stamp,
    el("p", { className: "origem" }, `Wikipedia em ${lang === "pt" ? "português" : "inglês"} `, link(source), el("span", { className: "sigla", textContent: source.id })),
    passage,
    ...(translation ? [el("p", { className: "traducao" }, el("b", { textContent: "Tradução: " }), translation)] : []),
    why,
    ...(others.length ? [el("p", { className: "outras" }, "Também citou ", ...others.flatMap((e, i) => [i ? ", " : "", `${e.id} `, link(e)]))] : []),
  ];
}

/* ---------------------------------------------------------------------- fio */

/** Liga a frase ao trecho. Sem trecho, o fio sai da frase e se perde antes de chegar. */
function drawThread() {
  thread.replaceChildren();
  const active = $("frases").querySelector(".ativa .frase-texto");
  if (!active) return null;
  const box = mesa.getBoundingClientRect();
  const from = $("frases").querySelector(".ativa .frase").getBoundingClientRect();
  const target = sheet.querySelector(".trecho-texto, .sem-trecho").getBoundingClientRect();
  const found = Boolean(sheet.querySelector(".trecho-texto"));
  thread.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
  let d;
  let start;
  let end;
  if (narrow.matches) {
    start = [from.left - box.left + 22, from.bottom - box.top - 2];
    end = [target.left - box.left - 2, target.top - box.top + (found ? 14 : 20)];
    d = `M${start}C${start[0] - 30} ${start[1] + 34} ${end[0] - 26} ${end[1] - 26} ${end}`;
  } else {
    start = [from.right - box.left - 6, from.top - box.top + from.height / 2];
    end = [target.left - box.left - 6, target.top - box.top + 20];
    const bend = Math.max(60, (end[0] - start[0]) * 0.55);
    d = `M${start}C${start[0] + bend} ${start[1]} ${end[0] - bend} ${end[1]} ${end}`;
  }
  const line = svg("path", { d, class: found ? "linha" : "linha solta" });
  thread.append(line, svg("circle", { cx: start[0], cy: start[1], r: 5 }));
  if (found) thread.append(svg("circle", { cx: end[0], cy: end[1], r: 5, class: "ponta" }));
  return line;
}

/* ----------------------------------------------------------------- checagem */

/** Uma checagem inteira: marca a frase, solta, puxa o fio, marca o trecho, carimba. Outro clique interrompe. */
async function check(index, { slow = 1 } = {}) {
  const mine = ++run;
  const alive = () => mine === run;
  const claim = reports[current.page].claims[index];
  const changed = current.phrase !== index;
  current.phrase = index;
  const items = [...$("frases").children];
  const ms = (t) => (reduced() ? 0 : t * slow);

  const before = items[index].getBoundingClientRect().top;
  items.forEach((li, i) => {
    li.classList.toggle("ativa", i === index);
    li.querySelector(".frase").setAttribute("aria-pressed", String(i === index));
    if (i !== index) li.querySelector(".tinta")?.remove();
  });
  // No celular a folha da fonte abre logo abaixo da frase tocada, sem tirar a frase do lugar.
  if (narrow.matches) items[index].append(sheet);
  else if (sheet.parentNode !== mesa) mesa.insertBefore(sheet, thread);
  const moved = items[index].getBoundingClientRect().top - before;
  if (narrow.matches && moved && changed && scrollY > 0) scrollBy({ top: moved, behavior: "instant" });

  sheet.replaceChildren(...buildSheet(claim));
  sheet.classList.toggle("vazia", !claim.passage);
  thread.replaceChildren();
  const phrase = items[index].querySelector(".frase-texto");
  const passage = sheet.querySelector(".trecho-texto");
  const stamp = sheet.querySelector(".carimbo");
  const done = () => {
    seen[current.page].add(index);
    margin(index);
  };

  if (!ms(1)) {
    highlight(phrase);
    if (passage) highlight(passage);
    drawThread();
    return done();
  }

  sheet.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  const enter = (node, delay, frames, duration, easing = "cubic-bezier(.2,.7,.2,1)") => node.animate(frames, { delay, duration, easing, fill: "backwards" });
  const [T1, T2, T3] = [ms(420), ms(760), ms(1080)];
  highlight(phrase, ms(460));
  const arrival = enter(sheet, ms(60), [{ opacity: 0, translate: "28px 10px", rotate: "1.2deg" }, { opacity: 1, translate: "0 0", rotate: "0deg" }], ms(340));
  for (const node of sheet.querySelectorAll(".motivo, .traducao, .outras, .lidas")) enter(node, T3, [{ opacity: 0 }, { opacity: 1 }], ms(300));
  enter(stamp, T3 + ms(120), [{ opacity: 0, scale: 1.35 }, { opacity: 1, scale: 1 }], ms(200), "cubic-bezier(.5,0,.9,.5)");

  await Promise.allSettled([wait(T1), arrival.finished]);
  if (!alive()) return;
  const line = drawThread();
  const length = line.getTotalLength();
  const sweep = [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }];
  if (narrow.matches || !claim.passage) enter(line, 0, narrow.matches ? [{ opacity: 0 }, { opacity: 1 }] : sweep, ms(340), "ease-out");
  else line.animate([{ strokeDasharray: `${length}`, strokeDashoffset: length }, { strokeDasharray: `${length}`, strokeDashoffset: 0 }], { duration: ms(340), easing: "ease-in-out" });
  const tip = thread.querySelector(".ponta");
  if (tip) enter(tip, ms(320), [{ opacity: 0 }, { opacity: 1 }], ms(60));

  await wait(T2 - T1);
  if (!alive()) return;
  if (passage) highlight(passage, ms(380));

  await wait(T3 + ms(320) - T2);
  if (alive()) done();
}

/* ------------------------------------------------------------------ páginas */

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
$("paginas").append(
  ...reports.map((report, index) => {
    const count = (v) => report.claims.filter((c) => c.verdict === v).length;
    const score = [[count("supported"), "confirmada", "confirmadas"], [count("refuted"), "refutada", "refutadas"], [count("not_enough_evidence"), "inconclusiva", "inconclusivas"]].filter(([n]) => n).map((x) => plural(...x)).join(", ");
    const button = el("button", { type: "button", title: score }, el("span", { textContent: report.site }), el("span", { className: "placar-pagina" }, ...report.claims.map((c) => {
      const icon = verdictIcon(c.verdict);
      icon.classList.add(c.verdict);
      return icon;
    })), el("span", { className: "so-leitor", textContent: `: ${score}` }));
    button.addEventListener("click", () => {
      // Abre na frase que mais ensina: a refutada, se houver.
      const refuted = report.claims.findIndex((c) => c.verdict === "refuted");
      showPage(index, Math.max(0, refuted));
      const top = mesa.getBoundingClientRect().top;
      if (top < 0) mesa.scrollIntoView({ behavior: reduced() ? "instant" : "smooth", block: "start" });
    });
    return button;
  })
);
$("gravacao").textContent = `São ${reports.length} páginas reais, com as respostas que a extensão deu em ${date.split("-").reverse().join("/")} (modelo Claude Haiku 5.5, busca na Wikipedia). Tudo gravado: aqui nada é verificado ao vivo.`;

/* ------------------------------------------------------------------- painel */

function showPanel(index) {
  const report = reports[index];
  $("janela-url").textContent = new URL(report.url).hostname;
  $("janela-site").textContent = report.site;
  $("janela-titulo").textContent = shortTitle(report);
  $("janela-trechos").replaceChildren(...report.claims.map((c) => el("li", {}, el("span", { textContent: c.quote }))));
  const src = `painel/index.html?tab=${index + 1}&pronto`;
  // Trocar o endereço de um quadro já aberto criaria uma parada a mais no botão Voltar.
  if (panelReady) $("painel").contentWindow.location.replace(src);
  else $("painel").src = src;
}
$("painel").addEventListener("load", () => (panelReady = $("painel").contentWindow.location.href !== "about:blank"));

addEventListener("message", ({ source, data }) => {
  if (source !== $("painel").contentWindow || data?.type !== "destacar") return;
  [...$("janela-trechos").children].forEach((li, i) => {
    li.classList.toggle("marcado", i === data.index);
    if (i === data.index) highlight(li.firstChild, reduced() ? 0 : 420);
    else li.querySelector(".tinta")?.remove();
  });
  const list = $("janela-trechos").parentNode;
  const line = $("janela-trechos").children[data.index];
  if (line) list.scrollTo({ top: line.offsetTop - list.clientHeight / 2, behavior: reduced() ? "instant" : "smooth" });
});

/* ------------------------------------------------------------------- início */

function redraw() {
  for (const node of document.querySelectorAll(".frase-texto, .trecho-texto, .marcado > span")) if (node.querySelector(".tinta")) highlight(node);
  drawThread();
}

await document.fonts.ready;
showPage(FIRST.page, FIRST.phrase);
let width = innerWidth;
addEventListener("resize", () => {
  if (innerWidth === width) return;
  width = innerWidth;
  if (narrow.matches) $("frases").querySelector(".ativa")?.append(sheet);
  else if (sheet.parentNode !== mesa) mesa.insertBefore(sheet, thread);
  redraw();
});
