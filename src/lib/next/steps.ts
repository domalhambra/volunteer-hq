import { RESTING, STEPS, type StepId } from './types';

export const stepOf = (id: StepId) => STEPS.find((s) => s.id === id) ?? null;
/** "Step 3 of 8: Booked, But Needs Sheets", or "Temporarily Unavailable". */
export function stepWords(id: StepId): string {
	const s = stepOf(id);
	return s ? `Step ${s.n} of ${STEPS.length}: ${s.name}` : RESTING;
}
export const isStep = (v: string | null | undefined): v is StepId => v === 'resting' || STEPS.some((s) => s.id === v);
