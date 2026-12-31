import type { SaveName } from '../../../next/saves';
import type { SaveRun } from './index';

/** Saves on a person's own row, and Undo. */
export const peopleSaves: Partial<Record<SaveName, SaveRun>> = {};
