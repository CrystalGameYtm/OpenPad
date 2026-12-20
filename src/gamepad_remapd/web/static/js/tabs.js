/* Tab bar and the choice of what to render in the panel. */
import { $, h } from './dom.js';
import { S, curDev } from './state.js';
import { renderButtons } from './tab-buttons.js';
import { renderDevice } from './tab-device.js';
import { renderDiag, stopSniff } from './tab-diag.js';
import { renderGyro } from './tab-gyro.js';
import { renderMacros } from './tab-macros.js';
import { renderProfBar, renderProfiles } from './tab-profiles.js';
import { renderSticks } from './tab-sticks.js';
import { renderSystem } from './tab-system.js';
import { renderTriggers } from './tab-triggers.js';

/* ---------------------------------------------------------------- tabs */
/* Structure: each setting lives in its own tab.
 *   Device     — protocol/mode, output (XInput/DS4/DInput), hiding, rumble, layout
 *   Buttons    — button remapping (including to keys/mouse)
 *   Macros     — timed sequences of presses run by a button
 *   Sticks     — dead zones, curves, sensitivity
 *   Triggers   — curves, modes, stages, button → analog
 *   Gyro       — gyro aiming, live readouts, calibration (only if there is a sensor)
 *   Profiles   — list, apply, import/export, JSON editor
 *   Diagnostics — latency, hex sniffer
 *   System     — SDL, unhide, udev, HidHide, keyboards
 * needs: 'none' — works without a device; 'open' — needs an open device; 'profile' — also needs a profile. */
const TABS = [
  { id: 'device', key: 'tab.device', needs: 'device' },
  { id: 'buttons', key: 'tab.buttons', needs: 'profile' },
  { id: 'macros', key: 'tab.macros', needs: 'profile' },
  { id: 'sticks', key: 'tab.sticks', needs: 'profile' },
  { id: 'triggers', key: 'tab.triggers', needs: 'profile' },
  { id: 'gyro', key: 'tab.gyro', needs: 'profile', only: d => d.has_gyro },
  { id: 'profiles', key: 'tab.profiles', needs: 'profile' },
  { id: 'diag', key: 'tab.diag', needs: 'open' },
  { id: 'system', key: 'tab.system', needs: 'none' },
];
function renderNav() {
  const d = curDev(), nav = $('#tabs');
  const shown = TABS.filter(tb => !tb.only || (d && tb.only(d)));
  if (!shown.some(tb => tb.id === S.tab)) S.tab = shown[0].id;
  nav.replaceChildren(...shown.map(tb => h('button', { role: 'tab', 'data-tab': tb.id, 'aria-selected': tb.id === S.tab }, tx(tb.key))));
}
$('#tabs').addEventListener('click', e => {
  const t = e.target.closest('[data-tab]'); if (!t) return;
  S.tab = t.dataset.tab; renderTab();
});
export function renderTab() {
  stopSniff();
  renderNav();
  const p = $('#panel'), d = curDev(), tab = TABS.find(t => t.id === S.tab);
  const bar = $('#profbar');
  bar.hidden = true;
  if (tab.needs === 'none') return renderSystem(p);
  if (!d) { p.replaceChildren(h('p', { class: 'muted' }, tx('msg.connect'))); return; }
  if (tab.id === 'device') return renderDevice(p, d);
  if (!d.open) {
    p.replaceChildren(h('p', { class: 'muted' }, d.error ? tx('err.prefix', { e: d.error }) : tx('msg.not_open')),
      d.layout ? null : h('p', { class: 'muted' }, tx('msg.no_layout_hint')));
    return;
  }
  if (tab.id === 'diag') return renderDiag(p);
  if (d.sniff_only) { p.replaceChildren(h('p', { class: 'muted' }, tx('msg.sniff_only'))); return; }
  if (!S.profile) { p.replaceChildren(h('p', { class: 'muted' }, tx('msg.loading_profile'))); return; }
  renderProfBar(bar);
  ({ buttons: renderButtons, macros: renderMacros, sticks: renderSticks, triggers: renderTriggers, gyro: renderGyro, profiles: renderProfiles })[tab.id](p, d);
}
