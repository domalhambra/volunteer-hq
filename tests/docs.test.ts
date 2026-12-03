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
});
