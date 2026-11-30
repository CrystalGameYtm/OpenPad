/* Gyro tab. */
import { api, guard, toast } from './api.js';
import { queuePatch } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { renderTab } from './tabs.js';
import { check, curveEditor, slider } from './widgets.js';

export function renderGyro(p, d) {
  const pr = S.profile, cards = [];
  {
    const g = pr.gyro, G = k => v => queuePatch({ gyro: { [k]: v } });
    const act = h('select', { 'aria-label': tx('gyro.act_aria'), onchange: e => G('activation')(e.target.value || null) },
      h('option', { value: '' }, tx('gyro.always')), (d.inputs || []).map(([, n]) => h('option', { value: n, selected: n === g.activation }, n)));
    cards.push(h('div', { class: 'card' }, h('h2', {}, tx('tab.gyro')),
      h('div', { class: 'inline' }, check(tx('gyro.enabled'), g.enabled, G('enabled')), act,
        h('select', { 'aria-label': tx('gyro.target_aria'), onchange: e => G('target')(e.target.value) },
          [['right_stick', tx('gyro.t.right_stick')], ['left_stick', tx('gyro.t.left_stick')], ['mouse', tx('gyro.t.mouse')]].map(([v, t]) => h('option', { value: v, selected: v === g.target }, t)))),
      g.target === 'mouse' ? slider(tx('gyro.mouse_sens'), g.mouse_sens, 0.5, 60, 0.5, G('mouse_sens'), v => (+v).toFixed(1)) : null,
      slider(tx('gyro.dz'), g.deadzone_dps, 0, 50, 0.5, G('deadzone_dps'), v => (+v).toFixed(1)),
      slider(tx('gyro.full'), g.full_dps, 20, 1000, 5, G('full_dps'), v => (+v).toFixed(0)),
      slider(tx('gyro.smooth'), g.smoothing, 0, 0.9, 0.01, G('smoothing')),
      h('div', { class: 'inline' }, check(tx('gyro.inv_yaw'), g.invert_yaw, G('invert_yaw')), check(tx('gyro.inv_pitch'), g.invert_pitch, G('invert_pitch'))),
      curveEditor(g.curve, G('curve'))));
    cards.push(h('div', { class: 'card' }, h('h2', {}, tx('gyro.live_h')),
      h('p', { class: 'muted' }, tx('gyro.live_help')),
      ['yaw', 'pitch', 'roll'].map(k => h('div', { class: 'gyrorow' }, h('span', {}, k), h('div', { class: 'bar' }, h('i', { id: 'gy-' + k })), h('output', { id: 'gyv-' + k }, '0'))),
      h('div', { class: 'inline' },
        h('button', { class: 'primary', onclick: guard(async ev => {
          const b = ev.currentTarget; b.disabled = true; b.textContent = tx('gyro.hold_still');
          try {
            const r = await api('POST', `/api/devices/${S.dev}/gyro/calibrate`, { save: true });
            S.profile = r.data; S.dirty = true; renderTab();
            toast(tx('gyro.calibrated', { noise: r.noise_dps, n: r.samples }));
          } finally { b.disabled = false; b.textContent = tx('gyro.calibrate'); }
        }) }, tx('gyro.calibrate')),
        h('span', { class: 'muted' }, `bias: ${(g.bias || [0, 0]).join(', ')}`))));
  }
  p.replaceChildren(...cards);
}
