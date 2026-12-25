// @ts-check
/* Where every button sits on the gamepad drawing. Shared by the live diagram (canvas) and the target picker (SVG). */
import { EXTRAS } from './state.js';

export const PAD_WIDTH = 760;
export const PAD_HEIGHT = 440;

/* Outline of the controller body with its two grips (an SVG path, also drawn on the canvas through Path2D). */
export const PAD_BODY =
  'M180 85 C240 85 270 95 300 95 H460 C490 95 520 85 580 85 C660 85 690 140 710 240 C730 340 720 385 670 385 ' +
  'C620 385 600 362 540 362 H220 C160 362 140 385 90 385 C40 385 30 340 50 240 C70 140 100 85 180 85 Z';

/* The middle of the D-pad cross: decoration only. */
export const PAD_DPAD_CENTER = { x: 270, y: 278, w: 30, h: 30 };

/* Icons of the Back (two windows) and Start (three lines) buttons, as SVG paths centered on 0,0.
 * Drawn rather than typed: font symbols like "⧉" sit off center and differ from system to system. */
export const PAD_ICONS = {
  BACK: 'M-2.5 2.5 H-6.5 V-6.5 H2.5 V-2.5 M-2.5 -2.5 H6.5 V6.5 H-2.5 Z',
  START: 'M-6 -4.5 H6 M-6 0 H6 M-6 4.5 H6',
};

/** @type {PadShape[]} Round shapes have a center and radius, the others are rectangles. */
export const PAD_SHAPES = [
  { n: 'LT', x: 70, y: 14, w: 110, h: 24 },
  { n: 'RT', x: 580, y: 14, w: 110, h: 24 },
  { n: 'LB', x: 70, y: 46, w: 110, h: 26 },
  { n: 'RB', x: 580, y: 46, w: 110, h: 26 },
  { n: 'LS', cx: 175, cy: 185, r: 60 },
  { n: 'RS', cx: 475, cy: 290, r: 60 },
  { n: 'UP', x: 270, y: 240, w: 30, h: 38 },
  { n: 'DOWN', x: 270, y: 308, w: 30, h: 38 },
  { n: 'LEFT', x: 232, y: 278, w: 38, h: 30 },
  { n: 'RIGHT', x: 300, y: 278, w: 38, h: 30 },
  { n: 'A', cx: 585, cy: 232, r: 24 },
  { n: 'B', cx: 632, cy: 185, r: 24 },
  { n: 'X', cx: 538, cy: 185, r: 24 },
  { n: 'Y', cx: 585, cy: 138, r: 24 },
  { n: 'BACK', cx: 335, cy: 170, r: 15 },
  { n: 'START', cx: 425, cy: 170, r: 15 },
  { n: 'GUIDE', cx: 380, cy: 125, r: 15 },
  // M1–M6, C, Z: buttons XInput lacks, a row under the body
  ...EXTRAS.map((n, i) => ({ n, x: 150 + i * 58, y: 396, w: 54, h: 28 })),
];
