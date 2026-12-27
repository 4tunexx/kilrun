/** Ready-made stickers for the Skin Maker, drawn here so they ship with the game. */

const svg = (body: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 100 100">${body}</svg>`
  )}`;

const ink = 'stroke="#14161b" stroke-width="4" stroke-linejoin="round"';

/** Matches send a ready-made sticker by name; the picture ships with the game. */
export const stickerRef = (url: string): string | null => {
  const known = WEAPON_STICKERS.find((s) => s.url === url);
  return known ? `sticker:${known.id}` : null;
};

export const stickerUrl = (ref: string): string =>
  ref.startsWith('sticker:')
    ? (WEAPON_STICKERS.find((s) => `sticker:${s.id}` === ref)?.url ?? '')
    : ref;

export const WEAPON_STICKERS: { id: string; label: string; url: string }[] = [
  {
    id: 'skull',
    label: 'Skull',
    url: svg(`<path ${ink} fill="#ece7d8" d="M50 8c24 0 38 16 38 36 0 12-6 20-14 24v16H26V68C18 64 12 56 12 44 12 24 26 8 50 8z"/><circle cx="34" cy="46" r="10" fill="#14161b"/><circle cx="66" cy="46" r="10" fill="#14161b"/><path fill="#14161b" d="M50 56l7 12H43zM38 72h5v12h-5zM48 72h5v12h-5zM58 72h5v12h-5z"/>`),
  },
  {
    id: 'flame',
    label: 'Flame',
    url: svg(`<path ${ink} fill="#e8421b" d="M52 6c6 22 32 30 32 56 0 20-15 32-34 32S16 82 16 62c0-14 8-20 12-30 3 8 7 11 11 12C36 28 44 16 52 6z"/><path fill="#ffc23d" d="M50 46c3 12 17 17 17 30 0 10-7 16-17 16s-17-6-17-16c0-9 8-11 9-20 3 4 5 5 7 5-1-6 0-11 1-15z"/>`),
  },
  {
    id: 'blood',
    label: 'Blood splat',
    url: svg(`<path fill="#a30d18" d="M46 14l8 16 18-10-6 19 22 3-18 12 16 16-22-3 2 17-13-12-3 26-7-24-17 12 6-19-24 1 19-13-15-15 21 3-3-20 15 14z"/><circle cx="16" cy="78" r="6" fill="#a30d18"/><circle cx="84" cy="82" r="4" fill="#a30d18"/><circle cx="82" cy="12" r="5" fill="#a30d18"/>`),
  },
  {
    id: 'claws',
    label: 'Claw marks',
    url: svg(`<path fill="#d0162f" stroke="#2a0308" stroke-width="2" d="M14 12c14 20 24 46 26 76-10-22-20-50-26-76zM40 8c16 22 27 50 30 84C58 68 46 38 40 8zM68 10c13 18 22 40 23 68-8-19-17-44-23-68z"/>`),
  },
  {
    id: 'bolt',
    label: 'Lightning',
    url: svg(`<path ${ink} fill="#ffd21f" d="M56 4L18 56h24L34 96l48-60H56L70 4z"/>`),
  },
  {
    id: 'crown',
    label: 'Crown',
    url: svg(`<path ${ink} fill="#e9b524" d="M10 28l22 20 18-30 18 30 22-20-9 50H19z"/><path ${ink} fill="#e9b524" d="M19 80h62v11H19z"/><circle cx="50" cy="62" r="7" fill="#d0162f"/>`),
  },
  {
    id: 'heart',
    label: 'Heart',
    url: svg(`<path ${ink} fill="#e0243a" d="M50 90C20 68 8 52 8 36c0-14 10-22 22-22 9 0 16 5 20 13 4-8 11-13 20-13 12 0 22 8 22 22 0 16-12 32-42 54z"/>`),
  },
  {
    id: 'target',
    label: 'Crosshair',
    url: svg(`<g fill="none" stroke="#ff3b3b" stroke-width="7"><circle cx="50" cy="50" r="32"/><path d="M50 4v30M50 66v30M4 50h30M66 50h30"/></g><circle cx="50" cy="50" r="5" fill="#ff3b3b"/>`),
  },
  {
    id: 'star',
    label: 'Star',
    url: svg(`<path ${ink} fill="#f2b824" d="M50 6l12 30 32 2-25 21 8 32-27-18-27 18 8-32L6 38l32-2z"/>`),
  },
  {
    id: 'biohazard',
    label: 'Toxic',
    url: svg(`<circle cx="50" cy="50" r="44" fill="#b6e51d" stroke="#14161b" stroke-width="5"/><g fill="#14161b"><path d="M50 44L34 18c10-6 22-6 32 0zM56 54l30 1c0 12-6 22-16 28zM44 54L30 83C20 77 14 67 14 55z"/><circle cx="50" cy="50" r="7"/></g>`),
  },
  {
    id: 'eye',
    label: 'Eye',
    url: svg(`<path ${ink} fill="#ece7d8" d="M6 50c22-34 66-34 88 0-22 34-66 34-88 0z"/><circle cx="50" cy="50" r="19" fill="#c81430"/><ellipse cx="50" cy="50" rx="5" ry="17" fill="#14161b"/>`),
  },
  {
    id: 'wing',
    label: 'Wing',
    url: svg(`<path ${ink} fill="#ece7d8" d="M92 34C62 8 30 14 8 30c12 0 20 3 26 8-12-1-20 3-26 10 12-2 22 0 28 5-9 1-16 6-20 13 12-5 24-4 32 1-6 2-10 6-12 12 26-4 46-16 56-45z"/>`),
  },
  {
    id: 'fangs',
    label: 'Jaws',
    url: svg(`<path fill="#3a0a10" ${ink} d="M6 30c28-14 60-14 88 0-6 30-24 50-44 50S12 60 6 30z"/><path fill="#f4f1e6" d="M12 30l9 22 8-25zM30 26l8 16 8-18zM54 24l8 18 8-16zM71 27l8 25 9-22zM30 74l7-18 7 22zM56 78l7-22 7 18z"/>`),
  },
  {
    id: 'ace',
    label: 'Ace',
    url: svg(`<rect x="18" y="6" width="64" height="88" rx="8" fill="#f4f4f5" stroke="#14161b" stroke-width="4"/><path fill="#14161b" d="M50 24c12 16 24 22 24 34 0 12-14 16-20 6l5 16H41l5-16c-6 10-20 6-20-6 0-12 12-18 24-34z"/>`),
  },
  {
    id: 'one',
    label: 'Kill mark',
    url: svg(`<g stroke="#f4f4f5" stroke-width="7" stroke-linecap="round"><path d="M18 22v56M34 22v56M50 22v56M66 22v56M8 66l68-32"/></g>`),
  },
  {
    id: 'stripe',
    label: 'Racing stripe',
    url: svg(`<path fill="#d0162f" d="M0 34h100v14H0z"/><path fill="#f4f4f5" d="M0 52h100v8H0z"/><path fill="#d0162f" d="M0 64h100v4H0z"/>`),
  },
];
