// @ts-check
/* The profile bar above the settings tabs, and "apply a profile", shared with the Profiles tab. */
import { api, guard, toast } from './api.js';
import { loadProfile } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { renderTab } from './tabs.js';

/** Makes the daemon's answer the live profile of the page (nothing is left unsaved). */
export function adoptProfile(response) {
  S.profile = response.data;
  S.profileName = response.name;
  S.warnings = response.warnings;
  S.dirty = true;
  S.unsaved = false;
}

/** @param {string} name */
export async function applyProfile(name) {
  adoptProfile(await api('PUT', `/api/devices/${S.dev}/profile`, { name }));
  renderTab();
}

export async function refreshProfiles() {
  S.profiles = await api('GET', '/api/profiles');
}

async function save() {
  const response = await api('PATCH', `/api/devices/${S.dev}/profile?save=1`, {});
  S.unsaved = false;
  toast(tx('prof.saved', { name: response.name }));
  await refreshProfiles();
  renderTab();
}

async function saveAs() {
  const name = prompt(tx('prof.prompt_name'));
  if (!name) return;
  await api('PUT', `/api/profiles/${encodeURIComponent(name)}`, { ...S.profile, name });
  await api('PUT', `/api/devices/${S.dev}/profile`, { name });
  await loadProfile();
  toast(tx('prof.created', { name }));
}

export function renderProfBar(bar) {
  bar.hidden = false;
  const select = h(
    'select',
    { id: 'prof-sel', 'aria-label': tx('common.profile') },
    S.profiles.map((entry) => {
      const label = `${entry.name}${entry.source === 'user' ? ' ★' : ''}`;
      return h('option', { value: entry.name, selected: entry.name === S.profileName }, label);
    }),
  );
  const apply = async () => {
    await applyProfile(select.value);
    toast(tx('prof.applied'));
  };
  bar.replaceChildren(
    h('span', { class: 'muted' }, tx('common.profile')),
    select,
    h('button', { class: 'primary', onclick: guard(apply) }, tx('common.apply')),
    h('button', { id: 'prof-save', class: S.unsaved ? 'primary' : '', onclick: guard(save) }, tx('common.save')),
    h('button', { onclick: guard(saveAs) }, tx('prof.save_as')),
    h('span', { id: 'unsaved', class: 'badge warn', hidden: !S.unsaved, role: 'status' }, tx('prof.unsaved')),
    S.warnings.length ? h('span', { class: 'warn' }, S.warnings.join('; ')) : null,
  );
}
