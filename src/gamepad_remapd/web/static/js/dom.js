// @ts-check
/* DOM helpers: element builder h(), the $ selector. Device data never goes into innerHTML (strict CSP). */

/**
 * The first element that matches the selector.
 * @param {string} selector
 * @param {ParentNode} [root]
 * @returns {any}
 */
export const $ = (selector, root = document) => root.querySelector(selector);

/* replaceChildren without "null"/"false" in the DOM: nested arrays are flattened, empty values are skipped. */
const nativeReplaceChildren = Element.prototype.replaceChildren;
Element.prototype.replaceChildren = function (...children) {
  nativeReplaceChildren.apply(
    this,
    children.flat(Infinity).filter((child) => child != null && child !== false),
  );
};

/* CSP forbids the style attribute, so a "a:b;c:d" string is applied through CSSOM. */
function applyStyle(element, style) {
  for (const declaration of style.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon > 0) {
      element.style.setProperty(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
    }
  }
}

function setProperty(element, name, value) {
  if (name === 'class') element.className = value;
  else if (name === 'style' && typeof value === 'string') applyStyle(element, value);
  else if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
  else if (value === true) element.setAttribute(name, '');
  else if (value !== false && value != null) element.setAttribute(name, value);
}

/**
 * Builds an element: h('button', { class: 'primary', onclick: save }, 'Save').
 * Properties named on* are event listeners; false/null values and children are skipped.
 * @param {string} tag
 * @param {Record<string, any> | null} [props]
 * @param {...any} children nodes, text, or (nested) arrays of them
 * @returns {any}
 */
export function h(tag, props, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props || {})) setProperty(element, name, value);
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    element.append(child instanceof Node ? child : String(child));
  }
  return element;
}
