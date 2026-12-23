import { test } from "node:test";
import assert from "node:assert/strict";
import { searchBrave, searchTavily } from "../lib/search/web.js";
import { searchWikipedia } from "../lib/search/wikipedia.js";
import { gatherEvidence, guessLanguage, readPage } from "../lib/search/index.js";
import { checkClaim } from "../lib/pipeline.js";
import { mockFetch, noSleep, jsonResponse, textResponse } from "./helpers.mjs";

const article = (title, extract) => () => jsonResponse({ query: { pages: [{ title, extract }] } });

test("searchWikipedia lê o artigo inteiro e fica com o trecho ligado à afirmação", async () => {
  const filler = Array.from({ length: 40 }, (_, i) => `The wall section number ${i} was inspected by several officers.`).join(" ");
  const fetchImpl = mockFetch([
    [/list=search/, () => jsonResponse({ query: { search: [{ title: "Berlin Wall", snippet: "a guarded barrier" }] } })],
    [
      /prop=extracts/,
      article("Berlin Wall", `The Berlin Wall was a guarded concrete barrier.\n\n== History ==\n${filler}\nThe border opened in November 1989 after weeks of protests.`),
    ],
  ]);
  const out = await searchWikipedia("Berlin Wall 1989", { claim: "The Berlin Wall fell in 1989.", lang: "en", fetchImpl, sleep: noSleep });
  assert.equal(out.length, 1);
  assert.equal(out[0].url, "https://en.wikipedia.org/wiki/Berlin_Wall");
  assert.ok(out[0].text.startsWith("The Berlin Wall was a guarded concrete barrier."));
  assert.match(out[0].text, /opened in November 1989/);
  assert.doesNotMatch(out[0].text, /== History ==/);
  assert.equal(out[0].provider, "wikipedia-en");
  assert.ok(fetchImpl.calls[0].init.headers["Api-User-Agent"].startsWith("ClaimCheck"));
});

test("searchWikipedia busca também pelo nome próprio e não repete artigo", async () => {
  const fetchImpl = mockFetch([
    [
      /list=search/,
      (url) =>
        jsonResponse({
          query: {
            search: url.includes("career")
              ? [{ title: "Hip hop", snippet: "a" }, { title: "Ice-T", snippet: "b" }]
              : [{ title: "Ice-T", snippet: "b" }],
          },
        }),
    ],
    [/prop=extracts/, article("x", "")],
  ]);
  const out = await searchWikipedia("Ice-T began career 1984", {
    claim: "Ice-T began his career as a rapper in 1984.",
    fetchImpl,
    sleep: noSleep,
  });
  assert.deepEqual(out.map((r) => r.title), ["Ice-T (Wikipedia EN)", "Hip hop (Wikipedia EN)"]);
});

test("searchWikipedia usa o trecho da busca se o artigo não puder ser lido", async () => {
  const fetchImpl = mockFetch([
    [/list=search/, () => jsonResponse({ query: { search: [{ title: "Berlin Wall", snippet: 'The <span class="searchmatch">wall</span> fell in 1989' }] } })],
    [/prop=extracts/, () => new Response("erro", { status: 500 })],
  ]);
  const out = await searchWikipedia("Berlin Wall 1989", { lang: "en", fetchImpl, sleep: noSleep });
  assert.equal(out[0].text, "The wall fell in 1989");
});

test("searchWikipedia tenta consulta mais curta quando não acha nada", async () => {
  const fetchImpl = mockFetch([
    [/list=search/, (url) => jsonResponse({ query: { search: url.includes("muito") ? [] : [{ title: "A", snippet: "a" }] } })],
    [/prop=extracts/, () => jsonResponse({ query: { pages: [] } })],
  ]);
  const out = await searchWikipedia("um dois três quatro muito longo", { lang: "pt", fetchImpl, sleep: noSleep });
  assert.equal(out.length, 1);
  assert.equal(fetchImpl.calls.filter((c) => c.url.includes("list=search")).length, 2);
});

