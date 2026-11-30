/* Reusable controls: slider, checkbox, response-curve editor. */
import { h } from './dom.js';

/* ---------------------------------------------------------------- sliders */
export function slider(label, value, min, max, step, onInput, fmt = v => (+v).toFixed(2)) {
  const out = h('output', {}, fmt(value));
  const inp = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  inp.addEventListener('input', () => { out.textContent = fmt(inp.value); onInput(+inp.value); });
  return h('div', { class: 'row' }, h('span', {}, label), inp, out);
}
export function check(label, value, onChange) {
  const c = h('input', { type: 'checkbox', checked: !!value });
  c.addEventListener('change', () => onChange(c.checked));
  return h('label', {}, c, ' ', label);
}

/* Curve: a mirror of the python functions from logic/curves.py (for preview only). */
function curveFn(c) {
  switch (c.type) {
    case 'power': return t => Math.pow(t, c.exponent);
    case 'smooth': return t => (1 - c.strength) * t + c.strength * t * t * (3 - 2 * t);
    case 'expo': return t => Math.expm1(c.k * t) / Math.expm1(c.k);
    default: return t => t;
  }
}
export function curveEditor(curve, onChange) {
  curve = curve || { type: 'linear' };
  const cv = h('canvas', { width: 144, height: 144 });
  const draw = c => {
    const g = cv.getContext('2d'), s = getComputedStyle(document.documentElement);
    g.clearRect(0, 0, 144, 144); g.strokeStyle = s.getPropertyValue('--line'); g.strokeRect(.5, .5, 143, 143);
    g.strokeStyle = s.getPropertyValue('--accent'); g.lineWidth = 2; g.beginPath();
    const f = curveFn(c);
    for (let i = 0; i <= 64; i++) { const t = i / 64, y = Math.min(1, Math.max(0, f(t))); g[i ? 'lineTo' : 'moveTo'](t * 142 + 1, 143 - y * 142); }
    g.stroke();
  };
  const defaults = { linear: {}, power: { exponent: 1.6 }, smooth: { strength: 1 }, expo: { k: 3 } };
  const sel = h('select', { 'aria-label': tx('curve.type') }, ['linear', 'power', 'smooth', 'expo'].map(t => h('option', { value: t, selected: t === curve.type }, t)));
  const param = h('div');
  const build = c => {
    draw(c);
    const send = nc => { onChange(nc); draw(nc); };
    if (c.type === 'power') param.replaceChildren(slider('exponent', c.exponent, 0.4, 4, 0.05, v => send({ type: 'power', exponent: v })));
    else if (c.type === 'smooth') param.replaceChildren(slider('strength', c.strength, 0, 1, 0.05, v => send({ type: 'smooth', strength: v })));
    else if (c.type === 'expo') param.replaceChildren(slider('k', c.k, -8, 8, 0.25, v => send({ type: 'expo', k: v || 0.25 })));
    else param.replaceChildren();
  };
  sel.addEventListener('change', () => { const c = { type: sel.value, ...defaults[sel.value] }; onChange(c); build(c); });
  build(curve);
  return h('div', { class: 'curve' }, cv, h('div', { style: 'flex:1' }, sel, param));
}
