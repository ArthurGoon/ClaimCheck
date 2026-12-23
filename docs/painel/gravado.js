// No lugar da extensão: responde às chamadas chrome.* do painel com os resultados gravados.
// O painel (sidepanel.js) é o mesmo arquivo da extensão.
import dados from "../dados.js";

const params = new URLSearchParams(location.search);
const tabId = Number(params.get("tab")) || 1;
const report = dados.pages.reports[tabId - 1];
const tab = { id: tabId, url: report.url, title: report.title };
const saved = { ...report, tabId };
const listeners = () => {
  const all = [];
  return { addListener: (fn) => all.push(fn), emit: (value) => all.forEach((fn) => fn(value)) };
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Repete as etapas da verificação, com pausas curtas no lugar do tempo real. */
async function replay(port) {
  const send = async (ms, message) => {
    await wait(ms);
    if (port.open) port.onMessage.emit(message);
  };
  const progress = (ms, step, extra = {}) => send(ms, { type: "progress", step, ...extra });
  const { charCount, totalChars, truncated } = report.meta;
  await progress(100, "read");
  await progress(500, "page", { title: report.title, chars: charCount, totalChars, truncated });
  await progress(900, "claims", { claims: report.claims.map((c) => ({ text: c.claim })) });
  for (const [index, result] of report.claims.entries()) {
    await progress(150, "claim", { index, stage: "search" });
    await progress(300, "claim", { index, stage: "judge" });
    await progress(350, "result", { index, result });
  }
  await send(300, { type: "done", report: saved });
}

window.chrome = {
  storage: {
    local: { get: async () => ({ llmProvider: "anthropic", llmKeys: { anthropic: "gravado" } }) },
    session: { get: async (key) => (params.has("pronto") ? { [key]: saved } : {}) },
  },
  tabs: { get: async () => tab },
  runtime: {
    connect: () => {
      const port = { open: true, onMessage: listeners(), onDisconnect: listeners(), disconnect: () => (port.open = false) };
      port.postMessage = ({ type }) => type === "start" && replay(port);
      return port;
    },
    sendMessage: (message, reply) => {
      const index = report.claims.findIndex((c) => c.quote === message.quote);
      parent.postMessage({ type: "destacar", index }, location.origin);
      reply({ found: index >= 0 });
    },
  },
};

if (params.has("rodar")) addEventListener("load", () => setTimeout(() => document.getElementById("verify-btn")?.click(), 250));
