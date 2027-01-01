import type * as schema from '../db/schema';
import type { Db } from '../db/client';
import type { AtStep, Job, Section, StepId, Today } from '../../next/types';
import { loadNextState, type PersonView, type TaskEntry } from './state';
import {
	firstDueSub,
	fullDayHeading,
	JOB_TITLES,
	openShiftSubByDay,
	OTHERS_TITLES,
	placeJobButton,
	placeJobTitle,
	SECTION_SPECS,
	showAllButton
} from './words';

type Group = typeof schema.org.$inferSelect;

function buildJobs(entries: readonly TaskEntry[], sectionId: Section['id']): Job[] {
	const byJob = new Map<string, TaskEntry[]>();
	for (const e of entries) {
		const list = byJob.get(e.jobKey) ?? [];
		list.push(e);
		byJob.set(e.jobKey, list);
	}

	const jobs: Job[] = [];
	for (const [jobKey, group] of byJob) {
		const isPlaceJob = jobKey.startsWith('open_at_');
		const tasks = group.map((g) => g.task);
		const stepSet = new Set(tasks.map((t) => t.step));
		const commonStep = stepSet.size === 1 ? (tasks[0].step ?? null) : null;

		if (isPlaceJob) {
			const placeName = group[0].placeName ?? 'Location';
			jobs.push({
				id: jobKey,
				title: placeJobTitle(placeName, tasks.length),
				sub: openShiftSubByDay(
					group.map((g) => ({ date: g.shiftDate ?? '', startTime: g.shiftStart ?? '' }))
				),
				step: null,
				button: placeJobButton(tasks.length),
				tasks
			});
			continue;
		}

		const titleFn = JOB_TITLES[jobKey];
		if (titleFn && tasks.length >= 2) {
			jobs.push({
				id: jobKey,
				title: titleFn(tasks.length),
				sub: sectionId === 'blank_sheets' ? firstDueSub(tasks[0].sub) : '',
				step: commonStep,
				button: showAllButton(tasks.length),
				tasks
			});
		} else {
			for (const t of tasks) {
				jobs.push({
					id: tasks.length === 1 && titleFn ? jobKey : t.id,
					title: t.title,
					sub: t.sub,
					step: t.step,
					button: t.action,
					tasks: [t]
				});
			}
		}
	}
	return jobs;
}

function otherSortKey(pv: PersonView, step: StepId): string {
	if (step === 'needs_sheets' || step === 'ready') {
		const b = pv.upcoming[0];
		if (b) return `${b.shift.date}T${b.shift.start_time}`;
	}
	if (step === 'waiting_report') {
		const b = pv.unfinishedPast[0];
		if (b) return `${b.shift.date}T${b.shift.start_time}`;
	}
	if ((step === 'talked' || step === 'done_ask_again') && pv.followUp) {
		return pv.followUp.due;
	}
	return '9999-99-99';
}

export async function todayPage(db: Db, org: Group, step: StepId | null): Promise<Today> {
	const state = await loadNextState(db, org);
	const relevant = step
		? state.tasks.filter((e) => e.task.step === step || Boolean(e.people?.some((p) => p.step === step)))
		: state.tasks;

	const sections: Section[] = [];
	for (const spec of SECTION_SPECS) {
		const secEntries = relevant.filter((e) => e.section === spec.id);
		if (secEntries.length === 0) continue;
		sections.push({
			id: spec.id,
			title: spec.title,
			count: secEntries.length,
			sheets: spec.sheets,
			flow: [...spec.flow],
			jobs: buildJobs(secEntries, spec.id)
		});
	}

	let others: Today['others'] = null;
	if (step) {
		const covered = new Set<string>();
		for (const e of relevant) {
			if (e.task.who?.key) covered.add(e.task.who.key);
			for (const p of e.people ?? []) covered.add(p.key);
		}
		const people: AtStep[] = state.people
			.filter((pv) => pv.step === step && !covered.has(pv.who.key))
			.sort((a, b) => otherSortKey(a, step).localeCompare(otherSortKey(b, step)) || a.who.name.localeCompare(b.who.name))
			.map((pv) => ({ who: pv.who, facts: pv.facts }));
		if (people.length > 0) {
			others = { title: OTHERS_TITLES[step], people };
		}
	}

	return {
		day: fullDayHeading(state.today),
		step,
		sections,
		others,
		totals: state.totals
	};
}
