// @ts-check
/* The card that edits the selected input: target, turbo, macro. */
import { defaultTarget, parseTargets, patchValue, targetText } from './button-targets.js';
import { queuePatch } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { renderTab } from './tabs.js';
import { openTargetPicker } from './target-picker.js';
import { check, slider } from './widgets.js';

const TURBO_DEFAULT_HZ = 10;
const TURBO_MIN_HZ = 1;
const TURBO_MAX_HZ = 30;

export function renderInputEditor(/** @type {Device} */ device) {
  const card = h('div', { id: 'detail', class: 'card detail', 'aria-live': 'polite' });
  const name = S.sel;
  if (!name || !(device.inputs || []).some((input) => input[1] === name)) {
    card.append(h('p', { class: 'muted' }, tx('btn.select_hint')));
    return card;
  }
  const fallback = defaultTarget(device, name);
  card.append(
    h('h3', {}, name),
    h('p', { class: 'muted' }, tx('btn.default_is', { v: fallback || '—' })),
    targetRow(name, fallback),
    turboBox(name),
    h('p', { class: 'muted' }, tx('btn.turbo_help')),
    macroRow(name),
  );
  return card;
}

/** Keep the "target" cell of the table in step without re-rendering the tab. */
function updateTargetCell(/** @type {string} */ name, /** @type {string} */ text) {
  const cell = document.querySelector(`#panel tr[data-n="${CSS.escape(name)}"] .cur`);
  if (cell) cell.textContent = text || '—';
}

function saveTargets(/** @type {string} */ name, /** @type {string[]} */ targets) {
  queuePatch({ button_map: { [name]: patchValue(targets) } });
  updateTargetCell(name, targets.join(','));
}

/** Text field, "Pick…" and reset. */
function targetRow(/** @type {string} */ name, /** @type {string | null} */ fallback) {
  const input = /** @type {HTMLInputElement} */ (
    h('input', {
      type: 'text',
      value: targetText(S.profile.button_map || {}, name),
      placeholder: fallback || '—',
      list: 'targets',
      'aria-label': tx('btn.target_for', { name }),
      spellcheck: 'false',
    })
  );
  input.addEventListener('change', () => saveTargets(name, parseTargets(input.value)));

  const openPicker = () =>
    openTargetPicker({
      name,
      current: parseTargets(input.value), // the field, not the profile: it already holds unconfirmed edits
      onApply: (targets) => {
        input.value = targets.join(',');
        saveTargets(name, targets);
      },
    });
  const reset = () => {
    input.value = '';
    saveTargets(name, []);
  };

  return h(
    'div',
    { class: 'inline' },
    input,
    h('button', { type: 'button', title: tx('pick.btn_title'), onclick: openPicker }, tx('pick.btn')),
    h(
      'button',
      { 'aria-label': tx('btn.reset_one', { name }), title: tx('btn.reset_title'), onclick: reset },
      tx('btn.reset_short'),
    ),
  );
}

/** @param {string} name @param {number | null} hz null switches turbo off */
function saveTurbo(name, hz) {
  if (!S.profile.turbo) S.profile.turbo = {};
  if (hz == null) delete S.profile.turbo[name];
  else S.profile.turbo[name] = hz;
  queuePatch({ turbo: { [name]: hz } });
}

/** The turbo checkbox; the rate slider appears while it is on. */
function turboBox(/** @type {string} */ name) {
  const box = h('div', { class: 'turbo' });
  const draw = (/** @type {boolean} */ enabled) => {
    const toggle = check(tx('btn.turbo'), enabled, (on) => {
      saveTurbo(name, on ? TURBO_DEFAULT_HZ : null);
      draw(on);
    });
    const rate =
      enabled &&
      slider(
        tx('btn.turbo_hz'),
        S.profile.turbo[name] || TURBO_DEFAULT_HZ,
        TURBO_MIN_HZ,
        TURBO_MAX_HZ,
        1,
        (hz) => saveTurbo(name, hz),
        (hz) => `${hz} ${tx('btn.turbo_unit')}`,
      );
    box.replaceChildren(toggle, rate);
  };
  draw((S.profile.turbo || {})[name] !== undefined);
  return box;
}

/** Macros are edited on their own tab; here is only a note and a link to it. */
function macroRow(/** @type {string} */ name) {
  const macro = (S.profile.macros || {})[name];
  const openMacros = () => {
    S.tab = 'macros';
    renderTab();
  };
  return h(
    'div',
    { class: 'inline' },
    h('span', { class: 'muted' }, macro ? tx('btn.macro_has', { mode: macro.mode }) : tx('btn.macro_hint')),
    h('button', { type: 'button', onclick: openMacros }, macro ? tx('btn.macro_edit') : tx('btn.macro_add')),
  );
}
