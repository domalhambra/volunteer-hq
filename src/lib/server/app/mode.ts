import type * as schema from '../db/schema';

export type Mode = (typeof schema.org.$inferSelect)['mode'];

/** The schedule can be changed in the app, and the volunteer pages are on: moved and synced. */
export const canChange = (mode: Mode) => mode !== 'mirror';

/**
 * The organizer's own change routes, and the public sign-up pages, are open: moved only.
 * A synced group edits people, places and petition runs in the workbook, so these refuse it.
 */
export const appEdits = (mode: Mode) => mode === 'moved';

/** The workbook is still read on schedule: mirror and synced. Only a moved group stops. */
export const keepsReading = (mode: Mode) => mode !== 'moved';

/** A synced group's changes are written to its workbook. */
export const writesWorkbook = (mode: Mode) => mode === 'synced';
