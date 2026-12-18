/* Macros tab: a timed sequence of presses that a button runs (see docs/profiles.md, "Macros"). */
import { queuePatch } from './data.js';
import { $, h } from './dom.js';
import { KEY_TARGETS, S, TARGETS } from './state.js';
import { renderTab } from './tabs.js';

/* One step per line: "tap A", "tap A 50" (hold in ms), "down A", "up A", "wait 100". Several targets: A+B. */
export const stepsToText = steps => (steps || []).map(st => st.wait !== undefined ? `wait ${st.wait}`
  : st.tap ? `tap ${st.tap.join('+')}${st.hold !== 30 ? ' ' + st.hold : ''}`
  : st.down ? `down ${st.down.join('+')}` : `up ${st.up.join('+')}`).join('\n');
export function textToSteps(text) {
  const steps = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const [op, arg, extra] = line.split(/\s+/);
    if (op === 'wait' && arg && !extra && /^\d+$/.test(arg)) steps.push({ wait: +arg });
    else if ((op === 'down' || op === 'up' || op === 'tap') && arg && (op === 'tap' ? (!extra || /^\d+$/.test(extra)) : !extra)) {
      const st = { [op]: arg.split('+').map(t => t.toUpperCase()) };
      if (op === 'tap' && extra) st.hold = +extra;
      steps.push(st);
    } else throw new Error(line);
  }
  return steps;
}

function macroCard(name, m) {
  const modes = [['once', tx('mac.once')], ['hold', tx('mac.hold')], ['toggle', tx('mac.toggle')]];
  const mode = h('select', { 'aria-label': tx('mac.mode_aria', { name }) },
    modes.map(([v, t]) => h('option', { value: v, selected: v === m.mode }, t)));
  const area = h('textarea', { rows: Math.max(4, (m.steps || []).length + 1), spellcheck: 'false',
    'aria-label': tx('mac.steps_aria', { name }), placeholder: tx('mac.placeholder') });
  area.style.width = '100%';
  area.value = stepsToText(m.steps);
  const save = () => {
    let steps;
    try { steps = textToSteps(area.value); } catch (e) {
      area.setCustomValidity(tx('mac.bad_line', { line: e.message })); area.reportValidity(); return;
    }
    area.setCustomValidity('');
    if (!steps.length) { area.setCustomValidity(tx('mac.empty')); area.reportValidity(); return; }
    S.profile.macros[name] = { mode: mode.value, steps };
    queuePatch({ macros: { [name]: { mode: mode.value, steps } } });
  };
  mode.addEventListener('change', save); area.addEventListener('change', save);
  const del = h('button', { type: 'button', 'aria-label': tx('mac.delete_aria', { name }), onclick: () => {
    delete S.profile.macros[name]; queuePatch({ macros: { [name]: null } }); renderTab();
  } }, tx('mac.delete'));
  return h('div', { class: 'card', id: 'macro-' + name },
    h('div', { class: 'inline' }, h('h2', {}, name), mode, del), area);
}

export function renderMacros(p, d) {
  if (!S.profile.macros) S.profile.macros = {};
  const macros = S.profile.macros;
  const free = (d.inputs || []).map(i => i[1]).filter(n => !macros[n]);
  const pick = h('select', { 'aria-label': tx('mac.add_aria') },
    free.map(n => h('option', { value: n, selected: n === S.sel }, n)));
  const add = h('button', { type: 'button', disabled: !free.length, onclick: () => {
    const name = pick.value; if (!name) return;
    const m = { mode: 'once', steps: [{ tap: [TARGETS[0]] }] };
    macros[name] = m; queuePatch({ macros: { [name]: m } }); S.sel = name; renderTab();
  } }, tx('mac.add'));
  const names = Object.keys(macros);
  p.replaceChildren(h('p', { class: 'muted' }, tx('mac.help')),
    h('datalist', { id: 'macro-targets' }, TARGETS.concat(KEY_TARGETS).map(t => h('option', { value: t }))),
    h('div', { class: 'inline' }, h('span', {}, tx('mac.trigger')), pick, add),
    names.length ? names.map(n => macroCard(n, macros[n])) : h('p', { class: 'muted' }, tx('mac.none')));
  const mine = $('#macro-' + CSS.escape(S.sel || ''));
  if (mine) mine.scrollIntoView({ block: 'nearest' });
}
