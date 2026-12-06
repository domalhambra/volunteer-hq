import { describe, expect, it } from 'vitest';

/**
 * SvelteKit refuses a page whose actions mix `default` with named ones: every
 * post to it answers 500 (B4, "Yes, Avery has 20" on `/petition/giver`). Each
 * page has either one `default` action or only named ones.
 */
const pages = import.meta.glob('../../src/routes/**/+page.server.ts');

describe('form actions', () => {
	it('no page mixes a default action with named ones', async () => {
		const mixed: string[] = [];
		for (const [path, load] of Object.entries(pages)) {
			const mod = (await load()) as { actions?: Record<string, unknown> };
			const names = Object.keys(mod.actions ?? {});
			if (names.includes('default') && names.length > 1) mixed.push(path);
		}
		expect(Object.keys(pages).length).toBeGreaterThan(10);
		expect(mixed).toEqual([]);
	});
});
