// @ts-check
/* "Hide the original pad" card (Device tab) and the one-click setup, which the System tab also uses. */
import { api, guard, toast } from './api.js';
import { h } from './dom.js';
import { saveOption } from './tab-device.js';

/**
 * The daemon asks the desktop (polkit) for a password and installs udev rules and a privileged service.
 * @param {string} vid
 * @param {string} pid
 * @param {boolean} [uninstall]
 */
export async function runSetupHide(vid, pid, uninstall) {
  toast(tx('hide.asking'));
  const result = await api('POST', '/api/system/setup-hide', { vid, pid, uninstall: !!uninstall });
  if (!result.ok) {
    toast(`${tx('hide.failed')}\n${result.text || ''}`, true);
    return;
  }
  toast(uninstall ? tx('hide.removed') : tx('hide.done'));
  if (result.handover) setTimeout(() => location.reload(), 7000); // the service takes over
}

/** One line about what hiding actually achieved, or null. */
function statusText(/** @type {Device} */ device) {
  const state = device.hide_state;
  if (!device.open || !state || !state.requested) return null;
  const n = (state.nodes || []).length;
  const failed = state.failed || [];
  switch (state.mode) {
    case 'hidden':
      return tx('dev.hs_hidden', { n });
    case 'partial':
      return tx('dev.hs_partial', { n, f: failed.length });
    case 'denied':
      return tx('dev.hs_denied') + (failed[0] ? ': ' + failed[0] : '');
    case 'none':
      return tx('dev.hs_none');
    default:
      return null;
  }
}

/** What the user can do on this system when the pad is not hidden yet. */
function instructions(/** @type {Device} */ device) {
  const vidPid = `${device.vid}:${device.pid}`;
  const code = (/** @type {string} */ text) => h('code', {}, text);

  if (device.backend === 'hidapi' || device.backend === 'winhid') {
    return h(
      'p',
      { class: 'muted' },
      tx('dev.win_hide_a'),
      code(`run.bat hidhide --vid-pid ${vidPid} --run`),
      tx('dev.win_hide_b'),
    );
  }
  const mode = device.hide_state && device.hide_state.mode;
  if (mode === 'hidden' || mode === 'partial') return null;
  if (device.backend === 'xusb') return h('p', { class: 'muted' }, tx('dev.hs_usb'));

  const setup = guard(() => runSetupHide(device.vid, device.pid, false));
  return h(
    'div',
    { class: 'muted' },
    h(
      'p',
      {},
      h('button', { class: 'primary', onclick: setup }, tx('hide.setup_btn')),
      ' ',
      h('small', { class: 'muted' }, tx('hide.setup_help')),
    ),
    h('p', {}, tx('dev.hide_linux_help')),
    h('p', {}, code(`gamepad-remapd setup-hide --hide ${vidPid} --service`)),
    h(
      'p',
      {},
      tx('dev.once_a'),
      code('python3 -m gamepad_remapd serve --privileged'),
      tx('dev.once_b'),
      code('gamepad-remapd sdl-list'),
      tx('dev.once_c'),
      code('gamepad-remapd setup-hide --uninstall'),
    ),
  );
}

export function hideCard(/** @type {Device} */ device) {
  const enabled = device.options.hide;
  const toggle = (/** @type {Event} */ event) =>
    saveOption(device, { hide: /** @type {HTMLInputElement} */ (event.target).checked });
  const status = statusText(device);
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('dev.hide_h')),
    h(
      'label',
      { class: 'modeopt' },
      h('input', { type: 'checkbox', checked: enabled, onchange: toggle }),
      h('span', {}, h('b', {}, tx('dev.hide_cb')), h('small', { class: 'muted' }, tx('dev.hide_cb_help'))),
    ),
    enabled ? null : h('p', { class: 'warn' }, tx('dev.hide_off_warn')),
    status ? h('p', { class: 'muted' }, status) : null,
    instructions(device),
  );
}
