// @ts-check
/* Self-contained cards of the Device tab: XInput reading backend, rumble test, button layout. */
import { api, guard, toast } from './api.js';
import { loadDevices } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { slider } from './widgets.js';

/* ---------------------------------------------------------------- XInput backend */
/** Linux, Xbox 360-protocol pads: read through the kernel xpad driver or directly over USB. */
export function xinputCard(/** @type {Device} */ device) {
  if (!['evdev', 'xusb'].includes(device.backend) || (S.sys && S.sys.posix === false)) return null;
  const card = h('div', { class: 'card' });
  // filled once the daemon answers; drawn again after a change
  const draw = async () => {
    let info;
    let stale = [];
    try {
      const system = await api('GET', '/api/system');
      info = system.xinput_backend;
      stale = system.stale_system_files || [];
    } catch {
      return;
    }
    if (info) card.replaceChildren(...xinputContent(info, stale, draw));
  };
  draw();
  return card;
}

/**
 * @param {XinputBackend} info
 * @param {string[]} staleFiles system files left from an older version
 * @param {() => void} redraw
 */
function xinputContent(info, staleFiles, redraw) {
  const modeName = (/** @type {string} */ mode) => tx(mode === 'usb' ? 'dev.xin_usb' : 'dev.xin_evdev');

  const option = (/** @type {string} */ mode, /** @type {string} */ note) => {
    const select = guard(async () => {
      await api('PUT', '/api/system/option', { key: 'xinput_backend', value: mode });
      redraw();
    });
    return h(
      'label',
      { class: 'modeopt' },
      h('input', { type: 'radio', name: 'xin-mode', value: mode, checked: mode === info.saved, onchange: select }),
      h('span', {}, h('b', {}, modeName(mode)), h('small', { class: 'muted' }, note)),
    );
  };

  const restart = guard(async () => {
    const result = await api('POST', '/api/system/restart');
    if (!result.restarting) {
      toast(`${tx('dev.xin_restart_manual')}\n${result.hint || ''}`, true);
      return;
    }
    toast(tx('dev.xin_restarting'));
    setTimeout(() => location.reload(), 6000);
  });

  const staleWarning =
    info.saved === 'usb' &&
    staleFiles.length > 0 &&
    h('p', { class: 'warn' }, tx('dev.xin_stale'), ' ', h('code', {}, 'gamepad-remapd install-system'));
  const deniedWarning =
    info.active === 'usb' &&
    (info.denied || []).length > 0 &&
    h('p', { class: 'warn' }, tx('dev.xin_denied'), ' ', h('code', {}, info.denied.join(', ')));
  const restartNotice =
    info.saved !== info.active &&
    h(
      'p',
      { class: 'warn' },
      tx('dev.xin_restart_needed', { mode: modeName(info.saved) }),
      ' ',
      h('button', { class: 'primary', onclick: restart }, tx('dev.xin_restart_btn')),
    );

  return [
    h('h2', {}, tx('dev.xin_h')),
    h('p', { class: 'muted' }, tx('dev.xin_help')),
    option('evdev', tx('dev.xin_evdev_note')),
    option('usb', tx('dev.xin_usb_note')),
    staleWarning,
    deniedWarning,
    restartNotice,
  ].filter(Boolean);
}

/* ---------------------------------------------------------------- rumble */
export function rumbleCard(/** @type {Device} */ device) {
  const strength = { strong: 0.6, weak: 0.6 };
  const percent = (/** @type {number} */ v) => Math.round(v * 100) + '%';
  const motor = (/** @type {'strong' | 'weak'} */ key, /** @type {string} */ title) =>
    slider(title, strength[key], 0, 1, 0.05, (v) => (strength[key] = v), percent);
  const test = guard(async () => {
    const result = await api('POST', `/api/devices/${device.id}/rumble`, { ...strength, ms: 500 });
    toast(tx('rumble.done', { ms: result.ms }));
  });
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('rumble.h')),
    h('p', { class: 'muted' }, tx('rumble.help')),
    motor('strong', tx('rumble.strong')),
    motor('weak', tx('rumble.weak')),
    h('button', { onclick: test }, tx('rumble.test')),
  );
}

/* ---------------------------------------------------------------- layout */
/** Generate a button layout from the pad's HID descriptor, optionally saving it. */
export function layoutCard(/** @type {Device} */ device) {
  const output = h('div');
  const generate = guard(async (/** @type {boolean} */ save) => {
    const result = await api('POST', `/api/devices/${device.id}/autolayout`, { save });
    output.replaceChildren(
      (result.notes || []).map((note) => h('p', { class: 'muted' }, '• ' + note)),
      h(
        'textarea',
        { readonly: true, 'aria-label': tx('layout.generated_aria'), rows: 10 },
        JSON.stringify(result.layout, null, 2),
      ),
      result.saved ? h('p', {}, tx('layout.saved', { saved: result.saved, id: result.id })) : null,
      h('details', {}, h('summary', {}, tx('layout.fields')), h('pre', { class: 'hex' }, result.fields || '')),
    );
    if (save) await loadDevices();
  });
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('layout.h')),
    h('p', {}, tx('layout.current'), h('b', {}, device.layout || '—')),
    h('p', { class: 'muted' }, tx('layout.help')),
    h(
      'div',
      { class: 'inline' },
      h('button', { onclick: () => generate(false) }, tx('layout.show')),
      h('button', { class: 'primary', onclick: () => generate(true) }, tx('layout.create')),
    ),
    output,
  );
}
