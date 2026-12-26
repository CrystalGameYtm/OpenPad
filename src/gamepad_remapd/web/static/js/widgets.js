// @ts-check
/* Reusable controls: slider, checkbox, response-curve editor. */
import { h } from './dom.js';

const twoDecimals = (value) => (+value).toFixed(2);

/**
 * A labelled range input with its value shown next to it.
 * @param {string} label
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @param {number} step
 * @param {(value: number) => void} onInput
 * @param {(value: number | string) => string | number} [format]
 */
export function slider(label, value, min, max, step, onInput, format = twoDecimals) {
  const output = h('output', {}, format(value));
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  input.addEventListener('input', () => {
    output.textContent = format(input.value);
    onInput(+input.value);
  });
  return h('div', { class: 'row' }, h('span', {}, label), input, output);
}

/**
 * A checkbox with a label.
 * @param {string} label
 * @param {boolean} value
 * @param {(checked: boolean) => void} onChange
 */
export function check(label, value, onChange) {
  const box = h('input', { type: 'checkbox', checked: !!value });
  box.addEventListener('change', () => onChange(box.checked));
  return h('label', {}, box, ' ', label);
}

/* ---------------------------------------------------------------- response curves */

const CURVE_SIZE = 144;

/* For each curve type: the defaults, the single parameter (if any) and the function.
 * The functions mirror logic/curves.py and are used for the preview only. */
const CURVES = {
  linear: { defaults: {}, fn: () => (t) => t },
  power: {
    defaults: { exponent: 1.6 },
    param: { name: 'exponent', min: 0.4, max: 4, step: 0.05 },
    fn: (c) => (t) => Math.pow(t, c.exponent),
  },
  smooth: {
    defaults: { strength: 1 },
    param: { name: 'strength', min: 0, max: 1, step: 0.05 },
    fn: (c) => (t) => (1 - c.strength) * t + c.strength * t * t * (3 - 2 * t),
  },
  expo: {
    defaults: { k: 3 },
    param: { name: 'k', min: -8, max: 8, step: 0.25, whenZero: 0.25 }, // k = 0 would divide by zero
    fn: (c) => (t) => Math.expm1(c.k * t) / Math.expm1(c.k),
  },
};

function drawCurve(canvas, curve) {
  const context = canvas.getContext('2d');
  const style = getComputedStyle(document.documentElement);
  context.clearRect(0, 0, CURVE_SIZE, CURVE_SIZE);
  context.strokeStyle = style.getPropertyValue('--line');
  context.strokeRect(0.5, 0.5, CURVE_SIZE - 1, CURVE_SIZE - 1);

  context.strokeStyle = style.getPropertyValue('--accent');
  context.lineWidth = 2;
  context.beginPath();
  const fn = (CURVES[curve.type] || CURVES.linear).fn(curve);
  const span = CURVE_SIZE - 2;
  for (let i = 0; i <= 64; i++) {
    const t = i / 64;
    const y = Math.min(1, Math.max(0, fn(t)));
    context[i ? 'lineTo' : 'moveTo'](t * span + 1, CURVE_SIZE - 1 - y * span);
  }
  context.stroke();
}

/**
 * Preview, type selector and the parameter slider of a response curve.
 * @param {Curve | undefined} curve
 * @param {(curve: Curve) => void} onChange
 */
export function curveEditor(curve, onChange) {
  const initial = curve || { type: 'linear' };
  const canvas = h('canvas', { width: CURVE_SIZE, height: CURVE_SIZE });
  const paramBox = h('div');

  const show = (current) => {
    drawCurve(canvas, current);
    const param = CURVES[current.type]?.param;
    if (!param) {
      paramBox.replaceChildren();
      return;
    }
    const onParam = (value) => {
      const next = { type: current.type, [param.name]: value || param.whenZero || value };
      onChange(next);
      drawCurve(canvas, next);
    };
    const { name, min, max, step } = param;
    paramBox.replaceChildren(slider(name, current[name], min, max, step, onParam));
  };

  const select = h(
    'select',
    { 'aria-label': tx('curve.type') },
    Object.keys(CURVES).map((type) => h('option', { value: type, selected: type === initial.type }, type)),
  );
  select.addEventListener('change', () => {
    const next = { type: select.value, ...CURVES[select.value].defaults };
    onChange(next);
    show(next);
  });

  show(initial);
  return h('div', { class: 'curve' }, canvas, h('div', { style: 'flex:1' }, select, paramBox));
}
