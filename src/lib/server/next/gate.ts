import { env } from 'node:process';
import type { EmailRisk } from '../../next/saves';

/**
 * Who can see the new look, and what its saves may do. Both switches are off
 * unless a site turns them on, so merging the code opens nothing.
 *   VHQ_NEXT=on         the pages open to the group's own members.
 *   VHQ_NEXT_EMAILS=on  saves that can make a workbook script email someone are let through.
 * The local preview has made-up people and never drains its writes, so both are open there.
 */
// VHQ_DEV is asked first: the scheduled functions reach this file too, and `import.meta.env` does not
// exist there (Vite fills it in for the site only), so reading it would stop every read of the workbook.
const local = () => env.VHQ_DEV === 'newlook' && import.meta.env.DEV;

export const nextOpen = () => local() || env.VHQ_NEXT === 'on';

export const mayEmail = () => local() || env.VHQ_NEXT_EMAILS === 'on';

/** Where the main address and sign-in take a member: organizers to the new pages once those are open. */
export const landing = (role: string) => (nextOpen() && role === 'organizer' ? '/next' : '/schedule');

/** Why a save is refused, or null when it can go ahead. */
export const refusal = (risk: EmailRisk): string | null =>
	risk === 'never' || mayEmail() ? null : 'Not saved. This change can email a volunteer, and emails are switched off on the new pages. Use the earlier version for now.';
