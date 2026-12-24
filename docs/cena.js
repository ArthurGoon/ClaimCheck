// Abertura: a frase da página, o trecho da fonte e o fio que liga os dois. No fim, o painel da extensão com a mesma página.
import dados from "./dados.js";
import { $, el, svg, VERDICTS, verdictIcon, highlight, circle, enter, settled, reduced, wait, sourceName, sourceLang } from "./comum.js";

const { reports, date } = dados.pages;
const FIRST = { page: reports.findIndex((r) => r.site === "Toda Matéria"), phrase: 1 };
const MEANING = { supported: "a fonte apoia a frase", refuted: "a fonte diz outra coisa", not_enough_evidence: "as fontes lidas não bastam" };
/** O trecho da abertura está em inglês; quem chega precisa entender sem ajuda. */
const TRANSLATIONS = {
  "An estimated 60 million to more than 75 million people died in the war including at least 20 million who died from deprivation, famine and disease.":
    "Estima-se que de 60 milhões a mais de 75 milhões de pessoas morreram na guerra, incluindo pelo menos 20 milhões por privação, fome e doença.",
};
/** Nas refutadas, o que a página diz e o que a fonte diz. É anotação desta demonstração, não saída da extensão. */
const CLASHES = [
  ["45 milhões", "60 million"],
  ["1914", "1917"],
  ["1932", "1925"],
  ["2,400 miles", "2,500 mi"],
];
const narrow = matchMedia("(max-width: 800px)");

const mesa = $("mesa");
const sheet = $("fonte");
const thread = $("fio");
const seen = reports.map(() => new Set());
let current = { page: -1, phrase: -1 };
let run = 0;
let panelReady = false;

/** Separa num <span> o pedaço que será circulado. */
function clashText(text, claim, side) {
  const pair = claim.verdict === "refuted" && CLASHES.find(([a, b]) => claim.quote.includes(a) && claim.passage.text.includes(b));
  if (!pair) return [text];
  const at = text.lastIndexOf(pair[side]);
  return [text.slice(0, at), el("span", { className: "choque", textContent: pair[side] }), text.slice(at + pair[side].length)].filter(Boolean);
}

/* ------------------------------------------------------------------- frases */

function phraseItem(claim, index) {
  const text = el("span", { className: "frase-texto" }, ...clashText(claim.quote, claim, 0));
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
  $("materia-numero").textContent = `${index + 1} de ${reports.length}`;
  const list = $("paginas");
  for (const [i, button] of [...list.children].entries()) button.setAttribute("aria-pressed", String(i === index));
  list.scrollTo({ left: list.children[index].offsetLeft - 16, behavior: reduced() || !run ? "instant" : "smooth" });
  seen[index].forEach((i) => margin(i));
  showPanel(index);
  return check(phrase);
}

