// @ts-check
/* Gyro tab: aiming settings, live readouts and calibration. */
import { api, guard, toast } from './api.js';
import { queuePatch } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { renderTab } from './tabs.js';
import { check, curveEditor, slider } from './widgets.js';

const AXES = ['yaw', 'pitch', 'roll'];
const oneDecimal = (value) => (+value).toFixed(1);
const integer = (value) => (+value).toFixed(0);

const set = (key) => (value) => queuePatch({ gyro: { [key]: value } });

/* The button that must be held for the gyro to work (or "always"). */
function activationSelect(device, gyro) {
  const onchange = (event) => set('activation')(event.target.value || null);
  return h(
    'select',
    { 'aria-label': tx('gyro.act_aria'), onchange },
    h('option', { value: '' }, tx('gyro.always')),
    (device.inputs || []).map(([, name]) => h('option', { value: name, selected: name === gyro.activation }, name)),
  );
}

function targetSelect(gyro) {
  const targets = [
    ['right_stick', tx('gyro.t.right_stick')],
    ['left_stick', tx('gyro.t.left_stick')],
    ['mouse', tx('gyro.t.mouse')],
  ];
  const onchange = (event) => {
    S.profile.gyro.target = event.target.value;
    set('target')(event.target.value);
    renderTab(); // the mouse sensitivity slider exists only for the mouse target
  };
  return h(
    'select',
    { 'aria-label': tx('gyro.target_aria'), onchange },
    targets.map(([value, text]) => h('option', { value, selected: value === gyro.target }, text)),
  );
}

/**
 * @param {Device} device
 * @param {GyroConfig} gyro
 */
function settingsCard(device, gyro) {
  const activation = activationSelect(device, gyro);
  const mouseSensitivity = () =>
    slider(tx('gyro.mouse_sens'), gyro.mouse_sens, 0.5, 60, 0.5, set('mouse_sens'), oneDecimal);
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('tab.gyro')),
    h(
      'div',
      { class: 'inline' },
      check(tx('gyro.enabled'), gyro.enabled, set('enabled')),
      activation,
      targetSelect(gyro),
    ),
    gyro.target === 'mouse' ? mouseSensitivity() : null,
    slider(tx('gyro.dz'), gyro.deadzone_dps, 0, 50, 0.5, set('deadzone_dps'), oneDecimal),
    slider(tx('gyro.full'), gyro.full_dps, 20, 1000, 5, set('full_dps'), integer),
    slider(tx('gyro.smooth'), gyro.smoothing, 0, 0.9, 0.01, set('smoothing')),
    h(
      'div',
      { class: 'inline' },
      check(tx('gyro.inv_yaw'), gyro.invert_yaw, set('invert_yaw')),
      check(tx('gyro.inv_pitch'), gyro.invert_pitch, set('invert_pitch')),
    ),
    curveEditor(gyro.curve, set('curve')),
  );
}

async function calibrate(event) {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = tx('gyro.hold_still');
  try {
    const response = await api('POST', `/api/devices/${S.dev}/gyro/calibrate`, { save: true });
    S.profile = response.data;
    S.dirty = true;
    renderTab();
    toast(tx('gyro.calibrated', { noise: response.noise_dps, n: response.samples }));
  } finally {
    button.disabled = false;
    button.textContent = tx('gyro.calibrate');
  }
}

/* The bars are moved by live-widgets.js, which finds them by the gy-/gyv- ids. */
function liveCard(gyro) {
  const rows = AXES.map((axis) =>
    h(
      'div',
      { class: 'gyrorow' },
      h('span', {}, axis),
      h('div', { class: 'bar' }, h('i', { id: 'gy-' + axis })),
      h('output', { id: 'gyv-' + axis }, '0'),
    ),
  );
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('gyro.live_h')),
    h('p', { class: 'muted' }, tx('gyro.live_help')),
    rows,
    h(
      'div',
      { class: 'inline' },
      h('button', { class: 'primary', onclick: guard(calibrate) }, tx('gyro.calibrate')),
      h('span', { class: 'muted' }, `bias: ${(gyro.bias || [0, 0]).join(', ')}`),
    ),
  );
}

/**
 * @param {any} panel
 * @param {Device} device
 */
export function renderGyro(panel, device) {
  const gyro = S.profile.gyro;
  panel.replaceChildren(settingsCard(device, gyro), liveCard(gyro));
}
