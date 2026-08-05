export interface Adjustment {
  group: string;
  carc: string;
  amount: number;
}

export interface ServiceLine {
  procedureCode: string;
  billed: number;
  paid: number;
  adjustments: Adjustment[];
}

export interface Claim {
  claimId: string;
  statusCode: string;
  billed: number;
  paid: number;
  patientResponsibility: number;
  adjustments: Adjustment[];
  serviceLines: ServiceLine[];
}

export interface CARCSummary {
  code: string;
  count: number;
  claimCount: number;
  totalDenied: number;
  label: string;
}

export interface ParseResult {
  totalBilled: number;
  totalPaid: number;
  totalDenied: number;
  checkDate: string;
  payerName: string;
  claimCount: number;
  deniedClaimCount: number;
  claims: Claim[];
  byCARC: CARCSummary[];
  parseErrors: string[];
}

import { getCARCLabel } from './carc.ts';

export function parse835(raw: string): ParseResult {
  if (!raw || raw.length < 106) {
    throw new Error('File is too short to be a valid 835. Check that you uploaded the correct file.');
  }

  if (!raw.startsWith('ISA')) {
    throw new Error('File does not begin with ISA segment. This does not appear to be an X12 EDI file.');
  }

  const elementDelimiter = raw[3];
  const segmentTerminator = raw[105];

  const segments = raw
    .split(segmentTerminator)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  const result: ParseResult = {
    totalBilled: 0,
    totalPaid: 0,
    totalDenied: 0,
    checkDate: '',
    payerName: '',
    claimCount: 0,
    deniedClaimCount: 0,
    claims: [],
    byCARC: [],
    parseErrors: [],
  };

  // CARC accumulator: only CO and OA group codes
  const carcMap: Record<string, { count: number; claimIds: Set<string>; totalDenied: number }> = {};

  let currentClaim: Claim | null = null;
  let currentSVC: ServiceLine | null = null;

  const finalizeCurrentClaim = () => {
    if (!currentClaim) return;
    if (currentSVC) {
      currentClaim.serviceLines.push(currentSVC);
      currentSVC = null;
    }
    result.claims.push(currentClaim);
    currentClaim = null;
  };

  for (const segment of segments) {
    const elements = segment.split(elementDelimiter).map(e => e.trim());
    const id = elements[0];

    switch (id) {
      case 'BPR': {
        // BPR02 = transaction amount (total remittance)
        const amt = parseFloat(elements[2]);
        if (!isNaN(amt)) result.totalPaid = amt;
        break;
      }

      case 'DTM': {
        // DTM*405 = production date (check/EFT date)
        if (elements[1] === '405' && elements[2]) {
          result.checkDate = elements[2];
        }
        break;
      }

      case 'N1': {
        // N1*PR = payer name
        if (elements[1] === 'PR' && elements[2]) {
          result.payerName = elements[2];
        }
        break;
      }

      case 'CLP': {
        finalizeCurrentClaim();

        // CLP01=ClaimID CLP02=StatusCode CLP03=Billed CLP04=Paid CLP05=PatientResp
        const billed = parseFloat(elements[3]) || 0;
        const paid = parseFloat(elements[4]) || 0;
        const pr = parseFloat(elements[5]) || 0;

        currentClaim = {
          claimId: elements[1] || `unknown-${result.claimCount}`,
          statusCode: elements[2] || '',
          billed,
          paid,
          patientResponsibility: pr,
          adjustments: [],
          serviceLines: [],
        };

        result.totalBilled += billed;
        result.claimCount++;

        // Status code 4 = denied; also treat paid=0 on billed amount as denial
        if (elements[2] === '4' || (paid === 0 && billed > 0)) {
          result.deniedClaimCount++;
        }
        break;
      }

      case 'SVC': {
        if (!currentClaim) break;
        if (currentSVC) {
          currentClaim.serviceLines.push(currentSVC);
        }
        // SVC01 = procedure composite (e.g. HC:H0004), SVC02=billed, SVC03=paid
        const procComposite = elements[1] || '';
        const procCode = procComposite.includes(':') ? procComposite.split(':')[1] : procComposite;
        currentSVC = {
          procedureCode: procCode,
          billed: parseFloat(elements[2]) || 0,
          paid: parseFloat(elements[3]) || 0,
          adjustments: [],
        };
        break;
      }

      case 'CAS': {
        // CAS01=GroupCode, then triples: CAS02=CARC, CAS03=Amount, CAS04=Qty (optional)
        // Up to 6 triples per CAS segment
        const group = elements[1];
        if (!group) break;

        for (let i = 2; i < elements.length; i += 3) {
          const carc = elements[i];
          const rawAmt = elements[i + 1];
          if (!carc || !rawAmt) break;

          const amount = parseFloat(rawAmt);
          if (isNaN(amount)) break;

          const adj: Adjustment = { group, carc, amount: Math.abs(amount) };

          if (currentSVC) {
            currentSVC.adjustments.push(adj);
          } else if (currentClaim) {
            currentClaim.adjustments.push(adj);
          }

          // Aggregate into denial dashboard (CO and OA only, PR is patient responsibility)
          if (group === 'CO' || group === 'OA') {
            if (!carcMap[carc]) {
              carcMap[carc] = { count: 0, claimIds: new Set(), totalDenied: 0 };
            }
            carcMap[carc].count++;
            carcMap[carc].totalDenied += Math.abs(amount);
            if (currentClaim) {
              carcMap[carc].claimIds.add(currentClaim.claimId);
            }
            result.totalDenied += Math.abs(amount);
          }
        }
        break;
      }
    }
  }

  finalizeCurrentClaim();

  // Build sorted byCARC array (descending by denied amount)
  result.byCARC = Object.entries(carcMap)
    .map(([code, data]) => ({
      code,
      count: data.count,
      claimCount: data.claimIds.size,
      totalDenied: data.totalDenied,
      label: getCARCLabel(code),
    }))
    .sort((a, b) => b.totalDenied - a.totalDenied);

  return result;
}
