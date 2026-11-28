/* Sticks tab. */
import { queuePatch } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { check, curveEditor, slider } from './widgets.js';

function stickCard(title, side, cfg) {
  const P = k => v => queuePatch({ sticks: { [side]: { [k]: v } } });
  return h('div', { class: 'card' }, h('h2', {}, title),
    slider(tx('stick.inner_dz'), cfg.inner_deadzone, 0, 0.9, 0.01, P('inner_deadzone')),
    slider(tx('stick.outer_dz'), cfg.outer_deadzone, 0.1, 1, 0.01, P('outer_deadzone')),
    slider(tx('common.sensitivity'), cfg.sensitivity, 0.1, 4, 0.05, P('sensitivity')),
    h('div', { class: 'inline' },
      h('select', { 'aria-label': tx('stick.shape'), onchange: e => P('shape')(e.target.value) },
        ['radial', 'axial'].map(s => h('option', { value: s, selected: s === cfg.shape }, s === 'radial' ? tx('stick.radial') : tx('stick.axial')))),
      check(tx('stick.invert_x'), cfg.invert_x, P('invert_x')), check(tx('stick.invert_y'), cfg.invert_y, P('invert_y')),
      check('X↔Y', cfg.swap_xy, P('swap_xy'))),
    curveEditor(cfg.curve, P('curve')));
}

export function renderSticks(p) {
  const pr = S.profile;
  p.replaceChildren(stickCard(tx('stick.left'), 'left', pr.sticks.left), stickCard(tx('stick.right'), 'right', pr.sticks.right),
    h('div', { class: 'card' }, h('h2', {}, tx('common.general')),
      check(tx('sticks.swap'), pr.swap_sticks, v => queuePatch({ swap_sticks: v }))));
}
