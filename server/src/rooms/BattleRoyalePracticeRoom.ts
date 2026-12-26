import { Client } from 'colyseus';
import { BattleRoyaleRoom } from './BattleRoyaleRoom.js';

/** Solo map-editor Play Test for Battle Royale — same sim, no matchmaking / rewards. */
export class BattleRoyalePracticeRoom extends BattleRoyaleRoom {
  maxClients = 1;
  protected usePublishedActiveMap = false;
  protected minPlayersToStart = 1;
  protected freeShop = true;
  protected autoFillBots = true;
  protected allowTestBots = true;

  /** Solo editor test: no queue-fill wait. */
  protected lobbyReady(minToStart: number): boolean {
    return this.state.players.size >= minToStart;
  }

  onCreate() {
    super.onCreate({});
    this.setPrivate(true);
  }

  async onLeave(client: Client, _consented: boolean) {
    await super.onLeave(client, true);
    if (this.state.players.size === 0) {
      void this.disconnect();
    }
  }

  /** Practice matches are never reviewed by staff. */
  protected flushMatchLog(_cancelled: boolean): void {}

  protected async reportRewards(_matchWinner: string): Promise<void> {
    for (const player of this.state.players.values()) {
      player.xpEarned = 0;
      player.vpEarned = 0;
      player.kpDelta = 0;
    }
    this.state.rewardsReady = false;
  }
}
