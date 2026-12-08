import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import { createRawSnippet } from 'svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/people') } }));

import Layout from '../../src/routes/(app)/+layout.svelte';

const frame = (over: Record<string, unknown> = {}) => ({
	orgName: 'Made-up Group',
	who: 'a@example.test',
	role: 'organizer',
	mode: 'mirror',
	petitionOn: true,
	lastMatched: 'Last matched your workbook just now',
	readError: null,
	toFix: null,
	workbook: null,
	flash: null,
	...over
});

const draw = (over: Record<string, unknown> = {}) =>
	render(Layout, {
		props: {
			data: { frame: frame(over) },
			children: createRawSnippet(() => ({ render: () => '<main>page</main>' }))
		} as never
	}).body;

describe('the frame', () => {
	it('puts the group name before Volunteer HQ', () => {
		const body = draw();
		expect(body.indexOf('Made-up Group')).toBeGreaterThan(-1);
		expect(body.indexOf('Made-up Group')).toBeLessThan(body.indexOf('Volunteer HQ'));
	});

	it('has an Updates menu item pointing at /updates and no What changed', () => {
		const body = draw();
		expect(body).toMatch(/href="\/updates"[^>]*>Updates</);
		expect(body).not.toContain('What changed');
	});

	it('keeps Sign out in the footer', () => {
		const body = draw();
		const foot = body.slice(body.indexOf('<footer'), body.indexOf('</footer>'));
		expect(foot).toContain('Sign out');
		expect(foot).toContain('action="/sign-out"');
	});

	it('gives a long group name a title with the full name', () => {
		const long = 'A'.repeat(70);
		expect(draw({ orgName: long })).toContain(`title="${long}"`);
	});

	it('shows the read error and the rows to fix in the status line', () => {
		const body = draw({ readError: 'Could not read it', toFix: 2 });
		expect(body).toContain('Could not read it');
		expect(body).toContain('2 rows in the workbook to fix');
	});

	it('hides pages listed in frame.hidden from the menu and removes the Messages waiting pill', () => {
		const body = draw({ hidden: ['pipeline', 'people', 'places', 'messages', 'petition', 'updates'], waiting: 4 });
		expect(body).toMatch(/href="\/schedule"[^>]*>Schedule</);
		expect(body).toMatch(/href="\/settings"[^>]*>Settings</);
		for (const label of ['Pipeline', 'People', 'Places', 'Messages', 'Petition', 'Updates']) {
			expect(body).not.toContain(`>${label}<`);
		}
		expect(body).not.toContain('waiting');
	});
});
