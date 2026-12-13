/**
 * Writes the Deathrun Hunt template to public/game/maps/deathrun-hunt.json so it can be loaded with
 * the map editor's "Import map file". Usage: npx tsx scripts/build-deathrun-hunt-map.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { createDeathrunHuntMap } from '../src/components/game/editor/templates/deathrun-hunt-map';

const out = path.resolve(__dirname, '..', 'public', 'game', 'maps', 'deathrun-hunt.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(createDeathrunHuntMap(), null, 2));
console.log('wrote', out);
