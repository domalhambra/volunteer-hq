import type { Db } from '../../db/client';
import type * as schema from '../../db/schema';
import type { SaveName, Saved } from '../../../next/saves';
import { campaignSaves } from './campaign';
import { emailSaves } from './emails';
import { peopleSaves } from './people';
import { placeSaves } from './places';
import { sheetSaves } from './sheets';
import { shiftSaves } from './shifts';

/** What every save is given. `now` is the group's clock (`../clock`). */
export type SaveContext = { db: Db; org: typeof schema.org.$inferSelect; by: string; now: Date };
export type SaveRun = (at: SaveContext, form: FormData) => Promise<Saved>;

/** A save with no function here yet is refused in words, never quietly dropped. */
export const RUNS: Partial<Record<SaveName, SaveRun>> = {
	...peopleSaves,
	...sheetSaves,
	...shiftSaves,
	...campaignSaves,
	...placeSaves,
	...emailSaves(placeSaves.undo ?? shiftSaves.undo ?? peopleSaves.undo)
};
