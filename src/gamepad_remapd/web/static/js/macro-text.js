// @ts-check
/* The text form of a macro, one step per line: "tap A", "tap A 50" (hold in ms), "down A", "up A", "wait 100".
 * Several targets: A+B. */

const DEFAULT_HOLD_MS = 30;
const isNumber = (text) => /^\d+$/.test(text);

/** @param {MacroStep} step */
function stepToLine(step) {
  if (step.wait !== undefined) return `wait ${step.wait}`;
  if (step.tap) {
    const hold = step.hold !== undefined && step.hold !== DEFAULT_HOLD_MS ? ' ' + step.hold : '';
    return `tap ${step.tap.join('+')}${hold}`;
  }
  if (step.down) return `down ${step.down.join('+')}`;
  return `up ${step.up.join('+')}`;
}

/** @param {MacroStep[] | undefined} steps */
export const stepsToText = (steps) => (steps || []).map(stepToLine).join('\n');

/** @returns {MacroStep | null} null if the line is not a step */
function lineToStep(line) {
  const [op, arg, extra] = line.split(/\s+/);
  if (!arg) return null;
  if (op === 'wait') return !extra && isNumber(arg) ? { wait: +arg } : null;
  if (op !== 'tap' && op !== 'down' && op !== 'up') return null;
  // Only "tap" takes a second argument: how long to hold, in ms.
  if (extra && !(op === 'tap' && isNumber(extra))) return null;
  /** @type {MacroStep} */
  const step = { [op]: arg.split('+').map((target) => target.toUpperCase()) };
  if (extra) step.hold = +extra;
  return step;
}

/**
 * @param {string} text
 * @returns {MacroStep[]}
 * @throws {Error} with the first bad line as the message
 */
export function textToSteps(text) {
  const steps = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const step = lineToStep(line);
    if (!step) throw new Error(line);
    steps.push(step);
  }
  return steps;
}
