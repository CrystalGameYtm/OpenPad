// @ts-check
/* REST calls, toast messages and the error guard. */
import { $ } from './dom.js';

/**
 * Calls the daemon. A body is sent as JSON; an error response becomes an Error with the daemon's message.
 * @param {string} method
 * @param {string} path
 * @param {unknown} [body]
 * @returns {Promise<any>} the parsed JSON, or null when the response is not JSON
 */
export async function api(method, path, body) {
  const hasBody = body !== undefined;
  /** @type {Record<string, string>} */
  const headers = { 'X-Lang': I18N.state.lang };
  if (hasBody) headers['Content-Type'] = 'application/json';

  const response = await fetch(path, { method, headers, body: hasBody ? JSON.stringify(body) : undefined });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  if (!response.ok) throw new Error((json && json.error) || response.statusText);
  return json;
}

let toastTimer = null;

/**
 * A short message at the bottom of the page; errors stay longer.
 * @param {string} message
 * @param {boolean} [bad]
 */
export function toast(message, bad) {
  const box = $('#toast');
  box.textContent = message;
  box.className = bad ? 'bad' : '';
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => {
      box.hidden = true;
    },
    bad ? 5000 : 1800,
  );
}

/**
 * Wraps an async handler so that its errors are shown as a toast instead of being lost.
 * @param {(...args: any[]) => unknown} fn
 */
export const guard =
  (fn) =>
  async (...args) => {
    try {
      return await fn(...args);
    } catch (error) {
      toast(error.message, true);
    }
  };
