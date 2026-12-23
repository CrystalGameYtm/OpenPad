// @ts-check
/* What a source button is mapped to: reading and formatting the profile's button_map. */

/** The target a button has when the profile says nothing about it. */
export function defaultTarget(/** @type {Device} */ device, /** @type {string} */ name) {
  if (device.default_targets && device.default_targets[name] !== undefined) return device.default_targets[name];
  return name.startsWith('DPAD_') ? name.slice(5) : null;
}

/** "RT,KEY_F", "NONE", or "" when the default applies. */
export function targetText(/** @type {ButtonMap} */ buttonMap, /** @type {string} */ name) {
  const target = buttonMap[name];
  if (!target) return '';
  return target === 'NONE' ? 'NONE' : target.join(',');
}

/** " a, rt " -> ["A", "RT"] */
export function parseTargets(/** @type {string} */ text) {
  return text
    .split(',')
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);
}

/** The value for a profile patch: null returns the default. */
export function patchValue(/** @type {string[]} */ targets) {
  if (targets.length === 0) return null;
  return targets[0] === 'NONE' ? 'NONE' : targets;
}
