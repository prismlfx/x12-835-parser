/**
 * Parse the synthetic sample and print a denial summary.
 *
 *   node --experimental-strip-types examples/demo.ts
 *
 * The sample contains no real data. Every name, member ID, claim number and
 * dollar amount in it is invented.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { parse835 } from '../src/parse835.ts';

const here = dirname(fileURLToPath(import.meta.url));
const raw = readFileSync(join(here, 'sample-835.txt'), 'utf8');

const usd = (n: number) => `$${n.toFixed(2).padStart(9)}`;

const r = parse835(raw);

console.log();
console.log(`Payer        ${r.payerName}`);
console.log(`Check date   ${r.checkDate}`);
console.log(`Claims       ${r.claimCount}  (${r.deniedClaimCount} denied)`);
console.log();
console.log(`Billed       ${usd(r.totalBilled)}`);
console.log(`Paid         ${usd(r.totalPaid)}`);
console.log(`Denied       ${usd(r.totalDenied)}`);
console.log();

console.log('Denials by reason code');
console.log('─'.repeat(72));
console.log(
  'CARC'.padEnd(7) + 'Claims'.padStart(7) + 'Denied'.padStart(12) + '  Reason',
);
console.log('─'.repeat(72));

for (const c of [...r.byCARC].sort((a, b) => b.totalDenied - a.totalDenied)) {
  console.log(
    c.code.padEnd(7) +
      String(c.claimCount).padStart(7) +
      usd(c.totalDenied).padStart(12) +
      '  ' +
      c.label,
  );
}
console.log('─'.repeat(72));
console.log();

if (r.parseErrors.length) {
  console.log(`Parse warnings: ${r.parseErrors.length}`);
  for (const e of r.parseErrors) console.log(`  ${e}`);
  console.log();
}

console.log('Nothing in this run touched a network. That is the design.');
console.log();
