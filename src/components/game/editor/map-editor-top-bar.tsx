'use client';

import type { ChangeEvent, Ref } from 'react';
import {
  Download,
  HelpCircle,
  Navigation,
  Play,
  Redo2,
  Save,
  Undo2,
  Upload,
  EyeOff,
  Volume2,
  VolumeX,
  MoreVertical,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { shortcutTitle } from './editor-shortcuts';
import { useSyncExternalStore } from 'react';
import { isAudioMuted, setAudioMuted, subscribeAudioMuted } from '@/lib/audio-fx';

/** Mutes every editor / play-test sound (one shared switch). */
function MuteButton({ compact }: { compact?: boolean }) {
  const muted = useSyncExternalStore(subscribeAudioMuted, isAudioMuted, () => false);
  const Icon = muted ? VolumeX : Volume2;
  return (
    <Button
      size={compact ? 'icon' : 'sm'}
      variant="secondary"
      className={`shrink-0 ${compact ? 'h-9 w-9 ' : ''}${muted ? 'border border-rose-400/50 text-rose-200' : ''}`}
      onClick={() => setAudioMuted(!muted)}
      title={muted ? 'Sound is muted — click to unmute' : 'Mute all sounds'}
      aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
      aria-pressed={muted}
    >
      <Icon className="w-4 h-4" />
    </Button>
  );
}
import type { KilrunModeInfo } from '@/lib/game-modes';
import type { MapListItem } from './map-storage';

export function MapEditorTopBar({
  variant,
  modeInfo,
  mapName,
  onMapName,
  mapId,
  maps,
  gameMode,
  onSwitchMap,
  onPlayTest,
  onLiveTest,
  isLiveHere,
  cloudSyncFailed,
  cloudActive,
  liveMismatch,
  onPublish,
  dirty,
  bakingAllMesh,
  onFixCollision,
  isMobile,
  freeFly,
  onToggleFreeFly,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onToggleHelp,
  onHideUi,
  onSave,
  onExport,
  onImportClick,
  fileRef,
  onImportFile,
  onClose,
}: {
  variant?: 'engine' | 'overlay' | string;
  modeInfo: Pick<KilrunModeInfo, 'badgeClass' | 'editorBlurb' | 'shortTitle'>;
  mapName: string;
  onMapName: (name: string) => void;
  mapId: string;
  maps: MapListItem[];
  gameMode: string;
  onSwitchMap: (id: string) => void;
  onPlayTest: () => void;
  onLiveTest: () => void;
  isLiveHere: boolean;
  /** Last cloud upload failed: this device has a newer copy than the cloud. */
  cloudSyncFailed?: boolean;
  cloudActive: boolean;
  liveMismatch: string;
  onPublish: () => void;
  dirty: boolean;
  bakingAllMesh: boolean;
  onFixCollision: () => void;
  isMobile: boolean;
  freeFly: boolean;
  onToggleFreeFly: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onToggleHelp: () => void;
  onHideUi: () => void;
  onSave: () => void;
  onExport: () => void;
  onImportClick: () => void;
  fileRef: Ref<HTMLInputElement>;
  onImportFile: (e: ChangeEvent<HTMLInputElement>) => void;
  onClose: () => void;
}) {
  if (isMobile) {
    const modeMaps = maps.filter((m) => (m.gameMode ?? 'deathrun') === gameMode);
    return (
      <div
        className={`h-12 border-b flex items-center gap-1.5 px-2 shrink-0 ${
          variant === 'engine'
            ? 'border-red-500/20 bg-[#0c1018] relative z-10'
            : 'border-white/10 bg-[#121a24] relative z-[60]'
        }`}
      >
        <span
          className={`text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded shrink-0 ${modeInfo.badgeClass}`}
        >
          {modeInfo.shortTitle}
        </span>
        <input
          className="min-w-0 flex-1 bg-black/40 border border-white/10 rounded px-2 py-1.5 text-sm"
          value={mapName}
          onChange={(e) => onMapName(e.target.value)}
          aria-label="Map name"
        />
        <Button
          size="icon"
          className="h-9 w-9 shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white"
          title="Play Test"
          aria-label="Play Test"
          onClick={onPlayTest}
        >
          <Play className="w-4 h-4 fill-white" />
        </Button>
        <Button
          size="icon"
          variant="secondary"
          className={`h-9 w-9 shrink-0 ${dirty ? 'border border-amber-400/60 text-amber-100 bg-amber-500/15' : ''}`}
          title={dirty ? 'Unsaved changes — tap to save' : 'Saved'}
          aria-label="Save"
          onClick={onSave}
        >
          <Save className="w-4 h-4" />
        </Button>
        <Button
          size="icon"
          variant="secondary"
          className="h-9 w-9 shrink-0"
          disabled={!canUndo}
          onClick={onUndo}
          aria-label="Undo"
        >
          <Undo2 className="w-4 h-4" />
        </Button>
        <Button
          size="icon"
          variant="secondary"
          className="h-9 w-9 shrink-0 border border-cyan-400/40 text-cyan-100"
          onClick={onHideUi}
          title="Hide all menus for placing"
          aria-label="Hide UI"
        >
          <EyeOff className="w-4 h-4" />
        </Button>
        <MuteButton compact />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon"
              variant="secondary"
              className="h-9 w-9 shrink-0"
              aria-label="More actions"
            >
              <MoreVertical className="w-4 h-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="z-[10000] w-60 max-h-[75dvh] overflow-y-auto"
          >
            {modeMaps.length > 1 && (
              <>
                <DropdownMenuLabel>Switch map</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={mapId} onValueChange={onSwitchMap}>
                  {modeMaps.map((m) => (
                    <DropdownMenuRadioItem key={m.id} value={m.id}>
                      {m.corrupt ? `${m.name} (corrupted)` : m.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem onSelect={onLiveTest}>
              <Play className="w-4 h-4 mr-2 text-amber-400" /> Live Test
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canRedo} onSelect={onRedo}>
              <Redo2 className="w-4 h-4 mr-2" /> Redo
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onToggleHelp}>
              <HelpCircle className="w-4 h-4 mr-2" /> Quick tips
            </DropdownMenuItem>
            <DropdownMenuItem disabled={bakingAllMesh} onSelect={onFixCollision}>
              {bakingAllMesh ? 'Fitting collision…' : 'Fix Solid Collision'}
            </DropdownMenuItem>
            {variant !== 'engine' && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onPublish} title={cloudActive ? liveMismatch : undefined}>
                  {isLiveHere ? 'MAIN map ✓' : 'Set as MAIN map'}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onExport}>
                  <Download className="w-4 h-4 mr-2" /> Export
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onImportClick}>
                  <Upload className="w-4 h-4 mr-2" /> Import
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={onImportFile}
        />
        <Button
          size="icon"
          variant="destructive"
          className="h-9 w-9 shrink-0"
          onClick={onClose}
          aria-label="Exit editor"
        >
          <X className="w-4 h-4" />
        </Button>
      </div>
    );
  }

  return (
    <div
      className={`min-h-12 border-b flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-1.5 shrink-0 ${
        variant === 'engine'
          ? 'border-red-500/20 bg-[#0c1018] relative z-10'
          : 'border-white/10 bg-[#121a24] relative z-[60]'
      }`}
    >
      <span
        className={`text-xs font-bold tracking-widest uppercase shrink-0 ${
          variant === 'engine' ? 'text-red-300/90' : 'text-cyan-300/90'
        }`}
      >
        {variant === 'engine' ? 'Map' : 'Map Editor'}
      </span>
      <span
        className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded shrink-0 ${modeInfo.badgeClass}`}
        title={modeInfo.editorBlurb}
      >
        {modeInfo.shortTitle}
      </span>
      <input
        className="ml-2 bg-black/40 border border-white/10 rounded px-2 py-1 text-sm w-40 xl:w-44 shrink-0"
        value={mapName}
        onChange={(e) => onMapName(e.target.value)}
      />
      <select
        className="w-40 truncate bg-black/40 border border-white/10 rounded px-2 py-1 text-sm shrink-0"
        value={mapId}
        onChange={(e) => onSwitchMap(e.target.value)}
      >
        {maps
          .filter((m) => (m.gameMode ?? 'deathrun') === gameMode)
          .map((m) => (
            <option key={m.id} value={m.id}>
              {m.corrupt ? `${m.name} (corrupted)` : m.name}
            </option>
          ))}
      </select>

      <Button
        size="sm"
        className="ml-2 bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 font-semibold shadow-sm"
        title="Play Test (F5) — the full match with its rules and bots, on your machine. No server needed."
        onClick={onPlayTest}
      >
        <Play className="w-4 h-4 mr-1 fill-white" /> Play Test{' '}
        <span className="ml-1 text-[10px] opacity-75 font-mono">F5</span>
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="ml-1.5 border-amber-500/60 text-amber-300 hover:bg-amber-500/10 shrink-0 font-medium"
        title="Live Test (Shift+F5) — the same map on the real game server. Stats are not recorded."
        onClick={onLiveTest}
      >
        <Play className="w-4 h-4 mr-1 text-amber-400" /> Live Test
      </Button>
      {variant !== 'engine' ? (
        <Button
          size="sm"
          variant="secondary"
          className={`shrink-0 ml-1.5 ${isLiveHere ? 'border border-emerald-400/50 text-emerald-200' : ''}`}
          onClick={onPublish}
          title={
            isLiveHere
              ? 'This is the cloud Active/MAIN map live matches load'
              : cloudActive
                ? liveMismatch
                : 'Publish this map as the live match map for this mode'
          }
        >
          {isLiveHere ? 'MAIN map ✓' : 'Set as MAIN map'}
        </Button>
      ) : (
        <span
          className={`ml-2 shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded ${
            isLiveHere
              ? 'border border-red-400/50 text-red-200 bg-red-500/15'
              : 'text-slate-400 bg-white/5'
          }`}
        >
          {isLiveHere ? 'MAIN' : dirty ? 'Unsaved' : 'Draft'}
        </span>
      )}
      {cloudSyncFailed && (
        <span
          className="ml-1.5 shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 border border-amber-400/60 text-amber-200 bg-amber-500/15"
          title="The last cloud upload failed. Other devices and live matches still have an older copy. Save again when you are online."
        >
          Not on cloud
        </span>
      )}

      <Button
        size="sm"
        variant="secondary"
        className="shrink-0"
        disabled={bakingAllMesh}
        onClick={onFixCollision}
        title="Re-fit collision to the real mesh shape for every Solid prop, including ones with an existing bake — use this to pick up a fixed voxelizer/collision algorithm on props baked before the fix."
      >
        {bakingAllMesh ? 'Fitting collision…' : 'Fix collision'}
      </Button>

      {!isMobile && (
        <Button
          size="sm"
          variant={freeFly ? 'default' : 'secondary'}
          className={`shrink-0 ${freeFly ? 'bg-amber-600 hover:bg-amber-500' : ''}`}
          onClick={onToggleFreeFly}
          title="Toggle free fly — WASD move, mouse look, Space up, C down. Click again to exit."
        >
          <Navigation className="w-4 h-4 mr-1" /> {freeFly ? 'Free Fly ON' : 'Free Fly'}
        </Button>
      )}

      <Button
        size="sm"
        variant="secondary"
        className="shrink-0"
        disabled={!canUndo}
        onClick={onUndo}
        title="Undo (Ctrl+Z)"
      >
        <Undo2 className="w-4 h-4" />
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="shrink-0"
        disabled={!canRedo}
        onClick={onRedo}
        title="Redo (Ctrl+Shift+Z / Ctrl+Y)"
      >
        <Redo2 className="w-4 h-4" />
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="shrink-0"
        onClick={onToggleHelp}
        title="Quick tips overlay"
      >
        <HelpCircle className="w-4 h-4" />
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="shrink-0 border border-cyan-400/40 text-cyan-100"
        onClick={onHideUi}
        title={shortcutTitle('toggle-ui', 'Hide all menus for placing — Ctrl+H / Esc / Show UI to restore')}
      >
        <EyeOff className="w-4 h-4 mr-1" /> Hide UI
      </Button>
      <MuteButton />

      <div className="flex-1 min-w-2" />
      {isLiveHere && (
        <span
          className="shrink-0 flex items-center gap-1.5 rounded-full border border-red-400/60 bg-red-500/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-red-200"
          title="This document is the cloud Active/MAIN map live matches load — Save publishes to new matches."
        >
          <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-pulse" />
          Live map
        </span>
      )}
      {variant !== 'engine' ? (
        <>
          <Button
            size="sm"
            variant="secondary"
            className={`shrink-0 ${dirty ? 'border border-amber-400/60 text-amber-100 bg-amber-500/15' : ''}`}
            onClick={onSave}
            title={dirty ? 'Unsaved changes — click to save' : 'Saved'}
          >
            <Save className="w-4 h-4 mr-1" /> {dirty ? 'Save •' : 'Save'}
          </Button>
          <Button size="sm" variant="secondary" className="shrink-0" onClick={onExport}>
            <Download className="w-4 h-4 mr-1" /> Export
          </Button>
          <Button size="sm" variant="secondary" className="shrink-0" onClick={onImportClick}>
            <Upload className="w-4 h-4 mr-1" /> Import
          </Button>
        </>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={onImportFile}
      />
      <Button
        size="sm"
        variant="destructive"
        className="shrink-0"
        onClick={onClose}
        title={variant === 'engine' ? 'Back to projects (Esc)' : 'Exit (Esc)'}
      >
        <X className="w-4 h-4" />
      </Button>
    </div>
  );
}
