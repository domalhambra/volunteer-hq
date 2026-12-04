import type * as schema from '../db/schema';

export type Mode = (typeof schema.org.$inferSelect)['mode'];

/** A synced group's changes are written to its workbook. Task 4 adds the other mode helpers here. */
export const writesWorkbook = (mode: Mode) => mode === 'synced';
