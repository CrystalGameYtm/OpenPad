/* Device tab: protocol, operating mode, output, hiding, rumble, layout. */
import { api, guard, toast } from './api.js';
import { loadDevices, loadProfile } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { slider } from './widgets.js';

// Hiding setup from the page: the daemon asks the desktop (polkit) for a password and installs rules + a privileged service.
export async function runSetupHide(vid, pid, uninstall) {
  toast(tx('hide.asking'));
  const r = await api('POST', '/api/system/setup-hide', { vid, pid, uninstall: !!uninstall });
  if (!r.ok) { toast(`${tx('hide.failed')}\n${r.text || ''}`, true); return; }
  toast(uninstall ? tx('hide.removed') : tx('hide.done'));
  if (r.handover) setTimeout(() => location.reload(), 7000);
}

/* ---------------------------------------------------------------- protocol / operating mode */
export function renderDevice(p, d) {
  const modes = d.modes || [], pr = d.protocol;
  const info = pr ? h('div', { class: 'card' }, h('h2', {}, tx('dev.cur_proto')), h('p', {}, pr.summary),
    h('dl', { class: 'kv' }, pr.items.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))) : null;
  let choice;
  if (modes.length > 1) {
    choice = h('div', { class: 'card' }, h('h2', {}, tx('dev.mode_h')),
      h('p', { class: 'muted' }, tx('dev.mode_switchable')),
      modes.map(m => h('label', { class: 'modeopt' },
        h('input', { type: 'radio', name: 'proto-mode', value: m.id, checked: m.current,
          onchange: guard(async () => {
            await api('POST', `/api/devices/${d.id}/mode`, { layout: m.id });
            S.profile = null; await loadDevices(); await loadProfile(); toast(tx('dev.mode_changed', { label: m.label }));
          }) }),
        h('span', {}, h('b', {}, m.label), m.gyro ? ' · ' + tx('dev.gyro') : '', m.note ? h('small', { class: 'muted' }, m.note) : null))));
  } else {
    choice = h('div', { class: 'card' }, h('h2', {}, tx('dev.mode_h')),
      h('p', { class: 'muted' }, tx('dev.mode_fixed')));
  }
  const op = d.options, setOpt = body => guard(async () => {
    await api('POST', `/api/devices/${d.id}/options`, body);
    S.profile = null; await loadDevices(); await loadProfile(); toast(tx('dev.saved'));
  })();
  let outCard = null, hideCard = null;
  if (op) {
    outCard = h('div', { class: 'card' }, h('h2', {}, tx('dev.out_h')),
      h('p', { class: 'muted' }, tx('dev.out_help')),
      op.output_choices.map(c => h('label', { class: 'modeopt' },
        h('input', { type: 'radio', name: 'out-kind', value: c.id, checked: c.id === op.output_kind,
          onchange: ev => {
            if (c.warn && !confirm('⚠ ' + c.label + '\n\n' + c.warn + '\n\n' + tx('dev.out_confirm'))) {
              const cur = document.querySelector(`input[name="out-kind"][value="${op.output_kind}"]`);
              if (cur) cur.checked = true;                  // cancelled — we restore the previous choice
              return;
            }
            setOpt({ output_kind: c.id });
          } }),
        h('span', {}, h('b', {}, c.label), h('small', { class: 'muted' }, c.note),
          c.warn && c.id === op.output_kind ? h('small', { class: 'warn' }, '⚠ ' + c.warn) : null))));
    const hs = d.hide_state, vp = `${d.vid}:${d.pid}`, win = d.backend === 'hidapi' || d.backend === 'winhid';
    const st = [];
    if (d.open && hs && hs.requested) {
      const n = (hs.nodes || []).length;
      if (hs.mode === 'hidden') st.push(tx('dev.hs_hidden', { n }));
      else if (hs.mode === 'partial') st.push(tx('dev.hs_partial', { n, f: (hs.failed || []).length }));
      else if (hs.mode === 'denied') st.push(tx('dev.hs_denied') + ((hs.failed || [])[0] ? ': ' + hs.failed[0] : ''));
      else if (hs.mode === 'none') st.push(tx('dev.hs_none'));
    }
    hideCard = h('div', { class: 'card' }, h('h2', {}, tx('dev.hide_h')),
      h('label', { class: 'modeopt' },
        h('input', { type: 'checkbox', checked: op.hide, onchange: e => setOpt({ hide: e.target.checked }) }),
        h('span', {}, h('b', {}, tx('dev.hide_cb')),
          h('small', { class: 'muted' }, tx('dev.hide_cb_help')))),
      !op.hide ? h('p', { class: 'warn' }, tx('dev.hide_off_warn')) : null,
      st.length ? h('p', { class: 'muted' }, st.join(' · ')) : null,
      win ? h('p', { class: 'muted' }, tx('dev.win_hide_a'),
        h('code', {}, `run.bat hidhide --vid-pid ${vp} --run`), tx('dev.win_hide_b'))
        : (hs && (hs.mode === 'hidden' || hs.mode === 'partial')) ? null
        : d.backend === 'xusb' ? h('p', { class: 'muted' }, tx('dev.hs_usb'))
        : h('div', { class: 'muted' },
          h('p', {}, h('button', { class: 'primary', onclick: guard(() => runSetupHide(d.vid, d.pid, false)) }, tx('hide.setup_btn')),
            ' ', h('small', { class: 'muted' }, tx('hide.setup_help'))),
          h('p', {}, tx('dev.hide_linux_help')),
          h('p', {}, h('code', {}, `gamepad-remapd setup-hide --hide ${vp} --service`)),
          h('p', {}, tx('dev.once_a'), h('code', {}, 'python3 -m gamepad_remapd serve --privileged'), tx('dev.once_b'), h('code', {}, 'gamepad-remapd sdl-list'), tx('dev.once_c'), h('code', {}, 'gamepad-remapd setup-hide --uninstall'))));
  }
  p.replaceChildren(info, choice, xinputCard(d), outCard, hideCard, d.open ? rumbleCard(d) : null, layoutCard(d));
}

