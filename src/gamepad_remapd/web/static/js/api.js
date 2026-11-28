/* REST calls, toast messages and the error guard. */
import { $ } from './dom.js';

export async function api(method, path, body) {
  const r = await fetch(path, {
    method, headers: { 'X-Lang': I18N.state.lang, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  let j = null;
  try { j = JSON.parse(t); } catch { /* not JSON */ }
  if (!r.ok) throw new Error((j && j.error) || r.statusText);
  return j;
}
let toastTimer = null;

export function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg; t.className = bad ? 'bad' : ''; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 5000 : 1800);
}
export const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, true); } };
