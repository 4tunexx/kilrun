/** The zoom flag has to survive the trip from one player's input to another's screen. */
import { describe, expect, it } from 'vitest';

// Loaded at run time: the app's type check must not pull in the server's decorators.
const server = (file: string) => import(new URL(`../../server/src/${file}`, import.meta.url).href);

interface Player {
  isAlive: boolean;
  customMoves: { isAiming: boolean };
}

async function setup() {
  const { PlayerState } = await server('schema/RoomState.ts');
  const { applyMovement, createSimScratch, defaultInput } = await server('sim/movement.ts');
  const player = new PlayerState() as Player;
  const step = (aimHeld: boolean) =>
    applyMovement(player, { ...defaultInput(), aimHeld }, 0.05, [], createSimScratch());
  return { PlayerState, player, step };
}

describe('zoom sync', () => {
  it('follows the input and drops when the player can no longer act', async () => {
    const { player, step } = await setup();
    step(true);
    expect(player.customMoves.isAiming).toBe(true);
    step(false);
    expect(player.customMoves.isAiming).toBe(false);
    step(true);
    player.isAlive = false;
    step(true);
    expect(player.customMoves.isAiming).toBe(false);
  }, 15_000);

  it('reaches another client over the wire', async () => {
    const { PlayerState, player, step } = await setup();
    // The same copy of the schema library the server code resolves to.
    const { Decoder, Encoder } = await import(
      new URL('../../server/node_modules/@colyseus/schema/build/cjs/index.js', import.meta.url).href
    );
    step(true);
    const copy = new PlayerState() as Player;
    new Decoder(copy).decode(new Encoder(player).encodeAll());
    expect(copy.customMoves.isAiming).toBe(true);
  }, 15_000);
});
