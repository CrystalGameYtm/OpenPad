/* System tab: SDL, unhide, udev rules, HidHide, keyboards. */
import { api, guard } from './api.js';
import { h } from './dom.js';
import { S, curDev } from './state.js';
import { runSetupHide } from './device-hide.js';
import { download } from './tab-profiles.js';

/* ---------------------------------------------------------------- system */
export async function renderSystem(p) {
  p.replaceChildren(h('p', { class: 'muted' }, tx('common.loading')));
  let info;
  try { info = await api('GET', '/api/system'); } catch (e) { p.replaceChildren(h('p', { class: 'warn' }, e.message)); return; }
  S.sys = info;
  const d = curDev(), vp = d ? `${d.vid}:${d.pid}` : '054c:09cc';
  const out = h('pre', { class: 'hex out' });
  const show = t => { out.textContent = t; };
  const sysCard = h('div', { class: 'card' }, h('h2', {}, tx('tab.system')),
    h('dl', { class: 'kv' }, [[tx('sys.platform'), info.platform], [tx('sys.backend'), info.backend], [tx('sys.config_dir'), info.config_dir],
      [tx('sys.devices_dir'), info.devices_dir]].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
  const hideCard = h('div', { class: 'card' }, h('h2', {}, tx('sys.hide_h')),
    info.posix ? [
      h('p', { class: 'muted' }, info.hidden_nodes.length ? tx('sys.hidden_count', { n: info.hidden_nodes.length }) : tx('sys.hidden_none')),
      info.hidden_nodes.length ? h('pre', { class: 'hex' }, info.hidden_nodes.join('\n')) : null,
      h('div', { class: 'inline' },
        h('button', { onclick: guard(async () => {
          const r = await api('POST', '/api/system/unhide');
          show(r.restored.length || r.failed.length ? `${tx('sys.restored', { n: r.restored.length })}\n${r.failed.length ? tx('sys.failed', { list: r.failed.join(', ') }) : ''}` : tx('sys.nothing_restore'));
          renderSystem(p);
        }) }, tx('sys.unhide_btn')),
        h('button', { onclick: guard(() => runSetupHide('', '', true)) }, tx('hide.remove_btn')),
        h('button', { onclick: guard(async ev => {
          const b = ev.currentTarget; b.disabled = true; show(tx('sys.sdl_polling'));
          try { const r = await api('POST', '/api/system/sdl-list'); show(r.text || tx('sys.empty')); } finally { b.disabled = false; }
        }) }, tx('sys.sdl_btn'))),
      h('p', { class: 'muted' }, tx('sys.autosetup')),
      h('p', {}, h('code', {}, `gamepad-remapd setup-hide --hide ${vp} --service`)),
      h('p', { class: 'muted' }, tx('sys.once_a'), h('code', {}, 'python3 -m gamepad_remapd serve --privileged'),
        tx('dev.once_c'), h('code', {}, 'gamepad-remapd setup-hide --uninstall'))]
      : h('p', { class: 'muted' }, tx('sys.win_note')),
    out);
  const udevGroup = h('input', { type: 'text', placeholder: tx('sys.group_ph'), 'aria-label': tx('sys.group_aria'), size: 16 });
  const udevVp = h('input', { type: 'text', value: vp, 'aria-label': 'VID:PID', size: 10 });
  const udevHide = h('input', { type: 'checkbox' });
  const rules = h('textarea', { readonly: true, 'aria-label': tx('sys.udev_aria'), rows: 8 });
  const udevCard = info.posix ? h('div', { class: 'card' }, h('h2', {}, tx('sys.udev_h')),
    h('p', { class: 'muted' }, tx('sys.udev_help')),
    h('div', { class: 'inline' }, udevVp, h('label', {}, udevHide, tx('sys.udev_hide_only')), udevGroup,
      h('button', { onclick: guard(async () => {
        const vpv = udevVp.value.trim();
        const r = await api('POST', '/api/system/udev-rules', udevHide.checked
          ? { hide: [vpv], group: udevGroup.value.trim() || null } : { vid_pid: vpv ? [vpv] : [] });
        rules.value = r.text;
      }) }, tx('sys.generate')),
      h('button', { onclick: () => rules.value && download('70-gamepad-remapd.rules', rules.value) }, tx('sys.download'))), rules) : null;
  const hhOut = h('pre', { class: 'hex' });
  const hidhideCard = !info.posix ? h('div', { class: 'card' }, h('h2', {}, 'HidHide (Windows)'),
    h('p', { class: 'muted' }, tx('sys.hh_help')),
    d ? h('button', { onclick: guard(async () => {
      const r = await api('POST', '/api/system/hidhide', { vid: d.vid, pid: d.pid });
      hhOut.textContent = r.commands.length ? r.commands.join('\n') : tx('sys.no_devices');
    }) }, tx('sys.hh_show', { vp })) : h('p', { class: 'muted' }, tx('sys.connect_pad')), hhOut) : null;
  const kbBox = h('div');
  const kbCard = info.posix ? h('div', { class: 'card' }, h('h2', {}, tx('sys.kb_h')),
    h('p', { class: 'muted' }, tx('sys.kb_state', { mode: info.keyboard.enabled ? tx('sys.on') : tx('sys.off'), toggle: info.keyboard.toggle.join('+') })),
    h('button', { onclick: guard(async () => {
      const r = await api('GET', '/api/system/keyboards');
      kbBox.replaceChildren(r.note ? h('p', { class: 'muted' }, r.note) : null, h('table', {}, h('tbody', {}, r.candidates.map(c =>
        h('tr', {}, h('td', {}, c.selected ? '★' : ''), h('td', { class: 'hex' }, `${c.vid}:${c.pid}`), h('td', {}, c.name), h('td', { class: 'muted' }, c.paths.join(', ')))))));
    }) }, tx('sys.kb_find')), kbBox) : null;
  p.replaceChildren(sysCard, hideCard, udevCard, hidhideCard, kbCard);
}
