// @ts-check
/* Web UI entry point. Plain ES modules, no dependencies and no inline scripts (strict CSP).
 * Load order: i18n.js (a classic script that defines I18N and tx), then this module. */
import { guard } from './api.js';
import { loadDevices, connectWs } from './data.js';
import { startDiagram } from './diagram.js';
import './header.js';
import './tabs.js';

I18N.init().finally(() => {
  startDiagram();
  connectWs();
  guard(loadDevices)();
});
