// @ts-check
/* Buttons tab: the overview table and the selection of an input.
 * The diagram, the chips under it and the table all select the same input, so one editor serves them. */
import { guard } from './api.js';
import { defaultTarget, targetText } from './button-targets.js';
import { queuePatch } from './data.js';
import { $, h } from './dom.js';
import { renderInputEditor } from './input-editor.js';
import { KEY_TARGETS, S, TARGETS, curDev } from './state.js';
import { renderTab } from './tabs.js';

/** Select an input anywhere in the UI and show its editor. */
export function selectInput(/** @type {string} */ name) {
  const device = curDev();
  if (!device || !device.inputs || !device.inputs.some((input) => input[1] === name)) return;
  S.sel = name;
  S.dirty = true;
  if (S.tab !== 'buttons' && device.open && !device.sniff_only && S.profile) S.tab = 'buttons';
  renderTab();
  $('#detail')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** The last column: macro (▶) or turbo (⚡). */
function extraText(/** @type {string} */ name) {
  const macro = (S.profile.macros || {})[name];
  if (macro) return `▶ ${macro.mode}`;
  const hz = (S.profile.turbo || {})[name];
  return hz ? `⚡ ${hz}` : '';
}

function inputRow(/** @type {Device} */ device, /** @type {string} */ name) {
  const selectByButton = (/** @type {Event} */ event) => {
    event.stopPropagation();
    selectInput(name);
  };
  return h(
    'tr',
    { 'data-n': name, class: name === S.sel ? 'sel' : '', onclick: () => selectInput(name) },
    h(
      'td',
      { class: 'hex' },
      h('button', { type: 'button', class: 'link', 'aria-pressed': name === S.sel, onclick: selectByButton }, name),
    ),
    h('td', { class: 'muted' }, defaultTarget(device, name) || '—'),
    h('td', { class: 'cur' }, targetText(S.profile.button_map || {}, name) || '—'),
    h('td', { class: 'muted' }, extraText(name)),
  );
}

function inputTable(/** @type {Device} */ device) {
  const headings = [tx('btn.col_in'), tx('btn.col_def'), tx('btn.col_target'), tx('btn.col_turbo')];
  return h(
    'table',
    {},
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        headings.map((text) => h('th', {}, text)),
      ),
    ),
    h(
      'tbody',
      {},
      (device.inputs || []).map(([, name]) => inputRow(device, name)),
    ),
  );
}

const resetAll = guard(async () => {
  if (!confirm(tx('btn.reset_all_confirm'))) return;
  const names = Object.keys(S.profile.button_map || {});
  queuePatch({ button_map: Object.fromEntries(names.map((name) => [name, null])) });
  setTimeout(renderTab, 200); // after the debounced patch has been applied
});

export function renderButtons(/** @type {HTMLElement} */ panel, /** @type {Device} */ device) {
  const suggestions = TARGETS.concat(KEY_TARGETS).map((target) => h('option', { value: target }));
  panel.replaceChildren(
    h('p', { class: 'muted' }, tx('btn.help')),
    h('datalist', { id: 'targets' }, suggestions),
    renderInputEditor(device),
    inputTable(device),
    h('div', { class: 'inline' }, h('button', { onclick: resetAll }, tx('btn.reset_all'))),
  );
}
