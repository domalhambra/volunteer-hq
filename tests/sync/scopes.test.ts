import { describe, expect, test, vi } from 'vitest';

// Each token provider made is recorded with the scopes it asks for.
const made = vi.hoisted(() => [] as { scopes: string[]; used: number }[]);
vi.mock('../../src/lib/server/mirror/fetch', async (original) => {
	const actual = await original<typeof import('../../src/lib/server/mirror/fetch')>();
	return {
		...actual,
		tokenFor: (scopes: string[]) => {
			const entry = { scopes, used: 0 };
			made.push(entry);
			return async () => (entry.used++, 'made-up-token');
		}
	};
});

import { workbookChangedAt } from '../../src/lib/server/sync/sheets';
import { SHEET_ID } from '../mirror/google';

describe('the minute check asks for no more than it needs', () => {
	test('workbookChangedAt uses a token for Drive metadata only, never spreadsheet write', async () => {
		const fetchFn = (async () => Response.json({ modifiedTime: '2026-12-04T10:00:00.000Z' })) as typeof fetch;
		expect(await workbookChangedAt(SHEET_ID, { fetch: fetchFn })).toBe('2026-12-04T10:00:00.000Z');
		const used = made.filter((m) => m.used > 0);
		expect(used.map((m) => m.scopes)).toEqual([['https://www.googleapis.com/auth/drive.metadata.readonly']]);
	});
});
