/** Words for how near a sheet run is to a runner (M14). Pure. */
/** "NE · near you", or "· near you" when the run's words already end in the part ("14 Example St NE"). */
export function nearTag(words: string, part: string, near: 'same' | 'next' | 'far' | string): string {
	const how = near === 'same' ? 'near you' : near === 'next' ? 'next part over' : 'across town';
	return new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.?\\s*$`, 'i').test(words.trim()) ? `· ${how}` : `${part} · ${how}`;
}
