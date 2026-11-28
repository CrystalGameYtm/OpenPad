/* Triggers tab. */
import { queuePatch } from './data.js';
import { h } from './dom.js';
import { KEY_TARGETS, S, TARGETS } from './state.js';
import { renderTab } from './tabs.js';
import { check, curveEditor, slider } from './widgets.js';

/* ---------------------------------------------------------------- triggers */
function triggerCard(side, cfg) {
  const nm = side === 'left' ? 'LT' : 'RT', T = k => v => queuePatch({ triggers: { [side]: { [k]: v } } });
  const mode = h('select', { 'aria-label': tx('trig.mode_aria', { nm }), onchange: e => {
    cfg.mode = e.target.value; T('mode')(cfg.mode); renderTab();
  } }, [['analog', tx('trig.mode.analog')], ['digital', tx('trig.mode.digital')], ['off', tx('trig.mode.off')]]
    .map(([v, t]) => h('option', { value: v, selected: v === cfg.mode }, t)));
  const dl = h('datalist', { id: 'targets-' + side }, TARGETS.concat(KEY_TARGETS).map(t => h('option', { value: t })));
  const stageRow = (name, label, defAt) => {
    const st = (cfg.stages || {})[name] || { at: defAt, targets: [] };
    const inp = h('input', { type: 'text', value: st.targets.join(','), placeholder: tx('trig.placeholder'), list: 'targets-' + side,
      'aria-label': tx('trig.stage_target', { label, nm }), spellcheck: 'false' });
    inp.addEventListener('change', () => {
      const v = inp.value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
      T('stages')({ [name]: { targets: v, at: st.at } });
    });
    return h('div', {}, h('div', { class: 'inline' }, h('span', { class: 'muted' }, label), inp),
      slider(tx('trig.at'), st.at, 0.02, 1, 0.01, v => { st.at = v; T('stages')({ [name]: { at: v, targets: st.targets } }); }));
  };
  return h('div', { class: 'card' }, h('h2', {}, tx('trig.title', { nm })),
    h('div', { class: 'inline' }, h('span', { class: 'muted' }, tx('common.mode')), mode,
      check(tx('trig.invert'), cfg.invert, T('invert'))),
    cfg.mode === 'digital' ? slider(tx('trig.threshold'), cfg.threshold, 0.02, 1, 0.01, T('threshold')) : null,
    cfg.mode !== 'off' ? [
      slider(tx('trig.dz_start'), cfg.inner_deadzone, 0, 0.9, 0.01, T('inner_deadzone')),
      slider(tx('trig.dz_end'), cfg.outer_deadzone, 0.1, 1, 0.01, T('outer_deadzone')),
      slider(tx('common.sensitivity'), cfg.sensitivity, 0.1, 4, 0.05, T('sensitivity')),
      cfg.mode === 'analog' ? curveEditor(cfg.curve, T('curve')) : null] : null,
    h('h3', {}, tx('trig.stages_h')),
    h('p', { class: 'muted' }, tx('trig.stages_help')),
    dl, stageRow('soft', tx('trig.soft'), 0.3), stageRow('full', tx('trig.full'), 0.9),
    h('h3', {}, tx('trig.btn_analog', { nm })),
    slider(tx('trig.btn_value', { nm }), cfg.button_value, 0, 1, 0.01, T('button_value'),
      v => Math.round(v * 100) + '%'));
}

export function renderTriggers(p) {
  const pr = S.profile;
  p.replaceChildren(...['left', 'right'].map(side => triggerCard(side, pr.triggers[side])),
    h('div', { class: 'card' }, h('h2', {}, tx('common.general')),
      check(tx('trig.swap'), pr.swap_triggers, v => queuePatch({ swap_triggers: v }))));
}
