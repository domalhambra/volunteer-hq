import { readdirSync } from 'node:fs';
import { build } from 'esbuild';
import { describe, expect, test } from 'vitest';

/**
 * Netlify bundles `netlify/functions` with esbuild, not Vite, so `import.meta.env` is
 * undefined there. Reading `import.meta.env.DEV` threw inside every scheduled read of the
 * workbook (2026-12-31), and no other test runs without Vite. Each use a function can
 * reach has to ask `VHQ_DEV` first, which is never set on a site.
 */
describe('the scheduled functions, bundled without Vite', () => {
	const entries = readdirSync('netlify/functions').filter((f) => /\.m?ts$/.test(f)).map((f) => `netlify/functions/${f}`);

	test('never read import.meta.env unguarded', async () => {
		const { outputFiles } = await build({ entryPoints: entries, outdir: 'unused', bundle: true, write: false, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent' });
		expect(outputFiles.length).toBe(entries.length);
		for (const file of outputFiles) {
			const code = file.text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
			const all = code.match(/import\.meta\.env/g) ?? [];
			const guarded = code.match(/VHQ_DEV === "newlook" && import\.meta\.env\.DEV/g) ?? [];
			expect(all.length, file.path).toBe(guarded.length);
		}
	});
});
