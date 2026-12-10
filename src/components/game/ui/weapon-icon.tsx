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

function renderIcon(modelUrl: string, textureUrl?: string): Promise<string> {
  const key = `${modelUrl}|${textureUrl ?? ''}`;
  let found = cache.get(key);
  if (!found) {
    found = queue.then(() =>
      // Side on, in a wide frame: every pack gun has its barrel along X.
      captureModelThumbnail(modelUrl, { size: 384, aspect: 2.4, view: [0, 0.08, 1], textureUrl })
    );
    queue = found.catch(() => undefined);
    found.catch(() => cache.delete(key));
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
