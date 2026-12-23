#!/usr/bin/env node
// Eval offline do ClaimCheck: roda busca + veredito em claims rotulados e mede o resultado.
//
// Uso:
//   OPENROUTER_API_KEY=... node eval/run.mjs
//   OPENROUTER_API_KEY=... node eval/run.mjs --model anthropic/claude-haiku-5.5
//   ANTHROPIC_API_KEY=... TAVILY_API_KEY=... node eval/run.mjs --provider anthropic --search tavily
//   node eval/run.mjs --provider gemini --limit 6
//
// Opções:
//   --provider openrouter|anthropic|openai|gemini  (padrão: CLAIMCHECK_PROVIDER ou o primeiro com chave no ambiente)
//   --model <id>                                   (padrão: modelo padrão do provedor)
//   --search wikipedia|tavily|brave                (padrão: tavily/brave se houver chave, senão só Wikipedia)
//   --limit N        roda só os N primeiros claims
//   --ids a,b,c      roda só esses ids
//   --concurrency N  claims em paralelo (padrão 2)
//   --dataset path   arquivo de claims (padrão eval/claims.json)
//   --sem-busca      comparação: o modelo responde de memória, sem fontes, só às verdadeiras ou falsas
//   --saida path     grava as respostas neste arquivo; se a execução parar no meio, repetir o comando continua dela

