# Web UI concept: visual button remapping

Status: **implemented, except per-layout diagrams (step 5) and the visual target picker (steps 6-7, planned for 0.3.0).** Source: an AI-generated mockup (a dark UI with a gamepad diagram, a mapping panel and
a trigger curve). The mockup is a reference for the layout only; its details (an Xbox Elite body mixed with PlayStation
names, macros) are not requirements.

## What we want to take

| Idea | Why | What it needs |
|------|-----|---------------|
| Clickable gamepad diagram (SVG) with callouts on the "Buttons" tab | Pick a button on the picture instead of a list | Button names and positions per layout; a default Xbox-like diagram; the list stays as a fallback for buttons that are not on the diagram |
| Detail panel for the selected button next to the list | "Overview on the left, editing on the right" | Reuse the existing target editor (button / key / mouse / trigger / stages) |
| Curve preview next to sliders (dead zone, trigger sensitivity) | See the effect of the change | Sample `logic/curves.py` and draw it on a canvas/SVG |
| "Unsaved changes" indicator + Save button | Clearer than the current profile bar | Dirty-state tracking of the edited profile (`web/static/js/state.js`, `data.js`) |
| "Auto-detected" badge next to the device name | Shows that the layout was found automatically | Layout origin from the daemon (`_auto` / library / user) |

## What we do not take (for now)

* Macros and rapid fire ("turbo"): not part of this concept, but planned for 0.3.0 as daemon features (the profile format first, then
  their editor in the UI).
* A left sidebar: the current tabs (Device / Buttons / Sticks / Triggers / Gyro / Profiles / Diagnostics / System)
  cover more and keep the page usable on phones.

## Constraints

* The scripts stay plain static ES modules in `web/static/js/` (no bundler); only the stylesheet is built (`npm run build:css`,
  Tailwind v4, see `frontend/css/`). Diagrams are inline SVG.
* All texts go through the client i18n (`web/static/locales/*.json`), no hard-coded strings.
* Works at phone width; on a narrow screen the diagram collapses above the list.
* Button labels come from the layout of the device, so DS4 / Switch / custom layouts show their own names.

## Suggested steps

1. (done) Canvas diagram + selection of a button (highlights the matching row, and vice versa).
2. (done) Detail panel reusing the current editor.
3. (done, earlier) Curve preview for sticks and triggers.
4. (done, with the auto-detected badge) Dirty-state indicator and Save button.
5. (future) Per-layout diagrams (DS4 / Switch) as optional files next to the layout JSON.
6. (planned, 0.3.0) Visual target picker: next to the target field a "Pick" button opens a panel with tabs "Gamepad / Keyboard / Mouse".
   A click on a diagram button adds it to the target (a second click removes it), so a combination such as `A,RT` is built without typing
   commas; keyboard keys and mouse buttons insert `KEY_*` / `MOUSE_*`. The text field stays and is kept in sync (advanced users type).
7. (planned, 0.3.0) The picker uses the diagram of the OUTPUT device (XInput, DS4, ...): labels follow what the game will see. It depends on
   step 5, because the output diagrams are the same per-protocol shapes.
