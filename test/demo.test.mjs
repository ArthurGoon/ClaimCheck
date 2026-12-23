import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { buildData, buildFiles, outcome } from "../scripts/build-demo.mjs";
import { computeMetrics } from "../eval/metrics.mjs";

const docs = new URL("../docs/", import.meta.url);
const json = (path) => JSON.parse(readFileSync(new URL(`../eval/${path}`, import.meta.url), "utf8"));
const NEE = "not_enough_evidence";

test("docs/ é o que o script gera a partir da extensão e de eval/ (npm run build:demo)", () => {
  for (const [path, content] of buildFiles()) assert.ok(readFileSync(new URL(path, docs)).equals(content), `docs/${path} está desatualizado`);
});

test("o painel da demonstração encontra todos os arquivos que importa", () => {
  const imports = [...readFileSync(new URL("painel/sidepanel.js", docs), "utf8").matchAll(/from "(\.[^"]+)"/g)].map((m) => m[1]);
  assert.ok(imports.length > 0);
  for (const path of imports) assert.ok(existsSync(new URL(path, new URL("painel/", docs))), path);
});

test("os números da demonstração batem com as respostas gravadas", async () => {
  const { default: shown } = await import("../docs/dados.js");
  const { respostas } = json("fever_novas_resultado.json");
  const { matrix } = computeMetrics(respostas);
  const { certa, inconclusiva, errada, total } = shown.test.summary;
  assert.equal(total, 160);
  assert.equal(certa, matrix.supported.supported + matrix.refuted.refuted);
  assert.equal(inconclusiva, matrix.supported[NEE] + matrix.refuted[NEE]);
  assert.equal(errada, matrix.supported.refuted + matrix.refuted.supported);
  assert.equal(certa + inconclusiva + errada, total);
  assert.deepEqual(shown, JSON.parse(JSON.stringify(buildData())));
});

test("o teste usa o sorteio publicado, sem repetir o que serviu para o desenvolvimento", () => {
  const sample = json("fever_novas.json");
  const used = new Set([...json("fever.json"), ...json("fever_ajuste.json")].map((c) => c.id));
  assert.ok(sample.every((c) => !used.has(c.id)));
  const byId = new Map(sample.map((c) => [c.id, c]));
  for (const [file, size] of [["fever_novas_resultado.json", 240], ["fever_novas_sem_busca.json", 160]]) {
    const { respostas } = json(file);
    assert.equal(respostas.length, size);
    assert.equal(new Set(respostas.map((r) => r.id)).size, size);
    for (const r of respostas) assert.deepEqual([r.claim, r.expected], [byId.get(r.id)?.claim, byId.get(r.id)?.label], r.id);
  }
});

test("toda confirmação ou recusa gravada tem fonte e trecho, e toda resposta errada tem comentário", () => {
  const { pages, test: fever } = buildData();
  const claims = pages.reports.flatMap((p) => p.claims);
  for (const r of [...claims.map((c) => ({ ...c, predicted: c.verdict })), ...fever.answers]) {
    if (!["supported", "refuted"].includes(r.predicted)) continue;
    assert.ok(r.citations.length && r.citations.every((c) => /^https:\/\//.test(c.url)), r.claim);
    assert.ok(r.passage.text.length > 7, r.claim);
  }
  for (const r of fever.answers) assert.equal(Boolean(r.reason), r.outcome === "errada", r.claim);
});

test("outcome separa erro de frase que a base deixou em aberto", () => {
  assert.equal(outcome({ expected: "refuted", predicted: "supported" }), "errada");
  assert.equal(outcome({ expected: "refuted", predicted: NEE }), "inconclusiva");
  assert.equal(outcome({ expected: NEE, predicted: NEE }), "certa");
  assert.equal(outcome({ expected: NEE, predicted: "supported" }), "decidiu");
});
