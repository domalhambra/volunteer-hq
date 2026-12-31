/**
 * The trial's clock. Its made-up people live on Thursday, January 14, 2027, at
 * 7:30 in the morning, the same moment as the mockup, so the two can be
 * compared person by person. Real records will use the real time.
 */
export const TRIAL_NOW = new Date('2027-01-14T07:30:00-05:00');
export const now = () => (process.env.VHQ_DEV === 'newlook' ? TRIAL_NOW : new Date());
