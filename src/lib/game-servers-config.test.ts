import { describe, expect, it } from 'vitest';
import { cleanGameServers, cleanServerUrl, parseGameServers, serverHttpUrl, serverUrlOf } from './game-servers-config';

describe('game servers', () => {
  it('turns what people type into a secure address', () => {
    expect(cleanServerUrl('game.example.com')).toBe('wss://game.example.com');
    expect(cleanServerUrl(' https://game.example.com/ ')).toBe('wss://game.example.com');
    expect(cleanServerUrl('ws://localhost:2567')).toBe('ws://localhost:2567');
  });

  it('refuses addresses players could not reach from the website', () => {
    expect(cleanServerUrl('ws://192.168.1.50:2567')).toBeNull();
    expect(cleanServerUrl('wss://me:secret@game.example.com')).toBeNull();
    expect(cleanServerUrl('')).toBeNull();
  });

  it('drops broken entries and choices that point nowhere', () => {
    const c = cleanGameServers({ servers: [{ id: 'nuc', name: 'NUC', url: 'nuc.example.com', note: '' }, { id: 'x', url: 'ws://1.2.3.4' }], activeId: 'gone', backupId: 'nuc' });
    expect(c.servers.map((s) => s.id)).toEqual(['nuc']);
    expect(c.activeId).toBe('');
    expect(c.backupId).toBe('nuc');
    expect(parseGameServers('{broken').servers).toEqual([]);
  });

  it('never uses the same server as its own backup', () => {
    const c = cleanGameServers({ servers: [{ id: 'nuc', name: 'NUC', url: 'nuc.example.com', note: '' }], activeId: 'nuc', backupId: 'nuc' });
    expect(c.backupId).toBe('none');
    expect(serverUrlOf(c, 'nuc', 'wss://site')).toBe('wss://nuc.example.com');
    expect(serverUrlOf(c, '', 'wss://site')).toBe('wss://site');
    expect(serverHttpUrl('wss://nuc.example.com', '/healthz')).toBe('https://nuc.example.com/healthz');
  });
});
