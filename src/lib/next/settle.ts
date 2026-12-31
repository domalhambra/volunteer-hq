/**
 * How anything opens in the new look: re-exports the shared settle engine from
 * `src/lib/next/motion/settle.ts` so every `<details use:settle>` keeps its
 * exact import path and gains the mockup's spring motion.
 */
export { answers, closeSettle, settle, settlePanel, type SettleOptions } from './motion/settle';
