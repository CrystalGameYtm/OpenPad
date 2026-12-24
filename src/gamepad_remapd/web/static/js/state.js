/* Shared UI state and constants. */
import { $ } from './dom.js';

export const TARGETS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'BACK', 'START', 'GUIDE', 'LS', 'RS',
  'UP', 'DOWN', 'LEFT', 'RIGHT', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'C', 'Z'];
/* Keyboard/mouse as a button target (the virtual uinput keyboard): KEY_<name>, MOUSE_<button>. */
export const KEY_TARGETS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890'.split('').map(c => 'KEY_' + c),
  ...Array.from({ length: 12 }, (_, i) => 'KEY_F' + (i + 1)),
  'KEY_SPACE', 'KEY_ENTER', 'KEY_ESC', 'KEY_TAB', 'KEY_BACKSPACE', 'KEY_LEFTSHIFT', 'KEY_LEFTCTRL', 'KEY_LEFTALT',
  'KEY_UP', 'KEY_DOWN', 'KEY_LEFT', 'KEY_RIGHT', 'KEY_HOME', 'KEY_END', 'KEY_PAGEUP', 'KEY_PAGEDOWN', 'KEY_INSERT', 'KEY_DELETE',
  'KEY_RIGHTSHIFT', 'KEY_RIGHTCTRL', 'KEY_RIGHTALT', 'KEY_LEFTMETA', 'KEY_CAPSLOCK', 'KEY_LEFTBRACE', 'KEY_RIGHTBRACE',
  'KEY_SEMICOLON', 'KEY_APOSTROPHE', 'KEY_BACKSLASH', 'KEY_GRAVE', 'KEY_MINUS', 'KEY_EQUAL', 'KEY_COMMA', 'KEY_DOT', 'KEY_SLASH',
  'KEY_VOLUMEUP', 'KEY_VOLUMEDOWN', 'KEY_MUTE', 'KEY_PLAYPAUSE', 'KEY_NEXTSONG', 'KEY_PREVIOUSSONG',
  'MOUSE_LEFT', 'MOUSE_RIGHT', 'MOUSE_MIDDLE', 'MOUSE_SIDE', 'MOUSE_EXTRA'];
export const EXTRAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'C', 'Z'];

export const S = {
  devices: [], dev: null, profile: null, profileName: null, profiles: [], warnings: [],
  live: null, stats: {}, daemon: false, sniff: null, tab: 'buttons', sub: 'stats', dirty: true, sys: null,
  sel: null,            // the selected input name (diagram, chips and the Buttons tab stay in sync)
  unsaved: false,       // the live profile differs from the saved one
};

/* "Unsaved changes" marker: edits apply to the running profile at once; Save writes them to the profile file. */
export function markUnsaved(v) {
  S.unsaved = v;
  const b = $('#unsaved'); if (b) b.hidden = !v;
  const s = $('#prof-save'); if (s) s.classList.toggle('primary', v);
}

export const curDev = () => S.devices.find(d => d.id === S.dev) || null;
