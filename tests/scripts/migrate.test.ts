import { spawnSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';
import { decide, urlOf } from '../../scripts/migrate.mjs';

const MADE_UP_URL = 'postgres://made-up:made-up-secret@made-up.example.invalid/made-up';

function run(given: Record<string, string>) {
	const result = spawnSync('node', ['scripts/migrate.mjs'], {
		env: { PATH: process.env.PATH, ...given },
		encoding: 'utf8'
	});
	return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('scripts/migrate.mjs', () => {
	test('with no DATABASE_URL off Netlify it skips with one line', () => {
		const { status, output } = run({ MIGRATE: '1' });
		expect(status).toBe(0);
		expect(output.trim()).toBe('migrations: skipped (DATABASE_URL is not set)');
	});

	test('off Netlify a DATABASE_URL alone never runs them', () => {
		const { status, output } = run({ DATABASE_URL: MADE_UP_URL });
		expect(status).toBe(0);
		expect(output.trim()).toBe('migrations: skipped (set MIGRATE=1 to run them here)');
		expect(output).not.toContain('made-up-secret');
		expect(output).not.toContain('made-up.example.invalid');
	});

	test('a production deploy with no DATABASE_URL fails the build', () => {
		const { status, output } = run({ NETLIFY: 'true', CONTEXT: 'production' });
		expect(status).toBe(1);
		expect(output.trim()).toBe('migrations: DATABASE_URL is not set for a production deploy');
	});

	test('a deploy preview skips even with a DATABASE_URL, and never prints it', () => {
		const { status, output } = run({
			NETLIFY: 'true',
			CONTEXT: 'deploy-preview',
			DATABASE_URL: MADE_UP_URL
		});
		expect(status).toBe(0);
		expect(output).toContain('migrations: skipped (');
		expect(output).not.toContain('made-up-secret');
		expect(output).not.toContain('made-up.example.invalid');
	});

	test('decide covers every branch, and urlOf prefers DATABASE_URL_DIRECT', () => {
		const url = 'u';
		expect(decide({ NETLIFY: 'true', CONTEXT: 'production', DATABASE_URL: url })).toBe('run');
		expect(decide({ NETLIFY: 'true', CONTEXT: 'production', DATABASE_URL_DIRECT: url })).toBe(
			'run'
		);
		expect(decide({ NETLIFY: 'true', CONTEXT: 'production' })).toBe('fail');
		expect(decide({ NETLIFY: 'true', CONTEXT: 'deploy-preview', DATABASE_URL: url })).toBe('skip');
		expect(decide({ NETLIFY: 'true', CONTEXT: 'branch-deploy', DATABASE_URL: url })).toBe('skip');
		expect(decide({ MIGRATE: '1', DATABASE_URL: url })).toBe('run');
		expect(decide({ MIGRATE: '1' })).toBe('skip');
		expect(decide({ DATABASE_URL: url })).toBe('skip');
		expect(decide({})).toBe('skip');
		expect(urlOf({ DATABASE_URL: 'pooled', DATABASE_URL_DIRECT: 'direct' })).toBe('direct');
		expect(urlOf({ DATABASE_URL: 'pooled' })).toBe('pooled');
		expect(urlOf({ DATABASE_URL: 'pooled', DATABASE_URL_DIRECT: '' })).toBe('pooled');
		expect(urlOf({})).toBeUndefined();
	});
});