test("searchBrave usa X-Subscription-Token e mapeia web.results", async () => {
  const fetchImpl = mockFetch([
    [
      /api\.search\.brave\.com/,
      () => jsonResponse({ web: { results: [{ title: "T <b>x</b>", url: "https://a.com", description: "desc", extra_snippets: ["mais"] }] } }),
    ],
  ]);
  const out = await searchBrave("q", { apiKey: "bk", fetchImpl, sleep: noSleep });
  assert.equal(fetchImpl.calls[0].init.headers["X-Subscription-Token"], "bk");
  assert.deepEqual(out, [{ title: "T x", url: "https://a.com", text: "desc … mais", provider: "brave" }]);
});

test("searchTavily faz POST com Bearer e mapeia results", async () => {
  const fetchImpl = mockFetch([[/api\.tavily\.com\/search/, () => jsonResponse({ results: [{ title: "T", url: "https://b.com", content: "c", score: 0.9 }] })]]);
  const out = await searchTavily("q", { apiKey: "tk", fetchImpl, sleep: noSleep });
  assert.equal(fetchImpl.calls[0].init.method, "POST");
  assert.equal(fetchImpl.calls[0].init.headers.Authorization, "Bearer tk");
  assert.equal(fetchImpl.calls[0].body.query, "q");
  assert.deepEqual(out, [{ title: "T", url: "https://b.com", text: "c", provider: "tavily" }]);
});

test("guessLanguage diferencia PT e EN", () => {
  assert.equal(guessLanguage("O Brasil não ganhou a Copa de 2002 na Alemanha."), "pt");
  assert.equal(guessLanguage("The Berlin Wall fell in 1989 and was demolished."), "en");
});

test("gatherEvidence segue com a Wikipedia quando a busca web dá 429", async () => {
  const fetchImpl = mockFetch([
    [/list=search/, () => jsonResponse({ query: { search: [{ title: "Berlin Wall", snippet: "The Berlin Wall fell in 1989" }] } })],
    [/prop=extracts/, () => jsonResponse({ query: { pages: [{ title: "Berlin Wall", extract: "The Berlin Wall fell on 9 November 1989." }] } })],
    [/api\.search\.brave\.com/, () => jsonResponse({ message: "rate limited" }, 429)],
  ]);
  const out = await gatherEvidence({
    claim: "The Berlin Wall fell in 1989.",
    search: { provider: "brave", apiKey: "bk" },
    deps: { fetchImpl, sleep: noSleep },
  });
  assert.equal(out.evidence.length, 1);
  assert.equal(out.evidence[0].id, "E1");
  assert.equal(out.evidence[0].provider, "wikipedia-en");
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /Brave: o limite de buscas/);
});

test("gatherEvidence lê a página do melhor resultado web e anexa o trecho relevante", async () => {
  const page =
    "<html><nav>Menu</nav><p>Notícias de hoje sobre muitas coisas diferentes.</p><p>The Berlin Wall fell on 9 November 1989 after weeks of protests.</p></html>";
  const fetchImpl = mockFetch([
    [/wikipedia\.org/, () => jsonResponse({ query: { search: [] } })],
    [/api\.tavily\.com/, () => jsonResponse({ results: [{ title: "Berlin Wall fell", url: "https://news.example.com/wall", content: "The wall fell in 1989." }] })],
    [/news\.example\.com/, () => textResponse(page)],
  ]);
  const out = await gatherEvidence({
    claim: "The Berlin Wall fell in 1989.",
    search: { provider: "tavily", apiKey: "tk" },
    deps: { fetchImpl, sleep: noSleep },
  });
  assert.equal(out.evidence.length, 1);
  assert.equal(out.evidence[0].fetched, true);
  assert.ok(out.evidence[0].text.includes("9 November 1989"));
  assert.ok(!out.evidence[0].text.includes("Menu"));
});

