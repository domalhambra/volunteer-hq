import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import {
	OPEN,
	SHUT,
	Spring,
	formatFigure,
	newSignupsFrom,
	pairDigits,
	penStretches,
	pressScale,
	rollDirection,
	springDecay,
	stepSpring
} from '../../src/lib/next/motion';
import Figure from '../../src/lib/next/motion/Figure.svelte';
import SignupStrip from '../../src/lib/next/motion/SignupStrip.svelte';

describe('Spring (critically damped, zero overshoot)', () => {
	it('converges monotonically from 0 to 1 without overshoot for every OPEN timing', () => {
		for (const response of [OPEN.side, OPEN.down, OPEN.part]) {
			const w = (2 * Math.PI) / response;
			let x = 0;
			let v = 0;
			const dt = 1 / 120;
			let maxSeen = 0;
			for (let i = 0; i < 240; i += 1) {
				const prev = x;
				({ x, v } = stepSpring(x, v, 1, w, dt));
				expect(x).toBeGreaterThanOrEqual(prev - 1e-9);
				expect(x).toBeLessThanOrEqual(1 + 1e-9);
				if (x > maxSeen) maxSeen = x;
			}
			expect(maxSeen).toBeGreaterThan(0.999);
			expect(Math.abs(1 - x)).toBeLessThan(0.001);
		}
	});

	it('converges monotonically from 1 to 0 without undershoot for every SHUT timing', () => {
		for (const response of [SHUT.side, SHUT.down, SHUT.part]) {
			const w = (2 * Math.PI) / response;
			let x = 1;
			let v = 0;
			const dt = 1 / 120;
			for (let i = 0; i < 240; i += 1) {
				const prev = x;
				({ x, v } = stepSpring(x, v, 0, w, dt));
				expect(x).toBeLessThanOrEqual(prev + 1e-9);
				expect(x).toBeGreaterThanOrEqual(-1e-9);
			}
			expect(Math.abs(x)).toBeLessThan(0.001);
		}
	});

	it('sides arrive ahead of the lower edge on open', () => {
		let sideX = 0;
		let sideV = 0;
		let downX = 0;
		let downV = 0;
		const wSide = (2 * Math.PI) / OPEN.side;
		const wDown = (2 * Math.PI) / OPEN.down;
		// After 100ms, side must be further along than down
		({ x: sideX, v: sideV } = stepSpring(sideX, sideV, 1, wSide, 0.1));
		({ x: downX, v: downV } = stepSpring(downX, downV, 1, wDown, 0.1));
		expect(sideX).toBeGreaterThan(downX);
		expect(sideV).toBeGreaterThan(0);
		expect(downV).toBeGreaterThan(0);
	});

	it('turns round smoothly mid-flight from live position and velocity without jumping', () => {
		const sp = new Spring(0, () => {}, OPEN.down, 0.002, 0.02);
		sp.to = 1;
		for (let i = 0; i < 6; i += 1) sp.step(1 / 60);
		const midX = sp.x;
		const midV = sp.v;
		expect(midX).toBeGreaterThan(0.2);
		expect(midX).toBeLessThan(0.85);
		expect(midV).toBeGreaterThan(0);

		// Reverse target to 0 keeping live velocity
		sp.setResponse(SHUT.down);
		sp.to = 0;
		const prevX = sp.x;
		sp.step(1 / 120);
		// Position change in one 8.3ms tick is small and continuous (no jump)
		expect(Math.abs(sp.x - prevX)).toBeLessThan(0.08);
		let settled = false;
		for (let i = 0; i < 300; i += 1) {
			if (sp.step(1 / 60)) {
				settled = true;
				break;
			}
			expect(sp.x).toBeGreaterThanOrEqual(-0.002);
		}
		expect(settled).toBe(true);
		expect(Math.abs(sp.x)).toBeLessThan(0.002);
	});

	it('springDecay decreases smoothly from 1 to 0 without bouncing', () => {
		expect(springDecay(0)).toBe(1);
		expect(springDecay(1)).toBe(0);
		let prev = 1;
		for (let i = 1; i <= 40; i += 1) {
			const cur = springDecay(i / 40);
			expect(cur).toBeLessThanOrEqual(prev);
			expect(cur).toBeGreaterThanOrEqual(0);
			prev = cur;
		}
	});
});

describe('Figure digit pairing', () => {
	it('formats numbers with US commas', () => {
		expect(formatFigure(0)).toBe('0');
		expect(formatFigure(42)).toBe('42');
		expect(formatFigure(1599)).toBe('1,599');
	});

	it('marks no digits changed when text is equal or initial', () => {
		expect(pairDigits(null, '42').every((c) => !c.changed)).toBe(true);
		expect(pairDigits('42', '42').every((c) => !c.changed)).toBe(true);
	});

	it('rolls only changed digits aligned from the right', () => {
		const cells = pairDigits('1,599', '1,602');
		expect(cells).toEqual([
			{ char: '1', prev: null, changed: false },
			{ char: ',', prev: null, changed: false },
			{ char: '6', prev: '5', changed: true },
			{ char: '0', prev: '9', changed: true },
			{ char: '2', prev: '9', changed: true }
		]);
	});

	it('handles width growth (99 -> 100) and shrinkage (100 -> 99)', () => {
		expect(pairDigits('99', '100')).toEqual([
			{ char: '1', prev: null, changed: true },
			{ char: '0', prev: '9', changed: true },
			{ char: '0', prev: '9', changed: true }
		]);
		expect(pairDigits('100', '99')).toEqual([
			{ char: '9', prev: '0', changed: true },
			{ char: '9', prev: '0', changed: true }
		]);
	});

	it('reports roll direction accurately', () => {
		expect(rollDirection(10, 12)).toBe('up');
		expect(rollDirection(12, 10)).toBe('down');
		expect(rollDirection(10, 10)).toBeNull();
	});

	it('renders plain tabular text on the server without JavaScript', () => {
		const { body } = render(Figure, { props: { value: 1599 } });
		expect(body).toContain('1,599');
		expect(body).toContain('class="fig"');
		expect(body).not.toContain('fig-out');
	});
});

