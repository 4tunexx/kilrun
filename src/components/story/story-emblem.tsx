import type { StoryFilmDef } from '@/lib/story-films';

const INK = { stroke: '#0b0b10', strokeWidth: 5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

const ART: Record<StoryFilmDef['emblem']['icon'], React.ReactNode> = {
  chip: (
    <g {...INK}>
      {[38, 50, 62].map((p) => (
        <path key={p} d={`M${p} 24V76M24 ${p}H76`} fill="none" />
      ))}
      <rect x="31" y="31" width="38" height="38" rx="4" fill="#334155" />
      <rect x="42" y="42" width="16" height="16" fill="#67e8f9" />
    </g>
  ),
  page: (
    <g {...INK}>
      <path d="M34 24h27l12 12v42H34z" fill="#cbbf9f" />
      <path d="M27 20h27l12 12v42H27z" fill="#fff7e2" />
      <path d="M54 20v12h12" fill="#e4d8b8" />
      <path d="M35 42h22M35 51h22" strokeWidth="6" />
      <path d="M35 63c5-8 7 6 11 0s6-2 9 0" fill="none" stroke="#1d4ed8" strokeWidth="4" />
    </g>
  ),
  eye: (
    <g {...INK}>
      <path d="M16 52C28 30 72 30 84 52 72 72 28 72 16 52z" fill="#fff7e2" />
      <circle cx="50" cy="51" r="14" fill="#be185d" />
      <circle cx="50" cy="51" r="5.5" fill="#0b0b10" />
      <path d="M24 32l6 7M50 24v9M76 32l-6 7" fill="none" />
    </g>
  ),
  lever: (
    <g {...INK}>
      <path d="M22 78V62h56v16z" fill="#64748b" />
      <path d="M50 62L68 30" fill="none" strokeWidth="13" />
      <path d="M50 62L68 30" fill="none" stroke="#cbd5e1" strokeWidth="5" />
      <circle cx="69" cy="27" r="10" fill="#ef4444" />
      <path d="M36 62a14 14 0 0 1 28 0z" fill="#fbbf24" />
    </g>
  ),
  mask: (
    <g {...INK}>
      <path d="M26 26c16-8 32-8 48 0 3 26-6 46-24 56-18-10-27-30-24-56z" fill="#d9f99d" />
      <path d="M33 44c6-5 11-4 14 2-5 5-10 5-14-2zM67 44c-6-5-11-4-14 2 5 5 10 5 14-2z" fill="#0b0b10" />
      <path d="M41 66h18M62 22l-6 14 7 8-5 9" fill="none" strokeWidth="4" />
    </g>
  ),
  door: (
    <g {...INK}>
      <path d="M26 80V20h48v60z" fill="#fde68a" />
      <path d="M34 80V28l26-6v58z" fill="#6d28d9" />
      <circle cx="54" cy="53" r="3" fill="#fbbf24" />
      <path d="M16 80h68" fill="none" />
    </g>
  ),
};

/** A collectable badge: torn sticker in the chapter's colour, inked like everything else. */
export function StoryEmblem({ film, locked = false, className = '' }: { film: StoryFilmDef; locked?: boolean; className?: string }) {
  const color = `#${film.color.toString(16).padStart(6, '0')}`;
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={locked ? 'Locked emblem' : `${film.emblem.name} emblem`}>
      <path
        d="M50 3l11 7 13-3 6 12 12 6-2 13 7 12-7 12 2 13-12 6-6 12-13-3-11 7-11-7-13 3-6-12-12-6 2-13-7-12 7-12-2-13 12-6 6-12 13 3z"
        fill={locked ? '#1e293b' : color}
        stroke="#0b0b10"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {!locked && <path d="M50 11l9 6 10-2 5 9 10 5-2 10 6 11c-20-16-55-22-76-6l3-15 10-5 5-9 10 2z" fill="#fff" opacity=".16" />}
      {locked ? (
        <g {...INK} stroke="#475569">
          <path d="M38 48v-8a12 12 0 0 1 24 0v8" fill="none" />
          <rect x="32" y="48" width="36" height="26" rx="4" fill="#0f172a" />
        </g>
      ) : (
        ART[film.emblem.icon]
      )}
    </svg>
  );
}
