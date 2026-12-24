import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['coverage/**', 'uploads/**', 'node_modules/**'] },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-console': 'off',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      // Best-effort cleanup (e.g. disconnect during shutdown) intentionally swallows errors.
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  }
];
