// @ts-check
/* A full ANSI keyboard as data. The grid has 4 columns per key unit (1u), so 1.25u = 5 columns.
 * Blocks left to right: main keys (60 columns), navigation (12), numpad (16), with 2 empty columns between them.
 * A row item is [target, caption, columns, rows]; a plain number is a gap of that many columns. */

export const KEYBOARD_COLUMNS = 92;

/** @typedef {[target: string, caption: string, columns?: number, rows?: number] | number} KeyItem */

/** 1u keys whose target is KEY_<letter>. */
const letters = (/** @type {string} */ text) => [...text].map((c) => /** @type {KeyItem} */ ([c, c]));
const functionKeys = (/** @type {number} */ from) =>
  Array.from({ length: 4 }, (_, i) => /** @type {KeyItem} */ ([`F${from + i}`, `F${from + i}`]));

/** @type {{ main: KeyItem[], nav: KeyItem[], pad: KeyItem[] }[]} top to bottom */
export const KEYBOARD_ROWS = [
  {
    main: [['ESC', 'Esc'], 4, ...functionKeys(1), 2, ...functionKeys(5), 2, ...functionKeys(9)],
    nav: [
      ['SYSRQ', 'PrtSc'],
      ['SCROLLLOCK', 'ScrLk'],
      ['PAUSE', 'Pause'],
    ],
    pad: [],
  },
  {
    main: [['GRAVE', '`'], ...letters('1234567890'), ['MINUS', '-'], ['EQUAL', '='], ['BACKSPACE', '⌫ Bksp', 8]],
    nav: [
      ['INSERT', 'Ins'],
      ['HOME', 'Home'],
      ['PAGEUP', 'PgUp'],
    ],
    pad: [
      ['NUMLOCK', 'Num'],
      ['KPSLASH', '/'],
      ['KPASTERISK', '*'],
      ['KPMINUS', '−'],
    ],
  },
  {
    main: [
      ['TAB', 'Tab', 6],
      ...letters('QWERTYUIOP'),
      ['LEFTBRACE', '['],
      ['RIGHTBRACE', ']'],
      ['BACKSLASH', '\\', 6],
    ],
    nav: [
      ['DELETE', 'Del'],
      ['END', 'End'],
      ['PAGEDOWN', 'PgDn'],
    ],
    pad: [
      ['KP7', '7'],
      ['KP8', '8'],
      ['KP9', '9'],
      ['KPPLUS', '+', 4, 2],
    ],
  },
  {
    main: [
      ['CAPSLOCK', 'Caps', 7],
      ...letters('ASDFGHJKL'),
      ['SEMICOLON', ';'],
      ['APOSTROPHE', "'"],
      ['ENTER', 'Enter', 9],
    ],
    nav: [],
    pad: [
      ['KP4', '4'],
      ['KP5', '5'],
      ['KP6', '6'],
    ],
  },
  {
    main: [
      ['LEFTSHIFT', 'Shift', 9],
      ...letters('ZXCVBNM'),
      ['COMMA', ','],
      ['DOT', '.'],
      ['SLASH', '/'],
      ['RIGHTSHIFT', 'Shift', 11],
    ],
    nav: [4, ['UP', '↑']],
    pad: [
      ['KP1', '1'],
      ['KP2', '2'],
      ['KP3', '3'],
      ['KPENTER', 'Ent', 4, 2],
    ],
  },
  {
    main: [
      ['LEFTCTRL', 'Ctrl', 5],
      ['LEFTMETA', 'Super', 5],
      ['LEFTALT', 'Alt', 5],
      ['SPACE', 'Space', 25],
      ['RIGHTALT', 'Alt', 5],
      ['RIGHTMETA', 'Super', 5],
      ['MENU', 'Menu', 5],
      ['RIGHTCTRL', 'Ctrl', 5],
    ],
    nav: [
      ['LEFT', '←'],
      ['DOWN', '↓'],
      ['RIGHT', '→'],
    ],
    pad: [
      ['KP0', '0', 8],
      ['KPDOT', '.'],
    ],
  },
];

/* Keys that sit apart on real keyboards. */
export const MEDIA_KEYS = [
  ['PREVIOUSSONG', '⏮ Prev'],
  ['PLAYPAUSE', '⏯ Play'],
  ['NEXTSONG', '⏭ Next'],
  ['STOPCD', '⏹ Stop'],
  ['MUTE', 'Mute'],
  ['VOLUMEDOWN', 'Vol −'],
  ['VOLUMEUP', 'Vol +'],
];
