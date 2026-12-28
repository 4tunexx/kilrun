import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { keepPrograms } from './keep-programs';

describe('keepPrograms', () => {
  it('holds each built-in shader once and leaves hand-written ones alone', () => {
    const basic = { cacheKey: 'basic,highp', usedTimes: 1 };
    const custom = { cacheKey: '12,13,highp', usedTimes: 1 };
    const renderer = { info: { programs: [basic, custom] } } as unknown as THREE.WebGLRenderer;
    keepPrograms(renderer);
    keepPrograms(renderer);
    expect([basic.usedTimes, custom.usedTimes]).toEqual([2, 1]);
  });
});
