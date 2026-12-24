// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*'],
  },
  {
    files: ['src/**/*.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "JSXOpeningElement:matches([name.name='ScrollView'], [name.property.name='ScrollView']):not(:has(JSXAttribute[name.name='keyboardShouldPersistTaps']))",
          message:
            'Add keyboardShouldPersistTaps="handled". Without it, up to Android 10, the first tap does nothing while a text field has the focus.',
        },
      ],
    },
  },
]);
