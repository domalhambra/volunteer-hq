import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { landing } from '../../src/lib/server/next/gate';
import { load } from '../../src/routes/+page.server';
import { outcome } from '../helpers/event';

const saved = process.env.VHQ_NEXT;
const open = (role: string) => outcome(() => load({ locals: { member: { role } } } as never) as never);

describe('where the main address takes a signed-in member', () => {
	beforeEach(() => { process.env.VHQ_NEXT = 'on'; });
	afterEach(() => {
		if (saved === undefined) delete process.env.VHQ_NEXT;
		else process.env.VHQ_NEXT = saved;
	});

	it('takes an organizer to the new pages once they are open', async () => {
		expect((await open('organizer')).thrown).toMatchObject({ status: 303, location: '/next' });
	});

	it('takes a viewer to the schedule', async () => {
		expect((await open('viewer')).thrown).toMatchObject({ status: 303, location: '/schedule' });
	});

	it('takes everyone to the schedule while the new pages are off', () => {
		delete process.env.VHQ_NEXT;
		expect(landing('organizer')).toBe('/schedule');
	});
});
