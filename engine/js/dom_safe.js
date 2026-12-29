// Safe DOM builders: 100% textContent / createElement only.
const BLOCKED_ATTR_RE = /^on/i;
const SAFE_URL_RE = /^(https?:|\.\/|\.\.\/|\/|#)/i;

export function el(tag, attrs = null, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (BLOCKED_ATTR_RE.test(k)) continue;
      if ((k === "href" || k === "src") && !SAFE_URL_RE.test(String(v))) continue;
      if (k === "class") node.className = String(v);
      else if (k === "dataset" && typeof v === "object") {
        for (const [dk, dv] of Object.entries(v)) {
          if (dv !== null && dv !== undefined) node.dataset[dk] = String(dv);
        }
      } else if (v === true) node.setAttribute(k, "");
      else node.setAttribute(k, String(v));
    }
  }
  appendChildren(node, children);
  return node;
}

export function svgEl(tag, attrs = null, ...children) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false || BLOCKED_ATTR_RE.test(k)) continue;
      node.setAttribute(k, String(v));
    }
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(parent, children) {
  for (const ch of children) {
    if (ch === null || ch === undefined || ch === false) continue;
    if (Array.isArray(ch)) appendChildren(parent, ch);
    else if (ch instanceof Node) parent.appendChild(ch);
    else parent.appendChild(document.createTextNode(String(ch)));
  }
}

export function replace(parent, ...children) {
  parent.replaceChildren();
  appendChildren(parent, children);
  return parent;
}

// Parse safe inline **bold** and *italic* into real DOM Text/strong/em nodes only.
function parseInline(line) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0, m;
  while ((m = re.exec(line)) !== null) {
    if (m.index > last) out.push(document.createTextNode(line.slice(last, m.index)));
    const tok = m[0];
    if (tok.startsWith("**")) out.push(el("strong", null, tok.slice(2, -2)));
    else out.push(el("em", null, tok.slice(1, -1)));
    last = re.lastIndex;
  }
  if (last < line.length) out.push(document.createTextNode(line.slice(last)));
  return out;
}

export function richTextNodes(text) {
  const paras = String(text || "").split(/\n{2,}/);
  return paras.map((p) => {
    const lines = p.split("\n");
    const kids = [];
    lines.forEach((ln, idx) => {
      if (idx > 0) kids.push(el("br"));
      kids.push(...parseInline(ln));
    });
    return el("p", { class: "prose-p" }, ...kids);
  });
}
