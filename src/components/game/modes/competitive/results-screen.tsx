'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Trophy, Skull, Star, Coins, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { NetPlayerState, NetRoomState } from '../../net/types';
import { notifyProgressionChanged } from '@/lib/game-progression-client';
import { KP_DEFAULT } from '@/lib/kp';
import {
  getRewardDisplayValue,
  isPracticeRoom,
  lockFirstValidCompetitiveTeam,
  type CompetitiveTeam,
  type RewardDisplayStatus,
} from '../../net/results-state';

interface Props {
  room: NetRoomState;
  player: NetPlayerState;
  players: Map<string, NetPlayerState>;
  queue?: 'casual' | 'ranked';
  onContinue: () => void;
}

export const CompetitiveResultsScreen: React.FC<Props> = ({
  room,
  player,
  queue = 'casual',
  onContinue,
}) => {
  const hasRecordedRef = useRef(false);
  const isPractice = isPracticeRoom(room.modeTag);
  const [rewards, setRewards] = useState<{
    xpEarned: number;
    vpEarned: number;
    kpDelta: number;
    kp: number;
    rank: string;
  } | null>(isPractice ? {
    xpEarned: 0,
    vpEarned: 0,
    kpDelta: 0,
    kp: KP_DEFAULT,
    rank: '',
  } : null);
  const [rewardStatus, setRewardStatus] = useState<RewardDisplayStatus>(
    isPractice ? 'confirmed' : 'pending'
  );

  // player.role is a shared enum across modes ('trapper' | 'runner' | 'survivor'
  // | 'team_a' | 'team_b') — a reconnect mid-match can momentarily deliver a
  // stale/unset value before the server's competitive role sync lands. Lock
  // onto the first valid team_a/team_b we see instead of silently defaulting
  // to team_a, which would flip a real win into a shown loss (and vice versa)
  // for anyone actually on team_b whose role hasn't synced yet.
  const lockedTeamRef = useRef<CompetitiveTeam | null>(null);
  lockedTeamRef.current = lockFirstValidCompetitiveTeam(lockedTeamRef.current, player.role);
  if (!lockedTeamRef.current) {
    console.error(`[CompetitiveResultsScreen] unexpected player.role "${player.role}" — awaiting valid team assignment`);
  }
  const team = lockedTeamRef.current ?? 'team_a';
  const lockedWinnerRef = useRef<CompetitiveTeam | null>(null);
  lockedWinnerRef.current = lockFirstValidCompetitiveTeam(lockedWinnerRef.current, room.winnerRole);
  const resultKnown = lockedWinnerRef.current !== null;
  const won = lockedWinnerRef.current === team;
  const ranked = queue === 'ranked' || room.modeTag === 'competitive_ranked' || room.modeTag === 'battleroyale_ranked';
  const isBr = room.modeTag === 'battleroyale' || room.modeTag === 'battleroyale_ranked';

  // Only accept the server-authored reward snapshot. Client-side stats are
  // display data, not evidence that a reward was granted.
  useEffect(() => {
    if (!player.userId) return;
    if (room.wasCancelled) {
      hasRecordedRef.current = true;
      return;
    }
    if (isPractice) {
      hasRecordedRef.current = true;
      setRewards({
        xpEarned: 0,
        vpEarned: 0,
        kpDelta: 0,
        kp: typeof player.kp === 'number' ? player.kp : KP_DEFAULT,
        rank: '',
      });
      setRewardStatus('confirmed');
      return;
    }
    if (room.rewardsReady) {
      setRewards({
        xpEarned: player.xpEarned ?? 0,
        vpEarned: player.vpEarned ?? 0,
        kpDelta: player.kpDelta ?? 0,
        kp: typeof player.kp === 'number' ? player.kp : KP_DEFAULT,
        rank: '',
      });
      setRewardStatus('confirmed');
      if (!hasRecordedRef.current) {
        hasRecordedRef.current = true;
        notifyProgressionChanged();
      }
    }
  }, [player.userId, player.xpEarned, player.vpEarned, player.kpDelta, player.kp, room.rewardsReady, room.wasCancelled, isPractice]);

  // Missing server awards resolve to an explicit unavailable state; never
  // manufacture a client-authored reward. Practice rooms intentionally award zero.
  useEffect(() => {
    if (!player.userId || room.wasCancelled || isPractice || hasRecordedRef.current) return;
    const timer = window.setTimeout(() => {
      if (!hasRecordedRef.current) setRewardStatus('unavailable');
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [player.userId, room.wasCancelled, isPractice]);

  if (room.wasCancelled) {
    return (
      <div className="absolute inset-0 bg-slate-950/95 backdrop-blur-2xl flex flex-col items-center justify-center p-8 z-[300]">
        <h2 className="text-5xl font-black mb-2 uppercase italic tracking-tighter text-slate-300">
          Match Cancelled
        </h2>
        <p className="text-slate-500 uppercase font-bold tracking-widest mb-10">
          Cancelled by an admin — no rewards or KP change
        </p>
        <Button size="lg" className="px-16 py-8 text-xl font-black uppercase rounded-2xl" onClick={onContinue}>
          Return to Menu
        </Button>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 bg-slate-950/95 backdrop-blur-2xl flex flex-col items-center justify-center p-8 z-[300]">
      {resultKnown && won ? (
        <Trophy className="w-20 h-20 text-yellow-400 mb-4" />
      ) : resultKnown ? (
        <Skull className="w-20 h-20 text-red-500 mb-4" />
      ) : null}
      <h2
        className={`text-6xl font-black mb-2 uppercase italic ${
          !resultKnown ? 'text-slate-300' : won ? 'text-yellow-400' : 'text-red-500'
        }`}
      >
        {!resultKnown ? 'Result Pending' : won ? (isBr ? 'Last Team Standing!' : 'Match Win') : 'Match Loss'}
      </h2>
      <p className="text-slate-400 uppercase font-bold tracking-widest mb-2">
        {isBr ? 'Battle Royale · ' : ''}
        {ranked ? 'Ranked Premium' : 'Casual'}
        {isBr ? '' : ` · ${room.scoreA ?? 0} – ${room.scoreB ?? 0}`} · Team{' '}
        {lockedTeamRef.current ? (team === 'team_a' ? 'A' : team === 'team_b' ? 'B' : 'C') : '—'}
      </p>
      <div className="bg-slate-900/60 p-6 rounded-2xl border border-white/5 mb-10 flex gap-8 flex-wrap justify-center">
        <div className="text-center">
          <div className="flex items-center justify-center gap-2 text-cyan-400 mb-1">
            <Star className="w-5 h-5" />
            <p className="text-xs uppercase font-bold">XP</p>
          </div>
          <p className="text-3xl font-black text-white">
            {getRewardDisplayValue(rewards?.xpEarned, rewardStatus)}
          </p>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-2 text-yellow-400 mb-1">
            <Coins className="w-5 h-5" />
            <p className="text-xs uppercase font-bold">VP</p>
          </div>
          <p className="text-3xl font-black text-white">
            {getRewardDisplayValue(rewards?.vpEarned, rewardStatus)}
          </p>
        </div>
        {ranked && (
          <div className="text-center">
            <div className="flex items-center justify-center gap-2 text-emerald-400 mb-1">
              <TrendingUp className="w-5 h-5" />
              <p className="text-xs uppercase font-bold">KP</p>
            </div>
            <p className="text-3xl font-black text-white">
              {rewardStatus === 'confirmed'
                ? `${(rewards?.kpDelta ?? 0) >= 0 ? '+' : ''}${rewards?.kpDelta ?? 0}`
                : rewardStatus === 'pending' ? 'Pending' : 'Unavailable'}
            </p>
            {rewards ? (
              <p className="text-[11px] text-slate-400 mt-1">
                {rewards.kp} KP{rewards.rank ? ` · ${rewards.rank}` : ''}
              </p>
            ) : null}
          </div>
        )}
        {!ranked && (
          <div className="text-center max-w-[10rem]">
            <p className="text-xs uppercase font-bold text-slate-500 mb-1">Rank</p>
            <p className="text-sm text-slate-400">Unaffected in Casual</p>
          </div>
        )}
      </div>
      <Button size="lg" className="px-16 py-8 text-xl font-black uppercase rounded-2xl" onClick={onContinue}>
        Return to Menu
      </Button>
    </div>
  );
};
