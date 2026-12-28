import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import jsdoc from 'eslint-plugin-jsdoc';
import security from 'eslint-plugin-security';
import sonarjs from 'eslint-plugin-sonarjs';
import promise from 'eslint-plugin-promise';
import unicorn from 'eslint-plugin-unicorn';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  security.configs.recommended,
  sonarjs.configs.recommended,
  promise.configs['flat/recommended'],
  unicorn.configs['flat/recommended'],
  {
    ignores: ['dist/**', 'node_modules/**', 'src/**/*.js', 'src/**/*.d.ts', 'scripts/**/*.js']
  },
  {
    plugins: { jsdoc },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-console': 'off',
      // jsdoc
      'jsdoc/require-jsdoc': ['warn', {
        publicOnly: true,
        require: {
          FunctionDeclaration: true,
          MethodDefinition: true,
          ClassDeclaration: true,
        },
        checkConstructors: false,
      }],
      'jsdoc/require-description': ['warn', {
        contexts: ['FunctionDeclaration', 'MethodDefinition'],
      }],
      // unicorn — disable noisy/opinionated rules
      'unicorn/prevent-abbreviations': 'off',
      'unicorn/no-null': 'off',
      'unicorn/filename-case': 'off',
      'unicorn/no-process-exit': 'off',
      'unicorn/prefer-module': 'off',
      'unicorn/prefer-top-level-await': 'off',
      'unicorn/no-array-reduce': 'off',
      'unicorn/no-array-for-each': 'off',
      'unicorn/numeric-separators-style': 'off',
      'unicorn/prefer-string-raw': 'off',
      'unicorn/no-await-expression-member': 'off',
      'unicorn/switch-case-braces': 'off',
      'unicorn/no-negated-condition': 'off',
      'unicorn/consistent-function-scoping': 'off',
      'unicorn/no-array-sort': 'off',
      'unicorn/prefer-ternary': 'off',
      'unicorn/no-immediate-mutation': 'off',
      'unicorn/prefer-spread': 'off',
      'unicorn/no-useless-undefined': 'off',
      // sonarjs — disable overly strict / false-positive-heavy rules
      'sonarjs/cognitive-complexity': ['warn', 35],
      'sonarjs/no-duplicate-string': 'off',
      'sonarjs/todo-tag': 'off',
      'sonarjs/pseudo-random': 'off',
      'sonarjs/no-hardcoded-passwords': 'off',
      'sonarjs/no-hardcoded-ip': 'off',
      'sonarjs/void-use': 'off',
      'sonarjs/no-nested-conditional': 'off',
      'sonarjs/no-redundant-jump': 'off',
      'sonarjs/prefer-single-boolean-return': 'off',
      'sonarjs/sonar-prefer-read-only-props': 'off',
      'sonarjs/no-dead-store': 'off',
      'sonarjs/slow-regex': 'off',
      'sonarjs/regex-complexity': 'off',
      'sonarjs/single-character-alternation': 'off',
      'sonarjs/no-nested-template-literals': 'off',
      'sonarjs/hardcoded-secret-signatures': 'off',
      'sonarjs/no-clear-text-protocols': 'off',
      'sonarjs/no-unused-collection': 'off',
      // promise
      'promise/param-names': 'off',
      // security — disable false-positive-heavy rules
      'security/detect-object-injection': 'off',
      'security/detect-non-literal-fs-filename': 'off',
      'security/detect-non-literal-regexp': 'off',
    }
  },
  {
    files: ['src/test/**', 'src/**/*.test.ts', 'src/scripts/**'],
    rules: {
      'sonarjs/cognitive-complexity': 'off',
      'jsdoc/require-jsdoc': 'off',
      'jsdoc/require-description': 'off',
      'sonarjs/no-hardcoded-credentials': 'off',
      'sonarjs/no-hardcoded-passwords': 'off',
      'sonarjs/no-clear-text-protocols': 'off',
      'sonarjs/slow-regex': 'off',
      'sonarjs/assertions-in-tests': 'off',
      'sonarjs/prefer-specific-assertions': 'off',
      'sonarjs/parameterized-tests': 'off',
      'sonarjs/super-linear-regex': 'off',
      'sonarjs/no-floating-point-equality': 'off',
      'sonarjs/no-hardcoded-ip': 'off',
      'security/detect-object-injection': 'off',
      'security/detect-non-literal-regexp': 'off',
    }
  }
);
