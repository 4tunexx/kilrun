'use client';

import type { ReactNode } from 'react';
import {
  Clapperboard,
  Eye,
  Keyboard,
  LayoutDashboard,
  Paintbrush,
  PersonStanding,
  Shirt,
  ShoppingCart,
  Sparkles,
  Sword,
  Swords,
  Volume2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CombatEditor } from '../combat-editor';
import { ControlsPanel } from '../controls-panel';
import { HudEditor } from '../hud-editor';
import { MapShopPanel } from '../map-shop-panel';
import { ModelSkinEditor } from '../model-skin-editor';
import { ModelStudio } from '../model-studio/model-studio';
import { PlayerModelStudio } from '../player-model-studio';
import { PowerEditor } from '../power-editor';
import { SoundStudio } from '../sound-studio/sound-studio';
import { TpsViewStudio } from '../tps-view-studio';
import { WeaponEditor } from '../weapon-editor';
import { WeaponSkinMaker } from '../weapon-skin-maker';
import { sanitizeTpsView } from '../../tps/tps-view-settings';
import { adminUpsertStoreItem } from '@/lib/social-actions';
import { adminSyncDatabaseSchema } from '@/lib/admin-db-sync';
import type { MapEditorBrains, MapEditorPlugin } from '../engine/types';

function wrap(node: ReactNode) {
  return <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{node}</div>;
}

function renderTps(brains: MapEditorBrains) {
  const {
    isMobile,
    mapId,
    closeStudioPanels,
    startPlay,
    doc,
    saveTpsToMap,
    playerAvatar,
    openPlayerStudio,
    patchEntityById,
  } = brains;
  return wrap(
    <TpsViewStudio
      embedded
      isMobile={isMobile}
      mapId={mapId}
      onClose={closeStudioPanels}
      onPlayTest={(settings) => {
        closeStudioPanels();
        void startPlay(settings);
      }}
      mapDoc={doc}
      mapOverride={doc.tpsView ? sanitizeTpsView(doc.tpsView) : null}
      onSaveToMap={saveTpsToMap}
      playerEntity={playerAvatar}
      onChangePlayer={(patch) => {
        if (!playerAvatar) {
          openPlayerStudio();
          return;
        }
        patchEntityById(playerAvatar.id, patch);
      }}
      onOpenFullPlayerStudio={() => {
        openPlayerStudio();
      }}
    />
  );
}

function renderPlayer(brains: MapEditorBrains) {
  const { playerAvatar, isMobile, closeStudioPanels, patchEntityById, doc, saveCustomMoves, openPlayerStudio } =
    brains;
  return wrap(
    playerAvatar ? (
      <PlayerModelStudio
        embedded
        entity={playerAvatar}
        isMobile={isMobile}
        onClose={closeStudioPanels}
        onChange={(patch) => patchEntityById(playerAvatar.id, patch)}
        customMoves={doc.customMoves ?? []}
        onCustomMovesChange={saveCustomMoves}
      />
    ) : (
      <div className="p-4 space-y-3 text-sm text-white/70">
        <p>No player avatar on this map yet.</p>
        <Button size="sm" onClick={() => openPlayerStudio()}>
          Create Player Model
        </Button>
      </div>
    )
  );
}

function renderSkins(brains: MapEditorBrains) {
  const { playerAvatar, isMobile, closeStudioPanels, applySkinsToPlayer, toast, openModelEditor } = brains;
  return wrap(
    playerAvatar ? (
      <ModelSkinEditor
        embedded
        entity={playerAvatar}
        isMobile={isMobile}
        onClose={closeStudioPanels}
        onApplyToPlayer={applySkinsToPlayer}
        onPublishToShop={async (payload) => {
          try {
            await adminSyncDatabaseSchema().catch(() => null);
            await adminUpsertStoreItem({
              itemName: payload.itemName,
              itemCategory: payload.itemCategory,
              itemSku: payload.itemSku,
              vpPrice: payload.vpPrice,
              imageUrl: payload.imageUrl,
              cosmeticSlot: payload.cosmeticSlot,
              cosmeticConfig: payload.cosmeticConfig,
            });
            toast({
              title: 'Skin published to shop',
              description: `${payload.itemName} is now in ${payload.itemCategory === 'Weapon Skins' ? 'Weapon Skins' : 'Character Skins'}.`,
            });
          } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : 'Publish failed';
            toast({ title: msg, variant: 'destructive' });
          }
        }}
      />
    ) : (
      <div className="p-4 space-y-3 text-sm text-white/70">
        <p>Skin Editor needs a player avatar first.</p>
        <Button size="sm" onClick={() => openModelEditor()}>
          Create avatar & open
        </Button>
      </div>
    )
  );
}

function renderModelStudio(brains: MapEditorBrains) {
  const { playerAvatar, closeStudioPanels, patchEntityById, doc, mutateLiveDoc, openPlayerStudio } = brains;
  return wrap(
    playerAvatar ? (
      <ModelStudio
        key={brains.mapId}
        entity={playerAvatar}
        doc={doc}
        onPatchEntity={(patch) => patchEntityById(playerAvatar.id, patch)}
        onChangeDoc={mutateLiveDoc}
        onClose={closeStudioPanels}
      />
    ) : (
      <div className="p-4 space-y-3 text-sm text-white/70">
        <p>Model Studio needs a player avatar first.</p>
        <Button size="sm" onClick={() => openPlayerStudio()}>
          Create Player Model
        </Button>
      </div>
    )
  );
}

