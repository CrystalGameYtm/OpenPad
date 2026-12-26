// @ts-check
/* Shared UI state and constants. */
import { $ } from './dom.js';

export const EXTRAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'C', 'Z'];

export const TARGETS = [
  ...['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'BACK', 'START', 'GUIDE', 'LS', 'RS'],
  ...['UP', 'DOWN', 'LEFT', 'RIGHT'],
  ...EXTRAS,
];

/* Keyboard/mouse as a button target (the virtual uinput keyboard): KEY_<name>, MOUSE_<button>. */
const key = (name) => 'KEY_' + name;
export const KEY_TARGETS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890'.split('').map(key),
  ...Array.from({ length: 12 }, (_, i) => key('F' + (i + 1))),
  ...['SPACE', 'ENTER', 'ESC', 'TAB', 'BACKSPACE', 'LEFTSHIFT', 'LEFTCTRL', 'LEFTALT'].map(key),
  ...['UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME', 'END', 'PAGEUP', 'PAGEDOWN', 'INSERT', 'DELETE'].map(key),
  ...['RIGHTSHIFT', 'RIGHTCTRL', 'RIGHTALT', 'LEFTMETA', 'CAPSLOCK', 'LEFTBRACE', 'RIGHTBRACE'].map(key),
  ...['SEMICOLON', 'APOSTROPHE', 'BACKSLASH', 'GRAVE', 'MINUS', 'EQUAL', 'COMMA', 'DOT', 'SLASH'].map(key),
  ...['VOLUMEUP', 'VOLUMEDOWN', 'MUTE', 'PLAYPAUSE', 'NEXTSONG', 'PREVIOUSSONG'].map(key),
  ...['LEFT', 'RIGHT', 'MIDDLE', 'SIDE', 'EXTRA'].map((button) => 'MOUSE_' + button),
];

/**
 * @typedef {object} State
 * @property {Device[]} devices
 * @property {string | null} dev id of the selected device
 * @property {Profile | null} profile the live profile of that device
 * @property {string | null} profileName
 * @property {ProfileEntry[]} profiles
 * @property {string[]} warnings
 * @property {LiveState | null} live the latest input state from the WebSocket
 * @property {Record<string, DeviceStats>} stats by device id
 * @property {boolean} daemon is the daemon connected
 * @property {SniffState | null} sniff
 * @property {string} tab
 * @property {string} sub sub-tab of Diagnostics
 * @property {boolean} dirty the live widgets need a redraw
 * @property {SystemInfo | null} sys
 * @property {string | null} sel the selected input (diagram, chips and the Buttons tab stay in sync)
 * @property {boolean} unsaved the live profile differs from the saved one
 */

/** @type {State} */
export const S = {
  devices: [],
  dev: null,
  profile: null,
  profileName: null,
  profiles: [],
  warnings: [],
  live: null,
  stats: {},
  daemon: false,
  sniff: null,
  tab: 'buttons',
  sub: 'stats',
  dirty: true,
  sys: null,
  sel: null,
  unsaved: false,
};

/**
 * "Unsaved changes" marker: edits apply to the running profile at once; Save writes them to the profile file.
 * @param {boolean} unsaved
 */
export function markUnsaved(unsaved) {
  S.unsaved = unsaved;
  const badge = $('#unsaved');
  if (badge) badge.hidden = !unsaved;
  const save = $('#prof-save');
  if (save) save.classList.toggle('primary', unsaved);
}

export const curDev = () => S.devices.find((d) => d.id === S.dev) || null;
