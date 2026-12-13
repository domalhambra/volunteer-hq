import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import PickTray from '../../src/lib/components/PickTray.svelte';
import { trayItem, type TrayItem } from '../../src/lib/schedule/ownLink';
import type { PublicShift } from '../../src/lib/server/app/volunteer';
import { controls, elements } from '../helpers/html';

const shift = (over: Partial<PublicShift> = {}): PublicShift => ({
	key: 'shift:sample-1',
	date: '2026-12-12',
	start: '15:00',
	end: '',
	where: 'Sample Community Center and Annex',
	address: '100 Example Ave',
	part: 'Southeast',
	ward: 'Ward 8',
	filled: 0,
	spots: 3,
	open: 3,
	toConfirm: false,
	...over
});

const item = (over: Partial<PublicShift> = {}, removeHref = '/v/demo'): TrayItem => trayItem(shift(over), removeHref);

describe('trayItem (D10)', () => {
	it('builds separate date tile, fullDate, time, place and words fields without string parsing', () => {
		const single = item({ date: '2026-12-12', start: '15:00', end: '' }, '/v/demo?rm=1');
		expect(single).toEqual({
			key: 'shift:sample-1',
			date: '2026-12-12',
			weekday: 'SAT',
			day: '12',
			month: 'DEC',
			fullDate: 'Saturday, December 12th',
			time: '3 pm',
			place: 'Sample Community Center and Annex',
			words: 'Saturday, Dec 12th, 3 pm · Sample Community Center and Annex',
			removeHref: '/v/demo?rm=1'
		});

		const range = item({
			key: 'shift:sample-2',
			date: '2026-12-05',
			start: '10:00',
			end: '13:00',
			where: 'Example Farmers Market',
			toConfirm: false
		});
		expect(range).toMatchObject({
			date: '2026-12-05',
			weekday: 'SAT',
			day: '5',
			month: 'DEC',
			fullDate: 'Saturday, December 5th',
			time: '10 am to 1 pm',
			place: 'Example Farmers Market'
		});

		const tbc = item({ toConfirm: true, where: 'Secret Spot' });
		expect(tbc.place).toBe('Place to be confirmed');
	});
});

