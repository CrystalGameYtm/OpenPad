/* The live gamepad diagram on the canvas (drawing and clicks). */
import { toast } from './api.js';
import { $ } from './dom.js';
import { EXTRAS, S, curDev } from './state.js';
import { selectInput } from './tab-buttons.js';

/* ---------------------------------------------------------------- Canvas */
const cv = $('#pad'), g = cv.getContext('2d');
let css = null;
const color = n => (css || (css = getComputedStyle(document.documentElement))).getPropertyValue(n).trim();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { css = null; S.dirty = true; });

function fitCanvas() {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 760;
  cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr * 440 / 760); S.dirty = true;
}
addEventListener('resize', fitCanvas);

function circle(x, y, r, fill, stroke, dash) {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.setLineDash(dash || []); g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); }
}
function rrect(x, y, w, hh, r, fill, stroke) {
  g.beginPath(); g.roundRect(x, y, w, hh, r);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); }
}
function label(t, x, y, on) {
  g.fillStyle = on ? color('--accent-ink') : color('--muted'); g.font = '600 13px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y);
}

/* Clickable areas of the diagram (the same geometry as draw() below, in the 760x440 canvas space). */
const SHAPES = [
  { n: 'LT', x: 70, y: 14, w: 110, h: 24 }, { n: 'RT', x: 580, y: 14, w: 110, h: 24 },
  { n: 'LB', x: 70, y: 46, w: 110, h: 26 }, { n: 'RB', x: 580, y: 46, w: 110, h: 26 },
  { n: 'LS', cx: 175, cy: 185, r: 60 }, { n: 'RS', cx: 475, cy: 290, r: 60 },
  { n: 'UP', x: 270, y: 240, w: 30, h: 38 }, { n: 'DOWN', x: 270, y: 307, w: 30, h: 38 },
  { n: 'LEFT', x: 232, y: 278, w: 38, h: 30 }, { n: 'RIGHT', x: 300, y: 278, w: 38, h: 30 },
  { n: 'A', cx: 585, cy: 232, r: 24 }, { n: 'B', cx: 632, cy: 185, r: 24 }, { n: 'X', cx: 538, cy: 185, r: 24 }, { n: 'Y', cx: 585, cy: 138, r: 24 },
  { n: 'BACK', cx: 335, cy: 170, r: 15 }, { n: 'START', cx: 425, cy: 170, r: 15 }, { n: 'GUIDE', cx: 380, cy: 125, r: 15 },
  ...EXTRAS.map((n, i) => ({ n, x: 150 + i * 58, y: 396, w: 54, h: 28 })),
];
const shapeAt = (x, y) => SHAPES.find(s => s.r ? Math.hypot(x - s.cx, y - s.cy) <= s.r : (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h));
/* A diagram button -> the device input that feeds it (D-pad inputs are called DPAD_UP, …). */
const inputFor = (d, n) => ((d && d.inputs) || []).map(i => i[1]).find(x => x === n || x === 'DPAD_' + n || x === 'PAD_' + n) || null;
const canvasPoint = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * 760 / r.width, (e.clientY - r.top) * 440 / r.height]; };
cv.addEventListener('click', e => {
  const s = shapeAt(...canvasPoint(e)); if (!s) return;
  const name = inputFor(curDev(), s.n);
  if (name) selectInput(name); else toast(tx('btn.not_on_device', { name: s.n }));
});
cv.addEventListener('mousemove', e => { cv.style.cursor = shapeAt(...canvasPoint(e)) ? 'pointer' : ''; });

function drawStick(cx, cy, R, ax, ay, raw, cfg, pressed) {
  circle(cx, cy, R + 8, color('--pad'), color('--line'));
  if (cfg) {                                    // dead zones from the active profile
    circle(cx, cy, cfg.inner_deadzone * R, color('--dz'), color('--bad'), [4, 3]);
    circle(cx, cy, cfg.outer_deadzone * R, null, color('--muted'), [2, 4]);
  }
  circle(cx, cy, R, null, pressed ? color('--lit') : color('--line'));
  if (raw && raw[0] != null) circle(cx + raw[0] * R, cy + raw[1] * R, 6, null, color('--warn'));   // raw input
  circle(cx + ax * R, cy + ay * R, 9, pressed ? color('--lit') : color('--text'));                // after processing
}

