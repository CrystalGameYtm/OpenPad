// @ts-check
/* Loading devices/profiles, debounced profile patches, WebSocket events. */
import { api, guard, toast } from './api.js';
import { $ } from './dom.js';
import { renderHeader } from './header.js';
import { S, curDev, markUnsaved } from './state.js';
import { renderStats } from './tab-diag.js';
import { renderTab } from './tabs.js';

/* ---------------------------------------------------------------- profile patches */

/* Debounce of hot changes: a slider can send hundreds of events/s, while the profile
 * is recompiled by the daemon only once every ~60 ms. Patches are merged (RFC 7386). */
const PATCH_DELAY_MS = 60;
const pending = {};
let patchTimer = null;

function deepMerge(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (!target[key] || typeof target[key] !== 'object') target[key] = {};
      deepMerge(target[key], value);
    } else {
      target[key] = value;
    }
  }
}

/**
 * Changes a part of the live profile; a null value removes a key.
 * @param {object} patch
 */
export function queuePatch(patch) {
  deepMerge(pending, patch);
  clearTimeout(patchTimer);
  patchTimer = setTimeout(flushPatch, PATCH_DELAY_MS);
}

async function flushPatch() {
  patchTimer = null;
  const patch = JSON.parse(JSON.stringify(pending));
  for (const key of Object.keys(pending)) delete pending[key];
  if (!S.dev) return;
  try {
    const response = await api('PATCH', `/api/devices/${S.dev}/profile`, patch);
    S.profile = response.data;
    S.warnings = response.warnings || [];
    S.dirty = true;
    markUnsaved(true);
  } catch (error) {
    toast(error.message, true);
    await loadProfile(); // we return the UI to the daemon's actual state
  }
}

/* ---------------------------------------------------------------- devices and profiles */

export async function loadDevices() {
  S.devices = await api('GET', '/api/devices');
  pickDevice();
}

/** Keeps the selected device if it is still there, otherwise picks an open one; redraws the page. */
export function pickDevice() {
  if (!S.devices.some((d) => d.id === S.dev)) {
    const open = S.devices.find((d) => d.open) || S.devices[0];
    S.dev = open ? open.id : null;
    S.profile = null;
    if (S.dev && curDev().open && !curDev().sniff_only) loadProfile();
  }
  renderHeader();
  renderTab();
}

export async function loadProfile() {
  const device = curDev();
  if (!device || !device.open || device.sniff_only) {
    S.profile = null;
    renderTab();
    return;
  }
  try {
    const response = await api('GET', `/api/devices/${S.dev}/profile`);
    S.profile = response.data;
    S.profileName = response.name;
    S.warnings = response.warnings || [];
    S.profiles = await api('GET', '/api/profiles');
  } catch (error) {
    toast(error.message, true);
  }
  S.unsaved = false;
  S.dirty = true;
  renderTab();
}

/* ---------------------------------------------------------------- WebSocket */

export function connectWs() {
  const scheme = location.protocol === 'https:' ? 'wss://' : 'ws://';
  const ws = new WebSocket(scheme + location.host + '/ws?lang=' + encodeURIComponent(I18N.state.lang));
  ws.onmessage = (message) => onEvent(JSON.parse(message.data));
  ws.onclose = () => {
    setDaemon(false);
    setTimeout(connectWs, 1000);
  };
}

function setDaemon(up) {
  S.daemon = up;
  const badge = $('#daemon');
  badge.textContent = up ? tx('daemon.up') : tx('daemon.down');
  badge.className = 'badge ' + (up ? 'ok' : 'bad');
}

/* The list is fetched again (not taken from the event) so that its texts come in the page language. */
const onDevicesChanged = guard(async () => {
  const selected = S.dev;
  S.devices = await api('GET', '/api/devices');
  pickDevice();
  if (selected !== S.dev || !S.profile) await loadProfile();
});

function onEvent(event) {
  switch (event.event) {
    case 'daemon':
      setDaemon(event.connected);
      if (event.connected) guard(loadDevices)();
      break;
    case 'devices':
      onDevicesChanged();
      break;
    case 'state':
      if (event.dev !== S.dev) break;
      S.live = event;
      S.dirty = true;
      break;
    case 'profile':
      // Ignored while our own patch is waiting: it would undo what the user is doing right now.
      if (event.dev !== S.dev || patchTimer) break;
      S.profile = event.data;
      S.profileName = event.name;
      S.dirty = true;
      break;
    case 'stats':
      S.stats = event.stats;
      if (S.tab === 'diag' && S.sub === 'stats') renderStats();
      break;
  }
}
