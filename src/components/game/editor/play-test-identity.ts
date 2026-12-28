/** Who plays the test: remembered from last time, so Test Play starts without asking the website. */
import { getSessionUser, mintMyGameJoinToken } from '@/lib/actions';
import { hasEngineSession, mintEngineJoinToken } from '@/lib/engine/platform-client';
import { isKilrunEngineDesktop } from '@/lib/engine/runtime';
import type { SkinAttachment } from '@/lib/player-skins';
import { getMyEquippedSkinAttachments } from '@/lib/social-actions';

export interface Tester {
  userId: string;
  username: string;
  avatarUrl?: string;
  isAdmin: boolean;
}

const EDITOR: Tester = { userId: 'desktop-editor', username: 'Editor', avatarUrl: '/K2.png', isAdmin: true };
const KEY = 'kilrun.playtest.me.v1';

type Remembered = { user: Tester; skins: SkinAttachment[] };
let remembered: Remembered | null = null;

function recall(): Remembered {
  if (remembered) return remembered;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) remembered = JSON.parse(raw) as Remembered;
  } catch {
    // First time here.
  }
  return remembered ?? { user: EDITOR, skins: [] };
}

/** Ask the website. The token is only needed on a real game server. */
export async function askWhoIAm(withToken: boolean): Promise<Remembered & { token?: string }> {
  let user = recall().user;
  let token: string | undefined;
  const skinsAsked = getMyEquippedSkinAttachments().catch(() => recall().skins);
  try {
    if (isKilrunEngineDesktop() && hasEngineSession()) {
      const minted = await mintEngineJoinToken();
      token = minted.token || undefined;
      if (minted.user) {
        user = {
          userId: minted.user.id,
          username: minted.user.username || 'Player',
          avatarUrl: minted.user.avatarUrl || '/K2.png',
          isAdmin: minted.user.role === 'admin',
        };
      }
    } else {
      const [minted, session] = await Promise.all([
        withToken ? mintMyGameJoinToken().catch(() => null) : null,
        getSessionUser().catch(() => null),
      ]);
      token = minted || undefined;
      if (session) {
        user = {
          userId: session.id,
          username: session.username || 'Player',
          avatarUrl: session.avatarUrl || '/K2.png',
          isAdmin: session.role === 'admin',
        };
      }
    }
  } catch {
    // Out of reach: play as whoever it was last time.
  }
  remembered = { user, skins: await skinsAsked };
  try {
    localStorage.setItem(KEY, JSON.stringify(remembered));
  } catch {
    // Kept until the page closes.
  }
  return { ...remembered, token };
}

/** Test Play's player, right now. Asks again in the background, for the next test. */
export function testerNow(): Remembered {
  const now = recall();
  void askWhoIAm(false);
  return { user: { ...now.user, isAdmin: true }, skins: now.skins };
}
