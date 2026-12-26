'use strict';
/* exported tx */
/* Tiny i18n for the web clients. Strings live in JSON files (web/static/locales/<code>.json and
 * <config>/locales/<code>.json), served by /api/locale/<code>. Language choice, in order:
 * the picker (localStorage) -> "language" in daemon.json -> the browser languages -> English.
 * Missing keys fall back to English, then to the key itself. */
const I18N = (() => {
  const state = { lang: 'en', dict: {}, base: {}, list: [{ code: 'en', name: 'English' }], configured: 'auto' };

  /* Puts the values into the "{name}" placeholders of a string. */
  const fill = (text, vars) =>
    vars ? text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? vars[name] : match)) : text;

  /** The translation of a key, with placeholders filled in. */
  const tx = (key, vars) => fill(state.dict[key] ?? state.base[key] ?? key, vars);

  const getJson = async (url) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(response.statusText);
    return response.json();
  };

  /* The language chosen in the picker; storage can be unavailable (private windows, blocked cookies). */
  const savedLanguage = () => {
    try {
      return localStorage.getItem('lang');
    } catch {
      return null;
    }
  };
  const saveLanguage = (code) => {
    try {
      localStorage.setItem('lang', code);
    } catch {
      /* storage unavailable */
    }
  };

  function pickLanguage() {
    const codes = state.list.map((language) => language.code);
    const wanted = [
      savedLanguage(),
      state.configured !== 'auto' ? state.configured : null,
      ...(navigator.languages || [navigator.language]),
    ];
    for (const code of wanted) {
      if (!code) continue;
      if (codes.includes(code)) return code;
      const primary = code.split('-')[0]; // "uk-UA" -> "uk"
      if (codes.includes(primary)) return primary;
    }
    return 'en';
  }

  /* "**bold**" in a string becomes <b>; everything else stays plain text (never innerHTML). */
  function setRichText(element, text) {
    const parts = text.split('**').map((part, i) => {
      if (i % 2 === 0) return document.createTextNode(part);
      const bold = document.createElement('b');
      bold.textContent = part;
      return bold;
    });
    element.replaceChildren(...parts);
  }

  /** Translates the elements marked with data-i18n and data-i18n-<attribute>. */
  function apply(root) {
    for (const element of root.querySelectorAll('[data-i18n]')) setRichText(element, tx(element.dataset.i18n));
    for (const attribute of ['title', 'aria-label', 'placeholder']) {
      const marker = `data-i18n-${attribute}`;
      for (const element of root.querySelectorAll(`[${marker}]`)) {
        element.setAttribute(attribute, tx(element.getAttribute(marker)));
      }
    }
  }

  async function loadDictionaries() {
    try {
      const { available, configured } = await getJson('/api/locales');
      state.list = available;
      state.configured = configured;
    } catch {
      /* English only */
    }
    state.lang = pickLanguage();
    try {
      state.base = await getJson('/api/locale/en');
    } catch {
      /* keys will show */
    }
    state.dict = state.lang === 'en' ? state.base : await getJson('/api/locale/' + state.lang).catch(() => ({}));
  }

  function setUpPicker() {
    const select = document.getElementById('lang');
    if (!select) return;
    const options = state.list.map(({ code, name }) => {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = name;
      option.selected = code === state.lang;
      return option;
    });
    select.replaceChildren(...options);
    select.hidden = state.list.length < 2;
    select.addEventListener('change', () => {
      saveLanguage(select.value);
      location.reload();
    });
  }

  async function init() {
    await loadDictionaries();
    document.documentElement.lang = state.lang;
    apply(document);
    setUpPicker();
  }

  return { init, tx, apply, state };
})();
const tx = I18N.tx;
