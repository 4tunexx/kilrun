/** Dresses a boss body in shop skins. The parts hang off the skeleton, so they grow with the boss. */
import type * as THREE from 'three';
import { publicSiteUrl } from '@/lib/engine/runtime';
import type { SkinAttachment } from '@/lib/player-skins';
import { applySkinAttachments, sanitizePackSkinMaterials } from '../editor/skin-attachments';

type Catalog = Map<string, SkinAttachment[]>;
let catalog: Promise<Catalog> | null = null;

async function fetchCatalog(): Promise<Catalog> {
  const res = await fetch(publicSiteUrl('/api/game/horde-config'), { cache: 'no-store' });
  const data = (await res.json()) as { skins?: { id: string; attachments: SkinAttachment[] }[] };
  return new Map((data.skins ?? []).map((s) => [s.id, s.attachments]));
}

export async function dressBoss(body: THREE.Object3D, ids: string[]) {
  let skins = await (catalog ??= fetchCatalog()).catch(() => null);
  // Picked since this page loaded: ask once more.
  if (!skins || ids.some((id) => !skins!.has(id))) skins = await (catalog = fetchCatalog()).catch(() => null);
  const attachments = ids.flatMap((id) => skins?.get(id) ?? []);
  if (!attachments.length) return;
  sanitizePackSkinMaterials(body);
  await applySkinAttachments(body, attachments, false);
}
