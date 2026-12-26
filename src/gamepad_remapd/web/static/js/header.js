// @ts-check
/* The header: device picker, badges, protocol summary, input chips. */
import { api, guard } from './api.js';
import { loadDevices, loadProfile, pickDevice } from './data.js';
import { $, h } from './dom.js';
import { S, curDev } from './state.js';
import { selectInput } from './tab-buttons.js';
import { renderTab } from './tabs.js';

export function renderHeader() {
  const device = curDev();
  renderDevicePicker();
  renderToggleButton(device);
  renderProtocol(device);
  renderHideBadge(device);
  renderAutoBadge(device);
  renderInputChips(device);
}

/** @param {Device} d */
function deviceLabel(d) {
  let suffix = '';
  if (d.open) suffix = ' ●';
  else if (!d.layout) suffix = ' (' + tx('dev.no_layout') + ')';
  return `${d.id} · ${d.vid}:${d.pid} · ${d.name || '?'}${suffix}`;
}

function renderDevicePicker() {
  const options = S.devices.map((d) => h('option', { value: d.id, selected: d.id === S.dev }, deviceLabel(d)));
  $('#device').replaceChildren(...(options.length ? options : [h('option', {}, tx('dev.none_found'))]));
}

/* Open / Close; a device without a layout can only be opened for sniffing. */
function renderToggleButton(device) {
  const button = $('#btn-toggle');
  button.hidden = !device;
  if (!device) return;
  if (device.open) button.textContent = tx('btn.close');
  else button.textContent = device.layout ? tx('btn.open') : tx('btn.open_sniff');
}

function renderProtocol(device) {
  const protocol = device && device.protocol;
  $('#protocol').hidden = !protocol;
  if (!protocol) return;
  $('#protocol-summary').textContent = tx('protocol.summary', { s: protocol.summary });
  $('#protocol-items').replaceChildren(...protocol.items.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
}

/** @returns {[string, string]} text and colour of the badge */
function hideBadge(state) {
  if (!state.requested) return [tx('hide.off'), 'warn'];
  if (state.mode === 'hidden') return [tx('hide.hidden', { n: (state.nodes || []).length }), 'ok'];
  if (state.mode === 'partial') return [tx('hide.partial'), 'warn'];
  if (state.mode === 'denied') return [tx('hide.denied'), 'bad'];
  return [tx('hide.none'), 'ok'];
}

function renderHideBadge(device) {
  const badge = $('#hide-badge');
  const state = device && device.open && device.options && device.hide_state;
  badge.hidden = !state;
  if (!state) return;
  const [text, colour] = hideBadge(state);
  badge.textContent = text;
  badge.className = 'badge ' + colour;
  badge.title = tx('hide.open_settings');
}

function renderAutoBadge(device) {
  const badge = $('#auto-badge');
  const isAuto = !!(device && device.layout && String(device.layout).startsWith('auto_'));
  badge.hidden = !isAuto;
  if (!isAuto) return;
  badge.textContent = tx('hdr.auto');
  badge.title = tx('hdr.auto_hint');
}

function renderInputChips(device) {
  const inputs = (device && device.inputs) || [];
  $('#inputs').replaceChildren(
    ...inputs.map(([, name]) => {
      const title = tx('btn.select_title', { name });
      return h('span', { class: 'chip', 'data-n': name, role: 'button', tabindex: '0', title }, name);
    }),
  );
}

/* ---------------------------------------------------------------- events */

function openDeviceTab() {
  S.tab = 'device';
  renderTab();
}

function selectChip(event) {
  const chip = event.target.closest('.chip');
  if (!chip) return false;
  selectInput(chip.dataset.n);
  return true;
}

function onDeviceChange(event) {
  S.dev = event.target.value;
  S.profile = null;
  S.live = null;
  S.sel = null;
  S.unsaved = false;
  guard(loadProfile)();
  renderHeader();
}

async function rescan() {
  S.devices = await api('POST', '/api/rescan');
  pickDevice();
}

async function toggleDevice() {
  const device = curDev();
  if (device.open) await api('POST', `/api/devices/${device.id}/close`);
  else await api('POST', `/api/devices/${device.id}/open`, { layout: device.layout });
  await loadDevices();
  await loadProfile();
}

$('#hide-badge').addEventListener('click', openDeviceTab);
$('#auto-badge').addEventListener('click', openDeviceTab);
$('#inputs').addEventListener('click', selectChip);
$('#inputs').addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  if (selectChip(event)) event.preventDefault();
});
$('#device').addEventListener('change', onDeviceChange);
$('#btn-rescan').addEventListener('click', guard(rescan));
$('#btn-toggle').addEventListener('click', guard(toggleDevice));
