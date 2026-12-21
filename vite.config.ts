import adapter from '@sveltejs/adapter-netlify';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: adapter()
		})
	],
	test: {
		include: ['tests/**/*.test.ts'],
		// One full run at a time on this Mac, and at most 4 cores each (tests/setup/suiteLock.ts).
		// Share one migrated PGlite snapshot directory per run across isolated file workers (tests/setup/dbSnapshot.ts).
		globalSetup: ['tests/setup/suiteLock.ts', 'tests/setup/dbSnapshot.ts'],
		maxWorkers: Number(process.env.VHQ_TEST_WORKERS) || 4,
		// Each test builds its own in-memory database; on a busy machine that can pass 5 s.
		testTimeout: 20_000,
		hookTimeout: 30_000
	}
});
