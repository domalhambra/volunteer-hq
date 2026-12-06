import { describe, expect, test } from 'vitest';
import { render } from 'svelte/server';
import TodayBoard from '../../src/lib/components/TodayBoard.svelte';

const tile = (key: string, state: string, n: number, words = key) => ({ key, n, words, sub: n ? `${key} sub` : null, href: `/${key}`, state });
const board = (tiles: unknown[]) => render(TodayBoard as never, { props: { tiles } as never }).body;

describe('the Today panel', () => {
	const body = board([
		tile('call', 'ready', 12),
		tile('new', 'ask', 3),
		tile('open', 'ready', 9),
		tile('checkin', 'act', 4),
		tile('phone', 'done', 0, 'with no good phone number'),
		tile('fix', 'done', 0, 'rows to fix')
	]);

	test('a title plate with the line, then bands in the order Needs you today, Ready to fill, Worth a call', () => {
		expect(body).toContain('Today');
		expect(body).toContain('Most urgent first. Each number opens its list.');
		const at = ['Needs you today', 'Ready to fill', 'Worth a call'].map((w) => body.indexOf(w));
		expect(at.every((i) => i > 0)).toBe(true);
		expect(at).toEqual([...at].sort((a, b) => a - b));
	});

	test('each tile is a link inside its band, keeping its tile order within the band', () => {
		const ready = body.slice(body.indexOf('Ready to fill'), body.indexOf('Worth a call'));
		expect(ready.indexOf('href="/call"')).toBeLessThan(ready.indexOf('href="/open"'));
		expect(body.slice(body.indexOf('Needs you today'), body.indexOf('Ready to fill'))).toContain('href="/checkin"');
		expect(body.slice(body.indexOf('Worth a call'))).toContain('href="/new"');
	});

	test('zero tiles fold into one Nothing waiting line, one link per job', () => {
		expect(body.match(/Nothing waiting:/g)).toHaveLength(1);
		const line = body.slice(body.indexOf('Nothing waiting:'));
		expect(line).toContain('href="/phone"');
		expect(line).toContain('href="/fix"');
		expect(line).toContain('0 with no good phone number');
		// A zero tile is not also a key in a band.
		expect(body.split('href="/phone"')).toHaveLength(2);
	});

	test('a band with no tiles is not drawn, and with nothing at zero there is no line', () => {
		const some = board([tile('call', 'ready', 2)]);
		expect(some).toContain('Ready to fill');
		expect(some).not.toContain('Needs you today');
		expect(some).not.toContain('Worth a call');
		expect(some).not.toContain('Nothing waiting');
	});
});

describe('the Today panel foot line (10.3)', () => {
	const foot = (late: number | null) => render(TodayBoard as never, { props: { tiles: [tile('call', 'ready', 2)], late } as never }).body;

	test('the foot line counts the late people, or says everyone is on time', () => {
		expect(foot(11)).toContain('11 people have waited too long somewhere on the line.');
		expect(foot(1)).toContain('1 person has waited too long somewhere on the line.');
		expect(foot(0)).toContain('Everyone on the line is on time.');
		for (const n of [11, 0]) expect(foot(n)).toMatch(/href="\/pipeline"[^>]*>Open the pipeline</);
		expect(foot(null)).not.toContain('Open the pipeline');
	});
});

describe('the Today panel signature line (Dom, 2026-12-06)', () => {
	const draw = (signatures: unknown) => render(TodayBoard as never, { props: { tiles: [tile('call', 'ready', 2)], late: 0, signatures } as never }).body;
	const flat = (b: string) => b.replace(/<!--[^>]*-->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

	test('the total against the goal, linking to the Petition page', () => {
		const body = draw({ total: 4210, goal: { signatures: 10000, byDate: '2026-01-31' }, href: '/petition' });
		expect(flat(body)).toContain('4,210 of 10,000 signatures so far.');
		expect(body).toMatch(/href="\/petition"[^>]*>Open the petition</);
		// It sits above the pipeline line, after the bands.
		expect(body.indexOf('signatures so far')).toBeLessThan(body.indexOf('Open the pipeline'));
		expect(body.indexOf('signatures so far')).toBeGreaterThan(body.indexOf('Ready to fill'));
	});

	test('with no goal it says so; with no line it is not drawn', () => {
		expect(flat(draw({ total: 1, goal: null, href: '/petition' }))).toContain('1 signature so far. No goal is set yet.');
		expect(draw(null)).not.toContain('Open the petition');
	});

	test('no word says behind, late or short', () => {
		for (const t of [0, 4210, 12000]) expect(flat(draw({ total: t, goal: { signatures: 10000, byDate: null }, href: '/petition' }))).not.toMatch(/\b(behind|late|short)\b/i);
	});
});
