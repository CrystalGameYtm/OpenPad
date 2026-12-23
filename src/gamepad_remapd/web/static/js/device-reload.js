// @ts-check
/* After the daemon re-opened a device (new mode or output), fetch the device list and profile again. */
import { loadDevices, loadProfile } from './data.js';
import { S } from './state.js';

export async function reloadDevice() {
  S.profile = null;
  await loadDevices();
  await loadProfile();
}
