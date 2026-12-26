// @ts-check
/* Triggers tab. */
import { queuePatch } from './data.js';
import { h } from './dom.js';
import { KEY_TARGETS, S, TARGETS } from './state.js';
import { renderTab } from './tabs.js';
import { check, curveEditor, slider } from './widgets.js';

const SIDES = /** @type {const} */ (['left', 'right']);

const percent = (value) => Math.round(+value * 100) + '%';

const setter = (side) => (key) => (value) => queuePatch({ triggers: { [side]: { [key]: value } } });

/** "a, b ,rt" → ['A', 'B', 'RT'] */
const parseTargets = (text) =>
  text
    .split(',')
    .map((target) => target.trim().toUpperCase())
    .filter(Boolean);

/* One stage of a two-stage trigger: the targets pressed when the pull passes a threshold. */
function stageRow({ side, nm, config, listId }, name, label, defaultAt) {
  const set = setter(side);
  const stage = (config.stages || {})[name] || { at: defaultAt, targets: [] };
  const input = h('input', {
    type: 'text',
    value: stage.targets.join(','),
    placeholder: tx('trig.placeholder'),
    list: listId,
    'aria-label': tx('trig.stage_target', { label, nm }),
    spellcheck: 'false',
  });
  input.addEventListener('change', () => {
    stage.targets = parseTargets(input.value); // the threshold slider sends them too
    set('stages')({ [name]: { targets: stage.targets, at: stage.at } });
  });
  const threshold = slider(tx('trig.at'), stage.at, 0.02, 1, 0.01, (value) => {
    stage.at = value;
    set('stages')({ [name]: { at: value, targets: stage.targets } });
  });
  return h('div', {}, h('div', { class: 'inline' }, h('span', { class: 'muted' }, label), input), threshold);
}

/* Dead zones, sensitivity and (for an analog trigger) the response curve. */
function analogControls(config, set) {
  return [
    slider(tx('trig.dz_start'), config.inner_deadzone, 0, 0.9, 0.01, set('inner_deadzone')),
    slider(tx('trig.dz_end'), config.outer_deadzone, 0.1, 1, 0.01, set('outer_deadzone')),
    slider(tx('common.sensitivity'), config.sensitivity, 0.1, 4, 0.05, set('sensitivity')),
    config.mode === 'analog' ? curveEditor(config.curve, set('curve')) : null,
  ];
}

function modeSelect(side, nm, config, set) {
  const modes = [
    ['analog', tx('trig.mode.analog')],
    ['digital', tx('trig.mode.digital')],
    ['off', tx('trig.mode.off')],
  ];
  const onchange = (event) => {
    // S.profile may be newer than `config` (every patch replaces it), and it is what gets redrawn.
    S.profile.triggers[side].mode = event.target.value;
    set('mode')(event.target.value);
    renderTab();
  };
  return h(
    'select',
    { 'aria-label': tx('trig.mode_aria', { nm }), onchange },
    modes.map(([value, text]) => h('option', { value, selected: value === config.mode }, text)),
  );
}

/**
 * @param {'left' | 'right'} side
 * @param {TriggerConfig} config
 */
function triggerCard(side, config) {
  const nm = side === 'left' ? 'LT' : 'RT';
  const set = setter(side);
  const mode = modeSelect(side, nm, config, set);
  const listId = 'targets-' + side;
  const targets = h(
    'datalist',
    { id: listId },
    TARGETS.concat(KEY_TARGETS).map((target) => h('option', { value: target })),
  );
  const stage = { side, nm, config, listId };
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('trig.title', { nm })),
    h(
      'div',
      { class: 'inline' },
      h('span', { class: 'muted' }, tx('common.mode')),
      mode,
      check(tx('trig.invert'), config.invert, set('invert')),
    ),
    config.mode === 'digital' ? slider(tx('trig.threshold'), config.threshold, 0.02, 1, 0.01, set('threshold')) : null,
    config.mode !== 'off' ? analogControls(config, set) : null,
    h('h3', {}, tx('trig.stages_h')),
    h('p', { class: 'muted' }, tx('trig.stages_help')),
    targets,
    stageRow(stage, 'soft', tx('trig.soft'), 0.3),
    stageRow(stage, 'full', tx('trig.full'), 0.9),
    h('h3', {}, tx('trig.btn_analog', { nm })),
    slider(tx('trig.btn_value', { nm }), config.button_value, 0, 1, 0.01, set('button_value'), percent),
  );
}

export function renderTriggers(panel) {
  const profile = S.profile;
  panel.replaceChildren(
    ...SIDES.map((side) => triggerCard(side, profile.triggers[side])),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, tx('common.general')),
      check(tx('trig.swap'), profile.swap_triggers, (value) => queuePatch({ swap_triggers: value })),
    ),
  );
}
