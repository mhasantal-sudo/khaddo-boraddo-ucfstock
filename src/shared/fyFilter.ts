import type { AllocationDatabase } from '../types/allocation';
import { getFiscalYearRange, isDateInFyOrUndated } from './bnUtils';

/**
 * Returns a shallow-filtered copy of AllocationDatabase containing only records
 * belonging to the selected fiscal year (preserving undated/unparseable records
 * so no legacy entry silently disappears). When fy is empty or 'ALL', returns db unchanged.
 */
export function filterDatabaseByFiscalYear(
  db: AllocationDatabase,
  fy?: string | null
): AllocationDatabase {
  if (!fy || fy === 'ALL') return db;
  const fyBounds = getFiscalYearRange(fy, db.officer);
  if (!fyBounds) return db;

  const dcDateByMemo = new Map<string, string>();
  for (const d of db.dcAllocations) {
    const key = `${d.category}|${String(d.dcMemo || '').trim().toLowerCase()}`;
    if (d.dcMemoDate && !dcDateByMemo.has(key)) {
      dcDateByMemo.set(key, d.dcMemoDate);
    }
  }

  return {
    ...db,
    ministryAllocations: db.ministryAllocations.filter((m) =>
      isDateInFyOrUndated(m.memoDate, fy, db.officer)
    ),
    dcAllocations: db.dcAllocations.filter((d) =>
      isDateInFyOrUndated(d.dcMemoDate, fy, db.officer)
    ),
    dealerSuballocations: db.dealerSuballocations.filter((s) =>
      isDateInFyOrUndated(s.unoDate, fy, db.officer)
    ),
    unoSuballocations: db.unoSuballocations.filter((u) =>
      isDateInFyOrUndated(u.unoDate, fy, db.officer)
    ),
    projects: db.projects.filter((p) => {
      const key = `${p.category}|${String(p.dcMemo || '').trim().toLowerCase()}`;
      const dt = dcDateByMemo.get(key) || p.createdAt;
      return isDateInFyOrUndated(dt, fy, db.officer);
    }),
    doIssues: db.doIssues.filter((d) => isDateInFyOrUndated(d.issueDate, fy, db.officer)),
    challans: db.challans.filter((c) => isDateInFyOrUndated(c.challanDate, fy, db.officer)),
    lsdKhamars: (db.lsdKhamars || []).filter((k) =>
      isDateInFyOrUndated(k.receiptDate, fy, db.officer)
    ),
    lsdDeliveries: (db.lsdDeliveries || []).filter((del) =>
      isDateInFyOrUndated(del.deliveryDate, fy, db.officer)
    ),
    lsdEmptyBags: (db.lsdEmptyBags || []).filter((eb) =>
      isDateInFyOrUndated(eb.entryDate, fy, db.officer)
    ),
  };
}
