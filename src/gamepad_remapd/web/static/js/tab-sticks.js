// @ts-check
/* Sticks tab. */
import { queuePatch } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { check, curveEditor, slider } from './widgets.js';

/**
 * @param {string} title
 * @param {'left' | 'right'} side
 * @param {StickConfig} config
 */
function stickCard(title, side, config) {
  const set = (key) => (value) => queuePatch({ sticks: { [side]: { [key]: value } } });
  const shapes = [
    ['radial', tx('stick.radial')],
    ['axial', tx('stick.axial')],
  ];
  const shape = h(
    'select',
    { 'aria-label': tx('stick.shape'), onchange: (e) => set('shape')(e.target.value) },
    shapes.map(([value, text]) => h('option', { value, selected: value === config.shape }, text)),
  );
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, title),
    slider(tx('stick.inner_dz'), config.inner_deadzone, 0, 0.9, 0.01, set('inner_deadzone')),
    slider(tx('stick.outer_dz'), config.outer_deadzone, 0.1, 1, 0.01, set('outer_deadzone')),
    slider(tx('common.sensitivity'), config.sensitivity, 0.1, 4, 0.05, set('sensitivity')),
    h(
      'div',
      { class: 'inline' },
      shape,
      check(tx('stick.invert_x'), config.invert_x, set('invert_x')),
      check(tx('stick.invert_y'), config.invert_y, set('invert_y')),
      check('X↔Y', config.swap_xy, set('swap_xy')),
    ),
    curveEditor(config.curve, set('curve')),
  );
}

export function renderSticks(panel) {
  const profile = S.profile;
  panel.replaceChildren(
    stickCard(tx('stick.left'), 'left', profile.sticks.left),
    stickCard(tx('stick.right'), 'right', profile.sticks.right),
    h(
      'div',
      { class: 'card' },
      h('h2', {}, tx('common.general')),
      check(tx('sticks.swap'), profile.swap_sticks, (value) => queuePatch({ swap_sticks: value })),
    ),
  );
}
