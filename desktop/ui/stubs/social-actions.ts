import { upsertEngineShopItem } from '@/lib/engine/platform-client';

export async function adminUpsertStoreItem(input: Record<string, unknown>) {
  const result = await upsertEngineShopItem(input);
  return result.item;
}

/** The desktop engine has no web session to read equipped items from. */
export async function getMyEquippedSkinAttachments() {
  return [];
}
