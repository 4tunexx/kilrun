import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOUND_EVENTS } from '@shared/sound-events';
import { ALL_FILMS, chaptersBetween, FILM_SECONDS, openChapters, shotAt, STORY_CHAPTERS } from './story-films';

const clips = new Set(
  (['pack-anims', 'mixamo-anims'] as const).flatMap((file) => {
    const json = JSON.parse(readFileSync(`public/game/skins/anim/${file}.json`, 'utf8'));
    return (json.clips ?? json).map((c: { name: string }) => c.name) as string[];
  })
);

describe('story films', () => {
  it('every film lasts one minute', () => {
    for (const film of ALL_FILMS) expect(film.shots.reduce((sum, s) => sum + s.seconds, 0), film.id).toBe(FILM_SECONDS);
  });

  it('only uses animations and sounds the game has', () => {
    expect(existsSync('public/game/skins/anim/pack-anims.json')).toBe(true);
    const sounds = new Set(SOUND_EVENTS.map((e) => e.key));
    for (const film of ALL_FILMS)
      for (const shot of film.shots) {
        if (shot.sound) expect(sounds, `${film.id}: ${shot.sound}`).toContain(shot.sound);
        for (const actor of shot.cast ?? []) expect(clips, `${film.id}: ${actor.clip}`).toContain(actor.clip);
      }
  });

  it('opens one chapter every five levels', () => {
    expect(STORY_CHAPTERS.map((c) => c.level)).toEqual([5, 10, 15, 20, 25]);
    expect(openChapters(4)).toHaveLength(0);
    expect(openChapters(12)).toHaveLength(2);
    expect(chaptersBetween(4, 5).map((c) => c.id)).toEqual(['second-page']);
    expect(chaptersBetween(5, 9)).toHaveLength(0);
  });

  it('gives every chapter its own emblem', () => {
    expect(new Set(ALL_FILMS.map((f) => f.emblem.icon)).size).toBe(ALL_FILMS.length);
  });

  it('finds the shot for any moment, the last frame included', () => {
    const film = ALL_FILMS[0]!;
    expect(shotAt(film, 0).index).toBe(0);
    expect(shotAt(film, film.shots[0]!.seconds).index).toBe(1);
    expect(shotAt(film, FILM_SECONDS)).toMatchObject({ index: film.shots.length - 1, local: film.shots.at(-1)!.seconds });
  });
});
