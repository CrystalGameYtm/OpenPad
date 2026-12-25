// @ts-check
/* The live gamepad diagram on the canvas: drawing and clicks. */
import { toast } from './api.js';
import { $ } from './dom.js';
import { updateLiveWidgets } from './live-widgets.js';
import { PAD_BODY, PAD_DPAD_CENTER, PAD_HEIGHT, PAD_ICONS, PAD_SHAPES, PAD_WIDTH } from './pad-geometry.js';
import { S, curDev } from './state.js';
import { selectInput } from './tab-buttons.js';

const canvas = /** @type {HTMLCanvasElement} */ ($('#pad'));
const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));

/* Text on the system button that has no icon. */
const SYSTEM_LABELS = { GUIDE: 'G' };

/* ---------------------------------------------------------------- theme colors */
/** @type {CSSStyleDeclaration | null} */
let style = null;
/** @param {string} name CSS variable, e.g. "--line" */
const color = (name) => (style || (style = getComputedStyle(document.documentElement))).getPropertyValue(name).trim();

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  style = null;
  S.dirty = true;
});

/* ---------------------------------------------------------------- primitives */
/**
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 * @param {string | null} fill
 * @param {string} [stroke]
 * @param {number[]} [dash]
 */
function circle(x, y, radius, fill, stroke, dash) {
  g.beginPath();
  g.arc(x, y, radius, 0, Math.PI * 2);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.setLineDash(dash || []);
    g.strokeStyle = stroke;
    g.lineWidth = 1.5;
    g.stroke();
    g.setLineDash([]);
  }
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} width
 * @param {number} height
 * @param {number} radius
 * @param {string | null} fill
 * @param {string} [stroke]
 */
function roundedRect(x, y, width, height, radius, fill, stroke) {
  g.beginPath();
  g.roundRect(x, y, width, height, radius);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = 1.5;
    g.stroke();
  }
}

