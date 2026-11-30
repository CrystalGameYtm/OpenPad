/* The header: device picker, badges, protocol summary, input chips. */
import { api, guard } from './api.js';
import { loadDevices, loadProfile, pickDevice } from './data.js';
import { $, h } from './dom.js';
import { S, curDev } from './state.js';
import { selectInput } from './tab-buttons.js';
import { renderTab } from './tabs.js';

/* ---------------------------------------------------------------- header */
export function renderHeader() {
  const sel = $('#device');
  sel.replaceChildren(...S.devices.map(d => h('option', { value: d.id, selected: d.id === S.dev },
    `${d.id} · ${d.vid}:${d.pid} · ${d.name || '?'}${d.open ? ' ●' : d.layout ? '' : ' (' + tx('dev.no_layout') + ')'}`)));
  if (!S.devices.length) sel.replaceChildren(h('option', {}, tx('dev.none_found')));
  const b = $('#btn-toggle'), d = curDev();
  b.hidden = !d;
  if (d) b.textContent = d.open ? tx('btn.close') : (d.layout ? tx('btn.open') : tx('btn.open_sniff'));
  const pr = d && d.protocol, box = $('#protocol');
  box.hidden = !pr;
  if (pr) {
    $('#protocol-summary').textContent = tx('protocol.summary', { s: pr.summary });
    $('#protocol-items').replaceChildren(...pr.items.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  }
  renderHideBadge(d);
  const auto = $('#auto-badge'), isAuto = !!(d && d.layout && String(d.layout).startsWith('auto_'));
  auto.hidden = !isAuto;
  if (isAuto) { auto.textContent = tx('hdr.auto'); auto.title = tx('hdr.auto_hint'); }
  $('#inputs').replaceChildren(...((d && d.inputs) || []).map(([, n]) =>
    h('span', { class: 'chip', 'data-n': n, role: 'button', tabindex: '0', title: tx('btn.select_title', { name: n }) }, n)));
}
function renderHideBadge(d) {
  const b = $('#hide-badge'), hs = d && d.open && d.options && d.hide_state;
  b.hidden = !hs;
  if (!hs) return;
  let text, cls;
  if (!hs.requested) [text, cls] = [tx('hide.off'), 'warn'];
  else if (hs.mode === 'hidden') [text, cls] = [tx('hide.hidden', { n: (hs.nodes || []).length }), 'ok'];
  else if (hs.mode === 'partial') [text, cls] = [tx('hide.partial'), 'warn'];
  else if (hs.mode === 'denied') [text, cls] = [tx('hide.denied'), 'bad'];
  else [text, cls] = [tx('hide.none'), 'ok'];
  b.textContent = text;
  b.className = 'badge ' + cls;
  b.title = tx('hide.open_settings');
}
$('#hide-badge').addEventListener('click', () => { S.tab = 'device'; renderTab(); });
$('#auto-badge').addEventListener('click', () => { S.tab = 'device'; renderTab(); });
$('#inputs').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) selectInput(c.dataset.n); });
$('#inputs').addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const c = e.target.closest('.chip'); if (c) { e.preventDefault(); selectInput(c.dataset.n); }
});
$('#device').addEventListener('change', e => { S.dev = e.target.value; S.profile = null; S.live = null; S.sel = null; S.unsaved = false; guard(loadProfile)(); renderHeader(); });
$('#btn-rescan').addEventListener('click', guard(async () => { S.devices = await api('POST', '/api/rescan'); pickDevice(); }));
$('#btn-toggle').addEventListener('click', guard(async () => {
  const d = curDev();
  if (d.open) await api('POST', `/api/devices/${d.id}/close`);
  else await api('POST', `/api/devices/${d.id}/open`, { layout: d.layout });
  await loadDevices(); await loadProfile();
}));
