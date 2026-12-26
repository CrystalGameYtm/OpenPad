// @ts-check
/* Tab bar and the choice of what to render in the panel.
 *
 * Each setting lives in its own tab:
 *   Device      — protocol/mode, output (XInput/DS4/DInput), hiding, rumble, layout
 *   Buttons     — button remapping (including to keys/mouse)
 *   Macros      — timed sequences of presses run by a button
 *   Sticks      — dead zones, curves, sensitivity
 *   Triggers    — curves, modes, stages, button → analog
 *   Gyro        — gyro aiming, live readouts, calibration (only if there is a sensor)
 *   Profiles    — list, apply, import/export, JSON editor
 *   Diagnostics — latency, hex sniffer
 *   System      — SDL, unhide, udev, HidHide, keyboards */
import { $, h } from './dom.js';
import { S, curDev } from './state.js';
import { renderButtons } from './tab-buttons.js';
import { renderDevice } from './tab-device.js';
import { renderDiag, stopSniff } from './tab-diag.js';
import { renderGyro } from './tab-gyro.js';
import { renderMacros } from './tab-macros.js';
import { renderProfBar } from './profile-bar.js';
import { renderProfiles } from './tab-profiles.js';
import { renderSticks } from './tab-sticks.js';
import { renderSystem } from './tab-system.js';
import { renderTriggers } from './tab-triggers.js';

/**
 * needs: 'none' works without a device, 'device' with any device, 'open' with an open one,
 * 'profile' also needs the loaded profile.
 * @typedef {object} Tab
 * @property {string} id
 * @property {string} key translation key of the title
 * @property {'none' | 'device' | 'open' | 'profile'} needs
 * @property {(panel: any, device: Device) => unknown} render
 * @property {(device: Device) => boolean} [only] show the tab only for such devices
 */

/** @type {Tab[]} */
const TABS = [
  { id: 'device', key: 'tab.device', needs: 'device', render: (p, d) => renderDevice(p, d) },
  { id: 'buttons', key: 'tab.buttons', needs: 'profile', render: (p, d) => renderButtons(p, d) },
  { id: 'macros', key: 'tab.macros', needs: 'profile', render: (p, d) => renderMacros(p, d) },
  { id: 'sticks', key: 'tab.sticks', needs: 'profile', render: (p) => renderSticks(p) },
  { id: 'triggers', key: 'tab.triggers', needs: 'profile', render: (p) => renderTriggers(p) },
  { id: 'gyro', key: 'tab.gyro', needs: 'profile', render: (p, d) => renderGyro(p, d), only: (d) => d.has_gyro },
  { id: 'profiles', key: 'tab.profiles', needs: 'profile', render: (p, d) => renderProfiles(p, d) },
  { id: 'diag', key: 'tab.diag', needs: 'open', render: (p) => renderDiag(p) },
  { id: 'system', key: 'tab.system', needs: 'none', render: (p) => renderSystem(p) },
];

function renderNav() {
  const device = curDev();
  const shown = TABS.filter((tab) => !tab.only || (device && tab.only(device)));
  if (!shown.some((tab) => tab.id === S.tab)) S.tab = shown[0].id;
  $('#tabs').replaceChildren(
    ...shown.map((tab) =>
      h('button', { role: 'tab', 'data-tab': tab.id, 'aria-selected': tab.id === S.tab }, tx(tab.key)),
    ),
  );
}

const note = (...content) => h('p', { class: 'muted' }, ...content);

/** What to say instead of the tab when the device is not ready for it; null when it is. */
function blocker(tab, device) {
  if (!device) return [note(tx('msg.connect'))];
  if (tab.needs === 'device') return null;
  if (!device.open) {
    const reason = device.error ? tx('err.prefix', { e: device.error }) : tx('msg.not_open');
    return [note(reason), device.layout ? null : note(tx('msg.no_layout_hint'))];
  }
  if (tab.needs === 'open') return null;
  if (device.sniff_only) return [note(tx('msg.sniff_only'))];
  if (!S.profile) return [note(tx('msg.loading_profile'))];
  return null;
}

export function renderTab() {
  stopSniff();
  renderNav();
  const panel = $('#panel');
  const bar = $('#profbar');
  const device = curDev();
  const tab = TABS.find((t) => t.id === S.tab);
  bar.hidden = true;

  if (tab.needs !== 'none') {
    const message = blocker(tab, device);
    if (message) {
      panel.replaceChildren(...message);
      return;
    }
    if (tab.needs === 'profile') renderProfBar(bar);
  }
  tab.render(panel, device);
}

$('#tabs').addEventListener('click', (event) => {
  const button = event.target.closest('[data-tab]');
  if (!button) return;
  S.tab = button.dataset.tab;
  renderTab();
});