describe('PickTray (D10)', () => {
	it('renders nothing when the tray is empty', () => {
		const { body } = render(PickTray, { props: { tray: [], nextHref: '/v/demo?step=sheets' } });
		expect(body.replace(/<!--[\s\S]*?-->/g, '').trim()).toBe('');
	});

	it('renders the heading, next-step line, calendar-matched date tile with full-date aria-label, separate time and place, and remove link with data-sveltekit-reset="false"', () => {
		const one = item({ date: '2026-12-12', start: '15:00', end: '' }, '/v/demo?day=2026-12-12');
		const { body } = render(PickTray, { props: { tray: [one], nextHref: '/v/demo?pick=s1&step=sheets' } });

		const h2s = elements(body, 'h2');
		expect(h2s.map((h) => h.text)).toEqual(['1 shift picked']);
		expect(elements(body, 'p').find((p) => p.attrs.class?.includes('pick-note'))?.text).toBe('Not booked yet. Next, tell us if you need sheets.');

		const times = elements(body, 'time');
		expect(times).toHaveLength(1);
		expect(times[0].attrs).toMatchObject({
			datetime: '2026-12-12',
			'aria-label': 'Saturday, December 12th'
		});
		const tileSpans = elements(times[0].html, 'span');
		expect(tileSpans.find((s) => s.attrs.class?.includes('sr'))?.text).toBe('Saturday, December 12th');
		expect(tileSpans.find((s) => s.attrs.class?.includes('tile-wd'))).toMatchObject({ text: 'SAT', attrs: { 'aria-hidden': 'true' } });
		expect(tileSpans.find((s) => s.attrs.class?.includes('tile-day'))).toMatchObject({ text: '12', attrs: { 'aria-hidden': 'true' } });
		expect(tileSpans.find((s) => s.attrs.class?.includes('tile-mon'))).toMatchObject({ text: 'DEC', attrs: { 'aria-hidden': 'true' } });

		const timeEl = elements(body, 'p').find((p) => p.attrs.class?.includes('shift-time'));
		const placeEl = elements(body, 'p').find((p) => p.attrs.class?.includes('shift-place'));
		expect(timeEl?.text).toBe('3 pm');
		expect(placeEl?.text).toBe('Sample Community Center and Annex');

		const remove = controls(body).find((c) => c.attrs.class?.includes('remove'));
		expect(remove?.text).toBe('Never mind, remove this shift (Saturday, December 12th, 3 pm)');
		expect(remove?.attrs.href).toBe('/v/demo?day=2026-12-12');
		expect(remove?.attrs['data-sveltekit-reset']).toBe('false');
		expect(remove?.attrs['data-sveltekit-noscroll']).toBeUndefined();

		const next = controls(body).find((c) => c.text === 'Continue booking');
		expect(next?.attrs.href).toBe('/v/demo?pick=s1&step=sheets');
		expect(next?.attrs.class).toContain('key-primary');
	});

	it('pluralizes the heading for multiple shifts and uses action variant when primary is false', () => {
		const first = item({ key: 'shift:a', date: '2026-12-12', start: '15:00', end: '' }, '/v/demo?rm=a');
		const second = item({ key: 'shift:b', date: '2026-12-13', start: '10:00', end: '13:00', where: 'Example Farmers Market' }, '/v/demo?rm=b');
		const { body } = render(PickTray, { props: { tray: [first, second], nextHref: '/v/demo?step=sheets', primary: false } });

		expect(elements(body, 'h2').map((h) => h.text)).toEqual(['2 shifts picked']);
		const cards = elements(body, 'li');
		expect(cards).toHaveLength(2);
		expect(elements(body, 'time').map((t) => t.attrs['aria-label'])).toEqual(['Saturday, December 12th', 'Sunday, December 13th']);
		expect(elements(body, 'p').filter((p) => p.attrs.class?.includes('shift-time')).map((p) => p.text)).toEqual(['3 pm', '10 am to 1 pm']);
		expect(elements(body, 'p').filter((p) => p.attrs.class?.includes('shift-place')).map((p) => p.text)).toEqual([
			'Sample Community Center and Annex',
			'Example Farmers Market'
		]);
		const removes = controls(body).filter((c) => c.attrs.class?.includes('remove'));
		expect(removes.map((r) => r.attrs.href)).toEqual(['/v/demo?rm=a', '/v/demo?rm=b']);
		const next = controls(body).find((c) => c.text === 'Continue booking');
		expect(next?.attrs.class).toContain('key-action');
		expect(next?.attrs.class).not.toContain('key-primary');
	});

	// B14 and B21 (mockup 3 left, 2026-12-12): in the phone's day sheet the tray is short and pinned to the bottom (CSS sticky, so no script needed).
	it('pinned: the count, the picked shift, Not booked yet, and Continue booking, never Next: sheets', () => {
		const one = item({ date: '2026-12-12', start: '15:00', end: '17:00' }, '/v/demo?day=2026-12-12');
		const { body } = render(PickTray, { props: { tray: [one], nextHref: '/v/demo?pick=s1&step=sheets', pinned: true } });
		expect(body).toContain('class="pick-tray pinned');
		const line = elements(body, 'p').find((p) => p.attrs.class?.includes('pin-line'));
		expect(line?.text).toBe('1 shift picked Saturday, December 12th, 3 to 5 pm, Sample Community Center and Annex. Not booked yet.');
		expect(elements(body, 'time')).toHaveLength(0);
		const next = controls(body).find((c) => c.text === 'Continue booking');
		expect(next?.attrs.href).toBe('/v/demo?pick=s1&step=sheets');
		expect(next?.attrs.class).toContain('key-primary');
		expect(body).not.toContain('Next: sheets');
	});
});
