import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
	{
		ignores: [
			'**/node_modules/**',
			'**/dist/**',
			'**/.wrangler/**',
			'**/coverage/**',
			'source-project/**',
			'refs/**',
			'docs/audit/**'
		]
	},
	js.configs.recommended,
	...tseslint.configs.recommended,
	{
		files: ['**/*.{ts,tsx}'],
		languageOptions: {
			parserOptions: { ecmaFeatures: { jsx: true } }
		},
		rules: {
			'@typescript-eslint/no-explicit-any': 'warn',
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
			],
			'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
			'prefer-const': 'error',
			eqeqeq: ['error', 'smart']
		}
	},
	{
		// Satu-satunya file yang boleh memakai console: implementasi logger terstruktur.
		files: ['apps/api/src/lib/logger.ts'],
		rules: { 'no-console': 'off' }
	},
	{
		files: ['scripts/**/*.{mjs,js}', '**/*.config.{ts,js,mjs}', 'eslint.config.js'],
		languageOptions: {
			globals: {
				process: 'readonly',
				console: 'readonly',
				Buffer: 'readonly',
				URL: 'readonly',
				URLSearchParams: 'readonly',
				FormData: 'readonly',
				Blob: 'readonly',
				File: 'readonly',
				fetch: 'readonly',
				Response: 'readonly',
				Request: 'readonly',
				Headers: 'readonly',
				AbortController: 'readonly',
				TextEncoder: 'readonly',
				TextDecoder: 'readonly',
				crypto: 'readonly',
				performance: 'readonly',
				setTimeout: 'readonly',
				clearTimeout: 'readonly',
				structuredClone: 'readonly'
			}
		},
		rules: { 'no-console': 'off' }
	}
);
