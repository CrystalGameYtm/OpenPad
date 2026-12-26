// @ts-check
/* Diagnostics tab: switches between latency statistics and the hex sniffer. */
import { h } from './dom.js';
import { renderSniffer, stopSniff } from './sniffer.js';
import { renderStats } from './stats.js';
import { S } from './state.js';
import { renderTab } from './tabs.js';

export { renderStats, stopSniff };

export function renderDiag(panel) {
  const views = [
    ['stats', tx('diag.latency')],
    ['sniff', tx('diag.sniffer')],
  ];
  const switcher = h(
    'div',
    { class: 'seg', role: 'tablist' },
    views.map(([id, title]) => {
      const onclick = () => {
        S.sub = id;
        renderTab();
      };
      return h('button', { role: 'tab', 'aria-selected': S.sub === id, onclick }, title);
    }),
  );
  const body = h('div');
  panel.replaceChildren(switcher, body);
  if (S.sub === 'sniff') {
    renderSniffer(body);
  } else {
    body.append(h('div', { id: 'stats' }));
    renderStats();
  }
}
