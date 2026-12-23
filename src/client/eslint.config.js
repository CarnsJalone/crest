// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

module.exports = defineConfig([
  {
    ignores: [
      'src/app/core/api/schema.d.ts',
      '.angular/**',
      'node_modules/**',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'crest', style: 'camelCase' },
      ],
      '@angular-eslint/component-selector': [
        'error',
        { type: ['element', 'attribute'], prefix: 'crest', style: 'kebab-case' },
      ],
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      '@angular-eslint/prefer-signals': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Browser tests wait on what they expect (assertions, URLs, responses, page.clock), never on
    // a fixed sleep or on the network going quiet: both are slow and both flake (.rnd/17).
    files: ['e2e/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='waitForTimeout']",
          message: 'No fixed sleeps: wait on an assertion, a URL, a response or page.clock.',
        },
        {
          selector: "Literal[value='networkidle']",
          message: 'No networkidle: wait on what the test expects to see.',
        },
      ],
    },
  },
  {
    // Games are plain TypeScript: no framework, so a game chunk stays tiny and portable.
    files: ['src/app/games/**/*.ts'],
    ignores: ['src/app/games/stage/**', '**/*.spec.ts', 'src/app/games/test-env.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@angular/*', 'rxjs', 'rxjs/*'], message: 'Games use no framework.' },
          ],
        },
      ],
    },
  },
  {
    // Frames, timers, input and resizing come only from the kit, so leaks are countable.
    files: ['src/app/games/**/*.ts'],
    ignores: [
      'src/app/games/kit/**',
      'src/app/games/stage/**',
      '**/*.spec.ts',
      'src/app/games/test-env.ts',
    ],
    rules: {
      'no-restricted-globals': [
        'error',
        ...[
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'setTimeout',
          'clearTimeout',
          'setInterval',
          'clearInterval',
          'ResizeObserver',
        ].map((name) => ({ name, message: 'Use the game kit (games/kit).' })),
      ],
      'no-restricted-properties': [
        'error',
        { property: 'addEventListener', message: 'Use createInput from the game kit.' },
        { object: 'Math', property: 'random', message: 'Use the seeded rng (games/kit/rng).' },
      ],
    },
  },
  {
    // The calm rules (.rnd/15 §4): no score, streak or losing in a game, and a game never keeps
    // anything between plays or talks to the network. Only the kit, stage and quality suite may.
    files: ['src/app/games/**/*.ts'],
    ignores: [
      'src/app/games/kit/**',
      'src/app/games/stage/**',
      'src/app/games/quality/**',
      '**/*.spec.ts',
      'src/app/games/test-env.ts',
    ],
    rules: {
      'id-denylist': [
        'error',
        'score',
        'points',
        'highScore',
        'best',
        'streak',
        'lives',
        'gameOver',
        'lost',
        'lose',
      ],
      'no-restricted-globals': [
        'error',
        ...[
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'setTimeout',
          'clearTimeout',
          'setInterval',
          'clearInterval',
          'ResizeObserver',
        ].map((name) => ({ name, message: 'Use the game kit (games/kit).' })),
        ...[
          'localStorage',
          'sessionStorage',
          'indexedDB',
          'fetch',
          'XMLHttpRequest',
          'WebSocket',
        ].map((name) => ({
          name,
          message: 'A game keeps nothing and calls nothing (.rnd/15 §4).',
        })),
        ...['Date', 'performance'].map((name) => ({
          name,
          message: 'Time comes from the frame loop (games/kit), so replays are exact.',
        })),
      ],
    },
  },
  {
    // Rules stay pure and testable without a screen.
    files: ['src/app/games/**/logic.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...[
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'setTimeout',
          'clearTimeout',
          'setInterval',
          'clearInterval',
          'ResizeObserver',
          'window',
          'document',
          'navigator',
          'performance',
        ].map((name) => ({ name, message: 'logic.ts is pure: no browser.' })),
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      // `heading` is the visible text of <crest-option-card>.
      '@angular-eslint/template/elements-content': [
        'error',
        { allowList: ['innerHTML', 'innerText', 'outerHTML', 'textContent', 'heading'] },
      ],
    },
  },
  {
    // The sheet's backdrop click is a mouse convenience on top of the native <dialog>, which
    // already handles Esc and focus.
    files: ['**/sheet.component.ts/*.html'],
    rules: {
      '@angular-eslint/template/click-events-have-key-events': 'off',
      '@angular-eslint/template/interactive-supports-focus': 'off',
    },
  },
]);
