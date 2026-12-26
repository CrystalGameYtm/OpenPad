// @ts-check
/* Profiles tab: the list (apply, export, delete, import) and the JSON editor. */
import { api, guard, toast } from './api.js';
import { h } from './dom.js';
import { download } from './download.js';
import { adoptProfile, applyProfile, refreshProfiles } from './profile-bar.js';
import { S } from './state.js';
import { renderTab } from './tabs.js';

const profileUrl = (name) => `/api/profiles/${encodeURIComponent(name)}`;

/* ---------------------------------------------------------------- list */

async function applyNamed(name) {
  await applyProfile(name);
  toast(tx('prof.applied_x', { name }));
}

async function exportProfile(name) {
  const data = await api('GET', profileUrl(name));
  download(name + '.json', JSON.stringify(data, null, 2));
}

async function deleteProfile(name) {
  if (!confirm(tx('prof.delete_confirm', { name }))) return;
  await api('DELETE', profileUrl(name));
  await refreshProfiles();
  renderTab();
  toast(tx('prof.deleted'));
}

async function importProfile(file) {
  if (!file) return;
  const data = JSON.parse(await file.text());
  if (!data.name) data.name = file.name.replace(/\.json$/i, '');
  await api('PUT', profileUrl(data.name), data);
  await refreshProfiles();
  renderTab();
  toast(tx('prof.imported', { name: data.name }));
}

/** @param {ProfileEntry} entry */
function profileRow({ name, source }) {
  const own = source === 'user';
  return h(
    'tr',
    {},
    h('td', {}, name + (name === S.profileName ? ' ●' : '')),
    h('td', { class: 'muted' }, own ? tx('prof.user') : tx('prof.builtin')),
    h(
      'td',
      {},
      h(
        'div',
        { class: 'inline' },
        h('button', { onclick: guard(() => applyNamed(name)) }, tx('common.apply')),
        h('button', { onclick: guard(() => exportProfile(name)) }, tx('common.export')),
        own ? h('button', { onclick: guard(() => deleteProfile(name)) }, tx('common.delete')) : null,
      ),
    ),
  );
}

function listCard() {
  const file = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': tx('prof.import_aria') });
  file.addEventListener(
    'change',
    guard(() => importProfile(file.files[0])),
  );
  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('tab.profiles')),
    h('table', {}, h('tbody', {}, S.profiles.map(profileRow))),
    h('div', { class: 'inline' }, h('span', { class: 'muted' }, tx('prof.import_label')), file),
  );
}

/* ---------------------------------------------------------------- JSON editor */

function editorCard(device) {
  const text = h(
    'textarea',
    { 'aria-label': tx('prof.json_aria'), rows: 14, spellcheck: 'false' },
    JSON.stringify(S.profile, null, 2),
  );
  const message = h('p', { class: 'muted' });

  /** The edited profile, or null after showing why the JSON is broken. */
  const parse = () => {
    try {
      return JSON.parse(text.value);
    } catch (error) {
      message.className = 'warn';
      message.textContent = tx('prof.bad_json', { e: error.message });
      return null;
    }
  };
  const validate = (data) => api('POST', '/api/profiles-check', { data, layout: device.layout });

  const checkProfile = async () => {
    const data = parse();
    if (!data) return;
    const { warnings } = await validate(data);
    message.className = warnings.length ? 'warn' : 'muted';
    message.textContent = warnings.length ? tx('prof.warnings', { w: warnings.join('; ') }) : tx('prof.ok');
  };

  const saveAndApply = async () => {
    const data = parse();
    if (!data) return;
    await validate(data);
    const name = data.name || S.profileName;
    await api('PUT', profileUrl(name), { ...data, name });
    adoptProfile(await api('PUT', `/api/devices/${S.dev}/profile`, { name: data.name || S.profileName }));
    await refreshProfiles();
    S.dirty = true;
    renderTab();
    toast(tx('prof.json_saved'));
  };

  return h(
    'div',
    { class: 'card' },
    h('h2', {}, tx('prof.json_h')),
    h('p', { class: 'muted' }, tx('prof.json_help')),
    text,
    message,
    h(
      'div',
      { class: 'inline' },
      h('button', { onclick: guard(checkProfile) }, tx('prof.check')),
      h('button', { class: 'primary', onclick: guard(saveAndApply) }, tx('prof.save_apply')),
    ),
  );
}

/**
 * @param {any} panel
 * @param {Device} device
 */
export function renderProfiles(panel, device) {
  panel.replaceChildren(listCard(), editorCard(device));
}
