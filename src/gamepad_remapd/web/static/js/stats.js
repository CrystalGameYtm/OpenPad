// @ts-check
/* Latency statistics: the program's own delay and how regularly the gamepad's reports arrive. */
import { api, guard } from './api.js';
import { $, h } from './dom.js';
import { S } from './state.js';

const BUDGET_US = 1500; // the input lag target

const resetStats = async () => {
  await api('POST', `/api/devices/${S.dev}/stats/reset`);
};

const table = (rows) =>
  h(
    'table',
    {},
    rows.map(([label, value]) => h('tr', {}, h('td', {}, label), h('td', { class: 'hex' }, value))),
  );

/** @param {DeviceStats} stats */
function processingCard(stats) {
  const columns = tx('stats.cols').split('|');
  const load = Math.min(100, ((stats.p99_us || 0) / BUDGET_US) * 100);
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('stats.h')),
    table([
      [columns[0], stats.count],
      [columns[1], stats.mean_us],
      ['p50', stats.p50_us],
      ['p99', stats.p99_us],
      ['p99.9', stats.p999_us],
      [columns[2], stats.max_us],
      [columns[3], stats.dropped],
    ]),
    h('div', { class: 'bar', title: tx('stats.budget') }, h('i', { style: `width:${load}%` })),
    h('p', { class: 'muted' }, tx('stats.note')),
    h('button', { onclick: guard(resetStats) }, tx('common.reset')),
  );
}

/** @param {DeviceStats} stats */
function arrivalCard(stats) {
  const columns = tx('stats.in_cols').split('|');
  const values = [stats.rate_hz, stats.gap_ms, stats.gap_max_ms, stats.gaps20, stats.gaps50, stats.gaps100];
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('stats.in_h')),
    table(values.map((value, i) => [columns[i], value ?? '–'])),
    h('p', { class: 'muted' }, tx('stats.in_note')),
  );
}

/** Redraws the statistics if they are on screen. */
export function renderStats() {
  const box = $('#stats');
  if (!box) return;
  const stats = S.stats[S.dev];
  if (!stats || !stats.count) {
    box.replaceChildren(h('p', { class: 'muted' }, tx('stats.none')));
    return;
  }
  box.replaceChildren(processingCard(stats), arrivalCard(stats));
}
