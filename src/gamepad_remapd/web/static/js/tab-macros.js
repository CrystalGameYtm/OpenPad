// @ts-check
/* Macros tab: a timed sequence of presses that a button runs (see docs/profiles.md, "Macros"). */
import { queuePatch } from './data.js';
import { $, h } from './dom.js';
import { stepsToText, textToSteps } from './macro-text.js';
import { KEY_TARGETS, S, TARGETS } from './state.js';
import { renderTab } from './tabs.js';

function modeSelect(name, macro) {
  const modes = [
    ['once', tx('mac.once')],
    ['hold', tx('mac.hold')],
    ['toggle', tx('mac.toggle')],
  ];
  return h(
    'select',
    { 'aria-label': tx('mac.mode_aria', { name }) },
    modes.map(([value, text]) => h('option', { value, selected: value === macro.mode }, text)),
  );
}

function stepsArea(name, macro) {
  const area = h('textarea', {
    rows: Math.max(4, (macro.steps || []).length + 1),
    spellcheck: 'false',
    'aria-label': tx('mac.steps_aria', { name }),
    placeholder: tx('mac.placeholder'),
  });
  area.style.width = '100%';
  area.value = stepsToText(macro.steps);
  return area;
}

function showError(area, message) {
  area.setCustomValidity(message);
  area.reportValidity();
}

/* Sends the macro to the daemon, unless the text has a mistake (then it is shown at the text box). */
function saveMacro(name, mode, area) {
  let steps;
  try {
    steps = textToSteps(area.value);
  } catch (error) {
    showError(area, tx('mac.bad_line', { line: error.message }));
    return;
  }
  area.setCustomValidity('');
  if (!steps.length) {
    showError(area, tx('mac.empty'));
    return;
  }
  S.profile.macros[name] = { mode: mode.value, steps };
  queuePatch({ macros: { [name]: { mode: mode.value, steps } } });
}

function deleteMacro(name) {
  delete S.profile.macros[name];
  queuePatch({ macros: { [name]: null } });
  renderTab();
}

/**
 * @param {string} name the button that runs the macro
 * @param {Macro} macro
 */
function macroCard(name, macro) {
  const mode = modeSelect(name, macro);
  const area = stepsArea(name, macro);
  const save = () => saveMacro(name, mode, area);
  mode.addEventListener('change', save);
  area.addEventListener('change', save);
  const remove = h(
    'button',
    { type: 'button', 'aria-label': tx('mac.delete_aria', { name }), onclick: () => deleteMacro(name) },
    tx('mac.delete'),
  );
  return h(
    'div',
    { class: 'card', id: 'macro-' + name },
    h('div', { class: 'inline' }, h('h2', {}, name), mode, remove),
    area,
  );
}

/* The "new macro" row: a button that has no macro yet, plus Add. */
function addRow(device, macros) {
  const free = (device.inputs || []).map(([, name]) => name).filter((name) => !macros[name]);
  const pick = h(
    'select',
    { 'aria-label': tx('mac.add_aria') },
    free.map((name) => h('option', { value: name, selected: name === S.sel }, name)),
  );
  const onclick = () => {
    const name = pick.value;
    if (!name) return;
    const macro = { mode: 'once', steps: [{ tap: [TARGETS[0]] }] };
    macros[name] = macro;
    queuePatch({ macros: { [name]: macro } });
    S.sel = name;
    renderTab();
  };
  const add = h('button', { type: 'button', disabled: !free.length, onclick }, tx('mac.add'));
  return h('div', { class: 'inline' }, h('span', {}, tx('mac.trigger')), pick, add);
}

/**
 * @param {any} panel
 * @param {Device} device
 */
export function renderMacros(panel, device) {
  if (!S.profile.macros) S.profile.macros = {};
  const macros = S.profile.macros;
  const names = Object.keys(macros);
  panel.replaceChildren(
    h('p', { class: 'muted' }, tx('mac.help')),
    h(
      'datalist',
      { id: 'macro-targets' },
      TARGETS.concat(KEY_TARGETS).map((target) => h('option', { value: target })),
    ),
    addRow(device, macros),
    names.length ? names.map((name) => macroCard(name, macros[name])) : h('p', { class: 'muted' }, tx('mac.none')),
  );
  // Bring the macro of the selected input into view.
  const selected = $('#macro-' + CSS.escape(S.sel || ''));
  if (selected) selected.scrollIntoView({ block: 'nearest' });
}
