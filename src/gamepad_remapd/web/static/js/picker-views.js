// @ts-check
/* The three pages of the target picker: gamepad, keyboard, mouse.
 * Each view gets `picker.bind(element, target)` to make an element clickable and highlighted when selected. */
import { h } from './dom.js';
import { PAD_HEIGHT, PAD_SHAPES, PAD_WIDTH } from './pad-geometry.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Like h(), but for SVG elements.
 * @param {string} tag
 * @param {Record<string, unknown>} [attrs]
 * @param {...unknown} kids
 */
function svg(tag, attrs, ...kids) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs || {})) {
    if (value != null && value !== false) element.setAttribute(name, value === true ? '' : String(value));
  }
  for (const kid of kids.flat()) {
    if (kid != null) element.append(kid instanceof Node ? kid : String(kid));
  }
  return element;
}

/** Centered SVG text. */
const caption = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ text) =>
  svg('text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, text);

/**
 * A clickable SVG group.
 * @param {Picker} picker
 * @param {string} target
 * @param {string} ariaLabel
 * @param {...Element} parts
 */
function svgButton(picker, target, ariaLabel, ...parts) {
  const group = svg('g', { class: 'pk-btn', role: 'button', tabindex: '0', 'aria-label': ariaLabel }, ...parts);
  return picker.bind(group, target);
}

/** A keyboard-style HTML button. */
function keyButton(
  /** @type {Picker} */ picker,
  /** @type {string} */ target,
  /** @type {string} */ text,
  wide = false,
) {
  const button = h('button', { type: 'button', class: wide ? 'pk-key wide' : 'pk-key' }, text);
  return picker.bind(button, target);
}

/* ---------------------------------------------------------------- gamepad */
export function padView(/** @type {Picker} */ picker) {
  const buttons = PAD_SHAPES.map((s) => {
    const shape = s.r
      ? svg('circle', { cx: s.cx, cy: s.cy, r: s.r })
      : svg('rect', { x: s.x, y: s.y, width: s.w, height: s.h, rx: 6 });
    const text = s.r ? caption(s.cx, s.cy, s.n) : caption(s.x + s.w / 2, s.y + s.h / 2, s.n);
    return svgButton(picker, s.n, s.n, shape, text);
  });
  return svg(
    'svg',
    { viewBox: `0 0 ${PAD_WIDTH} ${PAD_HEIGHT}`, class: 'pk-pad', role: 'group', 'aria-label': tx('pick.tab_pad') },
    svg('rect', { class: 'pk-body-shape', x: 40, y: 90, width: 680, height: 290, rx: 120 }),
    buttons,
  );
}

/* ---------------------------------------------------------------- keyboard */
/* Letter rows with their left offset in px, like a real keyboard. */
const LETTER_ROWS = /** @type {[string, number][]} */ ([
  ['1234567890', 0],
  ['QWERTYUIOP', 12],
  ['ASDFGHJKL', 24],
  ['ZXCVBNM', 40],
]);

/* [target, caption] of the keys that are not a letter or a digit. */
const NAMED_KEYS = [
  ['KEY_ESC', 'Esc'],
  ['KEY_TAB', 'Tab'],
  ['KEY_LEFTSHIFT', 'Shift'],
  ['KEY_LEFTCTRL', 'Ctrl'],
  ['KEY_LEFTALT', 'Alt'],
  ['KEY_SPACE', 'Space'],
  ['KEY_ENTER', 'Enter'],
  ['KEY_BACKSPACE', '⌫'],
  ['KEY_DELETE', 'Del'],
  ['KEY_INSERT', 'Ins'],
  ['KEY_HOME', 'Home'],
  ['KEY_END', 'End'],
  ['KEY_PAGEUP', 'PgUp'],
  ['KEY_PAGEDOWN', 'PgDn'],
  ['KEY_UP', '↑'],
  ['KEY_DOWN', '↓'],
  ['KEY_LEFT', '←'],
  ['KEY_RIGHT', '→'],
  ['KEY_GRAVE', '`'],
  ['KEY_MINUS', '-'],
  ['KEY_EQUAL', '='],
  ['KEY_COMMA', ','],
  ['KEY_DOT', '.'],
  ['KEY_SLASH', '/'],
  ['KEY_VOLUMEDOWN', 'Vol−'],
  ['KEY_VOLUMEUP', 'Vol+'],
  ['KEY_MUTE', 'Mute'],
  ['KEY_PREVIOUSSONG', '⏮'],
  ['KEY_PLAYPAUSE', '⏯'],
  ['KEY_NEXTSONG', '⏭'],
];

export function keyboardView(/** @type {Picker} */ picker) {
  const functionKeys = Array.from({ length: 12 }, (_, i) => keyButton(picker, `KEY_F${i + 1}`, `F${i + 1}`));
  const letterRows = LETTER_ROWS.map(([letters, offset]) => {
    const keys = [...letters].map((letter) => keyButton(picker, 'KEY_' + letter, letter));
    return h('div', { class: 'pk-row', style: `padding-left:${offset}px` }, keys);
  });
  const namedKeys = NAMED_KEYS.map(([target, text]) => keyButton(picker, target, text, true));
  return h(
    'div',
    { class: 'pk-kbd' },
    h('div', { class: 'pk-row' }, functionKeys),
    letterRows,
    h('div', { class: 'pk-row pk-wrap' }, namedKeys),
  );
}

/* ---------------------------------------------------------------- mouse */
/* Outline path and caption position of each mouse button. */
const MOUSE_PARTS = () => [
  { target: 'MOUSE_LEFT', name: tx('pick.m_left'), path: 'M60 20 H100 V90 H20 V60 Q20 25 60 20 Z', at: [62, 62] },
  { target: 'MOUSE_RIGHT', name: tx('pick.m_right'), path: 'M104 20 Q145 25 145 60 V90 H104 Z', at: [126, 62] },
  { target: 'MOUSE_MIDDLE', name: tx('pick.m_middle'), path: 'M92 30 H112 V70 H92 Z', at: [102, 50] },
  { target: 'MOUSE_SIDE', name: tx('pick.m_side'), path: 'M2 100 H20 V135 H2 Z', at: [11, 118] },
  { target: 'MOUSE_EXTRA', name: tx('pick.m_extra'), path: 'M2 140 H20 V175 H2 Z', at: [11, 158] },
];

export function mouseView(/** @type {Picker} */ picker) {
  const parts = MOUSE_PARTS();
  const drawing = parts.map((part) =>
    svgButton(
      picker,
      part.target,
      part.name,
      svg('path', { d: part.path }),
      caption(part.at[0], part.at[1], part.name.slice(0, 1)),
    ),
  );
  const list = parts.map((part) => keyButton(picker, part.target, part.name, true));
  return h(
    'div',
    { class: 'pk-mouse' },
    svg(
      'svg',
      { viewBox: '0 0 165 200', class: 'pk-mouse-svg', role: 'group', 'aria-label': tx('pick.tab_mouse') },
      drawing,
    ),
    h('div', { class: 'pk-row pk-wrap' }, list),
  );
}
