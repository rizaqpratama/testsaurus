import tseslint from 'typescript-eslint';
import architecture from './architecture/eslint-plugin.mjs';

export default [
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**'] },
  {
    files: ['src/**/*.{ts,tsx,mts,cts}'],
    linterOptions: { noInlineConfig: true },
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    },
    plugins: { testsaurus: architecture },
    rules: {
      'testsaurus/boundaries': 'error',
      'testsaurus/vertical-slices': 'error',
    },
  },
];
