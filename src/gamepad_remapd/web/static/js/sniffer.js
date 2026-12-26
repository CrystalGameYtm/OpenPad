// @ts-check
/* Hex sniffer: shows the raw reports and finds which bit changes when a button is pressed. */
import { api, guard } from './api.js';
import { $, h } from './dom.js';
import { S } from './state.js';

const POLL_MS = 400;
let pollTimer = null;

export function stopSniff() {
  clearInterval(pollTimer);
  pollTimer = null;
}

const sniffUrl = () => `/api/devices/${S.dev}/sniff`;

async function refresh() {
  S.sniff = await api('GET', sniffUrl());
  paint();
}

/**
 * @param {'start' | 'reset' | 'stop' | 'learn'} action
 * @param {string} [name] button name to learn
 */
async function send(action, name) {
  S.sniff = await api('POST', sniffUrl(), { action, name });
  paint();
}

/* The bytes of the last report, the recently changed ones in bold. */
function hexDump(sniff) {
  const changed = new Set(sniff.recent_changed || []);
  return (sniff.hex || '')
    .split(' ')
    .filter(Boolean)
    .map((byte, i) => h('span', {}, changed.has(i) ? h('b', {}, byte) : byte, ' '));
}

function candidateTable(sniff) {
  const headings = [...tx('sniff.cols').split('|'), ''];
  const rows = (sniff.candidates || []).map((c) =>
    h(
      'tr',
      {},
      h('td', {}, c.byte),
      h('td', {}, c.bit),
      h('td', { class: 'hex' }, c.mask),
      h('td', {}, c.presses),
      h('td', {}, c.down ? '●' : ''),
    ),
  );
  return h(
    'table',
    {},
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        headings.map((text) => h('th', {}, text)),
      ),
    ),
    h('tbody', {}, rows),
  );
}

/* The buttons learned so far, ready to paste into a layout file. */
function snippet(learned) {
  if (!Object.keys(learned).length) return null;
  const text = h(
    'textarea',
    { readonly: true, 'aria-label': tx('sniff.snippet_aria') },
    JSON.stringify(learned, null, 2),
  );
  return [h('h2', {}, tx('sniff.snippet_h')), text];
}

function baselineProgress(progress) {
  const fill = h('i', { style: `width:${Math.round(progress * 100)}%` });
  return h('div', {}, h('span', {}, tx('sniff.baseline')), h('div', { class: 'bar' }, fill));
}

function paint() {
  const box = $('#sniffbox');
  const sniff = S.sniff;
  if (!box || !sniff) return;
  if (sniff.phase === 'off') {
    box.replaceChildren(h('p', { class: 'muted' }, tx('sniff.off')));
    return;
  }
  box.replaceChildren(
    sniff.phase === 'baseline' ? baselineProgress(sniff.progress) : null,
    h('div', { class: 'hex' }, tx('sniff.info', { len: sniff.length, n: sniff.reports })),
    h('div', { class: 'hex' }, hexDump(sniff)),
    sniff.learning ? h('p', { class: 'warn' }, tx('sniff.waiting', { name: sniff.learning })) : null,
    candidateTable(sniff),
    (sniff.hints || []).map((hint) => h('p', { class: 'muted' }, hint)),
    snippet(sniff.layout_snippet || {}),
  );
}

export function renderSniffer(panel) {
  const action = (name) => guard(() => send(name));
  const learnName = h('input', {
    type: 'text',
    placeholder: 'M1',
    value: 'M1',
    size: 6,
    'aria-label': tx('sniff.name_aria'),
  });
  const learn = () => send('learn', learnName.value.trim());

  panel.replaceChildren(
    h('p', { class: 'muted' }, tx('sniff.help')),
    h(
      'div',
      { class: 'inline' },
      h('button', { class: 'primary', onclick: action('start') }, tx('sniff.start')),
      h('button', { onclick: action('reset') }, tx('common.reset')),
      h('button', { onclick: action('stop') }, tx('sniff.stop')),
      learnName,
      h('button', { onclick: guard(learn) }, tx('sniff.learn')),
    ),
    h('div', { id: 'sniffbox' }),
  );
  guard(refresh)();
  pollTimer = setInterval(
    guard(async () => {
      if (S.sniff && S.sniff.phase === 'off') return;
      await refresh();
    }),
    POLL_MS,
  );
}