/** O título da aba costuma repetir o nome do site no fim. */
function shortTitle({ title }) {
  return title.split(/ \| | [-–:] (?=(?:Toda Matéria|Brasil Escola|Mundo Educação|eBiografia|Portal Embrapa|BBC|Wikip[eé]dia|Revista|Fiocruz|NobelPrize|NASA)\b)/)[0].trim();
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
  const passage = el("blockquote", { className: "trecho", lang }, el("span", { className: "trecho-texto" }, ...clashText(claim.passage.text, claim, 1)));
  if (claim.passage.text.length > 190) passage.classList.add("longo");
  if (claim.passage.text.length < 120) passage.classList.add("curto");
  const translation = TRANSLATIONS[claim.passage.text];
  return [
    stamp,
    el("p", { className: "origem" }, `Wikipedia em ${lang === "pt" ? "português" : "inglês"}: `, link(source), el("span", { className: "sigla", textContent: `fonte ${source.id}` })),
    passage,
    ...(translation ? [el("p", { className: "traducao" }, el("b", { textContent: "Tradução nossa: " }), translation)] : []),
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
async function check(index) {
  const mine = ++run;
  const alive = () => mine === run;
  const claim = reports[current.page].claims[index];
  const changed = current.phrase !== index;
  current.phrase = index;
  const items = [...$("frases").children];

  const before = items[index].getBoundingClientRect().top;
  items.forEach((li, i) => {
    li.classList.toggle("ativa", i === index);
    li.querySelector(".frase").setAttribute("aria-pressed", String(i === index));
    if (i !== index) li.querySelectorAll(".tinta, .caneta").forEach((node) => node.remove());
  });
  const phrase = items[index].querySelector(".frase-texto");
  phrase.querySelector(".caneta")?.remove();
  sheet.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  const animated = !reduced();
  highlight(phrase, animated ? 420 : 0);

  // A folha anterior e o fio saem enquanto a frase nova é marcada.
  if (animated && sheet.childElementCount && !narrow.matches) {
    thread.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" });
    sheet.animate([{ opacity: 1, translate: "0" }, { opacity: 0, translate: "14px 0" }], { duration: 140, easing: "ease-in", fill: "forwards" });
    await wait(140);
    if (!alive()) return;
    sheet.getAnimations().forEach((a) => a.cancel());
  }

  thread.replaceChildren();
  thread.getAnimations().forEach((a) => a.cancel());

  // No celular a folha da fonte abre logo abaixo da frase tocada, sem tirar a frase do lugar.
  if (narrow.matches) items[index].append(sheet);
  else if (sheet.parentNode !== mesa) mesa.insertBefore(sheet, thread);
  const moved = items[index].getBoundingClientRect().top - before;
  if (narrow.matches && moved && changed && scrollY > 0) scrollBy({ top: moved, behavior: "instant" });
  sheet.replaceChildren(...buildSheet(claim));

  const passage = sheet.querySelector(".trecho-texto");
  const clash = [phrase, passage].map((node) => node?.querySelector(".choque")).filter(Boolean);
  const done = () => {
    seen[current.page].add(index);
    margin(index);
  };

  if (!animated) {
    if (passage) highlight(passage);
    clash.forEach((node) => circle(node));
    drawThread();
    return done();
  }

  // Um passo só começa quando o anterior termina: a prova sempre chega antes do veredito.
  const stamp = sheet.querySelector(".carimbo");
  const notes = sheet.querySelectorAll(".motivo, .traducao, .outras, .lidas");
  for (const node of [stamp, ...notes]) node.style.opacity = 0;
  await enter(sheet, [{ opacity: 0, translate: "28px 8px", rotate: "1.2deg" }, { opacity: 1, translate: "0 0", rotate: "0deg" }], 300).finished.catch(() => {});
  if (!alive()) return;

  const line = drawThread();
  if (narrow.matches || !claim.passage) enter(thread, [{ clipPath: narrow.matches ? "inset(0 0 100% 0)" : "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }], 300);
  else {
    const length = line.getTotalLength();
    enter(line, [{ strokeDasharray: `${length}`, strokeDashoffset: length }, { strokeDasharray: `${length}`, strokeDashoffset: 0 }], 300, { easing: "ease-in-out" });
    enter(thread.querySelector(".ponta"), [{ opacity: 0 }, { opacity: 1 }], 60, { delay: 270 });
  }
  await wait(290);
  if (!alive()) return;

  if (passage) await wait(highlight(passage, 340));
  if (passage) await settled([passage]);
  if (!alive()) return;
  if (clash.length) {
    circle(clash[0], 260);
    await wait(130);
    if (!alive()) return;
    if (clash[1]) circle(clash[1], 260);
    await settled(clash);
    await wait(60);
    if (!alive()) return;
  }

  for (const node of [stamp, ...notes]) node.style.opacity = "";
  notes.forEach((node) => enter(node, [{ opacity: 0 }, { opacity: 1 }], 260));
  enter(stamp, [{ opacity: 0, scale: 1.25 }, { opacity: 1, scale: 1.2, offset: 0.15 }, { scale: 0.96, offset: 0.7 }, { scale: 1 }], 210, { easing: "ease-in" });
  enter(sheet, [{ rotate: "0deg" }, { rotate: ".35deg" }, { rotate: "0deg" }], 130, { delay: 140 });
  done();
}

/* ------------------------------------------------------------------ páginas */

/** Abre na frase que mais ensina: a refutada, se houver. */
function openPage(index) {
  showPage(index, Math.max(0, reports[index].claims.findIndex((c) => c.verdict === "refuted")));
}
for (const [id, step] of [["anterior", -1], ["proxima", 1]]) $(id).addEventListener("click", () => openPage((current.page + step + reports.length) % reports.length));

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
      openPage(index);
      const top = mesa.getBoundingClientRect().top;
      if (top < 0) mesa.scrollIntoView({ behavior: reduced() ? "instant" : "smooth", block: "start" });
    });
    return button;
  })
);
$("gravacao").textContent = `São ${reports.length} páginas reais, com as respostas que a extensão deu em ${date.split("-").reverse().join("/")} (modelo Claude Haiku 5.5, busca na Wikipedia). Tudo gravado: aqui nada é verificado ao vivo. O círculo vermelho é anotação desta demonstração, não da extensão.`;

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

/** Marca na página ao lado a frase que o painel pediu. */
function locate(index, ms) {
  const items = [...$("janela-trechos").children];
  items.forEach((li, i) => {
    li.classList.toggle("marcado", i === index);
    if (i === index) highlight(li.firstChild, reduced() ? 0 : ms);
    else li.querySelector(".tinta")?.remove();
  });
  const list = $("janela-trechos").parentNode;
  if (items[index]) list.scrollTo({ top: items[index].offsetTop - list.clientHeight / 2, behavior: reduced() ? "instant" : "smooth" });
}

addEventListener("message", ({ source, data }) => {
  if (source === $("painel").contentWindow && data?.type === "destacar") locate(data.index, 420);
});

/** O painel abre rolado até a afirmação que a cena está mostrando, com o botão "Mostrar na página" à vista. */
$("painel").addEventListener("load", async () => {
  const { contentWindow: win, contentDocument: doc } = $("painel");
  panelReady = win.location.href !== "about:blank";
  const page = Number(new URLSearchParams(win.location.search).get("tab")) - 1;
  if (!reports[page]) return;
  const index = Math.max(0, reports[page].claims.findIndex((c) => c.verdict === "refuted"));
  for (let i = 0; i < 40; i += 1) {
    const card = doc.querySelector(`[data-locate="${index}"]`)?.closest(".claim");
    if (card) {
      win.scrollTo(0, card.getBoundingClientRect().top + win.scrollY - doc.querySelector(".top").offsetHeight - 12);
      return locate(index, 0);
    }
    await wait(50);
  }
});

/* ------------------------------------------------------------------- início */

function redraw() {
  document.querySelectorAll(".choque").forEach((node) => node.querySelector(".caneta") && circle(node));
  for (const node of document.querySelectorAll(".frase-texto, .trecho-texto, .marcado > span")) if (node.querySelector(".tinta")) highlight(node);
  drawThread();
}

if (narrow.matches) for (const node of document.querySelectorAll(".instrucao, .janela figcaption")) node.innerHTML = node.innerHTML.replace("Clique", "Toque");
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
