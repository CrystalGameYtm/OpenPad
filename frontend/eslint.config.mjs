/* Lint of the Web UI. Run from frontend/: npm run lint */
export default [
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        window: 'readonly', document: 'readonly', location: 'readonly', fetch: 'readonly', CSS: 'readonly',
        Node: 'readonly', Element: 'readonly', SVGElement: 'readonly', Path2D: 'readonly', WebSocket: 'readonly',
        setTimeout: 'readonly', clearTimeout: 'readonly', setInterval: 'readonly', clearInterval: 'readonly',
        requestAnimationFrame: 'readonly', getComputedStyle: 'readonly', matchMedia: 'readonly',
        addEventListener: 'readonly', confirm: 'readonly', prompt: 'readonly', alert: 'readonly',
        Blob: 'readonly', URL: 'readonly', FileReader: 'readonly', console: 'readonly',
        tx: 'readonly', I18N: 'readonly',
        localStorage: 'readonly', navigator: 'readonly',
      },
    },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  // i18n.js is a classic script: it defines the globals I18N and tx for the modules.
  { files: ['**/static/i18n.js'], languageOptions: { sourceType: 'script' } },
];