test("chave de busca recusada vira aviso legível, não erro", async () => {
  const fetchImpl = mockFetch([
    [/wikipedia\.org/, () => jsonResponse({ query: { search: [] } })],
    [/api\.tavily\.com/, () => jsonResponse({ detail: "invalid key" }, 401)],
  ]);
  const out = await gatherEvidence({ claim: "The Berlin Wall fell in 1989.", search: { provider: "tavily", apiKey: "x" }, deps: { fetchImpl, sleep: noSleep } });
  assert.deepEqual(out.evidence, []);
  assert.deepEqual(out.warnings, ["Tavily: a chave foi recusada"]);
});

test("claim em espanhol também consulta a Wikipedia ES", async () => {
  const fetchImpl = mockFetch([[/wikipedia\.org/, () => jsonResponse({ query: { search: [] } })]]);
  await gatherEvidence({ claim: "El Muro de Berlín cayó en 1989.", lang: "es", search: { provider: "wikipedia" }, deps: { fetchImpl, sleep: noSleep } });
  assert.ok(fetchImpl.calls.some((c) => c.url.startsWith("https://es.wikipedia.org/")));
  assert.ok(fetchImpl.calls.some((c) => c.url.startsWith("https://en.wikipedia.org/")));
});

test("cancelamento interrompe a busca em vez de virar aviso", async () => {
  const controller = new AbortController();
  controller.abort();
  const fetchImpl = mockFetch([[/wikipedia\.org/, () => jsonResponse({ query: { search: [] } })]]);
  await assert.rejects(
    gatherEvidence({ claim: "The Berlin Wall fell in 1989.", search: {}, deps: { fetchImpl, sleep: noSleep, signal: controller.signal } }),
    (err) => err.name === "AbortedError"
  );
  assert.equal(fetchImpl.calls.length, 0);
});

test("gatherEvidence não quebra quando tudo falha (timeout/rede)", async () => {
  const fetchImpl = async () => {
    throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
  };
  const out = await gatherEvidence({
    claim: "Qualquer afirmação sobre algo.",
    search: { provider: "brave", apiKey: "bk" },
    deps: { fetchImpl, sleep: noSleep },
  });
  assert.deepEqual(out.evidence, []);
  assert.ok(out.warnings.length >= 2);
});

test("a própria página checada não entra como evidência", async () => {
  const fetchImpl = mockFetch([
    [
      /list=search/,
      () => jsonResponse({ query: { search: [{ title: "Brasília", snippet: "Brasília foi inaugurada em 1960" }, { title: "Juscelino Kubitschek", snippet: "inaugurou Brasília em 1960" }] } }),
    ],
    [/prop=extracts/, () => jsonResponse({ query: { pages: [] } })],
  ]);
  const out = await gatherEvidence({
    claim: "Brasília foi inaugurada em 1960.",
    lang: "pt",
    search: { provider: "wikipedia" },
    excludeUrls: ["https://pt.m.wikipedia.org/wiki/Bras%C3%ADlia#Hist%C3%B3ria"],
    deps: { fetchImpl, sleep: noSleep },
  });
  assert.ok(out.evidence.length > 0);
  const urls = out.evidence.map((e) => e.url);
  assert.ok(!urls.includes("https://pt.wikipedia.org/wiki/Bras%C3%ADlia"), urls.join(" "));
  assert.ok(urls.includes("https://en.wikipedia.org/wiki/Bras%C3%ADlia"), "outra edição da Wikipedia continua valendo");
});

test("wikipedia: afirmações sobre o mesmo assunto reaproveitam os pedidos, no máximo 4 ao mesmo tempo", async () => {
  let running = 0;
  let peak = 0;
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    running -= 1;
    const search = [1, 2, 3].map((n) => ({ title: `Berlin Wall ${n}`, snippet: "wall" }));
    return jsonResponse({ query: { search, pages: [{ extract: "The Berlin Wall fell in 1989." }] } });
  };
  const search = () => searchWikipedia("berlin wall fell 1989", { claim: "The Berlin Wall fell in 1989.", fetchImpl, sleep: noSleep });
  const [first, second] = await Promise.all([search(), search()]);
  assert.deepEqual(first, second);
  assert.equal(new Set(urls).size, urls.length, "nenhum pedido repetido");
  assert.ok(peak <= 4, `pico de ${peak}`);
});

