/* Buttons tab: the table, the detail card and the selection of an input. */
import { guard } from './api.js';
import { queuePatch } from './data.js';
import { $, h } from './dom.js';
import { KEY_TARGETS, S, TARGETS, curDev } from './state.js';
import { renderTab } from './tabs.js';

/* ---------------------------------------------------------------- remapping */
/* Overview (the table) and details (the card with the editor of the selected input). The diagram, the chips under it
 * and the table select the same input, so one editor serves all of them. */
const defaultTarget = (d, name) => d.default_targets && d.default_targets[name] !== undefined ? d.default_targets[name]
  : (name.startsWith('DPAD_') ? name.slice(5) : null);
const targetText = (bm, name) => bm[name] ? (bm[name] === 'NONE' ? 'NONE' : bm[name].join(',')) : '';

export function selectInput(name) {
  const d = curDev();
  if (!d || !d.inputs || !d.inputs.some(i => i[1] === name)) return;
  S.sel = name; S.dirty = true;
  if (S.tab !== 'buttons' && d.open && !d.sniff_only && S.profile) S.tab = 'buttons';
  renderTab();
  const det = $('#detail'); if (det) det.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function renderDetail(d) {
  const box = h('div', { id: 'detail', class: 'card detail', 'aria-live': 'polite' });
  const name = S.sel;
  if (!name || !(d.inputs || []).some(i => i[1] === name)) {
    box.append(h('p', { class: 'muted' }, tx('btn.select_hint')));
    return box;
  }
  const bm = S.profile.button_map || {}, def = defaultTarget(d, name);
  const inp = h('input', { type: 'text', value: targetText(bm, name), placeholder: def || '—', list: 'targets', 'aria-label': tx('btn.target_for', { name }), spellcheck: 'false' });
  const setCell = v => { const c = document.querySelector(`#panel tr[data-n="${CSS.escape(name)}"] .cur`); if (c) c.textContent = v || '—'; };
  inp.addEventListener('change', () => {
    const v = inp.value.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
    queuePatch({ button_map: { [name]: v.length === 0 ? null : (v[0] === 'NONE' ? 'NONE' : v) } });
    setCell(v.join(','));
  });
  const reset = h('button', { 'aria-label': tx('btn.reset_one', { name }), title: tx('btn.reset_title'), onclick: () => {
    inp.value = ''; queuePatch({ button_map: { [name]: null } }); setCell(''); } }, tx('btn.reset_short'));
  box.append(h('h3', {}, name), h('p', { class: 'muted' }, tx('btn.default_is', { v: def || '—' })),
    h('div', { class: 'inline' }, inp, reset));
  return box;
}

export function renderButtons(p, d) {
  const bm = S.profile.button_map || {};
  const dl = h('datalist', { id: 'targets' }, TARGETS.concat(KEY_TARGETS).map(t => h('option', { value: t })));
  const rows = (d.inputs || []).map(([bit, name]) => {
    const def = defaultTarget(d, name);
    const tr = h('tr', { 'data-n': name, class: name === S.sel ? 'sel' : '', onclick: () => selectInput(name) },
      h('td', { class: 'hex' }, h('button', { type: 'button', class: 'link', 'aria-pressed': name === S.sel, onclick: e => { e.stopPropagation(); selectInput(name); } }, name)),
      h('td', { class: 'muted' }, def || '—'), h('td', { class: 'cur' }, targetText(bm, name) || '—'));
    return tr;
  });
  p.replaceChildren(h('p', { class: 'muted' }, tx('btn.help')),
    dl, renderDetail(d),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, tx('btn.col_in')), h('th', {}, tx('btn.col_def')), h('th', {}, tx('btn.col_target')))), h('tbody', {}, rows)),
    h('div', { class: 'inline' }, h('button', { onclick: guard(async () => {
      if (!confirm(tx('btn.reset_all_confirm'))) return;
      const patch = {}; for (const k of Object.keys(S.profile.button_map || {})) patch[k] = null;
      queuePatch({ button_map: patch }); setTimeout(renderTab, 200);
    }) }, tx('btn.reset_all'))));
}
