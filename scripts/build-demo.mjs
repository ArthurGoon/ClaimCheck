#!/usr/bin/env node
// Monta a demonstração em docs/: copia o painel da extensão e junta os resultados gravados em eval/.
//
//   npm run build:demo
//
// test/demo.test.mjs falha se docs/ ficar diferente do que este script gera.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { computeMetrics } from "../eval/metrics.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const json = (path) => JSON.parse(read(path).toString());

/** O modelo escreveu uma palavra com letras cirílicas iguais às latinas. Só a grafia muda. */
const latin = (text) => text.replaceAll("датa", "data");

/** Resultado de uma página no formato que o painel recebe da extensão. */
function toReport(page, meta) {
  const claims = page.afirmacoes.map((a) => {
    const evidence = a.consultadas.map(({ id, titulo, url, texto }) => ({ id, title: titulo, url, domain: new URL(url).hostname, text: texto }));
    return {
      claim: a.texto,
      quote: a.trecho_da_pagina,
      verdict: a.veredito,
      confidence: a.confianca,
      explanation: latin(a.explicacao),
      passage: a.trecho_da_fonte,
      citations: a.citadas.map((id) => evidence.find((e) => e.id === id)),
      evidence,
      located: a.destacada,
    };
  });
  const charCount = Math.min(page.caracteres, 12000);
  return { site: page.site, url: page.url, title: page.titulo, claims, warnings: page.avisos || [], meta: { ...meta, charCount, totalChars: page.caracteres, truncated: page.parcial } };
}

/**
 * Certa, inconclusiva ou errada. "decidiu" fica à parte: a base deixou a frase em aberto, com a Wikipedia de 2017,
 * e a extensão confirmou ou refutou com a Wikipedia de hoje. Pode estar certa ou não.
 */
export function outcome({ expected, predicted }) {
  if (expected === predicted) return "certa";
  if (expected === "not_enough_evidence") return "decidiu";
  return predicted === "not_enough_evidence" ? "inconclusiva" : "errada";
}

export function buildData() {
  const { data, modelo, paginas } = json("eval/paginas_resultado.json");
  const meta = { provider: "Anthropic", model: modelo, search: "Só Wikipedia", searchProvider: "wikipedia" };
  const test = json("eval/fever_novas_resultado.json");
  const memory = json("eval/fever_novas_sem_busca.json");
  const reasons = json("eval/fever_novas_erros.json");
  const alone = new Map(memory.respostas.map(({ id, predicted, explanation }) => [id, { predicted, explanation }]));
  const answers = test.respostas.map((r) => ({
    ...r,
    outcome: outcome(r),
    ...(alone.has(r.id) ? { memory: alone.get(r.id) } : {}),
    ...(reasons[r.id] ? { reason: reasons[r.id] } : {}),
  }));
  const known = (rows) => rows.filter((r) => r.expected !== "not_enough_evidence");
  const summary = (rows) => {
    const counts = { total: rows.length, certa: 0, inconclusiva: 0, errada: 0 };
    for (const r of rows) counts[outcome(r)] += 1;
    return counts;
  };
  return {
    pages: { date: data, reports: paginas.map((p) => toReport(p, meta)) },
    test: {
      date: test.data,
      model: test.modelo,
      answers,
      summary: summary(known(test.respostas)),
      memory: summary(known(memory.respostas)),
      macroF1: computeMetrics(test.respostas).macroF1,
    },
  };
}

/** Todos os arquivos gerados: caminho dentro de docs/ e conteúdo. */
export function buildFiles() {
  const html = read("sidepanel.html").toString();
  const panel = html
    .replace("</head>", '    <link rel="stylesheet" href="demonstracao.css" />\n  </head>')
    .replace('<script type="module" src="sidepanel.js">', '<script type="module" src="gravado.js"></script>\n    <script type="module" src="sidepanel.js">');
  return new Map([
    ["painel/index.html", Buffer.from(panel)],
    ...["sidepanel.css", "sidepanel.js", "lib/providers.js", "fonts/inter.woff2", "fonts/OFL.txt"].map((f) => [`painel/${f}`, read(f)]),
    ["dados.js", Buffer.from(`// Gerado por scripts/build-demo.mjs a partir de eval/. Não editar.\nexport default ${JSON.stringify(buildData(), null, 1)};\n`)],
  ]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [path, content] of buildFiles()) {
    const target = fileURLToPath(new URL(`docs/${path}`, root));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  console.log("Demonstração montada em docs/");
}
