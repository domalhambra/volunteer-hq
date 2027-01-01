import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('documentation standard', () => {
	it('passes the docs check', () => {
		const run = spawnSync(
			'python3',
			[
				'scripts/docs_check.py',
				'--require',
				'docs/architecture.md',
				'--require',
				'docs/changing-things.md',
				'--require',
				'docs/decisions.md',
				'--require',
				'PROJECT_CHARTER.md'
			],
			{ encoding: 'utf8' }
		);
		expect(run.status, run.stdout + run.stderr).toBe(0);
	});

	it('documents VHQ_NEXT and VHQ_NEXT_EMAILS in .env.example (names only) and in docs/architecture.md Delivery', () => {
		const envExample = readFileSync('.env.example', 'utf8');
		expect(envExample).toMatch(/^VHQ_NEXT=\s*$/m);
		expect(envExample).toMatch(/^VHQ_NEXT_EMAILS=\s*$/m);

		const arch = readFileSync('docs/architecture.md', 'utf8');
		const delivery = arch.slice(arch.indexOf('## Delivery'));
		expect(delivery).toContain('`VHQ_NEXT`');
		expect(delivery).toContain('`VHQ_NEXT_EMAILS`');
	});
});
