#!/usr/bin/env node
// Abre a demonstração (docs/) no Chrome, no tamanho de computador e de celular, e usa como um visitante.
//
//   node scripts/e2e-demo.mjs --out /tmp/x

import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { buildData } from "./build-demo.mjs";
import { CHROME_CANDIDATES, launchChrome, screenshot } from "./cdp.mjs";

const { values: args } = parseArgs({ options: { out: { type: "string", default: join(tmpdir(), "claimcheck-demo") } } });
const outDir = resolve(args.out);
mkdirSync(outDir, { recursive: true });
const docs = fileURLToPath(new URL("../docs/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  const path = join(docs, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  if (!path.startsWith(docs) || !existsSync(path)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": TYPES[extname(path)] || "text/plain" }).end(readFileSync(path));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/`;

const data = buildData();
const known = data.test.answers.filter((a) => a.expected !== "not_enough_evidence");
let failed = 0;
const check = (name, ok, detail = "") => {
  failed += ok ? 0 : 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` (${detail})` : ""}`);
};
const browser = await launchChrome({ chromePath: CHROME_CANDIDATES.find((p) => existsSync(p)) });
const problems = [];
browser.on(({ method, params }) => {
  if (method === "Runtime.exceptionThrown") problems.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
  if (method === "Network.requestWillBeSent" && /^http/.test(params.request.url) && !params.request.url.startsWith(url)) problems.push(`rede externa: ${params.request.url}`);
  if (method === "Network.responseReceived" && params.response.status >= 400) problems.push(`${params.response.status} ${params.response.url}`);
});

