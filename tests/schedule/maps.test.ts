import { describe, expect, test } from 'vitest';
import { mapsUrl } from '../../src/lib/schedule/maps';

describe('mapsUrl (Open in maps)', () => {
	test("uses Google's documented search link with the address encoded", () => {
		expect(mapsUrl(' 14 Sample St NW, 2B ')).toBe('https://www.google.com/maps/search/?api=1&query=14%20Sample%20St%20NW%2C%202B');
	});
	test('encodes characters that would break the link', () => {
		expect(mapsUrl('5 & 6 Example Ave #3')).toBe('https://www.google.com/maps/search/?api=1&query=5%20%26%206%20Example%20Ave%20%233');
	});
});
