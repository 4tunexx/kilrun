'use client';

import React, { useEffect, useState } from 'react';
import { packWeaponFor, weaponPackModelUrl } from '@shared/weapon-pack';
import { captureModelThumbnail } from '../editor/thumbnail-capture';

/** The model to picture for a weapon id or model URL. */
export function weaponIconModel(ref: string | null | undefined, kind?: string | null): string {
  if (ref && /[/:]/.test(ref)) return ref;
  return weaponPackModelUrl(packWeaponFor(ref ?? '', kind));
}

const cache = new Map<string, Promise<string>>();
/** Renders share the browser's few WebGL contexts, so they go one at a time. */
let queue: Promise<unknown> = Promise.resolve();

const STORE_PREFIX = 'kilrun.wicon.v1:';

function readStored(key: string): string | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage.getItem(STORE_PREFIX + key);
  } catch {
    return null;
  }
}

function writeStored(key: string, src: string) {
  try {
    window.sessionStorage.setItem(STORE_PREFIX + key, src);
  } catch {
    // Storage full or blocked: icons just render again next time.
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lets the game draw its frames between icon renders: resolves when the browser is idle, then a short gap. */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const go = () => setTimeout(resolve, 120);
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(go, { timeout: 1500 });
    else go();
  });
}

async function capture(modelUrl: string, textureUrl: string | undefined, key: string): Promise<string> {
  let lastErr: unknown;
  // The game's own WebGL context can be busy or lost for a moment (buy phase
  // opens right as the round starts), so a failed capture is retried.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      // Side on, in a wide frame: every pack gun has its barrel along X.
      const src = await captureModelThumbnail(modelUrl, {
        size: 384,
        aspect: 2.4,
        view: [0, 0.08, 1],
        textureUrl,
      });
      if (src) {
        writeStored(key, src);
        return src;
      }
      lastErr = new Error('empty thumbnail');
    } catch (err) {
      lastErr = err;
    }
    await wait(400 * (attempt + 1));
  }
  throw lastErr;
}

function renderIcon(modelUrl: string, textureUrl?: string): Promise<string> {
  const key = `${modelUrl}|${textureUrl ?? ''}`;
  let found = cache.get(key);
  if (!found) {
    const stored = readStored(key);
    if (stored) {
      found = Promise.resolve(stored);
    } else {
      found = queue.then(async () => {
        await breathe();
        return capture(modelUrl, textureUrl, key);
      });
      queue = found.catch(() => undefined);
      found.catch(() => cache.delete(key));
    }
    cache.set(key, found);
  }
  return found;
}

/** A see-through PNG of the weapon's own model. */
export const WeaponIcon: React.FC<{ modelUrl: string; textureUrl?: string; className?: string }> = ({
  modelUrl,
  textureUrl,
  className,
}) => {
  const [icon, setIcon] = useState<{ url: string; src: string } | null>(null);
  useEffect(() => {
    let live = true;
    renderIcon(modelUrl, textureUrl).then(
      (src) => live && setIcon({ url: modelUrl, src }),
      () => undefined
    );
    return () => {
      live = false;
    };
  }, [modelUrl, textureUrl]);
  // eslint-disable-next-line @next/next/no-img-element
  return icon?.url === modelUrl ? <img src={icon.src} alt="" className={className} /> : <div className={className} />;
};
