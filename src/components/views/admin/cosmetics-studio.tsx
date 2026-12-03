'use client';

import { captureSkinShot } from '@/components/game/editor/skin-stage';
import { skinViewForAttachments } from '@/lib/skin-view';
import { useRef, useState } from 'react';
import { Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AvatarWithFrame } from '@/components/avatar-with-frame';
import { BannerFill } from '@/components/banner-fill';
import { NicknameEffectText } from '@/components/nickname-effect';
import { adminUpsertStoreItem } from '@/lib/social-actions';
import {
  BANNER_ANIMATION_STYLES,
  BANNER_PATTERNS,
  BANNER_PRESET_SWATCHES,
  BANNER_TEXTURE_BLENDS,
  isValidHexColor,
  skuFromName,
  type BannerAnimationStyle,
  type BannerConfig,
  type BannerPattern,
  type BannerTextureBlend,
} from '@/lib/banner';
import {
  DEFAULT_FRAME_CONFIG,
  DEFAULT_NICKNAME_CONFIG,
  FRAME_STYLES,
  NICKNAME_EFFECTS,
  type FrameConfig,
  type FrameStyle,
  type NicknameConfig,
  type NicknameEffect,
} from '@/lib/cosmetics';
import {
  SKIN_ATTACH_SLOTS,
  SKIN_PRIMITIVES,
  defaultAttachment,
  materialForFeel,
  type SkinAttachSlot,
  type SkinPrimitive,
} from '@/lib/player-skins';
import { PackSkinListingPanel } from '@/components/views/admin/pack-skin-listing-panel';
import { useToast } from '@/hooks/use-toast';

function ShopMetaFields({
  itemName,
  setItemName,
  itemSku,
  setItemSku,
  vpPrice,
  setVpPrice,
  namePlaceholder,
  skuPrefix,
}: {
  itemName: string;
  setItemName: (v: string) => void;
  itemSku: string;
  setItemSku: (v: string) => void;
  vpPrice: number;
  setVpPrice: (v: number) => void;
  namePlaceholder: string;
  /** Auto SKU prefix: banner / frame / nick / skin */
  skuPrefix: string;
}) {
  const skuManualRef = useRef(false);

  const onNameChange = (value: string) => {
    setItemName(value);
    if (!skuManualRef.current) {
      setItemSku(skuFromName(value, skuPrefix));
    }
  };

  const onSkuChange = (value: string) => {
    skuManualRef.current = true;
    setItemSku(value);
  };

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label>Item name</Label>
        <Input
          value={itemName}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={namePlaceholder}
          className="bg-slate-900/50 border-slate-700"
        />
      </div>
      <div className="space-y-1">
        <Label>
          SKU{' '}
          <span className="font-normal text-slate-500">(auto from name)</span>
        </Label>
        <Input
          value={itemSku}
          onChange={(e) => onSkuChange(e.target.value)}
          placeholder={skuFromName(namePlaceholder, skuPrefix)}
          className="bg-slate-900/50 border-slate-700 font-mono text-xs"
        />
        <p className="text-[10px] text-slate-500">
          Fills as you type the name. Edit manually only if you need a custom id.
        </p>
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label>VP price</Label>
        <Input
          type="number"
          value={vpPrice}
          onChange={(e) => setVpPrice(Number(e.target.value) || 0)}
          className="bg-slate-900/50 border-slate-700"
        />
      </div>
    </div>
  );
}