/** Studios that must not leave a map entity selected behind the panel. */
const CLEAR_SELECTION = { clearSelection: true } as const;
/** Studios that edit the platform player, so the entity has to exist first. */
const NEEDS_PLAYER = { ensurePlayerEntity: true, clearSelection: true } as const;

export const studioPlugins: MapEditorPlugin[] = [
  {
    id: 'tps',
    slot: 'sidebar',
    minWidth: 420,
    label: '3rd View',
    icon: Eye,
    order: 70,
    studio: CLEAR_SELECTION,
    render: renderTps,
  },
  {
    id: 'player',
    slot: 'sidebar',
    minWidth: 400,
    label: 'Player Model',
    icon: PersonStanding,
    order: 80,
    studio: NEEDS_PLAYER,
    render: renderPlayer,
  },
  {
    id: 'modelStudio',
    slot: 'sidebar',
    label: 'Model Studio',
    icon: Clapperboard,
    order: 85,
    studio: NEEDS_PLAYER,
    render: renderModelStudio,
  },
  {
    id: 'skins',
    slot: 'sidebar',
    minWidth: 460,
    label: 'Skin Editor',
    icon: Shirt,
    order: 90,
    studio: NEEDS_PLAYER,
    render: renderSkins,
  },
  {
    id: 'weapon',
    slot: 'sidebar',
    minWidth: 440,
    label: 'Weapon Editor',
    icon: Sword,
    order: 100,
    studio: {},
    render: (brains) =>
      wrap(
        <WeaponEditor
          key={brains.mapId}
          embedded
          isMobile={brains.isMobile}
          mapDoc={brains.doc}
          onClose={brains.closeStudioPanels}
          onSaveToMap={brains.saveWeaponDef}
        />
      ),
  },
  {
    id: 'weaponSkins',
    slot: 'sidebar',
    minWidth: 440,
    label: 'Skin Maker',
    icon: Paintbrush,
    order: 105,
    studio: CLEAR_SELECTION,
    render: (brains) =>
      wrap(
        <WeaponSkinMaker
          key={brains.mapId}
          doc={brains.doc}
          isMobile={brains.isMobile}
          onClose={brains.closeStudioPanels}
          toast={brains.toast}
          onSaveSkins={(skins) =>
            brains.mutateLiveDoc((d) => ({
              ...d,
              shopSettings: { ...(d.shopSettings ?? {}), skins },
            }))
          }
          onPublishStore={async (payload) => {
            try {
              await adminSyncDatabaseSchema().catch(() => null);
              await adminUpsertStoreItem({
                itemName: payload.itemName,
                itemCategory: 'Weapon Skins',
                itemSku: payload.itemSku,
                vpPrice: payload.vpPrice,
                imageUrl: payload.imageUrl,
                cosmeticSlot: payload.cosmeticSlot,
                cosmeticConfig: payload.cosmeticConfig,
              });
              brains.toast({
                title: 'Weapon skin published to store',
                description: `${payload.itemName} is now in Weapon Skins.`,
              });
            } catch (e: unknown) {
              brains.toast({
                title: e instanceof Error ? e.message : 'Publish failed (staff only)',
                variant: 'destructive',
              });
            }
          }}
        />
      ),
  },
  {
    id: 'combat',
    slot: 'sidebar',
    minWidth: 420,
    label: 'Combat Editor',
    icon: Swords,
    order: 110,
    studio: {},
    render: (brains) =>
      wrap(
        <CombatEditor
          key={brains.mapId}
          embedded
          isMobile={brains.isMobile}
          mapDoc={brains.doc}
          onClose={brains.closeStudioPanels}
          onSaveToMap={brains.saveCombatSettings}
        />
      ),
  },
  {
    id: 'powers',
    slot: 'sidebar',
    minWidth: 1000,
    label: 'Power Editor',
    icon: Sparkles,
    order: 120,
    studio: {},
    render: (brains) => wrap(<PowerEditor embedded onClose={brains.closeStudioPanels} />),
  },
  {
    id: 'sound',
    slot: 'sidebar',
    minWidth: 960,
    label: 'Sound Studio',
    icon: Volume2,
    order: 130,
    studio: {},
    render: (brains) =>
      wrap(
        <SoundStudio
          embedded
          onClose={brains.closeStudioPanels}
          customMoves={brains.doc.customMoves}
          mapName={brains.doc.name}
        />
      ),
  },
  {
    id: 'hud',
    slot: 'sidebar',
    minWidth: 960,
    label: 'HUD Editor',
    icon: LayoutDashboard,
    order: 145,
    studio: {},
    render: (brains) =>
      wrap(
        <HudEditor
          key={brains.mapId}
          initial={brains.doc.hudSettings}
          onClose={brains.closeStudioPanels}
          toast={brains.toast}
          onSave={(hudSettings) => brains.mutateLiveDoc((d) => ({ ...d, hudSettings }))}
        />
      ),
  },
  {
    id: 'controls',
    slot: 'sidebar',
    minWidth: 460,
    label: 'Controls',
    icon: Keyboard,
    order: 150,
    studio: {},
    render: (brains) =>
      wrap(
        <ControlsPanel
          embedded
          onClose={brains.closeStudioPanels}
          customMoves={brains.doc.customMoves}
        />
      ),
  },
  {
    id: 'shop',
    slot: 'sidebar',
    minWidth: 460,
    label: 'Buy Menu',
    icon: ShoppingCart,
    order: 140,
    studio: {},
    render: (brains) =>
      wrap(
        <MapShopPanel
          key={brains.mapId}
          mapDoc={brains.doc}
          onClose={brains.closeStudioPanels}
          onSave={brains.saveShopSettings}
        />
      ),
  },
];
