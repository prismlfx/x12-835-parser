/**
 * Tests for parse835, using the synthetic sample in examples/.
 *
 * The sample contains no real data. Every name, member ID, claim number and
 * amount in it is invented.
 *
 *   npm test
 *   node --experimental-strip-types tests/parse835.test.ts
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { parse835 } from '../src/parse835.ts';
import { getCARCLabel } from '../src/carc.ts';

const here = dirname(fileURLToPath(import.meta.url));
const sample = readFileSync(join(here, '..', 'examples', 'sample-835.txt'), 'utf8');

test('rejects a file that is not X12', () => {
  assert.throws(
    () => parse835('this is clearly not an EDI file, it is just prose'.repeat(5)),
    /does not begin with ISA/,
  );
});

test('rejects a file too short to hold an ISA envelope', () => {
  assert.throws(() => parse835('ISA*00*'), /too short/);
});

test('reads delimiters from the ISA envelope rather than assuming', () => {
  // Element delimiter lives at byte 3, segment terminator at byte 105.
  assert.equal(sample[3], '*');
  assert.equal(sample[105], '~');
  const result = parse835(sample);
  assert.ok(result.claims.length > 0, 'parsed no claims');
});

test('parses every claim in the sample', () => {
  const result = parse835(sample);
  assert.equal(result.claimCount, 5);
  assert.equal(result.claims.length, 5);
});

test('totals reconcile', () => {
  const result = parse835(sample);
  // 300 + 250 + 400 + 180 + 220
  assert.equal(result.totalBilled, 1350);
  // 300 + 180
  assert.equal(result.totalPaid, 480);
});

test('identifies denied claims', () => {
  const result = parse835(sample);
  assert.equal(result.deniedClaimCount, 3, 'expected three denied claims');
});

test('captures payer and check date', () => {
  const result = parse835(sample);
  assert.equal(result.payerName, 'SYNTHETIC HEALTH PLAN');
  assert.equal(result.checkDate, '20260805');
});

test('rolls up adjustments by CARC code', () => {
  const result = parse835(sample);
  const codes = result.byCARC.map(c => c.code).sort();
  // CO-29 timely filing, CO-45 over fee schedule, CO-96 not covered, CO-197 no auth.
  // PR-2 coinsurance is patient responsibility, not a denial, so it is excluded.
  assert.deepEqual(codes, ['197', '29', '45', '96'].sort());
  assert.ok(!codes.includes('2'), 'patient-responsibility adjustment leaked into denial rollup');
});

test('CARC rollup carries human-readable labels', () => {
  const result = parse835(sample);
  const timely = result.byCARC.find(c => c.code === '29');
  assert.ok(timely, 'CO-29 missing from rollup');
  assert.match(timely.label, /timely filing/i);
  assert.equal(timely.totalDenied, 400);
});

test('service lines are attached to their claims', () => {
  const result = parse835(sample);
  const claim = result.claims.find(c => c.claimId === 'CLAIM0002');
  assert.ok(claim, 'CLAIM0002 missing');
  assert.equal(claim.serviceLines.length, 1);
  assert.equal(claim.serviceLines[0]?.billed, 250);
  assert.equal(claim.serviceLines[0]?.paid, 180);
});

test('unknown CARC codes degrade gracefully', () => {
  const label = getCARCLabel('ZZZ999');
  assert.match(label, /ZZZ999/);
  assert.match(label, /contact payer/i);
});