/** A button caption; `active` picks the color that reads on a lit button. */
function label(
  /** @type {string} */ text,
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {boolean} */ active,
) {
  g.fillStyle = active ? color('--accent-ink') : color('--muted');
  g.font = '600 13px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}

/* ---------------------------------------------------------------- parts of the pad */
function drawBody() {
  const body = new Path2D(PAD_BODY);
  g.fillStyle = color('--pad');
  g.fill(body);
  g.strokeStyle = color('--line');
  g.lineWidth = 2;
  g.stroke(body);
  const { x, y, w, h } = PAD_DPAD_CENTER;
  roundedRect(x, y, w, h, 0, color('--line'));
}

/**
 * A trigger is a bar filled according to how far it is pressed.
 * @param {PadShape} shape
 * @param {number} travel 0..1
 * @param {boolean} pressed
 */
function drawTrigger(shape, travel, pressed) {
  const { n, x = 0, y = 0, w = 0, h = 0 } = shape;
  const filled = Math.min(1, Math.max(travel, pressed ? 1 : 0));
  roundedRect(x, y, w, h, 6, null, color('--line'));
  roundedRect(x, y, w * filled, h, 6, color('--lit'));
  label(n, x + w / 2, y + h / 2, travel > 0.5 || pressed);
}

/**
 * @param {PadShape} shape
 * @param {number[]} position [x, y] after processing, -1..1
 * @param {number[] | null} rawPosition [x, y] as the pad reports it
 * @param {StickConfig | null} config dead zones of the active profile
 * @param {boolean} pressed
 */
function drawStick(shape, position, rawPosition, config, pressed) {
  const { cx = 0, cy = 0, r = 0 } = shape;
  const travel = r - 8; // the outer ring is the housing
  circle(cx, cy, r, color('--pad'), color('--line'));
  if (config) {
    circle(cx, cy, config.inner_deadzone * travel, color('--dz'), color('--bad'), [4, 3]);
    circle(cx, cy, config.outer_deadzone * travel, null, color('--muted'), [2, 4]);
  }
  circle(cx, cy, travel, null, pressed ? color('--lit') : color('--line'));
  if (rawPosition && rawPosition[0] != null) {
    circle(cx + rawPosition[0] * travel, cy + rawPosition[1] * travel, 6, null, color('--warn'));
  }
  circle(cx + position[0] * travel, cy + position[1] * travel, 9, pressed ? color('--lit') : color('--text'));
}

/** An icon from PAD_ICONS in the middle of a round button. */
function icon(
  /** @type {string} */ path,
  /** @type {number} */ x,
  /** @type {number} */ y,
  /** @type {boolean} */ active,
) {
  g.save();
  g.translate(x, y);
  g.strokeStyle = active ? color('--accent-ink') : color('--muted');
  g.lineWidth = 1.6;
  g.stroke(new Path2D(path));
  g.restore();
}

/** Everything that is just "lit or not": bumpers, D-pad, face, system and extra buttons. */
function drawButton(/** @type {PadShape} */ shape, /** @type {boolean} */ pressed) {
  const { n, x = 0, y = 0, w = 0, h = 0, cx = 0, cy = 0, r } = shape;
  const fill = pressed ? color('--lit') : null;
  const caption = SYSTEM_LABELS[n] || n;
  const isDpad = ['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(n);

  if (r) {
    circle(cx, cy, r, fill, color('--line'));
    if (PAD_ICONS[n]) icon(PAD_ICONS[n], cx, cy, pressed);
    else label(caption, cx, cy, pressed);
    return;
  }
  roundedRect(x, y, w, h, isDpad ? 5 : 8, fill, color('--line'));
  if (!isDpad) label(caption, x + w / 2, y + h / 2, pressed);
}

/** A ring around the input that is selected for editing. */
function drawSelection() {
  if (!S.sel) return;
  const shape = PAD_SHAPES.find((s) => [s.n, 'DPAD_' + s.n, 'PAD_' + s.n].includes(S.sel));
  if (!shape) return;
  g.strokeStyle = color('--accent');
  g.lineWidth = 3;
  g.beginPath();
  if (shape.r) g.arc(shape.cx, shape.cy, shape.r + 4, 0, Math.PI * 2);
  else g.roundRect(shape.x - 4, shape.y - 4, shape.w + 8, shape.h + 8, 10);
  g.stroke();
}

function drawPad() {
  const live = S.live;
  const pressed = new Set(live ? live.out : []);
  const axes = live ? live.ax : [0, 0, 0, 0, 0, 0]; // lx, ly, rx, ry, lt, rt
  const raw = live && live.raw;
  const sticks = S.profile && S.profile.sticks;

  drawBody();
  for (const shape of PAD_SHAPES) {
    const on = pressed.has(shape.n);
    switch (shape.n) {
      case 'LT':
        drawTrigger(shape, axes[4] / 255, on);
        break;
      case 'RT':
        drawTrigger(shape, axes[5] / 255, on);
        break;
      case 'LS':
        drawStick(shape, [axes[0] / 32767, axes[1] / 32767], raw && [raw[0], raw[1]], sticks && sticks.left, on);
        break;
      case 'RS':
        drawStick(shape, [axes[2] / 32767, axes[3] / 32767], raw && [raw[2], raw[3]], sticks && sticks.right, on);
        break;
      default:
        drawButton(shape, on);
    }
  }
  drawSelection();
}

/* ---------------------------------------------------------------- render loop */
function frame() {
  requestAnimationFrame(frame);
  if (!S.dirty) return; // redraw only when something changed
  S.dirty = false;
  const scale = canvas.width / PAD_WIDTH;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.clearRect(0, 0, PAD_WIDTH, PAD_HEIGHT);
  drawPad();
  updateLiveWidgets(color('--dz'));
}

/** Match the canvas pixels to its size on screen (sharp on HiDPI). */
function fitCanvas() {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || PAD_WIDTH;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round((width * ratio * PAD_HEIGHT) / PAD_WIDTH);
  S.dirty = true;
}

/* ---------------------------------------------------------------- clicks */
/** The shape under the mouse, or undefined. */
function shapeAt(/** @type {MouseEvent} */ event) {
  const box = canvas.getBoundingClientRect();
  const x = ((event.clientX - box.left) * PAD_WIDTH) / box.width;
  const y = ((event.clientY - box.top) * PAD_HEIGHT) / box.height;
  return PAD_SHAPES.find((s) =>
    s.r ? Math.hypot(x - s.cx, y - s.cy) <= s.r : x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h,
  );
}

/** The device input behind a drawn button (D-pad inputs are called DPAD_UP, …). */
function inputFor(/** @type {string} */ shapeName) {
  const inputs = curDev()?.inputs || [];
  const names = [shapeName, 'DPAD_' + shapeName, 'PAD_' + shapeName];
  return inputs.map((input) => input[1]).find((name) => names.includes(name)) || null;
}

canvas.addEventListener('click', (event) => {
  const shape = shapeAt(event);
  if (!shape) return;
  const name = inputFor(shape.n);
  if (name) selectInput(name);
  else toast(tx('btn.not_on_device', { name: shape.n }));
});
canvas.addEventListener('mousemove', (event) => {
  canvas.style.cursor = shapeAt(event) ? 'pointer' : '';
});
addEventListener('resize', fitCanvas);

/** Size the canvas and start the animation loop. */
export function startDiagram() {
  fitCanvas();
  frame();
}