try {
  for (const [name, width] of [["computador", 1240], ["celular", 390]]) {
    const tab = await browser.openPage("about:blank#", { width, height: 900 }).catch(() => null);
    await tab.send("Runtime.enable");
    await tab.send("Network.enable");
    await tab.send("Page.navigate", { url });
    const run = (code) => tab.evaluate(code);
    const until = async (code, ms = 15_000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code).catch(() => false)) return true;
        await new Promise((r) => setTimeout(r, 100));
      }
      return false;
    };
    const inPanel = (code) => `(() => { const document = window.document.getElementById("painel").contentDocument; return ${code}; })()`;
    const text = (selector) => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ""`);
    const fits = () => run("document.documentElement.scrollWidth <= innerWidth");
    const settle = () => new Promise((r) => setTimeout(r, 1800));
    const { reports } = data.pages;
    const { summary, memory } = data.test;

    /* A checagem */
    const first = reports.findIndex((r) => r.site === "Toda Matéria");
    check(`${name}: abre com uma frase já checada`, await until(`document.querySelector(".frases .ativa .margem .forma") && document.querySelector(".fonte .carimbo")`));
    check(`${name}: o trecho mostrado é o gravado`, (await text(".fonte .trecho-texto")) === reports[first].claims[1].passage.text);
    await settle();
    await screenshot(tab, join(outDir, `${name}-inicio.png`));
    check(`${name}: sem rolagem lateral`, await fits());

    await run(`(() => { const b = document.querySelectorAll(".frase"); for (const i of [4, 0, 2, 3]) b[i].click(); })()`);
    await settle();
    check(`${name}: cliques seguidos ficam na última frase`, (await run(`[...document.querySelectorAll(".frases li")].findIndex((li) => li.matches(".ativa"))`)) === 3 && (await run(`document.querySelectorAll(".frases .tinta").length`)) === 1);
    check(`${name}: sem trecho, a fonte diz que não decidiu`, /inconclusiva/i.test(await text(".carimbo")) && !(await run(`!!document.querySelector(".fonte .trecho-texto")`)));

    // Com movimento reduzido tudo aparece pronto, então dá para conferir uma por uma.
    const motion = (value) => tab.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });
    await motion("reduce");
    const wrong = [];
    const covered = [];
    // O carimbo não pode tapar o nome da fonte.
    const overlap = `(() => { const s = document.querySelector(".carimbo").getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(document.querySelector(".fonte .origem")); return [...range.getClientRects()].some((r) => r.right > s.left && r.left < s.right && r.top < s.bottom - 1 && r.bottom > s.top); })()`;
    for (const [i, report] of reports.entries()) {
      await run(`document.querySelectorAll("#paginas button")[${i}].click()`);
      for (const [j, claim] of report.claims.entries()) {
        await run(`document.querySelectorAll(".frase")[${j}].click()`);
        const [quote, stamp, passage, wide] = await run(`[document.querySelector(".ativa .frase-texto").textContent, document.querySelector(".carimbo b").textContent, document.querySelector(".fonte .trecho-texto")?.textContent, document.documentElement.scrollWidth > innerWidth]`);
        const label = { supported: "Confirmada", refuted: "Refutada", not_enough_evidence: "Inconclusiva" }[claim.verdict];
        if (quote !== claim.quote || stamp !== label || passage !== (claim.passage?.text ?? null) || wide) wrong.push(`${report.site} ${j}`);
        if (await run(overlap)) covered.push(`${report.site} ${j}`);
      }
    }
    check(`${name}: as frases das ${reports.length} páginas mostram o veredito e o trecho gravados`, wrong.length === 0, wrong.slice(0, 3).join("; "));

    check(`${name}: o carimbo nunca cobre o nome da fonte`, covered.length === 0, `${covered.length ? covered.join("; ") : "nenhuma"}`);
    check(`${name}: nas refutadas, os dois números em choque são circulados`, (await run(`(() => { document.querySelectorAll("#paginas button")[${first}].click(); return [...document.querySelectorAll(".choque")].filter((c) => c.querySelector(".caneta")).map((c) => c.textContent).join(); })()`)) === "45 milhões,60 million");
    await run(`document.querySelectorAll("#paginas button")[${reports.length - 1}].click()`);
    await motion("no-preference");

    /* As marcas do teste */
    await run(`document.getElementById("teste").scrollIntoView({ behavior: "instant" })`);
    await settle();
    await screenshot(tab, join(outDir, `${name}-teste.png`));
    const groups = () => run(`[...document.querySelectorAll(".grupo b")].map((b) => Number(b.textContent)).join()`);
    const ask = async (i) => {
      await run(`document.querySelectorAll("#perguntas button")[${i}].click()`);
      await settle();
      return [await text("#numero"), await groups()].join(" ");
    };
    const share = (k, n) => `${Math.round((100 * k) / n)}%`;
    const base = data.test.answers.filter((a) => a.reason?.origem === "base").length;
    check(`${name}: uma marca por frase`, (await run(`document.querySelectorAll("#marcas .marca").length`)) === known.length, `${known.length}`);
    const expected = [
      `${share(summary.certa, summary.total)} ${summary.certa},${summary.inconclusiva},${summary.errada}`,
      `${share(summary.certa, summary.certa + summary.errada)} ${summary.certa},${summary.errada},${summary.inconclusiva}`,
      `${share(memory.certa, memory.total)} ${memory.certa},${memory.inconclusiva},${memory.errada}`,
      `${summary.errada} ${summary.errada - base},${base}`,
    ];
    for (const [i, want] of expected.entries()) {
      const got = await ask(i);
      check(`${name}: pergunta ${i + 1} com os números de eval/`, got === want, got);
    }
    await screenshot(tab, join(outDir, `${name}-erros.png`));
    await run(`document.querySelectorAll("#perguntas button")[0].click()`);
    const mismatched = await run(`(() => { const bad = []; for (const m of document.querySelectorAll("#marcas .marca")) { m.click(); if (document.querySelector(".afirmacao").textContent !== m.textContent || document.documentElement.scrollWidth > innerWidth) bad.push(m.textContent); } return bad; })()`);
    check(`${name}: clicar em cada marca abre a frase dela`, mismatched.length === 0, mismatched.slice(0, 2).join("; "));
    await run(`document.querySelector("#marcas .escolhida").focus()`);
    const from = await text(".afirmacao");
    await tab.send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
    check(`${name}: as setas do teclado andam pelas marcas`, (await text(".afirmacao")) !== from);

    /* O painel de verdade */
    await run(`document.getElementById("painel").scrollIntoView({ behavior: "instant", block: "center" })`);
    const last = reports.at(-1);
    check(`${name}: o painel da extensão mostra a página escolhida`, await until(inPanel(`document.querySelectorAll(".claims > .claim").length === ${last.claims.length}`)));
    await run(inPanel(`document.querySelector("[data-locate='1']").click()`));
    check(`${name}: "Mostrar na página" marca o trecho certo`, await until(`document.querySelector("#janela-trechos .marcado")?.textContent === ${JSON.stringify(last.claims[1].quote)}`));
    await screenshot(tab, join(outDir, `${name}-painel.png`));
    check(`${name}: painel sem rolagem lateral`, await run(inPanel("document.documentElement.scrollWidth <= document.documentElement.clientWidth")));
    await browser.send("Target.closeTarget", { targetId: tab.targetId });
  }
  check("sem erro no console e sem pedido a outros sites", problems.length === 0, [...new Set(problems)].slice(0, 3).join("; "));
} finally {
  await browser.close();
  server.close();
}
console.log(`\nImagens em ${outDir}`);
process.exit(failed ? 1 : 0);
