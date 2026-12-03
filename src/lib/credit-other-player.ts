import { processWebsiteAction } from '@/lib/progression-actions';
import { runAsTrustedServer } from '@/lib/trusted-server';

type Metric = Parameters<typeof processWebsiteAction>[1];

/**
 * Mission and achievement progress for someone other than the signed-in caller
 * (the friend whose request was accepted, the player who got reputation). Only
 * for server code that has already checked the action itself: without the
 * trusted context progression refuses to change another player. Never throws,
 * so a progress problem cannot fail the action that already happened.
 */
export async function creditOtherPlayer(userId: string, metric: Metric): Promise<void> {
  try {
    await runAsTrustedServer(() => processWebsiteAction(userId, metric));
  } catch (err) {
    console.error(`[progression] ${metric} for ${userId} failed`, err);
  }
}
