import { getCloudMapDocument, listCloudMaps } from '@/lib/game-map-actions';
import type { KilrunMode } from '@/lib/game-modes';
import type { MapDocument } from './map-document';
import { hydrateCloudMapsIntoLocal, isCloudMapNewer } from './map-storage';

type CloudRow = Awaited<ReturnType<typeof listCloudMaps>>[number] & { document?: MapDocument };

/** Downloads at a time: quick, without asking the site for megabytes in one go. */
const PARALLEL = 4;

/**
 * Bring this browser's maps up to date with the cloud. Reads the short list first and
 * downloads only maps that are missing here or newer there.
 */
export async function syncCloudMaps(
  mode: KilrunMode,
  setActive: (mode: KilrunMode, mapId: string | null) => void,
  opts?: { force?: boolean }
) {
  const rows: CloudRow[] = await listCloudMaps(mode);
  const queue = rows.filter((row) => opts?.force || isCloudMapNewer(row));
  const missed: string[] = [];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let row = queue.shift(); row; row = queue.shift()) {
        const full = await getCloudMapDocument(row.id).catch(() => null);
        if (full) row.document = full.document;
        else missed.push(row.name);
      }
    })
  );
  const result = hydrateCloudMapsIntoLocal(rows, mode, setActive, opts);
  return { rows, missed, ...result };
}
