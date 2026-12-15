/**
 * Booking in the last hour before a shift (B2 and C1, Dennis and Dom,
 * 2026-12-12). There isn't time to get sheets to anyone online once a shift
 * starts within 60 minutes, so "I need sheets" gives way to a call or a text;
 * "I already have sheets" still books. Pure: the caller passes the clock.
 */
import { callOrText, CONTACT, type Contact } from './contact';
import { zonedInstant } from './dates';

/** The cutoff: a shift starting within this many minutes takes no online sheets request. */
export const LAST_HOUR_MINUTES = 60;

/** Whole minutes from now to the shift's start, rounded up; 0 or less once it has started. */
export function minutesUntil(date: string, start: string, zone: string, now: Date): number {
	return Math.ceil((zonedInstant(date, start, zone).getTime() - now.getTime()) / 60_000);
}

/** The minutes left when the shift starts within the hour and has not started yet; else null. */
export function inLastHour(date: string, start: string, zone: string, now: Date): number | null {
	const m = minutesUntil(date, start, zone, now);
	return m > 0 && m <= LAST_HOUR_MINUTES ? m : null;
}

/** "Starts in 40 minutes", "Starts in 1 minute". */
export const startsInWords = (minutes: number) => `Starts in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;

/** What the server says when a sheets request comes in for a shift inside the hour (a page left open past the cutoff). */
export const lateSheets = (contact: Contact = CONTACT) =>
	`This shift starts within the hour, so there isn't time to get sheets to you online. ${callOrText(contact)} to book it. If you already have sheets, you can book it here.`;

export const LATE_SHEETS = lateSheets(CONTACT);

/** The same for a shift already booked: the answer cannot change to "I need sheets" here. */
export const lateSheetsBooked = (contact: Contact = CONTACT) =>
	`This shift starts within the hour, so there isn't time to get sheets to you online. ${callOrText(contact)}.`;

export const LATE_SHEETS_BOOKED = lateSheetsBooked(CONTACT);
