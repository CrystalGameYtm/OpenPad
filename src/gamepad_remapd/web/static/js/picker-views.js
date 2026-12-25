// @ts-check
/* The three pages of the target picker: gamepad, keyboard, mouse.
 * Each view gets `picker.bind(element, target)` to make an element clickable and highlighted when selected. */
import { h } from './dom.js';
import { KEYBOARD_COLUMNS, KEYBOARD_ROWS, MEDIA_KEYS } from './keyboard-layout.js';
import { PAD_BODY, PAD_DPAD_CENTER, PAD_HEIGHT, PAD_ICONS, PAD_SHAPES, PAD_WIDTH } from './pad-geometry.js';

/** @typedef {import('./keyboard-layout.js').KeyItem} KeyItem */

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

/** SVG text, vertically centered. `inside` marks text drawn on top of a button (it changes color when selected). */
const caption = (
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {string} */ text,
  anchor = 'middle',
  inside = true,
) =>
  svg(
    'text',
    { x, y, 'text-anchor': anchor, 'dominant-baseline': 'central', class: inside ? 'inside' : 'outside' },
    text,
  );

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
function keyButton(/** @type {Picker} */ picker, /** @type {string} */ target, /** @type {string} */ text) {
  const button = h('button', { type: 'button', class: 'pk-key', title: target }, text);
  return picker.bind(button, target);
}

/* ---------------------------------------------------------------- gamepad */
/* Captions of the small buttons, where the full name does not fit. */
const SHORT_LABELS = { GUIDE: 'G', UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→' };

export function padView(/** @type {Picker} */ picker) {
  const buttons = PAD_SHAPES.map((s) => {
    const shape = s.r
      ? svg('circle', { cx: s.cx, cy: s.cy, r: s.r })
      : svg('rect', { x: s.x, y: s.y, width: s.w, height: s.h, rx: 6 });
    const label = SHORT_LABELS[s.n] || s.n;
    const center = s.r ? [s.cx, s.cy] : [s.x + s.w / 2, s.y + s.h / 2];
    const text = PAD_ICONS[s.n]
      ? svg('path', { class: 'pk-icon', d: PAD_ICONS[s.n], transform: `translate(${center[0]} ${center[1]})` })
      : caption(center[0], center[1], label);
    return svgButton(picker, s.n, s.n, shape, text);
  });
  return svg(
    'svg',
    { viewBox: `0 0 ${PAD_WIDTH} ${PAD_HEIGHT}`, class: 'pk-pad', role: 'group', 'aria-label': tx('pick.tab_pad') },
    svg('path', { class: 'pk-shape', d: PAD_BODY }),
    svg('rect', {
      class: 'pk-shape',
      x: PAD_DPAD_CENTER.x,
      y: PAD_DPAD_CENTER.y,
      width: PAD_DPAD_CENTER.w,
      height: PAD_DPAD_CENTER.h,
    }),
    buttons,
  );
}

/* ---------------------------------------------------------------- keyboard */
/* Where each block starts and which row of the grid each layout row takes (row 2 is the gap under F1–F12). */
const BLOCK_START = { main: 1, nav: 63, pad: 77 };
const GRID_ROWS = [1, 3, 4, 5, 6, 7];

/** Place the keys of one block of one row on the grid. */
function placeKeys(/** @type {Picker} */ picker, /** @type {KeyItem[]} */ items, /** @type {number} */ column, row) {
  const keys = [];
  for (const item of items) {
    if (typeof item === 'number') {
      column += item;
      continue;
    }
    const [name, text, columns = 4, rows = 1] = item;
    const key = /** @type {HTMLElement} */ (keyButton(picker, 'KEY_' + name, text));
    key.style.gridColumn = `${column} / span ${columns}`;
    key.style.gridRow = `${row} / span ${rows}`;
    keys.push(key);
    column += columns;
  }
  return keys;
}

export function keyboardView(/** @type {Picker} */ picker) {
  const keys = KEYBOARD_ROWS.flatMap((blocks, i) =>
    Object.entries(BLOCK_START).flatMap(([block, start]) => placeKeys(picker, blocks[block], start, GRID_ROWS[i])),
  );
  const grid = h('div', { class: 'pk-kbd' }, keys);
  grid.style.setProperty('--pk-columns', String(KEYBOARD_COLUMNS));
  const media = MEDIA_KEYS.map(([name, text]) => keyButton(picker, 'KEY_' + name, text));
  return h('div', {}, h('div', { class: 'pk-scroll' }, grid), h('div', { class: 'pk-row' }, media));
}

/* ---------------------------------------------------------------- mouse */
/* One drawing of a mouse seen from above. Left and right carry their names inside; the small parts
 * (wheel, side buttons) get a name next to them with a leader line. SIDE is "back", EXTRA is "forward". */
const MOUSE_PARTS = () => [
  {
    target: 'MOUSE_LEFT',
    name: tx('pick.m_left'),
    shape: () => svg('path', { d: 'M156 20 C105 22 72 60 70 130 V146 H156 Z' }),
    text: { x: 108, y: 110 },
  },
  {
    target: 'MOUSE_RIGHT',
    name: tx('pick.m_right'),
    shape: () => svg('path', { d: 'M164 20 C215 22 248 60 250 130 V146 H164 Z' }),
    text: { x: 212, y: 110 },
  },
  {
    target: 'MOUSE_MIDDLE',
    name: tx('pick.m_middle'),
    shape: () => svg('rect', { x: 147, y: 48, width: 26, height: 62, rx: 13 }),
    text: { x: 160, y: -6, anchor: 'middle', line: 'M160 48 V6' },
  },
  {
    target: 'MOUSE_EXTRA',
    name: tx('pick.m_extra'),
    shape: () => svg('rect', { x: 62, y: 158, width: 22, height: 46, rx: 8 }),
    text: { x: 40, y: 172, anchor: 'end', line: 'M62 178 L44 173' },
  },
  {
    target: 'MOUSE_SIDE',
    name: tx('pick.m_side'),
    shape: () => svg('rect', { x: 62, y: 210, width: 22, height: 46, rx: 8 }),
    text: { x: 40, y: 244, anchor: 'end', line: 'M62 236 L44 243' },
  },
];

export function mouseView(/** @type {Picker} */ picker) {
  const buttons = MOUSE_PARTS().map(({ target, name, shape, text }) =>
    svgButton(
      picker,
      target,
      name,
      shape(),
      ...(text.line ? [svg('path', { class: 'pk-lead-line', d: text.line })] : []),
      caption(text.x, text.y, name, text.anchor, !text.line),
    ),
  );
  return h(
    'div',
    {},
    svg(
      'svg',
      { viewBox: '-70 -18 460 352', class: 'pk-mouse-svg', role: 'group', 'aria-label': tx('pick.tab_mouse') },
      svg('path', { class: 'pk-shape', d: 'M70 150 H250 V230 C250 292 212 326 160 326 C108 326 70 292 70 230 Z' }),
      buttons,
    ),
  );
}
