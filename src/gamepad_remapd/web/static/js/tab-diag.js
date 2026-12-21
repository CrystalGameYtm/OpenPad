/* Diagnostics tab: latency statistics and the hex sniffer. */
import { api, guard } from './api.js';
import { $, h } from './dom.js';
import { S } from './state.js';
import { renderTab } from './tabs.js';

/* ---------------------------------------------------------------- diagnostics */
export function renderDiag(p) {
  const sub = h('div', { class: 'seg', role: 'tablist' },
    [['stats', tx('diag.latency')], ['sniff', tx('diag.sniffer')]].map(([id, t]) => h('button', {
      role: 'tab', 'aria-selected': S.sub === id, onclick: () => { S.sub = id; renderTab(); } }, t)));
  const body = h('div');
  p.replaceChildren(sub, body);
  if (S.sub === 'sniff') renderSniff(body);
  else { body.append(h('div', { id: 'stats' })); renderStats(); }
}

/* ---------------------------------------------------------------- sniffer */
let sniffTimer = null;
export function stopSniff() { clearInterval(sniffTimer); sniffTimer = null; }
function renderSniff(p) {
  const box = h('div', { id: 'sniffbox' });
  const act = (action, name) => guard(async () => { S.sniff = await api('POST', `/api/devices/${S.dev}/sniff`, { action, name }); paintSniff(); });
  const learnName = h('input', { type: 'text', placeholder: 'M1', value: 'M1', size: 6, 'aria-label': tx('sniff.name_aria') });
  p.replaceChildren(
    h('p', { class: 'muted' }, tx('sniff.help')),
    h('div', { class: 'inline' }, h('button', { class: 'primary', onclick: act('start') }, tx('sniff.start')),
      h('button', { onclick: act('reset') }, tx('common.reset')), h('button', { onclick: act('stop') }, tx('sniff.stop')),
      learnName, h('button', { onclick: guard(async () => act('learn', learnName.value.trim())()) }, tx('sniff.learn'))), box);
  guard(async () => { S.sniff = await api('GET', `/api/devices/${S.dev}/sniff`); paintSniff(); })();
  sniffTimer = setInterval(guard(async () => {
    if (S.sniff && S.sniff.phase === 'off') return;
    S.sniff = await api('GET', `/api/devices/${S.dev}/sniff`); paintSniff();
  }), 400);
}
function paintSniff() {
  const box = $('#sniffbox'), s = S.sniff;
  if (!box || !s) return;
  if (s.phase === 'off') { box.replaceChildren(h('p', { class: 'muted' }, tx('sniff.off'))); return; }
  const recent = new Set(s.recent_changed || []);
  const hex = (s.hex || '').split(' ').filter(Boolean).map((b, i) => h('span', {}, recent.has(i) ? h('b', {}, b) : b, ' '));
  const rows = (s.candidates || []).map(c => h('tr', {}, h('td', {}, c.byte), h('td', {}, c.bit), h('td', { class: 'hex' }, c.mask),
    h('td', {}, c.presses), h('td', {}, c.down ? '●' : '')));
  const learned = s.layout_snippet || {};
  box.replaceChildren(
    s.phase === 'baseline' ? h('div', {}, h('span', {}, tx('sniff.baseline')), h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(s.progress * 100)}%` }))) : null,
    h('div', { class: 'hex' }, tx('sniff.info', { len: s.length, n: s.reports })), h('div', { class: 'hex' }, hex),
    s.learning ? h('p', { class: 'warn' }, tx('sniff.waiting', { name: s.learning })) : null,
    h('table', {}, h('thead', {}, h('tr', {}, [...tx('sniff.cols').split('|'), ''].map(x => h('th', {}, x)))), h('tbody', {}, rows)),
    (s.hints || []).map(x => h('p', { class: 'muted' }, x)),
    Object.keys(learned).length ? [h('h2', {}, tx('sniff.snippet_h')),
      h('textarea', { readonly: true, 'aria-label': tx('sniff.snippet_aria') }, JSON.stringify(learned, null, 2))] : null);
}

/* ---------------------------------------------------------------- latency */
export function renderStats() {
  const box = $('#stats'); if (!box) return;
  const st = S.stats[S.dev];
  if (!st || !st.count) { box.replaceChildren(h('p', { class: 'muted' }, tx('stats.none'))); return; }
  const budget = 1500, p99 = st.p99_us || 0, SC = tx('stats.cols').split('|'), IC = tx('stats.in_cols').split('|');
  box.replaceChildren(
    h('div', { class: 'card' }, h('h2', {}, tx('stats.h')),
      h('table', {}, [[SC[0], st.count], [SC[1], st.mean_us], ['p50', st.p50_us], ['p99', st.p99_us], ['p99.9', st.p999_us],
        [SC[2], st.max_us], [SC[3], st.dropped]].map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', { class: 'hex' }, v)))),
      h('div', { class: 'bar', title: tx('stats.budget') }, h('i', { style: `width:${Math.min(100, p99 / budget * 100)}%` })),
      h('p', { class: 'muted' }, tx('stats.note')),
      h('button', { onclick: guard(async () => { await api('POST', `/api/devices/${S.dev}/stats/reset`); }) }, tx('common.reset'))),
    h('div', { class: 'card' }, h('h2', {}, tx('stats.in_h')),
      h('table', {}, [[IC[0], st.rate_hz], [IC[1], st.gap_ms], [IC[2], st.gap_max_ms], [IC[3], st.gaps20], [IC[4], st.gaps50], [IC[5], st.gaps100]]
        .map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', { class: 'hex' }, v ?? '–')))),
      h('p', { class: 'muted' }, tx('stats.in_note'))));
}
