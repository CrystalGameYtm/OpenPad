// @ts-check
/* Device tab: the order of its cards, plus protocol, operating mode and virtual output. */
import { api, guard, toast } from './api.js';
import { layoutCard, rumbleCard, xinputCard } from './device-cards.js';
import { hideCard } from './device-hide.js';
import { reloadDevice } from './device-reload.js';
import { h } from './dom.js';

export function renderDevice(/** @type {HTMLElement} */ panel, /** @type {Device} */ device) {
  panel.replaceChildren(
    protocolCard(device),
    modeCard(device),
    xinputCard(device),
    device.options ? outputCard(device) : null,
    device.options ? hideCard(device) : null,
    device.open ? rumbleCard(device) : null,
    layoutCard(device),
  );
}

/** What the pad currently speaks. */
function protocolCard(/** @type {Device} */ device) {
  const protocol = device.protocol;
  if (!protocol) return null;
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('dev.cur_proto')),
    h('p', {}, protocol.summary),
    h(
      'dl',
      { class: 'kv' },
      protocol.items.flatMap(([key, value]) => [h('dt', {}, key), h('dd', {}, value)]),
    ),
  );
}

/** Switching the pad's own mode, for pads that have more than one. */
function modeCard(/** @type {Device} */ device) {
  const modes = device.modes || [];
  if (modes.length <= 1) {
    return h('div', { class: 'card' }, h('h2', {}, tx('dev.mode_h')), h('p', { class: 'muted' }, tx('dev.mode_fixed')));
  }
  const option = (/** @type {DeviceMode} */ mode) => {
    const select = guard(async () => {
      await api('POST', `/api/devices/${device.id}/mode`, { layout: mode.id });
      await reloadDevice();
      toast(tx('dev.mode_changed', { label: mode.label }));
    });
    return h(
      'label',
      { class: 'modeopt' },
      h('input', { type: 'radio', name: 'proto-mode', value: mode.id, checked: mode.current, onchange: select }),
      h(
        'span',
        {},
        h('b', {}, mode.label),
        mode.gyro ? ' · ' + tx('dev.gyro') : '',
        mode.note ? h('small', { class: 'muted' }, mode.note) : null,
      ),
    );
  };
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('dev.mode_h')),
    h('p', { class: 'muted' }, tx('dev.mode_switchable')),
    modes.map(option),
  );
}

/** Which virtual controller games will see. */
function outputCard(/** @type {Device} */ device) {
  const current = device.options.output_kind;

  const option = (/** @type {OutputChoice} */ choice) => {
    const select = () => {
      if (choice.warn && !confirm(`⚠ ${choice.label}\n\n${choice.warn}\n\n${tx('dev.out_confirm')}`)) {
        // cancelled: put the previous choice back
        const previous = /** @type {HTMLInputElement | null} */ (
          document.querySelector(`input[name="out-kind"][value="${current}"]`)
        );
        if (previous) previous.checked = true;
        return;
      }
      saveOption(device, { output_kind: choice.id });
    };
    const radio = { type: 'radio', name: 'out-kind', value: choice.id, checked: choice.id === current };
    return h(
      'label',
      { class: 'modeopt' },
      h('input', { ...radio, onchange: select }),
      h(
        'span',
        {},
        h('b', {}, choice.label),
        h('small', { class: 'muted' }, choice.note),
        choice.warn && choice.id === current ? h('small', { class: 'warn' }, '⚠ ' + choice.warn) : null,
      ),
    );
  };
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('dev.out_h')),
    h('p', { class: 'muted' }, tx('dev.out_help')),
    device.options.output_choices.map(option),
  );
}

/** Save one per-device option; the daemon re-opens the device to apply it. */
export const saveOption = guard(async (/** @type {Device} */ device, /** @type {object} */ body) => {
  await api('POST', `/api/devices/${device.id}/options`, body);
  await reloadDevice();
  toast(tx('dev.saved'));
});
