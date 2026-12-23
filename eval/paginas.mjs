#!/usr/bin/env node
// Passa a extração e a verificação completas por páginas reais de sites diferentes.
//
//   ANTHROPIC_API_KEY=... node eval/paginas.mjs --provider anthropic
//   node eval/paginas.mjs --so-leitura     # só confere se o texto é lido, sem chave
//
// A lista de páginas está em eval/paginas.json. Precisa de Chrome (CHROME_PATH para outro caminho).

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { checkPage, mapWithConcurrency } from "../lib/pipeline.js";
import { LLM_PROVIDERS, resolveModel } from "../lib/providers.js";
import { CHROME_CANDIDATES, launchChrome } from "../scripts/cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(here, path), "utf8");
const { values: args } = parseArgs({
  options: {
    provider: { type: "string", default: "openrouter" },
    model: { type: "string", default: "" },
    "so-leitura": { type: "boolean", default: false },
  },
});

const provider = LLM_PROVIDERS[args.provider];
if (!provider) throw new Error(`Provedor desconhecido: ${args.provider}`);
const settings = { llmProvider: args.provider, llmApiKey: process.env[provider.envKey] || "", llmModel: args.model, searchProvider: "wikipedia" };
if (!args["so-leitura"] && !settings.llmApiKey) throw new Error(`Falta ${provider.envKey} no ambiente.`);

const pages = JSON.parse(read("paginas.json"));
const scripts = [read("../lib/extract.js"), read("../content.js")].join("\n");
const browser = await launchChrome({ chromePath: CHROME_CANDIDATES.find((p) => existsSync(p)) });

const results = await mapWithConcurrency(pages, 2, async ({ site, url }) => {
  const row = { site, url };
  try {
    const tab = await browser.openPage(url, { waitMs: 1500 });
    await tab.evaluate(scripts);
    const page = await tab.evaluate('window.ClaimCheckPage.extract("page")');
    Object.assign(row, { caracteres: page.totalChars, parcial: page.truncated });
    if (!args["so-leitura"]) {
      const { language, results: claims, warnings } = await checkPage({ page, settings });
      row.idioma = language;
      if (warnings.length) row.avisos = warnings;
      row.afirmacoes = [];
      for (const c of claims) {
        const found = await tab.evaluate(`window.ClaimCheckPage.highlight(${JSON.stringify(c.quote || "")}, ${JSON.stringify(c.claim)})`);
        row.afirmacoes.push({
          texto: c.claim,
          veredito: c.verdict,
          explicacao: c.explanation,
          fontes: (c.citations || []).map((s) => s.url),
          destacada: found,
        });
      }
    }
    await browser.send("Target.closeTarget", { targetId: tab.targetId });
  } catch (err) {
    row.erro = err?.message || String(err);
  }
  console.log(`${site}: ${row.erro || `${row.caracteres} caracteres, ${row.afirmacoes?.map((a) => a.veredito).join(", ") || "leitura ok"}${row.avisos ? ` (${row.avisos.join("; ")})` : ""}`}`);
  return row;
});
await browser.close();

if (!args["so-leitura"]) {
  const model = resolveModel(settings);
  writeFileSync(join(here, "paginas_resultado.json"), JSON.stringify({ data: new Date().toISOString().slice(0, 10), modelo: model, paginas: results }, null, 2) + "\n");
}
const claims = results.flatMap((r) => r.afirmacoes || []);
const count = (v) => claims.filter((c) => c.veredito === v).length;
console.log(`\n${results.filter((r) => r.caracteres > 500).length} de ${results.length} páginas lidas`);
if (claims.length) {
  console.log(`${claims.length} afirmações: ${count("supported")} confirmadas, ${count("refuted")} refutadas, ${count("not_enough_evidence")} inconclusivas, ${count("error")} erros`);
  console.log(`${claims.filter((c) => c.destacada).length} de ${claims.length} trechos localizados na página`);
}
process.exit(0);
