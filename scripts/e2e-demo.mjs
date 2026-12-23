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
    const pick = (id, value, type = "change") => run(`(() => { const e = document.getElementById("${id}"); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event("${type}")); })()`);

    check(`${name}: abre com um resultado pronto`, await until(inPanel(`document.querySelectorAll(".claims > .claim").length === ${data.pages.reports[0].claims.length}`)));
    await run("document.fonts.ready.then(() => true)");
    await screenshot(tab, join(outDir, `${name}-inicio.png`));
    check(`${name}: sem rolagem lateral`, await run("document.documentElement.scrollWidth <= innerWidth") && (await run(inPanel("document.documentElement.scrollWidth <= document.documentElement.clientWidth"))));

    await run(inPanel(`document.querySelector("[data-locate='1']").click()`));
    check(`${name}: "Mostrar na página" marca o trecho certo`, await until(`document.querySelector("#trechos .marcado")?.textContent === ${JSON.stringify(data.pages.reports[0].claims[1].quote)}`));

    const index = width > 1000 ? 12 : 3;
    await pick("pagina", String(index));
    check(`${name}: trocar de página repete a verificação`, await until(inPanel(`!!document.querySelector(".stepper")`)));
    if (width > 1000) {
      check(`${name}: a repetição termina com as afirmações gravadas`, await until(inPanel(`document.querySelector(".summary") && [...document.querySelectorAll(".claims > .claim > .claim-text")].map((e) => e.textContent).join("|") === ${JSON.stringify(data.pages.reports[index].claims.map((c) => c.claim).join("|"))}`)));
    }

    check(`${name}: números do teste iguais aos de eval/`, (await run(`document.querySelector("#numeros").innerText`)).includes(`${data.test.summary.certa} de ${data.test.summary.certa + data.test.summary.errada}`));
    const wrong = known.filter((a) => a.outcome === "errada").length;
    check(`${name}: a lista abre nas divergências`, (await run(`document.getElementById("contagem").textContent`)).startsWith(`${wrong} `), `${wrong}`);
    await run(`document.querySelector("#lista summary")?.click()`);
    await run(`document.getElementById("t-teste").scrollIntoView({ behavior: "instant" })`);
    await screenshot(tab, join(outDir, `${name}-teste.png`));
    await run(`document.getElementById("t-lista").scrollIntoView({ behavior: "instant" })`);
    await screenshot(tab, join(outDir, `${name}-lista.png`));

    await run(`document.querySelector("#classes .parte.certa").click()`);
    const right = known.filter((a) => a.expected === "supported" && a.outcome === "certa").length;
    check(`${name}: clicar na barra filtra a lista`, (await run(`document.getElementById("contagem").textContent`)).startsWith(`${right} `), `${right}`);
    await pick("f-texto", "zzzz<b>", "input");
    check(`${name}: busca sem resultado avisa`, (await run(`document.getElementById("contagem").textContent`)).startsWith("Nenhuma"));
    await run(`document.getElementById("limpar").click()`);
    for (let i = 0; i < 10; i += 1) await run(`document.getElementById("mais").click()`);
    check(`${name}: "Mostrar mais" chega ao fim da lista`, await run(`document.querySelectorAll("#lista details").length === ${data.test.answers.length} && document.getElementById("mais").hidden`));
    await run(`document.querySelectorAll("#lista details").forEach((d) => (d.open = true))`);
    check(`${name}: tudo aberto, sem rolagem lateral`, await run("document.documentElement.scrollWidth <= innerWidth"));
    await browser.send("Target.closeTarget", { targetId: tab.targetId });
  }
  check("sem erro no console e sem pedido a outros sites", problems.length === 0, [...new Set(problems)].slice(0, 3).join("; "));
} finally {
  await browser.close();
  server.close();
}
console.log(`\nImagens em ${outDir}`);
process.exit(failed ? 1 : 0);
