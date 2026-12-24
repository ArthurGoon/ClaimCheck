// O que as três cenas da página usam: criar elementos, marca-texto, nomes e formas dos vereditos.
export const $ = (id) => document.getElementById(id);

export const el = (tag, props = {}, ...children) => {
  const { data, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  Object.assign(node.dataset, data);
  node.append(...children);
  return node;
};

const SVG = "http://www.w3.org/2000/svg";
export const svg = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};

export const VERDICTS = {
  supported: { label: "Confirmada", shape: "M4 13l5 5L20 6" },
  refuted: { label: "Refutada", shape: "M5 5l14 14M19 5L5 19" },
  not_enough_evidence: { label: "Inconclusiva", shape: "M7.5 8.5a4.5 4.5 0 1 1 6.2 4.2c-1.1.5-1.7 1.3-1.7 2.6M12 19.6v.4" },
};

/** Desenho do veredito: certo, xis ou interrogação. A forma vem sempre junto da palavra ou de um nome para leitor de tela. */
export const verdictIcon = (verdict) =>
  svg("svg", { viewBox: "0 0 24 24", class: "forma", "aria-hidden": "true" }, svg("path", { d: VERDICTS[verdict].shape, fill: "none", stroke: "currentColor", "stroke-width": 3.4, "stroke-linecap": "round", "stroke-linejoin": "round" }));

const still = matchMedia("(prefers-reduced-motion: reduce)");
export const reduced = () => still.matches;

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Título da fonte sem o sufixo da extensão, e o idioma dela. */
export const sourceName = (title) => title.replace(/ \(Wikipedia \w+\)$/, "");
export const sourceLang = (url) => new URL(url).hostname.split(".")[0];

/** Animação que já nasce no primeiro quadro, mesmo com atraso. */
export const enter = (node, frames, duration, { delay = 0, easing = "cubic-bezier(.2,.7,.2,1)" } = {}) => node.animate(frames, { delay, duration, easing, fill: "backwards" });

/** Espera o que ainda estiver se movendo dentro dos elementos, mesmo com a página ocupada. */
export const settled = (nodes) => Promise.all(nodes.flatMap((node) => node.getAnimations({ subtree: true })).map((a) => a.finished.catch(() => {})));

/** Um retângulo por linha de texto dentro do elemento. */
function lines(node, box) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const rows = [];
  for (const r of range.getClientRects()) {
    if (r.width < 2) continue;
    const last = rows.at(-1);
    if (last && Math.abs(last.top - r.top) < r.height / 2) {
      last.right = Math.max(last.right, r.right);
      last.left = Math.min(last.left, r.left);
    } else rows.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  }
  return rows.map((r) => ({ x: r.left - box.left, y: r.top - box.top, w: r.right - r.left, h: r.bottom - r.top }));
}

/** Variação fixa por posição, para a tinta não tremer quando a tela muda de tamanho. */
const jitter = (seed) => (Math.sin(seed * 127.1) * 43758.5453) % 1;

/**
 * Passa o marca-texto por baixo do texto, linha por linha, como a mão faria.
 * Devolve o tempo total em ms. Com `ms` igual a 0 a tinta aparece pronta.
 */
export function highlight(node, ms = 0) {
  node.querySelector(":scope > .tinta")?.remove();
  const box = node.getBoundingClientRect();
  const rows = lines(node, box);
  const total = rows.reduce((sum, r) => sum + r.w, 0);
  const layer = svg("svg", { class: "tinta", "aria-hidden": "true", width: box.width, height: box.height });
  let begin = 0;
  rows.forEach(({ x, y, w, h }, i) => {
    const j = (n) => jitter(i * 7 + n + w) * h * 0.06;
    const [l, r, t, b] = [x - h * 0.16, x + w + h * 0.16, y + h * 0.08, y + h * 0.95];
    const path = svg("path", {
      d: `M${l + j(1)} ${t + j(2) + h * 0.05}Q${(l + r) / 2} ${t + j(3)} ${r + j(4)} ${t - h * 0.02 + j(5)}L${r - h * 0.1 + j(6)} ${b + j(7) - h * 0.03}Q${(l + r) / 2} ${b + j(8)} ${l + h * 0.08 + j(9)} ${b + h * 0.03}Z`,
    });
    layer.append(path);
    const duration = (ms * w) / total;
    if (ms) {
      path.style.transformOrigin = `${l}px 0`;
      path.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration, delay: begin, easing: "cubic-bezier(.35,.1,.45,1)", fill: "backwards" });
    }
    begin += duration;
  });
  node.prepend(layer);
  return ms;
}

/** Circula um pedaço curto do texto à caneta, com a ponta passando do começo. */
export function circle(node, ms = 0) {
  node.querySelector(":scope > .caneta")?.remove();
  const [w, h] = [node.offsetWidth, node.offsetHeight];
  const [rx, ry] = [w / 2 + h * 0.17, h * 0.6];
  const [cx, cy] = [w / 2, h / 2];
  const point = (angle, k) => `${cx + Math.cos(angle) * rx * k} ${cy + Math.sin(angle) * ry * k}`;
  const steps = 26;
  const points = Array.from({ length: steps + 1 }, (_, i) => point(-2.2 + (i / steps) * Math.PI * 2.16, 0.95 + (i / steps) * 0.12 + Math.sin(i * 1.7) * 0.012));
  const path = svg("path", { d: `M${points.join("L")}`, pathLength: 1 });
  node.append(svg("svg", { class: "caneta", "aria-hidden": "true", width: w, height: h }, path));
  if (ms) enter(path, [{ strokeDasharray: "1", strokeDashoffset: 1 }, { strokeDasharray: "1", strokeDashoffset: 0 }], ms, { easing: "ease-in-out" });
  return node;
}
