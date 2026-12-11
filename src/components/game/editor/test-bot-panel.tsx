'use client';

import React, { useEffect, useState } from 'react';
import { botWeaponChoices, type TestBotInfo, type TestBots } from './test-bots';

/**
 * Play Test menu for practice bots: spawn one in front of you, pick its
 * weapon (bare hands included) and tell it to come after you.
 */
export function TestBotPanel({
  bots,
  onSpawn,
  onClose,
}: {
  bots: TestBots | null;
  onSpawn: (weaponId: string, aggressive: boolean) => void;
  onClose: () => void;
}) {
  const [list, setList] = useState<TestBotInfo[]>([]);
  const [weapon, setWeapon] = useState('hands');
  const [attack, setAttack] = useState(true);
  const choices = React.useMemo(() => botWeaponChoices(), []);

  useEffect(() => {
    if (!bots) return;
    const sync = () => setList(bots.snapshot());
    sync();
    bots.onChange = sync;
    return () => {
      if (bots.onChange === sync) bots.onChange = null;
    };
  }, [bots]);

  const select = (value: string, onChange: (v: string) => void) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[11px] text-white"
    >
      {choices.map((g) => (
        <optgroup key={g.group} label={g.group.toUpperCase()}>
          {g.items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );

  return (
    <div
      className="absolute right-3 top-14 z-[130] w-72 rounded-lg border border-white/15 bg-black/85 p-3 text-white shadow-xl backdrop-blur pointer-events-auto"
      data-testid="test-bot-panel"
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="text-xs font-black uppercase tracking-wider text-amber-300">Practice bots</div>
        <button type="button" onClick={onClose} className="text-[11px] text-white/60 hover:text-white">
          Close (N)
        </button>
      </div>
      <div className="mb-2 space-y-1.5 rounded border border-white/10 p-2">
        <div className="text-[10px] uppercase tracking-wide text-white/50">New bot</div>
        {select(weapon, setWeapon)}
        <label className="flex items-center gap-2 text-[11px]">
          <input type="checkbox" checked={attack} onChange={(e) => setAttack(e.target.checked)} />
          Attacks me
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onSpawn(weapon, attack)}
            className="flex-1 rounded bg-amber-500 px-2 py-1 text-[11px] font-black text-black hover:bg-amber-400"
          >
            Spawn bot
          </button>
          <button
            type="button"
            onClick={() => bots?.clear()}
            disabled={!list.length}
            className="rounded border border-white/20 px-2 py-1 text-[11px] disabled:opacity-40"
          >
            Remove all
          </button>
        </div>
      </div>
      <div className="max-h-64 space-y-1.5 overflow-y-auto">
        {list.length === 0 && <div className="text-[11px] text-white/50">No bots yet.</div>}
        {list.map((b, n) => (
          <div key={b.id} className="space-y-1 rounded border border-white/10 p-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold">Bot {n + 1}</span>
              <span className={b.dead ? 'text-red-400' : 'text-emerald-300'}>
                {b.dead ? 'Down' : `${b.hp} / ${b.maxHp} HP`}
              </span>
            </div>
            {select(b.weaponId, (v) => bots?.setWeapon(b.id, v))}
            <div className="flex items-center gap-2">
              <label className="flex flex-1 items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={b.aggressive}
                  onChange={(e) => bots?.setAggressive(b.id, e.target.checked)}
                />
                Attacks me
              </label>
              <button
                type="button"
                onClick={() => bots?.revive(b.id)}
                className="rounded border border-white/20 px-1.5 py-0.5 text-[10px]"
              >
                {b.dead ? 'Revive' : 'Heal'}
              </button>
              <button
                type="button"
                onClick={() => bots?.remove(b.id)}
                className="rounded border border-red-400/40 px-1.5 py-0.5 text-[10px] text-red-300"
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
