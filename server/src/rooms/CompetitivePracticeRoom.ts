import { Client } from 'colyseus';
import { CompetitiveRoom } from './CompetitiveRoom.js';

/** Solo map-editor Play Test — same Competitive sim, no matchmaking / rewards. */
export class CompetitivePracticeRoom extends CompetitiveRoom {
  maxClients = 1;
  protected usePublishedActiveMap = false;
  protected minPlayersToStart = 1;
  protected allowTestBots = true;
  protected freeShop = true;
  protected autoFillBots = true;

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
