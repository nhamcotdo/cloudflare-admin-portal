import { getDb } from './db';
import { runAutoBlockCheck } from './autoBlockService';

let isWorkerRunning = false;
let workerIntervalTimer: NodeJS.Timeout | null = null;
const lastScannedMap = new Map<string, number>();

/**
 * Perform a scan cycle across all zones with auto_block_settings enabled
 */
export async function performAutoBlockScanCycle() {
  if (isWorkerRunning) return;
  isWorkerRunning = true;

  try {
    const db = await getDb();
    // Query all zones that have auto_block_settings enabled (enabled = 1)
    const activeZones = await db.all(
      'SELECT zone_id, scan_interval_minutes FROM auto_block_settings WHERE enabled = 1'
    );

    if (!Array.isArray(activeZones) || activeZones.length === 0) {
      isWorkerRunning = false;
      return;
    }

    const nowMs = Date.now();

    for (const zoneRow of activeZones) {
      const { zone_id, scan_interval_minutes } = zoneRow;
      const intervalMs = (scan_interval_minutes || 5) * 60 * 1000;
      const lastScan = lastScannedMap.get(zone_id) || 0;

      // Only run scan if scan_interval_minutes has elapsed since last scan for this zone
      if (nowMs - lastScan >= intervalMs) {
        lastScannedMap.set(zone_id, nowMs);
        try {
          await runAutoBlockCheck(zone_id);
        } catch (zoneErr) {
          console.warn(`[AutoBlockWorker] Scan failed for zone ${zone_id}:`, zoneErr);
        }
      }
    }
  } catch (err) {
    console.error('[AutoBlockWorker] Cycle error:', err);
  } finally {
    isWorkerRunning = false;
  }
}

/**
 * Initialize the Auto-Block Background Worker process
 */
export function startAutoBlockWorker() {
  if (workerIntervalTimer) return;

  console.log('[AutoBlockWorker] Background worker initialized. Running check cycle every 60s.');
  
  // Run first cycle after 10s delay
  setTimeout(() => {
    performAutoBlockScanCycle();
  }, 10000);

  // Check every 60 seconds
  workerIntervalTimer = setInterval(() => {
    performAutoBlockScanCycle();
  }, 60000);
}

// Start worker automatically in Node server environment
if (typeof window === 'undefined') {
  startAutoBlockWorker();
}
