/* Loading devices/profiles, debounced profile patches, WebSocket events. */
import { api, guard, toast } from './api.js';
import { $ } from './dom.js';
import { renderHeader } from './header.js';
import { S, curDev, markUnsaved } from './state.js';
import { renderStats } from './tab-diag.js';
import { renderTab } from './tabs.js';

/* Debounce of hot changes: a slider can send hundreds of events/s, while the profile
 * is recompiled by the daemon only once every ~60 ms. Patches are merged (RFC 7386). */
const pending = {};
let patchTimer = null;
function deepMerge(dst, src) {
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (!dst[k] || typeof dst[k] !== 'object') dst[k] = {};
      deepMerge(dst[k], v);
    } else dst[k] = v;
  }
}
export function queuePatch(obj) {
  deepMerge(pending, obj);
  clearTimeout(patchTimer);
  patchTimer = setTimeout(flushPatch, 60);
}
async function flushPatch() {
  patchTimer = null;
  const p = JSON.parse(JSON.stringify(pending));
  for (const k of Object.keys(pending)) delete pending[k];
  if (!S.dev) return;
  try {
    const r = await api('PATCH', `/api/devices/${S.dev}/profile`, p);
    S.profile = r.data; S.warnings = r.warnings || []; S.dirty = true; markUnsaved(true);
  } catch (e) {
    toast(e.message, true);
    await loadProfile();            // we return the UI to the daemon's actual state
  }
}


export async function loadDevices() { S.devices = await api('GET', '/api/devices'); pickDevice(); }
export function pickDevice() {
  if (!S.devices.some(d => d.id === S.dev)) {
    const open = S.devices.find(d => d.open) || S.devices[0];
    S.dev = open ? open.id : null;
    S.profile = null;
    if (S.dev && curDev().open && !curDev().sniff_only) loadProfile();
  }
  renderHeader(); renderTab();
}
export async function loadProfile() {
  const d = curDev();
  if (!d || !d.open || d.sniff_only) { S.profile = null; renderTab(); return; }
  try {
    const r = await api('GET', `/api/devices/${S.dev}/profile`);
    S.profile = r.data; S.profileName = r.name; S.warnings = r.warnings || [];
    S.profiles = await api('GET', '/api/profiles');
  } catch (e) { toast(e.message, true); }
  S.unsaved = false; S.dirty = true; renderTab();
}

/* ---------------------------------------------------------------- WebSocket */
export function connectWs() {
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?lang=' + encodeURIComponent(I18N.state.lang));
  ws.onmessage = e => onEvent(JSON.parse(e.data));
  ws.onclose = () => { setDaemon(false); setTimeout(connectWs, 1000); };
}
function setDaemon(up) {
  S.daemon = up;
  const b = $('#daemon');
  b.textContent = up ? tx('daemon.up') : tx('daemon.down');
  b.className = 'badge ' + (up ? 'ok' : 'bad');
}
function onEvent(ev) {
  switch (ev.event) {
    case 'daemon':
      setDaemon(ev.connected);
      if (ev.connected) guard(loadDevices)();
      break;
    case 'devices':
      guard(async () => {                       // re-fetched so the texts come in the page language
        const had = S.dev;
        S.devices = await api('GET', '/api/devices'); pickDevice();
        if (had !== S.dev || !S.profile) await loadProfile();
      })();
      break;
    case 'state': if (ev.dev === S.dev) { S.live = ev; S.dirty = true; } break;
    case 'profile':
      if (ev.dev === S.dev && !patchTimer) { S.profile = ev.data; S.profileName = ev.name; S.dirty = true; }
      break;
    case 'stats': S.stats = ev.stats; if (S.tab === 'diag' && S.sub === 'stats') renderStats(); break;
  }
}
