// A xitique is finished when every month is paid and your payout has arrived.
// One still waiting to sync has no cycles yet, so it stays active.
export function isXitiqueClosed({ cycles = [], contributions = [], receipts = [] }) {
  return cycles.length > 0
    && cycles.every(cycle => contributions.some(c => c.cycle_id === cycle.id && c.paid))
    && receipts.length > 0
    && receipts.every(r => r.received_date);
}
