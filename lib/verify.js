// Veredito por claim: chama o LLM com as evidências e pós-processa a resposta
// para que o veredito aponte só para fontes e trechos que realmente foram mostrados.

import { completeJSON } from "./llm.js";
import { VERIFY_SYSTEM_PROMPT, buildVerifyPrompt } from "./prompts.js";
import { VERDICT_SCHEMA, VERDICTS } from "./schemas.js";

const VERDICT_SYNONYMS = {
  supported: "supported",
  support: "supported",
  supports: "supported",
  true: "supported",
  correct: "supported",
  confirmed: "supported",
  verdadeiro: "supported",
  refuted: "refuted",
  refute: "refuted",
  false: "refuted",
  incorrect: "refuted",
  falso: "refuted",
  not_enough_evidence: "not_enough_evidence",
  "not enough evidence": "not_enough_evidence",
  "not-enough-evidence": "not_enough_evidence",
  nei: "not_enough_evidence",
  unverifiable: "not_enough_evidence",
  unknown: "not_enough_evidence",
  insufficient_evidence: "not_enough_evidence",
};

export const NO_CITATION_CONFIDENCE_CAP = 0.3;

/**
 * Corrige variações comuns antes da validação do schema:
 * rótulos sinônimos, confiança em 0 a 100, citações como string ou número.
 */
export function normalizeVerdictPayload(raw) {
  if (!raw || typeof raw !== "object") return raw;
  const out = { ...raw };

  if (typeof out.verdict === "string" || typeof out.verdict === "boolean") {
    const key = String(out.verdict).trim().toLowerCase();
    out.verdict = VERDICT_SYNONYMS[key] || VERDICT_SYNONYMS[key.replace(/\s+/g, "_")] || key;
  }

  let confidence = typeof out.confidence === "string" ? parseFloat(out.confidence) : out.confidence;
  if (typeof confidence === "number" && Number.isFinite(confidence)) {
    if (confidence > 1 && confidence <= 100) confidence /= 100;
    out.confidence = Math.max(0, Math.min(1, confidence));
  }

  if (typeof out.citations === "string") out.citations = out.citations.split(/[,\s]+/).filter(Boolean);
  if (Array.isArray(out.citations)) out.citations = out.citations.map((c) => String(c));
  if (out.explanation == null) out.explanation = "";
  if (out.quote == null) out.quote = "";
  return out;
}

/**
 * Transforma a resposta validada no resultado final:
 * - ids de citação inexistentes são descartados ("E9" quando só há E1..E4);
 * - "supported"/"refuted" sem citação válida, ou sem um trecho que exista mesmo nas evidências,
 *   vira "not_enough_evidence": o ClaimCheck não mostra veredito que o leitor não possa conferir.
 */
export function finalizeVerdict(raw, evidence) {
  const payload = normalizeVerdictPayload(raw) || {};
  let verdict = VERDICTS.includes(payload.verdict) ? payload.verdict : "not_enough_evidence";
  let confidence = Number.isFinite(payload.confidence) ? payload.confidence : 0.5;
  let explanation = String(payload.explanation || "").trim();
  const notes = [];

  const byId = new Map(evidence.map((e) => [e.id.toUpperCase(), e]));
  const seen = new Set();
  const citations = [];
  for (const rawId of payload.citations || []) {
    const id = String(rawId).trim().replace(/^\[|\]$/g, "").toUpperCase();
    const normalized = /^\d+$/.test(id) ? `E${id}` : id;
    const item = byId.get(normalized);
    if (!item || seen.has(normalized)) continue;
    seen.add(normalized);
    citations.push(asCitation(item));
  }

  let passage = null;
  if (verdict !== "not_enough_evidence") {
    const cited = evidence.filter((e) => seen.has(e.id.toUpperCase()));
    const source = findQuote(payload.quote, citations.length ? cited : []);
    if (source) passage = { text: cleanQuote(payload.quote), id: source.id };
    else {
      notes.push(`modelo respondeu "${verdict}" ${citations.length ? "sem um trecho que exista na fonte citada" : "sem citar evidência válida"}`);
      // A explicação do modelo defendia o veredito descartado e confundiria quem lê.
      explanation = "O modelo não apontou nas fontes um trecho que comprove a resposta.";
      verdict = "not_enough_evidence";
      confidence = Math.min(confidence, NO_CITATION_CONFIDENCE_CAP);
    }
  }

  return {
    verdict,
    confidence: Math.round(confidence * 100) / 100,
    explanation,
    passage,
    citations,
    notes,
  };
}

const asCitation = ({ id, title, url, domain, provider }) => ({ id, title, url, domain, provider });

const cleanQuote = (text) => String(text || "").replace(/\s+/g, " ").replace(/^["“'…. ]+|["”'… ]+$/g, "");
const lettersAndDigits = (text) => String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const MIN_QUOTE_LETTERS = 8;

/** Fonte que contém o trecho, sem contar espaços, aspas e pontuação. */
function findQuote(quote, evidence) {
  const needle = lettersAndDigits(quote);
  return needle.length >= MIN_QUOTE_LETTERS ? evidence.find((e) => lettersAndDigits(e.text).includes(needle)) : undefined;
}

/**
 * Verifica um claim já com evidências.
 * @returns {Promise<{verdict, confidence, explanation, passage, citations, notes}>}
 */
export async function verifyClaim({ claim, context = "", pageSummary = "", evidence, llm, deps = {} }) {
  const raw = await completeJSON({
    ...llm,
    ...deps,
    system: VERIFY_SYSTEM_PROMPT,
    user: buildVerifyPrompt({ claim, context, pageSummary, evidence }),
    schema: VERDICT_SCHEMA,
    schemaName: "verdict",
    normalize: normalizeVerdictPayload,
  });
  return finalizeVerdict(raw, evidence);
}
