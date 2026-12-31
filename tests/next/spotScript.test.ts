import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { addsWords, SPOTS_DAYS_AHEAD, SPOTS_LAST_DAY, SPOTS_SKIPPED_DAYS } from '../../src/lib/server/next/spotScript';

describe('what the spreadsheet’s script will add', () => {
	test('the app repeats the script’s own dates exactly', () => {
		const script = readFileSync('apps-script/spots/Core.js', 'utf8');
		expect(script).toContain(`var SPOTS_CAMPAIGN_END = '${SPOTS_LAST_DAY}';`);
		expect(script).toContain(`var SPOTS_SKIP_DATES = [${SPOTS_SKIPPED_DAYS.map((d) => `'${d}'`).join(', ')}];`);
		expect(script).toContain(`var SPOTS_LOOKAHEAD_DAYS = ${SPOTS_DAYS_AHEAD};`);
	});

	const weekly = (...weekdays: number[]) => [{ weekdays, date: null }];
	const once = (date: string) => [{ weekdays: [], date }];
	// 2026-12-31 is a Thursday.
	test.each([
		['a day before the last day', '2026-12-31', weekly(6), null, 'within about five minutes'],
		['only a skipped day is left', '2026-12-31', weekly(5), null, 'skips Friday, Jan 1'],
		['no such weekday is left', '2026-12-31', weekly(2, 4), null, 'last day for new shifts in the spreadsheet is Sunday, Jan 3'],
		['an earlier last day on Home', '2026-12-10', weekly(3), '2026-12-12', 'last day for new shifts in the spreadsheet is Saturday, Dec 12'],
		['a later last day on Home does not move the script', '2027-01-05', weekly(3), '2027-02-12', 'is Sunday, Jan 3'],
		['one date within two weeks', '2026-12-10', once('2026-12-20'), null, 'within about five minutes'],
		['one date further ahead', '2026-12-10', once('2026-12-30'), null, 'only for the next two weeks'],
		['no days set', '2026-12-10', weekly(), null, 'no days set']
	])('%s', (_name, today, lines, deadline, words) => {
		expect(addsWords('Elm Street Library', today, lines, deadline)).toContain(words);
	});
});
