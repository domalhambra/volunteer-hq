import { defineParams } from '@sveltejs/kit/params';
import { isStep, type StepSlug } from './lib/schedule/steps.ts';

/** The app's route param matchers. `step`: `/messages/<step>` takes the four steps of Messages by step, and nothing else. */
export const params = defineParams({
	step: (param: string): StepSlug | undefined => (isStep(param) ? param : undefined)
});
