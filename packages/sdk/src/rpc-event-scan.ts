import type { rpc } from "@stellar/stellar-sdk";

const ledgerRange = 10_000;
const pageSize = 100;

export type EventScanServer = Pick<rpc.Server, "getHealth" | "getEvents">;

/**
 * Collect up to `limit` decoded events, newest first, within RPC retention and never before `floorLedger`.
 * Throws on a transport failure, on pagination that does not advance, and on whatever `decode` throws.
 */
export async function scanEventsNewestFirst<T>(
  server: EventScanServer,
  filters: rpc.Api.EventFilter[],
  floorLedger: number,
  limit: number,
  decode: (event: rpc.Api.EventResponse) => T | undefined,
): Promise<{ events: T[]; oldestLedgerSearched: number }> {
  const health = await server.getHealth();
  let oldestAvailable = Math.max(health.oldestLedger, floorLedger);
  let oldestLedgerSearched = Math.min(oldestAvailable, health.latestLedger);
  const events: T[] = [];
  scan: for (let end = health.latestLedger + 1; end > oldestAvailable && events.length < limit;) {
    let start = Math.max(oldestAvailable, end - ledgerRange);
    const window: T[] = [];
    let cursor: string | undefined;
    while (true) {
      let page: rpc.Api.GetEventsResponse;
      try {
        page = await server.getEvents(cursor
          ? { filters, limit: pageSize, cursor }
          : { filters, limit: pageSize, startLedger: start, endLedger: end });
      } catch (error) {
        // The retention floor can advance between getHealth and the oldest range request.
        if (cursor || start !== oldestAvailable) throw error;
        const current = await server.getHealth();
        if (current.oldestLedger <= start) throw error;
        start = oldestAvailable = current.oldestLedger;
        if (start >= end) break scan;
        page = await server.getEvents({ filters, limit: pageSize, startLedger: start, endLedger: end });
      }
      oldestAvailable = Math.max(oldestAvailable, page.oldestLedger);
      let pastWindow = false;
      for (const event of page.events) {
        if (event.ledger >= end) {
          pastWindow = true;
          break;
        }
        if (event.ledger < start) continue;
        const decoded = decode(event);
        if (decoded) window.push(decoded);
      }
      const excess = window.length - (limit - events.length);
      if (excess > 0) window.splice(0, excess);
      if (pastWindow || page.events.length < pageSize) break;
      if (!page.cursor || page.cursor === cursor) throw new Error("Testnet RPC event pagination did not advance.");
      cursor = page.cursor;
    }
    for (let i = window.length - 1; i >= 0; i--) events.push(window[i]);
    oldestLedgerSearched = start;
    end = start;
  }
  return { events, oldestLedgerSearched };
}
