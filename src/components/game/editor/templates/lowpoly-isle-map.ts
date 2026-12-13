/**
 * "Lowpoly Isle" — a muted, low-key low-poly 1v1/2v2 competitive arena. Scenery props are the Blender-built
 * GLBs in public/game/lowpoly (scripts/blender/lowpoly_props.py); floors/walls are normal solid boxes
 * so collision stays exact. Editor coords: x lateral, y up, z forward.
 */
import { createEmptyMap, defaultAnimation, generateId, type EditorEntity, type MapDocument } from '../map-document';

export const LOWPOLY_ISLE_NAME = 'Lowpoly Isle';
const PROP_URL = (n: string) => `/game/lowpoly/${n}.glb`;

export function createLowpolyIsleMap(name = LOWPOLY_ISLE_NAME): MapDocument {
  const doc = createEmptyMap(name, 'competitive');
  const spawnLayer = doc.layers.find((l) => /spawn/i.test(l.name))?.id ?? doc.layers[0]!.id;
  const floorLayer = doc.layers.find((l) => /floor/i.test(l.name))?.id ?? spawnLayer;
  const propLayer = doc.layers.find((l) => /prop/i.test(l.name))?.id ?? floorLayer;
  // Keep the template's spawns and lights; replace its floor/cover with our island.
  doc.entities = doc.entities.filter((e) => e.kind.startsWith('spawn') || e.kind === 'light');

  const box = (label: string, pos: [number, number, number], size: [number, number, number], color: string, extra: Partial<EditorEntity> = {}) =>
    doc.entities.push({
      id: generateId(), name: label, kind: 'prop', layerId: floorLayer, primitive: 'box', collisionSize: [1, 1, 1],
      position: pos, rotation: [0, 0, 0], scale: size, color, solid: true, animation: defaultAnimation(), ...extra,
    });
  const decor = (model: string, pos: [number, number, number], s: number, rotY = 0) =>
    doc.entities.push({
      id: generateId(), name: model, kind: 'prop', layerId: propLayer, customModelUrl: PROP_URL(model),
      position: pos, rotation: [0, rotY, 0], scale: [s, s, s], solid: false, collideMaterial: 'walkthrough', animation: defaultAnimation(),
    });

  // Island: grass top over dirt, stepped rim.
  box('Dirt Base', [0, -3, 0], [44, 3, 44], '#4a3a2c');
  box('Grass', [0, -0.5, 0], [42, 0.5, 42], '#3d4a34');
  box('Sand Ring N', [0, -0.45, -21.5], [42, 0.45, 1], '#6b6350');
  box('Sand Ring S', [0, -0.45, 21.5], [42, 0.45, 1], '#6b6350');
  // Central raised plateau with ramps (stairs-like steps).
  box('Plateau', [0, 0, 0], [10, 1.2, 10], '#4b5560');
  [-1, 1].forEach((d) => {
    box(`Step A ${d}`, [d * 6.4, 0, 0], [2.8, 0.5, 6], '#5d6772');
    box(`Step B ${d}`, [0, 0, d * 6.4], [6, 0.5, 2.8], '#5d6772');
  });
  // Cover: chunky weathered blocks.
  const cover: Array<[number, number, number, number, number, string]> = [
    [-9, -8, 4, 2.2, 1.2, '#7a4a3a'], [9, 8, 4, 2.2, 1.2, '#7a4a3a'], [9, -8, 1.2, 2.2, 4, '#7a6a3a'], [-9, 8, 1.2, 2.2, 4, '#7a6a3a'],
    [-15, 0, 1.4, 1.8, 5, '#55496a'], [15, 0, 1.4, 1.8, 5, '#55496a'], [0, -15, 5, 1.8, 1.4, '#3f6360'], [0, 15, 5, 1.8, 1.4, '#3f6360'],
  ];
  cover.forEach(([x, z, w, h, d, c], i) => box(`Cover ${i + 1}`, [x, 0, z], [w, h, d], c));
  // Project prototype-set models (same ones the editor catalog uses) as solid cover.
  const proto = (model: string, pos: [number, number, number], s: number, rotY = 0) =>
    doc.entities.push({
      id: generateId(), name: model, kind: 'prop', layerId: floorLayer, model, position: pos, rotation: [0, rotY, 0],
      scale: [s, s, s], solid: true, animation: defaultAnimation(),
    });
  [[-6, -6], [6, -6], [-6, 6], [6, 6]].forEach(([x, z], i) => proto('column', [x!, 0, z!], 1.6, i * 90));
  [[-11, -2], [11, 2], [-2, 11], [2, -11]].forEach(([x, z], i) => {
    proto('crate', [x!, 0, z!], 1.5, i * 20);
    proto('crate', [x! + 1.6, 0, z!], 1.5, 10 + i * 20);
    proto('crate', [x! + 0.8, 1.5, z!], 1.5, i * 35);
  });

  // Perimeter hedge so nobody walks off the island.
  box('Wall N', [0, 0, -21.4], [42, 1.8, 0.6], '#2c3a2a');
  box('Wall S', [0, 0, 21.4], [42, 1.8, 0.6], '#2c3a2a');
  box('Wall E', [21.4, 0, 0], [0.6, 1.8, 42], '#2c3a2a');
  box('Wall W', [-21.4, 0, 0], [0.6, 1.8, 42], '#2c3a2a');

  // Scenery (Blender GLBs, walk-through).
  const ring: Array<[string, number, number, number]> = [];
  for (let i = 0; i < 28; i += 1) {
    const a = (i / 28) * Math.PI * 2;
    const r = 24 + (i % 3) * 1.6;
    ring.push([i % 3 === 0 ? 'pine' : i % 3 === 1 ? 'tree' : 'pine', Math.cos(a) * r, Math.sin(a) * r, 1.3 + (i % 4) * 0.25]);
  }
  ring.forEach(([m, x, z, s], i) => decor(m, [x, -0.5, z], s, i * 47));
  [[-12, -13], [12, 13], [-13, 12], [13, -12], [-5, -17], [5, 17]].forEach(([x, z], i) => decor(i % 2 ? 'bush' : 'rock', [x!, -0.2, z!], 1.1 + (i % 3) * 0.3, i * 60));
  [[-3, -3], [3, 3], [-3, 3], [3, -3]].forEach(([x, z], i) => decor('crystal', [x!, 1.2, z!], 0.7 + (i % 2) * 0.2, i * 30));

  return doc;
}
