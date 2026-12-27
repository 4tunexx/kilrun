/**
 * Server plugin scripts need Node's sandbox, so Test Play runs without them.
 * Plugin shop items still show.
 */
import { collectShopFromRuntime, overlayCatalogOnRuntime } from '../plugin-catalog.js';

export class RoomPluginRuntime {
  private shopItems: Array<Record<string, unknown> & { id: string }> = [];

  shopPool() {
    return this.shopItems;
  }

  load(payload: Record<string, unknown> | null | undefined) {
    this.shopItems = payload
      ? collectShopFromRuntime(overlayCatalogOnRuntime(payload.pluginRuntime))
      : [];
  }

  tickPlayer(..._args: unknown[]) {}
}
