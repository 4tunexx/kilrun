import { Client } from 'colyseus';
import { HordeRoom } from './HordeRoom.js';

/** Solo map-editor Play Test — same Horde sim, no matchmaking / rewards. */
export class HordePracticeRoom extends HordeRoom {
  maxClients = 1;
  protected usePublishedActiveMap = false;
  protected minPlayersToStart = 1;
  protected freeShop = true;

  onCreate() {
    super.onCreate({ squadSize: 1 });
    this.setPrivate(true);
    this.onMessage('botOptions', (_client, d: { god?: unknown; skill?: unknown; wave?: unknown; soloBoss?: unknown; squad?: unknown; level?: unknown } | undefined) => {
      // Try a level and its place.
      if (typeof d?.level === 'number' && this.state.phase === 'playing') {
        const level = Math.max(1, Math.min(50, Math.floor(d.level)));
        void this.showPlace(level).then(() => this.beginWave((level - 1) * 5 + 1));
      }
      // Applies from the next wave: enemies are built as if this many played.
      if (typeof d?.squad === 'number') this.squadOverride = Math.max(1, Math.min(4, Math.floor(d.squad)));
      if (typeof d?.god === 'boolean') this.testerInvincible = d.god;
      if (d?.skill === 'auto' || d?.skill === 'easy' || d?.skill === 'normal' || d?.skill === 'hard' || d?.skill === 'elite') {
        this.enemySkill = d.skill;
      }
      if (d?.soloBoss === true) this.keepOnlyBosses();
      // Jump straight to a wave, to try any boss.
      if (typeof d?.wave === 'number' && this.state.phase === 'playing') {
        this.beginWave(Math.max(1, Math.min(250, Math.floor(d.wave))));
      }
    });
  }

  async onLeave(client: Client, _consented: boolean) {
    await super.onLeave(client, true);
    if (this.state.players.size === 0) {
      void this.disconnect();
    }
  }

  protected async reportRewards(_winnerRole: 'survivor' | 'horde'): Promise<void> {
    for (const player of this.state.players.values()) {
      player.xpEarned = 0;
      player.vpEarned = 0;
      player.kpDelta = 0;
    }
    this.state.rewardsReady = false;
  }
}
