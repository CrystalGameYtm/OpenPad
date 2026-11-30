/* Profile bar and the Profiles tab. */
import { api, guard, toast } from './api.js';
import { loadProfile } from './data.js';
import { h } from './dom.js';
import { S } from './state.js';
import { renderTab } from './tabs.js';

export function renderProfBar(bar) {
  bar.hidden = false;
  const sel = h('select', { id: 'prof-sel', 'aria-label': tx('common.profile') },
    S.profiles.map(x => h('option', { value: x.name, selected: x.name === S.profileName }, `${x.name}${x.source === 'user' ? ' ★' : ''}`)));
  bar.replaceChildren(h('span', { class: 'muted' }, tx('common.profile')), sel,
    h('button', { class: 'primary', onclick: guard(async () => {
      const r = await api('PUT', `/api/devices/${S.dev}/profile`, { name: sel.value });
      S.profile = r.data; S.profileName = r.name; S.warnings = r.warnings; S.dirty = true; S.unsaved = false; renderTab(); toast(tx('prof.applied'));
    }) }, tx('common.apply')),
    h('button', { id: 'prof-save', class: S.unsaved ? 'primary' : '', onclick: guard(async () => {
      const r = await api('PATCH', `/api/devices/${S.dev}/profile?save=1`, {});
      S.unsaved = false; toast(tx('prof.saved', { name: r.name })); S.profiles = await api('GET', '/api/profiles'); renderTab();
    }) }, tx('common.save')),
    h('button', { onclick: guard(async () => {
      const name = prompt(tx('prof.prompt_name')); if (!name) return;
      await api('PUT', `/api/profiles/${encodeURIComponent(name)}`, { ...S.profile, name });
      await api('PUT', `/api/devices/${S.dev}/profile`, { name });
      await loadProfile(); toast(tx('prof.created', { name }));
    }) }, tx('prof.save_as')),
    h('span', { id: 'unsaved', class: 'badge warn', hidden: !S.unsaved, role: 'status' }, tx('prof.unsaved')),
    S.warnings.length ? h('span', { class: 'warn' }, S.warnings.join('; ')) : null);
}

/* ---------------------------------------------------------------- profiles */
export function download(name, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
  document.body.append(a); a.click(); a.remove();
}
export function renderProfiles(p, d) {
  const ta = h('textarea', { 'aria-label': tx('prof.json_aria'), rows: 14, spellcheck: 'false' }, JSON.stringify(S.profile, null, 2));
  const msg = h('p', { class: 'muted' });
  const parse = () => { try { return JSON.parse(ta.value); } catch (e) { msg.className = 'warn'; msg.textContent = tx('prof.bad_json', { e: e.message }); return null; } };
  const rows = S.profiles.map(x => h('tr', {}, h('td', {}, x.name + (x.name === S.profileName ? ' ●' : '')),
    h('td', { class: 'muted' }, x.source === 'user' ? tx('prof.user') : tx('prof.builtin')),
    h('td', {}, h('div', { class: 'inline' },
      h('button', { onclick: guard(async () => {
        const r = await api('PUT', `/api/devices/${S.dev}/profile`, { name: x.name });
        S.profile = r.data; S.profileName = r.name; S.warnings = r.warnings; S.dirty = true; S.unsaved = false; renderTab(); toast(tx('prof.applied_x', { name: x.name }));
      }) }, tx('common.apply')),
      h('button', { onclick: guard(async () => { const r = await api('GET', `/api/profiles/${encodeURIComponent(x.name)}`); download(x.name + '.json', JSON.stringify(r, null, 2)); }) }, tx('common.export')),
      x.source === 'user' ? h('button', { onclick: guard(async () => {
        if (!confirm(tx('prof.delete_confirm', { name: x.name }))) return;
        await api('DELETE', `/api/profiles/${encodeURIComponent(x.name)}`);
        S.profiles = await api('GET', '/api/profiles'); renderTab(); toast(tx('prof.deleted'));
      }) }, tx('common.delete')) : null))));
  const file = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': tx('prof.import_aria') });
  file.addEventListener('change', guard(async () => {
    const f = file.files[0]; if (!f) return;
    const data = JSON.parse(await f.text());
    if (!data.name) data.name = f.name.replace(/\.json$/i, '');
    await api('PUT', `/api/profiles/${encodeURIComponent(data.name)}`, data);
    S.profiles = await api('GET', '/api/profiles'); renderTab(); toast(tx('prof.imported', { name: data.name }));
  }));
  p.replaceChildren(
    h('div', { class: 'card' }, h('h2', {}, tx('tab.profiles')), h('table', {}, h('tbody', {}, rows)),
      h('div', { class: 'inline' }, h('span', { class: 'muted' }, tx('prof.import_label')), file)),
    h('div', { class: 'card' }, h('h2', {}, tx('prof.json_h')),
      h('p', { class: 'muted' }, tx('prof.json_help')),
      ta, msg,
      h('div', { class: 'inline' },
        h('button', { onclick: guard(async () => {
          const data = parse(); if (!data) return;
          const r = await api('POST', '/api/profiles-check', { data, layout: d.layout });
          msg.className = r.warnings.length ? 'warn' : 'muted';
          msg.textContent = r.warnings.length ? tx('prof.warnings', { w: r.warnings.join('; ') }) : tx('prof.ok');
        }) }, tx('prof.check')),
        h('button', { class: 'primary', onclick: guard(async () => {
          const data = parse(); if (!data) return;
          await api('POST', '/api/profiles-check', { data, layout: d.layout });
          await api('PUT', `/api/profiles/${encodeURIComponent(data.name || S.profileName)}`, { ...data, name: data.name || S.profileName });
          const r = await api('PUT', `/api/devices/${S.dev}/profile`, { name: data.name || S.profileName });
          S.unsaved = false; S.profile = r.data; S.profileName = r.name; S.warnings = r.warnings; S.profiles = await api('GET', '/api/profiles');
          S.dirty = true; renderTab(); toast(tx('prof.json_saved'));
        }) }, tx('prof.save_apply')))));
}
