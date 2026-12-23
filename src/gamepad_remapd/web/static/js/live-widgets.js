// @ts-check
/* Page elements outside the canvas that follow the live pad state: input chips, gyro bars, button table rows. */
import { $ } from './dom.js';
import { S, curDev } from './state.js';

const GYRO_AXES = ['yaw', 'pitch', 'roll'];
const GYRO_FULL_BAR_DPS = 500;

/** @param {string} highlight background color of a table row whose button is held */
export function updateLiveWidgets(highlight) {
  const device = curDev();
  if (!device || !device.inputs) return;

  // The mask of held inputs is a hex string of any length, hence BigInt (no rollover limit).
  const mask = BigInt('0x' + ((S.live && S.live.src) || '0'));
  const held = (/** @type {string | undefined} */ name) => {
    const input = device.inputs.find((i) => i[1] === name);
    return !!input && ((mask >> BigInt(input[0])) & 1n) === 1n;
  };

  for (const chip of /** @type {HTMLElement[]} */ ([...$('#inputs').children])) {
    chip.classList.toggle('on', held(chip.dataset.n));
    chip.classList.toggle('sel', chip.dataset.n === S.sel);
  }
  if (S.tab === 'gyro' && S.live && S.live.gyro) updateGyroBars(S.live.gyro);
  if (S.tab === 'buttons') {
    for (const row of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('#panel tr[data-n]'))) {
      row.style.background = held(row.dataset.n) ? highlight : '';
    }
  }
}

/** @param {(number | null)[]} speeds yaw, pitch, roll in °/s */
function updateGyroBars(speeds) {
  speeds.forEach((speed, i) => {
    const bar = document.getElementById('gy-' + GYRO_AXES[i]);
    const value = document.getElementById('gyv-' + GYRO_AXES[i]);
    if (!bar || !value || speed == null) return;
    bar.style.setProperty('width', Math.min(100, (Math.abs(speed) / GYRO_FULL_BAR_DPS) * 100) + '%');
    value.textContent = speed + ' ' + tx('unit.dps');
  });
}