import { appendFileSync, existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { checkClaim, mapWithConcurrency, llmOptions } from "../lib/pipeline.js";
import { completeJSON, testConnection } from "../lib/llm.js";
import { VERDICT_SCHEMA } from "../lib/schemas.js";
import { PROMPT_VERSION } from "../lib/prompts.js";
import { LLM_PROVIDERS, SEARCH_PROVIDERS, resolveModel } from "../lib/providers.js";
import { computeMetrics, formatMatrix, LABELS } from "./metrics.mjs";

const here = dirname(fileURLToPath(import.meta.url));

const { values: args } = parseArgs({
  options: {
    provider: { type: "string" },
    model: { type: "string" },
    search: { type: "string" },
    limit: { type: "string" },
    ids: { type: "string" },
    concurrency: { type: "string", default: "2" },
    dataset: { type: "string", default: join(here, "claims.json") },
    "sem-busca": { type: "boolean", default: false },
    saida: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});

if (args.help) {
  // Reaproveita o comentário do topo deste arquivo como ajuda.
  const header = readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//"));
  console.log(header.map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(0);
}

const env = process.env;
const provider =
  args.provider || env.CLAIMCHECK_PROVIDER || Object.values(LLM_PROVIDERS).find((p) => env[p.envKey])?.id || "";
if (!LLM_PROVIDERS[provider]) {
  console.error("Nenhum provedor de LLM configurado.");
  console.error("Defina uma destas variáveis: " + Object.values(LLM_PROVIDERS).map((p) => p.envKey).join(", "));
  process.exit(2);
}
const apiKey = env[LLM_PROVIDERS[provider].envKey];
if (!apiKey) {
  console.error(`Falta ${LLM_PROVIDERS[provider].envKey} no ambiente.`);
  process.exit(2);
}

const searchProvider = args.search || env.CLAIMCHECK_SEARCH || (env.TAVILY_API_KEY ? "tavily" : env.BRAVE_API_KEY ? "brave" : "wikipedia");
if (!SEARCH_PROVIDERS[searchProvider]) {
  console.error(`Busca desconhecida: ${searchProvider}`);
  process.exit(2);
}
const searchKeyVar = SEARCH_PROVIDERS[searchProvider].envKey;
const searchApiKey = searchKeyVar ? env[searchKeyVar] || "" : "";
if (SEARCH_PROVIDERS[searchProvider].needsKey && !searchApiKey) {
  console.error(`A busca ${searchProvider} precisa de ${searchKeyVar}.`);
  process.exit(2);
}

const settings = {
  llmProvider: provider,
  llmApiKey: apiKey,
  llmModel: args.model || env.CLAIMCHECK_MODEL || "",
  searchProvider,
  searchApiKey,
};

let dataset = JSON.parse(readFileSync(args.dataset, "utf8"));
if (args.ids) {
  const wanted = new Set(args.ids.split(","));
  dataset = dataset.filter((d) => wanted.has(d.id));
}
if (args["sem-busca"]) dataset = dataset.filter((d) => d.label !== "not_enough_evidence");
if (args.limit) dataset = dataset.slice(0, Number(args.limit));

const model = resolveModel(settings);
console.log(`ClaimCheck eval: ${dataset.length} claims · LLM ${provider}/${model} · ${args["sem-busca"] ? "sem busca" : `busca ${searchProvider}`}\n`);

// Falha cedo se a chave ou o modelo não funcionarem, antes de gastar buscas.
try {
  await testConnection(llmOptions(settings));
} catch (err) {
  console.error(`Teste de conexão falhou: ${err.message}`);
  process.exit(2);
}

/** Mesmo modelo e mesmos vereditos, só com o que ele já sabe. Mostra quanto a busca acrescenta. */
async function answerFromMemory(item) {
  const started = Date.now();
  const { properties } = VERDICT_SCHEMA;
  const { verdict, confidence, explanation } = await completeJSON({
    ...llmOptions(settings),
    system: `Decide whether the claim is true using only what you know.
- "supported": the claim is true. "refuted": the claim is false. "not_enough_evidence": you do not know or it cannot be settled.
- "confidence": number from 0 to 1.
- "explanation": ONE short sentence in Brazilian Portuguese.
Answer with JSON only.`,
    user: `Claim: ${item.claim}`,
    schema: { ...VERDICT_SCHEMA, required: ["verdict", "confidence", "explanation"], properties: { verdict: properties.verdict, confidence: properties.confidence, explanation: properties.explanation } },
    schemaName: "verdict",
  });
  return { verdict, confidence, explanation, elapsedMs: Date.now() - started };
}

// Cada resposta vai para o disco assim que chega.
const partial = args.saida && `${args.saida}.parcial`;
const done = new Map();
if (partial && existsSync(partial)) {
  for (const line of readFileSync(partial, "utf8").split("\n").filter(Boolean)) {
    const row = JSON.parse(line);
    done.set(row.id, row);
  }
  console.log(`Continuando: ${done.size} respostas já gravadas\n`);
}

const startedAt = new Date();
const rows = await mapWithConcurrency(dataset, Number(args.concurrency) || 2, async (item) => {
  if (done.has(item.id)) return done.get(item.id);
  let result;
  try {
    const check = () => (args["sem-busca"] ? answerFromMemory(item) : checkClaim({ claim: item.claim, lang: item.lang, settings }));
    result = await check();
    // O volume da avaliação pode esbarrar no limite da Wikipedia. Isso não diz nada sobre a resposta: espera e repete.
    for (let i = 0; i < 2 && result.warnings?.length; i += 1) {
      await new Promise((r) => setTimeout(r, 30_000));
      result = await check();
    }
  } catch (err) {
    result = { verdict: "error", confidence: 0, explanation: err?.message || String(err), citations: [], evidence: [], warnings: [] };
  }
  const row = {
    id: item.id,
    lang: item.lang,
    claim: item.claim,
    expected: item.label,
    predicted: result.verdict,
    confidence: result.confidence,
    explanation: result.explanation,
    passage: result.passage || null,
    citations: (result.citations || []).map(({ id, title, url }) => ({ id, title, url })),
    evidenceCount: (result.evidence || []).length,
    warnings: result.warnings || [],
    notes: result.notes || [],
    elapsedMs: result.elapsedMs ?? null,
  };
  const mark = row.expected === row.predicted ? "✓" : "✗";
  console.log(
    `${mark} ${row.id.padEnd(10)} esperado=${row.expected.padEnd(19)} previsto=${String(row.predicted).padEnd(19)} conf=${(row.confidence ?? 0).toFixed(2)} evid=${row.evidenceCount}`
  );
  if (row.predicted === "error") console.log(`    erro: ${row.explanation}`);
  else if (partial) appendFileSync(partial, `${JSON.stringify(row)}\n`);
  return row;
});

const metrics = computeMetrics(rows);
const byLang = {};
for (const lang of [...new Set(rows.map((r) => r.lang))]) {
  const subset = rows.filter((r) => r.lang === lang);
  byLang[lang] = computeMetrics(subset).accuracy;
}
const withEvidence = rows.filter((r) => r.evidenceCount > 0).length;
const decided = rows.filter((r) => r.predicted === "supported" || r.predicted === "refuted");
const latencies = rows.map((r) => r.elapsedMs).filter((x) => Number.isFinite(x));
const pct = (x) => `${(x * 100).toFixed(1)}%`;

console.log(`\nAcurácia: ${pct(metrics.accuracy)} (${metrics.correct}/${metrics.total})`);
console.log(`Macro-F1: ${metrics.macroF1.toFixed(3)}`);
for (const label of LABELS) {
  const c = metrics.perClass[label];
  console.log(`  ${label.padEnd(20)} P=${c.precision.toFixed(2)} R=${c.recall.toFixed(2)} F1=${c.f1.toFixed(2)} n=${c.support}`);
}
console.log(`Acurácia por idioma: ${Object.entries(byLang).map(([l, a]) => `${l} ${pct(a)}`).join(" · ")}`);
console.log(`Claims com ao menos 1 evidência: ${withEvidence}/${rows.length}`);
console.log(`Claims com falha na busca: ${rows.filter((r) => r.warnings.length).length}`);
console.log(`Trecho citado não estava na fonte: ${rows.filter((r) => r.notes.some((n) => n.includes("sem um trecho"))).length}`);
console.log(`Vereditos supported/refuted com citação: ${decided.filter((r) => r.citations.length).length}/${decided.length}`);
if (latencies.length) {
  const mean = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  console.log(`Tempo médio por claim: ${(mean / 1000).toFixed(1)} s`);
}
console.log(`\nMatriz de confusão:\n${formatMatrix(metrics.matrix)}`);

if (args.saida) {
  const answers = rows.map(({ id, claim, expected, predicted, confidence, explanation, passage, citations, notes }) =>
    ({ id, claim, expected, predicted, confidence, explanation, ...(args["sem-busca"] ? {} : { passage, citations, ...(notes.length ? { notes } : {}) }) }));
  const header = { data: startedAt.toISOString().slice(0, 10), modelo: model, busca: args["sem-busca"] ? "nenhuma" : searchProvider, prompt: PROMPT_VERSION };
  writeFileSync(args.saida, `${JSON.stringify(header).slice(0, -1)},"respostas":[\n${answers.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`);
  if (rows.every((r) => r.predicted !== "error")) rmSync(partial, { force: true });
}

const outDir = join(here, "results");
mkdirSync(outDir, { recursive: true });
const stamp = startedAt.toISOString().replace(/[:.]/g, "-");
const outFile = join(outDir, `${stamp}-${provider}-${searchProvider}.json`);
writeFileSync(
  outFile,
  JSON.stringify({ startedAt, provider, model, searchProvider, dataset: args.dataset, metrics, byLang, rows }, null, 2)
);
console.log(`\nResultado completo em ${outFile}`);
