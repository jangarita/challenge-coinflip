import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'coverage/**'],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  tseslint.configs.stylistic,
  {
    rules: {
      // The mock server writes object shapes as `type`, and the client follows it.
      '@typescript-eslint/consistent-type-definitions': 'off',
    },
  },
  prettier,
);