function BannerPanel({ onCreated }: { onCreated?: () => void }) {
  const [colors, setColors] = useState(['#ef4444', '#7c3aed']);
  const [angle, setAngle] = useState(135);
  const [animated, setAnimated] = useState(true);
  const [animationStyle, setAnimationStyle] =
    useState<BannerAnimationStyle>('shimmer');
  const [blur, setBlur] = useState(0);
  const [opacity, setOpacity] = useState(1);
  const [pattern, setPattern] = useState<BannerPattern>('none');
  const [patternOpacity, setPatternOpacity] = useState(0.35);
  const [patternScale, setPatternScale] = useState(1);
  const [textureUrl, setTextureUrl] = useState<string | undefined>();
  const [textureOpacity, setTextureOpacity] = useState(0.45);
  const [textureBlend, setTextureBlend] = useState<BannerTextureBlend>('overlay');
  const [itemName, setItemName] = useState('');
  const [itemSku, setItemSku] = useState('');
  const [vpPrice, setVpPrice] = useState(1000);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const textureInputRef = useRef<HTMLInputElement>(null);

  const config: BannerConfig = {
    colors,
    angle,
    animated: animated && animationStyle !== 'none',
    animationStyle,
    blur,
    opacity,
    pattern,
    patternOpacity,
    patternScale,
    textureUrl,
    textureOpacity,
    textureBlend,
  };

  const canSave =
    itemName.trim() &&
    itemSku.trim() &&
    colors.length >= 2 &&
    colors.every(isValidHexColor);

  const onTextureFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Pick an image file', variant: 'destructive' });
      return;
    }
    if (file.size > 2_500_000) {
      toast({
        title: 'Image too large',
        description: 'Keep texture under ~2.5 MB.',
        variant: 'destructive',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setTextureUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await adminUpsertStoreItem({
        itemName: itemName.trim(),
        itemCategory: 'Profile Banner',
        itemSku: itemSku.trim(),
        vpPrice,
        cosmeticSlot: 'banner',
        bannerConfig: config,
      });
      toast({ title: `Banner “${itemName}” added to the shop` });
      setItemName('');
      setItemSku('');
      onCreated?.();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Failed to save',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label>Colors</Label>
          <div className="flex flex-wrap gap-2">
            {colors.map((color, i) => (
              <div key={i} className="flex items-center gap-1">
                <input
                  type="color"
                  value={isValidHexColor(color) ? color : '#000000'}
                  onChange={(e) =>
                    setColors((c) => c.map((x, j) => (j === i ? e.target.value : x)))
                  }
                  className="h-9 w-9 rounded border border-slate-700 cursor-pointer"
                />
                {colors.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setColors((c) => c.filter((_, j) => j !== i))}
                    className="text-slate-500 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            {colors.length < 4 && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setColors((c) => [...c, '#ffffff'])}
              >
                <Plus className="h-4 w-4" />
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {BANNER_PRESET_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() =>
                  setColors((c) => c.map((x, i) => (i === c.length - 1 ? swatch : x)))
                }
                className="h-5 w-5 rounded-full border border-slate-600"
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <Label>Gradient angle</Label>
            <span className="text-slate-400 tabular-nums">{angle}°</span>
          </div>
          <Slider min={0} max={360} step={5} value={[angle]} onValueChange={([v]) => setAngle(v)} />
        </div>
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <Label>Opacity</Label>
            <span className="text-slate-400">{opacity.toFixed(2)}</span>
          </div>
          <Slider
            min={0.4}
            max={1}
            step={0.05}
            value={[opacity]}
            onValueChange={([v]) => setOpacity(v)}
          />
        </div>
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <Label>Soft blur</Label>
            <span className="text-slate-400">{blur.toFixed(2)}</span>
          </div>
          <Slider
            min={0}
            max={1}
            step={0.05}
            value={[blur]}
            onValueChange={([v]) => setBlur(v)}
          />
        </div>

        <div className="space-y-2 rounded-lg border border-slate-700/50 p-3">
          <Label>Pattern overlay</Label>
          <Select
            value={pattern}
            onValueChange={(v) => setPattern(v as BannerPattern)}
          >
            <SelectTrigger className="bg-slate-900/50 border-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BANNER_PATTERNS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {pattern !== 'none' && (
            <>
              <div className="space-y-2 pt-2">
                <div className="flex justify-between text-sm">
                  <Label>Pattern strength</Label>
                  <span className="text-slate-400">{patternOpacity.toFixed(2)}</span>
                </div>
                <Slider
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={[patternOpacity]}
                  onValueChange={([v]) => setPatternOpacity(v)}
                />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <Label>Pattern scale</Label>
                  <span className="text-slate-400">{patternScale.toFixed(2)}×</span>
                </div>
                <Slider
                  min={0.5}
                  max={3}
                  step={0.1}
                  value={[patternScale]}
                  onValueChange={([v]) => setPatternScale(v)}
                />
              </div>
            </>
          )}
        </div>

        <div className="space-y-2 rounded-lg border border-slate-700/50 p-3">
          <Label>Texture pattern (upload)</Label>
          <p className="text-[11px] text-slate-500">
            Optional image layered on top of the gradient (noise, fabric, logo wash…).
          </p>
          <input
            ref={textureInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onTextureFile(e.target.files?.[0] ?? null)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => textureInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5 mr-1.5" />
              {textureUrl ? 'Replace texture' : 'Upload texture'}
            </Button>
            {textureUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-red-300"
                onClick={() => setTextureUrl(undefined)}
              >
                Remove
              </Button>
            )}
          </div>
          {textureUrl && (
            <>
              <div className="space-y-2 pt-1">
                <div className="flex justify-between text-sm">
                  <Label>Texture strength</Label>
                  <span className="text-slate-400">{textureOpacity.toFixed(2)}</span>
                </div>
                <Slider
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={[textureOpacity]}
                  onValueChange={([v]) => setTextureOpacity(v)}
                />
              </div>
              <div className="space-y-2">
                <Label>Blend mode</Label>
                <Select
                  value={textureBlend}
                  onValueChange={(v) => setTextureBlend(v as BannerTextureBlend)}
                >
                  <SelectTrigger className="bg-slate-900/50 border-slate-700">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BANNER_TEXTURE_BLENDS.map((b) => (
                      <SelectItem key={b.value} value={b.value}>
                        {b.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between rounded-lg border border-slate-700/50 p-3">
          <div>
            <p className="font-medium">Animated</p>
            <p className="text-xs text-slate-400">Motion on the banner</p>
          </div>
          <Switch checked={animated} onCheckedChange={setAnimated} />
        </div>
        {animated && (
          <div className="space-y-2">
            <Label>Animation</Label>
            <Select
              value={animationStyle}
              onValueChange={(v) => setAnimationStyle(v as BannerAnimationStyle)}
            >
              <SelectTrigger className="bg-slate-900/50 border-slate-700">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BANNER_ANIMATION_STYLES.filter((s) => s.value !== 'none').map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label>Full-scale profile preview</Label>
          <div className="rounded-xl border border-slate-700 overflow-hidden bg-slate-950">
            <div className="relative w-full h-36 sm:h-44">
              <BannerFill
                banner={config}
                showProfileOverlay
                className="absolute inset-0"
              />
            </div>
            <div className="relative z-10 px-4 -mt-10 mb-3 flex items-end gap-3">
              <div className="h-16 w-16 rounded-full bg-slate-800 border-2 border-slate-900 shrink-0" />
              <div className="pb-1 min-w-0">
                <p className="text-sm font-black truncate">
                  {itemName.trim() || 'Preview Player'}
                </p>
                <p className="text-[10px] text-slate-400">Same size & overlay as profile</p>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Matches the profile header strip (height, dark wash, pattern &amp; texture layers).
          </p>
        </div>
        <ShopMetaFields
          itemName={itemName}
          setItemName={setItemName}
          itemSku={itemSku}
          setItemSku={setItemSku}
          vpPrice={vpPrice}
          setVpPrice={setVpPrice}
          namePlaceholder="Crimson Wave"
          skuPrefix="banner"
        />
        <Button className="w-full" disabled={saving || !canSave} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save banner to shop'}
        </Button>
      </div>
    </div>
  );
}

function FramePanel({
  onCreated,
  markLogoUrl,
  viewerAvatarUrl,
  viewerUsername,
}: {
  onCreated?: () => void;
  markLogoUrl?: string;
  viewerAvatarUrl?: string;
  viewerUsername?: string;
}) {
  const [frame, setFrame] = useState<FrameConfig>({ ...DEFAULT_FRAME_CONFIG });
  const [itemName, setItemName] = useState('');
  const [itemSku, setItemSku] = useState('');
  const [vpPrice, setVpPrice] = useState(800);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const save = async () => {
    if (!itemName.trim() || !itemSku.trim()) return;
    setSaving(true);
    try {
      await adminUpsertStoreItem({
        itemName: itemName.trim(),
        itemCategory: 'Avatar Frame',
        itemSku: itemSku.trim(),
        vpPrice,
        cosmeticSlot: 'frame',
        cosmeticConfig: frame as unknown as Record<string, unknown>,
      });
      toast({ title: `Frame “${itemName}” added to the shop` });
      setItemName('');
      setItemSku('');
      onCreated?.();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Failed to save',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label>Frame style</Label>
          <Select
            value={frame.style}
            onValueChange={(style) =>
              setFrame((f) => ({ ...f, style: style as FrameStyle }))
            }
          >
            <SelectTrigger className="bg-slate-900/50 border-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FRAME_STYLES.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-3">
          <div className="space-y-1">
            <Label>Primary</Label>
            <input
              type="color"
              value={frame.color}
              onChange={(e) => setFrame((f) => ({ ...f, color: e.target.value }))}
              className="h-10 w-14 rounded border border-slate-700 cursor-pointer"
            />
          </div>
          <div className="space-y-1">
            <Label>Secondary</Label>
            <input
              type="color"
              value={frame.secondaryColor}
              onChange={(e) =>
                setFrame((f) => ({ ...f, secondaryColor: e.target.value }))
              }
              className="h-10 w-14 rounded border border-slate-700 cursor-pointer"
            />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <Label>Thickness</Label>
            <span className="text-slate-400">{frame.thickness}px</span>
          </div>
          <Slider
            min={1}
            max={8}
            step={1}
            value={[frame.thickness]}
            onValueChange={([thickness]) => setFrame((f) => ({ ...f, thickness }))}
          />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-700/50 p-3">
          <p className="font-medium">Glow</p>
          <Switch
            checked={frame.glow}
            onCheckedChange={(glow) => setFrame((f) => ({ ...f, glow }))}
          />
        </div>
        <div className="flex items-center justify-between rounded-lg border border-slate-700/50 p-3">
          <p className="font-medium">Animated</p>
          <Switch
            checked={frame.animated}
            onCheckedChange={(animated) => setFrame((f) => ({ ...f, animated }))}
          />
        </div>
      </div>
      <div className="space-y-4">
        <div className="flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-950/50 p-8">
          <AvatarWithFrame
            src={
              viewerAvatarUrl?.trim() ||
              markLogoUrl?.trim() ||
              '/api/site-favicon'
            }
            alt={viewerUsername?.trim() || 'Preview'}
            fallback={(viewerUsername?.trim() || 'K').charAt(0).toUpperCase()}
            frameConfig={frame}
            sizeClass="h-28 w-28"
          />
        </div>
        <p className="text-[11px] text-slate-500 text-center">
          Preview uses {viewerUsername?.trim() || 'your'} profile picture
        </p>
        <ShopMetaFields
          itemName={itemName}
          setItemName={setItemName}
          itemSku={itemSku}
          setItemSku={setItemSku}
          vpPrice={vpPrice}
          setVpPrice={setVpPrice}
          namePlaceholder="Crimson Ring"
          skuPrefix="frame"
        />
        <Button
          className="w-full"
          disabled={saving || !itemName.trim() || !itemSku.trim()}
          onClick={() => void save()}
        >
          {saving ? 'Saving…' : 'Save frame to shop'}
        </Button>
      </div>
    </div>
  );
}

function NicknamePanel({
  onCreated,
  viewerUsername,
}: {
  onCreated?: () => void;
  viewerUsername?: string;
}) {
  const previewName = viewerUsername?.trim() || 'You';
  const [nick, setNick] = useState<NicknameConfig>({ ...DEFAULT_NICKNAME_CONFIG });
  const [itemName, setItemName] = useState('');
  const [itemSku, setItemSku] = useState('');
  const [vpPrice, setVpPrice] = useState(600);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const save = async () => {
    if (!itemName.trim() || !itemSku.trim()) return;
    setSaving(true);
    try {
      await adminUpsertStoreItem({
        itemName: itemName.trim(),
        itemCategory: 'Nickname Effect',
        itemSku: itemSku.trim(),
        vpPrice,
        cosmeticSlot: 'nickname',
        cosmeticConfig: nick as unknown as Record<string, unknown>,
      });
      toast({ title: `Nickname effect “${itemName}” added` });
      setItemName('');
      setItemSku('');
      onCreated?.();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Failed to save',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label>Effect</Label>
          <Select
            value={nick.effect}
            onValueChange={(effect) =>
              setNick((n) => ({ ...n, effect: effect as NicknameEffect }))
            }
          >
            <SelectTrigger className="bg-slate-900/50 border-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {NICKNAME_EFFECTS.filter((e) => e.value !== 'none').map((e) => (
                <SelectItem key={e.value} value={e.value}>
                  {e.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Accent / glow color</Label>
          <input
            type="color"
            value={nick.color}
            onChange={(e) =>
              setNick((n) => ({
                ...n,
                color: e.target.value,
                outlineColor: n.outlineColor === n.color ? e.target.value : n.outlineColor,
              }))
            }
            className="h-10 w-14 rounded border border-slate-700 cursor-pointer"
          />
        </div>
        <div className="space-y-2">
          <div className="flex justify-between text-sm">
            <Label>Glow intensity</Label>
            <span className="text-slate-400">{nick.intensity.toFixed(2)}</span>
          </div>
          <Slider
            min={0.2}
            max={1}
            step={0.05}
            value={[nick.intensity]}
            onValueChange={([intensity]) => setNick((n) => ({ ...n, intensity }))}
          />
        </div>

        <div className="space-y-2 rounded-lg border border-slate-700/50 p-3">
          <p className="text-sm font-medium">Fill &amp; transparency</p>
          <div className="space-y-2 pt-1">
            <div className="flex justify-between text-sm">
              <Label>Fill opacity</Label>
              <span className="text-slate-400 tabular-nums">
                {nick.opacity === 0 ? 'outline only' : nick.opacity.toFixed(2)}
              </span>
            </div>
            <Slider
              min={0}
              max={1}
              step={0.05}
              value={[nick.opacity]}
              onValueChange={([opacity]) => setNick((n) => ({ ...n, opacity }))}
            />
            <p className="text-[11px] text-slate-500">
              0 = transparent fill (outline + glow only) · 1 = solid fill
            </p>
          </div>
        </div>

        <div className="space-y-2 rounded-lg border border-slate-700/50 p-3">
          <p className="text-sm font-medium">Outline / text stroke</p>
          <div className="space-y-2 pt-1">
            <div className="flex justify-between text-sm">
              <Label>Outline width</Label>
              <span className="text-slate-400 tabular-nums">
                {nick.outlineWidth === 0 ? 'off' : `${nick.outlineWidth}px`}
              </span>
            </div>
            <Slider
              min={0}
              max={4}
              step={0.5}
              value={[nick.outlineWidth]}
              onValueChange={([outlineWidth]) => setNick((n) => ({ ...n, outlineWidth }))}
            />
          </div>
          {nick.outlineWidth > 0 && (
            <div className="space-y-1 pt-1">
              <Label>Outline color</Label>
              <input
                type="color"
                value={nick.outlineColor}
                onChange={(e) => setNick((n) => ({ ...n, outlineColor: e.target.value }))}
                className="h-10 w-14 rounded border border-slate-700 cursor-pointer"
              />
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border border-slate-700/50 overflow-hidden min-h-[120px]">
          <div className="flex items-center justify-center bg-slate-950/70 p-8">
            <NicknameEffectText
              name={previewName}
              effect={nick}
              className="text-3xl font-black"
            />
          </div>
          <div className="flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-700 p-4">
            <NicknameEffectText
              name={previewName}
              effect={nick}
              className="text-xl font-black"
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Previewed with your real nickname on dark and lighter backgrounds.
        </p>
        <ShopMetaFields
          itemName={itemName}
          setItemName={setItemName}
          itemSku={itemSku}
          setItemSku={setItemSku}
          vpPrice={vpPrice}
          setVpPrice={setVpPrice}
          namePlaceholder="Neon Pulse"
          skuPrefix="nick"
        />
        <Button
          className="w-full"
          disabled={saving || !itemName.trim() || !itemSku.trim()}
          onClick={() => void save()}
        >
          {saving ? 'Saving…' : 'Save nickname effect to shop'}
        </Button>
      </div>
    </div>
  );
}

function SkinPanel({ onCreated }: { onCreated?: () => void }) {
  const [slot, setSlot] = useState<SkinAttachSlot>('hat');
  const [primitive, setPrimitive] = useState<SkinPrimitive>('sphere');
  const [color, setColor] = useState('#c4a574');
  const [itemName, setItemName] = useState('');
  const [itemSku, setItemSku] = useState('');
  const [vpPrice, setVpPrice] = useState(250);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const meta = SKIN_ATTACH_SLOTS.find((s) => s.id === slot)!;

  const save = async () => {
    if (!itemName.trim() || !itemSku.trim()) return;
    setSaving(true);
    try {
      const attachment = {
        ...defaultAttachment(slot),
        primitive,
        material: materialForFeel(meta.defaultFeel, { color }),
        color,
      };
      const preset = {
        kind: 'player_skin' as const,
        version: 3,
        id: `skin_${itemSku.trim()}`,
        name: itemName.trim(),
        baseModelKey: 'default-mannequin',
        primarySlot: slot,
        attachments: [attachment],
      };
      let imageUrl: string | undefined;
      try {
        const view = skinViewForAttachments([attachment]);
        imageUrl = (view ? await captureSkinShot(view.attachments, view.mode) : null) ?? undefined;
      } catch {
        imageUrl = undefined;
      }
      await adminUpsertStoreItem({
        itemName: itemName.trim(),
        itemCategory: 'Skins',
        itemSku: itemSku.trim(),
        vpPrice,
        imageUrl,
        cosmeticSlot: meta.cosmeticSlot,
        cosmeticConfig: preset,
      });
      toast({ title: `Skin “${itemName}” added to the shop` });
      setItemName('');
      setItemSku('');
      onCreated?.();
    } catch (e: unknown) {
      toast({
        title: e instanceof Error ? e.message : 'Failed to save',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="space-y-1">
          <Label>Slot</Label>
          <Select value={slot} onValueChange={(v) => setSlot(v as SkinAttachSlot)}>
            <SelectTrigger className="bg-slate-900/50 border-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SKIN_ATTACH_SLOTS.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Primitive shape</Label>
          <Select
            value={primitive}
            onValueChange={(v) => setPrimitive(v as SkinPrimitive)}
          >
            <SelectTrigger className="bg-slate-900/50 border-slate-700">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SKIN_PRIMITIVES.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Color</Label>
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-10 w-14 rounded border border-slate-700 cursor-pointer"
          />
        </div>
        <p className="text-xs text-slate-400 leading-snug">
          Quick shop skins without the Model Editor. For sculpted / bonded / uploaded meshes,
          use Map Editor → Model Editor → Publish to shop.
        </p>
      </div>
      <div className="space-y-4">
        <div
          className="flex items-center justify-center rounded-lg border border-slate-700/50 bg-slate-950/50 p-8 min-h-[120px]"
          style={{ background: `radial-gradient(circle, ${color}55, transparent)` }}
        >
          <span className="text-sm font-bold uppercase tracking-wide text-slate-300">
            {meta.label} · {primitive}
          </span>
        </div>
        <ShopMetaFields
          itemName={itemName}
          setItemName={setItemName}
          itemSku={itemSku}
          setItemSku={setItemSku}
          vpPrice={vpPrice}
          setVpPrice={setVpPrice}
          namePlaceholder="Bronze Helm"
          skuPrefix="skin"
        />
        <Button
          className="w-full"
          disabled={saving || !itemName.trim() || !itemSku.trim()}
          onClick={() => void save()}
        >
          {saving ? 'Saving…' : 'Save skin to shop'}
        </Button>
      </div>
    </div>
  );
}

/** Admin cosmetics studio: banners, avatar frames, nickname effects, skins. */
export function CosmeticsStudio({
  onCreated,
  markLogoUrl,
  viewerUsername,
  viewerAvatarUrl,
}: {
  onCreated?: () => void;
  /** Admin mark logo for frame preview (falls back to site favicon API). */
  markLogoUrl?: string;
  /** Real admin identity — nickname / frame previews use this. */
  viewerUsername?: string;
  viewerAvatarUrl?: string;
}) {
  return (
    <Card className="bg-slate-800/40 border-slate-700/30">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" /> Cosmetics Studio
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="banner">
          <TabsList className="mb-4 bg-slate-900/60">
            <TabsTrigger value="banner">Banners</TabsTrigger>
            <TabsTrigger value="frame">Avatar frames</TabsTrigger>
            <TabsTrigger value="nickname">Nickname effects</TabsTrigger>
            <TabsTrigger value="skins">Skins</TabsTrigger>
          </TabsList>
          <TabsContent value="banner">
            <BannerPanel onCreated={onCreated} />
          </TabsContent>
          <TabsContent value="frame">
            <FramePanel
              onCreated={onCreated}
              markLogoUrl={markLogoUrl}
              viewerAvatarUrl={viewerAvatarUrl}
              viewerUsername={viewerUsername}
            />
          </TabsContent>
          <TabsContent value="nickname">
            <NicknamePanel onCreated={onCreated} viewerUsername={viewerUsername} />
          </TabsContent>
          <TabsContent value="skins">
            <Tabs defaultValue="pack">
              <TabsList className="mb-4 bg-slate-900/60">
                <TabsTrigger value="pack">Character skins</TabsTrigger>
                <TabsTrigger value="primitive">Primitive (legacy)</TabsTrigger>
              </TabsList>
              <TabsContent value="pack">
                <p className="text-xs text-slate-400 mb-3">
                  List <span className="text-slate-200">activated</span> skins from the Assets tab:
                  set a VP price or mark them as event / mission / achievement / badge rewards,
                  add a countdown, and promote them on the main dashboard.
                </p>
                <PackSkinListingPanel onCreated={onCreated} />
              </TabsContent>
              <TabsContent value="primitive">
                <SkinPanel onCreated={onCreated} />
              </TabsContent>
            </Tabs>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

/** @deprecated use CosmeticsStudio */
export { CosmeticsStudio as BannerGenerator };
