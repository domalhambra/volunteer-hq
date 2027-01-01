import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('messy data layout guards on /next', () => {
	test('PlanBlankForm and PlanCompletedForm constrain runner selects inside way-disclosure on narrow screens', () => {
		for (const file of ['src/lib/next/forms/PlanBlankForm.svelte', 'src/lib/next/forms/PlanCompletedForm.svelte']) {
			const src = read(file);
			expect(src, file).toMatch(/details\.way-disclosure\s*\{[^}]*min-width:\s*0[^}]*max-width:\s*100%/);
			expect(src, file).toMatch(/details\.way-disclosure\[open\]\s*\{[^}]*width:\s*100%/);
			expect(src, file).toMatch(/\.field-col\s*\{[^}]*min-width:\s*0[^}]*max-width:\s*100%/);
		}
	});

	test('SaveForm and BookPanel let long Book <name> buttons wrap on narrow screens', () => {
		const saveSrc = read('src/lib/next/SaveForm.svelte');
		expect(saveSrc).toMatch(/\.save\s*\{[^}]*max-width:\s*100%[^}]*min-width:\s*0/);
		expect(saveSrc).toMatch(/\.save\s*>\s*button\.key\s*\{[^}]*overflow-wrap:\s*anywhere/);

		const bookSrc = read('src/lib/next/forms/BookPanel.svelte');
		expect(bookSrc).toMatch(/\.shift-act\s*\{[^}]*min-width:\s*0[^}]*max-width:\s*100%/);
		expect(bookSrc).not.toMatch(/\.shift-act\s*\{\s*flex:\s*none;\s*\}/);
	});

	test('PipelineStep constrains grid tracks so opened task forms with long selects do not widen a phone page', () => {
		const src = read('src/lib/next/pipeline/PipelineStep.svelte');
		expect(src).toMatch(/\.pipe-step-card\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
		expect(src).toMatch(/\.pipe-people\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
		expect(src).toMatch(/\.pipe-more-wrap\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
		expect(src).toMatch(/\.pipe-person-item\s*\{[^}]*min-width:\s*0/);
	});

	test('PieceBehind constrains stacked phone table rows so opened task forms fit a phone screen', () => {
		const src = read('src/lib/next/signatures/PieceBehind.svelte');
		expect(src).toMatch(/@media\s*\(max-width:\s*720px\)\s*\{[\s\S]*?\.behind-table,\s*\.behind-table tbody\s*\{[^}]*display:\s*block[^}]*width:\s*100%/);
		expect(src).toMatch(/\.behind-table tbody th,\s*\.behind-table td\s*\{[^}]*min-width:\s*0[^}]*max-width:\s*100%/);
	});

	test('CalendarView shift chips constrain their grid track and wrap spot squares so 12-spot shifts do not clip', () => {
		const src = read('src/lib/next/schedule/CalendarView.svelte');
		expect(src).toMatch(/\.sc-shift-btn\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
		expect(src).toMatch(/\.sc-sh-top\s*\{[^}]*flex-wrap:\s*wrap/);
	});
});