/* Linux, Xbox 360-protocol pads: read through the kernel xpad driver or directly over USB (daemon.json "xinput_backend"). */
function xinputCard(d) {
  if (!['evdev', 'xusb'].includes(d.backend) || (S.sys && S.sys.posix === false)) return null;
  const box = h('div', { class: 'card' });
  const draw = async () => {
    let info, stale = [];
    try { const sys = await api('GET', '/api/system'); info = sys.xinput_backend; stale = sys.stale_system_files || []; } catch { return; }
    if (!info) return;
    const label = m => tx(m === 'usb' ? 'dev.xin_usb' : 'dev.xin_evdev');
    const row = (m, note) => h('label', { class: 'modeopt' },
      h('input', { type: 'radio', name: 'xin-mode', value: m, checked: m === info.saved,
        onchange: guard(async () => { await api('PUT', '/api/system/option', { key: 'xinput_backend', value: m }); draw(); }) }),
      h('span', {}, h('b', {}, label(m)), h('small', { class: 'muted' }, tx(note))));
    box.replaceChildren(h('h2', {}, tx('dev.xin_h')), h('p', { class: 'muted' }, tx('dev.xin_help')),
      row('evdev', 'dev.xin_evdev_note'), row('usb', 'dev.xin_usb_note'),
      info.saved === 'usb' && stale.length ? h('p', { class: 'warn' }, tx('dev.xin_stale'), ' ', h('code', {}, 'gamepad-remapd install-system')) : null,
      info.active === 'usb' && (info.denied || []).length
        ? h('p', { class: 'warn' }, tx('dev.xin_denied'), ' ', h('code', {}, info.denied.join(', '))) : null,
      info.saved !== info.active ? h('p', { class: 'warn' }, tx('dev.xin_restart_needed', { mode: label(info.saved) }), ' ',
        h('button', { class: 'primary', onclick: guard(async () => {
          const r = await api('POST', '/api/system/restart');
          if (!r.restarting) { toast(`${tx('dev.xin_restart_manual')}\n${r.hint || ''}`, true); return; }
          toast(tx('dev.xin_restarting'));
          setTimeout(() => location.reload(), 6000);
        }) }, tx('dev.xin_restart_btn'))) : null);
  };
  draw();
  return box;
}

function rumbleCard(d) {
  let strong = 0.6, weak = 0.6;
  return h('div', { class: 'card' }, h('h2', {}, tx('rumble.h')),
    h('p', { class: 'muted' }, tx('rumble.help')),
    slider(tx('rumble.strong'), strong, 0, 1, 0.05, v => { strong = v; }, v => Math.round(v * 100) + '%'),
    slider(tx('rumble.weak'), weak, 0, 1, 0.05, v => { weak = v; }, v => Math.round(v * 100) + '%'),
    h('button', { onclick: guard(async () => {
      const r = await api('POST', `/api/devices/${d.id}/rumble`, { strong, weak, ms: 500 }); toast(tx('rumble.done', { ms: r.ms }));
    }) }, tx('rumble.test')));
}

function layoutCard(d) {
  const box = h('div');
  const run = save => guard(async () => {
    const r = await api('POST', `/api/devices/${d.id}/autolayout`, { save });
    box.replaceChildren(
      (r.notes || []).map(n => h('p', { class: 'muted' }, '• ' + n)),
      h('textarea', { readonly: true, 'aria-label': tx('layout.generated_aria'), rows: 10 }, JSON.stringify(r.layout, null, 2)),
      r.saved ? h('p', {}, tx('layout.saved', { saved: r.saved, id: r.id })) : null,
      h('details', {}, h('summary', {}, tx('layout.fields')), h('pre', { class: 'hex' }, r.fields || '')));
    if (save) { await loadDevices(); }
  })();
  return h('div', { class: 'card' }, h('h2', {}, tx('layout.h')),
    h('p', {}, tx('layout.current'), h('b', {}, d.layout || '—')),
    h('p', { class: 'muted' }, tx('layout.help')),
    h('div', { class: 'inline' }, h('button', { onclick: () => run(false) }, tx('layout.show')),
      h('button', { class: 'primary', onclick: () => run(true) }, tx('layout.create'))), box);
}