test("wikipedia: pedido que falhou não fica guardado", async () => {
  let failing = true;
  const fetchImpl = async () => (failing ? jsonResponse({}, 400) : jsonResponse({ query: { search: [], pages: [] } }));
  await assert.rejects(searchWikipedia("berlin wall", { fetchImpl, sleep: noSleep }));
  failing = false;
  assert.deepEqual(await searchWikipedia("berlin wall", { fetchImpl, sleep: noSleep }), []);
});

test("readPage não manda cookies e não lê endereço de rede interna, nem por redirecionamento", async () => {
  const page = "<p>Configuração do roteador da casa, com a senha do wifi.</p>";
  const redirected = () => Object.defineProperty(textResponse(page), "url", { value: "http://192.168.0.1/admin" });
  const fetchImpl = mockFetch([[/redireciona/, redirected], [/./, () => textResponse(page)]]);
  for (const url of ["http://192.168.0.1/", "http://localhost:3000/", "http://[::1]/", "http://roteador/", "http://nas.local/"]) {
    assert.equal(await readPage(url, { fetchImpl, sleep: noSleep }), "", url);
  }
  assert.equal(fetchImpl.calls.length, 0);
  assert.equal(await readPage("https://redireciona.com/", { fetchImpl, sleep: noSleep }), "");
  assert.match(await readPage("https://exemplo.com/", { fetchImpl, sleep: noSleep }), /roteador/);
  assert.equal(fetchImpl.calls.at(-1).init.credentials, "omit");
});

test("readPage para de baixar uma página enorme", async () => {
  let sent = 0;
  const chunk = new TextEncoder().encode("<p>texto da página com algum conteúdo.</p>".repeat(2500));
  const endless = new ReadableStream({ pull: (c) => { sent += chunk.length; c.enqueue(chunk); } });
  const fetchImpl = async () => new Response(endless, { headers: { "content-type": "text/html" } });
  assert.ok((await readPage("https://exemplo.com/", { fetchImpl, sleep: noSleep })).length > 1000);
  assert.ok(sent < 3_000_000, `${sent} bytes`);
});

const BUSY = { error: { code: "cirrussearch-too-busy-error", info: "Search is currently too busy." } };

test("wikipedia: busca sobrecarregada, que responde 200 com erro, é tentada de novo", async () => {
  const fetchImpl = mockFetch([
    [/list=search/, (_u, _i, index) => jsonResponse(index < 2 ? BUSY : { query: { search: [{ title: "Dodo", snippet: "extinct bird" }] } })],
    [/prop=extracts/, article("Dodo", "The dodo is an extinct flightless bird from Mauritius.")],
  ]);
  const { evidence, warnings } = await gatherEvidence({ claim: "The Dodo is extinct.", lang: "en", deps: { fetchImpl, sleep: noSleep } });
  assert.equal(evidence.length, 1);
  assert.deepEqual(warnings, []);
});

test("wikipedia: falha da busca vira aviso e não se passa por falta de fontes", async () => {
  const fetchImpl = mockFetch([[/list=search/, () => jsonResponse(BUSY)]]);
  const settings = { llmProvider: "openai", llmApiKey: "k", searchProvider: "wikipedia" };
  const out = await checkClaim({ claim: "The Dodo is extinct.", lang: "en", settings, deps: { fetchImpl, sleep: noSleep } });
  assert.equal(out.verdict, "not_enough_evidence");
  assert.match(out.explanation, /busca falhou/);
  assert.equal(out.warnings.length, 1);
});
