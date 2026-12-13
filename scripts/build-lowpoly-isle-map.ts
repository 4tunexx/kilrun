/** Writes public/game/maps/lowpoly-isle.json (import via the map editor). npx tsx scripts/build-lowpoly-isle-map.ts */
import fs from 'node:fs';
import path from 'node:path';
import { createLowpolyIsleMap } from '../src/components/game/editor/templates/lowpoly-isle-map';
const out = path.resolve(__dirname, '..', 'public', 'game', 'maps', 'lowpoly-isle.json');
fs.writeFileSync(out, JSON.stringify(createLowpolyIsleMap(), null, 2));
console.log('wrote', out);