describe('penStretches (descender-clear underlines)', () => {
	it('returns one full stretch when no ink is near the line', () => {
		const width = 80;
		const step = 0.25;
		const ink = new Array(width / step).fill(Infinity);
		const runs = penStretches(ink, step, width, 1.5, 1.65);
		expect(runs).toEqual([[0.75, 79.25]]);
	});

	it('clears a descender with exact circular radius (room + thick/2)', () => {
		const width = 60;
		const step = 0.25;
		const thick = 1.5;
		const room = 1.65;
		const reach = room + thick / 2;
		const ink = new Array<number>(width / step).fill(Infinity);
		// Put a vertical descender stem at x = 30px crossing the centerline (far = 0)
		const centerCol = Math.floor(30 / step);
		ink[centerCol] = 0;

		const runs = penStretches(ink, step, width, thick, room);
		expect(runs.length).toBe(2);
		const [leftRun, rightRun] = runs;
		const inkX = (centerCol + 0.5) * step;
		// End of left run and start of right run are at least `reach` from inkX
		expect(inkX - leftRun[1]).toBeGreaterThanOrEqual(reach - 1e-6);
		expect(rightRun[0] - inkX).toBeGreaterThanOrEqual(reach - 1e-6);
	});

	it('omits tiny crumbs shorter than 2 * thick between adjacent descenders', () => {
		const width = 60;
		const step = 0.25;
		const thick = 2;
		const room = 2.2;
		const ink = new Array<number>(width / step).fill(Infinity);
		// Two descenders close enough that the unblocked gap between them is < 2 * thick
		ink[Math.floor(25 / step)] = 0;
		ink[Math.floor(33 / step)] = 0;

		const runs = penStretches(ink, step, width, thick, room);
		expect(runs.length).toBe(2);
		for (const [a, b] of runs) {
			expect(b - a).toBeGreaterThanOrEqual(2 * thick);
		}
	});
});

describe('pressScale (--give cap at 10px)', () => {
	it('gives 4% for normal buttons and caps at 10px for wide buttons', () => {
		expect(pressScale(100)).toBeCloseTo(0.96, 6);
		expect(pressScale(250)).toBeCloseTo(0.96, 6);
		expect(pressScale(500)).toBeCloseTo(0.98, 6);
		expect(500 * (1 - pressScale(500))).toBeCloseTo(10, 6);
		expect(1000 * (1 - pressScale(1000))).toBeCloseTo(10, 6);
	});
});

describe('newSignupsFrom and SignupStrip SSR', () => {
	const makePerson = (key: string, name: string, step: string, signedUpOn: string | null) => ({
		who: { key, name, href: `/next/people/${key}`, phone: '(303) 555-0100', email: `${key}@example.com` },
		step,
		signedUpOn,
		facts: [{ label: 'First contact', value: 'Not made yet', open: true }],
		wardsLine: 'Ward 3',
		canWork: 'Fridays',
		signupNote: null
	});

	const sample = [
		makePerson('nell', 'Nell Avery', 'new', '2027-01-13'),
		makePerson('jasper', 'Jasper Iverson', 'new', '2027-01-13'),
		makePerson('keiko', 'Keiko Jimenez', 'new', '2027-01-12'), // older than yesterday
		makePerson('june', 'June Castillo', 'talked', '2027-01-14'), // already contacted
		makePerson('maren', 'Maren Larkin', 'new', '2027-01-14'),
		makePerson('petra', 'Petra Ochoa', 'new', '2027-01-13')
	];

	it('includes only step-1 signups from yesterday or today, newest first', () => {
		const out = newSignupsFrom(sample, '2027-01-14', null);
		expect(out.map((x) => x.who.name)).toEqual(['Maren Larkin', 'Nell Avery', 'Jasper Iverson', 'Petra Ochoa']);
	});

	it('hides the strip for the day when closed cookie matches today, and reopens next day', () => {
		expect(newSignupsFrom(sample, '2027-01-14', '2027-01-14')).toEqual([]);
		expect(newSignupsFrom(sample, '2027-01-15', '2027-01-14').map((x) => x.who.name)).toEqual(['Maren Larkin']);
	});

	it('renders all 4 names linked to their profiles and a no-JS Close form', () => {
		const items = newSignupsFrom(
			[
				makePerson('nell', 'Nell Avery', 'new', '2027-01-13'),
				makePerson('jasper', 'Jasper Iverson', 'new', '2027-01-13'),
				makePerson('maren', 'Maren Larkin', 'new', '2027-01-13'),
				makePerson('petra', 'Petra Ochoa', 'new', '2027-01-13')
			],
			'2027-01-14',
			null
		);
		const { body } = render(SignupStrip, { props: { items, today: '2027-01-14', path: '/next' } });
		expect(body).toContain('4 new VHQ signups:');
		expect(body).toContain('Nell Avery');
		expect(body).toContain('Jasper Iverson');
		expect(body).toContain('Maren Larkin');
		expect(body).toContain('Petra Ochoa');
		expect(body).toContain('href="/next/people/nell"');
		expect(body).toContain('name="closeSignups"');
		expect(body).toContain('Close');
	});
});
