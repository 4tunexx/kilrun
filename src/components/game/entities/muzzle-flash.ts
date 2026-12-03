import * as THREE from 'three';

let texture: THREE.DataTexture | null = null;

/** A soft hot-white core fading to orange, with a few spikes. */
function flashTexture(): THREE.DataTexture {
  if (texture) return texture;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const spikes = 0.75 + 0.25 * Math.abs(Math.cos(Math.atan2(dy, dx) * 3));
      const glow = Math.max(0, 1 - (Math.hypot(dx, dy) * 2) / spikes);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = Math.round(140 + 115 * glow);
      data[i + 2] = Math.round(40 + 200 * glow * glow);
      data[i + 3] = Math.round(255 * Math.min(1, glow * 1.6));
    }
  }
  texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createMuzzleFlash(): THREE.Sprite {
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flashTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    })
  );
  sprite.scale.setScalar(0.28);
  sprite.visible = false;
  sprite.raycast = () => {};
  return sprite;
}
