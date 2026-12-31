import type { Task } from '../types';

const stem = (w: string) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
const words = (s: string) =>
	s
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.map(stem);

/** True when a task's title adds words beyond the job's own title and the volunteer's name. */
export function taskTitleAddsInfo(jobTitle: string, task: Task): boolean {
	if (!task.who) return true;
	const escaped = task.who.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const rest = task.title.replace(new RegExp(`${escaped}(?:['’]s|['’])?`, 'gi'), ' ');
	const jobWords = new Set(words(jobTitle));
	return words(rest).some((w) => !jobWords.has(w));
}
