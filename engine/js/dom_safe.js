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
