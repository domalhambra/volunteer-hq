/** Clock time options from 6 am to 10 pm in 30-minute increments (`HH:MM`). */
export type ClockOption = { value: string; label: string };

function formatClock(hour: number, minute: number): string {
	const period = hour >= 12 ? 'pm' : 'am';
	const h12 = hour % 12 === 0 ? 12 : hour % 12;
	return minute === 0 ? `${h12} ${period}` : `${h12}:${String(minute).padStart(2, '0')} ${period}`;
}

export function clockOptions(fromHour: number, toHour: number): ClockOption[] {
	const out: ClockOption[] = [];
	for (let h = fromHour; h <= toHour; h++) {
		out.push({
			value: `${String(h).padStart(2, '0')}:00`,
			label: formatClock(h, 0)
		});
		if (h < toHour) {
			out.push({
				value: `${String(h).padStart(2, '0')}:30`,
				label: formatClock(h, 30)
			});
		}
	}
	return out;
}

export const START_OPTIONS = clockOptions(6, 21);
export const END_OPTIONS = clockOptions(7, 22);

/** Hours 8 am through 8 pm for the one-day hour grid axis (13 columns, 8 am to 9 pm). */
export const GRID_HOURS = Array.from({ length: 13 }, (_, i) => {
	const h = 8 + i;
	return { hour: h, label: formatClock(h, 0) };
});
