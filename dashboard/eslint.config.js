import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import pluginVue from 'eslint-plugin-vue';
import jsdoc from 'eslint-plugin-jsdoc';
import security from 'eslint-plugin-security';
import sonarjs from 'eslint-plugin-sonarjs';
import promise from 'eslint-plugin-promise';
import unicorn from 'eslint-plugin-unicorn';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  security.configs.recommended,
  sonarjs.configs.recommended,
  promise.configs['flat/recommended'],
  unicorn.configs['flat/recommended'],
  {
    ignores: ['dist/**', 'node_modules/**']
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser
      },
      globals: {
        window: 'readonly',
        document: 'readonly',
        console: 'readonly',
        alert: 'readonly',
        confirm: 'readonly',
        fetch: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        ResizeObserver: 'readonly',
        HTMLElement: 'readonly',
        HTMLDivElement: 'readonly',
        HTMLCanvasElement: 'readonly',
        MouseEvent: 'readonly',
        KeyboardEvent: 'readonly',
        HTMLButtonElement: 'readonly',
        HTMLInputElement: 'readonly',
        navigator: 'readonly',
        Node: 'readonly',
        CustomEvent: 'readonly',
        MutationObserver: 'readonly'
      }
    }
  },
  {
    files: ['**/*.ts'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        fetch: 'readonly'
      }
    }
  },
  {
    plugins: { jsdoc },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'vue/multi-word-component-names': 'off',
      'vue/max-attributes-per-line': 'off',
      'vue/singleline-html-element-content-newline': 'off',
      'vue/html-self-closing': 'off',
      'vue/html-indent': 'off',
      'vue/attributes-order': 'off',
      'vue/first-attribute-linebreak': 'off',
      'vue/html-closing-bracket-newline': 'off',
      'vue/multiline-html-element-content-newline': 'off',
      // unicorn — disable noisy/opinionated rules
      'unicorn/prevent-abbreviations': 'off',
      'unicorn/no-null': 'off',
      'unicorn/filename-case': 'off',
      'unicorn/no-array-reduce': 'off',
      'unicorn/no-array-for-each': 'off',
      'unicorn/numeric-separators-style': 'off',
      'unicorn/prefer-top-level-await': 'off',
      'unicorn/prefer-module': 'off',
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
      'unicorn/no-nested-ternary': 'off',
      'unicorn/prefer-global-this': 'off',
      'unicorn/prefer-add-event-listener': 'off',
      'unicorn/prefer-dom-node-append': 'off',
      'unicorn/prefer-query-selector': 'off',
      'unicorn/import-style': 'off',
      'unicorn/error-message': 'off',
      'unicorn/prefer-code-point': 'off',
      'unicorn/prefer-math-trunc': 'off',
      'unicorn/prefer-string-replace-all': 'off',
      'unicorn/prefer-at': 'off',
      'unicorn/prefer-object-has-own': 'off',
      'unicorn/prefer-dom-node-dataset': 'off',
      // sonarjs — disable overly strict rules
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
      'sonarjs/slow-regex': 'warn',
      'sonarjs/regex-complexity': 'off',
      'sonarjs/single-character-alternation': 'off',
      'sonarjs/no-nested-template-literals': 'off',
      'sonarjs/hardcoded-secret-signatures': 'off',
      'sonarjs/no-clear-text-protocols': 'off',
      'sonarjs/no-unused-collection': 'off',
      // promise
      'promise/param-names': 'off',
      // security
      'security/detect-object-injection': 'off',
    }
  },
  {
    files: ['src/**/*.ts'],
    rules: {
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
    }
  },
  {
    files: ['src/**/*.vue', 'src/test/**', 'src/**/*.test.ts', 'src/**/__tests__/**'],
    rules: {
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
      'security/detect-non-literal-regexp': 'off',
      'promise/catch-or-return': 'off',
      'promise/always-return': 'off',
    }
  }
);
