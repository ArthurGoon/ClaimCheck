// Wikipedia via API oficial (MediaWiki Action API): acha os artigos e lê os trechos ligados à afirmação.
import { defaultSleep, fetchWithRetry, HttpError, throwIfAborted } from "../http.js";
import { entityQueries, selectPassages, stripTags } from "../evidence.js";

const USER_AGENT = "ClaimCheck/1.0 (https://github.com/ArthurGoon/ClaimCheck)";
const MAX_PAGES = 5;
const INTRO_CHARS = 350;
const PASSAGE_CHARS = 1100;
const MAX_PARALLEL = 4;
const CACHE_SIZE = 80;
const BUSY_RETRIES = 3;

// As afirmações de uma página costumam citar os mesmos artigos. Cada pedido é feito uma vez e poucos vão
// ao mesmo tempo, para não estourar o limite da Wikipedia. O estado é separado por fetchImpl.
const states = new WeakMap();

function getJson(url, headers, http) {
  const key = http.fetchImpl || globalThis.fetch;
  if (!states.has(key)) states.set(key, { cache: new Map(), waiting: [], running: 0 });
  const state = states.get(key);
  if (!state.cache.has(url)) {
    const request = inTurn(state, () => requestJson(url, headers, http));
    state.cache.set(url, request);
    request.catch(() => state.cache.delete(url));
    if (state.cache.size > CACHE_SIZE) state.cache.delete(state.cache.keys().next().value);
  }
  return state.cache.get(url);
}

/** Com a busca sobrecarregada, a Wikipedia devolve o erro dentro de uma resposta 200. Espera e tenta de novo. */
async function requestJson(url, headers, http) {
  for (let attempt = 0; ; attempt += 1) {
    const data = await (await fetchWithRetry(url, { headers }, http)).json();
    if (!data?.error) return data;
    if (attempt === BUSY_RETRIES) throw new HttpError(`Wikipedia: ${data.error.code}`, { status: 503, url });
    await (http.sleep || defaultSleep)(1500 * 2 ** attempt);
    throwIfAborted(http.signal);
  }
}

async function inTurn(state, task) {
  if (state.running >= MAX_PARALLEL) await new Promise((resolve) => state.waiting.push(resolve));
  else state.running += 1;
  try {
    return await task();
  } finally {
    const next = state.waiting.shift();
    if (next) next();
    else state.running -= 1;
  }
}

/**
 * @param {string} query              palavras-chave da afirmação
 * @param {object} [options]
 * @param {string} [options.claim]    afirmação completa: define os trechos escolhidos dentro de cada artigo
 */
export async function searchWikipedia(
  query,
  { claim = "", lang = "en", limit = 3, fetchImpl, sleep, signal, timeoutMs = 10_000 } = {}
) {
  const base = `https://${lang}.wikipedia.org/w/api.php`;
  const http = { fetchImpl, sleep, signal, timeoutMs, retries: 2 };
  // A Wikipedia pede um User-Agent identificável. No navegador o header User-Agent
  // não pode ser trocado, então mandamos também o Api-User-Agent.
  const headers = { "Api-User-Agent": USER_AGENT, "User-Agent": USER_AGENT };

  // A frase inteira acha o artigo que cita o fato; os nomes próprios acham os artigos do assunto.
  const [subject, second] = entityQueries(claim);
  const searches = await Promise.allSettled([
    subject ? runSearch(base, subject, 2, headers, http) : [],
    second ? runSearch(base, second, 1, headers, http) : [],
    runSearch(base, query, limit, headers, http),
  ]);
  throwIfAborted(signal);
  let hits = mergeHits(searches.map((s) => s.value || []));
  // Falha não é o mesmo que não achar nada: sem nenhum resultado, o erro precisa aparecer.
  const failed = searches.find((s) => s.status === "rejected");
  if (!hits.length && failed) throw failed.reason;
  if (!hits.length) {
    const shorter = query.split(/\s+/).slice(0, 4).join(" ");
    if (shorter !== query) hits = await runSearch(base, shorter, limit, headers, http);
  }

  return Promise.all(
    hits.map(async (hit) => {
      const article = await fetchArticle(base, hit.title, headers, http);
      const intro = article.slice(0, INTRO_CHARS);
      const passages = selectPassages(article.slice(INTRO_CHARS), claim || query, PASSAGE_CHARS);
      return {
        title: `${hit.title} (Wikipedia ${lang.toUpperCase()})`,
        url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, "_"))}`,
        text: [intro, passages || stripTags(hit.snippet)].filter(Boolean).join(" … "),
        provider: `wikipedia-${lang}`,
      };
    })
  );
}

function mergeHits(lists) {
  const byTitle = new Map();
  for (const hit of lists.flat()) if (!byTitle.has(hit.title)) byTitle.set(hit.title, hit);
  return [...byTitle.values()].slice(0, MAX_PAGES);
}

async function runSearch(base, query, limit, headers, http) {
  const params = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: query,
    srlimit: String(limit),
    srprop: "snippet",
    format: "json",
    formatversion: "2",
    origin: "*",
  });
  const data = await getJson(`${base}?${params}`, headers, http);
  return Array.isArray(data?.query?.search) ? data.query.search : [];
}

/** Texto do artigo inteiro, sem os títulos de seção. Em caso de falha devolve "" e fica só o trecho da busca. */
async function fetchArticle(base, title, headers, http) {
  const params = new URLSearchParams({
    action: "query",
    prop: "extracts",
    explaintext: "1",
    titles: title,
    redirects: "1",
    format: "json",
    formatversion: "2",
    origin: "*",
  });
  try {
    const data = await getJson(`${base}?${params}`, headers, http);
    return String(data?.query?.pages?.[0]?.extract || "")
      .replace(/^=+.*=+\s*$/gm, "")
      .replace(/[ \t]+/g, " ")
      .replace(/\s*\n\s*/g, "\n")
      .trim();
  } catch (_) {
    return "";
  }
}
