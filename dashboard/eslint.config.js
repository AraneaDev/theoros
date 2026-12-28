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
  unicorn.configs.recommended,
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
      'unicorn/name-replacements': 'off',
      'unicorn/no-null': 'off',
      'unicorn/filename-case': 'off',
      'unicorn/no-array-reduce': 'off',
      'unicorn/no-for-each': 'off',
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
      'unicorn/consistent-boolean-name': 'off',
      'unicorn/consistent-conditional-object-spread': 'off',
      'unicorn/no-array-from-fill': 'off',
      'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
      'unicorn/no-computed-property-existence-check': 'off',
      'unicorn/no-magic-escape-sequences': 'off',
      'unicorn/no-top-level-assignment-in-function': 'off',
      'unicorn/no-unnecessary-parameters': 'off',
      'unicorn/no-unreadable-array-destructuring': 'off',
      'unicorn/no-unreadable-for-of-expression': 'off',
      'unicorn/prefer-await': 'off',
      'unicorn/prefer-combined-guards': 'off',
      'unicorn/prefer-continue': 'off',
      'unicorn/prefer-dom-node-replace-children': 'off',
      'unicorn/prefer-early-return': 'off',
      'unicorn/prefer-else-if': 'off',
      'unicorn/prefer-hoisting-branch-code': 'off',
      'unicorn/prefer-https': 'off',
      'unicorn/prefer-includes-over-repeated-comparisons': 'off',
      'unicorn/prefer-location-assign': 'off',
      'unicorn/prefer-minimal-ternary': 'off',
      'unicorn/prefer-number-coercion': 'off',
      'unicorn/prefer-options-parameter': 'off',
      'unicorn/prefer-regexp-exec': 'off',
      'unicorn/prefer-simple-condition-first': 'off',
      'unicorn/prefer-split-limit': 'off',
      'unicorn/prefer-string-coercion': 'off',
      'unicorn/prefer-unicode-code-point-escapes': 'off',
      'unicorn/require-spread-parentheses': 'off',
      'unicorn/single-line-block-comment-style': 'off',
      'unicorn/no-useless-concat': 'off',
      'unicorn/logical-assignment-operators': 'off',
      'unicorn/no-useless-template-literals': 'off',
      'unicorn/dom-node-dataset': 'off',
      'unicorn/new-for-builtins': 'off',
      'unicorn/no-unnecessary-global-this': 'off',
      'unicorn/no-global-object-property-assignment': 'off',
      'unicorn/require-css-escape': 'off',
      'unicorn/no-useless-continue': 'off',
      'unicorn/no-useless-length-check': 'off',
      'unicorn/no-useless-else': 'off',
      'unicorn/no-useless-coercion': 'off',
      'unicorn/prefer-type-error': 'off',
      'unicorn/require-array-sort-compare': 'off',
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
