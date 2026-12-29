/**
 * Who decides the map of a match. On live matches the website does. A player's own copy
 * counts only when the website has none, otherwise whoever joins first could play by
 * their own rules. Staff may always change it, and so may the one player of a test room.
 */
export class MapSource {
  private from: 'asking' | 'site' | 'none' | 'staff' = 'asking';
  private waiting: (() => void) | null = null;

  constructor(private readonly testRoom: () => boolean) {}

  /** A player's game sent a map; `use` puts it in place. */
  offer(isStaff: boolean, use: () => void): void {
    if (this.testRoom()) return use();
    if (isStaff) {
      this.from = 'staff';
      return use();
    }
    if (this.from === 'none') use();
    // Too early to tell: keep it in case the website has nothing.
    else if (this.from === 'asking') this.waiting = use;
  }

  /** The website answered. True when its map should be used. */
  answered(hasMap: boolean): boolean {
    if (this.from === 'staff') return false;
    this.from = hasMap ? 'site' : 'none';
    const use = this.waiting;
    this.waiting = null;
    if (!hasMap) use?.();
    return hasMap;
  }
}