function draw() {
  requestAnimationFrame(draw);
  if (!S.dirty) return;
  S.dirty = false;
  const k = cv.width / 760;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, 760, 440);
  const live = S.live, on = new Set(live ? live.out : []);
  const ax = live ? live.ax : [0, 0, 0, 0, 0, 0], raw = live && live.raw;
  const cfgL = S.profile && S.profile.sticks.left, cfgR = S.profile && S.profile.sticks.right;
  const pad = color('--pad'), line = color('--line'), lit = color('--lit');

  g.beginPath(); g.roundRect(40, 80, 680, 300, 110); g.fillStyle = pad; g.fill(); g.strokeStyle = line; g.lineWidth = 2; g.stroke();
  // triggers and bumpers
  for (const [name, x, v] of [['LT', 70, ax[4] / 255], ['RT', 580, ax[5] / 255]]) {
    rrect(x, 14, 110, 24, 6, null, line); rrect(x, 14, 110 * Math.min(1, Math.max(v, on.has(name) ? 1 : 0)), 24, 6, lit);
    label(name, x + 55, 26, v > 0.5 || on.has(name));
  }
  for (const [name, x] of [['LB', 70], ['RB', 580]]) { rrect(x, 46, 110, 26, 8, on.has(name) ? lit : null, line); label(name, x + 55, 59, on.has(name)); }
  // sticks: LS top-left, RS bottom-right (Xbox layout)
  drawStick(175, 185, 52, ax[0] / 32767, ax[1] / 32767, raw && [raw[0], raw[1]], cfgL, on.has('LS'));
  drawStick(475, 290, 52, ax[2] / 32767, ax[3] / 32767, raw && [raw[2], raw[3]], cfgR, on.has('RS'));
  // D-pad
  for (const [n, x, y, w, hh] of [['UP', 270, 240, 30, 38], ['DOWN', 270, 307, 30, 38], ['LEFT', 232, 278, 38, 30], ['RIGHT', 300, 278, 38, 30]])
    rrect(x, y, w, hh, 5, on.has(n) ? lit : null, line);
  // face buttons
  for (const [n, x, y] of [['A', 585, 232], ['B', 632, 185], ['X', 538, 185], ['Y', 585, 138]]) { circle(x, y, 24, on.has(n) ? lit : null, line); label(n, x, y, on.has(n)); }
  // system buttons
  for (const [n, x, y] of [['BACK', 335, 170], ['START', 425, 170], ['GUIDE', 380, 125]]) { circle(x, y, 15, on.has(n) ? lit : null, line); label(n === 'GUIDE' ? 'G' : n === 'BACK' ? '⧉' : '☰', x, y, on.has(n)); }
  // extra buttons (M1–M6, C, Z) that XInput lacks: a row in the center of the 760 px canvas
  EXTRAS.forEach((n, i) => { const x = 150 + i * 58; rrect(x, 396, 54, 28, 8, on.has(n) ? lit : null, line); label(n, x + 27, 410, on.has(n)); });

  // ring around the selected input
  if (S.sel) {
    const s = SHAPES.find(x => x.n === S.sel || 'DPAD_' + x.n === S.sel || 'PAD_' + x.n === S.sel);
    if (s) {
      g.strokeStyle = color('--accent'); g.lineWidth = 3;
      g.beginPath();
      if (s.r) g.arc(s.cx, s.cy, s.r + 4, 0, Math.PI * 2); else g.roundRect(s.x - 4, s.y - 4, s.w + 8, s.h + 8, 10);
      g.stroke();
    }
  }
  // input bit chips: BigInt — an arbitrary-length mask (no rollover limit)
  const d = curDev();
  if (d && d.inputs) {
    const v = BigInt('0x' + ((live && live.src) || '0'));
    for (const c of $('#inputs').children) {
      const ent = d.inputs.find(i => i[1] === c.dataset.n);
      c.classList.toggle('on', !!ent && ((v >> BigInt(ent[0])) & 1n) === 1n);
      c.classList.toggle('sel', c.dataset.n === S.sel);
    }
    if (S.tab === 'gyro' && live && live.gyro) live.gyro.forEach((v, i) => {
      const k = ['yaw', 'pitch', 'roll'][i], bar = document.getElementById('gy-' + k), out = document.getElementById('gyv-' + k);
      if (!bar || v == null) return;
      bar.style.setProperty('width', Math.min(100, Math.abs(v) / 5) + '%');       // 500 °/s = full bar
      out.textContent = v + ' ' + tx('unit.dps');
    });
    if (S.tab === 'buttons') for (const tr of document.querySelectorAll('#panel tr[data-n]')) {
      const ent = d.inputs.find(i => i[1] === tr.dataset.n);
      tr.style.background = ent && ((v >> BigInt(ent[0])) & 1n) === 1n ? color('--dz') : '';
    }
  }
}


/* Start the canvas: size it and begin the animation loop. */
export function startDiagram() { fitCanvas(); draw(); }
