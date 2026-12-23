// @ts-check
/* Visual target picker: click a gamepad button, a key or a mouse button instead of typing "A,RT" or "KEY_F".
 * The gamepad page shows the Xbox-style set of target names; per-protocol output diagrams are a later step. */
import { h } from './dom.js';
import { keyboardView, mouseView, padView } from './picker-views.js';

/**
 * The chosen targets, in the order they were clicked. "NONE" never mixes with other targets.
 * @param {string[]} selected
 * @param {string} target
 * @returns {string[]} the new selection
 */
function toggled(selected, target) {
  if (target === 'NONE') return selected[0] === 'NONE' ? [] : ['NONE'];
  const rest = selected.filter((t) => t !== 'NONE');
  return rest.includes(target) ? rest.filter((t) => t !== target) : [...rest, target];
}

/**
 * @param {object} options
 * @param {string} options.name source button being mapped
 * @param {string[]} options.current targets it has now; empty = default
 * @param {(targets: string[]) => void} options.onApply gets ["A","RT"], ["NONE"] or [] (= default)
 */
export function openTargetPicker({ name, current, onApply }) {
  let selected = [...current];
  let tab = 'pad';
  /** @type {[Element, string][]} elements on the visible page that show the selection */
  let bound = [];

  const body = h('div', { class: 'pk-body' });
  const chips = h('div', { class: 'pk-sel', 'aria-live': 'polite' });
  const dialog = /** @type {HTMLDialogElement} */ (
    h('dialog', { class: 'picker', 'aria-label': tx('pick.title', { name }) })
  );

  const toggle = (/** @type {string} */ target) => {
    selected = toggled(selected, target);
    refresh();
  };

  /** @type {Picker} */
  const picker = {
    bind(element, target) {
      const activate = (/** @type {Event} */ event) => {
        event.preventDefault();
        toggle(target);
      };
      element.addEventListener('click', activate);
      // SVG groups are not real buttons, so Enter and Space need wiring; HTML buttons click by themselves.
      if (element instanceof SVGElement) {
        element.addEventListener('keydown', (event) => {
          const { key } = /** @type {KeyboardEvent} */ (event);
          if (key === 'Enter' || key === ' ') activate(event);
        });
      }
      bound.push([element, target]);
      return element;
    },
  };

  const chip = (/** @type {string} */ target) =>
    h(
      'button',
      { type: 'button', class: 'chip on', title: tx('pick.remove'), onclick: () => toggle(target) },
      target === 'NONE' ? tx('pick.disabled') : target,
    );

  const disableButton = h(
    'button',
    { type: 'button', title: tx('pick.disable_help'), onclick: () => toggle('NONE') },
    tx('pick.disable'),
  );

  /** Bring highlights and chips in line with the selection. */
  function refresh() {
    for (const [element, target] of bound) {
      const on = selected.includes(target);
      element.classList.toggle('on', on);
      element.setAttribute('aria-pressed', String(on));
    }
    chips.replaceChildren(
      h('span', { class: 'muted' }, tx('pick.selected')),
      selected.length ? selected.map(chip) : h('span', { class: 'muted' }, tx('pick.default')),
    );
    disableButton.classList.toggle('on', selected[0] === 'NONE');
  }

  function showPage() {
    bound = [];
    const view = { pad: padView, kbd: keyboardView, mouse: mouseView }[tab];
    body.replaceChildren(view(picker));
    refresh();
  }

  const pages = [
    ['pad', tx('pick.tab_pad')],
    ['kbd', tx('pick.tab_kbd')],
    ['mouse', tx('pick.tab_mouse')],
  ];
  const tabs = h('div', { class: 'seg', role: 'tablist' });
  tabs.append(
    ...pages.map(([id, title]) => {
      const onclick = (/** @type {Event} */ event) => {
        tab = id;
        for (const b of tabs.children) b.setAttribute('aria-selected', String(b === event.currentTarget));
        showPage();
      };
      return h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === tab), onclick }, title);
    }),
  );

  const close = () => {
    dialog.close();
    dialog.remove();
  };
  const clear = () => {
    selected = [];
    refresh();
  };
  const apply = () => {
    close();
    onApply([...selected]);
  };
  const footer = h(
    'div',
    { class: 'inline pk-foot' },
    disableButton,
    h('button', { type: 'button', onclick: clear }, tx('pick.clear')),
    h('span', { class: 'pk-spacer' }),
    h('button', { type: 'button', onclick: close }, tx('pick.cancel')),
    h('button', { type: 'button', class: 'primary', onclick: apply }, tx('pick.apply')),
  );

  dialog.append(
    h('h3', {}, tx('pick.title', { name })),
    h('p', { class: 'muted' }, tx('pick.hint')),
    tabs,
    body,
    chips,
    footer,
  );
  dialog.addEventListener('close', () => dialog.remove()); // Escape
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close(); // a click on the backdrop
  });
  document.body.append(dialog);
  showPage();
  dialog.showModal();
  return dialog;
}
