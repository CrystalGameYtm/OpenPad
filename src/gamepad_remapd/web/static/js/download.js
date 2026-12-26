// @ts-check
/* Offers a text as a file to save. */
import { h } from './dom.js';

/**
 * @param {string} name file name
 * @param {string} text
 */
export function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
}
