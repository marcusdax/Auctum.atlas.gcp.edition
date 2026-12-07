import firebaseRulesPlugin from './frontend/node_modules/@firebase/eslint-plugin-security-rules/dist/index.js';

export default [
  {
    ignores: [
      'dist/**/*',
      'frontend/dist/**/*',
      'backend/dist/**/*',
      'packages/*/dist/**/*',
      'node_modules/**/*',
      'frontend/node_modules/**/*',
      'backend/node_modules/**/*',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
