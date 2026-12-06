import { describe, expect, test, vi } from 'vitest';
import { render } from 'svelte/server';

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/pipeline'), state: {} } }));

import { readFileSync } from 'node:fs';
import { afterSave, isJobLink, pageFileFor } from '../../src/lib/components/jobLink';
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
	test("the dialog lets a page's own enhance run, and passes the form result to the page", () => {
		const src = readFileSync('src/lib/components/JobDialog.svelte', 'utf8');
		expect(src).toMatch(/if \(e\.defaultPrevented \|\| !job\) return;/);
		expect(src).toContain('form={jobForm}');
		expect(src).not.toContain('form={null}');
	});
});
