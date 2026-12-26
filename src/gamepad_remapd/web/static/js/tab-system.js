// @ts-check
/* System tab: platform info, hiding of the physical pad, udev rules, HidHide, keyboards. */
import { api, guard } from './api.js';
import { runSetupHide } from './device-hide.js';
import { h } from './dom.js';
import { download } from './download.js';
import { S, curDev } from './state.js';

const DEFAULT_VID_PID = '054c:09cc';

const card = (title, ...content) => h('div', { class: 'card' }, h('h2', {}, title), ...content);
const note = (...content) => h('p', { class: 'muted' }, ...content);
const command = (text) => h('code', {}, text);

/** @param {SystemInfo} info */
function infoCard(info) {
  const rows = [
    [tx('sys.platform'), info.platform],
    [tx('sys.backend'), info.backend],
    [tx('sys.config_dir'), info.config_dir],
    [tx('sys.devices_dir'), info.devices_dir],
  ];
  return card(
    tx('tab.system'),
    h(
      'dl',
      { class: 'kv' },
      rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
    ),
  );
}

/* ---------------------------------------------------------------- hiding (Linux) */

function unhideReport({ restored, failed }) {
  if (!restored.length && !failed.length) return tx('sys.nothing_restore');
  const failures = failed.length ? tx('sys.failed', { list: failed.join(', ') }) : '';
  return `${tx('sys.restored', { n: restored.length })}\n${failures}`;
}

/** The buttons of the "hiding" card; `show` prints a result under it, `reload` redraws the tab. */
function hideButtons(show, reload) {
  const unhide = async () => {
    show(unhideReport(await api('POST', '/api/system/unhide')));
    reload();
  };
  const listSdl = async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    show(tx('sys.sdl_polling'));
    try {
      const response = await api('POST', '/api/system/sdl-list');
      show(response.text || tx('sys.empty'));
    } finally {
      button.disabled = false;
    }
  };
  return h(
    'div',
    { class: 'inline' },
    h('button', { onclick: guard(unhide) }, tx('sys.unhide_btn')),
    h('button', { onclick: guard(() => runSetupHide('', '', true)) }, tx('hide.remove_btn')),
    h('button', { onclick: guard(listSdl) }, tx('sys.sdl_btn')),
  );
}

function posixHideContent(info, vidPid, show, reload) {
  const hidden = info.hidden_nodes;
  return [
    note(hidden.length ? tx('sys.hidden_count', { n: hidden.length }) : tx('sys.hidden_none')),
    hidden.length ? h('pre', { class: 'hex' }, hidden.join('\n')) : null,
    hideButtons(show, reload),
    note(tx('sys.autosetup')),
    h('p', {}, command(`gamepad-remapd setup-hide --hide ${vidPid} --service`)),
    note(
      tx('sys.once_a'),
      command('python3 -m gamepad_remapd serve --privileged'),
      tx('dev.once_c'),
      command('gamepad-remapd setup-hide --uninstall'),
    ),
  ];
}

function hideCard(info, vidPid, reload) {
  const output = h('pre', { class: 'hex out' });
  const show = (text) => {
    output.textContent = text;
  };
  const content = info.posix ? posixHideContent(info, vidPid, show, reload) : note(tx('sys.win_note'));
  return card(tx('sys.hide_h'), content, output);
}

/* ---------------------------------------------------------------- udev rules (Linux) */

function udevCard(vidPid) {
  const group = h('input', {
    type: 'text',
    placeholder: tx('sys.group_ph'),
    'aria-label': tx('sys.group_aria'),
    size: 16,
  });
  const ids = h('input', { type: 'text', value: vidPid, 'aria-label': 'VID:PID', size: 10 });
  const hideOnly = h('input', { type: 'checkbox' });
  const rules = h('textarea', { readonly: true, 'aria-label': tx('sys.udev_aria'), rows: 8 });

  const generate = async () => {
    const id = ids.value.trim();
    const request = hideOnly.checked ? { hide: [id], group: group.value.trim() || null } : { vid_pid: id ? [id] : [] };
    const response = await api('POST', '/api/system/udev-rules', request);
    rules.value = response.text;
  };
  const save = () => rules.value && download('70-gamepad-remapd.rules', rules.value);

  return card(
    tx('sys.udev_h'),
    note(tx('sys.udev_help')),
    h(
      'div',
      { class: 'inline' },
      ids,
      h('label', {}, hideOnly, tx('sys.udev_hide_only')),
      group,
      h('button', { onclick: guard(generate) }, tx('sys.generate')),
      h('button', { onclick: save }, tx('sys.download')),
    ),
    rules,
  );
}

/* ---------------------------------------------------------------- HidHide (Windows) */

function hidhideCard(device, vidPid) {
  const output = h('pre', { class: 'hex' });
  const showCommands = async () => {
    const { commands } = await api('POST', '/api/system/hidhide', { vid: device.vid, pid: device.pid });
    output.textContent = commands.length ? commands.join('\n') : tx('sys.no_devices');
  };
  return card(
    'HidHide (Windows)',
    note(tx('sys.hh_help')),
    device
      ? h('button', { onclick: guard(showCommands) }, tx('sys.hh_show', { vp: vidPid }))
      : note(tx('sys.connect_pad')),
    output,
  );
}

/* ---------------------------------------------------------------- keyboards (Linux) */

function keyboardRow(keyboard) {
  return h(
    'tr',
    {},
    h('td', {}, keyboard.selected ? '★' : ''),
    h('td', { class: 'hex' }, `${keyboard.vid}:${keyboard.pid}`),
    h('td', {}, keyboard.name),
    h('td', { class: 'muted' }, keyboard.paths.join(', ')),
  );
}

/** @param {SystemInfo} info */
function keyboardCard(info) {
  const result = h('div');
  const find = async () => {
    const response = await api('GET', '/api/system/keyboards');
    result.replaceChildren(
      response.note ? note(response.note) : null,
      h('table', {}, h('tbody', {}, response.candidates.map(keyboardRow))),
    );
  };
  const mode = info.keyboard.enabled ? tx('sys.on') : tx('sys.off');
  return card(
    tx('sys.kb_h'),
    note(tx('sys.kb_state', { mode, toggle: info.keyboard.toggle.join('+') })),
    h('button', { onclick: guard(find) }, tx('sys.kb_find')),
    result,
  );
}

/* ---------------------------------------------------------------- the tab */

export async function renderSystem(panel) {
  panel.replaceChildren(note(tx('common.loading')));
  /** @type {SystemInfo} */
  let info;
  try {
    info = await api('GET', '/api/system');
  } catch (error) {
    panel.replaceChildren(h('p', { class: 'warn' }, error.message));
    return;
  }
  S.sys = info;
  const device = curDev();
  const vidPid = device ? `${device.vid}:${device.pid}` : DEFAULT_VID_PID;
  panel.replaceChildren(
    infoCard(info),
    hideCard(info, vidPid, () => renderSystem(panel)),
    info.posix ? udevCard(vidPid) : null,
    info.posix ? null : hidhideCard(device, vidPid),
    info.posix ? keyboardCard(info) : null,
  );
}
