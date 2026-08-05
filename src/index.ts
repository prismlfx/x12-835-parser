/**
 * x12-835-parser
 *
 * Parses X12 835 healthcare claim payment/advice files into structured JSON,
 * with CARC-level denial rollups.
 *
 * Zero dependencies. Runs in the browser, which is the point: an 835 is full of
 * PHI, and parsing it client-side means it never has to reach a server.
 */

export { parse835 } from './parse835.ts';
export type {
  Adjustment,
  CARCSummary,
  Claim,
  ParseResult,
  ServiceLine,
} from './parse835.ts';

export { CARC_LABELS, getCARCLabel } from './carc.ts';
