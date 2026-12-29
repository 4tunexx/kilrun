'use client';

import React from 'react';
import { LogOut, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface Props {
  onContinue: () => void;
  /** Test Play and Live Test: start the same match again. The other way out is then the editor. */
  onRetry?: () => void;
}

/** What to do next, at the bottom of every results screen. */
export function ResultsButtons({ onContinue, onRetry }: Props) {
  if (!onRetry) {
    return (
      <Button size="lg" className="px-16 py-8 text-xl font-black uppercase rounded-2xl" onClick={onContinue}>
        Return to Menu
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap justify-center gap-3">
      <Button size="lg" className="px-12 py-8 text-xl font-black uppercase rounded-2xl" onClick={onRetry}>
        <RotateCcw className="w-5 h-5 mr-2" /> Try again
      </Button>
      <Button
        size="lg"
        variant="secondary"
        className="px-12 py-8 text-xl font-black uppercase rounded-2xl"
        onClick={onContinue}
      >
        <LogOut className="w-5 h-5 mr-2" /> Back to editor
      </Button>
    </div>
  );
}
