import { describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/pipeline'), state: {} } }));

import { afterSave, focusTarget, getFormUrl, holdTitle, isJobLink, isJobPath, jobClick, listenForJobs, loadOrGo, pageFileFor, staysInDialog, submitKind } from '../../src/lib/components/jobLink';
import { readFileSync } from 'node:fs';
import NextStop from '../../src/lib/components/NextStop.svelte';
import JobDialog from '../../src/lib/components/JobDialog.svelte';
import NewPerson from '../../src/routes/(app)/people/new/+page.svelte';

const ORIGIN = 'http://localhost';
const link = (href: string, o: { target?: string; job?: boolean } = {}) => ({ href, target: o.target ?? '', dataset: o.job === false ? {} : { job: '' } });

describe('job links (PF23)', () => {
	test('isJobLink is true only for same-origin data-job links, never tel:, sms: or mailto:', () => {
		expect(isJobLink(link('http://localhost/petition/plan?person=p1&from=%2Fpipeline'), ORIGIN)).toBe(true);
		expect(isJobLink(link('/book?person=p1'), ORIGIN)).toBe(true);
		expect(isJobLink(link('http://localhost/book', { job: false }), ORIGIN)).toBe(false);
		expect(isJobLink(link('https://example.invalid/book'), ORIGIN)).toBe(false);
		expect(isJobLink(link('http://localhost/book', { target: '_blank' }), ORIGIN)).toBe(false);
		for (const href of ['tel:2025550100', 'sms:2025550100', 'mailto:rowan@example.org']) expect(isJobLink(link(href), ORIGIN)).toBe(false);
	});

	test('a job path finds its page file, groups dropped and params matched', () => {
		const files = [
			'/src/routes/(app)/people/+page.svelte',
			'/src/routes/(app)/people/new/+page.svelte',
			'/src/routes/(app)/people/[key]/+page.svelte',
			'/src/routes/(app)/people/[key]/report/+page.svelte'
		];
		expect(pageFileFor('/people/new', files)).toBe('/src/routes/(app)/people/new/+page.svelte');
		expect(pageFileFor('/people/p-12', files)).toBe('/src/routes/(app)/people/[key]/+page.svelte');
		expect(pageFileFor('/people/p-12/report', files)).toBe('/src/routes/(app)/people/[key]/report/+page.svelte');
		expect(pageFileFor('/nowhere', files)).toBeNull();
	});
});

describe('the job dialog', () => {
	test('the dialog markup holds a dialog element, the job title, a Close key and the job form', () => {
		const body = render(JobDialog as never, {
			props: { open: { title: 'Add a person', href: '/people/new?from=%2Fpeople', component: NewPerson, data: {} } } as never
		}).body;
		expect(body).toMatch(/<dialog[^>]*class="job/);
		expect(body).toMatch(/id="job-title"[^>]*>Add a person<\/h2>/);
		expect(body).toMatch(/<button[^>]*>Close<\/button>/);
		expect(body).toMatch(/<form method="POST"/);
		expect(body).toContain('name="name"');
	});

	test('closed, it draws an empty dialog and no job', () => {
		const body = render(JobDialog as never, { props: {} as never }).body;
		expect(body).toMatch(/<dialog/);
		expect(body).not.toContain('Close');
	});
});

describe('a save inside the dialog (C1)', () => {
	const JOB = '/petition/handoff?person=p1&from=%2Fpipeline%3Fstop%3D3';
	const UNDER = 'http://localhost/pipeline?stop=3';
	test('a review, a refusal or a file read shows in place, as the page form', () => {
		expect(afterSave({ type: 'success', data: { review: true } }, JOB, UNDER, ORIGIN)).toEqual({ kind: 'form', data: { review: true } });
		expect(afterSave({ type: 'success', data: { step: 'match' } }, '/import?from=%2Fpeople', UNDER, ORIGIN)).toEqual({ kind: 'form', data: { step: 'match' } });
		expect(afterSave({ type: 'failure', data: { error: 'Pick the date.' } }, JOB, UNDER, ORIGIN)).toEqual({ kind: 'form', data: { error: 'Pick the date.' } });
		expect(afterSave({ type: 'error' }, JOB, UNDER, ORIGIN)).toEqual({ kind: 'error' });
	});
	test("the plan's second step loads in the dialog; a return to from leaves it", () => {
		const plan = '/petition/plan?kind=delivery&person=p1&from=%2Fpipeline%3Fstop%3D2';
		expect(afterSave({ type: 'redirect', location: '/petition/plan?run=r1&from=%2Fpipeline%3Fstop%3D2' }, plan, UNDER, ORIGIN)).toEqual({
			kind: 'load',
			href: '/petition/plan?run=r1&from=%2Fpipeline%3Fstop%3D2'
		});
		expect(afterSave({ type: 'redirect', location: '/pipeline?stop=2' }, plan, UNDER, ORIGIN)).toEqual({ kind: 'leave', href: '/pipeline?stop=2' });
		expect(afterSave({ type: 'redirect', location: '/people/p1' }, '/people/new?from=%2Fpeople', UNDER, ORIGIN)).toEqual({ kind: 'leave', href: '/people/p1' });
	});
	test("a page's own enhance runs first; GET loads in the dialog; POST saves", () => {
		expect(submitKind({ defaultPrevented: true }, 'post', true)).toBe('skip');
		expect(submitKind({ defaultPrevented: false }, 'post', false)).toBe('skip');
		expect(submitKind({ defaultPrevented: false }, 'POST', true)).toBe('post');
		expect(submitKind({ defaultPrevented: false }, 'get', true)).toBe('get');
		expect(getFormUrl('http://localhost/book?old=1', [['q', 'Rowan'], ['from', '/pipeline?stop=1']], ORIGIN)).toBe('/book?q=Rowan&from=%2Fpipeline%3Fstop%3D1');
	});
	test('after a save, focus goes to the row it opened from, else the page heading', () => {
		const row = { id: 'row-1' } as HTMLElement;
		const h1 = { id: '' } as HTMLElement;
		const doc = { getElementById: (id: string) => (id === 'row-1' ? row : null), querySelector: (q: string) => (q === 'main h1' ? h1 : null) };
		expect(focusTarget(doc as never, 'row-1')).toBe(row);
		expect(focusTarget(doc as never, 'row-gone')).toBe(h1);
		expect(focusTarget(doc as never, null)).toBe(h1);
		// W7: a row that left its stop leaves a move line in its place; focus goes there, not to the top.
		const line = { id: 'saved' } as HTMLElement;
		const moved = { getElementById: (id: string) => (id === 'saved' ? line : null), querySelector: doc.querySelector };
		expect(focusTarget(moved as never, 'row-gone')).toBe(line);
	});
});

describe('a press inside an open job is never swallowed (re-check 1)', () => {
	test('only a job page on this site loads in the dialog; anything else is a normal page', () => {
		expect(staysInDialog('/book?person=p1&from=%2Fpeople', ORIGIN)).toBe(true);
		expect(staysInDialog('http://localhost/petition/plan?run=r1', ORIGIN)).toBe(true);
		expect(staysInDialog('/people/p1', ORIGIN)).toBe(false);
		expect(staysInDialog('/schedule?day=2025-12-05', ORIGIN)).toBe(false);
		expect(staysInDialog('https://example.invalid/book', ORIGIN)).toBe(false);
	});
	test('a job page that does not load goes there as a normal page', async () => {
		const went: string[] = [];
		await loadOrGo(async () => false, () => went.push('/book?person=p1'));
		await loadOrGo(async () => true, () => went.push('never'));
		expect(went).toEqual(['/book?person=p1']);
	});
	test('job clicks are heard in the capture phase, before the router navigates (D7)', () => {
		const calls: [string, unknown, unknown][] = [];
		const doc = {
			addEventListener: (t: string, f: unknown, o: unknown) => calls.push([`add ${t}`, f, o]),
			removeEventListener: (t: string, f: unknown, o: unknown) => calls.push([`remove ${t}`, f, o])
		} as unknown as Document;
		const handler = () => {};
		const stop = listenForJobs(doc, handler);
		expect(calls).toEqual([['add click', handler, true]]);
		stop();
		expect(calls[1]).toEqual(['remove click', handler, true]);
	});

	test('the report ask and the check-in message open as jobs (G15, G23)', () => {
		expect(isJobPath(`/messages?only=${encodeURIComponent('report:b1')}&from=%2Fpipeline%3Fstop%3D5`)).toBe(true);
		expect(isJobPath('/messages')).toBe(false);
	});
});

describe('a link inside an open job (B7)', () => {
	const a = (href: string, o: { target?: string; job?: boolean } = {}) => link(href, { job: false, ...o });
	test('a link to a job page inside the open job loads in the dialog, marked or not', () => {
		// Find Ivo a spot: picking a spot is a plain link to /book, and stays in the pop-up.
		expect(jobClick(a('/book?person=p1&shift=s1&from=%2Fpipeline'), ORIGIN, true)).toBe('load');
		expect(jobClick(link('/book?person=p1'), ORIGIN, true)).toBe('load');
	});
	test('inside the job, any other link is a normal page; a new tab is left alone', () => {
		expect(jobClick(a('/people/p1'), ORIGIN, true)).toBe('pass');
		expect(jobClick(a('/book?person=p1', { target: '_blank' }), ORIGIN, true)).toBe('pass');
		expect(jobClick(a('tel:2025550100'), ORIGIN, true)).toBe('pass');
	});
	test('outside a job, only a marked job link opens one', () => {
		expect(jobClick(link('/book?person=p1'), ORIGIN, false)).toBe('open');
		expect(jobClick(a('/book?person=p1'), ORIGIN, false)).toBe('pass');
	});
});

describe('the tab title after a job (B11)', () => {
	test('the title held when the job opened comes back when it closes', () => {
		const doc = { title: 'Pipeline | Volunteer HQ' };
		const restore = holdTitle(doc);
		doc.title = 'Plan a delivery or pickup | Volunteer HQ';
		restore();
		expect(doc.title).toBe('Pipeline | Volunteer HQ');
	});
});

describe('the pop-up chrome (W13)', () => {
	test("inside the pop-up, the page's own Back link and heading are hidden: the pop-up has Close and its title", () => {
		const src = readFileSync('src/lib/components/JobDialog.svelte', 'utf8');
		expect(src).toMatch(/\.job-body :global\(main p:has\(> a\.back\)\)/);
		expect(src).toMatch(/\.job-body :global\(main h1\)/);
	});
});

describe('Next in the pipeline (390px)', () => {
	test('the count stays with its link, so ", 1 person there." never wraps alone', () => {
		const body = render(NextStop as never, { props: { n: 3, name: 'Sheets assigned', count: 1, href: '/pipeline?stop=3' } as never }).body;
		expect(body).toMatch(/<span class="tail"><a href="\/pipeline\?stop=3">Sheets assigned<\/a>, 1\u00a0person there\.<\/span>/);
	});
});
