import tsParser from '@typescript-eslint/parser';
import nodelinq from '@nodelinq/eslint-plugin';

export default [
  {
    ignores: ['dist-server/**', 'web/dist/**', 'node_modules/**'],
  },
  {
    files: ['shared/**/*.ts', 'server/**/*.ts', 'cli/**/*.ts', 'web/src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
    },
  },
  {
    files: ['shared/**/*.ts', 'server/**/*.ts', 'cli/**/*.ts'],
    plugins: { '@nodelinq': nodelinq },
    rules: {
      ...nodelinq.configs['strict-type-checked'].rules,
      ...nodelinq.configs['tree-shaking'].rules,
    },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    plugins: { '@nodelinq': nodelinq },
    rules: {
      ...nodelinq.configs.grid.rules,
      ...nodelinq.configs['tree-shaking'].rules,
    },
  },
  {
    files: ['cli/settlement-report.ts'],
    rules: {
      '@nodelinq/prefer-subpath-import': 'off',
    },
  },
];
