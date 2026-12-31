import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/next/schedule/locations'),
		data: {},
		state: {}
	}
}));

import * as timesMod from '../../src/lib/next/locations/times';
import TimesRowsEditor from '../../src/lib/next/locations/TimesRowsEditor.svelte';

describe('Item 1: TimesRowsEditor Remove Undo', () => {
	test('removing a weekly time line produces a quiet Undo notice and restores the row in place with its values', () => {
		const mod = timesMod as Record<string, unknown>;
		expect(typeof mod.removeTimeLineAt).toBe('function');
		expect(typeof mod.restoreRemovedTimeLine).toBe('function');

		const removeAt = mod.removeTimeLineAt as (
			lines: timesMod.TimeLineDraft[],
			idx: number,
			mode: 'weekly' | 'once'
		) => {
			lines: timesMod.TimeLineDraft[];
			removed: { index: number; row: timesMod.TimeLineDraft; words: string } | null;
		};
		const restore = mod.restoreRemovedTimeLine as (
			lines: timesMod.TimeLineDraft[],
			removed: { index: number; row: timesMod.TimeLineDraft; words: string }
		) => { lines: timesMod.TimeLineDraft[]; restoredIndex: number };

		const initial: timesMod.TimeLineDraft[] = [
			{ sheetId: 'r1', weekdays: [1], date: '', start: '10:00', end: '12:00', spots: '2' },
			{ sheetId: 'r2', weekdays: [2, 3], date: '', start: '17:00', end: '19:00', spots: '3' },
			{ sheetId: 'r3', weekdays: [6], date: '', start: '09:00', end: '11:00', spots: '4' }
		];

		const afterRemove = removeAt(initial, 1, 'weekly');
		expect(afterRemove.lines).toHaveLength(2);
		expect(afterRemove.removed?.index).toBe(1);
		expect(afterRemove.removed?.words).toBe('Removed Tue, Wed, 5 to 7 pm.');

		const afterUndo = restore(afterRemove.lines, afterRemove.removed!);
		expect(afterUndo.restoredIndex).toBe(1);
		expect(afterUndo.lines).toEqual(initial);
	});

	test('TimesRowsEditor wires Remove to inline Undo, focuses Undo, and clears on reset', () => {
		const src = readFileSync('src/lib/next/locations/TimesRowsEditor.svelte', 'utf8');
		expect(src).toMatch(/removed-line/);
		expect(src).toMatch(/undoRemove/);
		expect(src).toMatch(/undoBtn\?\.focus/);
		expect(src).toMatch(/resetSignal/);

		// Ensure the component renders cleanly on SSR
		const { body } = render(TimesRowsEditor, {
			props: {
				mode: 'weekly',
				locationName: 'Elm Street Library',
				idPrefix: 't',
				lines: [{ sheetId: 'r2', weekdays: [2, 3], date: '', start: '17:00', end: '19:00', spots: '2' }]
			}
		});
		expect(body).toContain('Tue, Wed');
	});
});

describe('Item 2: Priority stars quick Undo in SaveForm', () => {
	test('SaveForm quick path keeps the star form mounted, shows inline Undo without moving the row or stealing focus', () => {
		const src = readFileSync('src/lib/next/SaveForm.svelte', 'utf8');
		// Currently `if (quick) { await invalidateAll(); return; }` skips Undo completely.
		expect(src).toMatch(/quickDone/);
		expect(src).toMatch(/quick-saved/);
		// Must position the quick Undo notice out of flow so the row does not move
		expect(src).toMatch(/\.quick-saved[\s\S]*?position:\s*absolute/);
		// Must not replace the form with done on quick saves, and must not steal focus onto quick-saved
		expect(src).not.toMatch(/quickSavedEl\?\.focus/);
	});
});
