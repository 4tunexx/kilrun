/** Writes public/game/maps/dustfall-outpost.json. npx tsx scripts/build-dustfall-map.ts */
import fs from 'node:fs';
import path from 'node:path';
import { createDustfallOutpostMap } from '../src/components/game/editor/templates/dustfall-outpost-map';
const out = path.resolve(__dirname, '..', 'public', 'game', 'maps', 'dustfall-outpost.json');
fs.writeFileSync(out, JSON.stringify(createDustfallOutpostMap(), null, 2));
console.log('wrote', out);
